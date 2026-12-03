#!/usr/bin/env node
// =============================================================================
// SUMA — Verificación de contrato: rutas Express ⊆ specs/openapi.yaml
//
// Recorre las rutas reales montadas en src/app.js bajo /api/v1 y comprueba que
// cada (método, ruta) esté documentada en la especificación única. Así el spec
// no vuelve a quedar desactualizado respecto del código sin que CI lo note.
//
// Los nombres de parámetros no importan: /condominios/:id y
// /condominios/{condominioId} se consideran la misma ruta.
// Las rutas del spec que aún no existen en el código (x-estado: planificado)
// se informan, pero no fallan.
//
// Uso: npm run openapi:rutas
// =============================================================================

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rutaSpec = path.join(raiz, 'specs', 'openapi.yaml');
const PREFIJO = '/api/v1';
const METODOS = ['get', 'post', 'put', 'patch', 'delete'];

const normalizar = (ruta) => ruta
  .replace(/:[A-Za-z0-9_]+/g, '{}')
  .replace(/\{[^}]+\}/g, '{}')
  .replace(/\/+$/, '') || '/';

/** Convierte el regexp de montaje de un sub-router de Express 4 en su prefijo. */
const prefijoDeCapa = (capa) => {
  if (!capa.regexp || capa.regexp.fast_slash) return '';
  const fuente = capa.regexp.source
    .replace('^\\/', '/')
    .replace('\\/?(?=\\/|$)', '')
    .replace(/\\\//g, '/');
  return fuente.replace(/\$$/, '');
};

const recolectarRutas = (pila, prefijo = '', acumulado = []) => {
  for (const capa of pila) {
    if (capa.route) {
      for (const metodo of Object.keys(capa.route.methods)) {
        if (METODOS.includes(metodo)) acumulado.push({ metodo, ruta: prefijo + capa.route.path });
      }
    } else if (capa.name === 'router' && capa.handle?.stack) {
      recolectarRutas(capa.handle.stack, prefijo + prefijoDeCapa(capa), acumulado);
    }
  }
  return acumulado;
};

export const compararRutasConSpec = async () => {
  const { default: app } = await import('../src/app.js');
  const spec = yaml.load(await readFile(rutaSpec, 'utf8'));

  const rutasCodigo = recolectarRutas(app._router.stack)
    .filter(({ ruta }) => ruta.startsWith(PREFIJO))
    .map(({ metodo, ruta }) => ({ metodo, ruta: ruta.slice(PREFIJO.length) || '/' }))
    .filter(({ ruta }) => ruta !== '/'); // índice informativo de la API

  const operacionesSpec = new Map();
  for (const [ruta, operaciones] of Object.entries(spec.paths ?? {})) {
    for (const metodo of METODOS) {
      if (operaciones[metodo]) {
        operacionesSpec.set(`${metodo} ${normalizar(ruta)}`, { ruta, planificada: operaciones[metodo]['x-estado'] === 'planificado' });
      }
    }
  }

  const clavesCodigo = new Set(rutasCodigo.map(({ metodo, ruta }) => `${metodo} ${normalizar(ruta)}`));
  const sinDocumentar = rutasCodigo.filter(({ metodo, ruta }) => !operacionesSpec.has(`${metodo} ${normalizar(ruta)}`));
  const soloEnSpec = [...operacionesSpec.entries()]
    .filter(([clave]) => !clavesCodigo.has(clave))
    .map(([clave, info]) => ({ metodo: clave.split(' ')[0], ruta: info.ruta, planificada: info.planificada }));

  return { sinDocumentar, soloEnSpec, totalCodigo: rutasCodigo.length };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { sinDocumentar, soloEnSpec, totalCodigo } = await compararRutasConSpec();
  const noPlanificadas = soloEnSpec.filter((r) => !r.planificada);
  if (soloEnSpec.length) {
    console.log(`ℹ ${soloEnSpec.length} operación(es) del spec aún sin implementar:`);
    for (const r of soloEnSpec) console.log(`   ${r.metodo.toUpperCase().padEnd(6)} ${r.ruta}${r.planificada ? ' (planificado)' : ''}`);
  }
  if (sinDocumentar.length) {
    console.error(`✖ ${sinDocumentar.length} ruta(s) del backend no están en specs/openapi.yaml:`);
    for (const r of sinDocumentar) console.error(`   ${r.metodo.toUpperCase().padEnd(6)} ${r.ruta}`);
    process.exit(1);
  }
  if (noPlanificadas.length) {
    console.error(`✖ ${noPlanificadas.length} operación(es) del spec no existen en el backend. Implementalas o márcalas con "x-estado: planificado".`);
    process.exit(1);
  }
  console.log(`✔ Las ${totalCodigo} rutas del backend están documentadas en specs/openapi.yaml.`);
  process.exit(0);
}
