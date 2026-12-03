// =============================================================================
// SUMA — Repositorio de Membresías (Usuarios ↔ Condominios)
// Consultas usadas por la capa de autorización para aislar a cada cliente.
// =============================================================================

import { consultar } from '../config/database.js';

/**
 * Lista los condominios activos donde el usuario tiene una membresía activa.
 * @param {string} usuarioId - UUID del usuario.
 * @returns {Promise<Array<{condominio_id: string, rol: string}>>}
 */
export const listarPorUsuario = async (usuarioId) => {
  const { rows } = await consultar(
    `SELECT uc.condominio_id, uc.rol
     FROM Usuarios_Condominios uc
     JOIN Condominios c ON c.id = uc.condominio_id
     WHERE uc.usuario_id = $1 AND uc.activo = TRUE AND c.activo = TRUE`,
    [usuarioId]
  );
  return rows;
};

/**
 * Indica si dos usuarios comparten al menos un condominio donde el primero es admin.
 * @param {string} adminId - UUID del usuario que consulta.
 * @param {string} usuarioId - UUID del usuario consultado.
 * @returns {Promise<boolean>}
 */
export const esAdminDeUsuario = async (adminId, usuarioId) => {
  const { rows } = await consultar(
    `SELECT 1
     FROM Usuarios_Condominios a
     JOIN Usuarios_Condominios b ON b.condominio_id = a.condominio_id
     WHERE a.usuario_id = $1 AND a.rol = 'admin' AND a.activo = TRUE
       AND b.usuario_id = $2 AND b.activo = TRUE
     LIMIT 1`,
    [adminId, usuarioId]
  );
  return rows.length > 0;
};

/**
 * Lista los usuarios que pertenecen a alguno de los condominios indicados.
 * @param {string[]} condominioIds
 * @returns {Promise<Array>}
 */
export const listarUsuariosDeCondominios = async (condominioIds) => {
  const { rows } = await consultar(
    `SELECT DISTINCT u.id, u.firebase_uid, u.rut, u.nombre_completo, u.email, u.telefono, u.rol,
            u.created_at, u.updated_at
     FROM Usuarios u
     JOIN Usuarios_Condominios uc ON uc.usuario_id = u.id
     WHERE uc.condominio_id = ANY($1::uuid[]) AND uc.activo = TRUE AND u.deleted_at IS NULL
     ORDER BY u.nombre_completo ASC`,
    [condominioIds]
  );
  return rows;
};

// -----------------------------------------------------------------------------
// Pertenencia de recursos hijos a un condominio.
// Cada función retorna el condominio_id dueño del recurso, o null si no existe.
// -----------------------------------------------------------------------------

const consultarCondominio = async (sql, id) => {
  const { rows } = await consultar(sql, [id]);
  return rows[0]?.condominio_id || null;
};

export const condominioDeUnidad = (id) => consultarCondominio(
  'SELECT condominio_id FROM Unidades_Vecinales WHERE id = $1', id);

export const condominioDeGasto = (id) => consultarCondominio(
  'SELECT condominio_id FROM Gastos_Comunes_Mes WHERE id = $1', id);

export const condominioDeCobro = (id) => consultarCondominio(
  `SELECT uv.condominio_id
   FROM Cobros_Unidad cu JOIN Unidades_Vecinales uv ON uv.id = cu.unidad_id
   WHERE cu.id = $1`, id);

export const condominioDeTransaccion = (id) => consultarCondominio(
  `SELECT uv.condominio_id
   FROM Transacciones_Pasarela tp
   JOIN Cobros_Unidad cu      ON cu.id = tp.cobro_unidad_id
   JOIN Unidades_Vecinales uv ON uv.id = cu.unidad_id
   WHERE tp.id = $1`, id);

export const condominioDePasarela = (id) => consultarCondominio(
  'SELECT condominio_id FROM Credenciales_Pago_Condominio WHERE id = $1', id);
