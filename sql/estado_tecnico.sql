-- =====================================================================
-- ESTADO DEL EQUIPO DESDE LA APP DE TERRENO (2026-11-30)
-- Ejecutar en Supabase → SQL Editor → Run (se puede volver a ejecutar).
-- 1) La OT Terreno YA NO deja el equipo "Fuera de Servicio": queda como estaba (disponible, operativo, etc.).
--    Las OT Terreno abiertas que lo habían dejado fuera de servicio → el equipo vuelve al estado que tenía antes.
-- 2) Los técnicos de terreno cambian el estado con un switch: Trabajando ↔ Fuera de servicio (con confirmación).
--    Cada cambio queda en bd_cambios_estado_tecnico (quién, cuándo, antes → después, motivo) y llega a
--    Operaciones → "Cambios de estado (técnicos)".
-- =====================================================================

-- 1) OT Terreno: ya no cambia la disponibilidad (la función queda, pero no hace nada)
create or replace function public.frc_levantamiento_fs(p_id bigint)
returns text language plpgsql security definer set search_path = public as $$
begin
  return null;   -- 2026-11-30: el equipo queda en el estado que tenía (antes lo dejaba Fuera de Servicio)
end $$;

-- Las OT Terreno que ya lo habían dejado fuera de servicio: vuelve al estado anterior
update public."BD_INVENTARIO" i
   set disponibilidad = m.disp_anterior
  from (select distinct on (upper(trim(afi))) upper(trim(afi)) as afi, disp_anterior
          from public.bd_mec_intervenciones where disp_anterior is not null order by upper(trim(afi)), id asc) m
 where upper(trim(i.afi::text)) = m.afi and i.disponibilidad = 'Fuera de Servicio';
update public.bd_mec_intervenciones set disp_anterior = null where disp_anterior is not null;

-- 2) Registro de cambios hechos por los técnicos
create table if not exists public.bd_cambios_estado_tecnico (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  afi          text not null,
  antes        text,
  despues      text,
  motivo       text,
  nombre       text,            -- nombre que escribe el técnico
  usuario      text,            -- cuenta con que entró (ej. TERRENO)
  revisado     boolean not null default false,
  revisado_por text,
  revisado_at  timestamptz
);
create index if not exists bd_cambios_estado_tecnico_fecha_idx on public.bd_cambios_estado_tecnico (created_at desc);
grant select, update on public.bd_cambios_estado_tecnico to authenticated;
alter table public.bd_cambios_estado_tecnico enable row level security;
drop policy if exists frc_leer on public.bd_cambios_estado_tecnico;
drop policy if exists frc_modificar on public.bd_cambios_estado_tecnico;
create policy frc_leer on public.bd_cambios_estado_tecnico for select to authenticated using ((select public.frc_es_miembro()));
create policy frc_modificar on public.bd_cambios_estado_tecnico for update to authenticated
  using ((select public.frc_puede(array['operaciones'], 'subadmin'))) with check ((select public.frc_puede(array['operaciones'], 'subadmin')));

create or replace function public.frc_tecnico_cambiar_estado(p_afi text, p_estado text, p_nombre text, p_motivo text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_antes text; v_usuario text;
begin
  if not public.frc_puede(array['mecanicos', 'operaciones'], 'subadmin') then raise exception 'Sin permiso para cambiar el estado.'; end if;
  if p_estado not in ('Operativo', 'Fuera de Servicio') then raise exception 'Estado no permitido: %', p_estado; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Escribe tu nombre.'; end if;
  select disponibilidad into v_antes from public."BD_INVENTARIO" where upper(trim(afi::text)) = upper(trim(p_afi)) limit 1;
  if not found then raise exception 'No existe el AFI %.', p_afi; end if;
  if v_antes is not distinct from p_estado then return p_estado; end if;
  update public."BD_INVENTARIO" set disponibilidad = p_estado where upper(trim(afi::text)) = upper(trim(p_afi));
  select coalesce(nullif(trim(usuario), ''), nombre) into v_usuario from public.usuarios where auth_id = auth.uid();
  insert into public.bd_cambios_estado_tecnico (afi, antes, despues, motivo, nombre, usuario)
  values (trim(p_afi), v_antes, p_estado, nullif(trim(coalesce(p_motivo, '')), ''), trim(p_nombre), v_usuario);
  return p_estado;
end $$;
revoke all on function public.frc_tecnico_cambiar_estado(text, text, text, text) from public, anon;
grant execute on function public.frc_tecnico_cambiar_estado(text, text, text, text) to authenticated;
notify pgrst, 'reload schema';
