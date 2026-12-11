-- =====================================================================
-- FRC · HISTORIAL: REGISTROS DE EQUIPOS NO PROGRAMADOS → DENTRO DEL PROGRAMA DE REPARACIÓN VIGENTE (2026-12-11)
-- Los equipos que entraron al taller sin estar en el programa son "No programados" DEL programa de reparación
-- vigente principal (el de más equipos, ej. NOVIEMBRE/DICIEMBRE), no un programa aparte.
-- Pasa a ese programa los registros del Historial de esos equipos (desde su ingreso al taller hasta su salida)
-- que quedaron sin programa o en el antiguo "… SIN PROGRAMA". No toca los que tienen otro programa.
-- =====================================================================

-- 1) VER ANTES
with progs as (
  select c.id, coalesce(c.nombre_programa, c.mes) as nombre,
         case when left(c.fecha_inicio_programa::text, 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(c.fecha_inicio_programa::text, 10)::date end as ini,
         case when left(c.fecha_termino_programa::text, 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(c.fecha_termino_programa::text, 10)::date end as fin
    from public.bd_programas_calendarios c
   where upper(coalesce(nullif(c.tipo::text, ''), c.carpeta::text, '')) = 'REPARACION'
), principal as (
  select p.nombre, p.ini from progs p
   where p.ini <= current_date and (p.fin is null or p.fin >= current_date)
   order by (select count(*) from public.bd_programas_items i where i.programa_id::text = p.id::text) desc, p.id desc limit 1
), reps as (
  select upper(trim(r.afi::text)) as afi, left(r.fecha_ingreso::text, 10)::date as desde,
         case when r.estado = 'LISTO' and left(coalesce(r.fecha_salida::text, ''), 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(r.fecha_salida::text, 10)::date end as hasta,
         r.estado
    from public.bd_taller_reparaciones r
   where r.programa_id is null and r.programa_item_id is null and r.estado <> 'ESPERA'
     and left(coalesce(r.fecha_ingreso::text, ''), 10) ~ '^\d{4}-\d{2}-\d{2}$'
), hist as (
  select h.id, upper(trim(regexp_replace(h.afi::text, '^AFI\s*', '', 'i'))) as afi, h.fecha, h.causa_intervencion, h.uso_de_art,
         case when h.fecha::text ~ '^\d{4}-\d{2}-\d{2}' then left(h.fecha::text, 10)::date
              when h.fecha::text ~ '^\d{2}-\d{2}-\d{4}' then to_date(left(h.fecha::text, 10), 'DD-MM-YYYY') end as f
    from public."BD_HISTORIAL" h
   where coalesce(trim(h.uso_de_art), '') = '' or h.uso_de_art ~* 'SIN\s*PROGRAMA'
)
select hist.id, hist.afi, hist.fecha, hist.causa_intervencion, coalesce(hist.uso_de_art, '') as programa_antes, principal.nombre as programa_nuevo
  from hist join reps on reps.afi = hist.afi and hist.f >= reps.desde and (reps.hasta is null or hist.f <= reps.hasta), principal
 where reps.estado <> 'LISTO' or reps.hasta >= principal.ini
 order by hist.afi, hist.f;

-- 2) PASARLOS al programa vigente (como no programados)
with progs as (
  select c.id, coalesce(c.nombre_programa, c.mes) as nombre,
         case when left(c.fecha_inicio_programa::text, 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(c.fecha_inicio_programa::text, 10)::date end as ini,
         case when left(c.fecha_termino_programa::text, 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(c.fecha_termino_programa::text, 10)::date end as fin
    from public.bd_programas_calendarios c
   where upper(coalesce(nullif(c.tipo::text, ''), c.carpeta::text, '')) = 'REPARACION'
), principal as (
  select p.nombre, p.ini from progs p
   where p.ini <= current_date and (p.fin is null or p.fin >= current_date)
   order by (select count(*) from public.bd_programas_items i where i.programa_id::text = p.id::text) desc, p.id desc limit 1
), reps as (
  select upper(trim(r.afi::text)) as afi, left(r.fecha_ingreso::text, 10)::date as desde,
         case when r.estado = 'LISTO' and left(coalesce(r.fecha_salida::text, ''), 10) ~ '^\d{4}-\d{2}-\d{2}$' then left(r.fecha_salida::text, 10)::date end as hasta,
         r.estado
    from public.bd_taller_reparaciones r
   where r.programa_id is null and r.programa_item_id is null and r.estado <> 'ESPERA'
     and left(coalesce(r.fecha_ingreso::text, ''), 10) ~ '^\d{4}-\d{2}-\d{2}$'
), hist as (
  select h.id, upper(trim(regexp_replace(h.afi::text, '^AFI\s*', '', 'i'))) as afi,
         case when h.fecha::text ~ '^\d{4}-\d{2}-\d{2}' then left(h.fecha::text, 10)::date
              when h.fecha::text ~ '^\d{2}-\d{2}-\d{4}' then to_date(left(h.fecha::text, 10), 'DD-MM-YYYY') end as f
    from public."BD_HISTORIAL" h
   where coalesce(trim(h.uso_de_art), '') = '' or h.uso_de_art ~* 'SIN\s*PROGRAMA'
), cambios as (
  select distinct hist.id, principal.nombre
    from hist join reps on reps.afi = hist.afi and hist.f >= reps.desde and (reps.hasta is null or hist.f <= reps.hasta), principal
   where reps.estado <> 'LISTO' or reps.hasta >= principal.ini
)
update public."BD_HISTORIAL" h
   set uso_de_art = cambios.nombre
  from cambios
 where h.id = cambios.id;
