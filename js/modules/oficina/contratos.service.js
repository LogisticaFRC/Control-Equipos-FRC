// =====================================================================
// OFICINA TÉCNICA · lista de CONTRATOS (2026-12-03)
// Contratos = los creados a mano (bd_contratos, ej. SPOT) + las ÁREAS de clientes de Áreas y Locaciones.
// Cada mantención del Historial guarda su contrato (BD_HISTORIAL.contrato) → aunque el equipo cambie
// de lugar, lo hecho queda en el contrato donde se hizo. Requiere sql/contratos.sql.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbLocaciones } from '../../core/store.js';
import { TIPOS } from '../areas/areas.mapper.js';
import { nodo, hijos } from '../areas/areas.service.js';

const { ref, computed } = Vue;
export const SQL_CONTRATOS = 'Falta ejecutar sql/contratos.sql en Supabase (tabla bd_contratos y columna contrato del Historial).';
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const esFRC = (n) => /FAST RENTAL|^FRC\b|TALLER|BODEGA/.test(up(n && n.nombre));
export const normContrato = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();

export const dbContratos = ref([]);
export const faltaTablaContratos = ref(false);
let cargado = false;
export const cargarContratos = async (forzar = false) => {
  if (cargado && !forzar) return; cargado = true;
  try { dbContratos.value = (await sb(supabaseClient.from('bd_contratos').select('*').order('nombre'))) || []; faltaTablaContratos.value = false; }
  catch (e) { cargado = false; if (/bd_contratos|relation|schema cache|does not exist/i.test(errMsg(e))) faltaTablaContratos.value = true; }
};
/** Nombre del contrato de un área de cliente: "EMPRESA › ÁREA". */
export const nombreArea = (area) => { const e = nodo(area.padreId); return normContrato(`${e ? e.nombre + ' › ' : ''}${area.nombre}`); };
/** Áreas de clientes (no FRC). */
export const areasCliente = computed(() => dbLocaciones.value.filter(n => n.tipo === TIPOS.EMPRESA && !esFRC(n))
  .flatMap(emp => hijos(emp.id).filter(a => a.tipo === TIPOS.AREA).map(a => ({ id: a.id, empresa: emp.nombre, area: a.nombre, nombre: nombreArea(a) }))));
// ---------- CONTRATOS QUE AGRUPAN ÁREAS (2026-12-15) ----------
// Un contrato creado a mano puede juntar varias áreas de clientes (bd_contratos.areas, sql/contratos_grupos.sql).
// Ej.: GENERADORES Y TORRES = CODELCO DET › ÁREA ALTA + CODELCO DET › ÁREA BAJA. Esas áreas dejan de salir solas:
// sus equipos, mantenciones (aunque se hayan guardado con el nombre del área) y movimientos cuentan en el contrato.
export const kContrato = (s) => up(normContrato(s));
const areasDe = (c) => (Array.isArray(c && c.areas) ? c.areas : []).map(normContrato).filter(Boolean);
/** Mapa área (clave) → nombre del contrato que la agrupa. */
export const grupoDeArea = computed(() => {
  const m = new Map();
  dbContratos.value.filter(c => c.activo !== false).forEach(c => areasDe(c).forEach(a => m.set(kContrato(a), normContrato(c.nombre))));
  return m;
});
/** Nombre de contrato "efectivo": si es un área agrupada → el contrato que la agrupa. */
export const contratoEfectivo = (nombre) => { const n = normContrato(nombre); return n ? (grupoDeArea.value.get(kContrato(n)) || n) : ''; };
/** Cliente PRINCIPAL (se muestra aparte): CODELCO / DET. */
export const esPrincipal = (txt) => /CODELCO|\bDET\b/.test(up(txt));
/** Lista para el desplegable: manuales activos + áreas de clientes (sin las que están dentro de un contrato). */
export const listaContratos = computed(() => [
  ...dbContratos.value.filter(c => c.activo !== false).map(c => ({ nombre: normContrato(c.nombre), cliente: c.cliente || '', manual: true, id: c.id, areas: areasDe(c) })),
  ...areasCliente.value.filter(a => !grupoDeArea.value.has(kContrato(a.nombre))).map(a => ({ nombre: a.nombre, cliente: a.empresa, manual: false, areaId: a.id }))
].filter((c, i, l) => l.findIndex(x => x.nombre === c.nombre) === i));
/** Ids de las áreas (Áreas y Locaciones) de un contrato de la lista. */
export const areaIdsDe = (c) => (c.areaId ? [c.areaId] : areasCliente.value.filter(a => (c.areas || []).some(x => kContrato(x) === kContrato(a.nombre))).map(a => a.id));
/** Contrato según la ubicación ACTUAL del equipo (área de cliente o el contrato que la agrupa) o ''. */
export const contratoDeEquipo = (eq) => {
  let n = eq && eq.locacionId != null ? nodo(eq.locacionId) : null;
  while (n && n.tipo !== TIPOS.AREA) n = nodo(n.padreId);
  if (!n) return '';
  const e = nodo(n.padreId);
  return e && !esFRC(e) ? contratoEfectivo(nombreArea(n)) : '';
};
/** Guarda las áreas que agrupa un contrato manual. */
export const guardarAreasContrato = async (id, areas) => {
  const lista = [...new Set((areas || []).map(normContrato).filter(Boolean))];
  try { await sb(supabaseClient.from('bd_contratos').update({ areas: lista }).eq('id', id)); dbContratos.value = dbContratos.value.map(x => (x.id === id ? { ...x, areas: lista } : x)); return true; }
  catch (e) { alert(/areas|column|schema cache/i.test(errMsg(e)) ? 'Falta ejecutar sql/contratos_grupos.sql en Supabase (columna areas de bd_contratos).' : 'No se pudo guardar: ' + errMsg(e)); return false; }
};
export const crearContrato = async (nombre, cliente = '', areas = []) => {
  const n = normContrato(nombre); if (!n) return;
  const fila = { nombre: n, cliente: normContrato(cliente) || null, activo: true };
  if (areas.length) fila.areas = areas.map(normContrato);
  try { const [r] = await sb(supabaseClient.from('bd_contratos').insert([fila]).select()); dbContratos.value = [...dbContratos.value, r]; }
  catch (e) { alert(/bd_contratos|relation|schema cache/i.test(errMsg(e)) ? SQL_CONTRATOS : 'No se pudo crear: ' + errMsg(e)); }
};
export const desactivarContrato = async (c) => {
  if (!confirm(`¿Quitar el contrato ${c.nombre} de la lista? (lo ya registrado no se borra)`)) return;
  try { await sb(supabaseClient.from('bd_contratos').update({ activo: false }).eq('id', c.id)); dbContratos.value = dbContratos.value.map(x => (x.id === c.id ? { ...x, activo: false } : x)); }
  catch (e) { alert('No se pudo: ' + errMsg(e)); }
};
