// =====================================================================
// HISTORIAL · REGISTROS BORRADOS (2026-12-17)
// Cada registro borrado del Historial queda con su copia completa, quién lo borró, cuándo y el motivo
// (tabla bd_historial_borrados, la llena un trigger: sql/historial_borrados.sql). Solo Admin.
// "Restaurar" lo vuelve a poner en el Historial tal cual estaba.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { cargarDatosDesdeSupabase } from '../../core/store.js';
import { formatDateForDisplay } from '../../core/utils.js';

const { ref, computed } = Vue;
const SQL = 'Falta ejecutar sql/historial_borrados.sql en Supabase.';

export default {
  name: 'HistorialBorrados',
  template: /* html */ `
<span>
  <button @click="abrir" class="bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5" title="Registros borrados del Historial (quién, cuándo y por qué)"><i class="fa-solid fa-trash-can-arrow-up"></i> Borrados</button>
  <div v-if="ver" class="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-3" @click.self="ver = false">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
      <div class="px-4 py-3 bg-slate-900 text-white flex items-center gap-3">
        <b class="text-sm"><i class="fa-solid fa-trash-can-arrow-up text-rose-400 mr-1"></i>Registros borrados del Historial</b>
        <input v-model="buscar" class="ml-auto px-2 py-1.5 rounded-lg text-slate-800 w-60" placeholder="Buscar AFI, motivo, quién…">
        <button @click="cargar" class="px-2 py-1.5 rounded-lg border border-white/20"><i :class="['fa-solid fa-rotate', cargando ? 'fa-spin' : '']"></i></button>
        <button @click="ver = false" class="text-xl px-2"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="overflow-auto flex-1">
        <p v-if="error" class="m-4 bg-rose-50 border border-rose-200 text-rose-700 font-bold rounded-xl p-3">{{ error }}</p>
        <table v-else class="w-full">
          <thead class="bg-slate-100 text-slate-600 text-[10px] uppercase sticky top-0"><tr>
            <th class="p-2 text-left">Borrado</th><th class="p-2 text-left">Quién</th><th class="p-2 text-left">Motivo</th>
            <th class="p-2 text-left">AFI</th><th class="p-2 text-left">Fecha registro</th><th class="p-2 text-left">Causa / descripción</th><th class="p-2 text-left">Folio / OT</th><th class="p-2"></th></tr></thead>
          <tbody class="divide-y">
            <tr v-for="b in lista" :key="b.id" :class="['align-top', b.restaurado_at ? 'bg-emerald-50/50' : '']">
              <td class="p-2 font-mono whitespace-nowrap">{{ fechaHora(b.borrado_at) }}</td>
              <td class="p-2">{{ b.borrado_por || '—' }}</td>
              <td class="p-2 font-bold text-rose-700">{{ b.motivo || '—' }}</td>
              <td class="p-2 font-mono font-bold text-amber-700">{{ b.datos.afi }}</td>
              <td class="p-2 font-mono whitespace-nowrap">{{ formatDateForDisplay(String(b.datos.fecha || '').slice(0, 10)) }}</td>
              <td class="p-2 max-w-md"><b>{{ b.datos.causa }}</b>{{ b.datos.tipo_mantencion ? ' · ' + b.datos.tipo_mantencion : '' }}<div class="text-slate-500 line-clamp-2">{{ b.datos.descripcion }}</div></td>
              <td class="p-2 font-mono">{{ [b.datos.numero_folio, b.datos.numero_ot].filter(Boolean).join(' · ') || '—' }}</td>
              <td class="p-2 text-right whitespace-nowrap">
                <a v-if="b.datos.link" :href="b.datos.link" target="_blank" rel="noopener" class="px-2 py-1 rounded-lg border font-bold text-rose-700 mr-1"><i class="fa-solid fa-file-pdf"></i></a>
                <span v-if="b.restaurado_at" class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold" :title="'Restaurado por ' + (b.restaurado_por || '—')">Restaurado {{ fechaHora(b.restaurado_at) }}</span>
                <button v-else @click="restaurar(b)" :disabled="restaurando === b.id" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"><i :class="['fa-solid mr-1', restaurando === b.id ? 'fa-spinner fa-spin' : 'fa-rotate-left']"></i>Restaurar</button>
              </td>
            </tr>
            <tr v-if="!lista.length"><td colspan="8" class="p-8 text-center text-slate-400">{{ cargando ? 'Cargando…' : 'No hay registros borrados.' }}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</span>`,
  setup() {
    const ver = ref(false), cargando = ref(false), error = ref(''), filas = ref([]), buscar = ref(''), restaurando = ref(null);
    const cargar = async () => {
      cargando.value = true; error.value = '';
      try { filas.value = (await sb(supabaseClient.from('bd_historial_borrados').select('*').order('borrado_at', { ascending: false }).limit(500))) || []; }
      catch (e) { error.value = /bd_historial_borrados|relation|schema cache|does not exist/i.test(errMsg(e)) ? SQL : errMsg(e); }
      finally { cargando.value = false; }
    };
    const abrir = () => { ver.value = true; cargar(); };
    const lista = computed(() => {
      const q = String(buscar.value || '').trim().toUpperCase();
      return filas.value.map(b => ({ ...b, datos: b.datos || {} }))
        .filter(b => !q || [b.datos.afi, b.motivo, b.borrado_por, b.datos.causa, b.datos.descripcion, b.datos.numero_folio].join(' ').toUpperCase().includes(q));
    });
    const fechaHora = (t) => (t ? new Date(t).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }) : '');
    const restaurar = async (b) => {
      if (!confirm(`¿Restaurar el registro del AFI ${b.datos.afi} (${formatDateForDisplay(String(b.datos.fecha || '').slice(0, 10))}) al Historial?`)) return;
      restaurando.value = b.id;
      try { await sb(supabaseClient.rpc('frc_historial_restaurar', { p_log: b.id })); await cargarDatosDesdeSupabase(['historial']); await cargar(); }
      catch (e) { alert(/frc_historial_restaurar|function|schema cache/i.test(errMsg(e)) ? SQL : 'No se pudo restaurar: ' + errMsg(e)); }
      finally { restaurando.value = null; }
    };
    return { ver, cargando, error, buscar, lista, abrir, cargar, restaurar, restaurando, fechaHora, formatDateForDisplay };
  }
};
