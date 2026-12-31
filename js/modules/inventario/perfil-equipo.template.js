// Plantilla HTML del componente 'perfil-equipo' — organizado en PESTAÑAS (Resumen · Historial · Fallas · Datos · Filtros y ficha · OC y traslados)
export default /* html */ `
<div v-if="showPerfilEquipoModal" class="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
  <div class="bg-white rounded-2xl shadow-2xl border w-full max-w-7xl max-h-[96vh] flex flex-col overflow-hidden">
    <!-- Encabezado -->
    <div class="shrink-0 px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 bg-slate-800 text-white">
      <div class="flex items-center gap-3 min-w-0">
        <span class="text-sm font-mono font-extrabold bg-amber-500 text-slate-900 px-3 py-1.5 rounded-lg shadow-sm whitespace-nowrap">{{ esVehPerfil ? '' : 'AFI ' }}{{ perfilEquipo.afi }}</span>
        <div class="min-w-0">
          <h3 class="text-base font-extrabold tracking-wide uppercase truncate">{{ perfilEquipo.tipo || 'Equipo' }} <span class="font-semibold text-slate-300 normal-case">{{ perfilEquipo.marca }} {{ perfilEquipo.modelo }}</span></h3>
          <p class="text-[11px] text-slate-300 truncate">
            <span :class="['px-1.5 py-0.5 rounded font-bold mr-1', getBadgeEstadoPerfil(perfilEquipo.disponibilidad)]">{{ textoEstado(perfilEquipo.disponibilidad) }}</span>
            <i class="fa-solid fa-location-dot mr-0.5"></i>{{ rutaTexto(perfilEquipo.locacionId) || perfilEquipo.ubicacion || 'Sin ubicación' }}
            <template v-if="perfilEquipo.empresaArriendo"> · <i class="fa-solid fa-building mr-0.5"></i>{{ perfilEquipo.empresaArriendo }}</template>
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button v-if="puedeEditar" @click="abrirFormularioNuevaMantencion(perfilEquipo.afi)" class="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-3 py-1.5 rounded-lg text-xs transition flex items-center gap-1.5 shadow"><i class="fa-solid fa-plus-circle"></i> Agregar Mantención</button>
        <button @click="showPerfilEquipoModal = false" class="w-8 h-8 rounded-full bg-slate-700 hover:bg-rose-500 text-white flex items-center justify-center transition shadow"><i class="fa-solid fa-xmark text-base"></i></button>
      </div>
    </div>

    <!-- Indicadores rápidos (los accesorios no tienen horómetro ni mantención por horas: 2026-12-17) -->
    <div v-if="!esPerfilAccesorio" class="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 border-b text-xs">
      <div class="bg-white px-3 py-2"><span class="block text-[9px] font-bold uppercase text-slate-500">{{ esVehPerfil ? 'Km aprox. hoy' : 'Horómetro aprox.' }}</span><b class="font-mono text-sm text-blue-700">{{ (perfilEquipo.horometros?.hAprox || 0).toLocaleString('es-CL') }} {{ uH }}</b></div>
      <div :class="['px-3 py-2', esAlertaRoja(perfilEquipo.horometros) ? 'bg-rose-50' : 'bg-white']"><span class="block text-[9px] font-bold uppercase text-slate-500">Próxima mantención</span><b class="font-mono text-sm">{{ (perfilEquipo.horometros?.hTarget || 0).toLocaleString('es-CL') }} {{ uH }}</b> <span :class="['text-[9px] font-bold px-1 rounded', getPrediccionStatusBadge(perfilEquipo.horometros)]">{{ perfilEquipo.horometros?.estadoTexto }}</span></div>
      <div class="bg-white px-3 py-2"><span class="block text-[9px] font-bold uppercase text-slate-500">Fecha aprox. mantención</span><b class="font-mono text-sm">{{ formatDateForDisplay(perfilEquipo.horometros?.fechaEstimada) }}</b></div>
      <div class="bg-white px-3 py-2"><span class="block text-[9px] font-bold uppercase text-slate-500">Registros en historial</span><b class="text-sm">{{ totalRegistrosEquipo }}</b> <span class="text-[10px] text-slate-400">· {{ fallasEquipo.res?.n || 0 }} fallas</span></div>
      <div class="bg-white px-3 py-2"><span class="block text-[9px] font-bold uppercase text-slate-500">Lo que más falla</span><b class="text-sm truncate block" :title="fallasEquipo.res?.catTop?.label">{{ fallasEquipo.res?.catTop ? fallasEquipo.res.catTop.label + ' (' + fallasEquipo.res.catTop.pct + '%)' : '—' }}</b></div>
      <div class="bg-white px-3 py-2"><span class="block text-[9px] font-bold uppercase text-slate-500">Gastado en OC</span><b class="text-sm text-teal-800">{{ fmtCLP(totalOCEquipo(perfilEquipo.afi)) }}</b></div>
    </div>

    <!-- Aviso OT abiertas (OT Terreno con fallas abiertas y OT del módulo) · 2026-12-01 -->
    <ot-abiertas-equipo v-if="perfilEquipo.afi" :afi="perfilEquipo.afi"></ot-abiertas-equipo>

    <!-- Pestañas -->
    <div class="shrink-0 flex gap-1 px-4 pt-2 border-b border-slate-300 bg-slate-100 overflow-x-auto overflow-y-hidden">
      <button v-for="t in tabsPerfil" :key="t.k" @click="perfilTab = t.k"
        :class="['px-3 py-2 text-xs font-bold rounded-t-lg border border-b-0 -mb-px whitespace-nowrap transition', perfilTab === t.k ? 'bg-white text-blue-700 border-slate-300' : 'text-slate-500 border-transparent hover:text-slate-800']">
        <i :class="['fa-solid mr-1', t.i]"></i>{{ t.l }}
        <span v-if="t.k === 'ots' && otsAbiertasDelEquipo(perfilEquipo.afi)" class="ml-1 px-1.5 rounded-full bg-amber-500 text-white text-[9px]" title="OT abiertas">{{ otsAbiertasDelEquipo(perfilEquipo.afi) }}</span>
        <span v-if="t.k === 'fallas' && fallasEquipo.res?.repetidas" class="ml-1 px-1.5 rounded-full bg-rose-500 text-white text-[9px]">{{ fallasEquipo.res.repetidas }}</span>
      </button>
    </div>

    <div class="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 min-h-0 bg-slate-100 text-xs">

      <!-- ===== OT ASIGNADAS (2026-11-17) ===== -->
      <ots-equipo v-if="perfilTab === 'ots' && perfilEquipo.afi" :afi="perfilEquipo.afi"></ots-equipo>
      <ficha-accesorio v-if="perfilTab === 'accFicha' && perfilEquipo.afi" :eq="perfilEquipo" @abrir="abrirPerfilEquipo"></ficha-accesorio>
      <estandar-equipo v-if="perfilTab === 'estandar' && perfilEquipo.afi" :eq="perfilEquipo"></estandar-equipo>
      <motor-equipo v-if="perfilTab === 'motor' && perfilEquipo.afi" :eq="perfilEquipo"></motor-equipo>

      <!-- ===== RESUMEN ===== -->
      <div v-show="perfilTab === 'resumen'" class="space-y-5">
      <!-- SECCIÓN HORÓMETROS CON FECHA MANUAL -->
      <div :class="['p-5 rounded-xl shadow-sm border flex flex-col lg:flex-row gap-6 items-center', esAlertaRoja(perfilEquipo.horometros) ? 'bg-pasado-blink' : 'bg-normal-horometro']">
        <div class="w-full lg:w-1/3 space-y-3">
          <div class="flex items-center justify-between border-b border-white/20 pb-2">
            <h4 class="font-bold text-sm flex items-center gap-2 uppercase"><i class="fa-solid fa-stopwatch"></i> {{ esVehPerfil ? 'Kilometraje y Frecuencia' : 'Horómetros y Frecuencia' }}</h4>
            <div class="flex gap-1">
              <span v-if="perfilEquipo.horometros?.horasFaltantes <= 0" class="bg-white text-rose-600 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase animate-pulse">¡PASADO!</span>
              <span v-if="tieneAlertaAnual(perfilEquipo.horometros)" :class="['px-2 py-0.5 rounded text-[10px] font-extrabold uppercase', esAnualVencida(perfilEquipo.horometros) ? 'bg-white text-rose-600 animate-pulse' : 'bg-amber-400 text-slate-900']">{{ perfilEquipo.horometros?.estadoAnual }}</span>
            </div>
          </div>
          <div>
            <label class="block font-bold text-[10px] mb-1 opacity-80 uppercase">{{ esVehPerfil ? 'Último Kilometraje Tomado (Manual)' : 'Último Horómetro Tomado (Manual)' }}</label>
            <input type="number" step="any" v-model="perfilEquipo.horometroActual" :disabled="!puedeEditar" class="w-full p-2.5 border-none rounded-lg bg-white/20 focus:bg-white/30 font-mono font-bold text-white text-sm outline-none transition">
          </div>
          <div>
            <label class="block font-bold text-[10px] mb-1 opacity-80 uppercase">{{ esVehPerfil ? 'Fecha de este Kilometraje' : 'Fecha de este Horómetro' }}</label>
            <input type="date" v-model="perfilEquipo.fechaHorometroManual" :disabled="!puedeEditar" class="w-full p-2.5 border-none rounded-lg bg-white/20 focus:bg-white/30 font-mono font-bold text-white text-sm outline-none transition">
          </div>
          <div>
            <label class="block font-bold text-[10px] mb-1 opacity-80 uppercase">Frecuencia de Mantención ({{ esVehPerfil ? 'km' : 'horas' }})</label>
            <input type="number" step="any" v-model="perfilEquipo.frecuenciaMantencion" :disabled="!puedeEditar" class="w-full p-2.5 border-none rounded-lg bg-white/10 font-mono font-bold text-sm outline-none">
          </div>
          <button v-if="puedeEditar" @click="actualizarHorometroPerfil" :disabled="actualizandoHorometro" class="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white font-extrabold py-2.5 rounded-lg shadow text-xs uppercase transition">
            <i :class="['fa-solid', actualizandoHorometro ? 'fa-spinner fa-spin' : 'fa-rotate']"></i> {{ actualizandoHorometro ? 'Actualizando...' : (esVehPerfil ? 'Actualizar Kilometraje' : 'Actualizar Horómetro') }}
          </button>
        </div>

        <div class="w-full lg:w-2/3 grid grid-cols-2 sm:grid-cols-3 gap-3 text-center">
          <div class="bg-white/10 p-3 rounded-xl border border-white/20">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">{{ esVehPerfil ? 'Último Kilometraje Tomado' : 'Último Horómetro Tomado' }}</span>
            <strong class="font-mono text-base text-amber-300 block">{{ perfilEquipo.horometros?.hTomado || 0 }} {{ uH }}</strong>
            <span class="text-[9px] opacity-70 block mt-0.5"><i class="fa-solid fa-calendar mr-1"></i> {{ formatDateForDisplay(perfilEquipo.horometros?.fechaUltimoHorometro) }}</span>
          </div>
          <div class="bg-white/10 p-3 rounded-xl border border-white/20">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">Última Mantención</span>
            <strong class="font-mono text-base text-blue-300 block">{{ perfilEquipo.horometros?.hUltimaMant || 0 }} {{ uH }}</strong>
            <span class="text-[9px] opacity-70 block mt-0.5"><i class="fa-solid fa-calendar mr-1"></i> {{ formatDateForDisplay(perfilEquipo.horometros?.ultimaMantFecha) }}</span>
            <span class="text-[9px] opacity-60 block mt-0.5">Penúltima: {{ perfilEquipo.horometros?.hPenultimaMant ? perfilEquipo.horometros.hPenultimaMant + ' ' + uH + ' · ' + formatDateForDisplay(perfilEquipo.horometros.penultimaMantFecha) : 'sin registro' }}</span>
          </div>
          <div class="bg-white/10 p-3 rounded-xl border border-white/20">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">{{ esVehPerfil ? 'Kilometraje Actual Aprox.' : 'Horómetro Actual Aprox.' }}</span>
            <strong class="font-mono text-base text-sky-300 block">{{ perfilEquipo.horometros?.hAprox || 0 }} {{ uH }}</strong>
            <span class="text-[9px] opacity-60 block mt-0.5">{{ perfilEquipo.horometros?.rateHrsDia > 0 ? perfilEquipo.horometros.rateHrsDia.toFixed(2) + ' ' + uH + '/día' : 'Sin uso diario' }}</span>
            <span v-if="perfilEquipo.horometros?.topeDia" class="text-[9px] text-amber-300 font-bold block mt-0.5 leading-tight" title="El cálculo daba más de 24 h por día: se usa el máximo posible. Revisa si alguna lectura del horómetro quedó mal anotada.">⚠ El cálculo daba {{ perfilEquipo.horometros.calc ? (perfilEquipo.horometros.calc.horas / perfilEquipo.horometros.calc.dias).toFixed(2) : '' }} h/día: se usa el máximo (24)</span>
            <span v-if="perfilEquipo.horometros?.calc" class="text-[9px] opacity-70 block mt-0.5 leading-tight" :title="perfilEquipo.horometros.metodoCalculo">
              ({{ perfilEquipo.horometros.calc.hHasta }} − {{ perfilEquipo.horometros.calc.hDesde }}) / {{ perfilEquipo.horometros.calc.dias }} días<br>
              {{ formatDateForDisplay(perfilEquipo.horometros.calc.fDesde) }} → {{ formatDateForDisplay(perfilEquipo.horometros.calc.fHasta) }}
            </span>
            <span v-else class="text-[9px] opacity-70 block mt-0.5">Uso por defecto (sin datos)</span>
          </div>
          <div class="bg-white/10 p-3 rounded-xl border border-white/20">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">Próxima Mantención (Meta)</span>
            <strong class="font-mono text-base text-emerald-300 block">{{ perfilEquipo.horometros?.hTarget || 0 }} {{ uH }}</strong>
          </div>
          <div class="bg-white/10 p-3 rounded-xl border border-white/20">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">Fecha Próxima Mantención (Aprox.)</span>
            <strong class="font-mono text-sm text-amber-300 block mt-1"><i class="fa-solid fa-calendar-days mr-1"></i> {{ formatDateForDisplay(perfilEquipo.horometros?.fechaEstimada) }}</strong>
          </div>
          <div :class="['p-3 rounded-xl border', esAnualVencida(perfilEquipo.horometros) ? 'bg-rose-600/40 border-rose-300' : esAnualProxima(perfilEquipo.horometros) ? 'bg-amber-500/30 border-amber-300' : 'bg-white/10 border-white/20']">
            <span class="block text-[10px] uppercase font-bold opacity-70 mb-1">Mantención Anual (1 año)</span>
            <strong class="font-mono text-sm text-white block mt-1"><i class="fa-solid fa-calendar-check mr-1"></i> {{ formatDateForDisplay(perfilEquipo.horometros?.fechaVencAnual) }}</strong>
            <span class="text-[9px] font-bold block mt-0.5">{{ perfilEquipo.horometros?.estadoAnual }} · {{ getAnualTextoDias(perfilEquipo.horometros) }}</span>
          </div>
        </div>
      </div>
      <!-- 2026-11-27: historial de cambios del horómetro (solo Admin general) -->
      <horometro-log v-if="$adminGeneral && perfilEquipo.afi" :afi="String(perfilEquipo.afi)"></horometro-log>
        <div class="bg-white p-4 rounded-xl border shadow-sm space-y-2">
          <div class="flex items-center justify-between"><h4 class="font-bold text-slate-800 uppercase"><i class="fa-solid fa-wand-magic-sparkles text-violet-500 mr-1"></i> Hallazgos del equipo</h4><button @click="perfilTab = 'fallas'" class="text-blue-700 underline font-bold">Ver análisis →</button></div>
          <div class="grid md:grid-cols-2 gap-2">
            <div v-for="(h, k) in fallasEquipo.hallazgos.slice(0, 4)" :key="k" :class="['rounded-lg border p-2.5 flex gap-2 items-start', claseNivel(h.nivel)]"><i :class="['fa-solid mt-0.5', h.icon || 'fa-circle-info']"></i><span v-html="htmlHallazgo(h.texto)"></span></div>
          </div>
        </div>
      </div>

      <!-- ===== HISTORIAL ===== -->
      <div v-show="perfilTab === 'historial'" class="space-y-4">
      <!-- DASHBOARD INDIVIDUAL DEL EQUIPO CON FILTROS -->
      <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div>
            <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2 text-xs"><i class="fa-solid fa-chart-pie text-blue-600"></i> Estadísticas del equipo</h4>
            <p class="text-[11px] text-slate-500">Los filtros también aplican a la tabla de abajo.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div>
              <label class="block text-[10px] font-bold text-slate-600">Desde</label>
              <input type="date" v-model="perfilFiltroFechaInicio" class="p-1.5 border rounded text-xs bg-slate-50">
            </div>
            <div>
              <label class="block text-[10px] font-bold text-slate-600">Hasta</label>
              <input type="date" v-model="perfilFiltroFechaFin" class="p-1.5 border rounded text-xs bg-slate-50">
            </div>
            <div>
              <label class="block text-[10px] font-bold text-slate-600">Causa / Tipo</label>
              <select v-model="perfilFiltroCausa" class="p-1.5 border rounded text-xs font-bold bg-slate-50">
                <option value="ALL">-- Todas las Causas --</option>
                <option v-for="c in listaCausasEquipo" :key="c" :value="c">{{ c }}</option>
              </select>
            </div>
            <button @click="resetFiltrosPerfil" class="text-xs text-slate-500 hover:text-slate-800 underline mt-4">Limpiar</button>
            <button v-if="$adminGeneral" @click="exportarHojaVida" :disabled="exportandoHistorial" class="mt-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow disabled:opacity-50" title="Excel con logo: resumen, gráficos, ficha, detalle completo y filtros (respeta los filtros)"><i :class="['fa-solid', exportandoHistorial ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i> Exportar hoja de vida</button>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
          <div class="bg-slate-50 p-3 rounded-xl border">
            <span class="text-[10px] text-slate-500 font-bold uppercase block">Total Intervenciones</span>
            <strong class="text-lg font-bold text-slate-800">{{ getHistorialIntervencionesFiltradoAFI(perfilEquipo.afi).length }}</strong>
          </div>
          <div class="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
            <span class="text-[10px] text-emerald-700 font-bold uppercase block">Costo Total Acumulado</span>
            <strong class="text-lg font-bold text-emerald-800">\${{ costoTotalIntervencionesFiltradasAFI(perfilEquipo.afi).toLocaleString('es-CL') }}</strong>
          </div>
          <div class="bg-teal-50 p-3 rounded-xl border-2 border-teal-400" title="Suma de todas las OC del equipo (módulo OC), sin filtros de fecha">
            <span class="text-[10px] text-teal-800 font-bold uppercase block"><i class="fa-solid fa-file-invoice-dollar mr-1"></i>Total gastado en OC</span>
            <strong class="text-lg font-extrabold text-teal-900">{{ fmtCLP(totalOCEquipo(perfilEquipo.afi)) }}</strong>
            <span class="block text-[10px] text-teal-700">{{ ocsDelEquipo(perfilEquipo.afi).length }} OC</span>
          </div>
          <div class="bg-amber-50 p-3 rounded-xl border border-amber-200">
            <span class="text-[10px] text-amber-800 font-bold uppercase block">Causa Más Frecuente</span>
            <strong class="text-sm font-bold text-amber-900 truncate block mt-1">{{ causaMasFrecuenteEquipo(perfilEquipo.afi) }}</strong>
          </div>
          <div class="bg-blue-50 p-3 rounded-xl border border-blue-200">
            <span class="text-[10px] text-blue-800 font-bold uppercase block">Traslados Realizados</span>
            <strong class="text-lg font-bold text-blue-900">{{ getHistorialMovimientosAFI(perfilEquipo.afi).length }}</strong>
          </div>
        </div>

        <!-- Mini Gráfico de Causas Individual -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div class="bg-slate-50 p-4 rounded-xl border h-56 relative flex flex-col items-center justify-center">
            <h5 class="text-[11px] font-bold uppercase text-slate-700 absolute top-3 left-4"><i class="fa-solid fa-chart-bar text-amber-600 mr-1"></i> Distribución de Causas</h5>
            <div class="w-full h-44 relative mt-4"><canvas id="chartPerfilCausas"></canvas></div>
          </div>
          <div class="bg-slate-50 p-4 rounded-xl border h-56 relative flex flex-col items-center justify-center">
            <h5 class="text-[11px] font-bold uppercase text-slate-700 absolute top-3 left-4"><i class="fa-solid fa-chart-column text-blue-600 mr-1"></i> Tipos de Mantención</h5>
            <div class="w-full h-44 relative mt-4"><canvas id="chartPerfilTipos"></canvas></div>
          </div>
        </div>
      </div>
        <div class="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2"><i class="fa-solid fa-wrench text-blue-600"></i> Historial de mantenciones e intervenciones <span class="font-normal normal-case text-slate-400">· clic en una fila para ver todo</span></h4>
            <button v-if="$adminGeneral" @click="exportarHojaVida" :disabled="exportandoHistorial" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow disabled:opacity-50" title="Excel con logo: resumen, gráficos, ficha, detalle completo y filtros (respeta los filtros de arriba)"><i :class="['fa-solid', exportandoHistorial ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i> Exportar hoja de vida</button>
          </div>
          <tabla-historial :registros="getHistorialIntervencionesFiltradoAFI(perfilEquipo.afi)" :por-pagina="50"></tabla-historial>
        </div>
        <tiempos-equipo :afi="perfilEquipo.afi"></tiempos-equipo>
      </div>

      <!-- ===== FALLAS (análisis automático del equipo) ===== -->
      <div v-show="perfilTab === 'fallas'" class="space-y-4">
        <div class="bg-white p-4 rounded-xl border shadow-sm space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="font-bold text-slate-800 uppercase"><i class="fa-solid fa-wand-magic-sparkles text-violet-500 mr-1"></i> Qué le pasa a este equipo</h4>
            <label class="flex items-center gap-1.5 font-semibold text-slate-600"><input type="checkbox" v-model="fallasIncluirMant"> Incluir mantenciones</label>
          </div>
          <div class="grid md:grid-cols-2 gap-2">
            <div v-for="(h, k) in fallasEquipo.hallazgos" :key="k" :class="['rounded-lg border p-2.5 flex gap-2 items-start', claseNivel(h.nivel)]"><i :class="['fa-solid mt-0.5', h.icon || 'fa-circle-info']"></i><span v-html="htmlHallazgo(h.texto)"></span></div>
          </div>
        </div>
        <!-- 2026-12-31: CADA CUÁNTAS HORAS FALLA (core/horas-falla.js) -->
        <div v-if="ciclos" class="bg-white p-4 rounded-xl border shadow-sm" data-perfil="ciclos">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h5 class="font-bold uppercase text-slate-700"><i class="fa-solid fa-gauge-high text-indigo-600 mr-1"></i> {{ esVehPerfil ? 'Cada cuántos km falla' : 'Cada cuántas horas falla' }}
              <span v-if="ciclos.general.cada" class="font-normal normal-case text-slate-500">· todas sus fallas: cada <b>{{ fmtHoro(ciclos.general.cada) }} {{ uH }}</b> en promedio</span></h5>
            <div class="flex gap-1"><button v-for="(t, k) in AGRUPAR_POR" :key="k" @click="agruparPerfil = k" :class="['px-2.5 py-1 rounded-lg border font-bold', agruparPerfil === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600']">{{ t }}</button></div>
          </div>
          <ciclos-falla :filas="ciclos[agruparPerfil]" :titulo="AGRUPAR_POR[agruparPerfil]"></ciclos-falla>
          <p class="text-[10px] text-slate-400 mt-2">Horómetro del registro de cada falla. <b>~</b> = estimado con las lecturas anterior y siguiente. Clic en una fila para ver cada lectura.</p>
        </div>
        <div v-if="fallasEquipo.res" class="grid lg:grid-cols-3 gap-4">
          <div class="bg-white p-4 rounded-xl border shadow-sm">
            <h5 class="font-bold uppercase text-slate-700 mb-3"><i class="fa-solid fa-chart-bar text-rose-500 mr-1"></i> Por sistema</h5>
            <div v-for="c in fallasEquipo.res.cats" :key="c.key" class="mb-2">
              <div class="flex justify-between font-semibold"><span><i :class="['fa-solid mr-1', c.icon]" :style="{ color: c.color }"></i>{{ c.label }}</span><span>{{ c.n }} · {{ c.pct }}%</span></div>
              <div class="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full rounded-full" :style="{ width: c.pct + '%', background: c.color }"></div></div>
            </div>
          </div>
          <div class="bg-white p-4 rounded-xl border shadow-sm">
            <h5 class="font-bold uppercase text-slate-700 mb-3"><i class="fa-solid fa-repeat text-amber-500 mr-1"></i> Problemas más repetidos</h5>
            <div v-for="p in fallasEquipo.res.probs" :key="p.problema" class="flex justify-between gap-2 py-1 border-b last:border-0">
              <span class="capitalize">{{ p.problema.toLowerCase() }}</span><span class="font-extrabold px-2 rounded-full bg-amber-100 text-amber-800">{{ p.n }}</span>
            </div>
            <p v-if="!fallasEquipo.res.probs.length" class="text-slate-400">Sin datos.</p>
          </div>
          <div class="bg-white p-4 rounded-xl border shadow-sm">
            <h5 class="font-bold uppercase text-slate-700 mb-3"><i class="fa-solid fa-gear text-slate-600 mr-1"></i> Piezas y por qué fallaron</h5>
            <div v-for="pz in fallasEquipo.res.piezas" :key="pz.key" @click="fRegs.pieza = pz.key" class="py-1.5 border-b last:border-0 cursor-pointer hover:bg-slate-50" title="Ver estos registros">
              <div class="flex justify-between gap-2"><b>{{ pz.label }}</b><span class="font-extrabold px-2 rounded-full bg-slate-200 text-slate-800">{{ pz.n }}</span></div>
              <div class="flex flex-wrap gap-1 mt-0.5"><span v-for="m in pz.motivos" :key="m.key" :class="['text-[10px] px-1.5 rounded', m.key === 'SIN_MOTIVO' ? 'bg-slate-100 text-slate-400' : 'bg-rose-50 text-rose-700']">{{ m.label }} · {{ m.n }}</span>
                <button v-if="tieneConocimiento(pz.key)" @click.stop="piezaCausas = piezaCausas === pz.key ? null : pz.key" class="text-[10px] px-1.5 rounded border border-sky-300 text-sky-700 font-bold hover:bg-sky-50"><i class="fa-solid fa-lightbulb"></i> ¿por qué?</button></div>
              <causas-probables v-if="piezaCausas === pz.key || (pz.n >= 2 && pz === fallasEquipo.res.piezas[0] && piezaCausas === null)" class="mt-1.5" :pieza="pz.key" :motivo="pz.motivoTop ? pz.motivoTop.key : ''" :titulo="pz.n >= 2 ? pz.label + ' falló ' + pz.n + ' veces: causas probables' : ''" compacto></causas-probables>
            </div>
            <p v-if="!fallasEquipo.res.piezas.length" class="text-slate-400">No se detectan piezas en la causa detallada / descripción.</p>
          </div>
        </div>
        <div v-if="fallasEquipo.lista.length" class="bg-white p-4 rounded-xl border shadow-sm">
          <h5 class="font-bold uppercase text-slate-700 mb-2"><i class="fa-solid fa-list text-slate-500 mr-1"></i> Registros clasificados ({{ regsFallasFiltrados.length }} de {{ fallasEquipo.lista.length }})</h5>
          <div class="flex flex-wrap items-end gap-2 mb-2">
            <input v-model="fRegs.texto" type="text" placeholder="Buscar (ej. correa)..." class="p-1.5 border rounded-lg w-44">
            <select v-model="fRegs.sistema" class="p-1.5 border rounded-lg font-semibold"><option value="">Todos los sistemas</option><option v-for="o in opcionesRegs.sistemas" :key="o.key" :value="o.key">{{ o.label }} ({{ o.n }})</option></select>
            <select v-model="fRegs.pieza" class="p-1.5 border rounded-lg font-semibold"><option value="">Todas las piezas</option><option v-for="o in opcionesRegs.piezas" :key="o.key" :value="o.key">{{ o.label }} ({{ o.n }})</option></select>
            <select v-model="fRegs.motivo" class="p-1.5 border rounded-lg font-semibold"><option value="">Todos los motivos</option><option v-for="o in opcionesRegs.motivos" :key="o.key" :value="o.key">{{ o.label }} ({{ o.n }})</option></select>
            <select v-model="fRegs.causa" class="p-1.5 border rounded-lg font-semibold"><option value="">Todas las causas</option><option v-for="o in opcionesRegs.causas" :key="o.key" :value="o.key">{{ o.label }} ({{ o.n }})</option></select>
            <button @click="limpiarFRegs" class="text-slate-500 underline">Limpiar</button>
          </div>
          <div class="space-y-1 max-h-96 overflow-y-auto">
            <div v-for="x in regsFallasFiltrados" :key="x.r.id" class="border rounded-lg px-2 py-1.5 flex flex-wrap gap-x-3 gap-y-0.5 hover:bg-slate-50">
              <span class="font-mono font-bold">{{ formatDateForDisplay(x.fecha) }}</span><horo-falla :r="x.r"></horo-falla>
              <span v-if="x.ev" :class="['px-1.5 rounded text-[10px] font-bold', TIPO_REGISTRO[x.ev.tipo].cls]" :title="[...x.ev.positivos, ...x.ev.pruebas.map(p => 'probado ' + p), ...x.ev.negativos].join(' · ')"><i :class="['fa-solid mr-0.5', TIPO_REGISTRO[x.ev.tipo].icon]"></i>{{ TIPO_REGISTRO[x.ev.tipo].l }}</span>
              <span class="font-bold" :style="{ color: x.cat.color === '#facc15' || x.cat.color === '#eab308' ? '#a16207' : x.cat.color }"><i :class="['fa-solid mr-0.5', x.cat.icon]"></i>{{ x.cat.label }}</span>
              <span class="text-slate-500">{{ x.r.causa }}</span>
              <span class="flex-1 min-w-[200px]">{{ x.r.causaDetallada }}<span v-if="x.r.descripcion" class="text-slate-400"> — {{ x.r.descripcion }}</span>
                <span v-if="x.piezas.length || x.motivo !== 'SIN_MOTIVO'" class="block text-[10px] mt-0.5"><span v-for="k in x.piezas" :key="k" class="mr-1 px-1.5 rounded bg-slate-200 text-slate-700 font-bold">{{ piezaPorKey(k)?.label }}</span><span v-if="x.motivo !== 'SIN_MOTIVO'" class="px-1.5 rounded bg-rose-50 text-rose-700 font-semibold">{{ motivoPorKey(x.motivo).label }}</span></span></span>
              <span v-if="x.min" class="text-sky-700 font-semibold" :title="'Total horas: ' + (x.r.horaTotal || '-') + ' · ' + (x.r.horaInicio || '-') + ' → ' + (x.r.horaTermino || '-')">{{ fmtMin(x.min) }}</span>
            </div>
            <p v-if="!regsFallasFiltrados.length" class="text-center text-slate-400 py-3">Ningún registro con este filtro.</p>
          </div>
        </div>
        <p class="text-[10px] text-slate-400">Clasificación automática por palabras clave de causa, causa detallada y descripción. Ver todos los equipos en <b>Operaciones → Análisis de Fallas</b>.</p>
      </div>

      <!-- ===== DATOS Y UBICACIÓN ===== -->
      <div v-show="perfilTab === 'datos'" class="space-y-5">
      <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200">
        <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2 border-b pb-2 mb-4"><i class="fa-solid fa-truck-monster text-emerald-600"></i> Datos Principales del Equipo</h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div><label class="block font-bold text-slate-700 mb-1">{{ esVehPerfil ? 'Patente' : 'AFI' }}</label><input type="text" v-model="perfilEquipo.afi" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-bold text-amber-800"></div>
          <div><label class="block font-bold text-slate-700 mb-1">Tipo de Equipo</label><input type="text" v-model="perfilEquipo.tipo" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-bold text-slate-800"></div>
          <div><label class="block font-bold text-slate-700 mb-1">Marca</label><input type="text" v-model="perfilEquipo.marca" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50"></div>
          <div><label class="block font-bold text-slate-700 mb-1">Modelo</label><input type="text" v-model="perfilEquipo.modelo" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50"></div>
          <div><label class="block font-bold text-slate-700 mb-1">Año</label><input type="number" min="1950" max="2100" v-model="perfilEquipo.anioReg" :disabled="!puedeEditar" placeholder="Sin año" class="w-full p-2 border rounded-lg bg-slate-50"></div>
          <div><label class="block font-bold text-slate-700 mb-1">N° de chasis</label><input type="text" v-model="perfilEquipo.chasis" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-mono uppercase"></div>
          <div><label class="block font-bold text-slate-700 mb-1">N° de motor</label><input type="text" v-model="perfilEquipo.nMotor" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-mono uppercase"></div>
          <div><label class="block font-bold text-slate-700 mb-1">{{ esVehPerfil ? 'AFI' : 'AFI SIGEMA' }}</label><input type="text" v-model="perfilEquipo.afiSigema" :disabled="!puedeEditar" placeholder="—" :class="['w-full p-2 border rounded-lg bg-slate-50', esVehPerfil ? 'font-bold text-amber-800' : '']"></div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Disponibilidad</label>
            <select v-model="perfilEquipo.disponibilidad" @change="alCambiarDisponibilidadPerfil" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-bold">
              <option value="Operativo">Trabajando / Operativo</option><option value="Disponible">Disponible</option><option value="En Traslado">En Traslado</option>
              <option value="En Mantencion">En Reparación</option><option value="Fuera de Servicio">Fuera de Servicio</option><option value="Venta">En Venta</option>
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1"><i class="fa-solid fa-building text-blue-500"></i> Empresa Arrendada</label>
            <!-- Con locación elegida, la empresa sale de ella (módulo Áreas) -->
            <input v-if="empresaDeSelPerfil" type="text" :value="empresaDeSelPerfil" disabled class="w-full p-2 border rounded-lg uppercase font-bold bg-blue-50 text-blue-800">
            <input v-else type="text" list="dl-perfil-empresas" v-model="perfilEquipo.empresaArriendo" :disabled="!puedeEditar" placeholder="Ej: CODELCO..."
              :class="['w-full p-2 border rounded-lg uppercase font-bold', 'bg-slate-50 text-blue-800']">
            <p v-if="empresaDeSelPerfil" class="text-[10px] text-slate-500 mt-0.5"><i class="fa-solid fa-sitemap"></i> Según la locación elegida abajo</p>
            <datalist id="dl-perfil-empresas"><option v-for="emp in listaEmpresas" :key="emp" :value="emp"></option></datalist>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">GPS</label>
            <select v-model="perfilEquipo.gps" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-bold text-blue-700">
              <option value="Instalado">Instalado</option><option value="Sin GPS">Sin GPS</option>
            </select>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1">IMEI del GPS</label><input type="text" v-model="perfilEquipo.imei_gps" :disabled="!puedeEditar" class="w-full p-2 border rounded-lg bg-slate-50 font-mono"></div>
        </div>

        <!-- UBICACIÓN: Empresa → Área → Sector → Locación (módulo Áreas). Se actualiza a mano o con un Movimiento. -->
        <div class="mt-4 p-4 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 space-y-2">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <h5 class="font-extrabold text-emerald-800 uppercase flex items-center gap-2"><i class="fa-solid fa-map-location-dot"></i> Ubicación actual del equipo</h5>
            <div class="flex flex-wrap gap-3">
              <a v-if="perfilEquipo.locacionId && googleMapsUrl(perfilEquipo.locacionId)" :href="googleMapsUrl(perfilEquipo.locacionId)" target="_blank" rel="noopener" class="text-[11px] font-bold text-blue-700 underline"><i class="fa-brands fa-google"></i> Ver en Google Maps</a>
              <button v-if="perfilEquipo.locacionId && rutaTexto(perfilEquipo.locacionId)" @click="verLocacionEnAreas(perfilEquipo.locacionId)" class="text-[11px] font-bold text-emerald-700 underline"><i class="fa-solid fa-sitemap"></i> Ver en Áreas y Locaciones</button>
            </div>
          </div>
          <p class="text-[11px] text-slate-600">Hoy: <b class="text-slate-800">{{ rutaTexto(perfilEquipo.locacionId) || 'Sin locación asignada' }}</b>
            <span v-if="!rutaTexto(perfilEquipo.locacionId) && perfilEquipo.ubicacion" class="text-slate-500"> · texto anterior: "{{ perfilEquipo.ubicacion }}"</span></p>
          <selector-locacion v-if="perfilEquipo.sel" :sel="perfilEquipo.sel" :disabled="!puedeEditar" :puede-crear="puedeEditar"></selector-locacion>
          <p class="text-[10px] text-slate-500">Cambia la ubicación a mano (viendo el lugar y el AFI) y presiona <b>Guardar Cambios</b>. Los <b>Movimientos</b> también la actualizan. Si el lugar no existe, elige <b>➕ Crear nueva…</b></p>
        </div>
      </div>
      <!-- ASIGNACIÓN A PROGRAMA -->
      <div v-if="puedeEditar" class="bg-rose-50 border border-rose-200 p-4 rounded-xl shadow-sm">
        <h4 class="font-bold text-rose-800 uppercase flex items-center gap-2 border-b border-rose-200 pb-2 mb-3"><i class="fa-solid fa-calendar-plus"></i> Asignar equipo al programa</h4>
        <div class="flex flex-wrap items-end gap-3">
          <div class="flex-grow">
            <label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Programa</label>
            <select v-model="perfilAsignacionProgId" class="w-full p-2 border border-rose-300 rounded-lg bg-white font-bold">
              <option value="">-- Elige Programa --</option>
              <option v-for="p in dbProgramasCalendarios" :key="p.id" :value="p.id">[{{ p.carpeta || p.tipo }}] {{ p.nombre_programa || p.mes }} ({{ formatDateForDisplay(p.fecha_inicio_programa) }} al {{ formatDateForDisplay(p.fecha_termino_programa) }})</option>
            </select>
          </div>
          <div><label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Tipo</label><select v-model="perfilAsignacionTipo" class="p-2 border rounded-lg bg-white font-semibold"><option value="Mantención">Mantención</option><option value="Reparación">Reparación</option></select></div>
          <div v-if="perfilAsignacionTipo === 'Reparación'"><label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Nave</label><select v-model="perfilAsignacionNave" class="p-2 border rounded-lg bg-white font-bold text-amber-900"><option value="NAVE 1">Nave 1</option><option value="NAVE 2">Nave 2</option><option value="NAVE 3">Nave 3</option><option value="NAVE 4">Nave 4</option></select></div>
          <div><label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Condición</label><select v-model="perfilAsignacionCondicion" class="p-2 border rounded-lg bg-white font-semibold"><option value="Arriendo">Arriendo</option><option value="Venta">Venta</option></select></div>
          <div><label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Fecha Programada (Fija)</label><input type="date" v-model="perfilAsignacionFechaInicio" class="p-2 border rounded-lg bg-white font-mono"></div>
          <div><label class="block font-bold text-slate-700 mb-1 text-[10px] uppercase">Fecha Rango / Fin (Opcional)</label><input type="date" v-model="perfilAsignacionFechaFin" class="p-2 border rounded-lg bg-white font-mono"></div>
          <button @click="guardarAsignacionDesdePerfil" :disabled="!perfilAsignacionProgId || !perfilAsignacionFechaInicio" class="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg transition shadow-md h-[36px] flex items-center gap-1.5"><i class="fa-solid fa-plus"></i> Añadir</button>
        </div>
      </div>
      </div>

      <!-- ===== FILTROS Y FICHA ===== -->
      <div v-show="perfilTab === 'ficha'" class="space-y-5">
      <!-- FILTROS QUE USA EL EQUIPO (vienen del módulo FILTROS, por marca + modelo) -->
      <div v-if="!esPerfilOtros" class="bg-white p-5 rounded-xl shadow-sm border border-emerald-200">
        <div class="flex flex-wrap justify-between items-center gap-2 border-b pb-2 mb-4">
          <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2"><i class="fa-solid fa-filter text-emerald-600"></i> Filtros que usa el equipo <span class="normal-case font-semibold text-slate-500">({{ perfilEquipo.marca || 'sin marca' }} · {{ perfilEquipo.modelo || 'sin modelo' }})</span></h4>
          <button @click="verFiltrosDelPerfil" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg shadow flex items-center gap-1.5"><i class="fa-solid fa-pen-to-square"></i> Ver / corregir en módulo Filtros</button>
        </div>
        <div v-if="filtrosRequeridosPerfil.length === 0" class="text-center text-slate-400 py-3">
          Aún no hay filtros registrados para esta marca y modelo. Se cargan solos al registrar una mantención con filtros.
        </div>
        <div v-else class="overflow-x-auto border rounded-lg">
          <table class="w-full text-left whitespace-nowrap border-collapse">
            <thead class="bg-slate-800 text-white uppercase text-[9px]">
              <tr><th class="p-2">Tipo</th><th class="p-2 text-center">Cantidad</th><th v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center">{{ ETIQ_MANT[mt] }}</th><th class="p-2">Códigos que sirven (ref. cruzada)</th><th class="p-2">Opción usada</th><th class="p-2 text-right">Costo estimado</th></tr>
            </thead>
            <tbody class="divide-y bg-white">
              <tr v-for="t in filtrosRequeridosPerfil" :key="t.tipo" class="hover:bg-slate-50 align-top">
                <td class="p-2 font-extrabold text-slate-800">{{ t.tipo }}</td>
                <td class="p-2 text-center"><span class="inline-block min-w-[28px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 font-extrabold">{{ t.cantidad }}</span></td>
                <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><span v-if="vaEnMant(t, mt)" :class="['px-1.5 py-0.5 rounded-full font-bold text-[10px]', estiloMant.chip[mt]]"><i class="fa-solid fa-check"></i> {{ t.cantidad }}</span><span v-else class="text-slate-300">—</span></td>
                <td class="p-2">
                  <div class="flex flex-wrap gap-1">
                    <span v-for="r in t.filas" :key="r.id" :class="['px-1.5 py-0.5 rounded border font-mono text-[10px]', r.esMejor ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold' : 'bg-slate-50 text-slate-700']">{{ r.codigo }}<span class="font-sans text-slate-500 ml-1">{{ r.marca }}<template v-if="r.proveedor"> · {{ r.proveedor }}</template> · {{ fmtPrecio(r.precio) }}</span></span>
                  </div>
                </td>
                <td class="p-2 font-bold" :class="t.elegido ? 'text-amber-700' : 'text-emerald-700'">{{ t.mejor ? t.mejor.codigo + ' · ' + (t.mejor.proveedor || '-') : '-' }}<span v-if="t.elegido" class="ml-1 text-[9px] px-1 rounded bg-amber-100">elegido</span></td>
                <td class="p-2 text-right font-mono font-bold">{{ fmtPrecio(t.costo) }}</td>
              </tr>
            </tbody>
            <tfoot class="bg-emerald-50 font-extrabold text-emerald-900">
              <tr class="bg-slate-800 text-white"><td class="p-2 uppercase text-[11px]">Total filtros por mantención</td><td class="p-2 text-center">{{ filtrosRequeridosPerfil.reduce((s, t) => s + (Number(t.cantidad) || 1), 0) }}</td>
                <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><div class="font-mono text-[#35ff69]">{{ fmtPrecio(costoPerfil.por[mt].filtros) }}</div><div class="text-[9px] font-normal text-slate-300">{{ unidadesMant(costoPerfil.por[mt]) }} filtro(s)</div></td>
                <td class="p-2 text-[10px] font-normal text-slate-300" colspan="3">Mejor precio × cantidad de los filtros de cada mantención (configuración de Costos de Mantención).</td></tr>
              <tr><td class="p-2" colspan="7">Costo estimado del kit de filtros completo</td><td class="p-2 text-right font-mono">{{ fmtPrecio(filtrosRequeridosPerfil.reduce((s, t) => s + t.costo, 0)) }}</td></tr>
            </tfoot>
          </table>
        </div>
        <div class="mt-4"><aceites-modelo :marca="perfilEquipo.marca" :modelo="perfilEquipo.modelo"></aceites-modelo></div>
      </div>
      <!-- FICHA TÉCNICA DEL EQUIPO (Admin sube archivo o enlace; los demás solo ven) -->
      <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200">
        <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2 border-b pb-2 mb-4"><i :class="['fa-solid', esPerfilOtros ? 'fa-folder-open text-emerald-600' : 'fa-file-pdf text-rose-600']"></i> {{ esPerfilOtros ? 'Documentos generales (inducciones y otros)' : 'Ficha Técnica del Equipo' }}</h4>
        <p v-if="esPerfilOtros" class="text-[11px] text-slate-500 mb-3">Documentos que no son de un equipo en particular. Crea subcarpetas (ej. Inducciones, Capacitaciones) para ordenarlos. Este AFI no cuenta en KPI ni en Dashboard.</p>
        <documentos-carpeta v-if="perfilEquipo.id" :carpeta="'EQUIPO:' + perfilEquipo.id" :vacio="esPerfilOtros ? 'Aún no hay documentos.' : 'Este equipo aún no tiene ficha técnica cargada.'"></documentos-carpeta>
      </div>
      </div>

      <!-- ===== COSTO DE MANTENCIÓN (módulo Costos: filtros del modelo + proyección) ===== -->
      <div v-show="perfilTab === 'costos'" class="space-y-4">
        <div v-if="esVehPerfil" class="bg-white p-5 rounded-xl border text-slate-500 text-center">Los vehículos se mantienen por kilometraje; este cálculo es para equipos por horas.</div>
        <template v-else>
        <div class="bg-white p-4 rounded-xl shadow-sm border border-indigo-200">
          <div class="flex flex-wrap justify-between items-center gap-2 border-b pb-2 mb-3">
            <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2"><i class="fa-solid fa-sack-dollar text-indigo-600"></i> Valor estimado de cada mantención <span class="normal-case font-semibold text-slate-500">({{ perfilEquipo.marca || 'sin marca' }} · {{ perfilEquipo.modelo || 'sin modelo' }})</span></h4>
            <div class="flex gap-2">
              <button @click="verFiltrosDelPerfil" class="border border-emerald-300 text-emerald-800 font-bold px-3 py-1.5 rounded-lg hover:bg-emerald-50"><i class="fa-solid fa-filter"></i> Filtros del modelo</button>
              <button v-if="$adminGeneral" @click="exportarCostosExcel(perfilEquipo)" :disabled="exportandoCostos" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg shadow disabled:opacity-50"><i class="fa-solid fa-file-excel"></i> Excel</button>
            </div>
          </div>
          <div v-if="!costoPerfil.tieneFiltros" class="bg-amber-50 border border-amber-300 rounded-lg p-3 text-amber-800 font-semibold"><i class="fa-solid fa-triangle-exclamation"></i> Este modelo aún no tiene filtros cargados en el módulo Filtros, así que su costo sale en $0. Cárgalos (planilla con "SIRVE PARA") y aparecerá solo.</div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div v-for="mt in TIPOS_MANT" :key="mt" :class="['rounded-xl border p-3', estiloMant.caja[mt]]">
              <div class="flex justify-between items-baseline"><span class="text-[11px] uppercase font-extrabold">Mantención {{ ETIQ_MANT[mt] }}</span><span class="font-mono font-extrabold text-lg">{{ fmtPrecio(costoPerfil.por[mt].total) }}</span></div>
              <div class="mt-2 space-y-0.5">
                <div v-for="t in costoPerfil.por[mt].items" :key="t.tipo" class="flex justify-between gap-2 text-[11px]">
                  <span class="truncate">{{ t.cantidad > 1 ? t.cantidad + '× ' : '' }}{{ t.tipo }} <span class="font-mono opacity-70">{{ t.mejor ? t.mejor.codigo : '' }}</span></span>
                  <span :class="['font-mono', t.mejor ? '' : 'text-rose-600 font-bold']">{{ t.mejor ? fmtPrecio(t.costo) : 'sin precio' }}</span>
                </div>
                <div v-if="costoPerfil.por[mt].aceites" class="flex justify-between text-[11px] border-t pt-0.5"><span>Aceites ({{ costoPerfil.por[mt].litros }} L)</span><span class="font-mono">{{ fmtPrecio(costoPerfil.por[mt].aceites) }}</span></div>
                <div v-if="costoPerfil.por[mt].extra" class="flex justify-between text-[11px] border-t pt-0.5"><span>Adicional (aceite, M.O., otros)</span><span class="font-mono">{{ fmtPrecio(costoPerfil.por[mt].extra) }}</span></div>
                <p v-if="!costoPerfil.por[mt].items.length" class="text-[11px] opacity-60">Sin filtros para este tipo.</p>
              </div>
            </div>
          </div>
        </div>

        <div class="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
          <div class="flex flex-wrap justify-between items-end gap-3 border-b pb-2 mb-3">
            <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2"><i class="fa-solid fa-chart-line text-indigo-600"></i> Proyección de mantenciones</h4>
            <div class="flex items-center gap-1">
              <span class="font-bold text-slate-600 mr-1">Próximas</span>
              <input type="number" min="0" step="50" v-model.number="horasProyeccion" class="w-20 p-1 border rounded-lg font-mono font-bold text-center">
              <span class="font-bold text-slate-600">h de uso</span>
              <button v-for="h in [500, 1000, 2000, 5000]" :key="h" @click="horasProyeccion = h" :class="['px-2 py-0.5 rounded-lg border font-bold ml-0.5', horasProyeccion === h ? 'bg-indigo-600 text-white border-indigo-600' : 'hover:bg-slate-50']">{{ h.toLocaleString('es-CL') }}</button>
            </div>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3">
            <div class="bg-indigo-600 text-white rounded-xl p-2.5 col-span-2 md:col-span-1"><span class="text-[9px] uppercase font-bold opacity-80">Costo total</span><span class="block font-mono font-extrabold text-lg">{{ fmtPrecio(proyPerfil.total) }}</span></div>
            <div class="bg-slate-50 border rounded-xl p-2.5"><span class="text-[9px] uppercase font-bold text-slate-500">Desde / hasta</span><span class="block font-mono font-bold">{{ Math.round(proyPerfil.desde).toLocaleString('es-CL') }} → {{ Math.round(proyPerfil.hasta).toLocaleString('es-CL') }} h</span><span class="text-[9px] text-slate-400">{{ proyPerfil.rate ? proyPerfil.rate.toFixed(1) + ' h/día · cada ' + proyPerfil.frecuencia + ' h' : 'cada ' + proyPerfil.frecuencia + ' h' }}</span></div>
            <div v-for="mt in TIPOS_MANT" :key="mt" :class="['rounded-xl border p-2.5', estiloMant.caja[mt]]"><span class="text-[9px] uppercase font-bold">{{ ETIQ_MANT[mt] }}</span><span class="block font-extrabold text-lg">{{ proyPerfil.cuenta[mt] }} <span class="text-[10px] font-semibold">× {{ fmtPrecio(costoPerfil.por[mt].total) }}</span></span></div>
          </div>
          <div class="overflow-x-auto border rounded-lg">
            <table class="w-full text-left">
              <thead class="bg-slate-800 text-white uppercase text-[9px]"><tr><th class="p-2">N°</th><th class="p-2 text-right">Horómetro</th><th class="p-2">Mantención</th><th class="p-2">Fecha estimada</th><th class="p-2 text-right">Costo</th><th class="p-2 text-right">Acumulado</th></tr></thead>
              <tbody class="divide-y">
                <tr v-for="(s, k) in proyPerfil.servicios" :key="s.n" :class="s.vencida ? 'bg-rose-50' : 'hover:bg-slate-50'">
                  <td class="p-2 font-bold text-slate-500">{{ s.n }}</td>
                  <td class="p-2 text-right font-mono font-bold">{{ s.h.toLocaleString('es-CL') }} h</td>
                  <td class="p-2"><span :class="['px-2 py-0.5 rounded-full text-[10px] font-extrabold', estiloMant.chip[s.tipo]]">{{ ETIQ_MANT[s.tipo] }}</span></td>
                  <td class="p-2"><span v-if="s.vencida" class="text-rose-600 font-extrabold">VENCIDA · hacer ya</span><span v-else>{{ formatDateForDisplay(s.fecha) }}</span></td>
                  <td class="p-2 text-right font-mono">{{ fmtPrecio(s.costo) }}<span v-if="s.sinPrecio.length" class="text-amber-600" :title="'Sin precio: ' + s.sinPrecio.join(', ')"> ⚠</span></td>
                  <td class="p-2 text-right font-mono text-slate-500">{{ fmtPrecio(proyPerfil.servicios.slice(0, k + 1).reduce((a, x) => a + x.costo, 0)) }}</td>
                </tr>
                <tr v-if="!proyPerfil.servicios.length"><td colspan="6" class="p-4 text-center text-slate-400">No hay mantenciones en las próximas {{ horasProyeccion }} h de uso.</td></tr>
              </tbody>
            </table>
          </div>
          <p class="text-[10px] text-slate-400 mt-2">El tipo (250 / 500 / 1000) sale del horómetro: múltiplos de 1.000 → 1000 hrs, de 500 → 500 hrs, el resto → 250 hrs. Las fechas usan el uso diario del equipo. Qué filtros van en cada mantención se ajusta en Mantenimiento → Costos de Mantención.</p>
        </div>
        </template>
      </div>

      <!-- ===== OC Y TRASLADOS ===== -->
      <div v-show="perfilTab === 'oc'" class="space-y-5">
      <!-- ÓRDENES DE COMPRA DEL EQUIPO (módulo OC) -->
      <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 space-y-3">
        <h4 class="font-bold text-slate-800 uppercase flex items-center justify-between gap-2 border-b pb-2">
          <span><i class="fa-solid fa-file-invoice-dollar text-teal-600 mr-1"></i> Órdenes de Compra del Equipo</span>
          <span class="text-teal-900 bg-teal-100 px-3 py-1 rounded-lg text-xs font-extrabold">TOTAL: {{ fmtCLP(totalOCEquipo(perfilEquipo.afi)) }}</span>
        </h4>
        <div class="overflow-x-auto border rounded-lg bg-slate-50 max-h-60">
          <table class="w-full text-left whitespace-nowrap text-[11px]">
            <thead class="bg-slate-100 text-slate-700 sticky top-0 uppercase text-[9px] border-b">
              <tr><th class="p-2">N° OC</th><th class="p-2">Fecha</th><th class="p-2">Proveedor</th><th class="p-2">Descripción</th><th class="p-2">Mantención</th><th class="p-2 text-right">Precio</th><th class="p-2 text-center">Doc.</th></tr>
            </thead>
            <tbody class="divide-y bg-white">
              <tr v-for="o in ocsDelEquipo(perfilEquipo.afi)" :key="o.id">
                <td class="p-2 font-mono font-extrabold"><button @click="irAOC(o.numero)" class="text-emerald-700 underline">{{ o.numero }}</button></td>
                <td class="p-2 font-mono">{{ formatDateForDisplay(o.fecha) }}</td>
                <td class="p-2">{{ o.proveedor || '-' }}</td>
                <td class="p-2 max-w-xs truncate" :title="o.descripcion">{{ o.descripcion || '-' }}</td>
                <td class="p-2">
                  <span v-if="mantencionesDeOC(o).length" class="text-blue-700 font-bold"><i class="fa-solid fa-link mr-1"></i>{{ mantencionesDeOC(o).map(m => formatDateForDisplay(m.fecha) + ' ' + (m.tipoMant || '')).join(' / ') }}</span>
                  <span v-else class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">SIN VINCULAR</span>
                </td>
                <td class="p-2 text-right font-mono font-bold text-emerald-800">{{ fmtCLP(o.precio) }}</td>
                <td class="p-2 text-center"><a v-if="o.link" :href="o.link" target="_blank" rel="noopener" class="text-blue-700"><i class="fa-solid fa-paperclip"></i></a><span v-else class="text-slate-300">—</span></td>
              </tr>
              <tr v-if="!ocsDelEquipo(perfilEquipo.afi).length"><td colspan="7" class="p-4 text-center text-slate-400">Este equipo no tiene OC registradas.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <!-- Historial Movimientos en perfil -->
      <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 space-y-3">
        <h4 class="font-bold text-slate-800 uppercase flex items-center gap-2 border-b pb-2"><i class="fa-solid fa-truck-moving text-amber-500"></i> Historial de Traslados</h4>
        <div class="overflow-x-auto border rounded-lg bg-slate-50 max-h-48">
          <table class="w-full text-left whitespace-nowrap text-[11px]">
            <thead class="bg-slate-100 text-slate-700 sticky top-0 uppercase text-[9px] border-b">
              <tr><th class="p-2">Fecha</th><th class="p-2">Tipo</th><th class="p-2">Origen</th><th class="p-2">Destino</th><th class="p-2">Empresa</th><th class="p-2">Camión / Conductor</th></tr>
            </thead>
            <tbody class="divide-y bg-white">
              <tr v-for="m in getHistorialMovimientosAFI(perfilEquipo.afi)" :key="m.id">
                <td class="p-2 font-mono font-bold">{{ formatDateForDisplay(m.fecha) }}</td>
                <td class="p-2">{{ m.tipo }}</td>
                <td class="p-2">{{ m.origen }}</td>
                <td class="p-2 font-bold text-emerald-700">{{ m.destino }}</td>
                <td class="p-2">{{ m.empresa_arriendo }}</td>
                <td class="p-2">{{ m.camion }} ({{ m.conductor }})</td>
              </tr>
              <tr v-if="getHistorialMovimientosAFI(perfilEquipo.afi).length === 0"><td colspan="6" class="p-4 text-center text-slate-400">Sin traslados registrados.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      </div>

    </div>

    <div class="shrink-0 px-6 py-4 border-t bg-white flex justify-between items-center">
      <div class="flex items-center gap-3">
        <span class="text-[10px] text-slate-400 font-bold uppercase"><i class="fa-solid fa-cloud"></i> Sincronizado</span>
        <button v-if="isAdmin" @click="abrirBajaEquipo(buscarEquipoPorId(perfilEquipo.id) || perfilEquipo)" class="bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold px-3 py-2 rounded-lg text-xs border border-rose-200"><i class="fa-solid fa-trash"></i> Eliminar equipo</button>
      </div>
      <div class="flex items-center gap-2">
        <button @click="showPerfilEquipoModal = false" class="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-4 py-2 rounded-lg text-xs">Cerrar</button>
        <button v-if="puedeEditar" @click="guardarPerfilEquipo" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2 rounded-lg shadow text-xs"><i class="fa-solid fa-floppy-disk"></i> Guardar Cambios</button>
      </div>
    </div>
  </div>
</div>
`;
