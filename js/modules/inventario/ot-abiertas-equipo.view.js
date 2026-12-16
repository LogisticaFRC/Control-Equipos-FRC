// =====================================================================
// PERFIL DEL EQUIPO · AVISO DE OT ABIERTAS (2026-12-01)
// Barra visible arriba del perfil (en todas las pestañas) si el equipo tiene:
//   · OT Terreno (OTT-N) con fallas aún abiertas (bd_taller_problemas PENDIENTE / AGREGADO)
//   · OT del módulo OT pendientes o en proceso
// Cada una con su detalle y botón para ver el documento / abrir la OT.
// =====================================================================
import { supabaseClient, sb } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
import { mismoAfi, formatDateForDisplay } from '../../core/utils.js';
import { dbOT, cargarOT, otAbierta, irAOT, ETIQUETA_ESTADO_OT, estadoOT } from '../ot/ot.service.js';
import { abrirDocumento } from '../mecanicos/doc-app.js';
import { showPerfilEquipoModal } from './perfil.service.js';
import { puedeEditar } from '../../core/store.js';
import { abrirReparacionManual, showFormMantencionModal } from '../historial/historial.service.js';   // reparación manual con documento (2026-12-16)
import { registrarEnHistorial } from '../ot/ot.service.js';

const { ref, computed, watch } = Vue;

export default {
  name: 'OtAbiertasEquipo',
  props: { afi: { type: [String, Number], required: true } },
  template: /* html */ `
<div v-if="total" class="shrink-0 border-b-2 border-amber-400 bg-amber-50 px-4 py-2 text-xs" data-ot-abiertas-perfil>
  <button @click="abierto = !abierto" class="w-full flex items-center gap-2 text-left">
    <span class="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center animate-pulse shrink-0"><i class="fa-solid fa-triangle-exclamation"></i></span>
    <span class="font-black text-amber-900 text-sm">{{ total === 1 ? 'Este equipo tiene 1 OT abierta' : 'Este equipo tiene ' + total + ' OT abiertas' }}</span>
    <span class="text-amber-800 truncate">· {{ resumen }}</span>
    <i class="fa-solid ml-auto text-amber-700" :class="abierto ? 'fa-chevron-up' : 'fa-chevron-down'"></i>
  </button>
  <div v-if="abierto" class="mt-2 grid gap-2 md:grid-cols-2">
    <div v-for="o in ott" :key="'t' + o.id" class="bg-white border border-amber-300 rounded-xl p-2.5">
      <div class="flex items-center gap-2"><b class="text-amber-800">OTT-{{ o.folio }}</b><span class="text-slate-500">OT Terreno · {{ formatDateForDisplay(o.fecha) }}</span>
        <span class="ml-auto px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">{{ o.abiertas.length }} de {{ o.total }} falla(s) abierta(s)</span></div>
      <ul class="mt-1 space-y-0.5"><li v-for="f in o.abiertas" :key="f.id" class="text-slate-700 flex items-start gap-1"><i class="fa-solid fa-circle text-[6px] text-amber-500 mr-1 mt-1.5"></i><span class="flex-1"><b>{{ f.descripcion }}</b><span v-if="f.sistema" class="text-slate-400"> · {{ f.sistema }}</span></span>
        <button v-if="puedeEditar" @click="reparar(o, [f])" class="shrink-0 px-1.5 py-0.5 rounded border border-emerald-300 text-emerald-700 font-bold hover:bg-emerald-50 text-[10px]" title="Subir el documento de la reparación de esta falla"><i class="fa-solid fa-wrench mr-0.5"></i>Reparar</button></li></ul>
      <div class="mt-1.5 flex flex-wrap gap-3 items-center"><button @click="verDoc(o)" class="text-rose-700 font-bold hover:underline"><i class="fa-solid fa-file-pdf mr-1"></i>Ver OT Terreno</button>
        <button v-if="puedeEditar && o.abiertas.length > 1" @click="reparar(o, o.abiertas)" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"><i class="fa-solid fa-file-arrow-up mr-1"></i>Reparar todas con un documento</button></div>
    </div>
    <div v-for="o in otModulo" :key="'o' + o.folio" class="bg-white border border-amber-300 rounded-xl p-2.5">
      <div class="flex items-center gap-2"><b class="text-amber-800">OT N° {{ o.folio }}</b><span class="text-slate-500">{{ o.tipo_mantencion || '' }} · {{ formatDateForDisplay(o.fecha) }}</span>
        <span class="ml-auto px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">{{ ETIQUETA_ESTADO_OT[estadoOT(o)] || estadoOT(o) }}</span></div>
      <div class="mt-1.5 flex flex-wrap gap-3 items-center"><button @click="abrirOT(o)" class="text-indigo-700 font-bold hover:underline"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Abrir OT</button>
        <button v-if="puedeEditar" @click="subirDocOT(o)" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold" title="Registrar en el Historial con el documento: la OT queda enlazada"><i class="fa-solid fa-file-arrow-up mr-1"></i>Subir documento</button></div>
    </div>
  </div>
</div>`,
  setup(props) {
    const abierto = ref(true), ott = ref([]);
    const cargarOTT = async () => {
      ott.value = [];
      try {
        const prob = (await sb(supabaseClient.from(TABLAS.TALLER_PROBLEMAS).select('id,afi,descripcion,sistema,estado,intervencion_id').in('estado', ['PENDIENTE', 'AGREGADO']).not('intervencion_id', 'is', null)) || [])
          .filter(p => mismoAfi(p.afi, props.afi));
        const ids = [...new Set(prob.map(p => p.intervencion_id))];
        if (!ids.length) return;
        const levs = await sb(supabaseClient.from(TABLAS.MEC_INTERVENCIONES).select('id,folio_falla,fecha,fecha_falla,fallas').in('id', ids)) || [];
        ott.value = levs.map(l => ({ id: l.id, folio: l.folio_falla || l.id, fecha: l.fecha_falla || l.fecha, total: (l.fallas || []).length || prob.filter(p => p.intervencion_id === l.id).length, abiertas: prob.filter(p => String(p.intervencion_id) === String(l.id)) }))
          .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
      } catch (e) { console.warn('[Perfil] OT Terreno abiertas', e); }
    };
    const otModulo = computed(() => dbOT.value.filter(o => mismoAfi(o.afi, props.afi) && otAbierta(o)));
    const total = computed(() => ott.value.length + otModulo.value.length);
    const resumen = computed(() => [...ott.value.map(o => `OTT-${o.folio} (${o.abiertas.length} falla${o.abiertas.length === 1 ? '' : 's'})`), ...otModulo.value.map(o => `OT ${o.folio}`)].join(' · '));
    const verDoc = (o) => abrirDocumento(`?doc=APP-${o.id}`);
    const abrirOT = (o) => { showPerfilEquipoModal.value = false; irAOT(o.folio); };
    // 2026-12-16: reparación manual (cuentas web): abre el formulario del Historial; al guardar, las fallas quedan REPARADAS y enlazadas
    const reparar = (o, fallas) => abrirReparacionManual(props.afi, o.folio, fallas);
    const subirDocOT = (o) => registrarEnHistorial(o);
    watch(showFormMantencionModal, (v) => { if (!v) cargarOTT(); });
    watch(() => props.afi, () => { cargarOTT(); if (!dbOT.value.length) cargarOT().catch(() => {}); }, { immediate: true });
    return { puedeEditar, reparar, subirDocOT, abierto, ott, otModulo, total, resumen, verDoc, abrirOT, formatDateForDisplay, ETIQUETA_ESTADO_OT, estadoOT };
  }
};
