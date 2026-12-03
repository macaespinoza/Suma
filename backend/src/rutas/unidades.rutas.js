// =============================================================================
// SUMA — Rutas de Unidades Vecinales
// Endpoints CRUD para unidades (departamentos, casas) dentro de condominios.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/unidades.controlador.js';
import {
  paramUnidad, condominioDesdeBody, soloAdmin, personalCondominio,
} from '../middlewares/autorizacion.js';
import { validar } from '../middlewares/validacion.js';
import { esquemaCrearUnidad, esquemaActualizarUnidad, esquemaCrearUnidadesLote } from '../validaciones/unidades.validacion.js';

const router = Router();

// :id es una unidad: se resuelve su condominio y se verifica membresía.
router.param('id', paramUnidad);

/**
 * GET /api/v1/unidades/:id/detalle
 * Obtiene el detalle completo de una unidad (autónomo, sin necesitar condominioId).
 */
router.get('/:id/detalle', personalCondominio, controlador.obtenerDetalleStandalone);

/**
 * GET /api/v1/unidades/:id
 * Obtiene una unidad vecinal por su ID.
 */
router.get('/:id', personalCondominio, controlador.obtenerPorId);

/**
 * POST /api/v1/unidades/lote
 * Crea múltiples unidades vecinales en lote.
 */
router.post('/lote', validar(esquemaCrearUnidadesLote, 'body'), condominioDesdeBody, soloAdmin, controlador.crearLote);

/**
 * POST /api/v1/unidades
 * Crea una nueva unidad vecinal.
 */
router.post('/', validar(esquemaCrearUnidad, 'body'), condominioDesdeBody, soloAdmin, controlador.crear);

/**
 * PUT /api/v1/unidades/:id
 * Actualiza una unidad vecinal existente.
 */
router.put('/:id', soloAdmin, validar(esquemaActualizarUnidad, 'body'), condominioDesdeBody, controlador.actualizar);

/**
 * DELETE /api/v1/unidades/:id
 * Desactiva una unidad vecinal (eliminación lógica).
 */
router.delete('/:id', soloAdmin, controlador.desactivar);

export default router;
