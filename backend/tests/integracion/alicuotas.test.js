// =============================================================================
// Tests de integración: cálculo de alícuotas por m² (Ley 21.442)
// Cubre repositorios/unidades.repositorio.js y servicios/unidades.servicio.js
// tal como están, contra PostgreSQL real.
// =============================================================================

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  opcionesSuite, hayBaseDeDatos, cargarBaseDeDatos, crearCondominio, crearUnidades,
  limpiarCondominio, cerrarBaseDeDatos,
} from './ayudantes.js';

const sumar = (valores) => valores.reduce((a, b) => a + b, 0);
const redondear4 = (n) => Math.round(n * 10_000) / 10_000;

describe('Alícuotas por metros cuadrados', opcionesSuite, () => {
  let repositorio;
  let servicio;
  const condominios = [];

  before(async () => {
    if (!hayBaseDeDatos) return;
    repositorio = await import('../../src/repositorios/unidades.repositorio.js');
    servicio = await import('../../src/servicios/unidades.servicio.js');
  });

  after(async () => {
    for (const id of condominios) await limpiarCondominio(id);
    await cerrarBaseDeDatos();
  });

  const nuevoCondominio = async (unidades) => {
    const condominio = await crearCondominio();
    condominios.push(condominio.id);
    const creadas = await crearUnidades(condominio.id, unidades);
    return { condominio, creadas };
  };

  it('reparte proporcionalmente a los m² y suma exactamente 1.0000', async () => {
    const { condominio } = await nuevoCondominio([
      { numero: '101', metros_cuadrados: 50 },
      { numero: '102', metros_cuadrados: 75 },
      { numero: '103', metros_cuadrados: 125 },
    ]);
    const resultado = await repositorio.calcularAlicuotasPorM2(condominio.id);

    assert.equal(resultado.total_m2, 250);
    assert.equal(resultado.unidades_sin_m2, 0);
    assert.equal(resultado.suma_alicuotas, '1.0000');
    assert.deepEqual(resultado.preview.map((u) => u.nueva_alicuota), [0.2, 0.3, 0.5]);
  });

  it('ajusta el redondeo en la última unidad cuando la división no es exacta', async () => {
    // 3 unidades iguales: 0.3333 × 3 = 0.9999 → la última debe absorber 0.0001.
    const { condominio } = await nuevoCondominio([
      { numero: '1', metros_cuadrados: 60 },
      { numero: '2', metros_cuadrados: 60 },
      { numero: '3', metros_cuadrados: 60 },
    ]);
    const { preview, suma_alicuotas } = await repositorio.calcularAlicuotasPorM2(condominio.id);

    assert.equal(suma_alicuotas, '1.0000');
    assert.deepEqual(preview.map((u) => u.nueva_alicuota), [0.3333, 0.3333, 0.3334]);
    assert.equal(redondear4(sumar(preview.map((u) => u.nueva_alicuota))), 1);
  });

  it('cada alícuota tiene como máximo 4 decimales (cabe en DECIMAL(5,4))', async () => {
    const m2 = [37.5, 42.25, 58.1, 61.9, 73.33, 88.8, 91.15];
    const { condominio } = await nuevoCondominio(m2.map((metros, i) => ({ numero: `${i + 1}`, metros_cuadrados: metros })));
    const { preview, suma_alicuotas } = await repositorio.calcularAlicuotasPorM2(condominio.id);

    assert.equal(suma_alicuotas, '1.0000');
    for (const u of preview) {
      assert.equal(redondear4(u.nueva_alicuota), u.nueva_alicuota, `${u.numero}: ${u.nueva_alicuota}`);
    }
  });

  it('si falta m² en alguna unidad, la informa y no fuerza la suma a 1', async () => {
    const { condominio } = await nuevoCondominio([
      { numero: '1', metros_cuadrados: 100, alicuota: 0.5 },
      { numero: '2', metros_cuadrados: null, alicuota: 0.5 },
    ]);
    const resultado = await repositorio.calcularAlicuotasPorM2(condominio.id);

    assert.equal(resultado.unidades_sin_m2, 1);
    // La unidad sin m² conserva su alícuota actual en la previsualización.
    assert.equal(resultado.preview.find((u) => u.numero === '2').nueva_alicuota, 0.5);
  });

  it('ignora unidades inactivas', async () => {
    const { condominio, creadas } = await nuevoCondominio([
      { numero: '1', metros_cuadrados: 100 },
      { numero: '2', metros_cuadrados: 100 },
    ]);
    const { consultar } = await cargarBaseDeDatos();
    await consultar('UPDATE Unidades_Vecinales SET activo = FALSE WHERE id = $1', [creadas[1].id]);

    const { preview, total_m2 } = await repositorio.calcularAlicuotasPorM2(condominio.id);
    assert.equal(total_m2, 100);
    assert.deepEqual(preview.map((u) => u.nueva_alicuota), [1]);
  });

  it('aplicarAlicuotasCalculadas guarda los valores cuando suman 1', async () => {
    const { condominio } = await nuevoCondominio([
      { numero: '1', metros_cuadrados: 60 },
      { numero: '2', metros_cuadrados: 60 },
      { numero: '3', metros_cuadrados: 60 },
    ]);
    const { preview } = await repositorio.calcularAlicuotasPorM2(condominio.id);
    await repositorio.aplicarAlicuotasCalculadas(condominio.id, preview);

    const { consultar } = await cargarBaseDeDatos();
    const { rows } = await consultar(
      'SELECT numero, alicuota FROM Unidades_Vecinales WHERE condominio_id = $1 ORDER BY numero',
      [condominio.id]
    );
    assert.deepEqual(rows.map((r) => r.alicuota), ['0.3333', '0.3333', '0.3334']);
  });

  it('aplicarAlicuotasCalculadas rechaza y no guarda nada si la suma no es 1', async () => {
    const { condominio, creadas } = await nuevoCondominio([
      { numero: '1', alicuota: 0.5 },
      { numero: '2', alicuota: 0.5 },
    ]);
    await assert.rejects(
      repositorio.aplicarAlicuotasCalculadas(condominio.id, [
        { id: creadas[0].id, nueva_alicuota: 0.6 },
        { id: creadas[1].id, nueva_alicuota: 0.6 },
      ]),
      /no es exactamente 1/
    );
    const { consultar } = await cargarBaseDeDatos();
    const { rows } = await consultar('SELECT alicuota FROM Unidades_Vecinales WHERE condominio_id = $1', [condominio.id]);
    assert.deepEqual(rows.map((r) => r.alicuota), ['0.5000', '0.5000']);
  });

  it('crearLote rechaza unidades cuya suma de alícuotas supera el 100%', async () => {
    const { condominio } = await nuevoCondominio([{ numero: '1', alicuota: 0.7 }]);
    await assert.rejects(
      servicio.crearLote(condominio.id, [{ bloque_edificio: 'A', numero: '2', alicuota: 0.4 }]),
      (error) => error.codigoEstado === 400 || error.statusCode === 400 || /100%/.test(error.message)
    );
  });

  it('crearLote acepta completar exactamente el 100%', async () => {
    const { condominio } = await nuevoCondominio([{ numero: '1', alicuota: 0.6 }]);
    const creadas = await servicio.crearLote(condominio.id, [{ bloque_edificio: 'A', numero: '2', alicuota: 0.4 }]);
    assert.equal(creadas.length, 1);
  });
});
