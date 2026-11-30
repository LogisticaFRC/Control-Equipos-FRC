// =====================================================================
// FINANZAS · COMPRAS DE ACTIVOS · vista (lógica en compras.service.js)
// =====================================================================
import * as S from './compras.service.js';
import { puedeEditar, esAdminGeneral } from '../../core/store.js';

const { onMounted } = Vue;

const BADGE = { auto: 'bg-emerald-100 text-emerald-800', manual: 'bg-indigo-100 text-indigo-800', revisar: 'bg-amber-100 text-amber-800', sin: 'bg-slate-100 text-slate-500', ninguno: 'bg-slate-100 text-slate-400' };

export default {
  name: 'ComprasActivos',
  template: `
<div class="space-y-4">
  <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-wrap items-center gap-3">
    <div class="w-11 h-11 rounded-xl bg-yellow-500 text-slate-900 flex items-center justify-center text-xl"><i class="fa-solid fa-file-invoice-dollar"></i></div>
    <div class="mr-auto">
      <h2 class="text-xl font-black text-slate-800 leading-tight">Compras de activos</h2>
      <p class="text-xs text-slate-500">Planilla "Compras AFR" 2018–2026 cruzada con los equipos · <i class="fa-solid fa-lock text-[10px]"></i> solo Finanzas y Admin general</p>
    </div>
    <div class="flex bg-slate-100 rounded-xl p-1 text-sm font-bold">
      <button v-for="t in [['compras','Compras','fa-list'],['equipos','Por equipo','fa-truck'],['resumen','Resumen','fa-chart-column']]" :key="t[0]" @click="vista = t[0]" :class="vista === t[0] ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-white'" class="px-3 py-1.5 rounded-lg"><i :class="'fa-solid ' + t[2]" class="mr-1"></i>{{ t[1] }}</button>
    </div>
    <button v-if="esAdminGeneral" @click="exportar" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl text-sm"><i class="fa-solid fa-file-excel mr-1"></i>Excel</button>
  </div>
  <div v-if="error" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">{{ error }}</div>
  <div v-if="cargando" class="text-center text-slate-500 py-10"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Cargando…</div>

  <template v-else>
    <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
      <input v-model="filtro.texto" placeholder="Buscar serie, AFI, descripción, proveedor, factura…" class="border border-slate-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[220px]">
      <template v-if="vista === 'compras'">
        <select v-model="filtro.anio" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todos los años</option><option v-for="a in anios" :key="a" :value="a">{{ a }}</option></select>
        <select v-model="filtro.forma" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Toda forma de pago</option><option v-for="f in formas" :key="f" :value="f">{{ f }}</option></select>
        <select v-model="filtro.enlace" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Con y sin equipo</option><option value="con">Con equipo</option><option value="sin">Sin equipo / revisar</option><option value="revisar">Solo revisar</option><option value="ninguno">Marcados "no es equipo"</option></select>
      </template>
    </div>

    <!-- KPI -->
    <div v-if="vista !== 'resumen'" class="grid grid-cols-2 md:grid-cols-5 gap-3">
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Compras</div><div class="text-2xl font-black text-slate-800">{{ totales.n }}</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Valor neto</div><div class="text-xl font-black text-slate-800">{{ pesos(totales.neto) }}</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Valor bruto</div><div class="text-xl font-black text-slate-800">{{ pesos(totales.bruto) }}</div></div>
      <div class="bg-emerald-50 rounded-2xl border border-emerald-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-emerald-700">Enlazadas a equipo</div><div class="text-2xl font-black text-emerald-800">{{ totales.conEquipo }}</div></div>
      <div class="bg-amber-50 rounded-2xl border border-amber-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-amber-700">Por revisar</div><div class="text-2xl font-black text-amber-800">{{ totales.revisar }}</div></div>
    </div>

    <!-- COMPRAS -->
    <div v-if="vista === 'compras'" class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <table class="w-full text-sm min-w-[1100px]">
        <thead class="bg-slate-800 text-white text-xs"><tr><th class="p-2">Fecha</th><th class="p-2">Serie / patente</th><th class="p-2">Equipo</th><th class="p-2 text-left">Descripción</th><th class="p-2">Proveedor</th><th class="p-2">Forma de pago</th><th class="p-2 text-right">Neto</th><th class="p-2 text-right">Bruto</th><th class="p-2">Factura</th></tr></thead>
        <tbody>
          <tr v-for="c in filtradas" :key="c.id" @click="sel = c" class="border-t border-slate-100 hover:bg-yellow-50 cursor-pointer align-top">
            <td class="p-2 text-center text-xs whitespace-nowrap">{{ fechaCorta(c.fecha) || c.anio }}</td>
            <td class="p-2 text-center text-xs font-mono">{{ c.serie }}</td>
            <td class="p-2 text-center"><span :class="BADGE[c._e.estado]" class="px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap" :title="c._e.via">{{ c._e.eq ? 'AFI ' + c._e.eq.afi : (c._e.estado === 'revisar' ? 'Revisar' : c._e.estado === 'ninguno' ? 'No es equipo' : '—') }}</span></td>
            <td class="p-2 text-xs font-semibold text-slate-700 max-w-xs">{{ c.descripcion }}</td>
            <td class="p-2 text-center text-xs">{{ c.proveedor }}</td>
            <td class="p-2 text-center text-xs">{{ c.forma_pago }}<div v-if="c.empresa_leasing" class="text-[10px] text-slate-400">{{ c.empresa_leasing }}</div></td>
            <td class="p-2 text-right font-bold whitespace-nowrap">{{ pesos(c.valor_neto) }}</td>
            <td class="p-2 text-right text-xs whitespace-nowrap">{{ pesos(c.valor_bruto) }}</td>
            <td class="p-2 text-center text-xs">{{ c.factura }}</td>
          </tr>
          <tr v-if="!filtradas.length"><td colspan="9" class="p-6 text-center text-slate-400">Sin compras</td></tr>
        </tbody>
      </table>
    </div>

    <!-- POR EQUIPO -->
    <div v-else-if="vista === 'equipos'" class="space-y-2">
      <p class="text-xs text-slate-500 px-1">{{ porEquipo.length }} equipos con compra registrada · {{ equiposSinCompra }} equipos del inventario sin compra en la planilla.</p>
      <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table class="w-full text-sm min-w-[900px]">
          <thead class="bg-slate-800 text-white text-xs"><tr><th class="p-2">AFI</th><th class="p-2 text-left">Equipo</th><th class="p-2">Fecha compra</th><th class="p-2">Forma de pago</th><th class="p-2 text-right">Valor neto</th><th class="p-2 text-right">Valor bruto</th><th class="p-2">Compras</th></tr></thead>
          <tbody>
            <tr v-for="o in porEquipo" :key="o.eq.afi" @click="sel = o.compras[0]" class="border-t border-slate-100 hover:bg-yellow-50 cursor-pointer">
              <td class="p-2 text-center font-black">{{ o.eq.afi }}</td>
              <td class="p-2 text-xs"><b>{{ o.eq.tipo }}</b> <span class="text-slate-500">{{ o.eq.marca }} {{ o.eq.modelo }}</span></td>
              <td class="p-2 text-center text-xs">{{ fechaCorta(o.fecha) }}</td>
              <td class="p-2 text-center text-xs">{{ [...new Set(o.compras.map(c => c.forma_pago).filter(Boolean))].join(' / ') }}</td>
              <td class="p-2 text-right font-bold">{{ pesos(o.neto) }}</td>
              <td class="p-2 text-right text-xs">{{ pesos(o.bruto) }}</td>
              <td class="p-2 text-center">{{ o.compras.length }}</td>
            </tr>
            <tr v-if="!porEquipo.length"><td colspan="7" class="p-6 text-center text-slate-400">Sin equipos enlazados</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- RESUMEN -->
    <div v-else class="grid lg:grid-cols-2 gap-3">
      <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div class="px-4 py-2 bg-slate-800 text-white font-bold text-sm">Compras anuales (activo fijo)</div>
        <table class="w-full text-sm"><thead class="bg-slate-100 text-xs text-slate-600"><tr><th class="p-2">Año</th><th class="p-2">Compras</th><th class="p-2 text-right">Neto</th><th class="p-2 text-right">Bruto</th><th class="p-2 text-right">Neto en leasing</th></tr></thead>
          <tbody><tr v-for="a in porAnio" :key="a.anio" class="border-t border-slate-100"><td class="p-2 text-center font-black">{{ a.anio }}</td><td class="p-2 text-center">{{ a.n }}</td><td class="p-2 text-right font-bold">{{ pesos(a.neto) }}</td><td class="p-2 text-right text-xs">{{ pesos(a.bruto) }}</td><td class="p-2 text-right text-xs">{{ pesos(a.leasing) }}</td></tr></tbody>
        </table>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div class="px-4 py-2 bg-slate-800 text-white font-bold text-sm">Por forma de pago</div>
        <table class="w-full text-sm"><thead class="bg-slate-100 text-xs text-slate-600"><tr><th class="p-2 text-left">Forma de pago</th><th class="p-2">Compras</th><th class="p-2 text-right">Neto</th></tr></thead>
          <tbody><tr v-for="f in porForma" :key="f.forma" class="border-t border-slate-100"><td class="p-2 font-semibold text-xs">{{ f.forma }}</td><td class="p-2 text-center">{{ f.n }}</td><td class="p-2 text-right font-bold">{{ pesos(f.neto) }}</td></tr></tbody>
        </table>
      </div>
    </div>
  </template>

  <!-- DETALLE -->
  <div v-if="sel" class="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" @click.self="sel = null">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
      <div class="px-5 py-3 bg-slate-800 text-white font-black rounded-t-2xl flex items-center gap-2"><i class="fa-solid fa-file-invoice-dollar text-yellow-400"></i>Compra {{ sel.anio }}<button @click="sel = null" class="ml-auto"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="p-5 space-y-4 text-sm">
        <div class="font-bold text-slate-800">{{ sel.descripcion }}</div>
        <div class="rounded-xl border p-3" :class="enlaceDe(sel).eq ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'">
          <div class="text-[11px] font-bold uppercase text-slate-500">Equipo</div>
          <div v-if="enlaceDe(sel).eq" class="font-black text-slate-800">AFI {{ enlaceDe(sel).eq.afi }} · {{ enlaceDe(sel).eq.tipo }} <span class="font-normal text-slate-500">{{ enlaceDe(sel).eq.marca }} {{ enlaceDe(sel).eq.modelo }}</span></div>
          <div v-else-if="enlaceDe(sel).opciones" class="text-amber-800">Calza con: <b>{{ enlaceDe(sel).opciones.map(e => e.afi).join(', ') }}</b> → elige uno abajo</div>
          <div v-else class="text-slate-500">Sin equipo enlazado</div>
          <div class="text-[11px] text-slate-500 mt-0.5">{{ enlaceDe(sel).via }}</div>
          <div v-if="puedeEditar" class="flex flex-wrap gap-2 mt-2 items-center">
            <input :value="sel.afi_manual && sel.afi_manual !== '-' ? sel.afi_manual : ''" @change="enlazar(sel, $event.target.value)" list="dl-afi-compras" placeholder="Enlazar AFI a mano" class="border border-slate-300 rounded-lg px-2 py-1 text-sm w-40">
            <datalist id="dl-afi-compras"><option v-for="a in opcionesAfi" :key="a" :value="a"></option></datalist>
            <button @click="enlazar(sel, '-')" class="text-xs border rounded-lg px-2 py-1 bg-white hover:bg-slate-50">No es un equipo</button>
            <button v-if="sel.afi_manual" @click="enlazar(sel, null)" class="text-xs border rounded-lg px-2 py-1 bg-white hover:bg-slate-50">Volver a automático</button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-x-4 gap-y-2">
          <div v-for="r in filas(sel)" :key="r[0]" :class="r[2] ? 'col-span-2' : ''"><div class="text-[11px] font-bold uppercase text-slate-500">{{ r[0] }}</div><div class="font-semibold text-slate-800 break-words">{{ r[1] || '—' }}</div></div>
        </div>
      </div>
    </div>
  </div>
</div>`,
  setup() {
    const filas = (c) => [
      ['Fecha', S.fechaCorta(c.fecha)], ['Serie / patente', c.serie], ['Proveedor', c.proveedor], ['Comprador', c.comprador],
      ['Clasificación', c.clasificacion], ['Forma de pago', c.forma_pago], ['Empresa leasing', c.empresa_leasing], ['Factura', c.factura],
      ['Valor neto', S.pesos(c.valor_neto)], ['Valor bruto', S.pesos(c.valor_bruto)], ['Pie', S.pesos(c.pie)], ['Cuotas', c.cuotas ? `${c.cuotas} × ${S.pesos(c.valor_cuota)}` : ''],
      ['Detalle de pago', c.detalle_pago, true], ['Notas de la planilla', c.notas, true]
    ];
    onMounted(S.cargar);
    return { ...S, BADGE, filas, puedeEditar, esAdminGeneral };
  }
};
