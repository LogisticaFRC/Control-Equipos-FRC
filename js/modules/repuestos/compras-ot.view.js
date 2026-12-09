// =====================================================================
// <compras-ot :ot="{ tipo: 'OT' | 'OTT', id, folio, afi, reparacion_id }">
// Compras de la OT EN VIVO (OC, cotizaciones, repuestos) + botón "Resumen PDF" (queda adjunto a la OT) · 2026-12-09
// =====================================================================
import * as C from './compras-ot.js';
const { ref, watch, onMounted } = Vue;

export default {
  name: 'ComprasOt',
  props: { ot: { type: Object, required: true }, compacto: { type: Boolean, default: false } },
  setup(props) {
    const d = ref(null), cargando = ref(false), generando = ref(false);
    const cargar = async () => {
      if (!props.ot || !props.ot.id || !props.ot.folio) return;
      cargando.value = true;
      try { d.value = await C.cargarCompras(props.ot); } finally { cargando.value = false; }
    };
    const resumen = async () => {
      generando.value = true;
      try { const a = await C.crearResumenOT(props.ot); if (a) await cargar(); }
      catch (err) { alert('No se pudo generar el resumen: ' + (err.message || err)); }
      finally { generando.value = false; }
    };
    onMounted(cargar);
    watch(() => [props.ot.id, props.ot.folio], cargar);
    return { C, d, cargando, generando, cargar, resumen };
  },
  template: /* html */ `
<div class="bg-white rounded-2xl border border-emerald-200 overflow-hidden text-xs" data-compras-ot>
  <div class="px-3 py-2 bg-emerald-50 flex flex-wrap items-center gap-2">
    <b class="text-emerald-900"><i class="fa-solid fa-cart-shopping mr-1"></i>Compras de la {{ ot.tipo === 'OTT' ? 'OT Terreno OTT-' : 'OT N° ' }}{{ ot.folio }}</b>
    <span v-if="d" class="text-emerald-800">· {{ d.ocs.length }} OC · total <b>{{ C.fmtCLP(d.total) }}</b><span v-if="d.cots.length"> · {{ d.cots.length }} cotización(es)</span><span v-if="d.repuestos.length"> · {{ d.repuestos.length }} repuesto(s) pedidos</span></span>
    <button @click="cargar" class="w-7 h-7 rounded-lg border bg-white text-slate-500" title="Actualizar"><i :class="['fa-solid fa-rotate', cargando ? 'fa-spin' : '']"></i></button>
    <a v-if="d && d.resumen" :href="d.resumen.url" target="_blank" rel="noopener" class="ml-auto px-2 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-bold" :title="'Generado ' + (d.resumen.fecha || '').slice(0, 10)"><i class="fa-solid fa-file-pdf mr-1 text-rose-600"></i>Resumen adjunto</a>
    <button @click="resumen" :disabled="generando" :class="['px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50', d && d.resumen ? '' : 'ml-auto']" data-resumen-pdf><i :class="['fa-solid mr-1', generando ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i>{{ d && d.resumen ? 'Actualizar resumen PDF' : 'Resumen PDF' }}</button>
  </div>
  <div v-if="d && !compacto" class="divide-y">
    <div v-for="o in d.ocs" :key="'o' + o.id" class="px-3 py-1.5 flex flex-wrap items-center gap-2">
      <b class="text-emerald-800"><i class="fa-solid fa-file-invoice-dollar mr-1"></i>OC {{ o.numero }}</b><span>{{ o.proveedor }}</span><span class="text-slate-400">{{ o.pedidoRef }}</span>
      <span class="text-slate-500">{{ (o.raw.items || []).map(i => i.descripcion).join(' · ') }}</span>
      <span class="ml-auto font-mono font-bold">{{ C.fmtCLP(o.precio) }}</span>
      <a v-for="(a, i) in C.archivosDe(o)" :key="a.url" :href="a.url" target="_blank" rel="noopener" class="text-blue-700 underline font-bold">doc {{ i + 1 }}</a>
    </div>
    <div v-for="c in d.cots" :key="'c' + c.id" class="px-3 py-1.5 flex flex-wrap items-center gap-2 text-slate-600">
      <b class="text-violet-800"><i class="fa-solid fa-file-lines mr-1"></i>Cotización</b><span>{{ c.proveedor || '—' }}</span>
      <span class="ml-auto font-mono">{{ c.monto ? C.fmtCLP(c.monto) : '—' }}</span>
      <a v-for="(a, i) in C.archivosDe(c)" :key="a.url" :href="a.url" target="_blank" rel="noopener" class="text-blue-700 underline font-bold">doc {{ i + 1 }}</a>
    </div>
    <p v-if="!d.ocs.length && !d.cots.length" class="px-3 py-2 text-slate-400">Sin OC ni cotizaciones todavía (se suben en Repuestos y compras → Pedida de repuestos, pedido {{ d.refs.join(' / ') }}).</p>
  </div>
</div>`
};
