-- =====================================================================
-- 2026-12-23 · INVENTARIO: USO de cada equipo / vehículo → 'ARRIENDO' o 'PROPIO' (uso propio de FRC).
-- Vacío = automático: camionetas = uso propio, el resto = arriendo. Se cambia con el botón de la tarjeta.
-- Se puede ejecutar más de una vez.
-- =====================================================================
alter table public."BD_INVENTARIO" add column if not exists uso text;
notify pgrst, 'reload schema';
