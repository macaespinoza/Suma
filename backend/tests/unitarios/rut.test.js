// =============================================================================
// Tests unitarios: validación de RUT chileno (Módulo 11) — utilidades/rut.js
// =============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validarRut, formatearRut } from '../../src/utilidades/rut.js';

/** Calcula el DV esperado de forma independiente para generar casos. */
const dvEsperado = (cuerpo) => {
  let suma = 0;
  let factor = 2;
  for (const digito of String(cuerpo).split('').reverse()) {
    suma += Number(digito) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
};

describe('validarRut (Módulo 11)', () => {
  const validos = [
    '12345678-5',
    '11.111.111-1',
    '76123456-0', // RUT de comunidad usado en seed.sql
    '1000005-K', // DV K, cuerpo de 7 dígitos
    '1000005-k', // K minúscula se normaliza
    ' 12.345.678-5 ', // espacios alrededor
  ];
  for (const rut of validos) {
    it(`acepta ${JSON.stringify(rut)}`, () => assert.equal(validarRut(rut), true));
  }

  const invalidos = [
    ['DV incorrecto', '12345678-9'],
    ['DV K donde corresponde dígito', '12345678-K'],
    ['sin guion', '123456785'],
    ['cuerpo de 6 dígitos', '123456-0'],
    ['cuerpo de 9 dígitos', '123456789-2'],
    ['letras en el cuerpo', '1234567A-5'],
    ['cadena vacía', ''],
    ['null', null],
    ['undefined', undefined],
    ['número en vez de string', 123456785],
  ];
  for (const [motivo, rut] of invalidos) {
    it(`rechaza ${motivo}`, () => assert.equal(validarRut(rut), false));
  }

  it('coincide con el algoritmo de referencia para 2.000 RUT generados', () => {
    for (let i = 0; i < 2000; i++) {
      const cuerpo = 1_000_000 + Math.floor(Math.random() * 98_999_999);
      const dv = dvEsperado(cuerpo);
      assert.equal(validarRut(`${cuerpo}-${dv}`), true, `${cuerpo}-${dv} debería ser válido`);
      const dvMalo = dv === '0' ? '1' : '0';
      assert.equal(validarRut(`${cuerpo}-${dvMalo}`), false, `${cuerpo}-${dvMalo} debería ser inválido`);
    }
  });

  // Hallazgo: el JSDoc de validarRut dice que '00000000-0' es inválido, pero
  // matemáticamente pasa el Módulo 11 (suma 0 → DV 0). La función SQL validar_rut
  // también lo acepta. Queda marcado como pendiente hasta decidir la regla de negocio.
  it('rechaza el RUT de relleno 00000000-0', { todo: 'Decidir si se bloquean RUT de relleno (hoy se aceptan en JS y SQL)' }, () => {
    assert.equal(validarRut('00000000-0'), false);
  });
});

describe('formatearRut', () => {
  it('quita puntos y espacios y pasa el DV a mayúscula', () => {
    assert.equal(formatearRut(' 1.000.005-k '), '1000005-K');
  });
  it('devuelve el valor tal cual si no es string', () => {
    assert.equal(formatearRut(null), null);
    assert.equal(formatearRut(undefined), undefined);
  });
});
