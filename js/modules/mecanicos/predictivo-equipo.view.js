// =====================================================================
// APP TÉCNICOS · REVISIÓN PENDIENTE DEL EQUIPO (2026-12-02 · check list simple desde 2026-12-30)
// Operaciones la envía desde Fallas → Recomendaciones / Próxima falla (tabla bd_predictivo).
// Es SOLO revisión: se marca cada punto con ticket, se firma UNA vez y queda un solo report (una hoja)
// en el Historial. No abre fallas: si algo está malo, el técnico crea la OT Terreno como siempre
// (cada falla con su propia reparación). El formulario está en app.view.js y el envío en mecanicos.service.js.
// Requiere sql/predictivo.sql.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { mismoAfi } from '../../core/utils.js';
import { abrirRevision, revisionesEnviadas } from './mecanicos.service.js';

const { ref, computed, onMounted } = Vue;
const TABLA = 'bd_predictivo';
const pendientes = ref([]);
let cargado = 0;
const cargar = async (forzar = false) => {
  if (!forzar && Date.now() - cargado < 120000) return;
  cargado = Date.now();
  try { pendientes.value = await sb(supabaseClient.from(TABLA).select('*').eq('estado', 'PENDIENTE').order('created_at')) || []; }
  catch (e) { pendientes.value = []; console.warn('revisiones:', errMsg(e)); }
};

export default {
  name: 'PredictivoEquipo',
  props: { eq: { type: Object, required: true } },
  setup(props) {
    const lista = computed(() => pendientes.value.filter(p => mismoAfi(p.afi, props.eq.afi) && !revisionesEnviadas.value.includes(String(p.id))));
    onMounted(() => cargar());
    return { lista, abrir: (p) => abrirRevision(p, props.eq) };
  },
  template: `
  <div v-if="lista.length" class="space-y-3">
    <button v-for="p in lista" :key="p.id" @click="abrir(p)" class="w-full bg-emerald-50 border-2 border-emerald-400 rounded-2xl shadow-sm p-4 flex items-center gap-4 text-left active:scale-[.99]" :data-revision="p.id">
      <span class="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-2xl"><i class="fa-solid fa-list-check"></i></span>
      <span class="flex-1"><b class="block text-lg text-emerald-900">Revisión pendiente <span class="text-sm">(check list)</span></b><span class="text-xs text-emerald-800">{{ (p.puntos || []).length }} puntos con ticket y una firma · pedida por {{ p.creado_por || 'Operaciones' }}</span></span>
      <i class="fa-solid fa-chevron-right text-emerald-400"></i>
    </button>
  </div>`
};
