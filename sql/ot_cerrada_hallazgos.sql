-- =====================================================================
-- FRC · OT CERRADA → SUS HALLAZGOS / FALLAS NO SE MUESTRAN (2026-12-07)
-- Al cerrar una OT, sus hallazgos "En OT" (AGREGADO) pasan a OT_CERRADA; al reabrirla vuelven a AGREGADO.
-- =====================================================================
-- 1) Si la columna estado tenía una restricción CHECK con la lista de estados, se quita (OT_CERRADA es nuevo)
do $$ declare c text; begin
  for c in select conname from pg_constraint
            where conrelid = 'public.bd_taller_problemas'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%estado%'
  loop execute format('alter table public.bd_taller_problemas drop constraint %I', c); end loop;
end $$;

-- 2) Cambia el estado de los hallazgos de esas OT
create or replace function public.frc_ot_problemas_cierre(p_ot_ids bigint[], p_cerrar boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.frc_es_miembro() then raise exception 'Sin permiso.'; end if;
  update public.bd_taller_problemas
     set estado = case when p_cerrar then 'OT_CERRADA' else 'AGREGADO' end
   where ot_id = any(p_ot_ids) and estado = case when p_cerrar then 'AGREGADO' else 'OT_CERRADA' end;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.frc_ot_problemas_cierre(bigint[], boolean) from public, anon;
grant execute on function public.frc_ot_problemas_cierre(bigint[], boolean) to authenticated;

-- 3) La app de técnicos (OT abiertas al registrar) también oculta los hallazgos de las OT que cierra
create or replace function public.frc_ot_cerrar_app(p_ids bigint[], p_afi text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer; v_ids bigint[];
begin
  if not public.frc_es_miembro() then raise exception 'Sin permiso para cerrar OT.'; end if;
  with c as (
    update public.bd_ot set estado = 'CERRADA', updated_at = now()
     where id = any(p_ids) and upper(trim(afi::text)) = upper(trim(p_afi))
       and coalesce(estado, '') not in ('CERRADA', 'ANULADA')
    returning id)
  select array_agg(id) into v_ids from c;
  n := coalesce(array_length(v_ids, 1), 0);
  if n > 0 then
    update public.bd_taller_problemas set estado = 'OT_CERRADA' where ot_id = any(v_ids) and estado = 'AGREGADO';
  end if;
  return n;
end $$;
revoke all on function public.frc_ot_cerrar_app(bigint[], text) from public, anon;
grant execute on function public.frc_ot_cerrar_app(bigint[], text) to authenticated;

-- 4) OT que YA estaban cerradas: sus hallazgos dejan de mostrarse desde ahora
update public.bd_taller_problemas p set estado = 'OT_CERRADA'
  from public.bd_ot o
 where p.ot_id = o.id and o.estado = 'CERRADA' and p.estado = 'AGREGADO';
