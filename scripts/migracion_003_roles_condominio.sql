-- =============================================================================
-- SUMA - Plataforma PropTech y de Cohesión Comunitaria
-- Script de Migración: 003_roles_condominio.sql
-- Descripción: Roles por condominio y superadministradores de plataforma.
--
--   * Usuarios_Condominios: un usuario tiene un rol dentro de cada condominio
--     al que pertenece (aislamiento entre clientes del SaaS).
--   * Usuarios.es_superadmin: operadores de SUMA que pueden crear condominios
--     y acceder a todos ellos.
--
-- La columna global Usuarios.rol se mantiene por compatibilidad, pero la
-- autorización del backend usa exclusivamente Usuarios_Condominios.rol.
-- Script idempotente: puede ejecutarse más de una vez.
-- =============================================================================

BEGIN;

ALTER TABLE Usuarios
    ADD COLUMN IF NOT EXISTS es_superadmin BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS Usuarios_Condominios (
    id             UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id     UUID             NOT NULL REFERENCES Usuarios(id) ON DELETE RESTRICT,
    condominio_id  UUID             NOT NULL REFERENCES Condominios(id) ON DELETE RESTRICT,
    rol            tipo_rol_usuario NOT NULL,
    activo         BOOLEAN          NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_usuario_condominio UNIQUE (usuario_id, condominio_id)
);

CREATE INDEX IF NOT EXISTS idx_usuarios_condominios_condominio
    ON Usuarios_Condominios(condominio_id);

DROP TRIGGER IF EXISTS trg_usuarios_condominios_updated_at ON Usuarios_Condominios;
CREATE TRIGGER trg_usuarios_condominios_updated_at
    BEFORE UPDATE ON Usuarios_Condominios
    FOR EACH ROW EXECUTE FUNCTION fn_actualizar_updated_at();

-- Poblado inicial: cada usuario queda como miembro de los condominios donde
-- tiene unidades, con su rol global actual. Revisar el resultado a mano:
-- un admin que no vive en el condominio debe agregarse explícitamente.
INSERT INTO Usuarios_Condominios (usuario_id, condominio_id, rol)
SELECT DISTINCT uu.usuario_id, uv.condominio_id, u.rol
FROM Usuarios_Unidades uu
JOIN Unidades_Vecinales uv ON uv.id = uu.unidad_id
JOIN Usuarios u            ON u.id  = uu.usuario_id
WHERE u.deleted_at IS NULL
ON CONFLICT (usuario_id, condominio_id) DO NOTHING;

COMMIT;
