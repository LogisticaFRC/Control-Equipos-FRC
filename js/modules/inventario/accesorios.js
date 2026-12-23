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

const { ref, computed } = Vue;
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SQL = 'Falta ejecutar sql/inventario_accesorios.sql en Supabase (columnas categoria y montado_en del inventario).';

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
export const vistaInv = ref('EQUIPOS');   // GENERAL | EQUIPOS | ACCESORIOS  (VEHICULOS = módulo vehiculos)
export const conteosInv = computed(() => {
  const l = dbEquipos.value.filter(e => !esEquipoOtros(e));
  const acc = l.filter(esAccesorio);
  return { GENERAL: l.length, EQUIPOS: l.filter(e => !esVehiculo(e) && !esAccesorio(e)).length, VEHICULOS: l.filter(e => esVehiculo(e) && !esAccesorio(e)).length, ACCESORIOS: acc.length };
});
export const PESTANAS_INV = [
  { k: 'GENERAL', l: 'General', i: 'fa-layer-group' },
  { k: 'EQUIPOS', l: 'Equipos', i: 'fa-boxes-stacked' },
  { k: 'VEHICULOS', l: 'Vehículos', i: 'fa-car-side' },
  { k: 'ACCESORIOS', l: 'Accesorios', i: 'fa-trailer' }
];
export const irPestanaInv = (k) => {
  if (k === 'VEHICULOS') { currentTab.value = 'vehiculos'; return; }
  vistaInv.value = k; currentTab.value = 'inventario';
};
/** ¿Entra en la pestaña actual del Inventario? */
export const enVistaInv = (e) => (vistaInv.value === 'GENERAL' ? true
  : vistaInv.value === 'ACCESORIOS' ? esAccesorio(e)
  : !esVehiculo(e) && !esAccesorio(e));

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
  } catch (err) { alert(/categoria|montado_en|column|schema cache/i.test(errMsg(err)) ? SQL : 'No se pudo guardar: ' + errMsg(err)); return false; }
};
/** Enlaza (o desenlaza con '') un accesorio a un equipo (camión, generador, excavadora…). */
export const enlazarAccesorio = async (acc, afiCamion) => {
  const v = String(afiCamion || '').trim().toUpperCase();
  if (v && mismoAfi(v, acc.afi)) return alert('Un accesorio no se puede enlazar a sí mismo.');
  const cam = v ? dbEquipos.value.find(e => mismoAfi(e.afi, v)) : null;
  if (v && !confirm(`¿Enlazar ${textoEq(acc)} a ${cam ? textoEq(cam) : v}?`)) return;
  if (!v && !confirm(`¿Desenlazar ${textoEq(acc)} de ${acc.montadoEn}?`)) return;
  await guardarCampos(acc, { montado_en: v || null }, { montadoEn: v });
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
