// =============================================================================
// SUMA — Middleware de Autenticación (Firebase JWT)
// Verifica el token Bearer de Firebase Authentication y carga el usuario de
// PostgreSQL junto con sus membresías por condominio.
// =============================================================================

import { authAdmin } from '../config/firebase.js';
import * as usuariosRepo from '../repositorios/usuarios.repositorio.js';
import * as membresiasRepo from '../repositorios/membresias.repositorio.js';

const responder = (res, codigo, mensaje) => res.status(codigo).json({
  exito: false,
  error: { codigo, mensaje },
});

/**
 * Modo de desarrollo local: el frontend en `next dev` usa un token simulado
 * (ver frontend/src/lib/auth-mock.js). Solo se acepta si AUTH_DEV_BYPASS=true
 * y NODE_ENV no es 'production'. El token se asocia al usuario cuyo
 * firebase_uid está en AUTH_DEV_FIREBASE_UID.
 */
export const TOKEN_DEV = 'dev-mock-token-12345';

export const bypassDevActivo = () =>
  process.env.AUTH_DEV_BYPASS === 'true' && process.env.NODE_ENV !== 'production';

const decodificarToken = async (token) => {
  if (bypassDevActivo() && token === TOKEN_DEV) {
    return {
      uid: process.env.AUTH_DEV_FIREBASE_UID || 'firebase_uid_admin_001',
      email: process.env.AUTH_DEV_EMAIL || 'maria.fernandez@email.cl',
    };
  }
  return authAdmin.verifyIdToken(token);
};

/**
 * Verifica el token de Firebase (header Authorization: Bearer <token>).
 *
 * Adjunta a la request:
 *   - req.usuario:   claims del token ({ firebaseUid, email, ... }).
 *   - req.usuarioBD: usuario de PostgreSQL con `membresias` y `es_superadmin`,
 *                    o null si aún no completó su registro.
 */
export const verificarAutenticacion = async (req, res, next) => {
  const encabezadoAuth = req.headers.authorization;

  if (!encabezadoAuth || !encabezadoAuth.startsWith('Bearer ')) {
    return responder(res, 401, 'Token de autenticación no proporcionado.');
  }

  let tokenDecodificado;
  try {
    tokenDecodificado = await decodificarToken(encabezadoAuth.slice('Bearer '.length).trim());
  } catch (error) {
    const mensaje = error.code === 'auth/id-token-expired'
      ? 'Token expirado. Por favor, inicia sesión nuevamente.'
      : 'Token de autenticación inválido.';
    return responder(res, 401, mensaje);
  }

  req.usuario = {
    ...tokenDecodificado,
    firebaseUid: tokenDecodificado.uid,
    email: tokenDecodificado.email,
  };

  // Errores de base de datos se delegan al manejador global (500), no son 401.
  try {
    const usuarioBD = await usuariosRepo.obtenerPorFirebaseUid(tokenDecodificado.uid);
    if (usuarioBD) {
      usuarioBD.es_superadmin = usuarioBD.es_superadmin === true;
      usuarioBD.membresias = await membresiasRepo.listarPorUsuario(usuarioBD.id);
    }
    req.usuarioBD = usuarioBD;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Exige que el usuario autenticado tenga registro en PostgreSQL.
 * Debe usarse DESPUÉS de verificarAutenticacion.
 */
export const exigirUsuarioRegistrado = (req, res, next) => {
  if (!req.usuarioBD) {
    return responder(res, 403, 'Debes completar tu registro antes de usar la plataforma.');
  }
  next();
};

/**
 * Solo operadores de la plataforma (Usuarios.es_superadmin).
 */
export const exigirSuperadmin = (req, res, next) => {
  if (!req.usuarioBD?.es_superadmin) {
    return responder(res, 403, 'No tienes permisos para acceder a este recurso.');
  }
  next();
};
