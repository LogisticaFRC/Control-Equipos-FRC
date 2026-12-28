// =====================================================================
// PROGRAMAS · Lógica (programas de Reparación / Mantención, Gantt, asignaciones)
// =====================================================================
import { supabaseClient, sb, errMsg, fetchAllRows } from '../../core/supabase.js';
import { dbProgramasCalendarios, dbProgramasItems, dbIntervenciones, cargarDatosDesdeSupabase, obtenerDetalleEquipoPorAfi, soloAdmin, soloEditor } from '../../core/store.js';
import { normalizarFecha, formatDateForDisplay, parseNum, limpiarAfi, esFechaEnRango, hoyISO, mismoAfi, parseIsoDate, diasEntre } from '../../core/utils.js';
import { buscarEquipoPorAfi } from '../../core/store.js';
import { empresaDe } from '../inventario/inventario.mapper.js';
import { claseMantencion } from '../../core/horometros.js';
import { nuevoLibro, hojaTabla, descargarLibro, fechaExcel, fill, COLOR, bloqueFirmas, FIRMAS_PROGRAMA } from '../../core/excel.js';
import { isAdmin } from '../../core/store.js';
import { hojaInicioReparacion, hojaInicioMantencion } from './programas.dashboard.js';
import { hojaInterferencias } from './interferencias.service.js';
import { kitsEnBodegaAfi, kitConsumidoItem, consumirKitParaItem, devolverKitDeItem, filtrosRequeridosAfi } from '../bodega/bodega.service.js';

const { ref, computed } = Vue;

import { TABLAS } from '../../core/tablas.js';
export const TABLA_PROGRAMAS = TABLAS.PROGRAMAS;
export const TABLA_PROGRAMAS_ITEMS = TABLAS.PROGRAMAS_ITEMS;
export const NAVES = ['NAVE 1', 'NAVE 2', 'NAVE 3', 'NAVE 4', 'NAVE 5'];   // 2026-11-16: se agregó la NAVE 5

export const carpetaDe = (prog) => String(prog?.tipo || prog?.carpeta || '').toUpperCase();
export const esProgramaMantencion = (prog) => carpetaDe(prog) === 'MANTENCION';

// ---------- Estado de la vista ----------
export const vistaProgramaMode = ref('tabla');
export const openFolders = ref({ REPARACION: true, MANTENCION: true });
const PROG_VACIO = () => ({ id: null, carpeta: '', nombre_programa: '', mes: '', fecha_inicio_programa: '', fecha_termino_programa: '' });
export const progSelect = ref(PROG_VACIO());

export const toggleFolder = (k) => { openFolders.value[k] = !openFolders.value[k]; };

// =====================================================================
// SUBCARPETAS dentro de REPARACIÓN / MANTENCIÓN (ej. "NOVIEMBRE")
//  · tabla bd_programas_carpetas (tipo, nombre) → guarda también las subcarpetas vacías
//  · columna bd_programas_calendarios.subcarpeta → en qué subcarpeta está cada programa (vacío = raíz)
// =====================================================================
export const TABLA_PROGRAMAS_CARPETAS = TABLAS.PROGRAMAS_CARPETAS;
export const dbProgramasCarpetas = ref([]);
export const openSubfolders = ref({});
export const programaMoviendo = ref(null);   // id del programa con el selector "Mover a" abierto
export const programaArrastrado = ref(null); // id del programa que se está arrastrando

const SQL_SUBCARPETAS = `CREATE TABLE IF NOT EXISTS public.bd_programas_carpetas (id bigserial PRIMARY KEY, tipo text NOT NULL, nombre text NOT NULL, created_at timestamptz DEFAULT now(), CONSTRAINT bd_programas_carpetas_unica UNIQUE (tipo, nombre));
ALTER TABLE public.bd_programas_carpetas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bd_programas_carpetas_anon_all ON public.bd_programas_carpetas;
CREATE POLICY bd_programas_carpetas_anon_all ON public.bd_programas_carpetas FOR ALL TO anon USING (true) WITH CHECK (true);
ALTER TABLE public.bd_programas_calendarios ADD COLUMN IF NOT EXISTS subcarpeta text;
NOTIFY pgrst, 'reload schema';`;
const avisoFaltaSql = (err) => {
  const m = errMsg(err);
  if (/bd_programas_carpetas|subcarpeta|schema cache/i.test(m)) {
    alert("Faltan las subcarpetas en Supabase. Ejecuta en el SQL Editor (está en sql/programas_subcarpetas.sql):\n\n" + SQL_SUBCARPETAS);
  } else alert("Error: " + m);
};

export const cargarCarpetasProgramas = async () => {
  const rows = await fetchAllRows(TABLA_PROGRAMAS_CARPETAS);
  dbProgramasCarpetas.value = rows.map(r => ({ id: r.id, tipo: String(r.tipo || '').toUpperCase(), nombre: String(r.nombre || '').toUpperCase() }));
};

const subDe = (prog) => String(prog?.subcarpeta || '').trim().toUpperCase();
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
/** Orden: año (si el nombre lo trae) → mes (si es un mes) → alfabético. */
const claveOrdenSub = (n) => {
  const anio = (n.match(/(20\d{2})/) || [])[1] || '0000';
  const mes = MESES.findIndex(m => n.includes(m));
  return `${anio}-${String(mes < 0 ? 99 : mes).padStart(2, '0')}-${n}`;
};

/** Subcarpetas de un tipo (las creadas + las que usan los programas). */
export const subcarpetasDe = (tipo) => {
  const t = String(tipo).toUpperCase();
  const set = new Set(dbProgramasCarpetas.value.filter(c => c.tipo === t).map(c => c.nombre));
  dbProgramasCalendarios.value.filter(p => carpetaDe(p) === t && subDe(p)).forEach(p => set.add(subDe(p)));
  return Array.from(set).sort((a, b) => claveOrdenSub(a).localeCompare(claveOrdenSub(b)));
};
export const programasDeSubcarpeta = (tipo, sub) => obtenerProgramasDeCarpeta(tipo).filter(p => subDe(p) === String(sub || '').toUpperCase());
export const claveSub = (tipo, sub) => `${tipo}/${sub}`;
export const subAbierta = (tipo, sub) => openSubfolders.value[claveSub(tipo, sub)] !== false;
export const toggleSubfolder = (tipo, sub) => { openSubfolders.value[claveSub(tipo, sub)] = !subAbierta(tipo, sub); };

export const crearSubcarpeta = async (tipo) => {
  if (!soloAdmin()) return;
  const nombre = String(prompt(`Nombre de la nueva subcarpeta en ${tipo} (ej: NOVIEMBRE 2026):`) || '').trim().toUpperCase();
  if (!nombre) return;
  if (subcarpetasDe(tipo).includes(nombre)) return alert('Ya existe una subcarpeta con ese nombre.');
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS_CARPETAS).insert([{ tipo: String(tipo).toUpperCase(), nombre }]));
    await cargarCarpetasProgramas();
    openFolders.value[tipo] = true;
  } catch (err) { avisoFaltaSql(err); }
};

export const renombrarSubcarpeta = async (tipo, sub) => {
  if (!soloAdmin()) return;
  const nuevo = String(prompt('Nuevo nombre de la subcarpeta:', sub) || '').trim().toUpperCase();
  if (!nuevo || nuevo === sub) return;
  if (subcarpetasDe(tipo).includes(nuevo)) return alert('Ya existe una subcarpeta con ese nombre.');
  try {
    const fila = dbProgramasCarpetas.value.find(c => c.tipo === tipo && c.nombre === sub);
    if (fila) await sb(supabaseClient.from(TABLA_PROGRAMAS_CARPETAS).update({ nombre: nuevo }).eq('id', fila.id));
    else await sb(supabaseClient.from(TABLA_PROGRAMAS_CARPETAS).insert([{ tipo, nombre: nuevo }]));
    const progs = programasDeSubcarpeta(tipo, sub);
    for (const p of progs) await sb(supabaseClient.from(TABLA_PROGRAMAS).update({ subcarpeta: nuevo }).eq('id', p.id));
    progs.forEach(p => { p.subcarpeta = nuevo; });
    await cargarCarpetasProgramas();
  } catch (err) { avisoFaltaSql(err); }
};

export const eliminarSubcarpeta = async (tipo, sub) => {
  if (!soloAdmin()) return;
  const progs = programasDeSubcarpeta(tipo, sub);
  if (!confirm(`¿Eliminar la subcarpeta "${sub}"?${progs.length ? `\nSus ${progs.length} programa(s) NO se borran: pasan a la carpeta ${tipo}.` : ''}`)) return;
  try {
    for (const p of progs) await sb(supabaseClient.from(TABLA_PROGRAMAS).update({ subcarpeta: null }).eq('id', p.id));
    progs.forEach(p => { p.subcarpeta = null; });
    await sb(supabaseClient.from(TABLA_PROGRAMAS_CARPETAS).delete().eq('tipo', tipo).eq('nombre', sub));
    await cargarCarpetasProgramas();
  } catch (err) { avisoFaltaSql(err); }
};

/** Mueve un programa a una subcarpeta ('' = carpeta principal). */
export const moverProgramaASubcarpeta = async (prog, sub) => {
  if (!soloAdmin()) return;
  const destino = String(sub || '').trim().toUpperCase() || null;
  programaMoviendo.value = null;
  if ((subDe(prog) || null) === destino) return;
  const anterior = prog.subcarpeta;
  prog.subcarpeta = destino;
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS).update({ subcarpeta: destino }).eq('id', prog.id));
    if (destino) openSubfolders.value[claveSub(carpetaDe(prog), destino)] = true;
  } catch (err) { prog.subcarpeta = anterior; avisoFaltaSql(err); }
};

// Arrastrar y soltar (solo Admin, dentro del mismo tipo)
export const iniciarArrastre = (prog, e) => {
  if (!isAdmin.value) return;
  programaArrastrado.value = prog.id;
  try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(prog.id)); } catch (_) {}
};
export const terminarArrastre = () => { programaArrastrado.value = null; };
export const soltarEnSubcarpeta = (tipo, sub) => {
  const prog = obtenerProgObj(programaArrastrado.value);
  programaArrastrado.value = null;
  if (!prog || carpetaDe(prog) !== String(tipo).toUpperCase()) return;
  moverProgramaASubcarpeta(prog, sub);
};

export const seleccionarProgramaObj = (prog) => {
  progSelect.value = {
    id: prog.id,
    carpeta: prog.tipo || prog.carpeta || 'REPARACION',
    nombre_programa: prog.nombre_programa || prog.mes,
    fecha_inicio_programa: prog.fecha_inicio_programa,
    fecha_termino_programa: prog.fecha_termino_programa
  };
};

// ---------- Consultas ----------
const ordenarPorFecha = (a, b) => new Date(a.fecha_programada || a.fecha_inicio || 0).getTime() - new Date(b.fecha_programada || b.fecha_inicio || 0).getTime();

export const obtenerProgObj = (programaId) => dbProgramasCalendarios.value.find(p => String(p.id) === String(programaId));

export const obtenerProgramasDeCarpeta = (carpeta) => dbProgramasCalendarios.value
  .filter(p => carpetaDe(p) === String(carpeta).toUpperCase())
  .sort((a, b) => (a.nombre_programa || a.mes || '').localeCompare(b.nombre_programa || b.mes || ''));

export const obtenerItemsPrograma = (programaId) => dbProgramasItems.value
  .filter(i => String(i.programa_id) === String(programaId))
  .sort(ordenarPorFecha);

/** 2026-12-18: NAVE REAL de un equipo del programa de reparación (T = taller.service): donde está hoy o donde se reparó;
 *  'POR INGRESAR' si aún no entra a una nave. La nave planificada al inicio ya no se usa para ubicarlo. */
export const naveRealItemPrograma = (item, prog, T) => {
  if (!T || !T.dbReparaciones) return 'POR INGRESAR';
  let r = T.repDeItem ? T.repDeItem(item) : null;
  if (!r) {
    const ini = normalizarFecha(prog && prog.fecha_inicio_programa) || '';
    r = T.dbReparaciones.value.filter(x => mismoAfi(x.afi, item.afi) && (String(x.programa_id) === String(item.programa_id) || (!ini || String(x.fecha_ingreso || '').slice(0, 10) >= ini)))
      .sort((a, b) => (a.estado === 'LISTO') - (b.estado === 'LISTO') || String(b.fecha_ingreso || '').localeCompare(String(a.fecha_ingreso || '')))[0] || null;
  }
  const n = r ? (r.nave || (T.ultimaNaveRep ? T.ultimaNaveRep(r) : '') || '') : '';
  return n ? String(n).toUpperCase() : 'POR INGRESAR';
};
// ---------- 2026-12-21: DÍAS EN EL TALLER + INDICADORES del programa de reparación (T = taller.service) ----------
const diasEntreFechas = (a, b) => Math.max(0, Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5));
const rangoProg = (prog) => ({ ini: normalizarFecha(prog && prog.fecha_inicio_programa) || '0000-01-01', fin: normalizarFecha(prog && prog.fecha_termino_programa) || '9999-12-31' });
/** Entradas al taller de un AFI dentro de la vigencia: ingreso, salida (o abierta), días (hasta hoy si sigue adentro), nave.
 *  soloNoProg: solo las entradas sin programa (no programados). */
export const estadiaTaller = (afi, prog, T, soloNoProg = false) => {
  const vacio = { entradas: [], n: 0, total: 0, abierta: false, ingreso: '', salida: '' };
  if (!T || !T.dbReparaciones) return vacio;
  const { ini, fin } = rangoProg(prog), hoy = hoyISO();
  const entradas = T.dbReparaciones.value
    .filter(r => mismoAfi(r.afi, afi) && r.fecha_ingreso && r.estado !== 'ESPERA' && (!soloNoProg || (r.programa_id == null && r.programa_item_id == null)))
    .map(r => {
      const ing = String(r.fecha_ingreso).slice(0, 10), cerrada = r.estado === 'LISTO' || r.estado === 'FALTANTES';
      const sal = cerrada ? (String(r.fecha_salida || '').slice(0, 10) || ing) : '';
      return { r, ing, sal, abierta: !cerrada, nave: String(r.nave || (T.ultimaNaveRep ? T.ultimaNaveRep(r) : '') || '-').toUpperCase(), dias: diasEntreFechas(ing, sal || hoy) };
    })
    .filter(x => x.ing <= fin && (x.sal || hoy) >= ini)
    .sort((a, b) => a.ing.localeCompare(b.ing));
  if (!entradas.length) return vacio;
  const abierta = entradas.some(x => x.abierta);
  return { entradas, n: entradas.length, total: entradas.reduce((t, x) => t + x.dias, 0), abierta, ingreso: entradas[0].ing, salida: abierta ? '' : entradas[entradas.length - 1].sal };
};
/** AFIs NO PROGRAMADOS del programa: entraron al taller sin programa dentro de la vigencia. */
export const afisNoProgramados = (prog, T) => {
  if (!T || !T.dbReparaciones) return [];
  const { ini, fin } = rangoProg(prog);
  const items = obtenerItemsPrograma(prog.id);
  const ks = new Map();
  T.dbReparaciones.value.filter(r => r.programa_id == null && r.programa_item_id == null && r.estado !== 'ESPERA')
    .filter(r => { const ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10); return r.estado === 'LISTO' ? (sal >= ini && sal <= fin) : (!ing || ing <= fin); })
    .filter(r => !items.some(i => mismoAfi(i.afi, r.afi)))
    .forEach(r => { const k = String(r.afi).toUpperCase(); if (!ks.has(k)) ks.set(k, r.afi); });
  return [...ks.values()];
};
const prom = (l) => (l.length ? Math.round(l.reduce((t, x) => t + x, 0) / l.length * 10) / 10 : null);
/** Indicadores del programa de reparación (pantalla y Excel). */
export const indicadoresReparacion = (prog, T) => {
  if (!prog || !prog.id) return null;
  const fuera = new Set(obtenerItemsFueraDeRangoPrograma(prog.id).map(i => i.id));
  const items = obtenerItemsPrograma(prog.id).filter(i => !fuera.has(i.id));
  const P = items.map(i => ({ afi: i.afi, item: i, e: estadiaTaller(i.afi, prog, T) }));
  const N = afisNoProgramados(prog, T).map(afi => ({ afi, e: estadiaTaller(afi, prog, T, true) }));
  const cerradas = (l) => l.flatMap(x => x.e.entradas.filter(en => !en.abierta).map(en => ({ ...en, afi: x.afi })));
  const todas = [...P, ...N].flatMap(x => x.e.entradas.map(en => ({ ...en, afi: x.afi, prog: P.includes(x) })));
  const cP = cerradas(P), cN = cerradas(N), cT = [...cP, ...cN];
  const porNave = {};
  cT.forEach(en => { (porNave[en.nave] = porNave[en.nave] || []).push(en.dias); });
  const mayor = [...todas].sort((a, b) => b.dias - a.dias)[0] || null;
  const reparadosN = N.filter(x => x.e.n && !x.e.abierta && x.e.entradas.some(en => en.r.estado === 'LISTO')).length;
  return {
    prog: { total: P.length, reparados: items.filter(i => i.realizado).length, enTaller: P.filter(x => x.e.abierta).length, porIngresar: P.filter(x => !x.e.n).length,
      pct: P.length ? Math.round(items.filter(i => i.realizado).length / P.length * 100) : 0, promDias: prom(cP.map(x => x.dias)) },
    noProg: { total: N.length, reparados: reparadosN, enTaller: N.filter(x => x.e.abierta).length, promDias: prom(cN.map(x => x.dias)) },
    general: { pasaron: P.filter(x => x.e.n).length + N.length, promDias: prom(cT.map(x => x.dias)), enTaller: P.filter(x => x.e.abierta).length + N.filter(x => x.e.abierta).length,
      reingresos: [...P, ...N].filter(x => x.e.n > 1).map(x => ({ afi: x.afi, n: x.e.n })), mayor },
    porNave: Object.entries(porNave).map(([nave, l]) => ({ nave, n: l.length, prom: prom(l) })).sort((a, b) => a.nave.localeCompare(b.nave)),
    P, N
  };
};
export const obtenerItemsProgramaPorNave = (programaId, nave) => dbProgramasItems.value
  .filter(i => String(i.programa_id) === String(programaId) && String(i.nave || 'NAVE 1').toUpperCase() === String(nave).toUpperCase())
  .sort(ordenarPorFecha);

const itemFueraDeRango = (item, prog) => {
  const pIni = normalizarFecha(prog.fecha_inicio_programa), pFin = normalizarFecha(prog.fecha_termino_programa);
  const iIni = normalizarFecha(item.fecha_inicio || item.fecha_programada);
  const iFin = normalizarFecha(item.fecha_fin || item.fecha_inicio || item.fecha_programada);
  return iFin < pIni || iIni > pFin;
};

export const obtenerItemsProgramaEnRangoPorNave = (programaId, nave) => {
  const prog = obtenerProgObj(programaId);
  const items = obtenerItemsProgramaPorNave(programaId, nave);
  return prog ? items.filter(it => !itemFueraDeRango(it, prog)) : items;
};

export const obtenerItemsFueraDeRangoPrograma = (programaId) => {
  const prog = obtenerProgObj(programaId);
  return prog ? obtenerItemsPrograma(programaId).filter(it => itemFueraDeRango(it, prog)) : [];
};

export const getProgreso = (programaId) => {
  const items = obtenerItemsPrograma(programaId);
  if (items.length === 0) return { total: 0, done: 0, pct: 0 };
  const done = items.filter(i => i.realizado).length;
  return { total: items.length, done, pct: Math.round((done / items.length) * 100) };
};

export const cumplimientoGlobalTotal = computed(() => {
  const total = dbProgramasItems.value.length;
  if (total === 0) return 0;
  return Math.round((dbProgramasItems.value.filter(i => i.realizado).length / total) * 100);
});

export const generarDiasDelPrograma = (prog) => {
  if (!prog || !prog.fecha_inicio_programa || !prog.fecha_termino_programa) return [];
  const diasArr = [];
  const curr = new Date(normalizarFecha(prog.fecha_inicio_programa) + 'T00:00:00');
  const fin = new Date(normalizarFecha(prog.fecha_termino_programa) + 'T00:00:00');
  if (isNaN(curr) || isNaN(fin)) return [];
  const letras = ['d', 'l', 'm', 'mi', 'j', 'v', 's'];
  while (curr <= fin) {
    const fechaStr = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}-${String(curr.getDate()).padStart(2, '0')}`;
    diasArr.push({ fechaStr, numDia: curr.getDate(), letraDia: letras[curr.getDay()] });
    curr.setDate(curr.getDate() + 1);
  }
  return diasArr;
};

export const esFechaEnRangoEquipo = esFechaEnRango;

/** Gantt de MANTENCIÓN: qué mostrar en cada día para un equipo.
 *  'prog' = día programado pendiente · 'atrasado' = programado, ya pasó y sigue pendiente
 *  'hecho' = realizado ese día · 'reprog' = estaba programado ese día pero se realizó otro día */
export const celdaGanttMant = (item, fechaStr) => {
  const prog = normalizarFecha(item.fecha_programada || item.fecha_inicio);
  const real = normalizarFecha(item.fecha_fin);
  if (item.realizado) {
    if (real && fechaStr === real) return 'hecho';
    if (fechaStr === prog) return real && real !== prog ? 'reprog' : 'hecho';
    return '';
  }
  if (fechaStr === prog) return prog < hoyISO() ? 'atrasado' : 'prog';
  return '';
};
export const hoyStr = () => hoyISO();
/** Equipos del programa de mantención cuya fecha programada queda fuera de la vigencia (no se ven en el Gantt). */
export const itemsMantFueraDeGantt = (programaId) => {
  const prog = obtenerProgObj(programaId);
  if (!prog) return [];
  const ini = normalizarFecha(prog.fecha_inicio_programa), fin = normalizarFecha(prog.fecha_termino_programa);
  return obtenerItemsPrograma(programaId).filter(i => { const f = normalizarFecha(i.fecha_programada || i.fecha_inicio); return !f || f < ini || f > fin; });
};

// ---------- Switch "Descontar kits de bodega" (por programa de mantención) ----------
/** ON por defecto. Se apaga para rellenar programas antiguos sin mover la bodega. */
export const descuentaBodega = (programaId) => obtenerProgObj(programaId)?.descontar_bodega !== false;

export const cambiarDescuentoBodega = async (programaId, valor) => {
  if (!soloEditor()) return;
  const prog = obtenerProgObj(programaId);
  if (!prog) return;
  const anterior = prog.descontar_bodega;
  prog.descontar_bodega = valor;   // se ve el cambio de inmediato
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS).update({ descontar_bodega: valor }).eq('id', programaId));
  } catch (err) {
    prog.descontar_bodega = anterior;
    if (/descontar_bodega/i.test(errMsg(err))) {
      alert("Falta la columna 'descontar_bodega' en Supabase. Ejecuta en el SQL Editor:\n\nALTER TABLE public.bd_programas_calendarios ADD COLUMN IF NOT EXISTS descontar_bodega boolean DEFAULT true;\nNOTIFY pgrst, 'reload schema';");
    } else {
      alert("No se pudo cambiar el descuento de bodega: " + errMsg(err));
    }
  }
};

// ---------- Crear / eliminar programa ----------
export const showModalPrograma = ref(false);
export const formProgMes = ref({ carpeta: 'REPARACION', subcarpeta: '', nombre_programa: '', fecha_inicio_programa: '', fecha_termino_programa: '', visible_app: [] });
/** 2026-11-20: qué técnicos ven el programa en su app ('crtg' | 'terreno' | 'taller') · sql/programa_visible_app.sql */
export const alternarVisibleApp = (m) => {
  const v = new Set(formProgMes.value.visible_app || []);
  v.has(m) ? v.delete(m) : v.add(m);
  formProgMes.value.visible_app = [...v];
};
const SQL_VISIBLE = 'Para mostrar programas en la app de técnicos falta ejecutar sql/programa_visible_app.sql en Supabase.';

export const abrirModalCrearPrograma = (tipoCarpeta) => {
  const actual = obtenerProgObj(progSelect.value.id);
  const subActual = actual && carpetaDe(actual) === tipoCarpeta ? subDe(actual) : '';
  formProgMes.value = { carpeta: tipoCarpeta, subcarpeta: subActual, nombre_programa: '', fecha_inicio_programa: '2026-08-01', fecha_termino_programa: '2026-09-30', visible_app: [] };
  showModalPrograma.value = true;
};

/** Editar nombre, subcarpeta y RANGO DE FECHAS de un programa existente (lápiz). */
export const abrirModalEditarPrograma = (prog) => {
  if (!prog) return;
  formProgMes.value = {
    id: prog.id, nombreAnterior: nombreDePrograma(prog), carpeta: carpetaDe(prog) || 'REPARACION', subcarpeta: subDe(prog),
    nombre_programa: nombreDePrograma(prog), fecha_inicio_programa: normalizarFecha(prog.fecha_inicio_programa) || '',
    fecha_termino_programa: normalizarFecha(prog.fecha_termino_programa) || '',
    visible_app: Array.isArray(prog.visible_app) ? [...prog.visible_app] : []
  };
  showModalPrograma.value = true;
};

const guardarEdicionPrograma = async () => {
  const f = formProgMes.value;
  const nom = String(f.nombre_programa || '').trim().toUpperCase();
  if (!nom || !f.fecha_inicio_programa || !f.fecha_termino_programa) return;
  if (f.fecha_termino_programa < f.fecha_inicio_programa) return alert('La fecha de término no puede ser anterior a la de inicio.');
  const payload = { nombre_programa: nom, mes: nom, fecha_inicio_programa: f.fecha_inicio_programa, fecha_termino_programa: f.fecha_termino_programa, subcarpeta: String(f.subcarpeta || '').trim().toUpperCase() || null, visible_app: f.visible_app || [] };
  try {
    try { await sb(supabaseClient.from(TABLA_PROGRAMAS).update(payload).eq('id', f.id)); }
    catch (e0) { if (!/visible_app/i.test(errMsg(e0))) throw e0; delete payload.visible_app; if ((f.visible_app || []).length) alert(SQL_VISIBLE); await sb(supabaseClient.from(TABLA_PROGRAMAS).update(payload).eq('id', f.id)); }
  } catch (err) {
    if (!/subcarpeta/i.test(errMsg(err))) return alert('No se pudo guardar el programa: ' + errMsg(err));
    delete payload.subcarpeta;   // BD sin columna subcarpeta: guarda igual nombre y fechas
    try { await sb(supabaseClient.from(TABLA_PROGRAMAS).update(payload).eq('id', f.id)); } catch (e2) { return alert('No se pudo guardar el programa: ' + errMsg(e2)); }
  }
  // Si cambió el nombre, se actualiza en las mantenciones del Historial que lo usan
  if (f.nombreAnterior && f.nombreAnterior !== nom) {
    try { await sb(supabaseClient.from(TABLAS.HISTORIAL).update({ uso_de_art: nom }).eq('uso_de_art', f.nombreAnterior)); } catch (e) { console.warn('Historial no actualizado:', errMsg(e)); }
  }
  await cargarDatosDesdeSupabase(['programas', 'historial']);
  showModalPrograma.value = false;
  const fuera = obtenerItemsFueraDeRangoPrograma(f.id).length;
  alert(`Programa "${nom}" actualizado: del ${formatDateForDisplay(f.fecha_inicio_programa)} al ${formatDateForDisplay(f.fecha_termino_programa)}.` + (fuera ? `\n\n⚠️ ${fuera} equipo(s) quedaron con fechas fuera del nuevo rango: revísalos en el programa.` : ''));
};

export const guardarNuevoProgramaMes = async () => {
  if (!soloAdmin()) return;
  if (formProgMes.value.id) return guardarEdicionPrograma();
  const { carpeta: cp, fecha_inicio_programa: f_ini, fecha_termino_programa: f_fin } = formProgMes.value;
  const nom = formProgMes.value.nombre_programa.trim().toUpperCase();
  if (!nom || !f_ini || !f_fin) return;
  if (f_fin < f_ini) return alert("La fecha de término no puede ser anterior a la de inicio.");
  const payload = { tipo: cp, carpeta: cp, nombre_programa: nom, mes: nom, fecha_inicio_programa: f_ini, fecha_termino_programa: f_fin };
  const sub = String(formProgMes.value.subcarpeta || '').trim().toUpperCase();
  if (sub) payload.subcarpeta = sub;
  if ((formProgMes.value.visible_app || []).length) payload.visible_app = formProgMes.value.visible_app;
  try {
    let data;
    try { data = await sb(supabaseClient.from(TABLA_PROGRAMAS).insert([payload]).select()); }
    catch (e0) { if (!/visible_app/i.test(errMsg(e0))) throw e0; delete payload.visible_app; alert(SQL_VISIBLE); data = await sb(supabaseClient.from(TABLA_PROGRAMAS).insert([payload]).select()); }
    await cargarDatosDesdeSupabase(['programas']);
    showModalPrograma.value = false;
    if (data && data[0]) seleccionarProgramaObj(data[0]);
    if (sub) openSubfolders.value[claveSub(cp, sub)] = true;
    alert(`¡Programa "${nom}" guardado permanentemente en ${cp}!`);
  } catch (err) {
    if (/subcarpeta/i.test(errMsg(err))) avisoFaltaSql(err);
    else alert("Error de Supabase al guardar programa: " + errMsg(err));
  }
};

export const eliminarProgramaCompleto = async (progId) => {
  if (!soloAdmin()) return;
  if (!confirm("¿Estás seguro de eliminar este programa completo junto con sus equipos asignados?")) return;
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).delete().eq('programa_id', progId));
    await sb(supabaseClient.from(TABLA_PROGRAMAS).delete().eq('id', progId));
    dbProgramasCalendarios.value = dbProgramasCalendarios.value.filter(p => p.id !== progId);
    dbProgramasItems.value = dbProgramasItems.value.filter(i => i.programa_id !== progId);
    if (progSelect.value.id === progId) progSelect.value = PROG_VACIO();
    alert("¡Programa eliminado con éxito!");
  } catch (err) {
    alert("Error al eliminar el programa: " + errMsg(err));
  }
};

// ---------- Asignar equipos ----------
/**
 * Arma el registro de BD_PROGRAMAS_ITEMS y lo inserta.
 * Se usa desde el modal "Asignar Equipo" y desde el Perfil de Equipo.
 * (Antes, si Supabase fallaba, se agregaba igual un registro falso en pantalla que desaparecía al recargar.)
 */
export const insertarItemPrograma = async ({ programa_id, afi, tipo, tipoMant = '', nave, condicion, fechaInicio, fechaFin }) => {
  const prog = obtenerProgObj(programa_id);
  const esMant = esProgramaMantencion(prog);
  const payload = {
    programa_id,
    afi: limpiarAfi(afi),
    tipo: esMant ? (tipoMant || 'Mantención') : tipo,   // mantención: '250 HRS' | '500 HRS' | '1000 HRS' | 'INTERMEDIA'
    nave: esMant ? null : (nave || 'NAVE 1'),
    condicion: esMant ? 'Arriendo' : condicion,
    fecha_programada: fechaInicio,
    fecha_inicio: fechaInicio,
    fecha_fin: esMant ? null : (fechaFin || fechaInicio),   // 2026-11-30: MANTENCIÓN → la fecha realizada queda vacía hasta que se haga
    realizado: false
    // (no se envía `horometro`: la columna no existe en bd_programas_items — ver LEEME)
  };
  const data = await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).insert([payload]).select());
  if (data && data[0]) dbProgramasItems.value.push(data[0]);
  return prog;
};

export const showModalAsignarEquipo = ref(false);
export const formAsignar = ref({ programa_id: '', afi: '', tipo: 'Reparación', tipoMant: '250 HRS', nave: 'NAVE 1', condicion: 'Arriendo', fecha_programada: '', fecha_fin: '', tipoFiltro: '', editandoId: null });

/** Programas que se muestran en el modal "Asignar Equipo" (solo los del submódulo desde donde se abrió). */
export const programasParaAsignar = computed(() => dbProgramasCalendarios.value
  .filter(p => !formAsignar.value.tipoFiltro || carpetaDe(p) === formAsignar.value.tipoFiltro));

/** tipoCarpeta: 'REPARACION' | 'MANTENCION' (submódulo actual) → el modal solo ofrece programas de ese tipo. */
export const abrirModalAsignarEquipo = (tipoCarpeta = '') => {
  const tf = String(tipoCarpeta || '').toUpperCase();
  const actual = obtenerProgObj(progSelect.value.id);
  const selProg = (actual && (!tf || carpetaDe(actual) === tf)) ? actual
    : (dbProgramasCalendarios.value.find(p => !tf || carpetaDe(p) === tf) || null);
  formAsignar.value = {
    tipoFiltro: tf,
    programa_id: selProg ? selProg.id : '',
    afi: '',
    tipo: esProgramaMantencion(selProg) ? 'Mantención' : 'Reparación',
    tipoMant: '250 HRS',
    nave: 'NAVE 1',
    condicion: 'Arriendo',
    fecha_programada: selProg ? selProg.fecha_inicio_programa : hoyISO(),
    fecha_fin: selProg ? selProg.fecha_termino_programa : hoyISO(),
    editandoId: null
  };
  showModalAsignarEquipo.value = true;
};

/** Abre el mismo modal con los datos de un equipo ya asignado (programas de REPARACIÓN) para editarlo. */
export const abrirEditarItemPrograma = (item) => {
  if (!soloEditor()) return;
  const prog = obtenerProgObj(item.programa_id);
  formAsignar.value = {
    tipoFiltro: carpetaDe(prog),
    programa_id: item.programa_id,
    afi: buscarEquipoPorAfi(item.afi)?.afi ?? item.afi,   // mismo valor que la lista de equipos del modal
    tipo: item.tipo || 'Reparación',
    nave: item.nave || 'NAVE 1',
    condicion: item.condicion || 'Arriendo',
    fecha_programada: normalizarFecha(item.fecha_inicio || item.fecha_programada) || '',
    fecha_fin: normalizarFecha(item.fecha_fin) || '',
    editandoId: item.id
  };
  showModalAsignarEquipo.value = true;
};

/** Guarda los cambios de un equipo ya asignado. */
const actualizarItemPrograma = async (f) => {
  const orig = dbProgramasItems.value.find(i => i.id === f.editandoId);
  const esMantF = esProgramaMantencion(obtenerProgObj(f.programa_id));
  // 2026-11-30: en MANTENCIÓN la fecha realizada solo existe si está realizado
  const fechaFin = esMantF ? (orig && orig.realizado ? (f.fecha_fin || orig.fecha_fin || null) : null) : (f.fecha_fin || f.fecha_programada);
  if (!esMantF && fechaFin < f.fecha_programada) throw new Error('La fecha fin no puede ser anterior a la fecha inicio.');
  const cambios = {
    programa_id: f.programa_id,
    afi: limpiarAfi(f.afi),
    tipo: (f.tipo || 'Reparación').trim() || 'Reparación',
    nave: f.nave || 'NAVE 1',
    condicion: f.condicion || 'Arriendo',
    fecha_programada: f.fecha_programada,
    fecha_inicio: f.fecha_programada,
    fecha_fin: fechaFin
  };
  const data = await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update(cambios).eq('id', f.editandoId).select());
  const nuevo = (data && data[0]) || { ...cambios, id: f.editandoId };
  dbProgramasItems.value = dbProgramasItems.value.map(i => (i.id === f.editandoId ? { ...i, ...nuevo } : i));
};

export const actualizarTipoSegunProgramaSeleccionado = () => {
  const prog = obtenerProgObj(formAsignar.value.programa_id);
  if (!prog) return;
  formAsignar.value.fecha_programada = prog.fecha_inicio_programa || hoyISO();
  if (esProgramaMantencion(prog)) {
    formAsignar.value.tipo = 'Mantención';
  } else {
    formAsignar.value.tipo = 'Reparación';
    formAsignar.value.fecha_fin = prog.fecha_termino_programa || hoyISO();
  }
};

export const guardarAsignacionEquipo = async () => {
  if (!soloEditor()) return;
  const f = formAsignar.value;
  if (f.editandoId) {
    try {
      await actualizarItemPrograma(f);
      showModalAsignarEquipo.value = false;
      const prog = obtenerProgObj(f.programa_id);
      if (prog) seleccionarProgramaObj(prog);
      alert("¡Cambios guardados!");
    } catch (err) {
      alert("Error al guardar los cambios: " + errMsg(err));
    }
    return;
  }
  try {
    const prog = await insertarItemPrograma({
      programa_id: f.programa_id, afi: f.afi, tipo: f.tipo, tipoMant: f.tipoMant, nave: f.nave, condicion: f.condicion,
      fechaInicio: f.fecha_programada, fechaFin: f.fecha_fin
    });
    showModalAsignarEquipo.value = false;
    if (prog) seleccionarProgramaObj(prog);
    alert("¡Equipo asignado con éxito!");
  } catch (err) {
    alert("Error al asignar equipo: " + errMsg(err));
  }
};

// ---------- Actualizar / eliminar ítems ----------
/**
 * Cambia Realizado / Pendiente.
 * En programas de MANTENCIÓN además mueve la Bodega de Filtros:
 *  - Realizado  → descuenta 1 KIT del modelo del equipo (si no hay, pregunta si marcar igual).
 *  - Pendiente  → devuelve a bodega el KIT que se había descontado para ese ítem.
 */
export const cambiarEstadoRealizadoItem = async (item) => {
  if (!soloEditor()) { item.realizado = !item.realizado; return; }
  const esMant = esProgramaMantencion(obtenerProgObj(item.programa_id));

  const descuenta = esMant && descuentaBodega(item.programa_id) && !esItemIntermedia(item);   // intermedia = solo filtro de aire → no descuenta KIT
  if (descuenta && item.realizado && !kitConsumidoItem(item)) {
    const { principal } = kitsEnBodegaAfi(item.afi);
    if (!principal && !confirm(`No hay KIT en bodega para el modelo del AFI ${item.afi}.\n¿Marcar como REALIZADO igual (sin descontar kit)?`)) {
      item.realizado = false;
      return;
    }
  }

  // 2026-11-30: MANTENCIÓN → al marcar Realizado la fecha realizada es la de HOY (se puede corregir después);
  //             al desmarcar queda vacía. (Desde el Historial se pone la fecha de la mantención registrada.)
  const finAntes = item.fecha_fin;
  const cambios = { realizado: item.realizado };
  if (esMant) { cambios.fecha_fin = item.realizado ? hoyISO() : null; }
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update(cambios).eq('id', item.id));
    if (esMant) item.fecha_fin = cambios.fecha_fin;
  } catch (err) {
    item.fecha_fin = finAntes;
    item.realizado = !item.realizado; // revierte el switch
    return alert("No se pudo actualizar el estado: " + errMsg(err));
  }

  // REPARACIÓN: al quedar REPARADO se cierran sus OT; al desmarcar, solo el Admin las reabre
  if (!esMant) {
    // 2026-12-07: el ✓ del Admin deja el equipo REPARADO de inmediato también en el Taller (sale de la nave como LISTO)
    if (item.realizado) {
      try {
        const T = await import('../taller/taller.service.js');
        await T.cargarReparaciones();
        const rep = T.repDeItem(item);
        if (rep && rep.estado !== T.ESTADO_REP.LISTO) await T.sacarDeNave(rep, { reparado: true });
      } catch (err) { console.warn('[Programas] No se pudo dejar LISTO en el taller:', errMsg(err)); }
    }
    await cerrarOTsDeItem(item, Boolean(item.realizado)); return;
  }
  try {
    if (item.realizado) { if (descuenta) await consumirKitParaItem(item); }
    else await devolverKitDeItem(item);   // si se había descontado un kit, se devuelve aunque el switch esté en OFF
  } catch (err) {
    alert(`El estado se guardó, pero no se pudo ${item.realizado ? 'descontar' : 'devolver'} el KIT en bodega: ` + errMsg(err));
  }
};

let avisoHorometroMostrado = false;
/** REPARACIÓN: guarda la fecha de inicio y de fin editadas directo en la tabla del programa. */
export const actualizarFechasItemReparacion = async (item) => {
  if (!soloEditor()) return;
  const ini = normalizarFecha(item.fecha_inicio) || null, fin = normalizarFecha(item.fecha_fin) || null;
  if (ini && fin && fin < ini) { alert('La FECHA FIN no puede ser anterior a la FECHA INICIO.'); item.fecha_fin = ini; return actualizarFechasItemReparacion(item); }
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ fecha_inicio: ini, fecha_programada: ini, fecha_fin: fin || ini }).eq('id', item.id));
    item.fecha_programada = ini;
    if (!fin) item.fecha_fin = ini;
  } catch (err) {
    alert('No se pudo guardar la fecha: ' + errMsg(err));
  }
};

export const actualizarItemMantencionProgramado = async (item) => {
  if (!soloAdmin()) return;
  const base = {
    fecha_programada: item.fecha_programada || null,
    fecha_inicio: item.fecha_programada || null,
    fecha_fin: item.fecha_fin || null,
    realizado: item.realizado
  };
  try {
    try {
      await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ ...base, horometro: parseNum(item.horometro) }).eq('id', item.id));
    } catch (err) {
      // Si la columna `horometro` aún no existe en bd_programas_items, se guardan igual las fechas
      if (!/horometro/i.test(errMsg(err))) throw err;
      await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update(base).eq('id', item.id));
      if (!avisoHorometroMostrado) {
        avisoHorometroMostrado = true;
        alert("Fechas guardadas, pero el HORÓMETRO no se pudo guardar: falta la columna 'horometro' en la tabla bd_programas_items (ver LEEME).");
      }
    }
    item.fecha_inicio = item.fecha_programada;
  } catch (err) {
    alert("No se pudo guardar el cambio: " + errMsg(err));
  }
};

// ---------- Fechas en BORRADOR (igual que el N° Item de la Minuta) ----------
// Mantención (fecha programada / fecha realizada) y Reparación (fecha inicio / fecha fin):
// al escribir, la fecha queda en un borrador (item._borrador) → NO se guarda ni se mueve la fila.
// Se puede escribir cualquier fecha; al presionar "Guardar fechas" se valida y recién ahí se guarda
// y la tabla se reordena. Si alguna fecha no es válida se muestra el error y NO se guarda nada.
const vFecha = (v) => normalizarFecha(v) || '';
export const fechaVisible = (item, campo) =>
  (item._borrador && campo in item._borrador) ? item._borrador[campo].v : vFecha(item[campo]);
export const cambiarFechaBorrador = (item, campo, ev) => {
  const el = ev && ev.target;
  if (!item._borrador) item._borrador = {};
  // badInput = fecha a medio escribir o imposible (ej. 31-02): se avisa recién al guardar
  item._borrador[campo] = { v: el ? el.value : String(ev || ''), malo: Boolean(el && el.validity && el.validity.badInput) };
  if (item._errFechas) delete item._errFechas[campo];
};
export const fechaPendiente = (item, campo) => Boolean(item._borrador && campo in item._borrador &&
  (item._borrador[campo].malo || item._borrador[campo].v !== vFecha(item[campo])));
export const errorFecha = (item, campo) => (item._errFechas && item._errFechas[campo]) || '';
export const claseFechaBorrador = (item, campo) => errorFecha(item, campo)
  ? 'border-rose-500 bg-rose-50 text-rose-700 ring-2 ring-rose-300'
  : fechaPendiente(item, campo) ? 'border-amber-400 bg-amber-50 text-amber-800' : 'bg-white';
const CAMPOS_BORRADOR = ['fecha_programada', 'fecha_fin', 'fecha_inicio'];
const itemConBorrador = (item) => CAMPOS_BORRADOR.some(c => fechaPendiente(item, c));
/** Equipos del programa con fechas sin guardar. */
export const cambiosFechasPrograma = (programaId) =>
  dbProgramasItems.value.filter(i => String(i.programa_id) === String(programaId) && itemConBorrador(i));

export const guardandoFechas = ref(false);

/** Valida todas las fechas en borrador del programa. Devuelve [{ item, campo, msg }]. */
const validarBorradores = (items, esReparacion) => {
  const errores = [];
  const hoy = hoyISO();
  items.forEach(item => {
    const val = (c) => (item._borrador && c in item._borrador) ? item._borrador[c] : { v: vFecha(item[c]), malo: false };
    const campos = esReparacion ? ['fecha_inicio', 'fecha_fin'] : ['fecha_programada', 'fecha_fin'];
    const nombre = { fecha_programada: 'Fecha programada', fecha_fin: esReparacion ? 'Fecha fin' : 'Fecha realizada', fecha_inicio: 'Fecha inicio' };
    campos.forEach(c => {
      if (!fechaPendiente(item, c)) return;
      const { v, malo } = val(c);
      if (malo) return errores.push({ item, campo: c, msg: `${nombre[c]} incompleta o no existe` });
      if (!v) { if (esReparacion && c === 'fecha_inicio') errores.push({ item, campo: c, msg: 'Fecha inicio vacía' }); return; }
      const anio = String(v).match(/^\+?(\d+)-\d{2}-\d{2}$/);
      if (anio && anio[1].length !== 4) return errores.push({ item, campo: c, msg: `${nombre[c]}: año ${anio[1]} no válido` });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !vFecha(v)) return errores.push({ item, campo: c, msg: `${nombre[c]} no válida` });
      const y = Number(v.slice(0, 4));
      if (y < 2000 || y > 2100) return errores.push({ item, campo: c, msg: `${nombre[c]}: año ${y} fuera de rango (2000-2100)` });
      if (!esReparacion && c === 'fecha_fin' && v > hoy) errores.push({ item, campo: c, msg: 'Fecha realizada no puede ser futura' });
    });
    if (esReparacion) {
      const ini = val('fecha_inicio'), fin = val('fecha_fin');
      if (!ini.malo && !fin.malo && ini.v && fin.v && fin.v < ini.v && (fechaPendiente(item, 'fecha_inicio') || fechaPendiente(item, 'fecha_fin')))
        errores.push({ item, campo: 'fecha_fin', msg: 'Fecha fin anterior a la fecha inicio' });
    }
  });
  return errores;
};

export const guardarCambiosFechas = async (programaId) => {
  const prog = obtenerProgObj(programaId);
  const esReparacion = carpetaDe(prog || {}) === 'REPARACION';
  if (esReparacion ? !soloEditor() : !soloAdmin()) return;
  const lista = cambiosFechasPrograma(programaId);
  if (!lista.length) return;
  lista.forEach(it => { it._errFechas = {}; });
  const errores = validarBorradores(lista, esReparacion);
  if (errores.length) {
    errores.forEach(e => { e.item._errFechas[e.campo] = e.msg; });
    alert('No se guardó ningún cambio. Corrige estas fechas:\n\n' + errores.map(e => `• AFI ${e.item.afi}: ${e.msg}`).join('\n'));
    return;
  }
  guardandoFechas.value = true;
  const fallas = [];
  try {
    for (const it of lista) {
      const b = (c) => (it._borrador && c in it._borrador) ? (it._borrador[c].v || null) : (vFecha(it[c]) || null);
      try {
        if (esReparacion) {
          const ini = b('fecha_inicio'), fin = b('fecha_fin') || ini;
          await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ fecha_inicio: ini, fecha_programada: ini, fecha_fin: fin }).eq('id', it.id));
          it.fecha_inicio = ini; it.fecha_programada = ini; it.fecha_fin = fin;
        } else {
          const prg = b('fecha_programada'), fin = b('fecha_fin');
          await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ fecha_programada: prg, fecha_inicio: prg, fecha_fin: fin }).eq('id', it.id));
          it.fecha_programada = prg; it.fecha_inicio = prg; it.fecha_fin = fin;
        }
        delete it._borrador; delete it._errFechas;   // recién ahora la fila toma su lugar según la fecha
      } catch (err) { fallas.push(`AFI ${it.afi}: ${errMsg(err)}`); }
    }
  } finally { guardandoFechas.value = false; }
  if (fallas.length) alert('No se pudieron guardar algunas fechas:\n' + fallas.join('\n'));
};

export const descartarCambiosFechas = (programaId) => {
  dbProgramasItems.value.filter(i => String(i.programa_id) === String(programaId)).forEach(it => { delete it._borrador; delete it._errFechas; });
};

export const eliminarItemPrograma = async (itemId) => {
  if (!soloAdmin()) return;
  if (!confirm("¿Eliminar este equipo del programa?")) return;
  try {
    await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).delete().eq('id', itemId));
    dbProgramasItems.value = dbProgramasItems.value.filter(i => i.id !== itemId);
  } catch (err) {
    alert("Error al eliminar: " + errMsg(err));
  }
};

// ---------- Última mantención y ubicación actual de cada equipo ----------
/** MANTENCIÓN ≠ INTERVENCIÓN.
 *  Mantención = solo los registros del Historial con causa MANTENCION (incluye "MANTENCION INTERMEDIA").
 *  Intervención = todo lo demás (reparación, implementación, falla, inspección...). */
const sinTildes = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Mantención COMPLETA (no cuenta la INTERMEDIA, que es solo de filtros de aire). */
export const esMantencion = (i) => claseMantencion(i) === 'COMPLETA';

// ---------- Tipo de mantención de cada equipo en el programa (bd_programas_items.tipo) ----------
export const TIPOS_MANT_PROG = [
  { key: '250 HRS', label: '250 hrs' },
  { key: '500 HRS', label: '500 hrs' },
  { key: '1000 HRS', label: '1000 hrs' },
  { key: 'INTERMEDIA', label: 'Intermedia (filtros de aire)' }
];
/** '250 HRS' | '500 HRS' | '1000 HRS' | 'INTERMEDIA' | '' (ítems antiguos = "Mantención" sin tipo). */
export const tipoMantDeItem = (item) => {
  const t = sinTildes(item?.tipo);
  if (t.includes('INTERMEDIA')) return 'INTERMEDIA';
  const m = t.match(/(\d{3,4})/);
  return m ? `${m[1]} HRS` : '';
};
export const esItemIntermedia = (item) => tipoMantDeItem(item) === 'INTERMEDIA';
export const etiquetaTipoMant = (item) => { const k = tipoMantDeItem(item); return (TIPOS_MANT_PROG.find(t => t.key === k) || {}).label || 'Sin tipo'; };
export const claseTipoMant = (item) => {
  const k = tipoMantDeItem(item);
  return k === 'INTERMEDIA' ? 'bg-sky-100 text-sky-800' : k === '250 HRS' ? 'bg-emerald-100 text-emerald-800'
    : k === '500 HRS' ? 'bg-amber-100 text-amber-800' : k === '1000 HRS' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-500';
};
/** Cambia el tipo de mantención de un equipo del programa (Admin). */
export const cambiarTipoMantItem = async (item, nuevo) => {
  if (!soloAdmin()) return;
  const anterior = item.tipo;
  item.tipo = nuevo || 'Mantención';
  try { await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ tipo: item.tipo }).eq('id', item.id)); }
  catch (err) { item.tipo = anterior; alert('No se pudo cambiar el tipo: ' + errMsg(err)); }
};

/** Última MANTENCIÓN (causa = Mantención) registrada en el Historial para un AFI (o null). No cuenta intervenciones. */
// ---------- Programas CERRADOS (vigencia terminada) ----------
/** Un programa queda CERRADO cuando su fecha de término ya pasó. */
export const programaCerrado = (prog) => {
  const fin = normalizarFecha(prog?.fecha_termino_programa);
  return Boolean(fin && fin < hoyISO());
};
/** Fecha de corte para "Última mantención": cerrado → su fecha de término (queda congelado); vigente → hoy (null). */
export const fechaCorteProg = (prog) => (programaCerrado(prog) ? normalizarFecha(prog.fecha_termino_programa) : null);

/** Última MANTENCIÓN de un AFI. hasta = fecha de corte (ISO): no cuenta mantenciones posteriores. */
export const ultimaMantencionAfi = (afi, hasta = null) => {
  let ult = null, tUlt = -1;
  dbIntervenciones.value.forEach(i => {
    if (!mismoAfi(i.afi, afi) || !esMantencion(i)) return;
    if (hasta && normalizarFecha(i.fecha) > hasta) return;
    const t = parseIsoDate(i.fecha);
    if (t > tUlt) { tUlt = t; ult = i; }
  });
  return ult;
};
/** Días desde la última mantención hasta hoy (o hasta la fecha de corte). */
export const diasDesdeUltimaMantencion = (afi, hasta = null) => {
  const u = ultimaMantencionAfi(afi, hasta);
  return u ? diasEntre(hasta || hoyISO(), u.fecha) : null;
};
/** Ubicación actual del equipo (Inventario; la actualizan los Movimientos). */
export const ubicacionActualAfi = (afi) => {
  const e = buscarEquipoPorAfi(afi);
  return e ? (String(e.ubicacion || '').trim() || '-') : '-';
};
export const empresaActualAfi = (afi) => {
  const e = buscarEquipoPorAfi(afi);
  return e ? empresaDe(e) : '';
};

// ---------- Exportar programa a Excel (con logo, todo centrado) ----------
export const exportandoPrograma = ref(false);
const FILL_GANTT = { prog: 'FFC7D2FE', atrasado: 'FFFECACA', hecho: 'FFA7F3D0', reprog: 'FFFDE68A', noprog: 'FFDDD6FE' };
const MARCA_GANTT = { prog: '●', atrasado: '!', hecho: '✓', reprog: 'P' };

/** Colorea las celdas de días de un Gantt ya dibujado con hojaTabla. */
const pintarGantt = (ws, nFilas, colInicio, valorACodigo) => {
  for (let r = 7; r < 7 + nFilas; r++) {
    for (let c = colInicio; c <= ws.columnCount; c++) {
      const cell = ws.getCell(r, c);
      const cod = valorACodigo(cell.value);
      if (cod) { cell.fill = fill(FILL_GANTT[cod]); cell.font = { bold: true, size: 9 }; }
    }
  }
};

export const exportarProgramaGanttExcel = async (prog) => {
  if (!prog || !prog.id) return alert("Selecciona un programa primero.");
  exportandoPrograma.value = true;
  try {
    const { wb, logo } = await nuevoLibro();
    const det = obtenerDetalleEquipoPorAfi;
    const nombre = prog.nombre_programa || prog.mes || 'Programa';
    const vigencia = `Vigencia: ${formatDateForDisplay(prog.fecha_inicio_programa)} al ${formatDateForDisplay(prog.fecha_termino_programa)}`;
    const dias = generarDiasDelPrograma(prog);
    const colsDias = dias.map(d => ({ t: `${d.letraDia.toUpperCase()}\n${String(d.numDia).padStart(2, '0')}`, w: 4.2 }));
    const estiloEstado = (realizado) => (realizado ? { font: { color: { argb: COLOR.verdeTxt } } } : null);

    if (esProgramaMantencion(prog)) {
      const corte = fechaCorteProg(prog);
      const items = obtenerItemsPrograma(prog.id);
      if (!items.length) return alert("El programa no tiene equipos asignados.");
      // Hoja "Inicio" con dashboard (va primera)
      await hojaInicioMantencion(wb, logo, { prog, nombre, vigencia, items, det, ubicacion: ubicacionActualAfi, dias, corte, kitsBodega: (afi) => kitsEnBodegaAfi(afi).total });
      const filas = items.map((item, i) => {
        const u = ultimaMantencionAfi(item.afi, corte);
        return [
          i + 1, `AFI ${item.afi}`, det(item.afi, 'tipo'), `${det(item.afi, 'marca')} ${det(item.afi, 'modelo')}`, etiquetaTipoMant(item).toUpperCase(),
          ubicacionActualAfi(item.afi), empresaActualAfi(item.afi) || '-',
          u ? fechaExcel(normalizarFecha(u.fecha)) : 'NO HAY MANTENCIONES ANTERIORES', u ? (u.tipoMant || 'MANTENCION') : '-', u && u.horometro ? Number(u.horometro) : '-',
          fechaExcel(normalizarFecha(item.fecha_programada)) || '-', (item.realizado && fechaExcel(normalizarFecha(item.fecha_fin))) || '-',
          item.horometro ? Number(item.horometro) : '-',
          filtrosRequeridosAfi(item.afi).total || '-', kitsEnBodegaAfi(item.afi).total, kitConsumidoItem(item) || '-',
          item.realizado ? 'REALIZADO' : 'PENDIENTE'
        ];
      });
      const realizados = items.filter(i => i.realizado).length;
      const ws = hojaTabla(wb, logo, {
        nombre: 'Mantención', titulo: `PROGRAMA DE MANTENCIÓN · ${nombre}`, subtitulo: `${vigencia}${corte ? ' (CERRADO)' : ''} · ${items.length} equipos · ${realizados} realizados (${Math.round(realizados / items.length * 100)}%)`,
        columnas: [
          { t: 'N°', w: 5 }, { t: 'EQUIPO AFI', w: 11, bold: true }, { t: 'TIPO EQUIPO', w: 18 }, { t: 'MARCA / MODELO', w: 22 }, { t: 'TIPO MANT.', w: 12, bold: true },
          { t: 'UBICACIÓN ACTUAL', w: 20, bold: true }, { t: 'EMPRESA', w: 18 },
          { t: corte ? 'ÚLTIMA MANTENCIÓN (AL CIERRE)' : 'ÚLTIMA MANTENCIÓN', w: 14, fmt: 'dd-mm-yyyy', bold: true }, { t: 'TIPO ÚLT. MANT.', w: 20 }, { t: 'HORÓMETRO ÚLT. MANT.', w: 12, fmt: '#,##0' },
          { t: 'FECHA PROGRAMADA', w: 13, fmt: 'dd-mm-yyyy' }, { t: 'FECHA REALIZADA', w: 13, fmt: 'dd-mm-yyyy' }, { t: 'HORÓMETRO REALIZADO', w: 12, fmt: '#,##0' },
          { t: 'FILTROS REQ.', w: 9 }, { t: 'KITS EN BODEGA', w: 9 }, { t: 'KIT DESCONTADO', w: 14 }, { t: 'ESTADO', w: 13, bold: true }
        ],
        filas
      });
      filas.forEach((f, i) => {
        const c = ws.getCell(7 + i, 17);
        c.fill = fill(f[16] === 'REALIZADO' ? COLOR.verde : COLOR.ambar);
        c.font = { bold: true, size: 9, color: { argb: f[16] === 'REALIZADO' ? COLOR.verdeTxt : COLOR.ambarTxt } };
      });
      bloqueFirmas(ws, FIRMAS_PROGRAMA);

      if (dias.length) {
        const filasG = items.map(item => [
          `AFI ${item.afi}`, det(item.afi, 'tipo'), ubicacionActualAfi(item.afi), item.realizado ? 'REALIZADO' : 'PENDIENTE',
          ...dias.map(d => MARCA_GANTT[celdaGanttMant(item, d.fechaStr)] || '')
        ]);
        const wsG = hojaTabla(wb, logo, {
          nombre: 'Carta Gantt', titulo: `CARTA GANTT · ${nombre}`, subtitulo: `${vigencia} · ● Programado   ! Atrasado   ✓ Realizado   P Reprogramado`,
          columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'TIPO EQUIPO', w: 18 }, { t: 'UBICACIÓN ACTUAL', w: 18 }, { t: 'ESTADO', w: 12, bold: true }, ...colsDias],
          filas: filasG, estiloFila: (f) => estiloEstado(f[3] === 'REALIZADO')
        });
        const inv = Object.fromEntries(Object.entries(MARCA_GANTT).map(([k, v]) => [v, k]));
        pintarGantt(wsG, filasG.length, 5, v => inv[v]);
        bloqueFirmas(wsG, FIRMAS_PROGRAMA);
      }
    } else {
      let hay = false;
      // 2026-11-20: % de avance de la OT de taller + enlace al PDF de las intervenciones hechas de cada equipo
      const T = await import('../taller/taller.service.js');
      try { await T.recargarTaller(); } catch (_) { /* sin taller: columnas vacías */ }
      const avanceItem = (item) => { const r = T.repDeItem(item); return r ? T.progresoRep(r) : null; };
      const enlaceItem = (item) => { const r = T.repDeItem(item); return r ? { text: 'Ver PDF', hyperlink: `${location.origin}${location.pathname}?rep=${r.id}` } : '-'; };
      const todos = obtenerItemsPrograma(prog.id);
      const fueraRango = obtenerItemsFueraDeRangoPrograma(prog.id);
      // Hoja "Inicio" con dashboard (va primera, antes de las naves)
      // 2026-12-07: equipos NO PROGRAMADOS (taller sin programa) que estuvieron en nave dentro de la vigencia, con su estado
      const iniP = normalizarFecha(prog.fecha_inicio_programa) || '0000-01-01', finP = normalizarFecha(prog.fecha_termino_programa) || '9999-12-31';
      const noProg = (T.dbReparaciones?.value || []).filter(r => r.programa_id == null && r.programa_item_id == null && r.estado !== T.ESTADO_REP.ESPERA)
        .filter(r => { const ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10);
          return r.estado === T.ESTADO_REP.LISTO ? (sal >= iniP && sal <= finP) : (!ing || ing <= finP); })
        .sort((a, b) => String(a.fecha_ingreso || '').localeCompare(String(b.fecha_ingreso || '')))
        .map(r => ({ afi: r.afi, nave: r.nave || T.ultimaNaveRep(r) || '-', reparado: r.estado === T.ESTADO_REP.LISTO,
          estado: T.ETIQUETA_ESTADO[r.estado] || r.estado, ingreso: r.fecha_ingreso || '', salida: r.fecha_salida || '', avance: T.progresoRep(r).pct,
          // 2026-12-11: link al PDF de la reparación (con o sin OT) y N° de intervenciones enlazadas (Historial entre ingreso y salida del taller)
          pdf: { text: 'Ver PDF', hyperlink: `${location.origin}${location.pathname}?rep=${r.id}` },
          hist: dbIntervenciones.value.filter(m => { const fm = normalizarFecha(m.fecha) || '', ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10);
            return mismoEquipo(m.afi, r.afi) && (!ing || fm >= ing) && (!sal || fm <= sal); }).sort((a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha)))),
          reportes: dbIntervenciones.value.filter(m => { const fm = normalizarFecha(m.fecha) || '', ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10);
            return mismoEquipo(m.afi, r.afi) && (!ing || fm >= ing) && (!sal || fm <= sal); }).length }));   // intervenciones del Historial mientras estuvo en el taller (las mismas del PDF)
      if (todos.length) await hojaInicioReparacion(wb, logo, { prog, nombre, vigencia, items: todos.map(it => ({ ...it, nave: naveRealItemPrograma(it, prog, T) })), naves: [...NAVES, 'POR INGRESAR'], det, ubicacion: ubicacionActualAfi, dias, fueraRango, noProg });
      // 2026-12-11: cada nave muestra primero los PROGRAMADOS y abajo, separados y en otro color, los NO PROGRAMADOS
      const SEP_NP = '__SEP_NO_PROG__';
      const textoHist = (l) => l.map(m => { const mec = [m.mec1, m.mec2, m.mec3, m.mec4].filter(x => String(x || '').trim()).join(', '); return `${formatDateForDisplay(m.fecha)}${m.numeroFolio ? ' · Folio ' + m.numeroFolio : ''}${m.numeroOT ? ' · OT ' + m.numeroOT : ''} · ${m.causaDetallada || m.causa || ''}${mec ? ' (' + mec + ')' : ''}${m.reparacionTerminada ? ' · TERMINADA' : ''}`; }).join('\n');
      // 2026-12-18: hojas por NAVE REAL (donde está o donde se reparó) + "POR INGRESAR"; no la nave planificada
      // 2026-12-21: ingreso / salida / días en el taller (si entró varias veces: primera entrada, última salida y días sumados)
      const celdasEstadia = (e) => (!e.n ? ['-', '-', '-'] : [fechaExcel(e.ingreso) || '-', e.abierta ? 'EN TALLER' : (fechaExcel(e.salida) || '-'), e.n > 1 ? `${e.total} (${e.n} entradas)` : e.total]);
      const fueraIds = new Set(fueraRango.map(i => i.id));
      const naveR = (it) => naveRealItemPrograma(it, prog, T);
      [...NAVES, 'POR INGRESAR'].forEach(nave => {
        const items = todos.filter(it => !fueraIds.has(it.id) && naveR(it) === nave);
        const noP = noProg.filter(n => String(n.nave || '').toUpperCase() === nave);
        if (!items.length && !noP.length) return;
        hay = true;
        const filas = items.map(item => [
          det(item.afi, 'tipo'), `AFI ${item.afi}`, `${det(item.afi, 'marca')} ${det(item.afi, 'modelo')}`, ubicacionActualAfi(item.afi),
          item.condicion || 'Arriendo', fechaExcel(normalizarFecha(item.fecha_inicio)) || '-', fechaExcel(normalizarFecha(item.fecha_fin)) || '-',
          item.realizado ? 'REPARADO (ON)' : 'PENDIENTE (OFF)',
          avanceItem(item) ? (item.realizado ? 1 : avanceItem(item).pct / 100) : (item.realizado ? 1 : '-'), enlaceItem(item),
          reportesDeItem(item).length || '-', textoReportesExcel(item) || '-',
          ...celdasEstadia(estadiaTaller(item.afi, prog, T)),
          ...dias.map(d => (esFechaEnRango(d.fechaStr, item.fecha_inicio, item.fecha_fin) ? '●' : ''))
        ]);
        const nProg = filas.length;
        if (noP.length) {
          filas.push([SEP_NP, `NO PROGRAMADOS · ${noP.length} equipo(s) que entraron a la ${nave} sin estar en el programa`, ...Array(13 + dias.length).fill('')]);
          noP.forEach(n => {
            const ing = String(n.ingreso || '').slice(0, 10), sal = String(n.salida || '').slice(0, 10) || hoyISO();
            filas.push([
              det(n.afi, 'tipo'), `AFI ${n.afi}`, `${det(n.afi, 'marca')} ${det(n.afi, 'modelo')}`, ubicacionActualAfi(n.afi),
              'NO PROGRAMADO', fechaExcel(ing) || '-', n.reparado ? (fechaExcel(sal) || '-') : '-',
              n.reparado ? 'REPARADO (NO PROG.)' : 'EN TALLER (NO PROG.)', n.reparado ? 1 : (Number(n.avance) || 0) / 100, n.pdf,
              n.reportes || '-', textoHist(n.hist || []) || '-',
              ...celdasEstadia(estadiaTaller(n.afi, prog, T, true)),
              ...dias.map(d => (ing && d.fechaStr >= ing && d.fechaStr <= sal ? '○' : ''))
            ]);
          });
        }
        const ws = hojaTabla(wb, logo, {
          nombre: nave, titulo: `PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `${nave} · ${vigencia}`,
          columnas: [
            { t: 'TIPO EQUIPO', w: 18 }, { t: 'AFI', w: 10, bold: true }, { t: 'MARCA / MODELO', w: 22 }, { t: 'UBICACIÓN ACTUAL', w: 18 },
            { t: 'CONDICIÓN', w: 11 }, { t: 'INICIO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'FIN', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'ESTADO', w: 15, bold: true },
            { t: '% AVANCE', w: 9, fmt: '0%', bold: true }, { t: 'INTERVENCIONES', w: 13 },
            { t: 'N° REPORTES', w: 9 }, { t: 'REPORTES DEL HISTORIAL (fecha · folio · OT · trabajo)', w: 60, al: 'left' },
            { t: 'INGRESO TALLER', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'SALIDA TALLER', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'DÍAS EN TALLER', w: 11, bold: true }, ...colsDias
          ],
          filas, estiloFila: (f) => (f[0] === SEP_NP ? { fill: 'FF4C1D95', font: { bold: true, color: { argb: 'FFFFFFFF' } } }
            : f[4] === 'NO PROGRAMADO' ? { fill: 'FFF5F3FF', font: f[7] === 'REPARADO (NO PROG.)' ? { color: { argb: COLOR.verdeTxt } } : { color: { argb: 'FF5B21B6' } } }
            : estiloEstado(f[7] === 'REPARADO (ON)'))
        });
        // separador de NO PROGRAMADOS: una sola celda a lo ancho
        if (noP.length) { const rS = 7 + nProg; ws.getCell(rS, 1).value = `NO PROGRAMADOS · ${noP.length} equipo(s) que entraron a la ${nave} sin estar en el programa`; ws.mergeCells(rS, 1, rS, 15); ws.getCell(rS, 1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 }; ws.getRow(rS).height = 20; }
        filas.forEach((f, i) => { const c = ws.getCell(7 + i, 10); if (c.value && c.value.hyperlink) c.font = { size: 9, color: { argb: 'FF1D4ED8' }, underline: true, bold: true };
          const r = ws.getCell(7 + i, 12); r.alignment = { wrapText: true, vertical: 'middle', horizontal: 'left' };
          const n = String(f[11] || '').split('\n').length; if (n > 1) ws.getRow(7 + i).height = Math.min(15 * n + 4, 160); });
        pintarGantt(ws, filas.length, 16, v => (v === '●' ? 'prog' : v === '○' ? 'noprog' : ''));
      });
      // 2026-12-21: hoja INDICADORES (programados, no programados, días en taller, más demorado, reingresos, promedio por nave)
      const ind = indicadoresReparacion(prog, T);
      if (ind && (ind.P.length || ind.N.length)) {
        const fila = (afi, tipoP, e, estado) => [`AFI ${afi}`, det(afi, 'tipo'), tipoP, estado, e.n ? (fechaExcel(e.ingreso) || '-') : '-', e.n ? (e.abierta ? 'EN TALLER' : (fechaExcel(e.salida) || '-')) : '-', e.n || 0, e.n ? e.total : '-',
          e.entradas.map(x => `${formatDateForDisplay(x.ing)} → ${x.sal ? formatDateForDisplay(x.sal) : 'hoy'} · ${x.dias} d · ${x.nave}`).join('\n') || '-'];
        const kp = [
          ['CUMPLIMIENTO PROGRAMA', `${ind.prog.pct}% (${ind.prog.reparados} de ${ind.prog.total})`], ['PROGRAMADOS EN TALLER / POR INGRESAR', `${ind.prog.enTaller} / ${ind.prog.porIngresar}`],
          ['NO PROGRAMADOS (reparados / en taller)', `${ind.noProg.total} (${ind.noProg.reparados} / ${ind.noProg.enTaller})`], ['PASARON POR EL TALLER', ind.general.pasaron],
          ['DÍAS PROMEDIO EN TALLER (general · prog. · no prog.)', `${ind.general.promDias ?? '-'} · ${ind.prog.promDias ?? '-'} · ${ind.noProg.promDias ?? '-'}`],
          ['MÁS DEMORADO', ind.general.mayor ? `AFI ${ind.general.mayor.afi} · ${ind.general.mayor.dias} días${ind.general.mayor.abierta ? ' (sigue adentro)' : ''}` : '-'],
          ['REINGRESOS', ind.general.reingresos.map(x => `AFI ${x.afi} (${x.n})`).join(', ') || 'ninguno'],
          ['PROMEDIO DE DÍAS POR NAVE', ind.porNave.map(n => `${n.nave}: ${n.prom} d (${n.n})`).join(' · ') || '-']
        ];
        const filasInd = [...kp.map(([a, b]) => [a, String(b), '', '', '', '', '', '', '']), ['__SEP__', 'DETALLE POR EQUIPO', '', '', '', '', '', '', ''],
          ...ind.P.map(x => fila(x.afi, 'PROGRAMADO', x.e, x.item.realizado ? 'REPARADO' : x.e.abierta ? 'EN TALLER' : x.e.n ? 'SALIÓ' : 'POR INGRESAR')),
          ...ind.N.map(x => fila(x.afi, 'NO PROGRAMADO', x.e, x.e.abierta ? 'EN TALLER' : 'REPARADO'))];
        const wsI = hojaTabla(wb, logo, {
          nombre: 'Indicadores', titulo: `PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Indicadores y días en el taller · ${vigencia}`,
          columnas: [{ t: 'AFI / INDICADOR', w: 34, bold: true, al: 'left' }, { t: 'TIPO / VALOR', w: 30, al: 'left' }, { t: 'PROGRAMA', w: 15 }, { t: 'ESTADO', w: 13 }, { t: 'INGRESO', w: 12, fmt: 'dd-mm-yyyy' },
            { t: 'SALIDA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'ENTRADAS', w: 9 }, { t: 'DÍAS TOTAL', w: 10, bold: true }, { t: 'DETALLE (ingreso → salida · días · nave)', w: 55, al: 'left' }],
          filas: filasInd,
          estiloFila: (f) => (f[0] === '__SEP__' ? { fill: 'FF1E293B', font: { bold: true, color: { argb: 'FFFFFFFF' } } }
            : f[2] === 'NO PROGRAMADO' ? { fill: 'FFF5F3FF', font: { color: { argb: 'FF5B21B6' } } } : f[2] === 'PROGRAMADO' ? {} : { fill: 'FFECFDF5', font: { bold: true } })
        });
        const rSep = 7 + kp.length; wsI.getCell(rSep, 1).value = 'DETALLE POR EQUIPO'; wsI.mergeCells(rSep, 1, rSep, 9);
        kp.forEach((_, k) => wsI.mergeCells(7 + k, 2, 7 + k, 9));
        filasInd.forEach((f, k) => { const c = wsI.getCell(7 + k, 9); c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'left' }; const n = String(f[8] || '').split('\n').length; if (n > 1) wsI.getRow(7 + k).height = Math.min(15 * n + 4, 120); });
      }
      if (fueraRango.length) {
        hay = true;
        hojaTabla(wb, logo, {
          nombre: 'Fuera de rango', titulo: `PROGRAMA DE REPARACIÓN · ${nombre}`, subtitulo: `Equipos fuera de la vigencia · ${vigencia}`, apaisado: false,
          columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'TIPO EQUIPO', w: 18 }, { t: 'UBICACIÓN ACTUAL', w: 18 }, { t: 'NAVE', w: 10 }, { t: 'INICIO', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'FIN', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'OBSERVACIÓN', w: 30 }],
          filas: fueraRango.map(item => [`AFI ${item.afi}`, det(item.afi, 'tipo'), ubicacionActualAfi(item.afi), naveRealItemPrograma(item, prog, T), fechaExcel(normalizarFecha(item.fecha_inicio)) || '-', fechaExcel(normalizarFecha(item.fecha_fin)) || '-', 'Fuera de vigencia del programa'])
        });
      }
      if (!hay) return alert("El programa no tiene equipos asignados.");
      // 2026-11-23: hoja "Interferencias" (razones diarias de atraso), si el programa tiene registradas
      await hojaInterferencias(wb, logo, { prog, nombre, vigencia });
    }
    await descargarLibro(wb, `Programa_${nombre}.xlsx`);
  } catch (err) {
    alert("Error al exportar el programa: " + errMsg(err));
  } finally { exportandoPrograma.value = false; }
};

// =====================================================================
// ENLACE PROGRAMAS ↔ HISTORIAL DE MANTENCIONES
// Una mantención del Historial con "Programa" = nombre del programa y el mismo AFI
// realiza un ítem de ese programa. Si el equipo aparece varias veces en el programa,
// las mantenciones se asignan en orden de fecha: la 1ª a la fecha programada más baja,
// la 2ª a la siguiente, etc.
// =====================================================================
const upP = (v) => String(v || '').trim().toUpperCase();
export const nombreDePrograma = (p) => upP(p?.nombre_programa || p?.mes);
const mismoEquipo = (a, b) => upP(limpiarAfi(a)) === upP(limpiarAfi(b));
const fechaItem = (i) => normalizarFecha(i.fecha_programada || i.fecha_inicio) || '9999-12-31';

/** ¿El programa con ese nombre es de REPARACIÓN? (formulario del Historial) */
export const programaEsReparacion = (nombre) => {
  const p = dbProgramasCalendarios.value.find(x => nombreDePrograma(x) === upP(nombre));
  return Boolean(p) && !esProgramaMantencion(p);
};
/** REPARACIÓN: todos los reportes del Historial de ese equipo en ese programa (más antiguo primero). */
export const reportesDeItem = (item) => {
  const prog = obtenerProgObj(item.programa_id);
  if (!prog || esProgramaMantencion(prog)) return [];
  const nombre = nombreDePrograma(prog);
  return dbIntervenciones.value
    .filter(m => upP(m.programaCorrespondiente) === nombre && mismoEquipo(m.afi, item.afi))
    .sort((a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha))) || (a.id - b.id));
};
/** REPARACIÓN: "N reportes · último dd-mm-aaaa" (vacío si no tiene). */
export const textoReportesItem = (item) => {
  const r = reportesDeItem(item);
  if (!r.length) return '';
  return `${r.length} reporte${r.length === 1 ? '' : 's'} · último ${formatDateForDisplay(normalizarFecha(r[r.length - 1].fecha))}`;
};
/** REPARACIÓN: cierra (o reabre, solo Admin) las OT del equipo en este programa:
 *  las enlazadas a su reparación del Taller y las nombradas en sus reportes del Historial (mismo AFI). */
export const cerrarOTsDeItem = async (item, cerrar = true) => {
  try {
    const O = await import('../ot/ot.service.js');
    if (!O.dbOT.value.length) await O.cargarOT();
    let repIds = [];
    try { repIds = (await sb(supabaseClient.from(TABLAS.TALLER).select('id').eq('programa_item_id', item.id))).map(r => String(r.id)); } catch (e) { repIds = []; }
    const folios = new Set(reportesDeItem(item).filter(m => !/F/i.test(String(m.numeroOT || '').replace(/\d.*$/, ''))).map(m => (String(m.numeroOT || '').match(/\d+/) || [])[0]).filter(Boolean).map(Number));
    const ids = O.dbOT.value.filter(o => (o.reparacion_id != null && repIds.includes(String(o.reparacion_id)))
      || (folios.has(Number(o.folio)) && mismoEquipo(o.afi, item.afi))).map(o => o.id);
    return await O.cerrarOTs(ids, cerrar);
  } catch (err) { console.warn('[Programas] No se pudieron actualizar las OT:', errMsg(err)); return 0; }
};

/** REPARACIÓN (2026-11-26): detalle de cada reporte del Historial (intervención mecánica) unido a este equipo del programa. */
export const detalleReportesItem = (item) => reportesDeItem(item).map(m => ({
  id: m.id, fecha: normalizarFecha(m.fecha), folio: m.numeroFolio || '', ot: m.numeroOT || '',
  causa: m.causaDetallada || m.causa || '', descripcion: m.descripcion || '',
  mecanicos: [m.mec1, m.mec2, m.mec3, m.mec4].filter(x => String(x || '').trim()).join(', '),
  horas: m.horaTotal || '', link: m.linkDrive || '', terminado: !!m.reparacionTerminada
}));
/** Texto de los reportes para el Excel (uno por línea). */
export const textoReportesExcel = (item) => detalleReportesItem(item).map(r =>
  `${formatDateForDisplay(r.fecha)}${r.folio ? ' · Folio ' + r.folio : ''}${r.ot ? ' · OT ' + r.ot : ''} · ${r.causa}${r.mecanicos ? ' (' + r.mecanicos + ')' : ''}${r.terminado ? ' · TERMINADA' : ''}`).join('\n');

/** REPARACIÓN: hay reportes pero el equipo aún no está reparado. */
export const itemEnProceso = (item) => !item.realizado && reportesDeItem(item).length > 0;

/** Mapa itemId → mantención del Historial enlazada, para un programa. */
export const enlacesDePrograma = (programaId) => {
  const prog = obtenerProgObj(programaId);
  const mapa = new Map();
  if (!prog) return mapa;
  const nombre = nombreDePrograma(prog);
  const esMantProg = esProgramaMantencion(prog);
  // En programas de MANTENCIÓN solo cuentan registros que sean mantención (la causa dice MANTENCION)
  const mants = dbIntervenciones.value.filter(m => upP(m.programaCorrespondiente) === nombre && (!esMantProg || claseMantencion(m)));
  if (!mants.length) return mapa;
  const items = obtenerItemsPrograma(programaId);
  const afis = [...new Set(items.map(i => upP(limpiarAfi(i.afi))))];
  const porFecha = (a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha))) || (a.id - b.id);
  const enlazar = (its, ms) => {
    its.sort((a, b) => fechaItem(a).localeCompare(fechaItem(b)) || (a.id - b.id));
    ms.sort(porFecha);
    its.forEach((it, k) => { if (ms[k]) mapa.set(it.id, ms[k]); });
  };
  afis.forEach(afi => {
    const its = items.filter(i => mismoEquipo(i.afi, afi));
    const ms = mants.filter(m => mismoEquipo(m.afi, afi));
    if (!esMantProg) return enlazar(its, ms);
    // INTERMEDIA del programa ↔ "MANTENCION INTERMEDIA" del Historial · 250/500/1000 ↔ mantención completa
    enlazar(its.filter(esItemIntermedia), ms.filter(m => claseMantencion(m) === 'INTERMEDIA'));
    enlazar(its.filter(i => !esItemIntermedia(i)), ms.filter(m => claseMantencion(m) === 'COMPLETA'));
  });
  return mapa;
};
/** Mantención del Historial enlazada a un ítem (o undefined). */
export const mantencionDeItem = (item) => enlacesDePrograma(item.programa_id).get(item.id);

/** Programas que tienen al AFI asignado, con sus fechas aún pendientes (para el formulario de mantención). */
export const programasDelAfi = (afi) => {
  if (!afi) return [];
  return dbProgramasCalendarios.value.map(p => {
    const its = obtenerItemsPrograma(p.id).filter(i => mismoEquipo(i.afi, afi));
    if (!its.length) return null;
    // REPARACIÓN: un reporte no cierra el equipo → sigue pendiente / en proceso hasta quedar REPARADO
    if (!esProgramaMantencion(p)) {
      const abiertos = its.filter(i => !i.realizado);
      const enProceso = abiertos.some(i => reportesDeItem(i).length);
      return { prog: p, nombre: p.nombre_programa || p.mes, pendientes: abiertos.map(i => fechaItem(i)), etiqueta: abiertos.length ? (enProceso ? 'en proceso' : 'pendiente ' + formatDateForDisplay(fechaItem(abiertos[0]))) : 'reparado' };
    }
    const enl = enlacesDePrograma(p.id);
    const pendientes = its.filter(i => !enl.has(i.id) && !i.realizado).map(i => fechaItem(i));
    return { prog: p, nombre: p.nombre_programa || p.mes, pendientes, etiqueta: pendientes.length ? 'pendiente ' + formatDateForDisplay(pendientes[0]) : 'ya realizado' };
  }).filter(Boolean).sort((a, b) => (b.pendientes.length > 0) - (a.pendientes.length > 0) || String(a.pendientes[0] || '').localeCompare(String(b.pendientes[0] || '')));
};

/**
 * Marca como REALIZADOS los ítems enlazados (fecha realizada y horómetro de la mantención).
 * En programas de MANTENCIÓN descuenta el KIT de bodega igual que el switch (si el descuento está activo y hay kit).
 * @param nombrePrograma  si se indica, solo ese programa; si no, el programa con id `programaId`.
 * @returns texto con avisos (vacío si todo bien)
 */
export const sincronizarProgramaConHistorial = async ({ nombrePrograma = '', programaId = null, afi = '' } = {}) => {
  const progs = programaId ? [obtenerProgObj(programaId)].filter(Boolean)
    : dbProgramasCalendarios.value.filter(p => nombreDePrograma(p) === upP(nombrePrograma));
  let marcados = 0, agregados = 0, enProceso; const avisos = [], faltaEn = [];
  for (const prog of progs) {
    const esMant = esProgramaMantencion(prog);
    // REPARACIÓN (2026-11-12): un equipo puede tener MUCHOS reportes. Una sola fila por equipo en el programa;
    // los reportes se suman y el equipo queda EN PROCESO. Solo se marca REPARADO si un reporte tiene
    // "Reparación terminada" (también se cierra con el switch del programa o "Sacar → reparado" en la nave).
    if (!esMant) {
      enProceso = enProceso || 0;
      // 2026-12-18: en los programas de REPARACIÓN la web YA NO AGREGA EQUIPOS SOLA (metía no programados como
      // programados y bajaba el %). Un equipo entra al programa solo si alguien lo agrega a mano; los que tienen
      // reportes de este programa sin estar programados quedan como NO PROGRAMADOS y solo se avisa.
      const sinItem = [...new Set(dbIntervenciones.value
        .filter(m => upP(m.programaCorrespondiente) === nombreDePrograma(prog) && (!afi || mismoEquipo(m.afi, afi)))
        .map(m => upP(limpiarAfi(m.afi))).filter(Boolean))]
        .filter(k => !obtenerItemsPrograma(prog.id).some(i => mismoEquipo(i.afi, k)));
      if (sinItem.length) avisos.push(`AFI ${sinItem.join(', ')}: tiene(n) reportes del programa "${nombreDePrograma(prog)}" pero NO está(n) programado(s): queda(n) como NO PROGRAMADO(S). Si corresponde, agrégalo(s) a mano al programa.`);
      for (const item of obtenerItemsPrograma(prog.id)) {
        if (afi && !mismoEquipo(item.afi, afi)) continue;
        const reps = reportesDeItem(item);
        if (!reps.length) continue;
        const fin = [...reps].reverse().find(r => r.reparacionTerminada);
        const ultima = normalizarFecha(reps[reps.length - 1].fecha);
        try {
          if (fin && !item.realizado) {
            const f = normalizarFecha(fin.fecha) || null;
            await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ realizado: true, fecha_fin: f }).eq('id', item.id));
            item.realizado = true; item.fecha_fin = f; marcados++;
            await cerrarOTsDeItem(item, true);
          } else if (!item.realizado) {
            enProceso++;
            // la barra del Gantt se alarga hasta el último reporte
            if (ultima && ultima > (normalizarFecha(item.fecha_fin) || '')) {
              await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ fecha_fin: ultima }).eq('id', item.id));
              item.fecha_fin = ultima;
            }
          }
        } catch (err) { avisos.push(`AFI ${item.afi}: ${errMsg(err)}`); }
      }
      continue;
    }
    if (afi && !obtenerItemsPrograma(prog.id).some(i => mismoEquipo(i.afi, afi))) faltaEn.push(nombreDePrograma(prog));
    const enl = enlacesDePrograma(prog.id);
    for (const item of obtenerItemsPrograma(prog.id)) {
      const m = enl.get(item.id);
      if (!m || (afi && !mismoEquipo(item.afi, afi))) continue;
      const fechaReal = normalizarFecha(m.fecha);
      const horo = parseNum(m.horometro) || null;
      const yaEstaba = item.realizado;
      if (yaEstaba && normalizarFecha(item.fecha_fin) === fechaReal && (!horo || parseNum(item.horometro) === horo)) continue;
      const base = { realizado: true, fecha_fin: fechaReal || null };
      try {
        try { await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ ...base, horometro: horo }).eq('id', item.id)); item.horometro = horo; }
        catch (err) { if (!/horometro/i.test(errMsg(err))) throw err; await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update(base).eq('id', item.id)); }
        item.realizado = true; item.fecha_fin = base.fecha_fin;
        marcados++;
      } catch (err) { avisos.push(`AFI ${item.afi} (${formatDateForDisplay(item.fecha_programada)}): ${errMsg(err)}`); continue; }
      if (!yaEstaba && esMant && descuentaBodega(prog.id) && !esItemIntermedia(item) && !kitConsumidoItem(item)) {
        try {
          const kit = await consumirKitParaItem(item);
          if (!kit) avisos.push(`AFI ${item.afi}: realizado sin descontar KIT (no había en bodega).`);
        } catch (err) { avisos.push(`AFI ${item.afi}: no se pudo descontar el KIT (${errMsg(err)}).`); }
      }
    }
  }
  return { marcados, agregados, avisos, faltaEn, enProceso };
};

// ---------- 2026-12-28: MANTENCIÓN → al quitar el programa de un reporte (o borrarlo), el ítem vuelve a PENDIENTE ----------
/** Foto ANTES de guardar / borrar: ítems REALIZADOS del programa de mantención de ese registro que tienen un reporte enlazado. */
export const itemsEnlazadosDeRegistro = (reg) => {
  if (!reg || !upP(reg.programaCorrespondiente)) return [];
  return dbProgramasCalendarios.value
    .filter(p => esProgramaMantencion(p) && nombreDePrograma(p) === upP(reg.programaCorrespondiente))
    .flatMap(p => { const enl = enlacesDePrograma(p.id); return obtenerItemsPrograma(p.id).filter(i => i.realizado && mismoEquipo(i.afi, reg.afi) && enl.has(i.id)); });
};
/** DESPUÉS (con el Historial ya actualizado): los que quedaron sin ningún reporte enlazado se pasan a PENDIENTE, previa confirmación.
 *  Los marcados a mano (que nunca tuvieron reporte) no se tocan. Devuelve el texto para el aviso final. */
export const liberarItemsSinReporte = async (antes) => {
  const sueltos = (antes || []).filter(i => i.realizado && !mantencionDeItem(i));
  let aviso = '';
  for (const item of sueltos) {
    const prog = obtenerProgObj(item.programa_id), nombre = prog?.nombre_programa || prog?.mes || '';
    if (!confirm(`El AFI ${item.afi} está REALIZADO en el programa de mantención "${nombre}" (programado ${formatDateForDisplay(fechaItem(item))}), pero ya no tiene ningún reporte enlazado.\n\n¿Volver a dejarlo PENDIENTE?\nSe borran la fecha realizada y el horómetro del programa${kitConsumidoItem(item) ? ' y se devuelve el KIT a bodega' : ''}.\n\nAceptar = PENDIENTE · Cancelar = sigue REALIZADO`)) {
      aviso += `\n(Programa "${nombre}": AFI ${item.afi} sigue REALIZADO, sin reporte enlazado.)`;
      continue;
    }
    const base = { realizado: false, fecha_fin: null };
    try {
      try { await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ ...base, horometro: null }).eq('id', item.id)); }
      catch (err) { if (!/horometro/i.test(errMsg(err))) throw err; await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update(base).eq('id', item.id)); }
      Object.assign(item, base, { horometro: null });
      aviso += `\n✔ Programa "${nombre}": AFI ${item.afi} volvió a PENDIENTE.`;
    } catch (err) { aviso += `\n(Atención: no se pudo dejar PENDIENTE el AFI ${item.afi} en "${nombre}": ${errMsg(err)})`; continue; }
    try { await devolverKitDeItem(item); }
    catch (err) { aviso += `\n(Atención: no se pudo devolver el KIT a bodega: ${errMsg(err)})`; }
    // Equipo varias veces en el programa: los reportes que quedan se corren de fecha → se actualizan sus filas
    const r = await sincronizarProgramaConHistorial({ programaId: item.programa_id, afi: item.afi });
    if (r.avisos.length) aviso += '\n' + r.avisos.join('\n');
  }
  return aviso;
};

// ---------- REPARACIÓN: unir filas repetidas del mismo equipo ----------
// Antes, cada reporte del Historial creaba otra fila del mismo equipo. Esto deja UNA por equipo:
// fecha inicio = la más antigua · fecha fin = la más reciente · estado = el de la fila más reciente ·
// la reparación del Taller (naves) que apuntaba a una fila borrada pasa a la que queda.
export const duplicadosReparacion = (programaId) => {
  const prog = obtenerProgObj(programaId);
  if (!prog || esProgramaMantencion(prog)) return [];
  const g = new Map();
  obtenerItemsPrograma(programaId).forEach(i => { const k = upP(limpiarAfi(i.afi)); (g.get(k) || g.set(k, []).get(k)).push(i); });
  return [...g.values()].filter(x => x.length > 1);
};
export const unirDuplicadosReparacion = async (programaId) => {
  if (!soloAdmin()) return;
  const grupos = duplicadosReparacion(programaId);
  if (!grupos.length) return alert('No hay equipos repetidos en este programa.');
  const filas = grupos.reduce((n, g) => n + g.length - 1, 0);
  if (!confirm(`Hay ${grupos.length} equipo(s) repetidos (${filas} fila(s) de más).\n¿Dejar UNA fila por equipo?\n\n· Fecha inicio = la más antigua, fecha fin = la más reciente\n· Estado REPARADO/PENDIENTE = el de la fila más reciente (revísalo después)\n· Los reportes del Historial no se tocan`)) return;
  const avisos = [];
  for (const g of grupos) {
    const ids = g.map(i => i.id);
    let deTaller = [];
    try { deTaller = await sb(supabaseClient.from(TABLAS.TALLER).select('id, programa_item_id').in('programa_item_id', ids)); } catch (e) { deTaller = []; }
    const conTaller = g.find(i => deTaller.some(t => String(t.programa_item_id) === String(i.id)));
    const ordFin = [...g].sort((a, b) => fechaFinItem(a).localeCompare(fechaFinItem(b)) || (a.id - b.id));
    const queda = conTaller || [...g].sort((a, b) => a.id - b.id)[0];
    const ini = [...g].map(i => normalizarFecha(i.fecha_inicio || i.fecha_programada)).filter(Boolean).sort()[0] || null;
    const fin = ordFin.map(i => normalizarFecha(i.fecha_fin || i.fecha_inicio)).filter(Boolean).sort().slice(-1)[0] || ini;
    const realizado = Boolean(ordFin[ordFin.length - 1].realizado);
    try {
      await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).update({ fecha_inicio: ini, fecha_programada: ini, fecha_fin: fin, realizado }).eq('id', queda.id));
      const otros = ids.filter(id => id !== queda.id);
      if (deTaller.length) { try { await sb(supabaseClient.from(TABLAS.TALLER).update({ programa_item_id: queda.id }).in('programa_item_id', otros)); } catch (e) { /* sin taller */ } }
      await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).delete().in('id', otros));
    } catch (err) { avisos.push(`AFI ${queda.afi}: ${errMsg(err)}`); }
  }
  await cargarDatosDesdeSupabase(['programas']);
  alert(`Listo: ${grupos.length} equipo(s) quedaron en una sola fila.` + (avisos.length ? '\n\nAvisos:\n' + avisos.join('\n') : ''));
};
const fechaFinItem = (i) => normalizarFecha(i.fecha_fin || i.fecha_inicio || i.fecha_programada) || '';

/** Programa de REPARACIÓN: crea los ítems que faltan para los registros del Historial que lo nombran. */
/** (2026-12-18: YA NO SE USA — los programas de reparación no se llenan solos. Se deja por historia.) */
const agregarFaltantesReparacion = async (prog, afi = '') => {
  const nombre = nombreDePrograma(prog);
  const regs = dbIntervenciones.value.filter(m => upP(m.programaCorrespondiente) === nombre && (!afi || mismoEquipo(m.afi, afi)));
  const porAfi = new Map();
  regs.forEach(m => { const k = upP(limpiarAfi(m.afi)); if (k) (porAfi.get(k) || porAfi.set(k, []).get(k)).push(m); });
  let n = 0;
  // 2026-12-14: los NO PROGRAMADOS (entraron al taller sin estar en el programa) se dejan en el programa vigente
  // SOLO como "No programados": NO se agregan como equipo programado.
  let T = null;
  try { T = await import('../taller/taller.service.js'); if (!T.dbReparaciones.value.length) await T.cargarReparaciones(); } catch (_) { T = null; }
  const esNoProgramado = (k, ms) => Boolean(T) && T.dbReparaciones.value.some(r => mismoEquipo(r.afi, k) && r.programa_id == null && r.programa_item_id == null
    && ms.some(m => { const fm = normalizarFecha(m.fecha) || '', ing = String(r.fecha_ingreso || '').slice(0, 10), sal = String(r.fecha_salida || '').slice(0, 10);
      return (!ing || fm >= ing) && (!sal || fm <= sal); }));
  for (const [k, ms] of porAfi) {
    // Una sola fila por equipo: si ya está en el programa no se agrega nada (los reportes se suman a esa fila)
    if (obtenerItemsPrograma(prog.id).some(i => mismoEquipo(i.afi, k))) continue;
    if (esNoProgramado(k, ms)) continue;   // no programado del taller: queda en "No programados", no como programado
    const ord = ms.sort((a, b) => String(normalizarFecha(a.fecha)).localeCompare(String(normalizarFecha(b.fecha))) || (a.id - b.id));
    for (const m of ord.slice(0, 1)) {
      const fecha = normalizarFecha(m.fecha) || null;
      const ult = normalizarFecha(ord[ord.length - 1].fecha) || fecha;
      // 2026-11-26: si el equipo está hoy en una nave del Taller, queda en esa nave del programa
      let nave = null;
      try { const T = await import('../taller/taller.service.js'); const r = T.repActivaAfi(m.afi); if (r && /^NAVE/i.test(String(r.nave || ''))) nave = String(r.nave).toUpperCase(); } catch (_) { /* sin taller */ }
      const payload = { programa_id: prog.id, afi: limpiarAfi(m.afi), tipo: 'Reparación', nave, condicion: 'Arriendo',
        fecha_programada: fecha, fecha_inicio: fecha, fecha_fin: ult, realizado: false };
      const data = await sb(supabaseClient.from(TABLA_PROGRAMAS_ITEMS).insert([payload]).select());
      if (data && data[0]) dbProgramasItems.value.push(data[0]);
      n++;
    }
  }
  return n;
};

/** Botón del programa: sincroniza todo el programa con el Historial. */
export const sincronizandoPrograma = ref(false);
export const sincronizarProgramaSeleccionado = async (prog) => {
  if (!soloEditor() || !prog || !prog.id) return;
  sincronizandoPrograma.value = true;
  try {
    const { marcados, agregados, avisos, enProceso } = await sincronizarProgramaConHistorial({ programaId: prog.id });
    const rep = enProceso !== undefined;
    alert(`${agregados ? agregados + ' equipo(s) agregados al programa desde el Historial.\n' : ''}${marcados ? marcados + ` equipo(s) marcados como ${rep ? 'REPARADOS (reporte con "Reparación terminada")' : 'REALIZADOS según el Historial'}.\n` : ''}${rep && enProceso ? enProceso + ' equipo(s) EN PROCESO (tienen reportes, sin "Reparación terminada").' : ''}${!marcados && !agregados && !(rep && enProceso) ? 'Todo estaba al día con el Historial.' : ''}` + (avisos.length ? '\n\nAvisos:\n' + avisos.join('\n') : ''));
  } finally {
    sincronizandoPrograma.value = false;
  }
};
