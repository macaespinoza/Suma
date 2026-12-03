// =============================================================================
// Tests de integración: estado de las migraciones versionadas.
// CI ejecuta `npm run migrar` sobre una base vacía antes de los tests; aquí se
// verifica que todas quedaron registradas y que ningún archivo cambió.
// =============================================================================

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { opcionesSuite, cargarBaseDeDatos, cerrarBaseDeDatos } from './ayudantes.js';

describe('Migraciones', opcionesSuite, () => {
  after(cerrarBaseDeDatos);

  it('no quedan migraciones pendientes y los checksums coinciden', async () => {
    await cargarBaseDeDatos();
    const { migrar } = await import('../../scripts/migrar.js');
    const { pendientes } = await migrar({ modo: 'estado', registro: () => {} });
    assert.deepEqual(pendientes, []);
  });

  it('el esquema tiene las columnas que usa el backend', async () => {
    const { consultar } = await cargarBaseDeDatos();
    const { rows } = await consultar(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND (table_name, column_name) IN (
         ('condominios', 'porcentaje_fondo_reserva'), ('condominios', 'saldo_fondo_reserva'),
         ('unidades_vecinales', 'metros_cuadrados'), ('unidades_vecinales', 'tiene_estacionamiento'),
         ('unidades_vecinales', 'numero_bodega'))`
    );
    assert.equal(rows.length, 5, JSON.stringify(rows));
  });
});
