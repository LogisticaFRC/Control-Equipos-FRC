// <entrada-boton :eq="eq">: botón de la ficha del equipo (app técnicos) que abre el registro de entrada / salida · 2026-12-07
import EntradaForm from './entrada-form.view.js';
const { ref } = Vue;
export default {
  name: 'EntradaBoton',
  components: { EntradaForm },
  props: { eq: { type: Object, required: true } },
  setup() { const abierto = ref(false); return { abierto }; },
  template: `
  <div>
    <button v-if="!abierto" @click="abierto = true" class="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-4 text-left active:scale-[.99]"><span class="w-14 h-14 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center text-2xl"><i class="fa-solid fa-right-left"></i></span><span class="flex-1"><b class="block text-lg">Entrada / salida de equipo</b><span class="text-xs text-slate-500">4 fotos, estado y observación</span></span><i class="fa-solid fa-chevron-right text-slate-300"></i></button>
    <entrada-form v-else :eq="eq" app @guardado="abierto = false" @cerrar="abierto = false"></entrada-form>
  </div>`
};
