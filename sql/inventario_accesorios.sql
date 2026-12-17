-- =====================================================================
-- INVENTARIO · ACCESORIOS (2026-12-17)
-- categoria: 'ACCESORIO' / 'EQUIPO' marcado a mano (vacío = se decide por el tipo: rampla, cama baja, pluma…)
-- montado_en: AFI / patente del camión donde está montado el accesorio (sale enlazado en la tarjeta de los dos)
-- Se puede ejecutar más de una vez.
-- =====================================================================
alter table public."BD_INVENTARIO" add column if not exists categoria  text;
alter table public."BD_INVENTARIO" add column if not exists montado_en text;
notify pgrst, 'reload schema';
