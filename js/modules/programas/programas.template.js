// Plantilla HTML del componente 'programas' (extraída del index original)
export default /* html */ `
<section class="space-y-4">
  <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-wrap justify-between items-center gap-4">
    <div>
      <h2 class="text-sm font-bold text-slate-800 flex items-center gap-2"><i :class="['fa-solid', tipoProg === 'REPARACION' ? 'fa-wrench text-amber-600' : 'fa-oil-can text-indigo-600']"></i> PROGRAMAS DE {{ tipoProg === 'REPARACION' ? 'REPARACIÓN' : 'MANTENCIÓN' }} - Planificación y Carta Gantt</h2>
      <p class="text-xs text-slate-500 mt-1">{{ tipoProg === 'REPARACION' ? 'Crea programas de reparación por nave con sus rangos de fechas y asigna equipos. El avance en vivo se ve en la pestaña Taller.' : 'Crea programas de mantención con su vigencia y asigna equipos con su fecha programada.' }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-2.5">
      <button v-if="progDelTipo && puedeEditar" @click="sincronizarProgramaSeleccionado(progSelect)" :disabled="sincronizandoPrograma" title="Marca como realizados los equipos que ya tienen su mantención en el Historial con este programa" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition shadow flex items-center gap-2 disabled:opacity-60">
        <i :class="['fa-solid text-sm', sincronizandoPrograma ? 'fa-spinner fa-spin' : 'fa-arrows-rotate']"></i> Sincronizar con Historial
      </button>
      <button v-if="progDelTipo" @click="exportarProgramaGanttExcel(progSelect)" :disabled="exportandoPrograma" class="disabled:opacity-60 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition shadow flex items-center gap-2">
        <i :class="['fa-solid text-sm', exportandoPrograma ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i> Exportar Programa (Excel)
      </button>
      <template v-if="isAdmin">
        <div class="flex items-center gap-1.5">
          <button v-if="tipoProg === 'REPARACION'" @click="abrirModalCrearPrograma('REPARACION')" class="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold px-3 py-2.5 rounded-xl transition shadow flex items-center gap-1.5">
            <i class="fa-solid fa-wrench text-sm"></i> + Programa Reparación
          </button>
          <button v-if="tipoProg === 'MANTENCION'" @click="abrirModalCrearPrograma('MANTENCION')" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold px-3 py-2.5 rounded-xl transition shadow flex items-center gap-1.5">
            <i class="fa-solid fa-oil-can text-sm"></i> + Programa Mantención
          </button>
        </div>
      </template>
      <template v-if="puedeEditar">
        <button @click="abrirModalAsignarEquipo" class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition shadow flex items-center gap-2">
          <i class="fa-solid fa-truck-monster text-sm"></i> Asignar Equipo
        </button>
      </template>
    </div>
  </div>

  <div class="grid grid-cols-1 lg:grid-cols-4 gap-6">
    <!-- Sidebar: Listado por Carpetas (Reparación / Mantención) -->
    <div class="lg:col-span-1 bg-white p-4 rounded-xl shadow-sm border border-slate-200 h-[680px] overflow-y-auto space-y-4">
      <h3 class="text-xs font-bold text-slate-800 uppercase border-b pb-2 flex items-center justify-between">
        <span><i class="fa-solid fa-folder-tree text-amber-500"></i> Programas</span>
        <span class="text-[10px] text-slate-400 font-mono">Global: {{ cumplimientoTipo }}%</span>
      </h3>

      <!-- Carpetas REPARACIÓN / MANTENCIÓN con subcarpetas (ej. NOVIEMBRE). El Admin arrastra un programa a una subcarpeta para moverlo. -->
      <div v-for="f in carpetasVisibles" :key="f.key" class="space-y-1">
        <div @click="toggleFolder(f.key)" :class="['font-bold text-xs text-slate-800 border p-2.5 rounded cursor-pointer flex justify-between items-center shadow-sm', f.cab]">
          <span><i :class="['fa-solid mr-1.5', f.iconoTipo, f.icono]"></i> {{ f.label }} ({{ obtenerProgramasDeCarpeta(f.key).length }})</span>
          <span class="flex items-center gap-2">
            <button v-if="isAdmin" @click.stop="crearSubcarpeta(f.key)" class="text-[10px] font-bold text-slate-600 hover:text-slate-900 bg-white/70 border rounded px-1.5 py-0.5" title="Nueva subcarpeta"><i class="fa-solid fa-folder-plus"></i></button>
            <i :class="['fa-solid text-slate-500 text-[10px]', openFolders[f.key] ? 'fa-chevron-down' : 'fa-chevron-right']"></i>
          </span>
        </div>
        <div v-show="openFolders[f.key]" :class="['pl-3 pr-1 space-y-1.5 border-l-2 ml-2 pt-1 pb-2', f.linea]">

          <!-- Subcarpetas -->
          <div v-for="sc in subcarpetasDe(f.key)" :key="sc" class="space-y-1"
               @dragover.prevent @drop.prevent="soltarEnSubcarpeta(f.key, sc)">
            <div @click="toggleSubfolder(f.key, sc)" :class="['flex items-center justify-between px-2 py-1.5 rounded border text-[11px] font-bold cursor-pointer', f.sub, programaArrastrado ? 'ring-2 ring-offset-1 ring-sky-400' : '']">
              <span class="truncate"><i :class="['fa-solid mr-1', subAbierta(f.key, sc) ? 'fa-folder-open' : 'fa-folder']"></i> {{ sc }} <span class="font-normal opacity-70">({{ programasDeSubcarpeta(f.key, sc).length }})</span></span>
              <span class="flex items-center gap-1 shrink-0">
                <button v-if="isAdmin" @click.stop="renombrarSubcarpeta(f.key, sc)" class="opacity-60 hover:opacity-100 p-0.5" title="Renombrar"><i class="fa-solid fa-pen"></i></button>
                <button v-if="isAdmin" @click.stop="eliminarSubcarpeta(f.key, sc)" class="text-rose-500 hover:text-rose-700 p-0.5" title="Eliminar subcarpeta (los programas no se borran)"><i class="fa-solid fa-trash"></i></button>
                <i :class="['fa-solid text-[9px] opacity-60', subAbierta(f.key, sc) ? 'fa-chevron-down' : 'fa-chevron-right']"></i>
              </span>
            </div>
            <div v-show="subAbierta(f.key, sc)" class="pl-2 ml-1 border-l border-dashed border-slate-300 space-y-1.5">
            <div v-for="prog in programasDeSubcarpeta(f.key, sc)" :key="prog.id" :draggable="isAdmin" @dragstart="iniciarArrastre(prog, $event)" @dragend="terminarArrastre"
                 :class="['p-2.5 rounded border transition text-[11px] space-y-1', (progSelect.id === prog.id) ? 'bg-rose-50 border-rose-300 text-rose-900 shadow-sm font-bold' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100', programaArrastrado === prog.id ? 'opacity-40' : '', isAdmin ? 'cursor-grab' : '']">
              <div @click="seleccionarProgramaObj(prog)" class="cursor-pointer flex items-center justify-between gap-1">
                <span class="truncate"><i :class="['fa-solid fa-calendar-days opacity-70 mr-1', f.icono]"></i> {{ prog.nombre_programa || prog.mes }}</span>
                <div class="flex items-center gap-0.5 shrink-0">
                  <span class="bg-white border px-1.5 py-0.5 rounded text-[9px]">{{ obtenerItemsPrograma(prog.id).length }}</span>
                  <button v-if="isAdmin" @click.stop="programaMoviendo = programaMoviendo === prog.id ? null : prog.id" class="text-slate-400 hover:text-slate-700 p-1" title="Mover a subcarpeta"><i class="fa-solid fa-folder-open"></i></button>
                  <button v-if="isAdmin" @click.stop="abrirModalEditarPrograma(prog)" class="text-sky-600 hover:text-sky-800 p-1" title="Editar nombre y fechas"><i class="fa-solid fa-pen"></i></button>
                  <button v-if="isAdmin" @click.stop="eliminarProgramaCompleto(prog.id)" class="text-rose-500 hover:text-rose-700 p-1" title="Eliminar programa"><i class="fa-solid fa-trash"></i></button>
                </div>
              </div>
              <div class="text-[9px] font-mono text-slate-500 flex justify-between">
                <span>Del {{ formatDateForDisplay(prog.fecha_inicio_programa) }}</span>
                <span>Al {{ formatDateForDisplay(prog.fecha_termino_programa) }}</span>
              </div>
              <select v-if="isAdmin && programaMoviendo === prog.id" @click.stop @change="moverProgramaASubcarpeta(prog, $event.target.value)" class="w-full p-1 border rounded text-[10px] font-bold bg-white">
                <option value="" disabled selected>Mover a...</option>
                <option value="">Carpeta principal ({{ f.label }})</option>
                <option v-for="sc in subcarpetasDe(f.key)" :key="sc" :value="sc">📁 {{ sc }}</option>
              </select>
            </div>
              <div v-if="!programasDeSubcarpeta(f.key, sc).length" class="text-[10px] text-slate-400 italic p-1">Vacía{{ isAdmin ? ' · arrastra un programa aquí' : '' }}</div>
            </div>
          </div>

          <!-- Programas sin subcarpeta -->
          <div @dragover.prevent @drop.prevent="soltarEnSubcarpeta(f.key, '')" :class="['space-y-1.5 rounded', programaArrastrado && subcarpetasDe(f.key).length ? 'border-2 border-dashed border-sky-300 p-1 min-h-[2.5rem]' : '']">
            <p v-if="programaArrastrado && subcarpetasDe(f.key).length" class="text-[9px] text-sky-700 font-bold text-center">Soltar aquí = carpeta principal</p>
            <div v-for="prog in programasDeSubcarpeta(f.key, '')" :key="prog.id" :draggable="isAdmin" @dragstart="iniciarArrastre(prog, $event)" @dragend="terminarArrastre"
                 :class="['p-2.5 rounded border transition text-[11px] space-y-1', (progSelect.id === prog.id) ? 'bg-rose-50 border-rose-300 text-rose-900 shadow-sm font-bold' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100', programaArrastrado === prog.id ? 'opacity-40' : '', isAdmin ? 'cursor-grab' : '']">
              <div @click="seleccionarProgramaObj(prog)" class="cursor-pointer flex items-center justify-between gap-1">
                <span class="truncate"><i :class="['fa-solid fa-calendar-days opacity-70 mr-1', f.icono]"></i> {{ prog.nombre_programa || prog.mes }}</span>
                <div class="flex items-center gap-0.5 shrink-0">
                  <span class="bg-white border px-1.5 py-0.5 rounded text-[9px]">{{ obtenerItemsPrograma(prog.id).length }}</span>
                  <button v-if="isAdmin" @click.stop="programaMoviendo = programaMoviendo === prog.id ? null : prog.id" class="text-slate-400 hover:text-slate-700 p-1" title="Mover a subcarpeta"><i class="fa-solid fa-folder-open"></i></button>
                  <button v-if="isAdmin" @click.stop="abrirModalEditarPrograma(prog)" class="text-sky-600 hover:text-sky-800 p-1" title="Editar nombre y fechas"><i class="fa-solid fa-pen"></i></button>
                  <button v-if="isAdmin" @click.stop="eliminarProgramaCompleto(prog.id)" class="text-rose-500 hover:text-rose-700 p-1" title="Eliminar programa"><i class="fa-solid fa-trash"></i></button>
                </div>
              </div>
              <div class="text-[9px] font-mono text-slate-500 flex justify-between">
                <span>Del {{ formatDateForDisplay(prog.fecha_inicio_programa) }}</span>
                <span>Al {{ formatDateForDisplay(prog.fecha_termino_programa) }}</span>
              </div>
              <select v-if="isAdmin && programaMoviendo === prog.id" @click.stop @change="moverProgramaASubcarpeta(prog, $event.target.value)" class="w-full p-1 border rounded text-[10px] font-bold bg-white">
                <option value="" disabled selected>Mover a...</option>
                <option value="">Carpeta principal ({{ f.label }})</option>
                <option v-for="sc in subcarpetasDe(f.key)" :key="sc" :value="sc">📁 {{ sc }}</option>
              </select>
            </div>
          </div>
          <div v-if="obtenerProgramasDeCarpeta(f.key).length === 0 && subcarpetasDe(f.key).length === 0" class="text-[10px] text-slate-400 italic p-1">No hay programas de {{ f.label.toLowerCase() }}.</div>
        </div>
      </div>

    </div>

    <!-- Main Panel: Detalles y Vista Calendario / Gantt o Tabla de Mantención -->
    <div class="lg:col-span-3 bg-white p-5 rounded-xl shadow-sm border border-slate-200 h-[680px] flex flex-col">
      <template v-if="progDelTipo">
        <div class="border-b pb-4 mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span :class="['text-[10px] font-extrabold uppercase px-2.5 py-1 rounded', progSelect.carpeta === 'REPARACION' ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-800']">
              <i :class="['fa-solid mr-1', progSelect.carpeta === 'REPARACION' ? 'fa-wrench' : 'fa-oil-can']"></i> {{ progSelect.carpeta }}
            </span>
            <h3 class="text-lg font-extrabold text-slate-800 flex items-center gap-2 mt-1"><i class="fa-solid fa-calendar-days text-rose-500"></i> Programa: {{ progSelect.nombre_programa || progSelect.mes }}</h3>
            <p class="text-xs font-mono font-bold text-slate-600 mt-0.5"><i class="fa-solid fa-clock mr-1"></i> Vigencia Programa: {{ formatDateForDisplay(progSelect.fecha_inicio_programa) }} al {{ formatDateForDisplay(progSelect.fecha_termino_programa) }}
              <span v-if="programaCerrado(progSelect)" class="ml-2 font-sans text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-700 text-white" title="Vigencia terminada: solo se puede completar fecha realizada, horómetro y estado. La última mantención queda como estaba al cierre."><i class="fa-solid fa-lock mr-1"></i>Cerrado</span>
            </p>
          </div>
          <!-- Switch: descontar KITS de bodega al marcar Realizado (solo Mantención) -->
          <div v-if="progSelect.carpeta === 'MANTENCION'" :class="['flex items-center gap-3 px-3 py-2 rounded-xl border', descuentaBodega(progSelect.id) ? 'bg-violet-50 border-violet-300' : 'bg-slate-100 border-slate-300']">
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" :checked="descuentaBodega(progSelect.id)" :disabled="!puedeEditar" @change="cambiarDescuentoBodega(progSelect.id, $event.target.checked)" class="sr-only peer">
              <div class="w-11 h-6 bg-slate-400 rounded-full peer peer-checked:after:translate-x-full after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-600"></div>
            </label>
            <div class="leading-tight">
              <p class="text-[11px] font-extrabold uppercase" :class="descuentaBodega(progSelect.id) ? 'text-violet-800' : 'text-slate-600'"><i class="fa-solid fa-warehouse mr-1"></i> Descontar kits de bodega: {{ descuentaBodega(progSelect.id) ? 'ON' : 'OFF' }}</p>
              <p class="text-[9px] text-slate-500">{{ descuentaBodega(progSelect.id) ? 'Al marcar Realizado se descuenta 1 KIT' : 'Marcar Realizado NO mueve la bodega (programas antiguos)' }}</p>
            </div>
          </div>
          <div class="flex-grow max-w-xs space-y-1 text-right">
            <div class="flex justify-between text-[10px] font-bold text-slate-600 uppercase"><span>Cumplimiento:</span> <span>{{ getProgreso(progSelect.id).pct }}%</span></div>
            <div class="w-full bg-slate-200 rounded-full h-2.5 shadow-inner overflow-hidden">
              <div class="bg-emerald-500 h-2.5 rounded-full transition-all duration-500" :style="{ width: getProgreso(progSelect.id).pct + '%' }"></div>
            </div>
            <div class="text-[9px] text-slate-500 font-semibold">{{ getProgreso(progSelect.id).done }} de {{ getProgreso(progSelect.id).total }} equipos realizados</div>
          </div>
        </div>

        <!-- Pestañas de Vista (Reparación y Mantención) -->
        <div class="flex items-center gap-2 mb-3 border-b pb-2">
          <button @click="vistaProgramaMode = 'tabla'" :class="['px-3 py-1 rounded text-xs font-bold transition flex items-center gap-1.5', vistaProgramaMode === 'tabla' ? 'bg-slate-800 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200']">
            <i class="fa-solid fa-list"></i> {{ progSelect.carpeta === 'REPARACION' ? 'Vista de Tabla por Naves (ON/OFF)' : 'Vista de Tabla' }}
          </button>
          <button @click="vistaProgramaMode = 'calendario'" :class="['px-3 py-1 rounded text-xs font-bold transition flex items-center gap-1.5', vistaProgramaMode === 'calendario' ? 'bg-slate-800 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200']">
            <i class="fa-solid fa-calendar-week"></i> {{ progSelect.carpeta === 'REPARACION' ? 'Vista Calendario / Gantt por Naves' : 'Vista Calendario / Carta Gantt' }}
          </button>
          <button v-if="progSelect.carpeta === 'REPARACION'" @click="vistaProgramaMode = 'interferencias'" :class="['px-3 py-1 rounded text-xs font-bold transition flex items-center gap-1.5', vistaProgramaMode === 'interferencias' ? 'bg-amber-600 text-white shadow' : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100']" title="Razones y problemas de cada día que demoraron las reparaciones (salen en el Excel)">
            <i class="fa-solid fa-triangle-exclamation"></i> Interferencias diarias
          </button>
          <button v-if="progSelect.carpeta === 'REPARACION' && isAdmin && duplicadosReparacion(progSelect.id).length" @click="unirDuplicadosReparacion(progSelect.id)"
            class="px-3 py-1 rounded text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 flex items-center gap-1.5" title="Equipos que aparecen más de una vez (antes cada reporte creaba otra fila)">
            <i class="fa-solid fa-object-group"></i> Unir equipos repetidos ({{ duplicadosReparacion(progSelect.id).length }})
          </button>
          <!-- Fechas en borrador: no se guardan ni se mueven hasta presionar Guardar fechas -->
          <span v-if="vistaProgramaMode === 'tabla' && !cambiosFechasPrograma(progSelect.id).length" class="ml-auto text-[10px] text-slate-400 italic"><i class="fa-solid fa-circle-info mr-1"></i>Cambia las fechas y presiona "Guardar fechas"</span>
          <template v-if="cambiosFechasPrograma(progSelect.id).length">
            <div class="flex-grow"></div>
            <span class="text-[10px] font-bold text-amber-700"><i class="fa-solid fa-pen mr-1"></i>{{ cambiosFechasPrograma(progSelect.id).length }} equipo(s) con fechas sin guardar</span>
            <button @click="descartarCambiosFechas(progSelect.id)" :disabled="guardandoFechas" class="bg-white border border-slate-300 hover:bg-slate-100 text-slate-600 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5"><i class="fa-solid fa-rotate-left"></i> Descartar</button>
            <button @click="guardarCambiosFechas(progSelect.id)" :disabled="guardandoFechas" class="bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow flex items-center gap-1.5"><i :class="['fa-solid', guardandoFechas ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i> Guardar fechas ({{ cambiosFechasPrograma(progSelect.id).length }})</button>
          </template>
        </div>

        <!-- CONTENIDO PARA PROGRAMA DE MANTENCIÓN (SIN NAVE: TABLA DIRECTA) -->
        <div v-if="progSelect.carpeta === 'MANTENCION' && vistaProgramaMode === 'tabla'" class="flex-grow overflow-y-auto space-y-4">
          <div class="bg-indigo-900 text-white px-3 py-2 rounded-lg text-xs font-extrabold uppercase flex justify-between items-center shadow-sm">
            <span><i class="fa-solid fa-oil-can mr-1.5 text-indigo-300"></i> Listado de Equipos - Programa de Mantención</span>
            <span class="text-[10px] font-mono bg-white/20 px-2.5 py-0.5 rounded">{{ obtenerItemsPrograma(progSelect.id).length }} equipos</span>
          </div>
          
          <!-- Resumen de KITS para los equipos pendientes del programa -->
          <div v-if="resumenKitsPrograma(obtenerItemsPrograma(progSelect.id)).length" class="border border-violet-200 rounded-lg overflow-hidden">
            <div class="bg-violet-50 px-3 py-1.5 text-[10px] font-extrabold uppercase text-violet-900 flex justify-between items-center">
              <span><i class="fa-solid fa-box-open mr-1"></i> KITS de filtros para equipos pendientes</span>
              <span v-if="resumenKitsPrograma(obtenerItemsPrograma(progSelect.id)).some(r => r.faltan > 0)" class="text-rose-700"><i class="fa-solid fa-triangle-exclamation"></i> Faltan {{ resumenKitsPrograma(obtenerItemsPrograma(progSelect.id)).reduce((n, r) => n + r.faltan, 0) }} kit(s)</span>
              <span v-else class="text-emerald-700"><i class="fa-solid fa-circle-check"></i> Kits cubiertos</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-[11px] whitespace-nowrap bg-white">
                <thead class="text-[9px] uppercase text-slate-500 bg-slate-50"><tr><th class="px-3 py-1.5">Marca / Modelo</th><th class="px-3 py-1.5 text-center">Filtros por equipo</th><th class="px-3 py-1.5 text-center">Equipos pendientes</th><th class="px-3 py-1.5 text-center">Kits en bodega</th><th class="px-3 py-1.5 text-center">Faltan</th><th class="px-3 py-1.5">Códigos de kit</th></tr></thead>
                <tbody class="divide-y">
                  <tr v-for="r in resumenKitsPrograma(obtenerItemsPrograma(progSelect.id))" :key="r.key">
                    <td class="px-3 py-1.5 font-bold text-slate-800">{{ r.marca || '-' }} {{ r.modelo }}</td>
                    <td class="px-3 py-1.5 text-center font-mono">{{ r.filtrosPorEquipo || '-' }}</td>
                    <td class="px-3 py-1.5 text-center font-mono font-bold">{{ r.pendientes }}</td>
                    <td class="px-3 py-1.5 text-center font-mono font-bold" :class="r.kitsBodega > 0 ? 'text-emerald-700' : 'text-slate-400'">{{ r.kitsBodega }}</td>
                    <td class="px-3 py-1.5 text-center"><span :class="['font-mono font-extrabold px-2 rounded', r.faltan > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700']">{{ r.faltan }}</span></td>
                    <td class="px-3 py-1.5 font-mono text-[10px] text-slate-500">{{ r.codigos.join(', ') || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="overflow-x-auto rounded-lg border shadow-sm">
          <table class="w-full text-left text-xs whitespace-nowrap bg-white rounded-lg overflow-hidden">
            <thead class="bg-indigo-50 text-indigo-950 uppercase text-[10px]">
              <tr>
                <th class="p-2.5">EQUIPO AFI</th>
                <th class="p-2.5">TIPO EQUIPO</th>
                <th class="p-2.5">MARCA / MODELO</th>
                <th class="p-2.5 text-indigo-800 font-bold">TIPO MANT.</th>
                <th class="p-2.5 text-sky-800 font-bold">UBICACIÓN ACTUAL</th>
                <th class="p-2.5 text-rose-800 font-bold">ÚLTIMA MANTENCIÓN<span v-if="programaCerrado(progSelect)" class="block text-[8px] text-slate-500">al cierre ({{ formatDateForDisplay(progSelect.fecha_termino_programa) }})</span></th>
                <th class="p-2.5 text-teal-800 font-bold text-center">FILTROS</th>
                <th class="p-2.5 text-violet-800 font-bold">KIT EN BODEGA</th>
                <th class="p-2.5 text-indigo-800 font-bold">FECHA PROGRAMADA (FIJA)</th>
                <th class="p-2.5 text-emerald-800 font-bold">FECHA REALIZADA</th>
                <th class="p-2.5 text-amber-800 font-bold">HORÓMETRO REALIZADO</th>
                <th class="p-2.5 text-center">ESTADO</th>
                <th v-if="isAdmin" class="p-2.5 text-center">ACCIONES</th>
              </tr>
            </thead>
            <tbody class="divide-y text-[11px]">
              <tr v-for="item in obtenerItemsPrograma(progSelect.id)" :key="item.id" :class="item.realizado ? 'bg-emerald-50/50' : 'hover:bg-slate-50'">
                <td class="p-2.5 font-bold text-amber-700 cursor-pointer hover:underline" @click="verDetallePorAfiString(item.afi)">AFI {{ item.afi }}</td>
                <td class="p-2.5 font-semibold text-slate-800">{{ obtenerDetalleEquipoPorAfi(item.afi, 'tipo') }}</td>
                <td class="p-2.5 text-slate-600">{{ obtenerDetalleEquipoPorAfi(item.afi, 'marca') }} {{ obtenerDetalleEquipoPorAfi(item.afi, 'modelo') }}</td>

                <!-- Tipo de mantención (250 / 500 / 1000 / Intermedia) -->
                <td class="p-2.5">
                  <select v-if="isAdmin && !item.realizado" :value="tipoMantDeItem(item)" @change="cambiarTipoMantItem(item, $event.target.value)" :class="['p-1 rounded text-[10px] font-bold border-0', claseTipoMant(item)]">
                    <option value="">Sin tipo</option>
                    <option v-for="t in TIPOS_MANT_PROG" :key="t.key" :value="t.key">{{ t.key === 'INTERMEDIA' ? 'Intermedia' : t.label }}</option>
                  </select>
                  <span v-else :class="['text-[10px] font-bold px-2 py-0.5 rounded', claseTipoMant(item)]">{{ esItemIntermedia(item) ? 'Intermedia' : etiquetaTipoMant(item) }}</span>
                </td>

                <!-- Ubicación actual (Inventario / último movimiento) -->
                <td class="p-2.5 bg-sky-50/40">
                  <span class="font-bold text-sky-900"><i class="fa-solid fa-location-dot text-sky-600 mr-1"></i>{{ ubicacionActualAfi(item.afi) }}</span>
                  <span v-if="empresaActualAfi(item.afi)" class="block text-[9px] text-slate-500">{{ empresaActualAfi(item.afi) }}</span>
                </td>

                <!-- Última mantención registrada en el Historial -->
                <td class="p-2.5 bg-rose-50/30">
                  <template v-if="ultimaMantencionAfi(item.afi, fechaCorteProg(progSelect))">
                    <span class="font-mono font-bold text-slate-800">{{ formatDateForDisplay(ultimaMantencionAfi(item.afi, fechaCorteProg(progSelect)).fecha) }}</span>
                    <span class="ml-1 text-[9px] font-bold px-1.5 rounded" :class="diasDesdeUltimaMantencion(item.afi, fechaCorteProg(progSelect)) > 90 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'">{{ programaCerrado(progSelect) ? diasDesdeUltimaMantencion(item.afi, fechaCorteProg(progSelect)) + ' d al cierre' : 'hace ' + diasDesdeUltimaMantencion(item.afi) + ' d' }}</span>
                    <span class="block text-[9px] text-blue-700 font-semibold">{{ ultimaMantencionAfi(item.afi, fechaCorteProg(progSelect)).tipoMant || 'MANTENCION' }}<template v-if="ultimaMantencionAfi(item.afi, fechaCorteProg(progSelect)).horometro"> · {{ ultimaMantencionAfi(item.afi, fechaCorteProg(progSelect)).horometro }} hrs</template></span>
                  </template>
                  <span v-else class="text-[10px] font-bold text-slate-500 italic">No hay mantenciones anteriores</span>
                </td>

                <!-- Filtros que usa el equipo (módulo Filtros) -->
                <td class="p-2.5 text-center" :title="filtrosRequeridosAfi(item.afi).detalle || 'Sin filtros enlazados al modelo en el módulo Filtros'">
                  <span v-if="filtrosRequeridosAfi(item.afi).total" class="inline-block font-extrabold font-mono px-2 py-0.5 rounded bg-teal-100 text-teal-800 cursor-help">{{ filtrosRequeridosAfi(item.afi).total }} <span class="font-normal text-[9px]">({{ filtrosRequeridosAfi(item.afi).tipos.length }} tipos)</span></span>
                  <span v-else class="text-[10px] text-slate-400 italic">Sin datos</span>
                </td>

                <!-- KIT en bodega (módulo Bodega Filtros) -->
                <td class="p-2.5">
                  <template v-if="esItemIntermedia(item)">
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800" title="Mantención intermedia: solo filtro de aire, no descuenta KIT"><i class="fa-solid fa-wind"></i> Solo filtro aire</span>
                  </template>
                  <template v-else-if="item.realizado && kitConsumidoItem(item)">
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700" title="Kit descontado de bodega al marcar Realizado"><i class="fa-solid fa-check"></i> Usado: <span class="font-mono">{{ kitConsumidoItem(item) }}</span></span>
                  </template>
                  <template v-else-if="item.realizado && !descuentaBodega(progSelect.id)">
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-500" title="Realizado con el descuento de bodega en OFF"><i class="fa-solid fa-ban"></i> Sin descuento</span>
                  </template>
                  <template v-else-if="kitsEnBodegaAfi(item.afi).total > 0">
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800" :title="kitsEnBodegaAfi(item.afi).kits.map(k => k.codigo + ': ' + k.cantidad).join(' · ')"><i class="fa-solid fa-box-open"></i> {{ kitsEnBodegaAfi(item.afi).total }} en bodega</span>
                    <span class="block text-[9px] font-mono text-slate-500 mt-0.5">{{ kitsEnBodegaAfi(item.afi).principal.codigo }}</span>
                  </template>
                  <template v-else>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700"><i class="fa-solid fa-xmark"></i> {{ kitsEnBodegaAfi(item.afi).kits.length ? 'Kit agotado' : 'Sin kit' }}</span>
                    <button v-if="puedeEditar && !item.realizado && sePuedeArmarAfi(item.afi)" @click="abrirArmarKitParaAfi(item.afi)" class="block mt-1 text-[9px] font-bold text-violet-700 hover:underline" title="Hay filtros sueltos suficientes en bodega"><i class="fa-solid fa-wand-magic-sparkles"></i> Se puede armar · Armar KIT</button>
                  </template>
                </td>
                
                <!-- Fecha Programada Fija -->
                <td class="p-2.5 font-mono font-bold text-indigo-900 bg-indigo-50/50">
                  <input type="date" :value="fechaVisible(item, 'fecha_programada')" @input="cambiarFechaBorrador(item, 'fecha_programada', $event)" :disabled="!isAdmin || programaCerrado(progSelect)" :title="programaCerrado(progSelect) ? 'Programa cerrado: la fecha programada no se modifica' : (errorFecha(item, 'fecha_programada') || (fechaPendiente(item, 'fecha_programada') ? 'Sin guardar: presiona Guardar fechas' : ''))" :class="['p-1 border rounded text-xs font-mono font-bold', claseFechaBorrador(item, 'fecha_programada')]">
                  <span v-if="errorFecha(item, 'fecha_programada')" class="block mt-0.5 text-[9px] font-bold text-rose-600 whitespace-normal">{{ errorFecha(item, 'fecha_programada') }}</span>
                </td>

                <!-- Fecha Realizada -->
                <td class="p-2.5 font-mono font-bold text-emerald-800 bg-emerald-50/50">
                  <input type="date" :value="item.realizado || fechaPendiente(item, 'fecha_fin') ? fechaVisible(item, 'fecha_fin') : ''" @input="cambiarFechaBorrador(item, 'fecha_fin', $event)" :disabled="!isAdmin || !item.realizado" :title="!item.realizado ? 'Aún no se realiza: al marcar Realizado (switch) o registrar la mantención en el Historial se pone la fecha' : (errorFecha(item, 'fecha_fin') || (fechaPendiente(item, 'fecha_fin') ? 'Sin guardar: presiona Guardar fechas' : ''))" :class="['p-1 border rounded text-xs font-mono font-bold', claseFechaBorrador(item, 'fecha_fin')]">
                  <span v-if="errorFecha(item, 'fecha_fin')" class="block mt-0.5 text-[9px] font-bold text-rose-600 whitespace-normal">{{ errorFecha(item, 'fecha_fin') }}</span>
                  <span v-if="mantencionDeItem(item)" class="block mt-1 text-[9px] font-bold text-indigo-700" :title="'Mantención del Historial: ' + (mantencionDeItem(item).tipoMant || '') + ' ' + (mantencionDeItem(item).descripcion || '')">
                    <i class="fa-solid fa-link"></i> Historial {{ formatDateForDisplay(mantencionDeItem(item).fecha) }}<template v-if="mantencionDeItem(item).numeroOT"> · OT {{ mantencionDeItem(item).numeroOT }}</template>
                  </span>
                </td>

                <!-- Horómetro -->
                <td class="p-2.5 font-mono font-bold text-amber-900 bg-amber-50/50">
                  <input type="number" step="any" v-model="item.horometro" :disabled="!isAdmin" @change="actualizarItemMantencionProgramado(item)" placeholder="Ej: 3450" class="w-24 p-1 border rounded text-xs bg-white font-mono font-bold text-center"> hrs
                </td>

                <td class="p-2.5 text-center">
                  <div class="flex items-center justify-center gap-2">
                    <label class="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" v-model="item.realizado" :disabled="!puedeEditar" @change="cambiarEstadoRealizadoItem(item)" class="sr-only peer">
                      <div class="w-9 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                    <span :class="['text-[10px] font-bold px-2 py-0.5 rounded', item.realizado ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800']">
                      {{ item.realizado ? 'REALIZADO' : 'PENDIENTE' }}
                    </span>
                    <!-- Reporte del técnico CRTG desde la app (2026-11-17) -->
                    <span v-if="item.crtg_estado" :title="'Reportado por ' + (item.crtg_por || 'CRTG') + (item.crtg_obs ? ' · ' + item.crtg_obs : '')"
                      :class="['inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded border', item.crtg_estado === 'REALIZADO' ? 'bg-blue-50 text-blue-800 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200']">
                      <img src="icons/logo-crtg.png" class="h-3">{{ item.crtg_estado === 'REALIZADO' ? 'Hecho' : 'No hecho' }}</span>
                  </div>
                </td>
                <td v-if="isAdmin" class="p-2.5 text-center">
                  <button v-if="!programaCerrado(progSelect)" @click="eliminarItemPrograma(item.id)" class="text-rose-500 hover:text-rose-700 p-1" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                  <i v-else class="fa-solid fa-lock text-slate-300" title="Programa cerrado"></i>
                </td>
              </tr>
            </tbody>
          </table>
          </div>
          <div v-if="obtenerItemsPrograma(progSelect.id).length === 0" class="text-center p-10 text-slate-400 font-bold">No hay equipos asignados a este programa de mantención.</div>
        </div>

        <!-- CONTENIDO VISTA TABLA SEPARADA POR NAVES (REPARACIÓN) -->
        <div v-else-if="progSelect.carpeta === 'REPARACION' && vistaProgramaMode === 'tabla'" class="flex-grow overflow-y-auto">
        <p class="text-[11px] text-slate-500 mb-2"><i class="fa-solid fa-circle-info mr-1"></i>Cada equipo va en la nave donde <b>está hoy</b> o donde <b>se reparó</b> (no la planificada al inicio). Los que aún no entran van en <b>Por ingresar</b>; los no programados, al lado.</p>
        <!-- 2026-12-21: INDICADORES del programa de reparación -->
        <div v-if="indicRep" class="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2 mb-4 text-xs">
          <div class="rounded-xl border border-emerald-300 bg-emerald-50 p-2.5"><p class="text-[9px] font-bold uppercase text-emerald-700">Cumplimiento</p><p class="text-2xl font-black text-emerald-700">{{ indicRep.prog.pct }}%</p><p class="text-[10px] text-emerald-800">{{ indicRep.prog.reparados }} de {{ indicRep.prog.total }} programados</p></div>
          <div class="rounded-xl border border-slate-300 bg-white p-2.5"><p class="text-[9px] font-bold uppercase text-slate-500">Programados</p><p class="text-2xl font-black text-slate-800">{{ indicRep.prog.total }}</p><p class="text-[10px] text-slate-500">{{ indicRep.prog.enTaller }} en taller · {{ indicRep.prog.porIngresar }} por ingresar</p></div>
          <div class="rounded-xl border border-violet-300 bg-violet-50 p-2.5"><p class="text-[9px] font-bold uppercase text-violet-700">No programados</p><p class="text-2xl font-black text-violet-700">{{ indicRep.noProg.total }}</p><p class="text-[10px] text-violet-800">{{ indicRep.noProg.reparados }} reparados · {{ indicRep.noProg.enTaller }} en taller</p></div>
          <div class="rounded-xl border border-sky-300 bg-sky-50 p-2.5"><p class="text-[9px] font-bold uppercase text-sky-700">Pasaron por el taller</p><p class="text-2xl font-black text-sky-700">{{ indicRep.general.pasaron }}</p><p class="text-[10px] text-sky-800">{{ indicRep.general.enTaller }} adentro ahora</p></div>
          <div class="rounded-xl border border-amber-300 bg-amber-50 p-2.5"><p class="text-[9px] font-bold uppercase text-amber-700">Días promedio en taller</p><p class="text-2xl font-black text-amber-700">{{ indicRep.general.promDias ?? '—' }}</p><p class="text-[10px] text-amber-800">prog. {{ indicRep.prog.promDias ?? '—' }} · no prog. {{ indicRep.noProg.promDias ?? '—' }}</p></div>
          <div class="rounded-xl border border-rose-300 bg-rose-50 p-2.5"><p class="text-[9px] font-bold uppercase text-rose-700">Más demorado</p><p class="text-lg font-black text-rose-700">{{ indicRep.general.mayor ? 'AFI ' + indicRep.general.mayor.afi : '—' }}</p><p class="text-[10px] text-rose-800">{{ indicRep.general.mayor ? indicRep.general.mayor.dias + ' días' + (indicRep.general.mayor.abierta ? ' (sigue adentro)' : '') : '' }}</p></div>
          <div class="rounded-xl border border-slate-300 bg-white p-2.5"><p class="text-[9px] font-bold uppercase text-slate-500">Reingresos</p><p class="text-2xl font-black text-slate-800">{{ indicRep.general.reingresos.length }}</p><p class="text-[10px] text-slate-500 truncate" :title="indicRep.general.reingresos.map(x => 'AFI ' + x.afi + ' (' + x.n + ' veces)').join(', ')">{{ indicRep.general.reingresos.map(x => x.afi + '×' + x.n).join(' · ') || 'ninguno' }}</p></div>
          <div class="rounded-xl border border-slate-300 bg-white p-2.5"><p class="text-[9px] font-bold uppercase text-slate-500">Promedio por nave (días)</p>
            <div class="mt-1 flex flex-wrap gap-1"><span v-for="n in indicRep.porNave" :key="n.nave" class="px-1.5 py-0.5 rounded bg-slate-100 font-bold text-[10px]" :title="n.n + ' salida(s)'">{{ n.nave.replace('NAVE ', 'N') }}: {{ n.prom }}</span><span v-if="!indicRep.porNave.length" class="text-slate-400">—</span></div></div>
        </div>
        <div class="flex flex-col xl:flex-row gap-4 items-start">
        <div class="flex-1 min-w-0 w-full space-y-6">
          <template v-for="n_nave in NAVES_REAL" :key="n_nave">
            <div v-if="n_nave !== 'POR INGRESAR' || itemsNaveReal(progSelect.id, n_nave).length" class="space-y-2 border rounded-xl p-3 bg-slate-50/50 shadow-sm">
              <div class="bg-slate-800 text-white px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase flex justify-between items-center">
                <span><i class="fa-solid fa-warehouse mr-1.5 text-amber-400"></i> {{ n_nave }}</span>
                <span class="text-[10px] font-mono bg-white/20 px-2 py-0.5 rounded">{{ itemsNaveReal(progSelect.id, n_nave).length }} equipos</span>
              </div>
              <p v-if="!itemsNaveReal(progSelect.id, n_nave).length" class="text-center text-slate-400 text-xs py-3 bg-white rounded-lg border border-dashed">Sin equipos del programa en esta nave.</p>
              <table v-else class="w-full text-left text-xs whitespace-nowrap bg-white rounded-lg overflow-hidden border">
                <thead class="bg-slate-100 text-slate-700 uppercase text-[10px]">
                  <tr>
                    <th class="p-2.5">EQUIPO AFI</th>
                    <th class="p-2.5">TIPO EQUIPO</th>
                    <th class="p-2.5">MARCA</th>
                    <th class="p-2.5">MODELO</th>
                    <th class="p-2.5">TIPO TRABAJO</th>
                    <th class="p-2.5">CONDICIÓN</th>
                    <th class="p-2.5">FECHA INICIO</th>
                    <th class="p-2.5">FECHA FIN</th>
                    <th class="p-2.5">ESTADO (ON/OFF)</th>
                    <th class="p-2.5" title="Entrada a la nave (si entró varias veces, la primera)">INGRESO</th>
                    <th class="p-2.5">SALIDA</th>
                    <th class="p-2.5 text-center" title="Días en el taller (suma de todas las entradas; si sigue adentro, hasta hoy)">DÍAS TALLER</th>
                    <th class="p-2.5">TALLER</th>
                    <th v-if="puedeEditar" class="p-2.5 text-center">ACCIONES</th>
                  </tr>
                </thead>
                <tbody class="divide-y text-[11px]">
                  <tr v-for="item in itemsNaveReal(progSelect.id, n_nave)" :key="item.id" :class="item.realizado ? 'bg-emerald-50/50' : 'hover:bg-slate-50'">
                    <td class="p-2.5"><span class="font-bold text-amber-700 cursor-pointer hover:underline" @click="verDetallePorAfiString(item.afi)">AFI {{ item.afi }}</span>
                      <details v-if="textoReportesItem(item)" class="mt-0.5 max-w-[340px] whitespace-normal">
                        <summary class="cursor-pointer text-[9px] font-semibold text-indigo-700" title="Reportes del Historial (intervención mecánica) unidos a este equipo"><i class="fa-solid fa-file-lines mr-0.5"></i>{{ textoReportesItem(item) }}</summary>
                        <div class="mt-1 space-y-1">
                          <div v-for="r in detalleReportesItem(item)" :key="r.id" :class="['rounded border px-2 py-1 text-[10px] leading-snug', r.terminado ? 'bg-emerald-50 border-emerald-200' : 'bg-indigo-50 border-indigo-200']">
                            <b>{{ formatDateForDisplay(r.fecha) }}</b><span v-if="r.folio"> · Folio {{ r.folio }}</span><span v-if="r.ot"> · OT {{ r.ot }}</span><span v-if="r.terminado" class="ml-1 px-1 rounded bg-emerald-600 text-white text-[8px] font-bold">TERMINADA</span>
                            <a v-if="r.link" :href="r.link" target="_blank" rel="noopener" class="ml-1 text-rose-600" title="Ver hoja escaneada"><i class="fa-solid fa-file-pdf"></i></a>
                            <span class="block text-slate-700 font-semibold">{{ r.causa }}</span>
                            <span v-if="r.descripcion" class="block text-slate-500">{{ r.descripcion.length > 160 ? r.descripcion.slice(0, 160) + '…' : r.descripcion }}</span>
                            <span v-if="r.mecanicos" class="block text-slate-400"><i class="fa-solid fa-user-gear"></i> {{ r.mecanicos }}<template v-if="r.horas"> · {{ r.horas }}</template></span>
                          </div>
                        </div>
                      </details></td>
                    <td class="p-2.5 font-semibold text-slate-800">{{ obtenerDetalleEquipoPorAfi(item.afi, 'tipo') }}</td>
                    <td class="p-2.5 text-slate-600">{{ obtenerDetalleEquipoPorAfi(item.afi, 'marca') }}</td>
                    <td class="p-2.5 text-slate-600">{{ obtenerDetalleEquipoPorAfi(item.afi, 'modelo') }}</td>
                    <td class="p-2.5 font-semibold text-slate-700">{{ item.tipo }}</td>
                    <td class="p-2.5"><span class="px-2 py-0.5 rounded font-bold text-[10px] bg-blue-100 text-blue-800">{{ item.condicion || 'Arriendo' }}</span></td>
                    <td class="p-2.5 font-mono font-bold text-indigo-900 bg-indigo-50/50">
                      <input type="date" :value="fechaVisible(item, 'fecha_inicio')" @input="cambiarFechaBorrador(item, 'fecha_inicio', $event)" :disabled="!puedeEditar" :title="errorFecha(item, 'fecha_inicio') || (fechaPendiente(item, 'fecha_inicio') ? 'Sin guardar: presiona Guardar fechas' : '')" :class="['p-1 border rounded text-xs font-mono font-bold', claseFechaBorrador(item, 'fecha_inicio')]">
                      <span v-if="errorFecha(item, 'fecha_inicio')" class="block mt-0.5 text-[9px] font-bold text-rose-600 whitespace-normal">{{ errorFecha(item, 'fecha_inicio') }}</span>
                    </td>
                    <td class="p-2.5 font-mono font-bold text-emerald-800 bg-emerald-50/50">
                      <input type="date" :value="fechaVisible(item, 'fecha_fin')" @input="cambiarFechaBorrador(item, 'fecha_fin', $event)" :disabled="!puedeEditar" :title="errorFecha(item, 'fecha_fin') || (fechaPendiente(item, 'fecha_fin') ? 'Sin guardar: presiona Guardar fechas' : '')" :class="['p-1 border rounded text-xs font-mono font-bold', claseFechaBorrador(item, 'fecha_fin')]">
                      <span v-if="errorFecha(item, 'fecha_fin')" class="block mt-0.5 text-[9px] font-bold text-rose-600 whitespace-normal">{{ errorFecha(item, 'fecha_fin') }}</span>
                    </td>
                    <td class="p-2.5">
                      <div class="flex items-center gap-3">
                        <label class="relative inline-flex items-center cursor-pointer">
                          <input type="checkbox" v-model="item.realizado" :disabled="!puedeEditar" @change="cambiarEstadoRealizadoItem(item)" class="sr-only peer">
                          <div class="w-9 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                        </label>
                        <span :class="['text-[10px] font-bold px-2 py-0.5 rounded', item.realizado ? 'bg-emerald-100 text-emerald-800' : itemEnProceso(item) ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600']">
                          {{ item.realizado ? 'REPARADO (ON)' : itemEnProceso(item) ? 'EN PROCESO' : 'PENDIENTE (OFF)' }}
                        </span>
                      </div>
                    </td>
                    <td class="p-2.5 font-mono">{{ fDia(estadiaItem(item).ingreso) || '—' }}</td>
                    <td class="p-2.5 font-mono">{{ estadiaItem(item).n ? (estadiaItem(item).abierta ? 'en taller' : fDia(estadiaItem(item).salida)) : '—' }}</td>
                    <td class="p-2.5 text-center"><span v-if="estadiaItem(item).n" :class="['px-2 py-0.5 rounded-full font-black text-[11px]', estadiaItem(item).abierta ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700']" :title="estadiaItem(item).entradas.map(e => fDia(e.ing) + ' → ' + (e.sal ? fDia(e.sal) : 'hoy') + ' · ' + e.dias + ' d · ' + e.nave).join(' | ')">{{ estadiaItem(item).total }} d<template v-if="estadiaItem(item).n > 1"> · {{ estadiaItem(item).n }} entradas</template></span><span v-else class="text-slate-300">—</span></td>
                    <td class="p-2.5"><span :class="['text-[10px] font-bold px-2 py-0.5 rounded-full border', ESTILO_ESTADO[estadoItemTaller(item)]]">{{ tallerDeItem(item) }}</span>
                      <div v-if="avanceDeItem(item)" class="mt-1 flex items-center gap-1.5 min-w-[120px]" :title="avanceDeItem(item).done + ' de ' + avanceDeItem(item).total + ' ítems de la OT terminados'">
                        <div class="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden"><div :class="['h-2 rounded-full', colorAvance(avanceDeItem(item).pct)]" :style="{ width: avanceDeItem(item).pct + '%' }"></div></div>
                        <span :class="['text-[11px] font-black w-9 text-right', textoAvance(avanceDeItem(item).pct)]">{{ avanceDeItem(item).pct }}%</span>
                        <button v-if="avanceDeItem(item).done || textoReportesItem(item)" @click="abrirPDFItem(item)" class="text-rose-600 hover:text-rose-800" title="PDF de las intervenciones hechas"><i class="fa-solid fa-file-pdf"></i></button>
                      </div></td>
                    <td v-if="puedeEditar" class="p-2.5 text-center whitespace-nowrap">
                      <button @click="abrirEditarItemPrograma(item)" class="text-blue-600 hover:text-blue-800 p-1" title="Editar"><i class="fa-solid fa-pen-to-square"></i></button>
                      <button v-if="isAdmin" @click="eliminarItemPrograma(item.id)" class="text-rose-500 hover:text-rose-700 p-1" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>
        <!-- 2026-12-18: NO PROGRAMADOS (entraron al taller sin estar en el programa) · al lado de las naves -->
        <aside class="w-full xl:w-80 shrink-0 border-2 border-violet-200 rounded-xl bg-violet-50/50 p-3 space-y-2 xl:sticky xl:top-0">
          <div class="bg-violet-700 text-white px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase flex justify-between items-center">
            <span><i class="fa-solid fa-circle-plus mr-1.5 text-violet-200"></i>No programados</span>
            <span class="text-[10px] font-mono bg-white/20 px-2 py-0.5 rounded">{{ noProgramadosProg.length }}</span>
          </div>
          <div v-for="x in noProgramadosProg" :key="x.r.id" class="bg-white border border-violet-200 rounded-lg px-2.5 py-2 text-xs flex items-center gap-2">
            <div class="flex-1 min-w-0"><b class="font-mono text-amber-700">AFI {{ x.r.afi }}</b> <span class="text-slate-500 truncate">{{ x.eq ? x.eq.tipo : '' }}</span>
              <div class="text-[10px] text-slate-500">{{ x.nave }} · {{ formatDateForDisplay(String(x.r.fecha_ingreso || '').slice(0, 10)) }}{{ x.listo && x.r.fecha_salida ? ' → ' + formatDateForDisplay(String(x.r.fecha_salida).slice(0, 10)) : '' }} · <b class="text-slate-700">{{ estadiaNP(x.r.afi).total }} d{{ estadiaNP(x.r.afi).n > 1 ? ' (' + estadiaNP(x.r.afi).n + ' entradas)' : '' }}</b></div></div>
            <span :class="['px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap', x.listo ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800']">{{ x.listo ? 'REPARADO' : (ETIQUETA_ESTADO[x.r.estado] || x.r.estado) }}</span>
            <button @click="abrirPDFRep(x.r)" class="text-rose-600 px-1" title="PDF de la reparación"><i class="fa-solid fa-file-pdf"></i></button>
          </div>
          <p v-if="!noProgramadosProg.length" class="text-center text-slate-400 text-xs py-3">Sin equipos no programados en la vigencia.</p>
        </aside>
        </div>
        </div>

        <!-- INTERFERENCIAS DIARIAS (REPARACIÓN) · 2026-11-23 -->
        <interferencias-programa v-else-if="progSelect.carpeta === 'REPARACION' && vistaProgramaMode === 'interferencias'" :prog="progSelect"></interferencias-programa>

        <!-- CONTENIDO VISTA CALENDARIO / GANTT (REPARACIÓN) -->
        <div v-else-if="progSelect.carpeta === 'REPARACION' && vistaProgramaMode === 'calendario'" class="flex-grow overflow-auto p-3 bg-slate-50 border rounded-xl space-y-6">
          <template v-for="n_nave in NAVES_REAL" :key="n_nave">
            <div v-if="n_nave !== 'POR INGRESAR' || itemsNaveReal(progSelect.id, n_nave).length" class="space-y-2">
              <div class="text-xs font-extrabold text-slate-800 bg-blue-100 border border-blue-300 px-3 py-1.5 rounded-md uppercase flex items-center justify-between">
                <span><i class="fa-solid fa-warehouse mr-1.5 text-blue-700"></i> {{ n_nave }}</span>
                <span class="text-[10px] font-mono text-blue-900">{{ itemsNaveReal(progSelect.id, n_nave).length }} equipos asignados</span>
              </div>

              <div class="overflow-x-auto border rounded-lg bg-white shadow-sm">
                <table class="w-full text-[10px] border-collapse">
                  <thead>
                    <tr class="bg-slate-800 text-white text-center">
                      <th class="p-2 border border-slate-700 w-24">TIPO EQUIPO</th>
                      <th class="p-2 border border-slate-700 w-16">AFI</th>
                      <th class="p-2 border border-slate-700 w-20">CONDICIÓN</th>
                      <th class="p-2 border border-slate-700 w-20">INICIO</th>
                      <th class="p-2 border border-slate-700 w-20">FIN</th>
                      <th v-for="diaObj in generarDiasDelPrograma(progSelect)" :key="diaObj.fechaStr" class="border border-slate-700 px-0.5 py-1 w-7 text-[9px] font-mono" :title="diaObj.fechaStr">
                        <span class="block opacity-70">{{ diaObj.letraDia }}</span>
                        <span class="block font-bold text-amber-300">{{ diaObj.numDia }}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y">
                    <tr v-for="item in itemsNaveReal(progSelect.id, n_nave)" :key="item.id" class="hover:bg-slate-50">
                      <td class="p-2 border font-semibold text-slate-800 bg-slate-50 truncate max-w-[100px]">{{ obtenerDetalleEquipoPorAfi(item.afi, 'tipo') }}</td>
                      <td class="p-2 border font-bold text-amber-700 bg-amber-50/50">AFI {{ item.afi }}</td>
                      <td class="p-2 border text-slate-700">{{ item.condicion || 'Arriendo' }}</td>
                      <td class="p-2 border font-mono font-bold text-slate-700">{{ formatDateForDisplay(item.fecha_inicio) }}</td>
                      <td class="p-2 border font-mono font-bold text-slate-700">{{ formatDateForDisplay(item.fecha_fin) }}</td>
                      <td v-for="diaObj in generarDiasDelPrograma(progSelect)" :key="diaObj.fechaStr" 
                          :class="['border border-slate-200 text-center transition-colors', esFechaEnRangoEquipo(diaObj.fechaStr, item.fecha_inicio, item.fecha_fin) ? (item.realizado ? 'bg-emerald-500' : 'bg-purple-500 shadow-inner') : 'bg-white hover:bg-slate-100']"
                          :title="'AFI ' + item.afi + ' - ' + diaObj.fechaStr">
                        <span v-if="esFechaEnRangoEquipo(diaObj.fechaStr, item.fecha_inicio, item.fecha_fin)" class="text-white text-[8px] font-bold">●</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>
        </div>

        <!-- CONTENIDO VISTA CALENDARIO / GANTT (MANTENCIÓN) -->
        <div v-else-if="progSelect.carpeta === 'MANTENCION' && vistaProgramaMode === 'calendario'" class="flex-grow overflow-auto p-3 bg-slate-50 border rounded-xl space-y-3">
          <div class="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-600">
            <span class="flex items-center gap-1"><span class="inline-block w-3 h-3 rounded-sm bg-purple-500"></span> Programado</span>
            <span class="flex items-center gap-1"><span class="inline-block w-3 h-3 rounded-sm bg-rose-600"></span> Atrasado (pendiente)</span>
            <span class="flex items-center gap-1"><span class="inline-block w-3 h-3 rounded-sm bg-emerald-500"></span> Realizado</span>
            <span class="flex items-center gap-1"><span class="inline-block w-3 h-3 rounded-sm border-2 border-amber-500 bg-amber-50"></span> Programado, realizado otro día</span>
            <span class="flex items-center gap-1"><span class="inline-block w-3 h-3 rounded-sm bg-sky-200"></span> Hoy</span>
          </div>
          <div class="overflow-x-auto border rounded-lg bg-white shadow-sm">
            <table class="w-full text-[10px] border-collapse">
              <thead>
                <tr class="bg-indigo-900 text-white text-center">
                  <th class="p-2 border border-indigo-800 w-24">TIPO EQUIPO</th>
                  <th class="p-2 border border-indigo-800 w-16">AFI</th>
                  <th class="p-2 border border-indigo-800 w-24">MARCA / MODELO</th>
                  <th class="p-2 border border-indigo-800 w-20">PROGRAMADA</th>
                  <th class="p-2 border border-indigo-800 w-20">REALIZADA</th>
                  <th v-for="diaObj in generarDiasDelPrograma(progSelect)" :key="diaObj.fechaStr" :class="['border border-indigo-800 px-0.5 py-1 w-7 text-[9px] font-mono', diaObj.fechaStr === hoyStr() ? 'bg-sky-600' : '']" :title="diaObj.fechaStr">
                    <span class="block opacity-70">{{ diaObj.letraDia }}</span>
                    <span class="block font-bold text-amber-300">{{ diaObj.numDia }}</span>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y">
                <tr v-for="item in obtenerItemsPrograma(progSelect.id)" :key="item.id" class="hover:bg-slate-50">
                  <td class="p-2 border font-semibold text-slate-800 bg-slate-50 truncate max-w-[110px]">{{ obtenerDetalleEquipoPorAfi(item.afi, 'tipo') }}</td>
                  <td class="p-2 border font-bold text-amber-700 bg-amber-50/50 cursor-pointer hover:underline whitespace-nowrap" @click="verDetallePorAfiString(item.afi)">AFI {{ item.afi }}</td>
                  <td class="p-2 border text-slate-600 truncate max-w-[120px]">{{ obtenerDetalleEquipoPorAfi(item.afi, 'marca') }} {{ obtenerDetalleEquipoPorAfi(item.afi, 'modelo') }}</td>
                  <td class="p-2 border font-mono font-bold text-indigo-900 whitespace-nowrap">{{ formatDateForDisplay(item.fecha_programada) }}</td>
                  <td class="p-2 border font-mono font-bold whitespace-nowrap" :class="item.realizado ? 'text-emerald-700' : 'text-slate-300'">{{ item.realizado ? formatDateForDisplay(item.fecha_fin) : '-' }}</td>
                  <td v-for="diaObj in generarDiasDelPrograma(progSelect)" :key="diaObj.fechaStr"
                      :class="['border border-slate-200 text-center', {
                        'bg-purple-500': celdaGanttMant(item, diaObj.fechaStr) === 'prog',
                        'bg-rose-600': celdaGanttMant(item, diaObj.fechaStr) === 'atrasado',
                        'bg-emerald-500': celdaGanttMant(item, diaObj.fechaStr) === 'hecho',
                        'bg-amber-50 border-2 border-amber-500': celdaGanttMant(item, diaObj.fechaStr) === 'reprog',
                        'bg-sky-100': !celdaGanttMant(item, diaObj.fechaStr) && diaObj.fechaStr === hoyStr(),
                        'bg-white': !celdaGanttMant(item, diaObj.fechaStr) && diaObj.fechaStr !== hoyStr()
                      }]"
                      :title="'AFI ' + item.afi + ' - ' + diaObj.fechaStr">
                    <span v-if="celdaGanttMant(item, diaObj.fechaStr) === 'hecho'" class="text-white text-[9px] font-bold">✓</span>
                    <span v-else-if="celdaGanttMant(item, diaObj.fechaStr) === 'prog'" class="text-white text-[8px] font-bold">●</span>
                    <span v-else-if="celdaGanttMant(item, diaObj.fechaStr) === 'atrasado'" class="text-white text-[9px] font-bold">!</span>
                    <span v-else-if="celdaGanttMant(item, diaObj.fechaStr) === 'reprog'" class="text-amber-700 text-[8px] font-bold">P</span>
                  </td>
                </tr>
                <tr v-if="!obtenerItemsPrograma(progSelect.id).length"><td :colspan="5 + generarDiasDelPrograma(progSelect).length" class="p-8 text-center text-slate-400 font-bold">No hay equipos asignados a este programa de mantención.</td></tr>
              </tbody>
            </table>
          </div>
          <p v-if="itemsMantFueraDeGantt(progSelect.id).length" class="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
            <i class="fa-solid fa-triangle-exclamation"></i> {{ itemsMantFueraDeGantt(progSelect.id).length }} equipo(s) tienen fecha programada fuera de la vigencia del programa y no se ven en el calendario:
            <b>{{ itemsMantFueraDeGantt(progSelect.id).map(i => 'AFI ' + i.afi).join(', ') }}</b>
          </p>
        </div>

        <!-- TABLA AISLADA: EQUIPOS FUERA DEL RANGO / NO PROGRAMADOS (SOLO REPARACIÓN) -->
        <div v-if="progSelect.carpeta === 'REPARACION' && obtenerItemsFueraDeRangoPrograma(progSelect.id).length > 0" class="mt-6 border-2 border-dashed border-amber-300 rounded-xl p-4 bg-amber-50/40 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="font-extrabold text-amber-900 text-xs flex items-center gap-2">
              <i class="fa-solid fa-triangle-exclamation text-amber-600"></i> Tabla Aislada: Equipos fuera de vigencia del programa / No programados
            </h4>
            <span class="text-[10px] font-mono bg-amber-200 text-amber-900 px-2 py-0.5 rounded font-bold">{{ obtenerItemsFueraDeRangoPrograma(progSelect.id).length }} equipos</span>
          </div>
          <table class="w-full text-left text-xs bg-white rounded-lg overflow-hidden border">
            <thead class="bg-amber-100 text-amber-900 uppercase text-[10px]">
              <tr>
                <th class="p-2">EQUIPO AFI</th>
                <th class="p-2">TIPO EQUIPO</th>
                <th class="p-2">NAVE</th>
                <th class="p-2">FECHA INICIO</th>
                <th class="p-2">FECHA FIN</th>
                <th class="p-2">ESTADO</th>
                <th v-if="isAdmin" class="p-2 text-center">ACCIONES</th>
              </tr>
            </thead>
            <tbody class="divide-y text-[11px]">
              <tr v-for="item in obtenerItemsFueraDeRangoPrograma(progSelect.id)" :key="item.id" class="bg-amber-50/30">
                <td class="p-2 font-bold text-amber-800">AFI {{ item.afi }}</td>
                <td class="p-2">{{ obtenerDetalleEquipoPorAfi(item.afi, 'tipo') }}</td>
                <td class="p-2 font-bold">{{ item.nave || 'NAVE 1' }}</td>
                <td class="p-2 font-mono">{{ formatDateForDisplay(item.fecha_inicio) }}</td>
                <td class="p-2 font-mono">{{ formatDateForDisplay(item.fecha_fin) }}</td>
                <td class="p-2"><span class="px-2 py-0.5 rounded font-bold text-[10px] bg-amber-200 text-amber-900">Fuera de rango programa</span></td>
                <td v-if="isAdmin" class="p-2 text-center">
                  <button @click="eliminarItemPrograma(item.id)" class="text-rose-500 hover:text-rose-700 p-1"><i class="fa-solid fa-trash"></i></button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

      </template>
      <div v-else class="flex-grow flex flex-col items-center justify-center text-slate-400 space-y-4">
        <i class="fa-solid fa-calendar-days text-6xl opacity-20"></i>
        <p class="font-bold">Selecciona un Programa desde el menú lateral para ver su detalle.</p>
      </div>
    </div>
  </div>
</section>
`;
