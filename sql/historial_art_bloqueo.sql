-- =====================================================================
-- FRC · HISTORIAL: ART Y BLOQUEO DE EQUIPO POR SEPARADO (2026-12-14)
-- Link del PDF del ART y del Bloqueo (subidos aparte o separados solos del PDF completo).
-- El PDF completo sigue en "link".
-- =====================================================================
alter table public."BD_HISTORIAL" add column if not exists link_art text;
alter table public."BD_HISTORIAL" add column if not exists link_bloqueo text;
notify pgrst, 'reload schema';

-- (Revisión) Equipos NO PROGRAMADOS que quedaron agregados como PROGRAMADOS en un programa de reparación
-- (pasaba al guardar un registro con el programa vigente). Si sale alguno, se puede quitar del programa desde Programas.
select c.nombre_programa as programa, i.id as item_id, i.afi, i.nave, i.fecha_inicio, r.fecha_ingreso as ingreso_taller
  from public.bd_programas_items i
  join public.bd_programas_calendarios c on c.id::text = i.programa_id::text
  join public.bd_taller_reparaciones r on upper(trim(r.afi::text)) = upper(trim(i.afi::text))
 where r.programa_id is null and r.programa_item_id is null and r.estado <> 'ESPERA'
   and upper(coalesce(nullif(c.tipo::text, ''), c.carpeta::text, '')) = 'REPARACION'
   and left(coalesce(i.fecha_inicio::text, ''), 10) >= left(coalesce(r.fecha_ingreso::text, ''), 10);
