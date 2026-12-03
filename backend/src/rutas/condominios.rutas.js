// =============================================================================
// SUMA — Rutas de Condominios
// Endpoints CRUD para la entidad raíz del sistema.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/condominios.controlador.js';
import * as unidadesControlador from '../controladores/unidades.controlador.js';
import { exigirSuperadmin } from '../middlewares/autenticacion.js';
import {
  paramCondominio, paramUnidad, soloAdmin, personalCondominio, miembroCondominio,
} from '../middlewares/autorizacion.js';
import { validar } from '../middlewares/validacion.js';
import { esquemaCrearCondominio, esquemaActualizarCondominio } from '../validaciones/condominios.validacion.js';
import { esquemaActualizarDatosBase, esquemaTitular, esquemaVehiculo, esquemaMascota } from '../validaciones/unidades.validacion.js';

const router = Router();

// Aislamiento: todo :id / :condominioId exige membresía (o superadmin) y toda
// :unidadId debe pertenecer a ese condominio. La autenticación se aplica en index.js.
router.param('id', paramCondominio);
router.param('condominioId', paramCondominio);
router.param('unidadId', paramUnidad);

/**
 * GET /api/v1/condominios
 * Lista todos los condominios activos.
 */
router.get('/', controlador.listar);

/**
 * GET /api/v1/condominios/:id
 * Obtiene un condominio por su ID.
 */
router.get('/:id', miembroCondominio, controlador.obtenerPorId);

/**
 * POST /api/v1/condominios
 * Crea un nuevo condominio.
 */
router.post('/', exigirSuperadmin, validar(esquemaCrearCondominio, 'body'), controlador.crear);

/**
 * PUT /api/v1/condominios/:id
 * Actualiza un condominio existente.
 */
router.put('/:id', soloAdmin, validar(esquemaActualizarCondominio, 'body'), controlador.actualizar);

/**
 * DELETE /api/v1/condominios/:id
 * Desactiva un condominio (eliminación lógica).
 */
router.delete('/:id', exigirSuperadmin, controlador.desactivar);

/**
 * GET /api/v1/condominios/:id/unidades
 * Lista las unidades vecinales de un condominio específico.
 */
router.get('/:id/unidades', personalCondominio, controlador.listarUnidades);

/**
 * GET /api/v1/condominios/:condominioId/unidades/preview-alicuotas
 * Genera vista previa de alícuotas por m2.
 */
router.get('/:condominioId/unidades/preview-alicuotas', soloAdmin, unidadesControlador.previewAlicuotas);

/**
 * POST /api/v1/condominios/:condominioId/unidades/aplicar-alicuotas
 * Aplica el cálculo de alícuotas por m2 a las unidades del condominio.
 */
router.post('/:condominioId/unidades/aplicar-alicuotas', soloAdmin, unidadesControlador.aplicarAlicuotas);

// =============================================================================
// Ficha Administrativa de Unidades — Rutas Anidadas
// =============================================================================

/**
 * GET /api/v1/condominios/:condominioId/unidades/:unidadId
 * Obtiene el detalle completo de una unidad (datos base + titulares + vehículos + mascotas).
 */
router.get('/:condominioId/unidades/:unidadId', personalCondominio, unidadesControlador.obtenerDetalleCompleto);

/**
 * PUT /api/v1/condominios/:condominioId/unidades/:unidadId
 * Actualiza los datos base de una unidad (estacionamiento, bodega).
 */
router.put('/:condominioId/unidades/:unidadId', soloAdmin, validar(esquemaActualizarDatosBase, 'body'), unidadesControlador.actualizarDatosBase);

/**
 * POST /api/v1/condominios/:condominioId/unidades/:unidadId/titulares
 * Añade o reemplaza un titular (propietario o arrendatario).
 */
router.post('/:condominioId/unidades/:unidadId/titulares', soloAdmin, validar(esquemaTitular, 'body'), unidadesControlador.agregarTitular);

/**
 * DELETE /api/v1/condominios/:condominioId/unidades/:unidadId/titulares/:titularId
 * Elimina administrativamente a un titular de la unidad.
 */
router.delete('/:condominioId/unidades/:unidadId/titulares/:titularId', soloAdmin, unidadesControlador.eliminarTitular);

/**
 * POST /api/v1/condominios/:condominioId/unidades/:unidadId/vehiculos
 * Añade un vehículo a la unidad.
 */
router.post('/:condominioId/unidades/:unidadId/vehiculos', soloAdmin, validar(esquemaVehiculo, 'body'), unidadesControlador.agregarVehiculo);

/**
 * DELETE /api/v1/condominios/:condominioId/unidades/:unidadId/vehiculos/:vehiculoId
 * Elimina un vehículo de la unidad.
 */
router.delete('/:condominioId/unidades/:unidadId/vehiculos/:vehiculoId', soloAdmin, unidadesControlador.eliminarVehiculo);

/**
 * POST /api/v1/condominios/:condominioId/unidades/:unidadId/mascotas
 * Añade una mascota a la unidad.
 */
router.post('/:condominioId/unidades/:unidadId/mascotas', soloAdmin, validar(esquemaMascota, 'body'), unidadesControlador.agregarMascota);

/**
 * DELETE /api/v1/condominios/:condominioId/unidades/:unidadId/mascotas/:mascotaId
 * Elimina una mascota de la unidad.
 */
router.delete('/:condominioId/unidades/:unidadId/mascotas/:mascotaId', soloAdmin, unidadesControlador.eliminarMascota);

export default router;
