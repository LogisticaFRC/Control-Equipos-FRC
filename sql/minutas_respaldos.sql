-- =====================================================================
-- MINUTAS · RESPALDO AUTOMÁTICO (2026-12-29)
-- Cada vez que se borran tareas de una minuta (al importar encima, eliminar la minuta o una fila,
-- desde la web o desde Supabase) queda una copia completa: qué, quién y cuándo.
-- Admin de Operaciones y Admin general la ven y la restauran en Minutas → Respaldos.
-- Se puede ejecutar más de una vez.
-- =====================================================================
create table if not exists public.bd_minutas_respaldos (
  id             bigserial primary key,
  minuta_id      bigint not null,
  nombre         text,
  fecha          date,
  minuta         jsonb,                    -- cabecera de la minuta (para recrearla si se eliminó)
  items          jsonb not null,           -- copia completa de las tareas borradas
  total          integer not null,
  completa       boolean not null,         -- true = se borraron TODAS sus tareas · false = solo algunas filas
  borrado_por    text,
  borrado_auth   uuid,
  borrado_at     timestamptz not null default now(),
  restaurado_at  timestamptz,
  restaurado_por text
);
create index if not exists bd_minutas_respaldos_fecha on public.bd_minutas_respaldos (borrado_at desc);
alter table public.bd_minutas_respaldos enable row level security;
drop policy if exists mr_sel on public.bd_minutas_respaldos;
create policy mr_sel on public.bd_minutas_respaldos for select to authenticated
  using (public.frc_es_admin_general() or public.frc_puede(array['operaciones'], 'admin'));
-- (sin políticas de insert / update / delete: solo la escriben las funciones de abajo)

-- Nombre del usuario conectado (igual que en historial_borrados.sql)
create or replace function public.frc_nombre_usuario()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(nombre), ''), usuario::text) from public.usuarios where auth_id::text = auth.uid()::text limit 1
$$;

-- Copia de las tareas borradas (una por minuta y por borrado)
create or replace function public.frc_respaldo_minuta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.bd_minutas_respaldos (minuta_id, nombre, fecha, minuta, items, total, completa, borrado_por, borrado_auth)
  select g.minuta_id, m.nombre, m.fecha, to_jsonb(m), g.items, g.total,
         not exists (select 1 from public.bd_minutas_items x where x.minuta_id = g.minuta_id),
         coalesce(public.frc_nombre_usuario(), 'Supabase / sistema'), auth.uid()
  from (select v.minuta_id, jsonb_agg(to_jsonb(v) order by v.n_item, v.id) as items, count(*)::int as total
        from viejas v group by v.minuta_id) g
  left join public.bd_minutas m on m.id = g.minuta_id;
  return null;
end $$;
drop trigger if exists trg_respaldo_minuta on public.bd_minutas_items;
create trigger trg_respaldo_minuta after delete on public.bd_minutas_items
  referencing old table as viejas for each statement execute function public.frc_respaldo_minuta();

-- Al eliminar una minuta, primero se borran sus tareas (así la copia alcanza a guardar nombre y fecha)
create or replace function public.frc_respaldo_minuta_cabecera()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.bd_minutas_items where minuta_id = old.id;
  return old;
end $$;
drop trigger if exists trg_respaldo_minuta_cabecera on public.bd_minutas;
create trigger trg_respaldo_minuta_cabecera before delete on public.bd_minutas
  for each row execute function public.frc_respaldo_minuta_cabecera();

-- Restaurar. Copia completa: deja la minuta como estaba (lo que hay ahora queda respaldado antes).
--            Filas sueltas: solo vuelve a agregar esas filas.
create or replace function public.frc_minuta_restaurar(p_respaldo bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v public.bd_minutas_respaldos%rowtype;
begin
  if not (public.frc_es_admin_general() or public.frc_puede(array['operaciones'], 'admin')) then
    raise exception 'Solo un Admin de Operaciones puede restaurar minutas.';
  end if;
  select * into v from public.bd_minutas_respaldos where id = p_respaldo for update;
  if not found then raise exception 'No existe el respaldo N° %.', p_respaldo; end if;
  if v.restaurado_at is not null then raise exception 'Ese respaldo ya fue restaurado.'; end if;
  if not exists (select 1 from public.bd_minutas where id = v.minuta_id) then
    if v.minuta is null then raise exception 'El respaldo no tiene los datos de la minuta eliminada.'; end if;
    insert into public.bd_minutas select (jsonb_populate_record(null::public.bd_minutas, v.minuta)).*;
  end if;
  if v.completa then
    delete from public.bd_minutas_items where minuta_id = v.minuta_id;
  end if;
  insert into public.bd_minutas_items
    select (jsonb_populate_record(null::public.bd_minutas_items, x)).* from jsonb_array_elements(v.items) x
    on conflict (id) do nothing;
  update public.bd_minutas_respaldos set restaurado_at = now(), restaurado_por = public.frc_nombre_usuario() where id = p_respaldo;
  return v.minuta_id;
end $$;
revoke all on function public.frc_minuta_restaurar(bigint) from public, anon;
grant execute on function public.frc_minuta_restaurar(bigint) to authenticated;

notify pgrst, 'reload schema';
