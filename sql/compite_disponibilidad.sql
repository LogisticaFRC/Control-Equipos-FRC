-- =====================================================================
-- COMPITE · DISPONIBILIDAD EN 2 INDICADORES (2026-11-30) · ejecutar DESPUÉS de sql/compite_auto.sql
-- Ejecutar en Supabase → SQL Editor → Run (se puede volver a ejecutar).
--   1. Disponibilidad operacional de flota = equipos técnicamente operativos (Operativo + Disponible + En Traslado)
--      ÷ total de equipos activos (sin Venta). No cuentan: En Mantención y Fuera de Servicio.
--   2. Disponibilidad comercial (Ready to Rent) = equipos Disponibles para arriendo ÷ equipos activos que NO están trabajando.
-- Ambos sin camionetas (Inventario AFI + camiones, ramplas y camas bajas). En vivo y congelados cada martes 18:15.
-- =====================================================================
update public.bd_compite_indicadores
   set nombre = 'Disponibilidad comercial (Ready to Rent)',
       calculo = 'Equipos disponibles para arriendo (estado Disponible) ÷ total de equipos activos SIN contar los que están trabajando (ni equipos a la venta ni camionetas). Automático: en vivo y se congela cada martes 18:15.'
 where auto = 'DISPONIBILIDAD';

insert into public.bd_compite_indicadores (nombre, calculo, meta, orden, auto)
select 'Disponibilidad operacional de flota',
       'Equipos técnicamente operativos y en condiciones de trabajar (Operativo + Disponible + En traslado) ÷ total de equipos activos (sin equipos a la venta ni camionetas; no cuentan En mantención ni Fuera de servicio). Automático: en vivo y se congela cada martes 18:15.',
       '≥ 85%', 0, 'DISP_OPERACIONAL'
where not exists (select 1 from public.bd_compite_indicadores where auto = 'DISP_OPERACIONAL');

-- orden: 1 operacional · 2 comercial · 3 mantención · 4 reparación
update public.bd_compite_indicadores set orden = case auto when 'DISP_OPERACIONAL' then 1 when 'DISPONIBILIDAD' then 2 when 'MANTENCION' then 3 when 'REPARACION' then 4 else orden end
 where auto is not null;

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

