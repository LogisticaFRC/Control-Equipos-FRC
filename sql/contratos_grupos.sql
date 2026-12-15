-- =====================================================================
-- CONTRATOS QUE AGRUPAN ÁREAS + CONTRATO EN LA APP (2026-12-15)
-- 1) bd_contratos.areas: áreas de clientes que junta un contrato (ej. GENERADORES Y TORRES = ÁREA ALTA + ÁREA BAJA)
-- 2) bd_mec_intervenciones.contrato: contrato elegido en la app (si queda vacío se usa la ubicación del equipo)
-- 3) Crea GENERADORES Y TORRES (CODELCO DET) con las áreas ÁREA ALTA y ÁREA BAJA de Áreas y Locaciones
-- Requiere antes sql/contratos.sql. Se puede ejecutar más de una vez.
-- =====================================================================
alter table public.bd_contratos add column if not exists areas jsonb not null default '[]'::jsonb;
alter table public.bd_mec_intervenciones add column if not exists contrato text;

insert into public.bd_contratos (nombre, cliente, activo, areas)
select 'GENERADORES Y TORRES', coalesce(max(upper(e.nombre)), 'CODELCO DET'), true,
       coalesce(jsonb_agg(upper(e.nombre) || ' › ' || upper(a.nombre)), '[]'::jsonb)
from public.bd_locaciones a
join public.bd_locaciones e on e.id = a.padre_id and upper(e.tipo) = 'EMPRESA'
where upper(a.tipo) = 'AREA'
  and upper(e.nombre) like '%CODELCO%'
  and translate(upper(a.nombre), 'ÁÉÍÓÚ', 'AEIOU') in ('AREA ALTA', 'AREA BAJA')
having not exists (select 1 from public.bd_contratos c where upper(c.nombre) = 'GENERADORES Y TORRES');

notify pgrst, 'reload schema';

-- Revisar: select nombre, cliente, areas from public.bd_contratos where nombre = 'GENERADORES Y TORRES';
