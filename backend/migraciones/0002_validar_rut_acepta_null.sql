-- =============================================================================
-- SUMA — Migración 0002: validar_rut() acepta NULL
--
-- Problema: dominio_rut se declara opcional en Condominios.rut_comunidad y en
-- Titulares_Unidad.rut, pero validar_rut(NULL) lanzaba
--   ERROR: lower bound of FOR loop cannot be null
-- así que insertar un condominio o un titular SIN RUT fallaba con un error 500.
--
-- Solución: marcar la función como STRICT (RETURNS NULL ON NULL INPUT). Con
-- entrada NULL devuelve NULL sin ejecutarse, y un CHECK que evalúa NULL se
-- considera satisfecho. Las columnas NOT NULL (Usuarios.rut) siguen exigiendo RUT.
-- La validación de RUT no nulos no cambia.
-- =============================================================================

ALTER FUNCTION validar_rut(VARCHAR) STRICT;
