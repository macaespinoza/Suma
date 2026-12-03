#!/usr/bin/env node
// =============================================================================
// SUMA — Ejecutor de Migraciones Versionadas (PostgreSQL)
//
// Aplica en orden los archivos backend/migraciones/NNNN_descripcion.sql que aún
// no estén registrados en la tabla migraciones_esquema. Cada archivo se ejecuta
// dentro de su propia transacción junto con su registro, de modo que una
// migración fallida no deja la base de datos a medio camino.
//
// Uso (desde backend/):
//   npm run migrar              → aplica las migraciones pendientes.
//   npm run migrar -- --estado  → muestra aplicadas y pendientes, sin cambiar nada.
//   npm run migrar -- --baseline 0001
//       → marca como aplicadas las migraciones hasta la 0001 SIN ejecutarlas.
//         Úsalo una sola vez en una base de datos que ya se creó a mano con el
//         init.sql antiguo + 01_migracion_fichas.sql + migracion_002.
//
// Reglas:
//   - Nunca edites una migración que ya se aplicó en algún entorno: crea una nueva.
//     El ejecutor guarda un checksum y se niega a continuar si un archivo aplicado cambió.
//   - Nombres: 4 dígitos + guion bajo + descripción en español. Ej: 0002_tabla_reservas.sql
//
// Conexión: usa las mismas variables DB_* que la API (ver backend/.env.example).
// =============================================================================

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const directorioBackend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directorioMigraciones = path.join(directorioBackend, 'migraciones');

// Cargamos backend/.env antes de importar el pool, que lee process.env al cargarse.
dotenv.config({ path: path.join(directorioBackend, '.env'), quiet: true });
const { default: pool } = await import('../src/config/database.js');

// Clave arbitraria para pg_advisory_lock: evita que dos despliegues migren a la vez.
const CLAVE_BLOQUEO = 21442;
const PATRON_ARCHIVO = /^(\d{4})_[a-z0-9_]+\.sql$/;

const calcularChecksum = (contenido) => createHash('sha256').update(contenido).digest('hex');

export const leerMigraciones = async (directorio = directorioMigraciones) => {
  const archivos = (await readdir(directorio)).filter((nombre) => nombre.endsWith('.sql')).sort();
  const migraciones = [];
  for (const nombre of archivos) {
    const coincidencia = PATRON_ARCHIVO.exec(nombre);
    if (!coincidencia) {
      throw new Error(`Nombre de migración inválido: ${nombre} (se espera NNNN_descripcion.sql en minúsculas)`);
    }
    const contenido = await readFile(path.join(directorio, nombre), 'utf8');
    migraciones.push({ version: coincidencia[1], nombre, contenido, checksum: calcularChecksum(contenido) });
  }
  const versiones = migraciones.map((m) => m.version);
  const duplicada = versiones.find((v, i) => versiones.indexOf(v) !== i);
  if (duplicada) {
    throw new Error(`Hay dos migraciones con la versión ${duplicada}`);
  }
  return migraciones;
};

const asegurarTablaControl = (cliente) => cliente.query(`
  CREATE TABLE IF NOT EXISTS migraciones_esquema (
    version     VARCHAR(4)   PRIMARY KEY,
    nombre      VARCHAR(255) NOT NULL,
    checksum    CHAR(64)     NOT NULL,
    baseline    BOOLEAN      NOT NULL DEFAULT FALSE,
    aplicada_en TIMESTAMPTZ  NOT NULL DEFAULT NOW()
  )
`);

const obtenerAplicadas = async (cliente) => {
  const { rows } = await cliente.query('SELECT version, nombre, checksum, baseline, aplicada_en FROM migraciones_esquema ORDER BY version');
  return new Map(rows.map((fila) => [fila.version, fila]));
};

const verificarChecksums = (migraciones, aplicadas) => {
  for (const migracion of migraciones) {
    const registrada = aplicadas.get(migracion.version);
    if (registrada && registrada.checksum !== migracion.checksum) {
      throw new Error(
        `La migración ${migracion.nombre} cambió después de aplicarse. ` +
        'No edites migraciones aplicadas: crea una nueva con el cambio.'
      );
    }
  }
};

const registrar = (cliente, migracion, baseline = false) => cliente.query(
  'INSERT INTO migraciones_esquema (version, nombre, checksum, baseline) VALUES ($1, $2, $3, $4)',
  [migracion.version, migracion.nombre, migracion.checksum, baseline]
);

export const migrar = async ({ modo = 'aplicar', hasta = null, registro = console.log } = {}) => {
  const migraciones = await leerMigraciones();
  const cliente = await pool.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [CLAVE_BLOQUEO]);
    await asegurarTablaControl(cliente);
    const aplicadas = await obtenerAplicadas(cliente);
    verificarChecksums(migraciones, aplicadas);
    const pendientes = migraciones.filter((m) => !aplicadas.has(m.version));

    if (modo === 'estado') {
      for (const m of migraciones) {
        const fila = aplicadas.get(m.version);
        const estado = fila ? `aplicada ${fila.aplicada_en.toISOString()}${fila.baseline ? ' (baseline)' : ''}` : 'PENDIENTE';
        registro(`${m.nombre.padEnd(45)} ${estado}`);
      }
      return { pendientes: pendientes.map((m) => m.nombre) };
    }

    if (modo === 'baseline') {
      if (!hasta || !migraciones.some((m) => m.version === hasta)) {
        throw new Error(`--baseline requiere una versión existente (ej: --baseline 0001). Recibido: ${hasta}`);
      }
      const { rows } = await cliente.query("SELECT to_regclass('public.condominios') IS NOT NULL AS existe");
      if (!rows[0].existe) {
        throw new Error('La base de datos está vacía: no uses --baseline, ejecuta "npm run migrar" normalmente.');
      }
      const marcadas = [];
      for (const m of pendientes.filter((p) => p.version <= hasta)) {
        await registrar(cliente, m, true);
        marcadas.push(m.nombre);
        registro(`✔ marcada como aplicada (baseline): ${m.nombre}`);
      }
      return { marcadas };
    }

    const ejecutadas = [];
    for (const m of pendientes) {
      registro(`→ aplicando ${m.nombre}`);
      await cliente.query('BEGIN');
      try {
        await cliente.query(m.contenido);
        await registrar(cliente, m);
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK');
        error.message = `Falló ${m.nombre}: ${error.message}`;
        throw error;
      }
      ejecutadas.push(m.nombre);
    }
    registro(ejecutadas.length ? `✔ ${ejecutadas.length} migración(es) aplicada(s).` : '✔ La base de datos ya está al día.');
    return { ejecutadas };
  } finally {
    await cliente.query('SELECT pg_advisory_unlock($1)', [CLAVE_BLOQUEO]).catch(() => {});
    cliente.release();
  }
};

// Ejecución directa por CLI.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argumentos = process.argv.slice(2);
  const indiceBaseline = argumentos.indexOf('--baseline');
  const modo = argumentos.includes('--estado') ? 'estado' : indiceBaseline >= 0 ? 'baseline' : 'aplicar';
  try {
    await migrar({ modo, hasta: indiceBaseline >= 0 ? argumentos[indiceBaseline + 1] : null });
    await pool.end();
  } catch (error) {
    console.error(`✖ ${error.message}`);
    await pool.end();
    process.exit(1);
  }
}
