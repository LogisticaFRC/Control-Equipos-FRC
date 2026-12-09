// =====================================================================
// COMPITE · Pauta de seguimiento semanal del Área de Operaciones (2026-11-30)
// ---------------------------------------------------------------------
// Replica la planilla "Pauta_Seguimiento_Operaciones_FRC.xlsx":
//   1. Compromisos (de los directorios) → En plazo / Atrasado / Realizado
//   2. Indicadores semanales (Sem ISO, lunes) con su meta
//   3. Resumen (KPI, atrasados, pendientes en plazo) + exportar Excel con el mismo formato
// Tablas: bd_compite_compromisos, bd_compite_indicadores, bd_compite_valores (sql/compite.sql).
// Solo lo ven usuarios de Operaciones (menu.js → soloMiembros / veModuloRestringido).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { usuarioActivo, soloEditor, soloAdmin, dbEquipos, dbProgramasCalendarios, dbProgramasItems, cargarDatosDesdeSupabase } from '../../core/store.js';
import { esVehiculo, esEquipoOtros } from '../inventario/inventario.mapper.js';
import { nuevoLibro, hojaTabla, descargarLibro, fill, borde, COLOR, EMPRESA, fechaExcel } from '../../core/excel.js';
import * as V from './vida-util.js';

const { ref, computed } = Vue;

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MES3 = MESES.map(m => m.slice(0, 3).toLowerCase());
const T = { comp: 'bd_compite_compromisos', ind: 'bd_compite_indicadores', val: 'bd_compite_valores' };

export const compromisos = ref([]);
export const indicadores = ref([]);
export const valores = ref([]);
export const cargando = ref(false);
export const errorCarga = ref('');
export const vista = ref('resumen');
/** Cálculo EN VIVO de los indicadores automáticos (rpc frc_compite_calcular · sql/compite_auto.sql). */
export const enVivo = ref(null);
export const congelando = ref(false);
export const vivoHora = ref('');
export const errorVivo = ref('');   // error del cálculo en vivo (ej. falta sql/compite_auto.sql)   // hora de la última actualización en vivo          // resumen | compromisos | indicadores
export const filtro = ref({ texto: '', situacion: '', directorio: '' });

// ---------- Fechas ----------
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deISO = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const fechaCorta = (s) => { if (!s) return ''; const d = deISO(s); return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`; };
export const lunesDe = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
/** N° de semana ISO (lunes a domingo). */
export const semanaISO = (d) => {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dia);
  const ini = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x - ini) / 86400000 + 1) / 7);
};

/** Mes del directorio N° (Dir. 1 = agosto 2025, uno por mes; igual que la planilla). */
export const mesDirectorio = (n) => (Number(n) > 0 ? new Date(2025, 6 + Number(n), 1) : null);
export const etiquetaDirectorio = (n) => { const d = mesDirectorio(n); return d ? `${MES3[d.getMonth()]} ${d.getFullYear()}` : ''; };

/**
 * Plazo de un compromiso = último día del ÚLTIMO mes escrito en "Fecha propuesta" ("Agosto", "Sep – Dic"),
 * en el año más cercano al directorio (hasta 9 meses después o 2 antes). Misma fórmula que la planilla.
 */
export const fechaLimite = (c) => {
  const pal = String(c.fecha_propuesta || '').trim().split(/\s+/).pop() || '';
  const m = MES3.indexOf(pal.slice(0, 3).toLowerCase()) + 1;
  const dir = mesDirectorio(c.directorio);
  if (!m || !dir) return '';
  const dm = dir.getMonth() + 1, dy = dir.getFullYear();
  const y = ((m - dm) % 12 + 12) % 12 <= 9 ? dy + (m < dm ? 1 : 0) : dy - (m > dm ? 1 : 0);
  return iso(new Date(y, m, 0));
};
/** Realizado | En plazo | Atrasado */
export const situacion = (c) => {
  if (c.estado === 'Realizado') return 'Realizado';
  const f = fechaLimite(c);
  return !f || deISO(f) >= hoy() ? 'En plazo' : 'Atrasado';
};
export const COLOR_SIT = { 'Realizado': 'bg-emerald-100 text-emerald-800', 'En plazo': 'bg-amber-100 text-amber-800', 'Atrasado': 'bg-rose-100 text-rose-800' };

// ---------- Carga ----------
export const cargar = async () => {
  cargando.value = true; errorCarga.value = '';
  try {
    const [c, i, v] = await Promise.all([
      sb(supabaseClient.from(T.comp).select('*').order('directorio', { ascending: true }).order('orden', { ascending: true }).order('id', { ascending: true })),
      sb(supabaseClient.from(T.ind).select('*').order('orden', { ascending: true }).order('id', { ascending: true })),
      sb(supabaseClient.from(T.val).select('*'))
    ]);
    compromisos.value = c || []; indicadores.value = (i || []).filter(x => x.activo !== false); valores.value = v || [];
    cargarEnVivo();
  } catch (e) {
    console.error('[COMPITE]', e);
    errorCarga.value = /does not exist|relation|schema cache/i.test(errMsg(e)) ? 'Falta ejecutar sql/compite.sql en Supabase.' : errMsg(e);
  } finally { cargando.value = false; }
};

export const cargarEnVivo = async () => {
  if (!indicadores.value.some(i => i.auto)) return;
  errorVivo.value = '';
  try { enVivo.value = await sb(supabaseClient.rpc('frc_compite_calcular', {})); vivoHora.value = new Date().toTimeString().slice(0, 5); }
  catch (e) { console.warn('[COMPITE] cálculo en vivo', e); enVivo.value = null; errorVivo.value = errMsg(e); }
};
export const AUTOS = { DISP_OPERACIONAL: 'Disponibilidad operacional (operativos ÷ activos)', DISPONIBILIDAD: 'Disponibilidad comercial · Ready to Rent (disponibles ÷ activos sin los trabajando)', MANTENCION: 'Plan de mantención (promedio programas)', REPARACION: 'Programa de reparación' };
/** Valor en vivo de un indicador automático (semana actual, aún sin congelar). */
export const vivoDe = (ind) => (ind.auto && enVivo.value && enVivo.value[ind.auto] ? enVivo.value[ind.auto] : null);
/** Texto con el detalle de un cálculo (programas usados, equipos). */
export const textoDetalle = (ind, det) => {
  if (!det) return '';
  if (ind.auto === 'DISPONIBILIDAD') return `${det.disponibles ?? '?'} disponibles para arriendo de ${det.total ?? '?'} equipos activos que no están trabajando (fuera: ${det.trabajando ?? '?'} trabajando, ${det.venta ?? 0} en venta y camionetas)`;
  if (ind.auto === 'DISP_OPERACIONAL') return `${det.operativos ?? '?'} operativos (trabajando + disponibles + en traslado) de ${det.total ?? '?'} equipos activos · ${det.mantencion ?? 0} en mantención · ${det.fuera ?? 0} fuera de servicio (sin ${det.venta ?? 0} en venta ni camionetas)`;
  const P = det.programas || [];
  return P.length ? P.map(p => `${p.programa}: ${p.realizados}/${p.total} = ${formatoPct(p.pct)}`).join('\n') + (P.length > 1 ? `\nPromedio: ${formatoPct(det.valor)}` : '') : 'Sin programas vigentes';
};
/** Números cortos del cálculo (para mostrar al lado del %): "52 / 89 equipos", "24 / 34 · 3 programas". */
export const numerosDe = (ind, det) => {
  if (!det) return '';
  if (ind.auto === 'DISPONIBILIDAD') return det.total != null ? `${det.disponibles} / ${det.total} equipos` : '';
  if (ind.auto === 'DISP_OPERACIONAL') return det.total != null ? `${det.operativos} / ${det.total} equipos` : '';
  const P = det.programas || [];
  if (!P.length) return 'sin programas';
  const r = P.reduce((s, p) => s + (p.realizados || 0), 0), t = P.reduce((s, p) => s + (p.total || 0), 0);
  return `${r} / ${t} equipos · ${P.length} programa${P.length === 1 ? '' : 's'}`;
};
/** Admin general: congela AHORA la semana actual (el martes 18:15 se congela solo). */
export const congelarAhora = async () => {
  if (!confirm('¿Congelar ahora los indicadores automáticos de esta semana?\n(El martes a las 18:15 se vuelven a congelar solos con el dato de ese día.)')) return;
  congelando.value = true;
  try {
    await sb(supabaseClient.rpc('frc_compite_congelar', {}));
    valores.value = await sb(supabaseClient.from(T.val).select('*'));
  } catch (e) { alert('No se pudo congelar: ' + errMsg(e)); } finally { congelando.value = false; }
};

// ---------- Detalle de PROGRAMAS por mes (mantención / reparación) · mismas reglas que el cálculo automático ----------
export const mesDetalle = ref(iso(hoy()).slice(0, 7));
export const tipoDetalle = ref('MANTENCION');
export const progAbierto = ref(null);
export const mesesDetalle = computed(() => {
  const out = [], d = hoy();
  for (let i = 2; i >= -12; i--) { const x = new Date(d.getFullYear(), d.getMonth() + i, 1); out.push({ key: iso(x).slice(0, 7), label: `${MESES[x.getMonth()]} ${x.getFullYear()}` }); }
  return out;
});
const esCamionKPI = (t) => { const s = String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); return (/CAMION/.test(s) && !/CAMIONETA/.test(s)) || /RAMPLA/.test(s) || /CAMA\s*BAJA/.test(s); };
const claveAfi = (a) => String(a || '').trim().toUpperCase();
/** ¿El AFI cuenta? (sin camionetas: vehículos solo si son camión / rampla / cama baja; nunca OTROS) */
const afiEntra = (afi) => {
  const e = dbEquipos.value.find(x => claveAfi(x.afi) === claveAfi(afi)) || { afi, tipo: '' };
  return !esEquipoOtros(e) && (!esVehiculo(e) || esCamionKPI(e.tipo));
};
const f10 = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
const carpetaProg = (p) => String(p.tipo || p.carpeta || '').toUpperCase();
const esRealizado = (i) => i.realizado === true || ['true', 't', '1', 'si'].includes(String(i.realizado).toLowerCase());
/** Programas del tipo elegido vigentes en el mes elegido (su inicio–término toca el mes). */
export const programasDe = (tipo, mes) => {
  const ini = `${mes}-01`, [y, m] = mes.split('-').map(Number), fin = iso(new Date(y, m, 0)), h = iso(hoy());
  return dbProgramasCalendarios.value
    .filter(p => carpetaProg(p) === tipo)
    .filter(p => { const a = f10(p.fecha_inicio_programa), b = f10(p.fecha_termino_programa); return a && a <= fin && (!b || b >= ini); })
    .map(p => {
      // 2026-12-09: REPARACIÓN cuenta TODOS los equipos del programa (camionetas incluidas si están en él); MANTENCIÓN sin camionetas
      const items = dbProgramasItems.value.filter(i => String(i.programa_id) === String(p.id) && (tipo === 'REPARACION' || afiEntra(i.afi))).map(i => {
        const e = dbEquipos.value.find(x => claveAfi(x.afi) === claveAfi(i.afi)) || {};
        const prog = f10(i.fecha_programada || i.fecha_inicio), hecho = esRealizado(i);
        return { id: i.id, afi: i.afi, tipo: e.tipo || '', prog, real: hecho ? f10(i.fecha_fin) : '', hecho, atrasado: !hecho && prog && prog < h, nave: i.nave || '' };
      }).sort((a, b) => (a.prog || '9').localeCompare(b.prog || '9') || String(a.afi).localeCompare(String(b.afi)));
      const r = items.filter(i => i.hecho).length;
      return { id: p.id, nombre: p.nombre_programa || `Programa ${p.id}`, sub: p.subcarpeta || '', ini: f10(p.fecha_inicio_programa), fin: f10(p.fecha_termino_programa),
        items, total: items.length, realizados: r, atrasados: items.filter(i => i.atrasado).length, pct: items.length ? Math.round(1000 * r / items.length) / 10 : null };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
};
export const programasMes = computed(() => programasDe(tipoDetalle.value, mesDetalle.value));
export const promedioMes = computed(() => { const P = programasMes.value.filter(p => p.total); return P.length ? Math.round(10 * P.reduce((s, p) => s + p.pct, 0) / P.length) / 10 : null; });
export const recargarProgramas = async () => { try { await cargarDatosDesdeSupabase(['programas']); } catch (e) { console.warn(e); } cargarEnVivo(); };

// ---------- Compromisos ----------
export const lista = computed(() => compromisos.value.map(c => ({ ...c, _lim: fechaLimite(c), _sit: situacion(c) })));
export const directorios = computed(() => [...new Set(compromisos.value.map(c => c.directorio).filter(n => n != null))].sort((a, b) => b - a));
export const filtrados = computed(() => {
  const f = filtro.value, t = f.texto.trim().toLowerCase();
  return lista.value.filter(c => (!f.situacion || (f.situacion === 'Pendientes' ? c._sit !== 'Realizado' : c._sit === f.situacion))
    && (!f.directorio || String(c.directorio) === String(f.directorio))
    && (!t || [c.compromiso, c.responsables, c.area, c.comentarios].join(' ').toLowerCase().includes(t)));
});

export const resumen = computed(() => {
  const L = lista.value, n = (s) => L.filter(c => c._sit === s).length;
  const total = L.length, real = n('Realizado'), plazo = n('En plazo'), atr = n('Atrasado'), pend = plazo + atr;
  const pendientes = L.filter(c => c._sit !== 'Realizado');
  const masAntiguo = pendientes.length ? Math.min(...pendientes.map(c => Number(c.directorio) || 999)) : null;
  const prox = L.filter(c => c._sit === 'En plazo' && c._lim && deISO(c._lim) >= hoy()).map(c => c._lim).sort()[0] || '';
  return {
    total, real, pend, plazo, atr,
    cumplimiento: total ? real / total : null,
    pctAtrasados: total ? atr / total : null,
    masAntiguo: masAntiguo === 999 ? null : masAntiguo,
    proximo: prox ? `${MESES[deISO(prox).getMonth()]} ${deISO(prox).getFullYear()}` : '—'
  };
});
export const atrasados = computed(() => lista.value.filter(c => c._sit === 'Atrasado'));
export const enPlazo = computed(() => lista.value.filter(c => c._sit === 'En plazo'));

export const formVacio = () => ({ id: null, directorio: (directorios.value[0] || ''), compromiso: '', responsables: '', area: 'Operaciones', fecha_propuesta: '', estado: 'Pendiente', comentarios: '' });
export const form = ref(null);
export const guardando = ref(false);
export const nuevo = () => { if (soloEditor()) form.value = formVacio(); };
export const editar = (c) => { if (soloEditor()) form.value = { ...formVacio(), ...c }; };
export const quien = () => (usuarioActivo.value && (usuarioActivo.value.nombre || usuarioActivo.value.usuario)) || '';

export const guardar = async () => {
  const f = form.value;
  if (!f || !soloEditor()) return;
  if (!String(f.compromiso).trim()) return alert('Escribe el compromiso.');
  const fila = {
    directorio: f.directorio === '' || f.directorio == null ? null : Number(f.directorio),
    compromiso: String(f.compromiso).trim(), responsables: String(f.responsables || '').trim(), area: String(f.area || '').trim(),
    fecha_propuesta: String(f.fecha_propuesta || '').trim(), estado: f.estado === 'Realizado' ? 'Realizado' : 'Pendiente',
    comentarios: String(f.comentarios || '').trim(), updated_at: new Date().toISOString(), usuario: quien()
  };
  const antes = f.id ? compromisos.value.find(x => x.id === f.id) : null;
  if (fila.estado === 'Realizado' && (!antes || antes.estado !== 'Realizado')) fila.fecha_realizado = iso(hoy());
  if (fila.estado !== 'Realizado') fila.fecha_realizado = null;
  guardando.value = true;
  try {
    if (f.id) {
      const [r] = await sb(supabaseClient.from(T.comp).update(fila).eq('id', f.id).select());
      compromisos.value = compromisos.value.map(x => (x.id === f.id ? (r || { ...x, ...fila }) : x));
    } else {
      fila.orden = compromisos.value.filter(x => x.directorio === fila.directorio).length + 1;
      const [r] = await sb(supabaseClient.from(T.comp).insert(fila).select());
      compromisos.value = [...compromisos.value, r].sort((a, b) => (a.directorio || 0) - (b.directorio || 0) || (a.orden || 0) - (b.orden || 0));
    }
    form.value = null;
  } catch (e) { alert('No se pudo guardar: ' + errMsg(e)); } finally { guardando.value = false; }
};

/** Cambia Pendiente ↔ Realizado directo desde la tabla. */
export const alternarEstado = async (c) => {
  if (!soloEditor()) return;
  const estado = c.estado === 'Realizado' ? 'Pendiente' : 'Realizado';
  const cambio = { estado, fecha_realizado: estado === 'Realizado' ? iso(hoy()) : null, updated_at: new Date().toISOString(), usuario: quien() };
  try {
    await sb(supabaseClient.from(T.comp).update(cambio).eq('id', c.id));
    compromisos.value = compromisos.value.map(x => (x.id === c.id ? { ...x, ...cambio } : x));
  } catch (e) { alert('No se pudo cambiar el estado: ' + errMsg(e)); }
};

export const eliminar = async (c) => {
  if (!soloAdmin()) return;
  if (!confirm(`¿Eliminar el compromiso?\n\n"${c.compromiso}"`)) return;
  try {
    await sb(supabaseClient.from(T.comp).delete().eq('id', c.id));
    compromisos.value = compromisos.value.filter(x => x.id !== c.id);
    form.value = null;
  } catch (e) { alert('No se pudo eliminar: ' + errMsg(e)); }
};

// ---------- Indicadores semanales ----------
/** Trimestres para elegir el período (T4 2026 = Sem 41 a 53, igual que la planilla). */
const trimestreDe = (d) => ({ y: d.getFullYear(), t: Math.floor(d.getMonth() / 3) + 1 });
export const periodo = ref((() => { const { y, t } = trimestreDe(hoy()); return `${y}-T${t}`; })());
export const periodos = computed(() => {
  const out = [], { y, t } = trimestreDe(hoy());
  for (let i = -5; i <= 2; i++) { const k = (t - 1) + i, yy = y + Math.floor(k / 4), tt = ((k % 4) + 4) % 4 + 1; out.push({ key: `${yy}-T${tt}`, label: `T${tt} ${yy}` }); }
  return out.reverse();
});
/** Semanas (lunes) del período: desde el primer lunes del trimestre hasta el último lunes dentro de él. */
export const semanas = computed(() => {
  const [y, tq] = periodo.value.split('-T').map(Number);
  const ini = new Date(y, (tq - 1) * 3, 1), fin = new Date(y, tq * 3, 0);
  const d = new Date(ini); d.setDate(d.getDate() + ((8 - d.getDay()) % 7));   // primer lunes
  const out = [];
  for (; d <= fin; d.setDate(d.getDate() + 7)) out.push({ fecha: iso(d), sem: semanaISO(d), label: `Sem ${semanaISO(d)}` });
  return out;
});
export const semanaActual = computed(() => iso(lunesDe(hoy())));

export const valorDe = (indId, fecha) => valores.value.find(v => v.indicador_id === indId && String(v.semana).slice(0, 10) === fecha);

/** Meta "≥ 85%" / "60%" / "≤ 5%" → { op, n }. Sin operador = "≥". */
export const leerMeta = (meta) => {
  const s = String(meta || '').replace(',', '.');
  const n = parseFloat((s.match(/[\d.]+/) || [])[0]);
  if (isNaN(n)) return null;
  return { op: /≤|<=|</.test(s) ? '<=' : '>=', n };
};
export const cumple = (ind, v) => {
  const m = leerMeta(ind.meta);
  if (!m || v === null || v === undefined || v === '' || isNaN(Number(v))) return null;
  return m.op === '<=' ? Number(v) <= m.n : Number(v) >= m.n;
};
export const formatoPct = (v) => (v === null || v === undefined || v === '' ? '' : `${Number(v).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`);

/** Fila del Resumen: último dato, semana del dato, semanas reportadas y transcurridas (del período). */
export const resumenIndicadores = computed(() => indicadores.value.map(ind => {
  const S = semanas.value;
  const con = S.map(s => ({ s, v: valorDe(ind.id, s.fecha) })).filter(x => x.v && x.v.valor !== null && x.v.valor !== '');
  const ult = con[con.length - 1];
  return {
    ind, ultimo: ult ? Number(ult.v.valor) : null, semana: ult ? ult.s.label : '', ultimoNum: ult && ult.v.auto ? numerosDe(ind, ult.v.detalle) : '',
    reportadas: con.length, transcurridas: S.filter(s => deISO(s.fecha) <= hoy()).length,
    cumple: ult ? cumple(ind, ult.v.valor) : null,
    vivo: vivoDe(ind), vivoNum: numerosDe(ind, vivoDe(ind)), vivoCumple: vivoDe(ind) ? cumple(ind, vivoDe(ind).valor) : null
  };
}));

export const guardarValor = async (ind, fecha, texto) => {
  if (!soloEditor()) return;
  const congelado = valorDe(ind.id, fecha);
  if (congelado && congelado.auto) return alert('Este dato es automático y quedó congelado: no se modifica.');
  const limpio = String(texto ?? '').replace('%', '').replace(',', '.').trim();
  const v = limpio === '' ? null : Number(limpio);
  if (v !== null && isNaN(v)) return alert('Escribe un número (ej. 62,5).');
  const prev = valorDe(ind.id, fecha);
  if ((prev ? prev.valor : null) === v || (prev && v !== null && Number(prev.valor) === v)) return;
  try {
    if (v === null && prev) {
      await sb(supabaseClient.from(T.val).delete().eq('id', prev.id));
      valores.value = valores.value.filter(x => x.id !== prev.id);
      return;
    }
    if (v === null) return;
    const fila = { indicador_id: ind.id, semana: fecha, valor: v, usuario: quien(), updated_at: new Date().toISOString() };
    const [r] = await sb(supabaseClient.from(T.val).upsert(fila, { onConflict: 'indicador_id,semana' }).select());
    valores.value = [...valores.value.filter(x => !(x.indicador_id === ind.id && String(x.semana).slice(0, 10) === fecha)), r || fila];
  } catch (e) { alert('No se pudo guardar el dato: ' + errMsg(e)); }
};

export const formInd = ref(null);
export const nuevoIndicador = () => { if (soloAdmin()) formInd.value = { id: null, nombre: '', calculo: '', meta: '≥ 85%', auto: '' }; };
export const editarIndicador = (i) => { if (soloAdmin()) formInd.value = { ...i }; };
export const guardarIndicador = async () => {
  const f = formInd.value;
  if (!f || !soloAdmin()) return;
  if (!String(f.nombre).trim()) return alert('Escribe el nombre del indicador.');
  const fila = { nombre: String(f.nombre).trim(), calculo: String(f.calculo || '').trim(), meta: String(f.meta || '').trim(), auto: f.auto || null };
  try {
    if (f.id) {
      await sb(supabaseClient.from(T.ind).update(fila).eq('id', f.id));
      indicadores.value = indicadores.value.map(x => (x.id === f.id ? { ...x, ...fila } : x));
    } else {
      fila.orden = indicadores.value.length + 1;
      const [r] = await sb(supabaseClient.from(T.ind).insert(fila).select());
      indicadores.value = [...indicadores.value, r];
    }
    formInd.value = null;
    cargarEnVivo();
  } catch (e) { alert('No se pudo guardar el indicador: ' + errMsg(e)); }
};
/** Se desactiva (no se borra) para no perder los datos semanales ya cargados. */
export const quitarIndicador = async (i) => {
  if (!soloAdmin() || !confirm(`¿Quitar el indicador "${i.nombre}"?\n(Sus datos semanales quedan guardados.)`)) return;
  try {
    await sb(supabaseClient.from(T.ind).update({ activo: false }).eq('id', i.id));
    indicadores.value = indicadores.value.filter(x => x.id !== i.id);
    formInd.value = null;
  } catch (e) { alert('No se pudo quitar: ' + errMsg(e)); }
};

// ---------- Excel (mismo formato que la planilla: Resumen · Compromisos · Indicadores) ----------
export const exportando = ref(false);
const SIT_XL = { 'Realizado': [COLOR.verde, COLOR.verdeTxt], 'En plazo': [COLOR.ambar, COLOR.ambarTxt], 'Atrasado': [COLOR.rojo, COLOR.rojoTxt] };
const fechaXL = (s) => fechaExcel(s);   // fecha UTC (sin corrimiento por zona horaria)

const hojaResumen = (wb, logo) => {
  const ws = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }], pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true } });
  [7, 56, 22, 14, 16, 14, 16, 14].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  if (logo) ws.addImage(wb.addImage({ base64: logo.url, extension: 'png' }), { tl: { col: 0.1, row: 0.1 }, ext: { width: Math.round(Math.min(44 * (logo.ratio || 1), 110)), height: 44 }, editAs: 'oneCell' });
  ws.getRow(1).height = 26; ws.getRow(2).height = 18;
  ws.mergeCells('B1:H1'); Object.assign(ws.getCell('B1'), { value: `${EMPRESA} · COMPITE · Pauta de seguimiento semanal – Área de Operaciones` });
  ws.getCell('B1').font = { bold: true, size: 14, color: { argb: COLOR.oscuro } }; ws.getCell('B1').alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getCell('F2').value = 'Fecha de corte:'; ws.getCell('F2').font = { bold: true, size: 9 }; ws.getCell('F2').alignment = { horizontal: 'right' };
  ws.getCell('G2').value = fechaExcel(iso(hoy())); ws.getCell('G2').numFmt = 'dd-mm-yyyy'; ws.getCell('G2').font = { bold: true, size: 9 };
  let r = 4;
  const titulo = (t) => { ws.mergeCells(r, 1, r, 7); const c = ws.getCell(r, 1); c.value = t; c.font = { bold: true, size: 12, color: { argb: COLOR.blanco } }; c.fill = fill(COLOR.indigo); c.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(r).height = 20; r++; };
  const enc = (cols, desde = 2) => { cols.forEach((t, i) => { const c = ws.getCell(r, desde + i); c.value = t; c.font = { bold: true, size: 9 }; c.fill = fill(COLOR.indigoClaro); c.border = borde; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }); ws.getRow(r).height = 28; r++; };
  const fila = (vals, desde = 2, opt = {}) => { vals.forEach((v, i) => { const c = ws.getCell(r, desde + i); c.value = v ?? ''; c.border = borde; c.font = { size: 9, ...(opt.font || {}) }; c.alignment = { horizontal: i === (opt.izq ?? -1) ? 'left' : 'center', vertical: 'middle', wrapText: true }; if (opt.fmt && opt.fmt[i]) c.numFmt = opt.fmt[i]; if (opt.fill) c.fill = fill(opt.fill); }); r++; };

  const k = resumen.value;
  titulo('1. Compromisos');
  enc(['Compromisos totales', 'Realizados', 'Pendientes', 'En plazo', 'Atrasados', '% cumplimiento']);
  fila([k.total, k.real, k.pend, k.plazo, k.atr, k.cumplimiento ?? ''], 2, { font: { bold: true, size: 11 }, fmt: [null, null, null, null, null, '0%'] });
  ws.getCell(r - 1, 6).fill = fill(COLOR.rojo); ws.getCell(r - 1, 3).fill = fill(COLOR.verde);
  r++;
  [['% atrasados sobre el total', k.pctAtrasados ?? '', '0%'], ['Directorio del pendiente más antiguo (N°)', k.masAntiguo ?? '—'], ['Próximo vencimiento (mes)', k.proximo]].forEach(([t, v, fmt]) => {
    ws.mergeCells(r, 2, r, 4); ws.getCell(r, 2).value = t; ws.getCell(r, 2).font = { size: 9 }; ws.getCell(r, 2).border = borde;
    const c = ws.getCell(r, 5); c.value = v; c.font = { bold: true, size: 9 }; c.border = borde; c.alignment = { horizontal: 'center' }; if (fmt) c.numFmt = fmt; r++;
  });
  r++;
  titulo('2. Indicadores de la semana');
  enc(['Indicador', 'Meta', 'Último dato', 'Semana del dato', 'Semanas reportadas', 'Semanas transcurridas', 'En vivo (hoy)']);
  resumenIndicadores.value.forEach(x => {
    fila([x.ind.nombre, x.ind.meta, x.ultimo === null ? 'Sin dato' : x.ultimo / 100, x.semana, x.reportadas, x.transcurridas, x.vivo && x.vivo.valor != null ? Number(x.vivo.valor) / 100 : ''], 2, { izq: 0, fmt: [null, null, '0.0%', null, null, null, '0.0%'] });
    if (x.vivoCumple !== null) { const c = ws.getCell(r - 1, 8); c.fill = fill(x.vivoCumple ? COLOR.verde : COLOR.rojo); c.font = { bold: true, size: 9, color: { argb: x.vivoCumple ? COLOR.verdeTxt : COLOR.rojoTxt } }; }
    if (x.cumple !== null) { const c = ws.getCell(r - 1, 4); c.fill = fill(x.cumple ? COLOR.verde : COLOR.rojo); c.font = { bold: true, size: 9, color: { argb: x.cumple ? COLOR.verdeTxt : COLOR.rojoTxt } }; }
  });
  r++;
  const tabla = (t, L, color) => {
    titulo(t);
    enc(['#', 'Compromiso', 'Responsables', 'Directorio', 'Fecha propuesta', 'Plazo'], 1);
    if (!L.length) fila(['', 'Sin compromisos', '', '', '', ''], 1, { izq: 1, font: { italic: true, size: 9, color: { argb: 'FF64748B' } } });
    L.forEach((c, i) => fila([i + 1, c.compromiso, c.responsables, c.directorio, c.fecha_propuesta, fechaXL(c._lim)], 1, { izq: 1, fill: color, fmt: [null, null, null, null, null, 'dd-mm-yyyy'] }));
    r++;
  };
  tabla('3. Compromisos atrasados', atrasados.value, COLOR.rojo);
  tabla('4. Compromisos pendientes en plazo', enPlazo.value, COLOR.ambar);
};

export const exportarExcel = async () => {
  if (exportando.value) return;
  exportando.value = true;
  try {
    const { wb, logo } = await nuevoLibro();
    hojaResumen(wb, logo);
    hojaTabla(wb, logo, {
      nombre: 'Compromisos', titulo: 'COMPITE · Compromisos – Área de Operaciones', subtitulo: `${lista.value.length} compromisos · fecha de corte ${fechaCorta(iso(hoy()))}`,
      columnas: [{ t: 'DIRECTORIO', w: 11 }, { t: 'MES DIRECTORIO', w: 12 }, { t: 'COMPROMISO', w: 62, al: 'left' }, { t: 'RESPONSABLES', w: 22 }, { t: 'ÁREA', w: 18 }, { t: 'FECHA PROPUESTA', w: 15 }, { t: 'PLAZO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'ESTADO', w: 12 }, { t: 'SITUACIÓN', w: 12, bold: true }, { t: 'COMENTARIOS / AVANCE', w: 60, al: 'left' }],
      filas: lista.value.map(c => [c.directorio, etiquetaDirectorio(c.directorio), c.compromiso, c.responsables, c.area, c.fecha_propuesta, fechaXL(c._lim), c.estado, c._sit, c.comentarios]),
      estiloFila: (v) => { const s = SIT_XL[v[8]]; return s && v[8] !== 'Realizado' ? { fill: s[0], font: { color: { argb: s[1] } } } : null; }
    });
    const S = semanas.value;
    const ws = hojaTabla(wb, logo, {
      nombre: 'Indicadores', titulo: 'COMPITE · Indicadores semanales – Área de Operaciones', subtitulo: `${periodos.value.find(p => p.key === periodo.value)?.label || ''} · ${S[0]?.label || ''} a ${S[S.length - 1]?.label || ''}`,
      columnas: [{ t: 'INDICADOR', w: 30, al: 'left' }, { t: 'CÓMO SE CALCULA', w: 46, al: 'left' }, { t: 'META', w: 12, bold: true }, ...S.map(s => ({ t: `${s.label}\n${fechaCorta(s.fecha).slice(0, 5)}`, w: 9, fmt: '0.0%' }))],
      filas: indicadores.value.map(ind => [ind.nombre, ind.calculo, ind.meta, ...S.map(s => { const v = valorDe(ind.id, s.fecha); return v && v.valor !== null ? Number(v.valor) / 100 : ''; })])
    });
    indicadores.value.forEach((ind, i) => S.forEach((s, j) => {
      const v = valorDe(ind.id, s.fecha), ok = v ? cumple(ind, v.valor) : null;
      if (ok === null) return;
      const c = ws.getCell(7 + i, 4 + j); c.fill = fill(ok ? COLOR.verde : COLOR.rojo); c.font = { size: 9, bold: true, color: { argb: ok ? COLOR.verdeTxt : COLOR.rojoTxt } };
    }));
    // Indicadores EN VIVO (hoy) con el detalle del cálculo
    const vivos = indicadores.value.filter(i => i.auto);
    if (vivos.length) hojaTabla(wb, logo, {
      nombre: 'Indicadores en vivo', titulo: 'COMPITE · Indicadores automáticos en vivo', subtitulo: `Calculados hoy ${fechaCorta(iso(hoy()))} · se congelan cada martes 18:15`, apaisado: false,
      columnas: [{ t: 'INDICADOR', w: 38, al: 'left', bold: true }, { t: 'META', w: 10 }, { t: 'VALOR HOY', w: 12, fmt: '0.0%' }, { t: '¿CUMPLE?', w: 10 }, { t: 'DETALLE DEL CÁLCULO', w: 70, al: 'left' }],
      filas: vivos.map(ind => { const w = vivoDe(ind); const ok = w ? cumple(ind, w.valor) : null; return [ind.nombre, ind.meta, w && w.valor != null ? Number(w.valor) / 100 : '', ok == null ? '' : ok ? 'SÍ' : 'NO', textoDetalle(ind, w).replace(/\n/g, ' · ')]; }),
      estiloFila: (v) => (v[3] === 'NO' ? { fill: COLOR.rojo, font: { color: { argb: COLOR.rojoTxt } } } : v[3] === 'SÍ' ? { fill: COLOR.verde, font: { color: { argb: COLOR.verdeTxt } } } : null)
    });
    // Programas del mes (mantención y reparación)
    const mesTxt = (mesesDetalle.value.find(m => m.key === mesDetalle.value) || {}).label || mesDetalle.value;
    const filasProg = [];
    ['MANTENCION', 'REPARACION'].forEach(tp => programasDe(tp, mesDetalle.value).forEach(p => filasProg.push([tp === 'MANTENCION' ? 'Mantención' : 'Reparación', p.nombre, p.sub, fechaExcel(p.ini), fechaExcel(p.fin), p.total, p.realizados, p.total - p.realizados, p.atrasados, p.pct == null ? '' : p.pct / 100])));
    if (filasProg.length) hojaTabla(wb, logo, {
      nombre: 'Programas', titulo: 'COMPITE · Programas del mes', subtitulo: `${mesTxt} · sin camionetas · % = realizados ÷ programados`,
      columnas: [{ t: 'TIPO', w: 13, bold: true }, { t: 'PROGRAMA', w: 30, al: 'left' }, { t: 'SUBCARPETA', w: 16 }, { t: 'INICIO', w: 11, fmt: 'dd-mm-yyyy' }, { t: 'TÉRMINO', w: 11, fmt: 'dd-mm-yyyy' }, { t: 'EQUIPOS', w: 9 }, { t: 'REALIZADOS', w: 11 }, { t: 'PENDIENTES', w: 11 }, { t: 'ATRASADOS', w: 11 }, { t: '% CUMPLIMIENTO', w: 13, fmt: '0.0%', bold: true }],
      filas: filasProg,
      estiloFila: (v) => (v[9] !== '' && v[9] < 0.85 ? { fill: COLOR.rojo, font: { color: { argb: COLOR.rojoTxt } } } : v[9] !== '' ? { fill: COLOR.verde, font: { color: { argb: COLOR.verdeTxt } } } : null)
    });
    // Vida útil de la flota
    await V.cargarVida();
    const VU = V.vidaFiltrada.value, RV = V.resumenVida.value, conCompra = V.veCompras.value;
    const din = '"$"#,##0';
    hojaTabla(wb, logo, {
      nombre: 'Vida útil', titulo: 'COMPITE · Vida útil, mantenciones y valor de la flota', subtitulo: `${VU.length} equipos (sin camionetas) · Generadores y torres 15.000 h / 5 años · Compresores 10.000 h / 5 años · Otros 10.000 h / 7 años · camiones sin límite`,
      columnas: [{ t: 'AFI', w: 9, bold: true }, { t: 'TIPO', w: 20, al: 'left' }, { t: 'MARCA / MODELO', w: 24, al: 'left' }, { t: 'AÑO', w: 7 }, { t: 'EDAD (AÑOS)', w: 8 }, { t: 'HORÓMETRO', w: 11, fmt: '#,##0' }, { t: 'LÍMITE HORAS', w: 10, fmt: '#,##0' }, { t: 'LÍMITE AÑOS', w: 8 }, { t: 'HORAS RESTANTES', w: 11, fmt: '#,##0' }, { t: 'AÑOS RESTANTES', w: 9 }, { t: '% VIDA USADA', w: 9, fmt: '0%', bold: true }, { t: 'MANDA', w: 8 }, { t: 'MANT. 250', w: 11, fmt: din }, { t: 'MANT. 500', w: 11, fmt: din }, { t: 'MANT. 1000', w: 11, fmt: din }, { t: 'N° MANT. HASTA LÍMITE H', w: 11 }, { t: '$ MANT. HASTA LÍMITE H', w: 14, fmt: din }, { t: 'N° MANT. VIDA RESTANTE', w: 11 }, { t: 'DE ELLAS ANUALES', w: 9 }, { t: '$ MANT. VIDA RESTANTE', w: 14, fmt: din }, ...(conCompra ? [{ t: 'VALOR COMPRA', w: 14, fmt: din }, { t: 'DEPRECIACIÓN', w: 14, fmt: din }, { t: 'VALOR VENTA ESTIMADO', w: 14, fmt: din, bold: true }] : [])],
      filas: VU.map(r => [r.afi, r.e.tipo, `${r.e.marca || ''} ${r.e.modelo || ''}`.trim(), r.anio || '', r.edad ?? '', Math.round(r.h), r.L.h || '', r.L.anios || '', r.hRest ?? '', r.aniosRest ?? '', r.pctUsado ?? '', r.L.h ? r.manda : '', r.valor250 || '', r.valor500 || '', r.valor1000 || '', r.mantHoras ? r.mantHoras.n : '', r.mantHoras ? r.mantHoras.total : '', r.mantVida ? r.mantVida.n : '', r.mantVida ? r.mantVida.anuales : '', r.mantVida ? r.mantVida.total : '', ...(conCompra ? [r.compra || '', r.depreciacion || '', r.valorLibro || ''] : [])]),
      estiloFila: (v) => (v[10] !== '' && v[10] >= 1 ? { fill: COLOR.rojo, font: { color: { argb: COLOR.rojoTxt } } } : v[10] !== '' && v[10] >= 0.8 ? { fill: COLOR.ambar, font: { color: { argb: COLOR.ambarTxt } } } : null),
      totales: ['TOTAL', `${RV.n} equipos`, `${RV.cumplidos} cumplieron vida útil`, '', '', '', '', '', '', '', '', '', '', '', '', RV.nMantHoras, RV.mantHoras, RV.nMantVida, '', RV.mantVida, ...(conCompra ? [RV.compra, RV.compra - RV.libro, RV.libro] : [])]
    });
    await descargarLibro(wb, `COMPITE_Seguimiento_Operaciones_${iso(hoy())}.xlsx`);
  } catch (e) { console.error(e); alert('No se pudo exportar: ' + errMsg(e)); } finally { exportando.value = false; }
};
