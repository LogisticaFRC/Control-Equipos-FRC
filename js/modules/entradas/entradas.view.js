// =====================================================================
// OPERACIONES · ENTRADAS Y SALIDAS DE EQUIPOS (2026-12-07) — historial completo, filtros, detalle con fotos y PDF
// =====================================================================
import * as E from './entradas.service.js';
import EntradaForm from './entrada-form.view.js';
import { formatDateForDisplay } from '../../core/utils.js';
import { isAdmin } from '../../core/store.js';
const { ref, computed, onMounted } = Vue;
const up = (s) => String(s || '').toUpperCase();

export default {
  name: 'EntradasSalidasView',
  components: { EntradaForm },
  setup() {
    onMounted(() => E.cargarES(true));
    const f = ref({ tipo: '', estado: '', q: '', desde: '', hasta: '' });
    const lista = computed(() => E.dbES.value.filter(r => (!f.value.tipo || r.tipo === f.value.tipo) && (!f.value.estado || r.estado === f.value.estado)
      && (!f.value.desde || r.fecha >= f.value.desde) && (!f.value.hasta || r.fecha <= f.value.hasta)
      && (!f.value.q || up([r.afi, r.equipo, r.marca, r.modelo, r.lugar, r.registrado_por, r.observacion].join(' ')).includes(up(f.value.q)))));
    const kpi = computed(() => { const m = new Date().toISOString().slice(0, 7); const l = E.dbES.value.filter(r => String(r.fecha).startsWith(m)); return { ent: l.filter(r => r.tipo === 'ENTRADA').length, sal: l.filter(r => r.tipo === 'SALIDA').length, fs: l.filter(r => r.estado === 'FUERA_SERVICIO').length }; });
    const ver = ref(null), nuevo = ref(false), fotoGrande = ref(null), generando = ref(false);
    const pdf = async (r) => { generando.value = true; try { await E.descargarPDFES(r); } finally { generando.value = false; } };
    return { E, f, lista, kpi, ver, nuevo, fotoGrande, pdf, generando, isAdmin, fFecha: formatDateForDisplay };
  },
  template: /* html */ `
<div class="space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div><h2 class="text-2xl font-black text-slate-800"><i class="fa-solid fa-right-left text-sky-600 mr-2"></i>Entradas y salidas de equipos</h2>
      <p class="text-xs text-slate-500">Registros con fotos hechos por los técnicos (taller y terreno) y Operaciones.</p></div>
    <button @click="nuevo = !nuevo" class="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"><i class="fa-solid fa-plus mr-1"></i>Registrar entrada / salida</button>
  </div>
  <p v-if="E.faltaTablaES.value" class="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-3 text-sm font-bold">{{ E.SQL_ES }}</p>
  <div v-if="nuevo" class="max-w-xl"><entrada-form @guardado="nuevo = false" @cerrar="nuevo = false"></entrada-form></div>

  <div class="grid grid-cols-3 gap-3">
    <div class="rounded-2xl bg-sky-50 border border-sky-200 p-4"><div class="text-[10px] uppercase font-bold text-sky-700">Entradas este mes</div><div class="text-3xl font-black text-sky-900">{{ kpi.ent }}</div></div>
    <div class="rounded-2xl bg-amber-50 border border-amber-200 p-4"><div class="text-[10px] uppercase font-bold text-amber-700">Salidas este mes</div><div class="text-3xl font-black text-amber-900">{{ kpi.sal }}</div></div>
    <div class="rounded-2xl bg-rose-50 border border-rose-200 p-4"><div class="text-[10px] uppercase font-bold text-rose-700">Fuera de servicio (mes)</div><div class="text-3xl font-black text-rose-900">{{ kpi.fs }}</div></div>
  </div>

  <div class="bg-white rounded-2xl border shadow-sm p-3 flex flex-wrap items-end gap-2 text-xs">
    <label class="block"><span class="font-bold text-slate-600">Tipo</span><select v-model="f.tipo" class="block border rounded-lg px-2 py-1.5"><option value="">Todos</option><option value="ENTRADA">Entradas</option><option value="SALIDA">Salidas</option></select></label>
    <label class="block"><span class="font-bold text-slate-600">Estado</span><select v-model="f.estado" class="block border rounded-lg px-2 py-1.5"><option value="">Todos</option><option value="DISPONIBLE">Disponible</option><option value="FUERA_SERVICIO">Fuera de servicio</option></select></label>
    <label class="block"><span class="font-bold text-slate-600">Desde</span><input type="date" v-model="f.desde" class="block border rounded-lg px-2 py-1.5"></label>
    <label class="block"><span class="font-bold text-slate-600">Hasta</span><input type="date" v-model="f.hasta" class="block border rounded-lg px-2 py-1.5"></label>
    <input v-model="f.q" class="flex-1 min-w-48 border rounded-lg px-2 py-1.5" placeholder="Buscar AFI, equipo, lugar, técnico…">
    <span class="text-slate-500 font-bold">{{ lista.length }} registro(s)</span>
  </div>

  <div class="bg-white rounded-2xl border shadow-sm overflow-x-auto">
    <table class="w-full text-xs">
      <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2">Fotos</th><th class="p-2 text-left">Fecha</th><th class="p-2">Tipo</th><th class="p-2 text-left">Equipo</th><th class="p-2">Estado</th><th class="p-2 text-left">Lugar</th><th class="p-2 text-left">Observación</th><th class="p-2 text-left">Registró</th><th class="p-2"></th></tr></thead>
      <tbody class="divide-y">
        <tr v-for="r in lista" :key="r.id" class="hover:bg-slate-50 cursor-pointer" @click="ver = r">
          <td class="p-2"><div class="flex -space-x-2"><img v-for="(ft, i) in (r.fotos || []).slice(0, 3)" :key="i" :src="ft.mini || ft.url" loading="lazy" class="w-10 h-10 rounded-lg object-cover border-2 border-white"></div><div class="text-[9px] text-slate-400 text-center">{{ (r.fotos || []).length }} foto(s)</div></td>
          <td class="p-2 font-mono whitespace-nowrap">{{ fFecha(r.fecha) }}<div class="text-slate-400">{{ String(r.hora || '').slice(0, 5) }}</div></td>
          <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded-full font-bold', E.TIPOS_ES[r.tipo].cls]"><i :class="['fa-solid mr-1', E.TIPOS_ES[r.tipo].icon]"></i>{{ E.TIPOS_ES[r.tipo].t }}</span></td>
          <td class="p-2"><b class="font-mono text-amber-700">AFI {{ r.afi }}</b><div class="text-slate-500">{{ r.equipo }} {{ r.marca }} {{ r.modelo }}</div></td>
          <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded-full font-bold', (E.ESTADOS_ES[r.estado] || {}).cls]">{{ (E.ESTADOS_ES[r.estado] || {}).t || r.estado }}</span></td>
          <td class="p-2">{{ r.lugar || '—' }}</td>
          <td class="p-2 max-w-xs truncate" :title="r.observacion">{{ r.observacion || '—' }}</td>
          <td class="p-2">{{ r.registrado_por }}<div class="text-[10px] text-slate-400">{{ r.cargo }}</div></td>
          <td class="p-2 whitespace-nowrap" @click.stop><button @click="pdf(r)" :disabled="generando" class="px-2 py-1 rounded bg-slate-900 text-[#35ff69] font-bold"><i class="fa-solid fa-file-pdf"></i> PDF</button>
            <button v-if="isAdmin" @click="E.eliminarES(r)" class="ml-1 text-rose-600 px-1"><i class="fa-solid fa-trash"></i></button></td>
        </tr>
        <tr v-if="!lista.length"><td colspan="9" class="p-8 text-center text-slate-400">{{ E.cargandoES.value ? 'Cargando…' : 'Sin registros.' }}</td></tr>
      </tbody>
    </table>
  </div>

  <!-- detalle -->
  <div v-if="ver" class="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3" @click.self="ver = null">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto">
      <div class="bg-slate-900 text-white px-5 py-3 flex items-center gap-3 sticky top-0">
        <span :class="['px-2 py-0.5 rounded-full font-bold text-xs', E.TIPOS_ES[ver.tipo].cls]">{{ E.TIPOS_ES[ver.tipo].t }}</span><b>AFI {{ ver.afi }} · {{ ver.equipo }} {{ ver.marca }} {{ ver.modelo }}</b>
        <button @click="pdf(ver)" :disabled="generando" class="ml-auto px-3 py-1 rounded-lg bg-[#35ff69] text-slate-900 font-bold text-xs"><i :class="['fa-solid mr-1', generando ? 'fa-spinner fa-spin' : 'fa-file-arrow-down']"></i>Descargar PDF</button>
        <button @click="ver = null" class="text-xl"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="p-5 space-y-4 text-sm">
        <div class="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
          <div class="bg-slate-50 rounded-lg p-2"><div class="text-[10px] uppercase text-slate-500 font-bold">Fecha</div>{{ fFecha(ver.fecha) }} {{ String(ver.hora || '').slice(0, 5) }}</div>
          <div class="bg-slate-50 rounded-lg p-2"><div class="text-[10px] uppercase text-slate-500 font-bold">Estado</div><span :class="['px-2 py-0.5 rounded-full font-bold', (E.ESTADOS_ES[ver.estado] || {}).cls]">{{ (E.ESTADOS_ES[ver.estado] || {}).t }}</span></div>
          <div class="bg-slate-50 rounded-lg p-2"><div class="text-[10px] uppercase text-slate-500 font-bold">{{ ver.tipo === 'ENTRADA' ? 'Viene de' : 'Va a' }}</div>{{ ver.lugar || '—' }}</div>
          <div class="bg-slate-50 rounded-lg p-2"><div class="text-[10px] uppercase text-slate-500 font-bold">Horómetro</div>{{ ver.horometro != null ? ver.horometro + ' h' : '—' }}</div>
          <div class="bg-slate-50 rounded-lg p-2 md:col-span-2"><div class="text-[10px] uppercase text-slate-500 font-bold">Registrado por</div>{{ ver.registrado_por }} {{ ver.cargo ? '· ' + ver.cargo : '' }}</div>
        </div>
        <div><div class="text-[10px] uppercase text-slate-500 font-bold mb-1">Observación</div><p class="bg-slate-50 rounded-lg p-3 whitespace-pre-wrap">{{ ver.observacion || 'Sin observaciones' }}</p></div>
        <div class="grid grid-cols-2 md:grid-cols-3 gap-2">
          <button v-for="(ft, i) in ver.fotos" :key="i" @click="fotoGrande = ft" class="border rounded-xl overflow-hidden text-left"><img :src="ft.mini || ft.url" class="w-full h-36 object-cover"><div class="bg-slate-900 text-white text-[11px] font-bold px-2 py-1">{{ ft.titulo }}</div></button>
        </div>
      </div>
    </div>
  </div>
  <div v-if="fotoGrande" class="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4" @click="fotoGrande = null"><img :src="fotoGrande.url" class="max-h-[85vh] max-w-full rounded-lg"><div class="text-white font-bold mt-2">{{ fotoGrande.titulo }}</div></div>
</div>`
};
