-- =====================================================================
-- FRC · FILTROS: en qué mantención va cada filtro y proveedor elegido (2026-12-02)
-- Se editan en Filtros → Referencia cruzada por equipo (por modelo + tipo de filtro).
--   mant     = {"250":true,"500":false,"1000":true}  (null = según la configuración de Costos de Mantención)
--   elegido  = {"codigo":"1092322000","proveedor":"ATLAS COPCO"}  (null = el más barato)
-- =====================================================================
alter table public.bd_filtros add column if not exists mant jsonb;
alter table public.bd_filtros add column if not exists elegido jsonb;
