-- =====================================================================
-- REPARACIÓN MANUAL DE FALLAS DE OT TERRENO DESDE EL PERFIL (2026-12-16)
-- Cuentas web: suben el documento al Historial y la falla queda REPARADA, enlazada a ese registro
-- (reparado_hist_id) y su repuesto pasa a RECIBIDO en la Pedida de repuestos (= listo).
-- Requiere antes sql/intervencion_fallas.sql. Se puede ejecutar más de una vez.
-- =====================================================================
alter table public.bd_taller_problemas add column if not exists reparado_hist_id bigint;   -- registro del Historial que la cerró

drop function if exists public.frc_falla_reparada_manual(bigint, bigint, text, text);
create or replace function public.frc_falla_reparada_manual(p_id bigint, p_hist_id bigint, p_quien text default '', p_trabajo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.bd_taller_problemas%rowtype; v_disp text; v_afi text;
begin
  if not public.frc_es_miembro() then
    raise exception 'Sin permiso para cerrar fallas.';
  end if;
  select upper(trim(afi::text)) into v_afi from public."BD_HISTORIAL" where id = p_hist_id;
  if v_afi is null then raise exception 'No existe el registro N° % del Historial.', p_hist_id; end if;
  update public.bd_taller_problemas
     set estado = 'REPARADO', reparado_por = nullif(p_quien, ''), reparado_at = now(),
         reparado_hist_id = p_hist_id, trabajo_realizado = coalesce(p_trabajo, trabajo_realizado),
         repuesto_estado = case when necesita_repuesto and coalesce(repuesto_estado, 'PENDIENTE') in ('PENDIENTE', 'PEDIDO') then 'RECIBIDO' else repuesto_estado end,
         procesado_por = coalesce(procesado_por, nullif(p_quien, '')), procesado_at = coalesce(procesado_at, now())
   where id = p_id and estado in ('PENDIENTE', 'AGREGADO') and upper(trim(afi::text)) = v_afi
   returning * into v;
  if not found then raise exception 'La falla N° % no está abierta o es de otro equipo.', p_id; end if;
  if v.intervencion_id is not null then v_disp := public.frc_levantamiento_restaurar(v.intervencion_id); end if;
  return to_jsonb(v) || jsonb_build_object('disp_equipo', v_disp);
end $$;
revoke all on function public.frc_falla_reparada_manual(bigint, bigint, text, text) from public, anon;
grant execute on function public.frc_falla_reparada_manual(bigint, bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
