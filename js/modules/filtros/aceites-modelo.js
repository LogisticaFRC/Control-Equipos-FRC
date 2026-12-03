// =====================================================================
// ACEITES por MODELO de equipo (2026-12-02)
// Qué aceites lleva cada modelo, cuántos litros, en qué mantención (250 / 500 / 1000) y el precio por
// litro (global por aceite). Si un modelo no tiene nada guardado se propone con el Historial
// (aceites usados en equipos del modelo, litros promedio y mantenciones donde se usaron).
// Tablas: bd_aceites_modelo y bd_aceites_precios (sql/aceites_modelo.sql).
// Lo usan Filtros (referencia cruzada), Perfil del equipo y Costos de Mantención.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbIntervenciones } from '../../core/store.js';
import { mismoAfi } from '../../core/utils.js';
import { ACEITES } from '../historial/historial.mapper.js';
import { equiposDelModelo } from './filtros.service.js';
import { normTxt } from './filtros.mapper.js';

const { ref } = Vue;
export const MANTS = ['250', '500', '1000'];
export const SQL_ACEITES = 'Falta ejecutar sql/aceites_modelo.sql en Supabase (tablas bd_aceites_modelo y bd_aceites_precios).';
export const nombreAceite = (k) => { const a = ACEITES.find(x => x.key === k); return a ? (a.label || k.replace(/_/g, ' ').toUpperCase()) : String(k || '').toUpperCase(); };
export const LISTA_ACEITES = ACEITES.map(a => ({ key: a.key, nombre: nombreAceite(a.key) }));
const tipoMantDe = (r) => { const m = String(r.tipoHorasMant || r.tipoMant || '').match(/1000|500|250/); return m ? m[0] : ''; };
const num = (v) => Number(String(v ?? '').replace(',', '.')) || 0;
const r1 = (n) => Math.round(n * 10) / 10;

export const preciosAceite = ref({});    // { aceite: precio por litro }
export const filasModelo = ref([]);      // filas guardadas de bd_aceites_modelo
export const faltaTablaAceites = ref(false);
let cargado = false;
export const cargarAceitesModelo = async (forzar = false) => {
  if (cargado && !forzar) return; cargado = true;
  try {
    const [p, m] = await Promise.all([sb(supabaseClient.from('bd_aceites_precios').select('*')), sb(supabaseClient.from('bd_aceites_modelo').select('*'))]);
    preciosAceite.value = Object.fromEntries((p || []).map(x => [x.aceite, Number(x.precio_litro) || 0]));
    filasModelo.value = (m || []).map(x => ({ ...x, equipo_marca: normTxt(x.equipo_marca), equipo_modelo: normTxt(x.equipo_modelo) }));
    faltaTablaAceites.value = false;
  } catch (e) { cargado = false; if (/bd_aceites|relation|schema cache|does not exist/i.test(errMsg(e))) faltaTablaAceites.value = true; }
};

/** Aceites usados en el Historial por equipos del modelo. */
export const aceitesDelModelo = (marca, modelo) => {
  const afis = equiposDelModelo(marca, modelo).map(e => e.afi);
  if (!afis.length) return [];
  const regs = dbIntervenciones.value.filter(r => afis.some(a => mismoAfi(a, r.afi)));
  return ACEITES.map(a => {
    const usos = regs.map(r => ({ r, l: num(r[a.key]) })).filter(x => x.l > 0);
    if (!usos.length) return null;
    const por = {};
    MANTS.forEach(mt => { const l = usos.filter(x => tipoMantDe(x.r) === mt).map(x => x.l); por[mt] = l.length ? { n: l.length, prom: r1(l.reduce((s, v) => s + v, 0) / l.length) } : null; });
    return { key: a.key, nombre: nombreAceite(a.key), n: usos.length, prom: r1(usos.reduce((s, x) => s + x.l, 0) / usos.length), total: r1(usos.reduce((s, x) => s + x.l, 0)), por, ultimo: usos.map(x => x.r.fecha).filter(Boolean).sort().pop() || '' };
  }).filter(Boolean).sort((a, b) => b.n - a.n);
};

/** Aceites del modelo: lo guardado manda; si no, lo propuesto por el Historial. */
export const aceitesEfectivos = (marca, modelo) => {
  const M = normTxt(marca), Mo = normTxt(modelo);
  const hist = aceitesDelModelo(marca, modelo);
  const guard = filasModelo.value.filter(f => f.equipo_marca === M && f.equipo_modelo === Mo);
  const keys = [...new Set([...guard.map(g => g.aceite), ...hist.map(h => h.key)])];
  return keys.map(k => {
    const g = guard.find(x => x.aceite === k), h = hist.find(x => x.key === k);
    const mant = g && g.mant ? g.mant : Object.fromEntries(MANTS.map(mt => [mt, Boolean(h && h.por[mt])]));
    const litros = g && g.litros != null ? Number(g.litros) : (h ? h.prom : 0);
    const precio = Number(preciosAceite.value[k]) || 0;
    return { key: k, nombre: nombreAceite(k), litros, precio, mant, guardado: Boolean(g), id: g ? g.id : null, hist: h || null, costo: litros * precio };
  }).sort((a, b) => a.nombre.localeCompare(b.nombre));
};
/** Costo de aceites por mantención. */
export const costoAceites = (marca, modelo) => {
  const lista = aceitesEfectivos(marca, modelo);
  const por = {};
  MANTS.forEach(mt => { const items = lista.filter(a => a.mant[mt]); por[mt] = { items, litros: r1(items.reduce((s, a) => s + a.litros, 0)), total: items.reduce((s, a) => s + a.costo, 0), sinPrecio: items.filter(a => !a.precio).map(a => a.nombre) }; });
  return { lista, por };
};

// ---------- edición ----------
const aviso = (e) => alert(/bd_aceites|relation|schema cache/i.test(errMsg(e)) ? SQL_ACEITES : 'No se pudo guardar: ' + errMsg(e));
export const guardarAceiteModelo = async (marca, modelo, a, cambios) => {
  const fila = { equipo_marca: normTxt(marca), equipo_modelo: normTxt(modelo), aceite: a.key, litros: a.litros, mant: a.mant, ...cambios, updated_at: new Date().toISOString() };
  try {
    const [r] = await sb(supabaseClient.from('bd_aceites_modelo').upsert([fila], { onConflict: 'equipo_marca,equipo_modelo,aceite' }).select());
    const otros = filasModelo.value.filter(f => !(f.equipo_marca === fila.equipo_marca && f.equipo_modelo === fila.equipo_modelo && f.aceite === fila.aceite));
    filasModelo.value = [...otros, { ...(r || fila) }];
  } catch (e) { aviso(e); }
};
export const alternarMantAceite = (marca, modelo, a, mt) => guardarAceiteModelo(marca, modelo, a, { mant: { ...a.mant, [mt]: !a.mant[mt] } });
export const cambiarLitros = (marca, modelo, a, v) => guardarAceiteModelo(marca, modelo, a, { litros: Math.max(0, num(v)) });
export const quitarAceiteModelo = async (marca, modelo, a) => {
  if (!a.guardado) return guardarAceiteModelo(marca, modelo, a, { mant: { 250: false, 500: false, 1000: false } });
  if (!confirm(`¿Quitar ${a.nombre} de este modelo?`)) return;
  try { await sb(supabaseClient.from('bd_aceites_modelo').delete().eq('id', a.id)); filasModelo.value = filasModelo.value.filter(f => f.id !== a.id); } catch (e) { aviso(e); }
};
export const agregarAceiteModelo = (marca, modelo, key) => key && guardarAceiteModelo(marca, modelo, { key, litros: 0, mant: { 250: true, 500: true, 1000: true } }, {});
export const cambiarPrecioAceite = async (key, v) => {
  const precio = Math.max(0, Math.round(num(v)));
  try { await sb(supabaseClient.from('bd_aceites_precios').upsert([{ aceite: key, precio_litro: precio, updated_at: new Date().toISOString() }], { onConflict: 'aceite' })); preciosAceite.value = { ...preciosAceite.value, [key]: precio }; }
  catch (e) { aviso(e); }
};
