-- =====================================================================
-- HISTORIAL DE BORRADO del Historial de mantenciones (2026-12-17)
-- Cada registro que se borra de BD_HISTORIAL (desde la web o desde Supabase) queda guardado
-- con su copia completa, quién lo borró, cuándo y el motivo. Solo Admin lo ve y lo puede restaurar.
-- Se puede ejecutar más de una vez.
-- =====================================================================
create table if not exists public.bd_historial_borrados (
  id             bigserial primary key,
  historial_id   bigint,
  afi            text,
  datos          jsonb not null,           -- copia completa del registro borrado
  motivo         text,
  borrado_por    text,
  borrado_auth   uuid,
  borrado_at     timestamptz not null default now(),
  restaurado_at  timestamptz,
  restaurado_por text
);
create index if not exists bd_historial_borrados_fecha on public.bd_historial_borrados (borrado_at desc);
alter table public.bd_historial_borrados enable row level security;
drop policy if exists hb_sel on public.bd_historial_borrados;
create policy hb_sel on public.bd_historial_borrados for select to authenticated
  using (public.frc_es_admin_general() or public.frc_puede(array['operaciones','mecanicos'], 'admin'));
-- (sin políticas de insert / update / delete: solo lo escriben las funciones de abajo)

-- Nombre del usuario conectado
create or replace function public.frc_nombre_usuario()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(nombre), ''), usuario::text) from public.usuarios where auth_id::text = auth.uid()::text limit 1
$$;

-- Trigger: guarda la copia de TODO registro borrado
create or replace function public.frc_log_borrado_historial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.bd_historial_borrados (historial_id, afi, datos, motivo, borrado_por, borrado_auth)
  values (old.id, old.afi::text, to_jsonb(old), nullif(current_setting('frc.motivo_borrado', true), ''),
          coalesce(public.frc_nombre_usuario(), 'Supabase / sistema'), auth.uid());
  return old;
end $$;
drop trigger if exists trg_log_borrado_historial on public."BD_HISTORIAL";
create trigger trg_log_borrado_historial after delete on public."BD_HISTORIAL"
  for each row execute function public.frc_log_borrado_historial();

-- Borrar con motivo (la web usa esta función; respeta los permisos de borrado que ya tiene BD_HISTORIAL)
drop function if exists public.frc_historial_borrar(bigint, text);
create or replace function public.frc_historial_borrar(p_id bigint, p_motivo text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  perform set_config('frc.motivo_borrado', coalesce(p_motivo, ''), true);
  delete from public."BD_HISTORIAL" where id = p_id;
  if not found then raise exception 'No se pudo borrar el registro N° % (no existe o sin permiso).', p_id; end if;
end $$;
revoke all on function public.frc_historial_borrar(bigint, text) from public, anon;
grant execute on function public.frc_historial_borrar(bigint, text) to authenticated;

-- Restaurar: vuelve a poner el registro tal cual (mismo id)
drop function if exists public.frc_historial_restaurar(bigint);
create or replace function public.frc_historial_restaurar(p_log bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v public.bd_historial_borrados%rowtype;
begin
  if not (public.frc_es_admin_general() or public.frc_puede(array['operaciones','mecanicos'], 'admin')) then
    raise exception 'Solo un Admin puede restaurar registros.';
  end if;
  select * into v from public.bd_historial_borrados where id = p_log;
  if not found then raise exception 'No existe el borrado N° %.', p_log; end if;
  if v.restaurado_at is not null then raise exception 'Ese registro ya fue restaurado.'; end if;
  if exists (select 1 from public."BD_HISTORIAL" where id = v.historial_id) then raise exception 'Ya existe un registro con el N° %.', v.historial_id; end if;
  insert into public."BD_HISTORIAL" overriding system value
    select (jsonb_populate_record(null::public."BD_HISTORIAL", v.datos)).*;
  update public.bd_historial_borrados set restaurado_at = now(), restaurado_por = public.frc_nombre_usuario() where id = p_log;
  return v.historial_id;
end $$;
revoke all on function public.frc_historial_restaurar(bigint) from public, anon;
grant execute on function public.frc_historial_restaurar(bigint) to authenticated;

notify pgrst, 'reload schema';
