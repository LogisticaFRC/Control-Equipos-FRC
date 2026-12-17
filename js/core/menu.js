// =====================================================================
// CORE · Menú lateral: áreas y módulos
// ---------------------------------------------------------------------
// Para agregar un módulo nuevo: sumarlo en `modulos` del área que corresponda
// y registrar su vista en main.js. Las pestañas válidas de la URL (#clave)
// salen automáticamente de aquí.
//   placeholder: true → muestra la pantalla "En construcción" del área.
// =====================================================================
import { hallazgosSinOT, lugaresNuevos, pedidosPendientes } from './avisos-taller.js';   // + lugares nuevos de choferes → alerta en Áreas (2026-11-17)   // inspecciones del taller esperando OT (2026-11-16)
import { dbEquipos, dbMovimientos, dbIntervenciones, dbOC, dbLocaciones, dbFormatos, usuarioActivo, permisosDe, modulosDe } from './store.js';
import { esVehiculo, esEquipoOtros } from '../modules/inventario/inventario.mapper.js';
import { cambiosPendientes } from '../modules/estados/avisos-estado.js';   // cambios de estado hechos por técnicos sin revisar (2026-11-30)

const { ref } = Vue;

/** Menú lateral abierto/cerrado (compartido: lo abre el header y también la pantalla de Inicio). */
export const menuAbierto = ref(false);

/** Pantalla que se muestra al iniciar sesión. */
export const TAB_INICIO = 'inicio';

export const AREAS = [
  // directo: true → se muestra como un solo botón (sin grupo desplegable)
  {
    key: 'inicio', label: 'Inicio', icon: 'fa-house', color: 'text-white', directo: true,
    modulos: [{ key: 'inicio', label: 'Bienvenida', icon: 'fa-house' }]
  },
  {
    // Recordatorio PERSONAL de cada usuario (calendario + avisos). Ver modules/recordatorios
    key: 'tareas', label: 'Mis Tareas', icon: 'fa-calendar-check', color: 'text-amber-300', directo: true,
    modulos: [{ key: 'misTareas', label: 'Recordatorio de tareas', icon: 'fa-calendar-check' }]
  },
  {
    key: 'operaciones', label: 'Operaciones', icon: 'fa-gears', color: 'text-amber-400',
    // grupo → subtítulo dentro del área (ver GRUPOS)
    modulos: [
      { key: 'dashboard', grupo: 'gestion', label: 'Dashboard', icon: 'fa-chart-line' },
      { key: 'indicadores', grupo: 'gestion', label: 'Indicadores (KPI)', icon: 'fa-chart-pie' },   // KPI por área (modules/indicadores) · 2026-11-18
      { key: 'progMantencion', grupo: 'gestion', label: 'Programas Mantención', icon: 'fa-oil-can' },
      { key: 'progReparacion', grupo: 'gestion', label: 'Programas Reparación', icon: 'fa-warehouse', alerta: () => hallazgosSinOT.value },   // alerta = fallas de inspección esperando OT   // Taller (naves) + programas/Gantt
      { key: 'progMotores', grupo: 'gestion', label: 'Programa Reparación Motores', icon: 'fa-gear' },     // motores a proveedores externos (modules/motores)
      { key: 'minutas', grupo: 'gestion', label: 'Minutas', icon: 'fa-clipboard-list' },
      { key: 'rutas', grupo: 'gestion', label: 'Rutas de mecánicos', icon: 'fa-route' },   // salida de mecánicos: viaje + actividades + regreso (2026-12-02)
      { key: 'compite', grupo: 'gestion', label: 'COMPITE', icon: 'fa-list-check', soloMiembros: true },   // pauta de seguimiento semanal (compromisos + indicadores) · SOLO usuarios de Operaciones · 2026-11-30

      { key: 'inventario', grupo: 'equipos', label: 'Inventario', icon: 'fa-boxes-stacked', count: () => dbEquipos.value.filter(e => !esEquipoOtros(e)).length },   // 2026-12-17: General · Equipos · Vehículos · Accesorios (pestañas)
      { key: 'vehiculos', grupo: 'equipos', label: 'Vehículos', icon: 'fa-car-side', enMenu: false, count: () => dbEquipos.value.filter(esVehiculo).length },   // AFI = patente XXXX-XX
      { key: 'areas', grupo: 'equipos', label: 'Áreas y Locaciones', icon: 'fa-sitemap', count: () => dbLocaciones.value.filter(n => n.tipo === 'LOCACION').length, alerta: () => lugaresNuevos.value.length },   // alerta = lugares nuevos escritos por choferes
      { key: 'cambiosEstado', grupo: 'equipos', label: 'Cambios de estado (técnicos)', icon: 'fa-power-off', alerta: () => cambiosPendientes.value },   // switch Trabajando ↔ Fuera de servicio de la app (2026-11-30)
      { key: 'sigemaRestantes', grupo: 'equipos', label: 'Equipos restantes de SIGEMA', icon: 'fa-box-archive' },   // no coinciden con la web · NO cuentan en el inventario (2026-11-30)
      { key: 'entradasSalidas', grupo: 'equipos', label: 'Entradas y salidas', icon: 'fa-right-left' },   // registro con fotos de técnicos y Operaciones (2026-12-07)
      { key: 'movimientos', grupo: 'equipos', label: 'Movimientos', icon: 'fa-truck-ramp-box', count: () => dbMovimientos.value.length },

      { key: 'ot', grupo: 'mantenimiento', label: 'Órdenes de Trabajo', icon: 'fa-file-signature' },
      { key: 'hojaVida', grupo: 'mantenimiento', label: 'Historial', icon: 'fa-file-medical', count: () => dbIntervenciones.value.length },
      { key: 'fallas', grupo: 'mantenimiento', label: 'Análisis de Fallas', icon: 'fa-magnifying-glass-chart' },   // qué falla más (core/analisis-fallas.js)
      { key: 'costosMant', grupo: 'mantenimiento', label: 'Costos de Mantención', icon: 'fa-sack-dollar' },   // valor 250/500/1000 por modelo + proyección (modules/costos)
      { key: 'aceites', grupo: 'mantenimiento', label: 'Control Aceites', icon: 'fa-oil-can' },

      { key: 'pedidaRepuestos', grupo: 'abastecimiento', label: 'Pedida de repuestos', icon: 'fa-cart-flatbed', alerta: () => pedidosPendientes.value },   // taller + CRTG (modules/repuestos) · 2026-11-17
      { key: 'oc', grupo: 'abastecimiento', label: 'OC', icon: 'fa-file-invoice-dollar', count: () => dbOC.value.length },
      { key: 'filtros', grupo: 'abastecimiento', label: 'Filtros', icon: 'fa-filter' },
      { key: 'bodega', grupo: 'abastecimiento', label: 'Bodega Filtros', icon: 'fa-warehouse' }
    ]
  },
  {
    // OFICINA TÉCNICA (2026-12-03): contratos (equipos por área de cliente, lo realizado por mes y su valor). Solo usuarios del área y Admin general.
    key: 'oficinaTecnica', label: 'Oficina Técnica', icon: 'fa-compass-drafting', color: 'text-cyan-300',
    modulos: [{ key: 'contratos', label: 'Contratos', icon: 'fa-file-contract', soloMiembros: true }]
  },
  {
    // PRUEBAS (2026-11-24): módulos en revisión, SOLO los ve el Admin general. La calculadora pasará a Ventas cuando se libere.
    key: 'pruebas', label: 'Pruebas (Admin)', icon: 'fa-flask', color: 'text-fuchsia-300', soloAdminGeneral: true,
    modulos: [{ key: 'calcArriendo', label: 'Calculadora de arriendo', icon: 'fa-calculator' }, { key: 'panelTv', label: 'Panel TV taller', icon: 'fa-tv' }]
  },
  {
    key: 'ventas', label: 'Ventas', icon: 'fa-hand-holding-dollar', color: 'text-emerald-400',
    modulos: [{ key: 'ventas', label: 'Inicio Ventas', icon: 'fa-house', placeholder: true }]
  },
  {
    key: 'seguridad', label: 'Seguridad', icon: 'fa-helmet-safety', color: 'text-orange-400',
    modulos: [{ key: 'epp', label: 'Control Entrega EPP', icon: 'fa-vest' }, { key: 'riesgosRf', label: 'Riesgos de fatalidad (31)', icon: 'fa-heart-pulse' }, { key: 'riesgosEcf', label: 'Estándares de control de fatalidad (ECF)', icon: 'fa-skull-crossbones' }]
  },
  {
    key: 'rrhh', label: 'RRHH', icon: 'fa-users', color: 'text-sky-400',
    modulos: [{ key: 'rrhh', label: 'Inicio RRHH', icon: 'fa-house', placeholder: true }]
  },
  {
    key: 'finanzas', label: 'Finanzas', icon: 'fa-coins', color: 'text-yellow-300',
    modulos: [
      { key: 'comprasActivos', label: 'Compras de activos', icon: 'fa-file-invoice-dollar', soloMiembros: true },   // planilla Compras AFR cruzada con los equipos · SOLO Finanzas y Admin general (2026-11-30)
      { key: 'finanzas', label: 'Inicio Finanzas', icon: 'fa-house', placeholder: true }
    ]
  },
  {
    key: 'administracion', label: 'Administración', icon: 'fa-briefcase', color: 'text-violet-400',
    modulos: [{ key: 'administracion', label: 'Inicio Administración', icon: 'fa-house', placeholder: true }]
  },
  {
    // MECÁNICOS: solo lo ven el Admin general y los supervisores (área mecanicos = admin).
    // Los mecánicos (mecanicos = subadmin) no ven este menú: entran directo a la app móvil (modules/mecanicos).
    // 2026-11-17: el área se llama PERSONAL TÉCNICO (submódulos Mecánicos y Choferes); la clave sigue siendo 'mecanicos'.
    key: 'mecanicos', label: 'Personal Técnico', icon: 'fa-user-gear', color: 'text-lime-300', soloSupervisor: true,
    modulos: [
      { key: 'mecPanel', label: 'Mecánicos', icon: 'fa-screwdriver-wrench' },        // intervenciones y firmas
      { key: 'choferPanel', label: 'Choferes', icon: 'fa-truck' }                     // check list / report camión pluma
    ]
  },
  {
    key: 'general', label: 'General', icon: 'fa-layer-group', color: 'text-slate-300',
    modulos: [
      { key: 'docGenerales', label: 'Documentos generales', icon: 'fa-folder-open', count: () => dbFormatos.value.filter(d => String(d.carpeta || '').startsWith('GENERAL / ') && d.nombre !== '__CARPETA__').length },   // inducciones y docs que no son de un equipo (2026-11-24)
      { key: 'formatos', label: 'Formatos', icon: 'fa-folder-tree' },
      { key: 'configuracion', label: 'Config & Usuarios', icon: 'fa-gear' }
    ]
  }
];

/** Subtítulos dentro de un área (en el orden en que se muestran). */
export const GRUPOS = {
  gestion: { label: 'Gestión operacional', icon: 'fa-table-cells-large' },
  equipos: { label: 'Equipos', icon: 'fa-truck' },
  mantenimiento: { label: 'Mantenimiento', icon: 'fa-screwdriver-wrench' },
  abastecimiento: { label: 'Repuestos y compras', icon: 'fa-box' }   // 2026-11-17 (antes 'Abastecimiento y bodega'; más adelante: Bodega repuestos)
};

/** Módulos de un área agrupados por subtítulo: [{ key, label, icon, modulos }] (sin subtítulo → key null). */
export const gruposDeArea = (area) => {
  const out = [];
  area.modulos.forEach(m => {
    const k = m.grupo || null;
    let g = out.find(x => x.key === k);
    if (!g) { g = { key: k, ...(GRUPOS[k] || {}), modulos: [] }; out.push(g); }
    g.modulos.push(m);
  });
  return out;
};

/** Áreas a las que se les asignan permisos (todas menos Inicio). */
export const AREAS_PERMISOS = AREAS.filter(a => !a.directo && !a.soloAdminGeneral);   // Pruebas: no se asigna (solo Admin general)

/** Todas las claves de pantalla válidas (para la URL #clave). */
export const TABS_VALIDAS = AREAS.flatMap(a => a.modulos.map(m => m.key));

/** Área a la que pertenece una pantalla. */
export const areaDeTab = (tab) => AREAS.find(a => a.modulos.some(m => m.key === tab)) || AREAS[0];

/** Módulo (objeto del menú) de una pantalla. */
export const moduloDeTab = (tab) => AREAS.flatMap(a => a.modulos).find(m => m.key === tab) || AREAS[0].modulos[0];

/**
 * Módulos con soloMiembros: true (ej. COMPITE) → solo los ven los usuarios QUE SON del área
 * (no basta el "Solo lectura" que todos tienen por defecto). Misma regla que public.frc_compite_ve() (sql/compite.sql):
 *   Admin general · perfil por módulos con ese módulo visible · permiso puesto en el área · Subadmin antiguo sin permisos (= Operaciones).
 */
export const veModuloRestringido = (tab, u = usuarioActivo.value) => {
  const m = AREAS.flatMap(a => a.modulos).find(x => x.key === tab);
  if (!m || !m.soloMiembros) return true;
  if (!u) return false;
  if (u.rol === 'admin') return true;
  const mods = modulosDe(u);
  if (mods) return Boolean(mods[tab]) && mods[tab] !== 'oculto';
  const area = areaDeTab(tab).key;
  return ['admin', 'subadmin', 'lectura'].includes(permisosDe(u)[area]);
};
