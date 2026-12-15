// Plantilla HTML del módulo FORMATOS (Área → Norma ISO → documentos)
export default /* html */ `
<section class="space-y-5">
  <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200">
    <div class="border-b pb-3 mb-4">
      <h2 class="text-sm font-bold text-slate-800 flex items-center gap-2"><i class="fa-solid fa-folder-tree text-amber-600"></i> Formatos y Documentos ISO</h2>
      <p class="text-xs text-slate-500">Selecciona un área y luego la norma.<template v-if="!isAdmin"> Puedes abrir y descargar los documentos.</template><template v-else> Como Admin puedes subir archivos, agregar enlaces, crear subcarpetas y modificar o mover documentos.</template></p>
    </div>

    <!-- Buscador general -->
    <div class="relative mb-4">
      <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400"><i class="fa-solid fa-magnifying-glass"></i></span>
      <input v-model="busquedaFormatos" type="search" placeholder="Buscar documentos en todas las áreas, normas y subcarpetas… (ej: contrato, procedimiento, 45001)"
        class="w-full pl-10 pr-3 py-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none text-xs font-semibold">
    </div>

    <!-- Resultados de la búsqueda general -->
    <div v-if="busquedaFormatos.trim()" class="space-y-2">
      <p class="text-xs font-bold text-slate-600"><i class="fa-solid fa-list"></i> {{ buscarEnFormatos(busquedaFormatos).length }} resultado(s) para "{{ busquedaFormatos }}"
        <button @click="busquedaFormatos = ''" class="ml-2 text-blue-700 hover:underline">Limpiar búsqueda</button></p>
      <documentos-carpeta :resultados="buscarEnFormatos(busquedaFormatos)"></documentos-carpeta>
    </div>

    <!-- 1) ÁREAS -->
    <template v-if="!busquedaFormatos.trim()">
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <button v-for="a in AREAS" :key="a.key" @click="areaActiva = a.key"
        :class="['p-4 rounded-xl border-2 text-left transition flex items-center gap-3', areaActiva === a.key ? 'border-amber-500 bg-amber-50 shadow' : 'border-slate-200 hover:border-slate-300 bg-white']">
        <i :class="['fa-solid text-2xl', areaActiva === a.key ? 'fa-folder-open text-amber-500' : 'fa-folder text-slate-400']"></i>
        <div>
          <p class="font-extrabold text-xs text-slate-800"><i :class="['fa-solid mr-1', a.icon]"></i>{{ a.key }}</p>
          <p class="text-[10px] text-slate-500">{{ contarDocumentos(a.key + ' / ') }} documento(s)</p>
        </div>
      </button>
    </div>
    </template>
  </div>

  <!-- 2) NORMAS dentro del área -->
  <div v-if="!busquedaFormatos.trim()" class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 space-y-4">
    <div class="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
      <i class="fa-solid fa-folder-open text-amber-500"></i> {{ areaActiva }} <i class="fa-solid fa-chevron-right text-[9px]"></i> <span class="text-slate-800">{{ normaActiva }}</span>
    </div>
    <div class="flex flex-wrap gap-2">
      <button v-for="n in NORMAS" :key="n.key" @click="normaActiva = n.key"
        :class="['px-3 py-2 rounded-lg text-xs font-bold border transition flex items-center gap-1.5', normaActiva === n.key ? 'bg-slate-800 text-white border-slate-800 shadow' : 'bg-white text-slate-700 hover:bg-slate-100']">
        <i :class="['fa-solid', n.icon]"></i> {{ n.key }}
        <span :class="['ml-1 px-1.5 rounded-full text-[10px]', normaActiva === n.key ? 'bg-white/20' : 'bg-slate-100']">{{ documentosConSub(carpetaFormato(areaActiva, n.key)).length }}</span>
      </button>
    </div>

    <!-- Formatos nuevos del sistema (en blanco) -->
    <div v-if="normaActiva === NORMA_NUEVOS && areaActiva === 'OPERACIONES'" class="border-2 border-dashed border-emerald-300 rounded-xl p-3 bg-emerald-50/40">
      <p class="text-[11px] font-extrabold text-emerald-800 mb-2"><i class="fa-solid fa-file-pdf mr-1"></i>Formatos en blanco (los mismos que llenan los mecánicos en la app)</p>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button v-for="fs in FORMATOS_SISTEMA" :key="fs.tipo" @click="descargarFormatoVacio(fs.tipo)" class="flex items-center gap-3 p-3 rounded-lg border bg-white hover:shadow text-left">
          <span :class="['w-10 h-10 rounded-lg flex items-center justify-center text-lg', fs.color]"><i :class="['fa-solid', fs.icon]"></i></span>
          <span class="flex-1"><b class="block text-xs text-slate-800">{{ fs.nombre }}</b><span class="text-[10px] text-slate-500 font-mono">{{ fs.codigo }}</span></span>
          <i class="fa-solid fa-download text-slate-400"></i></button>
      </div>
      <!-- 2026-12-15: PAUTAS DE MANTENCIÓN en blanco (PDF igual a la app · Excel para imprimir / llenar) -->
      <p class="text-[11px] font-extrabold text-emerald-800 mt-4 mb-2"><i class="fa-solid fa-clipboard-list mr-1"></i>Pautas de mantención en blanco <span class="font-semibold text-emerald-700">· ítems separados en: se revisa o se reemplaza · solo se revisa · tareas</span></p>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2" data-pautas-formato>
        <div v-for="p in PAUTAS_FORMATO" :key="p.clave" class="flex items-center gap-2 p-2.5 rounded-lg border bg-white">
          <span class="w-9 h-9 rounded-lg flex items-center justify-center text-base text-emerald-700 bg-emerald-50 flex-shrink-0"><i class="fa-solid fa-clipboard-check"></i></span>
          <span class="flex-1 min-w-0"><b class="block text-xs text-slate-800 truncate" :title="p.titulo">{{ p.titulo }}</b><span class="text-[10px] text-slate-500 font-mono">{{ p.codigo }}</span></span>
          <button @click="descargarPautaVacia(p.clave)" :disabled="!!generandoPauta" class="px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black hover:bg-rose-100 disabled:opacity-50" title="PDF en blanco (formato de la app)"><i :class="['fa-solid', generandoPauta === p.clave ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i> PDF</button>
          <a :href="p.excel" download class="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black hover:bg-emerald-100" title="Excel en blanco"><i class="fa-solid fa-file-excel"></i> Excel</a>
        </div>
      </div>
    </div>
    <!-- 3) Documentos de la carpeta seleccionada -->
    <documentos-carpeta :key="carpetaFormato(areaActiva, normaActiva)" :carpeta="carpetaFormato(areaActiva, normaActiva)"></documentos-carpeta>
  </div>
</section>
`;
