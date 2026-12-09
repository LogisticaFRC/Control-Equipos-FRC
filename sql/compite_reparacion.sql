-- =====================================================================
-- FRC · % PROGRAMA DE REPARACIÓN IGUAL EN TALLER, PROGRAMA/EXCEL Y COMPITE (2026-12-09)
-- 2026-12-09 (v2): en REPARACIÓN se mide solo el programa vigente principal (más equipos), igual que el Taller.
-- Regla única: reparado = ✓ en el programa (o salió LISTO del taller); se cuentan TODOS los equipos del
-- programa de reparación (camionetas incluidas si están en él). Mantención sigue sin camionetas.
-- =====================================================================
-- 1) Equipos que salieron LISTOS del taller pero no tenían el ✓ en el programa → se les pone
update public.bd_programas_items i set realizado = true
  from public.bd_taller_reparaciones r
 where r.programa_item_id::text = i.id::text and r.estado = 'LISTO'
   and lower(coalesce(i.realizado::text, '')) not in ('true', 't', '1', 'si');

-- 2) Cálculo de COMPITE: en REPARACIÓN no se filtran camionetas y cuenta también el LISTO del taller
create or replace function public.frc_compite_programas(p_carpeta text, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ids bigint[]; v_det jsonb; v_prom numeric; v_rep boolean := (p_carpeta = 'REPARACION');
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

  -- 2026-12-09: REPARACIÓN = solo el programa vigente PRINCIPAL (el que tiene más equipos), igual que el Resumen del Taller
  if v_rep and coalesce(array_length(v_ids, 1), 0) > 1 then
    select array[c.id] into v_ids
      from public.bd_programas_calendarios c
      join public.bd_programas_items i on i.programa_id::text = c.id::text
     where c.id = any(v_ids)
     group by c.id
     order by count(*) desc, c.id desc
     limit 1;
  end if;

  select jsonb_agg(jsonb_build_object('programa', x.nombre, 'realizados', x.r, 'total', x.t, 'pct', round(100.0 * x.r / x.t, 1)) order by x.nombre),
         round(avg(100.0 * x.r / x.t), 1)
  into v_det, v_prom
  from (
    select coalesce(to_jsonb(c) ->> 'nombre_programa', '') as nombre,
           count(*) filter (where lower(coalesce(to_jsonb(i) ->> 'realizado', '')) in ('true', 't', '1', 'si')
                              or (v_rep and exists (select 1 from public.bd_taller_reparaciones r
                                                     where r.programa_item_id::text = i.id::text and r.estado = 'LISTO'))) as r,
           count(*) as t
    from public.bd_programas_calendarios c
    join public.bd_programas_items i on i.programa_id::text = c.id::text
    left join public."BD_INVENTARIO" e on upper(trim(e.afi::text)) = upper(trim(i.afi::text))
    where c.id = any(coalesce(v_ids, '{}'))
      and (v_rep or (public.frc_kpi_entra(i.afi::text, e.tipo::text)
           and not (e.afi is null and upper(regexp_replace(coalesce(i.afi::text, ''), '\s', '', 'g')) ~ '^[A-Z0-9]{4}-[A-Z0-9]{2}$')))
    group by c.id, nombre
  ) x where x.t > 0;
  return jsonb_build_object('valor', v_prom, 'programas', coalesce(v_det, '[]'::jsonb));
end $$;
revoke all on function public.frc_compite_programas(text, date) from public, anon;

-- 3) Texto del indicador (ya no dice "sin camionetas")
update public.bd_compite_indicadores
   set calculo = '% de avance (reparados ÷ programados) del programa de reparación vigente principal (el de más equipos, el mismo del Resumen del Taller), camionetas incluidas si están en el programa. Automático: se congela cada martes 18:15.'
 where auto = 'REPARACION';
