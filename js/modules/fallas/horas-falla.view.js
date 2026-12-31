// =====================================================================
// FALLAS · Horómetro del incidente y tabla "Cada cuántas horas falla" (2026-12-31)
//   <horo-falla :r="registro">                    etiqueta con el horómetro (real, ~estimado o dudoso)
//   <ciclos-falla :filas="[...]" con-afi>         tabla; clic en la fila = lecturas de cada falla
// El cálculo está en core/horas-falla.js.
// =====================================================================
import { horoDe, horoTexto, TITULO_HORO, TIPO_CICLO, fmtHoro } from '../../core/horas-falla.js';
import { formatDateForDisplay } from '../../core/utils.js';
import { verDetallePorAfiString } from '../inventario/perfil.service.js';

const { computed, ref, watch } = Vue;

export const HoroFalla = {
  name: 'HoroFalla',
  props: { r: { type: Object, required: true } },
  template: /* html */ `<span :class="['font-mono font-bold whitespace-nowrap', cls]" :title="titulo" data-horo><i class="fa-solid fa-gauge-high mr-0.5 text-[9px]"></i>{{ texto || 'sin horómetro' }}</span>`,
  setup(p) {
    const o = computed(() => horoDe(p.r));
    return {
      texto: computed(() => horoTexto(p.r)),
      titulo: computed(() => (o.value ? TITULO_HORO[o.value.tipo] : 'El registro no trae horómetro y no hay lecturas cercanas para estimarlo')),
      cls: computed(() => (!o.value ? 'text-slate-300 font-normal' : o.value.tipo === 'REAL' ? 'text-indigo-700' : o.value.tipo === 'ESTIMADO' ? 'text-slate-500' : 'text-rose-600'))
    };
  }
};

export const CiclosFalla = {
  name: 'CiclosFalla',
  props: { filas: { type: Array, required: true }, conAfi: { type: Boolean, default: false }, titulo: { type: String, default: 'Problema' } },
  template: /* html */ `
<div class="overflow-x-auto">
  <table class="w-full text-left text-xs min-w-[760px]" data-ciclos>
    <thead class="bg-slate-50 text-slate-500 text-[10px] uppercase"><tr>
      <th v-if="conAfi" class="p-2">AFI</th><th class="p-2">{{ titulo }}</th><th class="p-2 text-center">Veces</th><th class="p-2 text-center">Falla cada</th>
      <th class="p-2 text-center" title="Intervalo más corto y más largo entre dos fallas seguidas">Entre</th><th class="p-2 text-center">Última falla</th>
      <th class="p-2 text-center" title="Uso desde la última falla hasta hoy (horómetro estimado de hoy)">Lleva</th><th class="p-2 text-center">Próxima estimada</th><th class="p-2"></th></tr></thead>
    <tbody>
      <template v-for="x in filas" :key="k(x)">
        <tr @click="abierta = abierta === k(x) ? '' : k(x)" :class="['border-t cursor-pointer', abierta === k(x) ? 'bg-indigo-50' : x.nivel === 'VENCIDA' ? 'bg-rose-50' : x.nivel === 'PRONTO' ? 'bg-amber-50' : 'hover:bg-slate-50']" title="Ver el horómetro de cada falla">
          <td v-if="conAfi" class="p-2"><button @click.stop="verDetallePorAfiString(x.afi)" class="font-mono font-extrabold text-amber-700 hover:underline">{{ x.afi }}</button></td>
          <td class="p-2 font-bold">{{ x.label }}</td>
          <td class="p-2 text-center">{{ x.n }}</td>
          <td class="p-2 text-center"><template v-if="x.cada"><b class="text-sm">{{ x.estimados ? '~' : '' }}{{ F(x.cada) }} {{ x.unidad }}</b></template><span v-else class="text-slate-400" title="No hay dos fallas seguidas con horómetro distinto">sin medir</span></td>
          <td class="p-2 text-center text-slate-500"><template v-if="x.intervalos > 1">{{ F(x.min) }} – {{ F(x.max) }} {{ x.unidad }}</template><template v-else>—</template></td>
          <td class="p-2 text-center font-mono">{{ x.hUltima != null ? (x.ultimaEst ? '~' : '') + F(x.hUltima) + ' ' + x.unidad : '—' }}<span class="block text-[10px] text-slate-400">{{ formatDateForDisplay(x.ultima) }}</span></td>
          <td class="p-2 text-center">{{ x.lleva != null ? F(x.lleva) + ' ' + x.unidad : '—' }}</td>
          <td class="p-2 text-center"><template v-if="x.proxima != null"><b class="font-mono">{{ F(x.proxima) }} {{ x.unidad }}</b>
            <span v-if="x.nivel === 'VENCIDA'" class="block text-[10px] font-bold text-rose-700">ya pasó su promedio</span>
            <span v-else-if="x.faltan != null" class="block text-[10px] text-slate-500">faltan {{ F(x.faltan) }} {{ x.unidad }}{{ x.fechaProx ? ' · ' + formatDateForDisplay(x.fechaProx) : '' }}</span></template><template v-else>—</template></td>
          <td class="p-2 text-right"><span v-if="x.tipo" :class="['px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap', TIPO_CICLO[x.tipo].cls]" :title="TIPO_CICLO[x.tipo].t">{{ TIPO_CICLO[x.tipo].l }}</span></td>
        </tr>
        <tr v-if="abierta === k(x)" class="bg-indigo-50/50"><td :colspan="conAfi ? 9 : 8" class="p-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <template v-for="(e, i) in x.eventos" :key="i">
              <span v-if="i" class="text-[10px] font-bold text-indigo-700">→ {{ e.dif ? '+' + F(e.dif) + ' ' + x.unidad : '' }}</span>
              <span class="bg-white border rounded-lg px-2 py-1" :title="e.x.r.causaDetallada || e.x.r.causa"><horo-falla :r="e.x.r"></horo-falla><span class="block text-[10px] text-slate-400">{{ formatDateForDisplay(e.fecha) }}</span></span>
            </template>
          </div>
          <p v-if="x.iguales || x.sinHoro" class="text-[10px] text-slate-500 mt-1.5"><span v-if="x.iguales">{{ x.iguales }} intervalo(s) sin medir porque las dos fallas tienen el mismo horómetro. </span><span v-if="x.sinHoro">{{ x.sinHoro }} falla(s) sin horómetro.</span></p>
        </td></tr>
      </template>
      <tr v-if="!filas.length"><td :colspan="conAfi ? 9 : 8" class="p-4 text-center text-slate-400">Ninguna falla se repite 2 o más veces.</td></tr>
    </tbody>
  </table>
</div>`,
  components: { HoroFalla },
  setup(p) {
    const abierta = ref('');
    const k = (x) => x.afi + '|' + x.key;
    watch(() => p.titulo, () => { abierta.value = ''; });
    return { abierta, k, F: fmtHoro, TIPO_CICLO, formatDateForDisplay, verDetallePorAfiString };
  }
};
