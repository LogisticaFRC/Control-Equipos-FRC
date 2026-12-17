-- =====================================================================
-- PEDIDA DE REPUESTOS · FECHA EN QUE LLEGÓ EL REPUESTO (2026-12-17)
-- Se llena sola al marcar "Recibido" (hoy) y se puede corregir. Uso interno (no va en el PDF).
-- Se puede ejecutar más de una vez.
-- =====================================================================
alter table public.bd_taller_problemas  add column if not exists fecha_recibido_repuesto date;
alter table public.bd_pedidos_repuestos add column if not exists fecha_recibido date;

-- Lo que ya estaba RECIBIDO sin fecha: se usa la fecha de reparación de la falla (si la tiene)
update public.bd_taller_problemas set fecha_recibido_repuesto = reparado_at::date
 where repuesto_estado = 'RECIBIDO' and fecha_recibido_repuesto is null and reparado_at is not null;

-- Reparación manual desde el Perfil: además de RECIBIDO deja la fecha de hoy
create or replace function public.frc_falla_reparada_manual(p_id bigint, p_hist_id bigint, p_quien text default '', p_trabajo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.bd_taller_problemas%rowtype; v_disp text; v_afi text;
begin
  if not public.frc_es_miembro() then raise exception 'Sin permiso para cerrar fallas.'; end if;
  select upper(trim(afi::text)) into v_afi from public."BD_HISTORIAL" where id = p_hist_id;
  if v_afi is null then raise exception 'No existe el registro N° % del Historial.', p_hist_id; end if;
  update public.bd_taller_problemas
     set estado = 'REPARADO', reparado_por = nullif(p_quien, ''), reparado_at = now(),
         reparado_hist_id = p_hist_id, trabajo_realizado = coalesce(p_trabajo, trabajo_realizado),
         repuesto_estado = case when necesita_repuesto and coalesce(repuesto_estado, 'PENDIENTE') in ('PENDIENTE', 'PEDIDO') then 'RECIBIDO' else repuesto_estado end,
         fecha_recibido_repuesto = case when necesita_repuesto and coalesce(repuesto_estado, 'PENDIENTE') in ('PENDIENTE', 'PEDIDO') then current_date else fecha_recibido_repuesto end,
         procesado_por = coalesce(procesado_por, nullif(p_quien, '')), procesado_at = coalesce(procesado_at, now())
   where id = p_id and estado in ('PENDIENTE', 'AGREGADO') and upper(trim(afi::text)) = v_afi
   returning * into v;
  if not found then raise exception 'La falla N° % no está abierta o es de otro equipo.', p_id; end if;
  if v.intervencion_id is not null then v_disp := public.frc_levantamiento_restaurar(v.intervencion_id); end if;
  return to_jsonb(v) || jsonb_build_object('disp_equipo', v_disp);
end $$;

notify pgrst, 'reload schema';
