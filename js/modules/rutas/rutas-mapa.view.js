// =====================================================================
// <rutas-mapa>: mapa de rutas con REPRODUCCIÓN del trayecto (2026-12-02)
// Leaflet (se carga solo la primera vez), capas Calles / Satélite / Relieve, trazado por camino,
// paradas numeradas, camioneta animada (vista desde arriba, gira según el rumbo) y panel con la
// camioneta de lado (ruedas girando en viaje, herramientas al trabajar). Varias rutas a la vez
// (Rutas del día): cada camioneta con su color, todas con el mismo reloj.
// props.rutas: [{ id, nombre, color, puntos:[{lat,lng,nombre}], it: itinerarioDe(...) }]
// =====================================================================
import { reloj } from './rutas.core.js';
const { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;

let cargaLeaflet = null;
export const cargarLeaflet = () => {
  if (window.L) return Promise.resolve(window.L);
  if (cargaLeaflet) return cargaLeaflet;
  cargaLeaflet = new Promise((ok, mal) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => ok(window.L); s.onerror = () => { cargaLeaflet = null; mal(new Error('No se pudo cargar el mapa (sin internet?)')); }; document.head.appendChild(s);
  });
  return cargaLeaflet;
};

/** Camioneta vista desde arriba (apunta hacia arriba; se rota con el rumbo). */
export const svgArriba = (color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 64" width="26" height="42">
  <rect x="5" y="3" width="30" height="58" rx="9" fill="${color}" stroke="#0f172a" stroke-width="2"/>
  <rect x="9" y="12" width="22" height="11" rx="3" fill="#bfdbfe" stroke="#0f172a" stroke-width="1.2"/>
  <rect x="9" y="24" width="22" height="9" rx="2" fill="#fff" opacity=".9"/>
  <rect x="9" y="35" width="22" height="22" rx="2" fill="#0f172a" opacity=".35"/>
  <rect x="11" y="37" width="18" height="18" rx="1.5" fill="none" stroke="#fff" stroke-width="1" opacity=".6"/>
  <rect x="7" y="4" width="7" height="3" rx="1" fill="#fef08a"/><rect x="26" y="4" width="7" height="3" rx="1" fill="#fef08a"/>
  <rect x="7" y="58" width="7" height="2.5" rx="1" fill="#ef4444"/><rect x="26" y="58" width="7" height="2.5" rx="1" fill="#ef4444"/>
  <rect x="2" y="13" width="3" height="5" rx="1" fill="#0f172a"/><rect x="35" y="13" width="3" height="5" rx="1" fill="#0f172a"/></svg>`;
/** Camioneta de lado (panel). Las ruedas giran con la clase .rueda-gira. */
export const svgLado = (color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100" class="w-full h-full">
  <path d="M14 66 L14 44 Q14 38 20 38 L96 38 L118 14 Q122 10 128 10 L160 10 Q168 10 172 18 L186 40 L202 44 Q210 46 210 54 L210 66 Z" fill="${color}" stroke="#0f172a" stroke-width="3"/>
  <path d="M124 18 L158 18 Q162 18 164 22 L174 40 L112 40 Z" fill="#bfdbfe" stroke="#0f172a" stroke-width="2.5"/>
  <line x1="142" y1="18" x2="142" y2="40" stroke="#0f172a" stroke-width="2.5"/>
  <rect x="14" y="46" width="98" height="5" fill="#0f172a" opacity=".25"/>
  <text x="56" y="62" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="15" fill="#fff" stroke="#0f172a" stroke-width=".6">FRC</text>
  <rect x="200" y="48" width="9" height="6" rx="2" fill="#fef08a"/><rect x="14" y="48" width="6" height="8" rx="1" fill="#ef4444"/>
  <rect x="100" y="4" width="22" height="4" rx="2" fill="#f59e0b"/>
  <g class="rueda" style="transform-origin:54px 70px"><circle cx="54" cy="70" r="17" fill="#0f172a"/><circle cx="54" cy="70" r="8" fill="#cbd5e1"/><path d="M54 56 V84 M40 70 H68" stroke="#64748b" stroke-width="3"/></g>
  <g class="rueda" style="transform-origin:170px 70px"><circle cx="170" cy="70" r="17" fill="#0f172a"/><circle cx="170" cy="70" r="8" fill="#cbd5e1"/><path d="M170 56 V84 M156 70 H184" stroke="#64748b" stroke-width="3"/></g></svg>`;

const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180));
const rumbo = (a, b) => { const y = Math.sin((b[1] - a[1]) * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180); const x = Math.cos(a[0] * Math.PI / 180) * Math.sin(b[0] * Math.PI / 180) - Math.sin(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.cos((b[1] - a[1]) * Math.PI / 180); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; };
/** Punto a una fracción f del trazado (+ rumbo y los puntos recorridos). */
const enTrazado = (coords, f) => {
  if (!coords || coords.length < 2) return { p: coords?.[0], ang: 0, hecho: coords || [] };
  if (!coords._acc) { const acc = [0]; for (let i = 1; i < coords.length; i++) acc.push(acc[i - 1] + dist(coords[i - 1], coords[i])); coords._acc = acc; }
  const acc = coords._acc, L = acc[acc.length - 1] || 1, d = Math.max(0, Math.min(1, f)) * L;
  let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
  const seg = acc[i] - acc[i - 1] || 1, t = (d - acc[i - 1]) / seg;
  const p = [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t];
  return { p, ang: rumbo(coords[i - 1], coords[i]), hecho: [...coords.slice(0, i), p], kmHecho: null };
};

export default {
  name: 'RutasMapa',
  props: { rutas: { type: Array, default: () => [] }, alto: { type: String, default: '520px' } },
  setup(props) {
    const div = ref(null), error = ref(''), listo = ref(false);
    const capa = ref('CALLES'), jugando = ref(false), vel = ref(10), seguir = ref(true);
    const t = ref(0);   // minutos absolutos desde las 00:00 del reloj
    let L = null, mapa = null, grupo = null, capas = {}, objs = [], raf = 0, ultimo = 0;
    const validas = computed(() => props.rutas.filter(r => r.it && r.puntos));
    const tIni = computed(() => Math.min(...validas.value.map(r => r.it.salida), 24 * 60));
    const tFin = computed(() => Math.max(...validas.value.map(r => r.it.llegada), 0));
    const estado = (r) => {
      const rel = t.value - r.it.salida;
      if (rel <= 0) return { tipo: 'BASE', txt: 'En Fast Rental (por salir)', p: r.puntos[0], ang: 0, f: 0 };
      if (rel >= r.it.total) return { tipo: 'FIN', txt: 'De vuelta en Fast Rental', p: r.puntos[0], ang: 0, f: 1 };
      const e = r.it.ev.find(x => rel >= x.ini && rel < x.fin) || r.it.ev[r.it.ev.length - 1];
      const f = (rel - e.ini) / Math.max(1, e.fin - e.ini);
      if (e.tipo === 'VIAJE') { const q = enTrazado(e.coords, f); return { tipo: 'VIAJE', txt: e.texto, p: { lat: q.p[0], lng: q.p[1] }, ang: q.ang, f, ev: e, hecho: q.hecho, resta: e.fin - rel }; }
      return { tipo: 'PARADA', txt: e.texto, p: { lat: e.pos[0], lng: e.pos[1] }, ang: 0, f, ev: e, resta: e.fin - rel };
    };
    const estados = computed(() => validas.value.map(r => ({ r, e: estado(r) })));

    const icono = (r, ang) => L.divIcon({ className: '', iconSize: [26, 42], iconAnchor: [13, 21], html: `<div style="transform:rotate(${ang}deg);transition:transform .25s;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))">${svgArriba(r.color)}</div>` });
    const pin = (txt, color, base, dx = 0) => L.divIcon({ className: '', iconSize: base ? [34, 34] : [26, 26], iconAnchor: base ? [17, 17] : [13 - dx, 13],
      html: base ? `<div style="width:34px;height:34px;border-radius:10px;background:#0f172a;border:3px solid #35ff69;display:flex;align-items:center;justify-content:center;color:#35ff69;font-size:15px;box-shadow:0 2px 6px rgba(0,0,0,.4)"><i class="fa-solid fa-warehouse"></i></div>`
        : `<div style="width:26px;height:26px;border-radius:50%;background:${color};border:3px solid #fff;color:#fff;font:900 12px Arial;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 5px rgba(0,0,0,.4)">${txt}</div>` });

    const dibujar = () => {
      if (!mapa) return;
      grupo.clearLayers(); objs = [];
      const limites = [];
      validas.value.forEach(r => {
        const todo = r.it.ev.filter(e => e.tipo === 'VIAJE').flatMap(e => e.coords);
        L.polyline(todo, { color: '#0f172a', weight: 8, opacity: 0.25 }).addTo(grupo);
        L.polyline(todo, { color: r.color, weight: 4, opacity: 0.55, dashArray: '8 8' }).addTo(grupo);
        const hecho = L.polyline([], { color: r.color, weight: 6, opacity: 0.95 }).addTo(grupo);
        const vistos = {};
        r.puntos.slice(1, -1).forEach((p, i) => {
          const kk = p.lat.toFixed(5) + ',' + p.lng.toFixed(5); const dx = (vistos[kk] = (vistos[kk] ?? -1) + 1) * 24;   // mismo lugar: los números quedan uno al lado del otro
          const pa = r.it.filas.find(f => f.tipo === 'PARADA' && f.n === i + 1);
          L.marker([p.lat, p.lng], { icon: pin(i + 1, r.color, false, dx) }).addTo(grupo)
            .bindTooltip(`<b>${i + 1}. ${p.nombre}</b>${validas.value.length > 1 ? '<br>' + r.nombre : ''}${pa ? `<br>${reloj(pa.ini)}–${reloj(pa.fin)}` : ''}${pa && pa.parada.acts.length ? '<br><span style="color:#64748b">' + pa.parada.acts.map(a => (a.nombre || 'actividad') + (a.afi ? ' · AFI ' + a.afi : '')).join('<br>') + '</span>' : ''}`, { direction: 'top', offset: [0, -12] });
        });
        const camion = L.marker([r.puntos[0].lat, r.puntos[0].lng], { icon: icono(r, 0), zIndexOffset: 1000 }).addTo(grupo).bindTooltip(r.nombre, { permanent: validas.value.length > 1, direction: 'right', offset: [14, 0], className: 'font-bold' });
        objs.push({ r, hecho, camion, ang: null });
        todo.forEach(c => limites.push(c));
      });
      const b0 = validas.value[0]?.puntos[0];
      if (b0) { L.marker([b0.lat, b0.lng], { icon: pin('', '', true), zIndexOffset: 500 }).addTo(grupo).bindTooltip('<b>Fast Rental Chile</b><br>Punto de partida', { direction: 'top', offset: [0, -16] }); limites.push([b0.lat, b0.lng]); }
      if (limites.length) mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 14 });
      t.value = Math.max(tIni.value, Math.min(t.value, tFin.value)) || tIni.value;
      mover();
    };
    const mover = () => {
      if (!mapa) return;
      objs.forEach(o => {
        const e = estado(o.r);
        o.camion.setLatLng([e.p.lat, e.p.lng]);
        const ang = Math.round(e.ang / 5) * 5;
        if (ang !== o.ang) { o.camion.setIcon(icono(o.r, ang)); o.ang = ang; }
        // recorrido hecho
        const rel = t.value - o.r.it.salida; const pts = [];
        o.r.it.ev.filter(x => x.tipo === 'VIAJE').forEach(x => { if (rel >= x.fin) pts.push(...x.coords); else if (rel > x.ini && e.hecho) pts.push(...e.hecho); });
        o.hecho.setLatLngs(pts);
      });
      if (seguir.value && jugando.value && objs.length === 1) { const e = estado(objs[0].r); mapa.panTo([e.p.lat, e.p.lng], { animate: false }); }
    };
    const paso = (ts) => {
      if (!jugando.value) return;
      const dt = ultimo ? (ts - ultimo) / 1000 : 0; ultimo = ts;
      t.value = Math.min(tFin.value, t.value + dt * vel.value);
      if (t.value >= tFin.value) jugando.value = false;
      raf = requestAnimationFrame(paso);
    };
    const play = () => { if (t.value >= tFin.value) t.value = tIni.value; jugando.value = true; ultimo = 0; if (seguir.value && objs.length === 1) mapa.setZoom(Math.max(mapa.getZoom(), 13)); raf = requestAnimationFrame(paso); };
    const pausa = () => { jugando.value = false; cancelAnimationFrame(raf); };
    const reiniciar = () => { pausa(); t.value = tIni.value; dibujar(); };
    watch(t, mover);
    watch(capa, (c) => { if (!mapa) return; Object.values(capas).forEach(x => mapa.removeLayer(x)); capas[c].addTo(mapa); });
    watch(() => props.rutas, () => nextTick(dibujar), { deep: false });

    onMounted(async () => {
      try {
        L = await cargarLeaflet();
        mapa = L.map(div.value, { zoomControl: true, attributionControl: true }).setView([-34.17, -70.6], 10);
        capas = {
          CALLES: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
          SATELITE: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imágenes © Esri' }),
          RELIEVE: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenTopoMap (CC-BY-SA)' })
        };
        capas[capa.value].addTo(mapa);
        grupo = L.layerGroup().addTo(mapa);
        listo.value = true;
        t.value = tIni.value;
        dibujar();
      } catch (e) { error.value = e.message; }
    });
    onBeforeUnmount(() => { pausa(); if (mapa) mapa.remove(); });
    const lado = (r) => svgLado(r.color);
    const fmt = (m) => (m == null ? '' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);
    return { div, error, listo, capa, jugando, vel, seguir, t, tIni, tFin, estados, play, pausa, reiniciar, reloj, lado, fmt, validas };
  },
  template: `
  <div class="rounded-2xl overflow-hidden border shadow-sm bg-slate-900">
    <style>.rueda-gira .rueda{animation:rgira .5s linear infinite}@keyframes rgira{to{transform:rotate(360deg)}}.cam-bote{animation:cbote .35s ease-in-out infinite alternate}@keyframes cbote{to{transform:translateY(-2px)}}.leaflet-container{font-family:inherit}</style>
    <div class="relative">
      <div ref="div" :style="{ height: alto }" class="w-full bg-slate-200"></div>
      <div v-if="error" class="absolute inset-0 flex items-center justify-center bg-slate-100 text-rose-700 font-bold text-sm">{{ error }}</div>
      <div class="absolute top-3 right-3 z-[500] flex bg-white/95 rounded-lg shadow text-[11px] font-bold overflow-hidden">
        <button v-for="c in [['CALLES','Calles','fa-road'],['SATELITE','Satélite','fa-satellite'],['RELIEVE','Relieve','fa-mountain']]" :key="c[0]" @click="capa = c[0]" :class="['px-2.5 py-1.5', capa === c[0] ? 'bg-slate-800 text-white' : 'text-slate-600']"><i :class="['fa-solid mr-1', c[2]]"></i>{{ c[1] }}</button>
      </div>
      <div v-if="validas.length" class="absolute top-3 left-14 z-[500] bg-slate-900/90 text-white rounded-xl px-3 py-1.5 shadow-lg">
        <div class="text-[9px] uppercase tracking-widest text-slate-400">Hora simulada</div><div class="text-2xl font-black font-mono leading-none text-[#35ff69]">{{ reloj(t) }}</div>
      </div>
    </div>
    <!-- controles -->
    <div v-if="validas.length" class="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center gap-3 text-xs">
      <button @click="jugando ? pausa() : play()" class="w-10 h-10 rounded-full bg-[#35ff69] text-slate-900 text-lg flex items-center justify-center shadow"><i :class="['fa-solid', jugando ? 'fa-pause' : 'fa-play']"></i></button>
      <button @click="reiniciar" class="w-8 h-8 rounded-full bg-slate-700" title="Volver al inicio"><i class="fa-solid fa-backward-step"></i></button>
      <span class="font-mono">{{ reloj(tIni) }}</span>
      <input type="range" :min="tIni" :max="tFin" step="1" v-model.number="t" class="flex-1 min-w-40 accent-[#35ff69]">
      <span class="font-mono">{{ reloj(tFin) }}</span>
      <label class="flex items-center gap-1">Velocidad<select v-model.number="vel" class="bg-slate-700 rounded px-1 py-1"><option :value="1">1 min/s</option><option :value="5">5 min/s</option><option :value="10">10 min/s</option><option :value="20">20 min/s</option><option :value="40">40 min/s</option></select></label>
      <label v-if="validas.length === 1" class="flex items-center gap-1"><input type="checkbox" v-model="seguir" class="accent-[#35ff69]">Seguir camioneta</label>
    </div>
    <!-- estado de cada camioneta -->
    <div v-if="validas.length" class="grid gap-2 p-3 bg-slate-800" :class="validas.length > 1 ? 'md:grid-cols-2 xl:grid-cols-3' : ''">
      <div v-for="x in estados" :key="x.r.id" class="bg-white rounded-xl p-3 flex items-center gap-3">
        <div :class="['w-28 h-14 shrink-0', x.e.tipo === 'VIAJE' ? 'rueda-gira cam-bote' : '']" v-html="lado(x.r)"></div>
        <div class="flex-1 min-w-0 text-xs">
          <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full" :style="{ background: x.r.color }"></span><b class="text-slate-800">{{ x.r.nombre }}</b>
            <span :class="['ml-auto text-[9px] font-black px-1.5 py-0.5 rounded', x.e.tipo === 'VIAJE' ? 'bg-sky-100 text-sky-800' : x.e.tipo === 'PARADA' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600']">{{ x.e.tipo === 'VIAJE' ? 'EN VIAJE' : x.e.tipo === 'PARADA' ? 'TRABAJANDO' : x.e.tipo === 'FIN' ? 'TERMINÓ' : 'EN BASE' }}</span></div>
          <div class="text-slate-700 truncate"><i v-if="x.e.tipo === 'PARADA'" class="fa-solid fa-screwdriver-wrench text-amber-600 mr-1"></i>{{ x.e.txt }}</div>
          <div v-if="x.e.tipo === 'PARADA' && x.e.ev.acts && x.e.ev.acts.length" class="text-[10px] text-slate-500 truncate">{{ x.e.ev.acts.map(a => (a.nombre || 'actividad') + (a.afi ? ' · AFI ' + a.afi : '')).join(' · ') }}</div>
          <div v-if="x.e.resta != null" class="h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden"><div class="h-full" :style="{ width: (x.e.f * 100) + '%', background: x.r.color }"></div></div>
          <div v-if="x.e.resta != null" class="text-[10px] text-slate-400 mt-0.5">faltan {{ fmt(x.e.resta) }} para {{ x.e.tipo === 'VIAJE' ? 'llegar' : 'terminar' }} · regreso {{ reloj(x.r.it.llegada) }}</div>
        </div>
      </div>
    </div>
    <div v-else class="p-4 text-center text-slate-400 text-xs bg-slate-800">Arma una ruta para verla en el mapa.</div>
  </div>`
};
