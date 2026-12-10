-- =====================================================================
-- FRC · COMPITE · CORREGIR SEMANAS CONGELADAS DE "PROGRAMA DE REPARACIÓN" (2026-12-10)
-- Las semanas congeladas antes de la v2 promediaban 2 programas de reparación vigentes.
-- Esto "abre" cada semana congelada, deja SOLO el programa principal (el de más equipos, el que se usa en el Taller),
-- recalcula el % con los realizados/total que se guardaron ESE día (no con los datos de hoy) y la deja congelada de nuevo.
-- Semanas con un solo programa no cambian. Se puede ejecutar más de una vez sin problema.
-- =====================================================================

-- 0) VER ANTES (opcional): semana, valor actual y valor corregido
select v.semana, v.valor as valor_actual,
       (select p ->> 'pct' from jsonb_array_elements(v.detalle -> 'programas') p
         order by (p ->> 'total')::numeric desc, (p ->> 'realizados')::numeric desc limit 1) as valor_corregido,
       (select string_agg((p ->> 'programa') || ' ' || (p ->> 'realizados') || '/' || (p ->> 'total'), ' · ')
          from jsonb_array_elements(v.detalle -> 'programas') p) as programas_guardados
  from public.bd_compite_valores v
  join public.bd_compite_indicadores i on i.id = v.indicador_id
 where i.auto = 'REPARACION' and v.auto
   and jsonb_typeof(v.detalle -> 'programas') = 'array' and jsonb_array_length(v.detalle -> 'programas') > 1
 order by v.semana;

-- 1) CORREGIR: abrir → dejar solo el programa principal → volver a congelar
with princ as (
  select v.indicador_id, v.semana,
         (select p from jsonb_array_elements(v.detalle -> 'programas') p
           order by (p ->> 'total')::numeric desc, (p ->> 'realizados')::numeric desc limit 1) as p
    from public.bd_compite_valores v
    join public.bd_compite_indicadores i on i.id = v.indicador_id
   where i.auto = 'REPARACION' and v.auto
     and jsonb_typeof(v.detalle -> 'programas') = 'array' and jsonb_array_length(v.detalle -> 'programas') > 1
)
update public.bd_compite_valores v
   set valor = (princ.p ->> 'pct')::numeric,
       detalle = v.detalle
                 || jsonb_build_object('valor', (princ.p ->> 'pct')::numeric,
                                       'programas', jsonb_build_array(princ.p),
                                       'programas_antes', v.detalle -> 'programas',
                                       'valor_antes', v.valor,
                                       'corregido', now(),
                                       'nota', 'Solo programa principal (corrección 2026-12-10)'),
       auto = true,
       updated_at = now()
  from princ
 where v.indicador_id = princ.indicador_id and v.semana = princ.semana;
