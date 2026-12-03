// =============================================================================
// SUMA — Entry Point del Servidor
// Carga las variables de entorno y arranca Express en el puerto configurado.
// Separado de app.js para permitir testing sin levantar el servidor.
// =============================================================================

import 'dotenv/config';
import app from './app.js';
import { validarEntorno } from './config/validarEntorno.js';
import { bypassDevActivo } from './middlewares/autenticacion.js';

try {
  validarEntorno();
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}

if (bypassDevActivo()) {
  console.warn('⚠️  AUTH_DEV_BYPASS activo: se acepta el token simulado del frontend (solo desarrollo).');
}

const PUERTO = process.env.PORT || 3001;

app.listen(PUERTO, () => {
  console.log(`✅ SUMA Backend corriendo en puerto ${PUERTO}`);
  console.log(`📌 Entorno: ${process.env.NODE_ENV || 'development'}`);
});
