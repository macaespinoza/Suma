// =============================================================================
// SUMA — Rutas de Webhooks de Pasarelas de Pago
// Públicas: las invocan Flow / Fintoc / Mercado Pago, no un usuario con sesión.
// Se montan ANTES del middleware de autenticación (ver index.js).
// PENDIENTE: verificar la firma de cada pasarela antes de procesar el payload.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/pagos.controlador.js';
import { validar } from '../middlewares/validacion.js';
import { esquemaWebhook } from '../validaciones/pagos.validacion.js';

const router = Router();

/**
 * POST /api/v1/condominios/webhooks/pagos/:pasarela
 * (misma URL pública que antes de separar este enrutador)
 */
router.post(
  '/pagos/:pasarela',
  validar(esquemaWebhook, 'body'),
  controlador.procesarWebhook
);

export default router;
