// =====================================================================
// PROGRAMAS REPARACIÓN · Pestaña KPI · 2026-12-21
// Indicadores del programa de reparación: cumplimiento, programados / no programados,
// días en el taller (promedios, por nave), más demorados, reingresos y detalle por equipo.
// Cálculo en programas.service.js → indicadoresReparacion / estadiaTaller.
// =====================================================================
import * as T from './taller.service.js';
import { indicadoresReparacion } from '../programas/programas.service.js';
import { dbEquipos } from '../../core/store.js';
import { mismoAfi } from '../../core/utils.js';

const { ref, computed, onMounted } = Vue;
const fDia = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

export default {
  name: 'KpiReparacionView',
  template: /* html */ `
  <section class="space-y-4">
    <div class="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-center gap-3">
      <p class="font-black text-slate-800"><i class="fa-solid fa-chart-column text-indigo-500 mr-2"></i>KPI · Programa de reparación</p>
      <select v-model="progId" class="ml-auto p-2 border rounded-lg text-sm font-bold bg-slate-50">
        <option v-for="p in T.programasReparacion.value" :key="p.id" :value="String(p.id)">{{ p.nombre_programa || p.mes || ('Programa ' + p.id) }}</option>
      </select>
      <button @click="recargar" class="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold"><i class="fa-solid fa-rotate mr-1"></i>Actualizar</button>
    </div>

    <div v-if="!ind" class="bg-white rounded-2xl border p-8 text-center text-slate-400 italic">Sin programa de reparación seleccionado.</div>
    <template v-else>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div v-for="k in tarjetas" :key="k.t" :class="['rounded-2xl border-2 p-4', k.cls]">
          <p class="text-[11px] font-black uppercase tracking-wide opacity-80">{{ k.t }}</p>
          <p class="text-4xl font-black leading-tight mt-1">{{ k.v }}</p>
          <p class="text-xs mt-1 opacity-80">{{ k.s }}</p>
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
            <b class="font-mono text-amber-700">AFI {{ x.afi }}</b><span class="text-slate-500 text-xs truncate flex-1">{{ tipoDe(x.afi) }} · {{ x.nave }}</span>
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
        <p class="font-black text-slate-800 p-4 pb-2"><i class="fa-solid fa-list text-slate-500 mr-2"></i>Detalle por equipo</p>
        <table class="w-full text-xs whitespace-nowrap">
          <thead class="bg-slate-100 text-slate-600 uppercase text-[10px]"><tr>
            <th class="p-2 text-left">AFI</th><th class="p-2 text-left">Tipo</th><th class="p-2">Programa</th><th class="p-2">Estado</th>
            <th class="p-2">Ingreso</th><th class="p-2">Salida</th><th class="p-2">Entradas</th><th class="p-2">Días</th><th class="p-2 text-left">Detalle</th></tr></thead>
          <tbody class="divide-y">
            <tr v-for="x in filas" :key="x.tipo + x.afi" :class="x.tipo === 'NO PROGRAMADO' ? 'bg-violet-50/50' : ''">
              <td class="p-2 font-mono font-bold text-amber-700">AFI {{ x.afi }}</td><td class="p-2">{{ tipoDe(x.afi) }}</td>
              <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded text-[10px] font-bold', x.tipo === 'NO PROGRAMADO' ? 'bg-violet-100 text-violet-800' : 'bg-blue-100 text-blue-800']">{{ x.tipo }}</span></td>
              <td class="p-2 text-center font-bold">{{ x.estado }}</td>
              <td class="p-2 text-center font-mono">{{ fDia(x.e.ingreso) || '—' }}</td>
              <td class="p-2 text-center font-mono">{{ x.e.n ? (x.e.abierta ? 'en taller' : fDia(x.e.salida)) : '—' }}</td>
              <td class="p-2 text-center">{{ x.e.n || '—' }}</td>
              <td class="p-2 text-center"><span v-if="x.e.n" :class="['px-2 py-0.5 rounded-full font-black', x.e.abierta ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700']">{{ x.e.total }} d</span><span v-else class="text-slate-300">—</span></td>
              <td class="p-2 text-slate-500">{{ x.e.entradas.map(en => fDia(en.ing) + ' → ' + (en.sal ? fDia(en.sal) : 'hoy') + ' · ' + en.dias + ' d · ' + en.nave).join('  |  ') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>`,
  setup() {
    const progId = ref('');
    const prog = computed(() => T.programasReparacion.value.find(p => String(p.id) === progId.value) || T.programaTaller.value || null);
    const TALLER = { dbReparaciones: T.dbReparaciones, ultimaNaveRep: T.ultimaNaveRep, repDeItem: T.repDeItem };
    const ind = computed(() => (prog.value ? indicadoresReparacion(prog.value, TALLER) : null));
    const tipoDe = (afi) => (dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || {}).tipo || '';
    const tarjetas = computed(() => {
      const i = ind.value; if (!i) return [];
      const m = i.general.mayor;
      return [
        { t: 'Cumplimiento', v: i.prog.pct + '%', s: `${i.prog.reparados} de ${i.prog.total} programados`, cls: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
        { t: 'Programados', v: i.prog.total, s: `${i.prog.enTaller} en taller · ${i.prog.porIngresar} por ingresar`, cls: 'border-slate-300 bg-white text-slate-800' },
        { t: 'No programados', v: i.noProg.total, s: `${i.noProg.reparados} reparados · ${i.noProg.enTaller} en taller`, cls: 'border-violet-300 bg-violet-50 text-violet-800' },
        { t: 'Pasaron por el taller', v: i.general.pasaron, s: `${i.general.enTaller} adentro ahora`, cls: 'border-sky-300 bg-sky-50 text-sky-800' },
        { t: 'Días promedio en taller', v: i.general.promDias ?? '—', s: 'equipos que ya salieron', cls: 'border-amber-300 bg-amber-50 text-amber-800' },
        { t: 'Promedio programados', v: i.prog.promDias ?? '—', s: 'días por entrada', cls: 'border-slate-300 bg-white text-slate-800' },
        { t: 'Promedio no programados', v: i.noProg.promDias ?? '—', s: 'días por entrada', cls: 'border-violet-300 bg-white text-violet-800' },
        { t: 'Más demorado', v: m ? 'AFI ' + m.afi : '—', s: m ? `${m.dias} días${m.abierta ? ' (sigue adentro)' : ''}` : '', cls: 'border-rose-300 bg-rose-50 text-rose-800' }
      ];
    });
    const demorados = computed(() => (ind.value ? [...ind.value.P, ...ind.value.N].flatMap(x => x.e.entradas.map(en => ({ ...en, afi: x.afi }))).sort((a, b) => b.dias - a.dias).slice(0, 8) : []));
    const maxNave = computed(() => Math.max(1, ...(ind.value ? ind.value.porNave.map(n => n.prom) : [1])));
    const filas = computed(() => {
      const i = ind.value; if (!i) return [];
      return [
        ...i.P.map(x => ({ afi: x.afi, e: x.e, tipo: 'PROGRAMADO', estado: x.item.realizado ? 'REPARADO' : x.e.abierta ? 'EN TALLER' : x.e.n ? 'SALIÓ' : 'POR INGRESAR' })),
        ...i.N.map(x => ({ afi: x.afi, e: x.e, tipo: 'NO PROGRAMADO', estado: x.e.abierta ? 'EN TALLER' : 'REPARADO' }))
      ].sort((a, b) => b.e.total - a.e.total);
    });
    const recargar = async () => { try { await T.recargarTaller(); } catch (_) { /* sigue con lo que hay */ } };
    onMounted(() => { if (T.programaTaller.value) progId.value = String(T.programaTaller.value.id); if (!T.dbReparaciones.value.length) recargar(); });
    return { T, progId, ind, tarjetas, demorados, maxNave, filas, tipoDe, fDia, recargar };
  }
};
