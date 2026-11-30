// =====================================================================
// CAMBIOS DE ESTADO HECHOS POR TÉCNICOS (2026-11-30) · Operaciones → Equipos
// El técnico de terreno cambia Trabajando ↔ Fuera de servicio con un switch en la app (mecanicos/estado-equipo.view.js).
// Cada cambio queda en bd_cambios_estado_tecnico (sql/estado_tecnico.sql) y llega aquí con quién, cuándo y por qué.
// Aviso en el menú: cambios sin revisar.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { usuarioActivo, puedeEditar } from '../../core/store.js';
import { cambiosPendientes } from './avisos-estado.js';
/** "En Mantencion" → "En Reparación" (igual que core/comunes.js, sin importarlo para no formar un ciclo con menu.js). */
const textoEstado = (d) => (d === 'En Mantencion' ? 'En Reparación' : (d || ''));

const { ref, computed, onMounted } = Vue;
const TABLA = 'bd_cambios_estado_tecnico';

export const cambiosEstado = ref([]);
const contar = () => { cambiosPendientes.value = cambiosEstado.value.filter(c => !c.revisado).length; };
export const cargarCambiosEstado = async () => {
  try { cambiosEstado.value = await sb(supabaseClient.from(TABLA).select('*').order('created_at', { ascending: false }).limit(500)) || []; contar(); return ''; }
  catch (e) { cambiosEstado.value = []; contar(); return /does not exist|schema cache|relation/i.test(errMsg(e)) ? 'Falta ejecutar sql/estado_tecnico.sql en Supabase.' : errMsg(e); }
};

export default {
  name: 'CambiosEstado',
  template: `
<div class="space-y-4">
  <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-wrap items-center gap-3">
    <div class="w-11 h-11 rounded-xl bg-rose-700 text-white flex items-center justify-center text-xl"><i class="fa-solid fa-power-off"></i></div>
    <div class="mr-auto">
      <h2 class="text-xl font-black text-slate-800 leading-tight">Cambios de estado (técnicos)</h2>
      <p class="text-xs text-slate-500">Trabajando ↔ Fuera de servicio hechos desde la app de terreno · quién, cuándo y por qué</p>
    </div>
    <select v-model="filtro" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todos</option><option value="pend">Sin revisar ({{ cambiosPendientes }})</option><option value="rev">Revisados</option></select>
    <input v-model="texto" placeholder="Buscar AFI o técnico…" class="border border-slate-300 rounded-lg px-3 py-1.5 text-sm w-52">
    <button @click="recargar" class="text-indigo-700 hover:bg-indigo-50 rounded-lg px-2 py-1.5 text-sm font-bold"><i class="fa-solid fa-rotate"></i></button>
    <button v-if="puedeEditar && cambiosPendientes" @click="revisarTodos" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-sm"><i class="fa-solid fa-check-double mr-1"></i>Marcar todo revisado</button>
  </div>
  <div v-if="error" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">{{ error }}</div>
  <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
    <table class="w-full text-sm min-w-[820px]">
      <thead class="bg-slate-800 text-white text-xs"><tr><th class="p-2">Fecha</th><th class="p-2">AFI</th><th class="p-2">Cambio</th><th class="p-2 text-left">Técnico</th><th class="p-2 text-left">Motivo</th><th class="p-2">Revisión</th></tr></thead>
      <tbody>
        <tr v-for="c in lista" :key="c.id" :class="c.revisado ? '' : 'bg-amber-50/60'" class="border-t border-slate-100">
          <td class="p-2 text-center text-xs whitespace-nowrap">{{ fecha(c.created_at) }}</td>
          <td class="p-2 text-center font-black">{{ c.afi }}</td>
          <td class="p-2 text-center text-xs whitespace-nowrap"><span class="text-slate-500">{{ textoEstado(c.antes) || '—' }}</span> <i class="fa-solid fa-arrow-right mx-1 text-slate-400"></i>
            <span :class="c.despues === 'Fuera de Servicio' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'" class="px-2 py-0.5 rounded-full font-bold">{{ c.despues === 'Operativo' ? 'Trabajando' : textoEstado(c.despues) }}</span></td>
          <td class="p-2 text-xs"><b>{{ c.nombre }}</b><div class="text-slate-400">cuenta {{ c.usuario || '—' }}</div></td>
          <td class="p-2 text-xs text-slate-600">{{ c.motivo || '—' }}</td>
          <td class="p-2 text-center text-xs">
            <span v-if="c.revisado" class="text-emerald-700"><i class="fa-solid fa-check mr-1"></i>{{ c.revisado_por }}</span>
            <button v-else-if="puedeEditar" @click="revisar(c)" class="bg-white border border-emerald-300 text-emerald-700 font-bold px-2 py-1 rounded-lg hover:bg-emerald-50">Marcar revisado</button>
            <span v-else class="text-amber-700 font-bold">Sin revisar</span>
          </td>
        </tr>
        <tr v-if="!lista.length"><td colspan="6" class="p-6 text-center text-slate-400">Sin cambios</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
  setup() {
    const error = ref(''), filtro = ref(''), texto = ref('');
    const recargar = async () => { error.value = await cargarCambiosEstado(); };
    const lista = computed(() => { const t = texto.value.trim().toLowerCase(); return cambiosEstado.value.filter(c => (!filtro.value || (filtro.value === 'pend' ? !c.revisado : c.revisado)) && (!t || [c.afi, c.nombre, c.usuario].join(' ').toLowerCase().includes(t))); });
    const fecha = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
    const quien = () => (usuarioActivo.value && (usuarioActivo.value.nombre || usuarioActivo.value.usuario)) || '';
    const marcar = async (ids) => {
      const cambio = { revisado: true, revisado_por: quien(), revisado_at: new Date().toISOString() };
      try { await sb(supabaseClient.from(TABLA).update(cambio).in('id', ids)); cambiosEstado.value = cambiosEstado.value.map(c => (ids.includes(c.id) ? { ...c, ...cambio } : c)); contar(); }
      catch (e) { alert('No se pudo marcar: ' + errMsg(e)); }
    };
    const revisar = (c) => marcar([c.id]);
    const revisarTodos = () => { if (confirm(`¿Marcar los ${cambiosPendientes.value} cambios como revisados?`)) marcar(cambiosEstado.value.filter(c => !c.revisado).map(c => c.id)); };
    onMounted(recargar);
    return { error, filtro, texto, lista, fecha, recargar, revisar, revisarTodos, cambiosPendientes, puedeEditar, textoEstado };
  }
};
