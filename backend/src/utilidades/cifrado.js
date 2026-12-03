// =============================================================================
// SUMA — Cifrado de Secretos (AES-256-GCM)
// Usado para credenciales de pasarelas de pago (Credenciales_Pago_Condominio).
//
// La clave se lee de ENCRYPTION_KEY: 32 bytes en hex (64 caracteres) o base64.
// Generar con:  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
// No existe clave de respaldo: sin ENCRYPTION_KEY válida el servidor no arranca.
// =============================================================================

import crypto from 'node:crypto';

const ALGORITMO = 'aes-256-gcm';
const VERSION = 'v1';
const LARGO_IV = 12;

/**
 * Decodifica y valida ENCRYPTION_KEY. Lanza un Error si falta o es inválida.
 * @returns {Buffer} Clave de 32 bytes.
 */
export const obtenerClaveCifrado = () => {
  const valor = process.env.ENCRYPTION_KEY?.trim();
  if (!valor) {
    throw new Error('ENCRYPTION_KEY no está definida. Es obligatoria para cifrar credenciales de pasarelas.');
  }
  const clave = /^[0-9a-f]{64}$/i.test(valor)
    ? Buffer.from(valor, 'hex')
    : Buffer.from(valor, 'base64');
  if (clave.length !== 32) {
    throw new Error('ENCRYPTION_KEY debe ser de 32 bytes (64 caracteres hex o base64 de 32 bytes).');
  }
  return clave;
};

/**
 * Cifra un texto. Formato de salida: "v1:<iv>:<tag>:<cifrado>" (base64).
 * @param {string} texto
 * @returns {string}
 */
export const cifrar = (texto) => {
  const iv = crypto.randomBytes(LARGO_IV);
  const cifrador = crypto.createCipheriv(ALGORITMO, obtenerClaveCifrado(), iv);
  const cifrado = Buffer.concat([cifrador.update(String(texto), 'utf8'), cifrador.final()]);
  const tag = cifrador.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), cifrado.toString('base64')].join(':');
};

/**
 * Descifra un valor producido por cifrar(). Lanza un Error si fue alterado
 * o si se cifró con otra clave.
 * @param {string} valor
 * @returns {string}
 */
export const descifrar = (valor) => {
  const partes = String(valor).split(':');
  if (partes.length !== 4 || partes[0] !== VERSION) {
    throw new Error('Formato de dato cifrado no reconocido.');
  }
  const [, iv, tag, cifrado] = partes.map((p, i) => (i === 0 ? p : Buffer.from(p, 'base64')));
  const descifrador = crypto.createDecipheriv(ALGORITMO, obtenerClaveCifrado(), iv);
  descifrador.setAuthTag(tag);
  return Buffer.concat([descifrador.update(cifrado), descifrador.final()]).toString('utf8');
};
