// =====================================================================
// REPUESTOS Y COMPRAS · PEDIDA DE REPUESTOS · Componente (2026-11-17) · ver pedida.service.js
// =====================================================================
import * as P from './pedida.service.js';
import { puedeEditar, isAdmin, esAdminGeneral as adminGeneral } from '../../core/store.js';
import { formatDateForDisplay } from '../../core/utils.js';
import { verDetallePorAfiString } from '../inventario/perfil.service.js';
import { dbIntervenciones } from '../../core/store.js';
import { verDocumento } from '../historial/ver-documento.js';   // documento de la reparación (2026-12-16)
import { abrirDocumento } from '../mecanicos/doc-app.js';

const { onMounted } = Vue;

export default {
  name: 'PedidaRepuestosView',
  template: /* html */ `
<section class="space-y-4">
  <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 space-y-3">
    <div class="flex flex-wrap justify-between items-center gap-3">
      <div>
        <h2 class="text-sm font-bold text-slate-800 flex items-center gap-2"><i class="fa-solid fa-cart-flatbed text-orange-500"></i> PEDIDA DE REPUESTOS</h2>
        <p class="text-xs text-slate-500 mt-1">Separado en <b>Naves</b> (equipos del Programa de Reparación en el taller) y <b>Terreno</b> (OT Terreno y pedidos desde la app, como CRTG). Cambia el estado, la fecha aproximada de llegada y deja una nota: el que pidió lo ve en su celular.</p>
      </div>
      <button @click="P.cargarPedidos" :disabled="P.cargandoPedidos.value" class="px-3 py-2 rounded-lg border text-xs font-bold text-slate-600 hover:bg-slate-50"><i :class="['fa-solid mr-1', P.cargandoPedidos.value ? 'fa-spinner fa-spin' : 'fa-rotate']"></i>Actualizar</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2" data-ambitos>
      <button v-for="(a, k) in P.AMBITOS" :key="k" @click="P.filtroPedidos.value.ambito = k" :data-ambito="k"
        :class="['rounded-xl border-2 p-3 text-left flex items-center gap-3', P.filtroPedidos.value.ambito === k ? (k === 'NAVES' ? 'border-amber-500 bg-amber-50' : 'border-sky-500 bg-sky-50') : 'border-slate-200 bg-white hover:bg-slate-50']">
        <span :class="['w-10 h-10 rounded-lg flex items-center justify-center text-lg', k === 'NAVES' ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700']"><i :class="['fa-solid', a.i]"></i></span>
        <span class="flex-1"><b class="block text-sm text-slate-800">{{ a.t }}</b><span class="text-[11px] text-slate-500">{{ k === 'NAVES' ? 'Hallazgos de equipos en el taller' : 'OT Terreno y pedidos desde la app' }}</span></span>
        <span class="text-right"><b class="block text-xl text-slate-800">{{ P.abiertosAmbito(k) }}</b><span class="text-[10px] text-slate-500">abiertos</span></span>
      </button>
      <button @click="P.filtroPedidos.value.ambito = ''" :class="['rounded-xl border-2 p-3 text-left flex items-center gap-3', !P.filtroPedidos.value.ambito ? 'border-slate-700 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50']">
        <span class="w-10 h-10 rounded-lg flex items-center justify-center text-lg bg-slate-100 text-slate-600"><i class="fa-solid fa-layer-group"></i></span>
        <span class="flex-1"><b class="block text-sm text-slate-800">Todos</b><span class="text-[11px] text-slate-500">Naves y terreno juntos</span></span>
        <span class="text-right"><b class="block text-xl text-slate-800">{{ P.abiertosAmbito('') }}</b><span class="text-[10px] text-slate-500">abiertos</span></span>
      </button>
    </div>
    <div v-if="P.faltaSqlOCPedido.value" class="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-3 text-xs">Para subir OC a los pedidos falta ejecutar <b>sql/pedido_oc.sql</b> en Supabase.</div>
    <div v-if="P.faltaSqlPedidos.value" class="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-3 text-xs">Para los pedidos de CRTG falta ejecutar <b>sql/crtg.sql</b> en Supabase.</div>
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
      <button v-for="k in ['PENDIENTE', 'PEDIDO', 'RECIBIDO', 'RECHAZADO']" :key="k" @click="P.filtroPedidos.value.estado = k" :class="['rounded-lg p-2 border', P.ESTADOS_PEDIDO[k].c]">
        <p class="text-lg font-extrabold">{{ P.resumenPedidos.value[k] }}</p><p class="font-bold">{{ P.ESTADOS_PEDIDO[k].l }}</p></button>
      <button @click="P.filtroPedidos.value.estado = ''" class="rounded-lg p-2 border bg-slate-50"><p class="text-lg font-extrabold text-slate-800">{{ P.resumenPedidos.value.total }}</p><p class="font-bold text-slate-600">Total</p></button>
    </div>
    <div class="flex flex-wrap gap-2 text-xs">
      <select v-model="P.filtroPedidos.value.origen" class="p-2 border rounded-lg font-bold bg-white">
        <option value="">Taller y CRTG</option><option value="TALLER">Solo taller</option><option value="CRTG">Solo CRTG</option>
      </select>
      <select v-model="P.filtroPedidos.value.estado" class="p-2 border rounded-lg font-bold bg-white">
        <option value="ABIERTOS">Abiertos (pendiente / pedido)</option><option value="">Todos los estados</option>
        <option v-for="(v, k) in P.ESTADOS_PEDIDO" :key="k" :value="k">{{ v.l }}</option>
      </select>
      <input v-model="P.filtroPedidos.value.texto" placeholder="Buscar AFI, repuesto, quién pidió…" class="flex-1 min-w-[200px] p-2 border rounded-lg">
    </div>
  </div>

  <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-x-auto">
    <table class="w-full text-left text-xs">
      <thead class="bg-slate-800 text-white uppercase text-[10px]">
        <tr><th class="p-2.5">Origen</th><th class="p-2.5">Fecha</th><th class="p-2.5">AFI / equipo</th><th class="p-2.5">Repuesto / descripción</th><th class="p-2.5">Fotos</th><th class="p-2.5">Pidió</th><th class="p-2.5">Estado</th><th class="p-2.5">Llega aprox.</th><th class="p-2.5" title="Fecha en que llegó (se llena sola al marcar Recibido · interno)">Recibido el</th><th class="p-2.5">Nota</th><th v-if="isAdmin" class="p-2.5"></th></tr>
      </thead>
      <tbody class="divide-y">
        <template v-for="g in P.gruposPedidos.value" :key="g.key">
        <!-- 2026-12-09: los pedidos del mismo report / reparación van juntos bajo una fila de título -->
        <tr :class="['border-t-4 border-white', g.ambito === 'NAVES' ? 'bg-amber-50' : 'bg-sky-50']" :data-grupo="g.key">
          <td colspan="11" class="px-2.5 py-2">
            <div class="flex flex-wrap items-center gap-2">
              <span :class="['px-2.5 py-1 rounded-lg text-[11px] font-black text-white font-mono', g.ambito === 'NAVES' ? 'bg-amber-600' : 'bg-sky-700']" title="N° de pedido (viene de la OT)"><i class="fa-solid fa-hashtag mr-1"></i>PEDIDO {{ g.ref }}</span>
              <span v-if="g.tipo === 'REPORT'" class="text-[10px] font-bold text-slate-500">report N° {{ g.repId }}</span>
              <span v-else-if="g.tipo === 'NAVE' && g.lugar" class="text-[10px] font-bold text-slate-500">{{ g.lugar }}</span>
              <b class="text-slate-800">AFI {{ g.afi }}</b><span class="text-slate-500">{{ g.equipo }}</span>
              <span class="text-slate-500">· {{ g.items.length }} repuesto{{ g.items.length === 1 ? '' : 's' }} · {{ formatDateForDisplay(g.fecha) }}</span>
              <span class="ml-auto flex flex-wrap items-center gap-1.5">
                <span v-for="c in g.cots" :key="'c' + c.id" @click="P.verArchivos('Cotización' + (c.proveedor ? ' · ' + c.proveedor : ''), c.archivos, c.items)" class="cursor-pointer px-2 py-0.5 rounded-lg bg-white border border-violet-300 text-violet-800 text-[10px] font-bold hover:bg-violet-50" :data-cot="c.id">
                  <i class="fa-solid fa-file-lines mr-1"></i>COT<span v-if="c.proveedor"> · {{ c.proveedor }}</span><span v-if="c.monto"> · {{ P.fmtCLP(c.monto) }}</span> <span class="font-normal">({{ (c.archivos || []).length }})</span>
                  <button v-if="P.puedeGestionarPedido.value && (!P.pedidoCerrado(g.ref) || adminGeneral)" @click.stop="P.editarDoc(g, 'COTIZACION', c)" class="ml-1 text-slate-400 hover:text-violet-700" title="Editar cotización"><i class="fa-solid fa-pen"></i></button>
                  <button v-if="P.puedeGestionarPedido.value && (!P.pedidoCerrado(g.ref) || adminGeneral)" @click.stop="P.borrarCotizacion(c)" class="ml-1 text-slate-400 hover:text-rose-600" title="Borrar cotización"><i class="fa-solid fa-xmark"></i></button></span>
                <span v-for="o in g.ocs" :key="o.id" @click="P.verArchivos('OC ' + o.numero + (o.proveedor ? ' · ' + o.proveedor : ''), P.archivosOC(o), o.raw && o.raw.items)" class="cursor-pointer px-2 py-0.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-[10px] font-bold hover:bg-emerald-50">
                  <i class="fa-solid fa-file-invoice-dollar mr-1"></i>OC {{ o.numero }}<span v-if="o.proveedor" class="font-normal"> · {{ o.proveedor }}</span> · {{ P.fmtCLP(o.precio) }} <span class="font-normal">({{ P.archivosOC(o).length }})</span>
                  <button v-if="P.puedeGestionarPedido.value && (!P.pedidoCerrado(g.ref) || adminGeneral)" @click.stop="P.editarDoc(g, 'OC', o)" class="ml-1 text-slate-400 hover:text-emerald-700" title="Editar OC"><i class="fa-solid fa-pen"></i></button>
                  <button v-if="P.puedeGestionarPedido.value && (!P.pedidoCerrado(g.ref) || adminGeneral)" @click.stop="P.quitarOCPedido(o)" class="ml-1 text-slate-400 hover:text-rose-600" title="Quitar del pedido"><i class="fa-solid fa-xmark"></i></button></span>
                <b v-if="g.ocs.length" class="text-emerald-800 text-xs" data-total-pedido>Total {{ P.fmtCLP(g.total) }}</b>
                <button v-if="P.puedeGestionarPedido.value && !P.pedidoCerrado(g.ref)" @click="P.abrirDoc(g, 'COTIZACION')" class="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold" :data-subir-cot="g.ref"><i class="fa-solid fa-file-arrow-up mr-1"></i>Cotización</button>
                <button v-if="P.puedeGestionarPedido.value && !P.pedidoCerrado(g.ref)" @click="P.abrirDoc(g, 'OC')" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold" :data-subir-oc="g.ref"><i class="fa-solid fa-file-arrow-up mr-1"></i>OC</button>
                <span v-if="P.pedidoCerrado(g.ref)" class="px-2 py-1 rounded-lg bg-slate-800 text-white text-[10px] font-black" :title="'Cerrado por ' + (P.cierreDe(g.ref).cerrado_por || '') + ' · ' + String(P.cierreDe(g.ref).cerrado_at || '').slice(0, 10)" :data-cerrado="g.ref"><i class="fa-solid fa-lock mr-1"></i>CERRADO</span>
                <button v-if="P.pedidoCerrado(g.ref) && adminGeneral" @click="P.reabrirPedido(g)" class="px-2 py-1 rounded-lg border border-slate-400 bg-white text-slate-700 text-[11px] font-bold" title="Solo Admin general"><i class="fa-solid fa-lock-open mr-1"></i>Reabrir</button>
                <button v-if="!P.pedidoCerrado(g.ref) && P.puedeGestionarPedido.value && (g.ocs.length || g.cots.length)" @click="P.cerrarPedido(g)" class="px-3 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-bold" title="Pedido listo: bloquea sus cotizaciones y OC" :data-cerrar="g.ref"><i class="fa-solid fa-lock mr-1"></i>Cerrar pedido</button>
                <button v-if="P.otDeGrupo(g)" @click="P.resumenGrupo(g)" :disabled="P.generandoResumen.value === g.key" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold disabled:opacity-50" title="PDF con lo pedido, cotizado y comprado (con links); queda adjunto a la OT" :data-resumen="g.ref"><i :class="['fa-solid mr-1', P.generandoResumen.value === g.key ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i>Resumen PDF</button>
                <button v-if="g.tipo === 'REPORT'" @click="P.abrirReport(g.repId)" class="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold" :data-ver-report="g.repId"><i class="fa-solid fa-eye mr-1"></i>Ver report</button>
              </span>
            </div>
          </td>
        </tr>
        <tr v-for="p in g.items" :key="p.key" :class="['align-top hover:bg-slate-50', 'border-l-4 ' + (g.ambito === 'NAVES' ? 'border-l-amber-400' : 'border-l-sky-400')]">
          <td class="p-2.5 whitespace-nowrap">
            <span v-if="p.origen === 'TALLER' && p.ambito === 'NAVES'" class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold"><i class="fa-solid fa-warehouse mr-1"></i>NAVES<span v-if="p.lugar"> · {{ p.lugar }}</span></span>
            <span v-else-if="p.origen === 'TALLER'" @click="P.abrirReport(p.raw.intervencion_id)" :title="p.raw.intervencion_id != null ? 'Ver el report' : ''" class="cursor-pointer hover:ring-2 hover:ring-sky-300 px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-300 text-[10px] font-bold"><i class="fa-solid fa-truck-pickup mr-1"></i>TERRENO<span v-if="p.lugar"> · {{ p.lugar }}</span></span>
            <span v-else class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-900 border border-blue-200 text-[10px] font-bold"><img src="icons/logo-crtg.png" class="h-3.5">{{ p.origen }}</span>
          </td>
          <td class="p-2.5 font-mono whitespace-nowrap">{{ formatDateForDisplay(p.fecha) }}</td>
          <td class="p-2.5"><button @click="verDetallePorAfiString(p.afi)" class="font-bold text-amber-700 hover:underline">{{ p.afi }}</button><span class="block text-slate-500">{{ p.equipo }}</span></td>
          <td class="p-2.5 max-w-[280px]"><b class="text-slate-800 whitespace-pre-line">{{ p.descripcion }}</b><span v-if="p.detalle" class="block text-slate-500">{{ p.detalle }}</span></td>
          <td class="p-2.5"><div class="flex gap-1"><a v-for="(u, i) in p.fotos" :key="i" :href="u" target="_blank" rel="noopener"><img :src="u" class="w-10 h-10 object-cover rounded border"></a></div></td>
          <td class="p-2.5">{{ p.solicitante }}</td>
          <td class="p-2.5">
            <select v-if="puedeEditar" :value="p.estado" @change="P.guardarPedido(p, { estado: $event.target.value })" :class="['p-1.5 border rounded font-bold text-[11px]', P.ESTADOS_PEDIDO[p.estado]?.c]">
              <option v-for="(v, k) in P.ESTADOS_PEDIDO" :key="k" :value="k">{{ v.l }}</option>
            </select>
            <span v-else :class="['px-2 py-0.5 rounded border text-[10px] font-bold', P.ESTADOS_PEDIDO[p.estado]?.c]">{{ P.ESTADOS_PEDIDO[p.estado]?.l }}</span>
            <div v-if="p.reparada" class="mt-1"><button @click="verReparacion(p)" class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold whitespace-nowrap" :title="'Falla reparada' + (p.reparadaPor ? ' por ' + p.reparadaPor : '')"><i class="fa-solid fa-circle-check mr-1"></i>LISTO · reparada<i v-if="p.reparadaHist || p.raw.reparado_int_id" class="fa-solid fa-file-pdf ml-1"></i></button></div>
          </td>
          <td class="p-2.5"><input type="date" :value="p.fecha_aprox" :disabled="!puedeEditar" @change="P.guardarPedido(p, { fecha_aprox: $event.target.value })" class="p-1.5 border rounded"></td>
          <td class="p-2.5"><input v-if="p.estado === 'RECIBIDO'" type="date" :value="p.fecha_recibido" :disabled="!puedeEditar" @change="P.guardarPedido(p, { fecha_recibido: $event.target.value })" class="p-1.5 border rounded border-emerald-300 bg-emerald-50 font-bold text-emerald-800"><span v-else class="text-slate-300">—</span></td>
          <td class="p-2.5"><input :value="p.nota" :disabled="!puedeEditar" @change="P.guardarPedido(p, { nota: $event.target.value })" placeholder="Ej: pedido a proveedor X" class="p-1.5 border rounded w-44"></td>
          <td v-if="isAdmin" class="p-2.5"><button v-if="p.origen !== 'TALLER'" @click="P.eliminarPedido(p)" class="text-slate-300 hover:text-rose-600" title="Eliminar"><i class="fa-solid fa-trash"></i></button></td>
        </tr>
        </template>
        <tr v-if="!P.pedidosFiltrados.value.length"><td colspan="11" class="p-8 text-center text-slate-400 font-bold">No hay pedidos con esos filtros.</td></tr>
      </tbody>
    </table>
  </div>

  <!-- Ventana: report de la OT Terreno + todo lo pedido en él (2026-12-09) -->
  <div v-if="P.reportVer.value" class="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-3" @click.self="P.reportVer.value = null" data-modal-report>
    <div class="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
      <div class="px-4 py-3 bg-slate-900 text-white flex items-center gap-2">
        <i class="fa-solid fa-file-lines text-sky-300"></i>
        <b>{{ P.reportVer.value.folio ? 'OT Terreno N° ' + P.reportVer.value.folio + ' · ' : '' }}Report N° {{ P.reportVer.value.repId }}</b>
        <span v-if="P.reportVer.value.r" class="text-slate-300 text-xs">· AFI {{ P.reportVer.value.r.afi }} · {{ formatDateForDisplay(P.reportVer.value.r.fecha) }}</span>
        <button v-if="P.reportVer.value.r" @click="P.pdfReport()" :disabled="P.armandoPDF.value" class="ml-auto px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-bold" title="OT Terreno + pedido (cotizaciones y OC) + todas las reparaciones (app y subidas a mano)"><i :class="['fa-solid mr-1', P.armandoPDF.value ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i>PDF completo</button>
        <button @click="P.reportVer.value = null" :class="['text-xl px-2', P.reportVer.value.r ? '' : 'ml-auto']" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="overflow-auto p-4 space-y-4 bg-slate-100">
        <div class="bg-white rounded-xl border p-3">
          <b class="text-xs uppercase text-slate-600"><i class="fa-solid fa-cart-flatbed text-orange-500 mr-1"></i>Repuestos pedidos en este report ({{ P.reportVer.value.pedidos.length }})</b>
          <div v-for="p in P.reportVer.value.pedidos" :key="p.key" class="flex items-center gap-3 py-2 border-b last:border-0 text-xs">
            <div class="flex-1"><b class="text-slate-800">{{ p.descripcion }}</b><span v-if="p.detalle" class="block text-slate-500">{{ p.detalle }}</span></div>
            <a v-for="(u, i) in p.fotos" :key="i" :href="u" target="_blank" rel="noopener"><img :src="u" class="w-10 h-10 object-cover rounded border"></a>
            <span :class="['px-2 py-0.5 rounded border text-[10px] font-bold', P.ESTADOS_PEDIDO[p.estado]?.c]">{{ P.ESTADOS_PEDIDO[p.estado]?.l }}</span>
            <span v-if="p.reparada" class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold"><i class="fa-solid fa-circle-check mr-1"></i>LISTO · reparada</span>
          </div>
        </div>
        <!-- 2026-12-16: TODO lo enlazado a esta OT Terreno: fallas y sus reparaciones (app y subidas a mano) + compras -->
        <div v-if="enl" class="bg-white rounded-xl border p-3 space-y-2 text-xs">
          <div class="flex flex-wrap items-center gap-2"><b class="uppercase text-slate-600 flex-1"><i class="fa-solid fa-link text-emerald-600 mr-1"></i>Enlazado a {{ enl.ref }}</b>
            <button @click="P.irAOTTerreno(P.reportVer.value.r)" class="px-2 py-1 rounded-lg border font-bold text-amber-800 hover:bg-amber-50"><i class="fa-solid fa-clipboard-list mr-1"></i>Ver en OT Terreno</button></div>
          <div class="divide-y border rounded-lg">
            <div v-for="f in enl.fallas" :key="f.n" class="flex flex-wrap items-center gap-2 px-2 py-1.5">
              <span :class="['w-5 h-5 rounded-full text-white text-[10px] font-black flex items-center justify-center', f.estado === 'REPARADA' ? 'bg-emerald-600' : 'bg-amber-500']">{{ f.n }}</span>
              <span class="flex-1 min-w-[180px]"><b>{{ f.descripcion }}</b><span v-if="f.sistema" class="text-slate-400"> · {{ f.sistema }}</span>
                <span v-if="f.estado === 'REPARADA'" class="block text-[10px] text-slate-500">Reparada{{ f.reparado_por ? ' por ' + f.reparado_por : '' }}{{ f.reparado_at ? ' · ' + formatDateForDisplay(String(f.reparado_at).slice(0, 10)) : '' }}</span></span>
              <span :class="['px-2 py-0.5 rounded-full border text-[10px] font-bold', f.estado === 'REPARADA' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-amber-50 text-amber-800 border-amber-300']">{{ f.estado }}</span>
              <button v-for="x in f.app" :key="x.id" @click="verApp(x.id)" class="px-2 py-0.5 rounded-lg border border-emerald-300 text-emerald-700 font-bold"><i class="fa-solid fa-wrench mr-1"></i>Report N° {{ x.id }} · {{ formatDateForDisplay(x.fecha) }}{{ x.terminado === false ? ' · avance' : '' }}</button>
              <button v-if="f.hist" @click="verHist(f.hist)" class="px-2 py-0.5 rounded-lg border border-sky-300 text-sky-700 font-bold"><i class="fa-solid fa-file-pdf mr-1"></i>Documento subido{{ f.hist.fecha ? ' · ' + formatDateForDisplay(f.hist.fecha) : '' }}</button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 pt-1"><b class="text-slate-600"><i class="fa-solid fa-cart-shopping text-emerald-600 mr-1"></i>Compras:</b>
            <span>{{ enl.ocs.length }} OC · total <b>{{ P.fmtCLP(enl.total) }}</b> · {{ enl.cots.length }} cotización(es)</span>
            <span v-if="enl.cierre" class="px-2 py-0.5 rounded-full bg-slate-700 text-white text-[10px] font-bold">PEDIDO CERRADO</span></div>
          <div v-for="o in enl.ocs" :key="'o' + o.id" class="flex items-center gap-2 pl-4"><b class="text-emerald-800">OC {{ o.numero }}</b><span>{{ o.proveedor }}</span><span class="font-mono">{{ P.fmtCLP(o.precio) }}</span>
            <button @click="P.verArchivos('OC ' + o.numero, P.archivosOC(o), o.raw && o.raw.items)" class="text-sky-700 font-bold hover:underline">Ver</button></div>
          <div v-for="c in enl.cots" :key="'c' + c.id" class="flex items-center gap-2 pl-4"><b class="text-violet-800">Cotización</b><span>{{ c.proveedor || '—' }}</span><span v-if="c.precio" class="font-mono">{{ P.fmtCLP(c.precio) }}</span>
            <button @click="P.verArchivos('Cotización ' + (c.proveedor || ''), c.archivos && c.archivos.length ? c.archivos : (c.link ? [{ url: c.link, nombre: 'Documento' }] : []), c.items)" class="text-sky-700 font-bold hover:underline">Ver</button></div>
        </div>
        <p v-if="P.reportVer.value.cargando" class="text-center text-slate-500 py-6"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Cargando report…</p>
        <p v-else-if="P.reportVer.value.error" class="text-center text-rose-600 font-bold py-6">{{ P.reportVer.value.error }}</p>
        <div v-else class="overflow-x-auto"><div class="mx-auto bg-white shadow" style="width:794px" v-html="P.reportVer.value.html"></div></div>
      </div>
    </div>
  </div>

  <!-- Subir COTIZACIÓN u OC al pedido (2026-12-09): hasta 5 archivos cada una -->
  <div v-if="P.docForm.value" class="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-3" @click.self="P.docForm.value = null" data-modal-oc>
    <div :class="['bg-white rounded-2xl w-full max-h-[94vh] flex flex-col overflow-hidden', P.docForm.value.archivos.length ? 'max-w-6xl' : 'max-w-lg']">
      <div :class="['px-4 py-3 text-white flex items-center gap-2', P.docForm.value.tipo === 'OC' ? 'bg-emerald-700' : 'bg-violet-700']"><i :class="['fa-solid', P.TIPOS_DOC[P.docForm.value.tipo].i]"></i><b>{{ P.docForm.value.id ? 'Editar ' : '' }}{{ P.TIPOS_DOC[P.docForm.value.tipo].t }} · Pedido {{ P.docForm.value.ref }}</b><button @click="P.docForm.value = null" class="ml-auto text-xl" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button></div>
      <div :class="['flex-1 min-h-0', P.docForm.value.archivos.length ? 'grid md:grid-cols-2' : '']">
      <!-- 2026-12-09: documento a la vista mientras se completan los ítems -->
      <div v-if="P.docForm.value.archivos.length" class="bg-slate-800 flex flex-col min-h-[50vh] md:min-h-0" data-preview-doc>
        <div class="flex gap-1 p-2 overflow-x-auto">
          <button v-for="(a, i) in P.docForm.value.archivos" :key="a.url" @click="P.docForm.value.verIdx = i"
            :class="['px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap', (P.docForm.value.verIdx || 0) === i ? 'bg-white text-slate-800' : 'bg-slate-700 text-slate-200']">{{ i + 1 }}. {{ a.nombre.slice(0, 22) }}</button>
          <a :href="P.docForm.value.archivos[Math.min(P.docForm.value.verIdx || 0, P.docForm.value.archivos.length - 1)].url" target="_blank" rel="noopener" class="ml-auto px-2 py-1 rounded text-[10px] font-bold bg-slate-700 text-slate-200 whitespace-nowrap"><i class="fa-solid fa-up-right-from-square mr-1"></i>Abrir</a>
        </div>
        <template v-for="(a, i) in P.docForm.value.archivos" :key="'v' + a.url">
          <div v-if="Math.min(P.docForm.value.verIdx || 0, P.docForm.value.archivos.length - 1) === i" class="flex-1 min-h-0 overflow-auto bg-slate-700">
            <img v-if="a.imagen" :src="a.url" class="w-full h-auto">
            <iframe v-else :src="a.url" class="w-full h-full min-h-[70vh] bg-white" title="Documento"></iframe>
          </div>
        </template>
      </div>
      <div class="p-4 space-y-3 text-xs overflow-auto">
        <div class="grid grid-cols-2 gap-2">
          <button v-for="(t, k) in P.TIPOS_DOC" :key="k" :disabled="!!P.docForm.value.id" @click="P.docForm.value.tipo = k" :class="['py-2 rounded-xl border-2 font-black', P.docForm.value.tipo === k ? (k === 'OC' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-violet-600 text-white border-violet-600') : 'bg-white text-slate-600 border-slate-200']"><i :class="['fa-solid mr-1', t.i]"></i>{{ t.t }}</button>
        </div>
        <p class="text-slate-600"><b>AFI {{ P.docForm.value.afi }}</b> {{ P.docForm.value.equipo }} · {{ P.docForm.value.items.length }} repuesto(s).<template v-if="P.docForm.value.tipo === 'OC'"> La OC queda también en el módulo <b>OC</b>, con el equipo y este N° de pedido.</template></p>
        <div>
          <span class="font-bold text-slate-600">Archivos (PDF o fotos) · {{ P.docForm.value.archivos.length }} de {{ P.MAX_ARCHIVOS_DOC }}</span>
          <div class="grid grid-cols-5 gap-2 mt-1">
            <div v-for="(a, i) in P.docForm.value.archivos" :key="a.url" class="relative border rounded-lg overflow-hidden h-16 bg-slate-50 flex items-center justify-center">
              <img v-if="a.imagen" :src="a.url" class="w-full h-full object-cover"><span v-else class="text-[9px] font-bold text-slate-600 px-1 text-center break-all"><i class="fa-solid fa-file-pdf text-rose-600 text-lg block"></i>{{ a.nombre.slice(0, 18) }}</span>
              <button @click="P.quitarArchivoDoc(i)" class="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-white/90 text-rose-600 text-[10px]" aria-label="Quitar"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <label v-if="P.docForm.value.archivos.length < P.MAX_ARCHIVOS_DOC" class="border-2 border-dashed rounded-lg h-16 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 text-slate-500 font-bold">
              <input type="file" accept=".pdf,image/*" multiple class="hidden" @change="P.subirArchivoDoc">
              <i :class="['fa-solid', P.docForm.value.subiendo ? 'fa-spinner fa-spin' : 'fa-plus']"></i><span class="text-[9px]">{{ P.docForm.value.subiendo ? 'Subiendo' : 'Agregar' }}</span>
            </label>
          </div>
        </div>
        <p v-if="P.docForm.value.leyendo" class="text-sky-700 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i>{{ P.docForm.value.leyendo }}</p>
        <p v-else-if="P.docForm.value.leido && P.docForm.value.leido.editando" class="bg-amber-50 border border-amber-200 rounded-lg p-2 text-amber-900"><i class="fa-solid fa-pen mr-1"></i>Editando el documento guardado: cambia lo que necesites y guarda.</p>
        <p v-else-if="P.docForm.value.leido && !P.docForm.value.leido.error" class="bg-sky-50 border border-sky-200 rounded-lg p-2 text-sky-900"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>Leído del documento: {{ [P.docForm.value.leido.numero && 'N° ' + P.docForm.value.leido.numero, P.docForm.value.leido.proveedor, P.docForm.value.leido.total ? 'total ' + P.fmtCLP(P.docForm.value.leido.total) : '', P.docForm.value.leido.neto ? 'neto ' + P.fmtCLP(P.docForm.value.leido.neto) : ''].filter(Boolean).join(' · ') || 'no se encontraron datos, complétalos a mano' }}. Revisa antes de guardar.</p>
        <details v-if="P.docForm.value.leido && P.docForm.value.leido.texto !== undefined" class="text-[11px]"><summary class="cursor-pointer font-bold text-slate-500">Ver el texto que se leyó del documento</summary>
          <pre class="mt-1 p-2 bg-slate-50 border rounded-lg max-h-48 overflow-auto whitespace-pre-wrap">{{ P.docForm.value.leido.texto || '(no se pudo sacar texto: el documento puede ser una imagen de mala calidad)' }}</pre></details>
        <p v-else-if="P.docForm.value.leido && P.docForm.value.leido.error" class="text-amber-700">No se pudo leer el documento ({{ P.docForm.value.leido.error }}). Completa los datos a mano.</p>
        <!-- ÍTEMS: qué se cotizó / compró a este proveedor y a qué precio (se llenan solos al leer el documento) -->
        <div class="border rounded-xl overflow-hidden" data-lineas>
          <div class="px-3 py-2 bg-slate-50 flex items-center gap-2"><b class="text-slate-700">Ítems {{ P.docForm.value.tipo === 'OC' ? 'comprados' : 'cotizados' }} a este proveedor</b>
            <span class="text-slate-400">· marca los que van en este documento</span>
            <button @click="P.agregarLinea(P.docForm.value)" class="ml-auto text-[11px] font-bold text-emerald-700"><i class="fa-solid fa-plus mr-1"></i>Ítem</button></div>
          <div v-for="(l, i) in P.docForm.value.lineas" :key="i" :class="['flex items-center gap-2 px-3 py-1.5 border-t', l.sel ? '' : 'opacity-50']">
            <input type="checkbox" v-model="l.sel" @change="P.recalcularMonto(P.docForm.value)" class="w-4 h-4 accent-emerald-600 shrink-0">
            <div class="flex-1 min-w-0">
              <input v-model="l.descripcion" class="w-full p-1 border rounded text-[11px] font-bold" placeholder="Descripción del ítem">
              <span v-if="l.origen === 'DOC'" class="text-[9px] font-bold text-sky-700">leído del documento</span>
              <span v-else-if="l.leido" class="text-[9px] text-sky-700" :title="l.leido">precio leído: "{{ l.leido.slice(0, 30) }}"</span>
              <span v-else-if="l.sinPrecio" class="text-[9px] font-bold text-amber-700">está en el documento · escribe el precio</span>
              <span v-else-if="l.enDoc === false" class="text-[9px] text-slate-400">no aparece en el documento</span>
            </div>
            <input v-model="l.cantidad" @input="P.calcLinea(P.docForm.value, l)" inputmode="decimal" class="w-12 p-1 border rounded text-[11px] text-center" title="Cantidad">
            <span class="text-slate-400 text-[10px]">×</span>
            <input v-model="l.unitario" @input="P.calcLinea(P.docForm.value, l)" inputmode="numeric" class="w-20 p-1 border rounded text-[11px] font-mono text-right" placeholder="$ unit." title="Precio unitario">
            <span class="text-slate-400 text-[10px]">=</span>
            <input v-model="l.monto" @input="P.recalcularMonto(P.docForm.value)" inputmode="numeric" class="w-24 p-1 border rounded text-[11px] font-mono font-bold text-right bg-slate-50" placeholder="$ total" title="Total del ítem (cantidad × unitario)">
            <button v-if="l.origen !== 'PEDIDO'" @click="P.quitarLinea(P.docForm.value, i)" class="text-slate-300 hover:text-rose-600" aria-label="Quitar"><i class="fa-solid fa-xmark"></i></button>
            <span v-else class="w-3"></span>
          </div>
          <div class="px-3 py-1.5 border-t bg-slate-50 text-right font-bold text-slate-700">Suma ítems: {{ P.fmtCLP(P.totalLineas(P.docForm.value)) }}<span v-if="P.docForm.value.leido && P.docForm.value.leido.total" class="text-slate-500 font-normal"> · total del documento {{ P.fmtCLP(P.docForm.value.leido.total) }}</span></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label class="block"><span class="font-bold text-slate-600">{{ P.docForm.value.tipo === 'OC' ? 'N° OC *' : 'N° cotización' }}</span><input v-model="P.docForm.value.numero" class="w-full p-2 border rounded-lg font-mono font-bold" :placeholder="P.docForm.value.tipo === 'OC' ? 'Ej: 4521' : 'Opcional'"></label>
          <label class="block"><span class="font-bold text-slate-600">Fecha</span><input type="date" v-model="P.docForm.value.fecha" class="w-full p-2 border rounded-lg"></label>
          <label class="block col-span-2"><span class="font-bold text-slate-600">Proveedor</span><input v-model="P.docForm.value.proveedor" list="dl-prov-oc" class="w-full p-2 border rounded-lg uppercase" placeholder="Escribe o elige"><datalist id="dl-prov-oc"><option v-for="x in P.proveedoresOC.value" :key="x" :value="x"></option></datalist></label>
          <label class="block col-span-2"><span class="font-bold text-slate-600">{{ P.docForm.value.tipo === 'OC' ? 'Monto comprado ($)' : 'Monto cotizado ($)' }}</span><div class="w-full p-2 border rounded-lg font-mono font-black text-base bg-slate-50" data-total-doc>{{ P.fmtCLP(P.totalLineas(P.docForm.value)) }} <span class="text-[10px] font-sans font-bold text-slate-400">suma de los ítems con ✓</span></div></label>
          <label class="block col-span-2"><span class="font-bold text-slate-600">Descripción</span><textarea v-model="P.docForm.value.descripcion" rows="2" class="w-full p-2 border rounded-lg"></textarea></label>
        </div>
        <label v-if="P.docForm.value.tipo === 'OC'" class="flex items-center gap-2 font-bold text-slate-700"><input type="checkbox" v-model="P.docForm.value.marcarPedido" class="w-4 h-4 accent-emerald-600">Marcar como "Pedido" los repuestos marcados en esta OC</label>
        <button @click="P.guardarDoc()" :disabled="P.docForm.value.guardando || P.docForm.value.subiendo" :class="['w-full py-3 rounded-xl text-white font-black disabled:opacity-50', P.docForm.value.tipo === 'OC' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-violet-600 hover:bg-violet-700']"><i :class="['fa-solid mr-1', P.docForm.value.guardando ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i>Guardar {{ P.docForm.value.tipo === 'OC' ? 'OC' : 'cotización' }} en el pedido</button>
      </div>
      </div>
    </div>
  </div>

  <!-- Archivos de una cotización / OC -->
  <div v-if="P.docVer.value" class="fixed inset-0 z-[75] bg-black/70 flex items-center justify-center p-3" @click.self="P.docVer.value = null">
    <div class="bg-white rounded-2xl w-full max-w-2xl p-4 space-y-3">
      <div class="flex items-center"><b class="text-slate-800">{{ P.docVer.value.titulo }}</b><button @click="P.docVer.value = null" class="ml-auto text-xl text-slate-400" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <a v-for="a in P.docVer.value.archivos" :key="a.url" :href="a.url" target="_blank" rel="noopener" class="border rounded-xl overflow-hidden hover:shadow">
          <img v-if="a.imagen" :src="a.url" class="w-full h-32 object-cover"><div v-else class="h-32 flex flex-col items-center justify-center bg-slate-50"><i class="fa-solid fa-file-pdf text-rose-600 text-3xl"></i></div>
          <div class="px-2 py-1 text-[11px] font-bold text-slate-700 truncate">{{ a.nombre }}</div></a>
      </div>
      <p v-if="!P.docVer.value.archivos.length" class="text-slate-400 text-sm">Sin archivos.</p>
      <div v-if="(P.docVer.value.items || []).length" class="border rounded-xl overflow-hidden text-xs">
        <div v-for="(it, i) in P.docVer.value.items" :key="i" class="flex gap-2 px-3 py-1.5 border-b last:border-0"><span class="flex-1 font-bold text-slate-700">{{ it.descripcion }}</span><span class="text-slate-500">x{{ it.cantidad }}</span><b class="font-mono w-24 text-right">{{ it.monto ? P.fmtCLP(it.monto) : '—' }}</b></div>
        <div class="px-3 py-1.5 bg-slate-50 text-right font-black">Total ítems {{ P.fmtCLP(P.docVer.value.items.reduce((s, x) => s + (Number(x.monto) || 0), 0)) }}</div>
      </div>
    </div>
  </div>
</section>`,
  setup() {
    onMounted(P.cargarPedidos);
    // 2026-12-16: falla reparada → abre el documento que la cerró (Historial o report de la app)
    const verReparacion = (p) => {
      const h = p.reparadaHist && dbIntervenciones.value.find(i => String(i.id) === String(p.reparadaHist));
      if (h) return verDocumento(h);
      if (p.raw && p.raw.reparado_int_id) return abrirDocumento(`?doc=APP-${p.raw.reparado_int_id}`);
      alert('Falla reparada' + (p.reparadaPor ? ' por ' + p.reparadaPor : '') + ' (sin documento enlazado).');
    };
    const enl = Vue.computed(() => (P.reportVer.value && P.reportVer.value.r ? P.enlacesOTT(P.reportVer.value.r, P.reportVer.value.reps || []) : null));
    const verApp = (id) => abrirDocumento(`?doc=APP-${id}`);
    const verHist = (h) => (h.noCargado ? alert('El registro del Historial N° ' + h.id + ' no está cargado.') : verDocumento(h));
    return { P, enl, verApp, verHist, verReparacion, puedeEditar, isAdmin, adminGeneral, formatDateForDisplay, verDetallePorAfiString };
  }
};
