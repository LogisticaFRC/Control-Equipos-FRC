-- =====================================================================
-- 2026-12-23 · MANDA EL EQUIPO: los accesorios enlazados siguen el ESTADO (disponibilidad) de su equipo.
--  1) Si un equipo cambia de estado (Disponible, Operativo, En Reparación…), sus accesorios enlazados
--     (BD_INVENTARIO.montado_en = AFI del equipo) pasan al mismo estado. Funciona venga de donde venga el cambio
--     (perfil, movimientos, app, taller…).
--  2) Al enlazar (o crear) un accesorio con un equipo, el accesorio toma el estado actual del equipo.
-- Se puede ejecutar más de una vez.
-- =====================================================================
create or replace function public.frc_acc_sigue_equipo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if new.disponibilidad is distinct from old.disponibilidad and coalesce(trim(new.afi), '') <> '' then
    update public."BD_INVENTARIO" a
       set disponibilidad = new.disponibilidad
     where a.id <> new.id
       and coalesce(trim(a.montado_en), '') <> ''
       and upper(trim(a.montado_en)) = upper(trim(new.afi))
       and a.disponibilidad is distinct from new.disponibilidad;
  end if;
  return null;
end $$;

drop trigger if exists trg_acc_sigue_equipo on public."BD_INVENTARIO";
create trigger trg_acc_sigue_equipo
  after update of disponibilidad on public."BD_INVENTARIO"
  for each row execute function public.frc_acc_sigue_equipo();

create or replace function public.frc_acc_toma_estado() returns trigger
language plpgsql security definer set search_path = public as $$
declare d text;
begin
  if coalesce(trim(new.montado_en), '') <> ''
     and (tg_op = 'INSERT' or new.montado_en is distinct from old.montado_en) then
    select e.disponibilidad::text into d from public."BD_INVENTARIO" e
     where upper(trim(e.afi)) = upper(trim(new.montado_en)) limit 1;
    if d is not null then new.disponibilidad := d; end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_acc_toma_estado on public."BD_INVENTARIO";
create trigger trg_acc_toma_estado
  before insert or update of montado_en on public."BD_INVENTARIO"
  for each row execute function public.frc_acc_toma_estado();

-- Alinear ahora los accesorios que ya están enlazados
update public."BD_INVENTARIO" a
   set disponibilidad = e.disponibilidad
  from public."BD_INVENTARIO" e
 where coalesce(trim(a.montado_en), '') <> ''
   and upper(trim(e.afi)) = upper(trim(a.montado_en))
   and a.id <> e.id
   and a.disponibilidad is distinct from e.disponibilidad;

notify pgrst, 'reload schema';
