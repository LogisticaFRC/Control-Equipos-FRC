// =====================================================================
// HISTORIAL · Modal "Registrar / Editar Mantención"
// =====================================================================
import template from './form-mantencion.template.js';
import { comunes } from '../../core/comunes.js';
import {
  showFormMantencionModal, isEditingMantencion, formMant, guardarMantencionForm,
  agregarFilaFiltro, eliminarFilaFiltro, subirArchivoHistorial, leerAlAdjuntar, lecturaForm, CAUSAS_FALLA_HOJA,
  equipoFormMant, filtrosRequeridosFormMant, cargarFiltrosDelModelo, autocompletarFilaFiltro
} from './historial.service.js';
import { listaTiposFiltro, listaProveedoresFiltro, listaMarcasFiltro, fmtPrecio } from '../filtros/filtros.service.js';
import { programasDelAfi, programaEsReparacion } from '../programas/programas.service.js';
import { dbOC, isAdmin, dbProgramasCalendarios } from '../../core/store.js';
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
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
    // que enlaza el reporte al programa de reparación "… SIN PROGRAMA" (los no programados).
    const T = Vue.shallowRef(null);
    Vue.onMounted(async () => { try { const m = await import('../taller/taller.service.js'); if (!m.dbReparaciones.value.length) await m.cargarReparaciones(); T.value = m; } catch (e) { /* sin taller */ } });
    const progSinPrograma = Vue.computed(() => dbProgramasCalendarios.value.find(p => /SIN\s*PROGRAMA/i.test(p.nombre_programa || p.mes || '') && programaEsReparacion(p.nombre_programa || p.mes)) || null);
    const tallerSinPrograma = (afi) => {
      const m = T.value; if (!afi || !m) return null;
      const rep = m.dbReparaciones.value.find(r => m.mismoAfi ? m.mismoAfi(r.afi, afi) : String(r.afi).toUpperCase() === String(afi).toUpperCase());
      const activa = m.repActivaAfi(afi);
      if (!activa || activa.programa_id != null) return null;
      const p = progSinPrograma.value;
      return { ubicacion: m.ubicacionRep(activa), valor: p ? (p.nombre_programa || p.mes) : '', nombre: p ? (p.nombre_programa || p.mes) : '', rep: rep || activa };
    };
    // 2026-12-11: si no existe el programa "REPARACION SIN PROGRAMA", al elegir la opción se crea solo (sin fechas,
    // así no cuenta como programa vigente en COMPITE ni en el Taller) y queda seleccionado.
    const NOMBRE_SIN = 'REPARACION SIN PROGRAMA';
    const creandoSin = Vue.ref(false);
    Vue.watch(() => formMant.value && formMant.value.programaCorrespondiente, async (v) => {
      const f = formMant.value; if (v !== '__crear_sin__' || !f || creandoSin.value) return;
      f.programaCorrespondiente = '';
      if (progSinPrograma.value) { f.programaCorrespondiente = progSinPrograma.value.nombre_programa || progSinPrograma.value.mes; return; }
      if (!confirm('Se creará el programa de reparación "' + NOMBRE_SIN + '" (para los equipos no programados del taller). ¿Continuar?')) return;
      creandoSin.value = true;
      const base = { tipo: 'REPARACION', carpeta: 'REPARACION', nombre_programa: NOMBRE_SIN, mes: NOMBRE_SIN };
      try {
        let data;
        try { data = await sb(supabaseClient.from(TABLAS.PROGRAMAS).insert([{ ...base, fecha_inicio_programa: null, fecha_termino_programa: null }]).select()); }
        catch (e0) { data = await sb(supabaseClient.from(TABLAS.PROGRAMAS).insert([{ ...base, fecha_inicio_programa: '2026-01-01', fecha_termino_programa: '2026-01-01' }]).select()); }   // si las fechas son obligatorias: fechas pasadas (no queda vigente)
        if (data && data[0]) dbProgramasCalendarios.value = [...dbProgramasCalendarios.value, data[0]];
        if (formMant.value) formMant.value.programaCorrespondiente = NOMBRE_SIN;
      } catch (err) { alert('No se pudo crear el programa "' + NOMBRE_SIN + '": ' + errMsg(err)); }
      finally { creandoSin.value = false; }
    });
    // Contrato: se carga la lista y, si está vacío, se propone el de la ubicación actual del equipo
    cargarContratos();
    const contratoSugerido = Vue.computed(() => contratoDeEquipo(equipoFormMant.value));
    Vue.watch(() => [showFormMantencionModal.value, formMant.value && formMant.value.afi, contratoSugerido.value], () => {
      const f = formMant.value;
      if (showFormMantencionModal.value && f && !isEditingMantencion.value && !f.contrato && contratoSugerido.value) f.contrato = contratoSugerido.value;
    });
    return {
      listaContratos, contratoSugerido,
      tallerSinPrograma,
      otsAbiertasDeAfi, textoOT, estadoOT, dbOTCargadas, otCerradaForm,
      ...comunes(), ...A, colaIds, colaPos,
      guardarYSiguiente: async () => { agregarOCFormMant(); if (await guardarMantencionForm()) A.siguienteCola(); },
      showFormMantencionModal, isEditingMantencion, formMant,
      // si quedó un N° OC escrito sin presionar "Agregar", se agrega antes de guardar
      guardarMantencionForm: () => { agregarOCFormMant(); return guardarMantencionForm(); },
      agregarFilaFiltro, eliminarFilaFiltro, subirArchivoHistorial, leerAlAdjuntar, lecturaForm, CAUSAS_FALLA_HOJA,
      equipoFormMant, filtrosRequeridosFormMant, cargarFiltrosDelModelo, autocompletarFilaFiltro,
      listaTiposFiltro, listaProveedoresFiltro, listaMarcasFiltro, fmtPrecio, programasDelAfi, programaEsReparacion,
      dbOC, fmtCLP, ocNuevaFormMant, ocsFormMant, totalOcsFormMant, agregarOCFormMant, quitarOCFormMant, ocsSugeridasFormMant
    };
  }
};
