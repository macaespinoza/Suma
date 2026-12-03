// =============================================================================
// SUMA — Enrutador Principal
// Monta todos los sub-enrutadores bajo /api/v1.
// =============================================================================

import { Router } from 'express';
import rutasCondominios from './condominios.rutas.js';
import rutasUnidades from './unidades.rutas.js';
import rutasUsuarios from './usuarios.rutas.js';
import rutasGastos from './gastos.rutas.js';
import rutasPagos from './pagos.rutas.js';
import rutasDashboard from './dashboard.rutas.js';
import rutasPasarelas from './pasarelas.rutas.js';
import rutasWebhooks from './webhooks.rutas.js';
import { verificarAutenticacion, exigirUsuarioRegistrado } from '../middlewares/autenticacion.js';

const enrutador = Router();

// ---------------------------------------------------------------------------
// Rutas públicas (sin token)
// ---------------------------------------------------------------------------
enrutador.get('/', (_req, res) => {
  res.json({
    exito: true,
    datos: {
      nombre: 'SUMA API',
      version: 'v1',
      descripcion: 'Plataforma PropTech de Gestión y Cohesión Comunitaria — Arica, Chile.',
      modulos: {
        core: '/api/v1/condominios, /api/v1/unidades, /api/v1/usuarios',
        admin: '/api/v1/condominios/:id/gastos, /api/v1/condominios/:id/cobros, /api/v1/condominios/:id/pagos',
        comunidad: '(próximamente) /api/v1/publicaciones, /api/v1/eventos, /api/v1/mascotas',
      },
    },
  });
});

enrutador.use('/condominios/webhooks', rutasWebhooks);

// ---------------------------------------------------------------------------
// Desde aquí todo exige token de Firebase válido.
// ---------------------------------------------------------------------------
enrutador.use(verificarAutenticacion);

// /usuarios permite tokens de usuarios aún no registrados (flujo de registro).
enrutador.use('/usuarios', rutasUsuarios);

// El resto exige usuario registrado; cada ruta valida rol por condominio.
enrutador.use(exigirUsuarioRegistrado);
enrutador.use('/condominios', rutasCondominios);
enrutador.use('/unidades', rutasUnidades);
enrutador.use('/condominios', rutasGastos);
enrutador.use('/condominios', rutasPagos);
enrutador.use('/condominios', rutasDashboard);
enrutador.use('/condominios', rutasPasarelas);

export default enrutador;
