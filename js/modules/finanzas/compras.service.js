// =====================================================================
// FINANZAS · COMPRAS DE ACTIVOS (2026-11-30) · planilla "Compras AFR 2026 v2.xls"
// Solo Finanzas y Admin general (menu.js soloMiembros + RLS frc_finanzas_ve · sql/finanzas_compras.sql).
// NO aparece en el perfil del equipo: el cruce con los equipos vive solo aquí.
// Cruce automático (en la página, siempre con los datos al día):
//   · "AFI 734" → AFI 734
//   · patente: los 6 primeros caracteres sin . - ni espacios ("SZPJ.84-8" = SZPJ84 = vehículo SZPJ-84)
//   · serie = N° de chasis o N° de motor del equipo (cargados desde SIGEMA), exacto o contenido (≥ 8 caracteres)
//   · también se buscan series escritas en la descripción ("Serie: FGWPEP33…")
// Si calza con más de un equipo queda "Revisar". Finanzas puede enlazar a mano (afi_manual; "-" = no es equipo).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbEquipos, soloEditor, esAdminGeneral } from '../../core/store.js';
import { esVehiculo, esEquipoOtros } from '../inventario/inventario.mapper.js';
import { nuevoLibro, hojaTabla, descargarLibro, fechaExcel } from '../../core/excel.js';

const { ref, computed } = Vue;
const TABLA = 'bd_finanzas_compras';

export const compras = ref([]);
export const cargando = ref(false);
export const error = ref('');
export const vista = ref('compras');   // compras | equipos | resumen
export const filtro = ref({ texto: '', anio: '', forma: '', enlace: '' });
export const sel = ref(null);           // compra abierta (detalle)

export const cargar = async () => {
  cargando.value = true; error.value = '';
  try { compras.value = await sb(supabaseClient.from(TABLA).select('*').order('anio', { ascending: false }).order('fecha', { ascending: false }).order('orden')) || []; }
  catch (e) { error.value = /does not exist|schema cache|relation/i.test(errMsg(e)) ? 'Falta ejecutar sql/finanzas_compras.sql en Supabase.' : errMsg(e); }
  finally { cargando.value = false; }
};

// ---------- Cruce con los equipos ----------
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const PATENTE = /^([A-Z]{4}\d{2}|[A-Z]{2}\d{4})/;
const numAfi = (s) => { const m = String(s || '').match(/\d+/); return m ? String(Number(m[0])) : ''; };
const RUIDO = /\b(SERIE|SERIES|VIN|EQ|EQUIPO|CHASIS|CHASSIS|CHASS|MOTOR|PATENTE|PLACA|N°|NRO|ID)\b\s*:?/gi;

/** Tokens de una compra que pueden ser serie / chasis / patente. */
const tokensDe = (c) => {
  const out = new Set();
  const agregar = (txt) => String(txt || '').replace(RUIDO, ' ').split(/[\s\/,;()]+/).forEach(t => { const n = norm(t); if (n.length >= 5 && /\d/.test(n)) out.add(n); });
  agregar(c.serie);
  // series escritas en la descripción: "Serie: XXX", "CHASS:XXX", "VIN XXX" o códigos largos con letras y números
  const d = String(c.descripcion || '');
  (d.match(/(?:SERIE|CHAS+I?S?|VIN)\s*:?\s*[A-Z0-9][A-Z0-9.\-\/]{4,}/gi) || []).forEach(agregar);
  d.split(/[\s,;()]+/).forEach(t => t.split('/').forEach(p => { const n = norm(p); if (n.length >= 9 && /\d/.test(n) && /[A-Z]/.test(n)) out.add(n); }));
  return [...out];
};

/** Índice de equipos: chasis, motor, patente (vehículos) y número de AFI. */
const indice = computed(() => {
  const porSerie = new Map(), porPat = new Map(), porNum = new Map(), series = [];
  const add = (m, k, e) => { if (!k) return; const a = m.get(k) || []; if (!a.includes(e)) a.push(e); m.set(k, a); };
  dbEquipos.value.filter(e => !esEquipoOtros(e)).forEach(e => {
    [e.chasis, e.nMotor].forEach(s => { const n = norm(s); if (n.length >= 5 && /\d/.test(n)) { add(porSerie, n, e); series.push([n, e]); } });
    if (esVehiculo(e)) add(porPat, norm(e.afi).slice(0, 6), e);
    else add(porNum, numAfi(e.afi), e);
    if (e.afiSigema) add(porNum, numAfi(e.afiSigema), e);
  });
  return { porSerie, porPat, porNum, series };
});
const equipoPorAfi = (afi) => dbEquipos.value.find(e => norm(e.afi) === norm(afi));

/** { estado: 'auto' | 'manual' | 'ninguno' | 'revisar' | 'sin', eq, via, opciones } */
export const enlaceDe = (c) => {
  if (c.afi_manual) {
    if (c.afi_manual === '-') return { estado: 'ninguno', via: 'Marcado sin equipo' };
    const eq = equipoPorAfi(c.afi_manual);
    return { estado: 'manual', eq: eq || { afi: c.afi_manual, tipo: '(no está en el inventario)' }, via: 'Enlazado a mano' };
  }
  const I = indice.value, cand = new Map();
  const sumar = (lista, via) => (lista || []).forEach(e => { if (!cand.has(e)) cand.set(e, via); });
  const afi = String(c.serie || '').match(/AFI\s*(\d+)/i);
  if (afi) sumar(I.porNum.get(String(Number(afi[1]))), 'AFI');
  tokensDe(c).forEach(t => {
    if (PATENTE.test(t)) sumar(I.porPat.get(t.slice(0, 6)), 'Patente');
    sumar(I.porSerie.get(t), 'Serie');
    if (t.length >= 8) I.series.forEach(([s, e]) => { if (s.length >= 8 && s !== t && (s.includes(t) || t.includes(s))) sumar([e], 'Serie (parcial)'); });
  });
  if (cand.size === 1) { const [[eq, via]] = [...cand]; return { estado: 'auto', eq, via }; }
  if (cand.size > 1) return { estado: 'revisar', opciones: [...cand.keys()], via: `${cand.size} equipos posibles` };
  return { estado: 'sin', via: c.serie ? 'La serie no calza con ningún equipo' : 'Sin serie en la planilla' };
};

export const lista = computed(() => compras.value.map(c => ({ ...c, _e: enlaceDe(c) })));
export const anios = computed(() => [...new Set(compras.value.map(c => c.anio))].sort((a, b) => b - a));
export const formas = computed(() => [...new Set(compras.value.map(c => String(c.forma_pago || '').trim().toUpperCase()).filter(Boolean))].sort());
export const filtradas = computed(() => {
  const f = filtro.value, t = f.texto.trim().toLowerCase();
  return lista.value.filter(c => (!f.anio || String(c.anio) === String(f.anio))
    && (!f.forma || String(c.forma_pago || '').trim().toUpperCase() === f.forma)
    && (!f.enlace || (f.enlace === 'con' ? ['auto', 'manual'].includes(c._e.estado) : f.enlace === 'sin' ? ['sin', 'revisar'].includes(c._e.estado) : c._e.estado === f.enlace))
    && (!t || [c.serie, c.descripcion, c.proveedor, c.factura, c.empresa_leasing, c.detalle_pago, c._e.eq && c._e.eq.afi].join(' ').toLowerCase().includes(t)));
});
const suma = (L, k) => L.reduce((s, c) => s + (Number(c[k]) || 0), 0);
export const totales = computed(() => {
  const L = filtradas.value;
  return { n: L.length, neto: suma(L, 'valor_neto'), bruto: suma(L, 'valor_bruto'), conEquipo: L.filter(c => ['auto', 'manual'].includes(c._e.estado)).length, revisar: L.filter(c => c._e.estado === 'revisar').length };
});
/** Resumen por año (igual a la hoja "Resumen") y por forma de pago. */
export const porAnio = computed(() => anios.value.slice().sort().map(a => { const L = lista.value.filter(c => c.anio === a); return { anio: a, n: L.length, neto: suma(L, 'valor_neto'), bruto: suma(L, 'valor_bruto'), leasing: suma(L.filter(c => /LEASING/i.test(c.forma_pago)), 'valor_neto') }; }));
export const porForma = computed(() => { const m = {}; lista.value.forEach(c => { const k = String(c.forma_pago || 'SIN DATO').trim().toUpperCase(); const o = m[k] || (m[k] = { forma: k, n: 0, neto: 0 }); o.n++; o.neto += Number(c.valor_neto) || 0; }); return Object.values(m).sort((a, b) => b.neto - a.neto); });

/** Equipos con su(s) compra(s). */
export const porEquipo = computed(() => {
  const m = new Map();
  lista.value.forEach(c => { if (!c._e.eq) return; const k = norm(c._e.eq.afi); const o = m.get(k) || { eq: c._e.eq, compras: [] }; o.compras.push(c); m.set(k, o); });
  const t = filtro.value.texto.trim().toLowerCase();
  return [...m.values()].map(o => ({ ...o, neto: suma(o.compras, 'valor_neto'), bruto: suma(o.compras, 'valor_bruto'), fecha: o.compras.map(c => c.fecha).filter(Boolean).sort()[0] || '' }))
    .filter(o => !t || [o.eq.afi, o.eq.tipo, o.eq.marca, o.eq.modelo].join(' ').toLowerCase().includes(t))
    .sort((a, b) => String(a.eq.afi).localeCompare(String(b.eq.afi), 'es', { numeric: true }));
});
export const equiposSinCompra = computed(() => { const con = new Set(porEquipo.value.map(o => norm(o.eq.afi))); return dbEquipos.value.filter(e => !esEquipoOtros(e) && !con.has(norm(e.afi))).length; });

// ---------- Enlace manual ----------
export const opcionesAfi = computed(() => dbEquipos.value.filter(e => !esEquipoOtros(e)).map(e => e.afi).sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true })));
export const enlazar = async (c, afi) => {
  if (!soloEditor()) return;
  const v = String(afi ?? '').trim() || null;
  try {
    await sb(supabaseClient.from(TABLA).update({ afi_manual: v }).eq('id', c.id));
    compras.value = compras.value.map(x => (x.id === c.id ? { ...x, afi_manual: v } : x));
    if (sel.value && sel.value.id === c.id) sel.value = { ...sel.value, afi_manual: v };
  } catch (e) { alert('No se pudo enlazar: ' + errMsg(e)); }
};

// ---------- Formato ----------
export const pesos = (v) => (v === null || v === undefined || v === '' ? '' : '$' + Math.round(Number(v)).toLocaleString('es-CL'));
export const fechaCorta = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

// ---------- Excel (solo Admin general) ----------
export const exportar = async () => {
  if (!esAdminGeneral.value) return;
  try {
    const { wb, logo } = await nuevoLibro();
    hojaTabla(wb, logo, { nombre: 'Compras', titulo: 'Compras de activos', subtitulo: `${filtradas.value.length} compras · neto ${pesos(totales.value.neto)}`,
      columnas: [{ t: 'AÑO', w: 7 }, { t: 'FECHA', w: 11, fmt: 'dd-mm-yyyy' }, { t: 'SERIE / PATENTE', w: 20 }, { t: 'AFI', w: 10, bold: true }, { t: 'ENLACE', w: 12 }, { t: 'DESCRIPCIÓN', w: 42, al: 'left' }, { t: 'PROVEEDOR', w: 22 }, { t: 'CLASIFICACIÓN', w: 16 }, { t: 'FORMA DE PAGO', w: 16 }, { t: 'EMPRESA LEASING', w: 18 }, { t: 'COMPRADOR', w: 22 }, { t: 'VALOR NETO', w: 14, fmt: '"$"#,##0' }, { t: 'VALOR BRUTO', w: 14, fmt: '"$"#,##0' }, { t: 'FACTURA', w: 12 }, { t: 'PIE', w: 12, fmt: '"$"#,##0' }, { t: 'CUOTAS', w: 8 }, { t: '$ CUOTA', w: 12, fmt: '"$"#,##0' }, { t: 'DETALLE PAGO', w: 40, al: 'left' }, { t: 'NOTAS', w: 24, al: 'left' }],
      filas: filtradas.value.map(c => [c.anio, fechaExcel(c.fecha), c.serie, c._e.eq ? c._e.eq.afi : '', c._e.via, c.descripcion, c.proveedor, c.clasificacion, c.forma_pago, c.empresa_leasing, c.comprador, Number(c.valor_neto) || '', Number(c.valor_bruto) || '', c.factura, Number(c.pie) || '', c.cuotas, Number(c.valor_cuota) || '', c.detalle_pago, c.notas]),
      totales: ['', '', '', '', '', 'TOTAL', '', '', '', '', '', totales.value.neto, totales.value.bruto, '', '', '', '', '', ''] });
    hojaTabla(wb, logo, { nombre: 'Por equipo', titulo: 'Compras por equipo', subtitulo: `${porEquipo.value.length} equipos con compra`,
      columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'TIPO', w: 22 }, { t: 'MARCA / MODELO', w: 26 }, { t: 'COMPRAS', w: 9 }, { t: 'FECHA COMPRA', w: 12, fmt: 'dd-mm-yyyy' }, { t: 'FORMA DE PAGO', w: 18 }, { t: 'VALOR NETO', w: 14, fmt: '"$"#,##0' }, { t: 'VALOR BRUTO', w: 14, fmt: '"$"#,##0' }],
      filas: porEquipo.value.map(o => [o.eq.afi, o.eq.tipo, `${o.eq.marca || ''} ${o.eq.modelo || ''}`.trim(), o.compras.length, fechaExcel(o.fecha), [...new Set(o.compras.map(c => c.forma_pago).filter(Boolean))].join(' / '), o.neto, o.bruto]) });
    await descargarLibro(wb, 'Compras_activos_FRC.xlsx');
  } catch (e) { alert('No se pudo exportar: ' + errMsg(e)); }
};
