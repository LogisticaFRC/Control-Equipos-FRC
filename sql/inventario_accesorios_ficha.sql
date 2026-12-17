-- =====================================================================
-- INVENTARIO · FICHA TÉCNICA DE ACCESORIOS (2026-12-17)
-- Pluma (momento de elevación, capacidad, alcance, tabla de carga…), rampla / cama baja (capacidad, ejes…)
-- y certificación (organismo, N°, fecha, vencimiento). Se puede ejecutar más de una vez.
-- =====================================================================
alter table public."BD_INVENTARIO" add column if not exists ficha jsonb not null default '{}'::jsonb;
notify pgrst, 'reload schema';
