// =====================================================================
// <ruta-editor>: arma una ruta (lugares en orden + actividades) · 2026-12-02
// Se agrega por EQUIPO (AFI → su lugar) o por LUGAR (lista desplegable con búsqueda).
// props: paradas (array, se modifica en el lugar), cfg (supuestos), it (itinerario para mostrar tiempos)
// =====================================================================
import ComboLista from './combo.view.js';
import { lugares, equiposRuta, equipoPorAfi, equiposEnLugar, actividades, minutosSugeridos, geoDe, rutaNombres, minActs, minParada } from './rutas.core.js';
import { fmtMin } from '../../core/analisis-fallas.js';
const { ref, computed } = Vue;
let sec = 1;
export const nuevaParada = (locId, acts = []) => ({ id: Date.now() + '-' + (sec++), locId, texto: rutaNombres(locId).join(' › '), acts });

export default {
  name: 'RutaEditor',
  components: { ComboLista },
  props: { paradas: { type: Array, required: true }, cfg: { type: Object, required: true }, compacto: { type: Boolean, default: false } },
  emits: ['referenciar'],
  setup(props, { emit }) {
    const selEq = ref(''), selLug = ref('');
    const optLugares = computed(() => lugares.value.map(l => ({ v: l.id, t: l.label || l.texto, sub: l.tipo === 'LOCACION' ? '' : l.tipo, grupo: l.grupo, badge: l.geo ? (l.geo.de.id === l.id ? '📍 propia' : '📍 de ' + l.geo.de.nombre) : 'sin ubicación', badgeCls: l.geo ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700' })));
    const optEquipos = computed(() => equiposRuta.value.map(e => ({ v: e.afi, t: `AFI ${e.afi} · ${e.tipo}`, sub: [e.marca, e.modelo].filter(Boolean).join(' ') + ' — ' + (e.locId ? rutaNombres(e.locId).slice(1).join(' › ') : (e.ubicacion || 'sin lugar')), grupo: e.locId ? rutaNombres(e.locId)[0] : 'SIN LUGAR EN ÁREAS', badge: e.locId ? (geoDe(e.locId) ? '📍' : 'sin coord.') : '', badgeCls: e.locId && geoDe(e.locId) ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700' })));
    const optActs = computed(() => actividades.value.map(a => ({ v: a.nombre, t: a.nombre, badge: fmtMin(a.prom), sub: `${a.n} registro(s) en el Historial` })));
    const optEqLugar = (p) => { const aqui = equiposEnLugar(p.locId).map(e => e.afi); const s = new Set(aqui.map(String)); return [...aqui.map(a => ({ v: a, t: 'AFI ' + a, sub: (equipoPorAfi(a) || {}).tipo || '', grupo: 'En este lugar' })), ...equiposRuta.value.filter(e => !s.has(String(e.afi))).map(e => ({ v: e.afi, t: 'AFI ' + e.afi, sub: e.tipo, grupo: 'Otros equipos' }))]; };

    const sugerir = (a) => { const s = minutosSugeridos(a.nombre, a.afi); if (s) { a.min = s.min; a.sug = s.txt; } else if (a.nombre) a.sug = 'escrito a mano'; };
    const porEquipo = (o) => {
      const e = equipoPorAfi(o.v); selEq.value = '';
      if (!e) return;
      if (!e.locId) return alert(`El AFI ${e.afi} no tiene lugar en Áreas y Locaciones${e.ubicacion ? ' (ubicación escrita: ' + e.ubicacion + ')' : ''}.\nAsígnale una locación o agrega el lugar a mano.`);
      const act = { nombre: '', afi: e.afi, cant: 1, min: 60, sug: '' };
      props.paradas.push(nuevaParada(e.locId, [act]));   // cada equipo = su propia parada (su movimiento y su tiempo se suman a la ruta)
    };
    const porLugar = (o) => { selLug.value = ''; props.paradas.push(nuevaParada(o.v, [])); };
    const mover = (i, d) => { const p = props.paradas, j = i + d; if (j < 0 || j >= p.length) return; const x = p[i]; p[i] = p[j]; p[j] = x; };
    const agregarAct = (p) => p.acts.push({ nombre: '', afi: '', cant: 1, min: 60, sug: '' });
    return { selEq, selLug, optLugares, optEquipos, optActs, optEqLugar, sugerir, porEquipo, porLugar, mover, agregarAct, geoDe, fmtMin, minActs, minParada, emit };
  },
  template: `
  <div class="space-y-3 text-xs">
    <div class="grid md:grid-cols-2 gap-2">
      <div><div class="font-bold text-slate-600 mb-1"><i class="fa-solid fa-gears text-amber-600 mr-1"></i>Agregar por EQUIPO (va a su ubicación)</div>
        <combo-lista v-model="selEq" :opciones="optEquipos" limpiar placeholder="Elegir o escribir AFI, tipo o lugar…" @elegir="porEquipo"></combo-lista></div>
      <div><div class="font-bold text-slate-600 mb-1"><i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>Agregar por LUGAR</div>
        <combo-lista v-model="selLug" :opciones="optLugares" limpiar placeholder="Elegir o escribir lugar (Colón, Sewell…)" @elegir="porLugar"></combo-lista></div>
    </div>
    <p v-if="!paradas.length" class="text-center text-slate-400 py-3">Agrega equipos o lugares. La ruta sale de Fast Rental, pasa por ellos en este orden y vuelve.</p>
    <div v-for="(p, i) in paradas" :key="p.id" class="border rounded-xl p-3 space-y-2 bg-white">
      <div class="flex items-center gap-2">
        <span class="w-6 h-6 rounded-full bg-rose-500 text-white font-black flex items-center justify-center shrink-0">{{ i + 1 }}</span>
        <b class="flex-1 text-slate-800">{{ p.texto }}<span v-if="p.acts.some(a => a.afi)" class="ml-1 px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px]">AFI {{ [...new Set(p.acts.map(a => a.afi).filter(Boolean))].join(', ') }}</span></b>
        <span v-if="!geoDe(p.locId)" class="text-rose-600 font-bold">Sin ubicación → <button @click="emit('referenciar')" class="underline">referenciar</button></span>
        <span class="font-mono text-slate-600" :title="'actividades ' + fmtMin(minActs(p)) + ' + fijo'">{{ fmtMin(minParada(p, cfg)) }}</span>
        <button @click="mover(i, -1)" class="px-1 text-slate-400"><i class="fa-solid fa-arrow-up"></i></button><button @click="mover(i, 1)" class="px-1 text-slate-400"><i class="fa-solid fa-arrow-down"></i></button>
        <button @click="paradas.splice(i, 1)" class="px-1 text-rose-600"><i class="fa-solid fa-trash"></i></button>
      </div>
      <div v-for="(a, k) in p.acts" :key="k" class="grid grid-cols-12 gap-1 items-center">
        <div class="col-span-12 md:col-span-5"><combo-lista v-model="a.nombre" :opciones="optActs" libre placeholder="Actividad (elegir o escribir)" @elegir="sugerir(a)"></combo-lista></div>
        <div class="col-span-5 md:col-span-3"><combo-lista v-model="a.afi" :opciones="optEqLugar(p)" libre placeholder="Equipo (AFI)" @elegir="sugerir(a)"></combo-lista></div>
        <input type="number" min="1" v-model.number="a.cant" class="col-span-2 md:col-span-1 border rounded-lg px-1 py-1.5 text-center" title="Cantidad">
        <div class="col-span-4 md:col-span-2 flex items-center gap-1"><input type="number" min="0" v-model.number="a.min" class="w-full border rounded-lg px-1 py-1.5 text-center font-mono" title="Minutos cada una"><span class="text-slate-400">min</span></div>
        <button @click="p.acts.splice(k, 1)" class="col-span-1 text-rose-600"><i class="fa-solid fa-xmark"></i></button>
        <div v-if="a.sug" class="col-span-12 text-[10px] text-slate-400 -mt-0.5 pl-1">{{ a.sug }}</div>
      </div>
      <button @click="agregarAct(p)" class="text-amber-700 font-bold"><i class="fa-solid fa-plus mr-1"></i>Agregar actividad</button>
    </div>
  </div>`
};
