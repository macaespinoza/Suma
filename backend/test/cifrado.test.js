// Pruebas unitarias del cifrado AES-256-GCM de credenciales de pasarelas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { cifrar, descifrar, obtenerClaveCifrado } from '../src/utilidades/cifrado.js';

const conClave = (clave, fn) => {
  const anterior = process.env.ENCRYPTION_KEY;
  if (clave === undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY = clave;
  try { return fn(); } finally {
    if (anterior === undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY = anterior;
  }
};

const claveHex = crypto.randomBytes(32).toString('hex');

test('cifra y descifra (ida y vuelta), con IV distinto cada vez', () => conClave(claveHex, () => {
  const a = cifrar('sk_live_ñandú_123');
  const b = cifrar('sk_live_ñandú_123');
  assert.notEqual(a, b);
  assert.ok(!a.includes('sk_live'));
  assert.equal(descifrar(a), 'sk_live_ñandú_123');
}));

test('acepta la clave en base64', () => conClave(crypto.randomBytes(32).toString('base64'), () => {
  assert.equal(descifrar(cifrar('x')), 'x');
}));

test('sin ENCRYPTION_KEY falla (no hay clave de respaldo)', () => conClave(undefined, () => {
  assert.throws(() => obtenerClaveCifrado(), /ENCRYPTION_KEY no está definida/);
  assert.throws(() => cifrar('x'), /ENCRYPTION_KEY/);
}));

test('rechaza claves de largo incorrecto', () => conClave('clave-temporal-para-desarrollo', () => {
  assert.throws(() => obtenerClaveCifrado(), /32 bytes/);
}));

test('detecta datos alterados o cifrados con otra clave', () => {
  const valor = conClave(claveHex, () => cifrar('secreto'));
  conClave(crypto.randomBytes(32).toString('hex'), () => assert.throws(() => descifrar(valor)));
  const partes = valor.split(':');
  partes[3] = Buffer.from('otro').toString('base64');
  conClave(claveHex, () => assert.throws(() => descifrar(partes.join(':'))));
});
