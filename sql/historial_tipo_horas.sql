-- =====================================================================
-- 2026-12-24 · HISTORIAL: separar TIPO de trabajo y HORAS de la mantención en los registros antiguos.
--  tipo_mantencion        → PREVENTIVA | PREDICTIVA | CORRECTIVA
--  tipo_horas_mantencion  → '250 hrs' | '500 hrs' | '1000 hrs' | 'INTERMEDIA' (solo mantenciones)
-- Ej.: "PREVENTIVA 250 HRS" → PREVENTIVA + 250 hrs · "MANTENCION INTERMEDIA" → PREVENTIVA + INTERMEDIA
-- Se puede ejecutar más de una vez.
-- =====================================================================
-- 1) Intermedias
update public."BD_HISTORIAL"
   set tipo_horas_mantencion = 'INTERMEDIA',
       tipo_mantencion = case when upper(coalesce(tipo_mantencion, '')) ~ '(INTERMEDIA|MANTENCION|^PREVENTIVA\s*\d)' or coalesce(tipo_mantencion, '') = '' then 'PREVENTIVA' else tipo_mantencion end
 where upper(coalesce(tipo_mantencion, '') || ' ' || coalesce(causa, '') || ' ' || coalesce(tipo_horas_mantencion, '')) like '%INTERMEDIA%'
   and (coalesce(tipo_horas_mantencion, '') <> 'INTERMEDIA' or upper(coalesce(tipo_mantencion, '')) <> 'PREVENTIVA');

-- 2) Registros que NO son mantención: se quita el "250 hrs" que quedaba por defecto
update public."BD_HISTORIAL"
   set tipo_horas_mantencion = null
 where coalesce(tipo_horas_mantencion, '') <> ''
   and upper(coalesce(causa, '')) not like '%MANTEN%'
   and upper(coalesce(tipo_mantencion, '')) !~ '(250|500|1000|INTERMEDIA|MANTENCION)';

-- 3) "PREVENTIVA 250 HRS" → PREVENTIVA + 250 hrs
update public."BD_HISTORIAL"
   set tipo_horas_mantencion = (regexp_match(tipo_mantencion, '(250|500|1000)'))[1] || ' hrs',
       tipo_mantencion = 'PREVENTIVA'
 where upper(coalesce(tipo_mantencion, '')) ~ '^(PREVENTIVA|MANTENCION)\s*(250|500|1000)';

-- 4) Mismo formato para las horas ("250", "250 HRS", "250hrs" → "250 hrs")
update public."BD_HISTORIAL"
   set tipo_horas_mantencion = (regexp_match(tipo_horas_mantencion, '(250|500|1000)'))[1] || ' hrs'
 where tipo_horas_mantencion ~ '(250|500|1000)'
   and tipo_horas_mantencion is distinct from (regexp_match(tipo_horas_mantencion, '(250|500|1000)'))[1] || ' hrs';

-- Revisar cómo quedó
select tipo_mantencion, tipo_horas_mantencion, count(*) from public."BD_HISTORIAL" group by 1, 2 order by 3 desc;
