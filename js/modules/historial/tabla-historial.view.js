// =====================================================================
// HISTORIAL · Tabla compacta reutilizable (módulo Historial y Perfil de Equipo)
// ---------------------------------------------------------------------
// Muestra pocas columnas (sin barra hacia el lado). Clic en la fila → se despliega
// todo el detalle debajo (programa, mecánicos, filtros, OC, OT, aceites, sistema detectado…).
// Props: registros (array), mostrar-afi (bool), por-pagina (número, default 100)
// =====================================================================
import { comunes } from '../../core/comunes.js';
import { editarMantencion, eliminarMantencion } from './historial.service.js';
import { detalleOCsMantencion, totalOCMantencion, fmtCLP, irAOC } from '../oc/oc.service.js';
import { categorizar, minutosTrabajo, fmtMin, piezaMotivoTexto, detectarPiezas, detectarMotivo, esNoFalla } from '../../core/analisis-fallas.js';
import { tieneConocimiento } from '../../core/conocimiento-fallas.js';
import { claseMantencion } from '../../core/horometros.js';
import { tipoNumeroOT, irAOT } from '../ot/ot.service.js';
import { abrirDocumento, idDocApp } from '../mecanicos/doc-app.js';
import { verDocumento, extrasDe, armandoVer } from './ver-documento.js';   // 2026-12-15: Ver = report + ART + bloqueo   // PDF al momento (2026-11-20)   // OTR / OTT (2026-11-18)

const { ref, computed, watch } = Vue;

const template = /* html */ `
<div v-if="sinFirma" class="mb-2 rounded-xl border-2 border-rose-500 bg-rose-50 px-4 py-3 flex flex-wrap items-center gap-3 animate-pulse" data-hist="falta-firma">
  <i class="fa-solid fa-triangle-exclamation text-2xl text-rose-600"></i>
  <p class="flex-1 min-w-[200px] text-rose-900 font-extrabold">{{ sinFirma }} report(s) en el Historial SIN FIRMA del supervisor <span class="block text-[11px] font-semibold">Quedan registrados, pero falta que el supervisor los firme (botón "Por firmar").</span></p>
</div>
<div class="border rounded-lg overflow-hidden bg-white">
  <table class="w-full text-left text-[11px] table-fixed">
    <thead class="bg-slate-800 text-white uppercase text-[9px]">
      <tr>
        <th class="p-2 w-[86px]">Fecha</th>
        <th v-if="hayExternos" class="p-2 w-[150px]">Equipo externo</th>
        <th v-if="mostrarAfi" class="p-2 w-[90px]">AFI</th>
        <th class="p-2 w-[150px]">Causa / Tipo</th>
        <th class="p-2">Causa detallada</th>
        <th class="p-2 w-[120px] hidden md:table-cell">Sistema</th>
        <th class="p-2 w-[90px] text-center hidden sm:table-cell">Horas</th>
        <th class="p-2 w-[95px] text-right hidden sm:table-cell">Hor./Km</th>
        <th class="p-2 w-[60px] text-center">Doc.</th>
        <th class="p-2 w-[70px] text-center"></th>
      </tr>
    </thead>
    <tbody class="divide-y">
      <template v-for="i in visibles" :key="i.id">
        <tr @click="toggle(i.id)" :class="['cursor-pointer align-top', abierto === i.id ? 'bg-amber-50' : i.faltaFirma ? 'bg-rose-50 hover:bg-rose-100' : 'hover:bg-slate-50']">
          <td :class="['p-2 font-mono font-bold', i.faltaFirma ? 'border-l-4 border-rose-600' : '']">{{ formatDateForDisplay(i.fecha) }}
            <span v-if="i.faltaFirma" class="mt-1 block w-fit text-[9px] font-black font-sans bg-rose-600 text-white px-1.5 py-0.5 rounded animate-pulse" title="Falta la firma del supervisor"><i class="fa-solid fa-signature mr-0.5"></i>FALTA FIRMA</span>
</td>
          <td v-if="hayExternos" class="p-2" data-afi-externo><template v-if="externo(i)">
            <span class="block w-fit text-[11px] font-black bg-violet-100 text-violet-800 px-1.5 py-0.5 rounded" :title="i.equipo"><i class="fa-solid fa-building mr-0.5"></i>{{ externo(i).afi }}</span>
            <span v-if="externo(i).empresa" class="block text-[10px] font-bold text-slate-600 truncate mt-0.5">{{ externo(i).empresa }}</span>
            <span v-if="externo(i).desc" class="block text-[9px] text-slate-400 truncate">{{ externo(i).desc }}</span></template><span v-else class="text-slate-300">—</span></td>
          <td v-if="mostrarAfi" class="p-2"><button @click.stop="verDetallePorAfiString(i.afi)" class="font-mono font-bold text-amber-700 bg-amber-50 px-1.5 rounded hover:underline">{{ i.afi }}</button>
            <span class="block text-[9px] text-slate-400 truncate">{{ i.equipo }}</span></td>
          <td class="p-2">
            <span :class="['font-bold block truncate', claseMantencion(i) === 'COMPLETA' ? 'text-emerald-700' : claseMantencion(i) === 'INTERMEDIA' ? 'text-sky-700' : 'text-slate-800']" :title="i.causa">{{ i.causa || '-' }}</span>
            <span class="text-[9px] text-blue-600 font-semibold block truncate">{{ i.tipoMant || '' }}{{ i.tipoHorasMant ? ' · ' + i.tipoHorasMant : '' }}</span>
            <!-- 2026-12-28: marca discreta del programa (se ve sin desplegar) -->
            <span v-if="programaDe(i)" :class="['mt-0.5 flex w-fit max-w-full items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded border', programaDe(i).cls]" :title="programaDe(i).titulo" data-hist-programa><i :class="['fa-solid shrink-0', programaDe(i).icono]"></i><span class="min-w-0 leading-tight"><span class="block text-[8px] font-black uppercase tracking-wide">{{ programaDe(i).tipo }}</span><span class="block truncate">{{ programaDe(i).nombre }}</span></span></span>
            <span v-if="i.adicionales && i.adicionales.length" class="inline-block mt-0.5 text-[9px] font-bold px-1.5 rounded bg-teal-50 text-teal-800 border border-teal-200" :title="i.adicionales.map(a => (a.cant > 1 ? a.cant + ' × ' : '') + a.item).join(', ')"><i class="fa-solid fa-boxes-packing mr-0.5"></i>+{{ i.adicionales.length }} adicional(es)</span>
            <button v-if="tipoNumeroOT(i.numeroOT)" @click.stop="irAOT(i.numeroOT)" :class="['mt-0.5 inline-flex items-center gap-1 text-[9px] font-black font-mono px-1.5 py-0.5 rounded border', tipoNumeroOT(i.numeroOT).tipo === 'OTT' ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100' : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200']" :title="tipoNumeroOT(i.numeroOT).tipo === 'OTT' ? 'OT Terreno · abrir' : 'OT de Reparación · abrir'" data-hist-ot><i :class="['fa-solid', tipoNumeroOT(i.numeroOT).tipo === 'OTT' ? 'fa-list-ol' : 'fa-file-signature']"></i>{{ tipoNumeroOT(i.numeroOT).texto }}</button>
          </td>
          <td class="p-2"><span class="line-clamp-2 break-words" :title="i.causaDetallada">{{ i.causaDetallada || i.descripcion || '-' }}</span></td>
          <td class="p-2 hidden md:table-cell"><span class="inline-flex items-center gap-1 font-semibold truncate max-w-full"><span class="w-2 h-2 rounded-full shrink-0" :style="{ background: cat(i).color }"></span><span class="truncate">{{ cat(i).label }}</span></span></td>
          <td class="p-2 text-center hidden sm:table-cell"><span v-if="min(i)" class="font-mono font-bold text-sky-800">{{ fmtMin(min(i)) }}</span><span v-else class="text-slate-300">-</span>
            <span v-if="i.horaInicio && i.horaInicio !== '-'" class="block text-[9px] text-slate-400 font-mono">{{ i.horaInicio }}–{{ i.horaTermino }}</span></td>
          <td class="p-2 text-right font-mono font-bold text-amber-900 hidden sm:table-cell">{{ i.horometro ? Number(i.horometro).toLocaleString('es-CL') + (esPatente(i.afi) ? ' km' : ' h') : '-' }}</td>
          <td class="p-2 text-center"><a v-if="i.linkDrive || i.linkArt || i.linkBloqueo" @click.stop.prevent="verDocumento(i)" :href="i.linkDrive || i.linkArt || i.linkBloqueo" target="_blank" rel="noopener" class="inline-flex items-center gap-1 bg-rose-100 hover:bg-rose-200 text-rose-800 px-1.5 py-0.5 rounded font-bold text-[10px]" :title="(idDocApp(i.linkDrive) ? 'Report de la app (se arma al momento)' : 'Report') + (extrasDe(i).length ? ' + ' + extrasDe(i).map(x => x[0]).join(' + ') : '')"><i :class="['fa-solid', armandoVer === i.id ? 'fa-spinner fa-spin' : 'fa-file-pdf']"></i> Ver<span v-if="extrasDe(i).length" class="text-[9px] font-black text-rose-600">+{{ extrasDe(i).length }}</span></a><span v-else class="text-slate-300">—</span></td>
          <td class="p-2 text-center whitespace-nowrap">
            <button v-if="puedeEditar" @click.stop="editarMantencion(i)" class="text-amber-700 hover:text-amber-900 px-1" title="Editar"><i class="fa-solid fa-pen-to-square"></i></button>
            <button v-if="isAdmin" @click.stop="eliminarMantencion(i.id)" class="text-rose-500 hover:text-rose-700 px-1" title="Eliminar registro (Admin) · ej. duplicado por error"><i class="fa-solid fa-trash"></i></button>
            <!-- 2026-11-30: sin botón Eliminar (Historial y Perfil). Borrar solo en emergencia, desde Supabase. -->
            <i :class="['fa-solid fa-chevron-down text-slate-400 transition-transform ml-0.5', abierto === i.id ? 'rotate-180' : '']"></i>
          </td>
        </tr>
        <tr v-if="abierto === i.id" class="bg-amber-50/50">
          <td :colspan="(mostrarAfi ? 9 : 8) + (hayExternos ? 1 : 0)" class="p-3">
            <div class="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2">
              <div v-for="d in detalle(i)" :key="d.l" :class="d.ancho ? 'col-span-2 md:col-span-4' : ''">
                <span class="block text-[9px] font-bold uppercase text-slate-500">{{ d.l }}</span>
                <span :class="['block break-words', d.cls || 'text-slate-800']">{{ d.v }}</span>
                <span v-if="d.docs" class="flex flex-wrap gap-1 mt-0.5" data-docs-art-bloqueo>
                  <a v-for="x in d.docs" :key="x.t" :href="x.url" target="_blank" rel="noopener" download @click.stop class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"><i class="fa-solid fa-download mr-0.5"></i>{{ x.t }}</a>
                </span>
              </div>
              <div>
                <span class="block text-[9px] font-bold uppercase text-slate-500">N° OC</span>
                <template v-if="detalleOCsMantencion(i).length">
                  <button v-for="d in detalleOCsMantencion(i)" :key="d.numero" @click="irAOC(d.numero)" :class="['block font-mono font-bold underline', d.oc ? 'text-emerald-700' : 'text-amber-700']">{{ d.numero }} <span class="font-normal text-slate-500 no-underline">{{ d.oc ? fmtCLP(d.precio) : '(sin registrar)' }}</span></button>
                  <span class="block text-[10px] font-extrabold text-emerald-800">Total: {{ fmtCLP(totalOCMantencion(i)) }}</span>
                </template>
                <span v-else>-</span>
              </div>
              <div class="col-span-2 md:col-span-4" v-if="piezaDe(i)">
                <causas-probables :pieza="piezaDe(i)" :motivo="detectarMotivo(i)" compacto></causas-probables>
              </div>
              <div>
                <span class="block text-[9px] font-bold uppercase text-slate-500">N° OT</span>
                <button v-if="tipoNumeroOT(i.numeroOT)" @click="irAOT(i.numeroOT)" class="font-mono font-bold text-blue-700 underline">{{ tipoNumeroOT(i.numeroOT).texto }}</button><span v-else>{{ i.numeroOT || '-' }}</span>
              </div>
              <!-- 2026-12-24: ENTREGA → adicionales entregados con el equipo -->
              <div v-if="i.adicionales && i.adicionales.length" class="col-span-2 rounded-lg border border-teal-200 bg-teal-50 p-2">
                <span class="block text-[9px] font-bold uppercase text-teal-700"><i class="fa-solid fa-boxes-packing mr-0.5"></i>Adicionales entregados ({{ i.adicionales.length }})</span>
                <div class="flex flex-wrap gap-1 mt-1"><span v-for="(a, k) in i.adicionales" :key="k" class="px-2 py-0.5 rounded-full bg-white border border-teal-300 text-teal-900 font-semibold text-[11px]"><b v-if="a.cant > 1">{{ a.cant }} × </b>{{ a.item }}<span v-if="a.obs" class="text-teal-600 font-normal"> · {{ a.obs }}</span></span></div>
              </div>
            </div>
          </td>
        </tr>
      </template>
      <tr v-if="!registros.length"><td :colspan="(mostrarAfi ? 9 : 8) + (hayExternos ? 1 : 0)" class="p-6 text-center text-slate-400 font-bold">No se encontraron registros.</td></tr>
    </tbody>
  </table>
  <div v-if="registros.length > limite" class="p-2 text-center border-t bg-slate-50">
    <span class="text-slate-500 mr-2">Mostrando {{ limite }} de {{ registros.length }}</span>
    <button @click="limite += porPagina" class="text-blue-700 font-bold underline">Ver {{ Math.min(porPagina, registros.length - limite) }} más</button>
  </div>
</div>
`;

export default {
  name: 'TablaHistorial',
  props: {
    registros: { type: Array, default: () => [] },
    mostrarAfi: { type: Boolean, default: false },
    porPagina: { type: Number, default: 100 },
    abrirOt: { type: Function, default: null }   // abre la OT (desde el módulo Historial)
  },
  template,
  setup(props) {
    const abierto = ref(null);
    const limite = ref(props.porPagina);
    watch(() => props.registros, () => { limite.value = props.porPagina; });
    const visibles = computed(() => props.registros.slice(0, limite.value));
    const sinFirma = computed(() => props.registros.filter(r => r.faltaFirma).length);
    const toggle = (id) => { abierto.value = abierto.value === id ? null : id; };
    const cacheCat = new WeakMap();
    const cat = (i) => { if (!cacheCat.has(i)) cacheCat.set(i, categorizar(i)); return cacheCat.get(i); };
    const min = (i) => minutosTrabajo(i);
    const c = comunes();
    /** 2026-12-28: programa del registro para la fila cerrada. Índigo = reparación, verde = mantención, gris = no está en la lista de programas (o hay dos con el mismo nombre). */
    const norm = (t) => String(t || '').trim().toUpperCase();
    const tiposPrograma = computed(() => {
      const m = new Map();
      for (const p of c.dbProgramasCalendarios.value) {
        const k = norm(p.nombre_programa || p.mes), t = norm(p.tipo || p.carpeta);
        if (k) m.set(k, m.has(k) && m.get(k) !== t ? '' : t);
      }
      return m;
    });
    const programaDe = (i) => {
      const nombre = String(i.programaCorrespondiente || '').trim();
      if (!nombre || /^(-+|no|si|sí|n\/?a|sin programa)$/i.test(nombre)) return null;
      const t = tiposPrograma.value.get(norm(nombre));
      if (t === 'REPARACION') return { nombre, tipo: 'Prog. reparación', icono: 'fa-screwdriver-wrench', titulo: 'Programa de reparación: ' + nombre, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
      if (t === 'MANTENCION') return { nombre, tipo: 'Prog. mantención', icono: 'fa-oil-can', titulo: 'Programa de mantención: ' + nombre, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      return { nombre, tipo: 'Programa', icono: 'fa-calendar-check', titulo: 'Programa: ' + nombre, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
    };
    const detalle = (i) => [
      { l: 'Programa', v: i.programaCorrespondiente || '-', cls: 'text-indigo-700 font-bold' },
      { l: 'Equipo / Lugar', v: [i.equipo, i.lugar].filter(Boolean).join(' · ') || '-' },
      { l: 'Empresa', v: i.empresaArriendo || '-' },
      { l: 'Mecánicos', v: c.getMecanicosText(i) },
      { l: 'Hora inicio / término', v: `${i.horaInicio || '-'} → ${i.horaTermino || '-'}`, cls: 'font-mono text-sky-800' },
      { l: 'Total horas', v: i.horaTotal || '-', cls: 'font-mono font-bold' },
      { l: 'Costo', v: '$' + Number(i.costo || 0).toLocaleString('es-CL'), cls: 'font-bold text-emerald-700' },
      { l: 'Interferencia', v: i.interferencia || '-' },
      { l: 'N° folio hoja', v: i.numeroFolio || '-', cls: 'font-mono font-bold' },
      { l: 'ART / Bloqueo', v: `ART: ${i.usoArt || '-'} · Bloqueo: ${i.bloqueo || '-'}`,
        docs: [i.linkArt && { t: 'Descargar ART', url: i.linkArt }, i.linkBloqueo && { t: 'Descargar bloqueo', url: i.linkBloqueo }].filter(Boolean) },   // 2026-12-14
      { l: 'Hora falla / causa falla', v: [i.horaFalla, i.causaFalla].filter(Boolean).join(' · ') || '-' },
      { l: 'Sistema detectado', v: cat(i).label + (cat(i).otras.length ? ' (también: ' + cat(i).otras.map(k => k.toLowerCase()).join(', ') + ')' : '') },
      { l: 'Pieza · motivo detectado', v: piezaMotivoTexto(i), cls: 'text-rose-800 font-semibold' },
      { l: 'Aceites', v: i.aceites || '-', cls: 'text-amber-800 font-semibold' },
      { l: 'Causa detallada', v: i.causaDetallada || '-', ancho: true },
      { l: 'Descripción', v: i.descripcion || '-', ancho: true },
      { l: 'Filtros utilizados', v: i.filtrosTexto || 'Sin filtros', ancho: true, cls: 'text-emerald-800 font-semibold' }
    ];
    // Pieza con causas conocidas (solo fallas, no mantenciones)
    const piezaDe = (i) => esNoFalla(i) ? '' : (detectarPiezas(i).find(tieneConocimiento) || '');
    /** 2026-12-11: equipo externo (AFI "OTROS"): su AFI propio sale del texto "DESCRIPCIÓN · AFI X · EMPRESA". */
    const afiExterno = (i) => { if (String(i.afi || '').trim().toUpperCase() !== 'OTROS') return ''; const m = String(i.equipo || '').match(/·\s*AFI\s+(.+?)\s*·/); return m ? m[1].trim().toUpperCase() : ''; };
    // 2026-12-17: equipos externos (AFI OTROS): columna después de la fecha con su AFI de la empresa / nombre y la empresa
    const externo = (i) => {
      if (String(i.afi || '').trim().toUpperCase() !== 'OTROS') return null;
      const p = String(i.equipo || '').split('·').map(t => t.trim()), m = String(i.equipo || '').match(/·\s*AFI\s+(.+?)\s*·/);
      if (m) return { afi: m[1].trim().toUpperCase(), empresa: p[2] || '', desc: p[0] || '' };
      return { afi: String(i.equipo || '').toUpperCase() && String(i.equipo).toUpperCase() !== 'OTROS' ? String(i.equipo).toUpperCase() : 'SIN IDENTIFICAR', empresa: i.empresaArriendo || '', desc: '' };
    };
    const hayExternos = Vue.computed(() => visibles.value.some(i => String(i.afi || '').trim().toUpperCase() === 'OTROS'));
    return { programaDe, externo, hayExternos, verDocumento, extrasDe, armandoVer, afiExterno, abrirDocumento, idDocApp, sinFirma, tipoNumeroOT, irAOT, ...c, piezaDe, detectarMotivo, abierto, limite, visibles, toggle, cat, min, fmtMin, detalle, claseMantencion,
      editarMantencion, eliminarMantencion, detalleOCsMantencion, totalOCMantencion, fmtCLP, irAOC };
  }
};
