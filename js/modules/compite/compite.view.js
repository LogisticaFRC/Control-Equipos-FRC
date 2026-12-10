// =====================================================================
// COMPITE · Vista (Resumen · Compromisos · Indicadores) · lógica en compite.service.js
// =====================================================================
import * as S from './compite.service.js';
import * as V from './vida-util.js';
import * as F from '../finanzas/compras.service.js';
import { isAdmin, puedeEditar, esAdminGeneral } from '../../core/store.js';

const { onMounted, onBeforeUnmount } = Vue;

const template = `
<div class="space-y-4">
  <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-wrap items-center gap-3">
    <div class="flex items-center gap-3 mr-auto">
      <div class="w-11 h-11 rounded-xl bg-indigo-900 text-amber-300 flex items-center justify-center text-xl"><i class="fa-solid fa-list-check"></i></div>
      <div>
        <h2 class="text-xl font-black text-slate-800 leading-tight">COMPITE</h2>
        <p class="text-xs text-slate-500">Pauta de seguimiento semanal – Área de Operaciones · corte {{ fechaCorta(iso(hoy())) }}</p>
      </div>
    </div>
    <div class="flex bg-slate-100 rounded-xl p-1 text-sm font-bold">
      <button v-for="t in TABS" :key="t.k" @click="vista = t.k" :class="vista === t.k ? 'bg-indigo-900 text-white shadow' : 'text-slate-600 hover:bg-white'" class="px-3 py-1.5 rounded-lg transition"><i :class="'fa-solid ' + t.i" class="mr-1"></i>{{ t.l }}</button>
    </div>
    <button @click="exportarExcel" :disabled="exportando || cargando" class="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-3 py-2 rounded-xl text-sm"><i class="fa-solid" :class="exportando ? 'fa-spinner fa-spin' : 'fa-file-excel'"></i> Exportar Excel</button>
  </div>

  <div v-if="errorCarga" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm"><i class="fa-solid fa-triangle-exclamation mr-1"></i>{{ errorCarga }}</div>
  <div v-if="!cargando && !errorCarga && indicadores.length && !indicadores.some(i => i.auto)" class="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-sm"><i class="fa-solid fa-robot mr-1"></i>Los indicadores todavía no son automáticos: falta ejecutar <b>sql/compite_auto.sql</b> en Supabase (SQL Editor → Run).</div>
  <div v-if="!cargando && indicadores.some(i => i.auto === 'DISPONIBILIDAD') && !indicadores.some(i => i.auto === 'DISP_OPERACIONAL')" class="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-sm"><i class="fa-solid fa-robot mr-1"></i>Para separar la disponibilidad en operacional y comercial falta ejecutar <b>sql/compite_disponibilidad.sql</b> en Supabase.</div>
  <div v-if="errorVivo" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm"><i class="fa-solid fa-triangle-exclamation mr-1"></i>No se pudo calcular en vivo: {{ errorVivo }}</div>
  <div v-if="cargando" class="text-center text-slate-500 py-10"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Cargando…</div>

  <!-- ===================== RESUMEN ===================== -->
  <template v-else-if="vista === 'resumen'">
    <div class="grid grid-cols-2 md:grid-cols-6 gap-3">
      <div v-for="k in kpis" :key="k.t" :class="k.c" class="rounded-2xl p-3 border text-center">
        <div class="text-[11px] font-bold uppercase tracking-wide opacity-80">{{ k.t }}</div>
        <div class="text-3xl font-black">{{ k.v }}</div>
      </div>
    </div>
    <div class="grid md:grid-cols-3 gap-3">
      <div class="bg-white rounded-2xl border border-slate-200 p-3"><div class="text-xs text-slate-500">% atrasados sobre el total</div><div class="text-2xl font-black text-rose-700">{{ pct(resumen.pctAtrasados) }}</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3"><div class="text-xs text-slate-500">Directorio del pendiente más antiguo</div><div class="text-2xl font-black text-slate-800">{{ resumen.masAntiguo ? 'N° ' + resumen.masAntiguo : '—' }} <span v-if="resumen.masAntiguo" class="text-sm font-semibold text-slate-400">({{ etiquetaDirectorio(resumen.masAntiguo) }})</span></div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3"><div class="text-xs text-slate-500">Próximo vencimiento</div><div class="text-2xl font-black text-amber-700">{{ resumen.proximo }}</div></div>
    </div>

    <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div class="px-4 py-2 bg-indigo-900 text-white font-bold text-sm flex items-center gap-2"><i class="fa-solid fa-chart-line"></i>Indicadores de la semana <span class="ml-auto text-xs font-semibold opacity-80">{{ etiquetaPeriodo }}<span v-if="vivoHora"> · en vivo {{ vivoHora }}</span></span><button @click="cargarEnVivo" class="text-xs bg-white/15 hover:bg-white/25 rounded px-2 py-0.5" title="Actualizar en vivo"><i class="fa-solid fa-rotate"></i></button></div>
      <div class="overflow-x-auto"><table class="w-full text-sm">
        <thead class="bg-indigo-50 text-slate-600 text-xs"><tr><th class="p-2 text-left">Indicador</th><th class="p-2">Meta</th><th class="p-2">Último dato</th><th class="p-2">Semana del dato</th><th class="p-2">Semanas reportadas</th><th class="p-2">Semanas transcurridas</th><th class="p-2 bg-indigo-100 text-indigo-800"><i class="fa-solid fa-circle text-[7px] text-emerald-500 animate-pulse mr-1"></i>En vivo (hoy)</th></tr></thead>
        <tbody>
          <tr v-for="x in resumenIndicadores" :key="x.ind.id" class="border-t border-slate-100">
            <td class="p-2 font-semibold text-slate-700">{{ x.ind.nombre }}</td>
            <td class="p-2 text-center">{{ x.ind.meta }}</td>
            <td class="p-2 text-center"><span v-if="x.ultimo === null" class="text-slate-400 italic">Sin dato</span><span v-else :class="x.cumple === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'" class="px-2 py-0.5 rounded-full font-black">{{ formatoPct(x.ultimo) }}</span><div v-if="x.ultimoNum" class="text-[10px] text-slate-500 mt-0.5">{{ x.ultimoNum }}</div></td>
            <td class="p-2 text-center">{{ x.semana }}</td>
            <td class="p-2 text-center font-bold" :class="x.reportadas < x.transcurridas ? 'text-amber-700' : 'text-slate-700'">{{ x.reportadas }}</td>
            <td class="p-2 text-center">{{ x.transcurridas }}</td>
            <td class="p-2 text-center bg-indigo-50/60" :title="textoDetalle(x.ind, x.vivo)"><span v-if="!x.ind.auto" class="text-slate-400 text-xs">Manual</span><span v-else-if="!x.vivo || x.vivo.valor == null" class="text-slate-400 italic text-xs">…</span><span v-else :class="x.vivoCumple === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'" class="px-2 py-0.5 rounded-full font-black italic cursor-help">{{ formatoPct(x.vivo.valor) }}</span><div v-if="x.vivoNum" class="text-[10px] text-indigo-700 font-semibold mt-0.5">{{ x.vivoNum }}</div></td>
          </tr>
          <tr v-if="!indicadores.length"><td colspan="7" class="p-4 text-center text-slate-400">Sin indicadores</td></tr>
        </tbody>
      </table></div>
    </div>

    <div class="grid lg:grid-cols-2 gap-3">
      <div v-for="b in bloques" :key="b.t" class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div :class="b.c" class="px-4 py-2 font-bold text-sm"><i :class="'fa-solid ' + b.i" class="mr-1"></i>{{ b.t }} ({{ b.L.length }})</div>
        <div v-if="!b.L.length" class="p-4 text-center text-slate-400 text-sm">Sin compromisos</div>
        <div v-for="(c, i) in b.L" :key="c.id" class="px-4 py-2 border-t border-slate-100 text-sm flex gap-3">
          <div class="font-black text-slate-400 w-5">{{ i + 1 }}</div>
          <div class="flex-1">
            <div class="font-semibold text-slate-800">{{ c.compromiso }}</div>
            <div class="text-xs text-slate-500 mt-0.5"><i class="fa-solid fa-user mr-1"></i>{{ c.responsables || '—' }} · Dir. N° {{ c.directorio }} · {{ c.fecha_propuesta }} <span v-if="c._lim">· plazo {{ fechaCorta(c._lim) }}</span></div>
          </div>
        </div>
      </div>
    </div>
  </template>

  <!-- ===================== COMPROMISOS ===================== -->
  <template v-else-if="vista === 'compromisos'">
    <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
      <input v-model="filtro.texto" placeholder="Buscar compromiso, responsable…" class="border border-slate-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[200px]">
      <select v-model="filtro.situacion" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todas las situaciones</option><option>Pendientes</option><option>Atrasado</option><option>En plazo</option><option>Realizado</option></select>
      <select v-model="filtro.directorio" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todos los directorios</option><option v-for="d in directorios" :key="d" :value="d">Dir. N° {{ d }} · {{ etiquetaDirectorio(d) }}</option></select>
      <span class="text-xs text-slate-500">{{ filtrados.length }} de {{ compromisos.length }}</span>
      <button v-if="puedeEditar" @click="nuevo" class="ml-auto bg-indigo-900 hover:bg-indigo-800 text-white font-bold px-3 py-1.5 rounded-lg text-sm"><i class="fa-solid fa-plus mr-1"></i>Nuevo compromiso</button>
    </div>
    <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <table class="w-full text-sm min-w-[900px]">
        <thead class="bg-indigo-900 text-white text-xs"><tr><th class="p-2">Dir.</th><th class="p-2 text-left">Compromiso</th><th class="p-2">Responsables</th><th class="p-2">Área</th><th class="p-2">Fecha propuesta</th><th class="p-2">Estado</th><th class="p-2 text-left">Comentarios / avance</th><th class="p-2"></th></tr></thead>
        <tbody>
          <tr v-for="c in filtrados" :key="c.id" class="border-t border-slate-100 align-top hover:bg-slate-50">
            <td class="p-2 text-center"><div class="font-black text-slate-700">{{ c.directorio }}</div><div class="text-[10px] text-slate-400">{{ etiquetaDirectorio(c.directorio) }}</div></td>
            <td class="p-2 font-semibold text-slate-800 max-w-md">{{ c.compromiso }}</td>
            <td class="p-2 text-center text-xs">{{ c.responsables }}</td>
            <td class="p-2 text-center text-xs">{{ c.area }}</td>
            <td class="p-2 text-center text-xs">{{ c.fecha_propuesta }}<div v-if="c._lim" class="text-[10px] text-slate-400">plazo {{ fechaCorta(c._lim) }}</div></td>
            <td class="p-2 text-center">
              <button @click="puedeEditar && alternarEstado(c)" :disabled="!puedeEditar" :title="puedeEditar ? 'Cambiar Pendiente / Realizado' : ''" :class="COLOR_SIT[c._sit]" class="px-2 py-1 rounded-full text-xs font-black whitespace-nowrap">
                <i class="fa-solid mr-1" :class="c._sit === 'Realizado' ? 'fa-circle-check' : (c._sit === 'Atrasado' ? 'fa-clock' : 'fa-hourglass-half')"></i>{{ c._sit }}</button>
            </td>
            <td class="p-2 text-xs text-slate-600 max-w-sm">{{ c.comentarios }}</td>
            <td class="p-2 text-center"><button v-if="puedeEditar" @click="editar(c)" class="text-indigo-700 hover:text-indigo-900 px-1" title="Editar"><i class="fa-solid fa-pen"></i></button></td>
          </tr>
          <tr v-if="!filtrados.length"><td colspan="8" class="p-6 text-center text-slate-400">Sin compromisos</td></tr>
        </tbody>
      </table>
    </div>
  </template>

  <!-- ===================== INDICADORES ===================== -->
  <template v-else-if="vista === 'indicadores'">
    <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
      <label class="text-sm font-bold text-slate-600">Período</label>
      <select v-model="periodo" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option v-for="p in periodos" :key="p.key" :value="p.key">{{ p.label }}</option></select>
      <span class="text-xs text-slate-500">{{ etiquetaPeriodo }} · datos en % · <i class="fa-solid fa-robot text-indigo-600"></i> automático: en vivo<span v-if="vivoHora"> ({{ vivoHora }})</span> y se congela cada martes 18:15 <i class="fa-solid fa-lock text-[10px]"></i> · <span class="text-emerald-700 font-bold">verde</span> cumple la meta, <span class="text-rose-700 font-bold">rojo</span> no cumple</span>
      <button v-if="esAdminGeneral && indicadores.some(i => i.auto)" @click="congelarAhora" :disabled="congelando" class="ml-auto bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold px-3 py-1.5 rounded-lg text-sm disabled:opacity-50" title="El martes 18:15 se congela solo; esto lo hace ahora"><i class="fa-solid mr-1" :class="congelando ? 'fa-spinner fa-spin' : 'fa-snowflake'"></i>Congelar semana ahora</button>
      <button v-if="isAdmin" @click="nuevoIndicador" :class="esAdminGeneral && indicadores.some(i => i.auto) ? '' : 'ml-auto'" class=" bg-indigo-900 hover:bg-indigo-800 text-white font-bold px-3 py-1.5 rounded-lg text-sm"><i class="fa-solid fa-plus mr-1"></i>Indicador</button>
    </div>
    <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <table class="text-sm">
        <thead class="bg-indigo-900 text-white text-xs">
          <tr><th class="p-2 text-left min-w-[220px] sticky left-0 bg-indigo-900">Indicador</th><th class="p-2">Meta</th>
            <th v-for="s in semanas" :key="s.fecha" class="p-1.5 min-w-[64px]" :class="s.fecha === semanaActual ? 'bg-amber-500 text-slate-900' : ''">{{ s.label }}<div class="font-normal opacity-80">{{ fechaCorta(s.fecha).slice(0, 5) }}</div></th></tr>
        </thead>
        <tbody>
          <tr v-for="ind in indicadores" :key="ind.id" class="border-t border-slate-100">
            <td class="p-2 sticky left-0 bg-white">
              <div class="font-bold text-slate-800 flex items-start gap-1">{{ ind.nombre }}<button v-if="isAdmin" @click="editarIndicador(ind)" class="text-indigo-600 ml-auto px-1"><i class="fa-solid fa-pen text-xs"></i></button></div>
              <div class="text-[11px] text-slate-500">{{ ind.calculo }}</div>
              <div v-if="ind.auto" class="mt-1 inline-flex items-center gap-1 text-[10px] font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full"><i class="fa-solid fa-robot"></i>Automático<span v-if="vivoDe(ind)" class="font-normal">· en vivo {{ formatoPct(vivoDe(ind).valor) }} ({{ numerosDe(ind, vivoDe(ind)) }})</span></div>
            </td>
            <td class="p-2 text-center font-black text-slate-700 whitespace-nowrap">{{ ind.meta }}</td>
            <td v-for="s in semanas" :key="s.fecha" class="p-1 text-center">
              <span v-if="celdaAuto(ind, s)" :title="celdaAuto(ind, s).tip" :class="celdaAuto(ind, s).cls" class="inline-flex items-center justify-center gap-1 w-16 rounded-md border px-1 py-1 text-sm font-bold cursor-help">
                <i class="fa-solid text-[9px] opacity-70" :class="celdaAuto(ind, s).icon"></i>{{ celdaAuto(ind, s).txt }}</span>
              <div v-if="ind.auto && s.fecha === semanaActual && valorDe(ind.id, s.fecha) && vivoDe(ind)" class="text-[10px] italic text-indigo-600 font-bold" :title="textoDetalle(ind, vivoDe(ind))">vivo {{ formatoPct(vivoDe(ind).valor) }}</div>
              <input v-else-if="puedeEditar" :value="valorTxt(ind, s)" @change="guardarValor(ind, s.fecha, $event.target.value)" inputmode="decimal" :placeholder="futura(s) ? '' : '—'"
                :class="claseCelda(ind, s)" class="w-16 text-center rounded-md border px-1 py-1 text-sm font-bold focus:ring-2 focus:ring-indigo-400 outline-none">
              <span v-else :class="claseCelda(ind, s)" class="inline-block w-16 rounded-md border px-1 py-1 font-bold">{{ valorTxt(ind, s) ? formatoPct(valorTxt(ind, s).replace(',', '.')) : '' }}</span>
            </td>
          </tr>
          <tr v-if="!indicadores.length"><td :colspan="2 + semanas.length" class="p-6 text-center text-slate-400">Sin indicadores</td></tr>
        </tbody>
      </table>
    </div>
  </template>

  <!-- ===================== DETALLE PROGRAMAS POR MES ===================== -->
  <template v-else-if="vista === 'programas'">
    <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
      <div class="flex bg-slate-100 rounded-lg p-1 text-sm font-bold">
        <button v-for="t in [['MANTENCION', 'Mantención'], ['REPARACION', 'Reparación']]" :key="t[0]" @click="tipoDetalle = t[0]; progAbierto = null" :class="tipoDetalle === t[0] ? 'bg-indigo-900 text-white' : 'text-slate-600'" class="px-3 py-1 rounded-md">{{ t[1] }}</button>
      </div>
      <label class="text-sm font-bold text-slate-600 ml-2">Mes</label>
      <select v-model="mesDetalle" @change="progAbierto = null" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option v-for="m in mesesDetalle" :key="m.key" :value="m.key">{{ m.label }}</option></select>
      <button @click="recargarProgramas" class="text-indigo-700 hover:bg-indigo-50 rounded-lg px-2 py-1.5 text-sm font-bold" title="Traer los datos más recientes"><i class="fa-solid fa-rotate mr-1"></i>Actualizar</button>
      <div class="ml-auto text-right">
        <div class="text-[11px] uppercase font-bold text-slate-500">{{ tipoDetalle === 'MANTENCION' ? 'Promedio plan de mantención' : 'Avance reparación' }} · {{ programasMes.length }} programa(s)</div>
        <div class="text-2xl font-black" :class="promedioMes == null ? 'text-slate-300' : (promedioMes >= 85 ? 'text-emerald-600' : 'text-rose-600')">{{ promedioMes == null ? '—' : formatoPct(promedioMes) }}</div>
      </div>
    </div>
    <p class="text-xs text-slate-500 px-1">Programas vigentes en el mes (su inicio–término toca el mes) · sin camionetas · % = realizados ÷ programados. Clic en un programa para ver sus equipos.</p>
    <div v-if="!programasMes.length" class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400">No hay programas de {{ tipoDetalle === 'MANTENCION' ? 'mantención' : 'reparación' }} en ese mes.</div>
    <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
      <div v-for="p in programasMes" :key="p.id" @click="progAbierto = progAbierto === p.id ? null : p.id" :class="progAbierto === p.id ? 'ring-2 ring-indigo-500' : ''" class="bg-white rounded-2xl border border-slate-200 p-4 cursor-pointer hover:shadow">
        <div class="flex items-start gap-2"><div class="font-black text-slate-800 flex-1">{{ p.nombre }}<div class="text-[11px] font-normal text-slate-500">{{ p.sub ? p.sub + ' · ' : '' }}{{ fechaCorta(p.ini) }} → {{ fechaCorta(p.fin) || 'sin término' }}</div></div>
          <div class="text-2xl font-black" :class="p.pct == null ? 'text-slate-300' : (p.pct >= 85 ? 'text-emerald-600' : 'text-rose-600')">{{ p.pct == null ? '—' : formatoPct(p.pct) }}</div></div>
        <div class="h-2 bg-slate-100 rounded-full mt-2 overflow-hidden"><div class="h-full bg-emerald-500" :style="{ width: (p.pct || 0) + '%' }"></div></div>
        <div class="flex gap-3 text-xs mt-2 text-slate-600"><span><b class="text-emerald-700">{{ p.realizados }}</b> realizados</span><span><b>{{ p.total - p.realizados }}</b> pendientes</span><span v-if="p.atrasados" class="text-rose-700"><b>{{ p.atrasados }}</b> atrasados</span><span class="ml-auto">{{ p.total }} equipos</span></div>
      </div>
    </div>
    <div v-for="p in programasMes.filter(x => x.id === progAbierto)" :key="'d' + p.id" class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <div class="px-4 py-2 bg-indigo-900 text-white font-bold text-sm">{{ p.nombre }} · equipos</div>
      <table class="w-full text-sm">
        <thead class="bg-indigo-50 text-xs text-slate-600"><tr><th class="p-2">AFI</th><th class="p-2 text-left">Tipo</th><th class="p-2">Fecha programada</th><th class="p-2">Estado</th><th class="p-2">Fecha realizada</th></tr></thead>
        <tbody><tr v-for="i in p.items" :key="i.id" class="border-t border-slate-100">
          <td class="p-2 text-center font-black">{{ i.afi }}</td><td class="p-2 text-xs">{{ i.tipo }}</td><td class="p-2 text-center">{{ fechaCorta(i.prog) }}</td>
          <td class="p-2 text-center"><span :class="i.hecho ? 'bg-emerald-100 text-emerald-800' : (i.atrasado ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800')" class="px-2 py-0.5 rounded-full text-xs font-bold">{{ i.hecho ? 'Realizado' : (i.atrasado ? 'Atrasado' : 'Pendiente') }}</span></td>
          <td class="p-2 text-center">{{ fechaCorta(i.real) }}</td></tr></tbody>
      </table>
    </div>
  </template>

  <!-- ===================== VIDA ÚTIL DE LA FLOTA ===================== -->
  <template v-else-if="vista === 'vida'">
   <!-- 2026-12-10: la vista Vida útil usa todo el ancho de la pantalla (sin desplazarse a los lados) -->
   <div class="relative left-1/2 -translate-x-1/2 w-[calc(100vw-2.5rem)] max-w-[1900px] space-y-3" data-vida-ancha>
    <div class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
      <input v-model="V.filtroVida.value.texto" placeholder="Buscar AFI, tipo, marca…" class="border border-slate-300 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[180px]">
      <select v-model="V.filtroVida.value.cat" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="">Todos los tipos</option><option v-for="(l, k) in V.LIMITES" :key="k" :value="k">{{ l.label }}</option></select>
      <select v-model="V.filtroVida.value.orden" class="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"><option value="usado">Más vida usada primero</option><option value="afi">Por AFI</option><option value="costo">Mayor costo de mantención</option><option value="valor">Mayor valor estimado</option></select>
      <label class="text-xs text-slate-600">Mantención anual = servicio de <select v-model="V.tipoAnual.value" class="border border-slate-300 rounded px-1 py-0.5"><option>250</option><option>500</option><option>1000</option></select> h</label>
      <button @click="V.abrirLimites()" class="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold" data-limites><i class="fa-solid fa-sliders mr-1"></i>Límites por tipo de equipo</button>
    </div>
    <div class="grid grid-cols-2 md:grid-cols-7 gap-3">
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Equipos</div><div class="text-2xl font-black">{{ RV.n }}</div></div>
      <div class="bg-rose-50 rounded-2xl border border-rose-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-rose-700">Cumplieron vida útil</div><div class="text-2xl font-black text-rose-700">{{ RV.cumplidos }}</div></div>
      <div class="bg-amber-50 rounded-2xl border border-amber-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-amber-700">80–99% usada</div><div class="text-2xl font-black text-amber-700">{{ RV.proximos }}</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Mant. hasta límite horas</div><div class="text-lg font-black">{{ RV.nMantHoras }} · {{ F.pesos(RV.mantHoras) }}</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Mant. vida restante (uso real + anuales)</div><div class="text-lg font-black">{{ RV.nMantVida }} · {{ F.pesos(RV.mantVida) }}</div></div>
      <div class="bg-indigo-50 rounded-2xl border border-indigo-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-indigo-700">Total mant. vida útil</div><div class="text-lg font-black text-indigo-900">{{ RV.nMantTotal }} · {{ F.pesos(RV.mantTotal) }}</div><div class="text-[10px] text-indigo-500">{{ RV.n - RV.nPorAnio }} por horómetro · {{ RV.nPorAnio }} por año</div></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Valor estimado flota</div><div class="text-lg font-black">{{ V.veCompras.value ? F.pesos(RV.libro) : '—' }}</div><div v-if="V.veCompras.value" class="text-[10px] text-slate-400">compra {{ F.pesos(RV.compra) }}</div></div>
    </div>
    <div class="flex flex-wrap items-center gap-2 text-[11px] px-1" data-leyenda-venta><b class="text-slate-600">Decisión venta (vida usada):</b>
      <span class="px-2 py-0.5 rounded border bg-emerald-500 text-white border-emerald-600 font-bold">0–30 % Mantener</span>
      <span class="px-2 py-0.5 rounded border bg-yellow-300 text-yellow-900 border-yellow-400 font-bold">30–60 % Vigilar</span>
      <span class="px-2 py-0.5 rounded border bg-orange-500 text-white border-orange-600 font-bold">60–90 % Aún puede un poco más</span>
      <span class="px-2 py-0.5 rounded border bg-rose-600 text-white border-rose-700 font-bold">90 % o más Vender</span></div>
    <p class="text-[11px] text-slate-500 px-1">Límites por defecto: generadores y torres 15.000 h o 5 años · compresores 10.000 h o 5 años · demás equipos 10.000 h o 7 años · camiones sin límite (se cambian por tipo en <b>Límites por tipo de equipo</b>). Manda lo que se cumpla primero. Mantenciones cada 250 h con los valores 250 / 500 / 1000 del módulo <b>Filtros</b> (filtros + aceites del modelo); si un año no alcanza 250 h se cuenta 1 mantención anual. <b>Cálculo por</b> (cada equipo): <b>Horómetro</b> = de 0 al límite de horas, una cada 250 h · <b>Año</b> = años de vida × 1 mantención {{ V.tipoAnual.value }} al año. Valor estimado = compra depreciada según % de vida usada (mín. {{ Math.round(V.RESIDUAL * 100) }}%).<span v-if="!V.veCompras.value"> <b>Valor de compra solo visible con acceso a Finanzas.</b></span><span v-if="RV.sinCosto"> · {{ RV.sinCosto }} equipos sin filtros cargados (costo $0).</span><span v-if="V.faltaSqlModo.value" class="text-rose-600 font-bold"> · Falta ejecutar sql/vida_modo.sql para guardar el cálculo por equipo.</span></p>
    <div v-if="V.cargandoVida.value" class="text-center text-slate-500 py-6"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Cargando costos…</div>
    <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <table class="w-full text-[11px]">
        <thead class="bg-indigo-900 text-white leading-tight"><tr><th class="p-1.5">AFI</th><th class="p-1.5 text-left">Equipo</th><th class="p-1.5">Año / Horóm.</th><th class="p-1.5">Límite</th><th class="p-1.5 w-32">Vida usada / restan</th><th class="p-1.5">Decisión venta</th><th class="p-1.5">$ mant. (Filtros)</th><th class="p-1.5">Hasta límite horas</th><th class="p-1.5">Vida restante (anual)</th><th class="p-1.5 bg-indigo-800">Cálculo por</th><th class="p-1.5 bg-indigo-800">Total mant. vida útil</th><th v-if="V.veCompras.value" class="p-1.5">Compra</th><th v-if="V.veCompras.value" class="p-1.5">Valor estimado hoy</th></tr></thead>
        <tbody>
          <tr v-for="r in V.vidaFiltrada.value" :key="r.afi" class="border-t border-slate-100 hover:bg-slate-50">
            <td class="p-1.5 text-center font-black text-sm">{{ r.afi }}</td>
            <td class="p-1.5"><b>{{ r.e.tipo }}</b><div class="text-slate-500">{{ r.e.marca }} {{ r.e.modelo }}</div><a :href="r.buscarUsado" target="_blank" rel="noopener" class="text-indigo-600 hover:underline text-[10px]" title="Buscar precios de usados en MercadoLibre"><i class="fa-solid fa-magnifying-glass-dollar"></i> Usados</a></td>
            <td class="p-1.5 text-center">{{ r.anio || '—' }}<span v-if="r.edad != null" class="text-slate-400"> · {{ r.edad }} a</span><div class="font-mono font-bold">{{ V.fmtN(r.h) }} h</div></td>
            <td class="p-1.5 text-center whitespace-nowrap" :title="r.L.propio ? 'Límite propio de este tipo de equipo' : 'Límite por defecto de la categoría'">{{ r.L.h ? V.fmtN(r.L.h) + ' h' : '—' }}<i v-if="r.L.propio" class="fa-solid fa-sliders text-indigo-500 text-[9px] ml-1"></i><div class="text-slate-400">{{ r.L.anios ? r.L.anios + ' años' : 'sin límite' }}</div></td>
            <td class="p-1.5"><template v-if="r.pctUsado != null"><div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div :class="r.pctUsado >= 1 ? 'bg-rose-600' : r.pctUsado >= 0.8 ? 'bg-amber-500' : 'bg-emerald-500'" class="h-full" :style="{ width: Math.min(100, r.pctUsado * 100) + '%' }"></div></div><div class="text-center mt-0.5"><b>{{ V.pct(r.pctUsado) }}</b> <span class="text-slate-400">por {{ r.manda }}</span></div><div class="text-center text-slate-500 whitespace-nowrap">restan {{ r.hRest != null ? V.fmtN(r.hRest) + ' h' : '—' }}<span v-if="r.aniosRest != null"> · {{ r.aniosRest }} a</span></div></template><span v-else class="text-slate-300">—</span></td>
            <td class="p-1.5 text-center" :data-decision="V.decisionVenta(r.pctUsado).k"><span :class="['inline-block px-2 py-1 rounded-lg border font-black leading-tight', V.decisionVenta(r.pctUsado).c]">{{ V.decisionVenta(r.pctUsado).t }}</span><div class="text-[10px] text-slate-400 mt-0.5">{{ V.decisionVenta(r.pctUsado).sub }}</div></td>
            <td class="p-1.5 text-right whitespace-nowrap leading-snug" data-mant-filtros>
              <template v-if="r.costo.tieneFiltros"><div><span class="text-slate-400">250</span> {{ F.pesos(r.valor250) || '$0' }}</div><div><span class="text-slate-400">500</span> {{ F.pesos(r.valor500) || '$0' }}</div><div><span class="text-slate-400">1000</span> {{ F.pesos(r.valor1000) || '$0' }}</div>
                <button @click="V.irAFiltrosDelModelo(r.costo.fuente.marca, r.costo.fuente.modelo)" class="text-[10px] text-indigo-600 hover:underline" :title="'Valores del módulo Filtros · ' + r.costo.fuente.marca + ' ' + r.costo.fuente.modelo"><i class="fa-solid fa-filter"></i> {{ r.costo.fuente.exacto ? 'Filtros' : 'Filtros: ' + r.costo.fuente.modelo }}</button></template>
              <div v-else class="text-center text-amber-600 whitespace-normal">sin filtros cargados<div><button @click="V.irAFiltrosDelModelo(r.e.marca, r.e.modelo)" class="text-[10px] text-indigo-600 hover:underline"><i class="fa-solid fa-filter"></i> Ir a Filtros</button></div></div></td>
            <td class="p-1.5 text-center">{{ r.mantHoras ? r.mantHoras.n + ' mant.' : '—' }}<div v-if="r.mantHoras" class="font-bold">{{ F.pesos(r.mantHoras.total) }}</div></td>
            <td class="p-1.5 text-center">{{ r.mantVida ? r.mantVida.n + ' mant.' : '—' }}<span v-if="r.mantVida && r.mantVida.anuales" class="text-slate-400"> ({{ r.mantVida.anuales }} anual)</span><div v-if="r.mantVida" class="font-bold">{{ F.pesos(r.mantVida.total) }}</div></td>
            <td class="p-1.5 text-center bg-indigo-50/60" data-modo-equipo>
              <div class="inline-flex rounded-lg border border-indigo-300 overflow-hidden font-bold" :title="V.puedeEditarLimites.value ? 'Cómo se calcula el total de mantenciones de este equipo' : 'Solo el Admin general o el Admin de Operaciones puede cambiarlo'">
                <button @click="V.cambiarModo(r.afi, 'HORAS')" :disabled="!V.puedeEditarLimites.value" :class="['px-2 py-1 whitespace-nowrap', r.modo === 'HORAS' ? 'bg-indigo-700 text-white' : 'bg-white text-slate-500', V.puedeEditarLimites.value ? '' : 'cursor-default']"><i class="fa-solid fa-gauge-high"></i> Horas</button>
                <button @click="V.cambiarModo(r.afi, 'ANIOS')" :disabled="!V.puedeEditarLimites.value" :class="['px-2 py-1 whitespace-nowrap', r.modo === 'ANIOS' ? 'bg-indigo-700 text-white' : 'bg-white text-slate-500', V.puedeEditarLimites.value ? '' : 'cursor-default']"><i class="fa-solid fa-calendar"></i> Año</button>
              </div>
            </td>
            <td class="p-1.5 text-center bg-indigo-50/60" data-total-vida>{{ r.mantTotal ? r.mantTotal.n + ' mant.' : '—' }}<div v-if="r.mantTotal" class="font-black text-indigo-900">{{ F.pesos(r.mantTotal.total) }}</div><div v-if="r.mantTotal" class="text-[10px] text-slate-400 whitespace-nowrap">{{ r.mantTotal.detalle }}</div><div v-else class="text-[10px] text-slate-400">sin límite {{ r.modo === 'ANIOS' ? 'de años' : 'de horas' }}</div></td>
            <td v-if="V.veCompras.value" class="p-1.5 text-center">{{ r.compra ? F.pesos(r.compra) : '—' }}<div v-if="r.fechaCompra" class="text-slate-400">{{ F.fechaCorta(r.fechaCompra) }}</div></td>
            <td v-if="V.veCompras.value" class="p-1.5 text-center"><b>{{ r.valorLibro ? F.pesos(r.valorLibro) : '—' }}</b><div v-if="r.depreciacion" class="text-rose-600">−{{ F.pesos(r.depreciacion) }}</div></td>
          </tr>
          <tr v-if="!V.vidaFiltrada.value.length"><td colspan="13" class="p-6 text-center text-slate-400">Sin equipos</td></tr>
        </tbody>
      </table>
    </div>
   </div>
  </template>

  <!-- 2026-12-10: LÍMITES DE VIDA ÚTIL POR TIPO DE EQUIPO -->
  <div v-if="V.formLimites.value" class="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" @click.self="V.formLimites.value = null" data-modal-limites>
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
      <div class="px-5 py-3 bg-indigo-900 text-white font-black rounded-t-2xl flex items-center"><i class="fa-solid fa-sliders mr-2"></i>Límites de vida útil por tipo de equipo<button @click="V.formLimites.value = null" class="ml-auto"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="px-5 pt-3 text-xs text-slate-500">Manda lo que se cumpla primero (horas o años). Deja vacío para "sin límite". Los cambios recalculan vida usada, decisión de venta y costos de mantención.</p>
      <p v-if="V.faltaSqlLimites.value" class="mx-5 mt-2 text-xs bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-2">Para guardar falta ejecutar <b>sql/vida_limites.sql</b> en Supabase.</p>
      <div class="overflow-y-auto p-5 pt-3">
        <table class="w-full text-sm">
          <thead class="text-[11px] uppercase text-slate-500"><tr><th class="text-left p-1.5">Tipo de equipo</th><th class="p-1.5">Equipos</th><th class="p-1.5 w-32">Límite horas</th><th class="p-1.5 w-28">Límite años</th><th class="p-1.5"></th></tr></thead>
          <tbody>
            <tr v-for="t in V.formLimites.value" :key="t.tipo" class="border-t">
              <td class="p-1.5"><b>{{ t.tipo }}</b><div class="text-[10px] text-slate-400">{{ t.base.label }} · por defecto {{ t.base.h ? V.fmtN(t.base.h) + ' h' : 'sin límite' }} / {{ t.base.anios ? t.base.anios + ' años' : 'sin límite' }}</div></td>
              <td class="p-1.5 text-center text-slate-500">{{ t.n }}</td>
              <td class="p-1.5"><input v-model="t.horas" :disabled="!V.puedeEditarLimites.value" inputmode="numeric" class="w-full border rounded-lg px-2 py-1 text-right font-mono font-bold" placeholder="sin límite"></td>
              <td class="p-1.5"><input v-model="t.anios" :disabled="!V.puedeEditarLimites.value" inputmode="numeric" class="w-full border rounded-lg px-2 py-1 text-right font-mono font-bold" placeholder="sin límite"></td>
              <td class="p-1.5 text-right"><button v-if="V.puedeEditarLimites.value" @click="V.limiteDefecto(t)" class="text-[11px] text-slate-400 hover:text-indigo-700" title="Volver al límite por defecto"><i class="fa-solid fa-rotate-left"></i></button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="p-4 border-t flex items-center gap-2">
        <span v-if="!V.puedeEditarLimites.value" class="text-xs text-slate-500">Solo el Admin general o el Admin de Operaciones puede cambiarlos.</span>
        <button @click="V.formLimites.value = null" class="ml-auto px-4 py-2 rounded-lg border font-bold text-slate-600">Cerrar</button>
        <button v-if="V.puedeEditarLimites.value" @click="V.guardarLimites()" :disabled="V.guardandoLimites.value" class="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-black disabled:opacity-50"><i :class="['fa-solid mr-1', V.guardandoLimites.value ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i>Guardar límites</button>
      </div>
    </div>
  </div>

  <!-- Formulario compromiso -->
  <div v-if="form" class="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" @click.self="form = null">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
      <div class="px-5 py-3 bg-indigo-900 text-white font-black rounded-t-2xl flex items-center">{{ form.id ? 'Editar compromiso' : 'Nuevo compromiso' }}<button @click="form = null" class="ml-auto"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="p-5 grid grid-cols-2 gap-3 text-sm">
        <label class="col-span-2"><span class="font-bold text-slate-600">Compromiso</span><textarea v-model="form.compromiso" rows="3" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></textarea></label>
        <label><span class="font-bold text-slate-600">Directorio N°</span><input v-model="form.directorio" type="number" min="1" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"><span class="text-[11px] text-slate-400">{{ etiquetaDirectorio(form.directorio) }}</span></label>
        <label><span class="font-bold text-slate-600">Fecha propuesta (mes)</span><input v-model="form.fecha_propuesta" list="compite-meses" placeholder="Ej. Diciembre o Sep – Dic" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"><span class="text-[11px] text-slate-400">{{ fechaLimite(form) ? 'Plazo: ' + fechaCorta(fechaLimite(form)) : 'Escribe un mes' }}</span></label>
        <datalist id="compite-meses"><option v-for="m in MESES" :key="m" :value="m"></option></datalist>
        <label><span class="font-bold text-slate-600">Responsables</span><input v-model="form.responsables" placeholder="Ignacio | Christian" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></label>
        <label><span class="font-bold text-slate-600">Área</span><input v-model="form.area" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></label>
        <label><span class="font-bold text-slate-600">Estado</span><select v-model="form.estado" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"><option>Pendiente</option><option>Realizado</option></select></label>
        <div class="flex items-end"><span :class="COLOR_SIT[situacion(form)]" class="px-3 py-2 rounded-lg font-black text-xs">Situación: {{ situacion(form) }}</span></div>
        <label class="col-span-2"><span class="font-bold text-slate-600">Comentarios / avance</span><textarea v-model="form.comentarios" rows="3" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></textarea></label>
      </div>
      <div class="px-5 pb-5 flex gap-2">
        <button v-if="form.id && isAdmin" @click="eliminar(form)" class="text-rose-700 hover:bg-rose-50 font-bold px-3 py-2 rounded-lg text-sm"><i class="fa-solid fa-trash mr-1"></i>Eliminar</button>
        <button @click="form = null" class="ml-auto px-4 py-2 rounded-lg font-bold text-slate-600 hover:bg-slate-100 text-sm">Cancelar</button>
        <button @click="guardar" :disabled="guardando" class="bg-indigo-900 hover:bg-indigo-800 text-white font-bold px-4 py-2 rounded-lg text-sm disabled:opacity-50"><i class="fa-solid fa-floppy-disk mr-1"></i>Guardar</button>
      </div>
    </div>
  </div>

  <!-- Formulario indicador (Admin) -->
  <div v-if="formInd" class="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" @click.self="formInd = null">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
      <div class="px-5 py-3 bg-indigo-900 text-white font-black rounded-t-2xl flex items-center">{{ formInd.id ? 'Editar indicador' : 'Nuevo indicador' }}<button @click="formInd = null" class="ml-auto"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="p-5 space-y-3 text-sm">
        <label class="block"><span class="font-bold text-slate-600">Indicador</span><input v-model="formInd.nombre" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></label>
        <label class="block"><span class="font-bold text-slate-600">Cómo se calcula</span><textarea v-model="formInd.calculo" rows="2" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></textarea></label>
        <label class="block"><span class="font-bold text-slate-600">Cálculo</span><select v-model="formInd.auto" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"><option value="">Manual (se escribe cada semana)</option><option v-for="(l, k) in AUTOS" :key="k" :value="k">Automático · {{ l }}</option></select></label>
        <label class="block"><span class="font-bold text-slate-600">Meta</span><input v-model="formInd.meta" placeholder="≥ 85%  ·  60%  ·  ≤ 5%" class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"></label>
      </div>
      <div class="px-5 pb-5 flex gap-2">
        <button v-if="formInd.id" @click="quitarIndicador(formInd)" class="text-rose-700 hover:bg-rose-50 font-bold px-3 py-2 rounded-lg text-sm"><i class="fa-solid fa-eye-slash mr-1"></i>Quitar</button>
        <button @click="formInd = null" class="ml-auto px-4 py-2 rounded-lg font-bold text-slate-600 hover:bg-slate-100 text-sm">Cancelar</button>
        <button @click="guardarIndicador" class="bg-indigo-900 hover:bg-indigo-800 text-white font-bold px-4 py-2 rounded-lg text-sm"><i class="fa-solid fa-floppy-disk mr-1"></i>Guardar</button>
      </div>
    </div>
  </div>
</div>`;

export default {
  name: 'CompiteView',
  template,
  setup() {
    const { computed } = Vue;
    const TABS = [{ k: 'resumen', l: 'Resumen', i: 'fa-gauge' }, { k: 'compromisos', l: 'Compromisos', i: 'fa-handshake' }, { k: 'indicadores', l: 'Indicadores', i: 'fa-chart-line' }, { k: 'programas', l: 'Programas', i: 'fa-calendar-days' }, { k: 'vida', l: 'Vida útil', i: 'fa-hourglass-half' }];
    const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
    const kpis = computed(() => {
      const k = S.resumen.value;
      return [
        { t: 'Totales', v: k.total, c: 'bg-white border-slate-200 text-slate-800' },
        { t: 'Realizados', v: k.real, c: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
        { t: 'Pendientes', v: k.pend, c: 'bg-slate-50 border-slate-200 text-slate-700' },
        { t: 'En plazo', v: k.plazo, c: 'bg-amber-50 border-amber-200 text-amber-800' },
        { t: 'Atrasados', v: k.atr, c: 'bg-rose-50 border-rose-200 text-rose-800' },
        { t: '% cumplimiento', v: pct(k.cumplimiento), c: 'bg-indigo-900 border-indigo-900 text-white' }
      ];
    });
    const bloques = computed(() => [
      { t: 'Compromisos atrasados', L: S.atrasados.value, c: 'bg-rose-100 text-rose-800', i: 'fa-clock' },
      { t: 'Pendientes en plazo', L: S.enPlazo.value, c: 'bg-amber-100 text-amber-800', i: 'fa-hourglass-half' }
    ]);
    const etiquetaPeriodo = computed(() => { const s = S.semanas.value; return s.length ? `${(S.periodos.value.find(p => p.key === S.periodo.value) || {}).label} · ${s[0].label} a ${s[s.length - 1].label}` : ''; });
    const valorTxt = (ind, s) => { const v = S.valorDe(ind.id, s.fecha); return v && v.valor !== null ? String(Number(v.valor)).replace('.', ',') : ''; };
    const futura = (s) => s.fecha > S.semanaActual.value;
    const claseCelda = (ind, s) => {
      const v = S.valorDe(ind.id, s.fecha), ok = v ? S.cumple(ind, v.valor) : null;
      if (ok === true) return 'bg-emerald-50 border-emerald-300 text-emerald-800';
      if (ok === false) return 'bg-rose-50 border-rose-300 text-rose-800';
      if (futura(s)) return 'bg-slate-50 border-slate-200 text-slate-400';
      return s.fecha === S.semanaActual.value ? 'border-amber-400 bg-amber-50' : 'border-slate-300';
    };
    /** Celda de indicador automático: congelado (candado), semana actual en vivo (robot) o futura. Sin dato en semana pasada → se puede escribir a mano. */
    const celdaAuto = (ind, s) => {
      if (!ind.auto) return null;
      const v = S.valorDe(ind.id, s.fecha);
      if (v && v.auto) { const ok = S.cumple(ind, v.valor); return { txt: S.formatoPct(v.valor) || '—', icon: 'fa-lock', tip: `Congelado ${v.detalle && v.detalle.fecha_calculo ? 'el ' + S.fechaCorta(v.detalle.fecha_calculo) : ''}\n${S.textoDetalle(ind, v.detalle)}`, cls: ok === true ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : (ok === false ? 'bg-rose-50 border-rose-300 text-rose-800' : 'border-slate-300') }; }
      if (s.fecha === S.semanaActual.value && !v) { const w = S.vivoDe(ind); return { txt: w && w.valor != null ? S.formatoPct(w.valor) : '…', icon: 'fa-robot', tip: `EN VIVO (se congela el martes 18:15)\n${S.textoDetalle(ind, w)}`, cls: 'border-dashed border-indigo-400 bg-indigo-50 text-indigo-700 italic' }; }
      if (futura(s)) return { txt: '', icon: 'fa-robot', tip: 'Se calcula y congela el martes a las 18:15', cls: 'bg-slate-50 border-slate-200 text-slate-300' };
      return null;
    };
    // EN VIVO: se recalcula cada 60 s y al volver a la pestaña
    let timer = null;
    const alVolver = () => { if (document.visibilityState === 'visible') S.cargarEnVivo(); };
    const RV = computed(() => V.resumenVida.value);
    onMounted(() => { S.cargar(); V.cargarVida(); timer = setInterval(S.cargarEnVivo, 60000); document.addEventListener('visibilitychange', alVolver); });
    onBeforeUnmount(() => { clearInterval(timer); document.removeEventListener('visibilitychange', alVolver); });
    return { ...S, V, F, RV, isAdmin, puedeEditar, esAdminGeneral, celdaAuto, TABS, pct, kpis, bloques, etiquetaPeriodo, valorTxt, futura, claseCelda };
  }
};
