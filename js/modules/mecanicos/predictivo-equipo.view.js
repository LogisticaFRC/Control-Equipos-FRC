// =====================================================================
// APP TÉCNICOS · INSPECCIÓN PREDICTIVA PENDIENTE DEL EQUIPO (2026-12-02)
// Operaciones la envía desde Fallas → Recomendaciones / Próxima falla (tabla bd_predictivo).
// El técnico revisa cada punto: Bien / Regular / Malo (+ observación y foto).
// Lo MALO queda como falla ABIERTA del equipo (bd_taller_problemas, igual que una OT Terreno).
// Requiere sql/predictivo.sql.
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { usuarioActivo } from '../../core/store.js';
import { mismoAfi, limpiarAfi } from '../../core/utils.js';
import { dbProblemas, TABLA_PROBLEMAS } from '../taller/taller.service.js';

const { ref, computed, onMounted } = Vue;
const TABLA = 'bd_predictivo';
const pendientes = ref([]);
let cargado = 0;
const cargar = async (forzar = false) => {
  if (!forzar && Date.now() - cargado < 120000) return;
  cargado = Date.now();
  try { pendientes.value = await sb(supabaseClient.from(TABLA).select('*').eq('estado', 'PENDIENTE').order('created_at')) || []; }
  catch (e) { pendientes.value = []; console.warn('predictivo:', errMsg(e)); }
};
const quien = () => { const u = usuarioActivo.value; return (u && (u.nombre || u.usuario)) || ''; };

export default {
  name: 'PredictivoEquipo',
  props: { eq: { type: Object, required: true } },
  setup(props) {
    const lista = computed(() => pendientes.value.filter(p => mismoAfi(p.afi, props.eq.afi)));
    const abierta = ref(null);      // fila en edición
    const res = ref([]);
    const tecnico = ref(quien());
    const guardando = ref(false);
    const subiendo = ref(-1);
    onMounted(() => cargar());
    const abrir = (p) => {
      abierta.value = p; tecnico.value = quien();
      res.value = (p.puntos || []).map((x, i) => ({ n: x.n || i + 1, texto: x.texto, detalle: x.detalle || '', estado: '', obs: '', foto: '' }));
    };
    const foto = async (i, ev) => {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      subiendo.value = i;
      try {
        const { comprimirImagen } = await import('../inventario/fotos-equipo.js');
        const blob = await comprimirImagen(file, 1600, 0.82);
        const nombre = `intervenciones_app/fotos/${limpiarAfi(props.eq.afi).replace(/[^\w-]/g, '')}_PRED${abierta.value.id}_${Date.now()}_${i + 1}.jpg`;
        res.value[i].foto = await subirArchivoStorage(nombre, new File([blob], nombre.split('/').pop(), { type: 'image/jpeg' }));
      } catch (e) { alert('No se pudo subir la foto: ' + errMsg(e)); }
      finally { subiendo.value = -1; }
    };
    const faltan = computed(() => res.value.filter(r => !r.estado).length);
    const guardar = async () => {
      if (faltan.value) return alert(`Faltan ${faltan.value} punto(s) por marcar.`);
      if (!String(tecnico.value || '').trim()) return alert('Escribe el nombre del técnico.');
      if (res.value.some(r => r.estado === 'MALO' && !String(r.obs).trim())) return alert('En los puntos MALOS escribe qué encontraste.');
      const p = abierta.value;
      const malos = res.value.filter(r => r.estado === 'MALO');
      if (!confirm(`¿Enviar la inspección predictiva del AFI ${p.afi}?` + (malos.length ? `\n\n${malos.length} punto(s) MALO quedarán como falla abierta del equipo.` : ''))) return;
      guardando.value = true;
      try {
        if (malos.length) {
          const filas = malos.map((r, k) => ({
            reparacion_id: null, ot_id: null, afi: limpiarAfi(p.afi), nave: null,
            inspeccion_id: `PRED-${p.id}`, item_n: k + 1, intervencion_id: null, tipo_intervencion: 'PREDICTIVA',
            descripcion: `${r.texto}: ${String(r.obs).trim()}`, sistema: null,
            necesita_repuesto: false, repuesto: null, cantidad: null, codigo_repuesto: null, serie_motor: null,
            foto_url: r.foto || null, fotos: r.foto ? [r.foto] : [],
            reportado_por: String(tecnico.value).trim(), estado: 'PENDIENTE'
          }));
          const creadas = await sb(supabaseClient.from(TABLA_PROBLEMAS).insert(filas).select());
          dbProblemas.value.push(...(creadas || []));
        }
        const cambios = { estado: 'REALIZADA', realizado_at: new Date().toISOString(), realizado_por: String(tecnico.value).trim(), resultados: res.value, hallazgos: malos.length };
        await sb(supabaseClient.from(TABLA).update(cambios).eq('id', p.id));
        pendientes.value = pendientes.value.filter(x => x.id !== p.id);
        abierta.value = null;
        alert('Inspección predictiva enviada ✓' + (malos.length ? ` · ${malos.length} falla(s) abiertas en el equipo.` : ''));
      } catch (e) { alert('No se pudo enviar: ' + errMsg(e)); }
      finally { guardando.value = false; }
    };
    const COL = { BIEN: 'bg-emerald-600 text-white border-emerald-600', REGULAR: 'bg-amber-500 text-white border-amber-500', MALO: 'bg-rose-600 text-white border-rose-600' };
    return { lista, abierta, res, tecnico, guardando, subiendo, abrir, foto, guardar, faltan, COL };
  },
  template: `
  <div v-if="lista.length" class="space-y-3">
    <template v-if="!abierta">
      <button v-for="p in lista" :key="p.id" @click="abrir(p)" class="w-full bg-emerald-50 border-2 border-emerald-400 rounded-2xl shadow-sm p-4 flex items-center gap-4 text-left active:scale-[.99]">
        <span class="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-2xl"><i class="fa-solid fa-stethoscope"></i></span>
        <span class="flex-1"><b class="block text-lg text-emerald-900">Inspección predictiva pendiente</b><span class="text-xs text-emerald-800">{{ (p.puntos || []).length }} puntos a revisar · pedida por {{ p.creado_por || 'Operaciones' }}</span></span>
        <i class="fa-solid fa-chevron-right text-emerald-400"></i>
      </button>
    </template>
    <div v-else class="bg-white rounded-2xl shadow-sm border-2 border-emerald-400 overflow-hidden">
      <div class="bg-emerald-700 text-white px-4 py-3 flex items-center gap-2"><i class="fa-solid fa-stethoscope"></i><b>Inspección predictiva · AFI {{ abierta.afi }}</b><button @click="abierta = null" class="ml-auto text-xl"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="p-4 space-y-3">
        <p v-if="abierta.nota" class="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900"><i class="fa-solid fa-note-sticky mr-1"></i>{{ abierta.nota }}</p>
        <div v-for="(r, i) in res" :key="i" class="border rounded-xl p-3 space-y-2">
          <div><b class="text-slate-800">{{ i + 1 }}. {{ r.texto }}</b><div v-if="r.detalle" class="text-xs text-slate-500">{{ r.detalle }}</div></div>
          <div class="grid grid-cols-3 gap-2">
            <button v-for="e in ['BIEN','REGULAR','MALO']" :key="e" @click="r.estado = e" :class="['py-2.5 rounded-xl border-2 font-extrabold text-sm', r.estado === e ? COL[e] : 'bg-white text-slate-600 border-slate-200']">{{ e === 'BIEN' ? 'Bien' : e === 'REGULAR' ? 'Regular' : 'Malo' }}</button>
          </div>
          <template v-if="r.estado && r.estado !== 'BIEN'">
            <textarea v-model="r.obs" rows="2" class="inp w-full text-sm" :placeholder="r.estado === 'MALO' ? 'Qué encontraste (queda como falla abierta)' : 'Observación'"></textarea>
            <div class="flex items-center gap-2">
              <label class="px-3 py-2 rounded-xl bg-slate-100 font-bold text-sm text-slate-700 cursor-pointer"><i :class="['fa-solid mr-1', subiendo === i ? 'fa-spinner fa-spin' : 'fa-camera']"></i>{{ r.foto ? 'Cambiar foto' : 'Foto' }}<input type="file" accept="image/*" capture="environment" class="hidden" @change="foto(i, $event)"></label>
              <img v-if="r.foto" :src="r.foto" class="h-14 w-14 object-cover rounded-lg border">
            </div>
          </template>
        </div>
        <label class="block"><span class="lbl">Técnico</span><input v-model="tecnico" class="inp w-full"></label>
        <button @click="guardar" :disabled="guardando || subiendo >= 0" class="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold disabled:opacity-40"><i :class="['fa-solid mr-1', guardando ? 'fa-spinner fa-spin' : 'fa-paper-plane']"></i>Enviar inspección<span v-if="faltan" class="font-normal"> · faltan {{ faltan }}</span></button>
      </div>
    </div>
  </div>`
};
