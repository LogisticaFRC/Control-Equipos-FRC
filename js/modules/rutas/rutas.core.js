// =====================================================================
// RUTAS · núcleo de cálculo (2026-12-02)
// Coordenadas de lugares, distancia por camino (OSRM, con el trazado), tiempos de actividades
// (Historial) e itinerario de una ruta. Lo usan el Simulador, Registrar ruta y Rutas del día.
// =====================================================================
import { dbLocaciones, dbEquipos, dbIntervenciones } from '../../core/store.js';
import { minutosTrabajo } from '../../core/analisis-fallas.js';
import { TIPOS } from '../areas/areas.mapper.js';
import { nodo, equiposBajo } from '../areas/areas.service.js';
import { esVehiculo } from '../inventario/inventario.mapper.js';
import { actividadDe } from '../indicadores/tiempos.view.js';

const { computed } = Vue;
export const up = (s) => String(s || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const TABLA_RUTAS = 'bd_rutas';
export const SQL_RUTAS = 'Falta ejecutar sql/rutas.sql en Supabase (SQL Editor → Run).';
export const COLORES = ['#f59e0b', '#2563eb', '#16a34a', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];

/** Lugares conocidos (aprox., confirmar en Google Maps antes de guardar). */
export const LUGARES_CONOCIDOS = [
  { k: ['COLON'], nombre: 'Colón (El Teniente)', lat: -34.0872, lng: -70.4533, fuente: 'Estación DMC Colón' },
  { k: ['SEWELL'], nombre: 'Sewell', lat: -34.0833, lng: -70.3833, fuente: 'aprox.' },
  { k: ['CALETONES'], nombre: 'Caletones', lat: -34.1080, lng: -70.4480, fuente: 'aprox.' },
  { k: ['COYA'], nombre: 'Coya', lat: -34.2000, lng: -70.5500, fuente: 'aprox.' },
  { k: ['MACHALI'], nombre: 'Machalí', lat: -34.1800, lng: -70.6500, fuente: 'aprox.' },
  { k: ['RANCAGUA'], nombre: 'Rancagua', lat: -34.1700, lng: -70.7400, fuente: 'aprox.' }
];

// ---------- coordenadas ----------
export const conGeo = (n) => n && Number.isFinite(n.lat) && Number.isFinite(n.lng);
export const geoDe = (id) => { let n = nodo(id); while (n) { if (conGeo(n)) return { lat: n.lat, lng: n.lng, de: n }; n = nodo(n.padreId); } return null; };
export const rutaNombres = (id) => { const l = []; let n = nodo(id); while (n) { l.unshift(n.nombre); n = nodo(n.padreId); } return l; };
export const nombreCorto = (id) => rutaNombres(id).slice(-2).join(' › ');
/** Nombre de una parada: lugar + equipos que se atienden ahí. */
export const etiqueta = (p) => { const afis = [...new Set((p.acts || []).map(a => a.afi).filter(Boolean))]; return nombreCorto(p.locId) + (afis.length ? ' · AFI ' + afis.join(', ') : ''); };

/** Lugares para la lista desplegable (agrupados por empresa). */
export const lugares = computed(() => dbLocaciones.value.filter(n => n.tipo !== TIPOS.EMPRESA)
  .map(n => { const r = rutaNombres(n.id); return { id: n.id, tipo: n.tipo, texto: r.join(' › '), grupo: r[0] || 'SIN EMPRESA', label: r.slice(1).join(' › '), geo: geoDe(n.id) }; })
  .sort((a, b) => a.texto.localeCompare(b.texto)));
/** Equipos (no vehículos) con su lugar. */
export const equiposRuta = computed(() => dbEquipos.value.filter(e => !esVehiculo(e))
  .map(e => ({ afi: e.afi, tipo: e.tipo || '', marca: e.marca || '', modelo: e.modelo || '', locId: e.locacionId != null && nodo(e.locacionId) ? e.locacionId : null, ubicacion: e.ubicacion || '' }))
  .sort((a, b) => String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true })));
export const equipoPorAfi = (afi) => equiposRuta.value.find(e => up(e.afi) === up(afi)) || null;
/** Camionetas (vehículos con patente; primero las de tipo CAMIONETA). */
export const camionetas = computed(() => dbEquipos.value.filter(esVehiculo)
  .map(e => ({ afi: e.afi, tipo: e.tipo || '', marca: e.marca || '', modelo: e.modelo || '', esCam: /CAMIONETA|PICK/i.test(String(e.tipo || '')) }))
  .sort((a, b) => (b.esCam - a.esCam) || String(a.afi).localeCompare(String(b.afi))));
export const equiposEnLugar = (locId) => { const n = nodo(locId); return n ? equiposBajo(n.id) : []; };

// ---------- actividades (Historial) ----------
export const actividades = computed(() => {
  const m = new Map();
  const tipoDe = new Map(dbEquipos.value.map(e => [up(e.afi), up(e.tipo)]));
  dbIntervenciones.value.forEach(r => {
    const min = minutosTrabajo(r); if (!(min > 0)) return;
    const a = actividadDe(r, 'AUTO'); const tipo = tipoDe.get(up(r.afi)) || '';
    if (!m.has(a)) m.set(a, { nombre: a, mins: [], porTipo: {} });
    const g = m.get(a); g.mins.push(min); (g.porTipo[tipo] = g.porTipo[tipo] || []).push(min);
  });
  const prom = (l) => Math.round(l.reduce((s, v) => s + v, 0) / l.length);
  return [...m.values()].map(g => ({ nombre: g.nombre, n: g.mins.length, prom: prom(g.mins), porTipo: Object.fromEntries(Object.entries(g.porTipo).map(([t, l]) => [t, { n: l.length, prom: prom(l) }])) }))
    .sort((a, b) => b.n - a.n);
});
export const minutosSugeridos = (nombre, afi) => {
  const a = actividades.value.find(x => x.nombre === nombre); if (!a) return null;
  const tipo = up((dbEquipos.value.find(e => up(e.afi) === up(afi)) || {}).tipo);
  const t = tipo && a.porTipo[tipo];
  return t && t.n >= 2 ? { min: t.prom, txt: `promedio ${tipo.toLowerCase()} (${t.n})` } : { min: a.prom, txt: `promedio general (${a.n})` };
};

// ---------- distancia y trazado ----------
const R = 6371, rad = (g) => (g * Math.PI) / 180;
export const kmRecta = (a, b) => { const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const cache = new Map();
/** Tramos por camino: [{ km, coords:[[lat,lng]…], camino:true }] o null si OSRM no responde. */
export const trazar = async (pts) => {
  const clave = pts.map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  if (cache.has(clave)) return cache.get(clave);
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${clave}?overview=full&geometries=geojson&steps=false`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (j.code !== 'Ok' || !j.routes?.[0]) return null;
    const todo = j.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    // cortar el trazado en cada parada (punto más cercano, avanzando)
    const cortes = [0]; let desde = 0;
    for (let k = 1; k < pts.length - 1; k++) {
      let mejor = desde, dMin = Infinity;
      for (let i = desde; i < todo.length; i++) { const d = (todo[i][0] - pts[k].lat) ** 2 + (todo[i][1] - pts[k].lng) ** 2; if (d < dMin) { dMin = d; mejor = i; } }
      cortes.push(mejor); desde = mejor;
    }
    cortes.push(todo.length - 1);
    const legs = j.routes[0].legs.map((l, i) => ({ km: l.distance / 1000, coords: todo.slice(cortes[i], cortes[i + 1] + 1), camino: true }));
    cache.set(clave, legs);
    return legs;
  } catch (_) { return null; }
};
export const tramosRecta = (pts, factor) => pts.slice(1).map((p, i) => ({ km: kmRecta(pts[i], p) * factor, coords: [[pts[i].lat, pts[i].lng], [p.lat, p.lng]], camino: false }));

// ---------- itinerario ----------
export const hm = (t) => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : 480; };
export const reloj = (min) => { const d = Math.floor(min / 1440); const x = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}${d ? ` (+${d})` : ''}`; };
export const minActs = (p) => (p.acts || []).reduce((s, a) => s + (Number(a.min) || 0) * (Number(a.cant) || 1), 0);
export const minParada = (p, cfg) => Math.ceil(minActs(p) / Math.max(1, Number(cfg.tecnicos) || 1)) + (Number(cfg.fijoParada) || 0);
/** Puntos de la ruta (base → paradas → base) o null si falta una ubicación. */
export const puntosDe = (base, paradas) => {
  if (!base) return null;
  const l = [{ nombre: base.nombre || 'Fast Rental', lat: base.lat, lng: base.lng, base: true }];
  for (const p of paradas) { const g = geoDe(p.locId); if (!g) return null; l.push({ nombre: etiqueta(p), lat: g.lat, lng: g.lng }); }
  l.push({ ...l[0] });
  return l;
};
/** Itinerario: filas con horas + totales + eventos para la simulación del mapa. */
export const itinerarioDe = (paradas, tramos, cfg) => {
  if (!tramos || tramos.length !== paradas.length + 1) return null;
  const vel = Number(cfg.vel) || 60;
  const kmT = (t) => (t.ajuste != null && t.ajuste !== '' ? Number(t.ajuste) : t.km);
  let t = hm(cfg.salida); const t0 = t; const filas = [], ev = []; let viaje = 0, trabajo = 0, km = 0;
  const viajar = (i, texto) => {
    const tr = tramos[i], k = Math.round(kmT(tr) * 10) / 10, mv = Math.round((k / vel) * 60);
    filas.push({ tipo: 'VIAJE', texto, km: k, min: mv, ini: t, fin: t + mv, fuente: tr.camino ? 'camino' : 'línea recta × factor', tramo: tr });
    ev.push({ tipo: 'VIAJE', ini: t - t0, fin: t - t0 + mv, coords: tr.coords, texto });
    t += mv; viaje += mv; km += k;
  };
  paradas.forEach((p, i) => {
    const mismo = i > 0 && String(paradas[i - 1].locId) === String(p.locId);
    viajar(i, mismo ? `Traslado dentro de ${nombreCorto(p.locId)} → ${etiqueta(p)}` : `${i === 0 ? 'Fast Rental' : etiqueta(paradas[i - 1])} → ${etiqueta(p)}`);
    const mp = minParada(p, cfg);
    filas.push({ tipo: 'PARADA', texto: p.texto + ((p.acts || []).some(a => a.afi) ? ' · AFI ' + [...new Set(p.acts.map(a => a.afi).filter(Boolean))].join(', ') : ''), min: mp, ini: t, fin: t + mp, parada: p, n: i + 1 });
    const c = tramos[i].coords[tramos[i].coords.length - 1];
    ev.push({ tipo: 'PARADA', ini: t - t0, fin: t - t0 + mp, pos: c, texto: etiqueta(p), acts: p.acts, n: i + 1 });
    t += mp; trabajo += mp;
  });
  if (Number(cfg.colacion) > 0) { const c = Number(cfg.colacion); filas.push({ tipo: 'COLACION', texto: 'Colación', min: c, ini: t, fin: t + c }); const pos = tramos[tramos.length - 1].coords[0]; ev.push({ tipo: 'PARADA', ini: t - t0, fin: t - t0 + c, pos, texto: 'Colación', acts: [] }); t += c; }
  viajar(tramos.length - 1, `${paradas.length ? etiqueta(paradas[paradas.length - 1]) : ''} → Fast Rental (regreso)`);
  return { filas, ev, viaje, trabajo, km: Math.round(km * 10) / 10, total: t - t0, salida: t0, llegada: t };
};

// ---------- base (Fast Rental) y cálculo reactivo ----------
const { ref, watch } = Vue;
const LS_BASE = 'frc_ruta_base';
export const base = ref((() => { try { return JSON.parse(localStorage.getItem(LS_BASE) || 'null'); } catch (_) { return null; } })());
export const fijarBase = (g) => { base.value = { lat: g.lat, lng: g.lng, nombre: 'Fast Rental Chile' }; try { localStorage.setItem(LS_BASE, JSON.stringify(base.value)); } catch (_) { /* */ } };
export const baseActual = computed(() => base.value || (() => { const n = dbLocaciones.value.find(x => conGeo(x) && /FAST RENTAL|^FRC\b|TALLER FRC|BASE FRC/.test(up(x.nombre))); return n ? { lat: n.lat, lng: n.lng, nombre: n.nombre } : null; })());
export const CFG_DEF = { vel: 60, factor: 1.35, salida: '08:00', tecnicos: 1, fijoParada: 15, colacion: 0 };

/** Calcula una ruta (para rutas guardadas). */
export const calcularRuta = async (paradas, cfg) => {
  const pts = puntosDe(baseActual.value, paradas);
  if (!pts || pts.length < 3) return { pts, tramos: null, it: null };
  const tramos = (await trazar(pts)) || tramosRecta(pts, cfg.factor || 1.35);
  (cfg.ajustes || []).forEach((a, i) => { if (tramos[i] && a != null && a !== '') tramos[i].ajuste = a; });
  return { pts, tramos, it: itinerarioDe(paradas, tramos, cfg) };
};
/** Composable: tramos e itinerario que se recalculan solos. */
export const usarRuta = (paradasRef, cfg) => {
  const tramos = ref(null), calculando = ref(false), porCamino = ref(true);
  const puntos = computed(() => puntosDe(baseActual.value, paradasRef.value));
  const recalcular = async () => {
    const pts = puntos.value;
    if (!pts || pts.length < 3) { tramos.value = null; return; }
    calculando.value = true;
    const legs = await trazar(pts);
    porCamino.value = Boolean(legs);
    tramos.value = (legs || tramosRecta(pts, cfg.factor)).map(x => ({ ...x }));
    calculando.value = false;
  };
  watch(() => [puntos.value && puntos.value.map(p => p.lat + ',' + p.lng).join('|'), cfg.factor], recalcular, { immediate: true });
  const it = computed(() => itinerarioDe(paradasRef.value, tramos.value, cfg));
  const sinGeo = computed(() => paradasRef.value.filter(p => !geoDe(p.locId)));
  return { tramos, calculando, porCamino, puntos, it, sinGeo, recalcular };
};
