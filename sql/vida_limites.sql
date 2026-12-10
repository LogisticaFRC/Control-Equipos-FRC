-- =====================================================================
-- FRC · VIDA ÚTIL · LÍMITES POR TIPO DE EQUIPO (2026-12-10)
-- Cada tipo de equipo del Inventario puede tener sus propias horas / años de vida útil (COMPITE → Vida útil).
-- Ver: todos los usuarios de la web · Cambiar: Admin general o Admin de Operaciones.
-- =====================================================================
create table if not exists public.bd_vida_limites (
  tipo       text primary key,          -- tipo de equipo en mayúsculas sin tildes (ej. TORRE DE ILUMINACION)
  horas      integer,                   -- null = sin límite por horas
  anios      integer,                   -- null = sin límite por años
  updated_at timestamptz not null default now()
);
alter table public.bd_vida_limites enable row level security;
drop policy if exists vlim_sel on public.bd_vida_limites;
drop policy if exists vlim_ins on public.bd_vida_limites;
drop policy if exists vlim_upd on public.bd_vida_limites;
drop policy if exists vlim_del on public.bd_vida_limites;
create policy vlim_sel on public.bd_vida_limites for select to authenticated using (public.frc_es_miembro());
create policy vlim_ins on public.bd_vida_limites for insert to authenticated with check (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
create policy vlim_upd on public.bd_vida_limites for update to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general()) with check (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
create policy vlim_del on public.bd_vida_limites for delete to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
grant select, insert, update, delete on public.bd_vida_limites to authenticated;
notify pgrst, 'reload schema';
