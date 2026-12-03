// =============================================================================
// SUMA — Rutas de Pasarelas de Pago
// Endpoints para gestionar credenciales de pasarelas de pago.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/pasarelas.controlador.js';

import { paramCondominio, paramPasarela, soloAdmin } from '../middlewares/autorizacion.js';

const router = Router();

// Aislamiento entre condominios: ver middlewares/autorizacion.js.
router.param('condominioId', paramCondominio);
router.param('pasarelaId', paramPasarela);

router.get(
  '/:condominioId/pasarelas',
  soloAdmin,
  controlador.listar
);

router.post(
  '/:condominioId/pasarelas',
  soloAdmin,
  controlador.guardarCredenciales
);

router.patch(
  '/:condominioId/pasarelas/:pasarelaId',
  soloAdmin,
  controlador.cambiarEstado
);

export default router;
