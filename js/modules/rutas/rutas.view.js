// =====================================================================
// OPERACIONES · CALCULADOR DE RUTA DE MECÁNICOS (2026-12-02)
// Estima cuánto se demora una salida: base Fast Rental → locaciones (Áreas y Locaciones, bd_locaciones)
// → actividades (tiempo promedio del Historial, igual que KPI "Tiempo promedio por actividad") → regreso.
// Distancia por camino: OSRM (OpenStreetMap); si no responde, línea recta × factor de camino.
// Tiempo de viaje = km ÷ velocidad (ajustable). Las coordenadas se toman de la locación; si no tiene,
// del SECTOR (3er nivel, ej. "COLÓN"), luego del área y la empresa.
// Pestaña "Referenciar": propone coordenadas para los sectores sin georreferencia (lista conocida +
// búsqueda en OpenStreetMap) y se confirman con Google Maps antes de guardar.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbLocaciones, dbEquipos, dbIntervenciones } from '../../core/store.js';
import { minutosTrabajo, fmtMin } from '../../core/analisis-fallas.js';
import { TABLA_LOCACIONES, TIPOS } from '../areas/areas.mapper.js';
import { nodo, parseGeo, equiposBajo } from '../areas/areas.service.js';
import { actividadDe } from '../indicadores/tiempos.view.js';

const { ref, reactive, computed, watch, onMounted } = Vue;
const up = (s) => String(s || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const LS_BASE = 'frc_ruta_base';
const LS_CFG = 'frc_ruta_cfg';

/** Lugares conocidos (aprox., confirmar en Google Maps antes de guardar). */
export const LUGARES_CONOCIDOS = [
  { k: ['COLON'], nombre: 'Colón (El Teniente)', lat: -34.0872, lng: -70.4533, fuente: 'Estación DMC Colón' },
  { k: ['SEWELL'], nombre: 'Sewell', lat: -34.0833, lng: -70.3833, fuente: 'aprox.' },
  { k: ['CALETONES'], nombre: 'Caletones', lat: -34.1080, lng: -70.4480, fuente: 'aprox.' },
  { k: ['COYA'], nombre: 'Coya', lat: -34.2000, lng: -70.5500, fuente: 'aprox.' },
  { k: ['MACHALI'], nombre: 'Machalí', lat: -34.1800, lng: -70.6500, fuente: 'aprox.' },
  { k: ['RANCAGUA'], nombre: 'Rancagua', lat: -34.1700, lng: -70.7400, fuente: 'aprox.' }
];

// ---------- distancia ----------
const R = 6371;
const rad = (g) => (g * Math.PI) / 180;
export const kmRecta = (a, b) => {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const cacheOsrm = new Map();
/** Kilómetros por camino de cada tramo (OSRM). Devuelve null si no responde. */
const kmCamino = async (pts) => {
  const clave = pts.map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  if (cacheOsrm.has(clave)) return cacheOsrm.get(clave);
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${clave}?overview=false`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (j.code !== 'Ok' || !j.routes?.[0]) return null;
    const legs = j.routes[0].legs.map(l => l.distance / 1000);
    cacheOsrm.set(clave, legs);
    return legs;
  } catch (_) { return null; }
};

// ---------- coordenadas de un nodo (propias o de un nivel superior) ----------
const conGeo = (n) => n && Number.isFinite(n.lat) && Number.isFinite(n.lng);
export const geoDe = (id) => {
  let n = nodo(id);
  while (n) {
    if (conGeo(n)) return { lat: n.lat, lng: n.lng, de: n };
    n = nodo(n.padreId);
  }
  return null;
};
const rutaNombres = (id) => { const l = []; let n = nodo(id); while (n) { l.unshift(n.nombre); n = nodo(n.padreId); } return l; };

export default {
  name: 'RutasView',
  setup() {
    const vista = ref('CALC');   // CALC | REF
    // ---------------- base ----------------
    const baseGuardada = (() => { try { return JSON.parse(localStorage.getItem(LS_BASE) || 'null'); } catch (_) { return null; } })();
    const nodoFrc = computed(() => dbLocaciones.value.find(n => conGeo(n) && /FAST RENTAL|^FRC\b|TALLER FRC|BASE FRC/.test(up(n.nombre))) || null);
    const base = ref(baseGuardada);
    const baseTxt = ref('');
    const baseActual = computed(() => base.value || (nodoFrc.value ? { lat: nodoFrc.value.lat, lng: nodoFrc.value.lng, nombre: nodoFrc.value.nombre } : null));
    const fijarBase = () => {
      const g = parseGeo(baseTxt.value);
      if (!g) return alert('Pega el link de Google Maps de Fast Rental (o las coordenadas "-34.17, -70.74").');
      base.value = { ...g, nombre: 'Fast Rental Chile' };
      try { localStorage.setItem(LS_BASE, JSON.stringify(base.value)); } catch (_) { /* sin espacio */ }
      baseTxt.value = '';
    };
    // ---------------- configuración ----------------
    const cfg = reactive(Object.assign({ vel: 60, factor: 1.35, salida: '08:00', tecnicos: 1, fijoParada: 15, colacion: 0 }, (() => { try { return JSON.parse(localStorage.getItem(LS_CFG) || '{}'); } catch (_) { return {}; } })()));
    watch(cfg, () => { try { localStorage.setItem(LS_CFG, JSON.stringify(cfg)); } catch (_) { /* */ } }, { deep: true });

    // ---------------- actividades (Historial) ----------------
    const actividades = computed(() => {
      const m = new Map();
      dbIntervenciones.value.forEach(r => {
        const min = minutosTrabajo(r); if (!(min > 0)) return;
        const a = actividadDe(r, 'AUTO');
        const tipo = up((dbEquipos.value.find(e => up(e.afi) === up(r.afi)) || {}).tipo);
        if (!m.has(a)) m.set(a, { nombre: a, mins: [], porTipo: {} });
        const g = m.get(a); g.mins.push(min); (g.porTipo[tipo] = g.porTipo[tipo] || []).push(min);
      });
      const prom = (l) => Math.round(l.reduce((s, v) => s + v, 0) / l.length);
      return [...m.values()].map(g => ({ nombre: g.nombre, n: g.mins.length, prom: prom(g.mins), porTipo: Object.fromEntries(Object.entries(g.porTipo).map(([t, l]) => [t, { n: l.length, prom: prom(l) }])) }))
        .sort((a, b) => b.n - a.n);
    });
    const actPorNombre = computed(() => new Map(actividades.value.map(a => [a.nombre, a])));
    const minutosSugeridos = (nombre, afi) => {
      const a = actPorNombre.value.get(nombre); if (!a) return null;
      const tipo = up((dbEquipos.value.find(e => up(e.afi) === up(afi)) || {}).tipo);
      const t = tipo && a.porTipo[tipo];
      return t && t.n >= 2 ? { min: t.prom, txt: `promedio en ${tipo} (${t.n})` } : { min: a.prom, txt: `promedio general (${a.n})` };
    };

    // ---------------- paradas ----------------
    const locaciones = computed(() => dbLocaciones.value.filter(n => n.tipo !== TIPOS.EMPRESA)
      .map(n => ({ id: n.id, tipo: n.tipo, texto: rutaNombres(n.id).join(' › '), geo: geoDe(n.id) }))
      .sort((a, b) => a.texto.localeCompare(b.texto)));
    const buscarLoc = ref('');
    const locVis = computed(() => { const q = up(buscarLoc.value); return q ? locaciones.value.filter(l => up(l.texto).includes(q)).slice(0, 30) : []; });
    const paradas = ref([]);   // { id, locId, texto, acts: [{ nombre, afi, cant, min, sug }] }
    let sec = 1;
    const agregarParada = (l) => { paradas.value.push({ id: sec++, locId: l.id, texto: l.texto, acts: [] }); buscarLoc.value = ''; };
    const quitarParada = (i) => paradas.value.splice(i, 1);
    const moverParada = (i, d) => { const p = paradas.value; const j = i + d; if (j < 0 || j >= p.length) return; [p[i], p[j]] = [p[j], p[i]]; };
    const equiposDe = (p) => { const n = nodo(p.locId); return n ? (n.tipo === TIPOS.LOCACION ? equiposBajo(n.id) : equiposBajo(n.id)) : []; };
    const agregarAct = (p) => p.acts.push({ nombre: '', afi: '', cant: 1, min: 60, sug: '' });
    const sugerir = (a) => { const s = minutosSugeridos(a.nombre, a.afi); if (s) { a.min = s.min; a.sug = s.txt; } else a.sug = 'escrito a mano'; };

    // ---------------- cálculo ----------------
    const tramos = ref([]);   // [{ desde, hasta, km, fuente }]
    const calculando = ref(false);
    const puntos = computed(() => {
      const b = baseActual.value; if (!b) return null;
      const l = [{ nombre: b.nombre || 'Fast Rental', lat: b.lat, lng: b.lng }];
      for (const p of paradas.value) { const g = geoDe(p.locId); if (!g) return null; l.push({ nombre: p.texto.split(' › ').slice(-2).join(' › '), lat: g.lat, lng: g.lng }); }
      l.push({ ...l[0] });
      return l;
    });
    const sinGeo = computed(() => paradas.value.filter(p => !geoDe(p.locId)));
    const recalcular = async () => {
      const pts = puntos.value;
      if (!pts || pts.length < 3) { tramos.value = []; return; }
      calculando.value = true;
      const legs = await kmCamino(pts);
      tramos.value = pts.slice(1).map((p, i) => {
        const recta = kmRecta(pts[i], p);
        const km = legs ? legs[i] : recta * cfg.factor;
        return { desde: pts[i].nombre, hasta: p.nombre, km: Math.round(km * 10) / 10, fuente: legs ? 'camino (OpenStreetMap)' : `línea recta × ${cfg.factor}`, ajuste: null };
      });
      calculando.value = false;
    };
    watch(() => [puntos.value && puntos.value.map(p => p.lat + ',' + p.lng).join('|'), cfg.factor], recalcular, { immediate: true });
    const kmTramo = (t) => (t.ajuste != null && t.ajuste !== '' ? Number(t.ajuste) : t.km);
    const minViaje = (km, vel = cfg.vel) => (vel > 0 ? Math.round((km / vel) * 60) : 0);
    const minActs = (p) => p.acts.reduce((s, a) => s + (Number(a.min) || 0) * (Number(a.cant) || 1), 0);
    const minParada = (p) => Math.ceil(minActs(p) / Math.max(1, Number(cfg.tecnicos) || 1)) + (Number(cfg.fijoParada) || 0);
    const hm = (t) => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : 480; };
    const reloj = (min) => { const d = Math.floor(min / 1440); const x = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}${d ? ` (+${d} día)` : ''}`; };
    const itinerario = computed(() => {
      if (!tramos.value.length || tramos.value.length !== paradas.value.length + 1) return null;
      let t = hm(cfg.salida); const filas = [];
      let viaje = 0, trabajo = 0, km = 0;
      paradas.value.forEach((p, i) => {
        const tr = tramos.value[i], k = kmTramo(tr), mv = minViaje(k);
        filas.push({ tipo: 'VIAJE', texto: `${tr.desde} → ${tr.hasta}`, km: k, min: mv, ini: t, fin: t + mv, fuente: tr.fuente, tramo: tr });
        t += mv; viaje += mv; km += k;
        const mp = minParada(p);
        filas.push({ tipo: 'PARADA', texto: p.texto, min: mp, ini: t, fin: t + mp, parada: p });
        t += mp; trabajo += mp;
      });
      if (Number(cfg.colacion) > 0) { filas.push({ tipo: 'COLACION', texto: 'Colación', min: Number(cfg.colacion), ini: t, fin: t + Number(cfg.colacion) }); t += Number(cfg.colacion); }
      const tr = tramos.value[tramos.value.length - 1], k = kmTramo(tr), mv = minViaje(k);
      filas.push({ tipo: 'VIAJE', texto: `${tr.desde} → Fast Rental (regreso)`, km: k, min: mv, ini: t, fin: t + mv, fuente: tr.fuente, tramo: tr });
      t += mv; viaje += mv; km += k;
      return { filas, viaje, trabajo, km: Math.round(km * 10) / 10, total: t - hm(cfg.salida), llegada: t };
    });
    const comparaVel = computed(() => (itinerario.value ? [30, 40, 50, 60, 70, 80, 90].map(v => ({ v, viaje: itinerario.value.filas.filter(f => f.tipo === 'VIAJE').reduce((s, f) => s + minViaje(f.km, v), 0) })) : []));
    const linkGoogle = computed(() => (puntos.value ? 'https://www.google.com/maps/dir/' + puntos.value.map(p => `${p.lat},${p.lng}`).join('/') : ''));

    // ---------------- referenciar ----------------
    const filtroRef = ref('SIN');   // SIN | TODOS
    const propuestas = reactive({});   // id → { lat, lng, fuente, txt }
    const buscandoRef = ref('');
    const nodosRef = computed(() => dbLocaciones.value
      .filter(n => n.tipo === TIPOS.SECTOR || (n.tipo === TIPOS.LOCACION && !geoDe(n.id)) || (n.tipo === TIPOS.AREA && !conGeo(n)))
      .filter(n => filtroRef.value === 'TODOS' || !conGeo(n))
      .map(n => ({ n, texto: rutaNombres(n.id).join(' › '), hereda: !conGeo(n) && geoDe(n.id) }))
      .sort((a, b) => ({ SECTOR: 0, LOCACION: 1, AREA: 2 }[a.n.tipo] - { SECTOR: 0, LOCACION: 1, AREA: 2 }[b.n.tipo]) || a.texto.localeCompare(b.texto)));
    const conocido = (nombre) => { const q = up(nombre); return LUGARES_CONOCIDOS.find(l => l.k.some(k => q === k || q.startsWith(k + ' ') || q.endsWith(' ' + k) || q.includes(k))) || null; };
    const proponer = async (n) => {
      const c = conocido(n.nombre);
      if (c) { propuestas[n.id] = { lat: c.lat, lng: c.lng, fuente: `${c.nombre} · ${c.fuente}`, txt: `${c.lat}, ${c.lng}` }; return true; }
      buscandoRef.value = n.id;
      try {
        const q = encodeURIComponent(`${n.nombre}, Chile`);
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cl&q=${q}`, { headers: { 'Accept-Language': 'es' } });
        const j = await r.json();
        if (j && j[0]) { const lat = Number(Number(j[0].lat).toFixed(5)), lng = Number(Number(j[0].lon).toFixed(5)); propuestas[n.id] = { lat, lng, fuente: 'OpenStreetMap: ' + String(j[0].display_name).split(',').slice(0, 3).join(','), txt: `${lat}, ${lng}` }; return true; }
        propuestas[n.id] = { lat: null, lng: null, fuente: 'No encontrado: búscalo en Google Maps y pega el link', txt: '' };
      } catch (e) { propuestas[n.id] = { lat: null, lng: null, fuente: 'Sin conexión a OpenStreetMap', txt: '' }; }
      finally { buscandoRef.value = ''; }
      return false;
    };
    const proponerTodos = async () => {
      for (const x of nodosRef.value.filter(x => x.n.tipo === TIPOS.SECTOR && !conGeo(x.n) && !propuestas[x.n.id])) {
        const ok = await proponer(x.n);
        if (!conocido(x.n.nombre)) await new Promise(r => setTimeout(r, 1100));   // OpenStreetMap: 1 búsqueda por segundo
        void ok;
      }
    };
    const linkBuscarGoogle = (x) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.texto.split(' › ').slice(-2).join(' ') + ' Chile')}`;
    const linkVerGoogle = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
    const guardando = ref('');
    const guardarGeo = async (n) => {
      const p = propuestas[n.id]; const g = parseGeo(p?.txt);
      if (!g) return alert('Coordenadas no válidas. Pega el link de Google Maps o "-34.08, -70.45".');
      guardando.value = n.id;
      try {
        const esLink = /^https?:\/\//i.test(String(p.txt).trim());
        await sb(supabaseClient.from(TABLA_LOCACIONES).update({ lat: g.lat, lng: g.lng, maps_url: esLink ? String(p.txt).trim() : null }).eq('id', n.id));
        const x = dbLocaciones.value.find(y => String(y.id) === String(n.id)); if (x) { x.lat = g.lat; x.lng = g.lng; }
        delete propuestas[n.id];
      } catch (e) { alert('No se pudo guardar: ' + errMsg(e)); }
      finally { guardando.value = ''; }
    };
    const editarProp = (n) => { if (!propuestas[n.id]) propuestas[n.id] = { lat: null, lng: null, fuente: 'a mano', txt: conGeo(n) ? `${n.lat}, ${n.lng}` : '' }; };
    const resumenRef = computed(() => {
      const sect = dbLocaciones.value.filter(n => n.tipo === TIPOS.SECTOR);
      const locs = dbLocaciones.value.filter(n => n.tipo === TIPOS.LOCACION);
      return { sectores: sect.length, sectoresOk: sect.filter(conGeo).length, locs: locs.length, locsOk: locs.filter(l => geoDe(l.id)).length };
    });
    onMounted(() => { if (!baseActual.value) vista.value = 'CALC'; });

    return { vista, base, baseTxt, baseActual, nodoFrc, fijarBase, cfg, actividades, buscarLoc, locVis, paradas, agregarParada, quitarParada, moverParada, equiposDe, agregarAct, sugerir,
      tramos, calculando, recalcular, sinGeo, itinerario, comparaVel, linkGoogle, reloj, fmtMin, minParada, minActs, kmTramo,
      filtroRef, propuestas, buscandoRef, nodosRef, proponer, proponerTodos, linkBuscarGoogle, linkVerGoogle, guardando, guardarGeo, editarProp, resumenRef };
  },
  template: /* html */ `
<div class="space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div><h2 class="text-2xl font-black text-slate-800"><i class="fa-solid fa-route text-amber-500 mr-2"></i>Calculador de ruta</h2>
      <p class="text-xs text-slate-500">Cuánto se demoran los mecánicos en una salida: viaje desde Fast Rental, actividades y regreso.</p></div>
    <div class="flex bg-slate-100 rounded-xl p-1 text-xs font-bold">
      <button @click="vista = 'CALC'" :class="['px-3 py-1.5 rounded-lg', vista === 'CALC' ? 'bg-white shadow text-slate-800' : 'text-slate-500']"><i class="fa-solid fa-calculator mr-1"></i>Calcular</button>
      <button @click="vista = 'REF'" :class="['px-3 py-1.5 rounded-lg', vista === 'REF' ? 'bg-white shadow text-slate-800' : 'text-slate-500']"><i class="fa-solid fa-map-location-dot mr-1"></i>Referenciar lugares <span class="ml-1 px-1.5 rounded bg-amber-100 text-amber-800">{{ resumenRef.sectoresOk }}/{{ resumenRef.sectores }}</span></button>
    </div>
  </div>

  <!-- ===================== CALCULAR ===================== -->
  <template v-if="vista === 'CALC'">
    <div class="grid lg:grid-cols-3 gap-4">
      <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-2 text-xs">
        <div class="font-black uppercase text-slate-600"><i class="fa-solid fa-warehouse text-amber-600 mr-1"></i>Punto de partida</div>
        <div v-if="baseActual" class="flex items-center gap-2"><span class="font-bold text-slate-800">{{ baseActual.nombre || 'Fast Rental Chile' }}</span><span class="font-mono text-slate-500">{{ baseActual.lat.toFixed(5) }}, {{ baseActual.lng.toFixed(5) }}</span>
          <a :href="'https://www.google.com/maps/search/?api=1&query=' + baseActual.lat + ',' + baseActual.lng" target="_blank" class="text-blue-700 font-bold">Ver</a></div>
        <p v-else class="text-rose-700 font-bold">Falta la ubicación de Fast Rental Chile.</p>
        <div class="flex gap-1"><input v-model="baseTxt" class="flex-1 border rounded-lg px-2 py-1.5" placeholder="Link de Google Maps de Fast Rental o -34.17, -70.74"><button @click="fijarBase" class="px-3 rounded-lg bg-slate-800 text-white font-bold">{{ baseActual ? 'Cambiar' : 'Fijar' }}</button></div>
        <p class="text-[10px] text-slate-400">Se guarda en este navegador.</p>
      </div>
      <div class="bg-white rounded-2xl border shadow-sm p-4 text-xs lg:col-span-2">
        <div class="font-black uppercase text-slate-600 mb-2"><i class="fa-solid fa-sliders text-amber-600 mr-1"></i>Supuestos</div>
        <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
          <label class="block md:col-span-3"><span class="font-bold text-slate-600">Velocidad promedio: <b class="text-lg text-slate-900">{{ cfg.vel }} km/h</b></span>
            <input type="range" min="15" max="110" step="5" v-model.number="cfg.vel" class="w-full accent-amber-500"></label>
          <label class="block"><span class="font-bold text-slate-600">Hora de salida</span><input type="time" v-model="cfg.salida" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
          <label class="block"><span class="font-bold text-slate-600">Técnicos en la cuadrilla</span><input type="number" min="1" v-model.number="cfg.tecnicos" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
          <label class="block"><span class="font-bold text-slate-600">Tiempo fijo por parada (min)</span><input type="number" min="0" v-model.number="cfg.fijoParada" class="mt-1 w-full border rounded-lg px-2 py-1.5" title="Control de acceso, charla, permisos, estacionar…"></label>
          <label class="block"><span class="font-bold text-slate-600">Colación (min)</span><input type="number" min="0" v-model.number="cfg.colacion" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
          <label class="block"><span class="font-bold text-slate-600">Factor de camino (sin ruta)</span><input type="number" min="1" step="0.05" v-model.number="cfg.factor" class="mt-1 w-full border rounded-lg px-2 py-1.5" title="Si OpenStreetMap no tiene el camino: km en línea recta × este factor"></label>
        </div>
      </div>
    </div>

    <!-- Paradas -->
    <div class="bg-white rounded-2xl border shadow-sm p-4 space-y-3 text-xs">
      <div class="flex items-center justify-between"><div class="font-black uppercase text-slate-600"><i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>Lugares a visitar (en orden)</div></div>
      <div class="relative">
        <input v-model="buscarLoc" class="w-full border-2 border-amber-300 rounded-xl px-3 py-2 text-sm" placeholder="Buscar locación, sector o área (ej. Colón, Área Alta, Sewell)…">
        <div v-if="locVis.length" class="absolute z-20 left-0 right-0 bg-white border rounded-xl shadow-xl mt-1 max-h-72 overflow-y-auto">
          <button v-for="l in locVis" :key="l.id" @click="agregarParada(l)" class="w-full text-left px-3 py-2 hover:bg-amber-50 border-b flex items-center gap-2">
            <span class="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{{ l.tipo }}</span><span class="flex-1">{{ l.texto }}</span>
            <span v-if="l.geo" class="text-emerald-700 text-[10px]"><i class="fa-solid fa-location-crosshairs"></i> {{ l.geo.de.id === l.id ? 'propia' : 'de ' + l.geo.de.nombre }}</span>
            <span v-else class="text-rose-600 text-[10px] font-bold">sin ubicación</span>
          </button>
        </div>
      </div>
      <p v-if="!paradas.length" class="text-center text-slate-400 py-4">Agrega uno o más lugares. La ruta sale de Fast Rental, pasa por ellos en este orden y vuelve.</p>
      <div v-for="(p, i) in paradas" :key="p.id" class="border rounded-xl p-3 space-y-2">
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-full bg-rose-500 text-white font-black flex items-center justify-center">{{ i + 1 }}</span>
          <b class="flex-1 text-slate-800">{{ p.texto }}</b>
          <span v-if="sinGeo.includes(p)" class="text-rose-600 font-bold">Sin ubicación → <button @click="vista = 'REF'" class="underline">referenciar</button></span>
          <span class="font-mono text-slate-600">{{ fmtMin(minParada(p)) }}</span>
          <button @click="moverParada(i, -1)" class="px-1 text-slate-400"><i class="fa-solid fa-arrow-up"></i></button><button @click="moverParada(i, 1)" class="px-1 text-slate-400"><i class="fa-solid fa-arrow-down"></i></button>
          <button @click="quitarParada(i)" class="px-1 text-rose-600"><i class="fa-solid fa-trash"></i></button>
        </div>
        <table class="w-full" v-if="p.acts.length">
          <thead class="text-[10px] uppercase text-slate-400"><tr><th class="text-left">Actividad</th><th class="text-left w-40">Equipo (opcional)</th><th class="w-16">Cant.</th><th class="w-24">Min c/u</th><th class="text-left">Base del tiempo</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(a, k) in p.acts" :key="k">
              <td class="pr-1 py-0.5"><input v-model="a.nombre" @change="sugerir(a)" :list="'acts-dl'" class="w-full border rounded-lg px-2 py-1" placeholder="Mantención 250, inspección, cambio de correa…"></td>
              <td class="pr-1"><input v-model="a.afi" @change="sugerir(a)" :list="'eq-dl-' + p.id" class="w-full border rounded-lg px-2 py-1" placeholder="AFI"></td>
              <td class="pr-1"><input type="number" min="1" v-model.number="a.cant" class="w-full border rounded-lg px-2 py-1 text-center"></td>
              <td class="pr-1"><input type="number" min="0" v-model.number="a.min" class="w-full border rounded-lg px-2 py-1 text-center font-mono"></td>
              <td class="text-[10px] text-slate-500">{{ a.sug }}</td>
              <td><button @click="p.acts.splice(k, 1)" class="text-rose-600 px-1"><i class="fa-solid fa-xmark"></i></button></td>
            </tr>
          </tbody>
        </table>
        <datalist :id="'eq-dl-' + p.id"><option v-for="e in equiposDe(p)" :key="e.afi" :value="e.afi">{{ e.tipo }} {{ e.marca }}</option></datalist>
        <button @click="agregarAct(p)" class="text-amber-700 font-bold"><i class="fa-solid fa-plus mr-1"></i>Agregar actividad <span v-if="equiposDe(p).length" class="text-slate-400 font-normal">· {{ equiposDe(p).length }} equipo(s) en este lugar</span></button>
      </div>
      <datalist id="acts-dl"><option v-for="a in actividades" :key="a.nombre" :value="a.nombre">{{ fmtMin(a.prom) }} · {{ a.n }} registros</option></datalist>
    </div>

    <!-- Resultado -->
    <div v-if="itinerario" class="bg-white rounded-2xl border shadow-sm p-4 space-y-4 text-xs">
      <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div class="rounded-xl bg-slate-800 text-white p-3"><div class="text-[10px] uppercase opacity-70">Total salida</div><div class="text-2xl font-black">{{ fmtMin(itinerario.total) }}</div></div>
        <div class="rounded-xl bg-sky-50 border border-sky-200 p-3"><div class="text-[10px] uppercase text-sky-700">Viaje (ida + vuelta)</div><div class="text-xl font-black text-sky-900">{{ fmtMin(itinerario.viaje) }}</div><div class="text-sky-700">{{ itinerario.km }} km a {{ cfg.vel }} km/h</div></div>
        <div class="rounded-xl bg-amber-50 border border-amber-200 p-3"><div class="text-[10px] uppercase text-amber-700">En terreno</div><div class="text-xl font-black text-amber-900">{{ fmtMin(itinerario.trabajo) }}</div><div class="text-amber-700">{{ cfg.tecnicos }} técnico(s)</div></div>
        <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><div class="text-[10px] uppercase text-emerald-700">Salida → regreso</div><div class="text-xl font-black text-emerald-900">{{ cfg.salida }} → {{ reloj(itinerario.llegada) }}</div></div>
        <a :href="linkGoogle" target="_blank" class="rounded-xl border-2 border-blue-200 p-3 flex flex-col items-center justify-center text-blue-700 font-bold hover:bg-blue-50"><i class="fa-solid fa-map text-xl"></i>Ver ruta en Google Maps</a>
      </div>
      <p v-if="itinerario.total > 720" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2 font-bold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>La salida dura más de 12 horas: conviene repartir en 2 días o 2 cuadrillas.</p>
      <table class="w-full">
        <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2 w-24">Hora</th><th class="p-2 text-left">Etapa</th><th class="p-2 w-24">Km</th><th class="p-2 w-28">Tiempo</th><th class="p-2 text-left">Nota</th></tr></thead>
        <tbody>
          <tr v-for="(f, i) in itinerario.filas" :key="i" :class="['border-t', f.tipo === 'VIAJE' ? 'bg-sky-50/40' : f.tipo === 'COLACION' ? 'bg-slate-50' : '']">
            <td class="p-2 font-mono text-center">{{ reloj(f.ini) }}–{{ reloj(f.fin) }}</td>
            <td class="p-2"><i :class="['fa-solid mr-1', f.tipo === 'VIAJE' ? 'fa-truck-pickup text-sky-600' : f.tipo === 'COLACION' ? 'fa-utensils text-slate-500' : 'fa-screwdriver-wrench text-amber-600']"></i>{{ f.texto }}
              <div v-if="f.parada && f.parada.acts.length" class="text-[10px] text-slate-500 pl-5">{{ f.parada.acts.map(a => (a.cant > 1 ? a.cant + '× ' : '') + (a.nombre || 'actividad') + (a.afi ? ' (AFI ' + a.afi + ')' : '')).join(' · ') }}</div></td>
            <td class="p-2 text-center"><input v-if="f.tramo" v-model="f.tramo.ajuste" :placeholder="String(f.tramo.km)" class="w-16 border rounded px-1 text-center" title="Corrige los km si conoces el camino"></td>
            <td class="p-2 text-center font-bold">{{ fmtMin(f.min) }}</td>
            <td class="p-2 text-[10px] text-slate-500">{{ f.fuente || (f.parada ? fmtMin(minActs(f.parada)) + ' de actividades' + (cfg.tecnicos > 1 ? ' ÷ ' + cfg.tecnicos + ' técnicos' : '') + ' + ' + cfg.fijoParada + ' min fijo' : '') }}</td>
          </tr>
        </tbody>
      </table>
      <div>
        <div class="font-black uppercase text-slate-600 mb-1">Viaje según velocidad</div>
        <div class="grid grid-cols-4 md:grid-cols-7 gap-2">
          <button v-for="c in comparaVel" :key="c.v" @click="cfg.vel = c.v" :class="['rounded-lg border p-2 text-center', c.v === cfg.vel ? 'border-amber-500 bg-amber-50' : '']"><div class="font-bold">{{ c.v }} km/h</div><div class="text-slate-600">{{ fmtMin(c.viaje) }}</div><div class="text-[10px] text-slate-400">total {{ fmtMin(itinerario.total - itinerario.viaje + c.viaje) }}</div></button>
        </div>
      </div>
      <p class="text-[10px] text-slate-400">Km por camino con OpenStreetMap (si no tiene el camino: línea recta × factor). Tiempo de viaje = km ÷ velocidad. Minutos de cada actividad = promedio del Historial (por tipo de equipo si se elige un AFI con 2+ registros), editable. Puedes corregir los km de cada tramo.</p>
    </div>
    <div v-else-if="paradas.length" class="bg-white rounded-2xl border p-6 text-center text-slate-500 text-sm">
      <span v-if="calculando"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Calculando ruta…</span>
      <span v-else-if="!baseActual">Fija primero el punto de partida (Fast Rental).</span>
      <span v-else-if="sinGeo.length">Hay lugares sin ubicación. Ve a <button @click="vista = 'REF'" class="text-blue-700 font-bold underline">Referenciar lugares</button>.</span>
    </div>
  </template>

  <!-- ===================== REFERENCIAR ===================== -->
  <div v-else class="bg-white rounded-2xl border shadow-sm p-4 space-y-3 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-slate-600 max-w-3xl">Se referencia por el <b>SECTOR</b> (3er nivel, ej. <b>COLÓN</b>): la empresa y el área son muy generales y la locación muy específica. Las locaciones sin coordenadas usan las de su sector. Revisa cada propuesta con <b>Ver</b> (Google Maps) antes de guardar; si no aparece, búscalo en Google Maps y pega el link.</p>
      <div class="flex items-center gap-2">
        <select v-model="filtroRef" class="border rounded-lg px-2 py-1.5 font-bold"><option value="SIN">Solo sin ubicación</option><option value="TODOS">Todos los sectores</option></select>
        <button @click="proponerTodos" :disabled="!!buscandoRef" class="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-bold disabled:opacity-50"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>Proponer todos los sectores</button>
      </div>
    </div>
    <div class="flex gap-3 text-[11px]"><span class="px-2 py-1 rounded bg-slate-100">Sectores con ubicación: <b>{{ resumenRef.sectoresOk }} / {{ resumenRef.sectores }}</b></span><span class="px-2 py-1 rounded bg-slate-100">Locaciones con ubicación (propia o del sector): <b>{{ resumenRef.locsOk }} / {{ resumenRef.locs }}</b></span></div>
    <table class="w-full">
      <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2 w-20">Nivel</th><th class="p-2 text-left">Lugar</th><th class="p-2 text-left">Ubicación actual</th><th class="p-2 text-left w-[36%]">Propuesta</th><th class="p-2 w-40"></th></tr></thead>
      <tbody>
        <tr v-for="x in nodosRef" :key="x.n.id" class="border-t align-top">
          <td class="p-2"><span class="text-[9px] font-black px-1.5 py-0.5 rounded" :class="x.n.tipo === 'SECTOR' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'">{{ x.n.tipo }}</span></td>
          <td class="p-2"><b>{{ x.n.nombre }}</b><div class="text-[10px] text-slate-400">{{ x.texto }}</div></td>
          <td class="p-2"><span v-if="x.n.lat != null" class="font-mono text-emerald-700">{{ x.n.lat }}, {{ x.n.lng }}</span><span v-else-if="x.hereda" class="text-slate-500">usa la de {{ x.hereda.de.nombre }}</span><span v-else class="text-rose-600 font-bold">sin ubicación</span></td>
          <td class="p-2">
            <template v-if="propuestas[x.n.id]">
              <input v-model="propuestas[x.n.id].txt" class="w-full border rounded-lg px-2 py-1 font-mono" placeholder="Link de Google Maps o -34.08, -70.45">
              <div class="text-[10px] text-slate-500 mt-0.5">{{ propuestas[x.n.id].fuente }}</div>
            </template>
          </td>
          <td class="p-2 whitespace-nowrap text-right">
            <button v-if="!propuestas[x.n.id]" @click="proponer(x.n)" :disabled="buscandoRef === x.n.id" class="px-2 py-1 rounded border font-bold text-amber-700"><i :class="['fa-solid', buscandoRef === x.n.id ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles']"></i> Proponer</button>
            <button v-if="!propuestas[x.n.id]" @click="editarProp(x.n)" class="px-2 py-1 rounded border font-bold text-slate-600 ml-1"><i class="fa-solid fa-pen"></i></button>
            <template v-else>
              <a v-if="propuestas[x.n.id].lat != null" :href="linkVerGoogle(propuestas[x.n.id])" target="_blank" class="px-2 py-1 rounded border font-bold text-blue-700">Ver</a>
              <a :href="linkBuscarGoogle(x)" target="_blank" class="px-2 py-1 rounded border font-bold text-blue-700 ml-1" title="Buscar en Google Maps"><i class="fa-brands fa-google"></i></a>
              <button @click="guardarGeo(x.n)" :disabled="guardando === x.n.id" class="px-2 py-1 rounded bg-emerald-600 text-white font-bold ml-1">Guardar</button>
            </template>
          </td>
        </tr>
        <tr v-if="!nodosRef.length"><td colspan="5" class="p-6 text-center text-slate-400">Todos los sectores tienen ubicación.</td></tr>
      </tbody>
    </table>
  </div>
</div>`
};
