// =====================================================================
// HISTORIAL · Modal "Registrar / Editar Mantención"
// =====================================================================
import template from './form-mantencion.template.js';
import { comunes } from '../../core/comunes.js';
import {
  showFormMantencionModal, isEditingMantencion, formMant, guardarMantencionForm,
  agregarFilaFiltro, eliminarFilaFiltro, subirArchivoHistorial, leerAlAdjuntar, lecturaForm, CAUSAS_FALLA_HOJA,
  equipoFormMant, filtrosRequeridosFormMant, cargarFiltrosDelModelo, autocompletarFilaFiltro,
  separandoDocs, subirDocAparte, quitarDocAparte, separarDelAdjunto, pagsManual, separarManual,
  TIPOS_TRABAJO, HORAS_MANT, separarTipoMant, ADICIONALES_SUGERIDOS, agregarAdicional, quitarAdicional
} from './historial.service.js';
import { listaTiposFiltro, listaProveedoresFiltro, listaMarcasFiltro, fmtPrecio } from '../filtros/filtros.service.js';
import { programasDelAfi, programaEsReparacion } from '../programas/programas.service.js';
import { dbOC, isAdmin, dbProgramasCalendarios } from '../../core/store.js';
import { dbOT, cargarOT, otsAbiertasDeAfi, textoOT, estadoOT, otPorFolio, otAbierta, mantencionesDeOT, ETIQUETA_ESTADO_OT } from '../ot/ot.service.js';
import * as A from './form-ayudas.js';
import { listaContratos, contratoDeEquipo, cargarContratos } from '../oficina/contratos.service.js';   // contrato de la mantención (2026-12-03)
import { colaIds, colaPos } from './historial.service.js';
import { fmtCLP, ocNuevaFormMant, ocsFormMant, totalOcsFormMant, agregarOCFormMant, quitarOCFormMant, ocsSugeridasFormMant } from '../oc/oc.service.js';

export default {
  name: 'FormMantencion',
  template,
  setup() {
    // OT del sistema: se cargan una vez para sugerir las ABIERTAS del AFI en el N° OT
    const dbOTCargadas = Vue.ref(dbOT.value.length > 0);
    Vue.onMounted(async () => { if (!dbOT.value.length) { try { await cargarOT(); } catch (e) { /* sin OT */ } } dbOTCargadas.value = true; });
    /** Texto si el N° OT escrito es de una OT cerrada / realizada (y el registro no era de esa OT). */
    const otCerradaForm = Vue.computed(() => {
      const f = formMant.value; const ot = otPorFolio(f && f.numeroOT);
      if (!ot || otAbierta(ot) || estadoOT(ot) === 'ANULADA') return '';
      if (f.id && mantencionesDeOT(ot.folio).some(m => m.id === f.id)) return '';
      return `${ot.folio} está ${ETIQUETA_ESTADO_OT[estadoOT(ot)]}`;
    });
    // 2026-11-26: equipo en el TALLER sin programa (no programado) → opción arriba en "Programa"
    // que enlaza el reporte al programa de reparación vigente como NO PROGRAMADO (2026-12-11).
    const T = Vue.shallowRef(null);
    Vue.onMounted(async () => { try { const m = await import('../taller/taller.service.js'); if (!m.dbReparaciones.value.length) await m.cargarReparaciones(); T.value = m; } catch (e) { /* sin taller */ } });
    const progSinPrograma = Vue.computed(() => dbProgramasCalendarios.value.find(p => /SIN\s*PROGRAMA/i.test(p.nombre_programa || p.mes || '') && programaEsReparacion(p.nombre_programa || p.mes)) || null);
    const tallerSinPrograma = (afi) => {
      const m = T.value; if (!afi || !m) return null;
      const rep = m.dbReparaciones.value.find(r => m.mismoAfi ? m.mismoAfi(r.afi, afi) : String(r.afi).toUpperCase() === String(afi).toUpperCase());
      const activa = m.repActivaAfi(afi);
      if (!activa || activa.programa_id != null) return null;
      // 2026-12-11: el no programado queda DENTRO del programa de reparación vigente principal (ej. NOVIEMBRE/DICIEMBRE),
      // en su parte "No programados" (no es un programa aparte). Si no hay vigente, se usa el antiguo "… SIN PROGRAMA".
      const p = (m.programaPrincipal && m.programaPrincipal()) || progSinPrograma.value;
      return { ubicacion: m.ubicacionRep(activa), valor: p ? (p.nombre_programa || p.mes) : '', nombre: p ? (p.nombre_programa || p.mes) : '', rep: rep || activa };
    };
    // Contrato: se carga la lista y, si está vacío, se propone el de la ubicación actual del equipo
    cargarContratos();
    const contratoSugerido = Vue.computed(() => contratoDeEquipo(equipoFormMant.value));
    Vue.watch(() => [showFormMantencionModal.value, formMant.value && formMant.value.afi, contratoSugerido.value], () => {
      const f = formMant.value;
      if (showFormMantencionModal.value && f && !isEditingMantencion.value && !f.contrato && contratoSugerido.value) f.contrato = contratoSugerido.value;
    });
    // 2026-12-16: AFI OTROS → equipo externo (lista: bd_equipos_externos + los que ya están en el Historial)
    const esOtrosForm = Vue.computed(() => String(formMant.value && formMant.value.afi || '').trim().toUpperCase() === 'OTROS');
    const externosTabla = Vue.ref([]); let externosCargados = false;
    // 2026-12-24: si llega un tipo antiguo junto ("PREVENTIVA 250 HRS", desde una OT), se separa en tipo + horas
    Vue.watch(() => formMant.value && formMant.value.tipoMant, () => { if (/\d|INTERMEDIA|MANTENCION/i.test(String(formMant.value.tipoMant || ''))) separarTipoMant(formMant.value); });
    Vue.watch(esOtrosForm, async (v) => {
      if (!v || externosCargados) return; externosCargados = true;
      try { const { supabaseClient: c, sb: q } = await import('../../core/supabase.js'); externosTabla.value = (await q(c.from('bd_equipos_externos').select('afi,descripcion,empresa'))) || []; } catch (_) { externosCargados = false; }
    }, { immediate: true });
    const externosForm = Vue.computed(() => {
      const m = new Map();
      externosTabla.value.forEach(x => { const k = String(x.afi || '').trim().toUpperCase(); if (k) m.set(k, { afi: k, descripcion: x.descripcion || '', empresa: x.empresa || '' }); });
      comunes().dbIntervenciones.value.filter(i => String(i.afi).trim().toUpperCase() === 'OTROS').forEach(i => {
        const p = String(i.equipo || '').split('·').map(t => t.trim()); const mm = String(i.equipo || '').match(/·\s*AFI\s+(.+?)\s*·/);
        if (mm) { const k = mm[1].trim().toUpperCase(); if (!m.has(k)) m.set(k, { afi: k, descripcion: p[0] || '', empresa: p[2] || '' }); }
      });
      return [...m.values()].sort((a, b) => a.afi.localeCompare(b.afi));
    });
    const elegirExterno = () => {
      const f = formMant.value, k = String(f.extAfi || '').trim().toUpperCase(); f.extAfi = k;
      const x = externosForm.value.find(e => e.afi === k);
      if (x) { if (!f.extEmpresa) f.extEmpresa = x.empresa; if (!f.extDesc) f.extDesc = x.descripcion; }
    };
    return { TIPOS_TRABAJO, HORAS_MANT, ADICIONALES_SUGERIDOS, agregarAdicional, quitarAdicional,
      esOtrosForm, externosForm, elegirExterno,
      listaContratos, contratoSugerido,
      tallerSinPrograma,
      otsAbiertasDeAfi, textoOT, estadoOT, dbOTCargadas, otCerradaForm,
      ...comunes(), ...A, colaIds, colaPos,
      guardarYSiguiente: async () => { agregarOCFormMant(); if (await guardarMantencionForm()) A.siguienteCola(); },
      showFormMantencionModal, isEditingMantencion, formMant,
      // si quedó un N° OC escrito sin presionar "Agregar", se agrega antes de guardar
      guardarMantencionForm: () => { agregarOCFormMant(); return guardarMantencionForm(); },
      agregarFilaFiltro, eliminarFilaFiltro, subirArchivoHistorial, leerAlAdjuntar, lecturaForm, CAUSAS_FALLA_HOJA,
      separandoDocs, subirDocAparte, quitarDocAparte, separarDelAdjunto, pagsManual, separarManual,
      equipoFormMant, filtrosRequeridosFormMant, cargarFiltrosDelModelo, autocompletarFilaFiltro,
      listaTiposFiltro, listaProveedoresFiltro, listaMarcasFiltro, fmtPrecio, programasDelAfi, programaEsReparacion,
      dbOC, fmtCLP, ocNuevaFormMant, ocsFormMant, totalOcsFormMant, agregarOCFormMant, quitarOCFormMant, ocsSugeridasFormMant
    };
  }
};
