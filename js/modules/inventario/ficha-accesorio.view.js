// =====================================================================
// PERFIL · FICHA TÉCNICA DE ACCESORIOS (2026-12-17)
// Pluma (grúa articulada de camión pluma), rampla, cama baja… Cada tipo con SUS datos (BD_INVENTARIO.ficha, jsonb):
//  · PLUMA: datos de la placa / catálogo del fabricante (momento de elevación t·m, capacidad máx., alcance
//    hidráulico, tabla de carga radio → kg, giro, presión, caudal, estabilizadores…) — lo que se pide para
//    planificar un izaje y para certificar.
//  · RAMPLA / CAMA BAJA: capacidad de carga, tara, PBV, ejes, plataforma, suspensión, neumáticos.
//  · Todos: certificación / inspección (organismo, N°, fecha y vencimiento, normalmente anual).
// Requiere sql/inventario_accesorios_ficha.sql.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbEquipos, puedeEditar } from '../../core/store.js';
import { TABLA_INVENTARIO } from './inventario.mapper.js';
import { EnlaceAccesorios, MantAccesorio, mantencionesAcc, FREC_MESES_DEFECTO } from './accesorios.js';
import { abrirFormularioNuevaMantencion, formMant } from '../historial/historial.service.js';

const { ref, computed, watch } = Vue;
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const CAMPOS = {
  PLUMA: [
    { t: 'Identificación', c: [['fabricante', 'Fabricante (ej. Palfinger, Hiab, Fassi, HMF)'], ['modelo_grua', 'Modelo de la grúa'], ['serie', 'N° de serie'], ['anio_fab', 'Año de fabricación'], ['clase_en', 'Clasificación EN 12999 (ej. HC1 HD5/S1)']] },
    { t: 'Capacidad de levante', c: [['momento_tm', 'Momento máximo de elevación (t·m)'], ['cap_max_kg', 'Capacidad máxima de carga (kg)'], ['cap_max_radio', '… a radio de (m)'], ['cap_alcance_kg', 'Carga en alcance máximo (kg)'], ['momento_giro', 'Momento / par de giro (t·m)']] },
    { t: 'Alcance', c: [['alcance_h', 'Alcance hidráulico horizontal máx. (m)'], ['alcance_v', 'Alcance vertical máx. desde el piso (m)'], ['ext_hidr', 'N° de extensiones hidráulicas'], ['ext_man', 'N° de extensiones manuales'], ['jib', 'Fly-jib / plumín (alcance m o "no tiene")'], ['giro', 'Ángulo de giro (° o "infinito")']] },
    { t: 'Hidráulica y apoyo', c: [['presion_bar', 'Presión de trabajo (bar)'], ['caudal', 'Caudal de la bomba (l/min)'], ['aceite_l', 'Estanque de aceite (l)'], ['apoyo_m', 'Ancho de apoyo estabilizadores (m)'], ['peso_grua', 'Peso propio de la grúa (kg)'], ['control', 'Control (palanca / radio control)'], ['limitador', 'Limitador de momento de carga (sí / no)'], ['cabrestante', 'Cabrestante / winche (capacidad kg)']] }
  ],
  REMOLQUE: [
    { t: 'Identificación', c: [['fabricante', 'Fabricante'], ['modelo_acc', 'Modelo'], ['serie', 'N° de serie / VIN'], ['anio_fab', 'Año de fabricación'], ['patente', 'Patente (si tiene)']] },
    { t: 'Capacidad', c: [['cap_carga_kg', 'Capacidad de carga (kg)'], ['tara_kg', 'Tara / peso propio (kg)'], ['pbv_kg', 'Peso bruto vehicular (kg)'], ['carga_eje', 'Carga por eje (kg)']] },
    { t: 'Dimensiones y estructura', c: [['largo', 'Largo plataforma (m)'], ['ancho', 'Ancho plataforma (m)'], ['alto_piso', 'Altura del piso (m)'], ['ejes', 'N° de ejes'], ['suspension', 'Suspensión (neumática / mecánica)'], ['neumaticos', 'Neumáticos (medida)'], ['rampas', 'Rampas de carga (tipo)'], ['quinta_rueda', 'King pin / enganche']] }
  ],
  OTRO: [
    { t: 'Identificación', c: [['fabricante', 'Fabricante'], ['modelo_acc', 'Modelo'], ['serie', 'N° de serie'], ['anio_fab', 'Año de fabricación']] },
    { t: 'Datos técnicos', c: [['capacidad', 'Capacidad'], ['peso', 'Peso propio (kg)'], ['dimensiones', 'Dimensiones'], ['otros', 'Otros datos']] }
  ]
};
export const claseAccesorio = (e) => { const t = up(e && e.tipo); return /PLUMA|GRUA|BRAZO/.test(t) ? 'PLUMA' : /RAMPLA|CAMA ?BAJA|REMOLQUE|CARRO/.test(t) ? 'REMOLQUE' : 'OTRO'; };
const diasA = (iso) => (iso ? Math.round((new Date(iso + 'T12:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00')) / 864e5) : null);

export default {
  name: 'FichaAccesorio',
  props: { eq: { type: Object, required: true } },
  emits: ['abrir'],
  components: { EnlaceAccesorios, MantAccesorio },
  template: /* html */ `
<div class="space-y-4 text-xs">
  <div class="flex flex-wrap items-center gap-2">
    <h3 class="font-black text-slate-800 uppercase text-sm flex-1"><i class="fa-solid fa-clipboard-list text-indigo-600 mr-1"></i>Ficha técnica · {{ clase === 'PLUMA' ? 'Pluma / grúa articulada' : clase === 'REMOLQUE' ? 'Rampla / cama baja' : 'Accesorio' }}</h3>
    <template v-if="puedeEditar">
      <button v-if="!editando" @click="editar" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold"><i class="fa-solid fa-pen mr-1"></i>Editar ficha</button>
      <template v-else><button @click="guardar" :disabled="guardando" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"><i :class="['fa-solid mr-1', guardando ? 'fa-spinner fa-spin' : 'fa-floppy-disk']"></i>Guardar</button>
        <button @click="editando = false" class="px-3 py-1.5 rounded-lg border font-bold">Cancelar</button></template>
    </template>
  </div>

  <!-- MANTENCIÓN POR TIEMPO (lo más importante de la pluma: normalmente cada 6 meses) -->
  <div class="grid lg:grid-cols-3 gap-3">
    <mant-accesorio :e="eq" grande @registrar="registrarMant"></mant-accesorio>
    <div class="lg:col-span-2 bg-white rounded-xl border overflow-hidden">
      <div class="px-3 py-2 bg-slate-100 font-black uppercase text-slate-600 flex items-center gap-2"><span class="flex-1">Mantenciones registradas ({{ mants.length }})</span>
        <label class="normal-case font-bold text-slate-600 flex items-center gap-1">Frecuencia
          <select :value="frec" @change="cambiarFrec($event.target.value)" :disabled="!puedeEditar" class="p-1 border rounded bg-white"><option v-for="n in [3, 4, 6, 12]" :key="n" :value="n">cada {{ n }} meses</option></select></label></div>
      <div class="max-h-44 overflow-y-auto divide-y">
        <div v-for="i in mants" :key="i.id" class="px-3 py-1.5 flex gap-3"><b class="font-mono w-24">{{ fecha(i.fecha) }}</b><span class="font-bold">{{ i.causa }}</span><span class="text-slate-500 truncate flex-1">{{ i.tipoMant }}{{ i.causaDetallada ? ' · ' + i.causaDetallada : '' }}</span></div>
        <p v-if="!mants.length" class="p-4 text-center text-slate-400">Sin mantenciones en el Historial. Usa "Registrar mantención" (causa MANTENCIÓN · PREVENTIVA).</p>
      </div>
    </div>
  </div>

  <div class="grid lg:grid-cols-3 gap-3">
    <div class="bg-white rounded-xl border p-3"><enlace-accesorios :e="eq" :editar="puedeEditar" @abrir="$emit('abrir', $event)"></enlace-accesorios>
      <p v-if="!eq.montadoEn" class="text-slate-400 mt-1">No está enlazado a ningún camión.</p></div>
    <div v-if="clase === 'PLUMA'" class="bg-slate-900 text-white rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
      <div><div class="text-[9px] uppercase text-slate-400">Momento máx.</div><b class="text-lg text-amber-300">{{ f.momento_tm ? f.momento_tm + ' t·m' : '—' }}</b></div>
      <div><div class="text-[9px] uppercase text-slate-400">Capacidad máx.</div><b class="text-lg text-[#35ff69]">{{ f.cap_max_kg ? miles(f.cap_max_kg) + ' kg' : '—' }}</b><div v-if="f.cap_max_radio" class="text-[10px] text-slate-400">a {{ f.cap_max_radio }} m</div></div>
      <div><div class="text-[9px] uppercase text-slate-400">Alcance hidr.</div><b class="text-lg text-sky-300">{{ f.alcance_h ? f.alcance_h + ' m' : '—' }}</b><div v-if="f.cap_alcance_kg" class="text-[10px] text-slate-400">{{ miles(f.cap_alcance_kg) }} kg en punta</div></div>
    </div>
    <div v-else-if="clase === 'REMOLQUE'" class="bg-slate-900 text-white rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
      <div><div class="text-[9px] uppercase text-slate-400">Capacidad carga</div><b class="text-lg text-[#35ff69]">{{ f.cap_carga_kg ? miles(f.cap_carga_kg) + ' kg' : '—' }}</b></div>
      <div><div class="text-[9px] uppercase text-slate-400">Plataforma</div><b class="text-lg text-sky-300">{{ f.largo ? f.largo + ' × ' + (f.ancho || '?') + ' m' : '—' }}</b></div>
      <div><div class="text-[9px] uppercase text-slate-400">Ejes</div><b class="text-lg text-amber-300">{{ f.ejes || '—' }}</b></div>
    </div>
    <div :class="['rounded-xl border p-3', estCert.cls]">
      <div class="font-black uppercase"><i class="fa-solid fa-certificate mr-1"></i>Certificación / inspección</div>
      <div class="mt-1">{{ f.cert_organismo || 'Sin organismo' }}{{ f.cert_numero ? ' · N° ' + f.cert_numero : '' }}</div>
      <div class="font-bold">{{ estCert.t }}</div>
    </div>
  </div>

  <div v-for="s in secciones" :key="s.t" class="bg-white rounded-xl border overflow-hidden">
    <div class="px-3 py-2 bg-slate-100 font-black uppercase text-slate-600">{{ s.t }}</div>
    <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-100">
      <label v-for="c in s.c" :key="c[0]" class="bg-white px-3 py-2 block"><span class="block text-[10px] font-bold text-slate-500">{{ c[1] }}</span>
        <input v-if="editando" v-model="form[c[0]]" class="mt-0.5 w-full p-1.5 border rounded font-bold">
        <b v-else class="block mt-0.5" :class="f[c[0]] ? 'text-slate-800' : 'text-slate-300'">{{ f[c[0]] || '—' }}</b></label>
    </div>
  </div>

  <!-- Tabla de carga (pluma): radio → kg -->
  <div v-if="clase === 'PLUMA'" class="bg-white rounded-xl border overflow-hidden">
    <div class="px-3 py-2 bg-slate-100 font-black uppercase text-slate-600 flex items-center gap-2"><span class="flex-1">Tabla de carga (diagrama de la grúa)</span>
      <button v-if="editando" @click="form.tabla.push({ r: '', kg: '' })" class="px-2 py-1 rounded border bg-white font-bold normal-case"><i class="fa-solid fa-plus mr-1"></i>Fila</button></div>
    <table class="w-full text-center">
      <thead class="text-[10px] uppercase text-slate-500"><tr><th class="p-2">Radio (m)</th><th class="p-2">Carga máxima (kg)</th><th v-if="editando"></th></tr></thead>
      <tbody class="divide-y">
        <tr v-for="(x, i) in (editando ? form.tabla : (f.tabla || []))" :key="i">
          <td class="p-1.5"><input v-if="editando" v-model="x.r" class="w-24 p-1 border rounded text-center"><b v-else>{{ x.r }}</b></td>
          <td class="p-1.5"><input v-if="editando" v-model="x.kg" class="w-32 p-1 border rounded text-center"><b v-else class="font-mono">{{ x.kg ? miles(x.kg) : '' }}</b></td>
          <td v-if="editando"><button @click="form.tabla.splice(i, 1)" class="text-rose-600 px-2"><i class="fa-solid fa-xmark"></i></button></td>
        </tr>
        <tr v-if="!(editando ? form.tabla : (f.tabla || [])).length"><td colspan="3" class="p-4 text-slate-400">Sin tabla de carga: cópiala del diagrama pegado en la columna de la grúa o del catálogo del fabricante.</td></tr>
      </tbody>
    </table>
  </div>

  <div class="bg-white rounded-xl border overflow-hidden">
    <div class="px-3 py-2 bg-slate-100 font-black uppercase text-slate-600">Certificación / inspección del equipo</div>
    <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-100">
      <label v-for="c in CERT" :key="c[0]" class="bg-white px-3 py-2 block"><span class="block text-[10px] font-bold text-slate-500">{{ c[1] }}</span>
        <input v-if="editando" v-model="form[c[0]]" :type="c[2] || 'text'" class="mt-0.5 w-full p-1.5 border rounded font-bold">
        <b v-else class="block mt-0.5" :class="f[c[0]] ? 'text-slate-800' : 'text-slate-300'">{{ c[2] === 'date' && f[c[0]] ? fecha(f[c[0]]) : (f[c[0]] || '—') }}</b></label>
    </div>
  </div>
  <label class="block bg-white rounded-xl border p-3"><span class="block text-[10px] font-bold text-slate-500 uppercase">Observaciones</span>
    <textarea v-if="editando" v-model="form.obs" rows="3" class="mt-1 w-full p-2 border rounded"></textarea>
    <p v-else class="mt-1 whitespace-pre-line" :class="f.obs ? 'text-slate-700' : 'text-slate-300'">{{ f.obs || '—' }}</p></label>
</div>`,
  setup(props) {
    const clase = computed(() => claseAccesorio(props.eq));
    const secciones = computed(() => CAMPOS[clase.value]);
    const f = computed(() => (props.eq && props.eq.ficha && typeof props.eq.ficha === 'object' ? props.eq.ficha : {}));
    const CERT = [['cert_organismo', 'Organismo certificador'], ['cert_numero', 'N° de certificado'], ['cert_fecha', 'Fecha de certificación', 'date'], ['cert_vence', 'Vence', 'date']];
    const editando = ref(false), guardando = ref(false), form = ref({ tabla: [] });
    watch(() => props.eq && props.eq.id, () => { editando.value = false; });
    const editar = () => { form.value = JSON.parse(JSON.stringify({ tabla: [], ...f.value })); if (!Array.isArray(form.value.tabla)) form.value.tabla = []; editando.value = true; };
    const guardar = async () => {
      guardando.value = true;
      const ficha = { ...form.value, tabla: (form.value.tabla || []).filter(x => String(x.r || '').trim() || String(x.kg || '').trim()) };
      try {
        await sb(supabaseClient.from(TABLA_INVENTARIO).update({ ficha }).eq('id', props.eq.id));
        props.eq.ficha = ficha;
        const i = dbEquipos.value.findIndex(x => x.id === props.eq.id); if (i >= 0) dbEquipos.value[i] = { ...dbEquipos.value[i], ficha };
        editando.value = false;
      } catch (e) { alert(/ficha|column|schema cache/i.test(errMsg(e)) ? 'Falta ejecutar sql/inventario_accesorios_ficha.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(e)); }
      finally { guardando.value = false; }
    };
    const fecha = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : iso; };
    const estCert = computed(() => {
      const d = diasA(f.value.cert_vence);
      if (d === null) return { t: 'Sin fecha de vencimiento', cls: 'bg-slate-50 border-slate-200 text-slate-600' };
      if (d < 0) return { t: `VENCIDA hace ${-d} día(s) (${fecha(f.value.cert_vence)})`, cls: 'bg-rose-50 border-rose-300 text-rose-700' };
      if (d <= 30) return { t: `Vence en ${d} día(s) (${fecha(f.value.cert_vence)})`, cls: 'bg-amber-50 border-amber-300 text-amber-800' };
      return { t: `Vigente hasta ${fecha(f.value.cert_vence)}`, cls: 'bg-emerald-50 border-emerald-300 text-emerald-800' };
    });
    const miles = (v) => { const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? v : n.toLocaleString('es-CL'); };
    const mants = computed(() => mantencionesAcc(props.eq));
    const frec = computed(() => Number(f.value.frec_meses) || FREC_MESES_DEFECTO);
    const registrarMant = () => { abrirFormularioNuevaMantencion(props.eq.afi); const fm = formMant.value; fm.causa = 'MANTENCION'; fm.tipoMant = 'PREVENTIVA'; fm.tipoHorasMant = ''; };
    const cambiarFrec = async (n) => {
      const ficha = { ...f.value, frec_meses: Number(n) };
      try { await sb(supabaseClient.from(TABLA_INVENTARIO).update({ ficha }).eq('id', props.eq.id)); props.eq.ficha = ficha; const i = dbEquipos.value.findIndex(x => x.id === props.eq.id); if (i >= 0) dbEquipos.value[i] = { ...dbEquipos.value[i], ficha }; }
      catch (e) { alert(/ficha|column|schema cache/i.test(errMsg(e)) ? 'Falta ejecutar sql/inventario_accesorios_ficha.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(e)); }
    };
    return { mants, frec, registrarMant, cambiarFrec, miles, clase, secciones, f, CERT, editando, guardando, form, editar, guardar, fecha, estCert, puedeEditar };
  }
};
