-- =====================================================================
-- FRC · REABRIR FALLA DE OT TERRENO (2026-12-07)
-- Admin: una falla marcada REPARADA vuelve a PENDIENTE (p. ej. su report de reparación era de prueba y se borró).
-- =====================================================================
create or replace function public.frc_falla_reabrir(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.bd_taller_problemas%rowtype;
begin
  if not (public.frc_es_admin_general() or public.frc_puede(array['mecanicos','operaciones'], 'admin')) then
    raise exception 'Solo un Admin puede reabrir una falla.';
  end if;
  update public.bd_taller_problemas
     set estado = 'PENDIENTE', reparado_por = null, reparado_at = null, reparado_int_id = null, trabajo_realizado = null
   where id = p_id
   returning * into v;
  if not found then raise exception 'No existe la falla N° %.', p_id; end if;
  return to_jsonb(v);
end $$;
revoke all on function public.frc_falla_reabrir(bigint) from public, anon;
grant execute on function public.frc_falla_reabrir(bigint) to authenticated;
