// =====================================================================
// COMPITE · VIDA ÚTIL DE LA FLOTA (2026-11-30)
// Todos los equipos menos camionetas (Inventario AFI + camiones/ramplas/camas bajas), con:
//   horómetro, año, valor de compra (Finanzas), costo de mantención (módulo Costos: 250/500/1000 por modelo),
//   límite de vida útil por tipo, vida restante (horas y años), mantenciones hasta el límite y su costo,
//   mantenciones por años restantes (equipos con mantención anual), depreciación y valor de venta estimado.
// Límites (decisión usuario 2026-11-30):
//   Generadores y torres: 15.000 h o 5 años · Compresores: 10.000 h o 5 años ·
//   Demás equipos (manipulador, minicargador, bomba hormigón, retro, excavadora…): 10.000 h o 7 años ·
//   Camiones / ramplas / camas bajas: sin límite por ahora.
// El valor de compra sale de Finanzas → Compras de activos: solo lo ven usuarios con acceso a Finanzas (RLS).
// =====================================================================
import { dbEquipos, dbFiltros, esAdminGeneral, nivelEnArea } from '../../core/store.js';
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { esVehiculo, esEquipoOtros } from '../inventario/inventario.mapper.js';
import { costoModelo, cargarConfigCostos, configCostos } from '../costos/costos.service.js';
import { claveModelo } from '../filtros/filtros.mapper.js';
import { irAFiltrosDelModelo } from '../filtros/filtros.service.js';
export { irAFiltrosDelModelo };
import * as F from '../finanzas/compras.service.js';

const { ref, computed } = Vue;

export const LIMITES = {
  GENERADOR: { h: 15000, anios: 5, label: 'Generador' },
  TORRE: { h: 15000, anios: 5, label: 'Torre de iluminación' },
  COMPRESOR: { h: 10000, anios: 5, label: 'Compresor' },
  OTROS: { h: 10000, anios: 7, label: 'Maquinaria / otros' },
  CAMION: { h: null, anios: null, label: 'Camión (sin límite)' }
};
// ---------- LÍMITES POR TIPO DE EQUIPO, EDITABLES (2026-12-10) · tabla bd_vida_limites (sql/vida_limites.sql) ----------
// Cada tipo de equipo del Inventario (TORRE DE ILUMINACION, COMPRESOR, MANIPULADOR…) puede tener sus propias horas y años;
// si no tiene, usa el de su categoría (LIMITES). Lo edita el Admin general o el Admin de Operaciones.
export const limitesTipo = ref({});   // { 'TORRE DE ILUMINACION': { horas, anios } }
export const faltaSqlLimites = ref(false);
export const claveTipo = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim() || 'SIN TIPO';
export const cargarLimites = async () => {
  try { const d = await sb(supabaseClient.from('bd_vida_limites').select('*')); limitesTipo.value = Object.fromEntries((d || []).map(r => [r.tipo, { horas: r.horas, anios: r.anios }])); faltaSqlLimites.value = false; }
  catch (err) { faltaSqlLimites.value = /bd_vida_limites|schema cache|does not exist/i.test(errMsg(err)); }
};
export const puedeEditarLimites = computed(() => esAdminGeneral.value || nivelEnArea('operaciones') === 'admin');
/** Límite que aplica a un equipo: el de su tipo (si se definió) o el de su categoría. */
export const limiteDe = (e) => {
  const cat = categoriaDe(e), base = LIMITES[cat], x = limitesTipo.value[claveTipo(e.tipo)];
  if (!x) return { ...base, propio: false };
  return { h: x.horas != null ? Number(x.horas) || null : base.h, anios: x.anios != null ? Number(x.anios) || null : base.anios, label: base.label, propio: true };
};
/** Tipos de equipo de la flota (para la ventana de límites). */
export const tiposFlota = computed(() => {
  const m = new Map();
  dbEquipos.value.filter(entra).forEach(e => { const k = claveTipo(e.tipo); if (!m.has(k)) m.set(k, { tipo: k, cat: categoriaDe(e), n: 0 }); m.get(k).n++; });
  return [...m.values()].sort((a, b) => a.cat.localeCompare(b.cat) || b.n - a.n || a.tipo.localeCompare(b.tipo))
    .map(t => { const base = LIMITES[t.cat], x = limitesTipo.value[t.tipo]; return { ...t, base, horas: x ? x.horas : base.h, anios: x ? x.anios : base.anios, propio: !!x }; });
});
export const formLimites = ref(null);
export const abrirLimites = async () => { await cargarLimites(); formLimites.value = tiposFlota.value.map(t => ({ ...t, horas: t.horas ?? '', anios: t.anios ?? '' })); };
export const guardandoLimites = ref(false);
export const guardarLimites = async () => {
  if (!puedeEditarLimites.value) return alert('Solo el Admin general o el Admin de Operaciones puede cambiar los límites.');
  const num = (v) => (v === '' || v == null ? null : Math.max(0, Math.round(Number(String(v).replace(/\./g, '').replace(',', '.')) || 0)) || null);
  const filas = formLimites.value.map(t => ({ tipo: t.tipo, horas: num(t.horas), anios: num(t.anios) }))
    .filter(f => { const b = LIMITES[formLimites.value.find(t => t.tipo === f.tipo).cat]; return f.horas !== b.h || f.anios !== b.anios || limitesTipo.value[f.tipo]; });
  guardandoLimites.value = true;
  try {
    if (filas.length) await sb(supabaseClient.from('bd_vida_limites').upsert(filas.map(f => ({ ...f, updated_at: new Date().toISOString() })), { onConflict: 'tipo' }));
    await cargarLimites(); formLimites.value = null;
  } catch (err) { alert(/bd_vida_limites|schema cache/i.test(errMsg(err)) ? 'Falta ejecutar sql/vida_limites.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(err)); }
  finally { guardandoLimites.value = false; }
};
/** Vuelve un tipo a su límite por defecto (el de la categoría). */
export const limiteDefecto = (t) => { t.horas = t.base.h ?? ''; t.anios = t.base.anios ?? ''; };

// ---------- TOTAL DE MANTENCIONES EN TODA LA VIDA ÚTIL (2026-12-10) ----------
// Por HORÓMETRO: de 0 al límite de horas, una mantención cada 250 h (250 → 250 · 500 → 500 · 750 → 250 · 1000 → 1000 …)
// Por AÑO: años de vida × 1 mantención al año (del tipo elegido en "Mantención anual", por defecto la de 1000).
// 2026-12-10 (v2): el modo se elige POR EQUIPO (columna "Cálculo por") · tabla bd_vida_modo (sql/vida_modo.sql). Por defecto: horómetro.
export const modosEquipo = ref({});   // { AFI: 'HORAS' | 'ANIOS' }
export const faltaSqlModo = ref(false);
export const cargarModos = async () => {
  try { const d = await sb(supabaseClient.from('bd_vida_modo').select('afi,modo')); modosEquipo.value = Object.fromEntries((d || []).map(r => [String(r.afi), r.modo])); faltaSqlModo.value = false; }
  catch (err) { faltaSqlModo.value = /bd_vida_modo|schema cache|does not exist/i.test(errMsg(err)); }
};
export const modoDe = (afi) => modosEquipo.value[String(afi)] || 'HORAS';
export const cambiarModo = async (afi, modo) => {
  if (!puedeEditarLimites.value) return;
  const k = String(afi), antes = modosEquipo.value[k];
  if (modoDe(k) === modo) return;
  modosEquipo.value = { ...modosEquipo.value, [k]: modo };
  try { await sb(supabaseClient.from('bd_vida_modo').upsert({ afi: k, modo, updated_at: new Date().toISOString() }, { onConflict: 'afi' })); }
  catch (err) {
    const m = { ...modosEquipo.value }; if (antes) m[k] = antes; else delete m[k]; modosEquipo.value = m;
    alert(/bd_vida_modo|schema cache/i.test(errMsg(err)) ? 'Falta ejecutar sql/vida_modo.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(err));
  }
};

/** Valor residual mínimo al final de la vida útil (fracción del valor de compra). */
export const RESIDUAL = 0.10;
const sinTilde = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
export const categoriaDe = (e) => {
  const t = sinTilde(e.tipo);
  if (/GENERADOR|ELECTROGENO/.test(t)) return 'GENERADOR';
  if (/TORRE/.test(t)) return 'TORRE';
  if (/COMPRESOR/.test(t)) return 'COMPRESOR';
  if (esVehiculo(e) || /CAMION|TRACTO|RAMPLA|CAMA\s*BAJA/.test(t)) return 'CAMION';
  return 'OTROS';
};
const esCamionKPI = (e) => { const t = sinTilde(e.tipo); return (/CAMION/.test(t) && !/CAMIONETA/.test(t)) || /RAMPLA/.test(t) || /CAMA\s*BAJA/.test(t); };
/** Sin camionetas (ni autos/furgones) ni ficha OTROS. */
const entra = (e) => !esEquipoOtros(e) && (!esVehiculo(e) || esCamionKPI(e));

export const filtroVida = ref({ texto: '', cat: '', orden: 'usado' });
/** La mantención anual (equipos de poco uso) se cuenta como el servicio de… */
export const tipoAnual = ref('1000');
export const cargandoVida = ref(false);
export const cargarVida = async () => {
  cargandoVida.value = true;
  try { await Promise.all([cargarConfigCostos(), cargarLimites(), cargarModos(), F.compras.value.length ? null : F.cargar()]); } finally { cargandoVida.value = false; }
};
/** ¿El usuario ve las compras (Finanzas)? */
export const veCompras = computed(() => F.compras.value.length > 0);

const tipoServicio = (h) => (h % 1000 === 0 ? '1000' : h % 500 === 0 ? '500' : '250');
/** Mantenciones (múltiplos de 250) entre las horas a y b (a < x ≤ b) y su costo. */
const serviciosEntre = (a, b, costo) => {
  const r = { n: 0, cuenta: { 250: 0, 500: 0, 1000: 0 }, total: 0 };
  for (let x = (Math.floor(a / 250) + 1) * 250; x <= b && r.n < 400; x += 250) {
    const mt = tipoServicio(x); r.n++; r.cuenta[mt]++; r.total += costo.por[mt].total;
  }
  return r;
};

const compacto = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const parecidos = (a, b) => a && b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))));
/** Modelo de Filtros que calza con el equipo aunque esté escrito distinto (misma marca o marca vacía). */
const modeloParecido = (e, modelos) => {
  const mo = compacto(e.modelo), ma = compacto(e.marca);
  if (!mo) return null;
  const c = modelos.filter(m => parecidos(compacto(m.modelo), mo) && (!compacto(m.marca) || !ma || parecidos(compacto(m.marca), ma)));
  return c.sort((a, b) => (compacto(b.modelo) === mo) - (compacto(a.modelo) === mo) || Math.abs(compacto(a.modelo).length - mo.length) - Math.abs(compacto(b.modelo).length - mo.length))[0] || null;
};

export const vidaUtil = computed(() => {
  const _ = configCostos.value, _f = dbFiltros.value, __ = limitesTipo.value, ___ = modosEquipo.value;   // dependencias: costos, límites y modo por equipo
  const anioHoy = new Date().getFullYear();
  const cache = new Map();
  // 2026-12-10: valores 250 / 500 / 1000 del módulo FILTROS (filtros + aceites del modelo). Si la marca/modelo del Inventario
  // no calza exacto con el de Filtros (ej. "XP 825" vs "XP825", "MOBILAIR M100" vs "M100") se busca el modelo parecido.
  const modelosFiltros = [...new Map(dbFiltros.value.map(a => [claveModelo(a.equipoMarca, a.equipoModelo), { marca: a.equipoMarca, modelo: a.equipoModelo }])).values()];
  const costoDe = (e) => {
    const k = claveModelo(e.marca, e.modelo);
    if (!cache.has(k)) {
      let c = costoModelo(e.marca, e.modelo), fuente = { marca: e.marca, modelo: e.modelo, exacto: true };
      if (!c.tieneFiltros) { const m = modeloParecido(e, modelosFiltros); if (m) { c = costoModelo(m.marca, m.modelo); fuente = { ...m, exacto: false }; } }
      cache.set(k, { ...c, fuente });
    }
    return cache.get(k);
  };
  // valor de compra por AFI (compras enlazadas en Finanzas)
  const compraPorAfi = new Map();
  F.lista.value.forEach(c => { if (!c._e.eq) return; const k = sinTilde(c._e.eq.afi); const o = compraPorAfi.get(k) || { neto: 0, fecha: '', forma: [] }; o.neto += Number(c.valor_neto) || 0; o.fecha = o.fecha || c.fecha; if (c.forma_pago) o.forma.push(c.forma_pago); compraPorAfi.set(k, o); });

  return dbEquipos.value.filter(entra).map(e => {
    const cat = categoriaDe(e), L = limiteDe(e);
    const h = Number(e.horometros?.hAprox) || Number(e.horometroActual) || 0;
    const anio = Number(e.anioReg) || null;
    const edad = anio ? Math.max(0, anioHoy - anio) : null;
    const rateAnio = (Number(e.horometros?.rateHrsDia) || 0) * 365 || (edad ? h / edad : 0);
    const costo = costoDe(e);
    const r = { e, afi: e.afi, cat, L, h, anio, edad, rateAnio, costo, valor250: costo.por['250'].total, valor500: costo.por['500'].total, valor1000: costo.por['1000'].total };
    // vida útil
    if (L.h) {
      r.hRest = Math.max(0, L.h - h);
      r.aniosRest = edad != null ? Math.max(0, L.anios - edad) : null;
      r.pctH = Math.min(1, h / L.h);
      r.pctA = edad != null ? Math.min(1, edad / L.anios) : null;
      r.pctUsado = Math.max(r.pctH, r.pctA ?? 0);
      r.manda = r.pctA != null && r.pctA > r.pctH ? 'años' : 'horas';
      // 1) si llega al límite de horas: todas las de 250 desde hoy hasta el límite
      r.mantHoras = serviciosEntre(h, L.h, costo);
      // 2) por años restantes (lo que pase primero): cada año sus horas de uso; si un año no llega a 250 h → 1 mantención anual
      const anios = r.aniosRest != null ? r.aniosRest : (rateAnio > 0 ? r.hRest / rateAnio : 0);
      const aniosHastaH = rateAnio > 0 ? r.hRest / rateAnio : Infinity;
      r.aniosVida = Math.max(0, Math.min(anios, aniosHastaH));
      const anual = { n: 0, cuenta: { 250: 0, 500: 0, 1000: 0 }, total: 0, anuales: 0 };
      let hx = h;
      for (let i = 0; i < Math.ceil(r.aniosVida) && i < 30; i++) {
        const fr = Math.min(1, r.aniosVida - i);
        const hy = Math.min(L.h, hx + rateAnio * fr);
        const s = serviciosEntre(hx, hy, costo);
        if (s.n === 0) { anual.n++; anual.anuales++; anual.cuenta[tipoAnual.value]++; anual.total += costo.por[tipoAnual.value].total; }
        else { anual.n += s.n; ['250', '500', '1000'].forEach(k => { anual.cuenta[k] += s.cuenta[k]; }); anual.total += s.total; }
        hx = hy;
      }
      r.mantVida = anual;
    }
    // TOTAL de mantenciones en toda la vida útil (desde 0 hasta el límite) · según el switch Horómetro / Año de cada equipo
    const modo = r.modo = modoDe(e.afi);
    if (modo === 'HORAS' && L.h) { const s = serviciosEntre(0, L.h, costo); r.mantTotal = { ...s, modo: 'HORAS', detalle: `${s.cuenta['250']}×250 · ${s.cuenta['500']}×500 · ${s.cuenta['1000']}×1000` }; }
    else if (modo === 'ANIOS' && L.anios) { const n = L.anios, mt = tipoAnual.value; r.mantTotal = { n, total: n * costo.por[mt].total, modo: 'ANIOS', detalle: `${n} año(s) × mant. ${mt}` }; }
    // compra y depreciación
    const comp = compraPorAfi.get(sinTilde(e.afi));
    if (comp && comp.neto > 0) {
      r.compra = comp.neto; r.fechaCompra = comp.fecha; r.formaCompra = [...new Set(comp.forma)].join(' / ');
      const usado = r.pctUsado != null ? r.pctUsado : (edad != null ? Math.min(1, edad / 10) : null);   // camiones: 10 años referencial
      if (usado != null) { r.valorLibro = Math.round(r.compra * (1 - usado * (1 - RESIDUAL))); r.depreciacion = r.compra - r.valorLibro; }
    }
    r.buscarUsado = `https://listado.mercadolibre.cl/${encodeURIComponent(`${e.tipo || ''} ${e.marca || ''} ${e.modelo || ''} ${anio || ''}`.trim().replace(/\s+/g, '-'))}`;
    return r;
  });
});

export const vidaFiltrada = computed(() => {
  const f = filtroVida.value, t = f.texto.trim().toLowerCase();
  const L = vidaUtil.value.filter(r => (!f.cat || r.cat === f.cat) && (!t || [r.afi, r.e.tipo, r.e.marca, r.e.modelo].join(' ').toLowerCase().includes(t)));
  const ord = { usado: (a, b) => (b.pctUsado ?? -1) - (a.pctUsado ?? -1), afi: (a, b) => String(a.afi).localeCompare(String(b.afi), 'es', { numeric: true }), costo: (a, b) => (b.mantHoras?.total || 0) - (a.mantHoras?.total || 0), valor: (a, b) => (b.valorLibro || 0) - (a.valorLibro || 0) }[f.orden];
  return L.sort(ord);
});
export const resumenVida = computed(() => {
  const L = vidaFiltrada.value, s = (k) => L.reduce((t, r) => t + (k(r) || 0), 0);
  return {
    n: L.length, cumplidos: L.filter(r => r.pctUsado >= 1).length, proximos: L.filter(r => r.pctUsado >= 0.8 && r.pctUsado < 1).length,
    mantHoras: s(r => r.mantHoras?.total), nMantHoras: s(r => r.mantHoras?.n), mantTotal: s(r => r.mantTotal?.total), nMantTotal: s(r => r.mantTotal?.n), nPorAnio: L.filter(r => r.modo === 'ANIOS').length, mantVida: s(r => r.mantVida?.total), nMantVida: s(r => r.mantVida?.n),
    compra: s(r => r.compra), libro: s(r => r.valorLibro), sinCosto: L.filter(r => r.L.h && !r.costo.tieneFiltros).length
  };
});
/** 2026-12-10: DECISIÓN AUTOMÁTICA de venta según la vida usada (la mayor entre horas y años).
 *  0–30 % verde · 30–60 % amarillo · 60–90 % naranjo · 90 % o más rojo. */
export const decisionVenta = (p) => {
  if (p == null) return { t: 'Sin datos', sub: 'falta año u horómetro', c: 'bg-slate-100 text-slate-500 border-slate-300', k: 'NA' };
  if (p >= 0.9) return { t: 'Vender', sub: 'cumplió su vida útil', c: 'bg-rose-600 text-white border-rose-700', k: 'VENDER' };
  if (p >= 0.6) return { t: 'Aún puede un poco más', sub: 'evaluar venta pronto', c: 'bg-orange-500 text-white border-orange-600', k: 'EVALUAR' };
  if (p >= 0.3) return { t: 'Vigilar', sub: 'media vida', c: 'bg-yellow-300 text-yellow-900 border-yellow-400', k: 'VIGILAR' };
  return { t: 'Mantener', sub: 'equipo joven', c: 'bg-emerald-500 text-white border-emerald-600', k: 'MANTENER' };
};
export const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);
export const fmtN = (v) => (v == null ? '—' : Math.round(v).toLocaleString('es-CL'));
