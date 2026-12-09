-- =====================================================================
-- FRC · COMPRAS DE LA OT · RESUMEN PDF ADJUNTO (2026-12-09)
-- El "Resumen de compras" (PDF con lo pedido, cotizado y comprado + links de las OC) queda adjunto a la OT.
-- Requiere sql/pedido_oc.sql.
-- =====================================================================
alter table public.bd_ot add column if not exists adjuntos jsonb not null default '[]'::jsonb;                  -- OT de taller
alter table public.bd_mec_intervenciones add column if not exists adjuntos jsonb not null default '[]'::jsonb;  -- OT Terreno (ya existe si se corrió mec_adjuntos.sql)
notify pgrst, 'reload schema';
