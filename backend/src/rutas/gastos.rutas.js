// =============================================================================
// SUMA — Rutas de Gastos Comunes
// Endpoints para la gestión de gastos, egresos y cobranza del portal administrativo.
// =============================================================================

import { Router } from 'express';
import * as controlador from '../controladores/gastos.controlador.js';
import * as importacionControlador from '../controladores/importacionExcel.controlador.js';
import upload from '../middlewares/upload.js';
import uploadRespaldo from '../middlewares/uploadRespaldo.js';
import { validar } from '../middlewares/validacion.js';
import {
  esquemaCrearGasto,
  esquemaActualizarGasto,
  esquemaAgregarEgreso,
  esquemaActualizarEstadoCobro
} from '../validaciones/gastos.validacion.js';

import { paramCobro, paramCondominio, paramGasto, soloAdmin } from '../middlewares/autorizacion.js';

const router = Router();

// Aislamiento entre condominios: ver middlewares/autorizacion.js.
router.param('id', paramCondominio);
router.param('condominioId', paramCondominio);
router.param('gastoId', paramGasto);
router.param('cobroId', paramCobro);

router.get('/:id/gastos', soloAdmin, controlador.listar);

router.post('/:id/gastos', soloAdmin, validar(esquemaCrearGasto, 'body'), controlador.crear);

router.get('/:condominioId/gastos/:gastoId/liquidacion', soloAdmin, controlador.generarLiquidacionPdf);

router.get('/:condominioId/gastos/:gastoId', soloAdmin, controlador.obtenerDetalle);

router.patch('/:condominioId/gastos/:gastoId', soloAdmin, validar(esquemaActualizarGasto, 'body'), controlador.actualizar);

router.delete('/:condominioId/gastos/:gastoId', soloAdmin, controlador.eliminar);

router.post('/:condominioId/gastos/:gastoId/publicar', soloAdmin, controlador.publicar);

router.post('/:condominioId/gastos/:gastoId/despublicar', soloAdmin, controlador.despublicar);

router.post('/:condominioId/gastos/:gastoId/egresos/importar',
  soloAdmin,
  upload.single('archivo'),
  importacionControlador.parsearYPreview
);

router.post('/:condominioId/gastos/:gastoId/egresos/importar/confirmar',
  soloAdmin,
  importacionControlador.confirmarImportacion
);

router.post('/:condominioId/gastos/:gastoId/subir-respaldo',
  soloAdmin,
  uploadRespaldo.single('archivo'),
  controlador.subirRespaldo
);

router.get('/:condominioId/gastos/:gastoId/egresos', soloAdmin, controlador.listarEgresos);

router.post('/:condominioId/gastos/:gastoId/egresos', soloAdmin, validar(esquemaAgregarEgreso, 'body'), controlador.agregarEgreso);

router.patch('/:condominioId/gastos/:gastoId/egresos/:egresoId', soloAdmin, validar(esquemaAgregarEgreso, 'body'), controlador.actualizarEgreso);

router.delete('/:condominioId/gastos/:gastoId/egresos/:egresoId', soloAdmin, controlador.eliminarEgreso);

router.get('/:condominioId/gastos/:gastoId/cobros', soloAdmin, controlador.listarCobros);


router.get('/:condominioId/cobros/:cobroId', soloAdmin, controlador.obtenerDetalleCobro);

router.patch('/:condominioId/cobros/:cobroId/estado', soloAdmin, validar(esquemaActualizarEstadoCobro, 'body'), controlador.actualizarEstadoCobro);

export default router;
