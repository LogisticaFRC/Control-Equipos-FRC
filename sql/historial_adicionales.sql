-- =====================================================================
-- 2026-12-24 · HISTORIAL: causa ENTREGA con ADICIONALES (lo que se entregó junto con el equipo).
-- adicionales = [{ "item": "Tablero de transferencia", "cant": 1, "obs": "N° serie…" }, …]
-- Se puede ejecutar más de una vez.
-- =====================================================================
alter table public."BD_HISTORIAL" add column if not exists adicionales jsonb;
notify pgrst, 'reload schema';
