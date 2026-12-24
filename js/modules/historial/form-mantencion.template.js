// Plantilla HTML del componente 'form-mantencion' (extraída del index original)
export default /* html */ `
      <div v-if="showFormMantencionModal" class="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div :class="['bg-white rounded-2xl shadow-2xl border w-full flex flex-col overflow-hidden', hayDoc ? 'max-w-[98vw] h-[95vh]' : 'max-w-5xl max-h-[95vh]']">
          <div class="px-6 py-4 border-b flex items-center justify-between bg-slate-800 text-white">
            <h3 class="text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-wrench text-amber-400"></i> {{ isEditingMantencion ? 'Editar Mantención' : 'Registrar Nueva Mantención' }}
              <span v-if="enCola" class="ml-2 bg-amber-500 text-slate-950 text-[11px] font-extrabold px-2 py-0.5 rounded-full">Pendiente {{ colaPos + 1 }} de {{ colaIds.length }} · falta: {{ faltaEnRegistro(formMant).join(', ') || 'nada' }}</span>
            </h3>
            <div class="flex items-center gap-3">
              <button v-if="urlDoc" @click="docVisible = !docVisible" class="text-xs font-bold bg-slate-700 hover:bg-slate-600 px-2.5 py-1 rounded-lg"><i :class="['fa-solid', docVisible ? 'fa-eye-slash' : 'fa-file-lines']"></i> {{ docVisible ? 'Ocultar hoja' : 'Ver hoja al lado' }}</button>
              <button @click="enCola ? salirCola() : (showFormMantencionModal = false)" class="text-slate-300 hover:text-white"><i class="fa-solid fa-xmark text-lg"></i></button>
            </div>
          </div>
          <div class="flex-grow min-h-0 flex flex-col lg:flex-row">
          <!-- HOJA AL LADO -->
          <div v-if="hayDoc" class="lg:w-1/2 h-[42vh] lg:h-auto shrink-0 border-b lg:border-b-0 lg:border-r flex flex-col bg-slate-300">
            <div class="flex items-center gap-2 px-3 py-1.5 bg-slate-700 text-white text-[11px]">
              <i class="fa-solid fa-file-pdf text-rose-300"></i><b class="flex-1 truncate">Hoja escaneada</b>
              <template v-if="docEsImagen">
                <button @click="zoomImg = Math.max(0.4, zoomImg - 0.2)" class="px-1.5 hover:text-amber-300" title="Alejar"><i class="fa-solid fa-magnifying-glass-minus"></i></button>
                <span class="font-mono">{{ Math.round(zoomImg * 100) }}%</span>
                <button @click="zoomImg = Math.min(4, zoomImg + 0.2)" class="px-1.5 hover:text-amber-300" title="Acercar"><i class="fa-solid fa-magnifying-glass-plus"></i></button>
                <button @click="girarImg" class="px-1.5 hover:text-amber-300" title="Girar"><i class="fa-solid fa-rotate-right"></i></button>
              </template>
              <span v-else class="text-slate-300 hidden md:inline">Zoom y girar: en la barra del visor</span>
              <a :href="urlDoc" target="_blank" rel="noopener" class="px-1.5 hover:text-amber-300" title="Abrir en otra pestaña"><i class="fa-solid fa-up-right-from-square"></i></a>
            </div>
            <iframe v-if="!docEsImagen" :src="srcDoc" :key="srcDoc" class="flex-1 w-full bg-white border-0" title="Hoja escaneada"></iframe>
            <div v-else class="flex-1 overflow-auto bg-slate-200 p-2">
              <img :src="urlDoc" :style="{ transform: 'rotate(' + rotImg + 'deg)', width: (zoomImg * 100) + '%', transformOrigin: 'center center' }" class="max-w-none mx-auto shadow transition-transform" alt="Hoja">
            </div>
          </div>
          <div class="p-6 overflow-y-auto space-y-5 text-xs flex-1 min-h-0">
            <!-- ADJUNTO DE DOCUMENTO -->
<div class="bg-slate-50 p-4 rounded-xl border space-y-2">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <label class="block font-bold text-slate-700">Adjuntar Documento / PDF / Factura</label>
    <label class="flex items-center gap-1.5 font-semibold text-indigo-800" title="Lee lo impreso de la hoja: tipo de hoja, N° de folio, si trae ART u OC. La letra a mano se completa a mano."><input type="checkbox" v-model="leerAlAdjuntar"> <i class="fa-solid fa-wand-magic-sparkles"></i> Leer el documento al adjuntar</label>
  </div>
  <input type="file" @change="subirArchivoHistorial" accept=".pdf,image/*" class="w-full text-xs file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100">
  <p v-if="formMant.linkDrive" class="text-[10px] text-emerald-700 font-bold">
    <i class="fa-solid fa-check"></i> Archivo ya adjunto y vinculado correctamente.
    <a :href="formMant.linkDrive" target="_blank" rel="noopener" class="underline ml-1">Ver</a>
  </p>
  <!-- 2026-12-14: ART y BLOQUEO DE EQUIPO por separado (también se separan solos del PDF completo al leerlo) -->
  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2" data-docs-aparte>
    <div v-for="d in [{ campo: 'linkArt', t: 'ART', i: 'fa-clipboard-check', c: 'amber' }, { campo: 'linkBloqueo', t: 'Bloqueo de equipo', i: 'fa-lock', c: 'rose' }]" :key="d.campo"
      :class="['rounded-lg border p-2 flex items-center gap-2', formMant[d.campo] ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200']" :data-doc="d.campo">
      <i :class="['fa-solid', d.i, formMant[d.campo] ? 'text-emerald-600' : 'text-slate-400']"></i>
      <span class="font-bold text-slate-700 text-[11px]">{{ d.t }}</span>
      <template v-if="formMant[d.campo]">
        <a :href="formMant[d.campo]" target="_blank" rel="noopener" class="text-[11px] font-bold text-emerald-700 underline">Ver / descargar</a>
        <button type="button" @click="quitarDocAparte(d.campo)" class="ml-auto text-[11px] text-rose-600 hover:underline" title="Quitar"><i class="fa-solid fa-xmark"></i></button>
      </template>
      <label class="ml-auto text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded cursor-pointer whitespace-nowrap">
        <i class="fa-solid fa-upload mr-0.5"></i>{{ formMant[d.campo] ? 'Cambiar' : 'Subir' }}
        <input type="file" accept=".pdf,image/*" class="hidden" @change="subirDocAparte($event, d.campo)">
      </label>
    </div>
  </div>
  <p class="text-[10px] text-slate-500">Si subes el PDF completo arriba (hoja + ART + bloqueo) y está marcado "Leer el documento", el ART y el bloqueo se separan solos. El PDF completo queda con todo.
    <button v-if="formMant.linkDrive && (!formMant.linkArt || !formMant.linkBloqueo)" type="button" @click="separarDelAdjunto" :disabled="!!separandoDocs" class="ml-1 font-bold text-indigo-700 underline disabled:opacity-50" data-separar-adjunto><i class="fa-solid fa-scissors"></i> Separar ART y bloqueo del PDF ya adjunto</button></p>
  <p v-if="separandoDocs" class="text-[11px] text-indigo-700 font-bold"><i class="fa-solid fa-spinner fa-spin"></i> {{ separandoDocs }}</p>
  <!-- 2026-12-14: si no se reconoció la hoja, se indican las páginas a mano -->
  <div v-if="formMant.linkDrive && (!formMant.linkArt || !formMant.linkBloqueo)" class="flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50 border rounded-lg p-2" data-separar-manual>
    <span class="font-bold text-slate-600"><i class="fa-solid fa-scissors"></i> Separar a mano del PDF completo · páginas:</span>
    <label v-if="!formMant.linkArt" class="flex items-center gap-1">ART <input v-model="pagsManual.art" placeholder="ej. 2" class="w-16 border rounded px-1.5 py-0.5 font-mono"></label>
    <label v-if="!formMant.linkBloqueo" class="flex items-center gap-1">Bloqueo <input v-model="pagsManual.bloqueo" placeholder="ej. 3-4" class="w-16 border rounded px-1.5 py-0.5 font-mono"></label>
    <button type="button" @click="separarManual" :disabled="!!separandoDocs" class="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold disabled:opacity-50">Separar</button>
  </div>
  <p v-if="lecturaForm.estado" class="text-[11px] text-indigo-700 font-bold"><i class="fa-solid fa-spinner fa-spin"></i> {{ lecturaForm.estado }}</p>
  <div v-else-if="lecturaForm.resumen" class="bg-indigo-50 border border-indigo-200 rounded-lg p-2 text-[11px] space-y-0.5">
    <p class="font-bold text-indigo-900"><i class="fa-solid fa-wand-magic-sparkles"></i> Leído: {{ lecturaForm.resumen }}</p>
    <p v-if="lecturaForm.cambios.length" class="text-indigo-800">Se completó: {{ lecturaForm.cambios.join(' · ') }}</p>
    <p v-else class="text-slate-500">No había campos vacíos que completar con lo leído.</p>
    <p v-for="(a, k) in lecturaForm.avisos" :key="k" class="text-amber-800 font-semibold"><i class="fa-solid fa-triangle-exclamation"></i> {{ a }}</p>
    <p class="text-slate-500">Lo escrito a mano (horómetro, horas, mecánicos, descripción) complétalo tú.</p>
  </div>
</div>
            <!-- INFORMES PRINCIPALES -->
            <div class="bg-slate-50 p-4 rounded-xl border space-y-3">
              <h4 class="font-bold text-slate-800 uppercase">Informes Principales</h4>
              <div class="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
                <div><label class="block font-bold mb-1">AFI *</label><select v-model="formMant.afi" class="w-full p-2 border rounded-lg bg-white font-bold"><option value="">-- AFI --</option><option v-for="e in dbEquipos" :key="e.id" :value="e.afi">AFI {{ e.afi }} - {{ e.tipo }}</option></select></div>
                <!-- 2026-12-16: AFI OTROS = equipo externo: se identifica con su AFI de la empresa o un nombre (igual que en la app de mecánicos) -->
                <div v-if="esOtrosForm" class="sm:col-span-3 md:col-span-5 order-last bg-violet-50 border border-violet-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div><label class="block font-bold mb-1 text-violet-800"><i class="fa-solid fa-building mr-1"></i>AFI de la empresa o nombre del equipo *</label>
                    <input v-model="formMant.extAfi" @change="elegirExterno" list="dl-fm-externos" class="w-full p-2 border border-violet-300 rounded-lg bg-white font-bold uppercase" placeholder="Ej: SDA-12 o TORRE ESCONDIDA">
                    <datalist id="dl-fm-externos"><option v-for="x in externosForm" :key="x.afi" :value="x.afi">{{ x.descripcion }}{{ x.empresa ? ' · ' + x.empresa : '' }}</option></datalist></div>
                  <div><label class="block font-bold mb-1 text-violet-800">Empresa</label><input v-model="formMant.extEmpresa" class="w-full p-2 border rounded-lg bg-white uppercase" placeholder="Ej: CODELCO"></div>
                  <div><label class="block font-bold mb-1 text-violet-800">Tipo de equipo</label><input v-model="formMant.extDesc" class="w-full p-2 border rounded-lg bg-white uppercase" placeholder="Ej: TORRE DE ILUMINACIÓN"></div>
                  <p class="sm:col-span-3 text-[10px] text-violet-700">Es el mismo equipo externo que se crea en la app de mecánicos: si ya existe, elígelo de la lista. En el Historial aparece al principio de la línea.</p>
                </div>
                <div><label class="block font-bold mb-1">Fecha *</label><input type="date" v-model="formMant.fecha" class="w-full p-2 border rounded-lg bg-white"></div>
                <div><label class="block font-bold mb-1">Lugar</label><input type="text" v-model="formMant.lugar" list="dl-fm-lugar" class="w-full p-2 border rounded-lg bg-white" placeholder="Opcional"></div>
                <div><label class="block font-bold mb-1">{{ esPatente(formMant.afi) ? 'Kilometraje (km)' : 'Horómetro' }}</label><input type="number" step="any" v-model="formMant.horometro" :class="['w-full p-2 border rounded-lg bg-white font-mono font-bold', chequeoHorometro.nivel === 'error' ? 'border-rose-500 bg-rose-50' : chequeoHorometro.nivel === 'alerta' ? 'border-amber-500 bg-amber-50' : '']" placeholder="0">
                  <p v-if="chequeoHorometro.texto" :class="['text-[10px] mt-0.5 leading-tight', chequeoHorometro.nivel === 'error' ? 'text-rose-700 font-bold' : chequeoHorometro.nivel === 'alerta' ? 'text-amber-700 font-bold' : 'text-slate-500']"><i v-if="chequeoHorometro.nivel === 'error' || chequeoHorometro.nivel === 'alerta'" class="fa-solid fa-triangle-exclamation"></i> {{ chequeoHorometro.texto }}</p></div>
                <div>
                  <label class="block font-bold mb-1 text-indigo-700">Programa (Opcional)</label>
                  <select v-model="formMant.programaCorrespondiente" class="w-full p-2 border border-indigo-300 rounded-lg bg-indigo-50 font-bold text-indigo-900">
                    <option value="">-- Sin Programa --</option>
                    <optgroup v-if="tallerSinPrograma(formMant.afi)" :label="'En taller sin programa (no programado) · ' + tallerSinPrograma(formMant.afi).ubicacion">
                      <option v-if="tallerSinPrograma(formMant.afi).valor" :value="tallerSinPrograma(formMant.afi).valor">[REPARACION] {{ tallerSinPrograma(formMant.afi).nombre }} · NO PROGRAMADOS · AFI {{ formMant.afi }} en {{ tallerSinPrograma(formMant.afi).ubicacion }}</option>
                      <option v-else disabled value="__sin__">No hay un programa de reparación vigente para dejarlo como no programado</option>
                    </optgroup>
                    <optgroup v-if="programasDelAfi(formMant.afi).length" :label="'Programas con el AFI ' + formMant.afi">
                      <option v-for="x in programasDelAfi(formMant.afi)" :key="'a' + x.prog.id" :value="x.nombre">[{{ x.prog.carpeta || x.prog.tipo }}] {{ x.nombre }} · {{ x.etiqueta }}</option>
                    </optgroup>
                    <optgroup label="Otros programas">
                      <option v-for="p in dbProgramasCalendarios.filter(p => !programasDelAfi(formMant.afi).some(x => x.prog.id === p.id))" :key="p.id" :value="p.nombre_programa || p.mes">[{{ p.carpeta || p.tipo }}] {{ p.nombre_programa || p.mes }}</option>
                    </optgroup>
                  </select>
                  <p v-if="!formMant.programaCorrespondiente && tallerSinPrograma(formMant.afi)" class="text-[10px] text-amber-700 font-semibold mt-0.5"><i class="fa-solid fa-warehouse"></i> Este equipo está en el taller ({{ tallerSinPrograma(formMant.afi).ubicacion }}) sin programa: elige la opción "no programado" para que el reporte quede en su reparación.</p>
                  <template v-if="formMant.programaCorrespondiente && programaEsReparacion(formMant.programaCorrespondiente)">
                    <label :class="['mt-1.5 flex items-start gap-2 rounded-lg border p-2 cursor-pointer', formMant.reparacionTerminada ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-indigo-200']">
                      <input type="checkbox" v-model="formMant.reparacionTerminada" class="mt-0.5 accent-emerald-600">
                      <span class="text-[11px] leading-tight"><b :class="formMant.reparacionTerminada ? 'text-emerald-800' : 'text-slate-700'">Reparación terminada</b><br><span class="text-slate-500">Marcar solo en el reporte final: deja el equipo REPARADO en el programa. Sin marcar, el reporte se suma y el equipo sigue EN PROCESO.</span></span>
                    </label>
                  </template>
                  <p v-else-if="formMant.programaCorrespondiente" class="text-[10px] text-indigo-700 mt-0.5"><i class="fa-solid fa-link"></i> Al guardar se marca REALIZADO en el programa (fecha programada más baja pendiente).</p>
                </div>
              </div>
            </div>

            <!-- CLASIFICACIÓN Y HORAS -->
            <div class="bg-slate-50 p-4 rounded-xl border space-y-3">
              <h4 class="font-bold text-slate-800 uppercase">Clasificación & Horarios de Trabajo</h4>
              <div class="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-7 gap-3">
                <div class="md:col-span-2"><label class="block font-bold mb-1">Causa</label><select v-model="formMant.causa" class="w-full p-2 border rounded-lg bg-white font-bold"><option value="">-- Seleccionar --</option><option v-for="c in listaCausas" :key="c" :value="c">{{ c }}</option></select></div>
                <div>
                  <label class="block font-bold mb-1">Tipo de trabajo</label>
                  <select v-model="formMant.tipoMant" class="w-full p-2 border rounded-lg bg-white font-bold text-amber-900">
                    <option value="">-- Seleccionar --</option>
                    <option v-for="t in TIPOS_TRABAJO" :key="t[0]" :value="t[0]">{{ t[1] }}</option>
                  </select>
                </div>
                <div v-if="/MANTENCION|MANTENIMIENTO/i.test(formMant.causa || '')">
                  <label class="block font-bold mb-1">Mantención (horas)</label>
                  <select v-model="formMant.tipoHorasMant" class="w-full p-2 border rounded-lg bg-white font-bold text-emerald-800">
                    <option value="">-- Seleccionar --</option>
                    <option v-for="h in HORAS_MANT" :key="h[0]" :value="h[0]">{{ h[1] }}</option>
                  </select>
                </div>
                <div><label class="block font-bold mb-1">Hora Inicio</label><input type="time" v-model="formMant.horaInicio" class="w-full p-2 border rounded-lg bg-white font-mono font-bold text-sky-700"></div>
                <div><label class="block font-bold mb-1">Hora Término</label><input type="time" v-model="formMant.horaTermino" class="w-full p-2 border rounded-lg bg-white font-mono font-bold text-sky-700"></div>
                <div>
                  <label class="block font-bold mb-1 text-amber-800">Total Calculado</label>
                  <div class="w-full p-2 border rounded-lg bg-amber-50 font-mono font-bold text-amber-900 text-center">{{ calcularRestaHoras(formMant.horaInicio, formMant.horaTermino) }}</div>
                </div>
              </div>
            </div>

            <!-- 2026-12-24: ENTREGA → ADICIONALES (lo que se fue junto con el equipo) -->
            <div v-if="formMant.causa === 'ENTREGA'" class="bg-teal-50 p-4 rounded-xl border border-teal-200 space-y-3">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="font-bold text-teal-900 uppercase flex-1"><i class="fa-solid fa-boxes-packing mr-1"></i>Adicionales entregados con el equipo ({{ (formMant.adicionales || []).length }})</h4>
                <button type="button" @click="agregarAdicional()" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold"><i class="fa-solid fa-plus mr-1"></i>Agregar adicional</button>
              </div>
              <div class="flex flex-wrap gap-1">
                <button v-for="s in ADICIONALES_SUGERIDOS" :key="s" type="button" @click="agregarAdicional(s)" class="px-2 py-0.5 rounded-full border border-teal-300 bg-white text-teal-800 text-[10px] font-bold hover:bg-teal-100">+ {{ s }}</button>
              </div>
              <datalist id="dl-adicionales"><option v-for="s in ADICIONALES_SUGERIDOS" :key="s" :value="s"></option></datalist>
              <div v-for="(a, k) in formMant.adicionales" :key="k" class="grid grid-cols-12 gap-2 items-center">
                <input v-model="a.item" list="dl-adicionales" placeholder="Qué se entregó (ej. tablero, extensión 30 m…)" class="col-span-6 p-2 border rounded-lg bg-white font-semibold">
                <input v-model.number="a.cant" type="number" min="1" class="col-span-2 p-2 border rounded-lg bg-white font-mono text-center" title="Cantidad">
                <input v-model="a.obs" placeholder="Detalle / N° serie / estado" class="col-span-3 p-2 border rounded-lg bg-white">
                <button type="button" @click="quitarAdicional(k)" class="col-span-1 text-rose-600 hover:text-rose-800" title="Quitar"><i class="fa-solid fa-trash"></i></button>
              </div>
              <p v-if="!(formMant.adicionales || []).length" class="text-teal-700 text-[11px]">Sin adicionales: agrega lo que se fue junto con el equipo (botones de arriba o "Agregar adicional").</p>
            </div>

            <!-- DATOS DE LA HOJA (ART, BLOQUEO, FOLIO, CAUSA DE LA FALLA) -->
            <div class="bg-slate-50 p-4 rounded-xl border space-y-3">
              <h4 class="font-bold text-slate-800 uppercase">Datos de la hoja</h4>
              <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                <div><label class="block font-bold mb-1">N° folio</label><input type="text" v-model="formMant.numeroFolio" placeholder="Ej. 000214" class="w-full p-2 border rounded-lg bg-white font-mono font-bold"></div>
                <div><label class="block font-bold mb-1">Uso de ART</label><select v-model="formMant.usoArt" class="w-full p-2 border rounded-lg bg-white font-bold"><option value="">—</option><option value="SI">SÍ</option><option value="NO">NO</option></select></div>
                <div><label class="block font-bold mb-1">Bloqueo de equipo</label><select v-model="formMant.bloqueo" class="w-full p-2 border rounded-lg bg-white font-bold"><option value="">—</option><option value="SI">SÍ</option><option value="NO">NO</option></select></div>
                <div><label class="block font-bold mb-1">Hora falla</label><input type="time" v-model="formMant.horaFalla" class="w-full p-2 border rounded-lg bg-white font-mono font-bold text-rose-700"></div>
                <div><label class="block font-bold mb-1">Causa de la falla</label><select v-model="formMant.causaFalla" class="w-full p-2 border rounded-lg bg-white font-bold"><option value="">—</option><option v-for="c in CAUSAS_FALLA_HOJA" :key="c" :value="c">{{ c }}</option></select></div>
              </div>
            </div>

            <!-- MECÁNICOS Y DESCRIPCIÓN -->
            <div class="bg-slate-50 p-4 rounded-xl border space-y-3">
              <h4 class="font-bold text-slate-800 uppercase">Personal Técnico & Descripción</h4>
              <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div><label class="block font-bold mb-1">Mecánico 1</label><input type="text" v-model="formMant.mec1" list="dl-fm-mec" placeholder="Nombre..." class="w-full p-2 border rounded-lg bg-white"></div>
                <div><label class="block font-bold mb-1">Mecánico 2</label><input type="text" v-model="formMant.mec2" list="dl-fm-mec" placeholder="Nombre..." class="w-full p-2 border rounded-lg bg-white"></div>
                <div><label class="block font-bold mb-1">Mecánico 3</label><input type="text" v-model="formMant.mec3" list="dl-fm-mec" placeholder="Nombre..." class="w-full p-2 border rounded-lg bg-white"></div>
                <div><label class="block font-bold mb-1">Mecánico 4</label><input type="text" v-model="formMant.mec4" list="dl-fm-mec" placeholder="Nombre..." class="w-full p-2 border rounded-lg bg-white"></div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div><label class="block font-bold mb-1">Causa Detallada</label>
                  <div class="flex gap-1"><input type="text" v-model="formMant.causaDetallada" list="dl-fm-cdet" placeholder="Detalle causa..." class="w-full p-2 border rounded-lg bg-white">
                  <button v-if="soportaDictado" type="button" @click="dictar('causaDetallada')" :class="['px-2.5 rounded-lg border', dictando === 'causaDetallada' ? 'bg-rose-600 text-white animate-pulse' : 'bg-white text-slate-600 hover:bg-slate-100']" title="Dictar (clic de nuevo para parar)"><i class="fa-solid fa-microphone"></i></button></div></div>
                <div><label class="block font-bold mb-1">Interferencia</label>
                  <div class="flex gap-1"><input type="text" v-model="formMant.interferencia" placeholder="Interferencia..." class="w-full p-2 border rounded-lg bg-white">
                  <button v-if="soportaDictado" type="button" @click="dictar('interferencia')" :class="['px-2.5 rounded-lg border', dictando === 'interferencia' ? 'bg-rose-600 text-white animate-pulse' : 'bg-white text-slate-600 hover:bg-slate-100']" title="Dictar"><i class="fa-solid fa-microphone"></i></button></div></div>
                <div class="sm:col-span-2"><label class="block font-bold mb-1">Descripción del Trabajo
                  <button v-if="soportaDictado" type="button" @click="dictar('descripcion')" :class="['ml-2 px-2 py-0.5 rounded-lg border font-bold', dictando === 'descripcion' ? 'bg-rose-600 text-white animate-pulse' : 'bg-white text-slate-600 hover:bg-slate-100']"><i class="fa-solid fa-microphone"></i> {{ dictando === 'descripcion' ? 'Escuchando… (clic para parar)' : 'Dictar' }}</button></label>
                  <textarea v-model="formMant.descripcion" rows="3" placeholder="Descripción..." class="w-full p-2 border rounded-lg bg-white"></textarea></div>
              </div>
              <datalist id="dl-fm-mec"><option v-for="x in sugMecanicos" :key="x" :value="x"></option></datalist>
              <datalist id="dl-fm-lugar"><option v-for="x in sugLugares" :key="x" :value="x"></option></datalist>
              <datalist id="dl-fm-cdet"><option v-for="x in sugCausasDet" :key="x" :value="x"></option></datalist>
              <datalist id="dl-fm-emp"><option v-for="x in sugEmpresas" :key="x" :value="x"></option></datalist>
              <div class="pt-2">
                <label class="block font-bold mb-1"><i class="fa-solid fa-file-contract text-cyan-600 mr-1"></i>Contrato <span class="font-normal text-slate-400">(dónde se hizo · Oficina Técnica)</span></label>
                <select v-model="formMant.contrato" class="w-full p-2 border rounded-lg bg-white font-semibold">
                  <option value="">— Sin contrato —</option>
                  <option v-if="formMant.contrato && !listaContratos.some(c => c.nombre === formMant.contrato)" :value="formMant.contrato">{{ formMant.contrato }}</option>
                  <optgroup label="Contratos"><option v-for="c in listaContratos.filter(x => x.manual)" :key="'m' + c.nombre" :value="c.nombre">{{ c.nombre }}{{ c.cliente ? ' · ' + c.cliente : '' }}</option></optgroup>
                  <optgroup label="Áreas de clientes"><option v-for="c in listaContratos.filter(x => !x.manual)" :key="'a' + c.nombre" :value="c.nombre">{{ c.nombre }}</option></optgroup>
                </select>
                <p v-if="contratoSugerido && formMant.contrato !== contratoSugerido" class="text-[10px] text-slate-500 mt-0.5">Ubicación actual del equipo: <button type="button" @click="formMant.contrato = contratoSugerido" class="text-cyan-700 font-bold underline">{{ contratoSugerido }}</button></p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div><label class="block font-bold mb-1">Empresa / Arriendo</label><input type="text" v-model="formMant.empresaArriendo" list="dl-fm-emp" placeholder="Empresa..." class="w-full p-2 border rounded-lg bg-white"></div>
                <div><label class="block font-bold mb-1">Costo ($)</label><input type="number" v-model="formMant.costo" placeholder="0" class="w-full p-2 border rounded-lg bg-white font-mono"></div>
                <div><label class="block font-bold mb-1">N° OT</label><input type="text" v-model="formMant.numeroOT" list="dl-fm-ot" placeholder="OT..." class="w-full p-2 border rounded-lg bg-white font-mono">
                  <datalist id="dl-fm-ot"><option v-for="o in otsAbiertasDeAfi(formMant.afi)" :key="o.id" :value="o.folio">{{ textoOT(o) }}</option></datalist>
                  <div v-if="otsAbiertasDeAfi(formMant.afi).length" class="mt-1 flex flex-wrap gap-1">
                    <span class="text-[9px] font-bold text-slate-500 w-full">OT abiertas del AFI {{ formMant.afi }}:</span>
                    <button v-for="o in otsAbiertasDeAfi(formMant.afi).slice(0, 6)" :key="o.id" type="button" @click="formMant.numeroOT = String(o.folio)" :title="textoOT(o)"
                      :class="['text-[10px] font-bold font-mono px-1.5 py-0.5 rounded border', String(formMant.numeroOT).replace(/\D/g, '') === String(o.folio) ? 'bg-indigo-600 text-white border-indigo-600' : (estadoOT(o) === 'EN_PROCESO' ? 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100' : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100')]">{{ o.folio }}<span class="font-sans font-semibold"> · {{ o.tipo_mantencion ? o.tipo_mantencion.slice(0, 4) : 'OT' }}</span></button>
                  </div>
                  <p v-else-if="formMant.afi && dbOTCargadas" class="text-[9px] text-slate-400 mt-0.5">Sin OT abiertas para este AFI.</p>
                  <p v-if="otCerradaForm" class="text-[10px] font-bold text-rose-600 mt-0.5"><i class="fa-solid fa-lock"></i> OT {{ otCerradaForm }}: solo el Admin puede agregar documentos.</p>
                </div>
              </div>

              <!-- ÓRDENES DE COMPRA (una mantención puede tener varias OC → módulo OC) -->
              <div class="bg-white border border-emerald-300 rounded-xl p-3 space-y-2 mt-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h5 class="font-bold text-emerald-900 uppercase flex items-center gap-1.5"><i class="fa-solid fa-file-invoice-dollar"></i> Órdenes de Compra (OC) de esta mantención</h5>
                  <span class="font-extrabold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-lg">Total OC: {{ fmtCLP(totalOcsFormMant) }}</span>
                </div>
                <div class="flex flex-wrap gap-2 items-center">
                  <input v-model="ocNuevaFormMant" list="dl-fm-oc" @keydown.enter.prevent="agregarOCFormMant" type="text" placeholder="N° OC (puedes poner varias: 123, 456)" class="p-2 border rounded-lg font-mono w-72">
                  <datalist id="dl-fm-oc"><option v-for="o in dbOC" :key="o.id" :value="o.numero">{{ o.afi ? 'AFI ' + o.afi + ' · ' : '' }}{{ fmtCLP(o.precio) }} {{ o.proveedor }}</option></datalist>
                  <button type="button" @click="agregarOCFormMant" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg font-bold"><i class="fa-solid fa-plus"></i> Agregar OC</button>
                  <template v-if="ocsSugeridasFormMant.length">
                    <span class="text-[10px] text-slate-500 ml-1">OC del AFI sin vincular:</span>
                    <button v-for="o in ocsSugeridasFormMant" :key="o.id" type="button" @click="ocNuevaFormMant = o.numero; agregarOCFormMant()" class="text-[10px] font-bold px-2 py-1 rounded border border-dashed border-emerald-400 text-emerald-800 hover:bg-emerald-50">+ OC {{ o.numero }} ({{ fmtCLP(o.precio) }})</button>
                  </template>
                </div>
                <table v-if="ocsFormMant.length" class="w-full text-left">
                  <thead class="text-[10px] uppercase text-slate-500"><tr><th class="py-1">N° OC</th><th class="py-1">Proveedor</th><th class="py-1">Descripción</th><th class="py-1 text-right">Precio</th><th class="py-1 text-center">Doc.</th><th></th></tr></thead>
                  <tbody class="divide-y">
                    <tr v-for="d in ocsFormMant" :key="d.numero">
                      <td class="py-1.5 font-mono font-extrabold text-emerald-700">{{ d.numero }}</td>
                      <td class="py-1.5">{{ d.oc ? (d.oc.proveedor || '-') : '' }}<span v-if="!d.oc" class="text-amber-700 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> No registrada en el módulo OC (precio $0)</span></td>
                      <td class="py-1.5 max-w-[260px] truncate">{{ d.oc?.descripcion || '' }}</td>
                      <td class="py-1.5 text-right font-mono font-bold">{{ fmtCLP(d.precio) }}</td>
                      <td class="py-1.5 text-center"><a v-if="d.oc?.link" :href="d.oc.link" target="_blank" rel="noopener" class="text-blue-700"><i class="fa-solid fa-paperclip"></i></a></td>
                      <td class="py-1.5 text-right"><button type="button" @click="quitarOCFormMant(d.numero)" class="text-rose-500 hover:text-rose-700 px-1" title="Quitar OC"><i class="fa-solid fa-xmark"></i></button></td>
                    </tr>
                  </tbody>
                  <tfoot><tr class="font-extrabold"><td colspan="3" class="pt-1.5 text-right uppercase text-[10px]">Total OC</td><td class="pt-1.5 text-right font-mono text-emerald-800">{{ fmtCLP(totalOcsFormMant) }}</td><td colspan="2"></td></tr></tfoot>
                </table>
                <p v-else class="text-slate-400 italic">Sin OC. Escribe el N° de la OC (registrada en el módulo OC) y presiona Agregar.</p>
              </div>
            </div>

            <!-- REGISTRO DE FILTROS (se guarda también en el módulo FILTROS por marca/modelo del equipo) -->
            <div class="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 space-y-3">
              <div class="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h4 class="font-bold text-emerald-900 uppercase flex items-center gap-1.5"><i class="fa-solid fa-filter"></i> Registro de Filtros Utilizados</h4>
                  <p v-if="equipoFormMant" class="text-[10px] text-emerald-800 mt-0.5">Equipo: <b>{{ equipoFormMant.marca || 'SIN MARCA' }} · {{ equipoFormMant.modelo || 'SIN MODELO' }}</b> — los filtros quedan asociados a esta marca y modelo.</p>
                </div>
                <div class="flex gap-2">
                  <button v-if="filtrosRequeridosFormMant.length" @click="cargarFiltrosDelModelo" type="button" class="bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-400 px-3 py-1 rounded text-[11px] font-bold shadow-sm"><i class="fa-solid fa-wand-magic-sparkles"></i> Cargar filtros del modelo</button>
                  <button @click="agregarFilaFiltro" type="button" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded text-[11px] font-bold shadow"><i class="fa-solid fa-plus"></i> Añadir Filtro</button>
                </div>
              </div>
              <div v-if="filtrosRequeridosFormMant.length" class="text-[10px] bg-white/70 border border-emerald-200 rounded-lg px-3 py-2 text-emerald-900">
                <b class="mr-2">Este modelo usa:</b>
                <span v-for="t in filtrosRequeridosFormMant" :key="t.tipo" class="inline-block mr-3">{{ t.cantidad }}× {{ t.tipo }}<span class="text-slate-500 ml-1">({{ t.filas.map(r => r.codigo).filter((c, i, a) => a.indexOf(c) === i).join(' / ') }})</span></span>
              </div>
              <div v-if="formMant.filtrosLista.length === 0" class="text-xs text-slate-500 italic text-center py-2">No se han agregado filtros en este registro. Haz clic en "+ Añadir Filtro".</div>
              <div v-for="(f, index) in formMant.filtrosLista" :key="index" class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 items-end bg-white p-2.5 rounded-lg border">
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Tipo de Filtro</label>
                  <input type="text" list="dl-mant-tipos" v-model="f.tipo" placeholder="Ej: ACEITE MOTOR" class="w-full p-1.5 border rounded text-xs uppercase">
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Marca</label>
                  <input type="text" list="dl-mant-marcas" v-model="f.marca" placeholder="Ej: Donaldson / Baldwin" class="w-full p-1.5 border rounded text-xs uppercase">
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Código</label>
                  <input type="text" v-model="f.codigo" @change="autocompletarFilaFiltro(f)" placeholder="Ej: P550388" class="w-full p-1.5 border rounded text-xs font-mono font-bold uppercase">
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Proveedor</label>
                  <input type="text" list="dl-mant-prov" v-model="f.proveedor" @change="autocompletarFilaFiltro(f, 'proveedor')" placeholder="Ej: SIKAR" class="w-full p-1.5 border rounded text-xs uppercase">
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Precio unitario ($)</label>
                  <input type="number" min="0" v-model="f.precio" placeholder="0" class="w-full p-1.5 border rounded text-xs font-mono font-bold">
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-slate-600">Cantidad</label>
                  <input type="number" min="1" v-model="f.cantidad" placeholder="1" class="w-full p-1.5 border rounded text-xs font-mono font-bold">
                </div>
                <div class="flex justify-end">
                  <button @click="eliminarFilaFiltro(index)" type="button" class="bg-rose-100 hover:bg-rose-200 text-rose-700 px-2.5 py-1.5 rounded font-bold text-xs"><i class="fa-solid fa-trash"></i></button>
                </div>
              </div>
              <datalist id="dl-mant-tipos"><option v-for="t in listaTiposFiltro" :key="t" :value="t"></option></datalist>
              <datalist id="dl-mant-marcas"><option v-for="m in listaMarcasFiltro" :key="m" :value="m"></option></datalist>
              <datalist id="dl-mant-prov"><option v-for="p in listaProveedoresFiltro" :key="p" :value="p"></option></datalist>
            </div>

            <!-- CONSUMO DE ACEITES E INSUMOS -->
            <div class="bg-amber-50/70 p-4 rounded-xl border border-amber-200 space-y-3">
              <h4 class="font-bold text-amber-900 uppercase flex items-center gap-1.5"><i class="fa-solid fa-oil-can"></i> Consumo de Aceites e Insumos (Litros) - Opcional</h4>
              <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">15W40 CI-4</label><input type="number" step="any" v-model="formMant.aceite_15w40_ci4" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">15W40 CK-4</label><input type="number" step="any" v-model="formMant.aceite_15w40_ck4" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Refrigerante 50/50</label><input type="number" step="any" v-model="formMant.aceite_refrigerante_50" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Aceite 80W90</label><input type="number" step="any" v-model="formMant.aceite_80w90" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Dacnis 68</label><input type="number" step="any" v-model="formMant.aceite_dacnis_68" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Dacnis 46</label><input type="number" step="any" v-model="formMant.aceite_dacnis_46" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Paroil M Extreme</label><input type="number" step="any" v-model="formMant.paroil_m_extreme" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Paroil S Extreme</label><input type="number" step="any" v-model="formMant.paroil_s_extreme" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Aceite 5W30</label><input type="number" step="any" v-model="formMant.aceite_5w30" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Líquido Freno DOT-4</label><input type="number" step="any" v-model="formMant.liquido_freno_dot4" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Tractofluid (10W30)</label><input type="number" step="any" v-model="formMant.tractofluid_10w30" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">SAE 30</label><input type="number" step="any" v-model="formMant.sae_30" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Hydra 46</label><input type="number" step="any" v-model="formMant.hydra46" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Hydra 68</label><input type="number" step="any" v-model="formMant.hydra_68" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Adblue</label><input type="number" step="any" v-model="formMant.adblue" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Aceite 75W90</label><input type="number" step="any" v-model="formMant.aceite_75w90" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Aceite 10W40</label><input type="number" step="any" v-model="formMant.aceite_10w40" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Multipurpose</label><input type="number" step="any" v-model="formMant.multiproposito" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Desengrasante</label><input type="number" step="any" v-model="formMant.desegransante" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
                <div><label class="block font-bold mb-1 text-[11px] text-amber-900">Ácido Muriático</label><input type="number" step="any" v-model="formMant.acido_muriatico" class="w-full p-2 border rounded-lg bg-white font-mono font-bold" placeholder="0"></div>
              </div>
            </div>
          </div>
          </div>
          <div class="px-6 py-3 border-t bg-slate-100 flex flex-wrap justify-end gap-2">
            <template v-if="enCola">
              <button @click="salirCola" class="bg-slate-300 hover:bg-slate-400 text-slate-800 font-bold px-4 py-2 rounded-lg">Salir</button>
              <button @click="anteriorCola" :disabled="colaPos === 0" class="bg-white border font-bold px-3 py-2 rounded-lg disabled:opacity-40"><i class="fa-solid fa-chevron-left"></i> Anterior</button>
              <button @click="siguienteCola" class="bg-white border font-bold px-3 py-2 rounded-lg">Saltar <i class="fa-solid fa-forward"></i></button>
              <button @click="guardarYSiguiente" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2 rounded-lg shadow"><i class="fa-solid fa-floppy-disk"></i> Guardar y siguiente</button>
            </template>
            <template v-else>
              <button @click="showFormMantencionModal = false" class="bg-slate-300 hover:bg-slate-400 text-slate-800 font-bold px-4 py-2 rounded-lg">Cancelar</button>
              <button @click="guardarMantencionForm" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2 rounded-lg shadow"><i class="fa-solid fa-floppy-disk"></i> Guardar</button>
            </template>
          </div>
        </div>
      </div>
`;
