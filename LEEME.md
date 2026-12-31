# Control AFI & Programación — FRC (versión modular)

Aplicación Vue 3 + Supabase separada en módulos. **No requiere compilación**: se sube la carpeta completa al hosting tal cual.

> ⚠️ Debe abrirse desde un servidor web (Netlify, GitHub Pages, hosting propio…). Con doble clic (`file://`) los módulos JS no cargan.
> Para probar en el PC: `npx serve .` o `python -m http.server` dentro de la carpeta.

## Estructura

```
index.html                     ← liviano: solo carga librerías y js/main.js
css/styles.css                 ← estilos globales (parpadeo horómetro, scrollbars)
js/
  main.js                      ← arma la app: header, menú lateral (hamburguesa), pantallas y modales
  core/
    menu.js                    ← ÁREAS del menú lateral y sus módulos (Operaciones, Ventas, Seguridad, RRHH, Finanzas, Administración, General)
    supabase.js                ← conexión, helper sb() que detecta errores, subida de archivos
    tablas.js                  ← nombres EXACTOS de las tablas de Supabase
    store.js                   ← estado compartido (usuario, tablas cargadas) y carga de datos
    utils.js                   ← fechas, números, AFI, CSV, lectura de Excel
    horometros.js              ← cálculo predictivo de horómetros / próxima mantención
    comunes.js                 ← funciones que usan todas las pantallas
    sesion.js                  ← sesión persistente (F5 no cierra sesión), cierre por 5 min de inactividad, pestaña en la URL
  modules/
    dashboard/                 ← DASHBOARD
    inventario/                ← INVENTARIO AFI (+ Perfil de Equipo y modal Nuevo Equipo)
    programas/                 ← PROGRAMAS Mantención / Reparación (+ modales Crear Programa / Asignar Equipo)
    taller/                    ← TALLER: naves de reparación (tarjetas con foto y % de avance, OT para mecánicos)
    minutas/                   ← MINUTAS (mejora continua semanal: carpetas Año → Mes, dashboard por minuta y general, importar Word/Excel, exportar)
    areas/                     ← ÁREAS Y LOCACIONES (Empresa → Área → Sector → Locación → AFI) + selector en cascada reutilizable
    movimientos/               ← MOVIMIENTOS (+ modal Registrar Movimiento)
    historial/                 ← HISTORIAL (+ formulario de Mantención)
    aceites/                   ← CONTROL ACEITES
    configuracion/             ← CONFIG & USUARIOS (+ Login)
    filtros/                   ← FILTROS (referencia cruzada por marca/modelo, comparativo de precios por proveedor)
    bodega/                    ← BODEGA FILTROS (inventario general de filtros, ARMAR KIT, movimientos)
    formatos/                  ← FORMATOS (Área → Norma ISO) + carpeta de documentos reutilizable (también Ficha Técnica de equipos)
    general/                   ← INICIO (bienvenida) + pantalla "En construcción" para áreas sin módulos aún
```

### Menú lateral por áreas

Los módulos se abren con el botón ☰ (esquina superior izquierda). El menú se cierra al elegir un módulo, al hacer clic fuera o con `Esc`.

| Área | Módulos |
|---|---|
| Inicio | Bienvenida ("Bienvenido al Sistema de Gestión FRC" + logo grande). Es la primera pantalla al iniciar sesión; también se llega haciendo clic en el logo del header |
| Operaciones | Dashboard, Inventario AFI, Programas Mantención, Programas Reparación (Taller), Minutas, Áreas y Locaciones, Movimientos, Historial, Control Aceites, Filtros, Bodega Filtros |
| Ventas · Seguridad · RRHH · Finanzas · Administración | En construcción (pantalla "Próximamente") |
| General | Formatos, Config & Usuarios |

- El botón **Agregar Mantención** solo aparece en módulos de **Operaciones** (y para usuarios con permiso de edición).
- Bajo el título del header se muestra el área y módulo actual (ej. *Operaciones › Inventario AFI*).
- **Para agregar un módulo a un área:** sumarlo en `js/core/menu.js` (dentro de `modulos` del área; quitar el "Inicio …" con `placeholder` si ya no se necesita) y registrar su vista en `main.js`. La URL `#clave` queda válida automáticamente.

### Permisos por área (usuarios)

> ⚠️ Ejecutar una vez **`sql/permisos_areas.sql`** en Supabase (agrega la columna `permisos` a `usuarios` y pasa los Subadmin antiguos a "Subadmin de Operaciones").

- **Admin general** (`rol = 'admin'`): todo en todas las áreas y es el **único** que crea/elimina usuarios y cambia permisos (Config & Usuarios). El usuario `logistica` es el principal: no se puede eliminar ni bajar.
- **Usuario por área** (`rol = 'lectura'` + `permisos` jsonb, ej. `{"operaciones":"admin","finanzas":"subadmin"}`). En cada área tiene uno de estos niveles:
  - **Admin del área** → agregar, modificar y eliminar todo dentro de esa área.
  - **Subadmin** → lo que hacía el Subadmin (horómetros, mantenciones, equipos, estado "Realizado" en Programas; sin eliminar).
  - **Solo lectura** → ve el área pero no modifica (área que no aparece en `permisos` = solo lectura).
- Todos ven todas las áreas; los botones de edición aparecen solo donde el usuario tiene permiso.
- En el header se muestra el nivel del usuario en el área actual (ej. *Juan (Admin Finanzas)*).
- Implementación: `core/store.js` (`nivelEnArea`, `isAdmin`/`isSubadmin`/`puedeEditar` calculados según el área de la pantalla actual, `soloAdminGeneral()`). Los módulos no cambiaron: siguen usando `isAdmin`, `soloAdmin()`, `soloEditor()`.
- Los permisos se validan en el navegador **y en la base de datos (RLS)**: ver la sección Seguridad.

## 🔗 Programas de mantención ↔ Historial

- Al guardar una mantención en el **Historial** con **Programa** seleccionado, el equipo queda **REALIZADO** en ese programa
  (fecha realizada = fecha de la mantención, horómetro = el de la mantención; en programas de MANTENCIÓN descuenta el KIT como el switch).
- Si el equipo está **varias veces** en el programa, las mantenciones se asignan en orden de fecha: 1 mantención → la fecha programada
  más baja; 2 mantenciones → la más baja y la siguiente; etc.
- En el formulario de mantención, la lista de programas muestra primero los que tienen ese AFI y su próxima fecha pendiente.
- En el programa, bajo *Fecha Realizada* aparece el enlace al registro del Historial (fecha y N° OT).
- Botón **Sincronizar con Historial** (en el programa): marca de una vez los equipos que ya tenían su mantención registrada.
- Desmarcar sigue siendo manual (si se borra una mantención del Historial, el ítem no vuelve solo a Pendiente).

## 📝 Órdenes de Trabajo (OT) — Operaciones → Órdenes de Trabajo

> ⚠️ Ejecutar una vez **`sql/ot.sql`** en Supabase (crea `bd_ot` con sus permisos).

- **Formato FRC-RE-OPE-006** idéntico al Excel: el editor muestra la misma hoja; las celdas amarillas se rellenan.
- Al escribir el **ID EQUIPO (AFI)** se completan Equipo, Marca, Modelo y Hrs actual desde el Inventario. Hrs prox. mant. se escribe a mano.
- **Tipo de mantención** y **Pauta** (250/500/1000/5000): clic en el cuadro para marcar la X.
- El **folio se escribe a mano** en la celda FOLIO de la hoja (se sugiere el mayor + 1). No se puede repetir: si ya existe, avisa.
- **Excel**: rellena la plantilla original `plantillas/FORMATO_OT.xlsx` (mismas combinaciones, bordes, logo y configuración de impresión).
- **Imprimir**: abre la hoja lista para imprimir en carta vertical (80 %, como el Excel).
- **Estado**: *Pendiente* → *Realizada* cuando en el **Historial** existe una mantención con ese **N° OT** (botón *Registrar en Historial*:
  abre el formulario de mantención con AFI, N° OT, tipo, horómetro, actividades y personal ya rellenados). En el Historial, el N° OT es un enlace que abre la OT.
- **Importar OT (Excel)** (solo Admin): uno o varios archivos con el mismo formato. Lee todas las celdas del formato (fechas y horas
  incluidas). El folio sale de la celda FOLIO o, si está vacía, del nombre del archivo (ej. `OT 45.xlsx`). Si el folio ya existe, pregunta si reemplazar.
- **Vinculados**: en la lista y dentro de la OT se ven las mantenciones del Historial con ese N° OT y su documento adjunto (botón *Ver documento*).
- Permisos: crear/editar = Subadmin o Admin de Operaciones · anular/eliminar = Admin.
- Si cambia el Excel del formato: reemplazar `plantillas/FORMATO_OT.xlsx` y ejecutar
  `python tools/generar_formato_ot.py plantillas/FORMATO_OT.xlsx js/modules/ot/ot.formato.js` (las celdas de datos están definidas en ese script).

## 🏭 Programas separados + Taller de reparación (2026-11-05)

> ⚠️ Ejecutar una vez **`sql/taller.sql`** en Supabase (crea `bd_taller_reparaciones` y agrega `bd_ot.reparacion_id`).
> Si después se vuelve a ejecutar `seguridad_paso1_auth_rls.sql`, la tabla nueva ya está en su lista.

**Menú (Operaciones → Gestión operacional):** el antiguo *Programas* ahora son dos submódulos:
- **Programas Mantención** (`#progMantencion`): carpeta Mantención, tabla, Gantt, kits, sincronizar con Historial (igual que antes).
- **Programas Reparación** (`#progReparacion`): pestañas **Taller · Naves** y **Programas y Gantt** (la vista de siempre, solo Reparación, con columna nueva **TALLER**).
- El enlace antiguo `#programas` abre Programas Mantención. El modal *Asignar Equipo* solo ofrece programas del submódulo donde se abrió.

**Taller · Naves** (pensado para el PC del taller, letra y botones grandes, botón *Pantalla completa*):
- Tarjeta grande por **NAVE** con la **foto del equipo** (campo `foto` del Inventario), AFI, programa, OT, tiempo en nave y **% de avance**
  (= actividades de sus OT con fecha de término / actividades escritas). Se refresca sola cada 45 s (se pausa con una ventana abierta).
- **Nave vacía** → *Ingresar equipo*: lista los equipos del **programa de reparación** (seleccionado arriba; por defecto el vigente) que faltan,
  primero los **recomendados** (programados en esa nave y con fecha de inicio ya cumplida); también los que están en espera y
  **“Equipo nuevo · agregar a nave”** (AFI que no está en el programa → queda además en **Equipos reparación sin programa**, columna derecha).
- **REPARAR** (o clic en la foto): muestra la OT del equipo con sus actividades como casillas grandes. Al marcar una actividad se guarda
  la fecha y hora de término en la OT (igual que en el papel); se pueden agregar actividades (máx. 20, como el formato) y el ejecutante.
  Si no tiene OT: *Crear OT y empezar* (folio manual, sugerido el mayor + 1, tipo Correctiva) o enlazar una OT existente del mismo AFI.
- **Sacar**: pregunta **¿quedó reparado?**
  - **Sí** → la nave queda libre, el equipo queda **Disponible** en el Inventario y **REPARADO** en el programa.
  - **No** → se escribe **qué le falta** (sugiere las actividades pendientes) y opcionalmente se agrega como actividades pendientes en la OT.
    Queda en **Salieron con faltantes** (con su OT y pendientes) para reingresarlo a una nave.
- Al ingresar a una nave, el equipo pasa a **En Mantencion** en el Inventario.
- Abajo: **Resumen de reparación** del programa (Por ingresar · En nave · Con faltantes · Listos) y **OT de reparación** (dónde está cada equipo y avance).
- Una nave = un equipo (índice único en la BD: si dos PC intentan ocupar la misma nave, el segundo recibe aviso).

**Órdenes de Trabajo:** en el editor hay un cuadro **Programa de reparación / Taller** para enlazar la OT a un equipo del programa de
reparación o a *Equipos reparación sin programa* (opción **“+ Agregar a Equipos reparación sin programa”** si el AFI no está en el programa).
La lista de OT tiene la columna **Taller**. Las actividades terminadas de la OT suman al % de la nave.

Permisos: ver = todos · ingresar/sacar/marcar actividades = Subadmin o Admin de Operaciones · quitar de la lista = Admin.
Archivos: `js/modules/taller/` (`taller.service.js`, `taller.template.js`, `taller.view.js`, `reparacion.view.js`), `sql/taller.sql`.
⚠️ La sesión se cierra a los 5 min sin actividad (`core/sesion.js`): en el PC del taller los mecánicos tendrán que volver a entrar si nadie lo toca.

### Taller v2 (2026-11-05): OT del mecánico, problemas nuevos, firmas y "sacar por error"

> ⚠️ Ejecutar una vez **`sql/taller_firmas_problemas.sql`** (columna `bd_ot.firmas` y tabla `bd_taller_problemas`).

- **REPARAR**: el mecánico **no crea OT**. Ve las OT ya creadas del AFI y presiona **Unir esta OT**. Operaciones (Subadmin/Admin)
  también puede unirla desde *Órdenes de Trabajo → Programa de reparación / Taller*; apenas se une, le aparece al mecánico.
  Si no hay OT, se le avisa que Operaciones debe crearla. Solo el **Admin** puede crear la OT desde el taller (cuadro plegado "Crear la OT aquí").
- En la OT unida, el mecánico completa (se guarda solo al escribir): **ejecutante, F. inicio, F. término, H. inicio, H. término** de cada actividad,
  **insumos** (aceites/lts, repuestos, fecha, retira), **personal asignado** (nombre, cargo, firma), **pauta** y **mecánico / supervisor responsable con firma**.
  La descripción de las actividades solo la cambia el Admin (y solo él agrega o quita actividades).
- **Enviar nuevo problema para OT**: el mecánico escribe lo que encontró; queda *Esperando al Admin*. El Admin lo ve en la tarjeta de la nave y en
  el panel **Problemas nuevos para OT**; lo corrige si quiere y lo **agrega a la OT** como actividad, o lo **rechaza** (con motivo).
- **Firmas** dibujadas con el mouse o con el dedo (pantalla touch). Se ven sobre la hoja de la OT (editor e impresión). El Excel exportado no las incluye
  (usar Imprimir → Guardar como PDF).
- **Sacar por error / prueba** (solo Admin): deshace el ingreso a la nave sin marcar reparado ni faltantes; el equipo vuelve a su estado y
  disponibilidad anteriores. Si la reparación se creó solo para ese ingreso (sin OT ni problemas), se borra.
- Componente reutilizable: `js/core/firma-pad.js` (`<firma-pad>`).
- **Aceites y repuestos** (en REPARAR): *Aceites utilizados* = filas 1 a 4 de insumos del formato; *Repuestos utilizados* = desde la fila 5,
  con botón **Agregar repuesto** sin límite. En la hoja caben 6 repuestos; los demás se imprimen en una **hoja anexa** (el Excel exportado solo lleva las 10 filas del formato).

## 🔒 Seguridad (Supabase Auth + RLS) — actualizado 2026-11-03

**Qué cambió**
- Las contraseñas ya **no están en la tabla `usuarios`**: las guarda Supabase Auth, cifradas, y se validan en el servidor.
- La sesión es un **token firmado** por Supabase (antes bastaba escribir el nombre de usuario en el navegador para entrar).
- **RLS activado** en todas las tablas: sin iniciar sesión no se puede leer ni modificar nada, aunque se use la llave `anon`.
  Cada acción se valida en la base de datos según el nivel por área (Admin general / Admin del área / Subadmin / Lectura).
- Se eliminó el usuario de respaldo con clave fija que había en el código.
- Contraseñas: mínimo **10 caracteres, con letras y números**. Al entrar con una clave inicial o temporal, el sistema obliga a cambiarla.
- Botón 🔑 en el encabezado → cada usuario cambia su propia contraseña.
- *Config & Usuarios* → columna **Clave**: el Admin general asigna una contraseña temporal (cierra las sesiones de ese usuario).
- SheetJS actualizado a 0.20.3 (la 0.18.5 tenía vulnerabilidades al abrir archivos Excel).

**Cómo instalarlo (hacerlo todo seguido, la versión antigua deja de funcionar al ejecutar el SQL)**
1. *Supabase → Authentication → Sign In / Providers → Email*: **desactivar "Allow new users to sign up"**
   (los usuarios solo los crea el Admin general desde la app). Dejar activo el proveedor Email.
2. *Supabase → Authentication → Sign In / Providers → Email*: **Minimum password length = 10** y
   **Password requirements = letras y números** (si tu plan lo muestra).
3. *Supabase → SQL Editor*: ejecutar **`sql/seguridad_paso1_auth_rls.sql`**. Al final muestra la lista de usuarios con `migrado = true`.
   Revisa los avisos (NOTICE/WARNING): si alguna tabla aparece "sin RLS", avisar para agregarla.
4. Subir la carpeta completa al hosting y actualizar con **Ctrl + F5**.
5. Entrar con `logistica` y su contraseña actual → el sistema pide una nueva. Cada usuario hace lo mismo al entrar.
6. Cuando todos entren bien (unos días después), ejecutar **`sql/seguridad_paso2_limpieza.sql`**
   (borra definitivamente las contraseñas antiguas que quedaron respaldadas).

**Detalles técnicos**
- Cada usuario tiene un correo interno `usuario@usuarios.frchile.cl` (no se envían correos). Se arma igual en
  `emailDeUsuario()` (`js/core/supabase.js`) y `public.frc_email()` (SQL): si se cambia uno, cambiar el otro.
- `usuarios` tiene columnas nuevas: `auth_id`, `email`, `debe_cambiar_clave`.
- Funciones SQL: `frc_nivel(area)`, `frc_puede(areas, minimo)`, `frc_admin_crear_usuario`, `frc_admin_cambiar_clave`,
  `frc_admin_eliminar_usuario`, `frc_clave_cambiada`. El usuario `logistica` está protegido por un trigger.
- **Tabla nueva** → agregarla a la lista del punto 7 de `seguridad_paso1_auth_rls.sql` y volver a ejecutarlo
  (si no, queda sin RLS). Los scripts antiguos (`filtros.sql`, `minutas.sql`, etc.) crean políticas `anon_all`:
  **si se vuelve a ejecutar alguno, ejecutar después otra vez `seguridad_paso1_auth_rls.sql`.**
- Las reglas finas del Subadmin (ej. no cambiar fechas de un ítem asignado) siguen validándose en la app;
  la base de datos asegura lo principal: sin login nada, Lectura no modifica, solo Admin elimina en las tablas principales.
- Archivos (bucket `archivos_frc`): subir/borrar requiere sesión con nivel Subadmin o Admin. El bucket sigue siendo
  público para que funcionen los enlaces ya guardados; quien tenga un enlace puede abrir ese archivo.
- Supabase Auth limita los intentos de login fallidos por IP (*Authentication → Rate Limits*).

Cada módulo tiene:
- `*.template.js` → el HTML de la pantalla
- `*.service.js` → la lógica (filtros, guardar, eliminar, importar)
- `*.view.js` → el componente que une plantilla + lógica
- `*.mapper.js` → (si aplica) cómo se convierte la fila de Supabase al objeto de la app

## ✅ Acción requerida en Supabase

1. **Agregar la columna `horometro` a `bd_programas_items`** (la tabla "Horómetro realizado" de los Programas de Mantención no tiene dónde guardarse):
   ```sql
   ALTER TABLE public.bd_programas_items ADD COLUMN IF NOT EXISTS horometro numeric;
   ```
   Mientras no exista, la app guarda igual las fechas y el estado, y avisa que el horómetro no se guardó.
2. **Tabla `bd_formatos`** (Formatos y Fichas Técnicas). Si ya existe con `carpeta`, `nombre`, `link`, no hay que hacer nada; si no:
   ```sql
   CREATE TABLE IF NOT EXISTS public.bd_formatos (
     id bigserial PRIMARY KEY, carpeta text NOT NULL, nombre text, link text NOT NULL, created_at timestamptz DEFAULT now()
   );
   ```
   El bucket `archivos_frc` debe ser público. Los permisos de la tabla los pone `sql/seguridad_paso1_auth_rls.sql`.
3. **Módulo FILTROS** → abrir `sql/filtros.sql`, copiar todo en *Supabase → SQL Editor* y presionar **Run** (una sola vez).
   Crea `bd_filtros_precios` (lista de precios) y `bd_filtros` (filtros por marca/modelo), con sus permisos, y carga la
   planilla `filtros1234.xlsx` (108 códigos con precio, 12 proveedores, 269 precios). Si `bd_filtros` ya existía de la versión
   anterior, la ajusta sola (pasa sus precios a la lista). Se puede volver a ejecutar sin duplicar.
4. **Bodega de Filtros + KITS** → abrir `sql/bodega_filtros.sql`, copiar todo en *Supabase → SQL Editor* y **Run** (una vez).
   Crea `bd_filtros_stock`, `bd_filtros_kits`, `bd_filtros_kits_items` y `bd_filtros_movimientos` con sus permisos.
5. **Seguridad** → ver la sección *🔒 Seguridad* (ejecutar `sql/seguridad_paso1_auth_rls.sql` al final, después de los otros scripts).

## Errores corregidos

### Contra la base de datos (confirmados con el esquema)
| # | Problema | Corrección |
|---|----------|------------|
| 1 | Las tablas de programas se consultaban como `BD_PROGRAMAS_CALENDARIOS` / `BD_PROGRAMAS_ITEMS`, pero en la BD son **minúsculas** (Supabase distingue mayúsculas) → los programas no se guardaban ni cargaban. | Nombres corregidos en `core/tablas.js`. |
| 2 | Los filtros usados se guardaban en `kit_bodega` pero se leían de `filtros_json` (no existe) → siempre "Sin filtros". | Se lee y guarda en `kit_bodega`. |
| 3 | El refrigerante se buscaba como `aceite_refrigerante_50` (no existe) → nunca aparecía en Control Aceites. | Se usa `aceite_refrigerante_5050`. |
| 4 | Se enviaba `horometro` al crear ítems de programa y esa columna no existe → la asignación fallaba. | Ya no se envía al crear (ver acción requerida). |
| 5 | `frecuencia_mantencion` es `integer` y se podía enviar con decimales. | Se redondea. |

### Lógica
- **Errores de Supabase ocultos:** supabase-js no lanza excepciones, así que los `try/catch` vacíos mostraban "¡Guardado!" aunque fallara. Ahora todas las operaciones avisan el error real.
- **Asignaciones falsas:** si fallaba una asignación a un programa, el original igual agregaba un registro en pantalla que desaparecía al recargar. Eliminado.
- **Horómetro desde mantención:** al registrar una mantención se actualizaba el horómetro del equipo pero no su fecha, y eso falseaba el uso hrs/día. Ahora se actualizan ambos y solo si el historial se guardó bien.
- **Horómetro "NaN":** salía en equipos sin fecha de horómetro.
- **Filtro "Tipo Mantención" del Historial:** no encontraba nada (buscaba "PREVENTIVA" exacto y lo guardado es "PREVENTIVA 250 HRS").
- **"Tipo en horas":** siempre quedaba en "250 hrs". Ahora se toma del tipo elegido (ej. 500 hrs).
- **Fechas por defecto:** usaban UTC (después de las 21:00 en Chile daban el día siguiente). Ahora usan la hora local.
- **Permisos:** los usuarios de **solo lectura** podían cambiar el ON/OFF, las fechas y los horómetros de los programas. Ahora están bloqueados.
- **Perfil de equipo:** los gráficos se actualizan al cambiar los filtros. La lista de causas muestra solo las de ese equipo.
- **Importar inventario:** sobrescribía la frecuencia (250) y el horómetro (0) de equipos existentes si el Excel no traía esas columnas. Ahora solo actualiza las columnas que vienen en el archivo.
- **Importar movimientos:** ahora incluye el camión.
- **Control Aceites:** con un tipo de aceite seleccionado, "Suma Total" suma solo ese tipo.
- **Alta de equipo:** no permite crear un AFI duplicado.
- **Errores de carga:** si una tabla falla al cargar, se avisa en la consola en vez de cortar silenciosamente.

### Visual / técnico
- La pestaña del navegador mostraba `{{ config.title }}` y el "Color Body" nunca se aplicaba (estaban fuera de Vue).
- Se cargaban 2 versiones de Tailwind, una de ellas no funciona en navegador. Las librerías ahora tienen versión fija.
- `via.placeholder.com` ya no existe (el logo y las fotos salían rotos). Se reemplazó por una imagen generada localmente.
- La columna Aceites del Historial no se leía (texto amarillo claro sobre fondo amarillo).
- Al exportar el inventario a CSV salía `[object Object]` y la foto en base64.
- Los gráficos del Dashboard ya no dependen de `setTimeout`: se dibujan al abrir la pestaña y al cambiar los datos.

## Sin cambios (a pedido)
- **Login:** mismo mecanismo que el original. Las claves se leen desde la tabla `usuarios` y existe el acceso de respaldo `logistica/frc` si la tabla falla.
- La tabla antigua `BD_PROGRAMAS` existe en la BD pero la app no la usa.

## Formatos y Ficha Técnica

Todo se guarda en `bd_formatos`; la columna `carpeta` dice a qué pertenece cada documento:

| Dónde | Valor de `carpeta` |
|---|---|
| Ficha Técnica de un equipo (Perfil de Equipo) | `EQUIPO:<id del equipo>` |
| Formatos | `<ÁREA> / <NORMA>` — ej. `RRHH / ISO SEGURIDAD 45001` |

Áreas: OPERACIONES, RRHH, FINANZAS, ADMINISTRACION. Normas: ISO CALIDAD 9001, ISO MEDIO AMBIENTE 14001, ISO SEGURIDAD 45001
(se cambian en `AREAS` / `NORMAS` de `formatos.service.js`). En cada carpeta el Admin puede **subir un archivo** (va al bucket
`archivos_frc/formatos/...`) o **agregar un enlace** (Drive, OneDrive, web del fabricante). Subadmin y Lectura solo ven la lista y abren.

## Perfiles de usuario

| Acción | Admin | Subadmin | Lectura |
|---|:-:|:-:|:-:|
| Ver todas las pantallas | ✅ | ✅ | ✅ |
| Editar horómetros (perfil de equipo) | ✅ | ✅ | ❌ |
| Registrar / editar mantenciones | ✅ | ✅ | ❌ |
| Crear equipos, editar datos y foto | ✅ | ✅ | ❌ |
| Programas: cambiar estado Realizado / Pendiente | ✅ | ✅ | ❌ |
| Programas: agregar (asignar) equipos a un programa | ✅ | ✅ | ❌ |
| Programas: crear programas, cambiar fechas u horómetro de lo ya asignado | ✅ | ❌ | ❌ |
| Movimientos, importaciones Excel, usuarios, configuración | ✅ | ❌ | ❌ |
| Formatos y Ficha Técnica: ver / abrir | ✅ | ✅ | ✅ |
| Formatos y Ficha Técnica: subir archivo, agregar enlace, eliminar | ✅ | ❌ | ❌ |
| **Eliminar cualquier cosa** | ✅ | ❌ | ❌ |

El rol se guarda en la columna `rol` de la tabla `usuarios` (`admin`, `subadmin` o `lectura`).
Se crea desde *Config & Usuarios → Rol → Subadmin*. Los permisos están en `js/core/store.js`
(`isAdmin`, `isSubadmin`, `puedeEditar`, `soloAdmin()`, `soloEditor()`), y además de ocultar botones
cada acción se bloquea en su `*.service.js`.

> 🔒 Además de la app, la base de datos (RLS) bloquea lo principal: ver la sección Seguridad.

## Sesión
- Al **actualizar la página** la sesión se mantiene y se vuelve a la **misma pestaña** (queda en la URL: `#inventario`, `#programas`…; también funcionan Atrás/Adelante).
- La sesión se cierra con el botón **Salir** o tras **5 minutos sin actividad** (mouse, teclado, scroll o toque). Se cuenta la actividad de todas las pestañas abiertas del sistema; si se sale en una, se sale en todas.
- La sesión es un token de Supabase Auth (nunca se guarda la contraseña); el rol se vuelve a leer desde la tabla `usuarios`. El tiempo se cambia en `INACTIVIDAD_MS` de `js/core/sesion.js`.
- **¿Sigue saliendo al actualizar?** Revisa la versión que aparece abajo en el login (`v2026-10-30 b`). Si no aparece, el navegador u hosting sigue usando archivos antiguos: vuelve a subir la carpeta completa y actualiza con **Ctrl + F5**.

## Filtros

Dos tablas:

| Tabla | Qué guarda | Una fila por |
|---|---|---|
| `bd_filtros_precios` | **Lista de precios** (la planilla "PRECIO FILTROS"): código, marca, tipo, proveedor, precio, fecha del precio | código + proveedor |
| `bd_filtros` | **Qué filtros usa cada equipo**: marca y modelo del equipo, tipo, código, **cantidad**, último uso | marca + modelo + tipo + código |

**Cómo se llena**
- *Precios:* el script `sql/filtros.sql` (carga inicial) o el botón **Importar lista de precios (Excel)** (solo Admin) con el
  mismo formato de la planilla: encabezado `CODIGO | MARCA | TIPO | proveedor 1 | proveedor 2 | …` (las columnas "ColumnaN" se ignoran).
  Reemplaza el precio si el código + proveedor ya existe; lo que no viene en el Excel no se borra.
- *Equipos:* al guardar una mantención, cada filtro del "Registro de Filtros Utilizados" queda enlazado a la **marca + modelo** del
  equipo del AFI. Si trae proveedor y precio, también actualiza la lista de precios (una mantención antigua no pisa un precio más nuevo).
- *Editar:* botón ✏️ en cada código (Admin y Subadmin): código, marca, tipo, **precio de cada proveedor** (vacío = no lo vende; se pueden
  agregar proveedores nuevos) y **equipos que lo usan** (marca, modelo, tipo y cantidad). Solo Admin elimina.

**Reglas**
- Mismo modelo + mismo tipo + distinto código = **referencia cruzada** (códigos que sirven para ese equipo).
- La **cantidad** es del modelo + tipo (ej. 2 filtros de combustible): vale para todos sus códigos equivalentes y es la que ve el Perfil de Equipo.
- Los tipos se guardan en MAYÚSCULAS. Se corrigen automáticamente `COMBUSITBLE → COMBUSTIBLE` y `SEPARADOR COMBUSTIBLE → COMBUSTIBLE SEPARADOR`.

**Pantallas**
- *Filtros → Comparativo de precios por proveedor:* igual a la planilla; marca en verde el precio más bajo, mejor proveedor, ahorro y a qué equipos aplica.
- *Filtros → Referencia cruzada por equipo:* por marca/modelo, cada tipo con sus códigos equivalentes y su mejor precio.
- *Perfil de Equipo → Filtros que usa el equipo:* solo lectura (tipo, cantidad, códigos que sirven, mejor opción, costo del kit). Se corrige en Filtros.
- *Agregar Mantención:* al escribir un código conocido completa marca, tipo y el proveedor más barato con su precio (se puede cambiar);
  al cambiar el proveedor trae su precio. Botón **Cargar filtros del modelo** para llenar el registro con lo que usa el equipo.

## Formatos: buscador, subcarpetas y edición
- **Buscador general** (arriba en Formatos): busca por nombre en todas las áreas, normas y subcarpetas; muestra la ruta de cada resultado. Cada carpeta tiene además su propio buscador.
- **Subcarpetas** (solo Admin): botón *Nueva subcarpeta* dentro de cada Área / Norma (también en la Ficha Técnica de un equipo). Se pueden renombrar y eliminar; al eliminar una subcarpeta sus documentos **no se borran**, pasan a la carpeta principal.
- **Subcarpetas en la lista**: aparecen arriba de los documentos, como en un explorador. El Admin **arrastra un documento y lo suelta sobre una carpeta** para moverlo (dentro de una subcarpeta, soltarlo en *Volver a Carpeta principal* lo saca). En celular/tablet se usa ✏️ → *Mover a*.
- **Modificar documento** (solo Admin, botón ✏️): cambiar nombre, **mover** a otra subcarpeta y **reemplazar el archivo** (el anterior se borra del Storage) o cambiar el enlace.
- Sin cambios en la base de datos: la subcarpeta se guarda en la columna `carpeta` (`AREA / NORMA / Subcarpeta`) y las subcarpetas vacías se guardan con una fila marcador `nombre = '__CARPETA__'` que no se muestra. Para borrar archivos reemplazados, el bucket `archivos_frc` debe permitir *delete* con la clave `anon` (si no, el reemplazo funciona igual y el archivo viejo queda en el Storage).

## Bodega de Filtros y KITS (pestaña "Bodega Filtros")

| Tabla | Qué guarda |
|---|---|
| `bd_filtros_stock` | Inventario general de filtros sueltos: **código, tipo, marca, cantidad** (una fila por código) |
| `bd_filtros_kits` | KITS armados: código del kit, **marca + modelo de equipo** para el que sirve, cantidad en bodega |
| `bd_filtros_kits_items` | Qué filtros (y cuántos) lleva **1** kit |
| `bd_filtros_movimientos` | Todo lo que entra y sale: INGRESO, SALIDA, AJUSTE, ARMADO KIT, DESARME KIT, CONSUMO KIT, DEVOLUCION KIT |

**Inventario general**: *Ingresar filtros* (al escribir un código conocido completa tipo y marca desde el módulo Filtros), ➕ ingreso,
➖ salida, ✏️ ajuste por conteo (Admin), 🗑 eliminar (Admin). *Importar stock (Excel)* (Admin): columnas `CODIGO | TIPO | MARCA | CANTIDAD`,
se **suman** a lo que hay. La columna "Sirve para" sale del módulo Filtros.

**ARMAR KIT**: elegir marca y modelo del equipo → *Cargar filtros del modelo* (trae los tipos y cantidades del módulo Filtros y, entre los
códigos equivalentes, elige el que tiene stock) o agregar filtros a mano → indicar **N° de kits** → *Armar KIT*. Los filtros se **descuentan
del inventario general** y el kit queda en bodega con su código (se sugiere `KIT-<MODELO>-01`). Si no alcanza el stock no deja armar.
Opcional: enlaza los códigos del kit a ese modelo en el módulo Filtros. En cada kit: *Armar más* (misma composición), *Desarmar* (Admin,
devuelve los filtros al inventario), editar / eliminar (Admin; la composición solo se cambia con 0 kits armados).

**Programas → Mantención**: cada equipo muestra
- **FILTROS**: cuántos filtros lleva según el módulo Filtros (pasa el mouse para ver el detalle por tipo y lo que hay suelto en bodega).
- **KIT EN BODEGA**: cuántos kits hay para su modelo. Si no hay pero alcanzan los filtros sueltos, aparece *Se puede armar · Armar KIT*.
- Arriba, un resumen por modelo: equipos pendientes vs kits en bodega y cuántos **faltan**.
- Al marcar **Realizado** se descuenta **1 KIT** del modelo (el de más stock). Si no hay kit, pregunta si marcar igual.
  Al volver a **Pendiente** el kit se devuelve a bodega. Todo queda en *Bodega Filtros → Movimientos* (con referencia al ítem del programa).

## Minutas (pestaña "Minutas" en Operaciones)

> ⚠️ Ejecutar **`sql/minutas.sql`** en Supabase (crea `bd_minutas` y `bd_minutas_items` y agrega las columnas `seccion`, `area`, `fecha_texto`). Si ya se había ejecutado antes, ejecutarlo **de nuevo** (no borra nada).

| Tabla | Qué guarda |
|---|---|
| `bd_minutas` | Cada minuta: nombre, **fecha** (define la carpeta Año → Mes), minuta de origen, quién la creó |
| `bd_minutas_items` | Tareas: **N° Item, Sección, Área, Personal Encargado, Fecha Compromiso (o texto, ej. Siempre), Fecha Estimada, Tareas, Estado, Fecha Realizado** |

- **Menú como Programas:** carpetas por año y mes (se arman solas con la fecha de la minuta). La más reciente lleva la etiqueta *ACTUAL*; cada una muestra su % de cumplimiento.
- **Nueva Minuta = continúa desde la última:** copia sus tareas **Pendiente, Proceso y No Realizado** con estado y fechas. Las **Realizadas no pasan** (ya están listas): quedan guardadas en la minuta anterior y en el Dashboard General. La minuta anterior queda guardada tal cual (histórico).
- **Estados:** Proceso, Pendiente, Realizado, No Realizado. Al marcar **Realizado** se guarda el día (editable). *Vencida* = Pendiente/Proceso **con Fecha Compromiso** y con Fecha Estimada pasada (fila en rojo). Sin Fecha Compromiso nunca se marca vencida.
- **Permisos:** Admin crea/renombra/elimina minutas y corrige el histórico. Subadmin crea minutas y edita solo la minuta actual. Lectura solo ve.
- **Agrupación por sección:** todas las tareas de una misma sección (ej. VENTANAS) se muestran juntas bajo un solo título, aunque en el Word estén separadas. Las secciones van en el orden en que aparecen por primera vez y dentro de cada una por N° Item (igual en el Excel exportado).
- **Historial de una tarea** (ícono 🕓): cómo fue cambiando en cada minuta.
- **Dashboard:** totales y % por estado, vencidas, % realizadas a tiempo, gráfico por estado, por encargado y evolución semana a semana.
- **Dashboard General** (botón negro arriba, o pestaña *General* en cualquier minuta): reúne **todas las minutas**. Como cada minuta copia las tareas de la anterior, cada tarea se cuenta **una sola vez** (se reconoce por la primera línea del texto) con su **último estado**.
  - Filtros: período (todo, 30 días, 3 meses, 6 meses, este año), sección y encargado.
  - Indicadores: minutas, tareas, realizadas, no realizadas, abiertas, vencidas, % cumplimiento, % a tiempo, días promedio en cerrar.
  - Gráficos: estado, evolución semana a semana, por sección, por encargado y realizadas por mes. Tabla de cumplimiento por encargado.
  - Listas: Abiertas, Vencidas, Realizadas (con fecha), No realizadas, Más tiempo abiertas y Todas. Cada tarea muestra cuántos días lleva o tardó, en cuántas minutas apareció y si ya no aparece en la minuta actual. Clic en una tarea = su recorrido minuta a minuta.
  - **Exportar General:** Excel con hoja *Dashboard General* (logo, resumen con %, gráficos, cumplimiento por sección y encargado) + una hoja por lista (Abiertas, Vencidas, Realizadas, No Realizadas, Todas). Respeta los filtros elegidos.
- **Importar (Word / Excel)**: se pueden elegir **varios archivos a la vez** (.docx, .xlsx, .csv). Antes de guardar se muestra una revisión con las tareas leídas y la **fecha de cada minuta**, que se puede cambiar.
  - *Fecha:* se busca en el documento ("FECHA" del encabezado de página del Word, "Fecha: …" o la tabla de encabezado), si no en el nombre del archivo, y si no se usa hoy (avisa para revisarla).
  - *Minuta ACTUAL:* siempre es la de **fecha más reciente**, aunque se importe después una más antigua (esa queda como histórico).
  - *Formato Word de la minuta:* tabla con `N° (sin título) | Área | Responsable | Fecha de Compromiso | Tarea | Cumple`. Las filas con un solo texto (ej. **Seguridad**) son **secciones**. Varias personas en Responsable se guardan separadas por " / ". Las viñetas de la tarea se conservan.
  - *Cumple:* `1` = Realizado (con la fecha de esa minuta como día realizado), `0` = No Realizado, vacío = Pendiente.
  - *Fechas:* la **"Fecha de Compromiso" del Word es el plazo → se guarda como Fecha Estimada**. La **Fecha Compromiso** del sistema (cuándo se adquirió el compromiso) aún no viene en el Word: queda vacía (o se toma la que ya tenga esa misma tarea en una minuta anterior). Cuando el Word traiga las dos fechas (ej. "Fecha Ingreso" + "Fecha de Compromiso"), la otra columna se toma como Fecha Compromiso. Si trae "Fecha Estimada" o "Plazo", "Fecha Compromiso" se respeta tal cual.
  - *Plazo que no es fecha* (ej. "Siempre") se guarda como texto y se muestra bajo la Fecha Estimada (esas tareas nunca quedan vencidas).
  - Destino: crear minuta(s) nueva(s) (una por archivo), o agregar / reemplazar las tareas de la minuta seleccionada.
  - Word antiguo (.doc): abrirlo en Word y guardarlo como .docx. La lectura de Word usa mammoth y JSZip (se descargan solos desde cdn.jsdelivr.net).
  - Columnas Excel / plantilla: `N° Item | Sección | Área | Personal Encargado | Fecha Compromiso | Fecha Estimada | Tareas | Estado | Fecha Realizado`. También acepta los Excel exportados por el sistema.
- **Exportar Minuta:** Excel con logo, resumen con cantidades y %, tabla con colores por estado agrupada por **sección** (como el Word) y hoja *Dashboard* con gráficos y cumplimiento por sección y por encargado.
- **Exportar Todas (un archivo):** *Resumen General* (situación actual + evolución por minuta + promedio), *Dashboard*, *Histórico* consolidado y una hoja por minuta en orden cronológico.
- La exportación usa ExcelJS (se descarga sola desde cdn.jsdelivr.net al exportar). El logo es el configurado en Config & Usuarios; si el servidor de la imagen no lo permite, el Excel sale sin logo.

---

## Módulo OC · Órdenes de Compra (Operaciones → OC)

**Antes de usarlo:** ejecutar `sql/oc.sql` en Supabase → SQL Editor (crea la tabla `bd_oc` con sus permisos).

| Tabla | Campos |
|---|---|
| `bd_oc` | **N° OC** (único), fecha, **AFI**, proveedor, descripción, **precio**, **documento** (`link` en Storage `archivos_frc/oc/…`), nombre del archivo, creado por |

- **Registro histórico:** lista con filtros (texto, AFI, fechas, vinculadas / sin vincular), totales ($) y botón *Nueva OC*. Clic en una fila = ver / editar (subir o cambiar el documento PDF / imagen).
- **Enlace con la mantención:** la columna **N° OC** de cada mantención (BD_HISTORIAL.`numero_oc`) ahora admite **varias OC** separadas por coma (`4521, 4533`). La OC queda vinculada a la mantención que tenga su número (se compara sin "OC", "N°", "#" ni espacios).
  - Desde la **mantención**: bloque *Órdenes de Compra* → escribir el N° y *Agregar OC* (sugiere las OC del mismo AFI aún sin vincular). Muestra el precio de cada OC y el **Total OC**.
  - Desde la **OC**: elegir *Mantención vinculada* (mantenciones del AFI); al guardar se agrega el N° a esa mantención. Botón 🔧 = registrar una mantención nueva que ya trae esa OC.
  - N° escritos en mantenciones que no están registrados en el módulo aparecen en el aviso amarillo *OC sin registrar* (botón *Registrar*). Esas OC suman $0 hasta registrarlas.
- **Historial:** columnas *N° OC* (cada OC con su precio, clic = abre la OC) y *TOTAL OC*.
- **Perfil de equipo:** tarjeta **Total gastado en OC** y tabla *Órdenes de Compra del Equipo* (OC con ese AFI + las vinculadas a sus mantenciones).
- **Exportar Excel** (con logo, todo centrado): hoja *OC* (respeta los filtros, con total) + hoja *Total por equipo*.
- Permisos: Subadmin/Admin de Operaciones crea y edita; solo Admin elimina.

## Programas de Mantención: última mantención, ubicación y exportación con formato

- Tabla del programa de **Mantención**: nuevas columnas **UBICACIÓN ACTUAL** (Inventario, la actualizan los Movimientos, + empresa) y **ÚLTIMA MANTENCIÓN** (fecha, días transcurridos — en rojo si son más de 90 —, tipo y horómetro, tomada del Historial).
- **Exportar Programa (Excel)** ahora sale con formato: logo, título centrado (empresa · programa · vigencia · % realizado), encabezados en color, **todas las celdas centradas** con bordes, filtros y estado coloreado. Mantención: hojas *Mantención* (incluye ubicación y última mantención) y *Carta Gantt* (días coloreados). Reparación: una hoja por nave (con Gantt coloreado) + *Fuera de rango*.
- Las funciones de formato están en `js/core/excel.js` (`nuevoLibro`, `hojaTabla`, `descargarLibro`) para reutilizarlas en otros módulos.

## Áreas y Locaciones (Operaciones → Áreas y Locaciones)

**Antes de usarlo:** ejecutar `sql/areas.sql` en Supabase → SQL Editor (crea `bd_locaciones`, agrega `locacion_id` a `BD_INVENTARIO` y `BD_MOVIMIENTOS`, y crea la empresa TALLER FRC). Se puede repetir sin perder datos.

| Nivel | Qué es | Guardado en |
|---|---|---|
| **Empresa** | Cliente / dueño del lugar (ej. CODELCO, TALLER FRC) | `bd_locaciones` tipo `EMPRESA` |
| **Área** | Carpeta dentro de la empresa (ej. MINA SUR) | `bd_locaciones` tipo `AREA` (padre = empresa) |
| **Locación** | Lugar físico donde están los equipos (ej. TALLER CAMIONES) | `bd_locaciones` tipo `LOCACION` (padre = área) |
| **Equipos (AFI)** | Cada equipo apunta a una locación | `BD_INVENTARIO.locacion_id` |

- **Explorador tipo carpetas:** árbol a la izquierda y carpetas/equipos a la derecha, con migas de pan, buscador (AFI, equipo, empresa, área o locación) y contadores. Carpeta especial **Sin locación** = equipos aún no ubicados (muestra su ubicación antigua en texto para ayudar a ubicarlos).
- **Actualización manual:** en una locación → *Agregar equipos (AFI)* (selección múltiple; avisa si el equipo estaba en otra locación). Botón *Cambiar* en cada equipo = elegir Empresa → Área → Locación. ✕ = quitarlo (queda Sin locación). El Admin puede marcar *Registrar también en Movimientos*.
- **Perfil de Equipo:** bloque *Ubicación actual del equipo* con las 3 listas en cascada. La **Empresa Arrendada** sale de la locación elegida (Fuera de Servicio → sigue siendo TALLER FRC).
- **Movimientos:** el *Origen* se completa solo con la locación actual del equipo y el *Destino* se elige con Empresa → Área → Locación. Al guardar, el equipo queda en esa locación.
- **¿No existe el lugar?** En cualquiera de las 3 listas elegir **➕ Crear nueva…** y escribir el nombre: si la empresa es nueva, el área y la locación también lo son. Se crean al guardar (perfil o movimiento) y aparecen en el módulo.
- Para que el resto del sistema no cambie, al ubicar un equipo también se escribe `ubicacion = "ÁREA / LOCACIÓN"` y `empresa_arriendo = EMPRESA` (Inventario, Programas y Excel siguen leyendo esos textos). Al renombrar o mover una carpeta, esos textos se actualizan en sus equipos.
- Renombrar ✏️ y mover ⇄ (área a otra empresa, locación a otra área): Subadmin/Admin. Eliminar: solo Admin y solo si la carpeta no tiene subcarpetas (los equipos de una locación eliminada quedan Sin locación).
- Nombres en MAYÚSCULAS; no se repite el mismo nombre dentro de la misma carpeta.
- **Exportar Excel:** Empresa | Área | Locación | AFI | equipo | estado | horómetro (de la carpeta abierta o de todo).

### Georreferencia y mapa de equipos (Google Maps)

> ⚠️ Ejecutar **`sql/areas_georef.sql`** en Supabase (agrega `lat`, `lng` y `maps_url` a `bd_locaciones`).

- En cada **empresa, área o locación** → ✏️ → campo *Georreferencia Google Maps*: pegar el **link de Google Maps** o las **coordenadas** (`-33.4489, -70.6693`, también en grados `33°26'56"S 70°40'09"W`). Muestra las coordenadas leídas y un enlace *comprobar*.
  - Para obtenerlas: en Google Maps, **clic derecho sobre el lugar → clic en las coordenadas** (se copian). Los links cortos `maps.app.goo.gl` no traen coordenadas: se guardan como enlace, pero el punto no sale en el mapa.
- Una locación sin georreferencia propia usa la de su área o empresa (aparece como **"aprox."**, pin punteado).
- La locación abierta muestra su **mapa de Google** embebido; en cada carpeta y en el **Perfil de Equipo** hay *Abrir / Ver en Google Maps*.
- **Ver mapa de equipos** (botón arriba): todas las locaciones con sus equipos (o solo las de la empresa/área abierta). Pin con la cantidad de equipos, color por empresa, vista Mapa/Satélite. Clic en el pin = lista de AFI (clic en el AFI abre su perfil), *Abrir en Google Maps* y *Ver carpeta*. Abajo se listan las locaciones sin georreferencia para completarlas.
- El mapa usa Leaflet + OpenStreetMap/Esri (gratis, sin API key; se carga desde cdnjs al abrirlo). Google Maps se usa para el mapa de cada locación y los enlaces. Un mapa de Google con todos los pines requiere una API key de Google Cloud (se puede agregar después).
- El Excel exportado incluye la columna *GOOGLE MAPS* (coordenadas con enlace).

### Nivel SECTOR (2026-11-04)

La jerarquía ahora es **Empresa → Área → Sector → Locación → Equipos (AFI)**.
- `sql/areas.sql` (script completo, se puede repetir) agrega el tipo `SECTOR`, una regla en la base de datos que obliga el orden correcto
  (no se puede crear una locación directo en un área) y **migra** lo que ya existía: las locaciones que estaban directo en un área pasan a un sector **GENERAL** de esa área (los equipos se mantienen; luego se pueden renombrar o mover).
- El texto de ubicación de los equipos queda `ÁREA / SECTOR / LOCACIÓN`.
- Selector en Perfil, Movimientos y Cambiar: 4 listas (Empresa, Área, Sector, Locación), cada una con *➕ Crear nuevo…*. Si un nivel tiene una sola opción, se elige sola.
- Mover: área → otra empresa, sector → otra área, locación → otro sector. El Excel incluye la columna SECTOR.
- **Exportar Excel (Áreas):** hoja *Equipos* (Empresa, Área, Sector, Locación, AFI, equipo, estado, horómetro, **Latitud, Longitud, Georreferencia** propia/aprox./sin y enlace *Google Maps*) + hoja *Georreferencias* (cada empresa, área, sector y locación con sus coordenadas, cantidad de equipos y enlace). Respeta la carpeta abierta.

## Programas de Reparación: editar equipos asignados (2026-11-05)
- En la *Vista de Tabla por Naves* cada fila tiene un botón **Editar** (lápiz) en ACCIONES, visible para admin y subadmin. Eliminar (papelera) sigue siendo solo admin.
- Abre el modal de asignación en modo edición: se puede cambiar Programa, Equipo (AFI), Nave, Condición, **Tipo Trabajo**, Fecha Inicio y Fecha Fin. No cambia el estado ON/OFF.
- Valida que la fecha fin no sea anterior a la fecha inicio. No requiere SQL (usa columnas existentes de `bd_programas_items`).
- Favicon: la pestaña del navegador muestra el logo de la empresa (index.html + main.js, se sincroniza con el logo de Config & Usuarios).

## Taller · OT: quitar enlace, no unir OT antiguas, asignar programa al crear (2026-11-05)
- **Quitar OT del taller:** botón *Quitar* en la tabla "OT de reparación" y *Quitar OT N del taller* dentro de Actividades (admin y subadmin). La OT no se borra: solo pierde el enlace (`bd_ot.reparacion_id = null`) y **deja de contar** en el % de avance de la reparación/nave. También se puede desde Órdenes de Trabajo eligiendo "Sin enlace (OT normal)".
- **Unir OT desde la nave:** solo se ofrecen OT del AFI **pendientes** (no registradas en el Historial) y con fecha desde 7 días antes del inicio del programa (o de la creación de la reparación si es "sin programa"). Así no se une una OT antigua.
- **Crear OT:** al guardar una OT nueva sin enlace, si su AFI está en un programa de reparación **vigente** (y no reparado), pregunta si se asigna a ese programa. El selector "Programa de reparación / Taller" sigue disponible para elegirlo a mano.
- **Imprimir OT:** márgenes de 0,25" y la hoja se escala automáticamente para ocupar toda la hoja carta.
- **Inactividad:** el cierre de sesión por inactividad pasó de 5 a **10 minutos** (`INACTIVIDAD_MS` en core/sesion.js).
- No requiere SQL.

## Seguridad · Control Entrega EPP (2026-11-05)

> ⚠️ Ejecutar **`sql/epp.sql`** en Supabase → SQL Editor (crea `bd_trabajadores` y `bd_epp_entregas`, y carga los 24 trabajadores y 29 entregas de la planilla *CONTROL ENTREGA EPP.xlsx*). Se puede repetir sin duplicar.

- Menú **Seguridad → Control Entrega EPP** (reemplaza "Inicio Seguridad"). Archivos: `js/modules/epp/` (mapper, service, template, view).
- **Trabajadores** (tarjetas): nombre, cargo, RUT, tallas, EPP sin entregar nunca, perfil incompleto, última entrega. Filtros por texto, cargo y estado (activos / con EPP sin entregar / inactivos).
- **Perfil**: cada elemento con su talla y la **última entrega** (fecha y hace cuánto) + historial completo. Botones Entregar EPP, Editar, Ficha (Excel con columna de firma) y Eliminar (Admin; mejor marcar INACTIVO para conservar el historial).
- **Nuevo / Editar trabajador**: nombre, RUT, cargo, activo, observaciones y, por cada elemento, si lo **requiere** + su talla (atajo "misma talla en toda la ropa").
- **Entregar EPP**: fecha, motivo (inicial, reposición, deterioro, pérdida), observaciones y los elementos entregados con talla y cantidad → una fila por elemento en `bd_epp_entregas`. Si se entrega otra talla o un elemento no requerido, actualiza el perfil (opcional).
- **Planilla EPP**: matriz como el Excel (talla / SI / N/A + última fecha). Clic en una celda = entregar ese elemento.
- **Historial de entregas**: todas las entregas con filtros (texto, elemento, motivo, fechas). Eliminar registro: solo Admin.
- **Exportar Excel**: hojas *Planilla EPP*, *Control entrega* (última fecha por elemento y pendientes) e *Historial entregas*.
- Elementos: calzado, buzo, pantalón, polera, parka, primera capa, guantes cabritilla, guantes multiflex, guante soldador, lente claro, lente oscuro, respirador, fonos y tapón auditivo (`ELEMENTOS_EPP` en epp.mapper.js; para agregar uno se suma ahí).
- Importación: "GUANTES = SI" de la planilla → requiere cabritilla y multiflex (soldador queda en NO). Los trabajadores que solo estaban en la hoja de control (Juvenal Silva, Víctor Soto, Felipe Viveros, Abel Muñoz, Sebastián Díaz) quedan con perfil incompleto (sin tallas). Felipe Viveros estaba repetido: quedó uno solo.
- Permisos: ver = todos · crear/editar/entregar = Subadmin o Admin de **Seguridad** (o de RRHH) · eliminar = Admin.
- **RRHH**: `bd_trabajadores` está pensada como la base de trabajadores; cuando exista RRHH se le agregan columnas y este módulo sigue funcionando.

## Taller · OT de reparación por programa + pestaña "OT enlazadas" (Admin) (2026-11-05)

- La tabla **OT de reparación** del Taller muestra solo las OT de equipos del **programa que se está viendo** (selector "Programa" de arriba).
- Nueva pestaña **OT enlazadas** junto a *Taller · Naves* y *Programas y Gantt*, **solo para el Admin**: todas las OT enlazadas al taller (cualquier programa y "Sin programa"), con filtro por programa y búsqueda por folio/AFI. Botones Formato y Quitar.
- Archivos: `taller/enlaces.view.js` (pestaña), cambios en `taller.service.js` (`otsTallerPrograma`), `taller.template.js`, `reparacion.view.js`. No requiere SQL.
- (Se descartó la bitácora de enlaces: `sql/ot_enlaces.sql` y `taller/enlaces.service.js` ya no se usan y se pueden borrar.)

## Programa de Mantención: firmas al exportar (2026-11-05)
- **Exportar Programa (Excel)** de Mantención agrega al pie de las hojas *Mantención* y *Carta Gantt* el bloque de firmas: espacio para firmar, línea, "FIRMA", nombre y cargo — **IGNACIO NEIRA · JEFE DE OPERACIONES** (izquierda) y **BRANDON PÉREZ · JEFE SERVICIO TÉCNICO** (derecha), del mismo largo y centradas en cada mitad de la hoja.
- Para cambiar nombres o cargos: `FIRMAS_PROGRAMA` en `js/core/excel.js`. La función `bloqueFirmas(ws, firmas)` se puede reutilizar en otros Excel (1 a 3 firmas). No requiere SQL.

## Minutas: nuevo formato de exportación para enviar (2026-11-05)
- La hoja **Minuta** del Excel (Exportar minuta y Exportar todo) tiene un formato nuevo, centrado y simétrico (grilla de 40 columnas):
  - Encabezado con logo y títulos **centrados**; pie de página con nombre de la minuta y "Página X de N".
  - **Datos**: fecha de reunión, total de tareas, responsables y secciones.
  - **Resumen de cumplimiento**: 8 tarjetas (Total, Realizado, En proceso, Pendiente, No realizado, Vencidas, A tiempo, % Cumplimiento) + barra de avance.
  - **Resumen por responsable**: total, realizado, en proceso, pendiente, no realizado, vencidas y % por persona.
  - **Detalle de tareas** por sección (cada sección con su n° de tareas y % cumplido) y nueva columna **SITUACIÓN** ("VENCIDA hace X días", "Vence en X días", "Vence HOY", "Realizada a tiempo", "Realizada con X días de atraso"...). Filas vencidas en rojo, estado con color.
  - Sin líneas de cuadrícula; el alto de las filas se ajusta al texto; al imprimir se repite el encabezado de la tabla en cada página.
- En todas las hojas de Minutas los títulos y los gráficos quedan centrados. Archivo: `js/modules/minutas/minutas.export.js`. No requiere SQL.

## Horómetro manual: ya no se sobrescribe solo (2026-11-06)
- Antes, al guardar una mantención/inspección en el Historial con un horómetro mayor, el sistema copiaba ese horómetro y su fecha al campo **"Último horómetro tomado (manual)"** del equipo. **Se quitó**: ese campo ahora solo cambia cuando el usuario lo edita en el Perfil (*Actualizar horómetro* o *Guardar*).
- *Guardar perfil* solo envía el horómetro manual y su fecha **si se modificaron** y ambos están completos.
- Si el equipo no tiene fecha de horómetro manual, el campo queda **vacío** (antes se rellenaba con la fecha de hoy y al guardar quedaba una fecha falsa, ej. 9439 hrs del 07-10 guardado como 02-11). *Actualizar horómetro* exige la fecha y no acepta fechas futuras.
- El cálculo (horas aprox., próxima mantención) sigue usando el historial como antes (`core/horometros.js`).
- Archivos: `historial/historial.service.js`, `inventario/perfil.service.js`. No requiere SQL. Los equipos que ya quedaron con el dato cambiado se corrigen a mano en su Perfil.

## Programas: editar nombre y fechas (2026-11-06)
- En la lista de programas (Mantención y Reparación) cada programa tiene un botón **lápiz** (solo Admin) que abre el mismo formulario de "Crear Programa" en modo **Editar**: nombre, subcarpeta, fecha inicio y fecha término. Los equipos asignados no se tocan.
- Si se cambia el **nombre**, también se actualiza `uso_de_art` de las mantenciones del Historial que tenían ese programa (el enlace Programa ↔ Historial es por nombre), avisando cuántas son. No permite dos programas con el mismo nombre.
- Archivos: `programas/programas.service.js` (`abrirModalEditarPrograma`, `guardarEdicionPrograma`), `programas.template.js`, `modal-programa.template.js`. No requiere SQL.

## Movimientos editables + datos del equipo; Filtros con tipo/marca/modelo (2026-11-06)
- **Movimientos:** nueva columna **EQUIPO (tipo · marca · modelo)**; la columna TIPO pasa a llamarse **TIPO MOVIMIENTO**. Columna **EDITAR** (solo Admin): abre el mismo formulario en modo edición (fecha, tipo, origen, destino —texto guardado o nueva locación de Áreas—, estado, camión, conductor). Casilla opcional *Actualizar también el equipo*: solo en el último movimiento del equipo. La política RLS existente (Admin de Operaciones) ya permite editar.
- **Registrar movimiento:** al elegir el AFI muestra **Tipo equipo, Marca y Modelo**; la lista de AFI también los muestra.
- **Filtros:** la referencia cruzada muestra en la cabecera **TIPO · MARCA · MODELO**, los botones dicen "AFI xxx" (con tooltip del equipo); "Último uso (AFI xxx)" agrega el equipo; el comparativo muestra los equipos como "TIPO MARCA MODELO".
- Archivos: `movimientos/` (service, mapper, template, modal), `filtros/filtros.service.js`, `filtros/filtros.template.js`. No requiere SQL.

## 2026-11-09 · Minutas: eliminar filas (Subadmin) y N° Item con "Guardar cambios"
- **Eliminar filas**: el botón 🗑 de cada tarea ahora lo ven Admin y Subadmin (Subadmin solo en la última minuta, como el resto de la edición). La política RLS de `bd_minutas_items` ya permitía borrar con nivel subadmin: no requiere SQL.
- **N° Item en borrador**: al escribir un N° la fila ya no salta de posición. El N° queda marcado en ámbar y aparece el botón **Guardar cambios (n)** (y **Descartar**). Al guardar se graban los N° en Supabase y recién ahí las filas se ordenan.
- Si se cambia de minuta con N° sin guardar, se pide confirmación.
- Archivos: `minutas.service.js` (nItemVisible, cambiarNItem, nItemPendiente, cambiosNItem, guardarCambiosNItem, descartarCambiosNItem; eliminarTarea usa soloEditor) y `minutas.template.js`.

## 2026-11-09 · Minutas: mover secciones ▲▼ · Excel de Programas con hoja "Inicio" (dashboard)
- **Minutas – mover secciones (títulos):** cada título amarillo tiene flechas ▲▼ (Admin en cualquier minuta, Subadmin solo en la última). El orden se guarda en la columna nueva `orden_seccion` de `bd_minutas_items` y se copia al crear la minuta siguiente. Si una tarea cambia de sección, toma la posición de esa sección (sección nueva → queda al final). **Requiere ejecutar `sql/minutas_orden_secciones.sql`** (sin eso, las flechas avisan que falta la columna y todo lo demás sigue funcionando).
- **Programas → Exportar Excel:** ahora la primera pestaña es **Inicio** con un dashboard:
  - Reparación (antes de las pestañas por nave): KPI (equipos, reparados, pendientes, atrasados, % avance, % tiempo transcurrido, fuera de vigencia), gráficos (estado general, avance por nave, equipos por tipo, carga del taller por día) y tablas (resumen por nave, por condición, equipos atrasados).
  - Mantención: KPI (programados, realizadas, % cumplimiento, pendientes, atrasadas, % a tiempo, próximos 7 días, pendientes sin kit en bodega), gráficos (estado, programado vs realizado acumulado, por tipo, por ubicación) y tablas (por tipo, atrasadas, próximos 7 días).
  - Los gráficos se dibujan con Chart.js y se insertan como imagen. Helper nuevo `hojaDashboard` / `graficoPNG` en `core/excel.js`; armado en `programas/programas.dashboard.js`.
- Archivos: `minutas.service.js`, `minutas.template.js`, `sql/minutas_orden_secciones.sql`, `core/excel.js`, `programas/programas.dashboard.js` (nuevo), `programas/programas.service.js`.

## 2026-11-09 · Nuevo módulo VEHÍCULOS (Operaciones → Equipos → Vehículos)
- **Qué es un vehículo:** todo equipo de `BD_INVENTARIO` cuyo AFI es una **patente con formato XXXX-XX** (ej. `RTZK-45`). Se detecta solo (`esVehiculo` en `inventario/inventario.mapper.js`). Los vehículos **ya no aparecen en Inventario AFI** (ahí hay un botón "Vehículos (N)" que lleva al módulo); en Movimientos, Historial, Programas y OT siguen funcionando igual con la patente como AFI.
- **N° AFI:** cada vehículo tiene su N° AFI interno (`bd_vehiculos.numero_afi`), que se muestra como "AFI: 615" en la tarjeta y el perfil. La patente sigue siendo la clave en todo el sistema.
- **Tarjetas** (como Inventario): foto, placa con la patente, estado, ubicación/empresa, bloque **Kilometraje**, bloque **Horómetro** y los 3 documentos principales con su estado.
- **Kilometraje** — mismo cálculo que el horómetro (`calcularKm` en `vehiculos.service.js`):
  uso km/día = (último km tomado − km última mantención) / días (si no: penúltima vs última mantención; si no: últimas 2 lecturas; si no: 80 km/día).
  Km aprox. hoy = último km + días × uso · Meta = km última mantención + frecuencia (por defecto 10.000 km, editable por vehículo) · Estado AL DÍA / PRÓXIMO (≤ 1.000 km) / ¡PASADO! · fecha aproximada.
  Se registran **lecturas** o **mantención realizada** (esta fija el punto de partida de la meta). Historial de lecturas con km recorridos; eliminar = Admin.
- **Horómetro:** el mismo del Perfil de Equipo (`BD_INVENTARIO.horometroactual`); se puede actualizar desde el perfil del vehículo. La mantención por horas sigue saliendo del Historial.
- **Documentos:**
  - **Principales:** Revisión Técnica, Permiso de Circulación y SOAP (12 meses por defecto).
  - **Secundarios:** cualquier otro (padrón, revisión de gases, certificados, etc.).
  - Cada documento: emisión, **duración** (días / meses / años), **vencimiento** (= emisión + duración, o escrito a mano), **aviso X días antes** (30 por defecto), N°/folio, archivo (Storage `archivos_frc/vehiculos/<PATENTE>/`) y observación.
  - Estados: VIGENTE · POR VENCER (dentro de los días de aviso) · VENCIDO · SIN CARGAR. Se muestra el tiempo restante ("Quedan 15 días", "Vencido hace 5 días").
  - **Renovar** = cargar uno nuevo; el anterior queda como historial. Corregir = Subadmin/Admin; eliminar = Admin.
- **Avisos:** tarjetas de resumen (vencidos, por vencer, sin cargar, mantención por km y por horómetro) y una lista de **Avisos** ordenada por urgencia; clic abre el perfil en la pestaña correspondiente. Filtros por aviso, estado, búsqueda y orden "Más urgentes primero".
- **Agregar vehículo:** crea el registro en `BD_INVENTARIO` (AFI = patente, se formatea sola a XXXX-XX) + N° AFI, km inicial y frecuencias.
- **Exportar Excel:** hojas *Vehículos*, *Documentos* y *Avisos* con colores por estado.
- Permisos: ver = todos · crear/editar/registrar km/subir documentos = Subadmin o Admin de **Operaciones** · eliminar = Admin.
- **Requiere ejecutar `sql/vehiculos.sql`** en Supabase (tablas `bd_vehiculos`, `bd_vehiculos_km`, `bd_vehiculos_documentos` + RLS). Sin eso, los vehículos se ven igual pero sin km ni documentos (aparece un aviso).
- Archivos: `js/modules/vehiculos/` (nuevo: mapper, service, template, view), `sql/vehiculos.sql` (nuevo), `core/menu.js`, `core/tablas.js`, `main.js`, `inventario/inventario.mapper.js`, `inventario.service.js`, `inventario.template.js`.

## 2026-11-09 · Vehículos: el horómetro ES el kilometraje · frecuencia 10.000 km
- En los vehículos (AFI = patente XXXX-XX) **todo lo que el sistema llama "horómetro" es kilometraje**: `BD_INVENTARIO.horometroactual` = último km tomado y `BD_HISTORIAL.horometro` = km de cada mantención.
- `core/horometros.js`: para patentes usa frecuencia por defecto **10.000 km**, uso por defecto **80 km/día** y aviso **PRÓXIMO desde 1.000 km** (en equipos sigue 250 h / 1,5 h/día / 50 h). El objeto `horometros` trae `esVehiculo`, `unidad` ('km' | 'h') y `umbralProximo`.
- Módulo Vehículos: se quitó el bloque "Horómetro" (tarjetas, perfil, avisos, filtro y Excel). Queda solo **Kilometraje**, calculado con el mismo motor de siempre.
  - **Registrar kilometraje** actualiza el km tomado del inventario (y queda en la bitácora `bd_vehiculos_km`).
  - **Registrar mantención** abre "Agregar Mantención" del Historial: su campo ahora dice **Kilometraje (km)** cuando el AFI es una patente, y fija la próxima meta (km + 10.000).
  - Historial de kilometraje del perfil = lecturas + registros del Historial con km.
  - "Mantención cada (km)" se guarda en `BD_INVENTARIO.frecuencia_mantencion`.
- Perfil de Equipo e Historial muestran **km** en vez de h/hrs cuando el AFI es una patente. `esPatente` disponible en todas las plantillas (core/comunes.js).
- Nuevo equipo con patente (o importado sin frecuencia) → 10.000 km.
- **SQL:** `sql/vehiculos_frecuencia_10000.sql` deja la frecuencia en 10.000 a todos los vehículos ya existentes (también quedó al final de `sql/vehiculos.sql`).

## 2026-11-09 · Historial: "Cargar documentos" (carga masiva de PDF enlazados a cada registro)
- Botón **Cargar documentos** en Historial (Subadmin/Admin de Operaciones). Se elige una **carpeta** (ej. `DOCUMENTOS EQUIPOS/2026/ABRIL`) o varios archivos (PDF, JPG, PNG).
- Del nombre se lee: **AFI** (números de 2 a 4 dígitos o patentes que existan en el inventario; "759, 760, 761" o "127_147" = mismo archivo para cada AFI), **fecha** dd-mm-aaaa (si falta o no calza, se usa la de la carpeta `dd-mm-aaaa`), y **tipo**: si dice MANTENCION → registro de mantención; si no → otra intervención. Se ignoran sufijos de página/copia ("_001", "_page-0002", "(1)").
- Busca el registro de `BD_HISTORIAL` con mismo AFI + fecha + tipo (si no hay ese día, ± 3 días). Vista previa con estados: Listo · Revisar · Ya tiene documento · Sin registro · Sin AFI. En cada fila se puede corregir AFI, fecha, tipo (clic) y elegir el registro de una lista (± 20 días).
- Al confirmar sube a Storage `archivos_frc/historial/<AFI>/…` y guarda la URL en `BD_HISTORIAL.link` (botón "Drive" del Historial). Si varios archivos van al mismo registro se **unen en un solo PDF** (pdf-lib 1.17.1 desde cdnjs, se carga solo si hace falta). Por defecto no reemplaza documentos existentes (casilla para reemplazar).
- Ojo con el espacio: las carpetas 2025 + 2026 pesan ~880 MB; el plan gratis de Supabase Storage trae 1 GB.
- Archivos: `historial/carga-documentos.service.js`, `historial/carga-documentos.view.js` (nuevos), `historial.template.js`, `historial.view.js`. No requiere SQL.

## 2026-11-09 · Perfil de Equipo: columna "Doc." en el historial
- La tabla "Historial completo de mantenciones del equipo" del Perfil tiene la columna **Doc.** (junto a la fecha) con el botón **Ver** para abrir el documento enlazado (`BD_HISTORIAL.link`, el mismo que se carga con "Cargar documentos" o al registrar la mantención). Si el registro no tiene documento muestra "—".
- Archivo: `inventario/perfil-equipo.template.js`. No requiere SQL.

## 2026-11-09 · Programa de Mantención: tipos 250 / 500 / 1000 / Intermedia · la intermedia no cambia el equipo
- Cada equipo del Programa de Mantención tiene **Tipo de mantención**: 250 hrs, 500 hrs, 1000 hrs o **Intermedia (filtros de aire)**. Se elige al asignar el equipo y se puede cambiar en la columna nueva **TIPO MANT.** (Admin, mientras esté pendiente). Se guarda en `bd_programas_items.tipo` (los antiguos quedan "Sin tipo" = mantención normal). No requiere SQL.
- **Enlace con el Historial** (campo "Programa" de la mantención): en programas de MANTENCIÓN solo cuentan registros cuya causa diga **MANTENCION**:
  - "MANTENCION INTERMEDIA" → marca REALIZADO un ítem **Intermedia** del equipo.
  - Mantención normal → marca REALIZADO un ítem 250 / 500 / 1000 (o sin tipo).
  - En programas de REPARACIÓN sigue igual (cualquier registro con ese programa).
- **La intermedia no cambia nada del equipo**: `claseMantencion()` en `core/horometros.js` ('COMPLETA' | 'INTERMEDIA' | null). Solo la COMPLETA reinicia horómetro/km, la meta, la mantención anual y la "Última mantención" del programa.
- La intermedia **no descuenta KIT** de bodega (columna Kit muestra "Solo filtro aire") y no se cuenta en el resumen de kits del programa.
- Excel del programa: columna nueva **TIPO MANT.**
- Archivos: `core/horometros.js`, `programas/programas.service.js`, `programas.template.js`, `programas.view.js`, `modal-asignar.template.js`, `modal-asignar.view.js`, `vehiculos/vehiculos.service.js`, `vehiculos.template.js`.

## 2026-11-09 · Análisis de Fallas (módulo nuevo) · Perfil de Equipo en pestañas · Historial compacto
- **Operaciones → Mantenimiento → Análisis de Fallas** (`js/modules/fallas/`, cálculo en `js/core/analisis-fallas.js`):
  - Clasifica cada registro del Historial por **sistema** (Eléctrico, Generación/Panel, Motor, Combustible, Refrigeración, Hidráulico, Lubricación/Filtros, Transmisión/Rodado, Estructura, Iluminación, Servicio/Inspección, Otros) leyendo **causa + causa detallada + descripción** con palabras clave (`CATEGORIAS_FALLA`; para afinar, agregar palabras ahí).
  - Por defecto excluye las mantenciones (casilla "Incluir mantenciones"). Filtros: período, tipo de equipo, sistema, AFI.
  - KPI (intervenciones, equipos, sistema que más falla, repetidas < 30 días, **horas de trabajo** desde Total horas o Inicio/Término, costo), **Hallazgos** escritos (qué falla más, qué consume más horas, problema más repetido, equipo con más fallas, equipos que vuelven a fallar en < 30 días, tipo de equipo que más falla por unidad, tendencia 90 días), gráfico por sistema (clic filtra) y evolución mensual, problemas que más se repiten, palabras más usadas, tabla por tipo de equipo y **ranking de equipos** (sistema top, problema más repetido, repetidas, días entre fallas, horas; clic despliega sus registros). Exportar Excel (Sistemas, Equipos, Problemas, Detalle).
- **Perfil de Equipo** reorganizado en **pestañas**: Resumen (horómetro/km + hallazgos) · Historial (estadísticas + tabla compacta) · **Fallas** (análisis del equipo: lo que más le falla, problemas repetidos, fallas repetidas < 30 días, cada cuántos días falla, comparación con el promedio de su tipo, registros clasificados) · Datos y ubicación (+ asignar a programa) · Filtros y ficha · OC y traslados. Encabezado con tipo/marca/modelo, estado y ubicación, y barra de indicadores rápidos.
- **Historial sin barra hacia el lado**: tabla compacta (`historial/tabla-historial.view.js`, componente global `tabla-historial`) con Fecha · AFI · Causa/Tipo · Causa detallada · Sistema · Horas · Horómetro/Km · Doc. Clic en la fila despliega todo lo demás (programa, mecánicos, horas, costo, filtros, OC, OT, aceites, sistema detectado). Muestra de a 100 (botón "Ver más"). Se usa en el módulo Historial y en el Perfil.
- **Cargar documentos**: ventana más compacta (max 4xl, tabla más chica, filtros en "chips").
- No requiere SQL.

## 2026-11-09 · Análisis de Fallas: PIEZA y MOTIVO · filtros · arreglos
- Además del sistema, cada registro detecta la **pieza** (correa, batería, motor de partida, alternador, AVR, radiador, manguera, filtro de aire, ampolleta…) y el **motivo** (rotura/corte, desgaste, fuga, suelto/mal tensado, quemado, descargado, tapado/sucio, sobrecalentamiento, golpe/mal uso, robo, falta de nivel/mantención, desconfiguración) leyendo causa detallada + descripción (`PIEZAS` y `MOTIVOS` en `core/analisis-fallas.js`; para afinar, agregar palabras ahí).
- Módulo Análisis de Fallas: tabla **"Piezas que más fallan y por qué"** (motivos con cantidades y equipos; clic filtra), barra de **Motivos de falla**, filtros nuevos **Pieza** y **Motivo**, hallazgos de pieza y motivo, hoja Excel **Piezas** y columnas Pieza/Motivo en Detalle.
- Perfil → pestaña Fallas: "Piezas y por qué fallaron" y **filtros en Registros clasificados** (buscar, sistema, pieza, motivo, causa). Cada registro muestra su pieza y motivo.
- Historial (detalle de la fila): "Pieza · motivo detectado".
- Ya no cuentan como falla los registros **preventivos/predictivos** (tipo, causa o causa detallada dicen PREVENTIVA/PREDICTIVA), además de las mantenciones. Palabras como "preventiva", "correctiva", "hrs" ya no se toman como "problema repetido".
- **Horas de trabajo** = suma de "Total horas" de cada falla (o término − inicio si no hay total). Se ignoran valores de más de 16 h en un registro y textos tipo "250 HRS" (son datos mal ingresados o el tipo de mantención).
- Arreglo: en el Perfil (y en el perfil de Vehículos) el menú de pestañas ya no queda tapado al abrir Historial o Fallas.
- (ajuste) "Problema que más se repite" ya no toma inspecciones, revisiones, pruebas, limpiezas, etc. (son actividades, no problemas). Si el registro indica una pieza, el problema se agrupa como "pieza · motivo" (ej. "Correa · rotura / corte").
- (ajuste) "Problema" ya no se arma con texto libre: solo con **pieza**, **motivo** o **señal de alerta** (`SINTOMAS`: quedó fuera de servicio, no parte, se apaga, no genera, alarma, ruido/vibración, humo, pierde potencia, alta temperatura, baja presión). Revisiones, inspecciones, etc. no son problema. "Palabras más usadas" pasó a **Señales de alerta**; hallazgo nuevo: cuántas fallas dejaron el equipo fuera de servicio.

## 2026-11-09 · Análisis de Fallas: diccionario técnico
- `core/analisis-fallas.js` reconoce piezas nuevas (corta corriente, bocina/baliza, alimentadores Cooper, manifold/válvulas, acoples, patas estabilizadoras, pasadores/pernos, parabrisas, enfriador, retén de cigüeñal) y errores de tipeo frecuentes (READIADOR, MANGERA, REGRIGERANTE, OCMBUSTIBLE, MODILO, ALTA TEMEPRATURA…).
- Motivos: "mal estado" → desgaste; "saturado" → tapado. Causas ESTANDARIZACION, IMPLEMENTACION, CHECK LIST, ACTIVIDAD y PUESTA EN MARCHA ya no cuentan como falla.

## 2026-11-09 · Lectura de documentos escaneados (gratis, OCR) · datos de la hoja
- **Ejecutar `sql/historial_documentos.sql`** (agrega `art`, `numero_folio`, `causa_falla` a BD_HISTORIAL). Si no se ejecuta, todo sigue funcionando pero no se guardan esos 3 datos (avisa).
- Formulario del Historial: sección **Datos de la hoja** → N° folio, Uso de ART, Bloqueo de equipo, Hora falla, Causa de la falla (antes bloqueo se guardaba siempre "NO" y hora falla vacía).
- **Leer el documento al adjuntar** (casilla en el formulario): `core/ocr-documentos.js` (pdf.js + Tesseract.js, en el navegador, sin costo ni claves). Lee solo lo IMPRESO:
  - qué es cada página: Intervención mecánica · Pauta de mantención · ART · Orden de compra;
  - N° de folio (canal rojo + solo dígitos, ej. 000214 / 005119);
  - si trae ART → Uso de ART = SI; si trae OC impresa → N° OC.
  - Hoja de INTERVENCIÓN en un registro nuevo → limpia causa "MANTENCION" para elegirla; avisa si la causa no calza con la hoja.
  - En registro nuevo toma AFI y fecha del nombre del archivo. Solo completa campos VACÍOS.
  - La letra a mano (horómetro, horas, mecánicos, descripción) no se lee: se completa a mano.
- **Cargar documentos**: casilla "Leer el contenido al subir" y botón **"Leer documentos ya subidos"** (lotes de 10–100, se puede detener; solo documentos guardados en Supabase Storage). Nunca borra ni reemplaza: solo completa folio, ART y OC vacíos. Lista de **Lecturas** con lo completado y botón **Deshacer lo completado**. Avisa si una hoja de intervención quedó en un registro de mantención.
- Las librerías se cargan solo al usar la lectura (la página no se pone más lenta). Primera lectura ~10–20 s (descarga el idioma español); luego ~3–7 s por página.
- (ajuste) Se revisan hasta **15 páginas** por PDF, dibujadas de a una (no se llena la memoria). Una pauta de 2 hojas (generador, manipulador, minicargador…) cuenta como UNA: la hoja siguiente del mismo tipo sin folio o con el mismo folio es continuación. Si el PDF trae 2 hojas principales distintas (ej. pauta 000214 + intervención 005119) se avisa en el formulario y en la lista de Lecturas; se usa la primera. Varias OC en un PDF → se agregan todas.

## 2026-11-09 · Formulario con la hoja al lado (PRUEBA) · Completar pendientes
- `historial/form-ayudas.js` (nuevo). Todo queda en el sistema; no se envían documentos a terceros.
- **Hoja al lado**: si el registro tiene documento (o se acaba de adjuntar), la ventana se agranda y muestra el PDF/imagen a la izquierda y el formulario a la derecha (en celular: arriba/abajo). Botón "Ocultar hoja / Ver hoja al lado". Imágenes con zoom y girar; PDF con el visor del navegador. Links antiguos de Google Drive se muestran en modo vista previa.
- **Sugerencias** al escribir mecánicos, lugar, causa detallada y empresa/arriendo (lo más usado en el Historial).
- **Dictado por voz** (botón micrófono) en causa detallada, descripción (ahora caja grande) e interferencia. Usa el reconocimiento de voz de Chrome/Edge (el audio lo procesa el servicio del navegador; el documento no se envía). Alternativa en Windows: tecla Windows + H.
- **Control del horómetro/km**: avisa en rojo si es menor que el registro anterior o mayor que el siguiente del mismo AFI, y en amarillo si subió más horas que los días transcurridos (km: > 1.500/día).
- **Completar pendientes** (botón en Historial): recorre uno a uno los registros con documento a los que les falta descripción/causa detallada, mecánicos u horómetro. Botones Guardar y siguiente · Saltar · Anterior · Salir, y contador "Pendiente X de N".
- Para quitarlo: borrar el botón "Completar pendientes" en `historial.template.js` y el bloque "HOJA AL LADO" en `form-mantencion.template.js`. No requiere SQL.

## 2026-11-09 · Costos de Mantención (módulo nuevo) · filtros enlazados por "SIRVE PARA"
- **Ejecutar `sql/costos_mantencion.sql`** (tabla `bd_config` para guardar la configuración compartida). Sin él todo funciona con los valores por defecto, pero no se puede guardar la configuración.
- **Filtros → Importar planilla**: ahora lee las columnas **SIRVE PARA, SIRVE PARA 2…** (ya no se toman como proveedores). Cada modelo se busca en el inventario sin importar espacios/guiones ("P-100" = "P100"), se toma su MARCA y se crea el enlace filtro ↔ marca/modelo en `bd_filtros` (cantidad 1; no duplica ni cambia los que ya existen). Los modelos que no están en el inventario se guardan sin marca y se avisan.
- **Mantenimiento → Costos de Mantención** (`js/modules/costos/`):
  - Valor de cada mantención 250 / 500 / 1000 hrs por modelo = filtros del modelo (opción más barata de cada tipo × cantidad) que van en esa mantención + costo adicional fijo opcional (aceite, mano de obra).
  - "Qué incluye cada mantención" (Admin): matriz grupo de filtro × 250/500/1000 + adicional $; se guarda para todos. Por defecto: aceite, combustible y aire en todas; hidráulico y cabina desde 500; separador de aceite, refrigerante, transmisión y otros solo en 1000.
  - **Horas de uso a proyectar** (250…5000 o escribir): cuántas mantenciones caen desde el horómetro aproximado de hoy, de qué tipo (por horómetro nominal: múltiplos de 1000 → 1000, de 500 → 500, resto → 250), fecha estimada (uso diario) y costo. Las vencidas se marcan.
  - KPI (costo proyectado, mantenciones 250/500/1000, vencidas, modelos sin filtros), vista **Por modelo** (tarjetas con costo 250/500/1000, AFI y detalle de filtros), **Por equipo** (próxima mantención, cantidades, costo; clic → todas las mantenciones), **Faltan datos** (modelos sin filtros y filtros sin precio). Sin vehículos.
  - **Excel**: Resumen (KPI), Por modelo, Por equipo, Proyección (cada mantención), Filtros por modelo (en qué mantención va cada uno), Sin filtros.
- **Perfil → pestaña "Costo mantención"**: valor de la 250 / 500 / 1000 con sus filtros, proyección con horas editables, tabla de mantenciones con fecha, costo y acumulado, y Excel del equipo.
- (ajuste Análisis de Fallas) La **causa detallada pesa x3** frente a la descripción, y de la descripción se ignoran las **revisiones y pruebas de rutina** ("se revisa temperatura, nivel de combustible", "se realizan pruebas quedando presión 10 bar"…) salvo que indiquen falla (bajo, falta, fuga, roto, no parte…). Ej.: "MODULO CON LECTURAS ERRONEAS" ya no sale como Combustible sino Generación / Panel de control. "Temperatura" sola ya no es sobrecalentamiento; motivo nuevo "lectura errónea" (dentro de Desconfiguración).
- (ajuste) **Módulo / controlador / panel de control / display** pasan a **Eléctrico / control** (es electrónica de control de cualquier equipo, no solo de generadores). "Generación" queda para AVR, voltaje, frecuencia, breaker, excitatriz, transferencia, alimentadores.

## 2026-11-09 · Causas probables por componente (conocimiento técnico)
- `js/core/conocimiento-fallas.js` (nuevo): para cada pieza (mismas keys de PIEZAS) sus fallas típicas con **causas probables** (más común primero), **qué revisar** y **cómo prevenir**, y con qué motivos calza. Mismo contenido que el doc "Causas de falla por componente FRC". Para afinar: editar ese archivo.
- Componente global `<causas-probables>` (`modules/fallas/causas-probables.view.js`): ordena las fallas según el motivo detectado (ej. correa + rotura → primero "se corta").
  - Análisis de Fallas → "Piezas que más fallan": botón **Causas** por pieza.
  - Perfil → Fallas: la pieza que más se repite muestra sus causas; las demás con **¿por qué?**.
  - Historial → detalle de una falla: causas probables de la pieza detectada (no en mantenciones).
- Piezas nuevas en el análisis: Unidad compresora, Separador de aceite (compresor), Válvula de admisión / descarga / seguridad. "Separador" solo cuenta como separador de agua cuando no dice "de aceite".
- (ajuste) **La pieza manda sobre el sistema**: si la causa detallada nombra una pieza (o la descripción la nombra y dice qué le pasó), el sistema es el de esa pieza (correa → Motor, módulo → Eléctrico / control, manguera → Hidráulico, radiador → Refrigeración…). Sin pieza se usan las palabras clave ("FALLA EN MOTOR, CAMBIO DE ACEITE" → Motor). Una inspección que solo nombra piezas sigue como Servicio / Inspección.

## 2026-11-10 · Minuta en Excel con fórmulas (se actualiza sola)
- Hoja **Minuta** del Excel: el resumen de arriba (total, realizado, en proceso, pendiente, no realizado, vencidas, a tiempo, % cumplimiento, barra), el **resumen por responsable** y el % de cada **sección** ahora son **fórmulas** que leen la tabla de tareas.
- **ESTADO** con lista desplegable (PENDIENTE / PROCESO / REALIZADO / NO REALIZADO) y **SITUACIÓN** con fórmula (a tiempo, días de atraso, vencida hace X días, vence en X días). Al cambiar el estado o escribir la FECHA REALIZADO se recalcula todo; colores del estado, situación, % y filas vencidas por formato condicional (usan HOY()).
- Columnas ocultas de apoyo AO:AR (responsable, vencida 1/0, a tiempo 1/-1, sección); no se imprimen.
- Hoja **Dashboard**: tablas por sección y por encargado con fórmulas hacia la hoja Minuta. Los gráficos siguen siendo imagen del momento de la descarga.

## 2026-11-10 · Programa de REPARACIÓN se llena solo desde el Historial
- Al guardar en el Historial un registro con un **programa de reparación** elegido, si el AFI no está en ese programa se **agrega solo** (tipo Reparación, fecha programada = fecha del registro) y queda **REALIZADO** con esa fecha. Si el mismo AFI tiene más registros con ese programa que ítems, se agregan los que faltan (uno por registro). Funciona aunque el programa se haya creado vacío.
- El botón "Sincronizar con Historial" del programa hace lo mismo para todos los registros que nombran el programa.
- Programas de **MANTENCIÓN** sin cambios (los equipos se planifican antes); ahora avisa si el AFI no está en el programa y no se marcó nada.
- Archivos: `programas/programas.service.js` (agregarFaltantesReparacion), `historial/historial.service.js`. No requiere SQL.
- (ajuste) En la tabla del **programa de reparación**, FECHA INICIO y FECHA FIN se editan directo en la fila (como en mantención) para Admin y Subadmin; la fecha fin no puede ser anterior a la de inicio (`actualizarFechasItemReparacion`).

## 2026-11-10 · Exportar Historial con formato (hoja de vida del equipo + general)
- `historial/historial.export.js` (nuevo), con el estilo de `core/excel.js` (logo, títulos centrados, encabezados de color, filas alternadas, totales, filtro, impresión apaisada con encabezado repetido y N° de página).
- **Perfil → Historial → "Exportar hoja de vida"** (respeta los filtros de fecha y causa del Perfil):
  - Resumen: KPI (registros, mantenciones, fallas, horas de trabajo, costo, total OC), gráficos (fallas por sistema, registros por mes), ficha del equipo (estado, horómetro/km aprox., próxima mantención), registros por causa y piezas que más fallan.
  - Historial: detalle completo (fecha, tipo/causa, sistema·pieza·motivo, causa detallada, descripción, horómetro, horario, horas, mecánicos, lugar, OT/OC, costo, link al documento). Mantenciones en verde, intermedias en azul. Alto de fila según el texto.
  - Filtros y aceites usados en cada mantención.
- **Historial → "Exportar Excel"** (lo filtrado): Resumen (KPI, gráficos por causa / mes / sistema, equipos con más registros), Historial (detalle con AFI y equipo), Por equipo y Filtros y aceites. El CSV sin formato sigue disponible en el link "CSV".
- "Falla" = no es mantención/preventivo ni servicio/inspección.
- (ajuste) En el Excel del Historial (equipo y general) la **causa detallada, la descripción y el lugar salen corregidos** con `core/ortografia.js`: errores de tipeo del diccionario técnico (MODILO → MÓDULO, READIADOR → RADIADOR, MANGERA → MANGUERA, OCMBUSTIBLE, ARRAQUE, RALIZA…), tildes de palabras técnicas (batería, hidráulico, válvula, mantención, revisión…), espacios y mayúscula al inicio de cada oración. Lo guardado en la base de datos NO cambia. Para agregar palabras: listas TIPEO y TILDES.

## 2026-11-10 · Guardar más rápido (recarga parcial)
- `cargarDatosDesdeSupabase(partes)` en `core/store.js`: antes cada guardado volvía a descargar las 15 tablas; ahora se puede recargar solo lo que cambió. Partes: `inventario`, `movimientos`, `historial`, `programas`, `modelos`, `formatos`, `filtros`, `bodega`, `oc`, `locaciones`. Sin parámetro = todo (inicio de la app y casos generales).
- Se usa en: Historial (guardar → historial + filtros; importar, cargar/leer documentos → historial), Perfil e Inventario (inventario), Movimientos (movimientos + inventario), Filtros (filtros), Formatos (formatos + modelos), Áreas (locaciones + inventario), Programas (crear programa → programas), Bodega (cambio de código → filtros + bodega).
- Si al recargar cambia inventario o historial, se recalculan los horómetros.

## 2026-11-11 · MIS TAREAS · Recordatorio de tareas personal (módulo nuevo)
- **Ejecutar `sql/recordatorios.sql`** (tablas `bd_recordatorios` y `bd_recordatorios_estado`). RLS por `auth_id = auth.uid()`: **cada usuario solo ve, crea, modifica y elimina SUS tareas**; nadie más las ve (tampoco el Admin general). Sin el SQL, la pantalla avisa que falta.
- Menú → **Mis Tareas** (botón directo bajo Inicio, para todos los usuarios, sin permisos por área). Archivos: `js/modules/recordatorios/` (service, template, view, avisos.view).
- **Tareas diarias**: todos los días, lunes a viernes o cada N días. Se marcan cada día por separado y muestran la racha de días cumplidos.
- **Tareas programadas**: una vez en una fecha, o semanal (días elegidos, cada N semanas), mensual o anual, con fecha "hasta" opcional. Si un día pasa sin marcarla (tarea única) queda **vencida**.
- Cada tarea: título, notas, fecha, hora o todo el día, prioridad (alta/media/baja), categoría (con colores), checklist de pasos, pausar. Acciones: hecha, pasar a mañana / próximo lunes, omitir solo un día (repetitivas), duplicar, eliminar.
- Pantalla con pestañas **Hoy** (agregar rápido, vencidas, tareas diarias, programadas, mini calendario, próximos 7 días) · **Semana** · **Mes** (calendario; las diarias se ocultan salvo "Mostrar tareas diarias") · **Todas mis tareas** (buscar/filtrar) · **Avisos** (preferencias). KPI: hoy, vencidas, próximos 7 días y % de cumplimiento de 7 días.
- **Avisos** (`iniciarMotorAvisos` en main.js, revisa cada 20 s):
  - **Campana** en el encabezado con contador (pendientes de hoy + vencidas; rojo si hay vencidas) y lista rápida.
  - **Ventana resumen al iniciar sesión** (vencidas, hoy, se acercan); una vez por inicio de sesión (no se repite con F5).
  - **Notificación de Windows** + **sonido** + tarjeta en pantalla: N minutos antes y a la hora; botones Hecha / +5 / +10 / +30 min.
  - **Aviso anticipado** (tareas únicas): desde N días antes, una vez al día.
  - **Resumen del día** a la hora elegida (08:00 por defecto).
  - Si la sesión se cierra por inactividad, sigue avisando las tareas con hora de las próximas 24 h mientras la página siga abierta; al apretar **Salir** se borra.
  - Preferencias por usuario y navegador (localStorage). Los avisos funcionan con el sistema abierto en el navegador (minimizado o en otra pestaña sirve).
- Inicio (Bienvenida): botón con el resumen de las tareas de hoy.

## 2026-11-11 · Programas: fechas en borrador con botón "Guardar fechas" (igual que la Minuta)
- **Mantención** (fecha programada y fecha realizada) y **Reparación** (fecha inicio y fecha fin): al escribir, la fecha queda en borrador (casilla amarilla). **No se guarda ni se mueve la fila** mientras se escribe; se puede poner cualquier fecha.
- Botones **Guardar fechas (N)** y **Descartar** junto a "Vista de Tabla" cuando hay cambios. Al guardar se valida todo; si algo no es válido **no se guarda nada**, aparece el error y la casilla queda en rojo con el motivo:
  - fecha incompleta o que no existe; año que no tiene 4 dígitos (ej. 202026) o fuera de 2000-2100;
  - mantención: fecha realizada futura;
  - reparación: fecha inicio vacía o fecha fin anterior a la fecha inicio.
- Recién al guardar la tabla se reordena por fecha. `programas.service.js` (fechaVisible, cambiarFechaBorrador, guardarCambiosFechas, descartarCambiosFechas) y `programas.template.js`. No requiere SQL.

## 2026-11-12 · Acceso por SUBMÓDULO y PERFILES de acceso
- Config & Usuarios → columna **Acceso a módulos** + botón **Módulos** por usuario: se elige módulo por módulo **No ve · Ver · Modificar (ver, agregar/subir y editar) · Todo (además eliminar)**. Botones para poner un nivel a toda un área o a todo. Opción "Sin restricción por módulo" = como antes (ve todo, manda el nivel por área).
- **Perfiles de acceso** (sección nueva): plantillas con nombre (ej. Bodega, Mecánico) que se asignan al crear el usuario o en la ventana Módulos. Al editar un perfil pregunta si actualizar a los usuarios que lo tienen. Se guardan en `bd_config` clave `perfiles_acceso` (requiere `sql/costos_mantencion.sql`, que crea esa tabla).
- **Inicio y Mis Tareas siempre se ven** (no se pueden quitar).
- Cómo se guarda: `usuarios.permisos._modulos = { modulo: nivel }` (+ `_perfil`). El nivel de cada área se guarda igual (= el mayor de sus módulos) porque la base de datos (RLS) revisa por área. Un módulo no marcado queda oculto del menú y si se abre por enlace vuelve a Inicio. En la pantalla, los botones de agregar/editar/eliminar siguen el nivel del módulo actual (`nivelEnModulo` en core/store.js).
- Ojo: ocultar es a nivel de pantallas. Los datos de un módulo oculto siguen siendo legibles para cualquier usuario conectado (RLS de lectura por miembro), igual que antes.
- No requiere SQL nuevo (usa la columna `permisos` existente).

## 2026-11-12 · Programa de REPARACIÓN: varios reportes por equipo (no se cierra solo)
- **Ejecutar `sql/reparacion_terminada.sql`** (columna `reparacion_terminada` en BD_HISTORIAL).
- Antes cada reporte del Historial con un programa de reparación marcaba el equipo REALIZADO y creaba otra fila del mismo equipo. Ahora: **una fila por equipo**; los reportes se suman ("N reportes · último dd-mm-aaaa") y el equipo queda **EN PROCESO** (la fecha fin se alarga hasta el último reporte).
- El equipo queda **REPARADO** con cualquiera de estas 3 formas:
  1. Historial → al elegir un programa de reparación aparece la casilla **"Reparación terminada"** (marcarla solo en el reporte final).
  2. Switch REPARADO en la tabla del programa (como antes).
  3. Taller · Naves → botón nuevo **EQUIPO LISTO / REPARADO** en la tarjeta de la nave (o Sacar → "Sí, reparado"): sale de la nave, queda Disponible y REPARADO en el programa. Pensado para los mecánicos (darles "Modificar" en Programas Reparación).
- Botón **Unir equipos repetidos (N)** (Admin) en el programa de reparación cuando un equipo aparece en varias filas: deja una (fecha inicio más antigua, fin más reciente, estado de la fila más reciente) y pasa la reparación del Taller a esa fila.
- Programas de MANTENCIÓN sin cambios (un documento = realizado).

## 2026-11-12 · OT abiertas en el Historial · cierre de OT · arreglos
- **Historial → N° OT**: muestra las **OT abiertas del AFI** (botones + lista al escribir). Abiertas = PENDIENTE (sin registros) o **EN PROCESO** (OT de reparación con reportes sin "Reparación terminada").
- Estados de OT (`estadoOT` en ot.service.js): PENDIENTE · EN PROCESO · REALIZADA · **CERRADA** (guardado en bd_ot.estado) · ANULADA. OT normal (mantención) = REALIZADA al registrarse en el Historial; OT de reparación = EN PROCESO hasta el reporte final.
- Las OT se **CIERRAN solas** cuando el equipo queda REPARADO: switch del programa de reparación, reporte con "Reparación terminada" o botón EQUIPO LISTO / Sacar → reparado en la nave (OT enlazadas al Taller + OT nombradas en sus reportes).
- En una OT cerrada / realizada **no se pueden agregar documentos**; solo el **Admin** puede (con confirmación) o **reabrirla** (Órdenes de Trabajo → botón Reabrir OT). Botón **Cerrar OT** manual para Admin/Subadmin. Desmarcar REPARADO reabre las OT solo si lo hace el Admin.
- Arreglo: el aviso del horómetro calculaba mal los días ("subió X h en 1 día"); ahora usa los días reales entre registros.
- Arreglo: en el formulario, un programa de REPARACIÓN con reportes sin terminar ya no dice "ya realizado": dice "en proceso" / "pendiente" / "reparado".
- No requiere SQL.

## 2026-11-12 · PROGRAMA REPARACIÓN MOTORES (módulo nuevo)
- **Ejecutar `sql/motores_externos.sql`** (tabla `bd_motores_externos` + carga del programa escrito a mano del 09-11-2026: AFI 365, 367, 366, 739, 362, 742, 747).
- Operaciones → Gestión operacional → **Programa Reparación Motores** (`js/modules/motores/`). Equipos elegibles: por ahora solo COMPRESORES (`TIPOS_EQUIPO` en motores.service.js).
- Cada equipo: **STATUS** (PENDIENTE · PROCESO · TERMINADO, se cambia directo en la tabla), AFI, **proveedor / taller** (Diego Torres, Taller TNTE, Taller FRC… o escribir otro), **fecha en que se lleva / se llevó**, **fecha término** de la etapa, **trabajo / etapa** (Evaluación, Reparación inyectores, Montaje motor ajustado y pruebas, Limpieza estanques diésel…) y observación.
- **Nueva etapa**: la etapa actual queda guardada en el **historial del equipo** (con su fecha de término) y se anota la siguiente desde ese día (ej. 09→13 limpieza; 13→20 reparación). La columna "Historial del equipo" muestra la línea de tiempo completa.
- KPI (clic = filtrar), filtros por proveedor y status, atrasados (fecha término pasada) en rojo.
- **Exportar Excel**: Resumen (KPI + gráficos por status y por proveedor + atrasados/próximos), Programa (colores por status + firmas), Por proveedor, Etapas (bitácora completa).
- Permisos: agregar/modificar = Subadmin u Admin de Operaciones; eliminar = Admin. Con perfiles por módulo, darle acceso a "Programa Reparación Motores".
- (ajuste) Cada etapa del historial tiene un **mini basurero** (Admin): borra solo esa etapa; el resto del historial y el equipo quedan. En la etapa actual, el basurero la borra y el equipo vuelve a la etapa anterior. El basurero grande de la fila sigue eliminando el equipo completo.

## 2026-11-12 · MECÁNICOS: app móvil + intervenciones con firma (módulo nuevo)
- **Ejecutar `sql/mecanicos.sql`**: tabla `bd_mec_intervenciones`, función `frc_mec_horometro` (el mecánico cambia SOLO el horómetro) y permiso para que los mecánicos agreguen al Historial y suban el PDF.
- **Usuarios** (Config & Usuarios → Tipo): **Mecánico (app del celular)** = `permisos.mecanicos = 'subadmin'` → entra DIRECTO a la app móvil, no ve el resto del sistema. **Supervisor de mecánicos** = `mecanicos = 'admin'` + sus niveles por área. También se cambia en la columna "Mecánicos" de la tabla de usuarios.
- **Área MECÁNICOS** del menú: solo la ven el Admin general y los supervisores → "Intervenciones y firmas" (`modules/mecanicos/panel.view.js`).
- **App móvil** (`modules/mecanicos/app.view.js`): Equipos (buscador; en taller primero; sin vehículos) con último horómetro y última mantención (+ fechas) · ficha del equipo con **Actualizar horómetro** · **Intervención mecánica** (FRC-RE-OPE-017) e **Intervención eléctrica** (IE-FRC) en 4 pasos (Datos · Trabajo realizado · Seguridad · Firmas), con dictado por voz, botones "Ahora" para las horas y borrador automático · **Registro de bloqueo** (FRC-RE-OP-015) completo si hubo bloqueo · ART: solo Sí/No (formato pendiente) · Mis registros · Mis tareas. Mantenciones: "próximamente".
- **Firmas**: mecánico(s) en el celular. Supervisor: (a) **en terreno** firma el supervisor del CLIENTE ahí mismo → pasa sola al Historial; (b) **en taller** queda "Falta firma supervisor" y el supervisor FRC firma en el panel (PC o celular), puede corregir o rechazar (el mecánico corrige y reenvía).
- Con la firma del supervisor se genera el **PDF con el formato oficial** (hoja de intervención + registro de bloqueo en hoja 2, `modules/mecanicos/hojas.js`, html2canvas + jsPDF), se sube y se crea el registro en el **Historial** (tipo INTERVENCION, causa según la hoja, folio APP-N°, mecánicos, horas, ART/bloqueo, link al PDF).
- Panel: "Ver la app como mecánico" para probar.

## 2026-11-13 · App mecánicos: causa de la lista, razón de la causa y lubricantes de la lista
- Intervención MECÁNICA (paso 2): **Causa de la intervención** = lista desplegable del Historial (REPARACION, IMPLEMENTACION, FALLA MECANICA…) → **Razón de la causa** (título corto) → **Descripción de lo realizado**. Se quitaron los 4 botones de "Causa de la falla". (En la tabla se guarda la causa en `causa_falla` y la razón en `causa_intervencion`; sin SQL.)
- Al pasar al Historial: causa = la elegida, causa detallada = la razón. En el PDF la línea "Causa de la intervención" muestra "CAUSA — razón".
- **Lubricantes**: lista desplegable con los mismos aceites del Historial + litros; al pasar al Historial se guardan en sus columnas de aceite (igual que una mantención). Eléctrica sin cambios.

## Mecánicos · carpetas por cuenta y hoja rediseñada (2026-11-13)
- Hoja mecánica: bloques numerados 1 Causa de la intervención · 2 Descripción · 3 Causa de la falla (razón), luego Interferencia, lubricantes y datos.
- Paso 4: cada compañero se elige desde las cuentas creadas (o nombre libre). El documento aparece en la carpeta de todos los participantes.
- App: "Mis documentos" con carpetas **Sin firma** (pendiente/rechazado) y **Realizados** (en Historial). Todos ven el PDF aunque falte firma.
- Panel: carpetas por mecánico con conteo sin firma / realizados. Sin SQL (usa el jsonb `mecanicos[].usuario`).
- Hoja eléctrica con el mismo diseño (1 Causa · 2 Descripción · 3 Causa de la falla). En la app, la eléctrica pide además "Causa de la falla (razón)", que va a Causa Detallada del Historial.
- Formatos › (área) › **NUEVOS DOCUMENTOS CREADOS**: en OPERACIONES se descargan en blanco la intervención mecánica, la eléctrica y el registro de bloqueo (generados con el diseño actual).
- Hoja v3: 1 CAUSA · 2 CAUSA DETALLADA (TÍTULO) · 3 DESCRIPCIÓN · 4 INTERFERENCIA; sin fila Operador; cuadro código/fecha/versión centrado; casillas ART/bloqueo alineadas.

## Exportaciones completas (2026-11-13)
- Historial (general y hoja de vida): nueva hoja **Datos completos** con TODOS los campos (40 columnas: equipo, causa, causa detallada, descripción, interferencia, horarios, 4 mecánicos, ART, bloqueo, folio, OT, OC, costo, filtros, aceites, documento…).
- Configuración › **Exportar todo**: Excel con logo y formato → Resumen (KPI + índice), Historial (detalle, datos completos, filtros) y una hoja por CADA tabla de Supabase con todas sus columnas (lee la base directo, de a 1000 filas). Archivo nuevo: js/core/exportar-todo.js.
- Programas: el lápiz ahora edita nombre, subcarpeta y rango de fechas (si cambia el nombre se actualiza en el Historial; avisa equipos fuera del nuevo rango).

## 2026-11-13 · TALLER: hallazgos de los mecánicos → OT (nuevo flujo de reparación)
**SQL a ejecutar:** `sql/taller_hallazgos.sql` (una vez; requiere taller.sql, taller_firmas_problemas.sql y mecanicos.sql).

Flujo:
1. Operaciones crea el **Programa de Reparación** (igual que antes).
2. Los equipos del programa aparecen en la **app de mecánicos → pestaña TALLER** (`js/modules/taller/taller-mecanico.view.js`): solo las cartas de los equipos (en nave / por ingresar / en espera o con faltantes) y la OT asignada a cada uno. Sin Gantt ni OT de otros.
3. El mecánico abre la carta y lo **ingresa a una nave** (queda "En Mantencion" en el Inventario vía `frc_mec_en_mantencion`).
4. Ya no se crea la OT de inmediato: el mecánico reporta **hallazgos por ítem** (sistema, descripción, foto opcional, ¿necesita repuesto? → cuál y cantidad). Se guardan en `bd_taller_problemas` (columnas nuevas).
5. Operaciones (Admin) los ve en **Taller → columna derecha "Hallazgos de mecánicos"** y en **REPARAR** (`hallazgos-admin.view.js`): marca uno o varios → **"Crear OT con los marcados"** (folio, tipo, mecánico) o **"Agregar los marcados a la OT N°…"**. Cada hallazgo queda como actividad ("SISTEMA: descripción") y el repuesto pedido pasa a Repuestos de la OT; la OT queda enlazada al equipo (`bd_ot.reparacion_id`).
6. Por hallazgo, el Admin escribe una **nota** y la **fecha aprox. del repuesto** → el mecánico la ve en su carta (y en la tarjeta del listado).
7. El mecánico marca las actividades terminadas desde el celular (`frc_mec_actividad`, sin permiso para editar toda la OT).

Permisos: mecánicos (`permisos.mecanicos` = subadmin/admin) pueden ingresar a nave y reportar hallazgos (RLS de `bd_taller_reparaciones` y `bd_taller_problemas`). Crear OT, notas y descartar = Admin de Operaciones.
Se quitó la sección antigua "Enviar nuevo problema para OT" del modal REPARAR (la reemplaza Hallazgos, que funciona aunque todavía no haya OT).

## 2026-11-16 · TALLER: botón INSPECCIÓN EQUIPO
**SQL a ejecutar (en orden):** `sql/taller_hallazgos.sql` (si aún no) y `sql/taller_inspeccion.sql`.

- En **REPARAR** (PC) y en la carta del equipo de la **app de mecánicos** hay un botón grande **INSPECCIÓN EQUIPO** (`js/modules/taller/inspeccion-equipo.view.js`). En la app se abre solo apenas el mecánico ingresa el equipo a la nave.
- El mecánico enumera todas las fallas (Ítem 1, 2, 3…: sistema, falla, ¿falta repuesto? → cuál y cantidad, foto) + observación general, y envía todo de una vez. Cada ítem queda en `bd_taller_problemas` con el mismo `inspeccion_id` y su `item_n`.
- Llega a **Admin / Subadmin de Operaciones y Admin / Subadmin del área Administración** (`puedeGestionarHallazgos`): aviso rojo en el menú (Programas Reparación), columna "Inspecciones / fallas para OT" del Taller y la tarjeta de la nave ("Falta la INSPECCIÓN" / "Inspección lista: falta armar la OT").
- En REPARAR se ve agrupado por inspección: **Marcar esta inspección** → **Crear OT con los marcados** (queda enlazada al equipo, con mecánico a cargo) o agregar a una OT existente. Nota + fecha aprox. del repuesto por ítem (la ve el mecánico).
- `sql/taller_inspeccion.sql`: columnas `inspeccion_id`, `item_n`; el área Administración (subadmin+) puede crear/editar OT y marcar hallazgos.

## 2026-11-16 · Eliminar OT, inspecciones y fallas (solo Admin)
- REPARAR: botón **Eliminar OT N° (Admin)** junto a "Quitar OT del taller"; también ícono basurero en la tabla "OT de reparación" y en la pestaña "OT enlazadas". Al borrar la OT, las fallas de la inspección que estaban en ella vuelven a "Esperando OT".
- Hallazgos: **Eliminar inspección** (todos sus ítems) y basurero por falla. Si una falla ya estaba en una OT, la OT no se borra.
- `eliminarOTTaller` y `eliminarHallazgos` en taller.service.js (soloAdmin). Sin SQL nuevo (RLS eliminar = Admin de Operaciones).

## 2026-11-16 · Libro de equivalencias de filtros (parte 1)
- `js/core/filtros-equivalencias.js`: 15 familias / 125 códigos investigados en internet (finditparts, industrialstop, oilfilter-crossreference, fridayparts, filterfinder) a partir de la lista de filtros del sistema.
  - `identificarMarca(codigo)` → marca (segura si está en el libro; "probable" por la forma del código).
  - `equivalentesDe(codigo)` / `resumenFiltro(codigo)` → equivalentes en otras marcas.
- Todavía NO está conectado a pantallas: se usará cuando los mecánicos registren mantenciones en la app (al escribir el filtro → marca + equivalencias).
- Libro en Excel: Claude outputs/LIBRO EQUIVALENCIAS FILTROS FRC.xlsx (libro, índice por código, alertas de la lista FRC, cómo reconocer la marca).

## 2026-11-16 · App instalable (PWA)
- Sitio publicado en GitHub Pages con https: https://logisticafrc.github.io/Control-Equipos-FRC/
- `manifest.json` + `sw.js` + `icons/` + metas en index.html → se puede instalar en el celular (Chrome: ⋮ → Instalar app · iPhone/Safari: Compartir → Agregar a inicio).
- sw.js = "primero la red": con internet siempre carga lo último del Push; sin señal muestra la copia guardada. No toca Supabase ni CDN.
- APK: con la PWA publicada, pwabuilder.com → pegar la URL → Android → descargar APK (sigue siendo la misma web; no hay que rehacerlo con cada cambio).
- Botón **Instalar app** (login y app de mecánicos, `js/core/instalar-app.js` → `<instalar-app>`): Android/PC con Chrome o Edge instala con 1 toque; en iPhone muestra cómo hacerlo. Si existe `descargas/FRC-Control.apk` en el repo, aparece "Descargar APK (Android)".
- **Aviso de versión nueva** (`<aviso-version>`): cada 10 min y al volver a la app compara APP_VERSION de js/core/sesion.js; si hay Push nuevo muestra "Hay una versión nueva · Actualizar".

## 2026-11-16 · Hasta 4 equipos por nave
**SQL:** `sql/taller_naves_4.sql` (quita el índice "1 equipo por nave" y pone un trigger con máximo 4).
- taller.service.js: `CAPACIDAD_NAVE = 4`, `repsEnNave(nave)`, `cuposNave(nave)`, `equiposEnNaves`; `navesLibres` = naves con cupo.
- Taller (PC/tótem): cada nave muestra todos sus equipos (cada uno con REPARAR / Sacar / EQUIPO LISTO) y "Ingresar otro equipo (quedan N)". Selectores muestran "NAVE X (quedan N)".
- App mecánicos: lista todos los equipos de cada nave; al ingresar muestra cupos por nave.

## 2026-11-16 · NAVE 5
- `NAVES` (programas.service.js) ahora incluye 'NAVE 5' → aparece en el Taller (tótem y app mecánicos), en Asignar equipo del programa de reparación, en la vista por naves / Gantt del programa y en el Excel. Sin SQL (la nave es texto). Total taller: 5 naves × 4 equipos = 20.

## 2026-11-16 · Naves con color y tarjetas chicas
- `colorNave(nave)` en taller.service.js: NAVE 1 ámbar · NAVE 2 celeste · NAVE 3 violeta · NAVE 4 verde · NAVE 5 rojo (borde + cabecera; también en las cartas de la app de mecánicos).
- 1 equipo en la nave → tarjeta grande. 2 a 4 equipos → tarjetas chicas en 2 columnas (foto, AFI, OT, avance, REPARAR / listo ✓ / sacar).

## 2026-11-16 · Movimientos: AFI "OTRO" (equipos subarrendados)
- En Registrar Nuevo Movimiento, la lista de AFI tiene **✏️ OTRO · subarrendado / no está en el sistema**: se escribe el AFI a mano (+ equipo/proveedor opcional).
- Queda SOLO como información en BD_MOVIMIENTOS (tipo = "… · SUBARRENDADO: descripción"). NO se agrega al Inventario ni actualiza ningún equipo. Si el AFI escrito ya existe en el sistema, pide elegirlo de la lista.
- En la tabla de movimientos el equipo aparece como "Externo / subarrendado (no está en el sistema)". Sin SQL.

## 2026-11-16 · Técnicos TALLER / TERRENO + cargo de cada usuario
- Config & Usuarios → columna **Tipo**: Admin general · Por área · **Terreno (app celular)** · **Taller (app celular)**. Se guarda en `usuarios.permisos`: `mecanicos: 'subadmin'` + `mec_modo: 'taller' | 'terreno'` (técnicos antiguos sin modo = terreno). Al crear usuario: "Técnico TERRENO / TALLER".
- Columna **Cargo** (permisos.cargo, con sugerencias: Mecánico, Eléctrico, Electromecánico…): se muestra arriba en la app ("App Técnicos FRC · Eléctrico · Taller") y en la cabecera del sistema.
- App del celular (`mecanicos/app.view.js`, `modoApp` / `esTaller` en mecanicos.service):
  - TERRENO: Equipos · Mis documentos · Mis tareas (sin Taller).
  - TALLER: Equipos (con la nave de cada equipo) · Taller (naves, cartas, inspección, OT) · **Mantención** (`mecanicos/mantencion-taller.view.js`) · Docs · Tareas. Horómetro solo en equipos dentro de una nave.
  - Mantención: equipo en nave + tipo (250/500/1000/Intermedia/Otra) + horómetro + documentos tomados del módulo Formatos (pauta/mantención, bloqueo, ART: aparecen solos cuando se suben) + registro de bloqueo en blanco (PDF del sistema).
- Vista previa del panel Mecánicos: selector Taller / Terreno. Sin SQL.
- Al salir de la nave como EQUIPO LISTO el equipo queda **Disponible** en el Inventario y REPARADO en el programa (ya existía).

## 2026-11-16 · App técnicos: menú en tarjetas + actividades solo en equipos en nave
- La app del celular abre con un **menú en tarjetas** (pantalla 'inicio'): TALLER → Taller·Naves, Equipos, Mis documentos, Mis tareas · TERRENO → Equipos, Mis documentos, Mis tareas. Se quitó la barra inferior; la flecha de arriba vuelve al menú.
- TALLER: las actividades se hacen solo en equipos **en nave** (`mecanicos/actividades-equipo.view.js`): Intervención mecánica, Intervención eléctrica (para rellenar y firmar, igual que terreno), **Agregar bloqueo de equipo** (abre la intervención con el registro FRC-RE-OP-015 activado, en el paso Seguridad), **Agregar ART** y **Agregar mantención** (formatos pendientes de cargar). Aparecen en la carta del equipo (Taller · Naves) y en su ficha.
- Equipos que no están en nave: solo "Agregar a una nave (equipo no programado)". La lista muestra primero los equipos en nave.
- Se quitó la pestaña Mantención con formatos (mantencion-taller.view.js ya no se usa).

## 2026-11-16 · OT: dos impresiones
- `imprimirOT(ot, modo)` + `otParaImprimir` (ot.service.js):
  - **Imprimir OT (formato)**: para entregar al mecánico. Solo actividades y repuestos pedidos; ejecutante, fechas, horas, aceites, fecha/retira y firmas en blanco.
  - **Imprimir OT respondida**: con todo lo que respondió el mecánico.
  - En ambas se quita el título del sistema de la descripción (MOTOR:, CARROCERÍA / ESTRUCTURA:, OTRO:…) y los insumos se imprimen desde la fila 1 (sin huecos). Solo afecta la impresión (el Excel y los datos quedan igual).
- Botones en REPARAR (Taller), en la lista de OT y en el editor de OT.
- Al crear/agregar actividades (desde la inspección, faltantes o a mano) la F. INICIO queda en blanco: la pone el mecánico (al marcar la actividad terminada se completa sola si estaba vacía).
- (2026-11-16) Texto largo en la OT impresa: `ajusteTexto` en htmlHojaOT achica la letra para que quepa en una línea (mín. 7 px) y, si aún no cabe, lo pasa a 2 líneas con letra más chica. Aplica a todas las celdas con datos (descripción, ejecutante, repuestos, etc.).

## 2026-11-16 · TÓTEM del taller (pantalla fija)
- Nuevo tipo de usuario **Tótem taller (pantalla fija)** (Configuración → Usuarios → Tipo). Se guarda como `permisos = { mecanicos: 'subadmin', mec_modo: 'totem', cargo }`.
- Al entrar, ese usuario ve SOLO las **naves del Programa de Reparación** (`taller/totem.view.js` → `<taller-view totem>`): ingresar equipos, REPARAR, inspección del equipo y marcar actividades. Sin menú, sin resumen, sin lista de OT, sin imprimir, sin sacar equipos ni botones de Admin.
- Pantalla completa: al abrir muestra "Toca la pantalla para iniciar" (el navegador exige un toque). Si alguien sale con **Esc**, la pantalla queda tapada hasta volver a pantalla completa.
- Botón **Bloqueado** (arriba a la derecha): pide la **contraseña del tótem**. Con la clave correcta: salir de pantalla completa, volver, bloquear o **cerrar sesión**. Se vuelve a bloquear solo a los 5 min.
- La contraseña la define el Admin general en Configuración → Usuarios → **Tótem del taller · contraseña**. Se guarda cifrada (bcrypt): **ejecutar `sql/totem.sql`** en Supabase (crea `bd_totem_clave` y las funciones `frc_totem_set_clave`, `frc_totem_verificar`, `frc_totem_info`).
- El tótem no se cierra por inactividad (sesion.js). Bloquea clic derecho, F5/F11/F12, Ctrl+R/P/W… y avisa antes de cerrar la pestaña.
- Bloqueo total recomendado: abrir Chrome en **modo quiosco** en el PC del taller, ej. acceso directo:
  `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk https://logisticafrc.github.io/Control-Equipos-FRC/`
  (en quiosco no se puede salir con Esc; para cerrarlo: Alt+F4 o el botón Cerrar sesión del tótem).
- (2026-11-16) En REPARAR (columna izquierda, equipos EN NAVE) se agregó `taller/trabajo-nave.view.js`: **horómetro actual** del equipo (guardar) y las **actividades** igual que la app TALLER del celular (Intervención mecánica / eléctrica, Agregar bloqueo, ART y mantención). El formulario de intervención se abre encima a pantalla completa (es el mismo `<mecanico-app>` del celular). Lo ven el tótem, los mecánicos y los editores de Operaciones.
- (2026-11-16) Tótem: al entrar a pantalla completa usa la Keyboard Lock API (`navigator.keyboard.lock()`, Chrome/Edge): Esc ya no sale con un toque, hay que mantenerlo apretado. Para bloqueo TOTAL (sin Esc, sin X, sin Alt+F4): Windows **Acceso asignado / Quiosco** con Edge en modo quiosco (solo se sale con Ctrl+Alt+Supr y la clave de Windows).

## 2026-11-16 · Movimientos: eliminar
- Botón **Eliminar** (papelero) en cada fila (columna ACCIONES, solo Admin de Operaciones) y dentro del modal Editar. `eliminarMovimiento(m)` en movimientos.service.js.
- Si era el **último movimiento** de un equipo del sistema, pregunta si se devuelve el equipo a la ubicación/estado del movimiento anterior (o queda como está). Subarrendados (OTRO) solo se borran.

## 2026-11-17 · Minutas: volver a subir el Excel exportado
- "Importar (Word / Excel)" ahora reconoce el Excel que entrega **Exportar Minuta** y **Exportar Todas** (hoja con logo, resumen y DETALLE DE TAREAS). Lee desde el encabezado N° | ÁREA | RESPONSABLE | TAREA / COMPROMISO | … | SITUACIÓN; la sección sale de las filas "SECCIÓN · N tareas · % cumplido"; fecha = "FECHA DE REUNIÓN"; nombre = subtítulo.
- "Exportar Todas": cada hoja de minuta se importa como una minuta (se ignoran Resumen, Dashboard e Histórico).
- Si ya existe una minuta con esa fecha, por defecto **la ACTUALIZA** (reemplaza sus tareas por las del archivo: estados, fechas, responsables, tareas nuevas o quitadas). Se puede elegir "Crear otra minuta". Admin: cualquier minuta · Editor: solo la actual.
- Funciones nuevas en minutas.service.js: esCabeceraSistema, leerHojaSistema, minutaConFecha, puedeActualizarMinuta; leerExcel devuelve una lista.

## 2026-11-17 · OT de vehículos: KM en vez de HRS
- Si el ID del equipo es una **patente** (`esPatente`, ej. LYXV-16), la OT muestra **KM ACTUAL** y **KM PROX. MANT** en vez de HRS ACTUAL / HRS PROX. MANT: en el editor, en las dos impresiones y en el Excel exportado. Equipos con AFI siguen con HRS. (`otEsVehiculo`, `etiquetaOT` en ot.service.js). Los datos se guardan en las mismas columnas (hrs_actual / hrs_prox).

## 2026-11-17 · Botón "Actualizar" (versión nueva) más seguro
- Antes, "Actualizar" solo recargaba y a veces el navegador / GitHub entregaban los archivos viejos guardados (caché de hasta 10 min) → seguía la versión anterior y volvía el aviso.
- Ahora `actualizarAhora` (instalar-app.js): borra el caché de la app, confirma que el servidor ya entrega la versión nueva (si GitHub aún está publicando, avisa y reintenta solo cada 30 s), vuelve a bajar todos los archivos propios sin caché y recién ahí recarga. Muestra "Actualizando…".
- sw.js: caché 'frc-control-v2' y pide siempre al servidor con `cache: 'no-store'`.

## 2026-11-17 · Perfil del equipo: pestaña "OT asignadas"
- Nueva pestaña **OT asignadas** (`inventario/ots-equipo.view.js`) en el Perfil del equipo: total / abiertas / realizadas-cerradas / anuladas y tabla con folio, fecha, tipo, actividades, avance (terminadas/total), estado, taller (nave) y botones **Abrir** (va al módulo OT) e **Imprimir**. Abiertas primero.
- La pestaña muestra un número naranjo con las OT abiertas del equipo.

## 2026-11-17 · Taller: intervenciones solo en equipos en nave · Perfil CHOFER
- TALLER: `abrirIntervencion` (mecanicos.service.js) bloquea intervenciones si el equipo no está en una nave (además de la pantalla). En taller la lista de equipos sirve para ingresarlos a una nave; dentro de la nave se hacen intervenciones, bloqueo, documentos, etc.
- Nuevo tipo de usuario **Chofer (app celular)**: `permisos = { mecanicos: 'subadmin', mec_modo: 'chofer', cargo }` (Configuración → Usuarios → Tipo, o al crear).
  - Menú: **Check list / Report**, **Equipos** (solo consulta: sin horómetro, OT ni intervenciones) y Mis tareas.
  - Check list / Report Camión Pluma (FRC-RE-OPE-018) en 4 pasos: Camión (patente, marca, modelo, fecha, venc. revisión técnica y permiso, km/hrs inicio-término-próx. mant., hrs pluma) · Check list (Bueno/Malo/N/A, "Todo bueno" por grupo) · Report (hasta 5 traslados: tipo, AFI, equipo, desde, hasta, horas, C/U) · Observaciones y Enviar. Guarda borrador.
  - Al enviar (RPC `frc_chofer_guardar`, **sql/chofer.sql**): queda en `bd_checklist_chofer`, cada traslado con AFI se registra en **Movimientos** (camión = patente, conductor = chofer; no cambia la ubicación del equipo en el inventario) y el km de término actualiza el kilometraje del camión si es mayor.
  - Documento: rellena la plantilla original **plantillas/CHECKLIST_CAMION_PLUMA.xlsx** (hoja del Excel FRC-RE-OPE-018; las celdas de Bueno/Malo/N/A tienen estilo con X negra centrada) → Excel igual al formato. Se descarga al enviar y desde "Últimos enviados".
  - Operaciones: Movimientos → "Check list / Report de choferes" (lista, Excel, eliminar Admin).
- Archivos: mecanicos/chofer.service.js, mecanicos/chofer-checklist.view.js.

## 2026-11-17 · Menú: área "Personal Técnico"
- El área **Mecánicos** del menú ahora se llama **Personal Técnico** (clave interna sigue 'mecanicos', mismos permisos) con dos submódulos: **Mecánicos** (mecPanel: intervenciones y firmas) y **Choferes** (choferPanel: todos los check list / report de camión pluma, buscador, Excel, eliminar Admin) → `ChoferesPanelView` en mecanicos/chofer-checklist.view.js.

## 2026-11-17 · Chofer: traslados actualizan el equipo + fotos
- "Hasta" ofrece la lista de **locaciones del módulo Áreas** (ÁREA / SECTOR / LOCACIÓN). Si se elige una, el traslado queda igual que "Registrar nuevo movimiento": movimiento con locación y empresa, y el **equipo cambia de ubicación en el Inventario** (ubicación, locación, empresa). Con texto libre se guarda el texto como ubicación.
- **Fotos del equipo** en cada traslado (cámara del celular, hasta 6, se comprimen a 1600 px y se suben al enviar a `choferes/`). Se ven en Personal Técnico → Choferes y en Movimientos (ícono de cámara junto al AFI). Columna nueva `BD_MOVIMIENTOS.fotos` (jsonb).
- **Volver a ejecutar sql/chofer.sql** (agrega la columna fotos y la nueva versión de frc_chofer_guardar). Probado en Postgres local.
- (2026-11-17) Km del camión desde el check list: pasa a ser el km actual si la **fecha del check list es igual o más reciente** que la del último km registrado (misma regla que Vehículos → Registrar km); un check list con fecha anterior no lo pisa. Usa km de término (o el de inicio si falta) y anota la lectura en `bd_vehiculos_km` ("Check list chofer N° …"). Volver a ejecutar sql/chofer.sql.
- (2026-11-17) Check list chofer · vencimientos: al elegir la patente se completan solos la **Revisión técnica** y el **Permiso de circulación** desde Vehículos → documentos (si están cargados); si no, el chofer los escribe o los deja en blanco. Cada fecha muestra **VENCIDO hace N días** (rojo), Vence hoy / en N días (≤ 30) o Vigente, comparado con la fecha del check list. Al enviar con un documento vencido pide confirmación; en el Excel queda "dd-mm-aaaa VENCIDA/VENCIDO" y en las listas "Vencido: …". Sin fecha no se marca nada.

## 2026-11-17 · Chofer v2: más simple en el celular, firma, subarrendados, Mis documentos
- Menú chofer: **Check list / Report** (elige formato: **Camión pluma** activo; **Camioneta** "formato pendiente" → `FORMATOS_CHOFER` en chofer.service.js, se activa cuando llegue su plantilla), **Mis documentos** (check list enviados con Excel), Equipos, Mis tareas.
- Paso 1: el camión se elige de una lista con buscador; Revisión técnica / Permiso de circulación se muestran **solo si están cargados en Vehículos** (con estado vencido/por vencer/vigente). Km y horas en tabla Inicio/Término; **Pluma: próxima mantención = fecha**.
- Paso 2: grupos con contador; los completos se pliegan.
- Paso 3: lista de traslados + botón **Añadir traslado** (hoja): equipo desde la **lista de AFI** con buscador o **Subarrendado** (AFI/ID y descripción escritos, solo información), tipo en botones, Desde (se llena con la ubicación del equipo) → Hasta (buscador de locaciones de Áreas o texto libre), horario con botón AHORA, C/U y fotos. Máx. 5 (filas del formato).
- Paso 4: observaciones, resumen y **firma del chofer (obligatoria)**. En el Excel la firma va como imagen sobre "Nombre y firma chofer: …" y la hoja queda en **una sola página** (ajustada, área de impresión A1:V63, márgenes chicos). Celdas de datos/report con letra 9 que se achica para caber.
- SQL: frc_chofer_guardar marca "SUBARRENDADO" en el tipo del movimiento y no toca el inventario para esos equipos → volver a ejecutar sql/chofer.sql.

## 2026-11-17 · Chofer: destino en lista desplegable + aviso de lugares nuevos
- "Hasta" del traslado: al tocar el campo aparece la **lista de locaciones en orden** (agrupada por Empresa · Área, cada una con la ruta completa terminada en la locación: … / CALLEJÓN DEL DIABLO, … / PLG); **al escribir se filtra**. Si no está, "Usar … como otro lugar". (Se quitó el grupo FRC-TALLER / PATIO 2 predeterminado.)
- Si el chofer escribe **otro lugar**, al enviar queda en `bd_lugares_nuevos` y aparece una **alerta en Áreas y Locaciones** (contador en el menú + recuadro arriba del módulo): se crea la locación y se **Asigna** (corrige el movimiento y deja el equipo en esa locación si sigue ahí) o se **Descarta**. Archivos: areas/lugares-nuevos.js, areas/lugares-nuevos.view.js; contador en core/avisos-taller.js (lugaresNuevos).
- Volver a ejecutar sql/chofer.sql (tabla bd_lugares_nuevos + función).
- (2026-11-17) **Desde** usa el mismo selector de lugar que **Hasta** (componente `LugarSelect` en chofer-checklist.view.js): lista ordenada al tocar, filtro al escribir y "otro lugar". Solo Hasta genera el aviso de lugar nuevo en Áreas.

## 2026-11-17 · Chofer: firma del supervisor + PDF guardado en Supabase
- Paso 4: **Firma del supervisor** → "Firma ahora" (nombre + firma en el celular) o "Firma después" (queda **Pendiente firma supervisor**; se firma en Personal Técnico → Choferes con el botón **Firmar**, RPC `frc_chofer_firmar_supervisor`).
- **PDF**: `mecanicos/chofer.pdf.js` dibuja con jsPDF la hoja FRC-RE-OPE-018 (1 página carta, con firmas). Al **enviar** se genera, se **guarda en Supabase** (storage `choferes/pdf/…`, URL en datos.pdf_url vía RPC `frc_chofer_pdf`) y **se abre para verlo** (no se descarga). Se rehace si cambia (ej. firma del supervisor después). Botón **PDF** en Mis documentos (chofer), Personal Técnico → Choferes y en **Movimientos** (ícono PDF en los traslados de chofer; `BD_MOVIMIENTOS.checklist_id`). El Excel sigue disponible.
- En los documentos (PDF y Excel) Revisión técnica / Permiso van **solo con la fecha**; lo de "vencido" se ve en el sistema.
- Excel: "Firma chofer / nombre" en B63-B64 y "Firma supervisor / nombre" en P63-P64 con las firmas como imagen; Desde/Hasta con el nombre corto del lugar; área de impresión A1:V64.
- Imágenes para el PDF: plantillas/img/logo-frc-formato.png y camion-pluma.jpg.
- Volver a ejecutar sql/chofer.sql (checklist_id en movimientos, frc_chofer_firmar_supervisor, frc_chofer_pdf).

## 2026-11-17 · TERRENO CRTG + Repuestos y compras (Pedida de repuestos)
- Nuevo tipo de usuario **Terreno CRTG (app celular)**: `permisos = { mecanicos: 'subadmin', mec_modo: 'crtg', cargo }`. Logo CRTG chico (icons/logo-crtg.png) junto al de FRC en la app.
  - **Equipos CRTG**: solo los equipos con empresa / ubicación CRTG (`esEquipoCrtg`). Horómetro, **cambiar ubicación** (lista de locaciones; queda como movimiento "CAMBIO UBICACIÓN · CRTG", RPC `frc_crtg_ubicacion`) e intervenciones como terreno.
  - **Programa mantención CRTG**: programas de mantención con "CRTG" en el nombre/subcarpeta (el vigente primero). Resumen (realizados / pendientes / no realizados) y por equipo **Realizado / No realizado** (+ motivo) → columnas `crtg_estado/obs/por/fecha` de bd_programas_items (RPC `frc_crtg_programa`). Es un apoyo: en Programas Mantención aparece una etiqueta CRTG "Hecho / No hecho"; el REALIZADO oficial lo sigue marcando Operaciones.
  - **Pedir repuestos**: equipo, fecha, descripción y hasta 5 fotos → `bd_pedidos_repuestos`; ve el estado, la fecha aprox. y la nota.
- Área Operaciones: el grupo **"Abastecimiento y bodega" ahora es "Repuestos y compras"** con el submódulo nuevo **Pedida de repuestos** (`modules/repuestos/`): junta lo pedido en el **taller** (hallazgos/inspecciones con repuesto, `bd_taller_problemas.repuesto_estado`) y por **CRTG**; filtros, estado Pendiente/Pedido/Recibido/Rechazado, llega aprox. y nota. Contador de pendientes en el menú. (Más adelante: Bodega repuestos.)
- Ejecutar **sql/crtg.sql**.

## 2026-11-18 · Estandarización de equipos + figura 3D
- App técnicos (taller, terreno, CRTG y tótem): tarjeta **Inspección general estandarización** en cada equipo.
  Check list EGT-FRC (23 ítems: cantidad + Bueno / Malo / N/A, comentario si está malo), observaciones y firma(s).
- Perfil del equipo → pestaña **Estandarización**: figura 3D del equipo (verde, sin marca, logo FRC; según el tipo:
  generador, torre, compresor, bomba de hormigón, manipulador, minicargador, camión), con los elementos del estándar
  marcados según la última revisión (malo = rojo parpadeando, N/A = transparente), la lista de esa revisión al lado
  y el historial completo debajo.
- Archivos: js/modules/estandarizacion/ (estandarizacion.service.js, equipo3d.js, estandar-form.view.js, estandar-perfil.view.js).
  three.js se carga desde cdn.jsdelivr.net (sin instalar nada).
- SQL: sql/estandarizacion.sql (tabla bd_estandarizaciones).
- Para otros tipos (compresores, bombas…) se usa por ahora el mismo estándar EGT-FRC: agregar su plantilla en PLANTILLAS / plantillaDe().

## 2026-11-18 · Ahorro de datos (egress de Supabase)
- Fotos de equipos: ahora se achican (máx. 900 px, JPG) y se guardan en Storage; en BD_INVENTARIO.foto queda solo el enlace
  (js/modules/inventario/fotos-equipo.js). Antes iban en base64 a tamaño original y se bajaban enteras en cada carga.
- Configuración → "Ahorro de datos · fotos de equipos" (Admin general): botón **Optimizar fotos** que pasa las fotos antiguas
  a Storage (el original queda respaldado en equipos/original/).
- Taller (naves, tótem, celular): el refresco cada 45 s consulta primero si algo cambió (refrescarTallerSiCambio) y solo
  entonces recarga; recarga completa cada 10 min.
- Horómetro desde la app de mecánicos: ya no vuelve a bajar todo el inventario.

## 2026-11-18 · Indicadores (KPI)
- Nuevo módulo Operaciones → Gestión operacional → **Indicadores (KPI)** (js/modules/indicadores/).
- Filtros: período (este mes / 3 / 6 / 12 meses o fechas), empresa y tipo de equipo. Exportar a Excel (una hoja por indicador).
- Tarjetas: disponibilidad, utilización, % preventivo, MTBF, días en taller, espera de repuestos, movimientos, estandarización.
- Gráficos: estado de la flota y por tipo, disponibilidad histórica por mes (sql/estado_historico.sql), mantenciones por mes y tipo,
  horas-hombre por mecánico, equipos con menor MTBF, OT por mes y estado, repuestos por antigüedad, gasto OC y costo por hora,
  movimientos por mes y por cliente, camiones (km) y choferes, estandarización de la flota e ítems que más fallan.
- Usa los datos que el sistema ya tiene; al abrir baja una vez historial de estados, estandarizaciones, check list y pedidos.
- Usuarios con acceso por módulos: habilitar "Indicadores (KPI)" en Configuración.

## 2026-11-19 · Dashboard "En Reparación" · Riesgos de fatalidad informativos · OT Terreno · App técnicos sin internet
- Dashboard: el estado "En Mantención" se muestra como **"En Reparación"** (el valor guardado no cambia).
- 31 Riesgos de Fatalidad: solo informativo (sin botones Sí/No).
- **"OT de Fallas" pasa a llamarse "OT Terreno"** en toda la app y el sistema. El N° sigue siendo OTF-n (no cambia lo ya guardado).
  El Historial nuevo dice "OT TERRENO (n)"; Indicadores reconoce el texto antiguo y el nuevo.
- App técnicos (terreno y CRTG): en el menú aparece **"OT Terreno abiertas"** (las que tienen fallas por reparar, con avance);
  al tocar una se abre el equipo con esa carpeta desplegada para reparar.
- **Sin internet (js/core/offline.js)**, solo en equipos donde entra un técnico (taller, terreno, chofer, CRTG, tótem):
  - Lo que se consulta queda guardado en el teléfono/tablet (IndexedDB) y sin señal se muestra lo último que se vio.
  - Lo que se envía sin señal queda en una cola en el equipo y se sube solo, en orden, al volver internet
    (al volver la señal, cada 30 s y al abrir la app). Barra arriba: "Sin internet" / "N envíos guardados" / Ver / Enviar.
  - Intervención / OT Terreno / reparación y check list del chofer se guardan completos (con fotos) y al volver la señal
    se envían enteros: registro, fallas, Historial y PDF con su N° real.
  - Hallazgos, inspección del taller, actividades de la OT, horómetro, programa y ubicación CRTG, pedido de repuestos y
    fotos: se encolan tal cual; si algo se crea sin señal recibe un id provisorio que se cambia por el real al subir.
  - Sin señal no se cierra la sesión por inactividad (ni con envíos pendientes). El login sí necesita internet:
    el técnico debe haber entrado antes con señal.
  - sw.js guarda también las librerías (Vue, Tailwind, íconos, Supabase…) para que la app abra sin internet.

## 2026-11-19 (b) · OTT · OT Terreno sin señal · técnicos sin cierre por inactividad
- El N° de la OT Terreno pasa de **OTF-n a OTT-n** (pantallas, PDF, Historial nuevo y exportación). Los registros antiguos
  OTF-n / OF-n se reconocen y se muestran como OTT-n. Opcional: sql/ott_renombrar.sql cambia también los ya guardados.
- Sin señal ahora se puede **crear una OT Terreno y reparar sus fallas** en el mismo momento: la OT queda "N° S/N"
  (provisoria) con sus fallas y botón Reparar; al volver internet se sube primero la OT (recibe su N° real), luego sus
  fallas y después las reparaciones, enlazadas con los ids reales (offline.js: registrarId / resolverIds).
- Las reparaciones guardadas sin señal ya marcan la falla como reparada en la app (avance de la OT al día).
- **Técnicos (taller, terreno, chofer, CRTG, tótem): la sesión NO se cierra por inactividad** (solo con "Salir").
  El resto de los usuarios sigue con el cierre a los 10 minutos.

## 2026-11-19 (c) · Perfil del equipo: pestaña "Motor y fabricante"
- Nueva pestaña en el Perfil del equipo (inventario/motor-equipo.view.js): motor identificado (marca, modelo, confianza y cómo se
  identificó), aceite recomendado, link al manual del fabricante, pauta de mantención del fabricante (intervalos principales,
  referenciales) con la próxima vez que toca según el horómetro aproximado, y los otros equipos con el mismo motor.
- Datos en js/core/motores-fabricante.js: MOTOR_POR_AFI (generado desde Claude outputs/Motores_equipos_FRC.xlsx) y FAMILIAS
  (Perkins 1100 / 1104D / 1106 / 400 / 2500, Kubota 05 / V3800, Kohler KDW / KDI, Yanmar TNV, Volvo Penta TAD16, Cummins,
  Caterpillar, JCB 444). Si el AFI no está, busca por número sin prefijo y luego por equipo de la misma marca y modelo.
- Para corregir un motor: editar su fila en MOTOR_POR_AFI. Sin SQL.

## 2026-11-19 (d) · Pauta del fabricante completa por horas

- Pestaña "Motor y fabricante": la pauta ahora muestra **todas las tareas agrupadas por intervalo** (Diario · 50 h · 100/200/250 h · 500 h · 1.000 h · 2.000 h · 3.000 h · 6.000 h · Por tiempo), con etiqueta Cambiar / Revisar / Limpiar.
- Cada grupo muestra "próxima a las N h (faltan X h)" y arriba sale la **próxima mantención** y qué intervalos incluye (ej. 2.000 h = 500 + 1.000 + 2.000).
- Datos en `js/core/motores-fabricante.js` (FAMILIAS → pauta). Intervalos referenciales; manda el OMM del motor. Sin SQL.
- APP_VERSION '2026-11-19 pauta-horas'.

## 2026-11-19 (e) · Manuales en español

- Pestaña "Motor y fabricante": cada manual lleva etiqueta **ES** (español) o **EN** (inglés) y los de español salen primero.
- En español: Perkins 1103/1104, Kubota D1005/D1105 (PDF), Kohler KDI 1903/2504 (PDF oficial), Kohler KDW (multilenguaje), JCB 3CX, Cat (portal con N° de serie), Cummins (QuickServe, idioma Español), Volvo Penta (se pide gratis), Perkins 1106/400/2500 (buscador manualslib.es).
- Sin versión en español pública: Kubota V3800 y Yanmar TNV (queda el de inglés; pedir al distribuidor).
- APP_VERSION '2026-11-19 manuales-es'. Sin SQL.

## 2026-11-19 (f) · Manuales que abren directo

- Se sacaron los enlaces a manualslib / manualmachine / manualshive / issuu (daban 403 o bloqueo). Ahora son PDF directos o portales oficiales.
- Español: Perkins (manual Modasa de grupos con motores Perkins), Kubota D1005/D1105, Kohler KDW (PDF oficial multilenguaje) y KDI (PDF oficial), JCB 3CX y 533-105, Cat 427F2 (motor C4.4), Cummins QuickServe, Cat Parts.
- Enlaces con rel="noreferrer". APP_VERSION '2026-11-19 manuales-pdf'. Sin SQL.

## 2026-11-19 (g) · Que no se pierda nada sin señal

- Al presionar "Salir" con reportes guardados sin enviar, aparece un aviso con la cantidad (y si no hay señal, advierte que no podrá volver a entrar hasta tener internet). Cancelar intenta enviarlos.
- offline.js pide al navegador almacenamiento persistente (navigator.storage.persist) para que no borre los reportes guardados aunque falte espacio.
- APP_VERSION '2026-11-19 salir-seguro'. Sin SQL.

## 2026-11-19 (h) · Firmas: se envía con la firma del mecánico + "Por firmar" para supervisores FRC

- Intervención (app técnicos), sección "Firma del supervisor": 3 opciones
  · Supervisor FRC firma después → se envía con la firma del mecánico y queda PENDIENTE_FIRMA para TODOS los supervisores FRC.
  · Supervisor FRC firma ahora (está ahí).
  · Supervisor de otra empresa (cliente) → firma, nombre y empresa obligatorios para enviar (solo terreno; en taller no aparece).
- Nuevo js/modules/mecanicos/por-firmar.view.js (montado en main.js): botón flotante "Por firmar (N)" para supervisores (permisos.mecanicos = 'admin') y Admin general:
  · intervenciones PENDIENTE_FIRMA → "Ir a firmar" abre el panel MECÁNICOS;
  · OT de taller con firma del mecánico y sin firma del supervisor → se firman ahí mismo (bd_ot.firmas.supervisor + nombre/fecha/usuario).
  · Se actualiza cada 2 min y al volver a la pestaña. El primero que firma la saca de la lista de todos.
- APP_VERSION '2026-11-19 por-firmar'. Sin SQL nuevo (usa la columna firmas de bd_ot de sql/taller_firmas_problemas.sql).

## 2026-11-19 (i) · Tablet de taller (tótem): firmas de la OT

- En la vista de taller / tótem el mecánico ahora puede firmar la OT (mecánico responsable, personal asignado) y escribir los nombres de mecánico y supervisor; el supervisor FRC que esté ahí puede firmar en la misma tablet. El resto de la OT sigue solo para Operaciones.
- Se guarda con el RPC frc_ot_responsables (sql/ot_firmas.sql, EJECUTAR). El botón "Por firmar" del supervisor también lo usa. Sin ese SQL solo funciona para usuarios de Operaciones.
- APP_VERSION '2026-11-19 tablet-firmas'.

## 2026-11-20 · Report sin firma en el Historial + firma del supervisor FRC en el celular

- App mecánico: ya no firma por el supervisor. Elige "Supervisor FRC" o "Supervisor de otra empresa (cliente)" (nombre, empresa y CORREO obligatorios; solo terreno). Queda guardado en bd_mec_intervenciones.supervisor = { tipo, nombre, empresa, correo, firma: '', pendiente: true }.
- Todo report (no solo reparaciones) entra al Historial al enviarlo con BD_HISTORIAL.falta_firma = true. En la tabla del Historial y del Perfil: fila roja, etiqueta "FALTA FIRMA" y aviso arriba con la cantidad.
- Botón "Por firmar" (supervisor FRC): lista de reports; "Ver y firmar" abre la hoja (formato del PDF) y al lado / abajo la firma. Al firmar se reemplaza el PDF del Historial por el firmado y se quita la marca (RPC frc_historial_doc_firma).
- Los de cliente aparecen como "esperando firma del cliente por correo" (envío por correo: próxima etapa, desde reportes@frchile.cl; copia firmada a reportes@frchile.cl).
- EJECUTAR sql/firma_pendiente.sql. APP_VERSION '2026-11-20 falta-firma'.

## 2026-11-20 (b) · Agenda de supervisores de otras empresas

- App mecánico, "Supervisor de otra empresa": Nombre + Apellido (obligatorios), Empresa, Correo. Al escribir el nombre aparecen los guardados ("Guardados · toca para completar") y se rellena apellido, empresa y correo; todo sigue editable.
- Al enviar se guarda/corrige el contacto (RPC frc_contacto_guardar): si se eligió uno de la lista y se le cambió el correo, se corrige ese mismo contacto.
- Tabla bd_contactos_clientes (TABLAS.CONTACTOS_CLIENTES). EJECUTAR sql/contactos_clientes.sql. APP_VERSION '2026-11-20 contactos'.

## 2026-11-20 (c) · PDF al momento + bloqueo al firmar

- Los reports de la app YA NO se suben como PDF: el Historial guarda el enlace permanente https://<página>/?doc=APP-<id> y el PDF se arma al pedirlo (modules/mecanicos/doc-app.js). Sirve desde el Historial, el Perfil, el Excel exportado y los correos (si no hay sesión, se abre al iniciarla). Los escaneados siguen guardándose como PDF.
- bd_mec_intervenciones.plantilla = versión del formato (hojas.js PLANTILLA_INT). Si se cambia el diseño: subir la versión y conservar la anterior.
- Bloqueo: trigger frc_mec_bloqueo_firmado → un report FIRMADO / EN_HISTORIAL no se modifica, solo se elimina. Urgencia: en SQL Editor `set local frc.desbloqueo = 'si';` + update en la misma ejecución.
- EJECUTAR sql/pdf_al_momento.sql. APP_VERSION '2026-11-20 pdf-al-momento'.
- Pendiente: check list chofer y OT de taller al momento; limpiar PDF antiguos de archivos_frc/intervenciones_app.

## 2026-11-20 (d) · Programas visibles en la app de técnicos

- Programas → lápiz (o Crear programa) → "Mostrar en la app de técnicos": CRTG / Terreno / Taller (columna bd_programas_calendarios.visible_app).
- App técnicos: tarjeta "Programa mantención" (CRTG siempre; Terreno y Taller solo si tienen alguno visible). Cada equipo: Realizado / No realizado (RPC frc_crtg_programa). Si hay varios, se elige; el vigente primero.
- Compatibilidad: programa sin nada marcado y con "CRTG" en el nombre sigue visible para CRTG; el SQL los deja marcados CRTG.
- EJECUTAR sql/programa_visible_app.sql. APP_VERSION '2026-11-20 programas-app'.

## 2026-11-20 (e) · Uso diario con tope de 24 h

- horometros.js: si el uso calculado da más de 24 h/día (lecturas a distinta hora en equipos que trabajan continuo, o un horómetro mal anotado) se usa 24 h/día (topeDia = true). El Perfil muestra "⚠ El cálculo daba X h/día: se usa el máximo (24)". Vehículos (km) sin tope.
- APP_VERSION '2026-11-20 tope-24h'. Sin SQL.

## 2026-11-20 (f) · Taller: report por ítem de la OT

- Cada ítem de la OT de taller (app Taller y vista de taller / tótem) tiene "Llenar report de este ítem": personal, fecha/hora de inicio y término, horómetro, uso ART (fotos de las 2 hojas), bloqueo (foto), descripción y "Ítem terminado" (ahí se marca terminado; exige lo obligatorio). Sin firmas por ahora.
- Se guarda en bd_ot.actividades[i].reporte y completa ejecutante, f_inicio, h_inicio, f_term, h_term y detalle_mec (salen en la OT impresa). Fotos en archivos_frc/taller_items/. RPC frc_mec_actividad_reporte.
- Nuevo js/modules/taller/reporte-item.view.js (reemplaza DetalleActividad en taller-mecanico y taller.template).
- EJECUTAR sql/taller_reporte_item.sql. APP_VERSION '2026-11-20 report-item'.
- Pendiente (cuando se pida): firmas por ítem.

## 2026-11-20 (g) · % de avance en Programa de Reparación + PDF de intervenciones hechas

- Programas Reparación: en la columna Taller de cada equipo, barra y % de avance de su OT de taller (ítems terminados / total) + ícono PDF.
- Excel del programa (hojas por nave): columnas "% AVANCE" y "INTERVENCIONES" (enlace "Ver PDF").
- PDF al momento (js/modules/taller/pdf-reparacion.js): ítems TERMINADOS de las OT de la reparación con su report (personal, horas, horómetro, ART, bloqueo, descripción, fotos) + reports de la app del AFI desde el ingreso. Enlace permanente ?rep=<id reparación> (doc-app.js lo abre al iniciar sesión).
- mecanicos.service: libsPDF y renderHTML exportados. APP_VERSION '2026-11-20 avance-pdf'. Sin SQL.

## 2026-11-20 (h) · Varios ejecutantes por ítem de la OT de taller

- taller.template: "Ejecutante(s)" ahora es js/modules/taller/ejecutantes-input.view.js: nombres como etiquetas, "+ Agregar otro" (Enter, coma o botón) y X para quitar. Se guarda en el mismo campo ejecutante separado por coma (sale igual en la OT impresa). Ojo: no envolver en <label> (el clic activaría la X del primero).
- APP_VERSION '2026-11-20 ejecutantes'. Sin SQL.

## 2026-11-20 (i) · OT de taller sin campos duplicados

- taller.template: se quitó la fila Ejecutante / F. inicio / F. término / H. inicio / H. término de cada ítem: todo se llena en el report del ítem (que completa esas columnas de la OT). El resumen del report muestra ejecutante y fechas también en ítems antiguos sin report.
- El report toma como Personal los ejecutantes que ya tenía el ítem (antes ponía al usuario conectado).
- APP_VERSION '2026-11-20 sin-duplicados'. Sin SQL.

## 2026-11-20 (j) · OT de taller: aceite de la lista + litros aparte

- "Aceites utilizados": selector con la lista de aceites del Historial (ACEITES) + "OTRO (escribir)" y columna Litros aparte. Se guarda insumos[i].aceite_key / aceite_otro / litros y se arma insumos[i].aceites = "15W40 CI4 · 12 lts" (lo que sale en la OT impresa). Filas antiguas muestran "Antes escrito: …".
- APP_VERSION '2026-11-20 aceite-litros'. Sin SQL.

## 2026-11-20 (k) · Control de Aceites suma los aceites de las OT de taller

- aceites.service: registrosAceitesOT = una fila por OT de taller con aceites elegidos de la lista + litros (insumos[].aceite_key / litros), con etiqueta "OT TALLER". Se suman al total y a los filtros junto al Historial.
- Para no sumar doble: si la OT ya tiene un registro en el Historial (N° OT) con aceites, la OT no se cuenta. Los "OTRO (escribir)" salen en el detalle pero no suman a una columna de aceite.
- APP_VERSION '2026-11-20 aceites-ot'. Sin SQL.

## 2026-11-20 (l) · PDF de intervenciones: datos del equipo

- pdf-reparacion.js: si el PDF se abre desde un enlace (Excel / pestaña nueva) espera a cargar inventario y programas antes de armarlo (antes salía "No está en el inventario" y Programa "-"). Si el AFI de verdad no está en el inventario, usa equipo / marca / modelo de la OT.
- APP_VERSION '2026-11-20 pdf-equipo'. Sin SQL.

## 2026-11-20 (m) · Taller: AFI sin prefijo

- taller.service equipoDe: si el AFI del taller viene sin prefijo ("739") y en el inventario está con prefijo ("COM 739"), se busca por el número cuando hay un solo equipo con ese número. Arregla "No está en el inventario" en cartas, OT y PDF de intervenciones.
- APP_VERSION '2026-11-20 afi-sin-prefijo'. Sin SQL.

## 2026-11-23 · Interferencias diarias en el Programa de Reparación

- Programas Reparación → programa → botón "Interferencias diarias": se registra por día qué demoró las reparaciones (fecha, equipo del programa o GENERAL, tipo de interferencia, descripción y horas perdidas opcionales). Lista agrupada por día, resumen por tipo (clic = filtrar), filtro por equipo, editar y eliminar.
- Tipos: falta de repuestos, espera de aprobación / OC, espera de proveedor externo, falta de personal, falta de herramientas / insumos, falla adicional encontrada, prioridad de otro trabajo / urgencia, corte de energía / instalaciones, clima / condiciones, otro (lista en interferencias.service.js CATEGORIAS_INTERFERENCIA).
- Excel del programa: nueva hoja "Interferencias" (después de las naves) con el detalle por fecha + total de horas + resumen por tipo (cantidad, %, horas). Solo aparece si el programa tiene interferencias.
- Archivos: js/modules/programas/interferencias.service.js y interferencias.view.js; TABLAS.PROGRAMAS_INTERFERENCIAS.
- SQL: sql/programa_interferencias.sql (tabla bd_programas_interferencias). APP_VERSION '2026-11-23 interferencias'.

## 2026-11-23 · "En Mantención" se muestra como "En Reparación"
- El estado guardado sigue siendo "En Mantencion" (no cambia la base de datos); solo cambia el texto visible.
- Nuevo helper textoEstado() en js/core/comunes.js. Perfil del equipo (encabezado), Áreas, app de terreno, tarjetas de Inventario/Vehículos y selectores de estado (Inventario, Perfil, Movimientos, Nuevo equipo, Vehículos) dicen "En Reparación".
- Control Aceites: el filtro de tipo muestra todo el catálogo de aceites (ej. HYDRA 68), aunque no tenga consumo.
- APP_VERSION '2026-11-23 en reparacion'. Sin SQL.

## 2026-11-24 · Documentos generales (área General)
- Nuevo módulo "Documentos generales" (clave docGenerales) en el área General, arriba de Formatos: inducciones y documentos que NO son de un equipo.
- Carpetas: INDUCCIONES, CAPACITACIONES, PROCEDIMIENTOS E INSTRUCTIVOS, REGLAMENTOS Y POLITICAS, SEGURIDAD Y SIMULACROS, OTROS (lista CATEGORIAS_GENERALES en formatos.service.js). Cada una admite subcarpetas, buscador, subir archivo o enlace, mover y editar (solo Admin, igual que Formatos).
- Usa la misma tabla bd_formatos con carpeta "GENERAL / <CATEGORÍA>": sin SQL. Se cuentan aparte (contador propio en el menú); no aparecen en el buscador de Formatos ni en los equipos. No se usa AFI "OTRO" (ese AFI es de subarrendados en Movimientos).
- Usuarios con permisos por submódulo: el Admin debe habilitar "Documentos generales" en Config & Usuarios → Módulos.
- Archivos: js/modules/formatos/documentos-generales.view.js; menu.js; main.js. APP_VERSION '2026-11-24 documentos generales'.

## 2026-11-24 · Indicadores (KPI): Inventario AFI + camiones
- Los KPI ahora suman los equipos del Inventario AFI + los CAMIONES de Vehículos (decisión usuario: también se arriendan). Camionetas, furgones, autos y ramplas quedan fuera.
- Camión = tipo que contiene "CAMIÓN" (ej. CAMIÓN, CAMIÓN PLUMA) y no "CAMIONETA" (esCamion / entraEnKPI en indicadores.service.js). El filtro "Tipo de equipo" incluye esos tipos.
- Como el "horómetro" de los vehículos es kilometraje, los camiones NO entran al MTBF (horas) ni al costo por hora; sí cuentan en disponibilidad, utilización, preventivo, taller, repuestos, movimientos y estandarización.
- Encabezado: "N equipos (X AFI + Y camiones)". APP_VERSION '2026-11-24 kpi camiones'.
- (2026-11-24, ajuste) También entran al KPI las RAMPLAS y CAMAS BAJAS de Vehículos (tipo con "RAMPLA" o "CAMA BAJA"). APP_VERSION '2026-11-24 kpi ramplas'.

## 2026-11-24 · AFI "OTROS" para documentos generales
- Se crea en Inventario un equipo con AFI "OTROS" (Tipo "OTROS"). Sale en el listado de equipos; su perfil muestra solo las pestañas "Documentos" (carpeta EQUIPO:<id> con subcarpetas, ej. Inducciones) e "Historial".
- NO cuenta en: Indicadores (KPI), Dashboard (Total Flota y estados), contador del menú Inventario AFI ni equipos críticos. Helper esEquipoOtros() en inventario.mapper.js. (Distinto de AFI "OTRO" de Movimientos = subarrendados.)
- El módulo "Documentos generales" del área General se mantiene (para otro uso más adelante).
- APP_VERSION '2026-11-24 afi otros'. Sin SQL.

## 2026-11-24 · Exportar Excel solo Admin general + Calculadora de arriendo (prueba)
- EXPORTAR: todos los botones de exportar a Excel/CSV solo los ve el Admin general (decisión usuario). Propiedad global $adminGeneral registrada en main.js (Object.defineProperty sobre app.config.globalProperties) → <button v-if="$adminGeneral">. Módulos: Inventario, Perfil (hoja de vida y costos), Vehículos, Áreas, Movimientos, Historial, Fallas, Costos, Aceites, Filtros, Bodega, OC, OT, Minutas, Programas, Motores, Indicadores, Dashboard, EPP, Mecánicos (tiempos), Config (exportar todo), Equipos eliminados. Se mantienen visibles: importar, plantilla de minutas y el documento del check list del chofer (app del chofer).
- CALCULADORA DE ARRIENDO · CAMIONES: nueva área "Pruebas (Admin)" (soloAdminGeneral en menu.js; no aparece en permisos) con el módulo calcArriendo (js/modules/ventas/calculadora.*). Pasará a Ventas cuando se libere.
  - Calcula: diésel en ruta y de pluma, peajes por categoría (2 ejes / +2 ejes) y TAG, chofer (día, horas extra, viático, alojamiento, bono), rigger, neumáticos y mantención por km, depreciación + seguro/permisos/GPS por día, faena (acreditación, exámenes, inducción, EPP), otros (permisos especiales, escolta, lavado, estacionamiento), imprevistos %, gastos generales %, margen % e IVA. Muestra precio neto, total, por día, por km y por viaje.
  - Modalidades: flete, por días, mensual; con/sin chofer, con/sin rigger; camión de la flota (Vehículos) sugiere el tipo.
  - Parámetros (todos referenciales, editables) en bd_config clave 'calc_arriendo'. Peajes con tarifa de camión "ESTIMADA" (auto × 1,8 / × 3,2) hasta confirmarla.
  - Cotizaciones guardadas: sql/cotizaciones_arriendo.sql (tabla bd_cotizaciones_arriendo, RLS solo Admin general). Exportar Excel con formato FRC e Imprimir/PDF.
- APP_VERSION '2026-11-24 calculadora'. SQL: sql/cotizaciones_arriendo.sql.

## 2026-11-25 · Calculadora de arriendo: distancias automáticas, AUTO/MANUAL y fuentes
- Distancia automática: botón "Calcular distancia" (Origen/Destino = ciudad, lugar de Áreas con coordenadas, link de Google Maps o "lat,lng"). Geocodifica con OpenStreetMap Nominatim (máx. 1 consulta/s) y calcula la ruta con OSRM (router.project-osrm.org, gratis, sin clave). Link "Revisar en Google Maps". Si falla, se escribe a mano.
- Campos AUTO/MANUAL (componente CampoAuto): km de ida (ruta), días de servicio en flete (horas de manejo × 1,25 ÷ 9 h), rendimiento km/L (modelo registrado o tipo), precio diésel (parámetros), días de viático (= días) y noches (ida > 200 km → días − 1). Ticket AUTO marcado = automático; al desmarcarlo pasa a MANUAL con el valor actual para editarlo. form.man guarda el modo.
- Peajes AUTO: se cobran si la ruta pasa a menos de 1,5 km del peaje (requiere lat/lng del peaje: Parámetros → botón Ubicar o pegar coordenadas). Cada peaje puede pasar a MANUAL.
- Colores: amarillo = obligatorio (*), verde = AUTO, ámbar = MANUAL, blanco = opcional. Leyenda arriba.
- Rendimiento por MODELO con fuente (Parámetros → "Rendimiento por modelo": marca, modelo, km/L, tipo de fuente, link PDF/web). Al elegir un camión de la flota se muestran sus fichas técnicas (bd_formatos EQUIPO:<id>) y el rendimiento del modelo si está registrado.
- "Supuestos y fuentes": tabla con cada variable, valor, AUTO/MANUAL y de dónde sale; también como hoja en el Excel. Se guarda en la cotización (parametros.supuestos).
- Cotizaciones antiguas (sin modo) se abren con sus valores como MANUAL. APP_VERSION '2026-11-25 calculadora rutas'. Sin SQL.

## 2026-11-25 · Análisis de Fallas: buscador
- Buscador arriba de los filtros: busca en causa, causa detallada, descripción, equipo, tipo, sistema, pieza y motivo detectados (sin tildes ni mayúsculas; todas las palabras deben aparecer). Sugerencias con piezas, motivos y sistemas.
- Panel de resultados: "N fallas en M equipos", agrupado por equipo (más fallas primero), con fecha de la última; clic para ver cada registro con las palabras resaltadas, link al perfil (AFI) y "Ver en Historial".
- La búsqueda también filtra todo el análisis (KPI, hallazgos, gráficos, piezas, ranking). Respeta período, filtros e "Incluir mantenciones". Pausa de 300 ms al escribir.
- Archivos: fallas.service.js (busquedaFallas, resultadosBusqueda, resaltar), fallas.template.js. APP_VERSION '2026-11-25 buscador fallas'. Sin SQL.

## 2026-11-25 · Análisis de Fallas: Recomendaciones (equipos a vigilar)
- Sección nueva después de Hallazgos. Puntaje por equipo (período y filtros actuales + horómetro): pieza repetida ≥ 3 veces (cambiar pieza), mismo sistema < 30 días (causa raíz), ≥ 3 fallas en 90 días y tendencia al alza, "le toca" (días sin fallar ≥ 75% del promedio entre fallas), fuera de servicio, mantención vencida (horómetro o anual), ≥ 12 fallas (evaluar reparación mayor/reemplazo).
- Niveles: Riesgo alto (≥ 10 pts), Atención (≥ 6), Vigilar (≥ 4). Cada tarjeta muestra "Por qué" y "Qué hacer", causas probables de las piezas (core/conocimiento-fallas.js) y link a Historial. AFI OTROS excluido.
- fallas.service.js: recomendaciones, limiteRecom, recomAbierta. APP_VERSION '2026-11-25 recomendaciones'. Sin SQL.
- (2026-11-25, ajuste calculadora) Origen/Destino: la lista desplegable muestra solo ciudades de Chile (CIUDADES, ~90) y autocomplete="off" para que el navegador no sugiera lo escrito antes. Se puede seguir pegando un link de Google Maps o "lat,lng". APP_VERSION '2026-11-25 calc ciudades'.

## 2026-11-25 · Calculadora: mapa de la ruta y peajes automáticos
- Mapa (Leaflet 1.9.4 desde cdnjs, se carga solo al calcular; teselas OpenStreetMap): ruta en verde, A = origen, B = destino, plazas de peaje ($ peaje, con nombre y tarifa al pasar el mouse) y pórticos TAG (morado). form.ruta.linea guarda la ruta simplificada (≤ 600 puntos) para verla al abrir una cotización.
- Peajes automáticos: después de la ruta se consulta Overpass (overpass-api.de) por barrier=toll_booth y highway=toll_gantry a ≤ 150 m de la ruta; las casetas a < 1,5 km se agrupan como una plaza. Cada plaza se asocia al catálogo por cercanía (< 2 km de sus coordenadas) o por nombre (ej. "Angostura"); si no existe se agrega al catálogo "sin tarifa" (id osm<id>) con aviso para completar la tarifa y guardar parámetros. Los pórticos solo se cuentan (TAG sigue manual).
- Ejemplo: Rancagua → Santiago detecta Angostura y la cobra según ejes y ida/vuelta.
- APP_VERSION '2026-11-25 calc mapa peajes'. Sin SQL.

## 2026-11-25 · Calculadora: catálogo de peajes troncales + informe PDF/Excel FRC
- Problema: Overpass (OpenStreetMap) fallaba en uso real (406 / 504 / sin respuesta), por eso Rancagua → Temuco no sumaba peajes.
- Ahora los peajes salen de un catálogo propio (PEAJES_DEFAULT, red: true) con ubicación y tarifa 2026 camión 2 ejes / más de 2 ejes: Ruta 5 Sur (Angostura, Quinta, Río Claro, Retiro, Santa Clara, Las Maicas, Púa, Quepe, Lanco, La Unión, Cuatro Vientos), Ruta 5 Norte (Lampa, Las Vegas, Túnel El Melón, Pichidangui), Ruta 68 (Lo Prado, Zapata), Ruta 57 (Chacabuco), Ruta 78 (Puangue). Fuente tarifas: concesionarias 2026 recopiladas en chiletransportistas.com/peajes-camiones (verificar cada enero). Laterales, Acceso Sur y pórticos urbanos siguen manuales.
- Detección: la plaza se cobra si queda a ≤ 500 m de la ruta OSRM completa (otros peajes con ubicación ≤ 150 m). Probado con rutas reales: Rancagua–Santiago = Angostura; Rancagua–Temuco = Quinta, Río Claro, Retiro, Santa Clara, Las Maicas, Púa; Rancagua–San Fernando = ninguno; Santiago–Valparaíso = Lo Prado y Zapata.
- cargarParams → mezclarPeajes(): agrega las plazas nuevas a los parámetros guardados, completa ubicación faltante, reemplaza tarifas "estimadas" por las oficiales y quita entradas osm… sin tarifa que ya están en el catálogo.
- OpenStreetMap queda opcional (botón "Buscar otros peajes"); si no responde, se avisa que se usa el catálogo. La tabla de peajes muestra solo los de la ruta (botón "Ver todos" para agregar uno a mano). El mapa marca las plazas detectadas.
- Informe PDF FRC (calculadora.pdf.js, jsPDF, carta): encabezado con logo, datos, precio neto/IVA/total, croquis de la ruta con peajes numerados, tabla de peajes, detalle de costos, supuestos y fuentes y firmas. Excel suma la hoja "Peajes". Ambos solo Admin general.
- APP_VERSION '2026-11-25 calc peajes catalogo pdf'. Sin SQL.
- (2026-11-25, ajuste) Error "Failed to fetch" al calcular la ruta: el buscador de lugares de OpenStreetMap (Nominatim) bloqueó temporalmente la conexión por exceso de consultas. Ahora las ~90 ciudades de la lista traen su coordenada (COORD_CIUDADES) y no usan el buscador; para otros textos se prueba Nominatim y, si falla, Photon (photon.komoot.io). Mensaje de error más claro si el servicio de rutas no responde. APP_VERSION '2026-11-25 calc ciudades sin buscador'.
- (2026-11-25, ajuste) Origen/Destino por REGIÓN: selector de región (norte → sur, 16 regiones) que filtra la lista; 275 ciudades, comunas y faenas mineras (Chuquicamata, Escondida, Spence, Centinela, Collahuasi, Candelaria, Caserones, Los Pelambres, Andina, Los Bronces, El Teniente, etc.) con coordenada aproximada (REGIONES en calculadora.service.js; CIUDADES y COORD_CIUDADES se derivan). Debajo se muestra la región del lugar elegido. form.regionOrigen / form.regionDestino se guardan con la cotización. APP_VERSION '2026-11-25 calc regiones'.
- (2026-11-25, ajuste) Informe para el CLIENTE (PDF y Excel con la misma estructura): Pág./Hoja 1 "Datos y ruta" (datos del servicio, precio neto/IVA/total, mapa real con teselas OpenStreetMap, ruta, A/B y peajes numerados + tabla de peajes); Pág./Hoja 2 "Detalle" por ítem SIN mostrar costos internos (imprevistos, gastos generales y margen se reparten en los ítems; peajes a su tarifa real); Pág./Hoja 3 "Condiciones" (validez + condiciones comerciales editables en Parámetros: params.validezDias y params.condicionesCliente) y firmas en el PDF. Los supuestos/fuentes ya no van al cliente: quedan en el botón "Excel interno" (costos, margen, supuestos y fuentes). calculadora.pdf.js: mapaImagen, detalleCliente, datosServicio, condicionesCliente, exportarCotizacionPDF, exportarCotizacionExcelCliente. APP_VERSION '2026-11-25 calc informe cliente'.
- (2026-11-25, ajuste) PDF cliente: el logo ahora es el mismo de la web (Configuración → logo, o LOGO_DEFAULT) vía logoDataURL de core/excel.js, con su proporción real; si no carga, usa plantillas/img/logo-frc-formato.png. APP_VERSION '2026-11-25 calc logo nuevo'.
- (2026-11-25, ajuste) Logo oficial nuevo (imagotipo horizontal verde neón) en plantillas/img/logo-frc-neon.png (recortado, 900×270). El PDF y el Excel para el cliente lo usan primero (respaldo: logo de la web). En el Excel se deja en proporción 2,5 con margen para que no se deforme en el encabezado. APP_VERSION '2026-11-25 calc logo neon'.

## 2026-11-25 · Check list de VEHÍCULO (estándar EVL-FRC) con figura 3D de camioneta
- Nueva plantilla EVL-FRC "Estándar de Vehículo (camioneta)" en estandarizacion.service.js (15 ítems): gata, llave de rueda, neumático de repuesto, triángulos (2), extintor PQS vigente, chaleco reflectante, botiquín, documentos al día (padrón, permiso, revisión técnica, SOAP) → marcados LEY (Ley de Tránsito art. 75); cuñas (2), caballete de seguridad, baliza, pértiga con banderín, alarma de retroceso, kit antiderrame, GPS → estándar FRC/faena.
- plantillaDe(eq): vehículos (AFI = patente o tipo camioneta/auto/furgón/SUV) → EVL-FRC; resto sigue EGT-FRC. esVehiculoEst(eq).
- Tipo de inspección obligatorio en vehículos: PROGRAMADA / NO_PROGRAMADA (TIPOS_INSPECCION). Se guarda en bd_estandarizaciones.tipo_inspeccion (sql/estandarizacion_vehiculos.sql); si la columna no existe, se guarda igual con "[Inspección …]" al inicio de Observaciones (tipoInspeccionDe lo lee de ambos lados).
- Formulario (estandar-form.view.js): título "Check list de vehículo", kilometraje en vez de horómetro, botones de tipo de inspección, imagen por ítem (iconos-vehiculo.js, SVG propios) y etiqueta LEY.
- Figura 3D (equipo3d.js, opción vehiculo: true): camioneta doble cabina verde con barra antivuelco, logo FRC en puertas y patente; elementos en su lugar (baliza en la barra, GPS en el techo, pértiga en la tolva, extintor, repuesto, gata, llave, triángulos, caballete y kit antiderrame en la tolva, cuñas en la rueda trasera, alarma bajo el parachoques, chaleco/botiquín/documentos en la cabina). Malo = rojo parpadeando, N/A = transparente. Cámara más alta para ver la tolva.
- Vehículos → perfil → pestaña nueva "Check list": botón para llenarlo (mismo formulario de la app), link a la hoja para imprimir y la figura 3D + historial (estandar-perfil.view.js muestra el tipo de inspección).
- Hoja imprimible en blanco: plantillas/checklist-vehiculo-FRC.pdf (carta, 1 página, logo FRC, figura 3D, casillas Inspección programada / no programada, imágenes, B/M/N/A, observaciones y 3 firmas).
- APP_VERSION '2026-11-25 checklist vehiculo'. SQL: sql/estandarizacion_vehiculos.sql (opcional pero recomendado).

## 2026-11-26 · Historial: equipos en taller SIN programa (no programados) en el selector "Programa"
- Formulario Registrar/Editar Mantención: si el AFI está hoy en el Taller como "reparación sin programa" (ej. AFI 717 en Nave 3), arriba del selector aparece el grupo "En taller sin programa (no programado) · Nave X" con el programa de reparación "REPARACION SIN PROGRAMA". Al elegirlo, el reporte queda en ese programa (se agrega el equipo como no programado y suma sus reportes; "Reparación terminada" lo cierra).
- Si no existe un programa de reparación con "SIN PROGRAMA" en el nombre, la opción avisa que hay que crearlo. Con el selector vacío, se muestra un aviso de que el equipo está en el taller sin programa.
- form-mantencion.view.js carga las reparaciones del Taller (import dinámico) · tallerSinPrograma(afi). APP_VERSION '2026-11-26 historial no programado'. Sin SQL.
- (2026-11-26, ajuste) Programa de REPARACIÓN: los reportes del Historial (intervención mecánica) unidos al programa se ven en la tabla por nave (desplegable bajo el AFI: fecha, folio, N° OT, causa, descripción, mecánicos, horas, link a la hoja escaneada y "TERMINADA") y en el Excel del programa (columnas "N° REPORTES" y "REPORTES DEL HISTORIAL", una línea por reporte). detalleReportesItem / textoReportesExcel en programas.service.js. Al agregar un equipo no programado al programa desde el Historial, queda en la nave donde está hoy en el Taller (antes NAVE 1 por defecto). APP_VERSION '2026-11-26 reportes en programa'.
- (2026-11-26, ajuste) Taller · Naves: botón "Exportar programa" junto al selector de programa (solo Admin general, no en tótem). Exporta el programa elegido arriba (o el vigente) con el mismo Excel de Programas: Inicio, una hoja por nave con % avance de OT, link a intervenciones, N° reportes y REPORTES DEL HISTORIAL, fuera de rango e interferencias. taller.view.js: exportarProgramaTaller. APP_VERSION '2026-11-26 exportar desde taller'.
- (2026-11-26, ajuste) PDF "Informe de intervenciones · Taller" (?rep=id, link del Excel y botón PDF del programa): además de los ítems de OT terminados, agrega la sección "Intervenciones registradas en el Historial" con cada registro unido a la reparación: por el programa (mismo AFI), por el N° de una OT del taller, o (sin programa) del programa "… SIN PROGRAMA" desde el ingreso. Cada bloque: causa, folio, OT, personal, fecha, horario y horas, horómetro, ART, bloqueo, trabajo realizado, aceites y filtros, y si fue "Reparación terminada". El botón PDF del programa también aparece cuando solo hay reportes del Historial. APP_VERSION '2026-11-26 pdf con historial'.

## 2026-11-26 · PAUTAS DE MANTENCIÓN en la app de técnicos (como las intervenciones)
- 8 pautas oficiales cargadas desde los Word/Excel de FRC (js/modules/mecanicos/pautas.js): bomba hormigón FRC-RE-OPE-019, compresor 020, generador 021 (con mediciones), torre de iluminación 022, retroexcavadora 023, minicargador 024, excavadora 025, manipulador telescópico 026. Cada ítem se marca Revisión / Reemplazo / N/A.
- La pauta se elige sola según el TIPO del equipo (pautaDeEquipo). App de técnicos → Equipos → ficha del equipo → "Mantención (pauta)" (terreno: reemplaza la tarjeta "Próximamente"; taller: solo equipos en nave).
- Pasos: 1 Datos (fecha, horómetro, horómetro próxima mant. sugerido = horómetro + frecuencia, horas, empresa, ubicación, tipo PREVENTIVA/CORRECTIVA/PREDICTIVA, frecuencia 250/500/1000/2000, ART, bloqueo) · 2 Pauta (por sección, barra de avance, "Lo que falta: Revisión") · 3 Repuestos (filtros precargados desde el módulo Filtros por marca/modelo), lubricantes (lista de aceites del Historial + SAE/API/marca/litros), mediciones del generador y observaciones · 4 Firmas (las mismas de las intervenciones: mecánicos + supervisor FRC o cliente).
- Se guarda en bd_mec_intervenciones con tipo = 'MANTENCION' y el detalle en la columna pauta (sql/pauta_mantencion.sql). Mismo flujo: Por firmar → firma del supervisor → Historial (causa MANTENCION, tipo "PREVENTIVA 250 HRS", descripción con resumen de la pauta, filtros a la columna de filtros, lubricantes a las columnas de aceites, documento APP-id).
- PDF con el formato de la pauta (hojaPauta): encabezado FRC con código/fecha/versión, datos, secciones en 2 columnas con X en REV./REEMP./N/A, mediciones, filtros, lubricantes, observaciones, mecánicos con firma y firma del supervisor; si no cabe en una hoja se corta en varias A4 bajo una línea de tabla.
- Panel Mecánicos, Por firmar, Mis documentos y ?doc=APP-id muestran "Pauta mantención". En el panel no se ofrece "Corregir" para pautas.
- APP_VERSION '2026-11-26 pautas mantencion'. SQL: sql/pauta_mantencion.sql (columna pauta).
- (2026-11-26, ajuste) PDF "Informe de intervenciones · Taller": al final se agregan COMPLETAS las hojas de cada intervención del Historial unida a la reparación (la hoja escaneada adjunta en PDF/JPG/PNG, o el PDF con firmas si se llenó en la app ?doc=APP-id), en orden de fecha. Se une con pdf-lib (cdnjs 1.17.1). Si un documento no se puede descargar (ej. link de Google Drive), se agrega una página con el aviso. APP_VERSION '2026-11-26 informe con hojas'.
- (2026-11-26, ajuste) Pauta de mantención · Datos: el horómetro próxima mantención se calcula solo (horómetro actual + frecuencia del equipo del inventario, por defecto 250; se muestra en pequeño). Empresa y Ubicación con listas desplegables (empresas con equipos en arriendo + otras registradas; ubicaciones de Áreas y del inventario de esa empresa) y opción "Otra" para escribirla; una empresa nueva se registra en Áreas al enviar la pauta. Fotos de las 2 hojas del ART y del registro de bloqueo (obligatorias si se marcan, van al PDF). Filtros: primero el código; si está en la base se completan tipo y marca (editables); la cantidad la pone el mecánico.
- (2026-11-26, ajuste) Códigos de filtro: 366/492, 366-492 y 366492 se consideran el mismo (claveCodigo en filtros.mapper.js). Aplica en la pauta y en Registrar mantención / intervención del Historial: al escribir el código se usa el de la base, y al guardar se enlaza con la aplicación y el precio existentes sin duplicar. APP_VERSION '2026-11-26 pauta listas y codigos'.

## 2026-11-27 · Seguridad: PDF resumido para imprimir
- Botón "PDF para imprimir" en Seguridad → Riesgos de fatalidad (31) y en Estándares de control de fatalidad (ECF); también en la tarjeta Riesgos de fatalidad de la app de técnicos.
- 31 RF: ícono, N° y nombre de cada riesgo con sus controles críticos (CCP preventivos / CCM mitigadores), sin las preguntas de verificación (3 hojas A4).
- ECF: por estándar el riesgo, los controles críticos y lo prohibido, con su dibujo y color (3 hojas A4).
- A4 vertical a 2 columnas, encabezado con logo FRC, aviso "si falta un control, detén la actividad", fuente y N° de página. Texto real (jsPDF), liviano y nítido al imprimir. Nuevo: js/modules/seguridad/riesgos-pdf.js. APP_VERSION '2026-11-27 pdf riesgos'. Sin SQL.
- (2026-11-27, ajuste) App técnicos · menú de TERRENO: el cuadro "OT Terreno abiertas" ya no muestra las OT del taller (equipo que hoy está en TALLER FRC o levantamiento hecho en el taller). mecanicos.service.js: otTerrenoAbiertas. APP_VERSION '2026-11-27 ot terreno sin taller'.

## 2026-11-27 · Firmas en el momento + OT de mantención con pauta
- FIRMAS: el supervisor (FRC o del cliente: nombre, empresa y firma) y TODOS los mecánicos firman en el momento, en el celular (intervenciones, reparaciones y pautas; check list del chofer: solo "Firma ahora"). Al enviar queda FIRMADA y pasa al Historial. El levantamiento (OT Terreno) se sigue creando sin firmas.
  Para volver al sistema anterior (supervisor firma después en "Por firmar" / correo al cliente; mecánicos adicionales firman desde su carpeta): en js/modules/mecanicos/mecanicos.service.js poner FIRMA_EN_EL_MOMENTO = false. Todo el código anterior quedó intacto.
- OT con "mantención": si la falla de una OT (o la observación de la OT) dice mantención / mantenimiento / preventiva / pauta y el equipo tiene pauta, el botón es "Pauta" (abre la pauta de mantención enlazada a esa falla, que queda REPARADA al enviar); queda un botón chico "Intervención" por si se necesita la intervención mecánica. esFallaMantencion en mecanicos.service.js.
- APP_VERSION '2026-11-27 firmas al momento'. Sin SQL.
- (2026-11-27, ajuste) Estandarización / check list de vehículo: hasta 5 FOTOS GENERALES por inspección (cámara o galería, se achican y suben al Storage; se pueden quitar antes de guardar). Se ven en el perfil del equipo (última inspección e historial). SQL: sql/estandarizacion_fotos.sql (columna fotos jsonb); sin el SQL se guarda igual con los links en Observaciones. APP_VERSION '2026-11-27 fotos estandarizacion'.

## 2026-11-27 · Rediseño de la app de técnicos (casillas más marcadas)
- css/styles.css (bloque "REDISEÑO 2026-11-27", con alcance .app-tec y [data-est="form"]): fondo algo más gris y tarjetas con borde y sombra; casillas con borde grueso, letra marcada y foco verde con halo; títulos de campo con barrita verde; botones de opción elegidos en verde sólido con ✓; botones Revisión/Reemplazo/N/A y Bueno/Malo/N/A con borde visible y más altos; ítems sin marcar con franja naranja; barra inferior con sombra.
- Pasos del formulario: círculos numerados con nombre (Datos · Trabajo · Seguridad · Firmas / Datos · Pauta · Repuestos · Firmas), los listos con ✓, se tocan para saltar (app.view.js: nav.paso-nav, irPaso).
- Tamaño del dispositivo: en teléfono ocupa todo el ancho; en tablet (≥700 px) la app se ensancha a 820 px, la pauta muestra los ítems en 2 columnas y la estandarización también se ensancha. Arreglo: la casilla "Nuevo horómetro" ya no queda aplastada al lado de la fecha.
- Para volver al diseño anterior: borrar el bloque "REDISEÑO 2026-11-27" de css/styles.css. APP_VERSION '2026-11-27 rediseno app tecnicos'. Sin SQL.
- (2026-11-27, ajuste) FOTOS · CÁMARA O GALERÍA: en celular/tablet, cualquier botón para subir una foto (ART, bloqueo, fallas, estandarización, check list chofer, CRTG, reporte de ítem del taller, foto del equipo, documentos del Historial…) abre primero una hoja con "Tomar foto" (cámara) o "Galería" (o "Galería / archivo" si también acepta PDF). En computador sigue el selector de archivos normal. Nuevo: js/core/elegir-foto.js (activarElegirFoto en main.js). APP_VERSION '2026-11-27 camara o galeria'. Sin SQL.

## 2026-11-27 · Historial de horómetro (solo Admin general)
- Cada cambio del horómetro queda registrado automáticamente en bd_horometro_log por un trigger de la base de datos (sql/horometro_historial.sql), venga de donde venga: horómetro manual del Inventario (app de técnicos, perfil, vehículos, carga Excel, panel de Supabase) y horómetro del Historial (registro nuevo, cambiado o eliminado). Guarda antes → después, fecha de la lectura, quién (usuario del sistema) y cuándo. Nunca bloquea un guardado. Solo el Admin general puede verlo (RLS) y nadie lo puede borrar desde la app.
- Perfil del equipo → Resumen → "Historial de horómetro · SOLO ADMIN" (debajo de Horómetros y Frecuencia): lista de cambios de ese AFI, con conteo de "a revisar".
- Inventario → botón "Historial horómetros" (solo Admin general): todos los equipos, buscar por AFI o usuario, filtro Manual / Historial y "Solo a revisar".
- En rojo: bajó o se borró · en ámbar: subió más de 2.000 h de una vez. Botón "Restaurar" vuelve al valor anterior (en el Inventario o en ese registro del Historial; el restaurar también queda registrado).
- Nuevo: js/modules/inventario/horometro-log.view.js. APP_VERSION '2026-11-27 historial horometro'. SQL: sql/horometro_historial.sql (los cambios se registran desde que se ejecuta).

## 2026-11-27 · App técnicos: INSPECCIÓN (solo visual)
- Ficha del equipo: "OT Terreno (Falla/Reparación)" (antes "OT Terreno") y nuevo ítem "Inspección (Solo visual)" (terreno y taller en nave).
- Inspección: 3 pasos · 1 Datos (fecha, horómetro, turno, lugar) · 2 Inspección: descripción, "¿Encontraste algo por realizar que NO sea falla?" SÍ/NO y lista de puntos (descripción + tipo Estético / Limpieza / Pintura / Señalética / Orden / Otro + foto opcional, "Agregar otro punto"), hora inicio/término con duración · 3 Firmas (mecánicos y supervisor). Sin ART ni bloqueo.
- Se guarda en bd_mec_intervenciones con tipo = 'INSPECCION' (puntos en la columna fallas, descripción en pauta.descripcion, duracion_min). Pasa al Historial con causa INSPECCION, tipo "INSPECCION VISUAL" y documento INSPECCION. PDF propio con formato FRC (js/modules/mecanicos/inspeccion.js) + fotos de los puntos.
- Panel, Por firmar, Mis documentos y ?doc=APP-id la muestran como "Inspección visual". APP_VERSION '2026-11-27 inspeccion visual'. Sin SQL nuevo (usa columnas ya creadas por intervencion_fallas.sql y pauta_mantencion.sql).
- (2026-11-27, ajuste) Pauta de mantención: en Lubricantes se quitaron SAE y API por ahora (formulario, PDF y resumen); quedan lista/tipo, marca y litros.
- (2026-11-27, ajuste) Firmas sin la cuenta: con FIRMA_EN_EL_MOMENTO = true ya no aparece la cuenta con que se entró (ej. "TERRENO") ni la lista de cuentas en el paso Firmas: cada mecánico escribe su nombre y apellido y firma (intervenciones, reparaciones, pautas e inspecciones). En estandarización / check list de vehículo el responsable también parte vacío. La cuenta sigue quedando en creado_por / usuario del registro. APP_VERSION '2026-11-27 firmas sin cuenta'.
- (2026-11-27, ajuste) App técnicos · salir de una actividad: la flecha de arriba ahora pregunta "¿Salir de la pauta de mantención / la inspección / la intervención…?" y recuerda que entre pasos se usan "Atrás" y "Siguiente" de abajo. Lo mismo con la X de la estandarización / check list de vehículo y con el check list del camión.
- (2026-11-27, ajuste) Borradores: todo lo que se deja a medias queda guardado en el celular con datos, fotos, FIRMAS y el paso en que iba (uno por actividad: equipo + tipo + falla, y también al corregir un registro). En el inicio aparece "Actividades sin terminar" con Continuar / Descartar; al volver a abrir la misma actividad pregunta si seguir desde ahí. Estandarización también guarda su borrador por equipo. Al enviar se borra. APP_VERSION '2026-11-27 salir y borradores'.
- (2026-11-27, ajuste) PDF de la pauta de mantención: las X de REV. / REEMP. / N/A ahora son casillas dibujadas (imagen) centradas en la celda, y el texto de los ítems y de los datos queda centrado en la fila (html2canvas bajaba el texto). APP_VERSION '2026-11-27 pdf pauta centrado'.
- (2026-11-27, ajuste) Pauta de mantención: el PDF sale SIEMPRE en una sola hoja A4, sin cortes (si no cabe se achica y se centra; las pautas largas usan filas más bajas). Generador: "Temperatura motor diésel dentro del rango" ahora es en % (antes SÍ/NO). APP_VERSION '2026-11-27 pauta una hoja'.
- (2026-11-27, ajuste) Enlazar ART / bloqueo (solo Admin general): Mecánicos → panel → report → "Enlazar ART" / "Enlazar bloqueo" (foto o PDF). No modifica el report: se guarda en la columna adjuntos (sql/mec_adjuntos.sql) y sale al final del PDF (fotos una por página; PDFs completos con pdf-lib). Se puede quitar el enlace. Además: el PDF de la PAUTA ahora también lleva al final las fotos de ART y bloqueo (antes no salían). APP_VERSION '2026-11-27 enlazar art bloqueo'.
- (2026-11-27, ajuste) Taller · Resumen de reparación: en "Listos / reparados" se agregan los equipos LISTOS que NO están en el programa elegido (sin programa u otro programa) y que salieron dentro del período del programa (sin fechas: últimos 60 días), con etiqueta "Sin programa" / "Otro programa", última nave y fecha de salida. El contador muestra "+N" y el % de avance del programa no cambia. taller.service.js: listosFueraPrograma, ultimaNaveRep. APP_VERSION '2026-11-27 listos fuera programa'.
- (2026-11-30, ajuste) Historial y Perfil del equipo: se quitó el botón Eliminar (basurero) de cada registro (tabla-historial.view.js). Un registro solo se borra en emergencia, directo en Supabase. APP_VERSION '2026-11-30 historial sin borrar'.
- (2026-11-30, ajuste) Programas de MANTENCIÓN · Fecha realizada: queda VACÍA mientras el equipo no está realizado (antes se copiaba la fecha programada). Se llena (1) al encender el switch Realizado → fecha de HOY (se puede corregir después; al apagarlo vuelve a quedar vacía) o (2) al registrar la mantención en el Historial con el programa → fecha de esa mantención (ya existía). Equipos nuevos se crean sin fecha realizada; la casilla está bloqueada si no está realizado. Excel del programa: FECHA REALIZADA solo si está realizado. APP_VERSION '2026-11-30 fecha realizada'.
- (2026-11-30, ajuste) Análisis de Fallas separado en 2: "Fallas en terreno" (fallas reales, no planificadas) y "Reparación en taller (programa)" (reportes enlazados a un programa de REPARACIÓN o con N° de OT de reparación OTR). Botones arriba con la cantidad de registros de cada uno; todos los gráficos, rankings, buscador y Excel trabajan sobre el análisis elegido (el Excel lleva el nombre del análisis). fallas.service.js: ambitoFallas, esReparacionTaller, conteoAmbitos. APP_VERSION '2026-11-30 fallas terreno y taller'.
- (2026-11-30, ajuste) Análisis de Fallas · UBICACIONES: ubicación actual de cada equipo (ranking, buscador y Excel) y nueva sección "Fallas por ubicación · lugares más agresivos": por lugar (donde estaba el equipo ese día según los traslados de Movimientos; si no hay, lugar del registro o ubicación actual) muestra fallas, equipos, equipo-meses de exposición, fallas por equipo-mes, % por suciedad/temperatura (motivo tapado/saturado/polvo/barro/contaminado o sobrecalentamiento, y sistemas refrigeración/filtros/combustible), sistema y motivo principal, nivel (Muy agresivo / Agresivo / Normal / Pocos datos / Taller) y recomendaciones "Para decidir". Excel: hoja Ubicaciones + columna ubicación actual. APP_VERSION '2026-11-30 fallas por ubicacion'.
- (2026-11-30, ajuste) Análisis de Fallas: barra de ATAJOS fija bajo el encabezado (acompaña al bajar/subir) con botones a Hallazgos, Recomendaciones, Por sistema, Evolución, Piezas, Motivos, Repetidos, Alertas, Tipo de equipo, Ubicaciones y Equipos, más "↑" para volver arriba; muestra si estás en Terreno o Taller. fallas.service.js: ATAJOS_FALLAS, irSeccion, topAtajos. APP_VERSION '2026-11-30 atajos fallas'.
- (2026-11-30, ajuste) Análisis de Fallas · Ubicaciones: clic en un lugar abre el resumen de sus reports (fecha, AFI, causa, causa detallada, descripción, sistema, motivo, pieza, horas, N° OT y botón "Ver report"), del más reciente al más antiguo.
- (2026-11-30, ajuste) Análisis de Fallas · UNIR REPORTS DEL MISMO PROBLEMA (activo por defecto, 3 días, ajustable): reports del mismo AFI separados por ≤ N días cuentan como 1 falla si los detalles lo indican: misma pieza (causa detallada + descripción completa), mismo sistema con palabras en común, o el segundo dice que continúa / termina el trabajo, o es un diagnóstico que nombra lo mismo. No se unen si nombran piezas distintas, motivos distintos o si dice "nuevamente / vuelve a fallar / otra vez". Horas y costo se suman. Aviso "N reports se unieron en M fallas" + sección "Reports unidos" para revisarlos (atajo Unidos). No cambia el Historial. core/analisis-fallas.js: minutosTrabajo respeta _minGrupo. APP_VERSION '2026-11-30 unir reports'.

## 2026-11-30 · PRUEBAS: Panel TV del taller (solo Admin general)
- Menú → Pruebas (Admin) → "Panel TV taller" (js/modules/pruebas/panel-tv.view.js): pantalla oscura para la TV con logo FRC, reloj, indicadores (en naves, listos este mes, avance del programa, fallas abiertas, flota disponible), cada nave con sus equipos y días en nave (verde/ámbar/rojo), próximos a ingresar del programa, últimos trabajos del Historial y cinta que se mueve con las fallas abiertas. Se actualiza solo cada 60 s; botón Pantalla completa. Estilo de la cinta en css/styles.css. APP_VERSION '2026-11-30 panel tv prueba'. Sin SQL.

## 2026-11-30 · COMPITE: pauta de seguimiento semanal de Operaciones (solo usuarios de Operaciones)
- Menú → Operaciones → Gestión operacional → "COMPITE" (js/modules/compite/). Replica la planilla "Pauta_Seguimiento_Operaciones_FRC.xlsx":
  · Resumen: compromisos totales / realizados / pendientes / en plazo / atrasados / % cumplimiento, % atrasados, directorio del pendiente más antiguo, próximo vencimiento, indicadores de la semana (meta, último dato, semana del dato, semanas reportadas y transcurridas) y listas de atrasados y pendientes en plazo.
  · Compromisos: directorio N° (Dir. 1 = ago 2025), compromiso, responsables, área, fecha propuesta (mes o rango "Sep – Dic"), estado Pendiente/Realizado, comentarios. Plazo = fin del último mes escrito (misma fórmula de la planilla) → situación En plazo / Atrasado / Realizado. Clic en la etiqueta cambia Pendiente ↔ Realizado. Buscar y filtrar por situación y directorio.
  · Indicadores: tabla por semana ISO (lunes) del trimestre elegido (T4 2026 = Sem 41 a 53), datos en % que se escriben en la celda; verde cumple la meta ("≥ 85%", "60%", "≤ 5%"), rojo no cumple. El Admin agrega / edita / quita indicadores (quitar no borra los datos).
  · Exportar Excel (lo pueden usar todos los que ven el módulo): hojas Resumen, Compromisos e Indicadores con logo y colores.
- Quién lo ve: SOLO usuarios de Operaciones (no basta el "Solo lectura" por defecto): Admin general, usuarios con permiso puesto en el área Operaciones, perfil por módulos con COMPITE visible, o Subadmin antiguo sin permisos. Nuevo en menu.js: soloMiembros + veModuloRestringido() (también en main.js). Agregar/modificar: Subadmin o Admin de Operaciones; eliminar compromisos: Admin.
- SQL: sql/compite.sql (tablas bd_compite_compromisos, bd_compite_indicadores, bd_compite_valores, función frc_compite_ve() y RLS con la misma regla). La primera vez carga los 14 compromisos y los 3 indicadores de la planilla. APP_VERSION '2026-11-30 compite'.
- (2026-11-30, ajuste) COMPITE · INDICADORES AUTOMÁTICOS (sql/compite_auto.sql, ejecutar después de compite.sql): los 3 indicadores se calculan con los datos de la web y se CONGELAN solos cada VIERNES ~18:00 (pg_cron 'compite_viernes', viernes 21:00 UTC) en la semana correspondiente. Todo sin camionetas (Inventario AFI + camiones/ramplas/camas bajas, igual que Indicadores KPI).
  · Disponibilidad de flota = equipos en estado Disponible ÷ (total − equipos en Venta).
  · Plan de mantención = PROMEDIO del % (realizados ÷ programados) de los programas de MANTENCIÓN vigentes ese viernes (ej. los 3 programas del período).
  · Programa de reparación = % (reparados ÷ programados) del programa de REPARACIÓN vigente (promedio si hay más de uno).
  · Programas vigentes = el viernes está entre su inicio y término; si no hay, los de la subcarpeta del último programa iniciado.
  · Pantalla: dato congelado con candado (no se puede modificar; al pasar el mouse muestra el detalle: programas y % de cada uno, o disponibles/total), semana actual "en vivo" con robot (punteado), semanas pasadas sin dato se pueden escribir a mano. Admin general: botón "Congelar semana ahora". En el formulario del indicador se elige Manual o Automático.
  · SQL: columnas bd_compite_indicadores.auto y bd_compite_valores.auto/detalle; funciones frc_kpi_entra, frc_estado_disp, frc_compite_programas, frc_compite_calcular (en vivo) y frc_compite_congelar. APP_VERSION '2026-11-30 compite automatico'.
- (2026-11-30, ajuste) COMPITE · TODO EN VIVO: además del dato congelado del viernes, se muestra siempre el valor ACTUAL de los indicadores automáticos: Resumen → columna "En vivo (hoy)" (verde/rojo según meta, detalle al pasar el mouse) y botón actualizar; Indicadores → celda de la semana actual en vivo y, si ya se congeló, "vivo X%" debajo; etiqueta "en vivo X%" en cada indicador. Se recalcula solo cada 60 s y al volver a la pestaña (hora de la última actualización a la vista). Excel: columna "En vivo (hoy)" en el Resumen. Sin SQL nuevo. APP_VERSION '2026-11-30 compite en vivo'.
- (2026-11-30, ajuste) COMPITE: aviso si falta ejecutar sql/compite_auto.sql (indicadores sin cálculo automático) y aviso con el error si el cálculo en vivo falla. APP_VERSION '2026-11-30 compite aviso sql'.
- (2026-11-30, ajuste) COMPITE · pestaña PROGRAMAS (detalle): elegir Mantención o Reparación y el MES → tarjetas de los programas vigentes en ese mes (inicio–término toca el mes) con % realizados ÷ programados, realizados / pendientes / atrasados y barra; arriba el promedio (lo mismo que usa el indicador automático). Clic en un programa → tabla de sus equipos (AFI, tipo, fecha programada, estado, fecha realizada). Sin camionetas. Botón Actualizar trae los programas al momento. APP_VERSION '2026-11-30 compite programas'.
- (2026-11-30, ajuste) COMPITE · DISPONIBILIDAD EN 2 INDICADORES (sql/compite_disponibilidad.sql, después de compite_auto.sql): (1) "Disponibilidad operacional de flota" = técnicamente operativos y en condiciones de trabajar (Operativo/trabajando + Disponible + En traslado) ÷ total de equipos activos (sin Venta), meta inicial ≥ 85% (editable); (2) "Disponibilidad comercial (Ready to Rent)" (antes Disponibilidad de flota) = Disponibles para arriendo ÷ total de equipos activos: los equipos TRABAJANDO no cuentan como disponibles. Ambos sin camionetas, en vivo y congelados cada viernes. compite_auto.sql también actualizado (instalación nueva). Aviso en pantalla si falta el SQL. APP_VERSION '2026-11-30 compite disponibilidad'.
- (2026-11-30, ajuste) COMPITE · Disponibilidad comercial (Ready to Rent) = Disponibles ÷ equipos activos que NO están trabajando: del total se sacan los equipos trabajando (Operativo), los a la venta y las camionetas. sql/compite_disponibilidad.sql y compite_auto.sql actualizados (volver a ejecutar compite_disponibilidad.sql). APP_VERSION '2026-11-30 compite ready to rent'.

## 2026-11-30 · SIGEMA: chasis, motor, año y AFI en los equipos de la web + "Equipos restantes de SIGEMA"
- sql/sigema_inventario.sql (planilla "Maquinaria - FastRental Chile 12.xlsx", 440 filas): agrega a BD_INVENTARIO las columnas chasis, n_motor y afi_sigema y SOLO completa eso en los equipos que ya existen: N° de chasis, N° de motor, año (solo si el equipo no tenía) y AFI de SIGEMA (en camiones/vehículos, que en la web están por patente). No cambia AFI, tipo, marca, estado, ID, SOAP ni nada más. Valores de relleno de SIGEMA (1, 11, 111, 0, N/a…) se ignoran.
- Cruce: vehículos por PATENTE (sin guion ni dígito verificador: "PHRC14-1" = "PHRC-14"); equipos por el NÚMERO del AFI ("GEN 414" = "414", "TOR 536" = "536", "001" = "1"). Si el número se repite (GEN 510 / MC 510, 605 / 605 P, COTI 103 / 103) gana el de la misma categoría que el tipo de la web; si sigue el empate no se toca. Al final muestra un resumen: actualizados, por patente, restantes, años agregados, años distintos (no se tocan) y cruces con categoría distinta para revisar.
- Los que no coinciden quedan en bd_sigema_restantes → Menú Operaciones → Equipos → "Equipos restantes de SIGEMA" (js/modules/sigema/sigema-restantes.view.js): lista con buscador y categoría, Excel solo Admin general. NO cuentan en el inventario, KPI ni dashboard. Se puede volver a ejecutar (rehace la lista de restantes).
- Perfil del equipo → Datos: nuevos campos Año, N° de chasis, N° de motor y AFI SIGEMA (editables; se guardan solo si se cambian). APP_VERSION '2026-11-30 sigema chasis motor'.

## 2026-11-30 · OT Terreno ya no deja el equipo fuera de servicio + switch de estado en la app de terreno
- OT Terreno (levantamiento): el equipo queda en el estado que tenía (disponible, trabajando, etc.). mecanicos.service.js: OT_TERRENO_FUERA_SERVICIO = false (por si se quiere volver atrás); en SQL frc_levantamiento_fs ya no hace nada. Las OT Terreno abiertas que lo habían dejado fuera de servicio → el equipo vuelve al estado anterior (disp_anterior) y se quita la etiqueta "Equipo fuera de servicio".
- App técnicos · TERRENO · ficha del equipo: tarjeta "Estado del equipo" con switch Trabajando ↔ Fuera de servicio (mecanicos/estado-equipo.view.js). Pide confirmación con nombre y apellido (se recuerda en el celular) y motivo (obligatorio para pasar a fuera de servicio). Solo con internet. Usa frc_tecnico_cambiar_estado (solo permite Operativo / Fuera de Servicio).
- Cada cambio queda en bd_cambios_estado_tecnico (AFI, antes → después, motivo, nombre, cuenta, fecha) → Operaciones → Equipos → "Cambios de estado (técnicos)" (estados/cambios-estado.view.js) con aviso en el menú de los sin revisar, filtro, buscador y "Marcar revisado" / "Marcar todo revisado" (Subadmin/Admin). El historial de estados del equipo (bd_equipos_estado_hist) también lo registra.
- SQL: sql/estado_tecnico.sql. APP_VERSION '2026-11-30 estado tecnico'.
- (2026-11-30, arreglo) La página quedaba en blanco: menu.js importaba cambios-estado.view.js → core/comunes.js → store.js y se formaba un ciclo de imports ("Cannot access 'dbEquipos' before initialization"). Ahora el aviso del menú vive en estados/avisos-estado.js (sin dependencias). Regla: core/menu.js solo debe importar módulos livianos. APP_VERSION '2026-11-30 arreglo carga'.

## 2026-11-30 · FINANZAS: Compras de activos (solo Finanzas y Admin general)
- sql/finanzas_compras.sql: tabla bd_finanzas_compras con las 256 compras de la planilla "Compras AFR 2026 v2.xls" (hojas 2018 a 2026; totales por año = hoja Resumen): fecha, serie/patente, descripción, proveedor, clasificación, forma de pago, empresa leasing, comprador, valor neto, valor bruto, factura, pie, cuotas, $ cuota, detalle de pago y notas sueltas de la planilla. RLS con frc_finanzas_ve(): ve el Admin general, quien tenga permiso puesto en Finanzas o el módulo comprasActivos en su perfil por módulos; enlazar/editar Subadmin de Finanzas; eliminar Admin de Finanzas.
- Menú → Finanzas → "Compras de activos" (js/modules/finanzas/compras.*.js, soloMiembros). NO se muestra en el perfil del equipo.
- Cruce automático con los equipos (en la página, siempre al día): "AFI 734" → AFI; patente = 6 primeros caracteres sin . - ni espacios ("SZPJ.84-8" / "szpj.84" = SZPJ-84); serie = N° de chasis o N° de motor del equipo (cargados con sql/sigema_inventario.sql), exacta o contenida (≥ 8 caracteres); también series escritas en la descripción ("Serie: …", "CHASS: …"). Si calza con varios → "Revisar". Enlace manual por compra (afi_manual) o "No es un equipo" (muebles, notebooks…); "Volver a automático".
- Pestañas: Compras (filtros año / forma de pago / con-sin equipo, KPI neto/bruto/enlazadas/por revisar, detalle completo al hacer clic), Por equipo (cuánto costó cada equipo, fecha y forma de pago) y Resumen (por año y por forma de pago). Excel solo Admin general. APP_VERSION '2026-11-30 finanzas compras'.
- (2026-11-30, ajuste) COMPITE · pestaña VIDA ÚTIL (compite/vida-util.js): todos los equipos menos camionetas con horómetro (aprox. de hoy), año/edad, límite de vida útil (generadores y torres 15.000 h o 5 años · compresores 10.000 h o 5 años · demás equipos 10.000 h o 7 años · camiones sin límite por ahora; manda lo que se cumpla primero), % de vida usada (barra verde/ámbar ≥80%/roja ≥100%), horas y años restantes, costo de mantención 250/500/1000 del módulo Costos de Mantención, mantenciones y costo HASTA EL LÍMITE DE HORAS (cada 250 h; las de 500 y 1000 con su valor) y por VIDA RESTANTE (uso real h/año; si un año no llega a 250 h cuenta 1 mantención anual = servicio de 1000 h, ajustable), valor de compra (Finanzas, solo quien tiene acceso), depreciación lineal según % de vida usada (residual mínimo 10%) y valor estimado de venta; enlace "Usados" a MercadoLibre con tipo/marca/modelo/año. Filtros, orden y KPI.
- (2026-11-30, ajuste) COMPITE · Excel completo con formato FRC: Resumen, Compromisos, Indicadores, Indicadores en vivo (con detalle del cálculo), Programas del mes (mantención y reparación) y Vida útil (con totales; columnas de compra/valor solo con acceso a Finanzas). APP_VERSION '2026-11-30 compite vida util'.

## 2026-12-01 · OT Terreno en el PDF de la pauta + aviso de OT abiertas en el perfil
- PDF de una PAUTA DE MANTENCIÓN hecha desde una OT Terreno (botón "Pauta" de una falla de mantención): primera página = la OT Terreno (OTT-N) con un recuadro "SE REALIZÓ UNA MANTENCIÓN" (falla atendida, tipo de pauta, fecha, report N°, horómetro y cuántas fallas quedan abiertas) y en la tabla de fallas el estado de cada una (MANTENCIÓN / REPARADA / ABIERTA); segunda página = la pauta. Vale también para las ya hechas (el PDF se arma al abrirlo). mecanicos.service.js: paginaOTT; hojas.js: columna ESTADO usa _estado si viene.
- Perfil del equipo: barra ámbar visible arriba (en todas las pestañas) cuando el equipo tiene OT abiertas: OT Terreno con fallas abiertas (cuáles, "x de y fallas abiertas", botón Ver OT Terreno) y OT del módulo pendientes / en proceso (botón Abrir OT). Se puede plegar. Nuevo: inventario/ot-abiertas-equipo.view.js. APP_VERSION '2026-12-01 ott en pdf y perfil'. Sin SQL.
- (2026-12-01, ajuste) MINUTAS: botón "Pantalla completa" junto a Tabla / Dashboard: la minuta ocupa toda la pantalla (sin menú ni lista de minutas; también pone el navegador en pantalla completa si lo permite). Salir con el mismo botón ("Salir") o Esc. minutas.view.js: pantallaMinuta, alternarPantallaMinuta. APP_VERSION '2026-12-01 minuta pantalla completa'.
- (2026-12-01, ajuste) Indicadores (KPI): la tarjeta Disponibilidad se reemplaza por las 2 de COMPITE: Disp. operacional (trabajando + disponibles + traslado ÷ activos sin Venta) y Disp. comercial / Ready to Rent (disponibles ÷ activos sin Venta ni trabajando), con los números (ej. 52 de 89). Respetan filtros de tipo y empresa; también en el Excel KPI. Tarjetas en 3 columnas. COMPITE: bajo cada % (último dato congelado y en vivo) se muestran los números del cálculo (ej. 52 / 89 equipos · 24 / 34 equipos · 3 programas). APP_VERSION '2026-12-01 disponibilidad kpi'.
- (2026-12-01, ajuste) Dashboard · Alertas de mantenimiento separadas por LOCACIÓN (Áreas: empresa › área › sector › locación; si el equipo no tiene locación, su ubicación escrita o "Sin ubicación"): chips para filtrar una locación, cada grupo plegable con cuántas están pasadas (rojo) y próximas (ámbar); primero los lugares con más pasadas. dashboard.view.js: alertasPorLocacion. APP_VERSION '2026-12-01 alertas por locacion'.
- (2026-12-01, ajuste) Dashboard · alertas por locación: arriba Codelco y demás clientes; abajo, bajo el título "FRC y sin ubicación", los lugares de FRC (empresa Fast Rental / FRC, taller, naves) y los equipos sin ubicación. APP_VERSION '2026-12-01 alertas clientes arriba'.
- (2026-12-01, ajuste) Dashboard · alertas por locación: los grupos parten CERRADOS (solo título y conteo pasadas/próximas); se abren con un clic. APP_VERSION '2026-12-01 alertas plegadas'.

## 2026-12-02 · COMPITE: congelación cada MARTES 18:15 (hora de Chile)
- sql/compite_martes.sql: reemplaza la tarea pg_cron de los viernes por 'compite_martes' ('15 21,22 * * 2' en UTC) que llama a frc_compite_congelar_programado(): solo congela la ejecución que cae a las 18:xx en Santiago, así son las 18:15 todo el año (verano UTC-3 / invierno UTC-4). Actualiza el texto 'Cómo se calcula' de los indicadores. compite_auto.sql y compite_disponibilidad.sql quedaron con lo mismo. Pantalla y Excel dicen 'se congela cada martes 18:15'. APP_VERSION '2026-12-02 compite martes'.
- (2026-12-02, ajuste) PDF de pauta hecha desde una OT Terreno: después de la página de la OT van también las FOTOS de sus fallas (OTT-N · Falla n · foto k) y luego la pauta. En las fotos del PDF de una OT Terreno el título ahora dice OTT-N (antes "report N°" con el número interno del registro en la app, que no es el N° de la OT); en los demás reports dice "registro N°". APP_VERSION '2026-12-02 fotos ott en pdf'.

## 2026-12-02 · FALLAS: acciones predictivas, inspección a la medida y próxima falla estimada
- Recomendaciones: cada tarjeta tiene 3 botones: VER EQUIPO (abre el perfil), CREAR OT PREDICTIVA (abre el módulo OT con tipo PREDICTIVA, folio sugerido y las actividades ya llenas con los puntos a revisar) y ENVIAR A LA APP (inspección predictiva para el técnico; si ya hay una pendiente dice "Enviada a la app ✓"). Muestra también la próxima falla estimada del equipo.
- Inspección predictiva a la medida (fallas/predictivo.js): los puntos se arman con el historial del equipo (piezas que más fallan con su motivo, sistemas, reparaciones que no duraron, mantención vencida, fugas, cableado, prueba con carga); se pueden editar, quitar y agregar, más una nota. Se guarda en bd_predictivo (sql/predictivo.sql).
- App técnicos (mecanicos/predictivo-equipo.view.js): en la ficha del equipo aparece "Inspección predictiva pendiente"; cada punto se marca Bien / Regular / Malo con observación y foto; lo MALO queda como FALLA ABIERTA del equipo (bd_taller_problemas, inspeccion_id PRED-n, tipo PREDICTIVA) y la inspección queda REALIZADA con sus resultados.
- Nueva sección PRÓXIMA FALLA ESTIMADA (atajo en la barra): según el tiempo medio entre fallas (días y, si hay horómetro, horas) y lo que lleva desde la última falla; semáforo: ≥75% próxima (ámbar), ≥100% ya debería haber fallado (rojo). Solo equipos con 3 o más fallas. APP_VERSION '2026-12-02 predictivo'. Requiere sql/predictivo.sql.

## 2026-12-02 · OPERACIONES: CALCULADOR DE RUTA de mecánicos
- Nuevo módulo Operaciones → Gestión → "Calculador de ruta" (modules/rutas/rutas.view.js): punto de partida Fast Rental (link de Google Maps o coordenadas, se guarda en el navegador), lugares a visitar en orden (cualquier área / sector / locación de Áreas y Locaciones), actividades por lugar con el tiempo promedio del Historial (igual que KPI "Tiempo promedio por actividad"; por tipo de equipo si se elige un AFI con 2+ registros; editable, con cantidad) y regreso.
- Km por camino con OpenStreetMap (OSRM); si no hay camino, línea recta × factor (1,35, ajustable); km de cada tramo corregibles. Tiempo de viaje = km ÷ velocidad (deslizador 15–110 km/h) + comparación a 30–90 km/h. Supuestos: hora de salida, técnicos de la cuadrilla (divide el trabajo), tiempo fijo por parada (acceso/charla), colación. Itinerario con horas, total, aviso si pasa de 12 h y botón "Ver ruta en Google Maps".
- Pestaña "Referenciar lugares": se referencia por SECTOR (3er nivel, ej. COLÓN); las locaciones sin coordenadas usan las de su sector (luego área / empresa). Propone coordenadas con una lista conocida (Colón, Sewell, Caletones, Coya, Machalí, Rancagua) o búsqueda en OpenStreetMap; se revisa con Google Maps y se guarda en bd_locaciones (lat / lng / maps_url, sql/areas_georef.sql). APP_VERSION '2026-12-02 calculador de ruta'. Sin SQL nuevo.

## 2026-12-02 · RUTAS DE MECÁNICOS: mapa con simulación, Registrar ruta y Rutas del día
- El módulo pasa a llamarse "Rutas de mecánicos" (modules/rutas): rutas.core.js (cálculo), rutas-mapa.view.js (mapa), rutas-editor.view.js (armar ruta), combo.view.js (lista desplegable con búsqueda escrita), rutas.view.js (pestañas).
- Pestañas: SIMULADOR (prueba, no guarda) · REGISTRAR RUTA · RUTAS DEL DÍA · REFERENCIAR.
- Armar ruta: agregar por EQUIPO (AFI → va a su locación de Áreas; si ya está ese lugar suma la actividad) o por LUGAR; actividades, equipos, lugares y camionetas con lista desplegable donde también se puede escribir para filtrar (flechas + Enter).
- Mapa (Leaflet, se carga solo): capas Calles / Satélite / Relieve, trazado por camino (OSRM), paradas numeradas con hora y actividades, base FRC. Reproducción: play / pausa / barra de tiempo / velocidad 1–40 min por segundo / seguir camioneta; camioneta animada vista desde arriba que gira con el rumbo y deja la estela del recorrido; panel con la camioneta de lado (ruedas girando en viaje), estado EN VIAJE / TRABAJANDO / EN BASE, avance y hora de regreso. Varias camionetas a la vez con su color y el mismo reloj.
- REGISTRAR RUTA: se elige el día, luego las camionetas que salen (lista de vehículos, primero las CAMIONETA) y para cada una conductor, técnicos, salida, supuestos y su ruta; "Guardar rutas del día" → bd_rutas (una fila por camioneta y día). Desde el simulador: "Usar esta ruta en Registrar ruta".
- RUTAS DEL DÍA: totales (camionetas, lugares, km, horas en terreno), mapa de todas con simulación del día, tabla con estado PLANIFICADA / REALIZADA / ANULADA, botón Informe / PDF (formato FRC con logo, itinerario por camioneta). APP_VERSION '2026-12-02 rutas mapa y registro'. Requiere sql/rutas.sql.
- (2026-12-02, ajuste) Rutas: cada EQUIPO agregado es su propia parada (antes se juntaba con otro equipo del mismo lugar): su movimiento (aunque sea "Traslado dentro de…", 0 km) y su tiempo se suman a la ruta a medida que se agregan; la parada muestra el AFI, el itinerario y el mapa dicen "lugar · AFI n", y los números de paradas en el mismo punto del mapa quedan uno al lado del otro. APP_VERSION '2026-12-02 rutas cada equipo una parada'.
- (2026-12-02, ajuste) Programa de Reparación (taller): la OT que se genera ya no completa HRS ACTUAL con el horómetro del sistema; queda en blanco para que el técnico la escriba a mano. taller.service.js. APP_VERSION '2026-12-02 ot taller sin hrs actual'.
- (2026-12-02, ajuste) OT del Programa de Reparación: al imprimir / exportar, HRS ACTUAL sale SIEMPRE en blanco (también en las OT ya creadas que tenían el horómetro guardado), para escribirla a mano. ot.service.js textoCelda. APP_VERSION '2026-12-02 ot taller hrs a mano'.
- (2026-12-02, ajuste) Imprimir OT (formato) — la que se entrega al mecánico — deja HRS ACTUAL en blanco en TODAS las OT (módulo OT y taller), sin importar si están enlazadas a un programa. La OT respondida sigue mostrando el horómetro. ot.service.js otParaImprimir. APP_VERSION '2026-12-02 ot formato sin hrs'.
- (2026-12-02, corrección) HRS ACTUAL en blanco SOLO en OT de REPARACIÓN (enlazadas al Taller / Programa de Reparación o con reportes de un programa de reparación), al imprimir formato, respondida y Excel. Las demás OT (terreno, mantención) vuelven a mostrar el horómetro. ot.service.js esOTReparacion. APP_VERSION '2026-12-02 ot reparacion sin hrs'.

## 2026-12-02 · FILTROS y PERFIL (Filtros y ficha): cantidad, 250 / 500 / 1000 con totales y aceites compatibles
- Filtros → Referencia cruzada por equipo: nueva columna CANT. (unidades de cada tipo) y columnas 250 / 500 / 1000 hrs con ✓ y cantidad cuando ese tipo de filtro va en esa mantención (misma configuración del módulo Costos de Mantención). Fila final TOTAL POR MANTENCIÓN: costo (mejor precio × cantidad + adicional) y N° de filtros de cada mantención.
- Debajo de cada modelo: ACEITES COMPATIBLES (filtros/filtros-mant.js): aceites registrados en el Historial para equipos de ese modelo, veces usado, litros promedio en mantenciones de 250 / 500 / 1000, total y último uso.
- Perfil del equipo → Filtros y ficha: las mismas columnas 250 / 500 / 1000, fila de total por mantención y el cuadro de aceites compatibles. APP_VERSION '2026-12-02 filtros por mantencion y aceites'. Sin SQL.

## 2026-12-03 · FILTROS: cantidad, ✓ por mantención y proveedor editables + ACEITES con precio y total de la mantención
- Filtros → Referencia cruzada por equipo (quien puede editar): la CANT. se cambia ahí mismo (aplica a todos los códigos equivalentes del tipo); los ✓ de 250 / 500 / 1000 se ponen o quitan con un clic (bd_filtros.mant, por modelo + tipo; si no se ha tocado sigue la configuración de Costos de Mantención); "Precio real": se elige el proveedor / código con el que se calcula (bd_filtros.elegido; por defecto el más barato). Requiere sql/filtros_mant.sql.
- ACEITES DEL EQUIPO (filtros/aceites-modelo.js): por modelo, cada aceite con litros, precio por litro (global por aceite) y ✓ en 250 / 500 / 1000; si no hay nada guardado se propone con el Historial ("sugerido"). Agregar / quitar aceites. Totales: aceites por mantención (litros y $) y TOTAL MANTENCIÓN = filtros + aceites (+ adicional). Requiere sql/aceites_modelo.sql (bd_aceites_modelo, bd_aceites_precios).
- Costos de Mantención y Perfil del equipo usan lo mismo: filtros con ✓, proveedor elegido y aceites con precio. APP_VERSION '2026-12-03 filtros y aceites editables'.
- (2026-12-03, ajuste) Filtros → Referencia cruzada: botón EXPORTAR PDF por modelo (A4 horizontal, formato FRC): solo los filtros y aceites con ✓, cantidad, código y proveedor usado, precio, ✓ por mantención, totales de filtros, aceites y TOTAL MANTENCIÓN. Aceites: el precio puede ser por LITRO, TINETA (20 L) o TAMBOR (208 L), con litros por envase editables; costo = litros × (precio del envase ÷ litros del envase) y en el PDF cuántos envases pedir. Requiere la última parte de sql/aceites_modelo.sql (formato, capacidad). APP_VERSION '2026-12-03 filtros pdf tineta tambor'.
- (2026-12-03, ajuste) Filtros → botón DESCARGAR PDF: ya no abre la ventana de impresión; genera y descarga el archivo PDF (A4 horizontal) directamente (html2canvas + jsPDF). APP_VERSION '2026-12-03 filtros descargar pdf'.
- (2026-12-03, ajuste) Filtros → Referencia cruzada: botón '+ Agregar filtro' en cada modelo (quien puede editar): abre el formulario de código ya enlazado a ese modelo (marca + modelo); se completa código, marca, tipo, precio por proveedor y cantidad. APP_VERSION '2026-12-03 filtros agregar al modelo'.
- (2026-12-03, ajuste) PDF de filtros y aceites: hoja centrada (ancho fijo), títulos y columnas centradas, logo sin deformar, filas y ✓ alineados. APP_VERSION '2026-12-03 pdf filtros centrado'.
- (2026-12-03, ajuste) Filtros → Agregar filtro con un código que YA EXISTE: en vez de bloquear, pregunta y lo agrega igual a los equipos de la lista (mantiene sus equipos y precios actuales y suma los precios escritos). filtros.service.js guardarCodigo. APP_VERSION '2026-12-03 filtro existente a otro equipo'.
- (2026-12-03, ajuste) PDF de filtros y aceites: siempre en UNA página; se ajusta al tamaño y se centra; si el modelo tiene muchos ítems sale en A4 vertical, si no en horizontal. APP_VERSION '2026-12-03 pdf filtros una pagina'.

## 2026-12-03 · Nueva área OFICINA TÉCNICA · módulo CONTRATOS
- Área nueva del menú "Oficina Técnica" (clave oficinaTecnica) con el módulo CONTRATOS (modules/oficina/contratos.view.js). Solo la ven los usuarios con el área Oficina Técnica asignada (Config & Usuarios) y el Admin general (soloMiembros).
- Contrato = cada ÁREA de un cliente en Áreas y Locaciones (ej. CODELCO › ÁREA ALTA); no se cuentan las de Fast Rental / taller. Equipos del contrato = los que hoy están en alguna locación de esa área.
- Cuadros por contrato: equipos, trabajos del año, gráfico por mes y total del año. Al abrir: tabla equipo × mes (Ene–Dic) con el valor de lo realizado, total por equipo y por mes, y el detalle del mes elegido (fecha, AFI, trabajo, detalle, OC, de dónde sale el valor).
- Valor de cada registro del Historial: si tiene OC → valor de la OC; si no tiene OC y es mantención 250 / 500 / 1000 → valor ESTIMADO (filtros + aceites del modelo de Costos de Mantención); reparación sin OC → $0 marcada "SIN OC". APP_VERSION '2026-12-03 oficina tecnica contratos'. Sin SQL.
- (2026-12-03, ajuste) CONTRATO EN LA MANTENCIÓN: el formulario de mantención (Historial) tiene el campo CONTRATO (lista: contratos creados a mano + áreas de clientes); se propone solo con la ubicación actual del equipo y se puede cambiar (ej. SPOT). Queda guardado en BD_HISTORIAL.contrato, así lo hecho queda en el contrato donde se hizo aunque el equipo cambie de lugar.
- Oficina Técnica → Contratos: agrupa por el contrato de cada mantención (si no tiene, por la ubicación actual del equipo, marcado "por ubicación actual"); botón NUEVO CONTRATO (bd_contratos, ej. SPOT) y quitar de la lista; "Solo mantenciones" (por defecto) o todo lo realizado; botón PDF DEL MES (core/pdf-html.js). Requiere sql/contratos.sql. APP_VERSION '2026-12-03 contrato en mantencion'.

## 2026-12-07 · Firmas más grandes y nítidas al imprimir
- core/firma-pad.js: la firma se guarda RECORTADA al trazo (sin el margen en blanco), hasta 900x300 y con trazo un poco más grueso → llena el espacio de firma de cada documento.
- core/firma-trim.js: recorta también las firmas YA GUARDADAS al momento de imprimir (y las agranda con suavizado si eran chicas).
- Reports / intervenciones / OT Terreno / pautas (hojas.js, pautas.js): espacios de firma más grandes y PDF a mayor resolución (scale 3); OT (imprimir formato y respondida) y check list del chofer con las firmas recortadas y ajustadas al recuadro. APP_VERSION '2026-12-07 firmas grandes y nitidas'. Sin SQL.
- (2026-12-07, ajuste) Firmas en PDF: centradas (html2canvas no respetaba object-fit → ahora la imagen se centra con margin auto y mantiene proporción) y más grandes. PAUTA: mecánicos y supervisor LADO A LADO al final de la hoja (tabla de mecánicos con columna de firma de 190 px y filas de 50 px; recuadro del supervisor con firma de hasta 110 px de alto) → más espacio para firmas sin alargar la hoja. Reports/intervenciones: firmas de responsable y supervisor de hasta 80 px. APP_VERSION '2026-12-07 firmas centradas pauta'.

## 2026-12-07 · ENTRADAS Y SALIDAS DE EQUIPOS (módulo nuevo + app técnicos + dashboard)
- Operaciones → Equipos → "Entradas y salidas" (modules/entradas): historial de todas las entradas / salidas con filtros (tipo, estado, fechas, búsqueda), KPIs del mes, detalle con galería de fotos y PDF por registro (formato FRC, A4 vertical, fotos con título). "Registrar entrada / salida" también desde la web. Admin general puede eliminar.
- App técnicos (taller y terreno): en la ficha del equipo, botón "Entrada / salida de equipo": ENTRADA o SALIDA, fecha y hora, estado DISPONIBLE / FUERA DE SERVICIO, de dónde viene / a dónde va, horómetro, 4 FOTOS OBLIGATORIAS (frontal, trasera, lateral izquierdo, lateral derecho) + hasta 8 fotos extra con "+" y título propio, observación y quién registra. Las fotos se suben comprimidas al momento (necesita señal).
- Dashboard: recuadros "Últimos ingresos" y "Últimas salidas" (5 de cada uno, con foto, AFI, lugar, fecha y estado) → "Ver todo" abre el módulo.
- core/pdf-html.js: opción A4 vertical. Requiere sql/entradas_salidas.sql. APP_VERSION '2026-12-07 entradas y salidas'.

## 2026-12-07 · TIPO DE OT EDITABLE EN TALLER
- Taller → OT unida: el tipo (CORRECTIVA / PREVENTIVA / PREDICTIVA) junto al N° de OT ahora es una lista para cambiarlo (editores, no en tótem). Se guarda al elegir (bd_ot.tipo_mantencion). APP_VERSION '2026-12-07 tipo OT editable'.

## 2026-12-07 · APP TÉCNICOS: ENTRADA / SALIDA EN EL MENÚ PRINCIPAL
- Taller y terreno: tarjeta "Entrada / salida" en el menú de inicio; ahí se elige el equipo (AFI) y se completa el registro. Se quita el botón de la ficha del equipo. APP_VERSION '2026-12-07 entrada salida en menu app'.

## 2026-12-07 · APP TÉCNICOS: EQUIPO EXTERNO + MINIATURAS EN ENTRADAS/SALIDAS
- Equipos → botón "Equipo externo": pide AFI, descripción, empresa y horómetro y abre su ficha (OT Terreno, inspección, estandarización, eléctrica, mantención si hay pauta para la descripción). En la base queda con AFI "OTROS" (conjunto de equipos externos) y el nombre propio en "equipo": "DESCRIPCIÓN · AFI X · EMPRESA". En taller no exige nave. Sin actualizar horómetro, estado ni predictivo.
- Entradas/salidas: cada foto se sube a 1280 px + miniatura 320 px (fotos[].mini); tabla, dashboard y galería usan la miniatura, el PDF y la foto grande la original. APP_VERSION '2026-12-07 equipo externo + miniaturas'.

## 2026-12-07 · DASHBOARD PRIMERO
- Inicio: primero el Dashboard de Control (KPIs y gráficos), luego Últimos ingresos / salidas y al final las Alertas de mantenimiento. APP_VERSION '2026-12-07 dashboard arriba'.

## 2026-12-07 · OT TERRENO: REABRIR FALLA / BORRAR REPORT DE REPARACIÓN
- OT → OT Terreno (detalle): una falla REPARADA cuyo report ya no existe muestra "sin report". Admin: botón "Reabrir" (vuelve a PENDIENTE) y papelera por report de reparación (lo borra y la falla vuelve a quedar abierta). Al borrar un report de reparación desde el panel también se reabre su falla. La falla también encuentra su report por reparado_int_id.
- Requiere sql/falla_reabrir.sql (función frc_falla_reabrir). APP_VERSION '2026-12-07 reabrir falla OT terreno'.

## 2026-12-07 · EXCEL PROGRAMA DE REPARACIÓN: EQUIPOS NO PROGRAMADOS
- Hoja Inicio del Excel del programa de reparación: KPI "No programados" y tabla "EQUIPOS NO PROGRAMADOS" (equipos del taller sin programa que estuvieron en nave en la vigencia: primero los reparados, luego los en curso, con nave, estado, ingreso, salida y % avance). APP_VERSION '2026-12-07 excel programa no programados'.

## 2026-12-07 · APP TALLER: SIN TEXTOS DE "OT TERRENO"
- Equipo en nave (taller): la tarjeta de fallas se llama "Fallas y hallazgos del equipo"; "Hallazgos abiertos" (antes "Otras fallas abiertas"); carpetas "Levantamiento N°". Terreno sigue igual (OT Terreno). APP_VERSION '2026-12-07 taller sin textos OT terreno'.

## 2026-12-07 · APP TÉCNICOS: OT ABIERTAS DEL EQUIPO AL REGISTRAR
- Pauta de mantención, intervención mecánica / eléctrica (no OT Terreno ni inspección visual): en el último paso aparecen las OT abiertas del AFI (RPC frc_ot_abiertas_afi) con ✓; las marcadas se cierran al enviar (frc_ot_cerrar_app) y su N° queda en ots_cerradas → N° OT del Historial.
- Requiere sql/ot_abiertas_app.sql. APP_VERSION '2026-12-07 OT abiertas en app'.

## 2026-12-07 · OT CERRADA OCULTA SUS HALLAZGOS · ✓ DEL PROGRAMA = REPARADO EN TALLER
- Cerrar una OT (listado de OT, programa o app): sus hallazgos/fallas "En OT" pasan a OT_CERRADA y no se ven en la app (fallas y hallazgos), ni en Hallazgos del taller, ni cuentan como abiertas. Al reabrir la OT vuelven a "En OT". Las OT ya cerradas se ajustan con el SQL.
- Programa de reparación: el ✓ (REPARADO) del Admin deja la reparación del taller LISTA de inmediato (sale de la nave, equipo Disponible, OT cerradas).
- Requiere sql/ot_cerrada_hallazgos.sql. APP_VERSION '2026-12-07 OT cerrada oculta hallazgos'.

## 2026-12-09 · % PROGRAMA DE REPARACIÓN UNIFICADO (TALLER = PROGRAMA = COMPITE)
- Regla única: reparado = ✓ del programa (el SQL pone el ✓ a los que ya salieron LISTOS del taller y COMPITE también cuenta el LISTO). Reparación cuenta todos los equipos del programa, camionetas incluidas; Mantención sigue sin camionetas. COMPITE promedia si hay varios programas vigentes.
- Requiere sql/compite_reparacion.sql. APP_VERSION '2026-12-09 % reparación unificado'.

## 2026-12-09 · PEDIDA DE REPUESTOS: NAVES vs TERRENO
- Repuestos y compras → Pedida de repuestos: pestañas Naves · Programa de reparación (hallazgos de equipos del taller, con reparacion_id) / Terreno (fallas de OT Terreno + pedidos desde la app, CRTG) / Todos, con cuántos abiertos tiene cada una; los contadores y la tabla son del ámbito elegido. APP_VERSION '2026-12-09 pedida naves vs terreno'.

## 2026-12-09 · PEDIDA DE REPUESTOS: AGRUPADA POR REPORT + VENTANA DEL REPORT
- Los repuestos del mismo report de OT Terreno (o de la misma reparación del taller) van juntos bajo una fila de título (Report N°, AFI, equipo, cantidad) con borde de color. "Ver report" (o clic en la etiqueta TERRENO) abre una ventana con todos los repuestos de ese report y la hoja completa del report (botón PDF). APP_VERSION '2026-12-09 pedida agrupada por report'.

## 2026-12-09 · PEDIDA DE REPUESTOS: N° DE PEDIDO + OC CON MONTO
- Cada grupo tiene N° de PEDIDO que viene de la OT: OTT-<folio> (terreno), OT-<folio> (naves, hallazgos en OT), TALLER-<reparación> (sin OT aún), PED-<id> (pedido suelto de la app).
- "Subir OC" por pedido (no por repuesto): documento PDF/foto + N° OC, proveedor (lista de proveedores usados), monto, fecha. Se lee el documento (texto del PDF; OCR si es escaneado) y sugiere N° OC, proveedor y total. Queda en bd_oc (módulo OC) con el AFI y pedido_ref; si la OC ya existía se enlaza. Opción: marcar los repuestos pendientes como "Pedido". El grupo muestra sus OC y el total comprado.
- Requiere sql/pedido_oc.sql. APP_VERSION '2026-12-09 pedida con OC'.

## 2026-12-09 · PEDIDA DE REPUESTOS: COTIZACIÓN y OC APARTE (5 ARCHIVOS CADA UNA)
- Por pedido: botones "Cotización" y "OC". Cada documento admite hasta 5 archivos (PDF o fotos). Cotizaciones en bd_pedidos_docs (proveedor, monto cotizado, N°); OC en bd_oc (módulo OC) con archivos jsonb. Chips COT / OC en el título del grupo abren sus archivos. El total del pedido suma solo las OC. Requiere sql/pedido_oc.sql (actualizado). APP_VERSION '2026-12-09 pedida cotizacion y OC'.

## 2026-12-09 · PEDIDA DE REPUESTOS: ÍTEMS CON PRECIO EN COTIZACIÓN / OC
- La ventana de Cotización / OC lista los repuestos del pedido como ítems (✓ = se cotizó / compró a este proveedor) con cantidad y monto. Al subir el documento se leen sus líneas (descripción, cantidad, precio unitario, total): el precio va al repuesto que coincide; las líneas que no coinciden se agregan como ítems nuevos; los repuestos que no trae quedan sin ✓. El monto del documento = suma de ítems (o el total leído; editable). Se guardan en items (bd_pedidos_docs / bd_oc). En OC solo los ítems marcados pasan a "Pedido". Requiere sql/pedido_oc.sql (actualizado). APP_VERSION '2026-12-09 pedida items con precio'.

## 2026-12-09 · PEDIDA: TOTAL = ÍTEMS CON ✓ · PRECIO POR NOMBRE DEL REPUESTO
- El monto de la cotización / OC es solo la suma de los ítems con ✓ (ya no se escribe a mano ni se toma el total del documento). Al leer el documento, cada repuesto del pedido se busca por su nombre en todo el texto (ej. "Parada de emergencia" → "PE-22 PARADA DE EMERGENCIA 22MM ROJA … $18.990") y se pone su monto, aunque la tabla del documento venga en otro formato. APP_VERSION '2026-12-09 pedida total con ticket'.

## 2026-12-09 · PEDIDA: DOCUMENTO A LA VISTA AL SUBIR COTIZACIÓN / OC
- Al agregar archivos, la ventana se abre en dos columnas: a la izquierda el documento (PDF o foto) con pestañas por archivo y botón Abrir; a la derecha los ítems y datos. APP_VERSION '2026-12-09 pedida documento a la vista'.

## 2026-12-09 · PEDIDA: NO LEER CÓDIGOS COMO MONTO
- core/ocr-documentos.js montosDe(): monto = con $ o con puntos de miles (18.990); un número sin formato solo si la línea no trae otro monto, va DESPUÉS de la descripción y no está pegado a letras/guiones (P550160, PE-2200, 80AH). Los ítems leídos y la búsqueda por nombre usan esta regla. APP_VERSION '2026-12-09 pedida montos sin codigos'.

## 2026-12-09 · PEDIDA: ✓ SEGÚN EL DOCUMENTO Y MEJOR LECTURA DE PDF
- Al leer el documento: se desmarcan SOLO los repuestos que el documento no nombra; los que aparecen quedan con ✓ y con su precio (si no se encontró el precio: aviso "está en el documento · escribe el precio"). Si no se pudo sacar texto, no se cambia nada. Lectura de PDF: filas con tolerancia de altura y ordenadas de izquierda a derecha; el precio se busca hasta 2 líneas más abajo. "Ver el texto que se leyó del documento" en la ventana. APP_VERSION '2026-12-09 pedida marca segun documento'.

## 2026-12-09 · COMPRAS DE LA OT + RESUMEN PDF ADJUNTO
- modules/repuestos/compras-ot.js + <compras-ot>: en la OT de taller (editor) y en cada OT Terreno (detalle) se ven EN VIVO sus OC, cotizaciones y repuestos (pedidos OT-n / TALLER-<rep> / OTT-n), con total y links.
- "Resumen PDF" (en la OT y en Pedida de repuestos): A4 formato FRC con repuestos pedidos, OC con sus ítems, lo AÑADIDO que no estaba en el pedido, cotizaciones y total; los nombres de los documentos son links que se abren desde el PDF. Se sube y queda ADJUNTO a la OT (adjuntos, tipo RESUMEN_COMPRAS), reemplazando el anterior; en OT Terreno sale al final del PDF del report.
- Al CERRAR una OT de taller con OC se genera solo su resumen. Al guardar una OC en el pedido OT-n / OTT-n se agrega su N° al N° OC de los registros del Historial de esa OT (costos / Contratos).
- Requiere sql/compras_ot.sql. APP_VERSION '2026-12-09 compras de la OT'.

## 2026-12-09 · RESUMEN DE COMPRAS: TEXTO CENTRADO
- PDF Resumen de compras: celdas con texto centrado verticalmente (html2canvas lo dibujaba abajo). APP_VERSION '2026-12-09 resumen compras centrado'.

## 2026-12-09 · RESUMEN DE COMPRAS: PDF DIRECTO (SIN PÁGINA NEGRA)
- compras-ot.js pdfResumen(): el PDF se arma con jsPDF (texto real y links nativos), ya no con html2canvas (que en algunos equipos dejaba la página negra). Tablas con salto de página, logo con su proporción, "Página n de m". APP_VERSION '2026-12-09 resumen compras jsPDF'.

## 2026-12-09 · PEDIDA: EDITAR COTIZACIÓN / OC · CANTIDAD × UNITARIO
- Lápiz en cada chip COT / OC: abre la misma ventana con sus datos, ítems y archivos; al guardar se actualiza (bd_pedidos_docs / bd_oc), sin duplicar.
- Ítems: Cant. × P. unitario = Total del ítem (se calcula solo); el total del documento suma los ítems con ✓. Al leer el documento, si solo se encuentra un monto se toma como total y el unitario = total ÷ cantidad. APP_VERSION '2026-12-09 editar cotizacion OC'.

## 2026-12-09 · PEDIDA: CERRAR PEDIDO
- Botón "Cerrar pedido" (cuando tiene cotización u OC): queda CERRADO (quién y cuándo) y sus cotizaciones y OC ya no se pueden editar, quitar, borrar ni subir otras. Solo el Admin general ve "Reabrir" y puede editarlas. Protegido también en la base (políticas restrictivas en bd_pedidos_docs y bd_oc, también desde el módulo OC). Requiere sql/pedido_cierre.sql. APP_VERSION '2026-12-09 cerrar pedido'.

## 2026-12-09 · PEDIDA: COTIZACIONES / OC / CERRAR SOLO ADMIN O SUBADMIN DE OPERACIONES
- Subir, editar, quitar, borrar cotizaciones y OC de un pedido y cerrarlo: solo Admin o Subadmin del área Operaciones (y Admin general); el resto solo ve. Reabrir: Admin general. Protegido también en la base (sql/pedido_cierre.sql actualizado). APP_VERSION '2026-12-09 pedida solo operaciones'.

## 2026-12-09 · ESTANDARIZACIÓN MANUAL DESDE LA WEB
- Perfil del equipo → Estandarización: botón "Estandarizar manual" ("Check list manual" en vehículos) para usuarios con edición. Abre el mismo check list de la app a pantalla completa; la firma es opcional y el registro queda marcado "[Ingreso manual web · usuario]" en observaciones. APP_VERSION '2026-12-09 estandarizar manual web'.

## 2026-12-09 · COMPITE REPARACIÓN = RESUMEN DEL TALLER
- COMPITE (indicador de reparación) mide solo el programa de reparación vigente PRINCIPAL (el de más equipos), ya no el promedio de todos los vigentes. El Taller abre por defecto ese mismo programa → ambos muestran el mismo %. Texto del indicador actualizado. Requiere correr de nuevo sql/compite_reparacion.sql. APP_VERSION '2026-12-09 compite = taller'.

## 2026-12-10 · VIDA ÚTIL: DECISIÓN AUTOMÁTICA DE VENTA
- Tabla de vida útil (COMPITE): columna "Decisión venta" según la vida usada (mayor entre horas y años): 0–30 % Mantener (verde) · 30–60 % Vigilar (amarillo) · 60–90 % Aún puede un poco más (naranjo) · 90 % o más Vender (rojo). Leyenda arriba de la tabla. vida-util.js decisionVenta(). APP_VERSION '2026-12-10 decision venta'.

## 2026-12-10 · VIDA ÚTIL: LÍMITES POR TIPO + TOTAL DE MANTENCIONES DE TODA LA VIDA
- Botón "Límites por tipo de equipo": ventana con cada tipo de equipo de la flota (cantidad, límite por defecto) para cambiar horas y años (vacío = sin límite; ↺ vuelve al de defecto). Se guarda en bd_vida_limites (Admin general / Admin de Operaciones) y recalcula vida usada, decisión de venta y costos.
- Columna "Total mant. vida útil" + tarjeta de total: switch Horómetro / Año. Horómetro: de 0 al límite, una mantención cada 250 h (250→250 · 500→500 · 750→250 · 1000→1000 …) con el costo del modelo. Año: años de vida × 1 mantención al año del tipo de "Mantención anual" (por defecto 1000).
- Requiere sql/vida_limites.sql. APP_VERSION '2026-12-10 limites vida y total mant'.

## 2026-12-10 · VIDA ÚTIL: CÁLCULO POR EQUIPO (HORAS / AÑO) + TABLA A TODO EL ANCHO
- El switch Horómetro/Año ahora va en cada equipo (columna "Cálculo por"), guardado en bd_vida_modo (sql/vida_modo.sql). Sin elegir = horómetro. Cambian Admin general / Admin de Operaciones.
- La vista Vida útil usa todo el ancho de la pantalla y la tabla se compactó (año+horómetro, vida usada+restan, $ mant. en 3 líneas, Usados bajo el equipo) para no desplazarse a los lados.
- APP_VERSION '2026-12-10 calculo por equipo vida util'.

## 2026-12-10 · VIDA ÚTIL: $ MANT. 250/500/1000 DESDE FILTROS
- La columna "$ mant. (Filtros)" toma los valores del módulo Filtros del modelo (filtros + aceites). Si la marca/modelo del Inventario está escrita distinto ("XP 825"/"XP825", "DAV-75"/"DAV 75", "MOBILAIR M100"/"M100") busca el modelo parecido y muestra cuál usó.
- Botón "Filtros" en cada fila para abrir ese modelo en el módulo Filtros; si no tiene filtros cargados dice "sin filtros cargados · Ir a Filtros" en vez de $0.
- APP_VERSION '2026-12-10 vida util mant desde filtros'.

## 2026-12-10 · FILTROS: EDITAR MARCA / MODELO
- Botón "Editar marca / modelo" en cada modelo (Referencia cruzada): cambia la marca y el modelo de todos sus filtros (bd_filtros) y aceites (bd_aceites_modelo). Sugiere marcas/modelos del Inventario y avisa con qué AFI calza; si el modelo ya existe se juntan (pide confirmar).
- APP_VERSION '2026-12-10 filtros editar marca modelo'.

## 2026-12-10 · COMPITE: CORREGIR SEMANAS CONGELADAS DE REPARACIÓN
- sql/compite_reparacion_corregir.sql: en las semanas ya congeladas que promediaban 2 programas de reparación deja solo el programa principal (más equipos), con los realizados/total guardados ese día, y las deja congeladas. Guarda el valor anterior en detalle.valor_antes. Sin cambios en la web.

## 2026-12-11 · APP: EQUIPOS EXTERNOS SEPARADOS Y REGISTRADOS
- Cada equipo externo (AFI OTROS) ve solo SUS OT Terreno, fallas y últimos registros (se separan por el AFI propio guardado en "equipo": DESCRIPCIÓN · AFI X · EMPRESA). Antes un externo nuevo mostraba lo de otro.
- Equipos → "Equipos externos creados": lista para volver a elegirlos (filtra con la búsqueda, muestra fallas abiertas). Se guardan en bd_equipos_externos (sql/equipos_externos.sql).
- Crear un externo con un AFI que ya existe: avisa que no se puede y ofrece "Ir a ese equipo para hacer la intervención".
- Historial: los registros de externos quedan con su AFI propio en "equipo" y en la tabla del Historial (OTROS) sale la etiqueta "AFI X". El SQL corrige los ya pasados.
- APP_VERSION '2026-12-11 equipos externos separados'.

## 2026-12-11 · HISTORIAL: NO PROGRAMADOS DEL TALLER
- En "Programa (Opcional)", si no existe el programa "REPARACION SIN PROGRAMA", la opción ahora lo crea (carpeta REPARACION, sin fechas para que no cuente como vigente en COMPITE ni en el Taller) y deja el registro en él. Antes la opción salía bloqueada.
- APP_VERSION '2026-12-11 crear programa sin programa'.

## 2026-12-11 · SQL: REGISTROS ANTERIORES DE NO PROGRAMADOS
- sql/historial_sin_programa.sql: crea "REPARACION SIN PROGRAMA" si falta y pasa a ese programa los registros del Historial sin programa de los equipos que están hoy en el taller sin programa, desde su fecha de ingreso. Sin cambios en la web.

## 2026-12-11 · NO PROGRAMADOS DENTRO DEL PROGRAMA DE REPARACIÓN VIGENTE
- Se deshace lo de crear "REPARACION SIN PROGRAMA": en el Historial, un equipo del taller sin programa se deja en el programa de reparación vigente principal (ej. NOVIEMBRE/DICIEMBRE) como "NO PROGRAMADOS", igual que en el Excel del programa.
- PDF de la reparación: un no programado junta los registros dejados en un programa de reparación (o el antiguo SIN PROGRAMA) desde su ingreso.
- sql/historial_sin_programa.sql (reemplazado): pasa los registros anteriores de no programados (sin programa o en SIN PROGRAMA) al programa vigente principal.
- APP_VERSION '2026-12-11 no programados dentro del programa'.

## 2026-12-11 · EXCEL PROGRAMA DE REPARACIÓN: NO PROGRAMADOS CON LINK
- Tabla "EQUIPOS NO PROGRAMADOS" (hoja Inicio): nuevas columnas REPORTES (registros del Historial dejados en el programa) y PDF REPARACIÓN (link "Ver PDF", con o sin OT).
- APP_VERSION '2026-12-11 excel no programados con pdf'.

## 2026-12-11 · NO PROGRAMADOS: REPORTES = INTERVENCIONES ENLAZADAS
- Excel (No programados) columna REPORTES y PDF de la reparación: cuentan/juntan todas las intervenciones del Historial del AFI entre su ingreso y su salida del taller (antes solo las dejadas en el programa).
- APP_VERSION '2026-12-11 reportes no programados'.

## 2026-12-11 · EXCEL REPARACIÓN: NAVES CON PROGRAMADOS Y NO PROGRAMADOS SEPARADOS
- Cada hoja de nave muestra primero los equipos PROGRAMADOS y abajo una franja morada "NO PROGRAMADOS" con los que entraron a esa nave sin estar en el programa (fondo lila, condición NO PROGRAMADO, estado REPARADO/EN TALLER (NO PROG.), link al PDF, N° y texto de reportes del Historial entre ingreso y salida, Gantt lila ○ del ingreso a la salida).
- APP_VERSION '2026-12-11 naves programados y no programados'.

## 2026-12-14 · HISTORIAL: ART Y BLOQUEO DE EQUIPO POR SEPARADO
- Editar/Nueva mantención: botones para subir el ART y el Bloqueo de equipo aparte (Ver/descargar, Cambiar, Quitar).
- Si se sube el PDF completo (hoja + ART + bloqueo) con "Leer el documento", el lector reconoce las páginas de ART y de REGISTRO DE BLOQUEO y las separa en 2 PDF (pdf-lib). El PDF completo queda igual, con todo. En registros ya guardados: botón "Separar ART y bloqueo del PDF ya adjunto".
- Detalle del Historial (ART / Bloqueo): botones "Descargar ART" y "Descargar bloqueo". Columnas link_art y link_bloqueo (sql/historial_art_bloqueo.sql).
- Corrección: al guardar un registro de un equipo NO PROGRAMADO con el programa vigente, ya no se agrega como equipo programado (queda en No programados).
- APP_VERSION '2026-12-14 art y bloqueo separados'.

## 2026-12-14 · BLOQUEO: SE RECONOCE POR SU TÍTULO + SEPARAR A MANO
- Lector: una página con el título "REGISTRO DE BLOQUEO" (o "Bloqueo personal" / "Reglas de oro") es BLOQUEO aunque nombre el ART (antes podía quedar como ART). El resumen "Leído" muestra qué se reconoció en cada página.
- Formulario: "Separar a mano del PDF completo" (ART págs. / Bloqueo págs., ej. 3 o 2-4) por si el lector no reconoce la hoja.
- APP_VERSION '2026-12-14 bloqueo por titulo y a mano'.

## 2026-12-14 · LECTOR: HOJAS ESCANEADAS DE LADO
- Si una página no se reconoce (ej. Registro de Bloqueo horizontal escaneado de lado), el lector la gira 90° y 270° y la vuelve a leer. Al separar el ART / Bloqueo, esa hoja queda derecha en su PDF.
- APP_VERSION '2026-12-14 lee hojas de lado'.

## 2026-12-14 · FILTROS: EXCEL DEL COMPARATIVO
- Botón "Exportar Excel" (Admin general) del comparativo: Excel con logo, centrado y con los filtros aplicados. Hoja Comparativo (proveedores en columnas, más barato en verde, más caro en rojo, mejor proveedor/precio, ahorro $ y %, equipos donde se usa), hoja Resumen proveedores (cotizados, veces más barato/caro, sobrecosto promedio, último precio) y hoja Detalle de precios (código × proveedor con fecha, diferencia vs mejor y posición).
- APP_VERSION '2026-12-14 excel comparativo filtros'.

## 2026-12-14 · FILTROS CRÍTICOS (EQUIPOS 12–24 H/DÍA)
- Filtros → pestaña "Filtros críticos": equipos con uso real de 12 a 24 h/día (elegible 12/16/20) y los filtros de sus modelos: consumo estimado al mes, unidades para las mantenciones de los próximos 7 y 30 días, stock en Bodega (con equivalentes), cobertura en días (rojo/ámbar/verde), mejor proveedor y costo mensual. Lista de esos equipos con su próxima mantención y aviso de los que no tienen filtros cargados. Archivo nuevo js/modules/filtros/filtros-criticos.js.
- APP_VERSION '2026-12-14 filtros criticos'.

## 2026-12-14 · FILTROS CRÍTICOS: EXCEL POR EQUIPO
- Botón "Exportar Excel" (Admin general) en Filtros críticos: hoja Por equipo (franja por equipo con AFI, tipo, marca/modelo, h/día y próxima mantención; debajo sus filtros con código, equivalentes, marca, cantidad, en qué mantención va, consumo/mes, próx. 7 y 30 días, stock, cobertura, proveedor, precio y costo/mes), hoja Resumen por filtro (con totales) y hoja Equipos. Con logo, centrado y colores por cobertura.
- APP_VERSION '2026-12-14 excel filtros criticos'.

## 2026-12-15 · INDICADORES: MTBF Y MTTR POR EQUIPO
- Fallas y confiabilidad: tabla con TODOS los equipos del filtro (AFI, tipo, marca/modelo, fallas total y del período, última falla, MTBF en horas y días, MTTR en horas por correctiva, días en taller), buscador, "solo con fallas" y orden por columna. El Excel de indicadores trae la hoja "MTBF y MTTR por equipo" completa (antes solo los 10 peores).
- APP_VERSION '2026-12-15 mtbf mttr por equipo'.

## 2026-12-15 · PAUTAS DE MANTENCIÓN: ÍTEMS SIN VERBO Y SEPARADOS POR MODO + FORMATOS EN BLANCO
- Las 8 pautas (019 a 026): textos sin el verbo (Cambio, Revisar, Verificar…) y cada ítem con su modo: RR = se revisa o se reemplaza (Revisión/Reemplazo/N/A), R = solo se revisa (Revisión/N/A), T = tareas (Realizado/N/A). En las pautas largas se juntaron los ítems repetidos (ej. nivel + cambio de aceite = Aceite motor).
- App técnicos: cada sección muestra los ítems agrupados por modo y solo las opciones que corresponden; "Lo que falta" marca Revisión o Realizado según el ítem. Las pautas antiguas guardadas se ven igual (sin modo = RR).
- PDF de la pauta: subgrupos por modo con sus columnas (REVISIÓN / REEMPLAZO / REALIZADO / N/A).
- Formatos → Operaciones → Nuevos documentos creados: "Pautas de mantención en blanco" con PDF (formato de la app) y Excel (plantillas/pautas/*.xlsx). Archivo nuevo js/modules/formatos/pautas-formato.js.
- APP_VERSION '2026-12-15 pautas por modo'.

## 2026-12-15 · PAUTAS YA LLENADAS CON EL FORMATO NUEVO
- Las pautas llenadas antes del cambio se ven con el formato nuevo (PDF / documento APP-n y resumen): cada ítem antiguo pasa a su ítem nuevo sin verbo y con su modo; si dos ítems antiguos quedaron en uno, manda Reemplazo > Revisión/Realizado > N/A. No se modifica lo guardado en la base.
- APP_VERSION '2026-12-15 pautas antiguas formato nuevo'.

## 2026-12-15 · HISTORIAL: "VER" = REPORT + ART + BLOQUEO
- El botón Ver arma un solo PDF con el report (escaneado o el de la app armado al momento) + el ART + el Registro de Bloqueo subidos aparte (fotos JPG/PNG como página). Si el ART / bloqueo se separaron del mismo PDF completo no se repiten. Sin ART/bloqueo funciona como antes. El botón muestra "+1" / "+2" cuando agrega documentos. Archivo nuevo js/modules/historial/ver-documento.js.
- APP_VERSION '2026-12-15 ver report art bloqueo'.

## 2026-12-15 · APP: AVANCES DIARIOS DE REPARACIÓN (OT TERRENO)
- La reparación de una falla se puede enviar SIN "✓ Reparación terminada": queda como AVANCE del día (Historial: "AVANCE (reparación sin terminar)") y la falla sigue abierta, EN PROCESO (azul, botón Continuar). Al día siguiente se vuelve a Reparar/Continuar la misma falla; el formulario muestra los avances anteriores. Con ✓ la falla queda REPARADA.
- Cada falla muestra días (desde que se abrió hasta que se reparó o hasta hoy) y horas sumadas de sus reports; cada OT Terreno muestra sus días y horas totales. Borrar un avance no reabre la falla.
- APP_VERSION '2026-12-15 avances diarios de reparacion'.

## 2026-12-15 · Contratos: CODELCO DET aparte, contratos que agrupan áreas, avisos, informe PDF
- Contratos: sección destacada "CODELCO DET · cliente principal" arriba y "Otros contratos" abajo.
- Un contrato creado a mano puede juntar áreas (ej. GENERADORES Y TORRES = ÁREA ALTA + ÁREA BAJA): sus equipos, mantenciones (aunque se guardaran con el nombre del área) y movimientos cuentan en el contrato. Editar en el detalle del contrato → Áreas del contrato.
- Avisos de documentos (vencidos / por vencer) de los equipos del contrato: campana en el cuadro y panel en el detalle.
- Movimientos del contrato (entran / salen de sus áreas) e Informe PDF de actividades (mes o año): puestas en marcha, mantenciones, reparaciones, inspecciones, movimientos, equipos y avisos (contratos-informe.js).
- App: campo Contrato en la intervención y en la pauta (Automático = ubicación del equipo); pasa al Historial.
- Ejecutar sql/contratos_grupos.sql (columna areas de bd_contratos, contrato de bd_mec_intervenciones y crea GENERADORES Y TORRES).

## 2026-12-15 · Contratos: valores ocultos, documentos con PDF, informe centrado
- Los valores ($, OC, estimados y PDF del mes) quedan detrás del botón "Mostrar valores"; sin valores la tabla muestra cantidad de trabajos.
- Nuevo panel Documentos del contrato: puestas en marcha e intervenciones (filtros: solo puestas en marcha, mantenciones, todo) del mes o del año con botón "Ver PDF" (report + ART + bloqueo, ver-documento.js).
- Informe de actividades: contenido centrado (títulos, tablas, resumen).

## 2026-12-15 · Programas: exportar Excel para quien tiene acceso al módulo
- El botón de exportar Excel del programa (reparación y mantención) ya no es solo de Admin general: lo ve todo usuario con acceso al módulo de Programas. Las demás exportaciones siguen solo para Admin general.

## 2026-12-16 · Nueva causa: EXTRACCION DE COMPONENTES
- Lista de causas del Historial (y de la app): EXTRACCION DE COMPONENTES = retiro de repuestos o componentes de un equipo (quitado de repuesto).

## 2026-12-16 · Reparación manual de OT abiertas desde el Perfil del equipo
- Aviso de OT abiertas del Perfil (cuentas web con edición): botón Reparar en cada falla de la OT Terreno y "Reparar todas con un documento": abre el formulario del Historial (REPARACION · CORRECTIVA · N° OT OTT-n) para subir el documento.
- Al guardar, las fallas quedan REPARADAS, enlazadas al registro del Historial (reparado_hist_id) y su repuesto pasa a RECIBIDO en la Pedida, con la marca "LISTO · reparada" y botón al documento.
- OT del módulo: botón "Subir documento" (Registrar en Historial con el N° OT: la OT queda enlazada).
- Ejecutar sql/falla_reparada_manual.sql.

## 2026-12-16 · Pedida: fallas reparadas salen de los abiertos
- Si la falla ya está REPARADA (app o Perfil) y su repuesto seguía Pendiente o Pedido, cuenta como Recibido: deja de aparecer en Pendientes/Abiertos y queda con la marca LISTO · reparada en Recibido.

## 2026-12-16 · Pedida: PDF completo de la OT Terreno
- Botón "PDF completo" del report: OT Terreno (con el estado real de cada falla: REPARADA / ABIERTA) + resumen del pedido (repuestos, estado, LISTO · reparada, cotizaciones y OC) + archivos de cotizaciones y OC + todas las reparaciones (reports de la app y documentos subidos a mano, como en Ver del Historial: report + ART + bloqueo).
- La vista del report también muestra el estado real de las fallas.
- ver-documento.js: armador reutilizable · pdf-html.js: pdfHtmlBlob.

## 2026-12-16 · Pedida ↔ OT Terreno ↔ reparaciones enlazadas
- Pedida (ventana del report): recuadro "Enlazado a OTT-n" con cada falla (REPARADA / ABIERTA, quién y cuándo), sus reports de la app y el documento subido a mano, y las compras (OC y cotizaciones con Ver). Botón "Ver en OT Terreno".
- OT Terreno (módulo OT): el PDF de cada fila es el PDF completo (OT + pedido + compras + reparaciones); botón para abrir la Pedida de esa OT; las fallas reparadas a mano muestran "Documento subido" en vez de "sin report".
- pedida.service: enlacesOTT, pdfCompletoOTT, irAPedidoOTT, irAOTTerreno · mecanicos.service: reparado_hist_id en fallasDeLevantamiento.

## 2026-12-16 · Botón Volver
- core/navegacion.js guarda el recorrido (módulo + Perfil de equipo abierto con su pestaña). Botón "Volver" en el encabezado y en el Perfil del equipo: lleva a la pantalla anterior (el texto al pasar el mouse dice a cuál).
- También funcionan el botón atrás del navegador y del mouse. Cerrar el perfil e ir a otro módulo en el mismo clic cuenta como un solo paso. Al cerrar sesión se borra el recorrido.

## 2026-12-16 · Volver: solo entre módulos
- Se quita el botón Volver del Perfil del equipo (las ventanas emergentes se cierran con la X; abrir/cerrar una ventana ya no crea pasos).
- Un paso = cambio de módulo. Se guarda lo que estaba abierto al salir y se reabre al volver: Perfil del equipo (y su pestaña), ventana del report en la Pedida, vista y OT abierta en el módulo OT (window.__frcNav).

## 2026-12-17 · Historial: botón eliminar registro (Admin)
- Basurero rojo al lado del lápiz (Editar) en cada registro del Historial, solo para Admin. Pide confirmación (ej. registro duplicado por error).

## 2026-12-17 · Historial de borrado
- Al borrar un registro del Historial se pide el motivo; queda guardada la copia completa, quién y cuándo (bd_historial_borrados, por trigger: también registra lo borrado directo en Supabase).
- Botón "Borrados" (Admin) en el Historial: lista con buscador, PDF del registro y botón Restaurar (vuelve tal cual, mismo N°).
- Ejecutar sql/historial_borrados.sql.

## 2026-12-17 · AFI OTROS: equipo externo en el formulario y en el Historial
- Formulario de mantención: con AFI OTROS aparece "AFI de la empresa o nombre del equipo" (obligatorio, con lista de los externos ya creados), Empresa y Tipo de equipo. Se guarda igual que en la app de mecánicos ("TIPO · AFI X · EMPRESA") y queda en bd_equipos_externos.
- Historial (tabla general y Perfil): columna "Equipo externo" después de la Fecha con el AFI de la empresa / nombre y la empresa.

## 2026-12-17 · Inventario con pestañas y Accesorios
- Un solo módulo Inventario en el menú con pestañas: General (todo) · Equipos · Vehículos · Accesorios (Vehículos ya no sale aparte en el menú; sigue siendo su pantalla).
- Accesorios: rampla, cama baja, semirremolque, pluma de camión pluma… (por el tipo, o marcados a mano). Se enlazan al camión donde están montados y salen enlazados en la tarjeta de los dos (inventario/accesorios.js).
- Ejecutar sql/inventario_accesorios.sql (columnas categoria y montado_en de BD_INVENTARIO).

## 2026-12-17 · Perfil de accesorios con ficha técnica
- El Perfil de un accesorio (pluma, rampla, cama baja) ya no muestra horómetro, estandarización, motor, filtros ni costos. Pestañas: Ficha técnica · Historial · OT asignadas · Fallas · Datos y ubicación · OC y traslados.
- Ficha técnica (BD_INVENTARIO.ficha): pluma = momento de elevación, capacidad máx. y a qué radio, carga en punta, alcance hidráulico/vertical, extensiones, fly-jib, giro, presión, caudal, estabilizadores, peso, control, limitador, winche y TABLA DE CARGA; rampla/cama baja = capacidad, tara, PBV, ejes, plataforma, suspensión, neumáticos. Todos: certificación con aviso de vencimiento y el camión donde está montado.
- Ejecutar sql/inventario_accesorios_ficha.sql.

## 2026-12-17 · Mantención de accesorios por tiempo (plumas cada 6 meses)
- Accesorios: mantención por FECHA (como el km de Vehículos): última = mantención más nueva del Historial (causa MANTENCION / PREVENTIVA / SERVICIO), próxima = última + frecuencia (por defecto 6 meses; 3/4/6/12 en la ficha). Estado AL DÍA / PRÓXIMA (30 días) / VENCIDA / SIN REGISTRO.
- En la tarjeta del inventario (en vez del horómetro), avisos en la pestaña Accesorios y en la Ficha técnica con lista de mantenciones y botón Registrar mantención.

## 2026-12-17 · PDF completo de la OT Terreno + fecha de recibido
- PDF completo: se arma y se descarga al terminar (sin pestaña de espera: con otra pestaña al frente las hojas salían en negro). Orden: OT Terreno con las fotos de cada falla (con su título) y el resumen de compras → archivos de cotizaciones y OC → reportes (app y subidos a mano). Se quitó la hoja "Pedida de repuestos" (repetía lo mismo).
- Pedida de repuestos: columna "Recibido el" (uso interno): se llena con la fecha de hoy al marcar Recibido y se puede corregir.
- Ejecutar sql/pedida_fecha_recibido.sql.

## 2026-12-17 · Numeración continua en los PDF armados
- Todo PDF que junta varios documentos (Ver del Historial con ART/bloqueo, PDF completo de la OT Terreno) lleva "Página X de N" abajo a la derecha en todas las hojas, en orden, también en hojas giradas (ver-documento.js · numerarPaginas).

## 2026-12-17 · PDF "Equipos disponibles para arriendo"
- Inventario → botón "PDF disponibles": hoja comercial A4 horizontal con los equipos en estado Disponible (foto chica, AFI, descripción, marca, modelo, año, estado), logo, fecha del día, contactos FRC al pie y 20 equipos por hoja con "Página X de N" (inventario/disponibles-pdf.js).

## 2026-12-17 · PDF disponibles con el diseño de la app
- Colores de la app (pizarra oscuro + verde neón FRC), letra Segoe UI/Roboto, datos centrados y columnas al ancho del texto (sin cortes), íconos en los títulos de columna, AFI en etiqueta ámbar, estado en etiqueta verde, resumen (total, en la página, tipos) y "Página X / N" en el pie. Alturas de línea fijas para que no se corra el texto al generar.

## 2026-12-17 · PDF disponibles: centrado y tipos por hoja
- Encabezado y pie centrados; bajo el título: total disponibles + cada tipo de equipo de esa hoja con su cantidad (ej. TORRE ILUMINACION: 10). 15 equipos por hoja (sin filas cortadas); textos con relleno abajo para que no se corran al generar.

## 2026-12-17 · PDF disponibles: texto centrado de verdad
- La hoja se dibuja con el motor nativo del navegador (html2canvas foreignObjectRendering; fotos pasadas a data: antes). El modo normal bajaba el texto dentro de celdas y etiquetas en Windows. Si el navegador no lo permite, usa el modo anterior.

## 2026-12-17 · PDF disponibles sin camionetas
- La hoja de equipos disponibles ya no incluye camionetas (tipo CAMIONETA / PICK UP).

## 2026-12-18 · Programas de reparación: no se agregan equipos solos
- La sincronización con el Historial ya no agrega equipos a los programas de REPARACIÓN (metía no programados como programados y bajaba el %). Solo entran a mano. Si un AFI tiene reportes del programa sin estar programado, queda como NO PROGRAMADO y se avisa. Los programas de mantención no cambian.

## 2026-12-18 · Programa de reparación por nave REAL
- Vista de tabla y Gantt del programa de reparación: las 5 naves siempre visibles; cada equipo va en la nave donde está hoy o donde se reparó (taller), no en la planificada; los que no han entrado van en "Por ingresar". Al lado, panel "No programados" (equipos del taller sin programa en la vigencia) con nave, fechas, estado y PDF.

## 2026-12-18 · Excel del programa de reparación por nave real
- Exportar programa (Taller y Programas): las hojas por nave usan la nave REAL (donde está o donde se reparó) + hoja "POR INGRESAR"; el Inicio y la tabla de fuera de vigencia también. Los no programados siguen abajo en cada nave (programas.service · naveRealItemPrograma).

## 2026-12-21 · Programa de reparación: días en taller e indicadores
- Tabla por naves: columnas Ingreso, Salida y Días en taller (suma de entradas; si sigue adentro cuenta hasta hoy, en ámbar; indica N entradas).
- No programados: días en taller en el panel lateral.
- Indicadores arriba del programa: cumplimiento, programados (en taller / por ingresar), no programados (reparados / en taller), pasaron por el taller, días promedio (general, prog., no prog.), más demorado, reingresos y promedio por nave.
- Excel: columnas Ingreso/Salida/Días en las hojas de nave y nueva hoja Indicadores con el detalle por equipo.

## 2026-12-21 · AFI de vehículos
- En el perfil de vehículos: el primer campo se llama Patente y "AFI SIGEMA" pasa a llamarse AFI.
- La tarjeta y el perfil del vehículo muestran ese AFI (en vez de "sin N°").
- Se puede buscar por patente o por AFI en Inventario y Vehículos.

## 2026-12-21 · KPI del programa de reparación
- Nueva pestaña KPI en Programas Reparación: cumplimiento, programados / no programados, días promedio en taller, más demorados, reingresos, promedio por nave y detalle por equipo.
- Panel TV taller: segunda fila de KPI (días promedio, no programados, más demorado, reingresos, promedio por nave).
- Programas (tabla): los indicadores salen de la vista; los no programados pasan a un bloque de ancho completo arriba de las naves (ya no tapan la tabla).

## 2026-12-21 · KPI reparación v2
- Composición del total de equipos (programados / no programados, realizados / pendientes) con %.
- Paneles separados PROGRAMADOS (azul) y NO PROGRAMADOS (violeta): entraron, % del total, realizados (% del grupo y del total), en taller, días promedio, tareas OT y reportes.
- Trabajos realizados: tareas OT hechas, reportes del Historial, reparaciones terminadas, horas hombre, promedios por equipo, trabajos más hechos, mecánicos/ejecutantes y por tipo de equipo.
- Detalle por equipo con filtro y columnas Tareas OT, Reportes, H. hombre y Trabajos.

## 2026-12-21 · Exportar KPI reparación
- Pestaña KPI: reparto Programados vs No programados sobre el total de equipos y sobre los que entraron al taller (cantidad, %, no programados por cada programado).
- Botón "Exportar KPI (Excel)" (todos con acceso al módulo): Resumen KPI con tarjetas, gráficos y tablas; Detalle equipos; Entradas taller; Reportes; Tareas OT. Azul = programado, violeta = no programado.
- core/excel.js: tonos azul y violeta para tarjetas KPI.

## 2026-12-23 · Accesorios: tipos, alta y fichas técnicas
- Agregar (pestaña Accesorios): selector Equipo / Accesorio con lista de tipos: rampla, cama baja, pluma, tablero de transferencia, estanque, transformador, balde, martillo hidráulico, bomba peristáltica u otro. Pide mantención (meses) y equipo al que se enlaza.
- Ficha técnica distinta por tipo (datos de placa / catálogo) con resumen de 3 datos clave y certificación propia de cada tipo.
- Enlace a cualquier equipo (no solo camiones), con sugeridos según el tipo: generador para tablero/transformador/estanque, excavadora/minicargador para balde/martillo.
- Mantención por defecto según el tipo (martillo y bomba 3 meses, estanque y transformador 12, resto 6).

## 2026-12-23 · Accesorio sin mantención
- Opción "Sin mantención" al agregar un accesorio y en su ficha técnica (ficha.frec_meses = 0): no calcula próxima ni da avisos.

## 2026-12-23 · Manda el equipo
- Los accesorios enlazados siguen el estado (disponibilidad) de su equipo: si el equipo cambia, ellos también. Al enlazar, el accesorio toma el estado del equipo.
- SQL: sql/accesorio_sigue_equipo.sql (triggers en BD_INVENTARIO + alinea los ya enlazados).

## 2026-12-23 · Uso propio / arriendo y dashboard del Inventario General
- BD_INVENTARIO.uso (ARRIENDO / PROPIO): botón en cada tarjeta (inventario y vehículos) para pasar de uno a otro. Sin dato: camionetas = uso propio.
- Secciones: Equipos arriendo / uso propio, Vehículos arriendo / uso propio, Accesorios, Ramplas y camas bajas. Cada una con ticket "General" para sumarla o no en el Inventario General (se recuerda en el navegador) y clic para filtrar.
- Inventario General: mini dashboard con total contado y tabla por tipo (arriendo, uso propio, accesorio, disponibles, operativos, en reparación).
- PDF disponibles: no incluye equipos de uso propio. Agregar equipo: campo Uso.
- SQL: sql/inventario_uso.sql.

## 2026-12-23 · Fotos completas en las tarjetas
- Inventario y Vehículos: la foto se ve entera (sin recortar) sobre un fondo difuminado de la misma foto.

## 2026-12-23 · Cambio rápido de estado
- Inventario y Vehículos: clic en el estado de la tarjeta (Disponible, Operativo…) para cambiarlo al tiro. Los accesorios enlazados lo siguen.

## 2026-12-24 · Análisis: lee el título y el texto (no todo es falla)
- core/analisis-fallas.js: evaluarRegistro clasifica cada registro en Falla, Hallazgo en inspección, Inspección OK, Actividad o Mantención leyendo causa, causa detallada y descripción (frases positivas como "todo en orden", "sin fugas", "funcionando a la perfección"; pruebas en vacío / con carga; los ítems revisados de una lista no son fallas).
- Inspecciones OK y actividades ya no cuentan como fallas (perfil y módulo Análisis de Fallas).
- Perfil: "Hallazgos del equipo" muestra también lo bueno (última inspección, inspecciones OK, días sin fallas, mantenciones) y cada registro lleva su tipo.

## 2026-12-24 · Tipo de trabajo y horas de mantención separados
- Formulario del Historial: "Tipo de trabajo" (Preventiva / Predictiva / Correctiva) y "Mantención (horas)" (250 / 500 / 1000 hrs / Intermedia, solo si la causa es MANTENCIÓN).
- Los valores antiguos ("PREVENTIVA 250 HRS", "MANTENCION INTERMEDIA") se separan solos al editar o al venir de una OT; los registros que no son mantención ya no guardan "250 hrs".
- Tiempo promedio por actividad: un solo nombre por pauta ("Mantención 250 h", "Mantención intermedia", "Mantención").
- SQL opcional: sql/historial_tipo_horas.sql (ordena los registros antiguos).

## 2026-12-24 · Causa ENTREGA con adicionales
- Nueva causa ENTREGA en el Historial: al elegirla aparece "Adicionales entregados con el equipo" (ítem, cantidad, detalle / N° serie) con botones de sugeridos.
- La tabla del Historial muestra "+N adicional(es)" y, al abrir el registro, los adicionales abajo a la derecha.
- ENTREGA cuenta como actividad (no falla) en el análisis.
- SQL: sql/historial_adicionales.sql (columna adicionales jsonb). Sin el SQL, se guardan en la descripción.

## 2026-12-28 · CONTEXTO_CLAUDE.md
- Nuevo archivo CONTEXTO_CLAUDE.md en la raíz: rutas, estructura, reglas de trabajo, permisos, tablas principales y pendientes, para retomar el proyecto en una conversación nueva.

## 2026-12-28 · Historial: programa visible en la fila
- Cada registro que pertenece a un programa muestra una etiqueta chica con su nombre bajo Causa / Tipo, sin desplegar (módulo Historial y Perfil del equipo).
- Índigo = programa de reparación, verde = programa de mantención, gris = tipo no identificado. Al pasar el mouse dice el tipo y el nombre completo. Sin programa no aparece nada.

## 2026-12-28 · Quitar el programa de un reporte devuelve el equipo a PENDIENTE
- Programas de MANTENCIÓN: al editar un reporte del Historial y quitarle (o cambiarle) el programa, o al borrar el reporte, si el equipo queda REALIZADO sin ningún reporte enlazado se pregunta si vuelve a PENDIENTE.
- Aceptar: se borran la fecha realizada y el horómetro del programa y se devuelve el KIT a bodega (si se había descontado). Cancelar: sigue REALIZADO.
- Equipo varias veces en el programa: los reportes que quedan se reordenan en las fechas más bajas. Los marcados a mano, que nunca tuvieron reporte, no se tocan. Los programas de reparación no cambian.
- programas.service: itemsEnlazadosDeRegistro, liberarItemsSinReporte.

## 2026-12-28 · Historial: tipo de programa en la etiqueta
- La etiqueta del programa en la fila dice también si es "Prog. reparación" o "Prog. mantención" (arriba del nombre, con ícono propio). Si el tipo no se identifica, dice solo "Programa".

## 2026-12-29 · Minutas: exportar para el Admin de Operaciones
- "Exportar Minuta" (Excel de la minuta seleccionada) ahora también lo ve el Admin de Operaciones (o quien tenga nivel Admin en Minutas), no solo el Admin general.
- "Importar (Word / Excel)" no cambia: ya lo podían usar Admin y Subadmin. "Exportar Todas" y "Exportar General" siguen solo para el Admin general.

## 2026-12-29 · Minutas: % Cumplimiento nuevo y % Avance
- **% Cumplimiento** (cálculo nuevo) = Realizadas ÷ (Realizadas + No realizadas + abiertas con el plazo pasado). Las tareas que aún están en plazo o no tienen Fecha Estimada no cuentan. "—" = todavía no hay nada que medir.
- **% Avance** = Realizadas ÷ total (el cálculo que antes se llamaba Cumplimiento; se mantiene al lado).
- Fecha de corte: la minuta actual se mide a hoy; las anteriores, a la fecha de la reunión siguiente (corteMinuta), así no siguen bajando con el tiempo.
- El plazo es la Fecha Estimada (no exige Fecha Compromiso). La marca "Vencida" no cambia: sigue exigiendo Fecha Compromiso.
- Pantalla: carpetas, encabezado de la minuta, Dashboard y Dashboard General. Excel: Exportar Minuta (con fórmulas; columna oculta AS = plazo pasado, tarjetas EN PLAZO y AVANCE), Exportar Todas y Exportar General.
- No requiere SQL.

## 2026-12-29 · Minutas: respaldos y reprogramadas
- **Respaldos** (Admin): cada vez que se borran tareas (importar encima, eliminar minuta o fila, incluso directo en Supabase) la base guarda una copia con quién y cuándo. Botón "Respaldos" en Minutas: ver las tareas y Restaurar. Al restaurar una minuta completa, lo que había también queda respaldado.
- **Ejecutar sql/minutas_respaldos.sql** (tabla bd_minutas_respaldos, triggers y RPC frc_minuta_restaurar). Protege desde que se ejecuta; no recupera lo borrado antes.
- Importar encima de una minuta existente ahora pide confirmación y muestra cuántas tareas se reemplazan.
- **Reprogramadas**: tareas a las que les corrieron la Fecha Estimada, comparando la misma tarea minuta a minuta (primera línea del texto). Muestra cuántas veces y el plazo original. Si una tarea ya Realizada vuelve a aparecer, cuenta como compromiso nuevo. Los cambios de fecha dentro de la misma minuta cuentan como uno.
- Pantalla: filtro en la tabla, tarjeta en los dashboards y lista en el Dashboard General. Excel: dato arriba y nota en la Fecha Estimada (Exportar Minuta y Todas); columna y hoja Reprogramadas (Exportar General).

## 2026-12-30 · Perfil: OT Terreno en "OT asignadas"
- La pestaña "OT asignadas" del Perfil del equipo muestra también las OT Terreno (OTT-N), abiertas y completas, con sus fallas, avance, estado y botones Abrir / PDF. Antes solo leía las OT del módulo OT y salía en 0 aunque arriba avisara una OT Terreno abierta.
- Los totales y el contador de la pestaña suman las dos. Si las OT Terreno no se pueden cargar, lo dice en vez de mostrar 0.
- Aviso de arriba y pestaña usan la misma carga: inventario/ott-equipo.js.
- No requiere SQL.

## 2026-12-30 · Inventario parte en General
- Al entrar a Inventario desde otro módulo siempre se abre la pestaña General (antes partía en Equipos o en la última usada).
- El botón Volver sí devuelve a la pestaña del Inventario donde se estaba.
- No requiere SQL.

## 2026-12-30 · Revisión con check list (inspección enviada por Operaciones)
- Lo que se manda desde Fallas → Inspección predictiva ahora es SOLO revisión: el técnico marca cada punto con ticket (o "Marcar todos"), puede poner una nota por punto y firma una vez. Antes pedía Bien / Regular / Malo punto por punto.
- Queda UN solo report (una hoja, "Revisión de equipo · Check list") con todos los puntos y las firmas de técnico y supervisor; pasa al Historial como INSPECCION. Un punto sin ticket exige escribir por qué no se revisó.
- Ya no abre fallas. Si el técnico encuentra algo malo, crea la OT Terreno: ahí sigue igual, una reparación por cada falla.
- Se guarda en bd_mec_intervenciones (tipo INSPECCION, pauta.revision y pauta.checks) y cierra la fila de bd_predictivo. Funciona sin señal y con "Actividades sin terminar".
- Análisis de fallas: en una revisión solo lee las observaciones del técnico, no el texto de los puntos (así "revisar cables sulfatados" no cuenta como hallazgo).
- No requiere SQL nuevo (usa predictivo.sql, mecanicos.sql y pauta_mantencion.sql).

## 2026-12-30 · Revisión: el motivo de cada punto solo en la app
- La hoja (PDF) de la revisión ya no muestra el detalle de cada punto ("Falló 3 veces…"), porque la puede firmar el cliente. El técnico lo sigue viendo en la app.
- Pendiente de decidir: si la revisión lleva solo la firma del técnico (hoy: técnico y supervisor).

## 2026-12-30 · Inventario General: detalle por tipo desplegable
- La tabla por tipo de equipo se abre y se cierra con la barra "Detalle por tipo de equipo". Parte cerrada y el navegador recuerda cómo se dejó. Las tarjetas y el Total contado siguen siempre a la vista.
- No requiere SQL.

## 2026-12-31 · Horómetro de las fallas y cada cuántas horas falla
- Cada falla muestra el horómetro del incidente: Perfil (pestaña Fallas), Análisis de Fallas (todas las listas), OT Terreno (módulo OT, perfil y app de técnicos). Vehículos en km.
- Real = el del registro. "~" = estimado, si el registro no lo trae, con las lecturas anterior y siguiente del equipo (hasta 120 días entre ellas). "(?)" = lectura que no calza con las demás (baja, o sube más de 24 h por día): se muestra pero no se usa.
- Nuevo "Cada cuántas horas falla" por Problema / Pieza / Sistema: veces, promedio, mínimo y máximo, última falla, cuánto lleva y próxima estimada (horómetro y fecha). Clic en la fila: horómetro de cada falla y diferencia entre una y otra.
- "Se repite parejo" = 3 o más intervalos parecidos; "Promedio" = intervalos distintos o solo 2; "Pocos datos" = 1 intervalo (no se estima la próxima). Dos fallas con el mismo horómetro no miden intervalo. Las mantenciones no cuentan.
- El hallazgo sale también en el Resumen del perfil. "Próxima falla estimada" usa el mismo cálculo de horas.
- Excel de Análisis de Fallas: hoja "Cada cuantas horas" y columnas de horómetro en Detalle y Equipos.
- Límite: si a un equipo se le cambió el horómetro (parte de cero), se usa solo el tramo con más lecturas; las otras salen con "(?)".
- Corregido: la lista de OT Terreno de equipos externos (app) usaba una función sin importar (afiExternoDe).
- Archivos nuevos: core/horas-falla.js y fallas/horas-falla.view.js. No requiere SQL.

## 2026-12-31 · Inventario: sección Venta
- Nuevas secciones "Equipos · venta" y "Vehículos · venta" (General, Equipos y Vehículos): cantidad, ticket "General" y clic para filtrar.
- Van ahí los que tienen el estado "En Venta"; ya no se cuentan como arriendo ni uso propio. Los accesorios en venta siguen en Accesorios.
- Tabla "Detalle por tipo de equipo": columna Venta.
- No requiere SQL.

## 2026-12-31 · Inventario General: arriendo primero en la tabla por tipo
- Primero la flota de arriendo: Disponible, Trabajando, Fuera de servicio / reparación, Total arriendo y Venta. Estos estados cuentan SOLO equipos y vehículos de arriendo.
- Al final, bien separados y con otro color: Uso propio, Accesorio y Total general.
- Si hay equipos de arriendo En Traslado, se avisa chico bajo Total arriendo (no tienen columna).
- Se ordena por cantidad de arriendo + venta; los tipos que son solo de uso propio o accesorios quedan abajo.
- No requiere SQL.

## 2026-12-31 · Inventario General: Total al principio de la tabla por tipo
- Orden: Total, Disponible, Trabajando, Fuera de servicio / reparación, Venta y, aparte, Uso propio y Accesorio. Se quitó "Total arriendo".
- Total = todo lo de ese tipo (arriendo + venta + uso propio + accesorios). Se ordena por ese total.
- No requiere SQL.

## 2026-12-31 · Inventario General: uso propio en cuadro aparte
- "Detalle por tipo de equipo": el cuadro principal es SOLO de arriendo. Al lado, un cuadro de Uso propio (camionetas, automóviles y todo lo marcado como uso propio) y otro de Accesorios (con ramplas y camas bajas). En pantallas angostas quedan debajo.
- Los tres muestran Total, Disponible, Trabajando, Fuera de servicio / reparación y Venta. El Total de cada cuadro cuenta solo lo suyo; la suma de los tres es el "Total contado" de arriba.
- Lo que está en venta va en el cuadro que corresponde a su uso (arriendo / uso propio).
- No requiere SQL.
