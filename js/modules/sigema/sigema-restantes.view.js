// =====================================================================
// EQUIPOS RESTANTES DE SIGEMA (2026-11-30)
// Equipos de la planilla de SIGEMA que NO coinciden con ningún equipo de la web (sql/sigema_inventario.sql).
// Quedan guardados aparte (bd_sigema_restantes): NO cuentan en el inventario, KPI ni dashboard.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { esAdminGeneral } from '../../core/store.js';
import { nuevoLibro, hojaTabla, descargarLibro } from '../../core/excel.js';

const { ref, computed, onMounted } = Vue;

export default {
  name: 'SigemaRestantes',
  template: `
<div class="space-y-4">
  <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-wrap items-center gap-3">
    <div class="w-11 h-11 rounded-xl bg-slate-700 text-white flex items-center justify-center text-xl"><i class="fa-solid fa-box-archive"></i></div>
    <div class="mr-auto">
      <h2 class="text-xl font-black text-slate-800 leading-tight">Equipos restantes de SIGEMA</h2>
      <p class="text-xs text-slate-500">Equipos de SIGEMA que no coinciden con ninguno de la web · guardados aparte, <b>no cuentan en el inventario</b></p>
    </div>
    <input v-model="texto" placeholder="Buscar AFI, categoría, marca, chasis…" class="border border-slate-300 rounded-lg px-3 py-1.5 text-sm w-64">
    <select v-model="cat" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todas las categorías</option><option v-for="c in categorias" :key="c" :value="c">{{ c }}</option></select>
    <button v-if="esAdminGeneral" @click="exportar" :disabled="!filtrados.length" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-sm disabled:opacity-50"><i class="fa-solid fa-file-excel mr-1"></i>Excel</button>
  </div>
  <div v-if="error" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">{{ error }}</div>
  <div v-if="cargando" class="text-center text-slate-500 py-10"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Cargando…</div>
  <div v-else class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
    <div class="px-4 py-2 text-xs text-slate-500 border-b">{{ filtrados.length }} de {{ filas.length }} equipos</div>
    <table class="w-full text-sm min-w-[900px]">
      <thead class="bg-slate-700 text-white text-xs"><tr><th class="p-2">AFI SIGEMA</th><th class="p-2 text-left">Categoría</th><th class="p-2">Marca</th><th class="p-2">Modelo</th><th class="p-2">Patente</th><th class="p-2">N° chasis</th><th class="p-2">N° motor</th><th class="p-2">Año</th><th class="p-2">Estado SIGEMA</th></tr></thead>
      <tbody>
        <tr v-for="r in filtrados" :key="r.id" class="border-t border-slate-100 hover:bg-slate-50">
          <td class="p-2 text-center font-black">{{ r.afi }}</td><td class="p-2 text-xs font-semibold">{{ r.categoria }}</td><td class="p-2 text-center text-xs">{{ r.marca }}</td><td class="p-2 text-center text-xs">{{ r.modelo }}</td>
          <td class="p-2 text-center text-xs">{{ r.patente }}</td><td class="p-2 text-center text-xs font-mono">{{ r.chasis }}</td><td class="p-2 text-center text-xs font-mono">{{ r.n_motor }}</td><td class="p-2 text-center">{{ r.anio }}</td><td class="p-2 text-center text-xs">{{ r.estado }}</td>
        </tr>
        <tr v-if="!filtrados.length"><td colspan="9" class="p-6 text-center text-slate-400">{{ filas.length ? 'Sin resultados' : 'No hay equipos restantes (o falta ejecutar sql/sigema_inventario.sql)' }}</td></tr>
      </tbody>
    </table>
  </div>
</div>`,
  setup() {
    const filas = ref([]), cargando = ref(true), error = ref(''), texto = ref(''), cat = ref('');
    const categorias = computed(() => [...new Set(filas.value.map(r => r.categoria).filter(Boolean))].sort());
    const filtrados = computed(() => {
      const t = texto.value.trim().toLowerCase();
      return filas.value.filter(r => (!cat.value || r.categoria === cat.value) && (!t || [r.afi, r.categoria, r.marca, r.modelo, r.patente, r.chasis, r.n_motor].join(' ').toLowerCase().includes(t)));
    });
    const exportar = async () => {
      try {
        const { wb, logo } = await nuevoLibro();
        hojaTabla(wb, logo, { nombre: 'Restantes SIGEMA', titulo: 'Equipos restantes de SIGEMA', subtitulo: `${filtrados.value.length} equipos · no cuentan en el inventario`,
          columnas: [{ t: 'AFI SIGEMA', w: 12 }, { t: 'CATEGORÍA', w: 24 }, { t: 'MARCA', w: 14 }, { t: 'MODELO', w: 16 }, { t: 'PATENTE', w: 12 }, { t: 'N° CHASIS', w: 22 }, { t: 'N° MOTOR', w: 20 }, { t: 'AÑO', w: 8 }, { t: 'ESTADO SIGEMA', w: 12 }],
          filas: filtrados.value.map(r => [r.afi, r.categoria, r.marca, r.modelo, r.patente, r.chasis, r.n_motor, r.anio, r.estado]) });
        await descargarLibro(wb, 'Equipos_restantes_SIGEMA.xlsx');
      } catch (e) { alert('No se pudo exportar: ' + errMsg(e)); }
    };
    onMounted(async () => {
      try { filas.value = await sb(supabaseClient.from('bd_sigema_restantes').select('*').order('categoria').order('afi')) || []; }
      catch (e) { error.value = /does not exist|schema cache|relation/i.test(errMsg(e)) ? 'Falta ejecutar sql/sigema_inventario.sql en Supabase.' : errMsg(e); }
      finally { cargando.value = false; }
    });
    return { filas, cargando, error, texto, cat, categorias, filtrados, exportar, esAdminGeneral };
  }
};
