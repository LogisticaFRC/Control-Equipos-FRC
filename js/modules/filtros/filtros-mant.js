// =====================================================================
// FILTROS · por tipo de mantención y aceites compatibles del modelo (2026-12-02)
// Igual que el Perfil del equipo: qué filtros (y cuántos) van en la mantención 250 / 500 / 1000
// (configuración del módulo Costos) con el total de cada una, y los ACEITES que se han usado
// en ese modelo según el Historial (litros promedio por tipo de mantención).
// =====================================================================
import { dbIntervenciones } from '../../core/store.js';
import { mismoAfi } from '../../core/utils.js';
import { ACEITES } from '../historial/historial.mapper.js';
import { equiposDelModelo } from './filtros.service.js';
import { costoModelo, incluye, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, configCostos, cargarConfigCostos } from '../costos/costos.service.js';

export { TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, cargarConfigCostos };
const nombreAceite = (a) => a.label || String(a.key).replace(/_/g, ' ').toUpperCase();
const tipoMantDe = (r) => { const m = String(r.tipoHorasMant || r.tipoMant || '').match(/1000|500|250/); return m ? m[0] : ''; };
const num = (v) => Number(String(v ?? '').replace(',', '.')) || 0;

/** Costo por mantención del modelo (lee la configuración de Costos para que sea reactivo). */
export const mantDelModelo = (marca, modelo) => { void configCostos.value; return costoModelo(marca, modelo); };
export const vaEnMant = (tipo, mt) => { void configCostos.value; return incluye(tipo, mt); };
/** N° de filtros (unidades) de una mantención. */
export const unidadesMant = (por) => (por.items || []).reduce((s, t) => s + (Number(t.cantidad) || 1), 0);

/** Aceites usados en equipos de ese modelo (Historial): litros promedio por mantención 250 / 500 / 1000. */
export const aceitesDelModelo = (marca, modelo) => {
  const afis = equiposDelModelo(marca, modelo).map(e => e.afi);
  if (!afis.length) return [];
  const regs = dbIntervenciones.value.filter(r => afis.some(a => mismoAfi(a, r.afi)));
  return ACEITES.map(a => {
    const usos = regs.map(r => ({ r, l: num(r[a.key]) })).filter(x => x.l > 0);
    if (!usos.length) return null;
    const por = {};
    TIPOS_MANT.forEach(mt => { const l = usos.filter(x => tipoMantDe(x.r) === mt).map(x => x.l); por[mt] = l.length ? { n: l.length, prom: Math.round(l.reduce((s, v) => s + v, 0) / l.length * 10) / 10 } : null; });
    const ultimo = usos.map(x => x.r.fecha).filter(Boolean).sort().pop() || '';
    return { key: a.key, nombre: nombreAceite(a), n: usos.length, total: Math.round(usos.reduce((s, x) => s + x.l, 0) * 10) / 10, por, ultimo };
  }).filter(Boolean).sort((a, b) => b.n - a.n);
};

const fmt$ = (n) => (Number(n) > 0 ? '$' + Math.round(Number(n)).toLocaleString('es-CL') : '-');
const fFecha = (f) => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : (f || '-'); };
/** <aceites-modelo :marca :modelo>: aceites compatibles del modelo (Historial). */
export const AceitesModelo = {
  name: 'AceitesModelo',
  props: { marca: String, modelo: String },
  setup(props) {
    const { computed } = Vue;
    const lista = computed(() => aceitesDelModelo(props.marca, props.modelo));
    return { lista, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, fFecha };
  },
  template: `
  <div class="border rounded-xl overflow-hidden">
    <div class="bg-amber-50 border-b border-amber-200 px-3 py-2 flex items-center gap-2"><i class="fa-solid fa-oil-can text-amber-600"></i><b class="text-xs uppercase text-amber-900">Aceites compatibles</b><span class="text-[10px] text-amber-800/70">· usados en equipos de este modelo según el Historial (litros promedio por mantención)</span></div>
    <p v-if="!lista.length" class="text-center text-slate-400 text-xs py-3">Aún no hay aceites registrados en el Historial para este modelo.</p>
    <table v-else class="w-full text-xs whitespace-nowrap">
      <thead class="bg-slate-100 text-slate-600 uppercase text-[9px]"><tr><th class="p-2 text-left">Aceite</th><th class="p-2 text-center">Veces usado</th><th v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center">{{ ETIQ_MANT[mt] }}</th><th class="p-2 text-center">Total usado</th><th class="p-2 text-left">Último uso</th></tr></thead>
      <tbody class="divide-y">
        <tr v-for="a in lista" :key="a.key" class="hover:bg-slate-50">
          <td class="p-2 font-extrabold text-slate-800">{{ a.nombre }}</td>
          <td class="p-2 text-center">{{ a.n }}</td>
          <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><span v-if="a.por[mt]" :class="['px-2 py-0.5 rounded-full font-bold', ESTILO_MANT.chip[mt]]" :title="a.por[mt].n + ' mantención(es) de ' + ETIQ_MANT[mt]">{{ a.por[mt].prom }} L</span><span v-else class="text-slate-300">—</span></td>
          <td class="p-2 text-center font-mono">{{ a.total }} L</td>
          <td class="p-2 font-mono text-slate-500">{{ fFecha(a.ultimo) }}</td>
        </tr>
      </tbody>
    </table>
  </div>`
};
export { fmt$ };
