// =============================================================================
// SUMA — Rutas de Dashboard
// Endpoints para el resumen financiero del condominio.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/dashboard.controlador.js';

import { paramCondominio, soloAdmin } from '../middlewares/autorizacion.js';

const router = Router();

// Aislamiento entre condominios: ver middlewares/autorizacion.js.
router.param('condominioId', paramCondominio);

router.get(
  '/:condominioId/dashboard/financiero',
  soloAdmin,
  controlador.obtenerResumenFinanciero
);

export default router;
