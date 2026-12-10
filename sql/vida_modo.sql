-- =====================================================================
-- FRC · VIDA ÚTIL · CÁLCULO POR EQUIPO: HORÓMETRO O AÑO (2026-12-10)
-- COMPITE → Vida útil, columna "Cálculo por". Sin fila = horómetro.
-- Ver: todos los usuarios de la web · Cambiar: Admin general o Admin de Operaciones.
-- =====================================================================
create table if not exists public.bd_vida_modo (
  afi        text primary key,
  modo       text not null default 'HORAS' check (modo in ('HORAS','ANIOS')),
  updated_at timestamptz not null default now()
);
alter table public.bd_vida_modo enable row level security;
drop policy if exists vmodo_sel on public.bd_vida_modo;
drop policy if exists vmodo_ins on public.bd_vida_modo;
drop policy if exists vmodo_upd on public.bd_vida_modo;
drop policy if exists vmodo_del on public.bd_vida_modo;
create policy vmodo_sel on public.bd_vida_modo for select to authenticated using (public.frc_es_miembro());
create policy vmodo_ins on public.bd_vida_modo for insert to authenticated with check (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
create policy vmodo_upd on public.bd_vida_modo for update to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general()) with check (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
create policy vmodo_del on public.bd_vida_modo for delete to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
grant select, insert, update, delete on public.bd_vida_modo to authenticated;
notify pgrst, 'reload schema';
