// =====================================================================
// OPERACIONES · RUTAS DE MECÁNICOS (2026-12-02)
// Pestañas: SIMULADOR (prueba, no guarda) · REGISTRAR RUTA (por día: se eligen las camionetas y se
// arma la ruta de cada una → bd_rutas) · RUTAS DEL DÍA (informe + mapa de todas, imprimible) ·
// REFERENCIAR LUGARES (coordenadas por sector).
// Núcleo: rutas.core.js · mapa con reproducción: rutas-mapa.view.js · editor: rutas-editor.view.js
// Requiere sql/rutas.sql (Registrar / Rutas del día) y sql/areas_georef.sql (coordenadas).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbLocaciones, usuarioActivo } from '../../core/store.js';
import { fmtMin } from '../../core/analisis-fallas.js';
import { hoyISO, formatDateForDisplay } from '../../core/utils.js';
import { TABLA_LOCACIONES, TIPOS } from '../areas/areas.mapper.js';
import { parseGeo } from '../areas/areas.service.js';
import * as C from './rutas.core.js';
import RutasMapa from './rutas-mapa.view.js';
import RutaEditor from './rutas-editor.view.js';
import ComboLista from './combo.view.js';

const { ref, reactive, computed, watch } = Vue;
const quien = () => { const u = usuarioActivo.value; return (u && (u.nombre || u.usuario)) || ''; };
const copia = (x) => JSON.parse(JSON.stringify(x));

// ---------- tarjeta de una ruta (resumen + itinerario) ----------
const RutaResumen = {
  name: 'RutaResumen',
  props: { it: Object, cfg: Object, calculando: Boolean, porCamino: Boolean, tramos: Array, puntos: Array, mini: Boolean },
  setup(props) {
    const link = computed(() => (props.puntos ? 'https://www.google.com/maps/dir/' + props.puntos.map(p => `${p.lat},${p.lng}`).join('/') : ''));
    const compara = computed(() => (props.it ? [30, 40, 50, 60, 70, 80, 90].map(v => ({ v, viaje: props.it.filas.filter(f => f.tipo === 'VIAJE').reduce((s, f) => s + Math.round(f.km / v * 60), 0) })) : []));
    return { link, compara, fmtMin, reloj: C.reloj, minActs: C.minActs };
  },
  template: `
  <div v-if="it" class="space-y-3 text-xs">
    <div class="grid grid-cols-2 md:grid-cols-5 gap-2">
      <div class="rounded-xl bg-slate-800 text-white p-3"><div class="text-[10px] uppercase opacity-70">Total salida</div><div class="text-2xl font-black">{{ fmtMin(it.total) }}</div></div>
      <div class="rounded-xl bg-sky-50 border border-sky-200 p-3"><div class="text-[10px] uppercase text-sky-700">Viaje ida + vuelta</div><div class="text-xl font-black text-sky-900">{{ fmtMin(it.viaje) }}</div><div class="text-sky-700">{{ it.km }} km a {{ cfg.vel }} km/h</div></div>
      <div class="rounded-xl bg-amber-50 border border-amber-200 p-3"><div class="text-[10px] uppercase text-amber-700">En terreno</div><div class="text-xl font-black text-amber-900">{{ fmtMin(it.trabajo) }}</div><div class="text-amber-700">{{ cfg.tecnicos }} técnico(s)</div></div>
      <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><div class="text-[10px] uppercase text-emerald-700">Salida → regreso</div><div class="text-xl font-black text-emerald-900">{{ reloj(it.salida) }} → {{ reloj(it.llegada) }}</div></div>
      <a :href="link" target="_blank" class="rounded-xl border-2 border-blue-200 p-3 flex flex-col items-center justify-center text-blue-700 font-bold hover:bg-blue-50"><i class="fa-solid fa-map text-xl"></i>Comparar en Google Maps</a>
    </div>
    <p v-if="it.total > 720" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2 font-bold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>La salida dura más de 12 horas: conviene repartir en 2 días o 2 camionetas.</p>
    <p v-if="!porCamino" class="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2"><i class="fa-solid fa-circle-info mr-1"></i>No se pudo obtener el camino (OpenStreetMap): se usó línea recta × {{ cfg.factor }}. Corrige los km si los conoces.</p>
    <table v-if="!mini" class="w-full">
      <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2 w-28">Hora</th><th class="p-2 text-left">Etapa</th><th class="p-2 w-20">Km</th><th class="p-2 w-24">Tiempo</th><th class="p-2 text-left">Nota</th></tr></thead>
      <tbody>
        <tr v-for="(f, i) in it.filas" :key="i" :class="['border-t', f.tipo === 'VIAJE' ? 'bg-sky-50/40' : f.tipo === 'COLACION' ? 'bg-slate-50' : '']">
          <td class="p-2 font-mono text-center">{{ reloj(f.ini) }}–{{ reloj(f.fin) }}</td>
          <td class="p-2"><i :class="['fa-solid mr-1', f.tipo === 'VIAJE' ? 'fa-truck-pickup text-sky-600' : f.tipo === 'COLACION' ? 'fa-utensils text-slate-500' : 'fa-screwdriver-wrench text-amber-600']"></i>{{ f.texto }}
            <div v-if="f.parada && f.parada.acts.length" class="text-[10px] text-slate-500 pl-5">{{ f.parada.acts.map(a => (a.cant > 1 ? a.cant + '× ' : '') + (a.nombre || 'actividad') + (a.afi ? ' (AFI ' + a.afi + ')' : '') + ' ' + fmtMin(a.min * (a.cant || 1))).join(' · ') }}</div></td>
          <td class="p-2 text-center"><input v-if="f.tramo" v-model="f.tramo.ajuste" :placeholder="String(Math.round(f.tramo.km * 10) / 10)" class="w-16 border rounded px-1 text-center" title="Corrige los km si conoces el camino"></td>
          <td class="p-2 text-center font-bold">{{ fmtMin(f.min) }}</td>
          <td class="p-2 text-[10px] text-slate-500">{{ f.tipo === 'VIAJE' ? f.fuente : f.parada ? fmtMin(minActs(f.parada)) + ' de actividades' + (cfg.tecnicos > 1 ? ' ÷ ' + cfg.tecnicos + ' técnicos' : '') + ' + ' + cfg.fijoParada + ' min fijo' : '' }}</td>
        </tr>
      </tbody>
    </table>
    <div v-if="!mini"><div class="font-black uppercase text-slate-600 mb-1">Viaje según velocidad</div>
      <div class="grid grid-cols-4 md:grid-cols-7 gap-2">
        <button v-for="c in compara" :key="c.v" @click="cfg.vel = c.v" :class="['rounded-lg border p-2 text-center', c.v === cfg.vel ? 'border-amber-500 bg-amber-50' : 'bg-white']"><div class="font-bold">{{ c.v }} km/h</div><div class="text-slate-600">{{ fmtMin(c.viaje) }}</div><div class="text-[10px] text-slate-400">total {{ fmtMin(it.total - it.viaje + c.viaje) }}</div></button>
      </div></div>
  </div>
  <div v-else-if="calculando" class="text-center text-slate-500 py-4 text-sm"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Calculando ruta…</div>`
};

// ---------- supuestos ----------
const Supuestos = {
  name: 'Supuestos', props: { cfg: Object, sinHora: Boolean },
  template: `
  <div class="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
    <label class="block col-span-2"><span class="font-bold text-slate-600">Velocidad promedio: <b class="text-base text-slate-900">{{ cfg.vel }} km/h</b></span><input type="range" min="15" max="110" step="5" v-model.number="cfg.vel" class="w-full accent-amber-500 mt-1"></label>
    <label v-if="!sinHora" class="block"><span class="font-bold text-slate-600">Hora de salida</span><input type="time" v-model="cfg.salida" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
    <label class="block"><span class="font-bold text-slate-600">Técnicos</span><input type="number" min="1" v-model.number="cfg.tecnicos" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
    <label class="block"><span class="font-bold text-slate-600">Fijo por parada (min)</span><input type="number" min="0" v-model.number="cfg.fijoParada" class="mt-1 w-full border rounded-lg px-2 py-1.5" title="Control de acceso, charla, permisos, estacionar…"></label>
    <label class="block"><span class="font-bold text-slate-600">Colación (min)</span><input type="number" min="0" v-model.number="cfg.colacion" class="mt-1 w-full border rounded-lg px-2 py-1.5"></label>
  </div>`
};

// ---------- ruta de una camioneta en Registrar ----------
const RutaCamioneta = {
  name: 'RutaCamioneta', components: { RutaEditor, RutaResumen, Supuestos },
  props: { r: Object, color: String },
  emits: ['quitar', 'referenciar', 'cambio'],
  setup(props, { emit }) {
    const paradas = computed(() => props.r.paradas);
    const R = C.usarRuta(paradas, props.r.cfg);
    watch(() => R.it.value, (it) => { props.r._it = it; props.r._pts = R.puntos.value; props.r._tramos = R.tramos.value; emit('cambio'); });
    const abierto = ref(true);
    return { ...R, abierto, fmtMin, reloj: C.reloj };
  },
  template: `
  <div class="bg-white rounded-2xl border-2 shadow-sm" :style="{ borderColor: color }">
    <div class="flex flex-wrap items-center gap-3 px-4 py-3 border-b" :style="{ background: color + '14' }">
      <span class="w-9 h-9 rounded-xl text-white flex items-center justify-center" :style="{ background: color }"><i class="fa-solid fa-truck-pickup"></i></span>
      <div><b class="text-base text-slate-800">{{ r.camioneta }}</b><div class="text-[11px] text-slate-500">{{ r._veh }}</div></div>
      <input v-model="r.conductor" class="border rounded-lg px-2 py-1.5 text-xs w-44" placeholder="Conductor">
      <input v-model="r.tecnicos" class="border rounded-lg px-2 py-1.5 text-xs flex-1 min-w-40" placeholder="Técnicos (nombres)">
      <label class="text-xs font-bold text-slate-600 flex items-center gap-1">Salida<input type="time" v-model="r.cfg.salida" class="border rounded-lg px-2 py-1"></label>
      <span v-if="it" class="text-xs font-bold text-slate-700">{{ fmtMin(it.total) }} · regreso {{ reloj(it.llegada) }}</span>
      <button @click="abierto = !abierto" class="text-slate-500 px-1"><i :class="['fa-solid', abierto ? 'fa-chevron-up' : 'fa-chevron-down']"></i></button>
      <button @click="$emit('quitar')" class="text-rose-600 px-1" title="Quitar camioneta del día"><i class="fa-solid fa-trash"></i></button>
    </div>
    <div v-show="abierto" class="p-4 space-y-4">
      <supuestos :cfg="r.cfg" sin-hora></supuestos>
      <ruta-editor :paradas="r.paradas" :cfg="r.cfg" @referenciar="$emit('referenciar')"></ruta-editor>
      <ruta-resumen :it="it" :cfg="r.cfg" :calculando="calculando" :por-camino="porCamino" :puntos="puntos" mini></ruta-resumen>
    </div>
  </div>`
};

export default {
  name: 'RutasView',
  components: { RutasMapa, RutaEditor, RutaResumen, Supuestos, RutaCamioneta, ComboLista },
  setup() {
    const vista = ref('SIM');
    // ---------- base ----------
    const baseTxt = ref('');
    const fijarBase = () => { const g = parseGeo(baseTxt.value); if (!g) return alert('Pega el link de Google Maps de Fast Rental (o "-34.17, -70.74").'); C.fijarBase(g); baseTxt.value = ''; };

    // ---------- SIMULADOR ----------
    const cfgSim = reactive({ ...C.CFG_DEF });
    const paradasSim = ref([]);
    const SIM = C.usarRuta(paradasSim, cfgSim);
    const rutasSim = computed(() => (SIM.it.value ? [{ id: 'sim', nombre: 'Camioneta de prueba', color: '#f59e0b', puntos: SIM.puntos.value, it: SIM.it.value }] : []));
    const pasarARegistro = () => { vista.value = 'REG'; aviso.value = 'Elige la camioneta: la ruta del simulador se copiará a ella.'; copiarSim.value = true; };
    const copiarSim = ref(false);

    // ---------- REGISTRAR ----------
    const fecha = ref(hoyISO());
    const plan = ref([]);   // [{ id?, camioneta, _veh, conductor, tecnicos, cfg, paradas, estado }]
    const cargando = ref(false), guardando = ref(false), faltaTabla = ref(false), aviso = ref('');
    const borrados = ref([]);
    const selCam = ref('');
    const optCam = computed(() => C.camionetas.value.filter(c => !plan.value.some(p => p.camioneta === c.afi)).map(c => ({ v: c.afi, t: c.afi, sub: [c.tipo, c.marca, c.modelo].filter(Boolean).join(' '), grupo: c.esCam ? 'Camionetas' : 'Otros vehículos' })));
    const vehDe = (pat) => { const c = C.camionetas.value.find(x => x.afi === pat); return c ? [c.tipo, c.marca, c.modelo].filter(Boolean).join(' ') : ''; };
    const color = (i) => C.COLORES[i % C.COLORES.length];
    const cargarDia = async (f, destino) => {
      try { const rows = await sb(supabaseClient.from(C.TABLA_RUTAS).select('*').eq('fecha', f).order('camioneta')); faltaTabla.value = false; return rows || []; }
      catch (e) { if (/bd_rutas|relation|does not exist|schema cache/i.test(errMsg(e))) faltaTabla.value = true; else alert('No se pudieron cargar las rutas: ' + errMsg(e)); return []; }
    };
    const aPlan = (row) => ({ id: row.id, camioneta: row.camioneta, _veh: vehDe(row.camioneta), conductor: row.conductor || '', tecnicos: row.tecnicos || '', cfg: reactive({ ...C.CFG_DEF, ...(row.cfg || {}) }), paradas: (row.paradas || []).map(p => ({ ...p, acts: p.acts || [] })), estado: row.estado || 'PLANIFICADA' });
    const recargarPlan = async () => { cargando.value = true; borrados.value = []; plan.value = (await cargarDia(fecha.value)).map(aPlan); cargando.value = false; };
    watch([fecha, vista], ([, v]) => { if (v === 'REG') recargarPlan(); });
    const agregarCam = (o) => {
      selCam.value = '';
      const r = { camioneta: o.v, _veh: vehDe(o.v), conductor: '', tecnicos: '', cfg: reactive({ ...C.CFG_DEF }), paradas: [], estado: 'PLANIFICADA' };
      if (copiarSim.value) { Object.assign(r.cfg, copia(cfgSim)); r.paradas = copia(paradasSim.value); copiarSim.value = false; aviso.value = ''; }
      plan.value.push(r);
    };
    const quitarCam = (i) => { const r = plan.value[i]; if (!confirm(`¿Quitar la camioneta ${r.camioneta} de las rutas del ${formatDateForDisplay(fecha.value)}?`)) return; if (r.id) borrados.value.push(r.id); plan.value.splice(i, 1); };
    const limpiar = (p) => p.map(x => ({ id: x.id, locId: x.locId, texto: x.texto, acts: x.acts.map(a => ({ nombre: a.nombre, afi: a.afi, cant: a.cant, min: a.min, sug: a.sug })) }));
    const guardarDia = async () => {
      if (!plan.value.length && !borrados.value.length) return alert('Agrega al menos una camioneta.');
      const vacia = plan.value.find(r => !r.paradas.length); if (vacia) return alert(`La camioneta ${vacia.camioneta} no tiene lugares.`);
      guardando.value = true;
      try {
        for (const id of borrados.value) await sb(supabaseClient.from(C.TABLA_RUTAS).delete().eq('id', id));
        borrados.value = [];
        for (const r of plan.value) {
          const it = r._it;
          const fila = { fecha: fecha.value, camioneta: r.camioneta, conductor: r.conductor || null, tecnicos: r.tecnicos || null, estado: r.estado || 'PLANIFICADA',
            cfg: { ...copia(r.cfg), ajustes: (r._tramos || []).map(t => (t.ajuste === '' ? null : t.ajuste ?? null)) }, paradas: limpiar(r.paradas),
            resumen: it ? { km: it.km, viaje: it.viaje, trabajo: it.trabajo, total: it.total, salida: C.reloj(it.salida), llegada: C.reloj(it.llegada), paradas: r.paradas.length } : null,
            actualizado_por: quien(), updated_at: new Date().toISOString() };
          if (r.id) await sb(supabaseClient.from(C.TABLA_RUTAS).update(fila).eq('id', r.id));
          else { fila.creado_por = quien(); const [n] = await sb(supabaseClient.from(C.TABLA_RUTAS).insert(fila).select()); r.id = n && n.id; }
        }
        alert(`Rutas del ${formatDateForDisplay(fecha.value)} guardadas ✓`);
      } catch (e) { alert(/bd_rutas|relation|schema cache/i.test(errMsg(e)) ? C.SQL_RUTAS : 'No se pudo guardar: ' + errMsg(e)); }
      finally { guardando.value = false; }
    };
    const tick = ref(0);
    const rutasPlan = computed(() => { void tick.value; return plan.value.map((r, i) => ({ id: r.camioneta, nombre: r.camioneta, color: color(i), puntos: r._pts, it: r._it })).filter(r => r.it); });

    // ---------- RUTAS DEL DÍA (informe) ----------
    const fechaDia = ref(hoyISO());
    const dia = ref([]); const cargandoDia = ref(false);
    const verDia = async () => {
      cargandoDia.value = true;
      const rows = await cargarDia(fechaDia.value);
      const out = [];
      for (const [i, row] of rows.entries()) { const cfg = { ...C.CFG_DEF, ...(row.cfg || {}) }; const R = await C.calcularRuta(row.paradas || [], cfg); out.push({ row, cfg, color: color(i), ...R }); }
      dia.value = out; cargandoDia.value = false;
    };
    watch([fechaDia, vista], ([, v]) => { if (v === 'DIA') verDia(); });
    const rutasDia = computed(() => dia.value.filter(d => d.it).map(d => ({ id: d.row.id, nombre: d.row.camioneta, color: d.color, puntos: d.pts, it: d.it })));
    const totDia = computed(() => ({ km: Math.round(dia.value.reduce((s, d) => s + (d.it ? d.it.km : 0), 0) * 10) / 10, paradas: dia.value.reduce((s, d) => s + (d.row.paradas || []).length, 0), trabajo: dia.value.reduce((s, d) => s + (d.it ? d.it.trabajo : 0), 0) }));
    const marcar = async (d, estado) => { try { await sb(supabaseClient.from(C.TABLA_RUTAS).update({ estado, actualizado_por: quien(), updated_at: new Date().toISOString() }).eq('id', d.row.id)); d.row.estado = estado; } catch (e) { alert('No se pudo cambiar: ' + errMsg(e)); } };
    const editarDia = () => { fecha.value = fechaDia.value; vista.value = 'REG'; };
    const imprimir = () => {
      const esc = (s) => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      const bloques = dia.value.map(d => `
        <div class="cam" style="border-color:${d.color}"><div class="ch" style="background:${d.color}"><b>${esc(d.row.camioneta)}</b><span>${esc(vehDe(d.row.camioneta))}</span><span style="margin-left:auto">${d.it ? 'Salida ' + C.reloj(d.it.salida) + ' · Regreso ' + C.reloj(d.it.llegada) : ''}</span></div>
        <div class="cb"><div class="kv"><div><small>Conductor</small>${esc(d.row.conductor || '—')}</div><div><small>Técnicos</small>${esc(d.row.tecnicos || '—')}</div><div><small>Km</small>${d.it ? d.it.km : '—'}</div><div><small>Viaje</small>${d.it ? fmtMin(d.it.viaje) : '—'}</div><div><small>En terreno</small>${d.it ? fmtMin(d.it.trabajo) : '—'}</div><div><small>Total</small><b>${d.it ? fmtMin(d.it.total) : '—'}</b></div></div>
        <table><tr><th>Hora</th><th>Etapa</th><th>Km</th><th>Tiempo</th></tr>${d.it ? d.it.filas.map(f => `<tr class="${f.tipo}"><td>${C.reloj(f.ini)}–${C.reloj(f.fin)}</td><td>${f.tipo === 'VIAJE' ? '🚙 ' : f.tipo === 'COLACION' ? '🍽 ' : '🔧 '}${esc(f.texto)}${f.parada && f.parada.acts.length ? '<div class="ac">' + f.parada.acts.map(a => esc((a.cant > 1 ? a.cant + '× ' : '') + (a.nombre || 'actividad') + (a.afi ? ' (AFI ' + a.afi + ')' : ''))).join(' · ') + '</div>' : ''}</td><td>${f.km ?? ''}</td><td>${fmtMin(f.min)}</td></tr>`).join('') : '<tr><td colspan="4">Sin ubicación para calcular</td></tr>'}</table></div></div>`).join('');
      const w = window.open('', '_blank');
      if (!w) return alert('Permite las ventanas emergentes para imprimir.');
      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Rutas del día ${formatDateForDisplay(fechaDia.value)}</title><style>
        @page{size:A4;margin:12mm}body{font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;margin:0}.hd{background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:5px solid #35ff69;border-radius:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .hd img{height:46px}.hd b{font-size:22px;display:block;text-align:right}.hd span{font-size:10px;letter-spacing:2px;color:#94a3b8;text-transform:uppercase}
        .tot{display:flex;gap:8px;margin:12px 0}.tot div{flex:1;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;background:#f8fafc}.tot small,.kv small{display:block;font-size:8px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:700}.tot div{font-size:16px;font-weight:800}
        .cam{border:2px solid;border-radius:8px;margin:12px 0;page-break-inside:avoid;overflow:hidden}.ch{color:#fff;display:flex;gap:10px;align-items:center;padding:7px 12px;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.ch b{font-size:15px}.cb{padding:8px 12px}
        .kv{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;font-size:11px;margin-bottom:6px}table{width:100%;border-collapse:collapse;font-size:10.5px}th{background:#0f172a;color:#fff;text-align:left;padding:4px 6px;-webkit-print-color-adjust:exact;print-color-adjust:exact}td{border-bottom:1px solid #eef2f6;padding:4px 6px;vertical-align:top}tr.VIAJE td{background:#f0f9ff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.ac{color:#64748b;font-size:9.5px}
        .ft{margin-top:10px;font-size:9px;color:#94a3b8;text-align:center}</style></head><body>
        <div class="hd"><img src="${location.origin}${location.pathname.replace(/[^/]*$/, '')}icons/logo-frc-neon.png" onerror="this.style.display='none'"><div><span>Operaciones · Rutas de mecánicos</span><b>RUTAS DEL DÍA · ${formatDateForDisplay(fechaDia.value)}</b></div></div>
        <div class="tot"><div><small>Camionetas</small>${dia.value.length}</div><div><small>Lugares</small>${totDia.value.paradas}</div><div><small>Km totales</small>${totDia.value.km}</div><div><small>Horas en terreno</small>${fmtMin(totDia.value.trabajo)}</div></div>
        ${bloques}<div class="ft">Fast Rental Chile · tiempos estimados con el Historial y la velocidad indicada · generado ${new Date().toLocaleString('es-CL')}</div>
        <script>window.onload=()=>setTimeout(()=>window.print(),400)<\/script></body></html>`);
      w.document.close();
    };

    // ---------- REFERENCIAR ----------
    const filtroRef = ref('SIN');
    const propuestas = reactive({}); const buscandoRef = ref(''); const guardandoRef = ref('');
    const nodosRef = computed(() => dbLocaciones.value
      .filter(n => n.tipo === TIPOS.SECTOR || (n.tipo === TIPOS.LOCACION && !C.geoDe(n.id)) || (n.tipo === TIPOS.AREA && !C.conGeo(n)))
      .filter(n => filtroRef.value === 'TODOS' || !C.conGeo(n))
      .map(n => ({ n, texto: C.rutaNombres(n.id).join(' › '), hereda: !C.conGeo(n) && C.geoDe(n.id) }))
      .sort((a, b) => ({ SECTOR: 0, LOCACION: 1, AREA: 2 }[a.n.tipo] - { SECTOR: 0, LOCACION: 1, AREA: 2 }[b.n.tipo]) || a.texto.localeCompare(b.texto)));
    const conocido = (nombre) => { const q = C.up(nombre); return C.LUGARES_CONOCIDOS.find(l => l.k.some(k => q.includes(k))) || null; };
    const proponer = async (n) => {
      const c = conocido(n.nombre);
      if (c) { propuestas[n.id] = { lat: c.lat, lng: c.lng, fuente: `${c.nombre} · ${c.fuente}`, txt: `${c.lat}, ${c.lng}` }; return; }
      buscandoRef.value = n.id;
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cl&q=${encodeURIComponent(n.nombre + ', Chile')}`, { headers: { 'Accept-Language': 'es' } });
        const j = await r.json();
        if (j && j[0]) { const lat = Number(Number(j[0].lat).toFixed(5)), lng = Number(Number(j[0].lon).toFixed(5)); propuestas[n.id] = { lat, lng, fuente: 'OpenStreetMap: ' + String(j[0].display_name).split(',').slice(0, 3).join(','), txt: `${lat}, ${lng}` }; }
        else propuestas[n.id] = { lat: null, lng: null, fuente: 'No encontrado: búscalo en Google Maps y pega el link', txt: '' };
      } catch (e) { propuestas[n.id] = { lat: null, lng: null, fuente: 'Sin conexión a OpenStreetMap', txt: '' }; }
      finally { buscandoRef.value = ''; }
    };
    const proponerTodos = async () => { for (const x of nodosRef.value.filter(x => x.n.tipo === TIPOS.SECTOR && !C.conGeo(x.n) && !propuestas[x.n.id])) { const c = conocido(x.n.nombre); await proponer(x.n); if (!c) await new Promise(r => setTimeout(r, 1100)); } };
    const linkBuscarGoogle = (x) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.texto.split(' › ').slice(-2).join(' ') + ' Chile')}`;
    const linkVerGoogle = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
    const guardarGeo = async (n) => {
      const p = propuestas[n.id]; const g = parseGeo(p?.txt);
      if (!g) return alert('Coordenadas no válidas. Pega el link de Google Maps o "-34.08, -70.45".');
      guardandoRef.value = n.id;
      try {
        const esLink = /^https?:\/\//i.test(String(p.txt).trim());
        await sb(supabaseClient.from(TABLA_LOCACIONES).update({ lat: g.lat, lng: g.lng, maps_url: esLink ? String(p.txt).trim() : null }).eq('id', n.id));
        const x = dbLocaciones.value.find(y => String(y.id) === String(n.id)); if (x) { x.lat = g.lat; x.lng = g.lng; }
        delete propuestas[n.id];
      } catch (e) { alert('No se pudo guardar: ' + errMsg(e)); }
      finally { guardandoRef.value = ''; }
    };
    const editarProp = (n) => { if (!propuestas[n.id]) propuestas[n.id] = { lat: null, lng: null, fuente: 'a mano', txt: C.conGeo(n) ? `${n.lat}, ${n.lng}` : '' }; };
    const resumenRef = computed(() => { const s = dbLocaciones.value.filter(n => n.tipo === TIPOS.SECTOR), l = dbLocaciones.value.filter(n => n.tipo === TIPOS.LOCACION); return { sectores: s.length, sectoresOk: s.filter(C.conGeo).length, locs: l.length, locsOk: l.filter(x => C.geoDe(x.id)).length }; });

    return { vista, baseTxt, fijarBase, baseActual: C.baseActual, cfgSim, paradasSim, SIM, rutasSim, pasarARegistro, copiarSim,
      fecha, plan, cargando, guardando, faltaTabla, aviso, selCam, optCam, agregarCam, quitarCam, guardarDia, color, rutasPlan, tick, recargarPlan,
      fechaDia, dia, cargandoDia, verDia, rutasDia, totDia, marcar, editarDia, imprimir, vehDe,
      filtroRef, propuestas, buscandoRef, guardandoRef, nodosRef, proponer, proponerTodos, linkBuscarGoogle, linkVerGoogle, guardarGeo, editarProp, resumenRef,
      fmtMin, reloj: C.reloj, formatDateForDisplay, SQL_RUTAS: C.SQL_RUTAS };
  },
  template: /* html */ `
<div class="space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div><h2 class="text-2xl font-black text-slate-800"><i class="fa-solid fa-route text-amber-500 mr-2"></i>Rutas de mecánicos</h2>
      <p class="text-xs text-slate-500">Viaje desde Fast Rental, actividades en cada lugar y regreso · con mapa y simulación del trayecto.</p></div>
    <div class="flex flex-wrap bg-slate-100 rounded-xl p-1 text-xs font-bold gap-0.5">
      <button @click="vista = 'SIM'" :class="['px-3 py-1.5 rounded-lg', vista === 'SIM' ? 'bg-white shadow text-slate-800' : 'text-slate-500']"><i class="fa-solid fa-flask mr-1"></i>Simulador <span class="text-[9px] px-1 rounded bg-slate-200 text-slate-500">PRUEBA</span></button>
      <button @click="vista = 'REG'" :class="['px-3 py-1.5 rounded-lg', vista === 'REG' ? 'bg-amber-500 shadow text-white' : 'text-slate-500']"><i class="fa-solid fa-pen-to-square mr-1"></i>Registrar ruta</button>
      <button @click="vista = 'DIA'" :class="['px-3 py-1.5 rounded-lg', vista === 'DIA' ? 'bg-white shadow text-slate-800' : 'text-slate-500']"><i class="fa-solid fa-calendar-day mr-1"></i>Rutas del día</button>
      <button @click="vista = 'REF'" :class="['px-3 py-1.5 rounded-lg', vista === 'REF' ? 'bg-white shadow text-slate-800' : 'text-slate-500']"><i class="fa-solid fa-map-location-dot mr-1"></i>Referenciar <span class="ml-1 px-1.5 rounded bg-amber-100 text-amber-800">{{ resumenRef.sectoresOk }}/{{ resumenRef.sectores }}</span></button>
    </div>
  </div>

  <!-- base -->
  <div v-if="vista !== 'REF'" class="bg-white rounded-2xl border shadow-sm px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
    <span class="w-8 h-8 rounded-lg bg-slate-900 text-[#35ff69] flex items-center justify-center"><i class="fa-solid fa-warehouse"></i></span>
    <div><div class="text-[10px] uppercase font-black text-slate-500">Punto de partida</div>
      <span v-if="baseActual" class="font-bold text-slate-800">{{ baseActual.nombre || 'Fast Rental Chile' }} <span class="font-mono font-normal text-slate-500">{{ baseActual.lat.toFixed(5) }}, {{ baseActual.lng.toFixed(5) }}</span></span>
      <span v-else class="text-rose-700 font-bold">Falta la ubicación de Fast Rental Chile</span></div>
    <input v-model="baseTxt" class="flex-1 min-w-60 border rounded-lg px-2 py-1.5" placeholder="Pega el link de Google Maps de Fast Rental o -34.17, -70.74"><button @click="fijarBase" class="px-3 py-1.5 rounded-lg bg-slate-800 text-white font-bold">{{ baseActual ? 'Cambiar' : 'Fijar' }}</button>
  </div>

  <!-- ===================== SIMULADOR (prueba) ===================== -->
  <template v-if="vista === 'SIM'">
    <div class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 text-xs text-amber-900"><i class="fa-solid fa-flask mr-1"></i><b>Ventana de prueba:</b> calcula y simula sin guardar nada. Para dejar la ruta registrada en el día usa <b>Registrar ruta</b>.</div>
    <div class="grid xl:grid-cols-5 gap-4">
      <div class="xl:col-span-2 space-y-4">
        <div class="bg-white rounded-2xl border shadow-sm p-4"><div class="font-black uppercase text-slate-600 text-xs mb-2"><i class="fa-solid fa-sliders text-amber-600 mr-1"></i>Supuestos</div><supuestos :cfg="cfgSim"></supuestos></div>
        <div class="bg-white rounded-2xl border shadow-sm p-4"><div class="font-black uppercase text-slate-600 text-xs mb-2"><i class="fa-solid fa-list-ol text-rose-500 mr-1"></i>Ruta</div><ruta-editor :paradas="paradasSim" :cfg="cfgSim" @referenciar="vista = 'REF'"></ruta-editor>
          <button v-if="SIM.it.value" @click="pasarARegistro" class="mt-3 w-full py-2 rounded-xl bg-amber-500 text-white font-bold text-xs"><i class="fa-solid fa-pen-to-square mr-1"></i>Usar esta ruta en Registrar ruta</button></div>
      </div>
      <div class="xl:col-span-3 space-y-4">
        <rutas-mapa :rutas="rutasSim" alto="460px"></rutas-mapa>
        <div class="bg-white rounded-2xl border shadow-sm p-4" v-if="paradasSim.length">
          <p v-if="SIM.sinGeo.value.length" class="text-rose-700 font-bold text-xs mb-2">Hay lugares sin ubicación → <button @click="vista = 'REF'" class="underline">Referenciar</button></p>
          <p v-else-if="!baseActual" class="text-rose-700 font-bold text-xs mb-2">Fija primero el punto de partida (Fast Rental).</p>
          <ruta-resumen :it="SIM.it.value" :cfg="cfgSim" :calculando="SIM.calculando.value" :por-camino="SIM.porCamino.value" :puntos="SIM.puntos.value"></ruta-resumen>
        </div>
      </div>
    </div>
  </template>

  <!-- ===================== REGISTRAR RUTA ===================== -->
  <template v-else-if="vista === 'REG'">
    <div v-if="faltaTabla" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm font-bold">{{ SQL_RUTAS }}</div>
    <div class="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
      <label class="block"><span class="font-bold text-slate-600">Día de las rutas</span><input type="date" v-model="fecha" class="mt-1 block border rounded-lg px-2 py-1.5 font-bold"></label>
      <div class="flex-1 min-w-64"><div class="font-bold text-slate-600 mb-1"><i class="fa-solid fa-truck-pickup mr-1"></i>1) Elige las camionetas que salen ese día</div>
        <combo-lista v-model="selCam" :opciones="optCam" limpiar placeholder="Elegir o escribir patente…" @elegir="agregarCam"></combo-lista></div>
      <div class="flex flex-wrap gap-1"><span v-for="(r, i) in plan" :key="r.camioneta" class="px-2 py-1 rounded-full text-white font-bold" :style="{ background: color(i) }"><i class="fa-solid fa-truck-pickup mr-1"></i>{{ r.camioneta }}</span></div>
      <button @click="guardarDia" :disabled="guardando" class="ml-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"><i :class="['fa-solid mr-1', guardando ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i>Guardar rutas del día</button>
    </div>
    <p v-if="aviso" class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2 text-xs font-bold">{{ aviso }}</p>
    <p v-if="cargando" class="text-center text-slate-500 text-sm"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Cargando…</p>
    <p v-else-if="!plan.length" class="bg-white rounded-2xl border p-8 text-center text-slate-400 text-sm">No hay rutas para el {{ formatDateForDisplay(fecha) }}. Elige las camionetas arriba y arma la ruta de cada una (2).</p>
    <ruta-camioneta v-for="(r, i) in plan" :key="r.camioneta" :r="r" :color="color(i)" @quitar="quitarCam(i)" @referenciar="vista = 'REF'" @cambio="tick++"></ruta-camioneta>
    <div v-if="rutasPlan.length"><div class="font-black uppercase text-slate-600 text-xs mb-2"><i class="fa-solid fa-map mr-1"></i>Mapa del día · {{ formatDateForDisplay(fecha) }}</div><rutas-mapa :rutas="rutasPlan" alto="440px"></rutas-mapa></div>
  </template>

  <!-- ===================== RUTAS DEL DÍA ===================== -->
  <template v-else-if="vista === 'DIA'">
    <div v-if="faltaTabla" class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm font-bold">{{ SQL_RUTAS }}</div>
    <div class="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs">
      <label class="block"><span class="font-bold text-slate-600">Día</span><input type="date" v-model="fechaDia" class="mt-1 block border rounded-lg px-2 py-1.5 font-bold"></label>
      <div class="flex gap-2">
        <div class="rounded-xl bg-slate-800 text-white px-3 py-1.5"><div class="text-[9px] uppercase opacity-70">Camionetas</div><b class="text-lg">{{ dia.length }}</b></div>
        <div class="rounded-xl bg-slate-100 px-3 py-1.5"><div class="text-[9px] uppercase text-slate-500">Lugares</div><b class="text-lg">{{ totDia.paradas }}</b></div>
        <div class="rounded-xl bg-sky-50 px-3 py-1.5"><div class="text-[9px] uppercase text-sky-700">Km totales</div><b class="text-lg text-sky-900">{{ totDia.km }}</b></div>
        <div class="rounded-xl bg-amber-50 px-3 py-1.5"><div class="text-[9px] uppercase text-amber-700">En terreno</div><b class="text-lg text-amber-900">{{ fmtMin(totDia.trabajo) }}</b></div>
      </div>
      <div class="ml-auto flex gap-2"><button @click="editarDia" class="px-3 py-2 rounded-xl border font-bold text-amber-700"><i class="fa-solid fa-pen mr-1"></i>Editar</button><button @click="imprimir" :disabled="!dia.length" class="px-3 py-2 rounded-xl bg-slate-800 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-print mr-1"></i>Informe / PDF</button></div>
    </div>
    <p v-if="cargandoDia" class="text-center text-slate-500 text-sm"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Calculando rutas…</p>
    <p v-else-if="!dia.length" class="bg-white rounded-2xl border p-8 text-center text-slate-400 text-sm">Sin rutas registradas para el {{ formatDateForDisplay(fechaDia) }}.</p>
    <template v-else>
      <rutas-mapa :rutas="rutasDia" alto="480px"></rutas-mapa>
      <div class="bg-white rounded-2xl border shadow-sm overflow-x-auto">
        <table class="w-full text-xs min-w-[900px]">
          <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="p-2">Camioneta</th><th class="p-2 text-left">Conductor / técnicos</th><th class="p-2 text-left">Lugares</th><th class="p-2">Salida</th><th class="p-2">Regreso</th><th class="p-2">Km</th><th class="p-2">Total</th><th class="p-2">Estado</th></tr></thead>
          <tbody>
            <tr v-for="d in dia" :key="d.row.id" class="border-t align-top">
              <td class="p-2"><span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-white font-bold" :style="{ background: d.color }"><i class="fa-solid fa-truck-pickup"></i>{{ d.row.camioneta }}</span><div class="text-[10px] text-slate-400 mt-0.5">{{ vehDe(d.row.camioneta) }}</div></td>
              <td class="p-2"><b>{{ d.row.conductor || '—' }}</b><div class="text-slate-500">{{ d.row.tecnicos }}</div></td>
              <td class="p-2"><div v-for="(p, i) in d.row.paradas" :key="i"><b>{{ i + 1 }}.</b> {{ (p.texto || '').split(' › ').slice(-2).join(' › ') }} <span class="text-slate-400">{{ (p.acts || []).map(a => a.nombre + (a.afi ? ' AFI ' + a.afi : '')).join(', ') }}</span></div></td>
              <td class="p-2 text-center font-mono">{{ d.it ? reloj(d.it.salida) : d.cfg.salida }}</td>
              <td class="p-2 text-center font-mono">{{ d.it ? reloj(d.it.llegada) : '—' }}</td>
              <td class="p-2 text-center">{{ d.it ? d.it.km : '—' }}</td>
              <td class="p-2 text-center font-bold">{{ d.it ? fmtMin(d.it.total) : 'sin ubicación' }}</td>
              <td class="p-2 text-center"><select :value="d.row.estado" @change="marcar(d, $event.target.value)" :class="['border rounded-lg px-1 py-1 font-bold', d.row.estado === 'REALIZADA' ? 'bg-emerald-50 text-emerald-700' : d.row.estado === 'ANULADA' ? 'bg-slate-100 text-slate-500' : 'bg-amber-50 text-amber-800']"><option>PLANIFICADA</option><option>REALIZADA</option><option>ANULADA</option></select></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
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
          <td class="p-2"><template v-if="propuestas[x.n.id]"><input v-model="propuestas[x.n.id].txt" class="w-full border rounded-lg px-2 py-1 font-mono" placeholder="Link de Google Maps o -34.08, -70.45"><div class="text-[10px] text-slate-500 mt-0.5">{{ propuestas[x.n.id].fuente }}</div></template></td>
          <td class="p-2 whitespace-nowrap text-right">
            <button v-if="!propuestas[x.n.id]" @click="proponer(x.n)" :disabled="buscandoRef === x.n.id" class="px-2 py-1 rounded border font-bold text-amber-700"><i :class="['fa-solid', buscandoRef === x.n.id ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles']"></i> Proponer</button>
            <button v-if="!propuestas[x.n.id]" @click="editarProp(x.n)" class="px-2 py-1 rounded border font-bold text-slate-600 ml-1"><i class="fa-solid fa-pen"></i></button>
            <template v-else>
              <a v-if="propuestas[x.n.id].lat != null" :href="linkVerGoogle(propuestas[x.n.id])" target="_blank" class="px-2 py-1 rounded border font-bold text-blue-700">Ver</a>
              <a :href="linkBuscarGoogle(x)" target="_blank" class="px-2 py-1 rounded border font-bold text-blue-700 ml-1" title="Buscar en Google Maps"><i class="fa-brands fa-google"></i></a>
              <button @click="guardarGeo(x.n)" :disabled="guardandoRef === x.n.id" class="px-2 py-1 rounded bg-emerald-600 text-white font-bold ml-1">Guardar</button>
            </template>
          </td>
        </tr>
        <tr v-if="!nodosRef.length"><td colspan="5" class="p-6 text-center text-slate-400">Todos los sectores tienen ubicación.</td></tr>
      </tbody>
    </table>
  </div>
</div>`
};
