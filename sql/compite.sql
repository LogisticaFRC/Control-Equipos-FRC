-- =====================================================================
-- COMPITE (2026-11-30) · Pauta de seguimiento semanal del Área de Operaciones
-- Ejecutar en Supabase → SQL Editor → Run (se puede volver a ejecutar).
-- Lo ven SOLO los usuarios de Operaciones (y el Admin general):
--   · usuarios con permiso en el área Operaciones (o con el módulo COMPITE en su perfil por módulos)
--   · usuarios antiguos Subadmin sin permisos (= Subadmin de Operaciones)
-- Agregar / modificar: Subadmin o Admin de Operaciones · Eliminar: Admin de Operaciones.
-- La primera vez carga los compromisos e indicadores de la planilla "Pauta_Seguimiento_Operaciones_FRC.xlsx".
-- =====================================================================

-- ¿El usuario conectado es de Operaciones? (misma regla que veModuloRestringido() de js/core/menu.js)
create or replace function public.frc_compite_ve()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.usuarios u
    where u.auth_id = auth.uid()
      and ( u.rol = 'admin'
         or (coalesce(u.permisos, '{}'::jsonb) = '{}'::jsonb and u.rol = 'subadmin')
         or (u.permisos ? '_modulos' and coalesce(u.permisos -> '_modulos' ->> 'compite', 'oculto') <> 'oculto')
         or (not (coalesce(u.permisos, '{}'::jsonb) ? '_modulos') and coalesce(u.permisos ->> 'operaciones', '') in ('admin', 'subadmin', 'lectura')) )
  )
$$;
revoke all on function public.frc_compite_ve() from public, anon;
grant execute on function public.frc_compite_ve() to authenticated;

create table if not exists public.bd_compite_compromisos (
  id              bigserial primary key,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  directorio      integer,              -- N° de directorio en que se acordó (Dir. 1 = ago 2025)
  compromiso      text not null,
  responsables    text,                 -- "Ignacio | Christian"
  area            text,
  fecha_propuesta text,                 -- mes ("Agosto") o rango ("Sep – Dic"); el plazo es el fin del último mes
  estado          text not null default 'Pendiente',   -- Pendiente | Realizado
  comentarios     text,
  fecha_realizado date,
  orden           integer,
  usuario         text
);
create table if not exists public.bd_compite_indicadores (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  nombre     text not null,
  calculo    text,                      -- cómo se calcula
  meta       text,                      -- "60%" · "≥ 85%" · "≤ 5%"
  orden      integer,
  activo     boolean not null default true
);
create table if not exists public.bd_compite_valores (
  id           bigserial primary key,
  updated_at   timestamptz not null default now(),
  indicador_id bigint not null references public.bd_compite_indicadores(id) on delete cascade,
  semana       date not null,           -- lunes de la semana (ISO)
  valor        numeric,                 -- en % (ej. 62.5)
  comentario   text,
  usuario      text,
  unique (indicador_id, semana)
);

do $$
declare t text;
begin
  foreach t in array array['bd_compite_compromisos', 'bd_compite_indicadores', 'bd_compite_valores'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists frc_leer on public.%I', t);
    execute format('drop policy if exists frc_agregar on public.%I', t);
    execute format('drop policy if exists frc_modificar on public.%I', t);
    execute format('drop policy if exists frc_eliminar on public.%I', t);
    execute format('create policy frc_leer on public.%I for select to authenticated using ((select public.frc_compite_ve()))', t);
    execute format('create policy frc_agregar on public.%I for insert to authenticated with check ((select public.frc_compite_ve()) and (select public.frc_puede(array[''operaciones''], ''subadmin'')))', t);
    execute format('create policy frc_modificar on public.%I for update to authenticated using ((select public.frc_compite_ve()) and (select public.frc_puede(array[''operaciones''], ''subadmin''))) with check ((select public.frc_compite_ve()) and (select public.frc_puede(array[''operaciones''], ''subadmin'')))', t);
    execute format('create policy frc_eliminar on public.%I for delete to authenticated using ((select public.frc_compite_ve()) and (select public.frc_puede(array[''operaciones''], ''admin'')))', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to authenticated;

-- Datos iniciales (solo si las tablas están vacías)
insert into public.bd_compite_compromisos (directorio, compromiso, responsables, area, fecha_propuesta, estado, comentarios, orden)
select * from (values
  (5, 'Trabajar en comparativo de funcionalidades base para software de gestión de maquinarias', 'Ignacio | Christian', null, 'Enero', 'Realizado', 'A presentar en directorio N°7', 1),
  (8, 'Evaluar posibilidad de venta de activo fijo inutilizado', 'Ignacio', 'Operaciones', 'Abril', 'Realizado', 'Debería ser presentado en directorio N°10', 2),
  (8, 'Tomar decisión en conjunto con operaciones sobre la implementación de ley de 40 hr', 'Christian | Sergio | Ignacio', 'Equipo completo', 'Marzo', 'Realizado', 'Cierre con decisión de salida viernes 14.30 hr', 3),
  (9, 'Preparar presentación sobre potenciales activos para la venta (inutilizados)', 'Ignacio', 'Operaciones', 'Mayo', 'Realizado', 'Se presenta un listado de activos, se define en julio presentar una estrategia completa del área.', 4),
  (10, 'Presentar análisis completo del parque de equipos: cantidad óptima de equipos disponibles, presupuesto anual de mantención y reparación por familia de equipo', 'Ignacio', 'Operaciones', 'Julio', 'Realizado', null, 5),
  (12, 'Definir una política de renovación de flota por diferentes criterios que determine cuándo un equipo se repara, se mantiene o se vende y la oportunidad de la toma de decisiones', 'Ignacio', 'Operaciones', 'Agosto', 'Realizado', 'Se presenta un avance y se solicita profundización en los siguientes directorios.', 6),
  (12, 'Construir programa de reparación priorizado de los 62 equipos (por criterio técnico, económico y comercial), con programa de compra de repuestos asociado, sin usar el 100% de la capacidad del taller', 'Ignacio', 'Operaciones', 'Agosto', 'Realizado', 'Se presenta y se solicita dar continuidad en los siguientes directorios a través de nuevos compromisos', 7),
  (12, 'Implementar análisis piloto de rentabilidad por equipo (5 equipos de distintas líneas), cruzando costo por AFI con ingreso, como base de la política de renovación', 'Ignacio', 'Operaciones', 'Agosto', 'Realizado', 'Se presenta en directorio de agosto y se solicita incorporar mayor información en base de datos para mejor análisis', 8),
  (12, 'Definir acuerdos de niveles de servicio (SLA) entre Comercial y Operaciones para la disponibilidad y mantención de equipos', 'Evelyn │ Ignacio', 'Comercial | Operaciones', 'Agosto', 'Realizado', 'Se presentan los requerimientos y se acuerda la metodología de solicitud de información entre el área comercial  y el área de operaciones', 9),
  (13, 'Enviar presentación y planillas actualizadas para revisión detallada del equipo', 'Ignacio', 'Operaciones', 'Agosto', 'Pendiente', 'Se solicita avance por correo. Respuesta es que están trabajando en aquello. No se envía información', 10),
  (13, 'Consolidar toda la información de equipos en una sola base de datos común (con columnas que identifiquen tipo de equipo, contrato/sin contrato, estado, etc.), para analizar con tablas dinámicas', 'Ignacio', 'Operaciones', 'Septiembre', 'Realizado', null, 11),
  (13, 'Completar el cuadro de rentabilidad por equipo agregando columnas de costo de mantención, horas de uso y vida útil restante estimada para poder decidir reparación o venta', 'Ignacio', 'Operaciones', 'Septiembre', 'Pendiente', 'Se solicita avance por correo. Respuesta es que están trabajando en aquello. No se envía información', 12),
  (13, 'Continuar el plan de reparación: 33 equipos operativos al 25 de septiembre y los 64 hacia los primeros días de diciembre, evaluando aparte los 5 equipos con problemas de motor', 'Ignacio', 'Operaciones', 'Sep – Dic', 'Realizado', null, 13),
  (13, 'Terminar la evaluación y valorización de los equipos pendientes por parte del Servicio Técnico y consolidar el listado de venta', 'Ignacio', 'Operaciones', 'Septiembre', 'Pendiente', 'Se solicita avance por correo. Respuesta es que están trabajando en aquello. No se envía información', 14)
) as v(directorio, compromiso, responsables, area, fecha_propuesta, estado, comentarios, orden)
where not exists (select 1 from public.bd_compite_compromisos);

insert into public.bd_compite_indicadores (nombre, calculo, meta, orden)
select * from (values
  ('Disponibilidad de flota (Ready to Rent)', 'Equipos disponibles para arriendo ÷ total de equipos FRC (excluye equipos a la venta).', '60%', 1),
  ('Cumplimiento del plan de mantención preventiva y correctiva', 'Mantenciones programadas ejecutadas dentro del plazo ÷ mantenciones programadas.', '≥ 85%', 2),
  ('Cumplimiento del plan de reparación de equipos', 'Reparaciones programadas ejecutadas dentro del plazo ÷ reparaciones programadas.', '≥ 85%', 3)
) as v(nombre, calculo, meta, orden)
where not exists (select 1 from public.bd_compite_indicadores);
