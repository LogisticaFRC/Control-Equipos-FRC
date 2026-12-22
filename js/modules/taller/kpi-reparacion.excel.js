// =====================================================================
// PROGRAMAS REPARACIÓN · Excel del KPI · 2026-12-21
// Hojas: Resumen KPI (tarjetas, gráficos y tablas) · Detalle equipos · Entradas taller · Reportes · Tareas OT.
// Programados en AZUL, no programados en VIOLETA. Lo arma la pestaña KPI (kpi-reparacion.view.js).
// =====================================================================
import { nuevoLibro, hojaTabla, hojaDashboard, descargarLibro, fechaExcel } from '../../core/excel.js';
import { normalizarFecha, formatDateForDisplay } from '../../core/utils.js';

const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const AZUL = 'FFDBEAFE', VIOLETA = 'FFEDE9FE';
const estiloGrupo = (col) => (f) => (String(f[col]).startsWith('NO PROG') ? { fill: VIOLETA, font: { color: { argb: 'FF5B21B6' } } } : { fill: AZUL });

/**
 * d = { prog, ind, G, filas, T2, trabajosKpi, grupos, tareasGrupo, demorados, tipoDe, eqDe, actividadHecha }
 */
export const exportarKpiReparacionExcel = async (d) => {
  const { prog, ind, G, filas, T2, tareasGrupo, demorados, tipoDe, eqDe, actividadHecha } = d;
  const { wb, logo } = await nuevoLibro();
  const nombre = String(prog.nombre_programa || prog.mes || 'Programa').toUpperCase();
  const vig = `Vigencia ${formatDateForDisplay(normalizarFecha(prog.fecha_inicio_programa))} al ${formatDateForDisplay(normalizarFecha(prog.fecha_termino_programa))}`;
  const wp = tareasGrupo.find(g => g.t === 'Programados') || {}, wn = tareasGrupo.find(g => g.t === 'No programados') || {};
  const P = ind.prog, N = ind.noProg, m = ind.general.mayor;
  const tk = Object.fromEntries(d.trabajosKpi.map(k => [k.t, k]));

  // ---------- 1. RESUMEN KPI ----------
  await hojaDashboard(wb, logo, {
    nombre: 'Resumen KPI', titulo: `KPI PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: vig,
    kpis: [
      { t: 'Equipos trabajados', v: G.total, sub: `${P.total} programados + ${N.total} no programados`, color: 'gris' },
      { t: 'Realizados (todos)', v: `${G.reparados} · ${pct(G.reparados, G.total)}%`, sub: 'programados + no programados', color: 'verde' },
      { t: 'En taller ahora', v: ind.general.enTaller, sub: 'programados y no programados', color: 'ambar' },
      { t: 'Días promedio en taller', v: ind.general.promDias ?? '-', sub: 'equipos que ya salieron', color: 'ambar' },
      { t: 'Más demorado', v: m ? `AFI ${m.afi}` : '-', sub: m ? `${m.dias} días${m.abierta ? ' (sigue adentro)' : ''}` : '', color: 'rojo' },
      { t: 'Reingresos', v: ind.general.reingresos.length, sub: ind.general.reingresos.map(x => `${x.afi}×${x.n}`).join(' · ') || 'ninguno', color: 'gris' },

      { t: 'Programados', v: `${P.total} · ${pct(P.total, G.total)}%`, sub: `de ${G.total} equipos · ${G.entP} entraron (${pct(G.entP, G.entraron)}% de los que entraron)`, color: 'azul' },
      { t: 'Prog. realizados', v: `${P.reparados} · ${pct(P.reparados, P.total)}%`, sub: `${pct(P.reparados, G.total)}% del total de equipos`, color: 'azul' },
      { t: 'Prog. en taller', v: P.enTaller, sub: `${P.porIngresar} por ingresar`, color: 'azul' },
      { t: 'Prog. días promedio', v: P.promDias ?? '-', sub: 'por entrada', color: 'azul' },
      { t: 'Prog. tareas OT', v: `${wp.hechas || 0}/${wp.total || 0}`, sub: `${pct(wp.hechas, wp.total)}% hechas`, color: 'azul' },
      { t: 'Prog. reportes', v: wp.reportes || 0, sub: `${r1(wp.hh || 0)} h hombre`, color: 'azul' },

      { t: 'No programados (entraron)', v: `${N.total} · ${pct(N.total, G.total)}%`, sub: `de ${G.total} equipos · ${pct(G.entN, G.entraron)}% de los que entraron`, color: 'violeta' },
      { t: 'No prog. realizados', v: `${N.reparados} · ${pct(N.reparados, N.total)}%`, sub: `${pct(N.reparados, G.total)}% del total de equipos`, color: 'violeta' },
      { t: 'No prog. en taller', v: N.enTaller, sub: 'trabajándose ahora', color: 'violeta' },
      { t: 'No prog. días promedio', v: N.promDias ?? '-', sub: 'por entrada', color: 'violeta' },
      { t: 'No prog. tareas OT', v: `${wn.hechas || 0}/${wn.total || 0}`, sub: `${pct(wn.hechas, wn.total)}% hechas`, color: 'violeta' },
      { t: 'No prog. reportes', v: wn.reportes || 0, sub: `${r1(wn.hh || 0)} h hombre`, color: 'violeta' },

      ...['Tareas OT hechas', 'Reportes Historial', 'Reparaciones terminadas', 'Horas hombre', 'Tareas por equipo', 'H. hombre por equipo']
        .filter(t => tk[t]).map(t => ({ t, v: tk[t].v, sub: tk[t].s, color: 'verde' }))
    ],
    graficos: [
      { titulo: 'Composición de los equipos', cfg: { type: 'doughnut', data: { labels: ['Prog. realizados', 'Prog. pendientes', 'No prog. realizados', 'No prog. en taller'],
        datasets: [{ data: [P.reparados, P.total - P.reparados, N.reparados, N.total - N.reparados], backgroundColor: ['#2563eb', '#93c5fd', '#7c3aed', '#c4b5fd'] }] } } },
      { titulo: 'Total equipos: programados vs no programados', cfg: { type: 'pie', data: { labels: [`Programados ${P.total} (${pct(P.total, G.total)}%)`, `No programados ${N.total} (${pct(N.total, G.total)}%)`], datasets: [{ data: [P.total, N.total], backgroundColor: ['#2563eb', '#7c3aed'] }] } } },
      { titulo: 'Programados vs No programados', cfg: { type: 'bar', data: { labels: ['Total', 'Realizados', 'En taller', 'Reportes'],
        datasets: [{ label: 'Programados', data: [P.total, P.reparados, P.enTaller, wp.reportes || 0], backgroundColor: '#2563eb' }, { label: 'No programados', data: [N.total, N.reparados, N.enTaller, wn.reportes || 0], backgroundColor: '#7c3aed' }] } } },
      { titulo: 'Promedio de días en taller por nave', cfg: { type: 'bar', data: { labels: ind.porNave.map(n => n.nave), datasets: [{ label: 'Días promedio', data: ind.porNave.map(n => n.prom), backgroundColor: '#f59e0b' }] } } },
      { titulo: 'Trabajos más hechos', cfg: { type: 'bar', data: { labels: T2.causas.map(c => c.k.length > 28 ? c.k.slice(0, 28) + '…' : c.k), datasets: [{ label: 'Reportes', data: T2.causas.map(c => c.v), backgroundColor: '#10b981' }] }, options: { indexAxis: 'y' } } }
    ],
    tablas: [
      { titulo: 'PROGRAMADOS vs NO PROGRAMADOS', columnas: [{ t: 'Indicador' }, { t: 'Programados' }, { t: 'No programados' }, { t: 'Total' }],
        filas: [
          ['Equipos', P.total, N.total, G.total],
          ['% del total de equipos', `${pct(P.total, G.total)}%`, `${pct(N.total, G.total)}%`, '100%'],
          ['Entraron al taller', G.entP, G.entN, G.entraron],
          ['% de los que entraron', `${pct(G.entP, G.entraron)}%`, `${pct(G.entN, G.entraron)}%`, '100%'],
          ['No programados por cada programado', '-', P.total ? r1(N.total / P.total) : '-', '-'],
          ['Realizados', P.reparados, N.reparados, G.reparados],
          ['% realizados del grupo', `${pct(P.reparados, P.total)}%`, `${pct(N.reparados, N.total)}%`, `${pct(G.reparados, G.total)}%`],
          ['% realizados del total', `${pct(P.reparados, G.total)}%`, `${pct(N.reparados, G.total)}%`, `${pct(G.reparados, G.total)}%`],
          ['En taller ahora', P.enTaller, N.enTaller, ind.general.enTaller],
          ['Por ingresar', P.porIngresar, '-', P.porIngresar],
          ['Días promedio en taller', P.promDias ?? '-', N.promDias ?? '-', ind.general.promDias ?? '-'],
          ['Tareas OT hechas / total', `${wp.hechas || 0} / ${wp.total || 0}`, `${wn.hechas || 0} / ${wn.total || 0}`, `${(wp.hechas || 0) + (wn.hechas || 0)} / ${(wp.total || 0) + (wn.total || 0)}`],
          ['Reportes del Historial', wp.reportes || 0, wn.reportes || 0, (wp.reportes || 0) + (wn.reportes || 0)],
          ['Reparaciones terminadas', wp.terminadas || 0, wn.terminadas || 0, (wp.terminadas || 0) + (wn.terminadas || 0)],
          ['Horas hombre', r1(wp.hh || 0), r1(wn.hh || 0), r1((wp.hh || 0) + (wn.hh || 0))]
        ] },
      { titulo: 'PROMEDIO DE DÍAS POR NAVE', columnas: [{ t: 'Nave' }, { t: 'Salidas' }, { t: 'Días promedio' }], filas: ind.porNave.map(n => [n.nave, n.n, n.prom]) },
      { titulo: 'MÁS DEMORADOS', columnas: [{ t: 'AFI' }, { t: 'Grupo' }, { t: 'Tipo' }, { t: 'Nave' }, { t: 'Ingreso' }, { t: 'Salida' }, { t: 'Días' }],
        filas: demorados.map(x => [`AFI ${x.afi}`, x.prog ? 'PROGRAMADO' : 'NO PROGRAMADO', tipoDe(x.afi), x.nave, formatDateForDisplay(x.ing), x.sal ? formatDateForDisplay(x.sal) : 'EN TALLER', x.dias]) },
      { titulo: 'REINGRESOS', columnas: [{ t: 'AFI' }, { t: 'Tipo' }, { t: 'Entradas' }], filas: ind.general.reingresos.map(x => [`AFI ${x.afi}`, tipoDe(x.afi), x.n]) },
      { titulo: 'TRABAJOS MÁS HECHOS (causa del reporte)', columnas: [{ t: 'Trabajo' }, { t: 'Reportes' }], filas: T2.causas.map(c => [c.k, c.v]) },
      { titulo: 'MECÁNICOS / EJECUTANTES', columnas: [{ t: 'Nombre' }, { t: 'Reportes' }, { t: 'Tareas OT' }, { t: 'Horas hombre' }], filas: T2.mecanicos.map(x => [x.k, x.rep, x.tar, r1(x.hh)]) },
      { titulo: 'POR TIPO DE EQUIPO', columnas: [{ t: 'Tipo' }, { t: 'Equipos' }, { t: 'Realizados' }, { t: 'Reportes' }, { t: 'Días promedio' }], filas: T2.tipos.map(t => [t.tipo, t.n, t.rep, t.reportes, t.dias ?? '-']) }
    ]
  });

  // ---------- 2. DETALLE POR EQUIPO ----------
  hojaTabla(wb, logo, {
    nombre: 'Detalle equipos', titulo: `KPI PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Detalle por equipo · ${vig} · azul = programado, violeta = no programado`,
    columnas: [{ t: 'AFI', w: 11, bold: true }, { t: 'GRUPO', w: 16 }, { t: 'TIPO', w: 20, al: 'left' }, { t: 'MARCA', w: 14 }, { t: 'MODELO', w: 14 }, { t: 'ESTADO', w: 13, bold: true },
      { t: 'INGRESO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'SALIDA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'ENTRADAS', w: 9 }, { t: 'DÍAS TALLER', w: 10, bold: true }, { t: 'NAVE(S)', w: 16 },
      { t: 'TAREAS OT HECHAS', w: 10 }, { t: 'TAREAS OT TOTAL', w: 10 }, { t: '% TAREAS', w: 9 }, { t: 'REPORTES', w: 9 }, { t: 'H. HOMBRE', w: 9 }, { t: 'REP. TERMINADAS', w: 10 },
      { t: 'TRABAJOS (HISTORIAL)', w: 60, al: 'left' }],
    filas: filas.map(x => { const eq = eqDe(x.afi) || {}; return [
      `AFI ${x.afi}`, x.tipo, eq.tipo || '', eq.marca || '', eq.modelo || '', x.estado,
      x.e.n ? (fechaExcel(x.e.ingreso) || '-') : '-', x.e.n ? (x.e.abierta ? 'EN TALLER' : (fechaExcel(x.e.salida) || '-')) : '-', x.e.n || 0, x.e.n ? x.e.total : '-',
      [...new Set(x.e.entradas.map(en => en.nave))].join(', ') || '-',
      x.w.hechas, x.w.total, x.w.total ? `${pct(x.w.hechas, x.w.total)}%` : '-', x.w.reportes.length, r1(x.w.hh), x.w.terminadas,
      x.w.reportes.map(r => `${formatDateForDisplay(normalizarFecha(r.fecha))} ${r.causaDetallada || r.causa || ''}`).join(' | ') || '-'
    ]; }),
    estiloFila: estiloGrupo(1)
  });

  // ---------- 3. ENTRADAS AL TALLER ----------
  const entradas = filas.flatMap(x => x.e.entradas.map((en, i) => [`AFI ${x.afi}`, x.tipo, tipoDe(x.afi), i + 1, en.nave, fechaExcel(en.ing) || '-', en.sal ? (fechaExcel(en.sal) || '-') : 'EN TALLER', en.dias, en.abierta ? 'EN TALLER' : 'SALIÓ']));
  if (entradas.length) hojaTabla(wb, logo, {
    nombre: 'Entradas taller', titulo: `KPI PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Cada entrada al taller · ${vig}`,
    columnas: [{ t: 'AFI', w: 11, bold: true }, { t: 'GRUPO', w: 16 }, { t: 'TIPO', w: 20, al: 'left' }, { t: 'N° ENTRADA', w: 10 }, { t: 'NAVE', w: 12 },
      { t: 'INGRESO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'SALIDA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'DÍAS', w: 8, bold: true }, { t: 'SITUACIÓN', w: 12 }],
    filas: entradas, estiloFila: estiloGrupo(1)
  });

  // ---------- 4. REPORTES DEL HISTORIAL ----------
  const reportes = filas.flatMap(x => x.w.reportes.map(r => ({ x, r }))).sort((a, b) => String(normalizarFecha(a.r.fecha)).localeCompare(String(normalizarFecha(b.r.fecha))))
    .map(({ x, r }) => [fechaExcel(normalizarFecha(r.fecha)) || '-', `AFI ${x.afi}`, x.tipo, tipoDe(x.afi), r.numeroFolio || '-', r.numeroOT || '-',
    String(r.causaDetallada || r.causa || '').toUpperCase(), r.descripcion || '-', [r.mec1, r.mec2, r.mec3, r.mec4].filter(s => String(s || '').trim()).join(', ') || '-', r.horaTotal || '-', r.reparacionTerminada ? 'SÍ' : 'NO']);
  if (reportes.length) hojaTabla(wb, logo, {
    nombre: 'Reportes', titulo: `KPI PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Reportes del Historial de los equipos en la vigencia · ${vig}`,
    columnas: [{ t: 'FECHA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'AFI', w: 11, bold: true }, { t: 'GRUPO', w: 16 }, { t: 'TIPO', w: 18, al: 'left' }, { t: 'FOLIO', w: 9 }, { t: 'OT', w: 9 },
      { t: 'TRABAJO / CAUSA', w: 30, al: 'left' }, { t: 'DESCRIPCIÓN', w: 60, al: 'left' }, { t: 'MECÁNICOS', w: 28, al: 'left' }, { t: 'HORAS', w: 9 }, { t: 'TERMINA REPARACIÓN', w: 11 }],
    filas: reportes, estiloFila: estiloGrupo(2)
  });

  // ---------- 5. TAREAS DE LAS OT DE TALLER ----------
  const tareas = filas.flatMap(x => x.w.acts.map(a => [`AFI ${x.afi}`, x.tipo, a.ot && a.ot.folio ? a.ot.folio : '-', a.a.descripcion || '', a.a.ejecutante || '-',
    fechaExcel(a.a.f_inicio) || '-', fechaExcel(a.a.f_term) || '-', actividadHecha(a.a) ? 'HECHA' : 'PENDIENTE']));
  if (tareas.length) hojaTabla(wb, logo, {
    nombre: 'Tareas OT', titulo: `KPI PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Tareas de las OT de taller · ${vig}`,
    columnas: [{ t: 'AFI', w: 11, bold: true }, { t: 'GRUPO', w: 16 }, { t: 'OT', w: 9 }, { t: 'TAREA', w: 60, al: 'left' }, { t: 'EJECUTANTE', w: 22, al: 'left' },
      { t: 'INICIO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'TÉRMINO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'ESTADO', w: 11, bold: true }],
    filas: tareas, estiloFila: estiloGrupo(1)
  });

  await descargarLibro(wb, `KPI_Reparacion_${nombre.replace(/[^A-Z0-9]+/g, '_')}.xlsx`);
};
