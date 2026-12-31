// Plantilla del módulo ANÁLISIS DE FALLAS (Operaciones → Mantenimiento)
export default /* html */ `
<section class="space-y-4 text-xs">

  <!-- 2026-11-30: ATAJOS · barra que acompaña al bajar/subir y lleva a cada sección -->
  <nav :style="{ top: topAtajos + 'px', background: '#fff' }" class="sticky z-30 border border-slate-200 shadow-md rounded-2xl px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto" data-fallas="atajos">
    <span :class="['shrink-0 text-[10px] font-black uppercase px-2 py-1 rounded-lg', ambitoFallas === 'TALLER' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800']">{{ ambitoFallas === 'TALLER' ? 'Taller' : 'Terreno' }}</span>
    <button v-for="x in ATAJOS_FALLAS" :key="x.k" @click="irSeccion(x.k)" class="shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap"><i :class="['fa-solid mr-1', x.i]"></i>{{ x.t }}</button>
    <button @click="irSeccion('arriba')" class="shrink-0 ml-auto px-2.5 py-1.5 rounded-lg text-[11px] font-black text-white bg-slate-700 hover:bg-slate-800" title="Volver arriba"><i class="fa-solid fa-arrow-up"></i></button>
  </nav>

  <!-- Encabezado + filtros -->
  <div class="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 data-sec="arriba" class="scroll-mt-24 text-lg font-extrabold text-slate-800 flex items-center gap-2"><i class="fa-solid fa-magnifying-glass-chart text-rose-500"></i> {{ ambitoFallas === 'TALLER' ? 'Análisis de Reparación · Taller' : 'Análisis de Fallas · Terreno' }}</h2>
        <p class="text-slate-500">Lee <b>causa</b>, <b>causa detallada</b>, <b>descripción</b> y <b>horas</b> del Historial y agrupa por sistema: qué falla más, qué se repite y en qué equipos.</p>
      </div>
      <button v-if="$adminGeneral" @click="exportarFallasExcel" :disabled="exportandoFallas || !a.total" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl shadow flex items-center gap-2 disabled:opacity-60"><i :class="['fa-solid', exportandoFallas ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i> Exportar Excel</button>
    </div>
    <!-- 2026-11-30: dos análisis separados (no es lo mismo lo planificado en taller que una falla en terreno) -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-2" data-fallas="ambito">
      <button @click="ambitoFallas = 'TERRENO'" :class="['text-left rounded-xl border-2 px-4 py-3 transition', ambitoFallas === 'TERRENO' ? 'bg-rose-600 border-rose-700 text-white shadow' : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300']">
        <span class="flex items-center justify-between"><b class="text-sm"><i class="fa-solid fa-triangle-exclamation mr-1.5"></i>Fallas en terreno</b><span :class="['text-xs font-black px-2 py-0.5 rounded-full', ambitoFallas === 'TERRENO' ? 'bg-white/20' : 'bg-rose-50 text-rose-700']">{{ conteoAmbitos.TERRENO }}</span></span>
        <span :class="['block text-[11px] mt-0.5', ambitoFallas === 'TERRENO' ? 'text-white/85' : 'text-slate-500']">Fallas reales, no planificadas (todo lo que no es del programa de reparación)</span></button>
      <button @click="ambitoFallas = 'TALLER'" :class="['text-left rounded-xl border-2 px-4 py-3 transition', ambitoFallas === 'TALLER' ? 'bg-amber-500 border-amber-600 text-white shadow' : 'bg-white border-slate-200 text-slate-700 hover:border-amber-300']">
        <span class="flex items-center justify-between"><b class="text-sm"><i class="fa-solid fa-warehouse mr-1.5"></i>Reparación en taller (programa)</b><span :class="['text-xs font-black px-2 py-0.5 rounded-full', ambitoFallas === 'TALLER' ? 'bg-white/20' : 'bg-amber-50 text-amber-700']">{{ conteoAmbitos.TALLER }}</span></span>
        <span :class="['block text-[11px] mt-0.5', ambitoFallas === 'TALLER' ? 'text-white/85' : 'text-slate-500']">Planificado: reportes del programa de reparación y de las OT de reparación (OTR)</span></button>
    </div>
    <!-- Buscador (2026-11-25) -->
    <div class="relative">
      <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400"><i class="fa-solid fa-magnifying-glass"></i></span>
      <input v-model="busquedaFallas" type="search" list="sug-fallas" placeholder="Buscar falla: ej. batería, correa cortada, fuga hidráulica, alternador, no parte…"
        class="w-full pl-10 pr-24 py-3 border-2 border-rose-200 rounded-xl bg-rose-50/40 focus:bg-white focus:border-rose-400 outline-none text-sm font-semibold">
      <button v-if="busquedaFallas" @click="busquedaFallas = ''" class="absolute inset-y-0 right-0 pr-3.5 text-slate-400 hover:text-slate-700 font-bold"><i class="fa-solid fa-xmark"></i> Limpiar</button>
      <datalist id="sug-fallas"><option v-for="t in sugerenciasBusqueda" :key="t" :value="t"></option></datalist>
    </div>
    <div class="flex flex-wrap items-end gap-2">
      <div><label class="block text-[10px] font-bold text-slate-500">Período</label>
        <select v-model="filtroFallas.periodo" class="p-2 border rounded-lg font-bold">
          <option value="90">Últimos 3 meses</option><option value="180">Últimos 6 meses</option><option value="365">Último año</option><option value="ALL">Todo</option><option value="CUSTOM">Rango…</option>
        </select></div>
      <template v-if="filtroFallas.periodo === 'CUSTOM'">
        <div><label class="block text-[10px] font-bold text-slate-500">Desde</label><input v-model="filtroFallas.desde" type="date" class="p-2 border rounded-lg"></div>
        <div><label class="block text-[10px] font-bold text-slate-500">Hasta</label><input v-model="filtroFallas.hasta" type="date" class="p-2 border rounded-lg"></div>
      </template>
      <div><label class="block text-[10px] font-bold text-slate-500">Tipo de equipo</label>
        <select v-model="filtroFallas.tipo" class="p-2 border rounded-lg font-bold"><option value="ALL">Todos</option><option v-for="t in tiposEquipo" :key="t" :value="t">{{ t }}</option></select></div>
      <div><label class="block text-[10px] font-bold text-slate-500">Sistema</label>
        <select v-model="filtroFallas.categoria" class="p-2 border rounded-lg font-bold"><option value="ALL">Todos</option><option v-for="c in CATEGORIAS" :key="c.key" :value="c.key">{{ c.label }}</option></select></div>
      <div><label class="block text-[10px] font-bold text-slate-500">Pieza</label>
        <select v-model="filtroFallas.pieza" class="p-2 border rounded-lg font-bold"><option value="ALL">Todas</option><option v-for="p in PIEZAS_LISTA" :key="p.key" :value="p.key">{{ p.label }}</option></select></div>
      <div><label class="block text-[10px] font-bold text-slate-500">Motivo</label>
        <select v-model="filtroFallas.motivo" class="p-2 border rounded-lg font-bold"><option value="ALL">Todos</option><option v-for="m in MOTIVOS_LISTA" :key="m.key" :value="m.key">{{ m.label }}</option></select></div>
      <div><label class="block text-[10px] font-bold text-slate-500">AFI</label><input v-model="filtroFallas.afi" type="text" placeholder="Ej: 510" class="p-2 border rounded-lg w-24 font-mono font-bold"></div>
      <label class="flex items-center gap-1.5 pb-2 font-semibold"><input type="checkbox" v-model="filtroFallas.incluirMant"> Incluir mantenciones</label>
      <label class="flex items-center gap-1.5 pb-2 font-semibold text-indigo-800" title="Reports seguidos del mismo equipo y el mismo problema (diagnóstico un día, reparación al otro) cuentan como 1 falla"><input type="checkbox" v-model="filtroFallas.unir"> Unir reports del mismo problema
        <span class="font-normal">(≤ <input v-model.number="filtroFallas.diasUnir" type="number" min="1" max="15" class="w-10 p-0.5 border rounded text-center" :disabled="!filtroFallas.unir"> días)</span></label>
      <button @click="limpiarFiltroFallas" class="text-slate-500 hover:text-slate-800 underline pb-2">Limpiar</button>
    </div>
  </div>

  <!-- Resultados del buscador -->
  <div v-if="resultadosBusqueda" class="bg-white rounded-2xl border-2 border-rose-200 shadow-sm overflow-hidden">
    <div class="px-4 py-3 border-b bg-rose-50 flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-extrabold text-rose-900"><i class="fa-solid fa-magnifying-glass mr-1"></i> "{{ busquedaAplicada }}": {{ resultadosBusqueda.total }} falla(s) en {{ resultadosBusqueda.equipos.length }} equipo(s)</h3>
      <span class="text-[10px] text-rose-800">Período y filtros de arriba aplicados{{ filtroFallas.incluirMant ? '' : ' · sin mantenciones (marca "Incluir mantenciones" para verlas)' }}. Todo el análisis de abajo también queda filtrado.</span>
    </div>
    <div v-if="!resultadosBusqueda.equipos.length" class="p-6 text-center text-slate-400">No se encontraron fallas con ese texto. Prueba con otra palabra, amplía el período o incluye mantenciones.</div>
    <div v-else class="max-h-[520px] overflow-y-auto divide-y">
      <div v-for="g in resultadosBusqueda.equipos" :key="g.afi">
        <div @click="busqAbierto = busqAbierto === g.afi ? '' : g.afi" :class="['px-4 py-2.5 flex flex-wrap items-center gap-3 cursor-pointer', busqAbierto === g.afi ? 'bg-amber-50' : 'hover:bg-slate-50']">
          <i :class="['fa-solid text-slate-400', busqAbierto === g.afi ? 'fa-chevron-down' : 'fa-chevron-right']"></i>
          <button @click.stop="verDetallePorAfiString(g.afi)" class="font-mono font-extrabold text-amber-700 hover:underline">AFI {{ g.afi }}</button>
          <span class="font-semibold">{{ g.tipo }}</span><span class="text-slate-400">{{ g.marca }} {{ g.modelo }}</span>
          <span class="text-[11px] text-sky-700 font-semibold"><i class="fa-solid fa-location-dot mr-0.5"></i>{{ textoUbicacion(ubicacionActual(g.afi)) }}</span>
          <span class="font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">{{ g.n }} vez/veces</span>
          <span class="text-slate-500">última: <b class="font-mono">{{ formatDateForDisplay(g.ultima) }}</b></span>
          <span class="flex-1 min-w-[200px] truncate text-slate-500" v-html="resaltar(g.regs[0].r.causaDetallada || g.regs[0].r.descripcion)"></span>
        </div>
        <div v-if="busqAbierto === g.afi" class="bg-amber-50/50 px-4 pb-3 space-y-1">
          <div class="flex justify-end"><button @click="irAlHistorial(g.afi)" class="text-blue-700 underline font-bold">Ver en Historial →</button></div>
          <div v-for="x in g.regs" :key="x.r.id" class="bg-white border rounded-lg px-2 py-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
            <span class="font-mono font-bold">{{ formatDateForDisplay(x.fecha) }}</span><horo-falla :r="x.r"></horo-falla>
            <span class="font-bold" :style="{ color: x.cat.color === '#facc15' || x.cat.color === '#eab308' ? '#a16207' : x.cat.color }">{{ x.cat.label }}</span>
            <span class="text-slate-500" v-html="resaltar(x.r.causa)"></span>
            <span class="flex-1 min-w-[200px]"><span v-html="resaltar(x.r.causaDetallada)"></span><span v-if="x.r.descripcion" class="text-slate-500"> — <span v-html="resaltar(x.r.descripcion)"></span></span>
              <span v-if="x.piezas.length" class="block text-[10px] mt-0.5"><span v-for="k in x.piezas" :key="k" class="mr-1 px-1.5 rounded bg-slate-200 text-slate-700 font-bold">{{ piezaPorKey(k)?.label }}</span></span></span>
            <span v-if="x.min" class="text-sky-700 font-semibold">{{ fmtMin(x.min) }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- KPI -->
  <!-- 2026-11-30: reports unidos -->
  <div v-if="filtroFallas.unir && resumenUnion.grupos" class="bg-indigo-50 border border-indigo-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-indigo-900">
    <i class="fa-solid fa-link"></i><span><b>{{ resumenUnion.reports }}</b> reports de días seguidos se unieron en <b>{{ resumenUnion.grupos }}</b> falla(s) (mismo equipo y mismo problema, ≤ {{ filtroFallas.diasUnir }} días): se cuentan <b>{{ resumenUnion.ahorro }}</b> fallas menos.</span>
    <button @click="irSeccion('unidos')" class="ml-auto px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold">Revisar cuáles</button>
  </div>
  <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
    <div class="rounded-xl border p-3 bg-white"><p class="text-[10px] font-bold text-slate-500 uppercase">Intervenciones</p><p class="text-2xl font-extrabold text-slate-800">{{ a.total }}</p><p class="text-[10px] text-slate-400">{{ filtroFallas.incluirMant ? 'incluye mantenciones' : 'sin mantenciones' }}</p></div>
    <div class="rounded-xl border p-3 bg-white"><p class="text-[10px] font-bold text-slate-500 uppercase">Equipos afectados</p><p class="text-2xl font-extrabold text-slate-800">{{ a.equiposAfectados }}</p></div>
    <div class="rounded-xl border p-3 bg-rose-50 border-rose-200 text-rose-900"><p class="text-[10px] font-bold uppercase">Sistema que más falla</p><p class="text-base font-extrabold truncate">{{ sistemaTop ? sistemaTop.label : '-' }}</p><p class="text-[10px]">{{ sistemaTop ? sistemaTop.pct + '% · ' + sistemaTop.n + ' veces' : '' }}</p></div>
    <div class="rounded-xl border p-3 bg-amber-50 border-amber-200 text-amber-900"><p class="text-[10px] font-bold uppercase">Repetidas &lt; 30 días</p><p class="text-2xl font-extrabold">{{ a.repetidas }}</p></div>
    <div class="rounded-xl border p-3 bg-sky-50 border-sky-200 text-sky-900"><p class="text-[10px] font-bold uppercase">Horas de trabajo</p><p class="text-xl font-extrabold">{{ fmtMin(a.minTotal) }}</p><p class="text-[10px]">promedio {{ fmtMin(a.minPromedio) }} · {{ a.conHoras }} con horas</p></div>
    <div class="rounded-xl border p-3 bg-emerald-50 border-emerald-200 text-emerald-900"><p class="text-[10px] font-bold uppercase">Costo registrado</p><p class="text-xl font-extrabold">\${{ Math.round(a.costoTotal).toLocaleString('es-CL') }}</p></div>
  </div>

  <!-- Hallazgos -->
  <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-2">
    <h3 data-sec="hallazgos" class="scroll-mt-24 font-extrabold text-slate-800 uppercase"><i class="fa-solid fa-wand-magic-sparkles text-violet-500 mr-1"></i> Hallazgos</h3>
    <div class="grid md:grid-cols-2 gap-2">
      <div v-for="(h, i) in a.hallazgos" :key="i" :class="['rounded-lg border p-2.5 flex gap-2 items-start', claseNivel(h.nivel)]">
        <i :class="['fa-solid mt-0.5', h.icon || 'fa-circle-info']"></i><span v-html="htmlHallazgo(h.texto)"></span>
      </div>
    </div>
  </div>

  <!-- Recomendaciones: equipos en riesgo (2026-11-25) -->
  <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 data-sec="recomendaciones" class="scroll-mt-24 font-extrabold text-slate-800 uppercase"><i class="fa-solid fa-user-doctor text-emerald-600 mr-1"></i> Recomendaciones · equipos a vigilar
        <span class="font-normal normal-case text-slate-400">· {{ recomendaciones.length }} equipo(s)</span></h3>
      <div class="flex gap-1.5 text-[10px] font-bold">
        <span class="px-2 py-0.5 rounded bg-rose-600 text-white">{{ recomendaciones.filter(r => r.nivel === 'ALTO').length }} riesgo alto</span>
        <span class="px-2 py-0.5 rounded bg-amber-500 text-white">{{ recomendaciones.filter(r => r.nivel === 'MEDIO').length }} atención</span>
        <span class="px-2 py-0.5 rounded bg-sky-600 text-white">{{ recomendaciones.filter(r => r.nivel === 'BAJO').length }} vigilar</span>
      </div>
    </div>
    <p v-if="!recomendaciones.length" class="text-slate-400 text-center py-4">Ningún equipo muestra señales de riesgo con el período y filtros actuales.</p>
    <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
      <div v-for="r in recomendaciones.slice(0, limiteRecom)" :key="r.afi" :class="['rounded-xl border-2 p-3 space-y-2', r.cls]">
        <div class="flex items-start justify-between gap-2">
          <div>
            <button @click="verDetallePorAfiString(r.afi)" class="font-mono font-extrabold text-amber-700 hover:underline text-sm">AFI {{ r.afi }}</button>
            <span class="font-semibold ml-1">{{ r.tipo }}</span>
            <p class="text-[10px] text-slate-500">{{ r.marca }} {{ r.modelo }}<template v-if="r.estado"> · {{ textoEstado(r.estado) }}</template> · {{ r.n }} falla(s) · última {{ formatDateForDisplay(r.ultima) }}</p>
          </div>
          <span :class="['px-2 py-0.5 rounded-full text-[10px] font-extrabold whitespace-nowrap', r.badge]"><i :class="['fa-solid mr-0.5', r.icon]"></i>{{ r.label }}</span>
        </div>
        <div>
          <p class="text-[10px] font-bold uppercase text-slate-500">Por qué</p>
          <ul class="list-disc pl-4 space-y-0.5"><li v-for="(t, i) in r.razones" :key="i" v-html="t"></li></ul>
        </div>
        <div v-if="r.acciones.length">
          <p class="text-[10px] font-bold uppercase text-emerald-700">Qué hacer</p>
          <ul class="space-y-0.5"><li v-for="(t, i) in r.acciones" :key="i" class="flex gap-1.5"><i class="fa-solid fa-wrench text-emerald-600 mt-0.5"></i><span>{{ t }}</span></li></ul>
        </div>
        <div v-if="P.proximaDe(r.afi)" :class="['rounded-lg border px-2 py-1 text-[10px] flex items-center gap-1.5', P.NIVEL_PROX[P.proximaDe(r.afi).nivel].cls]">
          <i class="fa-solid fa-hourglass-half"></i><b>Próxima falla estimada:</b>
          <span v-if="P.proximaDe(r.afi).nivel === 'VENCIDA'" class="text-rose-700 font-bold">ya debería haber fallado ({{ P.proximaDe(r.afi).dias }} de {{ P.proximaDe(r.afi).mtbf }} días)</span>
          <span v-else>en ~{{ P.proximaDe(r.afi).diasRest }} días ({{ formatDateForDisplay(P.proximaDe(r.afi).fechaEst) }})</span>
        </div>
        <!-- 2026-12-02: acciones directas -->
        <div class="grid grid-cols-3 gap-1.5 pt-1">
          <button @click="P.verEquipo(r.afi)" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-[10px]"><i class="fa-solid fa-id-card mr-1"></i>Ver equipo</button>
          <button @click="P.crearOTPredictiva(r.afi)" class="px-2 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-[10px]"><i class="fa-solid fa-file-signature mr-1"></i>Crear OT predictiva</button>
          <button @click="P.abrirPredictivo(r.afi)" :class="P.predPendienteDe(r.afi) ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-600 hover:bg-emerald-700 text-white'" class="px-2 py-1.5 rounded-lg font-bold text-[10px]"><i class="fa-solid fa-mobile-screen mr-1"></i>{{ P.predPendienteDe(r.afi) ? 'Enviada a la app ✓' : 'Enviar a la app' }}</button>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button v-if="r.piezasCambio.some(p => tieneConocimiento(p.key))" @click="recomAbierta = recomAbierta === r.afi ? '' : r.afi" class="px-2 py-1 rounded-lg border bg-white font-bold text-[10px]"><i class="fa-solid fa-lightbulb text-amber-500"></i> {{ recomAbierta === r.afi ? 'Ocultar' : 'Ver' }} causas probables</button>
          <button @click="irAlHistorial(r.afi)" class="px-2 py-1 rounded-lg border bg-white font-bold text-[10px] text-blue-700">Ver en Historial →</button>
        </div>
        <div v-if="recomAbierta === r.afi" class="space-y-2">
          <causas-probables v-for="p in r.piezasCambio.filter(p => tieneConocimiento(p.key))" :key="p.key" :pieza="p.key" :motivo="p.motivo" :max="2"></causas-probables>
        </div>
      </div>
    </div>
    <div v-if="recomendaciones.length > limiteRecom" class="text-center"><button @click="limiteRecom += 12" class="text-blue-700 font-bold underline">Ver más ({{ recomendaciones.length - limiteRecom }})</button></div>
    <p class="text-[10px] text-slate-400">Se calcula con el período y filtros de arriba: piezas que fallan 3 o más veces, fallas del mismo sistema en menos de 30 días, fallas de los últimos 90 días y si van en aumento, equipos que ya llevan casi su promedio de días entre fallas, veces que quedó fuera de servicio, mantención vencida y equipos con 12 o más fallas. Es una ayuda para priorizar: confírmalo con el técnico.</p>
  </div>

  <!-- 2026-12-02: PRÓXIMA FALLA ESTIMADA -->
  <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 data-sec="proxima" class="scroll-mt-24 font-extrabold text-slate-800 uppercase"><i class="fa-solid fa-hourglass-half text-rose-500 mr-1"></i> Próxima falla estimada
        <span class="font-normal normal-case text-slate-400">· según su tiempo medio entre fallas</span></h3>
      <div class="flex items-center gap-1.5 text-[10px] font-bold">
        <span class="px-2 py-0.5 rounded bg-rose-600 text-white">{{ P.proximaFalla.value.filter(x => x.nivel === 'VENCIDA').length }} ya deberían haber fallado</span>
        <span class="px-2 py-0.5 rounded bg-amber-500 text-white">{{ P.proximaFalla.value.filter(x => x.nivel === 'PRONTO').length }} próximas</span>
        <button @click="P.verTodasProx.value = !P.verTodasProx.value" class="px-2 py-0.5 rounded border bg-white text-slate-600">{{ P.verTodasProx.value ? 'Solo en riesgo' : 'Ver todos (' + P.proximaFalla.value.length + ')' }}</button>
      </div>
    </div>
    <p v-if="!P.proximaVisible.value.length" class="text-slate-400 text-center py-3">Ningún equipo está cerca de su próxima falla estimada (se necesitan 3 o más fallas para estimar).</p>
    <div class="overflow-x-auto" v-else>
      <table class="w-full text-xs min-w-[900px]">
        <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2">AFI</th><th class="p-2 text-left">Equipo</th><th class="p-2">Falla cada</th><th class="p-2">Desde la última</th><th class="p-2 w-40">Ciclo</th><th class="p-2">Próxima estimada</th><th class="p-2 text-left">Qué le suele fallar</th><th class="p-2"></th></tr></thead>
        <tbody>
          <tr v-for="x in P.proximaVisible.value.slice(0, 40)" :key="x.afi" :class="['border-t', x.nivel === 'VENCIDA' ? 'bg-rose-50' : x.nivel === 'PRONTO' ? 'bg-amber-50' : '']">
            <td class="p-2 text-center"><button @click="P.verEquipo(x.afi)" class="font-mono font-extrabold text-amber-700 hover:underline">{{ x.afi }}</button></td>
            <td class="p-2"><b>{{ x.tipo }}</b> <span class="text-slate-500">{{ x.marca }} {{ x.modelo }}</span><div class="text-[10px] text-slate-400">{{ x.ubicacion }}</div></td>
            <td class="p-2 text-center">{{ x.mtbf }} días<div v-if="x.mtbfH" class="text-[10px] text-slate-500">{{ x.mtbfH.toLocaleString('es-CL') }} {{ x.uH }}</div></td>
            <td class="p-2 text-center">{{ x.dias }} días<div v-if="x.hDesde != null" class="text-[10px] text-slate-500">{{ x.hDesde.toLocaleString('es-CL') }} {{ x.uH }}</div></td>
            <td class="p-2"><div class="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div :class="P.NIVEL_PROX[x.nivel].barra" class="h-full" :style="{ width: Math.min(100, x.pct * 100) + '%' }"></div></div><div class="text-center text-[10px] mt-0.5"><b>{{ Math.round(x.pct * 100) }}%</b></div></td>
            <td class="p-2 text-center"><span v-if="x.nivel === 'VENCIDA'" class="px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold text-[10px]">Ya debería haber fallado</span><template v-else>{{ formatDateForDisplay(x.fechaEst) }}<div class="text-[10px] text-slate-500">en ~{{ x.diasRest }} días<template v-if="x.hRest != null"> · {{ x.hRest.toLocaleString('es-CL') }} {{ x.uH }}</template></div></template></td>
            <td class="p-2">{{ x.catTop ? x.catTop.label : '' }}<div v-if="x.piezaTop" class="text-[10px] text-slate-500">{{ x.piezaTop.label }} ({{ x.piezaTop.n }})</div></td>
            <td class="p-2 text-center whitespace-nowrap">
              <button @click="P.abrirPredictivo(x.afi)" :title="P.predPendienteDe(x.afi) ? 'Ya tiene una inspección predictiva pendiente en la app' : 'Enviar inspección predictiva a la app'" :class="P.predPendienteDe(x.afi) ? 'text-emerald-600' : 'text-emerald-700 hover:text-emerald-900'" class="px-1"><i class="fa-solid" :class="P.predPendienteDe(x.afi) ? 'fa-circle-check' : 'fa-mobile-screen'"></i></button>
              <button @click="P.crearOTPredictiva(x.afi)" title="Crear OT predictiva" class="px-1 text-indigo-700 hover:text-indigo-900"><i class="fa-solid fa-file-signature"></i></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="text-[10px] text-slate-400">Falla cada = días promedio entre fallas del equipo (y horas si las fallas tienen horómetro). Ciclo = lo que lleva desde la última falla ÷ su promedio (manda lo mayor entre días y horas): 75% o más = próxima, 100% o más = ya debería haber fallado. Es una estimación con el historial: úsala para programar la revisión antes.</p>
  </div>

  <!-- 2026-12-02: modal INSPECCIÓN PREDICTIVA (se envía a la app del técnico) -->
  <div v-if="P.predForm.value" class="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" @click.self="P.predForm.value = null">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
      <div class="px-5 py-3 bg-emerald-700 text-white rounded-t-2xl flex items-center gap-2"><i class="fa-solid fa-mobile-screen"></i><b>Inspección predictiva · AFI {{ P.predForm.value.afi }}</b><span class="text-emerald-100 text-xs">{{ P.predForm.value.tipo }} {{ P.predForm.value.marca }} {{ P.predForm.value.modelo }}</span><button @click="P.predForm.value = null" class="ml-auto"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="p-5 space-y-3 overflow-y-auto text-xs">
        <p class="text-slate-500">Puntos armados con lo que más le falla a este equipo. Puedes cambiarlos, quitar o agregar. Al enviar, le aparece al técnico en la <b>ficha del equipo</b> (app de técnicos) como <b>check list</b>: marca cada punto con ticket y firma una vez. Queda <b>un solo report</b> en el Historial (solo revisión: no abre fallas ni reparaciones).</p>
        <div v-if="P.predPendienteDe(P.predForm.value.afi)" class="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-2"><i class="fa-solid fa-circle-info mr-1"></i>Este equipo ya tiene una inspección predictiva pendiente en la app. Si envías otra, el técnico verá las dos.</div>
        <div v-for="(p, i) in P.predForm.value.puntos" :key="i" class="flex gap-2 items-start">
          <span class="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-black flex items-center justify-center shrink-0 mt-1">{{ i + 1 }}</span>
          <div class="flex-1 space-y-1"><input v-model="p.texto" class="w-full border border-slate-300 rounded-lg px-2 py-1.5 font-semibold" placeholder="Qué revisar"><input v-model="p.detalle" class="w-full border border-slate-200 rounded-lg px-2 py-1 text-[11px] text-slate-500" placeholder="Detalle / por qué (opcional)"></div>
          <button @click="P.quitarPunto(i)" class="text-rose-600 px-1 mt-1.5"><i class="fa-solid fa-trash"></i></button>
        </div>
        <button @click="P.agregarPunto" class="text-emerald-700 font-bold"><i class="fa-solid fa-plus mr-1"></i>Agregar punto</button>
        <label class="block"><span class="font-bold text-slate-600">Nota para el técnico</span><textarea v-model="P.predForm.value.nota" rows="2" class="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5"></textarea></label>
      </div>
      <div class="px-5 py-3 border-t flex gap-2">
        <button @click="P.crearOTPredictiva(P.predForm.value.afi); P.predForm.value = null" class="px-3 py-2 rounded-lg border font-bold text-indigo-700 text-xs"><i class="fa-solid fa-file-signature mr-1"></i>Mejor crear OT</button>
        <button @click="P.predForm.value = null" class="ml-auto px-3 py-2 rounded-lg font-bold text-slate-600 text-xs">Cancelar</button>
        <button @click="P.enviarPredictivo" :disabled="P.enviandoPred.value" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-50"><i class="fa-solid mr-1" :class="P.enviandoPred.value ? 'fa-spinner fa-spin' : 'fa-paper-plane'"></i>Enviar a la app</button>
      </div>
    </div>
  </div>

  <!-- 2026-12-31: CADA CUÁNTAS HORAS SE REPITE CADA PROBLEMA (core/horas-falla.js) -->
  <div class="bg-white rounded-2xl border shadow-sm p-4" data-fallas="ciclos">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
      <h3 data-sec="horas" class="scroll-mt-24 font-extrabold text-slate-800 uppercase"><i class="fa-solid fa-gauge-high text-indigo-600 mr-1"></i> Cada cuántas horas falla
        <span class="font-normal normal-case text-slate-400">· el mismo problema en el mismo equipo · clic en la fila para ver el horómetro de cada falla</span></h3>
      <div class="flex flex-wrap gap-1 text-[11px]">
        <button v-for="(t, k) in AGRUPAR_POR" :key="k" @click="agruparCiclos = k" :class="['px-2.5 py-1 rounded-lg border font-bold', agruparCiclos === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600']">{{ t }}</button>
        <button @click="verTodosCiclos = !verTodosCiclos" class="px-2.5 py-1 rounded-lg border bg-white text-slate-600 font-bold">{{ verTodosCiclos ? 'Solo con 2 o más intervalos' : 'Ver todos (' + filasCiclos.length + ')' }}</button>
      </div>
    </div>
    <p v-if="!filasCiclosVisibles.length" class="text-slate-400 text-center py-3">Ningún problema tiene todavía 2 o más intervalos medidos (se necesitan 3 fallas iguales con horómetro distinto).</p>
    <ciclos-falla v-else :filas="filasCiclosVisibles.slice(0, limiteCiclos)" con-afi :titulo="AGRUPAR_POR[agruparCiclos]"></ciclos-falla>
    <button v-if="filasCiclosVisibles.length > limiteCiclos" @click="limiteCiclos += 30" class="mt-2 text-blue-700 underline font-bold">Ver más ({{ filasCiclosVisibles.length - limiteCiclos }})</button>
    <p class="text-[10px] text-slate-400 mt-2"><b>~</b> = horómetro estimado con las lecturas anterior y siguiente del equipo · <b>(?)</b> = lectura que no calza con las demás y no se usa. Vehículos en km.</p>
  </div>

  <!-- Gráficos -->
  <div class="grid lg:grid-cols-2 gap-4">
    <div class="bg-white rounded-2xl border shadow-sm p-4">
      <h3 data-sec="sistema" class="scroll-mt-24 font-extrabold text-slate-800 uppercase mb-2"><i class="fa-solid fa-chart-bar text-rose-500 mr-1"></i> Fallas por sistema</h3>
      <div class="h-72 relative"><canvas ref="cvCategorias"></canvas></div>
    </div>
    <div class="bg-white rounded-2xl border shadow-sm p-4">
      <h3 data-sec="evolucion" class="scroll-mt-24 font-extrabold text-slate-800 uppercase mb-2"><i class="fa-solid fa-chart-line text-blue-500 mr-1"></i> Evolución mensual (5 sistemas principales)</h3>
      <div class="h-72 relative"><canvas ref="cvMeses"></canvas></div>
    </div>
  </div>

  <!-- Piezas y motivos -->
  <div class="grid lg:grid-cols-3 gap-4">
    <div class="bg-white rounded-2xl border shadow-sm overflow-hidden lg:col-span-2">
      <h3 data-sec="piezas" class="scroll-mt-24 font-extrabold text-slate-800 uppercase px-4 py-3 border-b"><i class="fa-solid fa-gear text-slate-600 mr-1"></i> Piezas que más fallan y por qué <span class="font-normal normal-case text-slate-400">· {{ a.conPieza }} de {{ a.total }} registros indican la pieza · clic para filtrar</span></h3>
      <div class="max-h-96 overflow-y-auto">
        <table class="w-full text-left">
          <thead class="bg-slate-50 text-slate-500 sticky top-0"><tr><th class="p-2">Pieza</th><th class="p-2 text-center">Veces</th><th class="p-2">Por qué falló</th><th class="p-2">Equipos</th><th class="p-2 w-20"></th></tr></thead>
          <tbody>
            <template v-for="p in a.piezas" :key="p.key">
            <tr @click="filtroFallas.pieza = p.key" class="border-t hover:bg-slate-50 cursor-pointer align-top">
              <td class="p-2"><b>{{ p.label }}</b><span class="block text-[10px]" :style="{ color: p.cat.color === '#facc15' || p.cat.color === '#eab308' ? '#a16207' : p.cat.color }">{{ p.cat.label }}</span></td>
              <td class="p-2 text-center"><span class="font-extrabold px-2 py-0.5 rounded-full bg-slate-200">{{ p.n }}</span></td>
              <td class="p-2"><span v-for="m in p.motivos" :key="m.key" :class="['inline-block mr-1 mb-0.5 text-[10px] px-1.5 rounded', m.key === 'SIN_MOTIVO' ? 'bg-slate-100 text-slate-400' : 'bg-rose-50 text-rose-700 font-semibold']">{{ m.label }} · {{ m.n }}</span></td>
              <td class="p-2"><button v-for="x in p.equipos.slice(0, 6)" :key="x" @click.stop="verDetallePorAfiString(x)" class="mr-1 font-mono font-bold text-amber-700 hover:underline">{{ x }}</button><span v-if="p.equipos.length > 6" class="text-slate-400">+{{ p.equipos.length - 6 }}</span></td>
              <td class="p-2 text-right"><button v-if="tieneConocimiento(p.key)" @click.stop="piezaAbierta = piezaAbierta === p.key ? null : p.key" :class="['px-2 py-0.5 rounded-lg border font-bold text-[10px] whitespace-nowrap', piezaAbierta === p.key ? 'bg-sky-600 text-white border-sky-600' : 'border-sky-300 text-sky-700 hover:bg-sky-50']"><i class="fa-solid fa-lightbulb"></i> Causas</button></td>
            </tr>
            <tr v-if="piezaAbierta === p.key"><td colspan="5" class="px-2 pb-2"><causas-probables :pieza="p.key" :motivo="p.motivoTop ? p.motivoTop.key : ''" :max="1"></causas-probables></td></tr>
            </template>
            <tr v-if="!a.piezas.length"><td colspan="5" class="p-6 text-center text-slate-400">No se detectan piezas en la causa detallada / descripción.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <div class="bg-white rounded-2xl border shadow-sm p-4">
      <h3 data-sec="motivos" class="scroll-mt-24 font-extrabold text-slate-800 uppercase mb-3"><i class="fa-solid fa-circle-question text-rose-500 mr-1"></i> Motivos de falla</h3>
      <div v-for="m in a.motivos" :key="m.key" @click="filtroFallas.motivo = m.key" class="mb-2 cursor-pointer" title="Filtrar por este motivo">
        <div class="flex justify-between font-semibold"><span :class="m.key === 'SIN_MOTIVO' ? 'text-slate-400' : ''">{{ m.label }}</span><span>{{ m.n }} · {{ m.pct }}%</span></div>
        <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div :class="['h-full rounded-full', m.key === 'SIN_MOTIVO' ? 'bg-slate-300' : 'bg-rose-500']" :style="{ width: m.pct + '%' }"></div></div>
      </div>
    </div>
  </div>

  <div class="grid lg:grid-cols-3 gap-4">
    <!-- Problemas repetidos -->
    <div class="bg-white rounded-2xl border shadow-sm overflow-hidden lg:col-span-2">
      <h3 data-sec="problemas" class="scroll-mt-24 font-extrabold text-slate-800 uppercase px-4 py-3 border-b"><i class="fa-solid fa-repeat text-amber-500 mr-1"></i> Problemas que más se repiten</h3>
      <div class="max-h-80 overflow-y-auto">
        <table class="w-full text-left">
          <thead class="bg-slate-50 text-slate-500 sticky top-0"><tr><th class="p-2">Problema (causa detallada)</th><th class="p-2 text-center">Veces</th><th class="p-2">Equipos</th></tr></thead>
          <tbody>
            <tr v-for="p in a.problemas" :key="p.problema" class="border-t">
              <td class="p-2 font-semibold capitalize">{{ p.problema.toLowerCase() }}</td>
              <td class="p-2 text-center"><span class="font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{{ p.n }}</span></td>
              <td class="p-2"><button v-for="x in p.equipos.slice(0, 8)" :key="x" @click="verDetallePorAfiString(x)" class="mr-1 mb-0.5 font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 hover:underline">{{ x }}</button><span v-if="p.equipos.length > 8" class="text-slate-400">+{{ p.equipos.length - 8 }}</span></td>
            </tr>
            <tr v-if="!a.problemas.length"><td colspan="3" class="p-6 text-center text-slate-400">No hay problemas repetidos con este filtro.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <!-- Palabras más usadas -->
    <div class="bg-white rounded-2xl border shadow-sm p-4">
      <h3 data-sec="alertas" class="scroll-mt-24 font-extrabold text-slate-800 uppercase mb-1"><i class="fa-solid fa-triangle-exclamation text-rose-500 mr-1"></i> Señales de alerta</h3>
      <p class="text-[10px] text-slate-400 mb-2">Palabras de peligro encontradas en las fallas (no cuenta inspecciones ni revisiones).</p>
      <div class="flex flex-wrap gap-1.5">
        <span v-for="([w, n], i) in a.palabras" :key="w" :style="{ fontSize: (10 + Math.round(8 * n / (a.palabras[0]?.[1] || 1))) + 'px' }" class="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-semibold" :title="n + ' veces'">{{ w }} <b>{{ n }}</b></span>
        <span v-if="!a.palabras.length" class="text-slate-400">Sin datos.</span>
      </div>
    </div>
  </div>

  <!-- Por tipo de equipo -->
  <div class="bg-white rounded-2xl border shadow-sm overflow-hidden">
    <h3 data-sec="tipos" class="scroll-mt-24 font-extrabold text-slate-800 uppercase px-4 py-3 border-b"><i class="fa-solid fa-layer-group text-indigo-500 mr-1"></i> Por tipo de equipo</h3>
    <div class="overflow-x-auto">
      <table class="w-full text-left">
        <thead class="bg-slate-50 text-slate-500"><tr><th class="p-2">Tipo</th><th class="p-2 text-center">Intervenciones</th><th class="p-2 text-center">Equipos</th><th class="p-2 text-center">Por equipo</th><th class="p-2">Lo que más falla</th></tr></thead>
        <tbody>
          <tr v-for="t in a.tipos" :key="t.tipo" class="border-t hover:bg-slate-50 cursor-pointer" @click="filtroFallas.tipo = t.tipo" title="Filtrar por este tipo">
            <td class="p-2 font-bold">{{ t.tipo }}</td><td class="p-2 text-center">{{ t.n }}</td><td class="p-2 text-center">{{ t.equipos }}</td>
            <td class="p-2 text-center font-extrabold">{{ t.porEquipo }}</td>
            <td class="p-2"><span class="inline-block w-2.5 h-2.5 rounded-full mr-1" :style="{ background: t.catTop.color }"></span>{{ t.catTop.label }} <span class="text-slate-400">({{ t.catTopPct }}%)</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- 2026-11-30: REPORTS UNIDOS (para revisar que de verdad sean la misma falla) -->
  <div v-if="filtroFallas.unir" class="bg-white rounded-2xl border shadow-sm overflow-hidden">
    <h3 data-sec="unidos" class="scroll-mt-24 font-extrabold text-slate-800 uppercase px-4 py-3 border-b"><i class="fa-solid fa-link text-indigo-500 mr-1"></i> Reports unidos como una sola falla <span class="font-normal normal-case text-slate-400">· {{ resumenUnion.grupos }} grupo(s) · clic para ver el detalle</span></h3>
    <p v-if="!resumenUnion.grupos" class="p-4 text-slate-400 italic">No hay reports seguidos del mismo problema en este período.</p>
    <div v-else class="max-h-[460px] overflow-y-auto divide-y">
      <div v-for="(g, gi) in eventosFallas.grupos" :key="gi">
        <div @click="grupoAbierto = grupoAbierto === gi ? null : gi" :class="['px-4 py-2 flex flex-wrap items-center gap-3 cursor-pointer', grupoAbierto === gi ? 'bg-indigo-50' : 'hover:bg-slate-50']">
          <i :class="['fa-solid text-slate-400', grupoAbierto === gi ? 'fa-chevron-down' : 'fa-chevron-right']"></i>
          <button @click.stop="verDetallePorAfiString(g.afi)" class="font-mono font-extrabold text-amber-700 hover:underline">AFI {{ g.afi }}</button>
          <span class="font-mono text-slate-500">{{ g.regs.map(x => formatDateForDisplay(x.fecha)).join(' → ') }}</span>
          <span class="font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">{{ g.regs.length }} reports = 1 falla</span>
          <span class="flex-1 min-w-[200px] truncate text-slate-700">{{ g.unido.causaDetallada }}</span>
          <span class="text-[10px] text-indigo-700">{{ [...new Set(g.razones)].join(' · ') }}</span>
        </div>
        <div v-if="grupoAbierto === gi" class="bg-indigo-50/40 px-4 py-2 space-y-1.5">
          <div v-for="x in g.regs" :key="x.id" class="bg-white border border-indigo-100 rounded-lg px-3 py-2 flex flex-wrap gap-x-3">
            <span class="font-mono text-slate-500 w-20 shrink-0">{{ formatDateForDisplay(x.fecha) }}</span><horo-falla :r="x"></horo-falla>
            <span class="flex-1 min-w-[240px]"><b>{{ x.causa }}</b><span v-if="x.causaDetallada"> · {{ x.causaDetallada }}</span>
              <span v-if="x.descripcion" class="block text-slate-500 whitespace-pre-line">{{ x.descripcion }}</span></span>
            <a v-if="x.linkDrive" @click.stop.prevent="abrirDocumento(x.linkDrive)" :href="x.linkDrive" target="_blank" rel="noopener" class="shrink-0 self-start px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold border border-rose-200"><i class="fa-solid fa-file-pdf mr-1"></i>Ver report</a>
          </div>
          <p class="text-[10px] text-slate-500">Si NO son la misma falla, baja los días o apaga "Unir reports del mismo problema" arriba. (Próximamente: separar a mano.)</p>
        </div>
      </div>
    </div>
  </div>

  <!-- 2026-11-30: UBICACIONES · qué lugares dañan más a los equipos -->
  <div class="bg-white rounded-2xl border shadow-sm overflow-hidden" data-fallas="ubicaciones">
    <div class="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2">
      <h3 data-sec="ubicaciones" class="scroll-mt-24 font-extrabold text-slate-800 uppercase"><i class="fa-solid fa-location-dot text-sky-600 mr-1"></i> Fallas por ubicación · lugares más agresivos para los equipos</h3>
      <span class="text-slate-500">Promedio: <b>{{ String(statsUbicaciones.promedio).replace('.', ',') }}</b> fallas por equipo-mes</span>
    </div>
    <div v-if="statsUbicaciones.recs.length" class="p-3 space-y-1.5 bg-amber-50/60 border-b">
      <p class="font-extrabold text-amber-900"><i class="fa-solid fa-lightbulb mr-1"></i>Para decidir</p>
      <p v-for="r in statsUbicaciones.recs" :key="r.lugar" class="text-slate-800"><i class="fa-solid fa-caret-right text-amber-600 mr-1"></i>{{ r.texto }}</p>
    </div>
    <div class="max-h-[460px] overflow-y-auto">
      <table class="w-full text-left">
        <thead class="bg-slate-50 text-slate-500 sticky top-0 z-10"><tr>
          <th class="p-2">Ubicación</th><th class="p-2 text-center">Nivel</th><th class="p-2 text-center">Fallas</th><th class="p-2 text-center">Equipos</th>
          <th class="p-2 text-center" title="Suma de los meses que cada equipo estuvo en ese lugar (según los traslados)">Equipo-meses</th>
          <th class="p-2 text-center" title="Fallas divididas por equipo-meses: compara lugares con distinta cantidad de equipos">Fallas / equipo-mes</th>
          <th class="p-2 text-center" title="Fallas por polvo, barro, suciedad, contaminación o sobrecalentamiento, y de refrigeración, filtros o combustible">% suciedad / temperatura</th>
          <th class="p-2">Lo que más falla</th><th class="p-2">Motivo principal</th></tr></thead>
        <tbody>
          <template v-for="f in statsUbicaciones.filas" :key="f.lugar">
          <tr @click="ubicAbierta = ubicAbierta === f.lugar ? '' : f.lugar" :class="['border-t cursor-pointer', ubicAbierta === f.lugar ? 'bg-sky-50' : 'hover:bg-slate-50']" :data-ubic="f.lugar">
            <td class="p-2"><i :class="['fa-solid mr-1.5 text-slate-400', ubicAbierta === f.lugar ? 'fa-chevron-down' : 'fa-chevron-right']"></i><b class="text-slate-800">{{ f.lugar }}</b><span v-if="f.empresa && f.empresa !== f.lugar" class="block text-[10px] text-slate-500">{{ f.empresa }}</span></td>
            <td class="p-2 text-center"><span :class="['text-[10px] font-black px-2 py-0.5 rounded-full whitespace-nowrap', NIVEL_UBIC[f.nivel].c]">{{ NIVEL_UBIC[f.nivel].t }}</span></td>
            <td class="p-2 text-center font-extrabold">{{ f.n }}</td>
            <td class="p-2 text-center">{{ f.equipos }}</td>
            <td class="p-2 text-center font-mono">{{ f.eqMeses ? String(f.eqMeses).replace('.', ',') : '—' }}</td>
            <td class="p-2 text-center font-mono font-bold">{{ f.tasa != null ? String(f.tasa).replace('.', ',') : '—' }}</td>
            <td class="p-2 text-center"><div class="flex items-center gap-1.5 justify-center"><div class="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full bg-amber-500" :style="{ width: f.pctAmb + '%' }"></div></div><b>{{ f.pctAmb }}%</b></div></td>
            <td class="p-2"><template v-if="f.catTop"><span class="inline-block w-2.5 h-2.5 rounded-full mr-1" :style="{ background: f.catTop.color }"></span>{{ f.catTop.label }} <span class="text-slate-400">({{ f.catTop.n }})</span></template></td>
            <td class="p-2">{{ f.motivoTop ? f.motivoTop.label + ' (' + f.motivoTop.n + ')' : '—' }}</td>
          </tr>
          <!-- 2026-11-30: resumen de los reports de ese lugar (qué le pasó a cada equipo) -->
          <tr v-if="ubicAbierta === f.lugar" class="bg-sky-50/60"><td colspan="9" class="p-2">
            <div class="bg-white rounded-xl border border-sky-200 divide-y max-h-[420px] overflow-y-auto">
              <div v-for="x in [...f.xs].sort((a, b) => b.fecha.localeCompare(a.fecha))" :key="x.r.id" class="px-3 py-2 flex flex-wrap items-start gap-x-3 gap-y-1">
                <span class="font-mono text-slate-500 w-24 shrink-0">{{ formatDateForDisplay(x.fecha) }}<horo-falla :r="x.r" class="block text-[10px]"></horo-falla></span>
                <button @click.stop="verDetallePorAfiString(x.afi)" class="font-mono font-extrabold text-amber-700 hover:underline w-20 shrink-0 text-left">AFI {{ x.afi }}</button>
                <span class="flex-1 min-w-[260px]">
                  <b class="text-slate-800">{{ x.r.causa || 'SIN CAUSA' }}</b><span v-if="x.r.causaDetallada" class="text-slate-700"> · {{ x.r.causaDetallada }}</span>
                  <span v-if="x.r.descripcion" class="block text-slate-500 whitespace-pre-line line-clamp-3">{{ x.r.descripcion }}</span>
                  <span class="flex flex-wrap gap-1 mt-1">
                    <span class="text-[10px] px-1.5 py-0.5 rounded border" :style="{ borderColor: x.cat.color, color: '#334155' }"><span class="inline-block w-2 h-2 rounded-full mr-1" :style="{ background: x.cat.color }"></span>{{ x.cat.label }}</span>
                    <span v-if="x.motivo && x.motivo !== 'SIN_MOTIVO'" class="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">{{ motivoPorKey(x.motivo).label }}</span>
                    <span v-for="pz in x.piezas" :key="pz" class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{{ piezaPorKey(pz)?.label }}</span>
                    <span v-if="x.min" class="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800">{{ fmtMin(x.min) }}</span>
                    <span v-if="x.r._grupo" class="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold"><i class="fa-solid fa-link mr-0.5"></i>{{ x.r._grupo.length }} reports unidos</span>
                    <span v-if="x.r.numeroOT" class="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">OT {{ x.r.numeroOT }}</span>
                  </span>
                </span>
                <a v-if="x.r.linkDrive" @click.stop.prevent="abrirDocumento(x.r.linkDrive)" :href="x.r.linkDrive" target="_blank" rel="noopener" class="shrink-0 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold border border-rose-200"><i class="fa-solid fa-file-pdf mr-1"></i>Ver report</a>
              </div>
            </div>
          </td></tr>
          </template>
          <tr v-if="!statsUbicaciones.filas.length"><td colspan="9" class="p-6 text-center text-slate-400">Sin datos.</td></tr>
        </tbody>
      </table>
    </div>
    <p class="px-4 py-2 border-t text-[10px] text-slate-400">El lugar de cada falla es donde estaba el equipo ese día según los <b>traslados</b> (Movimientos); si no hay traslados, el lugar del registro o la ubicación actual. "Pocos datos" = menos de 1 equipo-mes en ese lugar. El nivel compara las fallas por equipo-mes con el promedio y pesa las de suciedad / temperatura.</p>
  </div>

  <!-- Ranking de equipos -->
  <div class="bg-white rounded-2xl border shadow-sm overflow-hidden">
    <h3 data-sec="equipos" class="scroll-mt-24 font-extrabold text-slate-800 uppercase px-4 py-3 border-b"><i class="fa-solid fa-ranking-star text-rose-500 mr-1"></i> Equipos con más fallas <span class="font-normal normal-case text-slate-400">· clic en la fila para ver sus registros</span></h3>
    <div class="max-h-[520px] overflow-y-auto">
      <table class="w-full text-left">
        <thead class="bg-slate-50 text-slate-500 sticky top-0 z-10"><tr>
          <th class="p-2">#</th><th class="p-2">AFI</th><th class="p-2">Equipo</th><th class="p-2 text-center">Fallas</th><th class="p-2">Lo que más falla</th><th class="p-2">Problema más repetido</th>
          <th class="p-2 text-center" title="Mismo sistema en menos de 30 días">Repetidas</th><th class="p-2 text-center" title="Promedio entre fallas: días y horas de uso (km en vehículos)">Cada</th><th class="p-2 text-center">Horas</th><th class="p-2">Última</th>
        </tr></thead>
        <tbody>
          <template v-for="(e, k) in a.equiposRank.slice(0, limiteRank)" :key="e.afi">
            <tr @click="verRegistrosDe(e.afi)" :class="['border-t cursor-pointer', afiDetalle === e.afi ? 'bg-amber-50' : 'hover:bg-slate-50']">
              <td class="p-2 text-slate-400">{{ k + 1 }}</td>
              <td class="p-2"><button @click.stop="verDetallePorAfiString(e.afi)" class="font-mono font-extrabold text-amber-700 hover:underline">{{ e.afi }}</button></td>
              <td class="p-2"><span class="font-semibold">{{ e.tipo }}</span> <span class="text-slate-400">{{ e.marca }} {{ e.modelo }}</span>
                <span class="block text-[10px] text-sky-700 font-semibold"><i class="fa-solid fa-location-dot mr-0.5"></i>{{ textoUbicacion(ubicacionActual(e.afi)) }}</span></td>
              <td class="p-2 text-center"><span class="font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">{{ e.n }}</span></td>
              <td class="p-2"><template v-if="e.catTop"><span class="inline-block w-2.5 h-2.5 rounded-full mr-1" :style="{ background: e.catTop.color }"></span>{{ e.catTop.label }} <span class="text-slate-400">{{ e.catTop.pct }}%</span></template></td>
              <td class="p-2 max-w-[260px] truncate capitalize" :title="e.probTop?.problema">{{ e.probTop ? e.probTop.problema.toLowerCase() + (e.probTop.n > 1 ? ' (' + e.probTop.n + ')' : '') : '-' }}</td>
              <td class="p-2 text-center"><span v-if="e.repetidas" class="font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">{{ e.repetidas }}</span><span v-else class="text-slate-300">0</span></td>
              <td class="p-2 text-center">{{ e.mtbf !== null ? e.mtbf + ' d' : '-' }}<span v-if="ciclosDeAfi(e.afi)?.general.cada" class="block text-[10px] text-indigo-700 font-bold" title="Promedio de uso entre una falla y la siguiente">{{ Math.round(ciclosDeAfi(e.afi).general.cada).toLocaleString('es-CL') }} {{ ciclosDeAfi(e.afi).unidad }}</span></td>
              <td class="p-2 text-center">{{ e.min ? fmtMin(e.min) : '-' }}</td>
              <td class="p-2 font-mono">{{ formatDateForDisplay(e.ultima) }}</td>
            </tr>
            <tr v-if="afiDetalle === e.afi">
              <td colspan="10" class="bg-amber-50/60 p-3">
                <div class="flex flex-wrap gap-2 mb-2">
                  <span v-for="c in e.cats" :key="c.key" class="px-2 py-0.5 rounded-full bg-white border font-semibold"><span class="inline-block w-2 h-2 rounded-full mr-1" :style="{ background: c.color }"></span>{{ c.label }} · {{ c.n }}</span>
                  <button @click="irAlHistorial(e.afi)" class="ml-auto text-blue-700 underline font-bold">Ver en Historial →</button>
                </div>
                <div class="space-y-1 max-h-60 overflow-y-auto">
                  <div v-for="x in registrosDeAfi(e.afi)" :key="x.r.id" class="bg-white border rounded-lg px-2 py-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span class="font-mono font-bold">{{ formatDateForDisplay(x.fecha) }}</span><horo-falla :r="x.r"></horo-falla>
                    <span class="font-bold" :style="{ color: x.cat.color === '#facc15' || x.cat.color === '#eab308' ? '#a16207' : x.cat.color }">{{ x.cat.label }}</span>
                    <span class="text-slate-500">{{ x.r.causa }}</span>
                    <span class="flex-1 min-w-[200px]">{{ x.r.causaDetallada }}<span v-if="x.r.descripcion" class="text-slate-400"> — {{ x.r.descripcion }}</span>
                      <span v-if="x.piezas.length || x.motivo !== 'SIN_MOTIVO'" class="block text-[10px] mt-0.5"><span v-for="k in x.piezas" :key="k" class="mr-1 px-1.5 rounded bg-slate-200 text-slate-700 font-bold">{{ piezaPorKey(k)?.label }}</span><span v-if="x.motivo !== 'SIN_MOTIVO'" class="px-1.5 rounded bg-rose-50 text-rose-700 font-semibold">{{ motivoPorKey(x.motivo).label }}</span></span></span>
                    <span v-if="x.min" class="text-sky-700 font-semibold">{{ fmtMin(x.min) }}</span>
                  </div>
                </div>
              </td>
            </tr>
          </template>
          <tr v-if="!a.equiposRank.length"><td colspan="10" class="p-6 text-center text-slate-400">Sin datos.</td></tr>
        </tbody>
      </table>
      <div v-if="a.equiposRank.length > limiteRank" class="p-2 text-center border-t"><button @click="limiteRank += 30" class="text-blue-700 font-bold underline">Ver más ({{ a.equiposRank.length - limiteRank }})</button></div>
    </div>
  </div>
  <p class="text-[10px] text-slate-400 text-center">La clasificación es automática por palabras clave. Mientras más clara sea la <b>causa detallada</b> (sistema + pieza), mejor el análisis.</p>
</section>
`;
