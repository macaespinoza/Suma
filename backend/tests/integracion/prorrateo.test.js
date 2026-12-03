// =============================================================================
// Tests de integración: prorrateo de gastos comunes por alícuota
// Cubre repositorios/cobros.repositorio.js (crearCobrosPorGasto) y
// servicios/gastos.servicio.js (publicarGasto) tal como están, contra PostgreSQL.
//
// Reglas que se verifican:
//   - En CLP no hay decimales: cada cobro es un entero.
//   - La suma de los cobros es EXACTAMENTE el total de gastos + fondo de reserva
//     (la diferencia de redondeo la absorbe la última unidad).
//   - Cada unidad paga total × alícuota, con a lo más $1 de diferencia por redondeo
//     (salvo la última, que absorbe el ajuste).
//   - La deuda impaga de meses anteriores se arrastra como saldo_anterior.
// =============================================================================

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  opcionesSuite, hayBaseDeDatos, cargarBaseDeDatos, crearCondominio, crearUnidades, crearGasto,
  limpiarCondominio, cerrarBaseDeDatos,
} from './ayudantes.js';

const sumar = (valores) => valores.reduce((a, b) => a + b, 0);

describe('Prorrateo de gastos comunes', opcionesSuite, () => {
  let cobrosRepo;
  let gastosServicio;
  const condominios = [];

  before(async () => {
    if (!hayBaseDeDatos) return;
    cobrosRepo = await import('../../src/repositorios/cobros.repositorio.js');
    gastosServicio = await import('../../src/servicios/gastos.servicio.js');
  });

  after(async () => {
    for (const id of condominios) await limpiarCondominio(id);
    await cerrarBaseDeDatos();
  });

  /** Crea condominio + unidades con las alícuotas dadas y devuelve las filas de unidades. */
  const escenario = async (alicuotas) => {
    const condominio = await crearCondominio();
    condominios.push(condominio.id);
    const unidades = await crearUnidades(
      condominio.id,
      alicuotas.map((alicuota, i) => ({ numero: String(101 + i).padStart(3, '0'), alicuota }))
    );
    return { condominio, unidades };
  };

  it('reparte un total exacto sin perder ni inventar pesos', async () => {
    const { condominio, unidades } = await escenario([0.2, 0.3, 0.5]);
    const gasto = await crearGasto(condominio.id, { totalGastos: 1_000_000 });
    const cobros = await cobrosRepo.crearCobrosPorGasto(gasto.id, unidades, 1_000_000, 0);

    assert.deepEqual(cobros.map((c) => Number(c.monto_cobrado)), [200_000, 300_000, 500_000]);
  });

  it('cuando hay redondeo, la suma sigue siendo exacta y todo es entero (CLP)', async () => {
    const { condominio, unidades } = await escenario([0.3333, 0.3333, 0.3334]);
    const total = 1_234_567;
    const fondo = 61_729;
    const gasto = await crearGasto(condominio.id, { totalGastos: total, fondoReserva: fondo });
    const cobros = await cobrosRepo.crearCobrosPorGasto(gasto.id, unidades, total, fondo);
    const montos = cobros.map((c) => Number(c.monto_cobrado));

    for (const monto of montos) assert.ok(Number.isInteger(monto), `${monto} no es entero`);
    assert.equal(sumar(montos), total + fondo);
  });

  it('cada unidad paga su alícuota con a lo más $1 de diferencia (salvo el ajuste final)', async () => {
    const alicuotas = [0.0712, 0.0845, 0.1033, 0.1187, 0.1291, 0.1402, 0.1611, 0.1919];
    assert.equal(Math.round(sumar(alicuotas) * 10_000), 10_000);
    const { condominio, unidades } = await escenario(alicuotas);
    const total = 3_456_789;
    const gasto = await crearGasto(condominio.id, { totalGastos: total });
    const cobros = await cobrosRepo.crearCobrosPorGasto(gasto.id, unidades, total, 0);

    cobros.slice(0, -1).forEach((cobro, i) => {
      const esperado = total * alicuotas[i];
      assert.ok(Math.abs(Number(cobro.monto_cobrado) - esperado) <= 1, `unidad ${i}: ${cobro.monto_cobrado} vs ${esperado}`);
    });
    // La última absorbe el ajuste: con alícuotas que suman 1, el ajuste es pequeño.
    const ultimo = cobros.at(-1);
    assert.ok(Math.abs(Number(ultimo.monto_cobrado) - total * alicuotas.at(-1)) <= alicuotas.length);
    assert.equal(sumar(cobros.map((c) => Number(c.monto_cobrado))), total);
  });

  it('prorratea también el fondo de reserva por alícuota', async () => {
    const { condominio, unidades } = await escenario([0.25, 0.75]);
    const gasto = await crearGasto(condominio.id, { totalGastos: 400_000, fondoReserva: 40_000 });
    const cobros = await cobrosRepo.crearCobrosPorGasto(gasto.id, unidades, 400_000, 40_000);

    assert.deepEqual(cobros.map((c) => Number(c.monto_cobrado)), [110_000, 330_000]);
  });

  it('arrastra como saldo_anterior la deuda impaga del mes previo', async () => {
    const { condominio, unidades } = await escenario([0.5, 0.5]);
    const enero = await crearGasto(condominio.id, { mesAnio: '2026-01-01', totalGastos: 100_000 });
    await cobrosRepo.crearCobrosPorGasto(enero.id, unidades, 100_000, 0);

    // La unidad 101 paga enero completo; la 102 abona solo $20.000.
    const { consultar } = await cargarBaseDeDatos();
    const { rows: cobrosEnero } = await consultar(
      'SELECT id, unidad_id FROM Cobros_Unidad WHERE gasto_comun_mes_id = $1', [enero.id]
    );
    const cobroDe = (unidadId) => cobrosEnero.find((c) => c.unidad_id === unidadId).id;
    await consultar('INSERT INTO Pagos_Registrados (cobro_unidad_id, monto_pagado) VALUES ($1, 50000)', [cobroDe(unidades[0].id)]);
    await consultar("UPDATE Cobros_Unidad SET estado_pago = 'pagado' WHERE id = $1", [cobroDe(unidades[0].id)]);
    await consultar('INSERT INTO Pagos_Registrados (cobro_unidad_id, monto_pagado) VALUES ($1, 20000)', [cobroDe(unidades[1].id)]);

    const febrero = await crearGasto(condominio.id, { mesAnio: '2026-02-01', totalGastos: 100_000 });
    const cobrosFebrero = await cobrosRepo.crearCobrosPorGasto(febrero.id, unidades, 100_000, 0);

    assert.deepEqual(cobrosFebrero.map((c) => Number(c.saldo_anterior)), [0, 30_000]);
    assert.deepEqual(cobrosFebrero.map((c) => Number(c.total_a_pagar)), [50_000, 80_000]);
  });

  it('publicarGasto genera un cobro por unidad activa, cuadra el total y suma al fondo de reserva', async () => {
    const { condominio } = await escenario([0.3333, 0.3333, 0.3334]);
    const gasto = await crearGasto(condominio.id, { totalGastos: 900_001, fondoReserva: 45_000 });

    const resultado = await gastosServicio.publicarGasto(gasto.id);

    assert.equal(resultado.gasto.estado, 'publicado');
    assert.equal(resultado.cobros_generados, 3);
    assert.equal(sumar(resultado.detalle_cobros.map((c) => c.monto_cobrado)), 945_001);

    const { consultar } = await cargarBaseDeDatos();
    const { rows } = await consultar('SELECT saldo_fondo_reserva FROM Condominios WHERE id = $1', [condominio.id]);
    assert.equal(Number(rows[0].saldo_fondo_reserva), 45_000);
  });

  it('publicarGasto rechaza publicar dos veces', async () => {
    const { condominio } = await escenario([1]);
    const gasto = await crearGasto(condominio.id, { totalGastos: 10_000 });
    await gastosServicio.publicarGasto(gasto.id);
    await assert.rejects(gastosServicio.publicarGasto(gasto.id), /ya está publicado/);
  });

  // Riesgo detectado: si las alícuotas del condominio no suman 1 (p. ej. faltan
  // unidades por cargar), la última unidad absorbe TODA la diferencia. Con
  // alícuotas que suman 0,90 y un total de $1.000.000, la última unidad paga
  // $100.000 de más. Hoy publicarGasto no lo impide.
  it('publicarGasto se niega si las alícuotas no suman 100%', { todo: 'Regla de negocio pendiente: bloquear o advertir' }, async () => {
    const { condominio } = await escenario([0.3, 0.3, 0.3]);
    const gasto = await crearGasto(condominio.id, { totalGastos: 1_000_000 });
    await assert.rejects(gastosServicio.publicarGasto(gasto.id));
  });
});
