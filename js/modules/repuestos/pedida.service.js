// =====================================================================
// REPUESTOS Y COMPRAS · PEDIDA DE REPUESTOS (2026-11-17) · ver sql/crtg.sql
// Junta en una lista lo que se pide:
//   · TALLER: hallazgos / inspecciones del Programa de Reparación con "necesita repuesto"
//     (bd_taller_problemas: repuesto, cantidad, foto, fecha_aprox_repuesto, nota_admin, repuesto_estado)
//   · CRTG (y otros): pedidos hechos desde la app (bd_pedidos_repuestos: equipo, fecha, descripción, hasta 5 fotos)
// Operaciones cambia el estado (Pendiente → Pedido → Recibido / Rechazado), la fecha aprox. de llegada y una nota.
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { buscarEquipoPorAfi, soloEditor, usuarioActivo, esAdminGeneral, nivelEnArea, dbIntervenciones } from '../../core/store.js';
import { dbProblemas, cargarProblemas } from '../taller/taller.service.js';
import { pedidosPendientes } from '../../core/avisos-taller.js';
import { ESTADOS_PEDIDO } from '../mecanicos/crtg.service.js';
import { mapOC, claveOC } from '../oc/oc.mapper.js';
import { montosDe } from '../../core/ocr-documentos.js';   // montos sin confundir códigos de producto (2026-12-09)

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
export const dbCotizaciones = ref([]);   // bd_pedidos_docs (tipo COTIZACION)
export const dbCierres = ref({});         // pedido_ref → { cerrado_por, cerrado_at } (bd_pedidos_cierre) · 2026-12-09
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
      .then(d => { dbOCPedidos.value = (d || []).map(r => ({ ...mapOC(r), raw: r })); faltaSqlOCPedido.value = false; })
      .catch(err => { faltaSqlOCPedido.value = /pedido_ref/i.test(errMsg(err)); }),
    sb(supabaseClient.from('bd_pedidos_cierre').select('*'))
      .then(d => { dbCierres.value = Object.fromEntries((d || []).map(r => [r.pedido_ref, r])); }).catch(() => { dbCierres.value = {}; }),
    sb(supabaseClient.from('bd_pedidos_docs').select('*').order('id', { ascending: false }))
      .then(d => { dbCotizaciones.value = (d || []).filter(x => x.tipo === 'COTIZACION'); }).catch(() => { dbCotizaciones.value = []; }),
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
    // 2026-12-16: falla ya REPARADA → su pedido queda RECIBIDO (listo) y sale de los abiertos aunque no se haya cambiado a mano
    estado: h.estado === 'REPARADO' && ['PENDIENTE', 'PEDIDO'].includes(h.repuesto_estado || 'PENDIENTE') ? 'RECIBIDO' : (h.repuesto_estado || 'PENDIENTE'), fecha_aprox: h.fecha_aprox_repuesto || '', nota: h.nota_admin || '', raw: h,
    reparada: h.estado === 'REPARADO', reparadaPor: h.reparado_por || '', reparadaHist: h.reparado_hist_id || null   // 2026-12-16: falla ya reparada = listo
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
  return [...m.values()].map(g => { const ocs = dbOCPedidos.value.filter(o => o.pedidoRef === g.ref); const cots = dbCotizaciones.value.filter(c => c.pedido_ref === g.ref); return { ...g, ocs, cots, total: ocs.reduce((s, o) => s + (o.precio || 0), 0) }; })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
});

// ---------- Documentos del pedido: COTIZACIÓN y OC, cada una con hasta 5 archivos (2026-12-09) ----------
export const MAX_ARCHIVOS_DOC = 5;
export const TIPOS_DOC = { COTIZACION: { t: 'Cotización', i: 'fa-file-lines' }, OC: { t: 'Orden de compra (OC)', i: 'fa-file-invoice-dollar' } };
export const docForm = ref(null);
export const abrirDoc = (g, tipo = 'OC') => {
  if (bloqueado(g.ref)) return;
  docForm.value = { tipo, ref: g.ref, afi: g.afi, equipo: g.equipo, numero: '', proveedor: '', fecha: new Date().toISOString().slice(0, 10), precio: '',
    descripcion: `Pedida de repuestos ${g.ref}: ` + g.items.map(p => p.descripcion).join(' · '), archivos: [],
    marcarPedido: true, items: g.items, leyendo: '', leido: null, subiendo: false, guardando: false, precioManual: false, verIdx: 0,
    // 2026-12-09: ÍTEMS del documento = los repuestos del pedido (se marca cuáles se cotizaron / compraron a este proveedor) + los que traiga el documento
    lineas: g.items.map(p => ({ key: p.key, pedido: p, descripcion: String(p.raw.repuesto || p.descripcion || '').trim(), cantidad: p.raw.cantidad || 1, unitario: '', monto: '', sel: true, origen: 'PEDIDO' })) };
};
const numCLP = (v) => Number(String(v ?? '').replace(/\./g, '').replace(',', '.')) || 0;
/** 2026-12-09: TOTAL del ítem = cantidad × precio unitario (si hay unitario). */
export const calcLinea = (f, l) => {
  const c = Number(String(l.cantidad ?? '').replace(',', '.')) || 0, u = numCLP(l.unitario);
  if (u && c) l.monto = String(Math.round(c * u));
  recalcularMonto(f);
};
/** EDITAR una cotización / OC ya subida: abre la misma ventana con sus datos, ítems y archivos. */
export const editarDoc = (g, tipo, reg) => {
  if (bloqueado(g.ref)) return;
  abrirDoc(g, tipo);
  const f = docForm.value, r = tipo === 'OC' ? (reg.raw || reg) : reg;
  Object.assign(f, { id: r.id, numero: (tipo === 'OC' ? r.numero_oc : r.numero) || '', proveedor: r.proveedor || '', fecha: String(r.fecha || '').slice(0, 10) || f.fecha,
    descripcion: r.descripcion || f.descripcion, marcarPedido: false, leido: { editando: true },
    archivos: Array.isArray(r.archivos) && r.archivos.length ? [...r.archivos] : r.link ? [{ url: r.link, nombre: r.archivo_nombre || 'Documento', imagen: /\.(jpe?g|png|webp)$/i.test(r.link) }] : [] });
  const items = Array.isArray(r.items) ? r.items : [];
  if (items.length) {
    f.lineas.forEach(l => { l.sel = false; });
    items.forEach(it => {
      const l = f.lineas.find(x => (it.pedido_key && x.key === it.pedido_key) || (it.problema_id != null && x.pedido && x.pedido.origen === 'TALLER' && String(x.pedido.id) === String(it.problema_id)));
      const datos = { descripcion: it.descripcion, cantidad: it.cantidad || 1, unitario: it.unitario ? String(it.unitario) : '', monto: it.monto ? String(it.monto) : '', sel: true };
      if (l) Object.assign(l, datos); else f.lineas.push({ key: null, origen: 'MANUAL', ...datos });
    });
  }
  recalcularMonto(f);
};
/** Suma de los ítems marcados. */
export const totalLineas = (f) => (f ? f.lineas.filter(l => l.sel).reduce((s, l) => s + numCLP(l.monto), 0) : 0);
/** Recalcula el monto del documento con los ítems (si no se escribió a mano). */
export const recalcularMonto = (f) => { if (f) f.precio = String(totalLineas(f) || ''); };   // total = solo la suma de los ítems con ✓
export const agregarLinea = (f) => { f.lineas.push({ key: null, descripcion: '', cantidad: 1, unitario: '', monto: '', sel: true, origen: 'MANUAL' }); };
export const quitarLinea = (f, i) => { f.lineas.splice(i, 1); recalcularMonto(f); };
// Parecido entre textos (palabras de 3+ letras en común)
const palabras = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 3).map(w => w.replace(/(ES|S)$/, ''));
const parecido = (a, b) => { const A = palabras(a), B = new Set(palabras(b)); if (!A.length || !B.size) return 0; return A.filter(w => B.has(w)).length / Math.min(A.length, B.size); };
/** Busca en el texto del documento la línea que más se parece al ítem y saca su monto (el último de la línea = total). */
const precioEnTexto = (texto, desc) => {
  const lineas = String(texto || '').split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let mejor = null;
  lineas.forEach((l, i) => {
    if (/(SUB\s*TOTAL|^TOTAL|NETO|IVA)/i.test(l)) return;
    const p = parecido(desc, l);
    if (p >= 0.6 && (!mejor || p > mejor.p)) mejor = { p, i, l };
  });
  if (!mejor) return null;
  // monto en la misma línea; si no tiene, en la siguiente (tablas que parten la fila en dos)
  for (const k of [mejor.i, mejor.i + 1, mejor.i + 2]) {
    const m = montosDe(lineas[k]);
    if (m.length) return { total: m[m.length - 1], unitario: m.length >= 2 ? m[m.length - 2] : m[0], linea: mejor.l };
  }
  return null;
};
/** Lo leído del documento → precio en cada repuesto que aparece; lo que no calza se agrega como ítem nuevo. */
export const aplicarItemsLeidos = (f, items, texto = '') => {
  const usados = new Set();
  // 1) líneas de detalle reconocidas (descripción · cant · unitario · total)
  (items || []).forEach((it, k) => {
    const libre = f.lineas.filter(l => !l.monto).map(l => ({ l, p: parecido(l.descripcion, it.descripcion) })).sort((a, b) => b.p - a.p)[0];
    if (libre && libre.p >= 0.5) { usados.add(k); Object.assign(libre.l, { monto: String(it.total), unitario: String(it.unitario || ''), cantidad: it.cantidad || libre.l.cantidad, sel: true, leido: it.descripcion }); }
  });
  // 2) repuestos del pedido que aún no tienen precio: se buscan por nombre en todo el texto ("parada de emergencia" → su línea y su monto)
  f.lineas.filter(l => !l.monto && l.origen === 'PEDIDO').forEach(l => {
    const r = precioEnTexto(texto, l.descripcion);
    if (r) { const c = Number(l.cantidad) || 1, unit = r.unitario && r.unitario !== r.total ? r.unitario : Math.round(r.total / c);
      Object.assign(l, { monto: String(r.total), unitario: String(unit || ''), sel: true, leido: r.linea }); }
  });
  // 3) líneas del documento que no son ningún repuesto del pedido → ítems nuevos (si no están ya)
  (items || []).forEach((it, k) => {
    if (usados.has(k) || f.lineas.some(l => parecido(l.descripcion, it.descripcion) >= 0.5)) return;
    f.lineas.push({ key: null, descripcion: it.descripcion, cantidad: it.cantidad || 1, unitario: String(it.unitario || ''), monto: String(it.total), sel: true, origen: 'DOC' });
  });
  // 4) ✓ según el documento: se desmarcan SOLO los repuestos que el documento no nombra; los que sí aparecen quedan marcados
  //    (con precio si se encontró; si no, se avisa "está en el documento, falta el precio"). Si no se pudo leer texto, no se toca nada.
  const lineasDoc = String(texto || '').split(/\n/).map(l => l.trim()).filter(Boolean);
  if (lineasDoc.length >= 3) f.lineas.filter(l => l.origen === 'PEDIDO').forEach(l => {
    const aparece = !!l.monto || lineasDoc.some(x => parecido(l.descripcion, x) >= 0.6);
    l.sel = aparece; l.enDoc = aparece; l.sinPrecio = aparece && !l.monto;
  });
  recalcularMonto(f);
};
const subirUno = async (f, file) => {
  const limpio = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_');
  const carpeta = f.tipo === 'OC' ? 'oc' : 'cotizaciones';
  const url = await subirArchivoStorage(`${carpeta}/${Date.now()}_${f.ref.replace(/[^A-Za-z0-9-]/g, '')}_${limpio}`, file);
  return { url, nombre: file.name, imagen: /^image\//.test(file.type) };
};
/** Sube 1 o varios archivos (máx. 5 por documento). El primero se lee para sugerir N°, proveedor y monto. */
export const subirArchivoDoc = async (e) => {
  const f = docForm.value; const files = [...((e.target && e.target.files) || [])]; if (e.target) e.target.value = '';
  if (!f || !files.length) return;
  const libres = MAX_ARCHIVOS_DOC - f.archivos.length;
  if (libres <= 0) return alert(`Máximo ${MAX_ARCHIVOS_DOC} archivos por ${TIPOS_DOC[f.tipo].t.toLowerCase()}.`);
  if (files.length > libres) alert(`Solo se suben ${libres} más (máximo ${MAX_ARCHIVOS_DOC} por documento).`);
  const lista = files.slice(0, libres);
  f.subiendo = true;
  try { for (const file of lista) { f.archivos.push(await subirUno(f, file)); f.verIdx = f.archivos.length - 1; } }
  catch (err) { alert('No se pudo subir el archivo: ' + errMsg(err)); }
  finally { f.subiendo = false; }
  if (f.leido) return;   // ya se leyó el primero
  try {
    const { leerDatosOC } = await import('../../core/ocr-documentos.js');
    const d = await leerDatosOC(lista[0], (t) => { if (docForm.value) docForm.value.leyendo = t; });
    if (!docForm.value) return;
    f.leido = d; f.leyendo = '';
    if (!f.numero && d.numero) f.numero = d.numero;
    if (!f.proveedor && d.proveedor) f.proveedor = d.proveedor;
    aplicarItemsLeidos(f, d.items, d.texto);
  } catch (err) { if (docForm.value) { f.leyendo = ''; f.leido = { error: errMsg(err) }; } }
};
export const quitarArchivoDoc = (i) => { if (docForm.value) { docForm.value.archivos.splice(i, 1); docForm.value.verIdx = 0; } };
export const guardarDoc = async () => {
  const f = docForm.value; if (!f || !soloEditor()) return;
  if (bloqueado(f.ref)) return;
  const numero = String(f.numero || '').replace(/^\s*(O\.?\s*C\.?)\s*[-:#]?\s*/i, '').trim();
  if (f.tipo === 'OC' && !numero) return alert('Escribe el N° de OC.');
  if (!f.archivos.length) return alert('Sube al menos un archivo (PDF o foto).');
  const precio = totalLineas(f);   // total = suma de los ítems con ✓
  const proveedor = String(f.proveedor || '').trim().toUpperCase();
  const items = f.lineas.filter(l => l.sel && String(l.descripcion || '').trim()).map(l => ({ descripcion: String(l.descripcion).trim(), cantidad: Number(l.cantidad) || 1,
    unitario: numCLP(l.unitario) || null, monto: numCLP(l.monto) || null, problema_id: l.pedido && l.pedido.origen === 'TALLER' ? l.pedido.id : null, pedido_key: l.key || null }));
  f.guardando = true;
  try {
    if (f.tipo === 'COTIZACION') {
      const fila = { pedido_ref: f.ref, tipo: 'COTIZACION', afi: f.afi, numero: numero || null, proveedor: proveedor || null,
        monto: precio, fecha: f.fecha || null, descripcion: f.descripcion, archivos: f.archivos, items, creado_por: usuarioActivo.value?.nombre || '' };
      if (f.id) delete fila.creado_por;
      const g1 = (x) => (f.id ? sb(supabaseClient.from('bd_pedidos_docs').update(x).eq('id', f.id)) : sb(supabaseClient.from('bd_pedidos_docs').insert([x])));
      try { await g1(fila); }
      catch (e1) { if (!/items/i.test(errMsg(e1))) throw e1; delete fila.items; await g1(fila); }
    } else {
      // ¿ya está registrada en el módulo OC? → se enlaza al pedido (no se duplica)
      const existentes = await sb(supabaseClient.from('bd_oc').select('*').limit(5000));
      // al EDITAR se actualiza la misma OC (salvo que el N° nuevo ya sea de otra OC)
      const otra = (existentes || []).find(o => claveOC(o.numero_oc) === claveOC(numero) && String(o.id) !== String(f.id || ''));
      if (f.id && otra) { f.guardando = false; return alert(`El N° de OC ${numero} ya es de otra OC registrada.`); }
      const ya = f.id ? (existentes || []).find(o => String(o.id) === String(f.id)) : otra;
      const payload = { numero_oc: numero, fecha: f.fecha || null, afi: f.afi, proveedor, descripcion: f.descripcion, precio,
        link: f.archivos[0].url, archivo_nombre: f.archivos[0].nombre, archivos: f.archivos, items, pedido_ref: f.ref };
      if (ya && !f.id && !confirm(`La OC N° ${ya.numero_oc} ya está en el módulo OC${ya.pedido_ref ? ' (pedido ' + ya.pedido_ref + ')' : ''}. ¿Actualizarla con estos datos y dejarla en el pedido ${f.ref}?`)) { f.guardando = false; return; }
      const guardar = (pl) => (ya ? sb(supabaseClient.from('bd_oc').update(pl).eq('id', ya.id)) : sb(supabaseClient.from('bd_oc').insert([{ ...pl, creado_por: usuarioActivo.value?.nombre || '' }])));
      try { await guardar(payload); }
      catch (e1) { if (!/archivos|items/i.test(errMsg(e1))) throw e1; const { archivos, items: _i, ...sinArch } = payload; await guardar(sinArch); }   // sin las columnas nuevas: solo el 1er archivo
      // solo los repuestos marcados como comprados en esta OC pasan a "Pedido"
      if (f.marcarPedido) for (const l of f.lineas.filter(x => x.sel && x.pedido && x.pedido.estado === 'PENDIENTE')) await guardarPedido(l.pedido, { estado: 'PEDIDO' });
      // 2026-12-09: la OC queda en el N° OC de los registros del Historial de esa OT (costos del equipo / Contratos)
      try { const C = await import('./compras-ot.js'); await C.vincularOCHistorial(f.ref, f.afi, numero); } catch (_) { /* no bloquea */ }
    }
    docForm.value = null;
    await cargarRefs();
  } catch (err) {
    alert(/pedido_ref|bd_pedidos_docs|schema cache/i.test(errMsg(err)) ? 'Falta ejecutar sql/pedido_oc.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(err));
    if (docForm.value) docForm.value.guardando = false;
  }
};
/** Resumen de compras PDF del pedido (solo si es de una OT: OTT-n / OT-n): se descarga y queda adjunto a la OT. */
export const generandoResumen = ref('');
export const otDeGrupo = (g) => (g.ref.startsWith('OTT-') && g.repId != null ? { tipo: 'OTT', id: g.repId, folio: g.ref.slice(4), afi: g.afi }
  : g.key[0] === 'O' && g.ref.startsWith('OT-') ? { tipo: 'OT', id: g.key.slice(1), folio: g.ref.slice(3), afi: g.afi } : null);
export const resumenGrupo = async (g) => {
  const ot = otDeGrupo(g); if (!ot) return alert('Este pedido aún no está en una OT.');
  generandoResumen.value = g.key;
  try { const C = await import('./compras-ot.js'); await C.crearResumenOT(ot); }
  catch (err) { alert('No se pudo generar el resumen: ' + errMsg(err)); }
  finally { generandoResumen.value = ''; }
};
// ---------- CERRAR PEDIDO (2026-12-09) ----------
// Pedido cerrado = listo: sus cotizaciones y OC ya no se pueden editar, quitar ni borrar ni subir otras.
// Solo el Admin general lo puede REABRIR (y la base de datos también lo protege: sql/pedido_cierre.sql).
/** 2026-12-09: cotizaciones / OC del pedido (subir, editar, quitar, borrar) y cerrar = SOLO Admin o Subadmin de Operaciones (y Admin general). */
export const puedeGestionarPedido = Vue.computed(() => esAdminGeneral.value || ['admin', 'subadmin'].includes(nivelEnArea('operaciones')));
const sinPermiso = () => { if (puedeGestionarPedido.value) return false; alert('Solo el Admin o Subadmin de Operaciones puede subir, editar o cerrar cotizaciones y OC.'); return true; };
export const cierreDe = (ref) => dbCierres.value[ref] || null;
export const pedidoCerrado = (ref) => Boolean(cierreDe(ref));
const bloqueado = (ref) => { if (sinPermiso()) return true; if (pedidoCerrado(ref) && !esAdminGeneral.value) { alert(`El pedido ${ref} está CERRADO. Solo el Admin general lo puede reabrir.`); return true; } return false; };
export const cerrarPedido = async (g) => {
  if (sinPermiso()) return;
  if (!confirm(`¿Cerrar el pedido ${g.ref}?\nSus cotizaciones y OC quedan bloqueadas (no se pueden editar ni borrar). Solo el Admin general lo puede reabrir.`)) return;
  try {
    await sb(supabaseClient.from('bd_pedidos_cierre').upsert([{ pedido_ref: g.ref, afi: g.afi, cerrado_por: usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || '', cerrado_at: new Date().toISOString() }], { onConflict: 'pedido_ref' }));
    await cargarRefs();
  } catch (err) { alert(/bd_pedidos_cierre|schema cache/i.test(errMsg(err)) ? 'Falta ejecutar sql/pedido_cierre.sql en Supabase.' : 'No se pudo cerrar: ' + errMsg(err)); }
};
export const reabrirPedido = async (g) => {
  if (!esAdminGeneral.value) return alert('Solo el Admin general puede reabrir un pedido.');
  if (!confirm(`¿Reabrir el pedido ${g.ref}? Sus cotizaciones y OC se podrán volver a editar.`)) return;
  try { await sb(supabaseClient.from('bd_pedidos_cierre').delete().eq('pedido_ref', g.ref)); await cargarRefs(); }
  catch (err) { alert('No se pudo reabrir: ' + errMsg(err)); }
};
/** Saca la OC del pedido (la OC sigue en el módulo OC). */
export const quitarOCPedido = async (oc) => {
  if (bloqueado(oc.pedidoRef)) return;
  if (!soloEditor() || !confirm(`¿Quitar la OC N° ${oc.numero} de este pedido? (sigue registrada en el módulo OC)`)) return;
  try { await sb(supabaseClient.from('bd_oc').update({ pedido_ref: null }).eq('id', oc.id)); await cargarRefs(); }
  catch (err) { alert('No se pudo quitar: ' + errMsg(err)); }
};
/** Borra una cotización del pedido. */
export const borrarCotizacion = async (c) => {
  if (bloqueado(c.pedido_ref)) return;
  if (!soloEditor() || !confirm(`¿Borrar la cotización${c.proveedor ? ' de ' + c.proveedor : ''}?`)) return;
  try { await sb(supabaseClient.from('bd_pedidos_docs').delete().eq('id', c.id)); await cargarRefs(); }
  catch (err) { alert('No se pudo borrar: ' + errMsg(err)); }
};
/** Ventana con los archivos de un documento (cotización u OC). */
export const docVer = ref(null);
export const verArchivos = (titulo, archivos, items = []) => { docVer.value = { titulo, archivos: archivos || [], items: Array.isArray(items) ? items : [] }; };
/** Archivos de una OC (columna archivos; si no, el link de siempre). */
export const archivosOC = (o) => (Array.isArray(o.raw?.archivos) && o.raw.archivos.length ? o.raw.archivos : o.link ? [{ url: o.link, nombre: o.archivoNombre || 'Documento', imagen: /\.(jpe?g|png|webp)$/i.test(o.link) }] : []);

// ---------- Ventana con el report de la OT Terreno ----------
/** 2026-12-16: estado REAL de cada falla de la OT (REPARADA / ABIERTA) según bd_taller_problemas. */
const conEstados = (r) => {
  const prob = dbProblemas.value.filter(h => String(h.intervencion_id) === String(r.id));
  return { ...r, fallas: (r.fallas || []).map(i => { const h = prob.find(x => String(x.id) === String(i.id)); return { ...i, _estado: h && h.estado === 'REPARADO' ? 'REPARADA' : 'ABIERTA' }; }) };
};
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
    // 2026-12-16: reparaciones enlazadas (reports de la app de esta OT)
    let reps = [];
    try { reps = (await sb(supabaseClient.from(M.TABLA_MEC).select('id,fecha,falla_id,falla_texto,terminado,duracion_min').eq('levantamiento_id', r.id).eq('modo', 'REPARACION').order('fecha'))) || []; } catch (_) { /* sin reparaciones */ }
    if (reportVer.value && String(reportVer.value.repId) === String(repId)) Object.assign(reportVer.value, { cargando: false, r, reps, html: M.htmlHoja(conEstados(r), logo), folio: M.folioOF(r) });
  } catch (err) { if (reportVer.value) Object.assign(reportVer.value, { cargando: false, error: errMsg(err) }); }
};
// ---------- PDF COMPLETO de la OT Terreno (2026-12-16) ----------
// OT Terreno (con el estado real de cada falla) + resumen del pedido de repuestos (con sus cotizaciones y OC)
// + archivos de cotizaciones y OC + TODAS las reparaciones: reports de la app y documentos subidos a mano
// (cada uno como en el Historial: report + ART + bloqueo).
export const armandoPDF = ref(false);
const escH = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fechaCL = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || ''); };
/** 2026-12-16: TODO lo enlazado a una OT Terreno: fallas (estado + reparaciones app / Historial), pedido, cotizaciones y OC. */
export const enlacesOTT = (r, reps = []) => {
  if (!r) return null;
  const ref = 'OTT-' + (folioLev.value[String(r.id)] || r.folio_falla || r.id);
  const prob = dbProblemas.value.filter(h => String(h.intervencion_id) === String(r.id));
  const fallas = (r.fallas || []).map(i => {
    const h = prob.find(x => String(x.id) === String(i.id)) || {};
    const app = reps.filter(x => String(x.falla_id) === String(i.id) || (h.reparado_int_id && String(x.id) === String(h.reparado_int_id)));
    const hist = h.reparado_hist_id ? dbIntervencionesRef().find(x => String(x.id) === String(h.reparado_hist_id)) || { id: h.reparado_hist_id, noCargado: true } : null;
    return { n: i.n, descripcion: i.descripcion, sistema: i.sistema, estado: h.estado === 'REPARADO' ? 'REPARADA' : 'ABIERTA', reparado_por: h.reparado_por || '', reparado_at: h.reparado_at || '', app, hist };
  });
  const cots = dbCotizaciones.value.filter(c => c.pedido_ref === ref), ocs = dbOCPedidos.value.filter(o => o.pedidoRef === ref);
  return { ref, fallas, cots, ocs, total: ocs.reduce((t, o) => t + (o.precio || 0), 0), cierre: cierreDe(ref) };
};
const dbIntervencionesRef = () => dbIntervenciones.value;
/** Ir a la OT Terreno (módulo OT) desde la Pedida. */
export const irAOTTerreno = async (r) => { const O = await import('../ot/ot.service.js'); reportVer.value = null; O.irAOT('OTT-' + (folioLev.value[String(r.id)] || r.folio_falla || r.id)); };
/** Desde la OT Terreno: abre la Pedida con la ventana de esta OT (repuestos, compras, reparaciones). */
export const irAPedidoOTT = async (r) => {
  const { currentTab } = await import('../../core/store.js');
  currentTab.value = 'pedidaRepuestos';
  filtroPedidos.value = { ...filtroPedidos.value, ambito: '', estado: '', texto: '' };
  if (!pedidosTodos.value.length) await cargarPedidos();
  abrirReport(r.id);
};
export const pdfReport = () => (reportVer.value?.r ? pdfCompletoOTT(reportVer.value.r) : null);
/** PDF COMPLETO de una OT Terreno (sirve desde la Pedida y desde el módulo OT). */
export const pdfCompletoOTT = async (lev) => {
  if (!lev || armandoPDF.value) return;
  if (!dbProblemas.value.length || (!dbCotizaciones.value.length && !dbOCPedidos.value.length)) { try { await cargarPedidos(); } catch (_) { /* sigue */ } }
  const r = conEstados(lev), ref = 'OTT-' + (folioLev.value[String(r.id)] || r.folio_falla || r.id);
  const D = await import('../historial/ver-documento.js');
  const w = D.pestanaEspera(`Armando el PDF completo de ${ref} (OT, pedido y reparaciones)…`);
  armandoPDF.value = true;
  const errores = [];
  try {
    const M = await import('../mecanicos/mecanicos.service.js');
    const { idDocApp } = await import('../mecanicos/doc-app.js');
    const A = await D.armador();
    // 1) OT Terreno
    await A.agregar(await M.generarPDF(r));
    // 2) Pedido de repuestos (resumen) + archivos de cotizaciones y OC
    const pedidos = pedidosTodos.value.filter(p => p.origen === 'TALLER' && String(p.raw.intervencion_id) === String(r.id));
    const cots = dbCotizaciones.value.filter(c => c.pedido_ref === ref), ocs = dbOCPedidos.value.filter(o => o.pedidoRef === ref);
    const prob = dbProblemas.value.filter(h => String(h.intervencion_id) === String(r.id));
    if (pedidos.length || cots.length || ocs.length) {
      const cierre = cierreDe(ref);
      const filas = pedidos.map(p => `<tr><td style="text-align:left"><b>${escH(p.descripcion)}</b><div style="color:#64748b;font-size:10px">${escH(p.detalle || '')}</div></td><td>${escH(p.solicitante)}</td>
        <td><b>${escH((ESTADOS_PEDIDO[p.estado] || {}).l || p.estado)}</b>${p.reparada ? '<div style="color:#fff;background:#059669;border-radius:9px;padding:1px 6px 3px;font-size:9px;font-weight:700;margin-top:2px;display:inline-block">LISTO · reparada</div>' : ''}</td>
        <td>${escH(fechaCL(p.fecha_aprox))}</td><td style="text-align:left">${escH(p.nota)}</td></tr>`).join('');
      const docs = [...cots.map(c => ['Cotización', c.numero, c.proveedor, c.precio, c.fecha]), ...ocs.map(o => ['OC', o.numero, o.proveedor, o.precio, o.fecha])]
        .map(d => `<tr><td><b>${d[0]}</b></td><td>${escH(d[1] || '—')}</td><td style="text-align:left">${escH(d[2] || '')}</td><td>${escH(fechaCL(d[4]))}</td><td style="text-align:right">${Number(d[3]) ? fmtCLP(d[3]) : '—'}</td></tr>`).join('');
      const fallasTxt = prob.map(h => `<tr><td style="text-align:left">${escH(h.descripcion)}</td><td><b style="color:${h.estado === 'REPARADO' ? '#059669' : '#b45309'}">${h.estado === 'REPARADO' ? 'REPARADA' : 'ABIERTA'}</b></td><td>${escH(h.reparado_por || '')}</td><td>${escH(fechaCL(h.reparado_at))}</td></tr>`).join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:11px;margin:0}
        .hd{background:#0f172a;color:#fff;padding:12px 16px;border-bottom:4px solid #f97316;border-radius:6px;text-align:center}.hd b{font-size:18px;display:block}.hd span{font-size:10px;color:#cbd5e1;text-transform:uppercase;letter-spacing:1px}
        h3{font-size:11px;text-transform:uppercase;text-align:center;margin:14px 0 6px;padding-bottom:5px;border-bottom:2px solid #0f172a}
        table{width:100%;border-collapse:collapse}th{background:#1e293b;color:#fff;font-size:9px;text-transform:uppercase;padding:5px 6px 8px}td{border-bottom:1px solid #e2e8f0;padding:5px 6px 8px;text-align:center;vertical-align:top}</style></head><body>
        <div class="hd"><span>Pedida de repuestos · ${escH(ref)}</span><b>AFI ${escH(r.afi)} · ${escH((pedidos[0] || {}).equipo || '')}</b><span>${cierre ? 'Pedido CERRADO el ' + escH(fechaCL(cierre.cerrado_at)) + (cierre.cerrado_por ? ' por ' + escH(cierre.cerrado_por) : '') : 'Pedido abierto'}</span></div>
        ${filas ? `<h3>Repuestos pedidos (${pedidos.length})</h3><table><tr><th>Repuesto / falla</th><th>Solicitante</th><th>Estado</th><th>Llegada aprox.</th><th>Nota</th></tr>${filas}</table>` : ''}
        ${docs ? `<h3>Cotizaciones y órdenes de compra</h3><table><tr><th>Documento</th><th>N°</th><th>Proveedor</th><th>Fecha</th><th>Monto</th></tr>${docs}</table>` : ''}
        ${fallasTxt ? `<h3>Estado de las fallas de la OT</h3><table><tr><th>Falla</th><th>Estado</th><th>Reparada por</th><th>Fecha</th></tr>${fallasTxt}</table>` : ''}
        <p style="text-align:center;color:#94a3b8;font-size:9px;margin-top:14px">Fast Rental Chile · generado ${new Date().toLocaleString('es-CL')}</p></body></html>`;
      try { const { pdfHtmlBlob } = await import('../../core/pdf-html.js'); await A.agregar(await pdfHtmlBlob(html)); } catch (e) { errores.push('Resumen del pedido: ' + errMsg(e)); }
      for (const [t, lista] of [['Cotización', cots.flatMap(c => (Array.isArray(c.archivos) && c.archivos.length ? c.archivos : c.link ? [{ url: c.link }] : []))], ['OC', ocs.flatMap(archivosOC)]])
        for (const f of lista) { try { await A.agregar(await A.bajar(f.url)); } catch (e) { errores.push(`${t}: ${errMsg(e)}`); } }
    }
    // 3) Reparaciones: reports de la app de esta OT + registros del Historial (subidos a mano) que cerraron sus fallas
    let apps = [];
    try { apps = (await sb(supabaseClient.from(M.TABLA_MEC).select('id,fecha,modo').eq('levantamiento_id', r.id).eq('modo', 'REPARACION').order('fecha'))) || []; } catch (e) { errores.push('Reparaciones de la app: ' + errMsg(e)); }
    const ids = new Set(apps.map(x => String(x.id)));
    prob.forEach(h => { if (h.reparado_int_id && !h.reparado_hist_id) ids.add(String(h.reparado_int_id)); });
    for (const id of ids) { try { await A.agregarApp(id); } catch (e) { errores.push(`Reparación APP-${id}: ${errMsg(e)}`); } }
    const histIds = new Set(prob.map(h => h.reparado_hist_id).filter(Boolean).map(String));
    const hist = dbIntervenciones.value.filter(i => histIds.has(String(i.id)) || (String(i.numeroOT || '').toUpperCase() === ref && !(idDocApp(i.linkDrive) && ids.has(String(idDocApp(i.linkDrive))))))
      .filter(i => !(idDocApp(i.linkDrive) && ids.has(String(idDocApp(i.linkDrive)))))
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    for (const i of hist) errores.push(...(await A.agregarRegistro(i)).map(e => `Historial ${fechaCL(i.fecha)}: ${e}`));
    if (errores.length) alert('Se armó el PDF, pero no se pudo agregar:\n' + errores.join('\n'));
    await D.mostrarArmado(A.out, `${ref} AFI ${r.afi} completo.pdf`, w);
  } catch (err) {
    if (w) w.close();
    alert('No se pudo armar el PDF: ' + errMsg(err));
  } finally { armandoPDF.value = false; }
};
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

// ---------- BOTÓN VOLVER (2026-12-16): recuerda la ventana del report abierta al salir de la Pedida ----------
(window.__frcNav = window.__frcNav || []).push({
  nombre: 'pedidaReport',
  capturar: () => (reportVer.value && reportVer.value.repId != null ? { rep: String(reportVer.value.repId) } : null),
  restaurar: (e) => { if (e && e.rep) abrirReport(e.rep); else reportVer.value = null; }
});
