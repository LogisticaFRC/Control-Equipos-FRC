-- =====================================================================
-- FRC · PEDIDA DE REPUESTOS · CERRAR PEDIDO (2026-12-09)
-- Pedido cerrado = listo: sus cotizaciones (bd_pedidos_docs) y OC (bd_oc) no se pueden editar ni borrar,
-- salvo el Admin general (también desde el módulo OC). Cerrar: Admin / Subadmin de Operaciones · Reabrir: Admin general.
-- 2026-12-09: subir / editar / borrar cotizaciones y OC de un pedido = solo Admin o Subadmin de Operaciones (y Admin general).
-- Requiere sql/pedido_oc.sql.
-- =====================================================================
create table if not exists public.bd_pedidos_cierre (
  pedido_ref  text primary key,
  afi         text,
  cerrado_por text,
  cerrado_at  timestamptz not null default now()
);
alter table public.bd_pedidos_cierre enable row level security;
drop policy if exists pcierre_sel on public.bd_pedidos_cierre;
drop policy if exists pcierre_ins on public.bd_pedidos_cierre;
drop policy if exists pcierre_upd on public.bd_pedidos_cierre;
drop policy if exists pcierre_del on public.bd_pedidos_cierre;
create policy pcierre_sel on public.bd_pedidos_cierre for select to authenticated using (public.frc_es_miembro());
create policy pcierre_ins on public.bd_pedidos_cierre for insert to authenticated with check (public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
create policy pcierre_upd on public.bd_pedidos_cierre for update to authenticated using (public.frc_es_admin_general()) with check (public.frc_es_admin_general());
create policy pcierre_del on public.bd_pedidos_cierre for delete to authenticated using (public.frc_es_admin_general());
grant select, insert, update, delete on public.bd_pedidos_cierre to authenticated;

-- ¿El pedido está cerrado?
create or replace function public.frc_pedido_cerrado(p_ref text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_ref is not null and exists (select 1 from public.bd_pedidos_cierre where pedido_ref = p_ref)
$$;
grant execute on function public.frc_pedido_cerrado(text) to authenticated;

-- Bloqueo en la base (políticas RESTRICTIVAS: se suman a las que ya existen)
drop policy if exists pdocs_cerrado_upd on public.bd_pedidos_docs;
drop policy if exists pdocs_cerrado_del on public.bd_pedidos_docs;
create policy pdocs_cerrado_upd on public.bd_pedidos_docs as restrictive for update to authenticated
  using (not public.frc_pedido_cerrado(pedido_ref) or public.frc_es_admin_general());
create policy pdocs_cerrado_del on public.bd_pedidos_docs as restrictive for delete to authenticated
  using (not public.frc_pedido_cerrado(pedido_ref) or public.frc_es_admin_general());
drop policy if exists pdocs_cerrado_ins on public.bd_pedidos_docs;
create policy pdocs_cerrado_ins on public.bd_pedidos_docs as restrictive for insert to authenticated
  with check (not public.frc_pedido_cerrado(pedido_ref) or public.frc_es_admin_general());

drop policy if exists oc_cerrado_upd on public.bd_oc;
drop policy if exists oc_cerrado_del on public.bd_oc;
create policy oc_cerrado_upd on public.bd_oc as restrictive for update to authenticated
  using (not public.frc_pedido_cerrado(pedido_ref) or public.frc_es_admin_general());
create policy oc_cerrado_del on public.bd_oc as restrictive for delete to authenticated
  using (not public.frc_pedido_cerrado(pedido_ref) or public.frc_es_admin_general());

-- Solo Admin / Subadmin de Operaciones (o Admin general) suben, editan y borran cotizaciones
drop policy if exists pdocs_ins on public.bd_pedidos_docs;
drop policy if exists pdocs_upd on public.bd_pedidos_docs;
drop policy if exists pdocs_del on public.bd_pedidos_docs;
create policy pdocs_ins on public.bd_pedidos_docs for insert to authenticated with check (public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
create policy pdocs_upd on public.bd_pedidos_docs for update to authenticated using (public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general()) with check (public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
create policy pdocs_del on public.bd_pedidos_docs for delete to authenticated using (public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
-- … y las OC que pertenecen a un pedido
drop policy if exists oc_pedido_ins on public.bd_oc;
drop policy if exists oc_pedido_upd on public.bd_oc;
drop policy if exists oc_pedido_del on public.bd_oc;
create policy oc_pedido_ins on public.bd_oc as restrictive for insert to authenticated
  with check (pedido_ref is null or public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
create policy oc_pedido_upd on public.bd_oc as restrictive for update to authenticated
  using (pedido_ref is null or public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
create policy oc_pedido_del on public.bd_oc as restrictive for delete to authenticated
  using (pedido_ref is null or public.frc_puede(array['operaciones'], 'subadmin') or public.frc_es_admin_general());
notify pgrst, 'reload schema';
