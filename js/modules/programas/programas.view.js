// =====================================================================
// PROGRAMAS · Componente (carpeta Reparación o Mantención, tablas por nave, Gantt)
// Se usa en dos submódulos del menú:
//   <programas-view tipo="MANTENCION">  → Programas Mantención
//   <programas-view tipo="REPARACION">  → Programas Reparación (pestaña "Programas y Gantt", junto al Taller)
// =====================================================================
import template from './programas.template.js';
import InterferenciasPrograma from './interferencias.view.js';   // 2026-11-23: interferencias diarias (programas de reparación)
import { comunes } from '../../core/comunes.js';
import * as S from './programas.service.js';
import { filtrosRequeridosAfi, kitsEnBodegaAfi, sePuedeArmarAfi, kitConsumidoItem, resumenKitsPrograma, abrirArmarKitParaAfi } from '../bodega/bodega.service.js';
import { dbProgramasItems, buscarEquipoPorAfi } from '../../core/store.js';
import { hoyISO, normalizarFecha } from '../../core/utils.js';
import { estadoItemTaller, repDeItem, progresoRep, ETIQUETA_ESTADO, ESTILO_ESTADO, cargarReparaciones, recargarTaller, colorAvance, textoAvance, dbReparaciones, ultimaNaveRep, ESTADO_REP } from '../taller/taller.service.js';
import { mismoAfi } from '../../core/utils.js';

const { computed, onMounted, watch } = Vue;

const CARPETAS = {
  REPARACION: { key: 'REPARACION', label: 'REPARACIÓN', icono: 'text-amber-600', iconoTipo: 'fa-wrench', cab: 'bg-amber-50 border-amber-200 hover:bg-amber-100', linea: 'border-amber-200', sub: 'bg-amber-50/60 border-amber-200 text-amber-900' },
  MANTENCION: { key: 'MANTENCION', label: 'MANTENCIÓN', icono: 'text-indigo-600', iconoTipo: 'fa-oil-can', cab: 'bg-indigo-50 border-indigo-200 hover:bg-indigo-100', linea: 'border-indigo-200', sub: 'bg-indigo-50/60 border-indigo-200 text-indigo-900' }
};

export default {
  name: 'ProgramasView',
  components: { InterferenciasPrograma },
  props: { tipo: { type: String, default: 'MANTENCION' } },
  template,
  setup(props) {
    const tipo = computed(() => String(props.tipo || 'MANTENCION').toUpperCase());
    const carpetasVisibles = computed(() => [CARPETAS[tipo.value]]);
    /** El programa seleccionado es de este submódulo. */
    const progDelTipo = computed(() => Boolean(S.progSelect.value.id) && String(S.progSelect.value.carpeta || '').toUpperCase() === tipo.value);

    /** Al entrar: si el programa seleccionado es del otro tipo, se elige el vigente (o el más reciente) de este tipo. */
    const elegirPorDefecto = () => {
      if (progDelTipo.value) return;
      const hoy = hoyISO();
      const progs = S.obtenerProgramasDeCarpeta(tipo.value);
      const vigente = progs.find(p => normalizarFecha(p.fecha_inicio_programa) <= hoy && hoy <= normalizarFecha(p.fecha_termino_programa));
      const reciente = [...progs].sort((a, b) => String(normalizarFecha(b.fecha_inicio_programa)).localeCompare(String(normalizarFecha(a.fecha_inicio_programa))))[0];
      const p = vigente || reciente;
      if (p) S.seleccionarProgramaObj(p);
    };
    onMounted(() => { S.cargarCarpetasProgramas(); elegirPorDefecto(); if (tipo.value === 'REPARACION') recargarTaller().catch(() => cargarReparaciones()); });
    /** Texto de la columna TALLER (programas de reparación). */
    const tallerDeItem = (item) => { const e = estadoItemTaller(item); const r = repDeItem(item); return e === 'EN_NAVE' ? `${r.nave} · ${progresoRep(r).pct}%` : ETIQUETA_ESTADO[e]; };
    /** 2026-11-20: avance de la OT de taller del equipo (ítems terminados / total) y PDF de lo hecho. */
    const avanceDeItem = (item) => { const r = repDeItem(item); if (!r) return null; const p = progresoRep(r); return p.total || p.pct ? p : null; };
    const abrirPDFItem = async (item) => {
      const r = repDeItem(item); if (!r) return;
      const w = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? null : window.open('', '_blank');
      if (w) w.document.write('<p style="font-family:Arial;padding:30px">Armando el PDF…</p>');
      const P = await import('../taller/pdf-reparacion.js'); await P.abrirPDFReparacion(r.id, w);
    };
    watch(() => S.obtenerProgramasDeCarpeta(tipo.value).length, elegirPorDefecto);
    // la pestaña Interferencias existe solo en programas de reparación
    watch(() => [S.progSelect.value.carpeta, tipo.value], () => { if (S.vistaProgramaMode.value === 'interferencias' && String(S.progSelect.value.carpeta || '').toUpperCase() !== 'REPARACION') S.vistaProgramaMode.value = 'tabla'; }, { immediate: true });

    // ---------- 2026-12-18: NAVE REAL (programas de reparación) ----------
    // Se olvida la nave planificada al inicio (va cambiando): cada equipo va en la nave donde ESTÁ hoy o donde se
    // REPARÓ (taller); si aún no entra a una nave → "POR INGRESAR". Los NO PROGRAMADOS van aparte, al lado.
    const NAVES_REAL = [...S.NAVES, 'POR INGRESAR'];
    const repRealItem = (item) => {
      const r0 = repDeItem(item); if (r0) return r0;
      const prog = S.progSelect.value || {}, ini = normalizarFecha(prog.fecha_inicio_programa) || '';
      const reps = dbReparaciones.value.filter(r => mismoAfi(r.afi, item.afi) && (String(r.programa_id) === String(item.programa_id) || (!ini || String(r.fecha_ingreso || '').slice(0, 10) >= ini)))
        .sort((a, b) => (a.estado === ESTADO_REP.LISTO) - (b.estado === ESTADO_REP.LISTO) || String(b.fecha_ingreso || '').localeCompare(String(a.fecha_ingreso || '')));
      return reps[0] || null;
    };
    const naveRealItem = (item) => { const r = repRealItem(item); const n = r ? (r.nave || ultimaNaveRep(r) || '') : ''; return n ? String(n).toUpperCase() : 'POR INGRESAR'; };
    const itemsNaveReal = (progId, nave) => { const fuera = new Set(S.obtenerItemsFueraDeRangoPrograma(progId).map(i => i.id)); return S.obtenerItemsPrograma(progId).filter(i => !fuera.has(i.id) && naveRealItem(i) === nave).sort((a, b) => (a.realizado - b.realizado) || String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true })); };
    const noProgramadosProg = computed(() => {
      const prog = S.progSelect.value; if (!prog || String(prog.carpeta || '').toUpperCase() !== 'REPARACION') return [];
      const ini = normalizarFecha(prog.fecha_inicio_programa) || '0000-01-01', fin = normalizarFecha(prog.fecha_termino_programa) || '9999-12-31';
      return dbReparaciones.value.filter(r => r.programa_id == null && r.programa_item_id == null && r.estado !== ESTADO_REP.ESPERA)
        .filter(r => { const ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10); return r.estado === ESTADO_REP.LISTO ? (sal >= ini && sal <= fin) : (!ing || ing <= fin); })
        .map(r => ({ r, nave: String(r.nave || ultimaNaveRep(r) || '-').toUpperCase(), listo: r.estado === ESTADO_REP.LISTO, eq: buscarEquipoPorAfi(r.afi) }))
        .sort((a, b) => a.listo - b.listo || a.nave.localeCompare(b.nave) || String(a.r.afi).localeCompare(String(b.r.afi), undefined, { numeric: true }));
    });
    // 2026-12-21: días en el taller + indicadores del programa de reparación
    const TALLER = { dbReparaciones, ultimaNaveRep, repDeItem };
    const indicRep = computed(() => (S.progSelect.value && String(S.progSelect.value.carpeta || '').toUpperCase() === 'REPARACION' ? S.indicadoresReparacion(S.progSelect.value, TALLER) : null));
    const estadiaItem = (item) => S.estadiaTaller(item.afi, S.progSelect.value, TALLER);
    const estadiaNP = (afi) => S.estadiaTaller(afi, S.progSelect.value, TALLER, true);
    const fDia = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
    const abrirPDFRep = async (r) => {
      const w = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? null : window.open('', '_blank');
      if (w) w.document.write('<p style="font-family:Arial;padding:30px">Armando el PDF…</p>');
      const P = await import('../taller/pdf-reparacion.js'); await P.abrirPDFReparacion(r.id, w);
    };

    /** Cumplimiento de todos los programas de este tipo. */
    const cumplimientoTipo = computed(() => {
      const ids = new Set(S.obtenerProgramasDeCarpeta(tipo.value).map(p => String(p.id)));
      const items = dbProgramasItems.value.filter(i => ids.has(String(i.programa_id)));
      return items.length ? Math.round(items.filter(i => i.realizado).length / items.length * 100) : 0;
    });

    return {
      indicRep, estadiaItem, estadiaNP, fDia, NAVES_REAL, naveRealItem, itemsNaveReal, noProgramadosProg, abrirPDFRep, ETIQUETA_ESTADO,
      ...comunes(), ...S, tipoProg: tipo, carpetasVisibles, progDelTipo, cumplimientoTipo, estadoItemTaller, tallerDeItem, ESTILO_ESTADO, avanceDeItem, abrirPDFItem, colorAvance, textoAvance,
      abrirModalAsignarEquipo: () => S.abrirModalAsignarEquipo(tipo.value),
      filtrosRequeridosAfi, kitsEnBodegaAfi, sePuedeArmarAfi, kitConsumidoItem, abrirArmarKitParaAfi,
      // la mantención INTERMEDIA (solo filtro de aire) no usa KIT
      resumenKitsPrograma: (items) => resumenKitsPrograma(items.filter(i => !S.esItemIntermedia(i)))
    };
  }
};
