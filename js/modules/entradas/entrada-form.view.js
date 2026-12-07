// =====================================================================
// <entrada-form>: formulario de ENTRADA / SALIDA de equipo (app técnicos y web) · 2026-12-07
// 4 fotos obligatorias (frontal, trasera, laterales) + hasta 8 extra con título ("+").
// =====================================================================
import * as E from './entradas.service.js';
import { dbEquipos } from '../../core/store.js';
import { esVehiculo } from '../inventario/inventario.mapper.js';
const { ref, computed } = Vue;

export default {
  name: 'EntradaForm',
  props: { eq: { type: Object, default: null }, tipoInicial: { type: String, default: 'ENTRADA' }, app: { type: Boolean, default: false } },
  emits: ['guardado', 'cerrar'],
  setup(props, { emit }) {
    const r = ref(E.nuevoRegistroES(props.eq, props.tipoInicial));
    const subiendo = ref(-1), guardando = ref(false);
    const equipos = computed(() => dbEquipos.value.filter(e => !esVehiculo(e)).map(e => e.afi).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })));
    const eqSel = computed(() => props.eq || dbEquipos.value.find(e => String(e.afi).toUpperCase() === String(r.value.afi).toUpperCase()) || null);
    const extras = computed(() => r.value.fotos.filter(f => !f.fija).length);
    const foto = async (i, ev) => {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      if (!r.value.afi) return alert('Primero elige el equipo (AFI).');
      subiendo.value = i;
      try { await E.subirFotoES(r.value.afi, r.value.fotos[i], file); }
      catch (e) { alert('No se pudo subir la foto (¿sin señal?): ' + (e.message || e)); }
      finally { subiendo.value = -1; }
    };
    const agregarFoto = () => { if (extras.value < E.MAX_EXTRAS) r.value.fotos.push({ titulo: '', url: '', fija: false }); };
    const quitarFoto = (i) => r.value.fotos.splice(i, 1);
    const guardar = async () => {
      const err = E.validarES(r.value); if (err) return alert(err);
      if (!confirm(`¿Registrar la ${r.value.tipo === 'ENTRADA' ? 'ENTRADA' : 'SALIDA'} del AFI ${r.value.afi} como ${E.ESTADOS_ES[r.value.estado].t.toUpperCase()}?`)) return;
      guardando.value = true;
      try { const n = await E.guardarES(r.value); alert('Registro guardado ✓'); emit('guardado', n); r.value = E.nuevoRegistroES(props.eq, r.value.tipo); }
      catch (e) { alert('No se pudo guardar: ' + (e.message || e)); }
      finally { guardando.value = false; }
    };
    return { r, E, subiendo, guardando, equipos, eqSel, extras, foto, agregarFoto, quitarFoto, guardar, emit };
  },
  template: `
  <div class="bg-white rounded-2xl shadow-sm border-2 border-sky-300 overflow-hidden">
    <div class="bg-slate-900 text-white px-4 py-3 flex items-center gap-2"><i class="fa-solid fa-right-left text-sky-300"></i><b>Entrada / salida de equipo</b><button @click="emit('cerrar')" class="ml-auto text-xl"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="p-4 space-y-3 text-sm">
      <div class="grid grid-cols-2 gap-2">
        <button v-for="(t, k) in E.TIPOS_ES" :key="k" @click="r.tipo = k" :class="['py-3 rounded-xl border-2 font-black', r.tipo === k ? (k === 'ENTRADA' ? 'bg-sky-600 text-white border-sky-600' : 'bg-amber-500 text-white border-amber-500') : 'bg-white text-slate-600 border-slate-200']"><i :class="['fa-solid mr-1', t.icon]"></i>{{ t.t.toUpperCase() }}</button>
      </div>
      <div v-if="!eq"><span class="lbl block text-xs font-bold text-slate-600 mb-1">Equipo (AFI)</span><input v-model="r.afi" list="es-afis" class="w-full border-2 rounded-xl px-3 py-2 font-mono font-bold uppercase" placeholder="Escribe o elige el AFI"><datalist id="es-afis"><option v-for="a in equipos" :key="a" :value="a"></option></datalist></div>
      <div v-if="eqSel" class="bg-slate-50 rounded-xl px-3 py-2 text-xs"><b class="font-mono text-amber-700">AFI {{ eqSel.afi }}</b> · {{ eqSel.tipo }} {{ eqSel.marca }} {{ eqSel.modelo }}<span v-if="eqSel.ubicacion" class="text-slate-500"> · {{ eqSel.ubicacion }}</span></div>
      <div class="grid grid-cols-2 gap-2">
        <label class="block"><span class="text-xs font-bold text-slate-600">Fecha</span><input type="date" v-model="r.fecha" class="w-full border-2 rounded-xl px-2 py-2"></label>
        <label class="block"><span class="text-xs font-bold text-slate-600">Hora</span><input type="time" v-model="r.hora" class="w-full border-2 rounded-xl px-2 py-2"></label>
      </div>
      <div><span class="text-xs font-bold text-slate-600">Estado del equipo</span>
        <div class="grid grid-cols-2 gap-2 mt-1">
          <button v-for="(s, k) in E.ESTADOS_ES" :key="k" @click="r.estado = k" :class="['py-2.5 rounded-xl border-2 font-extrabold', r.estado === k ? (k === 'DISPONIBLE' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-rose-600 text-white border-rose-600') : 'bg-white text-slate-600 border-slate-200']">{{ s.t }}</button>
        </div></div>
      <div class="grid grid-cols-2 gap-2">
        <label class="block"><span class="text-xs font-bold text-slate-600">{{ r.tipo === 'ENTRADA' ? 'Viene de' : 'Va a' }}</span><input v-model="r.lugar" class="w-full border-2 rounded-xl px-2 py-2" placeholder="Lugar / cliente"></label>
        <label class="block"><span class="text-xs font-bold text-slate-600">Horómetro</span><input v-model="r.horometro" inputmode="decimal" class="w-full border-2 rounded-xl px-2 py-2 font-mono" placeholder="Opcional"></label>
      </div>
      <div><span class="text-xs font-bold text-slate-600">Fotos <span class="font-normal text-slate-400">(las 4 primeras son obligatorias)</span></span>
        <div class="grid grid-cols-2 gap-2 mt-1">
          <div v-for="(f, i) in r.fotos" :key="i" :class="['border-2 rounded-xl overflow-hidden', f.fija && !f.url ? 'border-rose-300' : 'border-slate-200']">
            <label class="block relative h-28 bg-slate-100 cursor-pointer">
              <img v-if="f.url" :src="f.mini || f.url" class="w-full h-full object-cover">
              <span v-else class="absolute inset-0 flex flex-col items-center justify-center text-slate-400"><i :class="['fa-solid text-2xl', subiendo === i ? 'fa-spinner fa-spin' : 'fa-camera']"></i><span class="text-[10px] mt-1">{{ subiendo === i ? 'Subiendo…' : 'Tomar foto' }}</span></span>
              <input type="file" accept="image/*" capture="environment" class="hidden" @change="foto(i, $event)">
            </label>
            <div class="flex items-center gap-1 px-1.5 py-1 bg-white">
              <b v-if="f.fija" class="text-[11px] flex-1">{{ f.titulo }} <span class="text-rose-500">*</span></b>
              <input v-else v-model="f.titulo" class="flex-1 min-w-0 border rounded px-1 py-0.5 text-[11px]" placeholder="Título de la foto">
              <button v-if="!f.fija" @click="quitarFoto(i)" class="text-rose-600 px-1"><i class="fa-solid fa-trash text-xs"></i></button>
            </div>
          </div>
          <button v-if="extras < E.MAX_EXTRAS" @click="agregarFoto" class="h-28 border-2 border-dashed border-sky-300 rounded-xl text-sky-600 font-bold flex flex-col items-center justify-center"><i class="fa-solid fa-plus text-2xl"></i><span class="text-[11px]">Agregar foto ({{ extras }}/{{ E.MAX_EXTRAS }})</span></button>
        </div></div>
      <label class="block"><span class="text-xs font-bold text-slate-600">Observación</span><textarea v-model="r.observacion" rows="3" class="w-full border-2 rounded-xl px-2 py-2" placeholder="Estado general, daños, faltantes…"></textarea></label>
      <label class="block"><span class="text-xs font-bold text-slate-600">Registrado por</span><input v-model="r.tecnico" class="w-full border-2 rounded-xl px-2 py-2"></label>
      <button @click="guardar" :disabled="guardando || subiendo >= 0" class="w-full py-3 rounded-xl bg-sky-600 text-white font-extrabold disabled:opacity-40"><i :class="['fa-solid mr-1', guardando ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i>Registrar {{ r.tipo === 'ENTRADA' ? 'entrada' : 'salida' }}</button>
    </div>
  </div>`
};
