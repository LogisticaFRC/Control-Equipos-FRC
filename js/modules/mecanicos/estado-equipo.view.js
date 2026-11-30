// =====================================================================
// APP TÉCNICOS · TERRENO: switch Trabajando ↔ Fuera de servicio (2026-11-30)
// Pide confirmación con nombre y motivo. Cambia BD_INVENTARIO con frc_tecnico_cambiar_estado (sql/estado_tecnico.sql)
// y deja el cambio en Operaciones → "Cambios de estado (técnicos)".
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { textoEstado } from '../../core/comunes.js';
import { dispLocal } from './mecanicos.service.js';

const { ref, computed } = Vue;
const NOMBRE_KEY = 'frc_estado_nombre';

export default {
  name: 'EstadoEquipo',
  props: { eq: { type: Object, required: true } },
  template: `
<div class="bg-white rounded-2xl shadow-sm p-4" data-estado-equipo>
  <div class="flex items-center gap-3">
    <span :class="fuera ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'" class="w-12 h-12 rounded-2xl flex items-center justify-center text-xl"><i class="fa-solid" :class="fuera ? 'fa-ban' : 'fa-person-digging'"></i></span>
    <div class="flex-1">
      <div class="lbl">Estado del equipo</div>
      <div class="font-black text-lg" :class="fuera ? 'text-rose-700' : 'text-emerald-700'">{{ fuera ? 'Fuera de servicio' : (eq.disponibilidad === 'Operativo' ? 'Trabajando' : textoEstado(eq.disponibilidad)) }}</div>
    </div>
    <button @click="abrir" :aria-pressed="fuera" :class="fuera ? 'bg-rose-600' : 'bg-emerald-500'" class="relative w-16 h-9 rounded-full transition shrink-0" title="Cambiar Trabajando / Fuera de servicio">
      <span :class="fuera ? 'translate-x-7' : 'translate-x-0'" class="absolute top-1 left-1 w-7 h-7 rounded-full bg-white shadow transition-transform"></span>
    </button>
  </div>
  <div class="flex justify-between text-[10px] font-bold text-slate-400 mt-1 pr-1"><span></span><span>{{ fuera ? 'Fuera de servicio' : 'Trabajando' }}</span></div>

  <div v-if="conf" class="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center p-3" @click.self="conf = null">
    <div class="bg-white rounded-2xl w-full max-w-md p-5 space-y-3">
      <div class="text-lg font-black" :class="conf === 'Fuera de Servicio' ? 'text-rose-700' : 'text-emerald-700'"><i class="fa-solid fa-triangle-exclamation mr-1"></i>¿Cambiar el AFI {{ eq.afi }} a {{ conf === 'Fuera de Servicio' ? 'FUERA DE SERVICIO' : 'TRABAJANDO' }}?</div>
      <p class="text-sm text-slate-600">Ahora está: <b>{{ eq.disponibilidad === 'Operativo' ? 'Trabajando' : textoEstado(eq.disponibilidad) }}</b>. El cambio queda registrado y le llega a Operaciones.</p>
      <label class="block"><span class="lbl">Tu nombre y apellido *</span><input v-model="nombre" class="inp w-full" placeholder="Ej: Juan Pérez"></label>
      <label class="block"><span class="lbl">Motivo {{ conf === 'Fuera de Servicio' ? '*' : '(opcional)' }}</span><textarea v-model="motivo" rows="2" class="inp w-full" :placeholder="conf === 'Fuera de Servicio' ? 'Ej: fuga de aceite hidráulico, no parte…' : 'Ej: reparado, vuelve a trabajar'"></textarea></label>
      <div class="flex gap-2 pt-1">
        <button @click="conf = null" class="flex-1 py-3 rounded-xl border font-bold text-slate-600">Cancelar</button>
        <button @click="confirmar" :disabled="guardando || !nombre.trim() || (conf === 'Fuera de Servicio' && !motivo.trim())" :class="conf === 'Fuera de Servicio' ? 'bg-rose-600' : 'bg-emerald-600'" class="flex-[2] py-3 rounded-xl text-white font-extrabold disabled:opacity-40"><i class="fa-solid mr-1" :class="guardando ? 'fa-spinner fa-spin' : 'fa-check'"></i>Confirmar cambio</button>
      </div>
    </div>
  </div>
</div>`,
  setup(props) {
    const fuera = computed(() => props.eq.disponibilidad === 'Fuera de Servicio');
    const conf = ref(null), nombre = ref(''), motivo = ref(''), guardando = ref(false);
    const abrir = () => {
      if (!navigator.onLine) return alert('Sin señal: el estado del equipo solo se puede cambiar con internet.');
      try { nombre.value = localStorage.getItem(NOMBRE_KEY) || ''; } catch (e) { /* */ }
      motivo.value = ''; conf.value = fuera.value ? 'Operativo' : 'Fuera de Servicio';
    };
    const confirmar = async () => {
      guardando.value = true;
      try {
        const d = await sb(supabaseClient.rpc('frc_tecnico_cambiar_estado', { p_afi: String(props.eq.afi), p_estado: conf.value, p_nombre: nombre.value.trim(), p_motivo: motivo.value.trim() || null }));
        try { localStorage.setItem(NOMBRE_KEY, nombre.value.trim()); } catch (e) { /* */ }
        dispLocal(props.eq.afi, d || conf.value);
        conf.value = null;
        alert('Estado cambiado. Quedó registrado para Operaciones.');
      } catch (e) {
        alert((/frc_tecnico_cambiar_estado|schema cache|function/i.test(errMsg(e)) ? 'Falta ejecutar sql/estado_tecnico.sql en Supabase. ' : 'No se pudo cambiar el estado: ') + errMsg(e));
      } finally { guardando.value = false; }
    };
    return { fuera, conf, nombre, motivo, guardando, abrir, confirmar, textoEstado };
  }
};
