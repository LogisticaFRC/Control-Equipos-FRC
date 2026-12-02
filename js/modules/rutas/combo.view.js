// =====================================================================
// <combo-lista>: lista desplegable en la que también se puede escribir para filtrar (2026-12-02)
// props: opciones [{ v, t, sub?, grupo?, badge?, badgeCls? }], modelValue, placeholder, libre (acepta texto escrito)
// =====================================================================
const { ref, computed, watch, nextTick } = Vue;
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default {
  name: 'ComboLista',
  props: { opciones: { type: Array, default: () => [] }, modelValue: { default: '' }, placeholder: { type: String, default: 'Elegir o escribir…' }, libre: { type: Boolean, default: false }, limpiar: { type: Boolean, default: false } },
  emits: ['update:modelValue', 'elegir'],
  setup(props, { emit }) {
    const abierto = ref(false), q = ref(''), activo = ref(0), caja = ref(null), lista = ref(null);
    const textoDe = (v) => { const o = props.opciones.find(x => String(x.v) === String(v)); return o ? o.t : (props.libre ? String(v || '') : ''); };
    const texto = ref(textoDe(props.modelValue));
    watch(() => [props.modelValue, props.opciones.length], () => { if (!abierto.value) texto.value = props.limpiar ? '' : textoDe(props.modelValue); });
    const filtradas = computed(() => {
      const w = norm(q.value).split(/\s+/).filter(Boolean);
      const l = w.length ? props.opciones.filter(o => { const h = norm(`${o.t} ${o.sub || ''} ${o.grupo || ''}`); return w.every(p => h.includes(p)); }) : props.opciones;
      return l.slice(0, 300);
    });
    const conGrupos = computed(() => { const out = []; let g = null; filtradas.value.forEach((o, i) => { if (o.grupo && o.grupo !== g) { g = o.grupo; out.push({ cab: g, k: 'g' + i }); } out.push({ o, i, k: 'o' + i }); }); return out; });
    const abrir = () => { abierto.value = true; q.value = ''; activo.value = 0; };
    const elegir = (o) => { emit('update:modelValue', o.v); emit('elegir', o); texto.value = props.limpiar ? '' : o.t; abierto.value = false; };
    const escribir = (e) => { texto.value = e.target.value; q.value = e.target.value; abierto.value = true; activo.value = 0; if (props.libre) emit('update:modelValue', e.target.value); };
    const cerrar = () => setTimeout(() => { abierto.value = false; if (!props.libre) texto.value = props.limpiar ? '' : textoDe(props.modelValue); }, 150);
    const tecla = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); abierto.value = true; activo.value = Math.min(activo.value + 1, filtradas.value.length - 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activo.value = Math.max(activo.value - 1, 0); }
      else if (e.key === 'Enter') { e.preventDefault(); const o = filtradas.value[activo.value]; if (o) elegir(o); }
      else if (e.key === 'Escape') abierto.value = false;
      nextTick(() => { const el = lista.value && lista.value.querySelector('[data-act="1"]'); if (el) el.scrollIntoView({ block: 'nearest' }); });
    };
    return { abierto, texto, filtradas, conGrupos, activo, caja, lista, abrir, elegir, escribir, cerrar, tecla };
  },
  template: `
  <div class="relative" ref="caja">
    <div class="flex items-center border rounded-lg bg-white focus-within:ring-2 focus-within:ring-amber-300">
      <input :value="texto" @input="escribir" @focus="abrir" @blur="cerrar" @keydown="tecla" :placeholder="placeholder" class="flex-1 min-w-0 px-2 py-1.5 rounded-lg outline-none bg-transparent">
      <button type="button" tabindex="-1" @mousedown.prevent="abierto ? (abierto = false) : abrir()" class="px-2 text-slate-400"><i class="fa-solid fa-chevron-down text-[10px]"></i></button>
    </div>
    <div v-if="abierto" ref="lista" class="absolute z-[1200] left-0 right-0 min-w-[16rem] bg-white border rounded-xl shadow-2xl mt-1 max-h-72 overflow-y-auto text-xs">
      <template v-for="x in conGrupos" :key="x.k">
        <div v-if="x.cab" class="sticky top-0 bg-slate-100 text-slate-500 font-black uppercase text-[9px] px-3 py-1">{{ x.cab }}</div>
        <button v-else type="button" @mousedown.prevent="elegir(x.o)" :data-act="x.i === activo ? 1 : 0" :class="['w-full text-left px-3 py-1.5 flex items-center gap-2 border-b border-slate-50', x.i === activo ? 'bg-amber-50' : 'hover:bg-slate-50']">
          <span class="flex-1 min-w-0"><span class="font-semibold text-slate-800">{{ x.o.t }}</span><span v-if="x.o.sub" class="block text-[10px] text-slate-500 truncate">{{ x.o.sub }}</span></span>
          <span v-if="x.o.badge" :class="['text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap', x.o.badgeCls || 'bg-slate-100 text-slate-600']">{{ x.o.badge }}</span>
        </button>
      </template>
      <div v-if="!filtradas.length" class="px-3 py-3 text-slate-400">{{ libre ? 'Sin coincidencias: se usará lo escrito' : 'Sin coincidencias' }}</div>
    </div>
  </div>`
};
