// =====================================================================
// REPUESTOS Y COMPRAS · PEDIDA DE REPUESTOS (2026-11-17) · ver sql/crtg.sql
// Junta en una lista lo que se pide:
//   · TALLER: hallazgos / inspecciones del Programa de Reparación con "necesita repuesto"
//     (bd_taller_problemas: repuesto, cantidad, foto, fecha_aprox_repuesto, nota_admin, repuesto_estado)
//   · CRTG (y otros): pedidos hechos desde la app (bd_pedidos_repuestos: equipo, fecha, descripción, hasta 5 fotos)
// Operaciones cambia el estado (Pendiente → Pedido → Recibido / Rechazado), la fecha aprox. de llegada y una nota.
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { buscarEquipoPorAfi, soloEditor, usuarioActivo } from '../../core/store.js';
import { dbProblemas, cargarProblemas } from '../taller/taller.service.js';
import { pedidosPendientes } from '../../core/avisos-taller.js';
import { ESTADOS_PEDIDO } from '../mecanicos/crtg.service.js';
import { mapOC, claveOC } from '../oc/oc.mapper.js';

const { ref, computed } = Vue;
export { ESTADOS_PEDIDO };
export const dbPedidos = ref([]);
export const faltaSqlPedidos = ref(false);
export const cargandoPedidos = ref(false);

export const cargarPedidos = async () => {
  cargandoPedidos.value = true;
  try {
    const [p] = await Promise.all([
      sb(supabaseClient.from('bd_pedidos_repuestos').select('*').order('id', { ascending: false })).catch(err => { faltaSqlPedidos.value = /bd_pedidos_repuestos|does not exist|schema cache/i.test(errMsg(err)); return []; }),
      cargarProblemas()
    ]);
    dbPedidos.value = p || [];
    if (p && p.length >= 0 && !faltaSqlPedidos.value) faltaSqlPedidos.value = false;
    await cargarRefs();
  } finally { cargandoPedidos.value = false; actualizarAviso(); }
};

// ---------- N° DE PEDIDO (2026-12-09) ----------
// Cada grupo de repuestos tiene un N° que viene de su OT:  Terreno → "OTT-7" (folio de la OT Terreno)
// · Naves → "OT-63" (OT del taller donde está el hallazgo; si aún no está en una OT: "TALLER-<reparación>")
// · Pedido suelto de la app → "PED-<id>". Las OC se suben al grupo (bd_oc.pedido_ref) y quedan en el módulo OC.
export const folioLev = ref({});   // id report OT Terreno → folio OTT
export const folioOT = ref({});    // id OT → folio
export const dbOCPedidos = ref([]);
export const faltaSqlOCPedido = ref(false);
const cargarRefs = async () => {
  const levIds = [...new Set(dbProblemas.value.filter(h => h.intervencion_id != null).map(h => h.intervencion_id))];
  const otIds = [...new Set(dbProblemas.value.filter(h => h.ot_id != null).map(h => h.ot_id))];
  await Promise.all([
    levIds.length ? sb(supabaseClient.from('bd_mec_intervenciones').select('id,folio_falla').in('id', levIds))
      .then(d => { folioLev.value = Object.fromEntries((d || []).map(r => [String(r.id), r.folio_falla || r.id])); }).catch(() => {}) : null,
    otIds.length ? sb(supabaseClient.from('bd_ot').select('id,folio').in('id', otIds))
      .then(d => { folioOT.value = Object.fromEntries((d || []).map(r => [String(r.id), r.folio])); }).catch(() => {}) : null,
    sb(supabaseClient.from('bd_oc').select('*').not('pedido_ref', 'is', null).order('fecha', { ascending: false }))
      .then(d => { dbOCPedidos.value = (d || []).map(mapOC); faltaSqlOCPedido.value = false; })
      .catch(err => { faltaSqlOCPedido.value = /pedido_ref/i.test(errMsg(err)); }),
    sb(supabaseClient.from('bd_oc').select('proveedor').limit(2000))
      .then(d => { proveedoresOC.value = [...new Set((d || []).map(r => String(r.proveedor || '').trim().toUpperCase()).filter(Boolean))].sort(); }).catch(() => {})
  ]);
};
/** Proveedores ya usados en OC (para elegir de la lista). */
export const proveedoresOC = ref([]);
export const fmtCLP = (n) => '$' + Math.round(Number(n || 0)).toLocaleString('es-CL');

const descEquipo = (afi, guardado) => { const e = buscarEquipoPorAfi(afi); return e ? [e.tipo, e.marca, e.modelo].filter(Boolean).join(' ') : (guardado || ''); };
/** Lista unificada (más nuevos primero). */
export const pedidosTodos = computed(() => {
  const taller = dbProblemas.value.filter(h => h.necesita_repuesto && h.estado !== 'RECHAZADO').map(h => ({
    // 2026-12-09: ámbito NAVES = hallazgo de un equipo del taller (programa de reparación) · TERRENO = falla de OT Terreno
    ambito: h.reparacion_id != null ? 'NAVES' : 'TERRENO',
    key: 'T' + h.id, origen: 'TALLER', id: h.id, afi: h.afi, equipo: descEquipo(h.afi), fecha: String(h.created_at || '').slice(0, 10),
    descripcion: [h.repuesto, h.cantidad ? '(' + h.cantidad + ')' : '', h.codigo_repuesto ? '· Cód. ' + h.codigo_repuesto : '', h.serie_motor ? '· Serie motor ' + h.serie_motor : ''].filter(Boolean).join(' '), detalle: h.descripcion,
    fotos: Array.isArray(h.fotos) && h.fotos.length ? h.fotos : h.foto_url ? [h.foto_url] : [], solicitante: h.reportado_por || '',
    lugar: h.nave || (h.intervencion_id ? 'OT Terreno · report N° ' + h.intervencion_id : ''),
    estado: h.repuesto_estado || 'PENDIENTE', fecha_aprox: h.fecha_aprox_repuesto || '', nota: h.nota_admin || '', raw: h
  }));
  const otros = dbPedidos.value.map(p => ({
    ambito: 'TERRENO',   // pedidos hechos desde la app (CRTG / terreno)
    key: 'P' + p.id, origen: p.origen || 'CRTG', id: p.id, afi: p.afi, equipo: descEquipo(p.afi, p.equipo), fecha: p.fecha,
    descripcion: p.descripcion, detalle: '', fotos: Array.isArray(p.fotos) ? p.fotos : [], solicitante: p.solicitante || p.usuario || '', lugar: '',
    estado: p.estado || 'PENDIENTE', fecha_aprox: p.fecha_aprox || '', nota: p.nota || '', raw: p
  }));
  return [...taller, ...otros].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
});
const actualizarAviso = () => { pedidosPendientes.value = pedidosTodos.value.filter(p => p.estado === 'PENDIENTE').length; };

// ---------- Filtros ----------
export const filtroPedidos = ref({ ambito: 'NAVES', origen: '', estado: 'ABIERTOS', texto: '' });
/** Naves (programa de reparación) vs Terreno · 2026-12-09 */
export const AMBITOS = { NAVES: { t: 'Naves · Programa de reparación', i: 'fa-warehouse', c: 'amber' }, TERRENO: { t: 'Terreno', i: 'fa-truck-pickup', c: 'sky' } };
export const pedidosAmbito = computed(() => pedidosTodos.value.filter(p => !filtroPedidos.value.ambito || p.ambito === filtroPedidos.value.ambito));
export const abiertosAmbito = (a) => pedidosTodos.value.filter(p => (!a || p.ambito === a) && ['PENDIENTE', 'PEDIDO'].includes(p.estado)).length;
export const pedidosFiltrados = computed(() => {
  const f = filtroPedidos.value, q = String(f.texto || '').trim().toUpperCase();
  return pedidosAmbito.value.filter(p =>
    (!f.origen || p.origen === f.origen) &&
    (!f.estado || (f.estado === 'ABIERTOS' ? ['PENDIENTE', 'PEDIDO'].includes(p.estado) : p.estado === f.estado)) &&
    (!q || [p.afi, p.equipo, p.descripcion, p.detalle, p.solicitante, p.nota].join(' ').toUpperCase().includes(q)));
});
// ---------- Agrupar por report (2026-12-09) ----------
/** Clave de grupo: mismo report de OT Terreno · misma reparación del taller · o suelto. */
const claveGrupo = (p) => (p.origen === 'TALLER' && p.raw.intervencion_id != null ? 'R' + p.raw.intervencion_id
  : p.origen === 'TALLER' && p.raw.ot_id != null ? 'O' + p.raw.ot_id
  : p.origen === 'TALLER' && p.raw.reparacion_id != null ? 'N' + p.raw.reparacion_id : 'S' + p.key);
/** N° de pedido del grupo (viene de la OT). */
const refDe = (k, p) => (k[0] === 'R' ? 'OTT-' + (folioLev.value[k.slice(1)] || k.slice(1))
  : k[0] === 'O' ? 'OT-' + (folioOT.value[k.slice(1)] || k.slice(1))
  : k[0] === 'N' ? 'TALLER-' + k.slice(1) : 'PED-' + p.id);
export const gruposPedidos = computed(() => {
  const m = new Map();
  pedidosFiltrados.value.forEach(p => {
    const k = claveGrupo(p);
    if (!m.has(k)) m.set(k, { key: k, ref: refDe(k, p), tipo: k[0] === 'R' ? 'REPORT' : k[0] === 'S' ? 'SUELTO' : 'NAVE', repId: p.raw.intervencion_id ?? null, afi: p.afi, equipo: p.equipo, lugar: p.lugar, ambito: p.ambito, fecha: p.fecha, items: [] });
    const g = m.get(k); g.items.push(p); if (String(p.fecha) > String(g.fecha)) g.fecha = p.fecha;
  });
  return [...m.values()].map(g => { const ocs = dbOCPedidos.value.filter(o => o.pedidoRef === g.ref); return { ...g, ocs, total: ocs.reduce((s, o) => s + (o.precio || 0), 0) }; })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
});

// ---------- Subir OC / documentos al pedido (2026-12-09) ----------
export const docForm = ref(null);
export const abrirDoc = (g) => {
  docForm.value = { ref: g.ref, afi: g.afi, equipo: g.equipo, numero: '', proveedor: '', fecha: new Date().toISOString().slice(0, 10), precio: '',
    descripcion: `Pedida de repuestos ${g.ref}: ` + g.items.map(p => p.descripcion).join(' · '), link: '', archivoNombre: '',
    marcarPedido: true, items: g.items, leyendo: '', leido: null, subiendo: false, guardando: false };
};
export const subirArchivoDoc = async (e) => {
  const file = e.target.files && e.target.files[0]; e.target.value = '';
  const f = docForm.value; if (!file || !f) return;
  f.subiendo = true;
  try {
    const limpio = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_');
    f.link = await subirArchivoStorage(`oc/${Date.now()}_${f.ref.replace(/[^A-Za-z0-9-]/g, '')}_${limpio}`, file);
    f.archivoNombre = file.name;
  } catch (err) { alert('No se pudo subir el documento: ' + errMsg(err)); f.subiendo = false; return; }
  f.subiendo = false;
  // Lee el documento para sugerir N° OC, proveedor y monto (se pueden corregir)
  try {
    const { leerDatosOC } = await import('../../core/ocr-documentos.js');
    const d = await leerDatosOC(file, (t) => { if (docForm.value) docForm.value.leyendo = t; });
    if (!docForm.value) return;
    f.leido = d; f.leyendo = '';
    if (!f.numero && d.numero) f.numero = d.numero;
    if (!f.proveedor && d.proveedor) f.proveedor = d.proveedor;
    if (!f.precio && (d.total || d.neto)) f.precio = String(d.total || d.neto);
  } catch (err) { if (docForm.value) { f.leyendo = ''; f.leido = { error: errMsg(err) }; } }
};
export const guardarDoc = async () => {
  const f = docForm.value; if (!f || !soloEditor()) return;
  const numero = String(f.numero || '').replace(/^\s*(O\.?\s*C\.?)\s*[-:#]?\s*/i, '').trim();
  if (!numero) return alert('Escribe el N° de OC.');
  if (!f.link) return alert('Sube el documento de la OC.');
  const precio = Number(String(f.precio || '').replace(/\./g, '').replace(',', '.')) || 0;
  f.guardando = true;
  try {
    // ¿ya está registrada en el módulo OC? → se enlaza al pedido (no se duplica)
    const existentes = await sb(supabaseClient.from('bd_oc').select('*').limit(5000));
    const ya = (existentes || []).find(o => claveOC(o.numero_oc) === claveOC(numero));
    const payload = { numero_oc: numero, fecha: f.fecha || null, afi: f.afi, proveedor: String(f.proveedor || '').trim().toUpperCase(),
      descripcion: f.descripcion, precio, link: f.link, archivo_nombre: f.archivoNombre, pedido_ref: f.ref };
    if (ya) {
      if (!confirm(`La OC N° ${ya.numero_oc} ya está en el módulo OC${ya.pedido_ref ? ' (pedido ' + ya.pedido_ref + ')' : ''}. ¿Actualizarla con estos datos y dejarla en el pedido ${f.ref}?`)) { f.guardando = false; return; }
      await sb(supabaseClient.from('bd_oc').update(payload).eq('id', ya.id));
    } else {
      await sb(supabaseClient.from('bd_oc').insert([{ ...payload, creado_por: usuarioActivo.value?.nombre || '' }]));
    }
    if (f.marcarPedido) for (const p of f.items.filter(x => x.estado === 'PENDIENTE')) await guardarPedido(p, { estado: 'PEDIDO' });
    docForm.value = null;
    await cargarRefs();
  } catch (err) {
    alert(/pedido_ref/i.test(errMsg(err)) ? 'Falta ejecutar sql/pedido_oc.sql en Supabase.' : 'No se pudo guardar la OC: ' + errMsg(err));
    if (docForm.value) docForm.value.guardando = false;
  }
};
/** Saca la OC del pedido (la OC sigue en el módulo OC). */
export const quitarOCPedido = async (oc) => {
  if (!soloEditor() || !confirm(`¿Quitar la OC N° ${oc.numero} de este pedido? (sigue registrada en el módulo OC)`)) return;
  try { await sb(supabaseClient.from('bd_oc').update({ pedido_ref: null }).eq('id', oc.id)); await cargarRefs(); }
  catch (err) { alert('No se pudo quitar: ' + errMsg(err)); }
};
// ---------- Ventana con el report de la OT Terreno ----------
export const reportVer = ref(null);   // { cargando, error, r, html, folio, pedidos }
export const abrirReport = async (repId) => {
  if (repId == null) return;
  const pedidos = pedidosTodos.value.filter(p => p.origen === 'TALLER' && String(p.raw.intervencion_id) === String(repId));
  reportVer.value = { cargando: true, error: '', r: null, html: '', folio: '', repId, pedidos };
  try {
    const M = await import('../mecanicos/mecanicos.service.js');
    let r = (M.dbMec.value || []).find(x => String(x.id) === String(repId));
    if (!r) [r] = await sb(supabaseClient.from(M.TABLA_MEC).select('*').eq('id', repId));
    if (!r) throw new Error('No se encontró el report N° ' + repId);
    let logo = '';
    try { logo = (await (await import('../../core/excel.js')).logoDataURL())?.url || ''; } catch (_) { /* sin logo */ }
    if (reportVer.value && String(reportVer.value.repId) === String(repId)) Object.assign(reportVer.value, { cargando: false, r, html: M.htmlHoja(r, logo), folio: M.folioOF(r) });
  } catch (err) { if (reportVer.value) Object.assign(reportVer.value, { cargando: false, error: errMsg(err) }); }
};
export const pdfReport = async () => { if (!reportVer.value?.r) return; const M = await import('../mecanicos/mecanicos.service.js'); M.descargarPDF(reportVer.value.r); };
export const resumenPedidos = computed(() => {
  const l = pedidosAmbito.value; const c = (e) => l.filter(p => p.estado === e).length;
  return { total: l.length, PENDIENTE: c('PENDIENTE'), PEDIDO: c('PEDIDO'), RECIBIDO: c('RECIBIDO'), RECHAZADO: c('RECHAZADO') };
});

// ---------- Guardar cambios (estado / fecha aprox. / nota) ----------
export const guardarPedido = async (p, cambios) => {
  if (!soloEditor()) return false;
  const quien = String(usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || '').toUpperCase();
  try {
    if (p.origen === 'TALLER') {
      const c = {};
      if ('estado' in cambios) c.repuesto_estado = cambios.estado;
      if ('fecha_aprox' in cambios) c.fecha_aprox_repuesto = cambios.fecha_aprox || null;
      if ('nota' in cambios) c.nota_admin = String(cambios.nota || '').trim() || null;
      await sb(supabaseClient.from('bd_taller_problemas').update(c).eq('id', p.id));
      Object.assign(p.raw, c);
    } else {
      const c = { ...cambios, actualizado_por: quien, updated_at: new Date().toISOString() };
      if ('fecha_aprox' in c) c.fecha_aprox = c.fecha_aprox || null;
      await sb(supabaseClient.from('bd_pedidos_repuestos').update(c).eq('id', p.id));
      Object.assign(p.raw, c);
    }
    Object.assign(p, cambios);
    dbProblemas.value = [...dbProblemas.value]; dbPedidos.value = [...dbPedidos.value];
    actualizarAviso();
    return true;
  } catch (err) {
    alert(/repuesto_estado|bd_pedidos_repuestos|schema cache|column/i.test(errMsg(err)) ? 'Falta ejecutar sql/crtg.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(err));
    return false;
  }
};
export const eliminarPedido = async (p) => {
  if (p.origen === 'TALLER') return alert('Los repuestos del taller se gestionan en Programas Reparación (REPARAR).');
  if (!confirm(`¿Eliminar el pedido del AFI ${p.afi}?`)) return;
  try { await sb(supabaseClient.from('bd_pedidos_repuestos').delete().eq('id', p.id)); await cargarPedidos(); }
  catch (err) { alert('No se pudo eliminar: ' + errMsg(err)); }
};
