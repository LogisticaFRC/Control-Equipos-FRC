-- =====================================================================
-- FRC · OT ABIERTAS DEL EQUIPO EN LA APP DE TÉCNICOS (2026-12-07)
-- Al registrar una mantención / intervención se muestran las OT abiertas del AFI y se cierran las marcadas.
-- =====================================================================
create or replace function public.frc_ot_abiertas_afi(p_afi text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.frc_es_miembro() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'folio', o.folio, 'fecha', o.fecha, 'tipo_mantencion', o.tipo_mantencion, 'estado', o.estado) order by o.folio desc)
      from public.bd_ot o
     where upper(trim(o.afi::text)) = upper(trim(p_afi))
       and coalesce(o.estado, '') not in ('CERRADA', 'ANULADA')), '[]'::jsonb) end
$$;
revoke all on function public.frc_ot_abiertas_afi(text) from public, anon;
grant execute on function public.frc_ot_abiertas_afi(text) to authenticated;

create or replace function public.frc_ot_cerrar_app(p_ids bigint[], p_afi text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.frc_es_miembro() then raise exception 'Sin permiso para cerrar OT.'; end if;
  update public.bd_ot set estado = 'CERRADA', updated_at = now()
   where id = any(p_ids) and upper(trim(afi::text)) = upper(trim(p_afi))
     and coalesce(estado, '') not in ('CERRADA', 'ANULADA');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.frc_ot_cerrar_app(bigint[], text) from public, anon;
grant execute on function public.frc_ot_cerrar_app(bigint[], text) to authenticated;

-- N° de las OT que cerró cada report (pasa al N° OT del Historial)
alter table public.bd_mec_intervenciones add column if not exists ots_cerradas jsonb;
