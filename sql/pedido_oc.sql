-- =====================================================================
-- FRC · PEDIDA DE REPUESTOS → OC (2026-12-09)
-- Cada OC puede quedar en un pedido de repuestos (N° que viene de la OT: OTT-7, OT-63, TALLER-12, PED-5).
-- La OC sigue siendo la misma del módulo OC (bd_oc), con su equipo, proveedor, monto y documento.
-- =====================================================================
alter table public.bd_oc add column if not exists pedido_ref text;
create index if not exists bd_oc_pedido_ref on public.bd_oc (pedido_ref);
