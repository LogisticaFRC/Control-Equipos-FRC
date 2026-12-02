-- =====================================================================
-- COMPITE · CONGELAR CADA MARTES 18:15 (hora de Chile) · 2026-12-02
-- Ejecutar en Supabase → SQL Editor → Run (se puede volver a ejecutar). Requiere compite_auto.sql.
-- pg_cron trabaja en hora UTC y Chile cambia de horario (UTC-3 verano / UTC-4 invierno): la tarea corre los martes
-- a las 21:15 y 22:15 UTC y solo congela la que cae a las 18:xx de Chile (así queda siempre 18:15 todo el año).
-- Reemplaza la tarea anterior de los viernes.
-- =====================================================================
create or replace function public.frc_compite_congelar_programado()
returns void language plpgsql security definer set search_path = public as $$
begin
  if extract(hour from (now() at time zone 'America/Santiago')) = 18 then
    perform public.frc_compite_congelar(null);
  end if;
end $$;
revoke all on function public.frc_compite_congelar_programado() from public, anon, authenticated;

update public.bd_compite_indicadores set calculo = replace(calculo, 'cada viernes', 'cada martes 18:15') where calculo like '%cada viernes%';

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('compite_viernes', 'compite_martes');
  perform cron.schedule('compite_martes', '15 21,22 * * 2', 'select public.frc_compite_congelar_programado()');
end $$;

select jobname, schedule, command from cron.job where jobname = 'compite_martes';
