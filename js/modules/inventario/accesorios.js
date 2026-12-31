// =====================================================================
// INVENTARIO · ACCESORIOS y pestañas del Inventario (2026-12-17)
// Inventario = un solo módulo con 4 pestañas: General (todo) · Equipos · Vehículos · Accesorios.
// ACCESORIO = rampla, cama baja, pluma de camión pluma, semirremolque, carro, tablero de transferencia, estanque,
// transformador, balde, martillo hidráulico, bomba peristáltica… (por el tipo) o marcado a mano
// (BD_INVENTARIO.categoria = 'ACCESORIO' / 'EQUIPO'). Cada accesorio puede ENLAZARSE al equipo donde está
// montado o conectado (BD_INVENTARIO.montado_en = AFI / patente): camión, generador, excavadora… sale en la tarjeta de los dos.
// Requiere sql/inventario_accesorios.sql.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbEquipos, dbIntervenciones, currentTab, soloEditor } from '../../core/store.js';
import { mismoAfi, normalizarFecha, hoyISO } from '../../core/utils.js';
import { TABLA_INVENTARIO, esVehiculo, esEquipoOtros } from './inventario.mapper.js';

const { ref, computed, watch } = Vue;
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SQL = 'Falta ejecutar sql/inventario_accesorios.sql en Supabase (columnas categoria y montado_en del inventario).';
const SQL_USO = 'Falta ejecutar sql/inventario_uso.sql en Supabase (columna uso del inventario: arriendo / uso propio).';

const RE_ACC = /RAMPLA|CAMA ?BAJA|SEMI ?-?RREMOLQUE|REMOLQUE|PLUMA|CARRO|ACCESORIO|BRAZO ARTICULADO|GRUA HIDRAULICA|TABLERO|ESTANQUE|TRANSFORMADOR|BALDE|MARTILLO|PERISTALTICA/;

// ---------- 2026-12-23: TIPOS DE ACCESORIO (lista del "Agregar" y ficha técnica de cada uno) ----------
// clase = qué ficha técnica usa · frec = mantención por defecto (meses) · enlaza = a qué equipos se suele conectar
const RE_CAMION = /CAMION|TRACTO/, RE_GEN = /GENERADOR|GRUPO ?ELECTROGENO|TORRE|COMPRESOR/, RE_MAQ = /EXCAVADORA|RETRO|MINI ?CARGADOR|CARGADOR|BOBCAT|MANIPULADOR|TELESCOPIC/;
export const TIPOS_ACC = [
  { k: 'RAMPLA', l: 'Rampla', clase: 'REMOLQUE', frec: 6, enlaza: RE_CAMION, a: 'camión' },
  { k: 'CAMA BAJA', l: 'Cama baja', clase: 'REMOLQUE', frec: 6, enlaza: RE_CAMION, a: 'camión' },
  { k: 'PLUMA', l: 'Pluma (grúa de camión pluma)', clase: 'PLUMA', frec: 6, enlaza: RE_CAMION, a: 'camión' },
  { k: 'TABLERO TRANSFERENCIA', l: 'Tablero de transferencia', clase: 'TABLERO', frec: 6, enlaza: RE_GEN, a: 'generador' },
  { k: 'ESTANQUE', l: 'Estanque (combustible / agua)', clase: 'ESTANQUE', frec: 12, enlaza: RE_GEN, a: 'equipo' },
  { k: 'TRANSFORMADOR', l: 'Transformador', clase: 'TRANSFORMADOR', frec: 12, enlaza: RE_GEN, a: 'generador' },
  { k: 'BALDE', l: 'Balde (excavadora / minicargador)', clase: 'BALDE', frec: 6, enlaza: RE_MAQ, a: 'máquina' },
  { k: 'MARTILLO HIDRAULICO', l: 'Martillo hidráulico', clase: 'MARTILLO', frec: 3, enlaza: RE_MAQ, a: 'máquina' },
  { k: 'BOMBA PERISTALTICA', l: 'Bomba peristáltica', clase: 'BOMBA', frec: 3, enlaza: RE_GEN, a: 'equipo' },
  { k: 'OTRO', l: 'Otro accesorio (escribir)', clase: 'OTRO', frec: 6, enlaza: null, a: 'equipo' }
];
/** Clase de ficha técnica según el tipo escrito. */
export const claseAccesorio = (e) => {
  const t = up(e && e.tipo);
  return /PLUMA|GRUA|BRAZO/.test(t) ? 'PLUMA' : /RAMPLA|CAMA ?BAJA|REMOLQUE|CARRO/.test(t) ? 'REMOLQUE'
    : /TABLERO/.test(t) ? 'TABLERO' : /ESTANQUE/.test(t) ? 'ESTANQUE' : /TRANSFORMADOR/.test(t) ? 'TRANSFORMADOR'
    : /BALDE/.test(t) ? 'BALDE' : /MARTILLO/.test(t) ? 'MARTILLO' : /PERISTALTICA|BOMBA/.test(t) ? 'BOMBA' : 'OTRO';
};
// ---------- 2026-12-23: USO (arriendo / uso propio) y SECCIONES que se suman en el Inventario General ----------
// BD_INVENTARIO.uso = 'ARRIENDO' | 'PROPIO' (sql/inventario_uso.sql). Sin dato: camionetas = uso propio, el resto = arriendo.
const RE_PROPIO_DEF = /CAMIONETA|PICK ?-?UP|AUTOMOVIL|STATION ?WAGON|FURGON/;
export const usoDe = (e) => {
  const u = up(e && e.uso);
  if (u === 'PROPIO' || u === 'ARRIENDO') return u;
  return esVehiculo(e) && RE_PROPIO_DEF.test(up(e && e.tipo)) ? 'PROPIO' : 'ARRIENDO';
};
export const SECCIONES = [
  { k: 'EQ_ARR', l: 'Equipos · arriendo', i: 'fa-boxes-stacked', cls: 'border-blue-300 bg-blue-50 text-blue-900' },
  { k: 'EQ_PROP', l: 'Equipos · uso propio', i: 'fa-house-chimney', cls: 'border-teal-300 bg-teal-50 text-teal-900' },
  { k: 'EQ_VENTA', l: 'Equipos · venta', i: 'fa-tag', cls: 'border-pink-300 bg-pink-50 text-pink-900' },   // 2026-12-31: estado "En Venta"
  { k: 'VEH_ARR', l: 'Vehículos · arriendo', i: 'fa-truck', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  { k: 'VEH_PROP', l: 'Vehículos · uso propio', i: 'fa-car-side', cls: 'border-orange-300 bg-orange-50 text-orange-900' },
  { k: 'VEH_VENTA', l: 'Vehículos · venta', i: 'fa-tags', cls: 'border-pink-300 bg-pink-50 text-pink-900' },
  { k: 'ACC', l: 'Accesorios', i: 'fa-plug', cls: 'border-indigo-300 bg-indigo-50 text-indigo-900' },
  { k: 'REM', l: 'Ramplas / camas bajas', i: 'fa-trailer', cls: 'border-violet-300 bg-violet-50 text-violet-900' }
];
/** 2026-12-31: en venta = estado (disponibilidad) "Venta". No cuenta como arriendo ni uso propio. */
export const enVenta = (e) => up(e && e.disponibilidad) === 'VENTA';
/** Sección de un equipo (para contar y filtrar). */
export const seccionDe = (e) => (esAccesorio(e) ? (claseAccesorio(e) === 'REMOLQUE' ? 'REM' : 'ACC')
  : enVenta(e) ? (esVehiculo(e) ? 'VEH_VENTA' : 'EQ_VENTA')
  : esVehiculo(e) ? (usoDe(e) === 'PROPIO' ? 'VEH_PROP' : 'VEH_ARR') : (usoDe(e) === 'PROPIO' ? 'EQ_PROP' : 'EQ_ARR'));
// Ticket "contar en Inventario General" de cada sección (se recuerda en este navegador)
const LS_CUENTA = 'frc_inv_cuenta_secciones';
const leerCuenta = () => { try { return JSON.parse(localStorage.getItem(LS_CUENTA) || 'null') || {}; } catch (_) { return {}; } };
export const cuentaSeccion = ref(Object.fromEntries(SECCIONES.map(x => [x.k, leerCuenta()[x.k] !== false])));
export const toggleSeccion = (k) => {
  cuentaSeccion.value = { ...cuentaSeccion.value, [k]: !cuentaSeccion.value[k] };
  try { localStorage.setItem(LS_CUENTA, JSON.stringify(cuentaSeccion.value)); } catch (_) { /* sin almacenamiento */ }
};
export const cuentaEnGeneral = (e) => Boolean(cuentaSeccion.value[seccionDe(e)]);
/** Filtro por sección dentro de una pestaña ('' = todas). */
export const seccionFiltro = ref('');
/** 2026-12-23: cambio rápido de estado desde la tarjeta (clic en el estado). Los accesorios enlazados lo siguen
 *  (en la base lo hace sql/accesorio_sigue_equipo.sql; aquí se refleja en pantalla al tiro). */
export const cambiarEstado = async (e, estado, sel) => {
  if (!estado || estado === e.disponibilidad) return;
  const ok = await guardarCampos(e, { disponibilidad: estado }, { disponibilidad: estado });
  if (!ok) { if (sel) sel.value = e.disponibilidad; return; }
  if (!esAccesorio(e)) dbEquipos.value = dbEquipos.value.map(a => (a.montadoEn && mismoAfi(a.montadoEn, e.afi) ? { ...a, disponibilidad: estado } : a));
};
/** Pasa un equipo / vehículo de arriendo a uso propio o al revés. */
export const cambiarUso = async (e, uso) => {
  if (!confirm(`¿Pasar ${textoEq(e)} a ${uso === 'PROPIO' ? 'USO PROPIO' : 'ARRIENDO'}?`)) return;
  await guardarCampos(e, { uso }, { uso });
};

/** Definición del tipo (por la clase) → frecuencia por defecto, a qué se enlaza. */
export const tipoAccDe = (e) => { const c = claseAccesorio(e); return TIPOS_ACC.find(x => x.clase === c) || TIPOS_ACC[TIPOS_ACC.length - 1]; };
/** ¿Es accesorio? Manda lo marcado a mano; si no, el tipo (un CAMIÓN pluma NO es accesorio: su pluma sí). */
export const esAccesorio = (e) => {
  if (!e) return false;
  const c = up(e.categoria);
  if (c === 'ACCESORIO') return true;
  if (c === 'EQUIPO') return false;
  const t = up(e.tipo);
  return RE_ACC.test(t) && !/CAMION|TRACTO/.test(t);
};
/** Camiones / vehículos donde se puede montar un accesorio. */
export const esCamion = (e) => Boolean(e) && !esAccesorio(e) && (esVehiculo(e) || /CAMION|TRACTO/.test(up(e.tipo)));

// ---------- Pestañas ----------
export const vistaInv = ref('GENERAL');   // al entrar siempre parte en General (2026-12-30) · GENERAL | EQUIPOS | ACCESORIOS  (VEHICULOS = módulo vehiculos)
export const conteosInv = computed(() => {
  const l = dbEquipos.value.filter(e => !esEquipoOtros(e));
  const acc = l.filter(esAccesorio);
  return { GENERAL: l.filter(cuentaEnGeneral).length, EQUIPOS: l.filter(e => !esVehiculo(e) && !esAccesorio(e)).length, VEHICULOS: l.filter(e => esVehiculo(e) && !esAccesorio(e)).length, ACCESORIOS: acc.length };
});
export const PESTANAS_INV = [
  { k: 'GENERAL', l: 'General', i: 'fa-layer-group' },
  { k: 'EQUIPOS', l: 'Equipos', i: 'fa-boxes-stacked' },
  { k: 'VEHICULOS', l: 'Vehículos', i: 'fa-car-side' },
  { k: 'ACCESORIOS', l: 'Accesorios', i: 'fa-trailer' }
];
export const irPestanaInv = (k) => {
  if (k === 'VEHICULOS') { currentTab.value = 'vehiculos'; return; }
  vistaInv.value = k; currentTab.value = 'inventario'; seccionFiltro.value = '';
};
// 2026-12-30: al salir del Inventario se vuelve a General, así la próxima entrada siempre parte ahí.
watch(currentTab, (t) => { if (t !== 'inventario') { vistaInv.value = 'GENERAL'; seccionFiltro.value = ''; } });
// El botón Volver sí devuelve a la pestaña donde se estaba (core/navegacion.js)
(window.__frcNav = window.__frcNav || []).push({
  nombre: 'inventario',
  capturar: () => (currentTab.value === 'inventario' ? { v: vistaInv.value, s: seccionFiltro.value } : null),
  restaurar: (x) => { if (x && x.v && currentTab.value === 'inventario') { vistaInv.value = x.v; seccionFiltro.value = x.s || ''; } }
});
/** ¿Entra en la pestaña actual del Inventario? */
export const enVistaInv = (e) => {
  const en = vistaInv.value === 'GENERAL' ? cuentaEnGeneral(e)   // 2026-12-23: General = solo las secciones con ticket
    : vistaInv.value === 'ACCESORIOS' ? esAccesorio(e)
    : !esVehiculo(e) && !esAccesorio(e);
  return en && (!seccionFiltro.value || seccionDe(e) === seccionFiltro.value);
};

// ---------- Enlaces accesorio ↔ camión ----------
export const camionDe = (acc) => (acc && acc.montadoEn ? dbEquipos.value.find(e => mismoAfi(e.afi, acc.montadoEn)) || { afi: acc.montadoEn, tipo: '', noExiste: true } : null);
export const accesoriosDe = (eq) => (eq && eq.afi ? dbEquipos.value.filter(a => a.montadoEn && mismoAfi(a.montadoEn, eq.afi)) : []);
export const camionesDisponibles = computed(() => dbEquipos.value.filter(esCamion).sort((a, b) => String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true })));
/** 2026-12-23: equipos a los que se puede enlazar un accesorio → { sugeridos (según su tipo), otros }. */
export const equiposParaEnlace = (accOClase) => {
  const def = typeof accOClase === 'string' ? (TIPOS_ACC.find(x => x.clase === accOClase || x.k === accOClase) || TIPOS_ACC[TIPOS_ACC.length - 1]) : tipoAccDe(accOClase);
  const yo = typeof accOClase === 'object' && accOClase ? accOClase.afi : null;
  const l = dbEquipos.value.filter(e => !esAccesorio(e) && !esEquipoOtros(e) && !(yo && mismoAfi(e.afi, yo)))
    .sort((a, b) => String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true }));
  const sug = (e) => (def.enlaza ? def.enlaza.test(up(e.tipo)) || (def.clase === 'REMOLQUE' || def.clase === 'PLUMA' ? esCamion(e) : false) : false);
  return { def, sugeridos: l.filter(sug), otros: l.filter(e => !sug(e)) };
};
export const textoEq = (e) => (e ? `${e.afi}${e.tipo ? ' · ' + e.tipo : ''}${e.marca ? ' ' + e.marca : ''}${e.modelo ? ' ' + e.modelo : ''}` : '');

const guardarCampos = async (e, cambios, localKeys) => {
  if (!soloEditor()) return false;
  try {
    await sb(supabaseClient.from(TABLA_INVENTARIO).update(cambios).eq('id', e.id));
    const i = dbEquipos.value.findIndex(x => x.id === e.id);
    if (i >= 0) dbEquipos.value[i] = { ...dbEquipos.value[i], ...localKeys };
    return true;
  } catch (err) { alert(/\buso\b/i.test(errMsg(err)) ? SQL_USO : /categoria|montado_en|column|schema cache/i.test(errMsg(err)) ? SQL : 'No se pudo guardar: ' + errMsg(err)); return false; }
};
/** Enlaza (o desenlaza con '') un accesorio a un equipo (camión, generador, excavadora…). */
export const enlazarAccesorio = async (acc, afiCamion) => {
  const v = String(afiCamion || '').trim().toUpperCase();
  if (v && mismoAfi(v, acc.afi)) return alert('Un accesorio no se puede enlazar a sí mismo.');
  const cam = v ? dbEquipos.value.find(e => mismoAfi(e.afi, v)) : null;
  if (v && !confirm(`¿Enlazar ${textoEq(acc)} a ${cam ? textoEq(cam) : v}?${cam && cam.disponibilidad ? `\n\nEl accesorio toma el estado del equipo (${cam.disponibilidad}) y lo seguirá cuando el equipo cambie.` : ''}`)) return;
  if (!v && !confirm(`¿Desenlazar ${textoEq(acc)} de ${acc.montadoEn}?`)) return;
  // 2026-12-23: MANDA EL EQUIPO → al enlazar, el accesorio toma su estado (en la base lo hace el trigger de sql/accesorio_sigue_equipo.sql)
  await guardarCampos(acc, { montado_en: v || null }, cam && cam.disponibilidad ? { montadoEn: v, disponibilidad: cam.disponibilidad } : { montadoEn: v });
};
/** Marca a mano un equipo como ACCESORIO o como EQUIPO (gana sobre lo que diga el tipo). */
export const marcarCategoria = async (e, cat) => {
  if (!confirm(cat === 'ACCESORIO' ? `¿Pasar ${textoEq(e)} a Accesorios?` : `¿Sacar ${textoEq(e)} de Accesorios?`)) return;
  const cambios = { categoria: cat }, local = { categoria: cat };
  if (cat !== 'ACCESORIO' && e.montadoEn) { cambios.montado_en = null; local.montadoEn = ''; }
  await guardarCampos(e, cambios, local);
};
export const candidatosAccesorio = computed(() => dbEquipos.value.filter(e => !esAccesorio(e) && !esEquipoOtros(e)).sort((a, b) => String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true })));

// ---------- MANTENCIÓN POR TIEMPO (2026-12-17) ----------
// Plumas / ramplas / camas bajas no tienen horómetro: la mantención va por FECHA (normalmente cada 6 meses).
// Última = el registro de mantención más nuevo del Historial de ese AFI · Próxima = última + frecuencia (ficha.frec_meses, por defecto 6).
export const FREC_MESES_DEFECTO = 6;
const pad2 = (n) => String(n).padStart(2, '0');
export const sumarMeses = (iso, meses) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  const total = (y * 12 + (m - 1)) + Number(meses), ny = Math.floor(total / 12), nm = total % 12;
  return `${ny}-${pad2(nm + 1)}-${pad2(Math.min(d, new Date(ny, nm + 1, 0).getDate()))}`;
};
const RE_MANT = /MANTENCION|PREVENTIVA|SERVICIO/;
export const mantencionesAcc = (e) => dbIntervenciones.value
  .filter(i => mismoAfi(i.afi, e.afi) && RE_MANT.test(up(i.causa + ' ' + i.tipoMant)) && normalizarFecha(i.fecha))
  .sort((a, b) => String(normalizarFecha(b.fecha)).localeCompare(String(normalizarFecha(a.fecha))));
export const mantAccesorio = (e) => {
  const def0 = tipoAccDe(e).frec || FREC_MESES_DEFECTO;   // 2026-12-23: por defecto según el tipo (martillo 3, estanque 12…)
  const fm = e && e.ficha ? e.ficha.frec_meses : undefined;
  const frec = fm === 0 || fm === '0' ? 0 : (Number(fm) || def0);   // 2026-12-23: 0 = SIN MANTENCIÓN
  if (!frec) return { frec: 0, ult: null, ultima: '', proxima: '', dias: null, estado: 'SIN MANTENCIÓN', cls: 'bg-slate-50 border-slate-200', badge: 'bg-slate-300 text-slate-700' };
  const ult = mantencionesAcc(e)[0] || null;
  const ultima = ult ? normalizarFecha(ult.fecha) : '';
  const proxima = ultima ? sumarMeses(ultima, frec) : '';
  const dias = proxima ? Math.round((new Date(proxima + 'T12:00:00') - new Date(hoyISO() + 'T12:00:00')) / 864e5) : null;
  const estado = !ultima ? 'SIN REGISTRO' : dias < 0 ? 'VENCIDA' : dias <= 30 ? 'PRÓXIMA' : 'AL DÍA';
  const cls = { 'SIN REGISTRO': 'bg-slate-50 border-slate-200', VENCIDA: 'bg-rose-50 border-rose-300', 'PRÓXIMA': 'bg-amber-50 border-amber-300', 'AL DÍA': 'bg-emerald-50 border-emerald-300' }[estado];
  const badge = { 'SIN REGISTRO': 'bg-slate-400 text-white', VENCIDA: 'bg-rose-600 text-white', 'PRÓXIMA': 'bg-amber-400 text-slate-900', 'AL DÍA': 'bg-emerald-600 text-white' }[estado];
  return { frec, ult, ultima, proxima, dias, estado, cls, badge };
};
/** Avisos de mantención de accesorios (vencidas primero). */
export const avisosMantAcc = computed(() => dbEquipos.value.filter(esAccesorio).map(e => ({ e, m: mantAccesorio(e) }))
  .filter(x => x.m.estado === 'VENCIDA' || x.m.estado === 'PRÓXIMA').sort((a, b) => a.m.dias - b.m.dias));
const fmtF = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const txtDias = (d) => (d === null ? '' : d < 0 ? `vencida hace ${-d} día(s)` : d === 0 ? 'vence hoy' : `faltan ${d} día(s)`);

// ---------- Componentes ----------
/** <mant-accesorio :e="eq" :grande="bool">: mantención por tiempo (tarjeta del inventario y ficha técnica). */
export const MantAccesorio = {
  name: 'MantAccesorio',
  props: { e: { type: Object, required: true }, grande: { type: Boolean, default: false } },
  emits: ['registrar'],
  template: /* html */ `
<div :class="['rounded-xl p-3 space-y-2 text-xs border', m.cls]" data-mant-acc>
  <div class="flex justify-between items-center font-bold">
    <span><i class="fa-solid fa-calendar-check text-indigo-600"></i> Mantención <span class="text-[10px] text-slate-500 font-semibold">· {{ m.frec ? 'cada ' + m.frec + ' meses' : 'no aplica' }}</span></span>
    <span :class="['px-2 py-0.5 rounded text-[10px] font-bold uppercase', m.badge]">{{ m.estado }}</span>
  </div>
  <p v-if="!m.frec" class="text-[11px] text-center text-slate-500 italic bg-white/60 p-1.5 rounded">Este accesorio no lleva mantención programada.</p>
  <template v-else>
  <div class="grid grid-cols-2 gap-1.5 text-center text-[10px]">
    <div class="bg-white/80 p-1.5 rounded border"><span class="text-slate-500 font-bold block">ÚLTIMA</span><strong class="font-mono text-slate-800">{{ fmtF(m.ultima) || '—' }}</strong></div>
    <div class="bg-white/80 p-1.5 rounded border"><span class="text-slate-500 font-bold block">PRÓXIMA</span><strong :class="['font-mono', m.estado === 'VENCIDA' ? 'text-rose-700' : 'text-emerald-700']">{{ fmtF(m.proxima) || '—' }}</strong></div>
  </div>
  <div class="text-[11px] text-center bg-white/60 p-1 rounded">
    <template v-if="m.ultima"><b>{{ txtDias(m.dias) }}</b><span v-if="grande && m.ult" class="block text-[10px] text-slate-500">Última: {{ m.ult.causa }}{{ m.ult.tipoMant ? ' · ' + m.ult.tipoMant : '' }}</span></template>
    <span v-else class="text-slate-500 italic">Registra la mantención en el Historial para calcular la próxima</span>
  </div>
  </template>
  <button v-if="grande && m.frec" @click="$emit('registrar')" class="w-full px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold"><i class="fa-solid fa-plus-circle mr-1"></i>Registrar mantención</button>
</div>`,
  setup(props) { const m = computed(() => mantAccesorio(props.e)); return { m, fmtF, txtDias }; }
};
/** <conteo-secciones :keys="[...]" :lista="equipos" v-model="filtro">: tarjetas por sección con su cantidad,
 *  el ticket "Contar en Inventario General" y clic para filtrar esa sección (2026-12-23). */
export const ConteoSecciones = {
  name: 'ConteoSecciones',
  props: { keys: { type: Array, required: true }, modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  template: /* html */ `
<div class="grid gap-2" :class="keys.length > 3 ? 'grid-cols-2 md:grid-cols-4' : keys.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'" data-conteo-secciones>
  <div v-for="s in secs" :key="s.k" @click="$emit('update:modelValue', modelValue === s.k ? '' : s.k)"
    :class="['rounded-xl border-2 p-2.5 cursor-pointer transition select-none', s.cls, modelValue === s.k ? 'ring-2 ring-slate-900' : '', cuenta[s.k] ? '' : 'opacity-50']">
    <div class="flex items-center justify-between gap-1">
      <span class="text-[10px] font-black uppercase truncate"><i :class="['fa-solid mr-1', s.i]"></i>{{ s.l }}</span>
      <label @click.stop class="flex items-center gap-1 text-[9px] font-bold whitespace-nowrap cursor-pointer" title="Sumar esta sección en el Inventario General">
        <input type="checkbox" :checked="cuenta[s.k]" @change="toggleSeccion(s.k)" class="w-3.5 h-3.5 accent-slate-900">General</label>
    </div>
    <div class="flex items-end gap-2 mt-1"><b class="text-2xl font-black leading-none">{{ s.n }}</b><span v-if="!s.k.endsWith('_VENTA')" class="text-[10px] font-semibold opacity-80">{{ s.disp }} disponible(s)</span></div>
  </div>
</div>`,
  setup(props) {
    const secs = computed(() => props.keys.map(k => {
      const d = SECCIONES.find(x => x.k === k), l = dbEquipos.value.filter(e => !esEquipoOtros(e) && seccionDe(e) === k);
      return { ...d, n: l.length, disp: l.filter(e => up(e.disponibilidad) === 'DISPONIBLE').length };
    }));
    return { secs, cuenta: cuentaSeccion, toggleSeccion };
  }
};
// 2026-12-30: la tabla por tipo se despliega / contrae; parte contraída y se recuerda en este navegador
const CLAVE_TABLA_INV = 'frc_inv_tabla_tipos';
const tablaTiposAbierta = ref((() => { try { return localStorage.getItem(CLAVE_TABLA_INV) === '1'; } catch { return false; } })());
const alternarTablaTipos = () => { tablaTiposAbierta.value = !tablaTiposAbierta.value; try { localStorage.setItem(CLAVE_TABLA_INV, tablaTiposAbierta.value ? '1' : '0'); } catch { /* sin almacenamiento */ } };
/** <dashboard-inventario>: mini dashboard del Inventario General (2026-12-23). Solo cuenta las secciones con ticket. */
export const DashboardInventario = {
  name: 'DashboardInventario',
  components: { ConteoSecciones },
  template: /* html */ `
<div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3 text-xs" data-dashboard-inv>
  <div class="flex flex-wrap items-center gap-3">
    <p class="font-black text-slate-800 text-sm"><i class="fa-solid fa-chart-pie text-amber-500 mr-1"></i>Inventario General</p>
    <span class="px-3 py-1 rounded-full bg-slate-900 text-white font-bold">Total contado: <b class="text-[#35ff69] text-base">{{ total }}</b></span>
    <span class="text-slate-500">Marca o desmarca <b>General</b> en cada sección para sumarla o quitarla. Clic en una tarjeta para ver solo esa sección.</span>
  </div>
  <conteo-secciones :keys="todas" v-model="filtro"></conteo-secciones>
  <button type="button" @click="alternarTablaTipos" :aria-expanded="tablaTiposAbierta" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border bg-slate-50 hover:bg-slate-100 font-bold text-slate-700" data-tabla-tipos>
    <span><i class="fa-solid fa-table-list text-slate-500 mr-1.5"></i>Detalle por tipo de equipo <span class="font-normal text-slate-500">({{ porTipo.length }} tipos)</span></span>
    <span class="text-blue-700">{{ tablaTiposAbierta ? 'Ocultar' : 'Ver detalle' }}<i :class="['fa-solid ml-1.5', tablaTiposAbierta ? 'fa-chevron-up' : 'fa-chevron-down']"></i></span>
  </button>
  <div v-if="tablaTiposAbierta" class="overflow-x-auto border rounded-xl">
    <table class="w-full text-center whitespace-nowrap">
      <!-- 2026-12-31: primero la flota de ARRIENDO por estado; uso propio y accesorios al final, aparte -->
      <thead class="text-[10px] uppercase text-slate-600">
        <tr class="bg-slate-900 text-white"><th class="p-1.5"></th><th colspan="5" class="p-1.5">Para arriendo y venta</th><th colspan="3" class="p-1.5 bg-teal-700 border-l-[12px] border-white">Aparte</th></tr>
        <tr class="bg-slate-100"><th class="p-2 text-left">Tipo de equipo</th><th class="p-2 text-emerald-700">Disponible</th><th class="p-2 text-sky-700">Trabajando</th><th class="p-2 text-rose-700">Fuera de servicio / reparación</th><th class="p-2 text-blue-800">Total arriendo</th><th class="p-2 text-pink-800">Venta</th>
          <th class="p-2 text-teal-800 bg-teal-50 border-l-[12px] border-white">Uso propio</th><th class="p-2 text-indigo-800 bg-indigo-50">Accesorio</th><th class="p-2">Total general</th></tr></thead>
      <tbody class="divide-y">
        <tr v-for="t in porTipo" :key="t.tipo" class="hover:bg-slate-50">
          <td class="p-2 text-left font-bold text-slate-800">{{ t.tipo }}</td>
          <td class="p-2 text-emerald-700 font-bold">{{ t.disp || '' }}</td><td class="p-2 text-sky-700 font-bold">{{ t.oper || '' }}</td><td class="p-2 text-rose-700 font-bold">{{ t.rep || '' }}</td>
          <td class="p-2 font-black text-blue-800">{{ t.ARRIENDO || '' }}<span v-if="t.tras" class="block text-[9px] font-semibold text-slate-500">{{ t.tras }} en traslado</span></td><td class="p-2 font-bold text-pink-800">{{ t.VENTA || '' }}</td>
          <td class="p-2 font-bold text-teal-800 bg-teal-50 border-l-[12px] border-white">{{ t.PROPIO || '' }}</td><td class="p-2 font-bold text-indigo-800 bg-indigo-50">{{ t.ACC || '' }}</td><td class="p-2 font-black">{{ t.total }}</td>
        </tr>
        <tr v-if="!porTipo.length"><td colspan="9" class="p-4 text-slate-400">Ninguna sección marcada para el Inventario General.</td></tr>
      </tbody>
      <tfoot v-if="porTipo.length" class="bg-slate-900 text-white font-black"><tr>
        <td class="p-2 text-left">TOTAL</td><td class="p-2">{{ tot.disp }}</td><td class="p-2">{{ tot.oper }}</td><td class="p-2">{{ tot.rep }}</td><td class="p-2 text-[#35ff69]">{{ tot.ARRIENDO }}</td><td class="p-2">{{ tot.VENTA }}</td>
        <td class="p-2 bg-teal-700 border-l-[12px] border-white">{{ tot.PROPIO }}</td><td class="p-2 bg-teal-700">{{ tot.ACC }}</td><td class="p-2 bg-teal-700">{{ tot.total }}</td></tr></tfoot>
    </table>
  </div>
</div>`,
  setup() {
    const lista = computed(() => dbEquipos.value.filter(e => !esEquipoOtros(e) && cuentaEnGeneral(e)));
    const porTipo = computed(() => {
      const m = new Map();
      lista.value.forEach(e => {
        const t = up(e.tipo).trim() || 'SIN TIPO', o = m.get(t) || { tipo: t, ARRIENDO: 0, PROPIO: 0, VENTA: 0, ACC: 0, total: 0, disp: 0, oper: 0, rep: 0, tras: 0 };
        o.total++;
        if (esAccesorio(e)) o.ACC++;
        else if (enVenta(e)) o.VENTA++;
        else if (usoDe(e) === 'PROPIO') o.PROPIO++;
        else {   // los estados cuentan SOLO la flota de arriendo
          o.ARRIENDO++;
          const d = up(e.disponibilidad);
          if (d === 'DISPONIBLE') o.disp++; else if (d === 'OPERATIVO') o.oper++; else if (/TRASLADO/.test(d)) o.tras++; else o.rep++;
        }
        m.set(t, o);
      });
      return [...m.values()].sort((a, b) => (b.ARRIENDO + b.VENTA) - (a.ARRIENDO + a.VENTA) || b.total - a.total || a.tipo.localeCompare(b.tipo));
    });
    const tot = computed(() => porTipo.value.reduce((a, t) => { ['ARRIENDO', 'PROPIO', 'VENTA', 'ACC', 'total', 'disp', 'oper', 'rep'].forEach(k => { a[k] += t[k]; }); return a; }, { ARRIENDO: 0, PROPIO: 0, VENTA: 0, ACC: 0, total: 0, disp: 0, oper: 0, rep: 0 }));
    return { todas: SECCIONES.map(x => x.k), filtro: seccionFiltro, total: computed(() => lista.value.length), porTipo, tot, tablaTiposAbierta, alternarTablaTipos };
  }
};
/** <inventario-pestanas>: barra General · Equipos · Vehículos · Accesorios (arriba de Inventario y Vehículos). */
export const InventarioPestanas = {
  name: 'InventarioPestanas',
  template: /* html */ `
<div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-1.5 flex flex-wrap gap-1 text-xs">
  <button v-for="p in PESTANAS_INV" :key="p.k" @click="irPestanaInv(p.k)"
    :class="['flex-1 min-w-[120px] px-3 py-2.5 rounded-xl font-extrabold flex items-center justify-center gap-2 transition', activa(p.k) ? 'bg-slate-900 text-white shadow' : 'text-slate-600 hover:bg-slate-100']">
    <i :class="['fa-solid', p.i, activa(p.k) ? 'text-amber-400' : 'text-slate-400']"></i>Inventario {{ p.l }}
    <span :class="['px-1.5 rounded-full text-[10px]', activa(p.k) ? 'bg-amber-400 text-slate-900' : 'bg-slate-200 text-slate-600']">{{ conteosInv[p.k] }}</span>
  </button>
</div>`,
  setup() {
    const activa = (k) => (k === 'VEHICULOS' ? currentTab.value === 'vehiculos' : currentTab.value === 'inventario' && vistaInv.value === k);
    return { PESTANAS_INV, conteosInv, irPestanaInv, activa };
  }
};
/** <enlace-accesorios :e="equipo" :editar="bool">: en la tarjeta de un accesorio (equipo donde está) o de un equipo (sus accesorios). */
export const EnlaceAccesorios = {
  name: 'EnlaceAccesorios',
  props: { e: { type: Object, required: true }, editar: { type: Boolean, default: false } },
  emits: ['abrir'],
  template: /* html */ `
<div v-if="acc || hijos.length" class="rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-[11px] space-y-1" data-enlace-acc>
  <template v-if="acc">
    <div class="font-bold text-indigo-900"><i class="fa-solid fa-link mr-1"></i>{{ etiqueta }}:</div>
    <div v-if="cam" class="flex items-center gap-1.5">
      <button @click.stop="$emit('abrir', cam)" class="font-mono font-black text-indigo-800 bg-white border border-indigo-200 rounded px-1.5 hover:underline">{{ cam.afi }}</button>
      <span class="text-slate-600 truncate">{{ cam.tipo }} {{ cam.marca }} {{ cam.modelo }}</span>
      <button v-if="editar" @click.stop="enlazarAccesorio(e, '')" class="ml-auto text-rose-600 font-bold" title="Desenlazar"><i class="fa-solid fa-link-slash"></i></button>
    </div>
    <span v-else class="text-slate-400 italic">Sin equipo</span>
    <select v-if="editar" @change="enlazarAccesorio(e, $event.target.value); $event.target.value = ''" class="w-full p-1.5 border rounded bg-white">
      <option value="">{{ cam ? 'Cambiar de ' + opc.def.a + '…' : 'Enlazar a un ' + opc.def.a + '…' }}</option>
      <optgroup v-if="opc.sugeridos.length" :label="'Sugeridos (' + opc.def.a + ')'"><option v-for="c in opc.sugeridos" :key="c.id" :value="c.afi">{{ textoEq(c) }}</option></optgroup>
      <optgroup label="Otros equipos"><option v-for="c in opc.otros" :key="c.id" :value="c.afi">{{ textoEq(c) }}</option></optgroup>
    </select>
  </template>
  <template v-if="hijos.length">
    <div class="font-bold text-indigo-900"><i class="fa-solid fa-trailer mr-1"></i>Accesorios enlazados ({{ hijos.length }}):</div>
    <div class="flex flex-wrap gap-1"><button v-for="a in hijos" :key="a.id" @click.stop="$emit('abrir', a)" class="font-bold text-indigo-800 bg-white border border-indigo-200 rounded px-1.5 py-0.5 hover:underline"><span class="font-mono">{{ a.afi }}</span> · {{ a.tipo }}</button></div>
  </template>
</div>
<div v-else-if="editar && acc0" class="rounded-lg border border-dashed border-indigo-300 p-2 text-[11px]">
  <select @change="enlazarAccesorio(e, $event.target.value); $event.target.value = ''" class="w-full p-1.5 border rounded bg-white">
    <option value="">{{ 'Enlazar a un ' + opc.def.a + '…' }}</option>
    <optgroup v-if="opc.sugeridos.length" :label="'Sugeridos (' + opc.def.a + ')'"><option v-for="c in opc.sugeridos" :key="c.id" :value="c.afi">{{ textoEq(c) }}</option></optgroup>
    <optgroup label="Otros equipos"><option v-for="c in opc.otros" :key="c.id" :value="c.afi">{{ textoEq(c) }}</option></optgroup>
  </select>
</div>`,
  setup(props) {
    const acc0 = computed(() => esAccesorio(props.e));
    const acc = computed(() => acc0.value && props.e.montadoEn);
    const cam = computed(() => camionDe(props.e));
    const hijos = computed(() => accesoriosDe(props.e));
    const opc = computed(() => (acc0.value ? equiposParaEnlace(props.e) : { def: TIPOS_ACC[0], sugeridos: [], otros: [] }));
    const etiqueta = computed(() => (opc.value.def.a === 'camión' ? 'Montado en' : 'Enlazado a'));
    return { acc0, acc, cam, hijos, opc, etiqueta, enlazarAccesorio, textoEq };
  }
};
