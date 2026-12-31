// =====================================================================
// CORE · HORÓMETRO DE LAS FALLAS Y "CADA CUÁNTAS HORAS FALLA" (2026-12-31)
//  1) horoDe(registro): horómetro del incidente.
//       REAL     = el anotado en el registro.
//       ESTIMADO = el registro no lo trae: se calcula entre la lectura anterior y la siguiente del equipo (se muestra con "~").
//       DUDOSO   = el anotado no calza con las demás lecturas (baja, o sube más de lo posible): se muestra con aviso y NO se usa.
//  2) ciclosDe(afi, fallas): horas entre una falla y la siguiente (general, por problema, por pieza y por sistema),
//       cuánto lleva desde la última y a qué horómetro tocaría la próxima.
//  Vehículos (AFI = patente): lo mismo en km.
// =====================================================================
import { dbIntervenciones, dbEquipos, datosVersion } from './store.js';
import { normalizarFecha, esFechaISOValida, diasEntre, hoyISO, sumarDiasISO } from './utils.js';
import { esPatente, esEquipoOtros } from '../modules/inventario/inventario.mapper.js';

const { computed, toRaw } = Vue;
const MAX_HUECO_DIAS = 120;    // entre dos lecturas más separadas que esto no se estima
const MAX_PROYECTA_DIAS = 30;  // después de la última lectura se proyecta como máximo estos días
const MIN_INTERVALO = 1;       // menos de 1 h entre dos fallas = misma lectura: no mide nada
const clave = (afi) => String(afi ?? '').trim().toUpperCase();
const num = (v) => Number(v) || 0;
export const unidadHoro = (afi) => (esPatente(afi) ? 'km' : 'h');
export const fmtHoro = (h) => Math.round(h).toLocaleString('es-CL', { useGrouping: 'always' });

// ---------- Lecturas de cada equipo ----------
const indice = computed(() => {
  datosVersion.value;   // cambia cuando se recalculan los horómetros
  const regs = new Map(), eqs = new Map();
  toRaw(dbIntervenciones.value).forEach(r => { const k = clave(r.afi); if (!k) return; if (!regs.has(k)) regs.set(k, []); regs.get(k).push(r); });
  toRaw(dbEquipos.value).forEach(e => eqs.set(clave(e.afi), e));
  return { regs, eqs, cache: new Map() };
});

/** Lecturas confiables: la cadena más larga que nunca baja y que no sube más de lo posible (24 h por día). */
const cadenaConfiable = (pts, topeDia) => {
  const n = pts.length, largo = new Array(n).fill(1), prev = new Array(n).fill(-1);
  let fin = -1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const dh = pts[i].h - pts[j].h;
      if (dh >= 0 && dh <= topeDia * (diasEntre(pts[i].fecha, pts[j].fecha) + 1) && largo[j] + 1 > largo[i]) { largo[i] = largo[j] + 1; prev[i] = j; }
    }
    if (fin < 0 || largo[i] >= largo[fin]) fin = i;
  }
  const out = [];
  for (let i = fin; i >= 0; i = prev[i]) out.unshift(pts[i]);
  return out;
};
const lecturasDe = (afi) => {
  const ix = indice.value, k = clave(afi);
  if (ix.cache.has(k)) return ix.cache.get(k);
  const eq = ix.eqs.get(k) || null;
  const tope = esPatente(afi) ? 1500 : 24;
  const pts = (ix.regs.get(k) || []).map(r => ({ id: r.id, fecha: normalizarFecha(r.fecha), h: num(r.horometro) }));
  if (eq) pts.push({ id: null, fecha: normalizarFecha(eq.fechaHorometroManual), h: num(eq.horometroActual) });
  const validos = pts.filter(p => p.h > 0 && esFechaISOValida(p.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.h - b.h);
  // "OTROS" junta equipos distintos: sus lecturas no se comparan entre sí
  const puntos = esEquipoOtros({ afi }) ? [] : cadenaConfiable(validos, tope);
  const d = { eq, tope, puntos, ids: new Set(puntos.filter(p => p.id != null).map(p => String(p.id))) };
  ix.cache.set(k, d);
  return d;
};

/** Horómetro estimado del equipo en una fecha (null si no hay cómo saberlo). */
const estimarEn = (L, fecha) => {
  const f = normalizarFecha(fecha);
  if (!esFechaISOValida(f) || !L.puntos.length) return null;
  let a = null, b = null;
  for (const p of L.puntos) { if (p.fecha <= f) a = p; if (p.fecha >= f && !b) b = p; }
  if (a && a.fecha === f) return a.h;
  if (a && b) {
    const total = diasEntre(b.fecha, a.fecha);
    return total <= MAX_HUECO_DIAS ? a.h + (b.h - a.h) * diasEntre(f, a.fecha) / total : null;
  }
  const u = L.eq?.horometros;
  if (a && u && u.metodoCalculo !== 'POR DEFECTO' && diasEntre(f, a.fecha) <= MAX_PROYECTA_DIAS) return a.h + diasEntre(f, a.fecha) * num(u.rateHrsDia);
  return null;
};
/** ¿La lectura calza con las demás? (para registros que no son del Historial, ej. OT Terreno) */
const calza = (L, fecha, h) => {
  const f = normalizarFecha(fecha);
  if (!L.puntos.length || !esFechaISOValida(f)) return true;
  const cabe = (h1, f1, h2, f2) => h2 >= h1 && h2 - h1 <= L.tope * (diasEntre(f2, f1) + 1);
  const a = L.puntos.filter(p => p.fecha < f).pop(), b = L.puntos.find(p => p.fecha > f);
  return (!a || cabe(a.h, a.fecha, h, f)) && (!b || cabe(h, f, b.h, b.fecha));
};

/**
 * Horómetro del incidente. r = registro del Historial, o { afi, fecha, horometro } (OT Terreno).
 * → { h, tipo: 'REAL' | 'ESTIMADO' | 'DUDOSO', util } · util = valor que usan los cálculos (null si no hay)
 */
export const horoDe = (r) => {
  if (!r) return null;
  const L = lecturasDe(r.afi);
  // reports unidos como una sola falla: manda el primero que traiga una lectura confiable
  const regs = r._grupo && r._grupo.length ? r._grupo : [r];
  const ok = (x) => num(x.horometro) > 0 && (esEquipoOtros({ afi: r.afi }) || (x.id != null ? L.ids.has(String(x.id)) : calza(L, x.fecha, num(x.horometro))));
  const real = regs.find(ok);
  if (real) return { h: num(real.horometro), tipo: 'REAL', util: num(real.horometro) };
  const est = estimarEn(L, r.fecha), malo = regs.find(x => num(x.horometro) > 0);
  if (malo) return { h: num(malo.horometro), tipo: 'DUDOSO', util: est };
  return est == null ? null : { h: est, tipo: 'ESTIMADO', util: est };
};
/** Texto corto: "1.250 h" · "~1.250 h" (estimado) · "125.000 h (?)" (dudoso) · "" (sin dato). */
export const horoTexto = (r) => {
  const x = horoDe(r); if (!x) return '';
  return (x.tipo === 'ESTIMADO' ? '~' : '') + fmtHoro(x.h) + ' ' + unidadHoro(r.afi) + (x.tipo === 'DUDOSO' ? ' (?)' : '');
};
export const TITULO_HORO = {
  REAL: 'Horómetro anotado en el registro',
  ESTIMADO: 'Estimado: el registro no trae horómetro; se calculó con las lecturas anterior y siguiente del equipo',
  DUDOSO: 'El horómetro anotado no calza con las demás lecturas del equipo: no se usa en los cálculos. Conviene corregirlo.'
};

// ---------- Cada cuántas horas falla ----------
/** Mide un grupo de fallas (la misma pieza, el mismo sistema…). Solo entre fallas SEGUIDAS que tengan horómetro. */
const medir = (xs, L, esVeh) => {
  const ev = xs.map(x => { const o = horoDe(x.r); return { fecha: x.fecha, h: o ? o.util : null, est: !o || o.tipo !== 'REAL', x }; });
  const difs = []; let iguales = 0, estim = 0;
  for (let i = 1; i < ev.length; i++) {
    const a = ev[i - 1], b = ev[i];
    if (a.h == null || b.h == null) continue;
    const d = b.h - a.h;
    if (d < MIN_INTERVALO) { iguales++; continue; }
    difs.push(d); b.dif = d; if (a.est || b.est) estim++;
  }
  const base = { n: xs.length, eventos: ev, intervalos: difs.length, estimados: estim, iguales, sinHoro: ev.filter(e => e.h == null).length, ultima: xs[xs.length - 1]?.fecha || '' };
  if (!difs.length) return { ...base, cada: null };
  const cada = difs.reduce((s, d) => s + d, 0) / difs.length;
  const cv = Math.sqrt(difs.reduce((s, d) => s + (d - cada) ** 2, 0) / difs.length) / cada;
  const tipo = difs.length >= 3 && cv <= 0.35 ? 'REGULAR' : difs.length >= 2 ? 'VARIABLE' : 'POCO';
  const u = ev[ev.length - 1], hz = L.eq?.horometros;
  const hoyH = hz ? num(hz.hAprox) : 0;
  const lleva = u.h != null && hoyH >= u.h ? hoyH - u.h : null;
  // la próxima solo se estima con 2 o más intervalos medidos
  const proxima = tipo !== 'POCO' && u.h != null ? u.h + cada : null;
  const faltan = proxima != null && lleva != null ? cada - lleva : null;
  const uso = hz && hz.metodoCalculo !== 'POR DEFECTO' ? num(hz.rateHrsDia) : 0;
  const pct = faltan != null ? lleva / cada : null;
  return { ...base, cada, min: Math.min(...difs), max: Math.max(...difs), tipo, hUltima: u.h, ultimaEst: u.est, lleva, proxima, faltan, pct,
    nivel: pct == null ? '' : pct >= 1 ? 'VENCIDA' : pct >= 0.75 ? 'PRONTO' : 'OK',
    fechaProx: faltan != null && faltan > 0 && uso > 0 && faltan / uso < 3650 ? sumarDiasISO(hoyISO(), Math.ceil(faltan / uso)) : '', unidad: esVeh ? 'km' : 'h' };
};
export const AGRUPAR_POR = { problema: 'Problema', pieza: 'Pieza', sistema: 'Sistema' };
/**
 * @param fallas  registros ya clasificados (lista de analizarFallas), SIN mantenciones y con los reports repetidos ya unidos
 * → { general, problema: [], pieza: [], sistema: [] } · cada fila: { key, label, n, cada, min, max, lleva, proxima, faltan… }
 */
export const ciclosDe = (afi, fallas) => {
  if (esEquipoOtros({ afi })) return null;
  const xs = fallas.filter(x => x.cat.key !== 'SERVICIO').slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!xs.length) return null;
  const L = lecturasDe(afi), esVeh = esPatente(afi);
  const agrupar = (claves, etiqueta) => {
    const m = new Map();
    xs.forEach(x => new Set(claves(x)).forEach(k => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }));
    return [...m.entries()].filter(([, l]) => l.length >= 2)
      .map(([k, l]) => ({ afi, key: k, label: etiqueta(k, l), unidad: esVeh ? 'km' : 'h', ...medir(l, L, esVeh) }))
      .sort(ordenCiclos);
  };
  return {
    afi, unidad: esVeh ? 'km' : 'h', general: medir(xs, L, esVeh),
    problema: agrupar(x => [x.problema], k => k),
    pieza: agrupar(x => x.piezas, (k) => piezaLabel(k)),
    sistema: agrupar(x => (x.cat.key === 'OTROS' ? [] : [x.cat.key]), (k, l) => l[0].cat.label)
  };
};
let piezaLabel = (k) => k;
export const registrarPiezas = (fn) => { piezaLabel = fn; };
const PESO = { REGULAR: 3, VARIABLE: 2, POCO: 1 };
/** Primero lo que se repite con regularidad, luego lo que tiene más mediciones. */
export const ordenCiclos = (a, b) => (PESO[b.tipo] || 0) - (PESO[a.tipo] || 0) || b.intervalos - a.intervalos || b.n - a.n;
export const TIPO_CICLO = {
  REGULAR: { l: 'Se repite parejo', cls: 'bg-rose-100 text-rose-800', t: '3 o más intervalos medidos y parecidos entre sí' },
  VARIABLE: { l: 'Promedio', cls: 'bg-amber-100 text-amber-800', t: 'Los intervalos son distintos entre sí o son solo 2: tomar como referencia' },
  POCO: { l: 'Pocos datos', cls: 'bg-slate-100 text-slate-500', t: 'Solo se pudo medir 1 intervalo: no alcanza para estimar la próxima' }
};

/** Hallazgos en palabras para el perfil. */
export const hallazgosHoras = (c) => {
  const out = []; if (!c) return out;
  const u = c.unidad, F = fmtHoro;
  const estado = (x) => (x.lleva == null ? '' : x.faltan == null ? '' : x.faltan > 0 ? ` Lleva ${F(x.lleva)} ${u} desde la última: faltarían unas **${F(x.faltan)} ${u}**.` : ` Lleva ${F(x.lleva)} ${u} desde la última: **ya pasó su promedio**.`);
  const p = c.problema.find(x => x.tipo === 'REGULAR') || c.pieza.find(x => x.tipo === 'REGULAR') || c.problema.find(x => x.tipo === 'VARIABLE') || c.pieza.find(x => x.tipo === 'VARIABLE');
  if (p) out.push({ nivel: p.nivel === 'VENCIDA' || p.tipo === 'REGULAR' ? 'alto' : 'medio', icon: 'fa-gauge-high', texto: `**${p.label}**: ${p.tipo === 'REGULAR' ? 'se repite' : 'en promedio vuelve'} cada **${F(p.cada)} ${u}** (${p.n} veces; entre ${F(p.min)} y ${F(p.max)} ${u}).` + estado(p) });
  const g = c.general;
  if (g.cada && g.tipo !== 'POCO') out.push({ nivel: g.nivel === 'VENCIDA' ? 'alto' : 'medio', icon: 'fa-gauge', texto: `Contando todas sus fallas, falla en promedio cada **${F(g.cada)} ${u}** de uso.` + estado(g) });
  return out;
};
