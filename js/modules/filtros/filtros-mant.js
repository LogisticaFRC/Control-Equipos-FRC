// =====================================================================
// FILTROS · por tipo de mantención y aceites compatibles del modelo (2026-12-02)
// Igual que el Perfil del equipo: qué filtros (y cuántos) van en la mantención 250 / 500 / 1000
// (configuración del módulo Costos) con el total de cada una, y los ACEITES que se han usado
// en ese modelo según el Historial (litros promedio por tipo de mantención).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbFiltros } from '../../core/store.js';
import { equiposDelModelo, catalogo } from './filtros.service.js';
import { TABLA_FILTROS } from './filtros.mapper.js';
import * as A from './aceites-modelo.js';
import { costoModelo, incluyeTipo, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, configCostos, cargarConfigCostos } from '../costos/costos.service.js';

export { TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, cargarConfigCostos };

/** Costo por mantención del modelo (lee la configuración de Costos para que sea reactivo). */
export const mantDelModelo = (marca, modelo) => { void configCostos.value; return costoModelo(marca, modelo); };
export const vaEnMant = (t, mt) => { void configCostos.value; return incluyeTipo(t, mt); };

// ---------- Edición (módulo Filtros): cantidad y en qué mantención va cada tipo ----------
const SQL_MANT = 'Falta ejecutar sql/filtros_mant.sql en Supabase (columnas mant y elegido de bd_filtros).';
const idsDe = (t) => t.filas.map(r => r.appId || r.id).filter(x => x != null);
const aplicarLocal = (ids, cambios) => { const s = new Set(ids.map(String)); dbFiltros.value = dbFiltros.value.map(a => (s.has(String(a.id)) ? { ...a, ...cambios } : a)); };
/** Cambia la cantidad del tipo en ese modelo (todos sus códigos equivalentes). */
export const cambiarCantidad = async (t, valor) => {
  const n = Math.max(1, Math.round(Number(valor) || 0));
  if (n === Number(t.cantidad)) return;
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ cantidad: n, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { cantidad: n }); }
  catch (e) { alert('No se pudo guardar la cantidad: ' + errMsg(e)); }
};
/** Opciones de precio del tipo: cada código × proveedor con su precio (para elegir el precio real). */
export const opcionesPrecio = (t) => t.filas.flatMap(r => Object.entries(catalogo.value.get(r.codigo)?.precios || {}).map(([prov, p]) => ({ v: r.codigo + '||' + prov, codigo: r.codigo, proveedor: prov, precio: p.precio })))
  .sort((a, b) => a.precio - b.precio);
export const valorElegido = (t) => (t.elegido ? t.elegido.codigo + '||' + t.elegido.proveedor : '');
/** Guarda el proveedor (y código) elegido para el precio real del tipo; '' = volver al más barato. */
export const elegirProveedor = async (t, v) => {
  const [codigo, proveedor] = String(v || '').split('||');
  const elegido = codigo && proveedor ? { codigo, proveedor } : null;
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ elegido, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { elegido }); }
  catch (e) { alert(/elegido/i.test(errMsg(e)) ? SQL_MANT : 'No se pudo guardar: ' + errMsg(e)); }
};
/** Pone / quita el ✓ de una mantención (250 / 500 / 1000) para ese tipo en ese modelo. */
export const alternarMant = async (t, mt) => {
  const mant = {}; TIPOS_MANT.forEach(x => { mant[x] = vaEnMant(t, x); });
  mant[mt] = !mant[mt];
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ mant, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { mant }); }
  catch (e) { alert(/mant/i.test(errMsg(e)) ? SQL_MANT : 'No se pudo guardar: ' + errMsg(e)); }
};
/** N° de filtros (unidades) de una mantención. */
export const unidadesMant = (por) => (por.items || []).reduce((s, t) => s + (Number(t.cantidad) || 1), 0);

const fmt$ = (n) => (Number(n) > 0 ? '$' + Math.round(Number(n)).toLocaleString('es-CL') : '-');
/** <aceites-modelo :marca :modelo :editable>: aceites del modelo con precio, ✓ por mantención y total (filtros + aceites). */
export const AceitesModelo = {
  name: 'AceitesModelo',
  props: { marca: String, modelo: String, editable: Boolean },
  setup(props) {
    const { computed, ref, onMounted } = Vue;
    onMounted(() => A.cargarAceitesModelo());
    const lista = computed(() => A.aceitesEfectivos(props.marca, props.modelo));
    const costo = computed(() => mantDelModelo(props.marca, props.modelo));
    const nuevo = ref('');
    const disponibles = computed(() => A.LISTA_ACEITES.filter(x => !lista.value.some(a => a.key === x.key)));
    const agregar = () => { A.agregarAceiteModelo(props.marca, props.modelo, nuevo.value); nuevo.value = ''; };
    const m = (fn) => (...args) => fn(props.marca, props.modelo, ...args);
    return { lista, costo, nuevo, disponibles, agregar, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, fmt$, falta: A.faltaTablaAceites, SQL: A.SQL_ACEITES,
      alternar: m(A.alternarMantAceite), litros: m(A.cambiarLitros), quitar: m(A.quitarAceiteModelo), precio: A.cambiarPrecioAceite };
  },
  template: `
  <div class="border rounded-xl overflow-hidden">
    <div class="bg-amber-50 border-b border-amber-200 px-3 py-2 flex flex-wrap items-center gap-2"><i class="fa-solid fa-oil-can text-amber-600"></i><b class="text-xs uppercase text-amber-900">Aceites del equipo</b>
      <span class="text-[10px] text-amber-800/70">· litros y precio por litro; ✓ en las mantenciones donde se cambia. Lo sin guardar viene del Historial.</span>
      <span v-if="editable && disponibles.length" class="ml-auto flex items-center gap-1"><select v-model="nuevo" class="border rounded px-1 py-0.5 text-[11px]"><option value="">+ Agregar aceite…</option><option v-for="a in disponibles" :key="a.key" :value="a.key">{{ a.nombre }}</option></select><button @click="agregar" :disabled="!nuevo" class="px-2 py-0.5 rounded bg-amber-500 text-white text-[11px] font-bold disabled:opacity-40">Agregar</button></span>
    </div>
    <p v-if="falta" class="bg-rose-50 text-rose-700 text-xs font-bold px-3 py-2">{{ SQL }}</p>
    <table class="w-full text-xs whitespace-nowrap">
      <thead class="bg-slate-100 text-slate-600 uppercase text-[9px]"><tr><th class="p-2 text-left">Aceite</th><th class="p-2 text-center">Litros</th><th class="p-2 text-center">Precio / L</th><th v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center" :class="ESTILO_MANT.texto[mt]">{{ ETIQ_MANT[mt] }}</th><th class="p-2 text-right">Costo</th><th class="p-2 text-left">Historial</th><th v-if="editable"></th></tr></thead>
      <tbody class="divide-y">
        <tr v-if="!lista.length"><td :colspan="editable ? 9 : 8" class="p-3 text-center text-slate-400">Sin aceites para este modelo{{ editable ? ': agrégalos arriba' : '' }}.</td></tr>
        <tr v-for="a in lista" :key="a.key" class="hover:bg-slate-50">
          <td class="p-2 font-extrabold text-slate-800">{{ a.nombre }} <span v-if="!a.guardado" class="ml-1 text-[9px] font-bold px-1 rounded bg-slate-100 text-slate-500" title="Propuesto con el Historial; al editarlo queda guardado">sugerido</span></td>
          <td class="p-2 text-center"><input v-if="editable" type="number" min="0" step="0.5" :value="a.litros" @change="litros(a, $event.target.value)" class="w-16 text-center border rounded px-1 py-0.5"><span v-else>{{ a.litros }}</span> L</td>
          <td class="p-2 text-center"><input v-if="editable" type="number" min="0" :value="a.precio || ''" placeholder="$/L" @change="precio(a.key, $event.target.value)" class="w-20 text-center border rounded px-1 py-0.5 font-mono"><span v-else class="font-mono">{{ fmt$(a.precio) }}</span></td>
          <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center">
            <button v-if="editable" @click="alternar(a, mt)" :class="['px-1.5 py-0.5 rounded-full font-bold text-[10px] border', a.mant[mt] ? ESTILO_MANT.chip[mt] + ' border-transparent' : 'border-dashed border-slate-300 text-slate-300 hover:text-slate-600']"><i :class="['fa-solid', a.mant[mt] ? 'fa-check' : 'fa-plus']"></i> {{ a.mant[mt] ? a.litros + ' L' : '' }}</button>
            <template v-else><span v-if="a.mant[mt]" :class="['px-1.5 py-0.5 rounded-full font-bold text-[10px]', ESTILO_MANT.chip[mt]]"><i class="fa-solid fa-check"></i> {{ a.litros }} L</span><span v-else class="text-slate-300">—</span></template>
          </td>
          <td class="p-2 text-right font-mono font-bold">{{ a.precio ? fmt$(a.costo) : 'sin precio' }}</td>
          <td class="p-2 text-[10px] text-slate-500">{{ a.hist ? a.hist.n + ' uso(s) · prom ' + a.hist.prom + ' L' : '—' }}</td>
          <td v-if="editable" class="p-2 text-center"><button @click="quitar(a)" class="text-rose-600" title="Quitar de este modelo"><i class="fa-solid fa-trash"></i></button></td>
        </tr>
      </tbody>
      <tfoot class="text-[11px]">
        <tr class="bg-amber-50 text-amber-900 font-bold"><td class="p-2 uppercase" colspan="3">Total aceites</td><td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><div class="font-mono">{{ fmt$(costo.por[mt].aceites) }}</div><div class="text-[9px] font-normal">{{ costo.por[mt].litros }} L</div></td><td :colspan="editable ? 3 : 2"></td></tr>
        <tr class="bg-slate-900 text-white font-extrabold"><td class="p-2 uppercase" colspan="3">Total mantención <span class="font-normal normal-case text-slate-300">(filtros + aceites{{ costo.por['250'].extra || costo.por['500'].extra || costo.por['1000'].extra ? ' + adicional' : '' }})</span></td>
          <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><div class="font-mono text-base text-[#35ff69]">{{ fmt$(costo.por[mt].total) }}</div><div class="text-[9px] font-normal text-slate-300">filtros {{ fmt$(costo.por[mt].filtros) }} · aceites {{ fmt$(costo.por[mt].aceites) }}</div></td><td :colspan="editable ? 3 : 2"></td></tr>
      </tfoot>
    </table>
  </div>`
};
export { fmt$ };
