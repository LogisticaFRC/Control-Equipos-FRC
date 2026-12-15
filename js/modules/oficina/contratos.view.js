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
import { dbLocaciones, dbEquipos, dbIntervenciones, dbMovimientos } from '../../core/store.js';
import { mismoAfi, formatDateForDisplay, normalizarFecha } from '../../core/utils.js';
import { claseMantencion } from '../../core/horometros.js';
import { locacionesBajo, equiposDeLocacion, nodo } from '../areas/areas.service.js';
import { listaContratos, contratoDeEquipo, cargarContratos, crearContrato, desactivarContrato, faltaTablaContratos, SQL_CONTRATOS, normContrato, contratoEfectivo, areaIdsDe, esPrincipal, guardarAreasContrato, areasCliente, kContrato } from './contratos.service.js';
import { avisosVeh, cargarVehiculos } from '../vehiculos/vehiculos.service.js';   // documentos con vencimiento (2026-12-15)
import { informeActividades, categoriaDe, CATEGORIAS } from './contratos-informe.js';
import { verDocumento, armandoVer } from '../historial/ver-documento.js';   // PDF de cada actividad (2026-12-15)   // informe PDF de actividades (2026-12-15)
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
    onMounted(() => { cargarConfigCostos(); cargarContratos(); cargarVehiculos().catch(() => {}); });
    const soloMant = ref(true);   // reporte de MANTENCIONES (se puede ver todo lo realizado)
    const nuevo = ref({ nombre: '', cliente: '', areas: [] }), verNuevo = ref(false);
    const crear = async () => { await crearContrato(nuevo.value.nombre, nuevo.value.cliente, nuevo.value.areas || []); nuevo.value = { nombre: '', cliente: '', areas: [] }; verNuevo.value = false; };
    // Áreas que agrupa un contrato manual (ej. GENERADORES Y TORRES = ÁREA ALTA + ÁREA BAJA)
    const editAreas = ref(null);   // { id, areas: [] }
    const abrirAreas = (c) => { editAreas.value = { id: c.contratoId, areas: [...(c.areas || [])] }; };
    const marcarArea = (lista, nombre) => { const i = lista.findIndex(x => kContrato(x) === kContrato(nombre)); if (i >= 0) lista.splice(i, 1); else lista.push(nombre); };
    const tieneArea = (lista, nombre) => (lista || []).some(x => kContrato(x) === kContrato(nombre));
    const guardarAreas = async () => { if (await guardarAreasContrato(editAreas.value.id, editAreas.value.areas)) editAreas.value = null; };
    const anio = ref(new Date().getFullYear());
    const mesSel = ref(new Date().getMonth());   // 0-11
    const abierto = ref(null);                  // id del área
    const buscar = ref('');
    const eqDe = (afi) => dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || null;

    // Contrato de cada registro: el guardado en la mantención; si no tiene, el de la ubicación ACTUAL del equipo
    // 2026-12-15: si lo guardado es un ÁREA que hoy está dentro de un contrato (ej. ÁREA ALTA → GENERADORES Y TORRES) cuenta en ese contrato
    const regsTodos = computed(() => {
      void configCostos.value;
      return dbIntervenciones.value.filter(r => String(r.fecha || '').startsWith(String(anio.value)))
        .map(r => { const eq = eqDe(r.afi); const guardado = contratoEfectivo(r.contrato); return { r, eq, contrato: guardado || contratoDeEquipo(eq), porUbicacion: !guardado, ...valorRegistro(r, eq) }; })
        .filter(x => x.contrato);
    });
    const regsAnio = computed(() => regsTodos.value.filter(x => !(soloMant.value && verValores.value) || x.tipo.startsWith('Mantención')));   // sin valores: todos los trabajos
    const contratos = computed(() => {
      const nombres = [...listaContratos.value];
      regsAnio.value.forEach(x => { if (!nombres.some(c => c.nombre === x.contrato)) nombres.push({ nombre: x.contrato, cliente: '', manual: true, huerfano: true }); });
      const out = nombres.map(c => {
        const regs = regsAnio.value.filter(x => x.contrato === c.nombre);
        const areaIds = areaIdsDe(c);
        const actuales = areaIds.flatMap(id => locacionesBajo(id)).flatMap(l => equiposDeLocacion(l.id));
        const afis = new Map(); actuales.forEach(e => afis.set(String(e.afi).toUpperCase(), e)); regs.forEach(x => { const k = String(x.r.afi).toUpperCase(); if (!afis.has(k)) afis.set(k, x.eq || { afi: x.r.afi, tipo: '' }); });
        const porMes = MESES.map((_, i) => { const k = `${anio.value}-${String(i + 1).padStart(2, '0')}`; const l = regs.filter(x => mes(x.r) === k); return { n: l.length, total: l.reduce((s2, x) => s2 + x.valor, 0) }; });
        const [empresa, area] = c.manual ? [c.cliente || 'CONTRATO', c.nombre] : c.nombre.split(' › ');
        const avisos = avisosVeh.value.filter(a => actuales.some(e => mismoAfi(e.afi, a.v.patente)));
        return { id: c.nombre, nombre: c.nombre, manual: c.manual, contratoId: c.id, areas: c.areas || [], areaIds, empresa, area: area || c.nombre, equipos: [...afis.values()], actuales, avisos, regs,
          principal: esPrincipal(empresa + ' ' + c.nombre + ' ' + (c.areas || []).join(' ')), porMes, totalAnio: porMes.reduce((s2, m) => s2 + m.total, 0) };
      });
      const q = up(buscar.value);
      return out.filter(c => !q || up(c.nombre + ' ' + c.empresa).includes(q)).sort((a, b) => (b.manual - a.manual) || b.totalAnio - a.totalAnio || a.nombre.localeCompare(b.nombre));
    });
    const actual = computed(() => contratos.value.find(c => c.id === abierto.value) || null);
    const principales = computed(() => contratos.value.filter(c => c.principal));
    const otros = computed(() => contratos.value.filter(c => !c.principal));
    const nAvisos = (c) => ({ rojo: c.avisos.filter(a => a.rojo).length, ambar: c.avisos.filter(a => !a.rojo).length });

    // ---------- MOVIMIENTOS del contrato (entran a sus áreas o salen de ellas) ----------
    const areaDeLoc = (id) => { let n = nodo(id); while (n && n.tipo !== 'AREA') n = nodo(n.padreId); return n; };
    const movimientosDe = (c) => {
      const ids = new Set(c.areaIds.map(String));
      const nombres = areasCliente.value.filter(a => ids.has(String(a.id))).map(a => up(a.area)).filter(x => x.length > 2);
      const enTexto = (t) => { const u = up(t); return nombres.some(n => u.includes(n)); };
      return dbMovimientos.value.map(m => {
        const a = m.locacionId != null ? areaDeLoc(m.locacionId) : null;
        const entra = (a && ids.has(String(a.id))) || (!a && enTexto(m.destino)), sale = !entra && enTexto(m.origen);
        return entra || sale ? { m, fecha: normalizarFecha(m.fecha) || '', sentido: entra ? 'ENTRA' : 'SALE', eq: eqDe(m.afi) } : null;
      }).filter(Boolean);
    };
    const movsActual = computed(() => (actual.value ? movimientosDe(actual.value).filter(x => x.fecha.startsWith(String(anio.value))) : []));
    const verArea = ref(false);
    // 2026-12-15: valores ($) ocultos hasta apretar "Mostrar valores"
    const verValores = ref(false);
    const met = (m) => (verValores.value ? m.total : m.n);
    const altura = (c, m) => { const mx = Math.max(...c.porMes.map(met)); return mx ? Math.max(met(m) ? 6 : 0, 100 * met(m) / mx) : 0; };
    // ---------- DOCUMENTOS: puestas en marcha e intervenciones del contrato con su PDF ----------
    const filtroDoc = ref('INT');   // INT (todo menos mantenciones) | PEM | MAN | TODO
    const FILTROS_DOC = [['INT', 'Puestas en marcha e intervenciones'], ['PEM', 'Solo puestas en marcha'], ['MAN', 'Mantenciones'], ['TODO', 'Todo']];
    const docsActual = computed(() => {
      const c = actual.value; if (!c) return [];
      const pref = periodoInf.value === 'MES' ? `${anio.value}-${String(mesSel.value + 1).padStart(2, '0')}` : String(anio.value);
      return regsTodos.value.filter(x => x.contrato === c.nombre && String(x.r.fecha || '').startsWith(pref))
        .map(x => ({ ...x, cat: categoriaDe(x.r) }))
        .filter(x => filtroDoc.value === 'TODO' || (filtroDoc.value === 'INT' ? x.cat.k !== 'MAN' : x.cat.k === filtroDoc.value))
        .sort((a, b) => String(b.r.fecha).localeCompare(String(a.r.fecha)));
    });
    const tieneDoc = (r) => Boolean(r.linkDrive || r.linkArt || r.linkBloqueo);
    const tecnicosDe = (r) => [r.mec1, r.mec2, r.mec3, r.mec4].filter(Boolean).join(', ');

    // ---------- INFORME PDF DE ACTIVIDADES (puestas en marcha, mantenciones, reparaciones, movimientos, documentos) ----------
    const periodoInf = ref('MES');   // MES | ANIO
    const generandoInf = ref(false);
    const descargarInforme = async () => {
      const c = actual.value; if (!c) return;
      const pref = periodoInf.value === 'MES' ? `${anio.value}-${String(mesSel.value + 1).padStart(2, '0')}` : String(anio.value);
      const regs = regsTodos.value.filter(x => x.contrato === c.nombre && String(x.r.fecha || '').startsWith(pref)).sort((a, b) => String(a.r.fecha).localeCompare(String(b.r.fecha)));
      const movs = movimientosDe(c).filter(x => x.fecha.startsWith(pref)).sort((a, b) => a.fecha.localeCompare(b.fecha));
      generandoInf.value = true;
      try {
        await informeActividades({ c, regs, movs, periodo: periodoInf.value === 'MES' ? `${MESES[mesSel.value]} ${anio.value}` : `Año ${anio.value}`, ubic: (e) => (nodo(e.locacionId) || {}).nombre || '' });
      } catch (e) { alert('No se pudo generar el informe: ' + (e && e.message || e)); }
      finally { generandoInf.value = false; }
    };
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
    return { verValores, met, altura, filtroDoc, FILTROS_DOC, docsActual, tieneDoc, tecnicosDe, verDocumento, armandoVer, principales, otros, nAvisos, movsActual, verArea, periodoInf, generandoInf, descargarInforme, editAreas, abrirAreas, marcarArea, tieneArea, guardarAreas, areasCliente, soloMant, nuevo, verNuevo, crear, desactivarContrato, faltaTablaContratos, SQL_CONTRATOS, descargarMes, generandoPDF, MESES, anio, anios, mesSel, abierto, buscar, contratos, actual, filasEquipo, detalleMes, totMes, resumenMes, fmt$, FUENTE, fFecha: formatDateForDisplay };
  },
  template: /* html */ `
<div class="space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div><h2 class="text-2xl font-black text-slate-800"><i class="fa-solid fa-file-contract text-cyan-600 mr-2"></i>Contratos</h2>
      <p class="text-xs text-slate-500">Oficina Técnica · lo realizado a los equipos de cada contrato por mes y su valor (OC o estimado).</p></div>
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <button @click="verValores = !verValores" :class="['px-3 py-1.5 rounded-lg font-bold border', verValores ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-white text-slate-600']"><i :class="['fa-solid mr-1', verValores ? 'fa-eye-slash' : 'fa-sack-dollar']"></i>{{ verValores ? 'Ocultar valores' : 'Mostrar valores' }}</button>
      <label v-if="verValores" class="flex items-center gap-1 font-bold text-slate-600 bg-white border rounded-lg px-2 py-1.5"><input type="checkbox" v-model="soloMant" class="accent-cyan-600">Solo mantenciones</label>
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
    <div class="basis-full"><span class="font-bold text-slate-600">Agrupar áreas de clientes (opcional)</span> <span class="text-slate-400">· ej. GENERADORES Y TORRES = ÁREA ALTA + ÁREA BAJA</span>
      <div class="mt-1 flex flex-wrap gap-1.5"><label v-for="a in areasCliente" :key="a.id" :class="['flex items-center gap-1 border rounded-lg px-2 py-1 cursor-pointer', tieneArea(nuevo.areas, a.nombre) ? 'bg-cyan-50 border-cyan-400 font-bold' : 'bg-white']"><input type="checkbox" :checked="tieneArea(nuevo.areas, a.nombre)" @change="marcarArea(nuevo.areas, a.nombre)" class="accent-cyan-600">{{ a.nombre }}</label></div></div>
    <p class="text-[11px] text-slate-500 basis-full">Los contratos aparecen en el formulario de mantención (campo Contrato). Las áreas de clientes de Áreas y Locaciones ya son contratos.</p>
  </div>
  <!-- CUADROS DE CONTRATOS -->
  <template v-if="!actual">
  <section v-for="sec in [{ k: 'P', t: 'CODELCO DET · cliente principal', l: principales }, { k: 'O', t: principales.length ? 'Otros contratos' : 'Contratos', l: otros }]" :key="sec.k" v-show="sec.l.length" :class="['rounded-2xl', sec.k === 'P' ? 'bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 p-4' : '']">
    <h3 :class="['font-black uppercase mb-3 flex items-center gap-2', sec.k === 'P' ? 'text-amber-800 text-base' : 'text-slate-600 text-sm']"><i :class="['fa-solid', sec.k === 'P' ? 'fa-star text-amber-500' : 'fa-layer-group text-slate-400']"></i>{{ sec.t }} <span class="text-xs font-bold text-slate-400">({{ sec.l.length }})</span></h3>
  <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
    <button v-for="c in sec.l" :key="c.id" @click="abierto = c.id" class="text-left bg-white rounded-2xl border shadow-sm hover:shadow-md hover:border-cyan-400 transition overflow-hidden">
      <div class="bg-slate-900 text-white px-4 py-3 flex items-start gap-2"><div class="flex-1"><div class="text-[10px] uppercase tracking-widest text-cyan-300">{{ c.empresa }}</div><div class="text-lg font-black">{{ c.area }}</div></div>
        <span v-if="c.manual" class="text-[9px] font-bold bg-cyan-500 text-slate-900 rounded px-1.5 py-0.5">CONTRATO</span>
        <span v-if="nAvisos(c).rojo" class="text-[9px] font-bold bg-rose-500 text-white rounded px-1.5 py-0.5" title="Documentos vencidos de equipos del contrato"><i class="fa-solid fa-bell mr-0.5"></i>{{ nAvisos(c).rojo }}</span>
        <span v-if="nAvisos(c).ambar" class="text-[9px] font-bold bg-amber-400 text-slate-900 rounded px-1.5 py-0.5" title="Documentos por vencer"><i class="fa-solid fa-bell mr-0.5"></i>{{ nAvisos(c).ambar }}</span>
        <span v-if="c.contratoId" @click.stop="desactivarContrato({ id: c.contratoId, nombre: c.nombre })" class="text-slate-400 hover:text-rose-400 px-1" title="Quitar de la lista"><i class="fa-solid fa-xmark"></i></span></div>
      <div class="p-4 space-y-3">
        <div v-if="c.areas.length" class="flex flex-wrap gap-1"><span v-for="a in c.areas" :key="a" class="text-[9px] font-bold bg-slate-100 text-slate-600 rounded px-1.5 py-0.5"><i class="fa-solid fa-folder mr-0.5 text-slate-400"></i>{{ a.split(' › ').pop() }}</span></div>
        <div class="flex justify-between text-xs"><span class="text-slate-500"><i class="fa-solid fa-gears mr-1"></i>{{ c.equipos.length }} equipo(s)</span><span class="text-slate-500">{{ c.regs.length }} trabajo(s) en {{ anio }}</span></div>
        <div class="flex items-end gap-1 h-14">
          <div v-for="(m, i) in c.porMes" :key="i" class="flex-1 flex flex-col items-center justify-end h-full" :title="MESES[i] + ': ' + (verValores ? fmt$(m.total) + ' · ' : '') + m.n + ' trabajo(s)'">
            <div class="w-full rounded-t bg-cyan-500" :style="{ height: altura(c, m) + '%' }"></div>
            <span class="text-[8px] text-slate-400 mt-0.5">{{ MESES[i][0] }}</span>
          </div>
        </div>
        <div class="flex justify-between items-baseline border-t pt-2"><span class="text-[10px] uppercase font-bold text-slate-500">{{ verValores ? 'Total' : 'Trabajos' }} {{ anio }}</span><span class="text-xl font-black text-slate-800">{{ verValores ? fmt$(c.totalAnio) : c.regs.length }}</span></div>
      </div>
    </button>

  </div>
  </section>
    <p v-if="!contratos.length" class="bg-white rounded-2xl border p-8 text-center text-slate-400">No hay contratos: crea empresas y áreas de clientes en Áreas y Locaciones.</p>
  </template>

  <!-- DETALLE DE UN CONTRATO -->
  <template v-else>
    <div class="bg-slate-900 text-white rounded-2xl px-5 py-4 flex flex-wrap items-center gap-4">
      <div><div class="text-[10px] uppercase tracking-widest text-cyan-300">{{ actual.empresa }}</div><div class="text-2xl font-black">{{ actual.area }}</div></div>
      <div class="ml-auto flex gap-3 text-center">
        <div><div class="text-[9px] uppercase text-slate-400">Equipos</div><b class="text-xl">{{ actual.equipos.length }}</b></div>
        <div><div class="text-[9px] uppercase text-slate-400">Trabajos {{ anio }}</div><b class="text-xl">{{ actual.regs.length }}</b></div>
        <div v-if="verValores"><div class="text-[9px] uppercase text-slate-400">Total {{ anio }}</div><b class="text-xl text-[#35ff69]">{{ fmt$(actual.totalAnio) }}</b></div>
      </div>
    </div>

    <!-- 2026-12-15: áreas del contrato · avisos de documentos · informe de actividades · movimientos -->
    <div class="grid lg:grid-cols-3 gap-4">
      <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-2 text-xs">
        <div class="flex items-center gap-2"><h3 class="font-black text-slate-800 uppercase text-sm flex-1"><i class="fa-solid fa-folder-tree text-cyan-600 mr-1"></i>Áreas del contrato</h3>
          <button v-if="actual.contratoId" @click="abrirAreas(actual)" class="px-2 py-1 rounded-lg border font-bold text-cyan-700 hover:bg-cyan-50"><i class="fa-solid fa-pen mr-1"></i>Editar</button></div>
        <template v-if="editAreas && editAreas.id === actual.contratoId">
          <label v-for="a in areasCliente" :key="a.id" class="flex items-center gap-2 py-0.5"><input type="checkbox" :checked="tieneArea(editAreas.areas, a.nombre)" @change="marcarArea(editAreas.areas, a.nombre)" class="accent-cyan-600">{{ a.nombre }}</label>
          <div class="flex gap-2 pt-1"><button @click="guardarAreas" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Guardar</button><button @click="editAreas = null" class="px-3 py-1.5 rounded-lg border font-bold">Cancelar</button></div>
        </template>
        <template v-else>
          <div v-if="actual.areaIds.length" class="flex flex-wrap gap-1.5"><span v-for="a in areasCliente.filter(x => actual.areaIds.map(String).includes(String(x.id)))" :key="a.id" class="bg-slate-100 rounded-lg px-2 py-1 font-bold text-slate-700"><i class="fa-solid fa-folder text-slate-400 mr-1"></i>{{ a.nombre }}</span></div>
          <p v-else class="text-slate-400">{{ actual.contratoId ? 'Sin áreas: aprieta Editar para juntar áreas (ej. ÁREA ALTA + ÁREA BAJA).' : 'Área de cliente de Áreas y Locaciones.' }}</p>
          <p class="text-[10px] text-slate-400">{{ actual.actuales.length }} equipo(s) hoy en estas áreas.</p>
        </template>
      </div>
      <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-2 text-xs">
        <h3 class="font-black text-slate-800 uppercase text-sm"><i class="fa-solid fa-bell text-rose-500 mr-1"></i>Avisos de documentos <span v-if="actual.avisos.length" class="ml-1 px-1.5 rounded bg-rose-100 text-rose-700">{{ actual.avisos.length }}</span></h3>
        <div class="max-h-56 overflow-y-auto divide-y">
          <div v-for="(a, i) in actual.avisos" :key="i" class="py-1.5 flex items-start gap-2"><i :class="['fa-solid mt-0.5', a.tipo === 'DOC' ? 'fa-file-shield' : 'fa-gauge', a.rojo ? 'text-rose-600' : 'text-amber-500']"></i>
            <div class="flex-1"><b class="font-mono text-amber-700">{{ a.v.patente }}</b> <b>{{ a.titulo }}</b><div :class="a.rojo ? 'text-rose-600 font-bold' : 'text-amber-700'">{{ a.detalle }}</div></div></div>
          <p v-if="!actual.avisos.length" class="py-3 text-slate-400"><i class="fa-solid fa-circle-check text-emerald-500 mr-1"></i>Sin documentos vencidos ni por vencer en los equipos del contrato.</p>
        </div>
      </div>
      <div class="bg-slate-900 text-white rounded-2xl shadow-sm p-4 space-y-3 text-xs">
        <h3 class="font-black uppercase text-sm"><i class="fa-solid fa-file-pdf text-[#35ff69] mr-1"></i>Informe de actividades</h3>
        <p class="text-slate-300">Puestas en marcha, mantenciones, reparaciones, inspecciones, conexiones, movimientos y avisos de documentos de los equipos del contrato.</p>
        <div class="flex gap-2"><button v-for="p in [['MES', MESES[mesSel] + ' ' + anio], ['ANIO', 'Año ' + anio]]" :key="p[0]" @click="periodoInf = p[0]" :class="['flex-1 px-2 py-1.5 rounded-lg font-bold border', periodoInf === p[0] ? 'bg-[#35ff69] text-slate-900 border-[#35ff69]' : 'border-slate-600 text-slate-300']">{{ p[1] }}</button></div>
        <button @click="descargarInforme" :disabled="generandoInf" class="w-full px-3 py-2 rounded-lg bg-[#35ff69] text-slate-900 font-black"><i :class="['fa-solid mr-1', generandoInf ? 'fa-spinner fa-spin' : 'fa-file-arrow-down']"></i>Descargar informe PDF</button>
        <p class="text-[10px] text-slate-400">El mes se elige tocando la columna del mes en la tabla de abajo.</p>
      </div>
    </div>

    <div class="bg-white rounded-2xl border shadow-sm overflow-x-auto">
      <table class="w-full text-xs whitespace-nowrap">
        <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2 text-left sticky left-0 bg-slate-800">Equipo</th><th v-for="(m, i) in MESES" :key="i" @click="mesSel = i" :class="['p-2 text-center cursor-pointer', mesSel === i ? 'bg-cyan-600' : '']">{{ m }}</th><th class="p-2 text-right">Total</th></tr></thead>
        <tbody class="divide-y">
          <tr v-for="f in filasEquipo" :key="f.e.afi" class="hover:bg-slate-50">
            <td class="p-2 sticky left-0 bg-white"><b class="font-mono text-amber-700">AFI {{ f.e.afi }}</b> <span class="text-slate-500">{{ f.e.tipo }} {{ f.e.marca }} {{ f.e.modelo }}</span><div class="text-[10px] text-slate-400">{{ f.ubic }}</div></td>
            <td v-for="(m, i) in f.meses" :key="i" @click="mesSel = i" :class="['p-2 text-center cursor-pointer', mesSel === i ? 'bg-cyan-50' : '']">
              <template v-if="m.n"><div v-if="verValores" class="font-mono font-bold">{{ fmt$(m.total) }}</div><div :class="verValores ? 'text-[9px] text-slate-400' : 'font-bold'">{{ m.n }} trab.<i v-if="verValores && m.est" class="fa-solid fa-calculator text-amber-500 ml-1" title="Incluye valor estimado"></i><i v-if="verValores && m.sinoc" class="fa-solid fa-circle-exclamation text-rose-500 ml-1" title="Hay reparaciones sin OC"></i></div></template>
              <span v-else class="text-slate-200">·</span>
            </td>
            <td class="p-2 text-right font-mono font-black">{{ verValores ? fmt$(f.total) : f.n }}</td>
          </tr>
          <tr v-if="!filasEquipo.length"><td :colspan="14" class="p-6 text-center text-slate-400">Este contrato no tiene equipos en sus locaciones.</td></tr>
        </tbody>
        <tfoot class="bg-slate-900 text-white font-bold"><tr><td class="p-2 sticky left-0 bg-slate-900 uppercase">Total contrato</td><td v-for="(m, i) in actual.porMes" :key="i" :class="['p-2 text-center font-mono', mesSel === i ? 'text-[#35ff69]' : '']">{{ verValores ? (m.total ? fmt$(m.total) : '—') : (m.n || '—') }}</td><td class="p-2 text-right font-mono text-[#35ff69]">{{ verValores ? fmt$(actual.totalAnio) : actual.regs.length }}</td></tr></tfoot>
      </table>
    </div>

    <!-- 2026-12-15: DOCUMENTOS · puestas en marcha e intervenciones del contrato con su PDF -->
    <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="font-black text-slate-800 uppercase text-sm"><i class="fa-solid fa-folder-open text-cyan-600 mr-1"></i>Documentos · {{ periodoInf === 'MES' ? MESES[mesSel] + ' ' + anio : 'Año ' + anio }} <span class="text-slate-400">({{ docsActual.length }})</span></h3>
        <div class="flex gap-1 ml-auto"><button v-for="p in [['MES', MESES[mesSel]], ['ANIO', 'Año ' + anio]]" :key="p[0]" @click="periodoInf = p[0]" :class="['px-2 py-1 rounded-lg font-bold border', periodoInf === p[0] ? 'bg-slate-900 text-white border-slate-900' : 'text-slate-600']">{{ p[1] }}</button></div>
      </div>
      <div class="flex flex-wrap gap-1.5"><button v-for="f in FILTROS_DOC" :key="f[0]" @click="filtroDoc = f[0]" :class="['px-2.5 py-1 rounded-full font-bold border', filtroDoc === f[0] ? 'bg-cyan-600 text-white border-cyan-600' : 'bg-white text-slate-600']">{{ f[1] }}</button></div>
      <table class="w-full">
        <thead class="bg-slate-100 text-slate-600 text-[10px] uppercase"><tr><th class="p-2 text-left">Fecha</th><th class="p-2 text-left">Equipo</th><th class="p-2 text-left">Actividad</th><th class="p-2 text-left">Detalle</th><th class="p-2 text-left">Técnicos</th><th class="p-2 text-center">Documento</th></tr></thead>
        <tbody class="divide-y">
          <tr v-for="x in docsActual" :key="x.r.id" class="align-top hover:bg-slate-50">
            <td class="p-2 font-mono whitespace-nowrap">{{ fFecha(x.r.fecha) }}</td>
            <td class="p-2 whitespace-nowrap"><b class="font-mono text-amber-700">AFI {{ x.r.afi }}</b> <span class="text-slate-500">{{ x.eq ? x.eq.tipo : x.r.equipo }}</span></td>
            <td class="p-2"><span class="px-1.5 py-0.5 rounded text-[10px] font-bold text-white whitespace-nowrap" :style="{ background: x.cat.c }">{{ x.cat.t }}</span><div class="text-[10px] text-slate-500 mt-0.5">{{ x.r.causa }}{{ x.r.tipoMant && x.r.tipoMant !== x.r.causa ? ' · ' + x.r.tipoMant : '' }}</div></td>
            <td class="p-2 text-slate-600 max-w-md">{{ x.r.causaDetallada || x.r.descripcion }}</td>
            <td class="p-2 text-slate-600">{{ tecnicosDe(x.r) }}</td>
            <td class="p-2 text-center"><button v-if="tieneDoc(x.r)" @click="verDocumento(x.r)" :disabled="armandoVer === x.r.id" class="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold whitespace-nowrap"><i :class="['fa-solid mr-1', armandoVer === x.r.id ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i>Ver PDF</button><span v-else class="text-[10px] text-slate-400">sin documento</span></td>
          </tr>
          <tr v-if="!docsActual.length"><td colspan="6" class="p-6 text-center text-slate-400">Sin documentos de este tipo en el periodo.</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="verValores" class="bg-white rounded-2xl border shadow-sm p-4 space-y-3">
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
    <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-2 text-xs">
      <button @click="verArea = !verArea" class="w-full flex items-center gap-2 text-left"><h3 class="font-black text-slate-800 uppercase text-sm flex-1"><i class="fa-solid fa-truck-arrow-right text-cyan-600 mr-1"></i>Movimientos {{ anio }} <span class="text-slate-400">({{ movsActual.length }})</span></h3><i :class="['fa-solid', verArea ? 'fa-chevron-up' : 'fa-chevron-down']"></i></button>
      <table v-if="verArea" class="w-full">
        <thead class="bg-slate-100 text-slate-600 text-[10px] uppercase"><tr><th class="p-2 text-left">Fecha</th><th class="p-2 text-left">Equipo</th><th class="p-2">Sentido</th><th class="p-2 text-left">Tipo</th><th class="p-2 text-left">Origen → destino</th><th class="p-2 text-left">Estado</th></tr></thead>
        <tbody class="divide-y"><tr v-for="(x, i) in movsActual" :key="i"><td class="p-2 font-mono">{{ fFecha(x.fecha) }}</td><td class="p-2"><b class="font-mono text-amber-700">AFI {{ x.m.afi }}</b> <span class="text-slate-500">{{ x.eq ? x.eq.tipo : '' }}</span></td>
          <td class="p-2 text-center"><span :class="['px-1.5 py-0.5 rounded text-[10px] font-bold', x.sentido === 'ENTRA' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800']">{{ x.sentido }}</span></td>
          <td class="p-2">{{ x.m.tipo }}</td><td class="p-2 text-slate-600">{{ x.m.origen || '—' }} → <b>{{ x.m.destino || '—' }}</b></td><td class="p-2">{{ x.m.estado }}</td></tr>
          <tr v-if="!movsActual.length"><td colspan="6" class="p-4 text-center text-slate-400">Sin movimientos de equipos hacia o desde este contrato en {{ anio }}.</td></tr></tbody>
      </table>
    </div>
  </template>
</div>`
};
