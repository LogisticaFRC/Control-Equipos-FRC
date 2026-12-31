// =====================================================================
// INVENTARIO AFI · Modal "Perfil de Equipo y Dashboard Individual"
// =====================================================================
import template from './perfil-equipo.template.js';
import { comunes } from '../../core/comunes.js';
import { datosVersion } from '../../core/store.js';
import * as P from './perfil.service.js';
import { abrirBajaEquipo } from './baja.service.js';
import { dbEquipos } from '../../core/store.js';
import { esVehiculo } from './inventario.mapper.js';
import { dbIntervenciones } from '../../core/store.js';
import { analizarFallas, hallazgosEquipo, htmlHallazgo, claseNivel, fmtMin, piezaPorKey, motivoPorKey, sinTildes, saludEquipo, TIPO_REGISTRO } from '../../core/analisis-fallas.js';
import { ciclosEquipo, AGRUPAR_POR } from '../fallas/fallas.service.js';   // cada cuántas horas falla (2026-12-31)
import { hallazgosHoras, fmtHoro } from '../../core/horas-falla.js';
import { HoroFalla, CiclosFalla } from '../fallas/horas-falla.view.js';
import { mismoAfi, formatDateForDisplay as fmtF } from '../../core/utils.js';
import { exportarHistorialEquipoExcel, exportandoHistorial } from '../historial/historial.export.js';
import { tieneConocimiento } from '../../core/conocimiento-fallas.js';
import { getBadgeClass } from './inventario.service.js';
import { getHistorialMovimientosAFI } from '../movimientos/movimientos.service.js';
import { editarMantencion, eliminarMantencion } from '../historial/historial.service.js';
import { requeridosPorModelo, irAFiltrosDelModelo, fmtPrecio } from '../filtros/filtros.service.js';
import { costoModelo, proyeccionEquipo, horasProyeccion, cargarConfigCostos, configCostos, exportarCostosExcel, exportandoCostos, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT } from '../costos/costos.service.js';
import { AceitesModelo, vaEnMant, unidadesMant } from '../filtros/filtros-mant.js';   // 250/500/1000 + aceites compatibles en Filtros y ficha (2026-12-02)
import MotorEquipo from './motor-equipo.view.js';
import FichaAccesorio from './ficha-accesorio.view.js';   // ficha técnica de accesorios (2026-12-17)
import HorometroLog from './horometro-log.view.js';   // historial de horómetro, solo Admin general (2026-11-27)   // pestaña Motor y fabricante (2026-11-19)
import EstandarEquipo from '../estandarizacion/estandar-perfil.view.js';   // pestaña Estandarización (2026-11-18)
import OtsEquipo, { otsAbiertasDelEquipo } from './ots-equipo.view.js';
import OtAbiertasEquipo from './ot-abiertas-equipo.view.js';   // aviso de OT abiertas arriba del perfil (2026-12-01)   // pestaña OT asignadas (2026-11-17)
import { fmtCLP, irAOC, ocsDelEquipo, totalOCEquipo, detalleOCsMantencion, totalOCMantencion, mantencionesDeOC } from '../oc/oc.service.js';
import { TiemposEquipo } from '../indicadores/tiempos.view.js';   // tiempo promedio por actividad del equipo (2026-11-18)

const { onMounted, onBeforeUnmount, watch, nextTick, computed, ref } = Vue;

export default {
  name: 'PerfilEquipo',
  components: { OtsEquipo, OtAbiertasEquipo, EstandarEquipo, TiemposEquipo, MotorEquipo, HorometroLog, AceitesModelo, FichaAccesorio, HoroFalla, CiclosFalla },
  template,
  setup() {
    let chartCausas = null, chartTipos = null;
    const destruir = () => { chartCausas?.destroy(); chartTipos?.destroy(); chartCausas = chartTipos = null; };

    const renderPerfilCharts = () => nextTick(() => {
      if (!P.showPerfilEquipoModal.value || !P.perfilEquipo.value.afi) return;
      destruir();
      const arr = P.getHistorialIntervencionesFiltradoAFI(P.perfilEquipo.value.afi);
      try {
        const ctx1 = document.getElementById('chartPerfilCausas');
        if (ctx1) {
          const cMap = {};
          arr.forEach(i => { const c = String(i.causa || 'S/C').trim().toUpperCase(); cMap[c] = (cMap[c] || 0) + 1; });
          const labels = Object.keys(cMap), vals = Object.values(cMap);
          chartCausas = new Chart(ctx1, {
            type: 'bar',
            data: { labels: labels.length ? labels : ['Sin datos'], datasets: [{ data: vals.length ? vals : [0], backgroundColor: '#f59e0b' }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
          });
        }
        const ctx2 = document.getElementById('chartPerfilTipos');
        if (ctx2) {
          const t = { PREVENTIVA: 0, PREDICTIVA: 0, CORRECTIVA: 0, OTRAS: 0 };
          arr.forEach(i => {
            const v = String(i.tipoMant || '').toUpperCase();
            if (v.includes('PREVENT')) t.PREVENTIVA++; else if (v.includes('PREDICT')) t.PREDICTIVA++; else if (v.includes('CORRECT')) t.CORRECTIVA++; else t.OTRAS++;
          });
          chartTipos = new Chart(ctx2, {
            type: 'doughnut',
            data: { labels: ['Preventiva', 'Predictiva', 'Correctiva', 'Otras'], datasets: [{ data: [t.PREVENTIVA, t.PREDICTIVA, t.CORRECTIVA, t.OTRAS], backgroundColor: ['#2563eb', '#8b5cf6', '#dc2626', '#64748b'] }] },
            options: { responsive: true, maintainAspectRatio: false }
          });
        }
      } catch (e) { console.error('Error gráficos perfil:', e); }
    });

    onMounted(renderPerfilCharts);
    // Antes los gráficos solo cambiaban al presionar "Limpiar"; ahora siguen a los filtros.
    watch([P.perfilFiltroFechaInicio, P.perfilFiltroFechaFin, P.perfilFiltroCausa, datosVersion], renderPerfilCharts);
    // Los gráficos están en la pestaña Historial: se redibujan al abrirla
    watch(P.perfilTab, (t) => { if (t === 'historial') renderPerfilCharts(); });

    // ---------- Análisis de fallas del equipo (core/analisis-fallas.js) ----------
    const fallasIncluirMant = ref(false);
    const analisisGeneral = computed(() => analizarFallas(dbIntervenciones.value, dbEquipos.value));
    const ciclos = computed(() => { const afi = P.perfilEquipo.value.afi; return afi ? ciclosEquipo(afi, dbIntervenciones.value.filter(i => mismoAfi(i.afi, afi))) : null; });
    const fallasEquipo = computed(() => {
      const afi = P.perfilEquipo.value.afi;
      const regs = dbIntervenciones.value.filter(i => mismoAfi(i.afi, afi));
      const a = analizarFallas(regs, dbEquipos.value, { incluirMantenciones: fallasIncluirMant.value });
      const res = a.equiposRank[0] || null;
      const salud = saludEquipo(regs);   // 2026-12-24: lo bueno (inspecciones / pruebas OK, días sin fallas)
      // 2026-12-31: el problema que se repite cada tantas horas va entre los primeros (el Resumen muestra 4)
      const hallazgos = hallazgosEquipo(res, fallasIncluirMant.value ? null : analisisGeneral.value, salud);
      hallazgos.splice(1, 0, ...hallazgosHoras(ciclos.value));
      return { res, salud, lista: a.lista.slice().reverse(), hallazgos };
    });
    const agruparPerfil = ref('problema');
    // Filtros de "Registros clasificados" (pestaña Fallas)
    const F0 = () => ({ texto: '', sistema: '', pieza: '', motivo: '', causa: '' });
    const fRegs = ref(F0());
    const limpiarFRegs = () => { fRegs.value = F0(); };
    const piezaCausas = ref(null);   // pieza con "¿por qué?" abierto (null = se muestra la que más falla si se repite)
    watch(() => P.perfilEquipo.value.afi, () => { piezaCausas.value = null; });
    watch(() => P.perfilEquipo.value.afi, limpiarFRegs);
    const contarOps = (lista, clave, etiqueta) => {
      const m = new Map();
      lista.forEach(x => [].concat(clave(x)).forEach(k => { if (k) m.set(k, (m.get(k) || 0) + 1); }));
      return Array.from(m.entries()).map(([key, n]) => ({ key, n, label: etiqueta(key) })).sort((a, b) => b.n - a.n);
    };
    const opcionesRegs = computed(() => {
      const l = fallasEquipo.value.lista;
      return {
        sistemas: contarOps(l, x => x.cat.key, k => (l.find(x => x.cat.key === k)?.cat.label) || k),
        piezas: contarOps(l, x => x.piezas, k => piezaPorKey(k)?.label || k),
        motivos: contarOps(l, x => x.motivo, k => motivoPorKey(k).label),
        causas: contarOps(l, x => String(x.r.causa || '').trim().toUpperCase(), k => k)
      };
    });
    const regsFallasFiltrados = computed(() => {
      const f = fRegs.value, t = sinTildes(f.texto).trim();
      return fallasEquipo.value.lista.filter(x =>
        (!f.sistema || x.cat.key === f.sistema) && (!f.pieza || x.piezas.includes(f.pieza)) && (!f.motivo || x.motivo === f.motivo) &&
        (!f.causa || String(x.r.causa || '').trim().toUpperCase() === f.causa) &&
        (!t || sinTildes(`${x.r.causa} ${x.r.causaDetallada} ${x.r.descripcion}`).includes(t)));
    });
    const totalRegistrosEquipo = computed(() => dbIntervenciones.value.filter(i => mismoAfi(i.afi, P.perfilEquipo.value.afi)).length);
    const getBadgeEstadoPerfil = (est) => getBadgeClass(est);
    onBeforeUnmount(destruir);

    const resetFiltrosPerfil = () => P.resetFiltrosPerfil();

    // Vehículos (AFI = patente): el horómetro es KILOMETRAJE
    const esVehPerfil = computed(() => esVehiculo(P.perfilEquipo.value));
    const uH = computed(() => esVehPerfil.value ? 'km' : 'h');

    // Filtros que usa el equipo: se leen del módulo FILTROS (marca + modelo). Se corrigen solo allá.
    // Exportar hoja de vida (respeta los filtros de fecha y causa del Perfil)
    const exportarHojaVida = () => {
      const t = [];
      if (P.perfilFiltroCausa.value !== 'ALL') t.push('Causa: ' + P.perfilFiltroCausa.value);
      if (P.perfilFiltroFechaInicio.value || P.perfilFiltroFechaFin.value) t.push(`Fechas: ${P.perfilFiltroFechaInicio.value ? fmtF(P.perfilFiltroFechaInicio.value) : '…'} a ${P.perfilFiltroFechaFin.value ? fmtF(P.perfilFiltroFechaFin.value) : '…'}`);
      const eq = dbEquipos.value.find(e => mismoAfi(e.afi, P.perfilEquipo.value.afi)) || P.perfilEquipo.value;
      return exportarHistorialEquipoExcel(eq, P.getHistorialIntervencionesFiltradoAFI(P.perfilEquipo.value.afi), t.join(' · '));
    };
    const filtrosRequeridosPerfil = computed(() => requeridosPorModelo(P.perfilEquipo.value.marca, P.perfilEquipo.value.modelo));
    // Costo de mantención (pestaña "Costo mantención")
    onMounted(() => cargarConfigCostos());
    const costoPerfil = computed(() => { configCostos.value; return costoModelo(P.perfilEquipo.value.marca, P.perfilEquipo.value.modelo); });
    const proyPerfil = computed(() => proyeccionEquipo(P.perfilEquipo.value, horasProyeccion.value, costoPerfil.value));
    const verFiltrosDelPerfil = () => {
      irAFiltrosDelModelo(P.perfilEquipo.value.marca, P.perfilEquipo.value.modelo);
      P.showPerfilEquipoModal.value = false;
    };

    return {
      ...comunes(), ...P, resetFiltrosPerfil, renderPerfilCharts, esVehPerfil, uH,
      ciclos, agruparPerfil, AGRUPAR_POR, fmtHoro,
      piezaCausas, tieneConocimiento,
      TIPO_REGISTRO, fallasIncluirMant, fallasEquipo, totalRegistrosEquipo, fRegs, limpiarFRegs, opcionesRegs, regsFallasFiltrados, piezaPorKey, motivoPorKey, getBadgeEstadoPerfil, htmlHallazgo, claseNivel, fmtMin,
      getHistorialMovimientosAFI, editarMantencion, eliminarMantencion,
      filtrosRequeridosPerfil, verFiltrosDelPerfil, fmtPrecio, vaEnMant, unidadesMant,
      exportarHojaVida, exportandoHistorial,
      costoPerfil, proyPerfil, horasProyeccion, exportarCostosExcel, exportandoCostos, TIPOS_MANT, ETIQ_MANT, estiloMant: ESTILO_MANT,
      fmtCLP, irAOC, ocsDelEquipo, totalOCEquipo, detalleOCsMantencion, totalOCMantencion, mantencionesDeOC,
      otsAbiertasDelEquipo,
      abrirBajaEquipo, buscarEquipoPorId: (id) => dbEquipos.value.find(e => e.id === id)
    };
  }
};
