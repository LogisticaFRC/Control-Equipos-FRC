// =====================================================================
// TALLER · Naves de reparación (Programas Reparación → Taller)
// ---------------------------------------------------------------------
// Pensado para el PC del taller: tarjetas grandes por NAVE con la foto del equipo,
// su OT y el % de avance (actividades de la OT terminadas). Los mecánicos marcan
// las actividades en el momento.
//
// Tabla bd_taller_reparaciones (sql/taller.sql) → una fila por equipo que entra a reparar:
//   · del programa de reparación (programa_id + programa_item_id)
//   · o "sin programa" (programa_id vacío) → lista "Equipos reparación sin programa"
//   estado: ESPERA (por ingresar) · EN_NAVE · FALTANTES (salió sin terminar) · LISTO (reparado)
// bd_ot.reparacion_id → OT enlazada a la reparación.
//
// Actividad TERMINADA = tiene fecha de término (f_term) en la OT (igual que en el formato en papel).
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
import { usuarioActivo, dbEquipos, dbProgramasCalendarios, dbProgramasItems, buscarEquipoPorAfi, soloEditor, soloAdmin, permisosDe, nivelEnArea, isAdmin, isSubadmin } from '../../core/store.js';
import { hallazgosSinOT } from '../../core/avisos-taller.js';
import { hoyISO, limpiarAfi, mismoAfi, normalizarFecha, formatDateForDisplay, placeholderImg } from '../../core/utils.js';
import { NAVES, carpetaDe, obtenerItemsPrograma, obtenerProgObj } from '../programas/programas.service.js';
import { TABLA_INVENTARIO } from '../inventario/inventario.mapper.js';
import { ACEITES as ACEITES_HIST } from '../historial/historial.mapper.js';   // lista de aceites (2026-11-20)
import { dbOT, cargarOT, otVacia, mapOT, payloadOT, folioSugerido, N_ACTIVIDADES, N_ACEITES, TABLA_OT, estadoOT, cerrarOTs } from '../ot/ot.service.js';

const { ref, computed } = Vue;

export const TABLA_TALLER = TABLAS.TALLER;
export { NAVES };

export const ESTADO_REP = { ESPERA: 'ESPERA', EN_NAVE: 'EN_NAVE', FALTANTES: 'FALTANTES', LISTO: 'LISTO' };
export const ETIQUETA_ESTADO = {
  PENDIENTE: 'Por ingresar', ESPERA: 'En espera', EN_NAVE: 'En nave', FALTANTES: 'Con faltantes', LISTO: 'Listo / Reparado'
};
export const ESTILO_ESTADO = {
  PENDIENTE: 'bg-slate-100 text-slate-700 border-slate-300',
  ESPERA: 'bg-sky-100 text-sky-800 border-sky-300',
  EN_NAVE: 'bg-amber-100 text-amber-900 border-amber-300',
  FALTANTES: 'bg-rose-100 text-rose-800 border-rose-300',
  LISTO: 'bg-emerald-100 text-emerald-800 border-emerald-300'
};

const SQL_AVISO = 'Falta ejecutar sql/taller.sql en Supabase (SQL Editor → Run). Crea la tabla bd_taller_reparaciones y el enlace de las OT.';

// ---------- Estado ----------
export const dbReparaciones = ref([]);
export const cargandoTaller = ref(false);
export const faltaTablaTaller = ref(false);
export const ultimaActualizacion = ref(null);
/** Pestaña del módulo Programas Reparación: 'taller' | 'programas'. */
export const vistaReparacion = ref('taller');
/** Programa de reparación que se usa en el taller para recomendar equipos (vacío = el vigente). */
export const programaTallerId = ref('');

const mapRep = (r) => ({
  ...r,
  afi: String(r.afi || ''),
  nave: r.nave ? String(r.nave).toUpperCase() : null,
  estado: String(r.estado || ESTADO_REP.ESPERA).toUpperCase(),
  faltante: r.faltante || '',
  historial: Array.isArray(r.historial) ? r.historial : []
});

export const cargarReparaciones = async () => {
  try {
    const data = await sb(supabaseClient.from(TABLA_TALLER).select('*').order('id', { ascending: true }));
    dbReparaciones.value = data.map(mapRep);
    faltaTablaTaller.value = false;
  } catch (err) {
    if (/bd_taller_reparaciones|schema cache|does not exist/i.test(errMsg(err))) faltaTablaTaller.value = true;
    else console.warn('[Taller] No se pudo leer:', errMsg(err));
  }
};

/** Recarga reparaciones + OT (lo usa el refresco automático y el botón Actualizar). */
export const recargarTaller = async () => {
  cargandoTaller.value = true;
  try {
    await Promise.all([cargarReparaciones(), cargarOT(), cargarProblemas()]);
    ultimaActualizacion.value = new Date();
    ultimaCompleta = Date.now();
  } finally { cargandoTaller.value = false; }
};

/**
 * AHORRO DE DATOS (2026-11-18): el refresco automático (cada 45 s en naves, tótem y celular) ya no baja todo.
 * Primero consulta una "firma" muy liviana (última modificación de OT, reparaciones y fallas) y solo
 * recarga si algo cambió; igual hace una recarga completa cada 10 minutos.
 */
let firmaTaller = '', ultimaCompleta = 0;
const ultimoValor = async (tabla, col) => {
  try { const r = await sb(supabaseClient.from(tabla).select(col).order(col, { ascending: false }).limit(1)); return r && r[0] ? String(r[0][col] ?? '') : ''; }
  catch (_) { return '?'; }
};
export const refrescarTallerSiCambio = async () => {
  const f = (await Promise.all([
    ultimoValor(TABLA_OT, 'updated_at'), ultimoValor(TABLA_TALLER, 'updated_at'),
    ultimoValor(TABLA_PROBLEMAS, 'id'), ultimoValor(TABLA_PROBLEMAS, 'procesado_at'), ultimoValor(TABLA_PROBLEMAS, 'nota_at')
  ])).join('|');
  const vencida = Date.now() - ultimaCompleta > 10 * 60 * 1000;
  if (f !== firmaTaller || vencida || f.includes('?')) { firmaTaller = f; await recargarTaller(); }
};

// ---------- Programa de reparación del taller ----------
const ini = (p) => normalizarFecha(p.fecha_inicio_programa) || '';
const fin = (p) => normalizarFecha(p.fecha_termino_programa) || '';
export const programaVigente = (p) => { const h = hoyISO(); return ini(p) <= h && h <= fin(p); };

export const programasReparacion = computed(() => dbProgramasCalendarios.value
  .filter(p => carpetaDe(p) === 'REPARACION')
  .sort((a, b) => ini(b).localeCompare(ini(a))));

// 2026-12-09: por defecto el programa vigente PRINCIPAL (el que tiene más equipos) = el mismo que mide COMPITE
export const programaPrincipal = () => programasReparacion.value.filter(programaVigente)
  .sort((a, b) => obtenerItemsPrograma(b.id).length - obtenerItemsPrograma(a.id).length)[0] || null;
export const programaTaller = computed(() =>
  obtenerProgObj(programaTallerId.value) || programaPrincipal() || programasReparacion.value[0] || null);

export const nombreProg = (p) => (p ? (p.nombre_programa || p.mes || 'Programa') : '');
export const nombreProgId = (id) => nombreProg(obtenerProgObj(id));

// ---------- Consultas ----------
/** Cuántos equipos caben a la vez en una nave (2026-11-16: antes 1). */
export const CAPACIDAD_NAVE = 4;
/** Equipos que están dentro de una nave (orden de ingreso). */
export const repsEnNave = (nave) => dbReparaciones.value.filter(r => r.estado === ESTADO_REP.EN_NAVE && r.nave === nave)
  .sort((a, b) => String(a.fecha_ingreso || '').localeCompare(String(b.fecha_ingreso || '')));
/** Primer equipo de la nave (compatibilidad). */
export const repEnNave = (nave) => repsEnNave(nave)[0] || null;
/** Color de cada nave (para distinguirlas en el Taller y en la app). */
const COLORES_NAVE = {
  'NAVE 1': { borde: 'border-amber-400', cab: 'bg-amber-500', txt: 'text-amber-600', suave: 'border-amber-200', chip: 'bg-amber-100 text-amber-900 border-amber-300', vacia: 'border-amber-300' },
  'NAVE 2': { borde: 'border-sky-400', cab: 'bg-sky-600', txt: 'text-sky-600', suave: 'border-sky-200', chip: 'bg-sky-100 text-sky-900 border-sky-300', vacia: 'border-sky-300' },
  'NAVE 3': { borde: 'border-violet-400', cab: 'bg-violet-600', txt: 'text-violet-600', suave: 'border-violet-200', chip: 'bg-violet-100 text-violet-900 border-violet-300', vacia: 'border-violet-300' },
  'NAVE 4': { borde: 'border-emerald-400', cab: 'bg-emerald-600', txt: 'text-emerald-600', suave: 'border-emerald-200', chip: 'bg-emerald-100 text-emerald-900 border-emerald-300', vacia: 'border-emerald-300' },
  'NAVE 5': { borde: 'border-rose-400', cab: 'bg-rose-600', txt: 'text-rose-600', suave: 'border-rose-200', chip: 'bg-rose-100 text-rose-900 border-rose-300', vacia: 'border-rose-300' }
};
export const colorNave = (nave) => COLORES_NAVE[String(nave || '').toUpperCase()] || { borde: 'border-slate-400', cab: 'bg-slate-700', txt: 'text-slate-600', suave: 'border-slate-200', chip: 'bg-slate-100 text-slate-800 border-slate-300', vacia: 'border-slate-300' };
/** Cupos libres que le quedan a la nave. */
export const cuposNave = (nave) => Math.max(0, CAPACIDAD_NAVE - repsEnNave(nave).length);
/** Total de equipos dentro de las naves. */
export const equiposEnNaves = computed(() => dbReparaciones.value.filter(r => r.estado === ESTADO_REP.EN_NAVE).length);
export const repDeItem = (item) => dbReparaciones.value.find(r => r.programa_item_id != null && String(r.programa_item_id) === String(item.id)) || null;
export const repActivaAfi = (afi) => dbReparaciones.value.find(r => mismoAfi(r.afi, afi) && r.estado !== ESTADO_REP.LISTO) || null;
export const repPorId = (id) => dbReparaciones.value.find(r => String(r.id) === String(id)) || null;
export const itemDeRep = (rep) => (rep && rep.programa_item_id != null ? dbProgramasItems.value.find(i => String(i.id) === String(rep.programa_item_id)) : null) || null;
/** Naves con cupo (menos de CAPACIDAD_NAVE equipos). */
export const navesLibres = computed(() => NAVES.filter(n => cuposNave(n) > 0));
export const naveDeAfi = (afi) => (dbReparaciones.value.find(r => r.estado === ESTADO_REP.EN_NAVE && mismoAfi(r.afi, afi)) || {}).nave || null;

/** Equipo del inventario, foto y datos para mostrar. */
/** 2026-11-20: si el AFI viene sin prefijo ("739" vs "COM 739"), se busca por el número cuando hay uno solo con ese número. */
const soloNum = (a) => String(a || '').replace(/\D/g, '');
export const equipoDe = (afi) => {
  const e = buscarEquipoPorAfi(afi) || buscarEquipoPorAfi(limpiarAfi(afi));
  if (e) return e;
  const n = soloNum(afi); if (!n) return null;
  const l = dbEquipos.value.filter(x => soloNum(x.afi) === n);
  return l.length === 1 ? l[0] : null;
};
export const fotoDe = (afi) => { const e = equipoDe(afi) || {}; return e.foto || placeholderImg(String(e.tipo || 'SIN FOTO').slice(0, 22), 600, 360); };
export const descEquipo = (afi) => { const e = equipoDe(afi); return e ? [e.tipo, e.marca, e.modelo].filter(Boolean).join(' · ') : 'No está en el inventario'; };

// ---------- OT y avance ----------
export const actividadHecha = (a) => Boolean(String(a?.f_term || '').trim());
export const otsDeRep = (rep) => (rep ? dbOT.value
  .filter(o => o.reparacion_id != null && String(o.reparacion_id) === String(rep.id) && o.estado !== 'ANULADA')
  .sort((a, b) => Number(b.folio) - Number(a.folio)) : []);
/** OT principal (la más reciente) de una reparación. */
export const otPrincipal = (rep) => otsDeRep(rep)[0] || null;
/** Actividades con descripción de todas las OT de la reparación: [{ ot, i, a }]. */
export const actividadesRep = (rep) => otsDeRep(rep).flatMap(ot => ot.actividades.map((a, i) => ({ ot, i, a })).filter(x => String(x.a.descripcion || '').trim()));
export const pendientesRep = (rep) => actividadesRep(rep).filter(x => !actividadHecha(x.a));

/** Avance de una reparación: { pct, done, total, sinOT }. */
export const progresoRep = (rep) => {
  if (!rep) return { pct: 0, done: 0, total: 0, sinOT: true };
  const acts = actividadesRep(rep);
  const done = acts.filter(x => actividadHecha(x.a)).length;
  const total = acts.length;
  if (rep.estado === ESTADO_REP.LISTO) return { pct: 100, done, total, sinOT: !otsDeRep(rep).length };
  return { pct: total ? Math.round(done / total * 100) : 0, done, total, sinOT: !otsDeRep(rep).length };
};
export const colorAvance = (pct) => (pct >= 100 ? 'bg-emerald-500' : pct >= 50 ? 'bg-sky-500' : pct > 0 ? 'bg-amber-500' : 'bg-slate-300');
export const textoAvance = (pct) => (pct >= 100 ? 'text-emerald-600' : pct >= 50 ? 'text-sky-600' : pct > 0 ? 'text-amber-600' : 'text-slate-400');

/** Días (o horas) desde que entró a la nave. */
export const tiempoEnNave = (rep) => {
  if (!rep || !rep.fecha_ingreso) return '';
  const ms = Date.now() - new Date(rep.fecha_ingreso).getTime();
  if (isNaN(ms) || ms < 0) return '';
  const min = Math.floor(ms / 60000);
  if (min < 60) return min < 2 ? 'Recién ingresado' : `${min} min en nave`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h en nave`;
  const d = Math.floor(h / 24);
  return `${d} día${d === 1 ? '' : 's'} en nave`;
};

// ---------- Programa: estado de cada equipo y recomendados ----------
/** Estado de un ítem del programa en el taller: PENDIENTE · ESPERA · EN_NAVE · FALTANTES · LISTO */
export const estadoItemTaller = (item) => {
  const rep = repDeItem(item);
  if (rep && rep.estado === ESTADO_REP.EN_NAVE) return 'EN_NAVE';
  if (item.realizado || (rep && rep.estado === ESTADO_REP.LISTO)) return 'LISTO';
  if (rep && rep.estado === ESTADO_REP.FALTANTES) return 'FALTANTES';
  if (rep && rep.estado === ESTADO_REP.ESPERA) return 'ESPERA';
  return 'PENDIENTE';
};
const fechaIni = (i) => normalizarFecha(i.fecha_inicio || i.fecha_programada) || '9999-12-31';
const naveItem = (i) => String(i.nave || 'NAVE 1').toUpperCase();
export const naveProgramada = naveItem;
/** Le toca: su fecha de inicio ya llegó. */
export const leToca = (item) => fechaIni(item) <= hoyISO();

/** Equipos del programa que se pueden ingresar (no listos, no en nave), recomendados primero para la nave indicada. */
export const candidatosPrograma = (nave = null) => {
  const prog = programaTaller.value;
  if (!prog) return [];
  return obtenerItemsPrograma(prog.id)
    .filter(i => ['PENDIENTE', 'ESPERA', 'FALTANTES'].includes(estadoItemTaller(i)) && !naveDeAfi(i.afi))
    .map(i => ({ item: i, estado: estadoItemTaller(i), recomendado: Boolean(nave) && naveItem(i) === nave && leToca(i), mismaNave: Boolean(nave) && naveItem(i) === nave, toca: leToca(i) }))
    .sort((a, b) => (b.recomendado - a.recomendado) || (b.mismaNave - a.mismaNave) || (b.toca - a.toca) || fechaIni(a.item).localeCompare(fechaIni(b.item)));
};
/** Primer recomendado para una nave vacía (se muestra en la tarjeta). */
export const recomendadoParaNave = (nave) => candidatosPrograma(nave).find(c => c.recomendado) || null;

/** Resumen del programa del taller por columnas. */
export const resumenPrograma = computed(() => {
  const out = { PENDIENTE: [], EN_NAVE: [], FALTANTES: [], LISTO: [] };
  const prog = programaTaller.value;
  if (!prog) return out;
  obtenerItemsPrograma(prog.id).forEach(i => {
    const e = estadoItemTaller(i);
    (out[e === 'ESPERA' ? 'PENDIENTE' : e] || out.PENDIENTE).push(i);
  });
  out.PENDIENTE.sort((a, b) => (leToca(b) - leToca(a)) || fechaIni(a).localeCompare(fechaIni(b)));
  return out;
});
export const totalPrograma = computed(() => { const r = resumenPrograma.value; return r.PENDIENTE.length + r.EN_NAVE.length + r.FALTANTES.length + r.LISTO.length; });
export const pctPrograma = computed(() => (totalPrograma.value ? Math.round(resumenPrograma.value.LISTO.length / totalPrograma.value * 100) : 0));

/** 2026-11-27: equipos LISTOS que NO son del programa elegido (sin programa o de otro), salidos dentro del período
 *  del programa (si no tiene fechas: últimos 60 días). Se muestran aparte en "Listos / reparados". */
export const listosFueraPrograma = computed(() => {
  const prog = programaTaller.value;
  if (!prog) return [];
  const iniP = normalizarFecha(prog.fecha_inicio_programa), finP = normalizarFecha(prog.fecha_termino_programa);
  const desde = iniP || new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const hasta = finP || '9999-12-31';
  const items = new Set(obtenerItemsPrograma(prog.id).map(i => String(i.id)));
  return dbReparaciones.value.filter(r => r.estado === ESTADO_REP.LISTO && r.fecha_salida
      && !(r.programa_item_id != null && items.has(String(r.programa_item_id)))
      && String(r.programa_id ?? '') !== String(prog.id)
      && String(r.fecha_salida).slice(0, 10) >= desde && String(r.fecha_salida).slice(0, 10) <= hasta)
    .sort((a, b) => String(b.fecha_salida).localeCompare(String(a.fecha_salida)));
});
/** Última nave donde estuvo una reparación (al quedar LISTO la nave se borra; queda en el historial). */
export const ultimaNaveRep = (r) => { const h = [...(r.historial || [])].reverse().find(x => x && (x.nave || x.nave_anterior)); return (h && (h.nave || h.nave_anterior)) || ''; };
/** "Equipos reparación sin programa" (todavía no listos). */
export const repsSinPrograma = computed(() => dbReparaciones.value.filter(r => r.programa_id == null && r.estado !== ESTADO_REP.LISTO));
/** Equipos que salieron de nave sin terminar (de cualquier programa o sin programa). */
export const repsConFaltantes = computed(() => dbReparaciones.value.filter(r => r.estado === ESTADO_REP.FALTANTES));
/** Reparados en los últimos 30 días (taller completo). */
export const repsListosRecientes = computed(() => {
  const limite = Date.now() - 30 * 86400000;
  return dbReparaciones.value.filter(r => r.estado === ESTADO_REP.LISTO && r.fecha_salida && new Date(r.fecha_salida).getTime() >= limite)
    .sort((a, b) => String(b.fecha_salida).localeCompare(String(a.fecha_salida)));
});
/** Otras reparaciones en espera que no están en el programa del taller (para el modal de ingreso). */
export const repsEnEsperaFueraDelPrograma = computed(() => {
  const progId = programaTaller.value ? String(programaTaller.value.id) : null;
  return dbReparaciones.value.filter(r => [ESTADO_REP.ESPERA, ESTADO_REP.FALTANTES].includes(r.estado) && String(r.programa_id ?? '') !== progId);
});
/** OT enlazadas al taller (todas, de cualquier programa). Vista completa: solo Admin (pestaña "OT enlazadas"). */
export const otsTaller = computed(() => dbOT.value.filter(o => o.reparacion_id != null && o.estado !== 'ANULADA'));
/** OT enlazadas a equipos del programa que se está viendo en el taller (tabla "OT de reparación"). */
export const otsTallerPrograma = computed(() => {
  const prog = programaTaller.value;
  if (!prog) return [];
  return otsTaller.value.filter(o => { const r = repPorId(o.reparacion_id); return r && String(r.programa_id ?? '') === String(prog.id); });
});

export const ubicacionRep = (rep) => {
  if (!rep) return '-';
  if (rep.estado === ESTADO_REP.EN_NAVE) return rep.nave;
  return ETIQUETA_ESTADO[rep.estado] || rep.estado;
};

// ---------- Mecánicos de taller (app móvil) ----------
/** Usuario con área MECÁNICOS (mecánico o supervisor) que NO es editor de Operaciones:
 *  puede ingresar equipos a la nave, reportar hallazgos y marcar actividades de su OT (sql/taller_hallazgos.sql). */
export const esMecanicoTaller = (u = usuarioActivo.value) => Boolean(u && u.rol !== 'admin'
  && ['subadmin', 'admin'].includes(permisosDe(u).mecanicos) && permisosDe(u).mec_modo !== 'chofer'
  && !['subadmin', 'admin'].includes(nivelEnArea('operaciones', u)));
/** Guarda para acciones del taller que también puede hacer el mecánico. */
const editorTaller = () => esMecanicoTaller() || soloEditor();
const SQL_HALLAZGOS = 'Falta ejecutar sql/taller_hallazgos.sql y sql/taller_inspeccion.sql en Supabase (SQL Editor → Run).';
/** Revisan inspecciones / hallazgos y arman la OT: Admin o Subadmin (Operaciones) y Admin / Subadmin del área Administración. */
export const puedeGestionarHallazgos = () => isAdmin.value || isSubadmin.value
  || ['subadmin', 'admin'].includes(nivelEnArea('administracion'));
const soloGestor = () => {
  if (puedeGestionarHallazgos()) return true;
  alert('Acción no permitida: requiere Admin o Subadmin de Operaciones o del área Administración.');
  return false;
};

// ---------- Guardar ----------
const quien = () => { const u = usuarioActivo.value; return (u && (u.nombre || u.usuario)) || ''; };
const evento = (rep, ev) => [...(rep.historial || []), { fecha: new Date().toISOString(), quien: quien(), ...ev }];
const ahoraHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const avisoError = (err, accion) => {
  const m = errMsg(err);
  if (/bd_taller_reparaciones|schema cache|does not exist|reparacion_id/i.test(m)) { faltaTablaTaller.value = true; alert(SQL_AVISO); }
  else if (/bd_taller_rep_nave_unica/i.test(m)) alert('Falta ejecutar el SQL de "hasta 4 equipos por nave" (sql/taller_naves_4.sql). Mientras tanto la base solo deja 1 equipo por nave.');
  else if (/nave_llena|duplicate|unique/i.test(m)) alert('Esa nave ya está llena (otro PC/celular ingresó un equipo). Se actualizó la vista.');
  else alert(`No se pudo ${accion}: ` + m);
};

const insertarRep = async (payload) => {
  const [fila] = await sb(supabaseClient.from(TABLA_TALLER).insert([{ ...payload, creado_por: quien() }]).select());
  const r = mapRep(fila);
  dbReparaciones.value.push(r);
  return r;
};
const actualizarRep = async (rep, cambios) => {
  await sb(supabaseClient.from(TABLA_TALLER).update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', rep.id));
  Object.assign(rep, mapRep({ ...rep, ...cambios }));
};
/** Cambia la disponibilidad del equipo en el Inventario (no detiene la acción si falla). */
const fijarDisponibilidad = async (afi, valor) => {
  const eq = equipoDe(afi);
  if (!eq) return;
  try {
    if (esMecanicoTaller()) {
      // el mecánico no edita el inventario: solo puede dejarlo "En Mantencion" al ingresarlo (función de sql/taller_hallazgos.sql)
      if (valor !== 'En Mantencion') return;
      await sb(supabaseClient.rpc('frc_mec_en_mantencion', { p_afi: String(eq.afi) }));
    } else await sb(supabaseClient.from(TABLA_INVENTARIO).update({ disponibilidad: valor }).eq('id', eq.id));
    eq.disponibilidad = valor;
  } catch (err) { console.warn('[Taller] No se pudo cambiar la disponibilidad:', errMsg(err)); }
};

/** Reparación para un ítem del programa (la crea si no existe). */
export const asegurarRepDeItem = async (item) => {
  const existente = repDeItem(item);
  if (existente) return existente;
  return insertarRep({ afi: limpiarAfi(item.afi), programa_id: item.programa_id, programa_item_id: item.id, estado: ESTADO_REP.ESPERA });
};

/** Agrega un AFI a "Equipos reparación sin programa" (sin nave). Devuelve la reparación. */
export const agregarSinPrograma = async (afiTexto) => {
  if (!soloEditor()) return null;
  const eq = equipoDe(String(afiTexto || '').trim());
  if (!eq) { alert(`El AFI "${afiTexto}" no está en el Inventario.`); return null; }
  const activa = repActivaAfi(eq.afi);
  if (activa) {
    alert(`El AFI ${eq.afi} ya está en el taller (${ubicacionRep(activa)}${activa.programa_id ? ' · programa ' + nombreProgId(activa.programa_id) : ' · sin programa'}).`);
    return activa;
  }
  try { return await insertarRep({ afi: eq.afi, programa_id: null, programa_item_id: null, estado: ESTADO_REP.ESPERA }); }
  catch (err) { avisoError(err, 'agregar el equipo'); return null; }
};

/**
 * Ingresa un equipo a una nave. origen = { item } (programa) · { rep } (en espera / faltantes) · { afi } (equipo nuevo, sin programa).
 */
export const ingresarANave = async (nave, origen) => {
  if (!editorTaller()) return false;
  await cargarReparaciones();   // por si otro PC ocupó la nave
  if (!cuposNave(nave)) { alert(`La ${nave} ya tiene ${CAPACIDAD_NAVE} equipos (máximo). Saca uno o usa otra nave.`); return false; }
  try {
    // tras recargar, se usa el registro nuevo (no la copia anterior)
    let rep = origen.rep ? repPorId(origen.rep.id) : null;
    if (origen.item) rep = await asegurarRepDeItem(origen.item);
    if (origen.afi) {
      const eq = equipoDe(String(origen.afi).trim());
      if (!eq) { alert(`El AFI "${origen.afi}" no está en el Inventario.`); return false; }
      rep = repActivaAfi(eq.afi) || await insertarRep({ afi: eq.afi, programa_id: null, programa_item_id: null, estado: ESTADO_REP.ESPERA });
    }
    if (!rep) return false;
    if (rep.estado === ESTADO_REP.EN_NAVE) { alert(`El AFI ${rep.afi} ya está en la ${rep.nave}.`); return false; }
    const eqAntes = equipoDe(rep.afi);
    await actualizarRep(rep, {
      nave, estado: ESTADO_REP.EN_NAVE, fecha_ingreso: new Date().toISOString(), fecha_salida: null,
      // se guarda cómo estaba antes, para poder deshacer con "Sacar por error / prueba"
      historial: evento(rep, { tipo: 'INGRESO', nave, estado_anterior: rep.estado, fecha_salida_anterior: rep.fecha_salida || null, disp_anterior: eqAntes ? (eqAntes.disponibilidad || '') : '' })
    });
    await fijarDisponibilidad(rep.afi, 'En Mantencion');
    return true;
  } catch (err) {
    avisoError(err, 'ingresar el equipo');
    await cargarReparaciones();
    return false;
  }
};

/**
 * Saca un equipo de la nave.
 *  reparado = true  → LISTO: queda DISPONIBLE en el Inventario y REPARADO en el programa.
 *  reparado = false → FALTANTES: se guarda lo que le falta (y opcionalmente se agrega como actividades pendientes en la OT).
 */
export const sacarDeNave = async (rep, { reparado, faltante = '', agregarAOT = true }) => {
  if (!soloEditor()) return false;
  const nave = rep.nave;
  try {
    if (reparado) {
      await actualizarRep(rep, {
        nave: null, estado: ESTADO_REP.LISTO, fecha_salida: new Date().toISOString(), faltante: null,
        historial: evento(rep, { tipo: 'SALIDA', nave, reparado: true })
      });
      const item = itemDeRep(rep);
      if (item && !item.realizado) {
        try { await sb(supabaseClient.from(TABLAS.PROGRAMAS_ITEMS).update({ realizado: true }).eq('id', item.id)); item.realizado = true; }
        catch (err) { alert('El equipo salió, pero no se pudo marcar REPARADO en el programa: ' + errMsg(err)); }
      }
      await fijarDisponibilidad(rep.afi, 'Disponible');
      // OT de esta reparación → CERRADAS (ya no se ofrecen para agregar documentos)
      try { await cerrarOTs(otsDeRep(rep).map(o => o.id), true); } catch (err) { console.warn('[Taller] No se pudieron cerrar las OT:', errMsg(err)); }
    } else {
      const txt = String(faltante || '').trim();
      if (!txt) { alert('Escribe qué le falta al equipo.'); return false; }
      await actualizarRep(rep, {
        nave: null, estado: ESTADO_REP.FALTANTES, fecha_salida: new Date().toISOString(), faltante: txt,
        historial: evento(rep, { tipo: 'SALIDA', nave, reparado: false, faltante: txt })
      });
      if (agregarAOT) await agregarFaltantesAOT(rep, txt);
    }
    return true;
  } catch (err) { avisoError(err, 'sacar el equipo'); return false; }
};

/**
 * SACAR POR ERROR / PRUEBA (solo Admin): deshace el último ingreso a la nave.
 * No marca reparado ni faltantes: el equipo vuelve a como estaba antes de entrar (estado y disponibilidad del Inventario).
 * Si la reparación se había creado solo para ese ingreso (sin OT, sin problemas, sin otros movimientos), se borra.
 */
export const sacarPorError = async (rep) => {
  if (!soloAdmin()) return false;
  if (!confirm(`¿Sacar el AFI ${rep.afi} de la ${rep.nave} POR ERROR / PRUEBA?\n\nNo se marca reparado ni con faltantes: vuelve a como estaba antes de entrar.`)) return false;
  const ingreso = [...(rep.historial || [])].reverse().find(e => e.tipo === 'INGRESO') || {};
  const nave = rep.nave;
  try {
    const sinNadaMas = !otsDeRep(rep).length && !problemasDeRep(rep).length && (rep.historial || []).length <= 1;
    if (sinNadaMas) {
      await sb(supabaseClient.from(TABLA_TALLER).delete().eq('id', rep.id));
      dbReparaciones.value = dbReparaciones.value.filter(r => r.id !== rep.id);
    } else {
      await actualizarRep(rep, {
        nave: null, estado: ingreso.estado_anterior && ingreso.estado_anterior !== ESTADO_REP.EN_NAVE ? ingreso.estado_anterior : ESTADO_REP.ESPERA,
        fecha_ingreso: null, fecha_salida: ingreso.fecha_salida_anterior || null,
        historial: evento(rep, { tipo: 'SALIDA_ERROR', nave })
      });
    }
    if (ingreso.disp_anterior) await fijarDisponibilidad(rep.afi, ingreso.disp_anterior);
    return true;
  } catch (err) { avisoError(err, 'sacar el equipo'); return false; }
};

/** Quita una reparación del taller (solo Admin). Las OT quedan, pero sin enlace. */
export const quitarReparacion = async (rep) => {
  if (!soloAdmin()) return;
  if (rep.estado === ESTADO_REP.EN_NAVE) return alert('Primero saca el equipo de la nave.');
  if (!confirm(`¿Quitar el AFI ${rep.afi} de la lista del taller?\nSus OT no se borran (solo pierden el enlace).`)) return;
  try {
    const ots = otsDeRep(rep);
    if (ots.length) await sb(supabaseClient.from(TABLA_OT).update({ reparacion_id: null }).eq('reparacion_id', rep.id));
    ots.forEach(o => { o.reparacion_id = null; });
    await sb(supabaseClient.from(TABLA_TALLER).delete().eq('id', rep.id));
    dbReparaciones.value = dbReparaciones.value.filter(r => r.id !== rep.id);
  } catch (err) { avisoError(err, 'quitar el equipo'); }
};

// ---------- OT desde el taller ----------
const guardarActividades = async (ot) => {
  await sb(supabaseClient.from(TABLA_OT).update({ actividades: ot.actividades, updated_at: new Date().toISOString() }).eq('id', ot.id));
};
/** Crea una OT enlazada a la reparación (folio manual, tipo CORRECTIVA). */
export const crearOTParaRep = async (rep, { folio, tipo = 'CORRECTIVA', mecanico = '' } = {}, { desdeHallazgos = false } = {}) => {
  if (desdeHallazgos ? !soloGestor() : !soloAdmin()) return null;   // el mecánico no crea OT: la une con una ya creada
  const n = Number(String(folio ?? '').replace(/\D/g, ''));
  if (!n) { alert('Escribe el N° de FOLIO de la OT.'); return null; }
  const repetida = dbOT.value.find(o => Number(o.folio) === n);
  if (repetida) { alert(`Ya existe la OT N° ${n} (AFI ${repetida.afi}). Usa otro folio.`); return null; }
  const ot = otVacia();
  const eq = equipoDe(rep.afi);
  Object.assign(ot, {
    folio: n, fecha: hoyISO(), afi: rep.afi, tipo_mantencion: tipo, mecanico, reparacion_id: rep.id,
    equipo: eq ? eq.tipo : '', marca: eq ? eq.marca : '', modelo: eq ? eq.modelo : '',
    hrs_actual: ''   // 2026-12-02: HRS ACTUAL en blanco: el técnico la escribe a mano en la OT impresa
  });
  // Lo que le faltaba (si volvió a la nave) entra como actividades
  lineas(rep.faltante).slice(0, N_ACTIVIDADES).forEach((t, i) => { ot.actividades[i].descripcion = t; });
  try {
    const [fila] = await sb(supabaseClient.from(TABLA_OT).insert([{ ...payloadOT(ot), creado_por: quien() + ' (taller)' }]).select());
    const nueva = mapOT(fila);
    dbOT.value.unshift(nueva);
    return nueva;
  } catch (err) {
    if (/duplicate|unique/i.test(errMsg(err))) alert(`Ya existe otra OT con el folio ${n}.`);
    else avisoError(err, 'crear la OT');
    return null;
  }
};
/** Enlaza una OT existente (del mismo AFI) a la reparación. */
export const enlazarOTExistente = async (rep, ot) => {
  if (!soloEditor()) return;
  try {
    await sb(supabaseClient.from(TABLA_OT).update({ reparacion_id: rep.id }).eq('id', ot.id));
    ot.reparacion_id = rep.id;
  } catch (err) { avisoError(err, 'enlazar la OT'); }
};
/** OT del AFI que todavía no están enlazadas al taller (cualquier fecha). */
export const otsLibresDelAfi = (afi) => dbOT.value.filter(o => mismoAfi(o.afi, afi) && o.reparacion_id == null && o.estado !== 'ANULADA');

/** Días de margen: una OT creada hasta 7 días antes del inicio del programa también se ofrece. */
const MARGEN_DIAS_OT = 7;
/** Fecha desde la cual una OT se considera "de esta reparación": inicio del programa (o creación de la reparación) − margen. */
export const fechaDesdeOTRep = (rep) => {
  if (!rep) return '';
  const prog = rep.programa_id != null ? obtenerProgObj(rep.programa_id) : null;
  const base = normalizarFecha(prog?.fecha_inicio_programa) || normalizarFecha(rep.created_at) || '';
  if (!base) return '';
  const d = new Date(base + 'T00:00:00');
  d.setDate(d.getDate() - MARGEN_DIAS_OT);
  return d.toISOString().slice(0, 10);
};
/** OT que se ofrecen para unir a una reparación: del mismo AFI, sin enlace, PENDIENTES (no ya registradas en el Historial)
 *  y no anteriores al programa → así no se une por error una OT antigua. */
export const otsLibresDeRep = (rep) => {
  if (!rep) return [];
  const desde = fechaDesdeOTRep(rep);
  return otsLibresDelAfi(rep.afi).filter(o => estadoOT(o) === 'PENDIENTE' && (!desde || !o.fecha || normalizarFecha(o.fecha) >= desde));
};

/** Quita el enlace de una OT con el taller: la OT no se borra, solo deja de contar en el avance de la reparación. */
export const desenlazarOT = async (ot) => {
  if (!soloEditor() || !ot) return false;
  if (!confirm(`¿Quitar la OT N° ${ot.folio} (AFI ${ot.afi}) del taller?\nLa OT no se borra; solo deja de contar en el avance de la reparación.`)) return false;
  try {
    await sb(supabaseClient.from(TABLA_OT).update({ reparacion_id: null }).eq('id', ot.id));
    const enLista = dbOT.value.find(o => o.id === ot.id);
    if (enLista) enLista.reparacion_id = null;
    ot.reparacion_id = null;
    return true;
  } catch (err) { avisoError(err, 'quitar el enlace de la OT'); return false; }
};

/** ELIMINAR inspección completa o fallas sueltas (solo Admin, 2026-11-16 · para pruebas).
 *  Si alguna ya está en una OT, la OT NO se borra (sus actividades quedan); solo se borra la falla. */
export const eliminarHallazgos = async (lista, titulo = '') => {
  if (!soloAdmin() || !lista || !lista.length) return false;
  const enOT = lista.filter(h => h.estado === 'AGREGADO' && h.ot_id != null);
  const msg = `¿ELIMINAR ${titulo || (lista.length === 1 ? 'esta falla' : `estas ${lista.length} fallas`)}?\n\n`
    + lista.slice(0, 8).map(h => `• ${h.item_n ? h.item_n + '. ' : ''}${h.sistema ? h.sistema + ' · ' : ''}${h.descripcion}`).join('\n')
    + (lista.length > 8 ? `\n… y ${lista.length - 8} más` : '')
    + (enOT.length ? `\n\nOJO: ${enOT.length} ya está(n) en una OT. La OT no se borra (elimínala aparte si quieres).` : '')
    + '\n\nEsta acción no se puede deshacer.';
  if (!confirm(msg)) return false;
  try {
    const ids = lista.map(h => h.id);
    await sb(supabaseClient.from(TABLA_PROBLEMAS).delete().in('id', ids));
    dbProblemas.value = dbProblemas.value.filter(h => !ids.some(id => String(id) === String(h.id)));
    hallazgosSinOT.value = problemasPendientes.value.length;
    return true;
  } catch (err) { alert('No se pudo eliminar: ' + errMsg(err)); return false; }
};

/** ELIMINAR OT (solo Admin, 2026-11-16 · para pruebas): borra la OT del taller.
 *  Los hallazgos / inspección que estaban en ella vuelven a "Esperando OT" (no se pierden). */
export const eliminarOTTaller = async (ot) => {
  if (!soloAdmin() || !ot) return false;
  if (!confirm(`¿ELIMINAR definitivamente la OT N° ${ot.folio} (AFI ${ot.afi})?\n\nSe borra la OT con sus actividades, repuestos y firmas.\nLas fallas de la inspección que estaban en ella vuelven a "Esperando OT".\n\nEsta acción no se puede deshacer.`)) return false;
  try {
    const enOT = dbProblemas.value.filter(p => p.ot_id != null && String(p.ot_id) === String(ot.id));
    if (enOT.length) {
      await sb(supabaseClient.from(TABLA_PROBLEMAS).update({ estado: 'PENDIENTE', ot_id: null, respuesta: null, procesado_por: null, procesado_at: null }).eq('ot_id', ot.id));
      enOT.forEach(p => Object.assign(p, { estado: 'PENDIENTE', ot_id: null, respuesta: null }));
    }
    try { await sb(supabaseClient.from('bd_ot_enlaces').delete().eq('ot_id', ot.id)); } catch (_) { /* tabla opcional */ }
    await sb(supabaseClient.from(TABLA_OT).delete().eq('id', ot.id));
    dbOT.value = dbOT.value.filter(o => String(o.id) !== String(ot.id));
    hallazgosSinOT.value = problemasPendientes.value.length;
    return true;
  } catch (err) { alert('No se pudo eliminar la OT: ' + errMsg(err)); return false; }
};

/** Marca / desmarca una actividad como terminada (fecha y hora de término = ahora). */
export const alternarActividad = async (ot, i) => {
  if (esMecanicoTaller()) return alternarActividadMecanico(ot, i);
  if (!soloEditor()) return;
  const a = ot.actividades[i];
  const antes = { ...a };
  if (actividadHecha(a)) { a.f_term = ''; a.h_term = ''; }
  else { a.f_term = hoyISO(); a.h_term = ahoraHHMM(); if (!a.f_inicio) a.f_inicio = hoyISO(); }
  try { await guardarActividades(ot); }
  catch (err) { Object.assign(a, antes); alert('No se pudo guardar la actividad: ' + errMsg(err)); }
};
/** Agrega una actividad en la primera fila libre de la OT. */
export const agregarActividad = async (ot, descripcion, ejecutante = '') => {
  if (!soloAdmin()) return false;   // el mecánico envía "nuevo problema" y el Admin lo agrega
  const t = String(descripcion || '').trim();
  if (!t) return false;
  const i = ot.actividades.findIndex(a => !String(a.descripcion || '').trim());
  if (i < 0) { alert(`La OT N° ${ot.folio} ya tiene las ${N_ACTIVIDADES} actividades del formato. Crea otra OT para seguir.`); return false; }
  Object.assign(ot.actividades[i], { descripcion: t, ejecutante: String(ejecutante || '').trim(), f_inicio: '', h_inicio: '', f_term: '', h_term: '' });   // fechas en blanco: las pone el mecánico
  try { await guardarActividades(ot); return true; }
  catch (err) { Object.assign(ot.actividades[i], { descripcion: '', ejecutante: '', f_inicio: '', h_inicio: '' }); alert('No se pudo agregar: ' + errMsg(err)); return false; }
};
/** Quita una actividad (las de abajo suben una fila). */
export const quitarActividad = async (ot, i) => {
  if (!soloAdmin()) return;
  if (!confirm(`¿Quitar la actividad "${ot.actividades[i].descripcion}"?`)) return;
  const copia = JSON.parse(JSON.stringify(ot.actividades));
  const vacia = Object.fromEntries(Object.keys(ot.actividades[i]).map(k => [k, '']));
  ot.actividades.splice(i, 1);
  ot.actividades.push(vacia);
  try { await guardarActividades(ot); }
  catch (err) { ot.actividades.splice(0, ot.actividades.length, ...copia); alert('No se pudo quitar: ' + errMsg(err)); }
};
/** Guarda el ejecutante escrito en una actividad. */
export const guardarEjecutante = async (ot) => {
  if (!soloEditor()) return;
  try { await guardarActividades(ot); } catch (err) { alert('No se pudo guardar: ' + errMsg(err)); }
};

// ---------- Lo que completa el mecánico en la OT ----------
/** Firmas / personal / nombres de responsables de la OT: RPC frc_ot_responsables (sql/ot_firmas.sql);
 *  si aún no se ejecuta ese SQL, se guarda directo (solo funciona para usuarios de Operaciones). */
export const guardarResponsablesOT = async (otId, cambios) => {
  const r = await supabaseClient.rpc('frc_ot_responsables', { p_ot_id: otId, p_cambios: cambios });
  if (!r.error) return r.data;
  if (/frc_ot_responsables|PGRST202|function/i.test(String(r.error.message || r.error.code || ''))) {
    return sb(supabaseClient.from(TABLA_OT).update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', otId));
  }
  throw r.error;
};
/** Último guardado de la OT en el taller (para mostrar "Guardado ✓"). */
export const guardadoOT = ref({ id: null, hora: '', error: '' });
const SQL_FIRMAS = 'Falta ejecutar sql/taller_firmas_problemas.sql en Supabase (columna firmas de bd_ot y tabla de problemas).';
/**
 * Guarda columnas de la OT: grupo = 'actividades' | 'insumos' | 'personal' | 'pauta' | 'mecanico' | 'supervisor' | 'firmas'.
 * (Se guarda al cambiar cada dato: no hay botón "Guardar").
 */
export const guardarOTTaller = async (ot, ...grupos) => {
  // firmas y nombres de mecánico/supervisor: también los guarda el mecánico de taller / tótem (2026-11-19); el resto solo editores
  const soloFirmas = grupos.length && grupos.every(g => ['firmas', 'personal', 'mecanico', 'supervisor'].includes(g));
  if (!(soloFirmas ? editorTaller() : soloEditor())) return false;
  const cambios = Object.fromEntries(grupos.map(g => [g, ot[g] ?? null]));
  try {
    if (soloFirmas) await guardarResponsablesOT(ot.id, cambios);   // RPC: también para mecánico / tótem (sql/ot_firmas.sql)
    else await sb(supabaseClient.from(TABLA_OT).update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', ot.id));
    guardadoOT.value = { id: ot.id, hora: ahoraHHMM(), error: '' };
    return true;
  } catch (err) {
    const m = errMsg(err);
    guardadoOT.value = { id: ot.id, hora: '', error: m };
    alert((/firmas/i.test(m) ? SQL_FIRMAS + '\n\nDetalle de Supabase: ' : 'No se pudo guardar la OT: ') + m);
    return false;
  }
};
/** Firma (imagen) de la OT. clave = 'mecanico' | 'supervisor' | 'per.0'..'per.3'. */
export const firmaDe = (ot, clave) => {
  if (!ot) return '';
  if (clave.startsWith('per.')) return (ot.personal[Number(clave.slice(4))] || {}).firma || '';
  return (ot.firmas && ot.firmas[clave]) || '';
};
export const fijarFirma = async (ot, clave, dataUrl) => {
  if (clave.startsWith('per.')) {
    ot.personal[Number(clave.slice(4))].firma = dataUrl || '';
    return guardarOTTaller(ot, 'personal');
  }
  ot.firmas = { ...(ot.firmas || {}), [clave]: dataUrl || '' };
  return guardarOTTaller(ot, 'firmas');
};
export const alternarPautaOT = (ot, p) => { ot.pauta = ot.pauta === p ? '' : p; return guardarOTTaller(ot, 'pauta'); };

// ---------- Insumos: ACEITES (filas 1-4 del formato) y REPUESTOS (filas 5 en adelante, se pueden agregar más) ----------
// 2026-11-20: aceite elegido de la lista (ACEITES del Historial) + litros aparte. Se guarda aceite_key / aceite_otro / litros
// y se arma el texto "15W40 CI4 · 12 lts" en x.aceites (lo que sale en la OT impresa).
export const ACEITES_OT = ACEITES_HIST;
export const claveAceite = (x) => x.aceite_key || '';
export const componerAceite = (ot, x) => {
  const k = x.aceite_key || '';
  const nombre = k === 'OTRO' ? String(x.aceite_otro || '').trim().toUpperCase() : ((ACEITES_HIST.find(a => a.key === k) || {}).label || '');
  const lts = String(x.litros ?? '').replace(',', '.').trim();
  x.litros = lts;
  x.aceites = nombre ? (lts ? `${nombre} · ${lts} lts` : nombre) : '';
  return guardarOTTaller(ot, 'insumos');
};
export const elegirAceite = (ot, x, k) => {
  x.aceite_key = k || '';
  if (k !== 'OTRO') x.aceite_otro = '';
  if (!k) x.litros = '';
  return componerAceite(ot, x);
};
const filaInsumoVacia = () => ({ aceites: '', repuestos: '', fecha: '', retira: '' });
export const filasAceites = (ot) => (ot?.insumos || []).slice(0, N_ACEITES);
/** Repuestos: [{ x, i }] con i = índice real en ot.insumos (desde la fila 5). */
export const filasRepuestos = (ot) => (ot?.insumos || []).map((x, i) => ({ x, i })).filter(r => r.i >= N_ACEITES && String(r.x.repuestos || '').trim());
/** Agrega un repuesto en la primera fila libre (desde la 5) o en una fila nueva al final. */
export const agregarRepuesto = async (ot, { repuesto, fecha, retira }) => {
  if (!soloEditor()) return false;
  const t = String(repuesto || '').trim();
  if (!t) return false;
  while (ot.insumos.length < N_ACEITES) ot.insumos.push(filaInsumoVacia());
  let i = ot.insumos.findIndex((x, k) => k >= N_ACEITES && !String(x.repuestos || '').trim() && !String(x.aceites || '').trim());
  if (i < 0) { ot.insumos.push(filaInsumoVacia()); i = ot.insumos.length - 1; }
  Object.assign(ot.insumos[i], { repuestos: t, fecha: fecha || hoyISO(), retira: String(retira || '').trim() });
  return guardarOTTaller(ot, 'insumos');
};
/** Quita un repuesto (los de abajo suben; nunca toca las filas de aceites). */
export const quitarRepuesto = async (ot, i) => {
  if (!soloEditor() || i < N_ACEITES) return;
  if (!confirm(`¿Quitar el repuesto "${ot.insumos[i].repuestos}"?`)) return;
  ot.insumos.splice(i, 1);
  while (ot.insumos.length < 10) ot.insumos.push(filaInsumoVacia());
  return guardarOTTaller(ot, 'insumos');
};

// ---------- "Enviar nuevo problema para OT" (mecánico → Admin) ----------
export const TABLA_PROBLEMAS = TABLAS.TALLER_PROBLEMAS;
export const dbProblemas = ref([]);
export const faltaTablaProblemas = ref(false);
export const cargarProblemas = async () => {
  try {
    const data = await sb(supabaseClient.from(TABLA_PROBLEMAS).select('*').order('id', { ascending: true }));
    dbProblemas.value = data;
    faltaTablaProblemas.value = false;
    hallazgosSinOT.value = data.filter(p => p.estado === 'PENDIENTE' && p.reparacion_id != null).length;   // las de terreno (sin reparación) no cuentan para el taller
  } catch (err) {
    if (/bd_taller_problemas|schema cache|does not exist/i.test(errMsg(err))) faltaTablaProblemas.value = true;
    else console.warn('[Taller] No se pudieron leer los problemas:', errMsg(err));
  }
};
export const problemasDeRep = (rep) => (rep ? dbProblemas.value.filter(p => String(p.reparacion_id) === String(rep.id) && p.estado !== 'OT_CERRADA') : []);   // OT cerrada: no se muestran (2026-12-07)
export const problemasPendientesRep = (rep) => problemasDeRep(rep).filter(p => p.estado === 'PENDIENTE');
/** Problemas que el Admin aún no procesa (todo el taller). */
export const problemasPendientes = computed(() => dbProblemas.value.filter(p => p.estado === 'PENDIENTE' && p.reparacion_id != null));

export const enviarProblema = async (rep, ot, texto) => {
  if (!soloEditor()) return false;
  const t = String(texto || '').trim();
  if (!t) return false;
  try {
    const [fila] = await sb(supabaseClient.from(TABLA_PROBLEMAS).insert([{
      reparacion_id: rep.id, ot_id: ot ? ot.id : null, afi: rep.afi, nave: rep.nave || null, descripcion: t, reportado_por: quien(), estado: 'PENDIENTE'
    }]).select());
    dbProblemas.value.push(fila);
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert((/bd_taller_problemas|schema cache|does not exist/i.test(m) ? SQL_FIRMAS + '\nSi ya lo ejecutaste, actualiza la página con Ctrl + F5.\n\nDetalle de Supabase: ' : 'No se pudo enviar: ') + m);
    return false;
  }
};
/** Admin: agrega el problema como actividad de la OT (texto editable). */
export const agregarProblemaAOT = async (prob, ot, texto) => {
  if (!soloAdmin()) return false;
  if (!ot) { alert('La reparación no tiene OT. Primero une o crea la OT.'); return false; }
  if (!(await agregarActividad(ot, texto || prob.descripcion, ''))) return false;
  return marcarProblema(prob, 'AGREGADO', `Agregado a la OT ${ot.folio}`, ot.id);
};
export const rechazarProblema = async (prob) => {
  if (!soloGestor()) return false;
  const motivo = prompt('Motivo (opcional, lo verá el mecánico):', '');
  if (motivo === null) return false;
  return marcarProblema(prob, 'RECHAZADO', motivo);
};
const marcarProblema = async (prob, estado, respuesta, otId = null) => {
  const cambios = { estado, respuesta: respuesta || null, procesado_por: quien(), procesado_at: new Date().toISOString(), ...(otId ? { ot_id: otId } : {}) };
  try { await sb(supabaseClient.from(TABLA_PROBLEMAS).update(cambios).eq('id', prob.id)); Object.assign(prob, cambios); return true; }
  catch (err) { alert('No se pudo actualizar: ' + errMsg(err)); return false; }
};

// ---------- HALLAZGOS (2026-11-13): el mecánico reporta por ítem → el Admin crea la OT ----------
// Se guardan en bd_taller_problemas (columnas nuevas en sql/taller_hallazgos.sql).
//   estado: PENDIENTE (esperando OT) · AGREGADO (está en una OT) · RECHAZADO (descartado)
export const SISTEMAS_HALLAZGO = ['MOTOR', 'ELÉCTRICO / CONTROL', 'GENERACIÓN', 'HIDRÁULICO', 'REFRIGERACIÓN', 'COMBUSTIBLE', 'ADMISIÓN / ESCAPE', 'TRANSMISIÓN / FRENOS', 'NEUMÁTICO / COMPRESOR', 'CARROCERÍA / ESTRUCTURA', 'OTRO'];
export const ESTADO_HALLAZGO = {
  PENDIENTE: { t: 'Esperando OT', c: 'bg-amber-100 text-amber-800 border-amber-300' },
  AGREGADO: { t: 'En OT', c: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  RECHAZADO: { t: 'Descartado', c: 'bg-slate-100 text-slate-500 border-slate-300' },
  REPARADO: { t: 'Reparada', c: 'bg-sky-100 text-sky-800 border-sky-300' },   // 2026-11-18: cerrada con una intervención (report de reparación)
  OT_CERRADA: { t: 'OT cerrada', c: 'bg-slate-700 text-white border-slate-700' }   // 2026-12-07: su OT se cerró (vuelve a "En OT" si se reabre)
};
export const hallazgoVacio = () => ({ sistema: '', descripcion: '', foto: null, necesita_repuesto: false, repuesto: '', cantidad: '' });
/** Texto de la actividad de la OT que sale de un hallazgo. */
export const textoHallazgo = (h) => [h.sistema ? String(h.sistema).toUpperCase() + ':' : '', String(h.descripcion || '').trim()].filter(Boolean).join(' ');
/** Folio de la OT donde quedó un hallazgo. */
export const otDeHallazgo = (h) => (h && h.ot_id != null ? dbOT.value.find(o => String(o.id) === String(h.ot_id)) || null : null);
/** Hallazgos con repuesto pedido que aún no llega a la fecha / sin fecha (para destacarlos). */
export const repuestoPendiente = (h) => Boolean(h && h.necesita_repuesto && h.estado !== 'RECHAZADO');

/** El mecánico (o Operaciones) reporta un hallazgo de un equipo del taller. foto = File (opcional). */
export const reportarHallazgo = async (rep, form) => {
  if (!editorTaller()) return false;
  const desc = String(form.descripcion || '').trim();
  if (!rep) return false;
  if (!desc) { alert('Describe lo que encontraste malo.'); return false; }
  if (form.necesita_repuesto && !String(form.repuesto || '').trim()) { alert('Escribe qué repuesto se necesita.'); return false; }
  let foto_url = null;
  try {
    if (form.foto) {
      const ext = (String(form.foto.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      foto_url = await subirArchivoStorage(`taller_hallazgos/${limpiarAfi(rep.afi)}_${Date.now()}.${ext}`, form.foto);
    }
  } catch (err) {
    if (!confirm('No se pudo subir la foto (' + errMsg(err) + ').\n¿Enviar el hallazgo sin foto?')) return false;
  }
  const fila = {
    reparacion_id: rep.id, ot_id: null, afi: rep.afi, nave: rep.nave || null, descripcion: desc,
    sistema: form.sistema || null, foto_url, necesita_repuesto: Boolean(form.necesita_repuesto),
    repuesto: form.necesita_repuesto ? String(form.repuesto || '').trim() : null,
    cantidad: form.necesita_repuesto ? String(form.cantidad || '').trim() || null : null,
    reportado_por: quien(), estado: 'PENDIENTE'
  };
  try {
    const [nueva] = await sb(supabaseClient.from(TABLA_PROBLEMAS).insert([fila]).select());
    dbProblemas.value.push(nueva);
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert((/sistema|foto_url|necesita_repuesto|schema cache|column/i.test(m) ? SQL_HALLAZGOS + '\nSi ya lo ejecutaste, actualiza la página.\n\nDetalle: ' : 'No se pudo enviar el hallazgo: ') + m);
    return false;
  }
};

// ---------- INSPECCIÓN DE EQUIPO (2026-11-16) ----------
// El mecánico, al entrar el equipo a la nave, enumera TODAS las fallas y repuestos que faltan.
// Cada ítem = un hallazgo con el mismo inspeccion_id y su N° (item_n). Llega a Operaciones / Administración para armar la OT.
export const itemInspeccionVacio = () => ({ sistema: '', descripcion: '', necesita_repuesto: false, repuesto: '', cantidad: '', foto: null });
/** Envía la inspección completa. items = [{ sistema, descripcion, necesita_repuesto, repuesto, cantidad, foto(File) }]. */
export const enviarInspeccion = async (rep, items, observacion = '') => {
  if (!editorTaller()) return false;
  if (!rep) return false;
  const lista = (items || []).filter(i => String(i.descripcion || '').trim());
  const obs = String(observacion || '').trim();
  if (!lista.length && !obs) { alert('Escribe al menos una falla encontrada.'); return false; }
  const sinRep = lista.findIndex(i => i.necesita_repuesto && !String(i.repuesto || '').trim());
  if (sinRep >= 0) { alert(`Ítem ${sinRep + 1}: escribe qué repuesto se necesita.`); return false; }
  const inspeccion_id = `INS-${rep.id}-${Date.now()}`;
  const yaHay = problemasDeRep(rep).length;
  const filas = [];
  for (const [k, it] of lista.entries()) {
    let foto_url = null;
    if (it.foto) {
      try {
        const ext = (String(it.foto.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        foto_url = await subirArchivoStorage(`taller_hallazgos/${limpiarAfi(rep.afi)}_${Date.now()}_${k + 1}.${ext}`, it.foto);
      } catch (err) { if (!confirm(`No se pudo subir la foto del ítem ${k + 1} (${errMsg(err)}). ¿Seguir sin esa foto?`)) return false; }
    }
    filas.push({
      reparacion_id: rep.id, ot_id: null, afi: rep.afi, nave: rep.nave || null, inspeccion_id, item_n: k + 1,
      descripcion: String(it.descripcion).trim(), sistema: it.sistema || null, foto_url,
      necesita_repuesto: Boolean(it.necesita_repuesto),
      repuesto: it.necesita_repuesto ? String(it.repuesto || '').trim() : null,
      cantidad: it.necesita_repuesto ? String(it.cantidad || '').trim() || null : null,
      reportado_por: quien(), estado: 'PENDIENTE'
    });
  }
  if (obs) filas.push({ reparacion_id: rep.id, ot_id: null, afi: rep.afi, nave: rep.nave || null, inspeccion_id, item_n: filas.length + 1,
    descripcion: obs, sistema: 'OBSERVACIÓN GENERAL', necesita_repuesto: false, reportado_por: quien(), estado: 'PENDIENTE' });
  try {
    const nuevas = await sb(supabaseClient.from(TABLA_PROBLEMAS).insert(filas).select());
    dbProblemas.value.push(...nuevas);
    hallazgosSinOT.value = problemasPendientes.value.length;
    if (!yaHay) {   // primera inspección: queda en la bitácora del equipo
      try { await actualizarRep(rep, { historial: evento(rep, { tipo: 'INSPECCION', nave: rep.nave, items: filas.length }) }); } catch (_) { /* no detiene */ }
    }
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert((/inspeccion_id|item_n|sistema|foto_url|column|schema cache/i.test(m) ? SQL_HALLAZGOS + '\nSi ya los ejecutaste, actualiza la página.\n\nDetalle: ' : 'No se pudo enviar la inspección: ') + m);
    return false;
  }
};
/** Inspecciones de una reparación: [{ id, fecha, por, items: [hallazgos] }] (la más reciente primero). Los hallazgos sueltos van como "Reporte". */
export const inspeccionesDeRep = (rep) => {
  const m = new Map();
  problemasDeRep(rep).forEach(h => {
    const k = h.inspeccion_id || 'H' + h.id;
    if (!m.has(k)) m.set(k, { id: k, esInspeccion: Boolean(h.inspeccion_id), fecha: h.created_at, por: h.reportado_por, items: [] });
    m.get(k).items.push(h);
  });
  return [...m.values()].map(g => ({ ...g, items: g.items.sort((a, b) => (a.item_n || 0) - (b.item_n || 0)) }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
};
/** ¿Ya tiene una inspección? */
export const tieneInspeccion = (rep) => problemasDeRep(rep).some(h => h.inspeccion_id);

/** Pasa los hallazgos elegidos a una OT: actividades + repuestos pedidos. Devuelve cuántos se agregaron. */
const volcarHallazgosEnOT = async (ot, lista, textosOT = {}) => {   // textosOT: { [id hallazgo]: texto de la tarea en la OT } (editable al pasarlo)
  let n = 0;
  const pasados = [];
  for (const h of lista) {
    const i = ot.actividades.findIndex(a => !String(a.descripcion || '').trim());
    if (i < 0) { alert(`La OT N° ${ot.folio} se llenó (${N_ACTIVIDADES} actividades). Los hallazgos restantes quedan pendientes.`); break; }
    Object.assign(ot.actividades[i], { descripcion: String(textosOT[h.id] || '').trim() || textoHallazgo(h), ejecutante: '', f_inicio: '', h_inicio: '', f_term: '', h_term: '' });   // fechas en blanco: las pone el mecánico
    if (h.necesita_repuesto && String(h.repuesto || '').trim()) {
      while (ot.insumos.length < N_ACEITES) ot.insumos.push(filaInsumoVacia());
      let k = ot.insumos.findIndex((x, j) => j >= N_ACEITES && !String(x.repuestos || '').trim() && !String(x.aceites || '').trim());
      if (k < 0) { ot.insumos.push(filaInsumoVacia()); k = ot.insumos.length - 1; }
      Object.assign(ot.insumos[k], { repuestos: [h.cantidad ? h.cantidad + ' x' : '', h.repuesto, h.codigo_repuesto ? '(cód. ' + h.codigo_repuesto + ')' : ''].filter(Boolean).join(' '), fecha: '', retira: '' });
    }
    pasados.push(h);
    n++;
  }
  if (!n) return 0;
  await sb(supabaseClient.from(TABLA_OT).update({ actividades: ot.actividades, insumos: ot.insumos, updated_at: new Date().toISOString() }).eq('id', ot.id));
  for (const h of pasados) await marcarProblema(h, 'AGREGADO', h.nota_admin || `En la OT ${ot.folio}`, ot.id);
  hallazgosSinOT.value = problemasPendientes.value.length;
  return n;
};

/** Admin: crea UNA OT nueva con los hallazgos elegidos (queda enlazada al equipo / reparación). */
export const crearOTDesdeHallazgos = async (rep, lista, form, textosOT = {}) => {
  if (!soloGestor()) return null;
  if (!lista.length) { alert('Marca al menos un hallazgo.'); return null; }
  const ot = await crearOTParaRep(rep, form, { desdeHallazgos: true });
  if (!ot) return null;
  try { await volcarHallazgosEnOT(ot, lista, textosOT); }
  catch (err) { alert(`Se creó la OT N° ${ot.folio}, pero no se pudieron pasar los hallazgos: ` + errMsg(err)); }
  return ot;
};
/** Admin: agrega los hallazgos elegidos a una OT que ya existe. */
export const agregarHallazgosAOT = async (ot, lista, textosOT = {}) => {
  if (!soloGestor()) return 0;
  if (!ot) { alert('Elige la OT.'); return 0; }
  if (!lista.length) { alert('Marca al menos un hallazgo.'); return 0; }
  try { return await volcarHallazgosEnOT(ot, lista, textosOT); }
  catch (err) { alert('No se pudieron agregar a la OT: ' + errMsg(err)); return 0; }
};
/** Admin: nota y fecha aprox. del repuesto (las ve el mecánico en su carta). */
export const guardarNotaHallazgo = async (h, nota, fecha) => {
  if (!soloGestor()) return false;
  const cambios = { nota_admin: String(nota || '').trim() || null, fecha_aprox_repuesto: fecha || null, nota_at: new Date().toISOString() };
  try { await sb(supabaseClient.from(TABLA_PROBLEMAS).update(cambios).eq('id', h.id)); Object.assign(h, cambios); return true; }
  catch (err) {
    const m = errMsg(err);
    alert((/nota_admin|fecha_aprox|column|schema cache/i.test(m) ? SQL_HALLAZGOS + '\n\nDetalle: ' : 'No se pudo guardar la nota: ') + m);
    return false;
  }
};

/** EDITAR HALLAZGO (2026-11-17): mecánicos y Admin corrigen el texto mientras espera OT (función frc_hallazgo_editar de sql/taller_editar.sql). */
const SQL_EDITAR = 'Falta ejecutar sql/taller_editar.sql en Supabase (SQL Editor → Run).';
export const puedeEditarHallazgo = (h) => Boolean(h && h.estado === 'PENDIENTE' && (puedeGestionarHallazgos() || esMecanicoTaller()));
export const editarHallazgo = async (h, f) => {
  const desc = String(f.descripcion || '').trim();
  if (!desc) { alert('La descripción no puede quedar vacía.'); return false; }
  if (f.necesita_repuesto && !String(f.repuesto || '').trim()) { alert('Escribe qué repuesto se necesita.'); return false; }
  const args = { p_id: h.id, p_sistema: f.sistema || null, p_descripcion: desc, p_necesita_repuesto: Boolean(f.necesita_repuesto),
    p_repuesto: f.necesita_repuesto ? String(f.repuesto || '').trim() : null, p_cantidad: f.necesita_repuesto ? String(f.cantidad || '').trim() || null : null, p_quien: quien() };
  try {
    const fila = await sb(supabaseClient.rpc('frc_hallazgo_editar', args));
    Object.assign(h, fila && typeof fila === 'object' ? fila : { sistema: args.p_sistema, descripcion: desc, necesita_repuesto: args.p_necesita_repuesto, repuesto: args.p_repuesto, cantidad: args.p_cantidad });
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert(/frc_hallazgo_editar|function|schema cache/i.test(m) ? SQL_EDITAR : 'No se pudo guardar: ' + m);
    return false;
  }
};
/** DETALLE DEL TRABAJO (2026-11-17): el mecánico describe lo que hizo en cada actividad de la OT. Queda solo en el sistema (no se imprime). */
export const guardarDetalleActividad = async (ot, i, texto) => {
  const a = ot.actividades[i];
  try {
    const act = await sb(supabaseClient.rpc('frc_mec_actividad_detalle', { p_ot_id: ot.id, p_idx: i, p_detalle: String(texto || '').trim(), p_quien: quien() }));
    Object.assign(a, act && typeof act === 'object' ? act : { detalle_mec: String(texto || '').trim(), detalle_por: String(quien()).toUpperCase(), detalle_at: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) });
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert(/frc_mec_actividad_detalle|function|schema cache/i.test(m) ? SQL_EDITAR : 'No se pudo guardar el detalle: ' + m);
    return false;
  }
};

// ---------- Report por ítem de la OT (2026-11-20 · sql/taller_reporte_item.sql) ----------
// Igual que el report de terreno, por cada ítem: personal, fechas/horas, horómetro, ART y bloqueo con fotos, descripción.
// Firmas: todavía no (se agregan cuando se implementen).
const SQL_REPORTE_ITEM = 'Falta ejecutar sql/taller_reporte_item.sql en Supabase (SQL Editor → Run).';
export const reporteItemVacio = (ot, a) => {
  const r = a?.reporte || {};
  const eq = buscarEquipoPorAfi(ot?.afi) || {};
  return {
    personal: Array.isArray(r.personal) && r.personal.length ? [...r.personal]
      : String(a?.ejecutante || '').split(',').map(x => x.trim()).filter(Boolean).length ? String(a.ejecutante).split(',').map(x => x.trim().toUpperCase()).filter(Boolean)
      : [String(quien() || '').toUpperCase()],
    fecha_inicio: r.fecha_inicio || a?.f_inicio || hoyISO(), hora_inicio: r.hora_inicio || a?.h_inicio || '',
    fecha_termino: r.fecha_termino || a?.f_term || hoyISO(), hora_termino: r.hora_termino || a?.h_term || '',
    horometro: r.horometro ?? (eq.horometroActual ? String(eq.horometroActual) : ''),
    uso_art: Boolean(r.uso_art), art_fotos: [...(r.art_fotos || [])],
    bloqueo: Boolean(r.bloqueo), bloqueo_foto: r.bloqueo_foto || '',
    descripcion: r.descripcion || a?.detalle_mec || '',
    terminada: actividadHecha(a)
  };
};
/** Qué falta para dar el ítem por terminado. */
export const faltaReporteItem = (f) => {
  const x = [];
  if (!(f.personal || []).some(p => String(p).trim())) x.push('Personal');
  if (!f.fecha_inicio || !f.hora_inicio) x.push('Fecha y hora de inicio');
  if (!f.fecha_termino || !f.hora_termino) x.push('Fecha y hora de término');
  if (f.fecha_inicio && f.hora_inicio && f.fecha_termino && f.hora_termino && `${f.fecha_termino}T${f.hora_termino}` < `${f.fecha_inicio}T${f.hora_inicio}`) x.push('El término no puede ser antes del inicio');
  if (!String(f.descripcion || '').trim()) x.push('Descripción del trabajo');
  if (f.uso_art && (f.art_fotos || []).filter(Boolean).length < 2) x.push('Fotos de las 2 hojas del ART');
  if (f.bloqueo && !f.bloqueo_foto) x.push('Foto del registro de bloqueo');
  return x;
};
export const subirFotoItem = async (ot, file, cual) => {
  const { comprimirImagen } = await import('../inventario/fotos-equipo.js');
  const blob = await comprimirImagen(file, 1600, 0.82);
  const nombre = `taller_items/${limpiarAfi(ot.afi).replace(/[^\w-]/g, '')}_OT${ot.folio || ot.id}_${cual}_${Date.now()}.jpg`;
  return subirArchivoStorage(nombre, new File([blob], nombre.split('/').pop(), { type: 'image/jpeg' }));
};
export const guardarReporteItem = async (ot, i, f) => {
  if (f.terminada) { const falta = faltaReporteItem(f); if (falta.length) { alert('Para dar el ítem por terminado falta:\n• ' + falta.join('\n• ')); return false; } }
  const reporte = {
    personal: (f.personal || []).map(p => String(p).trim().toUpperCase()).filter(Boolean),
    fecha_inicio: f.fecha_inicio || '', hora_inicio: f.hora_inicio || '', fecha_termino: f.fecha_termino || '', hora_termino: f.hora_termino || '',
    horometro: String(f.horometro || '').trim(), uso_art: Boolean(f.uso_art), art_fotos: f.uso_art ? (f.art_fotos || []).filter(Boolean) : [],
    bloqueo: Boolean(f.bloqueo), bloqueo_foto: f.bloqueo ? (f.bloqueo_foto || '') : '', descripcion: String(f.descripcion || '').trim()
  };
  try {
    const act = await sb(supabaseClient.rpc('frc_mec_actividad_reporte', { p_ot_id: ot.id, p_idx: i, p_reporte: reporte, p_terminada: Boolean(f.terminada), p_quien: quien() }));
    if (act && typeof act === 'object') Object.assign(ot.actividades[i], act);
    else Object.assign(ot.actividades[i], { reporte, f_term: f.terminada ? reporte.fecha_termino : '', h_term: f.terminada ? reporte.hora_termino : '' });   // sin señal: queda en la cola
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert(/frc_mec_actividad_reporte|function|schema cache/i.test(m) ? SQL_REPORTE_ITEM : 'No se pudo guardar el report: ' + m);
    return false;
  }
};

/** El mecánico marca / desmarca una actividad de la OT (función frc_mec_actividad de sql/taller_hallazgos.sql). */
const alternarActividadMecanico = async (ot, i) => {
  const a = ot.actividades[i];
  const antes = { ...a };
  const hecha = !actividadHecha(a);
  if (hecha) { a.f_term = hoyISO(); a.h_term = ahoraHHMM(); } else { a.f_term = ''; a.h_term = ''; }
  try {
    const act = await sb(supabaseClient.rpc('frc_mec_actividad', { p_ot_id: ot.id, p_idx: i, p_hecha: hecha, p_quien: quien() }));
    if (act && typeof act === 'object') Object.assign(a, act);
  } catch (err) {
    Object.assign(a, antes);
    const m = errMsg(err);
    alert(/frc_mec_actividad|function/i.test(m) ? SQL_HALLAZGOS : 'No se pudo guardar: ' + m);
  }
};

const lineas = (txt) => String(txt || '').split(/\r?\n/).map(s => s.replace(/^[\s•\-*·]+/, '').trim()).filter(Boolean);
/** Agrega lo que falta como actividades pendientes en la OT principal (las que no estén ya). */
const agregarFaltantesAOT = async (rep, txt) => {
  const ot = otPrincipal(rep);
  if (!ot) return;
  const yaEstan = new Set(ot.actividades.filter(a => !actividadHecha(a)).map(a => String(a.descripcion || '').trim().toUpperCase()));
  let cambio = false;
  for (const t of lineas(txt)) {
    if (yaEstan.has(t.toUpperCase())) continue;
    const i = ot.actividades.findIndex(a => !String(a.descripcion || '').trim());
    if (i < 0) break;
    Object.assign(ot.actividades[i], { descripcion: t, f_inicio: '', f_term: '', h_term: '' });
    cambio = true;
  }
  if (cambio) { try { await guardarActividades(ot); } catch (err) { alert('Se guardó lo que falta, pero no se pudo agregar a la OT: ' + errMsg(err)); } }
};
/** Texto sugerido para "¿qué le falta?" = actividades pendientes de la OT. */
export const faltanteSugerido = (rep) => pendientesRep(rep).map(x => '- ' + x.a.descripcion.trim()).join('\n');

// ---------- Enlace desde el módulo OT ----------
/**
 * Opciones para enlazar una OT a una reparación según su AFI:
 *  ítems de programas de REPARACIÓN con ese AFI · reparaciones sin programa · agregar a "sin programa".
 */
export const opcionesEnlaceOT = (afi) => {
  if (!afi) return [];
  const out = [];
  dbProgramasCalendarios.value.filter(p => carpetaDe(p) === 'REPARACION')
    .sort((a, b) => (programaVigente(b) - programaVigente(a)) || ini(b).localeCompare(ini(a)))
    .forEach(p => obtenerItemsPrograma(p.id).filter(i => mismoAfi(limpiarAfi(i.afi), limpiarAfi(afi))).forEach(i => {
      const rep = repDeItem(i);
      out.push({
        valor: 'item:' + i.id,
        etiqueta: `Programa ${nombreProg(p)} · ${naveItem(i)} plan. · ${formatDateForDisplay(i.fecha_inicio)} al ${formatDateForDisplay(i.fecha_fin)}${rep ? ' · ' + ubicacionRep(rep) : ''}${i.realizado ? ' · ✓ reparado' : ''}`,
        repId: rep ? rep.id : null
      });
    }));
  dbReparaciones.value.filter(r => r.programa_id == null && mismoAfi(r.afi, limpiarAfi(afi)))
    .forEach(r => out.push({ valor: 'rep:' + r.id, etiqueta: `Equipos reparación sin programa · ${ubicacionRep(r)}`, repId: r.id }));
  if (!out.some(o => o.valor.startsWith('rep:') && repPorId(o.repId)?.estado !== ESTADO_REP.LISTO)) {
    out.push({ valor: 'nueva', etiqueta: '+ Agregar a "Equipos reparación sin programa"', repId: null });
  }
  return out;
};
/** Al crear una OT: opción del programa de reparación VIGENTE donde está su AFI (y aún no reparado), o null. */
export const sugerenciaEnlaceOT = (ot) => {
  if (!ot || !ot.afi || ot.reparacion_id != null) return null;
  for (const p of dbProgramasCalendarios.value.filter(p => carpetaDe(p) === 'REPARACION' && programaVigente(p))) {
    const item = obtenerItemsPrograma(p.id).find(i => mismoAfi(limpiarAfi(i.afi), limpiarAfi(ot.afi)) && !i.realizado);
    if (item) return { valor: 'item:' + item.id, programa: nombreProg(p) };
  }
  return null;
};

/** Valor del selector para la OT abierta. */
export const valorEnlaceOT = (ot) => {
  if (!ot || ot.reparacion_id == null) return '';
  const rep = repPorId(ot.reparacion_id);
  if (!rep) return '';
  return rep.programa_item_id != null ? 'item:' + rep.programa_item_id : 'rep:' + rep.id;
};
/** Aplica la opción elegida a la OT (crea la reparación si hace falta). Si la OT ya está guardada, guarda el enlace al tiro. */
export const enlazarOT = async (ot, valor) => {
  if (!soloEditor()) return;
  try {
    let rep = null;
    if (valor.startsWith('item:')) {
      const item = dbProgramasItems.value.find(i => String(i.id) === valor.slice(5));
      if (item) rep = await asegurarRepDeItem(item);
    } else if (valor.startsWith('rep:')) rep = repPorId(valor.slice(4));
    else if (valor === 'nueva') {
      if (!ot.afi) return alert('Primero escribe el AFI de la OT.');
      rep = await agregarSinPrograma(ot.afi);
      if (!rep) return;
    }
    const nuevoId = rep ? rep.id : null;
    if (ot.id) {
      await sb(supabaseClient.from(TABLA_OT).update({ reparacion_id: nuevoId }).eq('id', ot.id));
      const enLista = dbOT.value.find(o => o.id === ot.id); if (enLista) enLista.reparacion_id = nuevoId;
    }
    ot.reparacion_id = nuevoId;
  } catch (err) { avisoError(err, 'enlazar la OT'); }
};
/** Texto corto del enlace de una OT (lista de OT). */
export const etiquetaTallerOT = (ot) => {
  if (!ot || ot.reparacion_id == null) return '';
  const rep = repPorId(ot.reparacion_id);
  if (!rep) return 'Taller';
  return `${rep.programa_id != null ? nombreProgId(rep.programa_id) : 'Sin programa'} · ${ubicacionRep(rep)}`;
};
