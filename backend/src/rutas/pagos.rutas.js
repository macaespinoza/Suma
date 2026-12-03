// =============================================================================
// SUMA — Rutas de Pagos
// Endpoints para gestión de pagos manuales y transacciones de pasarela.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/pagos.controlador.js';
import { validar } from '../middlewares/validacion.js';
import { esquemaIniciarTransaccion } from '../validaciones/pagos.validacion.js';
import { esquemaRegistrarPago } from '../validaciones/gastos.validacion.js';

import { paramCobro, paramCondominio, paramTransaccion, soloAdmin } from '../middlewares/autorizacion.js';

const router = Router();

// Aislamiento entre condominios: ver middlewares/autorizacion.js.
router.param('condominioId', paramCondominio);
router.param('cobroId', paramCobro);
router.param('transaccionId', paramTransaccion);

router.post(
  '/:condominioId/cobros/:cobroId/pagos',
  soloAdmin,
  validar(esquemaRegistrarPago, 'body'),
  controlador.registrarPagoManual
);

router.get(
  '/:condominioId/pagos',
  soloAdmin,
  controlador.listarPagos
);

router.post(
  '/:condominioId/cobros/:cobroId/transacciones',
  soloAdmin,
  validar(esquemaIniciarTransaccion, 'body'),
  controlador.iniciarTransaccion
);

router.get(
  '/:condominioId/transacciones/:transaccionId',
  soloAdmin,
  controlador.obtenerDetalleTransaccion
);

export default router;
