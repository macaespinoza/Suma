// =============================================================================
// SUMA — Validación de Variables de Entorno al Arranque
// Falla rápido si falta configuración de seguridad obligatoria.
// =============================================================================

import { obtenerClaveCifrado } from '../utilidades/cifrado.js';

/**
 * Lanza un Error con todos los problemas encontrados.
 */
export const validarEntorno = () => {
  const problemas = [];

  try {
    obtenerClaveCifrado();
  } catch (error) {
    problemas.push(error.message);
  }

  if (process.env.NODE_ENV === 'production' && process.env.AUTH_DEV_BYPASS === 'true') {
    problemas.push('AUTH_DEV_BYPASS=true no está permitido con NODE_ENV=production.');
  }

  if (process.env.AUTH_DEV_BYPASS !== 'true' && !process.env.FIREBASE_PROJECT_ID
      && !process.env.GOOGLE_CLOUD_PROJECT) {
    problemas.push('FIREBASE_PROJECT_ID es obligatoria para verificar tokens de Firebase Auth.');
  }

  if (problemas.length > 0) {
    throw new Error(`Configuración inválida:\n  - ${problemas.join('\n  - ')}`);
  }
};
