// =============================================================================
// SUMA — Middleware de Autorización por Condominio
// Roles por condominio (Usuarios_Condominios) y aislamiento entre clientes.
// Requiere que verificarAutenticacion haya cargado req.usuarioBD.
// =============================================================================

import * as membresiasRepo from '../repositorios/membresias.repositorio.js';

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const prohibido = (res) => res.status(403).json({
  exito: false,
  error: { codigo: 403, mensaje: 'No tienes permisos para acceder a este recurso.' },
});

// 404 en vez de 403 para recursos ajenos: no revela que el recurso existe.
const noEncontrado = (res) => res.status(404).json({
  exito: false,
  error: { codigo: 404, mensaje: 'Recurso no encontrado.' },
});

/** Rol del usuario en un condominio, o null si no es miembro. */
export const rolEnCondominio = (usuarioBD, condominioId) =>
  usuarioBD?.membresias?.find((m) => m.condominio_id === condominioId)?.rol || null;

/**
 * Fija el condominio de la request y verifica que el usuario sea miembro
 * (o superadmin). Deja el rol en req.rolCondominio.
 */
const fijarCondominio = (req, res, next, condominioId) => {
  if (!condominioId || !PATRON_UUID.test(condominioId)) return noEncontrado(res);
  condominioId = condominioId.toLowerCase();

  if (req.condominioId && req.condominioId !== condominioId) {
    // Un mismo request no puede referenciar dos condominios distintos.
    return noEncontrado(res);
  }

  const usuarioBD = req.usuarioBD;
  const rol = rolEnCondominio(usuarioBD, condominioId);
  if (!rol && !usuarioBD?.es_superadmin) return noEncontrado(res);

  req.condominioId = condominioId;
  req.rolCondominio = rol;
  next();
};

/**
 * Handler para router.param('condominioId' | 'id'): verifica membresía.
 */
export const paramCondominio = (req, res, next, valor) => fijarCondominio(req, res, next, valor);

/**
 * Fábrica de handlers router.param para recursos hijos (gasto, cobro, unidad…).
 * Busca el condominio dueño del recurso y lo compara con el de la ruta;
 * si la ruta no trae condominio (p. ej. /unidades/:id), lo fija a partir del recurso.
 *
 * @param {(id: string) => Promise<string|null>} obtenerCondominio
 */
export const paramRecurso = (obtenerCondominio) => async (req, res, next, valor) => {
  if (!PATRON_UUID.test(valor)) return noEncontrado(res);
  try {
    const condominioDueno = await obtenerCondominio(valor);
    if (!condominioDueno) return noEncontrado(res);
    if (req.condominioId) {
      return condominioDueno === req.condominioId ? next() : noEncontrado(res);
    }
    return fijarCondominio(req, res, next, condominioDueno);
  } catch (error) {
    next(error);
  }
};

export const paramUnidad = paramRecurso(membresiasRepo.condominioDeUnidad);
export const paramGasto = paramRecurso(membresiasRepo.condominioDeGasto);
export const paramCobro = paramRecurso(membresiasRepo.condominioDeCobro);
export const paramTransaccion = paramRecurso(membresiasRepo.condominioDeTransaccion);
export const paramPasarela = paramRecurso(membresiasRepo.condominioDePasarela);

/**
 * Toma el condominio desde req.body.condominio_id (crear unidades, mover una unidad).
 * Si ya hay un condominio fijado por la ruta y el body trae otro, también
 * debe tener permiso sobre el destino.
 */
export const condominioDesdeBody = (req, res, next) => {
  const valor = req.body?.condominio_id;
  if (valor !== undefined && (typeof valor !== 'string' || !PATRON_UUID.test(valor))) {
    return noEncontrado(res);
  }
  const destino = valor?.toLowerCase();
  if (destino === undefined) {
    return req.condominioId ? next() : noEncontrado(res);
  }
  if (!req.condominioId) return fijarCondominio(req, res, next, destino);
  if (destino === req.condominioId) return next();

  // Mover a otro condominio: exige ser admin también del destino.
  const rolDestino = rolEnCondominio(req.usuarioBD, destino);
  if (!req.usuarioBD?.es_superadmin && rolDestino !== 'admin') return prohibido(res);
  next();
};

/**
 * Exige uno de los roles indicados en el condominio de la request.
 * El superadmin de plataforma siempre pasa.
 *
 * Uso: router.post('/:condominioId/gastos', exigirRol('admin'), controlador.crear)
 *
 * @param {...string} rolesPermitidos
 */
export const exigirRol = (...rolesPermitidos) => (req, res, next) => {
  if (!req.condominioId) return noEncontrado(res);
  if (req.usuarioBD?.es_superadmin) return next();
  if (!rolesPermitidos.includes(req.rolCondominio)) return prohibido(res);
  next();
};

/** Atajos de roles habituales. */
export const soloAdmin = exigirRol('admin');
export const personalCondominio = exigirRol('admin', 'conserje');
export const miembroCondominio = exigirRol('admin', 'conserje', 'propietario', 'arrendatario');

// =============================================================================
// Usuarios (rutas /usuarios, sin condominio en la URL)
// =============================================================================

const esAdminDeAlgunCondominio = (usuarioBD) =>
  (usuarioBD?.membresias || []).some((m) => m.rol === 'admin');

/**
 * POST /usuarios
 * - Usuario sin registro: solo puede registrarse a sí mismo (firebase_uid del token)
 *   y sin elegir rol.
 * - Admin de algún condominio o superadmin: puede registrar a otras personas.
 */
export const autorizarCrearUsuario = (req, res, next) => {
  const { usuarioBD, usuario } = req;
  if (usuarioBD?.es_superadmin || esAdminDeAlgunCondominio(usuarioBD)) return next();
  if (usuarioBD) return prohibido(res); // ya registrado y sin permisos de admin

  if (req.body.firebase_uid !== usuario.firebaseUid) return prohibido(res);
  delete req.body.rol;
  next();
};

/**
 * GET /usuarios — superadmin ve todos; un admin ve los de sus condominios.
 * Deja en req.condominiosVisibles los IDs (o null si ve todos).
 */
export const autorizarListarUsuarios = (req, res, next) => {
  const { usuarioBD } = req;
  if (!usuarioBD) return prohibido(res);
  if (usuarioBD.es_superadmin) {
    req.condominiosVisibles = null;
    return next();
  }
  const admin = usuarioBD.membresias.filter((m) => m.rol === 'admin').map((m) => m.condominio_id);
  if (admin.length === 0) return prohibido(res);
  req.condominiosVisibles = admin;
  next();
};

/**
 * GET/PUT /usuarios/:id — uno mismo, superadmin, o (solo GET) un admin de un
 * condominio al que pertenece ese usuario. Solo el superadmin cambia `rol`.
 */
export const autorizarUsuarioPorId = ({ escritura = false } = {}) => async (req, res, next) => {
  const { usuarioBD } = req;
  const objetivo = req.params.id;
  if (!usuarioBD) return prohibido(res);
  if (!PATRON_UUID.test(objetivo)) return noEncontrado(res);
  if (usuarioBD.es_superadmin) return next();

  if (escritura && req.body && 'rol' in req.body) return prohibido(res);
  if (objetivo.toLowerCase() === usuarioBD.id) return next();
  if (escritura) return prohibido(res);

  try {
    const permitido = await membresiasRepo.esAdminDeUsuario(usuarioBD.id, objetivo);
    return permitido ? next() : noEncontrado(res);
  } catch (error) {
    next(error);
  }
};
