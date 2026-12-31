// Plantilla HTML del componente 'inventario' (extraída del index original)
export default /* html */ `
<section class="space-y-4">
  <inventario-pestanas></inventario-pestanas>
  <horometro-log-modal></horometro-log-modal>
  <div class="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-bold text-slate-800 flex items-center gap-2"><i class="fa-solid fa-filter text-amber-500"></i> Filtros · Inventario {{ { GENERAL: 'General', EQUIPOS: 'Equipos', ACCESORIOS: 'Accesorios' }[vistaInv] }}</h2>
        <button v-if="puedeEditar" @click="abrirModalCrearEquipo" class="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold px-3 py-1.5 rounded-lg transition shadow flex items-center gap-1.5 ml-3">
          <i class="fa-solid fa-plus-circle"></i> {{ vistaInv === 'ACCESORIOS' ? '+ Agregar Accesorio' : '+ Agregar Equipo' }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button @click="toggleFiltroCriticos" :class="['text-xs font-extrabold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow', filterInv.mostrarCriticos ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-100 text-rose-600 border border-rose-200 hover:bg-rose-50']">
          <i class="fa-solid fa-triangle-exclamation"></i> {{ filterInv.mostrarCriticos ? 'Viendo Críticos' : 'Ver Equipos Críticos / Pasados' }}
        </button>
        <label class="text-xs font-bold text-slate-700 ml-2">Orden:</label>
        <select v-model="sortInventarioOrder" class="p-1.5 border rounded text-xs font-bold bg-slate-50">
          <option value="desc">Descendente</option>
          <option value="asc">Ascendente</option>
        </select>
        <button v-if="nVehiculosInv" @click="irAVehiculos" class="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-1.5" title="Los vehículos (AFI = patente XXXX-XX) están en su propio módulo"><i class="fa-solid fa-car-side text-amber-400"></i> Vehículos ({{ nVehiculosInv }})</button>
        <button v-if="$adminGeneral" @click="verLogGlobal = true" class="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-1.5" title="Cambios del horómetro de todos los equipos (solo Admin general)"><i class="fa-solid fa-clock-rotate-left text-amber-300"></i> Historial horómetros</button>
        <button @click="abrirRegistroEliminados" class="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border flex items-center gap-1.5" title="Equipos eliminados, con su motivo"><i class="fa-solid fa-box-archive text-rose-500"></i> Equipos eliminados</button>
        <button @click="resetFiltrosInventario" class="text-xs text-slate-500 hover:text-slate-800 underline mx-2">Limpiar</button>
        <button @click="pdfDisponibles" :disabled="generandoDisp" class="bg-[#0b3d2e] hover:bg-[#0f5a40] text-white text-xs font-bold px-3 py-1.5 rounded-lg transition shadow flex items-center gap-1.5" title="Hoja comercial PDF con los equipos en estado Disponible (para enviar a clientes)"><i :class="['fa-solid', generandoDisp ? 'fa-spinner fa-spin' : 'fa-file-pdf text-lime-300']"></i> PDF disponibles</button>
        <button v-if="$adminGeneral" @click="exportarInventarioCSV" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition shadow"><i class="fa-solid fa-file-excel"></i> Exportar Excel</button>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 text-xs">
      <div><label class="block font-bold text-slate-700 mb-1">Buscar (AFI / Tipo / Marca)</label><input type="text" v-model="filterInv.search" placeholder="Ej: Generador..." class="w-full p-2 border border-slate-300 rounded-lg"></div>
      <div><label class="block font-bold text-slate-700 mb-1">Ubicación</label><input type="text" v-model="filterInv.ubicacion" placeholder="Ej: Tierras Blancas" class="w-full p-2 border border-slate-300 rounded-lg"></div>
      <div>
        <label class="block font-bold text-slate-700 mb-1">Empresa Arrendada</label>
        <select v-model="filterInv.empresa" class="w-full p-2 border border-slate-300 rounded-lg font-semibold">
          <option value="ALL">-- Todas --</option>
          <option v-for="emp in listaEmpresas" :key="emp" :value="emp">{{ emp }} ({{ conteoPorEmpresa[emp] || 0 }})</option>
          <option value="SIN">(Sin empresa) ({{ conteoPorEmpresa['SIN'] || 0 }})</option>
        </select>
      </div>
      <div>
        <label class="block font-bold text-slate-700 mb-1">Estado</label>
        <select v-model="filterInv.estado" class="w-full p-2 border border-slate-300 rounded-lg font-semibold">
          <option value="ALL">-- Todos --</option>
          <option value="Operativo">Trabajando / Operativo</option>
          <option value="Disponible">Disponible</option>
          <option value="En Traslado">En Traslado</option>
          <option value="En Mantencion">En Reparación</option>
          <option value="Fuera de Servicio">Fuera de Servicio</option>
          <option value="Venta">En Venta</option>
        </select>
      </div>
      <div>
        <label class="block font-bold text-slate-700 mb-1">GPS</label>
        <select v-model="filterInv.gps" class="w-full p-2 border border-slate-300 rounded-lg">
          <option value="ALL">-- Todos --</option>
          <option value="Instalado">Instalado</option>
          <option value="Sin GPS">Sin GPS</option>
        </select>
      </div>
    </div>
  </div>

  <!-- 2026-12-23: mini dashboard (General) y secciones con ticket "contar en General" (Equipos / Accesorios) -->
  <dashboard-inventario v-if="vistaInv === 'GENERAL'"></dashboard-inventario>
  <conteo-secciones v-else-if="vistaInv === 'EQUIPOS'" :keys="['EQ_ARR', 'EQ_PROP', 'EQ_VENTA']" v-model="seccionFiltro"></conteo-secciones>
  <conteo-secciones v-else-if="vistaInv === 'ACCESORIOS'" :keys="['ACC', 'REM']" v-model="seccionFiltro"></conteo-secciones>

  <!-- 2026-12-17: ACCESORIOS (rampla, cama baja, plumas…): pasar un equipo existente a Accesorios -->
  <div v-if="vistaInv === 'ACCESORIOS'" class="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs flex flex-wrap items-center gap-2">
    <i class="fa-solid fa-trailer text-indigo-600"></i><b class="text-indigo-900">Accesorios:</b>
    <span class="text-indigo-800">ramplas, camas bajas, plumas de camión pluma… (se reconocen por el tipo). Enlaza cada uno al camión donde está montado: sale en la tarjeta de los dos.</span>
    <template v-if="puedeEditar"><select v-model="accAgregar" class="ml-auto p-1.5 border rounded-lg bg-white max-w-xs"><option value="">Pasar un equipo a Accesorios…</option><option v-for="c in AC.candidatosAccesorio.value" :key="c.id" :value="c.id">{{ AC.textoEq(c) }}</option></select>
      <button @click="agregarAccesorio" :disabled="!accAgregar" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-40">Agregar</button></template>
  </div>
  <!-- Avisos de mantención de accesorios (cada 6 meses) -->
  <div v-if="vistaInv === 'ACCESORIOS' && AC.avisosMantAcc.value.length" class="bg-white border border-rose-200 rounded-xl p-3 text-xs space-y-1">
    <b class="text-rose-700"><i class="fa-solid fa-bell mr-1"></i>Mantenciones de accesorios vencidas o por vencer ({{ AC.avisosMantAcc.value.length }})</b>
    <div class="flex flex-wrap gap-1.5"><button v-for="x in AC.avisosMantAcc.value" :key="x.e.id" @click="abrirPerfilEquipo(x.e)" :class="['px-2 py-1 rounded-lg border font-bold', x.m.estado === 'VENCIDA' ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-amber-50 border-amber-300 text-amber-800']"><span class="font-mono">{{ x.e.afi }}</span> · {{ x.e.tipo }} · {{ x.m.dias < 0 ? 'vencida hace ' + (-x.m.dias) + ' d' : 'faltan ' + x.m.dias + ' d' }}</button></div>
  </div>

  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    <div v-for="e in filteredEquipos" :key="e.id" class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between">
      <div>
        <div class="relative h-44 bg-slate-900 group overflow-hidden">
          <!-- 2026-12-23: la foto se ve COMPLETA (sin recortar) sobre un fondo difuminado de la misma foto -->
          <img v-if="e.foto" :src="e.foto" aria-hidden="true" class="absolute inset-0 w-full h-full object-cover blur-xl scale-125 opacity-60">
          <img :src="e.foto || placeholderImg(e.afi)" :class="['relative w-full h-full', e.foto ? 'object-contain' : 'object-cover']" loading="lazy">
          <!-- 2026-12-23: clic en el estado para cambiarlo al tiro -->
          <label v-if="puedeEditar" :class="['absolute top-2 right-2 px-2.5 py-1 rounded-md text-[10px] font-bold shadow-md cursor-pointer hover:ring-2 hover:ring-white', getBadgeClass(e.disponibilidad)]" title="Clic para cambiar el estado">{{ getEstadoText(e.disponibilidad) }}<i class="fa-solid fa-caret-down ml-1"></i>
            <select :value="e.disponibilidad" @change="AC.cambiarEstado(e, $event.target.value, $event.target)" class="absolute inset-0 w-full h-full opacity-0 cursor-pointer"><option value="Operativo">Trabajando / Operativo</option><option value="Disponible">Disponible</option><option value="En Traslado">En Traslado</option><option value="En Mantencion">En Reparación</option><option value="Fuera de Servicio">Fuera de Servicio</option><option value="Venta">En Venta</option></select></label>
          <span v-else :class="['absolute top-2 right-2 px-2.5 py-1 rounded-md text-[10px] font-bold shadow-md', getBadgeClass(e.disponibilidad)]">{{ getEstadoText(e.disponibilidad) }}</span>
          <label v-if="puedeEditar" class="absolute bottom-2 right-2 bg-slate-900/80 hover:bg-slate-900 text-white p-1.5 rounded-lg text-xs cursor-pointer shadow flex items-center gap-1">
            <i class="fa-solid fa-camera"></i> <span>Subir Foto</span>
            <input type="file" @change="uploadFotoEquipo($event, e)" accept="image/*" class="hidden">
          </label>
        </div>
        <div class="p-4 space-y-3">
          <div>
            <span class="text-xs font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">{{ esPatente(e.afi) ? 'Patente' : 'AFI' }}: {{ e.afi }}</span>
            <span v-if="esAccesorio(e)" class="ml-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded"><i class="fa-solid fa-trailer mr-0.5"></i>Accesorio</span>
            <span v-else-if="esPatente(e.afi)" class="ml-1 text-[10px] font-bold text-slate-700 bg-slate-100 border px-1.5 py-0.5 rounded"><i class="fa-solid fa-car-side mr-0.5"></i>Vehículo</span>
            <button v-if="!esAccesorio(e)" type="button" @click="puedeEditar && AC.cambiarUso(e, AC.usoDe(e) === 'PROPIO' ? 'ARRIENDO' : 'PROPIO')" :class="['ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded border', AC.usoDe(e) === 'PROPIO' ? 'bg-teal-50 text-teal-800 border-teal-300' : 'bg-blue-50 text-blue-800 border-blue-200', puedeEditar ? 'hover:ring-1 hover:ring-slate-400' : 'cursor-default']" :title="puedeEditar ? 'Clic para cambiar entre arriendo y uso propio' : ''"><i :class="['fa-solid mr-0.5', AC.usoDe(e) === 'PROPIO' ? 'fa-house-chimney' : 'fa-handshake']"></i>{{ AC.usoDe(e) === 'PROPIO' ? 'Uso propio' : 'Arriendo' }}</button>
            <h3 class="font-bold text-sm text-slate-800 mt-1">{{ e.tipo }}</h3>
          </div>
          <div class="text-xs space-y-1 text-slate-600">
            <p><i class="fa-solid fa-industry w-4 text-slate-400"></i> <strong>Marca/Modelo:</strong> {{ e.marca }} {{ e.modelo }}</p>
            <p><i class="fa-solid fa-location-dot w-4 text-rose-500"></i> <strong>Ubicación:</strong> <span class="font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">{{ e.ubicacion }}</span></p>
            <p><i class="fa-solid fa-building w-4 text-blue-500"></i> <strong>Empresa:</strong>
              <span v-if="empresaDe(e)" @click="filterInv.empresa = empresaDe(e)" :class="['font-semibold px-1.5 py-0.5 rounded cursor-pointer', empresaDe(e) === 'TALLER FRC' ? 'bg-slate-200 text-slate-800' : 'bg-blue-50 text-blue-700']" title="Filtrar por esta empresa">{{ empresaDe(e) }}</span>
              <span v-else class="text-slate-400 italic">Sin empresa</span>
            </p>
          </div>

          <enlace-accesorios :e="e" :editar="puedeEditar" @abrir="abrirPerfilEquipo"></enlace-accesorios>
          <mant-accesorio v-if="esAccesorio(e)" :e="e"></mant-accesorio>
          <div v-if="!esAccesorio(e)" :class="['rounded-xl p-3 space-y-2 text-xs border', getHorometroCardBgClass(e.horometros)]">
            <div class="flex justify-between items-center text-[10px] text-slate-500 font-bold border-b pb-1">
              <span class="text-amber-700"><i class="fa-solid fa-stopwatch"></i> FRECUENCIA: {{ e.frecuenciaMantencion }}h</span>
              <span class="text-blue-700"><i class="fa-solid fa-chart-line"></i> USO: {{ e.horometros?.rateHrsDia > 0 ? e.horometros.rateHrsDia.toFixed(2) + ' hrs/día' : 'Sin datos' }}</span>
            </div>
            <div class="flex justify-between items-center font-bold">
              <span><i class="fa-solid fa-gauge-high text-amber-600"></i> Estado Horómetro:</span>
              <span :class="['px-2 py-0.5 rounded text-[10px] font-bold uppercase', getPrediccionStatusBadge(e.horometros)]">{{ e.horometros?.estadoTexto || 'OK' }}</span>
            </div>
            <div class="grid grid-cols-3 gap-1.5 text-center text-[10px]">
              <div class="bg-white/80 p-1.5 rounded border">
                <span class="text-slate-500 font-bold block" title="Último horómetro tomado">H. TOMADO</span>
                <strong class="font-mono text-slate-800">{{ e.horometros?.hTomado || 0 }}h</strong>
              </div>
              <div class="bg-white/80 p-1.5 rounded border">
                <span class="text-slate-500 font-bold block" title="Horómetro actual aproximado">APROX HOY</span>
                <strong class="font-mono text-blue-700">{{ e.horometros?.hAprox || 0 }}h</strong>
              </div>
              <div class="bg-white/80 p-1.5 rounded border">
                <span class="text-slate-500 font-bold block" title="Meta o próxima mantención">META / TGT</span>
                <strong class="font-mono text-emerald-700">{{ e.horometros?.hTarget || 0 }}h</strong>
              </div>
            </div>
            <div class="text-[11px] font-medium text-slate-700 pt-1 text-center bg-white/60 p-1 rounded">
              <i class="fa-solid fa-calendar-days text-amber-600 mr-1"></i> F. aprox. mantención: <strong>{{ formatDateForDisplay(e.horometros?.fechaEstimada) }}</strong>
            </div>
            <div class="flex justify-between items-center font-bold pt-1 border-t">
              <span title="1 año desde la última mantención"><i class="fa-solid fa-calendar-check text-blue-600"></i> Mant. Anual: <span class="font-mono font-normal">{{ formatDateForDisplay(e.horometros?.fechaVencAnual) }}</span></span>
              <span :class="['px-2 py-0.5 rounded text-[10px] font-bold uppercase', getAnualStatusBadge(e.horometros)]" :title="getAnualTextoDias(e.horometros)">{{ e.horometros?.estadoAnual || 'SIN REGISTRO' }}</span>
            </div>
          </div>
        </div>
      </div>
      <div class="p-3 bg-slate-50 border-t flex items-center justify-between gap-2">
        <button @click="abrirPerfilEquipo(e)" class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 shadow-sm transition w-full justify-center">
          <i class="fa-solid fa-id-card text-blue-300"></i> Perfil Equipo
        </button>
        <button v-if="puedeEditar && esAccesorio(e) && vistaInv === 'ACCESORIOS'" @click="AC.marcarCategoria(e, 'EQUIPO')" class="text-[11px] px-2 py-1.5 rounded-lg border bg-white text-slate-600 font-bold whitespace-nowrap" title="Sacar de Accesorios"><i class="fa-solid fa-arrow-right-from-bracket"></i></button>
      </div>
    </div>
    <div v-if="filteredEquipos.length === 0" class="col-span-3 text-center p-10 text-slate-500 font-bold">No se encontraron equipos con los filtros actuales.</div>
  </div>
</section>
`;
