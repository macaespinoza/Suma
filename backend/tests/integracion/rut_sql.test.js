// =============================================================================
// Tests de integración: la función SQL validar_rut() y el dominio dominio_rut
// deben dar el mismo resultado que utilidades/rut.js (son "espejo").
// =============================================================================

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { validarRut } from '../../src/utilidades/rut.js';
import { opcionesSuite, cargarBaseDeDatos, cerrarBaseDeDatos, crearCondominio, limpiarCondominio } from './ayudantes.js';

describe('validar_rut() en PostgreSQL', opcionesSuite, () => {
  after(cerrarBaseDeDatos);

  it('coincide con validarRut() de JavaScript en casos válidos, inválidos y bordes', async () => {
    const { consultar } = await cargarBaseDeDatos();
    const casos = [
      '12345678-5', '12.345.678-5', '11.111.111-1', '76123456-0', '1000005-K', '1000005-k',
      '12345678-9', '12345678-K', '123456785', '123456-0', '123456789-2', '1234567A-5', '',
    ];
    // Más 500 RUT aleatorios con DV correcto e incorrecto.
    for (let i = 0; i < 250; i++) {
      const cuerpo = 1_000_000 + Math.floor(Math.random() * 98_999_999);
      for (const dv of ['0', '1', '5', 'K']) casos.push(`${cuerpo}-${dv}`);
    }
    const { rows } = await consultar(
      'SELECT rut, validar_rut(rut) AS valido FROM unnest($1::varchar[]) AS rut', [casos]
    );
    for (const { rut, valido } of rows) {
      assert.equal(valido, validarRut(rut), `Difieren para ${JSON.stringify(rut)}: SQL=${valido}, JS=${validarRut(rut)}`);
    }
  });

  it('dominio_rut rechaza un RUT inválido al insertar', async () => {
    const { consultar } = await cargarBaseDeDatos();
    await assert.rejects(
      consultar("INSERT INTO Condominios (nombre, direccion, rut_comunidad) VALUES ('X', 'Y', '12345678-9')"),
      /dominio_rut/
    );
  });

  it('dominio_rut permite RUT nulo en columnas opcionales (migración 0002)', async () => {
    const condominio = await crearCondominio(); // rut_comunidad = NULL
    assert.equal(condominio.rut_comunidad, null);
    await limpiarCondominio(condominio.id);
  });
});
