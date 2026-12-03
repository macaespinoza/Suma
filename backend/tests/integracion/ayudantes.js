// =============================================================================
// Ayudantes para tests de integración contra PostgreSQL real.
//
// Requieren una base de datos con las migraciones aplicadas (npm run migrar) y
// las variables DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD. Si DB_NAME no
// está definida, los tests se marcan como omitidos en vez de fallar, para que
// `npm test` funcione en un equipo sin base de datos. En CI siempre corren.
// =============================================================================

import { randomUUID } from 'node:crypto';

export const hayBaseDeDatos = Boolean(process.env.DB_NAME);
export const opcionesSuite = hayBaseDeDatos
  ? {}
  : { skip: 'Sin base de datos (define DB_NAME y ejecuta npm run migrar)' };

let modulos = null;
/** Importa el pool solo si hay base de datos, para no abrir conexiones en vano. */
export const cargarBaseDeDatos = async () => {
  modulos ??= await import('../../src/config/database.js');
  return modulos;
};

/** Crea un condominio de prueba aislado (sin RUT, para no chocar con el UNIQUE). */
export const crearCondominio = async () => {
  const { consultar } = await cargarBaseDeDatos();
  const { rows } = await consultar(
    `INSERT INTO Condominios (nombre, direccion, cantidad_unidades)
     VALUES ($1, 'Calle de Prueba 123, Arica', 0) RETURNING *`,
    [`Condominio Test ${randomUUID().slice(0, 8)}`]
  );
  return rows[0];
};

/**
 * Inserta unidades en un condominio.
 * @param {string} condominioId
 * @param {Array<{numero: string, alicuota?: number, metros_cuadrados?: number|null, bloque?: string}>} unidades
 */
export const crearUnidades = async (condominioId, unidades) => {
  const { consultar } = await cargarBaseDeDatos();
  const creadas = [];
  for (const u of unidades) {
    const { rows } = await consultar(
      `INSERT INTO Unidades_Vecinales (condominio_id, bloque_edificio, numero, alicuota, metros_cuadrados)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [condominioId, u.bloque ?? 'A', u.numero, u.alicuota ?? 0, u.metros_cuadrados ?? null]
    );
    creadas.push(rows[0]);
  }
  return creadas;
};

/** Crea un gasto común en borrador. */
export const crearGasto = async (condominioId, { mesAnio = '2026-01-01', totalGastos = 0, fondoReserva = 0 } = {}) => {
  const { consultar } = await cargarBaseDeDatos();
  const { rows } = await consultar(
    `INSERT INTO Gastos_Comunes_Mes (condominio_id, mes_anio, total_gastos, monto_fondo_reserva)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [condominioId, mesAnio, totalGastos, fondoReserva]
  );
  return rows[0];
};

/** Borra todo lo que cuelga de un condominio de prueba (orden inverso de FKs). */
export const limpiarCondominio = async (condominioId) => {
  const { consultar } = await cargarBaseDeDatos();
  await consultar(
    `DELETE FROM Pagos_Registrados WHERE cobro_unidad_id IN (
       SELECT cu.id FROM Cobros_Unidad cu JOIN Unidades_Vecinales uv ON uv.id = cu.unidad_id WHERE uv.condominio_id = $1)`,
    [condominioId]
  );
  await consultar(
    'DELETE FROM Cobros_Unidad WHERE unidad_id IN (SELECT id FROM Unidades_Vecinales WHERE condominio_id = $1)',
    [condominioId]
  );
  await consultar('DELETE FROM Gastos_Comunes_Mes WHERE condominio_id = $1', [condominioId]);
  await consultar('DELETE FROM Unidades_Vecinales WHERE condominio_id = $1', [condominioId]);
  await consultar('DELETE FROM Condominios WHERE id = $1', [condominioId]);
};

/** Cierra el pool al final de cada archivo de tests. */
export const cerrarBaseDeDatos = async () => {
  if (modulos) await modulos.default.end();
};
