-- =============================================================================
-- SUMA - Datos de prueba para roles por condominio (solo desarrollo).
-- Ejecutar después de seed.sql y migracion_003_roles_condominio.sql.
-- =============================================================================

-- María es administradora del Condominio 1 aunque su rol global cambie.
INSERT INTO Usuarios_Condominios (usuario_id, condominio_id, rol) VALUES
  ('11111111-1111-1111-1111-111111111111', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'admin')
ON CONFLICT (usuario_id, condominio_id) DO UPDATE SET rol = EXCLUDED.rol, activo = TRUE;
