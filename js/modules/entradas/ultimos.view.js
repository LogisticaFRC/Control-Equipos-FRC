// =====================================================================
// DASHBOARD · "Últimos ingresos" y "Últimas salidas" (resumen) · 2026-12-07
// =====================================================================
import * as E from './entradas.service.js';
import { currentTab } from '../../core/store.js';
import { formatDateForDisplay } from '../../core/utils.js';
const { computed, onMounted } = Vue;
export default {
  name: 'UltimosMovimientos',
  setup() {
    onMounted(() => E.cargarES());
    const ent = computed(() => E.dbES.value.filter(r => r.tipo === 'ENTRADA').slice(0, 5));
    const sal = computed(() => E.dbES.value.filter(r => r.tipo === 'SALIDA').slice(0, 5));
    const ir = () => { currentTab.value = 'entradasSalidas'; };
    return { E, ent, sal, ir, fFecha: formatDateForDisplay };
  },
  template: `
  <div v-if="!E.faltaTablaES.value" class="grid md:grid-cols-2 gap-4">
    <div v-for="b in [{ t: 'Últimos ingresos', l: ent, icon: 'fa-right-to-bracket', c: 'text-sky-600' }, { t: 'Últimas salidas', l: sal, icon: 'fa-right-from-bracket', c: 'text-amber-600' }]" :key="b.t" class="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
      <div class="flex items-center justify-between mb-2"><h3 class="text-xs font-bold uppercase text-slate-700"><i :class="['fa-solid mr-1', b.icon, b.c]"></i>{{ b.t }}</h3><button @click="ir" class="text-[11px] font-bold text-sky-700 hover:underline">Ver todo →</button></div>
      <p v-if="!b.l.length" class="text-xs text-slate-400 py-3 text-center">Sin registros aún.</p>
      <div v-for="r in b.l" :key="r.id" @click="ir" class="flex items-center gap-3 py-1.5 border-t first:border-t-0 cursor-pointer hover:bg-slate-50 rounded">
        <img v-if="r.fotos && r.fotos[0]" :src="r.fotos[0].mini || r.fotos[0].url" loading="lazy" class="w-10 h-10 rounded-lg object-cover"><span v-else class="w-10 h-10 rounded-lg bg-slate-100"></span>
        <div class="flex-1 min-w-0 text-xs"><b class="font-mono text-amber-700">AFI {{ r.afi }}</b> <span class="text-slate-500">{{ r.equipo }}</span><div class="text-[10px] text-slate-400 truncate">{{ r.lugar || '' }}{{ r.lugar ? ' · ' : '' }}{{ r.registrado_por }}</div></div>
        <div class="text-right text-[10px]"><div class="font-mono">{{ fFecha(r.fecha) }}</div><span :class="['px-1.5 py-0.5 rounded-full font-bold', (E.ESTADOS_ES[r.estado] || {}).cls]">{{ (E.ESTADOS_ES[r.estado] || {}).t }}</span></div>
      </div>
    </div>
  </div>`
};
