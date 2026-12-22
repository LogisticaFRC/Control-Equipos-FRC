// =====================================================================
// PROGRAMAS REPARACIÓN · Pestaña KPI · 2026-12-21 (v2 + Exportar KPI Excel → kpi-reparacion.excel.js)
// PROGRAMADOS (azul) vs NO PROGRAMADOS (violeta): cantidad, % del total, realizados, en taller, días.
// Trabajos realizados: tareas de las OT de taller (hechas / total, ejecutantes) y reportes del Historial
// (causas, mecánicos, horas hombre, reparaciones terminadas) de los equipos del programa en su vigencia.
// Cálculo base en programas.service.js → indicadoresReparacion / estadiaTaller.
// =====================================================================
import * as T from './taller.service.js';
import { indicadoresReparacion } from '../programas/programas.service.js';
import { dbEquipos, dbIntervenciones } from '../../core/store.js';
import { mismoAfi, normalizarFecha } from '../../core/utils.js';

const { ref, computed, onMounted } = Vue;
const fDia = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const r1 = (x) => Math.round(x * 10) / 10;
/** "03:30" → 3.5 · "2,5" → 2.5 */
const horas = (t) => { const s = String(t || '').trim(); if (!s) return 0; const m = s.match(/^(\d+):(\d{1,2})/); if (m) return Number(m[1]) + Number(m[2]) / 60; const n = Number(s.replace(',', '.')); return Number.isFinite(n) && n > 0 && n < 500 ? n : 0; };
const top = (mapa, n = 8) => [...mapa.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n).map(([k, v]) => ({ k, v }));
const sumar = (m, k, v = 1) => { if (!k) return; m.set(k, (m.get(k) || 0) + v); };

export default {
  name: 'KpiReparacionView',
  template: /* html */ `
  <section class="space-y-4">
    <div class="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-center gap-3">
      <p class="font-black text-slate-800"><i class="fa-solid fa-chart-column text-indigo-500 mr-2"></i>KPI · Programa de reparación</p>
      <span v-if="prog" class="text-xs text-slate-500">Vigencia {{ fDia(prog.fecha_inicio_programa) }} al {{ fDia(prog.fecha_termino_programa) }}</span>
      <select v-model="progId" class="ml-auto p-2 border rounded-lg text-sm font-bold bg-slate-50">
        <option v-for="p in T.programasReparacion.value" :key="p.id" :value="String(p.id)">{{ p.nombre_programa || p.mes || ('Programa ' + p.id) }}</option>
      </select>
      <button @click="recargar" class="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold"><i class="fa-solid fa-rotate mr-1"></i>Actualizar</button>
      <button @click="exportar" :disabled="!ind || exportando" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold" title="Excel con el resumen KPI, gráficos, detalle por equipo, entradas, reportes y tareas"><i :class="['fa-solid mr-1', exportando ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i>Exportar KPI (Excel)</button>
    </div>

    <div v-if="!ind" class="bg-white rounded-2xl border p-8 text-center text-slate-400 italic">Sin programa de reparación seleccionado.</div>
    <template v-else>
      <!-- RESUMEN GENERAL + COMPOSICIÓN -->
      <div class="bg-white rounded-2xl border p-4">
        <div class="grid grid-cols-2 md:grid-cols-5 gap-4 mb-3">
          <div><p class="text-[11px] font-black uppercase text-slate-500">Equipos trabajados</p><p class="text-4xl font-black text-slate-900">{{ G.total }}</p></div>
          <div><p class="text-[11px] font-black uppercase text-slate-500">Realizados (todos)</p><p class="text-4xl font-black text-emerald-600">{{ G.reparados }} <span class="text-lg text-emerald-700">· {{ pct(G.reparados, G.total) }}%</span></p></div>
          <div><p class="text-[11px] font-black uppercase text-slate-500">En taller ahora</p><p class="text-4xl font-black text-amber-600">{{ ind.general.enTaller }}</p></div>
          <div><p class="text-[11px] font-black uppercase text-slate-500">Días promedio en taller</p><p class="text-4xl font-black text-slate-800">{{ ind.general.promDias ?? '—' }}</p></div>
          <div><p class="text-[11px] font-black uppercase text-slate-500">Más demorado</p><p class="text-2xl font-black text-rose-700">{{ ind.general.mayor ? 'AFI ' + ind.general.mayor.afi + ' · ' + ind.general.mayor.dias + ' d' : '—' }}</p></div>
        </div>
        <!-- 2026-12-21: PROGRAMADOS vs NO PROGRAMADOS sobre el total -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          <div v-for="b in reparto" :key="b.t" class="rounded-xl border p-3">
            <p class="text-xs font-black text-slate-700 mb-2">{{ b.t }}: <span class="text-lg">{{ b.total }}</span> equipos</p>
            <div class="flex h-8 rounded-lg overflow-hidden text-xs font-black text-white">
              <div class="bg-blue-600 flex items-center justify-center whitespace-nowrap overflow-hidden" :style="{ width: pct(b.p, b.total) + '%' }">{{ b.p ? 'PROG ' + b.p + ' · ' + pct(b.p, b.total) + '%' : '' }}</div>
              <div class="bg-violet-600 flex items-center justify-center whitespace-nowrap overflow-hidden" :style="{ width: pct(b.n, b.total) + '%' }">{{ b.n ? 'NO PROG ' + b.n + ' · ' + pct(b.n, b.total) + '%' : '' }}</div>
            </div>
            <p class="text-[11px] text-slate-500 mt-1"><b class="text-blue-700">{{ b.p }} programados ({{ pct(b.p, b.total) }}%)</b> · <b class="text-violet-700">{{ b.n }} no programados ({{ pct(b.n, b.total) }}%)</b> · {{ b.p ? r1(b.n / b.p) + ' no programado(s) por cada programado' : '' }}</p>
          </div>
        </div>
        <p class="text-[11px] font-bold text-slate-500 mb-1">Composición de los {{ G.total }} equipos</p>
        <div class="flex h-7 rounded-lg overflow-hidden text-[11px] font-black text-white">
          <div v-for="s in segmentos" :key="s.t" v-show="s.n" :class="['flex items-center justify-center whitespace-nowrap overflow-hidden', s.cls]" :style="{ width: pct(s.n, G.total) + '%' }" :title="s.t + ': ' + s.n">{{ pct(s.n, G.total) >= 7 ? pct(s.n, G.total) + '%' : '' }}</div>
        </div>
        <div class="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-xs">
          <span v-for="s in segmentos" :key="s.t" class="flex items-center gap-1.5"><i :class="['w-3 h-3 rounded-sm inline-block', s.cls]"></i>{{ s.t }}: <b>{{ s.n }}</b> ({{ pct(s.n, G.total) }}%)</span>
        </div>
      </div>

      <!-- PROGRAMADOS vs NO PROGRAMADOS -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div v-for="g in grupos" :key="g.t" :class="['rounded-2xl border-2 overflow-hidden bg-white', g.borde]">
          <div :class="['px-4 py-2.5 text-white font-black flex items-center justify-between', g.head]">
            <span><i :class="['fa-solid mr-2', g.icono]"></i>{{ g.t }}</span>
            <span class="text-xs bg-white/20 px-2 py-0.5 rounded">{{ g.total }} equipos · {{ pct(g.total, G.total) }}% del total</span>
          </div>
          <div class="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div v-for="k in g.kpis" :key="k.t" :class="['rounded-xl p-3', g.suave]">
              <p class="text-[10px] font-black uppercase opacity-70">{{ k.t }}</p>
              <p :class="['text-2xl font-black leading-tight', g.txt]">{{ k.v }}</p>
              <p class="text-[10px] opacity-70">{{ k.s }}</p>
            </div>
          </div>
          <div class="px-4 pb-4">
            <div class="flex justify-between text-[11px] font-bold mb-1"><span>Realizados del grupo</span><span>{{ g.reparados }} / {{ g.total }} · {{ pct(g.reparados, g.total) }}%</span></div>
            <div class="h-3 bg-slate-100 rounded-full overflow-hidden"><div :class="['h-3 rounded-full', g.barra]" :style="{ width: pct(g.reparados, g.total) + '%' }"></div></div>
          </div>
        </div>
      </div>

      <!-- TRABAJOS REALIZADOS -->
      <div class="bg-white rounded-2xl border p-4 space-y-4">
        <p class="font-black text-slate-800"><i class="fa-solid fa-screwdriver-wrench text-emerald-600 mr-2"></i>Trabajos realizados <span class="text-xs font-semibold text-slate-400">· tareas de las OT de taller y reportes del Historial de estos equipos en la vigencia</span></p>
        <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div v-for="k in trabajosKpi" :key="k.t" class="rounded-xl border p-3 bg-slate-50">
            <p class="text-[10px] font-black uppercase text-slate-500">{{ k.t }}</p>
            <p class="text-2xl font-black text-slate-900 leading-tight">{{ k.v }}</p>
            <p class="text-[10px] text-slate-500">{{ k.s }}</p>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div v-for="g in tareasGrupo" :key="g.t" :class="['rounded-xl p-3 border', g.cls]">
            <div class="flex justify-between font-black mb-1"><span>Tareas OT · {{ g.t }}</span><span>{{ g.hechas }} / {{ g.total }} · {{ pct(g.hechas, g.total) }}%</span></div>
            <div class="h-2.5 bg-white rounded-full overflow-hidden"><div :class="['h-2.5 rounded-full', g.barra]" :style="{ width: pct(g.hechas, g.total) + '%' }"></div></div>
            <p class="mt-1 opacity-80">{{ g.reportes }} reporte(s) · {{ r1(g.hh) }} h hombre · {{ g.terminadas }} reparación(es) terminada(s)</p>
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <p class="text-xs font-black uppercase text-slate-500 mb-2">Trabajos más hechos (causa del reporte)</p>
            <p v-if="!T2.causas.length" class="text-slate-400 italic text-xs">Sin reportes.</p>
            <div v-for="c in T2.causas" :key="c.k" class="mb-1.5">
              <div class="flex justify-between text-[11px] font-bold gap-2"><span class="truncate" :title="c.k">{{ c.k }}</span><span>{{ c.v }}</span></div>
              <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-2 rounded-full bg-emerald-500" :style="{ width: pct(c.v, T2.causas[0].v) + '%' }"></div></div>
            </div>
          </div>
          <div>
            <p class="text-xs font-black uppercase text-slate-500 mb-2">Mecánicos / ejecutantes</p>
            <p v-if="!T2.mecanicos.length" class="text-slate-400 italic text-xs">Sin datos.</p>
            <div v-for="m in T2.mecanicos" :key="m.k" class="flex justify-between text-xs py-1 border-b last:border-0">
              <span class="font-semibold truncate"><i class="fa-solid fa-user-gear text-slate-400 mr-1"></i>{{ m.k }}</span>
              <span class="whitespace-nowrap"><b>{{ m.rep }}</b> rep. · <b>{{ m.tar }}</b> tareas{{ m.hh ? ' · ' + r1(m.hh) + ' h' : '' }}</span>
            </div>
          </div>
          <div>
            <p class="text-xs font-black uppercase text-slate-500 mb-2">Por tipo de equipo</p>
            <table class="w-full text-xs">
              <thead class="text-[10px] text-slate-500 uppercase"><tr><th class="text-left py-1">Tipo</th><th>Eq.</th><th>Realiz.</th><th>Rep.</th><th>Días prom.</th></tr></thead>
              <tbody><tr v-for="t in T2.tipos" :key="t.tipo" class="border-t"><td class="py-1 font-semibold truncate max-w-[130px]">{{ t.tipo }}</td><td class="text-center">{{ t.n }}</td><td class="text-center">{{ t.rep }}</td><td class="text-center">{{ t.reportes }}</td><td class="text-center">{{ t.dias ?? '—' }}</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="bg-white rounded-2xl border p-4">
          <p class="font-black text-slate-800 mb-3"><i class="fa-solid fa-warehouse text-amber-500 mr-2"></i>Promedio de días por nave</p>
          <p v-if="!ind.porNave.length" class="text-slate-400 italic text-sm">Aún no hay salidas.</p>
          <div v-for="n in ind.porNave" :key="n.nave" class="mb-2">
            <div class="flex justify-between text-xs font-bold"><span>{{ n.nave }}</span><span>{{ n.prom }} d · {{ n.n }} salida(s)</span></div>
            <div class="h-3 bg-slate-100 rounded-full overflow-hidden"><div class="h-3 rounded-full bg-amber-400" :style="{ width: Math.max(4, n.prom / maxNave * 100) + '%' }"></div></div>
          </div>
        </div>
        <div class="bg-white rounded-2xl border p-4">
          <p class="font-black text-slate-800 mb-3"><i class="fa-solid fa-hourglass-end text-rose-500 mr-2"></i>Más demorados</p>
          <div v-for="(x, i) in demorados" :key="x.afi + x.ing" class="flex items-center gap-2 py-1.5 border-t first:border-0 text-sm">
            <span class="w-5 text-slate-400 font-black">{{ i + 1 }}</span>
            <b class="font-mono text-amber-700">AFI {{ x.afi }}</b>
            <span :class="['text-[9px] font-black px-1.5 rounded', x.prog ? 'bg-blue-100 text-blue-800' : 'bg-violet-100 text-violet-800']">{{ x.prog ? 'PROG' : 'NO PROG' }}</span>
            <span class="text-slate-500 text-xs truncate flex-1">{{ tipoDe(x.afi) }} · {{ x.nave }}</span>
            <span :class="['px-2 py-0.5 rounded-full font-black text-xs', x.abierta ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700']">{{ x.dias }} d{{ x.abierta ? ' · adentro' : '' }}</span>
          </div>
          <p v-if="!demorados.length" class="text-slate-400 italic text-sm">Sin entradas.</p>
        </div>
        <div class="bg-white rounded-2xl border p-4">
          <p class="font-black text-slate-800 mb-3"><i class="fa-solid fa-repeat text-violet-500 mr-2"></i>Reingresos</p>
          <div v-for="x in ind.general.reingresos" :key="x.afi" class="flex justify-between py-1.5 border-t first:border-0 text-sm">
            <span><b class="font-mono text-amber-700">AFI {{ x.afi }}</b> <span class="text-slate-500 text-xs">{{ tipoDe(x.afi) }}</span></span><b>{{ x.n }} entradas</b>
          </div>
          <p v-if="!ind.general.reingresos.length" class="text-slate-400 italic text-sm">Ningún equipo volvió a entrar.</p>
        </div>
      </div>

      <div class="bg-white rounded-2xl border overflow-x-auto">
        <div class="flex flex-wrap items-center gap-2 p-4 pb-2">
          <p class="font-black text-slate-800 mr-auto"><i class="fa-solid fa-list text-slate-500 mr-2"></i>Detalle por equipo</p>
          <button v-for="f in ['TODOS', 'PROGRAMADO', 'NO PROGRAMADO']" :key="f" @click="filtro = f" :class="['px-3 py-1 rounded-lg text-xs font-bold border', filtro === f ? 'bg-slate-900 text-white' : 'bg-white text-slate-600']">{{ f }}</button>
        </div>
        <table class="w-full text-xs whitespace-nowrap">
          <thead class="bg-slate-100 text-slate-600 uppercase text-[10px]"><tr>
            <th class="p-2 text-left">AFI</th><th class="p-2 text-left">Tipo</th><th class="p-2">Programa</th><th class="p-2">Estado</th>
            <th class="p-2">Ingreso</th><th class="p-2">Salida</th><th class="p-2">Entradas</th><th class="p-2">Días</th>
            <th class="p-2">Tareas OT</th><th class="p-2">Reportes</th><th class="p-2">H. hombre</th><th class="p-2 text-left">Trabajos (Historial)</th></tr></thead>
          <tbody class="divide-y">
            <tr v-for="x in filasVista" :key="x.tipo + x.afi" :class="x.tipo === 'NO PROGRAMADO' ? 'bg-violet-50/60' : 'bg-blue-50/30'">
              <td :class="['p-2 font-mono font-bold text-amber-700 border-l-4', x.tipo === 'NO PROGRAMADO' ? 'border-violet-500' : 'border-blue-500']">AFI {{ x.afi }}</td><td class="p-2">{{ tipoDe(x.afi) }}</td>
              <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded text-[10px] font-bold', x.tipo === 'NO PROGRAMADO' ? 'bg-violet-600 text-white' : 'bg-blue-600 text-white']">{{ x.tipo }}</span></td>
              <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded text-[10px] font-bold', x.estado === 'REPARADO' ? 'bg-emerald-100 text-emerald-800' : x.estado === 'EN TALLER' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600']">{{ x.estado }}</span></td>
              <td class="p-2 text-center font-mono">{{ fDia(x.e.ingreso) || '—' }}</td>
              <td class="p-2 text-center font-mono">{{ x.e.n ? (x.e.abierta ? 'en taller' : fDia(x.e.salida)) : '—' }}</td>
              <td class="p-2 text-center">{{ x.e.n || '—' }}</td>
              <td class="p-2 text-center"><span v-if="x.e.n" :class="['px-2 py-0.5 rounded-full font-black', x.e.abierta ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700']">{{ x.e.total }} d</span><span v-else class="text-slate-300">—</span></td>
              <td class="p-2 text-center">{{ x.w.total ? x.w.hechas + '/' + x.w.total : '—' }}</td>
              <td class="p-2 text-center">{{ x.w.reportes.length || '—' }}</td>
              <td class="p-2 text-center">{{ x.w.hh ? r1(x.w.hh) : '—' }}</td>
              <td class="p-2 text-slate-500 max-w-[380px] truncate" :title="x.w.reportes.map(m => fDia(normalizarFecha(m.fecha)) + ' · ' + (m.causaDetallada || m.causa || '')).join(' | ')">{{ x.w.reportes.map(m => m.causaDetallada || m.causa).filter(Boolean).join(' · ') || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>`,
  setup() {
    const progId = ref('');
    const filtro = ref('TODOS');
    const prog = computed(() => T.programasReparacion.value.find(p => String(p.id) === progId.value) || T.programaTaller.value || null);
    const TALLER = { dbReparaciones: T.dbReparaciones, ultimaNaveRep: T.ultimaNaveRep, repDeItem: T.repDeItem };
    const ind = computed(() => (prog.value ? indicadoresReparacion(prog.value, TALLER) : null));
    const tipoDe = (afi) => (dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || {}).tipo || '';
    const rango = computed(() => ({ ini: normalizarFecha(prog.value && prog.value.fecha_inicio_programa) || '0000', fin: normalizarFecha(prog.value && prog.value.fecha_termino_programa) || '9999' }));

    /** Trabajo de un equipo: tareas de las OT de sus entradas al taller + reportes del Historial en la vigencia. */
    const trabajo = (afi, e) => {
      const acts = e.entradas.flatMap(en => (T.actividadesRep ? T.actividadesRep(en.r) : []));
      const hechas = acts.filter(x => T.actividadHecha(x.a));
      const { ini, fin } = rango.value;
      const reportes = dbIntervenciones.value.filter(m => mismoAfi(m.afi, afi)).filter(m => { const f = normalizarFecha(m.fecha) || ''; return f >= ini && f <= fin; })
        .sort((a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha))));
      return { total: acts.length, hechas: hechas.length, acts, reportes, hh: reportes.reduce((t, m) => t + horas(m.horaTotal), 0), terminadas: reportes.filter(m => m.reparacionTerminada).length };
    };
    const filas = computed(() => {
      const i = ind.value; if (!i) return [];
      return [
        ...i.P.map(x => ({ afi: x.afi, e: x.e, tipo: 'PROGRAMADO', reparado: !!x.item.realizado, estado: x.item.realizado ? 'REPARADO' : x.e.abierta ? 'EN TALLER' : x.e.n ? 'SALIÓ' : 'POR INGRESAR' })),
        ...i.N.map(x => ({ afi: x.afi, e: x.e, tipo: 'NO PROGRAMADO', reparado: !x.e.abierta, estado: x.e.abierta ? 'EN TALLER' : 'REPARADO' }))
      ].map(x => ({ ...x, w: trabajo(x.afi, x.e) })).sort((a, b) => b.e.total - a.e.total);
    });
    const filasVista = computed(() => (filtro.value === 'TODOS' ? filas.value : filas.value.filter(x => x.tipo === filtro.value)));

    const G = computed(() => {
      const i = ind.value; if (!i) return { total: 0, reparados: 0, entP: 0, entN: 0, entraron: 0 };
      const entP = i.P.filter(x => x.e.n).length, entN = i.N.length;   // 2026-12-21: equipos que ENTRARON al taller en la vigencia
      return { total: i.prog.total + i.noProg.total, reparados: i.prog.reparados + i.noProg.reparados, entP, entN, entraron: entP + entN };
    });
    const reparto = computed(() => (ind.value ? [
      { t: 'Total equipos del programa', total: G.value.total, p: ind.value.prog.total, n: ind.value.noProg.total },
      { t: 'Entraron al taller', total: G.value.entraron, p: G.value.entP, n: G.value.entN }
    ] : []));
    const segmentos = computed(() => {
      const i = ind.value; if (!i) return [];
      return [
        { t: 'Programados realizados', n: i.prog.reparados, cls: 'bg-blue-600' },
        { t: 'Programados pendientes', n: i.prog.total - i.prog.reparados, cls: 'bg-blue-300' },
        { t: 'No programados realizados', n: i.noProg.reparados, cls: 'bg-violet-600' },
        { t: 'No programados en taller', n: i.noProg.total - i.noProg.reparados, cls: 'bg-violet-300' }
      ];
    });
    const sumaGrupo = (tipo) => { const l = filas.value.filter(x => x.tipo === tipo); return { total: l.reduce((t, x) => t + x.w.total, 0), hechas: l.reduce((t, x) => t + x.w.hechas, 0), reportes: l.reduce((t, x) => t + x.w.reportes.length, 0), hh: l.reduce((t, x) => t + x.w.hh, 0), terminadas: l.reduce((t, x) => t + x.w.terminadas, 0) }; };
    const grupos = computed(() => {
      const i = ind.value; if (!i) return [];
      const tot = G.value.total, wp = sumaGrupo('PROGRAMADO'), wn = sumaGrupo('NO PROGRAMADO');
      return [
        { t: 'PROGRAMADOS', icono: 'fa-calendar-check', head: 'bg-blue-700', borde: 'border-blue-300', suave: 'bg-blue-50 text-blue-900', txt: 'text-blue-800', barra: 'bg-blue-600', total: i.prog.total, reparados: i.prog.reparados,
          kpis: [
            { t: 'Realizados', v: i.prog.reparados, s: `${pct(i.prog.reparados, i.prog.total)}% del programa · ${pct(i.prog.reparados, tot)}% del total` },
            { t: 'En taller', v: i.prog.enTaller, s: 'trabajándose ahora' },
            { t: 'Por ingresar', v: i.prog.porIngresar, s: 'aún no entran' },
            { t: 'Días promedio', v: i.prog.promDias ?? '—', s: 'por entrada (ya salieron)' },
            { t: 'Tareas OT', v: `${wp.hechas}/${wp.total}`, s: `${pct(wp.hechas, wp.total)}% hechas` },
            { t: 'Reportes', v: wp.reportes, s: `${r1(wp.hh)} h hombre` }
          ] },
        { t: 'NO PROGRAMADOS', icono: 'fa-circle-plus', head: 'bg-violet-700', borde: 'border-violet-300', suave: 'bg-violet-50 text-violet-900', txt: 'text-violet-800', barra: 'bg-violet-600', total: i.noProg.total, reparados: i.noProg.reparados,
          kpis: [
            { t: 'Entraron', v: i.noProg.total, s: `${pct(i.noProg.total, tot)}% del total de equipos` },
            { t: 'Realizados', v: i.noProg.reparados, s: `${pct(i.noProg.reparados, i.noProg.total)}% de los no prog. · ${pct(i.noProg.reparados, tot)}% del total` },
            { t: 'En taller', v: i.noProg.enTaller, s: 'trabajándose ahora' },
            { t: 'Días promedio', v: i.noProg.promDias ?? '—', s: 'por entrada (ya salieron)' },
            { t: 'Tareas OT', v: `${wn.hechas}/${wn.total}`, s: `${pct(wn.hechas, wn.total)}% hechas` },
            { t: 'Reportes', v: wn.reportes, s: `${r1(wn.hh)} h hombre` }
          ] }
      ];
    });
    const tareasGrupo = computed(() => [
      { t: 'Programados', cls: 'bg-blue-50 border-blue-200 text-blue-900', barra: 'bg-blue-600', ...sumaGrupo('PROGRAMADO') },
      { t: 'No programados', cls: 'bg-violet-50 border-violet-200 text-violet-900', barra: 'bg-violet-600', ...sumaGrupo('NO PROGRAMADO') }
    ]);
    const T2 = computed(() => {
      const causas = new Map(), mec = new Map(), tipos = new Map();
      filas.value.forEach(x => {
        x.w.reportes.forEach(m => {
          sumar(causas, String(m.causaDetallada || m.causa || '').trim().toUpperCase());
          const ms = [m.mec1, m.mec2, m.mec3, m.mec4].map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
          ms.forEach(k => { const o = mec.get(k) || { rep: 0, tar: 0, hh: 0 }; o.rep++; o.hh += horas(m.horaTotal); mec.set(k, o); });
        });
        x.w.acts.filter(a => T.actividadHecha(a.a)).forEach(a => { const k = String(a.a.ejecutante || '').trim().toUpperCase(); if (!k) return; const o = mec.get(k) || { rep: 0, tar: 0, hh: 0 }; o.tar++; mec.set(k, o); });
        const tp = String(tipoDe(x.afi) || 'SIN TIPO').toUpperCase(); const o = tipos.get(tp) || { tipo: tp, n: 0, rep: 0, reportes: 0, d: [] };
        o.n++; if (x.reparado) o.rep++; o.reportes += x.w.reportes.length; x.e.entradas.filter(en => !en.abierta).forEach(en => o.d.push(en.dias)); tipos.set(tp, o);
      });
      return {
        causas: top(causas, 8),
        mecanicos: [...mec.entries()].map(([k, o]) => ({ k, ...o })).sort((a, b) => (b.rep + b.tar) - (a.rep + a.tar)).slice(0, 8),
        tipos: [...tipos.values()].map(o => ({ ...o, dias: o.d.length ? r1(o.d.reduce((t, x) => t + x, 0) / o.d.length) : null })).sort((a, b) => b.n - a.n)
      };
    });
    const trabajosKpi = computed(() => {
      const l = filas.value, tot = l.reduce((t, x) => t + x.w.total, 0), he = l.reduce((t, x) => t + x.w.hechas, 0);
      const rep = l.reduce((t, x) => t + x.w.reportes.length, 0), hh = l.reduce((t, x) => t + x.w.hh, 0), term = l.reduce((t, x) => t + x.w.terminadas, 0);
      const conTrabajo = l.filter(x => x.w.total || x.w.reportes.length).length;
      return [
        { t: 'Tareas OT hechas', v: `${he}/${tot}`, s: `${pct(he, tot)}% · ${tot - he} pendientes` },
        { t: 'Reportes Historial', v: rep, s: `${conTrabajo} equipos con trabajo` },
        { t: 'Reparaciones terminadas', v: term, s: 'reportes que cierran la reparación' },
        { t: 'Horas hombre', v: r1(hh), s: 'suma de los reportes' },
        { t: 'Tareas por equipo', v: conTrabajo ? r1(tot / conTrabajo) : '—', s: 'promedio (con trabajo)' },
        { t: 'H. hombre por equipo', v: conTrabajo ? r1(hh / conTrabajo) : '—', s: 'promedio (con trabajo)' }
      ];
    });
    const demorados = computed(() => (ind.value ? [...ind.value.P.map(x => ({ ...x, prog: true })), ...ind.value.N.map(x => ({ ...x, prog: false }))].flatMap(x => x.e.entradas.map(en => ({ ...en, afi: x.afi, prog: x.prog }))).sort((a, b) => b.dias - a.dias).slice(0, 8) : []));
    const maxNave = computed(() => Math.max(1, ...(ind.value ? ind.value.porNave.map(n => n.prom) : [1])));
    // 2026-12-21: Excel detallado del KPI (lo puede bajar cualquiera con acceso al módulo, igual que el Excel de Programas)
    const exportando = ref(false);
    const exportar = async () => {
      if (!ind.value) return; exportando.value = true;
      try {
        const { exportarKpiReparacionExcel } = await import('./kpi-reparacion.excel.js');
        await exportarKpiReparacionExcel({ prog: prog.value, ind: ind.value, G: G.value, filas: filas.value, T2: T2.value, trabajosKpi: trabajosKpi.value, tareasGrupo: tareasGrupo.value,
          demorados: demorados.value, tipoDe, eqDe: (afi) => dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || null, actividadHecha: T.actividadHecha });
      } catch (e) { console.error(e); alert('No se pudo exportar: ' + (e.message || e)); }
      finally { exportando.value = false; }
    };
    const recargar = async () => { try { await T.recargarTaller(); } catch (_) { /* sigue con lo que hay */ } };
    onMounted(() => { if (T.programaTaller.value) progId.value = String(T.programaTaller.value.id); if (!T.dbReparaciones.value.length) recargar(); });
    return { reparto, exportar, exportando, T, prog, progId, filtro, ind, G, segmentos, grupos, tareasGrupo, T2, trabajosKpi, demorados, maxNave, filasVista, tipoDe, fDia, pct, r1, normalizarFecha, recargar };
  }
};
