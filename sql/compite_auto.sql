-- =====================================================================
-- COMPITE · INDICADORES AUTOMÁTICOS (2026-11-30) · ejecutar DESPUÉS de sql/compite.sql
-- Ejecutar en Supabase → SQL Editor → Run (se puede volver a ejecutar).
-- Calcula con los datos de la web y CONGELA cada VIERNES (≈18:00 Chile) el dato de la semana:
--   · Disponibilidad de flota = equipos "Disponible" ÷ (total − equipos en Venta)
--   · Plan de mantención      = PROMEDIO del % (realizados ÷ programados) de los programas de MANTENCIÓN vigentes
--   · Programa de reparación  = PROMEDIO del % (reparados ÷ programados) de los programas de REPARACIÓN vigentes
-- Todo SIN camionetas (se cuentan Inventario AFI + camiones, ramplas y camas bajas; igual que Indicadores KPI).
-- Programas vigentes = el martes está entre su fecha de inicio y término. Si no hay, se usan los de la
-- subcarpeta del programa que empezó más recientemente.
-- Requiere la extensión pg_cron (Supabase → Database → Extensions → pg_cron). El script intenta activarla.
-- =====================================================================
alter table public.bd_compite_indicadores add column if not exists auto text;      -- DISPONIBILIDAD | MANTENCION | REPARACION
alter table public.bd_compite_valores add column if not exists auto boolean not null default false;
alter table public.bd_compite_valores add column if not exists detalle jsonb;

update public.bd_compite_indicadores set auto = 'DISPONIBILIDAD' where auto is null and nombre ilike 'Disponibilidad de flota%';
update public.bd_compite_indicadores set auto = 'MANTENCION'     where auto is null and nombre ilike '%plan de mantenci%';
update public.bd_compite_indicadores set auto = 'REPARACION'     where auto is null and nombre ilike '%plan de reparaci%';
update public.bd_compite_indicadores set calculo = 'Equipos en estado Disponible ÷ total de equipos FRC, sin equipos a la venta ni camionetas. Automático: se congela cada martes 18:15.' where auto = 'DISPONIBILIDAD';
update public.bd_compite_indicadores set calculo = 'Promedio del % de cumplimiento (realizados ÷ programados) de los programas de mantención vigentes, sin camionetas. Automático: se congela cada martes 18:15.' where auto = 'MANTENCION';
update public.bd_compite_indicadores set calculo = 'Promedio del % de avance (reparados ÷ programados) de los programas de reparación vigentes, sin camionetas. Automático: se congela cada martes 18:15.' where auto = 'REPARACION';

-- ¿El equipo entra en los KPI? (no "OTROS"; vehículos (AFI patente XXXX-XX) solo si son camión / rampla / cama baja)
create or replace function public.frc_kpi_entra(p_afi text, p_tipo text)
returns boolean language sql immutable as $$
  select upper(trim(coalesce(p_afi, ''))) <> 'OTROS'
     and ( not (upper(regexp_replace(coalesce(p_afi, ''), '\s', '', 'g')) ~ '^[A-Z0-9]{4}-[A-Z0-9]{2}$'
                and upper(regexp_replace(coalesce(p_afi, ''), '\s', '', 'g')) ~ '[A-Z]')
           or ( (translate(upper(coalesce(p_tipo, '')), 'ÁÉÍÓÚÜ', 'AEIOUU') ~ 'CAMION' and translate(upper(coalesce(p_tipo, '')), 'ÁÉÍÓÚÜ', 'AEIOUU') !~ 'CAMIONETA')
                or upper(coalesce(p_tipo, '')) ~ 'RAMPLA' or upper(coalesce(p_tipo, '')) ~ 'CAMA\s*BAJA') )
$$;

-- Estado de disponibilidad normalizado (misma regla que normalizarClave() de js/core/utils.js)
create or replace function public.frc_estado_disp(p text)
returns text language sql immutable as $$
  select case
    when coalesce(trim(p), '') = '' then 'Disponible'
    when translate(lower(p), 'áéíóú', 'aeiou') ~ '(trabajando|operativo)' or lower(trim(p)) = 'op' then 'Operativo'
    when lower(p) ~ '(disponible|standby)' then 'Disponible'
    when translate(lower(p), 'áéíóú', 'aeiou') ~ '(traslado|transito)' then 'En Traslado'
    when translate(lower(p), 'áéíóú', 'aeiou') ~ '(mantencion|mantenimiento)' then 'En Mantencion'
    when lower(p) ~ '(fuera|servicio)' then 'Fuera de Servicio'
    when lower(p) ~ 'venta' then 'Venta'
    else 'Disponible' end
$$;

-- % de un grupo de programas (carpeta MANTENCION o REPARACION) a una fecha
create or replace function public.frc_compite_programas(p_carpeta text, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ids bigint[]; v_det jsonb; v_prom numeric;
begin
  with progs as (
    select c.id, coalesce(to_jsonb(c) ->> 'nombre_programa', '') as nombre,
           nullif(coalesce(to_jsonb(c) ->> 'subcarpeta', ''), '') as sub,
           case when left(to_jsonb(c) ->> 'fecha_inicio_programa', 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(to_jsonb(c) ->> 'fecha_inicio_programa', 10)::date end as ini,
           case when left(to_jsonb(c) ->> 'fecha_termino_programa', 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(to_jsonb(c) ->> 'fecha_termino_programa', 10)::date end as fin
    from public.bd_programas_calendarios c
    where upper(coalesce(nullif(to_jsonb(c) ->> 'tipo', ''), to_jsonb(c) ->> 'carpeta', '')) = p_carpeta
  ), vig as (
    select id from progs where ini <= p_fecha and (fin is null or fin >= p_fecha)
  ), ult as (
    select * from progs where ini <= p_fecha order by ini desc, id desc limit 1
  )
  select coalesce(
    (select array_agg(id) from vig),
    (select array_agg(p.id) from progs p, ult where (ult.sub is not null and p.sub = ult.sub) or p.id = ult.id))
  into v_ids;

  select jsonb_agg(jsonb_build_object('programa', x.nombre, 'realizados', x.r, 'total', x.t, 'pct', round(100.0 * x.r / x.t, 1)) order by x.nombre),
         round(avg(100.0 * x.r / x.t), 1)
  into v_det, v_prom
  from (
    select coalesce(to_jsonb(c) ->> 'nombre_programa', '') as nombre,
           count(*) filter (where lower(coalesce(to_jsonb(i) ->> 'realizado', '')) in ('true', 't', '1', 'si')) as r,
           count(*) as t
    from public.bd_programas_calendarios c
    join public.bd_programas_items i on i.programa_id::text = c.id::text
    left join public."BD_INVENTARIO" e on upper(trim(e.afi::text)) = upper(trim(i.afi::text))
    where c.id = any(coalesce(v_ids, '{}'))
      and public.frc_kpi_entra(i.afi::text, e.tipo::text)
      and not (e.afi is null and upper(regexp_replace(coalesce(i.afi::text, ''), '\s', '', 'g')) ~ '^[A-Z0-9]{4}-[A-Z0-9]{2}$')
    group by c.id, nombre
  ) x where x.t > 0;
  return jsonb_build_object('valor', v_prom, 'programas', coalesce(v_det, '[]'::jsonb));
end $$;

-- Valores de los 3 indicadores a una fecha (sin guardar)
create or replace function public.frc_compite_calcular(p_fecha date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := coalesce(p_fecha, (now() at time zone 'America/Santiago')::date); v_disp jsonb; v_oper jsonb;
begin
  if auth.uid() is not null and not public.frc_compite_ve() then raise exception 'Sin acceso a COMPITE'; end if;
  select jsonb_build_object(
           'valor', case when count(*) filter (where est not in ('Venta', 'Operativo')) = 0 then null
                         else round(100.0 * count(*) filter (where est = 'Disponible') / count(*) filter (where est not in ('Venta', 'Operativo')), 1) end,
           'disponibles', count(*) filter (where est = 'Disponible'),
           'total', count(*) filter (where est not in ('Venta', 'Operativo')),
           'trabajando', count(*) filter (where est = 'Operativo'),
           'venta', count(*) filter (where est = 'Venta'))
  into v_disp
  from (select public.frc_estado_disp(e.disponibilidad::text) as est from public."BD_INVENTARIO" e where public.frc_kpi_entra(e.afi::text, e.tipo::text)) q;
  -- Disponibilidad OPERACIONAL: técnicamente operativos (Operativo + Disponible + En Traslado) ÷ activos (sin Venta)
  select jsonb_build_object(
           'valor', case when count(*) filter (where est <> 'Venta') = 0 then null
                         else round(100.0 * count(*) filter (where est in ('Operativo', 'Disponible', 'En Traslado')) / count(*) filter (where est <> 'Venta'), 1) end,
           'operativos', count(*) filter (where est in ('Operativo', 'Disponible', 'En Traslado')),
           'mantencion', count(*) filter (where est = 'En Mantencion'),
           'fuera', count(*) filter (where est = 'Fuera de Servicio'),
           'total', count(*) filter (where est <> 'Venta'),
           'venta', count(*) filter (where est = 'Venta'))
  into v_oper
  from (select public.frc_estado_disp(e.disponibilidad::text) as est from public."BD_INVENTARIO" e where public.frc_kpi_entra(e.afi::text, e.tipo::text)) q;
  return jsonb_build_object('fecha', d, 'DISPONIBILIDAD', v_disp, 'DISP_OPERACIONAL', v_oper,
    'MANTENCION', public.frc_compite_programas('MANTENCION', d),
    'REPARACION', public.frc_compite_programas('REPARACION', d));
end $$;

-- Congela (guarda) el dato de la semana. Lo llama pg_cron cada martes 18:15; el Admin general puede forzarlo.
create or replace function public.frc_compite_congelar(p_fecha date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare d date := coalesce(p_fecha, (now() at time zone 'America/Santiago')::date);
        lunes date := d - (extract(isodow from d)::int - 1);
        calc jsonb; r record;
begin
  if auth.uid() is not null and not public.frc_es_admin_general() then raise exception 'Solo el Admin general puede congelar la semana'; end if;
  calc := public.frc_compite_calcular(d);
  for r in select id, auto from public.bd_compite_indicadores where auto in ('DISPONIBILIDAD', 'DISP_OPERACIONAL', 'MANTENCION', 'REPARACION') and activo loop
    insert into public.bd_compite_valores (indicador_id, semana, valor, auto, detalle, usuario, updated_at)
    values (r.id, lunes, (calc -> r.auto ->> 'valor')::numeric, true, calc -> r.auto || jsonb_build_object('congelado', now(), 'fecha_calculo', d), 'AUTOMÁTICO', now())
    on conflict (indicador_id, semana) do update
      set valor = excluded.valor, auto = true, detalle = excluded.detalle, usuario = excluded.usuario, updated_at = now();
  end loop;
  return calc;
end $$;

revoke all on function public.frc_compite_programas(text, date), public.frc_compite_calcular(date), public.frc_compite_congelar(date) from public, anon;
grant execute on function public.frc_compite_calcular(date), public.frc_compite_congelar(date) to authenticated;

-- Martes 18:15 hora de Chile (pg_cron usa UTC: corre 21:15 y 22:15 UTC y solo congela la que cae a las 18 en Chile)
create or replace function public.frc_compite_congelar_programado()
returns void language plpgsql security definer set search_path = public as $$
begin
  if extract(hour from (now() at time zone 'America/Santiago')) = 18 then
    perform public.frc_compite_congelar(null);
  end if;
end $$;
revoke all on function public.frc_compite_congelar_programado() from public, anon, authenticated;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'No se pudo activar pg_cron: actívala en Database → Extensions y vuelve a ejecutar este script.';
    return;
  end;
  perform cron.unschedule(jobid) from cron.job where jobname in ('compite_viernes', 'compite_martes');
  perform cron.schedule('compite_martes', '15 21,22 * * 2', 'select public.frc_compite_congelar_programado()');   -- martes 18:15 Chile (ver sql/compite_martes.sql)
end $$;
