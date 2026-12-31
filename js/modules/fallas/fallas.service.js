// =====================================================================
// ANÁLISIS DE FALLAS · Estado y filtros del módulo (Operaciones → Mantenimiento)
// El cálculo está en core/analisis-fallas.js (también lo usa el Perfil de Equipo).
// =====================================================================
import { dbIntervenciones, dbEquipos, dbMovimientos, currentTab } from '../../core/store.js';
import { empresaDe } from '../inventario/inventario.mapper.js';
import { normalizarFecha, sumarDiasISO, hoyISO, mismoAfi } from '../../core/utils.js';
import { analizarFallas, categoriaPorKey, CATEGORIAS_FALLA, CATEGORIA_OTROS, fmtMin, htmlHallazgo, claseNivel, categorizar, PIEZAS, MOTIVOS, MOTIVO_NO_INDICADO, piezaPorKey, motivoPorKey, detectarPiezas, detectarMotivo, esNoFalla, sinTildes, descripcionSinRutina, minutosTrabajo } from '../../core/analisis-fallas.js';
import { ciclosDe, ordenCiclos, horoDe, unidadHoro, registrarPiezas, AGRUPAR_POR, TIPO_CICLO } from '../../core/horas-falla.js';   // horómetro de cada falla y cada cuántas horas se repite (2026-12-31)
import { nuevoLibro, hojaTabla, descargarLibro, fechaExcel } from '../../core/excel.js';
import { errMsg } from '../../core/supabase.js';
import { esEquipoOtros } from '../inventario/inventario.mapper.js';
import { esAnualVencida } from '../../core/horometros.js';
import { programaEsReparacion } from '../programas/programas.service.js';
import { tipoNumeroOT } from '../ot/ot.service.js';

const { ref, computed, watch } = Vue;

// ---------- 2 ANÁLISIS (2026-11-30) ----------
// TERRENO   = fallas reales, NO planificadas (todo lo que no es del programa de reparación del taller).
// TALLER    = reparación PLANIFICADA: reportes enlazados a un programa de REPARACIÓN o a una OT de reparación (OTR).
export const AMBITOS = { TERRENO: 'Fallas en terreno', TALLER: 'Reparación en taller (programa)' };
export const ambitoFallas = ref('TERRENO');
export const esReparacionTaller = (i) => {
  try { if (i.programaCorrespondiente && programaEsReparacion(i.programaCorrespondiente)) return true; } catch (e) { /* */ }
  const t = i.numeroOT ? tipoNumeroOT(i.numeroOT) : null;
  return Boolean(t && t.tipo === 'OTR');
};

export { fmtMin, htmlHallazgo, claseNivel, categoriaPorKey, piezaPorKey, motivoPorKey };
export const PIEZAS_LISTA = [...PIEZAS].sort((a, b) => a.label.localeCompare(b.label));
export const MOTIVOS_LISTA = [...MOTIVOS, MOTIVO_NO_INDICADO];
export const CATEGORIAS = [...CATEGORIAS_FALLA, CATEGORIA_OTROS];

const FILTRO_DEFAULT = () => ({ periodo: '365', desde: '', hasta: '', tipo: 'ALL', afi: '', categoria: 'ALL', pieza: 'ALL', motivo: 'ALL', incluirMant: false, unir: true, diasUnir: 3 });
export const filtroFallas = ref(FILTRO_DEFAULT());
export const limpiarFiltroFallas = () => { filtroFallas.value = FILTRO_DEFAULT(); busquedaFallas.value = ''; busquedaAplicada.value = ''; };

// ---------- BUSCADOR (2026-11-25) ----------
// Busca en causa, causa detallada, descripción, equipo, tipo, sistema, pieza y motivo detectados.
// Todas las palabras escritas deben aparecer (sin importar tildes ni mayúsculas). Filtra TODO el análisis.
export const busquedaFallas = ref('');      // lo que se escribe
export const busquedaAplicada = ref('');    // lo que se aplica (con pausa de 300 ms para no recalcular en cada tecla)
let tBusca = null;
watch(busquedaFallas, (v) => { clearTimeout(tBusca); tBusca = setTimeout(() => { busquedaAplicada.value = String(v || '').trim(); }, 300); });
export const normTxt = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabrasBusqueda = computed(() => normTxt(busquedaAplicada.value).split(/\s+/).filter(Boolean));
const textoBuscable = (i, tipo) => normTxt([i.afi, i.causa, i.causaDetallada, i.descripcion, i.equipo, tipo, categorizar(i).label,
  ...detectarPiezas(i).map(k => piezaPorKey(k)?.label), motivoPorKey(detectarMotivo(i))?.label].join(' '));
/** Sugerencias para el buscador: piezas, motivos y sistemas. */
export const sugerenciasBusqueda = computed(() => [...PIEZAS_LISTA.map(p => p.label), ...MOTIVOS.map(m => m.label), ...CATEGORIAS.map(c => c.label)]);
/** Resalta las palabras buscadas (HTML seguro). */
export const resaltar = (texto) => {
  const esc = String(texto || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ps = palabrasBusqueda.value; if (!ps.length) return esc;
  const n = normTxt(esc); const marcas = new Array(esc.length).fill(false);
  ps.forEach(p => { let k = n.indexOf(p); while (k >= 0 && p) { for (let j = k; j < k + p.length; j++) marcas[j] = true; k = n.indexOf(p, k + p.length); } });
  let out = '', dentro = false;
  for (let j = 0; j < esc.length; j++) { if (marcas[j] && !dentro) { out += '<mark class="bg-yellow-200 rounded px-0.5">'; dentro = true; } if (!marcas[j] && dentro) { out += '</mark>'; dentro = false; } out += esc[j]; }
  return dentro ? out + '</mark>' : out;
};

export const tiposEquipo = computed(() => Array.from(new Set(dbEquipos.value.map(e => String(e.tipo || '').trim().toUpperCase()).filter(Boolean))).sort());

/** Rango de fechas según el período elegido. */
export const rangoFallas = computed(() => {
  const f = filtroFallas.value;
  if (f.periodo === 'CUSTOM') return { desde: f.desde || '', hasta: f.hasta || '' };
  if (f.periodo === 'ALL') return { desde: '', hasta: '' };
  return { desde: sumarDiasISO(hoyISO(), -Number(f.periodo)), hasta: '' };
});

const registrosBase = computed(() => {
  const f = filtroFallas.value, r = rangoFallas.value;
  const tipoDe = new Map(dbEquipos.value.map(e => [String(e.afi).trim().toUpperCase(), String(e.tipo || '').trim().toUpperCase()]));
  return dbIntervenciones.value.filter(i => {
    const fe = normalizarFecha(i.fecha);
    if (!fe) return false;
    if (r.desde && fe < r.desde) return false;
    if (r.hasta && fe > r.hasta) return false;
    if (f.afi && !mismoAfi(i.afi, f.afi.trim())) return false;
    if (f.tipo !== 'ALL' && tipoDe.get(String(i.afi).trim().toUpperCase()) !== f.tipo) return false;
    if (f.categoria !== 'ALL' && categorizar(i).key !== f.categoria) return false;
    if (f.pieza !== 'ALL' && !detectarPiezas(i).includes(f.pieza)) return false;
    if (f.motivo !== 'ALL' && detectarMotivo(i) !== f.motivo) return false;
    if (palabrasBusqueda.value.length) { const t = textoBuscable(i, tipoDe.get(String(i.afi).trim().toUpperCase())); if (!palabrasBusqueda.value.every(p => t.includes(p))) return false; }
    return true;
  });
});

const registrosFiltrados = computed(() => registrosBase.value.filter(i => (ambitoFallas.value === 'TALLER') === esReparacionTaller(i)));
/** Cuántos registros hay en cada análisis (con los mismos filtros). */
export const conteoAmbitos = computed(() => { const n = registrosBase.value.filter(esReparacionTaller).length; return { TALLER: n, TERRENO: registrosBase.value.length - n }; });
/** Registros que entran al análisis: con "Unir reports del mismo problema" activo, los reports seguidos de la misma falla cuentan 1. */
export const eventosFallas = computed(() => (filtroFallas.value.unir ? agruparEventos(registrosFiltrados.value, Number(filtroFallas.value.diasUnir) || 3) : { regs: registrosFiltrados.value, grupos: [] }));
export const analisisFallas = computed(() => analizarFallas(eventosFallas.value.regs, dbEquipos.value, { incluirMantenciones: filtroFallas.value.incluirMant }));

// ---------- CADA CUÁNTAS HORAS FALLA (2026-12-31) ----------
registrarPiezas((k) => piezaPorKey(k)?.label || k);
export { AGRUPAR_POR };
/** AFI → ciclos en horas (con el período y los filtros de arriba; las mantenciones nunca cuentan como falla). */
export const ciclosFlota = computed(() => {
  const m = new Map(), out = new Map();
  analisisFallas.value.lista.forEach(x => { if (esNoFalla(x.r)) return; const k = String(x.afi).trim().toUpperCase(); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  m.forEach((xs, k) => { const c = ciclosDe(xs[0].afi, xs); if (c) out.set(k, c); });
  return out;
});
export const ciclosDeAfi = (afi) => ciclosFlota.value.get(String(afi).trim().toUpperCase()) || null;
export const agruparCiclos = ref('problema');   // problema | pieza | sistema
export const verTodosCiclos = ref(false);       // false = solo los que tienen 2 o más intervalos medidos
export const filasCiclos = computed(() => [...ciclosFlota.value.values()].flatMap(c => c[agruparCiclos.value]).sort(ordenCiclos));
export const filasCiclosVisibles = computed(() => filasCiclos.value.filter(x => verTodosCiclos.value || x.intervalos >= 2));
export const limiteCiclos = ref(30);
/** Ciclos de un solo equipo con TODO su Historial (Perfil). */
export const ciclosEquipo = (afi, regs) => ciclosDe(afi, analizarFallas(agruparEventos(regs.filter(r => !esNoFalla(r))).regs, dbEquipos.value).lista);

/** Resultado del buscador agrupado por equipo: [{ afi, tipo, marca, modelo, n, ultima, regs }] (más fallas primero). */
export const resultadosBusqueda = computed(() => {
  if (!palabrasBusqueda.value.length) return null;
  const eqPorAfi = new Map(dbEquipos.value.map(e => [String(e.afi).trim().toUpperCase(), e]));
  const grupos = new Map();
  analisisFallas.value.lista.forEach(x => {
    const k = String(x.afi).trim().toUpperCase();
    if (!grupos.has(k)) { const e = eqPorAfi.get(k) || {}; grupos.set(k, { afi: x.afi, tipo: x.tipoEquipo, marca: e.marca || '', modelo: e.modelo || '', n: 0, ultima: '', regs: [] }); }
    const g = grupos.get(k); g.n++; g.regs.push(x); if (x.fecha > g.ultima) g.ultima = x.fecha;
  });
  const equipos = [...grupos.values()].map(g => ({ ...g, regs: g.regs.slice().reverse() })).sort((a, b) => b.n - a.n || b.ultima.localeCompare(a.ultima));
  return { total: analisisFallas.value.lista.length, equipos };
});
export const busqAbierto = ref('');   // AFI desplegado en los resultados

// =====================================================================
// RECOMENDACIONES · Equipos en riesgo (2026-11-25)
// Puntaje por equipo con reglas simples sobre el Historial (período y filtros actuales) + horómetro:
//   fallas recientes (90 días) y tendencia, fallas repetidas del mismo sistema (< 30 días),
//   piezas que se repiten (≥ 3 veces), "le toca" según días promedio entre fallas, quedó fuera de servicio,
//   mantención vencida y costo alto. Cada regla deja una razón y una acción concreta.
// =====================================================================
const RIESGO = { ALTO: { label: 'Riesgo alto', cls: 'bg-rose-50 border-rose-300', badge: 'bg-rose-600 text-white', icon: 'fa-triangle-exclamation' },
  MEDIO: { label: 'Atención', cls: 'bg-amber-50 border-amber-300', badge: 'bg-amber-500 text-white', icon: 'fa-eye' },
  BAJO: { label: 'Vigilar', cls: 'bg-sky-50 border-sky-200', badge: 'bg-sky-600 text-white', icon: 'fa-binoculars' } };
export const recomendaciones = computed(() => {
  const a = analisisFallas.value, hoy = hoyISO(), d90 = sumarDiasISO(hoy, -90), d180 = sumarDiasISO(hoy, -180);
  const eqPorAfi = new Map(dbEquipos.value.map(e => [String(e.afi).trim().toUpperCase(), e]));
  const porAfi = new Map(); a.lista.forEach(x => { const k = String(x.afi).trim().toUpperCase(); if (!porAfi.has(k)) porAfi.set(k, []); porAfi.get(k).push(x); });
  const out = [];
  a.equiposRank.forEach(e => {
    const k = String(e.afi).trim().toUpperCase(), eq = eqPorAfi.get(k);
    if (esEquipoOtros(eq || { afi: e.afi })) return;
    const xs = porAfi.get(k) || [];
    const fallas = xs.filter(x => x.cat.key !== 'SERVICIO');
    const n90 = fallas.filter(x => x.fecha >= d90).length, nPrev = fallas.filter(x => x.fecha >= d180 && x.fecha < d90).length;
    let pts = 0; const razones = [], acciones = [], piezasCambio = [];
    // 1) Piezas que se repiten
    (e.piezas || []).filter(pz => pz.n >= 3).slice(0, 2).forEach(pz => {
      pts += 3 + Math.min(pz.n - 3, 3);
      razones.push(`<b>${pz.label}</b> falló ${pz.n} veces${pz.motivoTop ? ' (sobre todo ' + pz.motivoTop.label.toLowerCase() + ')' : ''}`);
      acciones.push(`Cambiar ${pz.label.toLowerCase()} por repuesto nuevo (no seguir reparando) y revisar qué la está dañando.`);
      piezasCambio.push({ key: pz.key, motivo: pz.motivoTop ? pz.motivoTop.key : '' });
    });
    // 2) Mismo sistema repetido en menos de 30 días
    if (e.repetidas >= 1) {
      pts += 2 * Math.min(e.repetidas, 4);
      const ej = e.ejemplosRep[e.ejemplosRep.length - 1];
      razones.push(`Volvió a fallar en el mismo sistema en menos de 30 días <b>${e.repetidas} vez/veces</b>${ej ? ' (última: ' + ej.cat.label + ', a los ' + ej.dias + ' días)' : ''}`);
      acciones.push(`Buscar la causa raíz en ${ej ? ej.cat.label.toLowerCase() : 'el sistema'}: la reparación anterior no resolvió el problema. Probar el equipo con carga antes de devolverlo a terreno.`);
    }
    // 3) Fallas recientes y tendencia
    if (n90 >= 3) { pts += Math.min(n90, 6); razones.push(`<b>${n90} fallas</b> en los últimos 90 días`); }
    if (n90 >= 2 && n90 > nPrev * 1.5) { pts += 2; razones.push(`Fallas en aumento: ${n90} en los últimos 90 días vs ${nPrev} en los 90 anteriores`); acciones.push('Hacer una inspección general completa (todos los sistemas) en el taller.'); }
    // 4) "Le toca": lleva sin fallar casi lo mismo que su promedio entre fallas
    if (fallas.length >= 3 && e.mtbf && e.diasDesdeUltima != null && e.diasDesdeUltima >= 0.75 * e.mtbf && e.diasDesdeUltima <= 2 * e.mtbf) {
      pts += 3;
      razones.push(`Falla en promedio cada <b>${e.mtbf} días</b> y lleva ${e.diasDesdeUltima} días sin fallar`);
      acciones.push(`Programar inspección preventiva de ${e.catTop ? e.catTop.label.toLowerCase() : 'sus sistemas'} esta semana, antes de que vuelva a fallar.`);
    }
    // 5) Quedó fuera de servicio
    const fuera = xs.filter(x => x.motivo === 'FUERA_SERVICIO').length;
    if (fuera) { pts += 2 * Math.min(fuera, 3); razones.push(`Quedó <b>fuera de servicio</b> ${fuera} vez/veces`); }
    // 6) Mantención vencida (horómetro o anual)
    const h = eq?.horometros;
    if (h && (h.horasFaltantes <= 0 || esAnualVencida(h))) {
      pts += 3; razones.push(h.horasFaltantes <= 0 ? `Mantención por horómetro <b>vencida</b> (${Math.abs(h.horasFaltantes)} h pasadas)` : 'Mantención <b>anual vencida</b>');
      acciones.push('Hacer la mantención pendiente: muchas fallas aparecen con filtros y aceite vencidos.');
    }
    // 7) Muchas fallas o costo alto → evaluar reemplazo
    if (fallas.length >= 12) { pts += 2; acciones.push(`Evaluar si conviene una reparación mayor o reemplazar el equipo: ${fallas.length} fallas en el período${e.costo ? ' y $' + Math.round(e.costo).toLocaleString('es-CL') + ' registrados' : ''}.`); }
    if (pts < 4) return;
    const nivel = pts >= 10 ? 'ALTO' : pts >= 6 ? 'MEDIO' : 'BAJO';
    out.push({ afi: e.afi, tipo: e.tipo, marca: e.marca, modelo: e.modelo, estado: eq?.disponibilidad || '', pts, nivel, ...RIESGO[nivel], razones, acciones: [...new Set(acciones)], piezasCambio, ultima: e.ultima, n: fallas.length });
  });
  return out.sort((x, y) => y.pts - x.pts);
});
export const limiteRecom = ref(12);
export const recomAbierta = ref('');

/** Detalle desplegado de un equipo del ranking. */
export const afiDetalle = ref('');
export const verRegistrosDe = (afi) => { afiDetalle.value = afiDetalle.value === afi ? '' : afi; };
export const registrosDeAfi = (afi) => analisisFallas.value.lista.filter(x => x.afi === afi).slice().reverse();

/** Ir al Historial con el AFI filtrado. */
export const irAlHistorial = async (afi) => {
  const { filterInt } = await import('../historial/historial.service.js');
  if (filterInt?.value) filterInt.value.afi = afi;
  currentTab.value = 'hojaVida';
};

export const exportandoFallas = ref(false);
export const exportarFallasExcel = async () => {
  const a = analisisFallas.value;
  if (!a.total) return alert('No hay datos para exportar.');
  exportandoFallas.value = true;
  try {
    const { wb, logo } = await nuevoLibro();
    const sub = `${AMBITOS[ambitoFallas.value]} · ${a.total} intervenciones · ${a.equiposAfectados} equipos${filtroFallas.value.incluirMant ? ' (incluye mantenciones)' : ' (sin mantenciones)'}`;
    hojaTabla(wb, logo, { nombre: 'Sistemas', titulo: 'ANÁLISIS DE FALLAS · POR SISTEMA', subtitulo: sub, apaisado: false,
      columnas: [{ t: 'SISTEMA', w: 30, al: 'left', bold: true }, { t: 'INTERVENCIONES', w: 14 }, { t: '%', w: 8, fmt: '0%' }, { t: 'HORAS DE TRABAJO', w: 16 }],
      filas: a.categorias.map(c => [c.label, c.n, c.pct / 100, Math.round(c.min / 6) / 10]) });
    const su = statsUbicaciones.value;
    hojaTabla(wb, logo, { nombre: 'Ubicaciones', titulo: 'ANÁLISIS POR UBICACIÓN · LUGARES MÁS AGRESIVOS PARA LOS EQUIPOS', subtitulo: sub + ` · promedio ${su.promedio} fallas por equipo-mes`,
      columnas: [{ t: 'UBICACIÓN', w: 26, bold: true, al: 'left' }, { t: 'EMPRESA', w: 20, al: 'left' }, { t: 'NIVEL', w: 12 }, { t: 'FALLAS', w: 9 }, { t: 'EQUIPOS', w: 9 }, { t: 'EQUIPO-MESES', w: 12 },
        { t: 'FALLAS POR EQUIPO-MES', w: 13 }, { t: '% SUCIEDAD / TEMPERATURA', w: 14, fmt: '0%' }, { t: 'SISTEMA MÁS AFECTADO', w: 24, al: 'left' }, { t: 'MOTIVO PRINCIPAL', w: 24, al: 'left' }],
      filas: su.filas.map(f => [f.lugar, f.empresa || '', NIVEL_UBIC[f.nivel].t, f.n, f.equipos, f.eqMeses || '', f.tasa ?? '', f.pctAmb / 100, f.catTop?.label || '', f.motivoTop?.label || '']) });
    hojaTabla(wb, logo, { nombre: 'Equipos', titulo: 'ANÁLISIS DE FALLAS · EQUIPOS', subtitulo: sub,
      columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'UBICACIÓN ACTUAL', w: 26, al: 'left' }, { t: 'TIPO', w: 18 }, { t: 'MARCA / MODELO', w: 22 }, { t: 'INTERVENCIONES', w: 12 }, { t: 'SISTEMA MÁS COMÚN', w: 24 }, { t: '%', w: 7, fmt: '0%' },
        { t: 'PROBLEMA MÁS REPETIDO', w: 34, al: 'left' }, { t: 'REPETIDAS < 30 DÍAS', w: 12 }, { t: 'DÍAS ENTRE FALLAS', w: 12 }, { t: 'HORAS (KM) DE USO ENTRE FALLAS', w: 14, fmt: '#,##0' }, { t: 'HORAS TRABAJO', w: 12 }, { t: 'ÚLTIMA', w: 12, fmt: 'dd-mm-yyyy' }],
      filas: a.equiposRank.map(e => [e.afi, textoUbicacion(ubicacionActual(e.afi)), e.tipo, `${e.marca} ${e.modelo}`.trim(), e.n, e.catTop?.label || '', e.catTop ? e.catTop.pct / 100 : '', e.probTop ? `${e.probTop.problema} (${e.probTop.n})` : '',
        e.repetidas, e.mtbf ?? '', ciclosDeAfi(e.afi)?.general.cada ? Math.round(ciclosDeAfi(e.afi).general.cada) : '', Math.round(e.min / 6) / 10, fechaExcel(e.ultima)]) });
    const r0 = (v) => (v == null ? '' : Math.round(v));
    hojaTabla(wb, logo, { nombre: 'Cada cuantas horas', titulo: 'ANÁLISIS DE FALLAS · CADA CUÁNTAS HORAS SE REPITE CADA PROBLEMA', subtitulo: sub + ' · vehículos en km',
      columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'PROBLEMA', w: 38, al: 'left' }, { t: 'VECES', w: 8 }, { t: 'FALLA CADA', w: 11, fmt: '#,##0' }, { t: 'MÍNIMO', w: 10, fmt: '#,##0' }, { t: 'MÁXIMO', w: 10, fmt: '#,##0' }, { t: 'UNIDAD', w: 8 },
        { t: 'INTERVALOS MEDIDOS', w: 12 }, { t: 'CON LECTURA ESTIMADA', w: 12 }, { t: 'HORÓMETRO ÚLTIMA FALLA', w: 14, fmt: '#,##0' }, { t: 'LLEVA DESDE LA ÚLTIMA', w: 13, fmt: '#,##0' }, { t: 'PRÓXIMA ESTIMADA', w: 13, fmt: '#,##0' }, { t: 'CONFIANZA', w: 16 }],
      filas: [...ciclosFlota.value.values()].flatMap(c => c.problema).sort(ordenCiclos).map(x => [x.afi, x.label, x.n, r0(x.cada), r0(x.min), r0(x.max), x.unidad, x.intervalos, x.estimados, r0(x.hUltima), r0(x.lleva), r0(x.proxima), x.tipo ? TIPO_CICLO[x.tipo].l : 'Sin medir']) });
    hojaTabla(wb, logo, { nombre: 'Piezas', titulo: 'ANÁLISIS DE FALLAS · PIEZAS Y MOTIVOS', subtitulo: sub,
      columnas: [{ t: 'PIEZA', w: 28, al: 'left', bold: true }, { t: 'SISTEMA', w: 22 }, { t: 'VECES', w: 9 }, { t: 'MOTIVO MÁS COMÚN', w: 26 }, { t: 'TODOS LOS MOTIVOS', w: 50, al: 'left' }, { t: 'EQUIPOS', w: 40, al: 'left' }],
      filas: a.piezas.map(p => [p.label, p.cat.label, p.n, p.motivoTop ? p.motivoTop.label : '', p.motivos.map(m => `${m.label} (${m.n})`).join(', '), p.equipos.map(x => 'AFI ' + x).join(', ')]) });
    hojaTabla(wb, logo, { nombre: 'Problemas', titulo: 'ANÁLISIS DE FALLAS · PROBLEMAS REPETIDOS', subtitulo: sub, apaisado: false,
      columnas: [{ t: 'PROBLEMA', w: 44, al: 'left', bold: true }, { t: 'VECES', w: 10 }, { t: 'EQUIPOS', w: 40, al: 'left' }],
      filas: a.problemas.map(p => [p.problema, p.n, p.equipos.map(x => 'AFI ' + x).join(', ')]) });
    hojaTabla(wb, logo, { nombre: 'Detalle', titulo: 'ANÁLISIS DE FALLAS · DETALLE', subtitulo: sub,
      columnas: [{ t: 'FECHA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'AFI', w: 9, bold: true }, { t: 'HORÓMETRO', w: 12, fmt: '#,##0' }, { t: 'LECTURA', w: 12 }, { t: 'TIPO EQUIPO', w: 16 }, { t: 'SISTEMA', w: 22 }, { t: 'CAUSA', w: 18 },
        { t: 'PIEZA', w: 22 }, { t: 'MOTIVO', w: 22 }, { t: 'CAUSA DETALLADA', w: 40, al: 'left' }, { t: 'DESCRIPCIÓN', w: 40, al: 'left' }, { t: 'HORAS', w: 9 }],
      filas: a.lista.slice().reverse().map(x => [fechaExcel(x.fecha), x.afi, horoDe(x.r) ? Math.round(horoDe(x.r).h) : '', horoDe(x.r) ? `${unidadHoro(x.afi)} ${horoDe(x.r).tipo.toLowerCase()}` : 'sin dato', x.tipoEquipo, x.cat.label, x.r.causa, x.piezas.map(k => piezaPorKey(k)?.label).join(', '), motivoPorKey(x.motivo).label, x.r.causaDetallada, x.r.descripcion, x.min ? Math.round(x.min / 6) / 10 : ''] ) });
    await descargarLibro(wb, `Analisis_${ambitoFallas.value === 'TALLER' ? 'Reparacion_Taller' : 'Fallas_Terreno'}_${hoyISO()}.xlsx`);
  } catch (err) { alert('Error al exportar: ' + errMsg(err)); }
  finally { exportandoFallas.value = false; }
};


// =====================================================================
// UBICACIONES (2026-11-30): dónde está cada equipo y qué lugares dañan más a los equipos
//  · Lugar de cada falla = dónde estaba el equipo ESE día (último traslado del módulo Movimientos hasta esa fecha);
//    si no hay traslados: el lugar escrito en el registro (si no es genérico) o la ubicación actual del equipo.
//  · Exposición = días que cada equipo estuvo en ese lugar dentro del período (según los traslados).
//  · Tasa = fallas por equipo-mes (30 días) → compara lugares con distinta cantidad de equipos.
//  · "Suciedad / temperatura" = fallas cuyo motivo es Tapado-saturado-sucio (polvo, barro, contaminado, agua)
//    o Sobrecalentamiento, o de Refrigeración / Lubricación-filtros / Combustible: señal de ambiente agresivo.
// =====================================================================
const up = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');
const GENERICOS = /^(TERRENO|FAENA( CLIENTE)?|CLIENTE|OBRA|-|N\/A|SIN UBICACION|SIN UBICACIÓN)$/;
const esTaller = (l) => /TALLER/.test(l);
/** Traslados por equipo (más antiguo primero). */
const movsPorAfi = computed(() => {
  const m = new Map();
  dbMovimientos.value.forEach(x => {
    const f = normalizarFecha(x.fecha); const d = up(x.destino); if (!f || !d) return;
    const k = up(x.afi); if (!m.has(k)) m.set(k, []);
    m.get(k).push({ f, lugar: d, empresa: up(x.empresa_arriendo) });
  });
  m.forEach(l => l.sort((a, b) => a.f.localeCompare(b.f)));
  return m;
});
const eqDe = (afi) => dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || null;
/** Ubicación ACTUAL del equipo (inventario): { lugar, empresa }. */
export const ubicacionActual = (afi) => { const e = eqDe(afi); return { lugar: up(e?.ubicacion) || '', empresa: up(empresaDe(e)) || '' }; };
export const textoUbicacion = (u) => [u.lugar, u.empresa && u.empresa !== u.lugar ? u.empresa : ''].filter(Boolean).join(' · ') || 'Sin ubicación';
/** Dónde estaba el equipo en una fecha. */
export const ubicacionEn = (afi, fecha, lugarReg = '') => {
  const l = movsPorAfi.value.get(up(afi)) || [];
  let u = null; for (const x of l) { if (x.f <= fecha) u = x; else break; }
  if (u) return { lugar: u.lugar, empresa: u.empresa, fuente: 'traslado' };
  const lr = up(lugarReg);
  if (lr && !GENERICOS.test(lr)) return { lugar: lr, empresa: '', fuente: 'registro' };
  const a = ubicacionActual(afi);
  return { lugar: a.lugar || 'SIN UBICACIÓN', empresa: a.empresa, fuente: 'actual' };
};
const diasEntre = (a, b) => Math.max(0, Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000));
/** Días que cada equipo pasó en cada lugar dentro del período: Map(lugar → { dias, equipos:Set }). */
const exposicion = (desde, hasta, afis) => {
  const out = new Map(); const add = (lugar, afi, d) => { if (d <= 0) return; if (!out.has(lugar)) out.set(lugar, { dias: 0, equipos: new Set() }); const o = out.get(lugar); o.dias += d; o.equipos.add(afi); };
  afis.forEach(afi => {
    const l = movsPorAfi.value.get(up(afi)) || [];
    if (!l.length) { const a = ubicacionActual(afi); add(a.lugar || 'SIN UBICACIÓN', afi, diasEntre(desde, hasta)); return; }
    // tramo antes del primer traslado: no se sabe dónde estaba → origen del primer traslado o se omite
    for (let i = 0; i < l.length; i++) {
      const ini = l[i].f > desde ? l[i].f : desde, fin = i + 1 < l.length ? (l[i + 1].f < hasta ? l[i + 1].f : hasta) : hasta;
      if (fin > ini) add(l[i].lugar, afi, diasEntre(ini, fin));
    }
  });
  return out;
};
const CATS_AMBIENTE = ['REFRIGERACION', 'LUBRICACION', 'COMBUSTIBLE'];
const esAmbiental = (x) => x.motivo === 'OBSTRUCCION' || x.motivo === 'TEMPERATURA' || CATS_AMBIENTE.includes(x.cat.key);
const CONSEJO = {
  OBSTRUCCION: 'acortar el cambio de filtros de aire/combustible y soplar radiadores con más frecuencia (polvo / barro / contaminación)',
  TEMPERATURA: 'revisar y limpiar radiadores y enfriadores en cada visita; controlar nivel de refrigerante (calor / polvo)',
  FUGA: 'inspección de mangueras y sellos en cada visita (vibración / terreno irregular)',
  GOLPE: 'reforzar protección física e instrucción al operador del cliente (golpes / mal uso)',
  ROBO: 'reforzar seguridad: candados, cierre de tapas y control del cliente',
  DESCARGA: 'revisar baterías y carga; considerar mantenedor de batería si el equipo pasa detenido',
  QUEMADO: 'revisar conexiones y protecciones eléctricas (humedad / sobrecarga del cliente)',
  FALTA_MANT: 'cumplir la frecuencia de mantención y chequeo de niveles en ese lugar'
};
/** Estadística por lugar (análisis elegido y filtros actuales). */
export const NIVEL_UBIC = { alto: { t: 'MUY AGRESIVO', c: 'bg-rose-600 text-white' }, medio: { t: 'AGRESIVO', c: 'bg-amber-500 text-white' }, bajo: { t: 'NORMAL', c: 'bg-emerald-100 text-emerald-800' }, pocos: { t: 'POCOS DATOS', c: 'bg-slate-100 text-slate-500' }, taller: { t: 'TALLER', c: 'bg-sky-100 text-sky-800' } };
export const statsUbicaciones = computed(() => {
  const lista = analisisFallas.value.lista || [];
  const r = rangoFallas.value, hoy = hoyISO();
  const desde = r.desde || (lista[0] && lista[0].fecha) || sumarDiasISO(hoy, -365), hasta = r.hasta && r.hasta < hoy ? r.hasta : hoy;
  const porLugar = new Map();
  lista.forEach(x => {
    const u = ubicacionEn(x.afi, x.fecha, x.r.lugar); x.ubic = u;
    const k = u.lugar; if (!porLugar.has(k)) porLugar.set(k, { lugar: k, empresas: new Map(), n: 0, amb: 0, equipos: new Set(), cats: new Map(), motivos: new Map(), min: 0, xs: [] });
    const o = porLugar.get(k); o.n++; o.equipos.add(up(x.afi)); o.min += x.min || 0; o.xs.push(x);
    if (u.empresa) o.empresas.set(u.empresa, (o.empresas.get(u.empresa) || 0) + 1);
    if (esAmbiental(x)) o.amb++;
    o.cats.set(x.cat.key, (o.cats.get(x.cat.key) || 0) + 1);
    if (x.motivo && x.motivo !== 'SIN_MOTIVO') o.motivos.set(x.motivo, (o.motivos.get(x.motivo) || 0) + 1);
  });
  const afis = new Set([...lista.map(x => up(x.afi)), ...dbEquipos.value.map(e => up(e.afi))]);
  const expo = exposicion(desde, hasta, afis);
  const topK = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  const filas = [...porLugar.values()].map(o => {
    const e = expo.get(o.lugar); const meses = e ? e.dias / 30 : 0;
    const [ck, cn] = topK(o.cats) || []; const [mk, mn] = topK(o.motivos) || [];
    const tasa = meses >= 1 ? o.n / meses : null;   // con menos de 1 equipo-mes no se calcula (poco dato)
    return { lugar: o.lugar, empresa: (topK(o.empresas) || [''])[0], n: o.n, equipos: o.equipos.size, eqMeses: Math.round(meses * 10) / 10,
      tasa: tasa == null ? null : Math.round(tasa * 100) / 100, amb: o.amb, pctAmb: Math.round(o.amb / o.n * 100),
      catTop: ck ? { ...categoriaPorKey(ck), n: cn } : null, motivoTop: mk ? { ...motivoPorKey(mk), n: mn } : null, min: o.min, taller: esTaller(o.lugar), xs: o.xs };
  });
  const conTasa = filas.filter(f => f.tasa != null && !f.taller);
  const prom = conTasa.length ? conTasa.reduce((s, f) => s + f.tasa, 0) / conTasa.length : 0;
  filas.forEach(f => {
    // nivel: compara la tasa con el promedio de los lugares y pesa la proporción "ambiental"
    const rel = f.tasa != null && prom ? f.tasa / prom : 1;
    const puntaje = rel * (0.6 + f.pctAmb / 100);
    f.puntaje = Math.round(puntaje * 100) / 100;
    f.nivel = f.taller ? 'taller' : f.tasa == null ? (f.n >= 3 && f.pctAmb >= 50 ? 'medio' : 'pocos') : puntaje >= 1.6 ? 'alto' : puntaje >= 1.05 ? 'medio' : 'bajo';
  });
  filas.sort((a, b) => (a.taller - b.taller) || ((b.puntaje || 0) - (a.puntaje || 0)) || (b.n - a.n));
  // recomendaciones (los 3 lugares más agresivos)
  const recs = filas.filter(f => f.nivel === 'alto' || f.nivel === 'medio').slice(0, 3).map(f => {
    const m = f.motivoTop && CONSEJO[f.motivoTop.key] ? f.motivoTop.key : (f.pctAmb >= 40 ? 'OBSTRUCCION' : null);
    return { lugar: f.lugar, texto: `${f.lugar}${f.empresa ? ' (' + f.empresa + ')' : ''}: ${f.n} falla(s) en ${f.equipos} equipo(s)` +
      (f.tasa != null ? ` · ${String(f.tasa).replace('.', ',')} por equipo-mes (promedio ${String(Math.round(prom * 100) / 100).replace('.', ',')})` : '') +
      ` · ${f.pctAmb}% por suciedad / temperatura${f.catTop ? ' · más afectado: ' + f.catTop.label : ''}.` + (m ? ` Sugerencia: ${CONSEJO[m]}.` : '') };
  });
  return { filas, promedio: Math.round(prom * 100) / 100, desde, hasta, recs };
});

// ---------- ATAJOS (2026-11-30): barra fija arriba que lleva a cada sección ----------
export const ATAJOS_FALLAS = [
  { k: 'hallazgos', t: 'Hallazgos', i: 'fa-wand-magic-sparkles' },
  { k: 'recomendaciones', t: 'Recomendaciones', i: 'fa-user-doctor' },
  { k: 'proxima', t: 'Próxima falla', i: 'fa-hourglass-half' },   // 2026-12-02
  { k: 'horas', t: 'Cada cuántas horas', i: 'fa-gauge-high' },   // 2026-12-31
  { k: 'sistema', t: 'Por sistema', i: 'fa-chart-bar' },
  { k: 'evolucion', t: 'Evolución', i: 'fa-chart-line' },
  { k: 'piezas', t: 'Piezas', i: 'fa-gear' },
  { k: 'motivos', t: 'Motivos', i: 'fa-circle-question' },
  { k: 'problemas', t: 'Repetidos', i: 'fa-repeat' },
  { k: 'alertas', t: 'Alertas', i: 'fa-triangle-exclamation' },
  { k: 'unidos', t: 'Unidos', i: 'fa-link' },
  { k: 'tipos', t: 'Tipo de equipo', i: 'fa-layer-group' },
  { k: 'ubicaciones', t: 'Ubicaciones', i: 'fa-location-dot' },
  { k: 'equipos', t: 'Equipos', i: 'fa-ranking-star' }
];
/** Alto del encabezado fijo de la web (la barra de atajos se pega justo debajo). */
export const topAtajos = ref(84);
/** Ubicación abierta (lista de reports de ese lugar). */
export const ubicAbierta = ref('');
export { abrirDocumento } from '../mecanicos/doc-app.js';
export const medirEncabezado = () => { const h = document.querySelector('header'); topAtajos.value = (h ? Math.round(h.getBoundingClientRect().height) : 76) + 8; };
export const irSeccion = (k) => {
  const el = document.querySelector(`[data-sec="${k}"]`); if (!el) return;
  const nav = document.querySelector('[data-fallas="atajos"]');
  const y = el.getBoundingClientRect().top + window.scrollY - topAtajos.value - (nav ? nav.offsetHeight : 0) - 10;
  window.scrollTo({ top: k === 'arriba' ? 0 : Math.max(0, y), behavior: 'smooth' });
};

// =====================================================================
// UNIR REPORTS DEL MISMO PROBLEMA (2026-11-30)
// En los datos antiguos (antes de la OT Terreno) una misma falla a veces quedó en 2 o más reports de días seguidos
// (diagnóstico un día, reparación al otro). Se cuentan como UNA falla si:
//   · mismo AFI, separados por ≤ N días (por defecto 3) del report anterior del grupo, ambos son fallas (no mantención), y
//   · los DETALLES dicen que es lo mismo: misma pieza, o mismo sistema con palabras en común en causa detallada / descripción,
//     o el segundo dice que continúa / termina el trabajo ("continúa", "se termina", "pendiente", "se completa"…).
//   · NO se unen si nombran piezas distintas, si los motivos indicados son distintos (salvo "continúa…"),
//     o si el segundo dice que volvió a fallar ("nuevamente", "vuelve a fallar", "otra vez").
// No cambia el Historial: solo el conteo del análisis. Se puede apagar con el interruptor.
// =====================================================================
const RE_CONTINUA = /CONTINUA|CONTINUACION|SE TERMIN|TERMINO DE|TERMINA DE|FINALIZ|SE COMPLETA|COMPLETA(R)? (EL|LA|LOS|LAS) (TRABAJO|REPARACION)|PENDIENTE|SEGUIMIENTO|SE RETOMA|RETOMA|MISMA FALLA|MISMO PROBLEMA|DIA ANTERIOR|AYER|SE INSTALA (EL|LA) REPUESTO|LLEGA(DA)? (DEL|DE) REPUESTO|CON REPUESTO|CAMBIO DE .* DIAGNOSTICAD/;
const RE_REPITE = /NUEVAMENTE|VUELVE A FALLAR|VOLVIO A FALLAR|OTRA VEZ|DE NUEVO|NUEVA FALLA|REINCIDEN/;
const VACIAS = new Set(['PARA', 'CON', 'POR', 'DEL', 'LOS', 'LAS', 'UNA', 'UNO', 'QUE', 'SE', 'EN', 'EL', 'LA', 'DE', 'AL', 'SIN', 'MAS', 'MUY', 'ESTA', 'ESTE', 'ESTO', 'SON', 'FUE', 'HAY', 'TIENE', 'EQUIPO', 'EQUIPOS', 'REALIZA', 'REALIZAN', 'REALIZO', 'SOLICITA', 'CLIENTE', 'FAENA', 'TERRENO', 'TALLER', 'TRABAJO', 'TRABAJOS', 'REPARACION', 'REPARA', 'REVISION', 'REVISA', 'FALLA', 'FALLAS', 'MECANICA', 'ELECTRICA', 'GENERADOR', 'TORRE', 'COMPRESOR', 'DESPUES', 'LUEGO', 'QUEDA', 'QUEDANDO', 'OPERATIVO', 'FUNCIONANDO', 'DIAGNOSTICO', 'CAMBIO', 'CAMBIA', 'SISTEMA', 'PARTE', 'NUEVA', 'NUEVO', 'INSTALA', 'SEGUN', 'PRESENTA', 'GENERAL']);
const piezasDe = (r) => detectarPiezas({ causaDetallada: `${r.causaDetallada || ''} ${r.descripcion || ''}`, descripcion: '' });   // texto completo (incluye lo que se revisó)
const palabrasClave = (r) => new Set(sinTildes(`${r.causaDetallada || ''} ${r.descripcion || ''}`).replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/)
  .filter(w => w.length > 3 && !VACIAS.has(w) && !/^\d+$/.test(w)).map(w => w.slice(0, 7)));   // raíz de 7 letras: "BATERIA"/"BATERIAS"
const comun = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n / Math.min(a.size, b.size); };
const diasDif = (a, b) => Math.abs(Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000));
/** ¿El report b es el mismo problema que el grupo g? Devuelve el motivo (texto) o '' si no. */
const mismoProblema = (g, b) => {
  const tb = sinTildes(`${b.causaDetallada || ''} ${b.descripcion || ''}`);
  if (RE_REPITE.test(tb)) return '';
  const pb = piezasDe(b), cb = categorizar(b).key, mb = detectarMotivo(b), wb = palabrasClave(b);
  const continua = RE_CONTINUA.test(tb), diag = /DIAGNOSTIC/.test(tb);
  if (g.piezas.size && pb.length && !pb.some(k => g.piezas.has(k))) return '';            // piezas distintas
  if (!continua && g.motivo && mb !== 'SIN_MOTIVO' && mb !== g.motivo) return '';         // motivos distintos
  if (pb.some(k => g.piezas.has(k))) return 'misma pieza';
  const genericoA = g.cats.has('OTROS') || g.cats.has('SERVICIO'), genericoB = cb === 'OTROS' || cb === 'SERVICIO';
  const mismoSist = g.cats.has(cb) || genericoA || genericoB;
  const c0 = comun(g.palabras, wb);
  // diagnóstico o continuación al día siguiente que nombra lo mismo (ej. "alza de temperatura hidráulico" → "diagnóstico… enfriamiento hidráulico")
  if (!mismoSist && (continua || diag) && c0 > 0) return continua ? 'continúa el trabajo' : 'diagnóstico del mismo problema';
  if (!mismoSist) return '';
  if (continua) return 'continúa el trabajo';
  const c = comun(g.palabras, wb);
  if (c >= 0.34 && (g.cats.has(cb) || c >= 0.5)) return 'mismo sistema y detalle parecido';
  return '';
};
export const agruparEventos = (regs, dias = 3) => {
  const porAfi = new Map();
  [...regs].sort((a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha))) || (a.id - b.id)).forEach(r => {
    const k = up(r.afi); if (!porAfi.has(k)) porAfi.set(k, []); porAfi.get(k).push(r);
  });
  const out = [], grupos = [];
  porAfi.forEach(lista => {
    const abiertos = [];
    lista.forEach(r => {
      const f = normalizarFecha(r.fecha);
      if (!f || esNoFalla(r)) { out.push(r); return; }
      let g = null, porque = '';
      for (let i = abiertos.length - 1; i >= 0; i--) {
        const x = abiertos[i];
        if (diasDif(x.ultima, f) > dias) continue;
        porque = mismoProblema(x, r); if (porque) { g = x; break; }
      }
      if (g) {
        g.regs.push(r); g.ultima = f; g.razones.push(porque);
        piezasDe(r).forEach(k => g.piezas.add(k)); g.cats.add(categorizar(r).key);
        if (g.motivo == null || g.motivo === 'SIN_MOTIVO') g.motivo = detectarMotivo(r);
        palabrasClave(r).forEach(w => g.palabras.add(w));
      } else {
        abiertos.push({ regs: [r], ultima: f, razones: [], piezas: new Set(piezasDe(r)), cats: new Set([categorizar(r).key]), motivo: detectarMotivo(r), palabras: palabrasClave(r) });
      }
    });
    abiertos.forEach(g => {
      if (g.regs.length === 1) { out.push(g.regs[0]); return; }
      const [p, ...resto] = g.regs;
      const uniq = (xs) => [...new Set(xs.map(x => String(x || '').trim()).filter(Boolean))];
      const min = g.regs.reduce((s, x) => s + (minutosTrabajo(x) || 0), 0);
      const unido = { ...p,
        causaDetallada: uniq(g.regs.map(x => x.causaDetallada)).join(' + '),
        descripcion: g.regs.map(x => `[${normalizarFecha(x.fecha)}] ${String(x.descripcion || '').trim()}`).join('\n'),
        costo: g.regs.reduce((s, x) => s + (Number(x.costo) || 0), 0) || p.costo,
        _minGrupo: min || null, _grupo: g.regs, _razones: g.razones };
      out.push(unido); grupos.push({ afi: p.afi, regs: g.regs, razones: g.razones, unido });
    });
  });
  return { regs: out, grupos: grupos.sort((a, b) => String(normalizarFecha(b.regs[0].fecha)).localeCompare(String(normalizarFecha(a.regs[0].fecha)))) };
};
/** Para mostrar: cuántos reports quedaron unidos. */
export const resumenUnion = computed(() => { const g = eventosFallas.value.grupos; const unidos = g.reduce((s, x) => s + x.regs.length, 0); return { grupos: g.length, reports: unidos, ahorro: unidos - g.length }; });
export const grupoAbierto = ref(null);
