// =====================================================================
// OFICINA TÉCNICA · CONTRATOS (2026-12-03)
// Cada contrato = un ÁREA de un cliente en Áreas y Locaciones (ej. CODELCO › ÁREA ALTA).
// Equipos del contrato = los que hoy están en alguna locación de esa área.
// Por mes: lo realizado a cada equipo según el Historial (mantenciones y reparaciones) y su valor:
//   · si el registro tiene OC → el valor de la OC (módulo OC)
//   · si no tiene OC y es MANTENCIÓN 250 / 500 / 1000 → valor ESTIMADO (filtros + aceites del modelo, Costos de Mantención)
//   · reparación sin OC → $0 "sin OC"
// Solo usuarios del área Oficina Técnica y Admin general (soloMiembros).
// =====================================================================
import { dbLocaciones, dbEquipos, dbIntervenciones } from '../../core/store.js';
import { mismoAfi, formatDateForDisplay } from '../../core/utils.js';
import { claseMantencion } from '../../core/horometros.js';
import { locacionesBajo, equiposDeLocacion, nodo } from '../areas/areas.service.js';
import { listaContratos, contratoDeEquipo, cargarContratos, crearContrato, desactivarContrato, faltaTablaContratos, SQL_CONTRATOS, normContrato } from './contratos.service.js';
import { totalOCMantencion, detalleOCsMantencion } from '../oc/oc.service.js';
import { costoModelo, cargarConfigCostos, configCostos } from '../costos/costos.service.js';

const { ref, computed, onMounted } = Vue;
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esFRC = (n) => /FAST RENTAL|^FRC\b|TALLER|BODEGA/.test(up(n && n.nombre));
const fmt$ = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const mes = (r) => String(r.fecha || '').slice(0, 7);   // 'YYYY-MM'

/** Valor de un registro del Historial. */
export const valorRegistro = (r, eq) => {
  const oc = totalOCMantencion(r);
  const clase = claseMantencion(r);
  const mt = (String(r.tipoHorasMant || r.tipoMant || '').match(/1000|500|250/) || [])[0] || '';
  const tipo = clase ? (clase === 'INTERMEDIA' ? 'Mantención intermedia' : 'Mantención ' + (mt || '')) : 'Reparación';
  if (oc > 0) return { valor: oc, fuente: 'OC', tipo, ocs: detalleOCsMantencion(r).map(d => d.numero) };
  if (clase === 'COMPLETA' && mt && eq) { const c = costoModelo(eq.marca, eq.modelo).por[mt]; return { valor: c ? c.total : 0, fuente: c && c.total ? 'ESTIMADO' : 'SIN VALOR', tipo, ocs: [] }; }
  return { valor: 0, fuente: 'SIN OC', tipo, ocs: [] };
};

export default {
  name: 'ContratosView',
  setup() {
    onMounted(() => { cargarConfigCostos(); cargarContratos(); });
    const soloMant = ref(true);   // reporte de MANTENCIONES (se puede ver todo lo realizado)
    const nuevo = ref({ nombre: '', cliente: '' }), verNuevo = ref(false);
    const crear = async () => { await crearContrato(nuevo.value.nombre, nuevo.value.cliente); nuevo.value = { nombre: '', cliente: '' }; verNuevo.value = false; };
    const anio = ref(new Date().getFullYear());
    const mesSel = ref(new Date().getMonth());   // 0-11
    const abierto = ref(null);                  // id del área
    const buscar = ref('');
    const eqDe = (afi) => dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || null;

    // Contrato de cada registro: el guardado en la mantención; si no tiene, el de la ubicación ACTUAL del equipo
    const regsAnio = computed(() => {
      void configCostos.value;
      return dbIntervenciones.value.filter(r => String(r.fecha || '').startsWith(String(anio.value)))
        .map(r => { const eq = eqDe(r.afi); const guardado = normContrato(r.contrato); return { r, eq, contrato: guardado || contratoDeEquipo(eq), porUbicacion: !guardado, ...valorRegistro(r, eq) }; })
        .filter(x => x.contrato && (!soloMant.value || x.tipo.startsWith('Mantención')));
    });
    const contratos = computed(() => {
      const nombres = [...listaContratos.value];
      regsAnio.value.forEach(x => { if (!nombres.some(c => c.nombre === x.contrato)) nombres.push({ nombre: x.contrato, cliente: '', manual: true, huerfano: true }); });
      const out = nombres.map(c => {
        const regs = regsAnio.value.filter(x => x.contrato === c.nombre);
        const actuales = c.areaId ? locacionesBajo(c.areaId).flatMap(l => equiposDeLocacion(l.id)) : [];
        const afis = new Map(); actuales.forEach(e => afis.set(String(e.afi).toUpperCase(), e)); regs.forEach(x => { const k = String(x.r.afi).toUpperCase(); if (!afis.has(k)) afis.set(k, x.eq || { afi: x.r.afi, tipo: '' }); });
        const porMes = MESES.map((_, i) => { const k = `${anio.value}-${String(i + 1).padStart(2, '0')}`; const l = regs.filter(x => mes(x.r) === k); return { n: l.length, total: l.reduce((s2, x) => s2 + x.valor, 0) }; });
        const [empresa, area] = c.manual ? [c.cliente || 'CONTRATO', c.nombre] : c.nombre.split(' › ');
        return { id: c.nombre, nombre: c.nombre, manual: c.manual, contratoId: c.id, empresa, area: area || c.nombre, equipos: [...afis.values()], regs, porMes, totalAnio: porMes.reduce((s2, m) => s2 + m.total, 0) };
      });
      const q = up(buscar.value);
      return out.filter(c => !q || up(c.nombre + ' ' + c.empresa).includes(q)).sort((a, b) => (b.manual - a.manual) || b.totalAnio - a.totalAnio || a.nombre.localeCompare(b.nombre));
    });
    const actual = computed(() => contratos.value.find(c => c.id === abierto.value) || null);
    const filasEquipo = computed(() => {
      const c = actual.value; if (!c) return [];
      return c.equipos.map(e => {
        const l = c.regs.filter(x => mismoAfi(x.r.afi, e.afi));
        const meses = MESES.map((_, i) => { const k = `${anio.value}-${String(i + 1).padStart(2, '0')}`; const m = l.filter(x => mes(x.r) === k); return { n: m.length, total: m.reduce((s, x) => s + x.valor, 0), est: m.some(x => x.fuente === 'ESTIMADO'), sinoc: m.some(x => x.fuente === 'SIN OC') }; });
        return { e, ubic: (nodo(e.locacionId) || {}).nombre || 'sin ubicación', meses, total: meses.reduce((s, m) => s + m.total, 0), n: l.length };
      }).sort((a, b) => b.total - a.total || String(a.e.afi).localeCompare(String(b.e.afi), undefined, { numeric: true }));
    });
    const detalleMes = computed(() => {
      const c = actual.value; if (!c) return [];
      const k = `${anio.value}-${String(mesSel.value + 1).padStart(2, '0')}`;
      return c.regs.filter(x => mes(x.r) === k).sort((a, b) => String(a.r.fecha).localeCompare(String(b.r.fecha)));
    });
    const totMes = computed(() => detalleMes.value.reduce((s, x) => s + x.valor, 0));
    const resumenMes = computed(() => ({ oc: detalleMes.value.filter(x => x.fuente === 'OC').reduce((s, x) => s + x.valor, 0), est: detalleMes.value.filter(x => x.fuente === 'ESTIMADO').reduce((s, x) => s + x.valor, 0), sinoc: detalleMes.value.filter(x => x.fuente === 'SIN OC').length }));
    const generandoPDF = ref(false);
    const descargarMes = async () => {
      const c = actual.value; if (!c) return;
      const filas = detalleMes.value.map(x => `<tr><td>${formatDateForDisplay(x.r.fecha)}</td><td class="l"><b>AFI ${x.r.afi}</b> ${x.eq ? x.eq.tipo + ' ' + (x.eq.marca || '') + ' ' + (x.eq.modelo || '') : ''}</td><td>${x.tipo}</td><td class="l">${String(x.r.causaDetallada || x.r.causa || '').replace(/</g, '&lt;')}</td><td>${x.ocs.join(', ') || '—'}</td><td>${x.fuente === 'ESTIMADO' ? 'Estimado (sin OC)' : x.fuente}</td><td class="r"><b>${x.valor ? fmt$(x.valor) : '—'}</b></td></tr>`).join('');
      const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'icons/logo-frc-neon.png';
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:0;font-size:11px}.hoja{width:1040px;margin:0 auto}
        .hd{background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:4px solid #35ff69;border-radius:6px}.hd img{height:42px;width:140px;display:block}.hd b{font-size:20px;display:block;text-align:right}.hd span{font-size:9px;letter-spacing:2px;color:#94a3b8;text-transform:uppercase}
        .kp{display:flex;gap:8px;margin:12px 0}.kp div{flex:1;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px 10px;background:#f8fafc}.kp small{display:block;font-size:8px;text-transform:uppercase;color:#64748b;font-weight:700}.kp b{font-size:16px}
        table{width:100%;border-collapse:collapse}th{background:#1e293b;color:#fff;padding:5px 6px 9px;font-size:9px;text-transform:uppercase;text-align:center;vertical-align:top}td{padding:4px 6px 7px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:top;line-height:16px}.l{text-align:left}.r{text-align:right}
        tr.tot td{background:#0f172a;color:#fff;font-size:13px}tr.tot td b{color:#35ff69}.ft{margin-top:10px;font-size:9px;color:#94a3b8;display:flex;justify-content:space-between}</style></head><body><div class="hoja">
        <div class="hd"><img src="${logo}" onerror="this.style.display='none'"><div><span>Oficina Técnica · ${soloMant.value ? 'Mantenciones' : 'Trabajos realizados'} del mes</span><b>${c.nombre} · ${MESES[mesSel.value]} ${anio.value}</b></div></div>
        <div class="kp"><div><small>Trabajos</small><b>${detalleMes.value.length}</b></div><div><small>Con OC</small><b>${fmt$(resumenMes.value.oc)}</b></div><div><small>Estimado (sin OC)</small><b>${fmt$(resumenMes.value.est)}</b></div><div><small>Total del mes</small><b>${fmt$(totMes.value)}</b></div></div>
        <table><tr><th>Fecha</th><th class="l">Equipo</th><th>Trabajo</th><th class="l">Detalle</th><th>OC</th><th>Valor de</th><th class="r">Valor</th></tr>${filas || '<tr><td colspan="7">Sin registros</td></tr>'}
        <tr class="tot"><td colspan="6" class="l">TOTAL ${MESES[mesSel.value].toUpperCase()} ${anio.value}</td><td class="r"><b>${fmt$(totMes.value)}</b></td></tr></table>
        <div class="ft"><span>Fast Rental Chile · valor: OC si existe; si no, estimado de la mantención (filtros + aceites del modelo)</span><span>Generado ${new Date().toLocaleString('es-CL')}</span></div></div></body></html>`;
      generandoPDF.value = true;
      try { const { descargarPDFHtml } = await import('../../core/pdf-html.js'); await descargarPDFHtml(html, `Contrato_${c.nombre}_${MESES[mesSel.value]}_${anio.value}.pdf`.replace(/[^\w.-]+/g, '_')); }
      finally { generandoPDF.value = false; }
    };
    const anios = computed(() => { const a = new Set(dbIntervenciones.value.map(r => Number(String(r.fecha || '').slice(0, 4))).filter(Boolean)); a.add(new Date().getFullYear()); return [...a].sort((x, y) => y - x); });
    const FUENTE = { OC: 'bg-emerald-100 text-emerald-800', ESTIMADO: 'bg-amber-100 text-amber-800', 'SIN OC': 'bg-rose-100 text-rose-700', 'SIN VALOR': 'bg-slate-100 text-slate-500' };
    return { soloMant, nuevo, verNuevo, crear, desactivarContrato, faltaTablaContratos, SQL_CONTRATOS, descargarMes, generandoPDF, MESES, anio, anios, mesSel, abierto, buscar, contratos, actual, filasEquipo, detalleMes, totMes, resumenMes, fmt$, FUENTE, fFecha: formatDateForDisplay };
  },
  template: /* html */ `
<div class="space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div><h2 class="text-2xl font-black text-slate-800"><i class="fa-solid fa-file-contract text-cyan-600 mr-2"></i>Contratos</h2>
      <p class="text-xs text-slate-500">Oficina Técnica · lo realizado a los equipos de cada contrato por mes y su valor (OC o estimado).</p></div>
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <label class="flex items-center gap-1 font-bold text-slate-600 bg-white border rounded-lg px-2 py-1.5"><input type="checkbox" v-model="soloMant" class="accent-cyan-600">Solo mantenciones</label>
      <input v-if="!actual" v-model="buscar" class="border rounded-lg px-2 py-1.5 w-56" placeholder="Buscar contrato…">
      <button v-if="!actual" @click="verNuevo = !verNuevo" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white font-bold"><i class="fa-solid fa-plus mr-1"></i>Nuevo contrato</button>
      <label class="font-bold text-slate-600">Año <select v-model.number="anio" class="border rounded-lg px-2 py-1.5 font-bold"><option v-for="a in anios" :key="a" :value="a">{{ a }}</option></select></label>
      <button v-if="actual" @click="abierto = null" class="px-3 py-1.5 rounded-lg bg-slate-800 text-white font-bold"><i class="fa-solid fa-arrow-left mr-1"></i>Todos los contratos</button>
    </div>
  </div>

  <p v-if="faltaTablaContratos" class="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-3 text-sm font-bold">{{ SQL_CONTRATOS }}</p>
  <div v-if="verNuevo && !actual" class="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
    <label class="block"><span class="font-bold text-slate-600">Nombre del contrato</span><input v-model="nuevo.nombre" class="mt-1 block border rounded-lg px-2 py-1.5 w-56 uppercase" placeholder="Ej. SPOT"></label>
    <label class="block"><span class="font-bold text-slate-600">Cliente (opcional)</span><input v-model="nuevo.cliente" class="mt-1 block border rounded-lg px-2 py-1.5 w-56 uppercase" placeholder="Ej. CODELCO"></label>
    <button @click="crear" :disabled="!nuevo.nombre" class="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-40">Crear</button>
    <p class="text-[11px] text-slate-500 basis-full">Los contratos aparecen en el formulario de mantención (campo Contrato). Las áreas de clientes de Áreas y Locaciones ya son contratos.</p>
  </div>
  <!-- CUADROS DE CONTRATOS -->
  <div v-if="!actual" class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
    <button v-for="c in contratos" :key="c.id" @click="abierto = c.id" class="text-left bg-white rounded-2xl border shadow-sm hover:shadow-md hover:border-cyan-400 transition overflow-hidden">
      <div class="bg-slate-900 text-white px-4 py-3 flex items-start gap-2"><div class="flex-1"><div class="text-[10px] uppercase tracking-widest text-cyan-300">{{ c.empresa }}</div><div class="text-lg font-black">{{ c.area }}</div></div>
        <span v-if="c.manual" class="text-[9px] font-bold bg-cyan-500 text-slate-900 rounded px-1.5 py-0.5">CONTRATO</span>
        <span v-if="c.contratoId" @click.stop="desactivarContrato({ id: c.contratoId, nombre: c.nombre })" class="text-slate-400 hover:text-rose-400 px-1" title="Quitar de la lista"><i class="fa-solid fa-xmark"></i></span></div>
      <div class="p-4 space-y-3">
        <div class="flex justify-between text-xs"><span class="text-slate-500"><i class="fa-solid fa-gears mr-1"></i>{{ c.equipos.length }} equipo(s)</span><span class="text-slate-500">{{ c.regs.length }} trabajo(s) en {{ anio }}</span></div>
        <div class="flex items-end gap-1 h-14">
          <div v-for="(m, i) in c.porMes" :key="i" class="flex-1 flex flex-col items-center justify-end h-full" :title="MESES[i] + ': ' + fmt$(m.total) + ' · ' + m.n + ' trabajo(s)'">
            <div class="w-full rounded-t bg-cyan-500" :style="{ height: (c.totalAnio ? Math.max(m.total ? 6 : 0, 100 * m.total / Math.max(...c.porMes.map(x => x.total))) : 0) + '%' }"></div>
            <span class="text-[8px] text-slate-400 mt-0.5">{{ MESES[i][0] }}</span>
          </div>
        </div>
        <div class="flex justify-between items-baseline border-t pt-2"><span class="text-[10px] uppercase font-bold text-slate-500">Total {{ anio }}</span><span class="text-xl font-black text-slate-800">{{ fmt$(c.totalAnio) }}</span></div>
      </div>
    </button>
    <p v-if="!contratos.length" class="col-span-full bg-white rounded-2xl border p-8 text-center text-slate-400">No hay contratos: crea empresas y áreas de clientes en Áreas y Locaciones.</p>
  </div>

  <!-- DETALLE DE UN CONTRATO -->
  <template v-else>
    <div class="bg-slate-900 text-white rounded-2xl px-5 py-4 flex flex-wrap items-center gap-4">
      <div><div class="text-[10px] uppercase tracking-widest text-cyan-300">{{ actual.empresa }}</div><div class="text-2xl font-black">{{ actual.area }}</div></div>
      <div class="ml-auto flex gap-3 text-center">
        <div><div class="text-[9px] uppercase text-slate-400">Equipos</div><b class="text-xl">{{ actual.equipos.length }}</b></div>
        <div><div class="text-[9px] uppercase text-slate-400">Trabajos {{ anio }}</div><b class="text-xl">{{ actual.regs.length }}</b></div>
        <div><div class="text-[9px] uppercase text-slate-400">Total {{ anio }}</div><b class="text-xl text-[#35ff69]">{{ fmt$(actual.totalAnio) }}</b></div>
      </div>
    </div>

    <div class="bg-white rounded-2xl border shadow-sm overflow-x-auto">
      <table class="w-full text-xs whitespace-nowrap">
        <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2 text-left sticky left-0 bg-slate-800">Equipo</th><th v-for="(m, i) in MESES" :key="i" @click="mesSel = i" :class="['p-2 text-center cursor-pointer', mesSel === i ? 'bg-cyan-600' : '']">{{ m }}</th><th class="p-2 text-right">Total</th></tr></thead>
        <tbody class="divide-y">
          <tr v-for="f in filasEquipo" :key="f.e.afi" class="hover:bg-slate-50">
            <td class="p-2 sticky left-0 bg-white"><b class="font-mono text-amber-700">AFI {{ f.e.afi }}</b> <span class="text-slate-500">{{ f.e.tipo }} {{ f.e.marca }} {{ f.e.modelo }}</span><div class="text-[10px] text-slate-400">{{ f.ubic }}</div></td>
            <td v-for="(m, i) in f.meses" :key="i" @click="mesSel = i" :class="['p-2 text-center cursor-pointer', mesSel === i ? 'bg-cyan-50' : '']">
              <template v-if="m.n"><div class="font-mono font-bold">{{ fmt$(m.total) }}</div><div class="text-[9px] text-slate-400">{{ m.n }} trab.<i v-if="m.est" class="fa-solid fa-calculator text-amber-500 ml-1" title="Incluye valor estimado"></i><i v-if="m.sinoc" class="fa-solid fa-circle-exclamation text-rose-500 ml-1" title="Hay reparaciones sin OC"></i></div></template>
              <span v-else class="text-slate-200">·</span>
            </td>
            <td class="p-2 text-right font-mono font-black">{{ fmt$(f.total) }}</td>
          </tr>
          <tr v-if="!filasEquipo.length"><td :colspan="14" class="p-6 text-center text-slate-400">Este contrato no tiene equipos en sus locaciones.</td></tr>
        </tbody>
        <tfoot class="bg-slate-900 text-white font-bold"><tr><td class="p-2 sticky left-0 bg-slate-900 uppercase">Total contrato</td><td v-for="(m, i) in actual.porMes" :key="i" :class="['p-2 text-center font-mono', mesSel === i ? 'text-[#35ff69]' : '']">{{ m.total ? fmt$(m.total) : '—' }}</td><td class="p-2 text-right font-mono text-[#35ff69]">{{ fmt$(actual.totalAnio) }}</td></tr></tfoot>
      </table>
    </div>

    <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3">
      <div class="flex flex-wrap items-center gap-3">
        <h3 class="font-black text-slate-800 uppercase text-sm"><i class="fa-solid fa-calendar-days text-cyan-600 mr-1"></i>{{ soloMant ? 'Mantenciones' : 'Realizado' }} en {{ MESES[mesSel] }} {{ anio }}</h3>
        <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">Con OC {{ fmt$(resumenMes.oc) }}</span>
        <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-bold">Estimado {{ fmt$(resumenMes.est) }}</span>
        <span v-if="resumenMes.sinoc" class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-xs font-bold">{{ resumenMes.sinoc }} reparación(es) sin OC</span>
        <span class="ml-auto text-lg font-black">{{ fmt$(totMes) }}</span>
        <button @click="descargarMes" :disabled="generandoPDF" class="px-3 py-1.5 rounded-lg bg-slate-900 text-[#35ff69] font-bold text-xs"><i :class="['fa-solid mr-1', generandoPDF ? 'fa-spinner fa-spin' : 'fa-file-arrow-down']"></i>PDF del mes</button>
      </div>
      <table class="w-full text-xs">
        <thead class="bg-slate-100 text-slate-600 text-[10px] uppercase"><tr><th class="p-2 text-left">Fecha</th><th class="p-2 text-left">Equipo</th><th class="p-2 text-left">Trabajo</th><th class="p-2 text-left">Detalle</th><th class="p-2 text-left">OC</th><th class="p-2 text-center">Valor de</th><th class="p-2 text-right">Valor</th></tr></thead>
        <tbody class="divide-y">
          <tr v-for="(x, i) in detalleMes" :key="i" class="align-top">
            <td class="p-2 font-mono">{{ fFecha(x.r.fecha) }}</td>
            <td class="p-2"><b class="font-mono text-amber-700">AFI {{ x.r.afi }}</b> <span class="text-slate-500">{{ x.eq ? x.eq.tipo : '' }}</span></td>
            <td class="p-2 font-bold">{{ x.tipo }}<div v-if="x.porUbicacion" class="text-[9px] font-normal text-slate-400" title="La mantención no tiene contrato guardado: se asignó por la ubicación actual del equipo">por ubicación actual</div></td>
            <td class="p-2 text-slate-600 max-w-md">{{ x.r.causaDetallada || x.r.causa || '' }}</td>
            <td class="p-2 font-mono">{{ x.ocs.join(', ') || '—' }}</td>
            <td class="p-2 text-center"><span :class="['px-1.5 py-0.5 rounded text-[10px] font-bold', FUENTE[x.fuente]]">{{ x.fuente === 'ESTIMADO' ? 'ESTIMADO (sin OC)' : x.fuente }}</span></td>
            <td class="p-2 text-right font-mono font-bold">{{ x.valor ? fmt$(x.valor) : '—' }}</td>
          </tr>
          <tr v-if="!detalleMes.length"><td colspan="7" class="p-6 text-center text-slate-400">Sin trabajos registrados este mes.</td></tr>
        </tbody>
      </table>
      <p class="text-[10px] text-slate-400">Valor: si el registro tiene OC se usa la OC; si no tiene y es mantención 250 / 500 / 1000 se usa el valor estimado (filtros + aceites del modelo, Costos de Mantención); reparación sin OC = $0. Contrato: el guardado en cada mantención (campo Contrato); si no tiene, el de la ubicación actual del equipo.</p>
    </div>
  </template>
</div>`
};
