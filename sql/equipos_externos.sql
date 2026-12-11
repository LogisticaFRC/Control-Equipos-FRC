-- =====================================================================
-- FRC · EQUIPOS EXTERNOS CREADOS EN LA APP (2026-12-11)
-- Cada equipo externo (AFI "OTROS" en la base) queda registrado con su AFI propio para volver a elegirlo
-- y no crearlo 2 veces. Sus reports llevan el AFI propio en "equipo" (DESCRIPCIÓN · AFI X · EMPRESA).
-- =====================================================================
create table if not exists public.bd_equipos_externos (
  afi         text primary key,          -- AFI / N° interno del externo (mayúsculas)
  descripcion text,
  empresa     text,
  horometro   numeric,
  creado_por  text,
  created_at  timestamptz not null default now()
);
alter table public.bd_equipos_externos enable row level security;
drop policy if exists eext_sel on public.bd_equipos_externos;
drop policy if exists eext_ins on public.bd_equipos_externos;
drop policy if exists eext_upd on public.bd_equipos_externos;
drop policy if exists eext_del on public.bd_equipos_externos;
create policy eext_sel on public.bd_equipos_externos for select to authenticated using (public.frc_es_miembro());
create policy eext_ins on public.bd_equipos_externos for insert to authenticated with check (public.frc_es_miembro());
create policy eext_upd on public.bd_equipos_externos for update to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general()) with check (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
create policy eext_del on public.bd_equipos_externos for delete to authenticated using (public.frc_puede(array['operaciones'], 'admin') or public.frc_es_admin_general());
grant select, insert, update, delete on public.bd_equipos_externos to authenticated;

-- 1) Externos que ya se crearon antes (sacados de los reports de la app)
insert into public.bd_equipos_externos (afi, descripcion, empresa, horometro, creado_por, created_at)
select distinct on (afi) afi, descripcion, empresa, horometro, creado_por, now()
  from (
    select upper(trim(substring(m.equipo from '·\s*AFI\s+(.+?)\s*·'))) as afi,
           trim(split_part(m.equipo, '·', 1)) as descripcion,
           trim(split_part(m.equipo, '·', 3)) as empresa,
           nullif(regexp_replace(split_part(coalesce(m.horometro::text, ''), ',', 1), '[^0-9]', '', 'g'), '')::numeric as horometro,
           m.creado_por::text as creado_por, m.id as orden
      from public.bd_mec_intervenciones m
     where upper(trim(m.afi::text)) = 'OTROS' and m.equipo ~ '·\s*AFI\s+.+?\s*·'
  ) x
 where afi <> ''
 order by afi, orden
on conflict (afi) do nothing;

-- 2) Historial: los registros de externos que ya pasaron quedan con su AFI propio (para verlo en OTROS)
update public."BD_HISTORIAL" h
   set equipo = m.equipo
  from public.bd_mec_intervenciones m
 where h.numero_folio = 'APP-' || m.id
   and upper(trim(h.afi::text)) = 'OTROS'
   and m.equipo ~ '·\s*AFI\s+.+?\s*·'
   and coalesce(h.equipo, '') <> m.equipo;

notify pgrst, 'reload schema';
