# CONTEXTO PARA CLAUDE · Sistema FRC (Control de Equipos)

> Léeme antes de cambiar cualquier cosa. Este archivo resume cómo está hecho el sistema y cómo se trabaja en él.
> El historial detallado de cambios está al final de `LEEME.md` (cada entrada `## AAAA-MM-DD · título`).
> Última actualización de este archivo: 2026-12-31.

## 1. Dónde está el proyecto

Hay **dos copias** del mismo código, y **cada cambio va en las dos**:

| Carpeta | Uso | Finales de línea |
|---|---|---|
| `C:\Users\logis\OneDrive\Documentos\GitHub\Control-Equipos-FRC` | Repositorio GitHub (cuenta personal del autor, privado) | La mayoría LF; **algunos archivos CRLF** (ver abajo) |
| `C:\Users\logis\Downloads\FRC_Control_AFI_modular\frc-app` | Copia de trabajo | LF |

Archivos que en **Control-Equipos-FRC** van con **CRLF** (convertir antes de escribir: `sed -i 's/$/\r/'`):
`js/modules/inventario/inventario.view.js`, `js/modules/inventario/modal-nuevo-equipo.template.js`,
`js/modules/inventario/modal-nuevo-equipo.view.js`, `js/modules/taller/reparacion.view.js`, `js/core/excel.js`,
`js/modules/filtros/filtros.template.js`, `js/modules/filtros/filtros.view.js`, `js/modules/programas/programas.dashboard.js`.
Ante la duda: comparar con el archivo que ya está en esa carpeta (si tiene `\r`, mantener CRLF). `LEEME.md` respeta lo que tenga.

## 2. Tecnología

- Página web estática: `index.html` + **Vue 3 (global, sin build)** + **Tailwind CDN 3.4** + Font Awesome. PWA (`sw.js`, `manifest.json`).
- Datos en **Supabase** (Postgres + Storage + RLS). Cliente en `js/core/supabase.js`, nombres de tablas en `js/core/tablas.js`.
- Plantillas de componentes en archivos `*.template.js` (string `/* html */`), lógica en `*.view.js` / `*.service.js`, conversión de filas en `*.mapper.js`.
- Excel con ExcelJS (`js/core/excel.js`: `nuevoLibro`, `hojaTabla`, `hojaDashboard`, `descargarLibro`). PDF con html2canvas + jsPDF / pdf-lib.
- Estado global en `js/core/store.js` (`dbEquipos`, `dbIntervenciones`, `currentTab`, `usuarioActivo`…). Menú en `js/core/menu.js`.

## 3. Estructura

```
index.html · LEEME.md · sw.js · manifest.json
js/core/      store, supabase, tablas, utils, menu, sesion (APP_VERSION), excel, horometros,
              analisis-fallas (clasifica registros), navegacion (botón Volver), ver-documento…
js/modules/   aceites areas bodega compite configuracion costos dashboard entradas epp estados
              estandarizacion fallas filtros finanzas formatos general historial indicadores
              inventario mecanicos minutas motores movimientos oc oficina ot programas pruebas
              recordatorios repuestos rutas seguridad sigema taller vehiculos ventas
sql/          un archivo por cambio de base de datos (idempotentes: se pueden correr de nuevo)
plantillas/ icons/ img/ css/ descargas/ tools/
```

Módulos clave:
- **inventario/**: un solo módulo con pestañas General · Equipos · Vehículos · Accesorios (`accesorios.js` tiene pestañas, accesorios, uso propio/arriendo, secciones con ticket, dashboard, cambio rápido de estado). Perfil de equipo (`perfil-equipo.*`, `perfil.service.js`), ficha de accesorios (`ficha-accesorio.view.js`), PDF disponibles (`disponibles-pdf.js`).
- **vehiculos/**: AFI = patente `XXXX-XX`. Documentos, km, uso propio/arriendo.
- **historial/**: BD_HISTORIAL (reportes / intervenciones). Formulario `form-mantencion.*`, tabla `tabla-historial.view.js`.
- **programas/** y **taller/**: programas de reparación y mantención, naves, OT de taller, pestaña **KPI** (`taller/kpi-reparacion.view.js` + `kpi-reparacion.excel.js`).
- **repuestos/** (Pedida de repuestos, cotizaciones, OC), **ot/**, **mecanicos/** (app móvil), **oficina/** (contratos), **finanzas/**.

## 4. Reglas de trabajo (siempre)

1. Hacer el cambio en **las dos carpetas**.
2. Subir `APP_VERSION` en `js/core/sesion.js` (formato `'AAAA-MM-DD descripcion corta'`).
3. Agregar una entrada al final de `LEEME.md`: `## AAAA-MM-DD · Título` + viñetas de lo que cambió.
4. Si hay cambio de base de datos: crear `sql/nombre.sql` (idempotente: `add column if not exists`, `create or replace`, `drop trigger if exists`… y `notify pgrst, 'reload schema';`) y **además** dar el SQL en el chat para copiar en Supabase → SQL Editor.
5. Entregar el texto para **GitHub Desktop**: Summary (una línea) y Description (viñetas + APP_VERSION).
6. Responder en **español**, corto y claro. Gastar pocos tokens.
7. Antes de editar, leer la versión **actual** del archivo en la carpeta (no trabajar sobre copias viejas).
8. Probar lo que se pueda (sintaxis con `node --check`, plantillas con `@vue/compiler-dom`, pantalla con Playwright y datos de prueba).

## 5. Permisos y seguridad

- Roles por área: helpers SQL `frc_puede(areas,'subadmin'|'admin')`, `frc_es_miembro()`, `frc_es_admin_general()`. En la web: `puedeEditar`, `isAdmin`, `$adminGeneral`, `soloEditor()`.
- **Exportar a Excel = solo Admin general** (en plantillas `v-if="$adminGeneral"`). Excepciones: **Exportar Minuta** → también el Admin de Operaciones; Excel de **Programas** y **Exportar KPI** del programa de reparación → cualquiera con acceso al módulo. **PDF disponibles** → cualquiera con acceso al inventario.
- **Finanzas**: solo usuarios de Finanzas y Admin general; nunca mostrar montos en el perfil del equipo.
- **Pedida de repuestos**: subir / editar / quitar cotizaciones y OC y cerrar un pedido → Admin o Subadmin de Operaciones (y Admin general). Reabrir un pedido cerrado → solo Admin general.
- **Nunca** escribir ni guardar claves (SII, SkySat, Softland, etc.) en el código. Solo como secreto de Supabase y si el dueño lo decide.
- Datos de contacto para el PDF de disponibles (públicos): +56 9 8294 1694 · arriendos@fastrentalchile.cl · ventas@fastrentalchile.cl · https://fastrentalchile.cl/ · Machalí, Rancagua.

## 6. Base de datos (lo más usado)

- `BD_INVENTARIO`: afi, tipo, marca, modelo, ubicacion, locacion_id, empresa_arriendo, disponibilidad (Operativo / Disponible / En Traslado / En Mantencion / Fuera de Servicio / Venta), horometroactual, frecuencia_mantencion, foto, anio, chasis, n_motor, afi_sigema, **categoria** (ACCESORIO/EQUIPO), **montado_en** (equipo al que se enlaza un accesorio), **ficha** (jsonb, ficha técnica y `frec_meses`; 0 = sin mantención), **uso** (ARRIENDO/PROPIO).
  Triggers `accesorio_sigue_equipo.sql`: los accesorios enlazados siguen la disponibilidad de su equipo.
- `BD_HISTORIAL`: afi, fecha, causa, causa_intervencion (causa detallada), descripcion, **tipo_mantencion** (PREVENTIVA/PREDICTIVA/CORRECTIVA), **tipo_horas_mantencion** ('250 hrs' / '500 hrs' / '1000 hrs' / 'INTERMEDIA', solo en mantenciones), hora_inicio/termino/total, mecanico_1..4, numero_folio, numero_ot, numero_oc, uso_de_art (= programa), reparacion_terminada, link_art, link_bloqueo, contrato, **adicionales** (jsonb, causa ENTREGA). Borrados → `bd_historial_borrados` (RPC `frc_historial_borrar` / `frc_historial_restaurar`).
- Programas: `bd_programas_calendarios`, `bd_programas_items`, `bd_programas_carpetas`. Taller: `bd_taller_reparaciones` (nave, estado ESPERA/EN_NAVE/FALTANTES/LISTO, programa_id, programa_item_id, fecha_ingreso, fecha_salida, historial).
- OT: `bd_ot`; OC: `bd_oc`; vehículos: `bd_vehiculos`, `bd_vehiculos_km`, `bd_vehiculos_documentos`; contratos (`bd_contratos`), mecánicos (`bd_mec_intervenciones`), equipos externos (`bd_equipos_externos`).

## 7. Lógica que conviene conocer

- **Mantención por horómetro**: `core/horometros.js` → `claseMantencion(i)` (COMPLETA / INTERMEDIA según causa, tipo y horas). Accesorios: mantención por tiempo (`mantAccesorio`, meses).
- **Análisis de fallas** (`core/analisis-fallas.js`): `evaluarRegistro(r)` lee causa + causa detallada + descripción → FALLA / HALLAZGO / INSPECCION_OK / ACTIVIDAD / MANTENCION. Solo FALLA y HALLAZGO cuentan como fallas. `saludEquipo` + `hallazgosPositivos` muestran lo bueno.
- **Horas entre fallas** (`core/horas-falla.js`): `horoDe(r)` = horómetro del incidente (REAL / ESTIMADO / DUDOSO); `ciclosDe(afi, fallas)` = cada cuántas horas se repite (problema, pieza, sistema) y próxima estimada. Componentes `<horo-falla>` y `<ciclos-falla>` en `fallas/horas-falla.view.js`.
- **Programa de reparación**: la nave real de cada equipo sale del taller (`naveRealItemPrograma`), "no programados" = reparaciones sin programa en la vigencia, `estadiaTaller` / `indicadoresReparacion` calculan días en taller e indicadores.
- **Minutas**: `resumenItems` → % Cumplimiento (solo tareas exigibles a la fecha de corte `corteMinuta`; null si no hay) y % Avance (realizadas / total). El Excel repite el cálculo con fórmulas. Lo borrado o reemplazado queda en `bd_minutas_respaldos` (trigger) y se restaura con `frc_minuta_restaurar`. `reprogramadaDe` = tareas con el plazo corrido.
- **Accesorios**: tipos en `TIPOS_ACC` (rampla, cama baja, pluma, tablero transferencia, estanque, transformador, balde, martillo hidráulico, bomba peristáltica, otro) con su ficha en `ficha-accesorio.view.js`.

## 8. Pendientes conocidos

- **Pluma Tadano PM 50.5** (serie G16202102413, cert. 16-12-2026, vence 16-06-2027): falta confirmar el modelo exacto (PM 50522/50523/50524 PX C) y el AFI para llenar su ficha.
- **Importador Softland** (compras de equipos): en espera de un Excel de muestra. Ojo: en Softland el AFI puede venir como "GEN400" → normalizar (quitar prefijo, validar tipo, lista "por revisar" y tabla de equivalencias).
- Fichas técnicas de los accesorios nuevos: llenar con marca/modelo cuando se tengan.
- SQL que el dueño debe confirmar si ejecutó: `inventario_uso.sql`, `accesorio_sigue_equipo.sql`, `historial_tipo_horas.sql`, `historial_adicionales.sql`, `inventario_accesorios*.sql`, `pedida_fecha_recibido.sql`, `historial_borrados.sql`, `falla_reparada_manual.sql`, `contratos_grupos.sql`, `minutas_respaldos.sql`.

## 9. Mensaje para empezar una conversación nueva

> Trabajo en mi sistema web FRC (Vue + Supabase). Las carpetas conectadas son Control-Equipos-FRC (repo GitHub) y frc-app; cada cambio va en las dos. Antes de nada lee `CONTEXTO_CLAUDE.md` y el final de `LEEME.md`.
