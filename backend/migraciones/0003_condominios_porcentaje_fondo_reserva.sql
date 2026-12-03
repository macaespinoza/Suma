-- =============================================================================
-- SUMA — Migración 0003: Condominios.porcentaje_fondo_reserva
--
-- El backend (condominios.repositorio.js y gastos.repositorio.js) y el frontend
-- ya leen y escriben esta columna, pero no existía en ningún script SQL del repo:
-- en una base de datos creada desde cero, crear o leer un condominio fallaba con
--   ERROR: column "porcentaje_fondo_reserva" does not exist
--
-- Se guarda como fracción (0.0500 = 5%), igual que alicuota: el frontend envía
-- el porcentaje dividido por 100 y gastos.repositorio.js lo multiplica por el
-- total de egresos para calcular monto_fondo_reserva.
--
-- IF NOT EXISTS: si la columna ya se agregó a mano en algún entorno, no hace nada.
-- =============================================================================

ALTER TABLE Condominios
  ADD COLUMN IF NOT EXISTS porcentaje_fondo_reserva DECIMAL(5, 4) NOT NULL DEFAULT 0.0000
  CHECK (porcentaje_fondo_reserva >= 0 AND porcentaje_fondo_reserva <= 1);
