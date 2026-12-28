// =====================================================================
// HISTORIAL · Lógica (filtros, formulario de mantención, adjuntos, importación)
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { dbEquipos, dbIntervenciones, cargarDatosDesdeSupabase, buscarEquipoPorAfi, recalcularHorometros, soloAdmin, soloEditor, isAdmin, usuarioActivo } from '../../core/store.js';
import { parseNum, parseStr, formatExcelDate, formatIsoDateForSupabase, parseIsoDate, limpiarAfi, mismoAfi, hoyISO, calcularRestaHoras, getVal, parseFileAnyFormat, resetInputFile } from '../../core/utils.js';
import { TABLA_HISTORIAL, ACEITES, aceitesVacios, COL_FILTROS_ESCRITURA } from './historial.mapper.js';
import { TABLA_INVENTARIO } from '../inventario/inventario.mapper.js';
import { registrarFiltrosDesdeMantencion, requeridosPorModelo, autocompletarFiltro } from '../filtros/filtros.service.js';
import { sincronizarProgramaConHistorial, programaEsReparacion, itemsEnlazadosDeRegistro, liberarItemsSinReporte } from '../programas/programas.service.js';
import { leerDocumento, resumenLectura, avisoVariasHojas, pdfConPaginas, paginasPorTipo } from '../../core/ocr-documentos.js';
import { leerNombre } from './carga-documentos.service.js';
import { ocsDeTexto } from '../oc/oc.mapper.js';

const { ref, computed } = Vue;

export const listaCausas = [
  "FALLA MECANICA", "FALLA ELECTRICA", "INSPECCION", "REPARACION", "ESTANDARIZACION",
  "DAÑO OPERACIÓN", "PUESTA EN MARCHA", "IMPLEMENTACION", "PRUEBAS MEDICIONES", "CHECK LIST",
  "FALLA CONDICION", "MANTENCION", "MANTENCION INTERMEDIA", "SERVICIO", "COMPRA",
  "RETIRO", "CONEXIÓN/DESCONEXION", "FALLA OPERACIONAL", "INSPECCION (ELECTRICA)",
  "EXTRACCION DE COMPONENTES",   // 2026-12-16: retiro de repuestos de un equipo para usarlos en otro
  "ENTREGA"   // 2026-12-24: entrega del equipo (con sus ADICIONALES: lo que se fue junto al equipo)
];

// ---------- Filtros ----------
const FILTRO_INT_DEFAULT = () => ({ searchQuery: "", dateStart: "", dateEnd: "", afi: "ALL", programa: "ALL", tipoMant: "ALL", causa: "ALL", mecText: "" });
export const filterInt = ref(FILTRO_INT_DEFAULT());
export const sortHistorialOrder = ref("desc");
export const limpiarFiltrosHistorial = () => { filterInt.value = FILTRO_INT_DEFAULT(); };

const up = (v) => String(v || '').trim().toUpperCase();

export const filteredIntervenciones = computed(() => {
  const f = filterInt.value;
  const q = f.searchQuery.toLowerCase();
  const arr = dbIntervenciones.value.filter(i => {
    if (f.afi !== "ALL" && !mismoAfi(i.afi, f.afi)) return false;
    if (f.programa !== "ALL" && up(i.programaCorrespondiente) !== up(f.programa)) return false;
    // "PREVENTIVA" debe incluir "PREVENTIVA 250 HRS", "PREVENTIVA 500 HRS", etc. (antes exigía coincidencia exacta)
    if (f.tipoMant !== "ALL" && !up(i.tipoMant).includes(up(f.tipoMant))) return false;
    if (f.causa !== "ALL" && up(i.causa) !== up(f.causa)) return false;
    const fStr = formatExcelDate(i.fecha);
    if (f.dateStart && fStr !== '-' && fStr < f.dateStart) return false;
    if (f.dateEnd && fStr !== '-' && fStr > f.dateEnd) return false;
    if (q && ![i.afi, i.equipo, i.lugar, i.causa, i.tipoMant, i.descripcion, i.numeroOC, i.numeroOT].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  return arr.sort((a, b) => sortHistorialOrder.value === 'desc' ? parseIsoDate(b.fecha) - parseIsoDate(a.fecha) : parseIsoDate(a.fecha) - parseIsoDate(b.fecha));
});

// ---------- Columnas nuevas del documento (ART, folio, causa de la falla) ----------
// Si todavía no se ejecutó sql/historial_documentos.sql, se guarda sin ellas y se avisa (no se pierde el registro).
const COLS_DOCUMENTO = (f) => ({ art: parseStr(f.usoArt), numero_folio: parseStr(f.numeroFolio), causa_falla: parseStr(f.causaFalla),
  // solo se envía en programas de REPARACIÓN (así los demás registros no dependen de sql/reparacion_terminada.sql)
  ...((f.reparacionTerminada || programaEsReparacion(f.programaCorrespondiente)) ? { reparacion_terminada: Boolean(f.reparacionTerminada) } : {}) });
let avisoSqlDocs = false;
let avisoSqlRep = false;
const guardarConRespaldo = async (payload, op) => {
  try { return await sb(op(payload)); }
  catch (err) {
    const m = errMsg(err);
    if (/'reparacion_terminada' column|column \S*reparacion_terminada\b/i.test(m)) {
      const p = { ...payload }; delete p.reparacion_terminada;
      const r = await guardarConRespaldo(p, op);
      if (!avisoSqlRep) { avisoSqlRep = true; alert('Guardado. OJO: falta ejecutar sql/reparacion_terminada.sql en Supabase para guardar "Reparación terminada".'); }
      return r;
    }
    if (/'link_(art|bloqueo)' column|column \S*link_(art|bloqueo)\b/i.test(m) && ('link_art' in payload || 'link_bloqueo' in payload)) {   // 2026-12-14: sin sql/historial_art_bloqueo.sql
      const p = { ...payload }; delete p.link_art; delete p.link_bloqueo;
      await guardarConRespaldo(p, op);
      if (payload.link_art || payload.link_bloqueo) alert('Guardado SIN el ART / bloqueo por separado. Falta ejecutar sql/historial_art_bloqueo.sql en Supabase.');
      return;
    }
    if (/'adicionales' column|column \S*adicionales\b/i.test(m) && 'adicionales' in payload) {   // 2026-12-24: sin sql/historial_adicionales.sql → van en la descripción
      const p = { ...payload }; delete p.adicionales;
      const t = textoAdicionales(payload.adicionales); if (t) p.descripcion = `${p.descripcion || ''}\nADICIONALES: ${t}`.trim();
      const r = await guardarConRespaldo(p, op);
      alert('Guardado con los adicionales en la descripción. Falta ejecutar sql/historial_adicionales.sql en Supabase para guardarlos como lista.');
      return r;
    }
    if (/'contrato' column|column \S*contrato\b/i.test(m) && 'contrato' in payload) {   // 2026-12-03: sin sql/contratos.sql → guarda igual sin el contrato
      const p = { ...payload }; delete p.contrato;
      const r = await guardarConRespaldo(p, op);
      alert('Guardado SIN el contrato. Falta ejecutar sql/contratos.sql en Supabase.');
      return r;
    }
    if (!/'(art|numero_folio|causa_falla)' column|column \S*(art|numero_folio|causa_falla)\b/i.test(m)) throw err;
    const p = { ...payload }; delete p.art; delete p.numero_folio; delete p.causa_falla;
    const r = await guardarConRespaldo(p, op);
    if (!avisoSqlDocs) { avisoSqlDocs = true; alert('Guardado. OJO: falta ejecutar sql/historial_documentos.sql en Supabase para guardar ART, N° folio y causa de la falla.'); }
    return r;
  }
};

// ---------- Formulario de mantención ----------
const FORM_MANT_DEFAULT = (afiInicial = "") => ({
  id: null, afi: afiInicial || (dbEquipos.value.length > 0 ? dbEquipos.value[0].afi : ""),
  fecha: hoyISO(), lugar: "", causa: "MANTENCION", tipoMant: "PREVENTIVA", tipoHorasMant: "250 hrs", horometro: "",
  programaCorrespondiente: "", horaInicio: "", horaTermino: "", linkDrive: "", linkArt: "", linkBloqueo: "",
  mec1: "", mec2: "", mec3: "", mec4: "", causaDetallada: "", descripcion: "", interferencia: "", empresaArriendo: "", contrato: "", costo: 0, numeroOC: "", numeroOT: "",
  usoArt: "", bloqueo: "", horaFalla: "", numeroFolio: "", causaFalla: "", reparacionTerminada: false,
  extAfi: "", extEmpresa: "", extDesc: "",   // 2026-12-17: AFI OTROS = equipo externo
  filtrosLista: [],
  adicionales: [],   // 2026-12-24: ENTREGA → [{ item, cant, obs }]
  ...aceitesVacios()
});

export const showFormMantencionModal = ref(false);
// Hoja recién adjuntada (se muestra al lado del formulario antes de terminar de subir) y cola "Completar pendientes"
export const docUrlLocal = ref('');
export const docTipoLocal = ref('');
export const colaIds = ref([]);
export const colaPos = ref(0);
const limpiarDocLocal = () => { if (docUrlLocal.value) { try { URL.revokeObjectURL(docUrlLocal.value); } catch (_) {} } docUrlLocal.value = ''; docTipoLocal.value = ''; };
export const isEditingMantencion = ref(false);
export const formMant = ref(FORM_MANT_DEFAULT());

// ---------- REPARACIÓN MANUAL de fallas de OT Terreno desde el Perfil (2026-12-16) ----------
// Al guardar el documento en el Historial, las fallas quedan REPARADAS, enlazadas al registro y su repuesto como RECIBIDO (Pedida).
export const reparacionManual = ref(null);   // { afi, fallas: [{ id, descripcion }], folio }
export const abrirReparacionManual = (afi, folio, fallas) => {
  abrirFormularioNuevaMantencion(afi);
  const f = formMant.value;
  f.causa = 'REPARACION'; f.tipoMant = 'CORRECTIVA'; f.tipoHorasMant = '';
  f.numeroOT = 'OTT-' + folio;
  f.causaDetallada = fallas.length === 1 ? String(fallas[0].descripcion || '').slice(0, 120) : `Reparación OT Terreno ${'OTT-' + folio}`;
  f.descripcion = fallas.map(x => 'Falla reparada: ' + (x.sistema ? x.sistema + ' · ' : '') + x.descripcion).join('\n');
  reparacionManual.value = { afi: limpiarAfi(afi), folio, fallas: fallas.map(x => ({ id: x.id, descripcion: x.descripcion })) };
};
const cerrarFallasManual = async (histId, afi, descripcion) => {
  const rm = reparacionManual.value; reparacionManual.value = null;
  if (!rm || !histId || !mismoAfi(rm.afi, afi)) return '';
  const quien = (usuarioActivo.value && (usuarioActivo.value.nombre || usuarioActivo.value.usuario)) || '';
  let ok = 0; const errs = [];
  for (const x of rm.fallas) {
    try { await sb(supabaseClient.rpc('frc_falla_reparada_manual', { p_id: Number(x.id), p_hist_id: Number(histId), p_quien: quien, p_trabajo: descripcion || null })); ok++; }
    catch (e) { errs.push(errMsg(e)); }
  }
  if (errs.length && /frc_falla_reparada_manual|function|schema cache/i.test(errs[0])) return '\n(Atención: falta ejecutar sql/falla_reparada_manual.sql en Supabase: las fallas no se cerraron.)';
  return (ok ? `\n✔ OTT-${rm.folio}: ${ok} falla(s) quedaron REPARADAS y enlazadas a este documento (repuestos: RECIBIDO en Pedida).` : '') + (errs.length ? '\n(No se pudo cerrar: ' + errs[0] + ')' : '');
};

export const abrirFormularioNuevaMantencion = (afiInicial = "") => {
  isEditingMantencion.value = false;
  reparacionManual.value = null;
  formMant.value = FORM_MANT_DEFAULT(typeof afiInicial === 'string' ? afiInicial : "");
  lecturaForm.value = { estado: '', resumen: '', cambios: [], avisos: [] };
  limpiarDocLocal(); ultimoArchivo = null; pagsManual.value = { art: '', bloqueo: '' };
  showFormMantencionModal.value = true;
};

export const editarMantencion = (item) => {
  isEditingMantencion.value = true;
  formMant.value = separarTipoMant(JSON.parse(JSON.stringify(item)));   // 2026-12-24: tipo y horas separados
  if (!formMant.value.filtrosLista) formMant.value.filtrosLista = [];
  if (!Array.isArray(formMant.value.adicionales)) formMant.value.adicionales = [];
  { // 2026-12-17: equipo externo "TIPO · AFI X · EMPRESA" → campos
    const f = formMant.value, p = String(f.equipo || '').split('·').map(t => t.trim()), m = String(f.equipo || '').match(/·\s*AFI\s+(.+?)\s*·/);
    Object.assign(f, m ? { extAfi: m[1].trim().toUpperCase(), extDesc: p[0] || '', extEmpresa: p[2] || '' } : { extAfi: '', extDesc: String(f.equipo || '').toUpperCase() === 'OTROS' ? '' : String(f.equipo || ''), extEmpresa: '' });
  }
  lecturaForm.value = { estado: '', resumen: '', cambios: [], avisos: [] };
  limpiarDocLocal(); ultimoArchivo = null; pagsManual.value = { art: '', bloqueo: '' };
  showFormMantencionModal.value = true;
};

// ---------- 2026-12-24: ENTREGA → ADICIONALES (lo que se entregó junto con el equipo) ----------
export const ADICIONALES_SUGERIDOS = ['Tablero de transferencia', 'Estanque de combustible', 'Combustible (litros)', 'Extensión eléctrica', 'Cable de poder', 'Manguera', 'Extintor',
  'Kit antiderrame', 'Bandeja antiderrame', 'Conos', 'Cuñas', 'Llaves', 'Manual / documentos', 'Barra de tierra', 'Candado', 'Batería de respaldo'];
export const agregarAdicional = (item = '') => { const f = formMant.value; if (!Array.isArray(f.adicionales)) f.adicionales = []; f.adicionales.push({ item, cant: 1, obs: '' }); };
export const quitarAdicional = (k) => { formMant.value.adicionales.splice(k, 1); };
const adicionalesLimpios = (f) => (Array.isArray(f.adicionales) ? f.adicionales : []).map(a => ({ item: String(a.item || '').trim(), cant: Number(a.cant) || 1, obs: String(a.obs || '').trim() })).filter(a => a.item);
export const textoAdicionales = (l) => (Array.isArray(l) ? l : []).map(a => `${a.cant > 1 ? a.cant + ' × ' : ''}${a.item}${a.obs ? ' (' + a.obs + ')' : ''}`).join(', ');
export const agregarFilaFiltro = () => { formMant.value.filtrosLista.push({ tipo: "", marca: "", codigo: "", proveedor: "", precio: "", cantidad: 1 }); };
export const eliminarFilaFiltro = (index) => { formMant.value.filtrosLista.splice(index, 1); };

// ---------- Filtros del modelo (vienen del módulo FILTROS) ----------
/** Equipo seleccionado en el formulario (para saber su marca / modelo). */
export const equipoFormMant = computed(() => buscarEquipoPorAfi(formMant.value.afi) || null);

/** Filtros que usa "sí o sí" el modelo del equipo seleccionado (según el módulo Filtros). */
export const filtrosRequeridosFormMant = computed(() => {
  const eq = equipoFormMant.value;
  return eq ? requeridosPorModelo(eq.marca, eq.modelo) : [];
});

/** Agrega al registro los filtros que usa el modelo (opción más barata de cada tipo, con su cantidad). */
export const cargarFiltrosDelModelo = () => {
  const reqs = filtrosRequeridosFormMant.value;
  if (!reqs.length) return alert("Este modelo aún no tiene filtros registrados en el módulo Filtros.");
  const lista = formMant.value.filtrosLista;
  const tiposYa = new Set(lista.map(f => String(f.tipo || '').trim().toUpperCase()));
  reqs.forEach(t => {
    if (tiposYa.has(t.tipo)) return;
    const op = t.mejor || t.filas[0];
    lista.push({ tipo: t.tipo, marca: op.marca, codigo: op.codigo, proveedor: op.proveedor, precio: op.precio || "", cantidad: t.cantidad });
  });
};

/** Al escribir un código conocido, completa marca / tipo / precio. */
export const autocompletarFilaFiltro = (f, campo = 'codigo') => autocompletarFiltro(f, equipoFormMant.value, campo);

/** 2026-12-24: TIPO y HORAS separados.
 *  tipo_mantencion = PREVENTIVA | PREDICTIVA | CORRECTIVA (tipo de trabajo)
 *  tipo_horas_mantencion = "250 hrs" | "500 hrs" | "1000 hrs" | "INTERMEDIA" (solo si la causa es MANTENCIÓN)
 *  Los valores antiguos juntos ("PREVENTIVA 250 HRS", "MANTENCION INTERMEDIA") se separan solos. */
export const TIPOS_TRABAJO = [['PREVENTIVA', 'Preventiva'], ['PREDICTIVA', 'Predictiva'], ['CORRECTIVA', 'Correctiva']];
export const HORAS_MANT = [['250 hrs', '250 hrs'], ['500 hrs', '500 hrs'], ['1000 hrs', '1000 hrs'], ['INTERMEDIA', 'Intermedia']];
export const separarTipoMant = (f) => {
  if (!f) return f;
  const t = String(f.tipoMant || '').toUpperCase(), h = String(f.tipoHorasMant || '').toUpperCase();
  const n = (t.match(/\b(250|500|1000)\b/) || h.match(/\b(250|500|1000)\b/) || [])[1];
  if (/INTERMEDIA/.test(t) || /INTERMEDIA/.test(h)) f.tipoHorasMant = 'INTERMEDIA';
  else if (n) f.tipoHorasMant = `${n} hrs`;
  if (/INTERMEDIA|MANTENCION/.test(t) || /^PREVENTIVA\s*\d/.test(t)) f.tipoMant = 'PREVENTIVA';
  return f;
};
/** Horas que se guardan: solo en MANTENCIÓN (antes quedaba "250 hrs" en cualquier registro). */
const derivarTipoHoras = (f) => {
  separarTipoMant(f);
  return /MANTENCION|MANTENIMIENTO/.test(up(f.causa)) ? (parseStr(f.tipoHorasMant) || null) : null;
};

// ---------- Adjuntar documento (y leerlo) ----------
export const leerAlAdjuntar = ref(true);
export const CAUSAS_FALLA_HOJA = ['FALLA MECANICA', 'FALLA OPERACIONAL', 'ACCIDENTE', 'CONDICION DE LA OPERACION'];
export const lecturaForm = ref({ estado: '', resumen: '', cambios: [], avisos: [] });

/** Rellena el formulario SOLO en campos vacíos con lo que se pudo leer del documento. */
const aplicarLecturaAlForm = (r, file) => {
  const f = formMant.value, cambios = [], avisos = [];
  const nuevo = !isEditingMantencion.value;
  if (nuevo) {
    const n = leerNombre(file);
    if (n.afis[0] && n.afis[0] !== f.afi) { f.afi = n.afis[0]; cambios.push('AFI ' + n.afis[0] + ' (del nombre)'); }
    if (n.fechas[0] && n.fechas[0] !== f.fecha) { f.fecha = n.fechas[0]; cambios.push('fecha (del nombre)'); }
  }
  if (r.folio && !f.numeroFolio) { f.numeroFolio = r.folio; cambios.push('N° folio ' + r.folio); }
  if (r.art && !f.usoArt) { f.usoArt = 'SI'; cambios.push('Uso de ART = SI'); }
  if (r.bloqueo && !f.bloqueo) { f.bloqueo = 'SI'; cambios.push('Bloqueo de equipo = SI'); }
  (r.ocs || []).forEach(oc => {
    if (oc.numero && !ocsDeTexto(f.numeroOC).includes(oc.numero)) { f.numeroOC = [f.numeroOC, oc.numero].filter(Boolean).join(', '); cambios.push('OC ' + oc.numero); }
  });
  const varias = avisoVariasHojas(r); if (varias) avisos.push(varias);
  if (r.tipo === 'INTERVENCION') {
    if (nuevo && f.causa === 'MANTENCION' && /^PREVENTIVA( 250 HRS)?$/.test(f.tipoMant) && /^250/.test(f.tipoHorasMant)) {
      f.causa = ''; f.tipoMant = ''; f.tipoHorasMant = ''; cambios.push('es INTERVENCIÓN → elige la causa');
    } else if (/MANTENCION/.test(up(f.causa))) avisos.push('La hoja es una INTERVENCIÓN, pero la causa dice MANTENCIÓN. Revísalo.');
  }
  if (r.tipo === 'PAUTA' && f.causa && !/MANTENCION/.test(up(f.causa)) && !/CORRECTIVA/.test(up(f.tipoMant)))
    avisos.push('La hoja es una PAUTA de mantención (si se usó para una intervención, deja la causa como está).');
  if (r.equipoPauta) { const eq = buscarEquipoPorAfi(f.afi); if (eq && !up(eq.tipo).includes(r.equipoPauta.split(' ')[0])) avisos.push(`La pauta es de ${r.equipoPauta} y el AFI ${f.afi} es ${eq.tipo}.`); }
  return { cambios, avisos };
};

// ---------- ART y BLOQUEO DE EQUIPO por separado (2026-12-14 · sql/historial_art_bloqueo.sql) ----------
// Se pueden subir aparte (botones arriba del formulario) o vienen dentro del PDF completo: al leerlo se SEPARAN
// solas sus páginas en un PDF de ART y otro de Bloqueo. El PDF completo queda igual, con todo.
export const separandoDocs = ref('');
const esPDF = (file) => /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
/** Del PDF completo ya leído saca ART y Bloqueo (solo si aún no hay uno subido aparte). Devuelve los avisos. */
const separarArtBloqueo = async (file, r) => {
  const f = formMant.value, hecho = [];
  if (!file || !r || !esPDF(file)) return hecho;
  const pags = paginasPorTipo(r);
  const tareas = [['ART', 'linkArt', 'ART'], ['BLOQUEO', 'linkBloqueo', 'BLOQUEO']].filter(([t, campo]) => (pags[t] || []).length && !f[campo]);
  for (const [t, campo, nom] of tareas) {
    try {
      separandoDocs.value = `Separando ${nom === 'ART' ? 'ART' : 'bloqueo'} (pág. ${pags[t].join(', ')})…`;
      const blob = await pdfConPaginas(file, pags[t], r.rotaciones || {});   // las hojas leídas de lado quedan derechas
      const base = String(file.name || 'documento').replace(/\.pdf$/i, '').replace(/\s+/g, '_');
      f[campo] = await subirArchivoStorage(`${Date.now()}_${nom}_${base}.pdf`, new File([blob], `${nom}_${base}.pdf`, { type: 'application/pdf' }));
      hecho.push(`${nom === 'ART' ? 'ART' : 'Bloqueo'} separado (pág. ${pags[t].join(', ')})`);
    } catch (err) { console.warn('[Separar]', err); hecho.push(`No se pudo separar ${nom}: ${errMsg(err)}`); }
  }
  separandoDocs.value = '';
  return hecho;
};
/** Botón ART / Bloqueo: sube ese documento aparte. campo = 'linkArt' | 'linkBloqueo' */
export const subirDocAparte = async (e, campo) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    separandoDocs.value = 'Subiendo…';
    formMant.value[campo] = await subirArchivoStorage(`${Date.now()}_${campo === 'linkArt' ? 'ART' : 'BLOQUEO'}_${file.name.replace(/\s+/g, '_')}`, file);
    if (campo === 'linkArt' && !formMant.value.usoArt) formMant.value.usoArt = 'SI';
    if (campo === 'linkBloqueo' && !formMant.value.bloqueo) formMant.value.bloqueo = 'SI';
  } catch (err) { alert('Error al subir el archivo: ' + errMsg(err)); }
  finally { separandoDocs.value = ''; resetInputFile(e); }
};
/** 2026-12-14: separar A MANO indicando las páginas (si el lector no reconoció la hoja). paginas: "3" o "2-3" o "2,4" */
export const pagsManual = ref({ art: '', bloqueo: '' });
let ultimoArchivo = null;   // último PDF completo adjuntado en esta pantalla (si no, se descarga el ya guardado)
const numerosDe = (txt) => String(txt || '').split(/[,;\s]+/).flatMap(x => { const m = x.match(/^(\d+)\s*-\s*(\d+)$/); if (m) { const a = +m[1], b = +m[2]; return Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => a + k); } return /^\d+$/.test(x) ? [+x] : []; }).filter(n => n > 0);
export const separarManual = async () => {
  const f = formMant.value, pm = pagsManual.value;
  const art = numerosDe(pm.art), bloq = numerosDe(pm.bloqueo);
  if (!art.length && !bloq.length) return alert('Escribe las páginas, ej. "3" o "2-3".');
  try {
    let file = ultimoArchivo;
    if (!file) {
      if (!f.linkDrive) return alert('Primero adjunta el PDF completo.');
      separandoDocs.value = 'Descargando el PDF completo…';
      const resp = await fetch(f.linkDrive); if (!resp.ok) throw new Error('no se pudo descargar el archivo (' + resp.status + ')');
      const blob = await resp.blob();
      file = new File([blob], decodeURIComponent(String(f.linkDrive).split('/').pop().split('?')[0] || 'documento.pdf'), { type: blob.type || 'application/pdf' });
    }
    if (!esPDF(file)) return alert('El documento completo no es PDF: sube el ART y el bloqueo con sus botones.');
    const base = String(file.name || 'documento').replace(/\.pdf$/i, '').replace(/\s+/g, '_');
    for (const [pags, campo, nom] of [[art, 'linkArt', 'ART'], [bloq, 'linkBloqueo', 'BLOQUEO']]) {
      if (!pags.length) continue;
      separandoDocs.value = `Separando ${nom === 'ART' ? 'ART' : 'bloqueo'} (pág. ${pags.join(', ')})…`;
      const blob = await pdfConPaginas(file, pags);
      f[campo] = await subirArchivoStorage(`${Date.now()}_${nom}_${base}.pdf`, new File([blob], `${nom}_${base}.pdf`, { type: 'application/pdf' }));
    }
    if (art.length && !f.usoArt) f.usoArt = 'SI';
    if (bloq.length && !f.bloqueo) f.bloqueo = 'SI';
    pagsManual.value = { art: '', bloqueo: '' };
    alert('Listo. Presiona Guardar para dejarlo en el registro.');
  } catch (err) { alert('No se pudo separar: ' + errMsg(err)); }
  finally { separandoDocs.value = ''; }
};
export const quitarDocAparte = (campo) => { if (confirm('¿Quitar este documento del registro? (el PDF completo no se toca)')) formMant.value[campo] = ''; };
/** Registro ya guardado: separa ART y Bloqueo del PDF completo que ya estaba adjunto. */
export const separarDelAdjunto = async () => {
  const f = formMant.value;
  if (!f.linkDrive) return;
  try {
    separandoDocs.value = 'Descargando el PDF completo…';
    const resp = await fetch(f.linkDrive);
    if (!resp.ok) throw new Error('no se pudo descargar el archivo (' + resp.status + ')');
    const blob = await resp.blob();
    const file = new File([blob], decodeURIComponent(String(f.linkDrive).split('/').pop().split('?')[0] || 'documento.pdf'), { type: blob.type || 'application/pdf' });
    if (!esPDF(file)) { separandoDocs.value = ''; return alert('El documento adjunto no es PDF: sube el ART y el bloqueo con sus botones.'); }
    const r = await leerDocumento(file, (m) => { separandoDocs.value = m || 'Leyendo…'; });
    const pags = paginasPorTipo(r);
    if (!(pags.ART || []).length && !(pags.BLOQUEO || []).length) { separandoDocs.value = ''; return alert('No se encontraron páginas de ART ni de Bloqueo en el PDF (' + resumenLectura(r) + '). Súbelos con sus botones.'); }
    const hecho = await separarArtBloqueo(file, r);
    if (pags.ART && !f.usoArt) f.usoArt = 'SI';
    if (pags.BLOQUEO && !f.bloqueo) f.bloqueo = 'SI';
    alert(hecho.join('\n') + '\n\nPresiona Guardar para dejarlo en el registro.');
  } catch (err) { alert('No se pudo separar: ' + errMsg(err)); }
  finally { separandoDocs.value = ''; }
};

export const subirArchivoHistorial = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  lecturaForm.value = { estado: '', resumen: '', cambios: [], avisos: [] };
  limpiarDocLocal();
  docUrlLocal.value = URL.createObjectURL(file); docTipoLocal.value = file.type || '';
  ultimoArchivo = file;   // para separar ART / bloqueo a mano
  // Se lee en paralelo mientras se sube
  const lectura = leerAlAdjuntar.value
    ? leerDocumento(file, (m) => { lecturaForm.value.estado = m; })
        .then(async r => { const a = aplicarLecturaAlForm(r, file); lecturaForm.value = { estado: '', resumen: resumenLectura(r), ...a };
          const sep = await separarArtBloqueo(file, r); if (sep.length) lecturaForm.value.cambios = [...lecturaForm.value.cambios, ...sep]; })
        .catch(err => { console.warn('[Lectura]', err); lecturaForm.value = { estado: '', resumen: 'No se pudo leer: ' + errMsg(err), cambios: [], avisos: [] }; })
    : Promise.resolve();
  try {
    const fileName = `${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
    formMant.value.linkDrive = await subirArchivoStorage(fileName, file);
  } catch (err) {
    alert("Error al subir el archivo: " + errMsg(err));
  } finally { resetInputFile(e); }
  await lectura;
};

export const guardarMantencionForm = async () => {
  if (!soloEditor()) return;
  const f = formMant.value;
  if (!f.afi || !f.fecha) return alert("Por favor selecciona al menos el AFI y la Fecha.");

  const afiLimpio = limpiarAfi(f.afi);
  const equipoObj = buscarEquipoPorAfi(afiLimpio);
  // 2026-12-17: AFI OTROS → equipo externo con su AFI de la empresa o nombre (mismo formato que la app de mecánicos)
  const esOtros = String(afiLimpio).toUpperCase() === 'OTROS';
  const extAfi = String(f.extAfi || '').trim().toUpperCase();
  if (esOtros && !extAfi) return alert('AFI OTROS: escribe el AFI de la empresa o el nombre del equipo externo.');
  const equipoExt = esOtros ? `${String(f.extDesc || '').trim().toUpperCase() || 'EQUIPO EXTERNO'} · AFI ${extAfi} · ${String(f.extEmpresa || '').trim().toUpperCase()}` : '';
  const filtrosValidos = (f.filtrosLista || [])
    .filter(x => x && (x.tipo || x.marca || x.codigo))
    .map(x => ({
      tipo: parseStr(x.tipo).toUpperCase(), marca: parseStr(x.marca).toUpperCase(), codigo: parseStr(x.codigo).toUpperCase(),
      proveedor: parseStr(x.proveedor).toUpperCase(), precio: parseNum(x.precio), cantidad: parseNum(x.cantidad) || 1
    }));

  const payload = {
    afi: afiLimpio,
    fecha: formatIsoDateForSupabase(f.fecha),
    equipo: esOtros ? equipoExt : parseStr(equipoObj?.tipo),
    lugar: parseStr(f.lugar),
    tipo_documento: "MANTENCION",
    tipo_horas_mantencion: derivarTipoHoras(f),
    horometro: parseNum(f.horometro),
    mecanico_1: parseStr(f.mec1), mecanico_2: parseStr(f.mec2), mecanico_3: parseStr(f.mec3), mecanico_4: parseStr(f.mec4),
    uso_de_art: parseStr(f.programaCorrespondiente),
    bloqueo_de_equipo: parseStr(f.bloqueo),
    hora_falla: parseStr(f.horaFalla),
    hora_inicio: parseStr(f.horaInicio),
    hora_termino: parseStr(f.horaTermino),
    hora_total: parseStr(calcularRestaHoras(f.horaInicio, f.horaTermino)),
    causa_intervencion: parseStr(f.causaDetallada),
    descripcion: parseStr(f.descripcion),
    interferencia: parseStr(f.interferencia),
    empresa: parseStr(f.empresaArriendo),
    ...(parseStr(f.contrato) ? { contrato: parseStr(f.contrato).toUpperCase() } : {}),   // 2026-12-03
    link: parseStr(f.linkDrive),
    ...((f.linkArt || f.linkBloqueo || f.id) ? { link_art: parseStr(f.linkArt), link_bloqueo: parseStr(f.linkBloqueo) } : {}),   // 2026-12-14
    [COL_FILTROS_ESCRITURA]: filtrosValidos.length > 0 ? JSON.stringify(filtrosValidos) : "",
    costo: parseNum(f.costo),
    numero_oc: parseStr(f.numeroOC),
    numero_ot: parseStr(f.numeroOT),
    causa: parseStr(f.causa),
    tipo_mantencion: parseStr(f.tipoMant),
    ...COLS_DOCUMENTO(f)
  };
  if (up(f.causa) === 'ENTREGA' || (Array.isArray(f.adicionales) && f.adicionales.length)) payload.adicionales = up(f.causa) === 'ENTREGA' ? adicionalesLimpios(f) : [];   // 2026-12-24
  ACEITES.forEach(a => { payload[a.col] = parseNum(f[a.key]); });

  // 0) N° OT: una OT CERRADA (o ya realizada) solo la puede usar el Admin para agregar documentos pasados
  if (payload.numero_ot) {
    try {
      const O = await import('../ot/ot.service.js');
      const ot = O.otPorFolio(payload.numero_ot);
      const yaEra = f.id && O.mantencionesDeOT(ot?.folio).some(m => m.id === f.id);
      if (ot && !yaEra && !O.otAbierta(ot) && O.estadoOT(ot) !== 'ANULADA') {
        if (!isAdmin.value) return alert(`La OT N° ${ot.folio} está ${O.ETIQUETA_ESTADO_OT[O.estadoOT(ot)]}: no se pueden agregar más documentos.\nSolo el Admin puede reabrirla (módulo Órdenes de Trabajo → Reabrir OT).`);
        if (!confirm(`La OT N° ${ot.folio} está ${O.ETIQUETA_ESTADO_OT[O.estadoOT(ot)]}.\n¿Agregar igual este documento? (Admin)`)) return;
      }
    } catch (e) { /* sin módulo OT: sigue normal */ }
  }

  // 2026-12-28: ítems del programa de mantención que tenía este reporte (por si se le quita o cambia el programa)
  const enlazadosAntes = isEditingMantencion.value && f.id ? itemsEnlazadosDeRegistro(dbIntervenciones.value.find(i => i.id === f.id)) : [];

  // 1) Guardar el registro del historial
  let creado = null;
  try {
    if (isEditingMantencion.value && f.id) {
      await guardarConRespaldo(payload, (p) => supabaseClient.from(TABLA_HISTORIAL).update(p).eq('id', f.id));
    } else {
      creado = await guardarConRespaldo(payload, (p) => supabaseClient.from(TABLA_HISTORIAL).insert([p]).select('id'));
    }
  } catch (err) {
    console.error("Error detallado Supabase:", err);
    return alert("Error al guardar en Supabase: " + errMsg(err));
  }

  // 2) Registrar los filtros en el módulo FILTROS (catálogo por marca/modelo, precios y referencias cruzadas)
  if (esOtros) {   // queda en la lista de externos (la misma de la app); si ya existe, no pasa nada
    try { const ya = await sb(supabaseClient.from('bd_equipos_externos').select('afi').ilike('afi', extAfi).limit(1));
      if (!(ya || []).length) await sb(supabaseClient.from('bd_equipos_externos').insert([{ afi: extAfi, descripcion: String(f.extDesc || '').trim().toUpperCase() || null, empresa: String(f.extEmpresa || '').trim().toUpperCase() || null, horometro: parseNum(f.horometro) || null, creado_por: usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || null }])); }
    catch (_) { /* sin sql/equipos_externos.sql: igual queda en el Historial */ }
  }
  let aviso = await registrarFiltrosDesdeMantencion(equipoObj, filtrosValidos, payload.fecha, afiLimpio);
  // 2b) Reparación manual desde el Perfil: cierra las fallas de la OT Terreno y las enlaza (2026-12-16)
  if (!isEditingMantencion.value && reparacionManual.value) aviso += await cerrarFallasManual(Array.isArray(creado) && creado[0] ? creado[0].id : null, afiLimpio, payload.descripcion);

  // 3) (2026-11-06) Ya NO se copia el horómetro de la mantención al "Último horómetro tomado (manual)"
  //    del equipo: ese dato solo lo cambia el usuario desde el Perfil (botón Actualizar horómetro).
  //    El cálculo de horómetros igual considera el historial (core/horometros.js).

  await cargarDatosDesdeSupabase(['historial', 'filtros']);

  // 3b) Si se quitó (o cambió) el programa y el ítem quedó sin reporte → vuelve a PENDIENTE (pide confirmación)
  if (enlazadosAntes.length) {
    try { aviso += await liberarItemsSinReporte(enlazadosAntes); }
    catch (err) { aviso += "\n(Atención: no se pudo revisar el programa anterior: " + errMsg(err) + ")"; }
  }

  // 4) Enlace con el Programa declarado: marca REALIZADO el ítem del equipo
  //    (si el equipo está varias veces en el programa: la 1ª mantención → fecha más baja, la 2ª → la siguiente…)
  if (payload.uso_de_art) {
    try {
      const { marcados, agregados, avisos, faltaEn, enProceso } = await sincronizarProgramaConHistorial({ nombrePrograma: payload.uso_de_art, afi: afiLimpio });
      if (agregados) aviso += `\n✔ AFI ${afiLimpio} agregado al programa de reparación "${payload.uso_de_art}".`;
      if (marcados) aviso += `\n✔ Programa "${payload.uso_de_art}": AFI ${afiLimpio} marcado como ${enProceso !== undefined ? 'REPARADO' : 'REALIZADO'}.`;
      else if (enProceso) aviso += `\n✔ Reporte enlazado al programa de reparación "${payload.uso_de_art}": el AFI ${afiLimpio} sigue EN PROCESO (se cierra con "Reparación terminada", el switch del programa o "Sacar → reparado" en la nave).`;
      if (faltaEn && faltaEn.length) aviso += `\n(Atención: el AFI ${afiLimpio} no está en el programa de mantención "${payload.uso_de_art}", no se marcó nada. Agrégalo al programa si corresponde.)`;
      if (avisos.length) aviso += '\n' + avisos.join('\n');
    } catch (err) {
      aviso += "\n(Atención: no se pudo actualizar el programa: " + errMsg(err) + ")";
    }
  }

  // En "Completar pendientes" no se muestra el mensaje de éxito (solo si hay avisos) y se pasa al siguiente
  if (colaIds.value.length) { if (aviso.trim()) alert(aviso.trim()); return true; }
  showFormMantencionModal.value = false;
  alert("¡Mantención guardada con éxito!" + aviso);
  return true;
};

export const eliminarMantencion = async (id) => {
  if (!soloAdmin()) return;
  const reg = dbIntervenciones.value.find(i => i.id === id);
  const motivo = prompt(`¿Eliminar el registro${reg ? ' del AFI ' + reg.afi + ' (' + reg.fecha + ')' : ''}?\nQueda guardado en "Registros borrados" y se puede restaurar.\n\nMotivo (ej. duplicado por error):`, 'Duplicado por error');
  if (motivo === null) return;
  const enlazadosAntes = itemsEnlazadosDeRegistro(reg);   // 2026-12-28
  try {
    // 2026-12-17: HISTORIAL DE BORRADO (sql/historial_borrados.sql): se guarda la copia, quién, cuándo y el motivo
    const r = await supabaseClient.rpc('frc_historial_borrar', { p_id: id, p_motivo: String(motivo || '').trim() || null });
    if (r.error) {
      if (!/frc_historial_borrar|function|schema cache/i.test(errMsg(r.error))) throw r.error;
      if (!confirm('Falta ejecutar sql/historial_borrados.sql: el registro se borraría SIN quedar en el historial de borrado. ¿Borrar igual?')) return;
      await sb(supabaseClient.from(TABLA_HISTORIAL).delete().eq('id', id));
    }
    dbIntervenciones.value = dbIntervenciones.value.filter(i => i.id !== id);
    recalcularHorometros();
  } catch (err) {
    return alert("Error al eliminar: " + errMsg(err));
  }
  // 2026-12-28: si el programa de mantención quedó sin reporte → vuelve a PENDIENTE (pide confirmación)
  if (enlazadosAntes.length) {
    try { const aviso = await liberarItemsSinReporte(enlazadosAntes); if (aviso.trim()) alert(aviso.trim()); }
    catch (err) { alert("El registro se eliminó, pero no se pudo revisar el programa: " + errMsg(err)); }
  }
};

// ---------- Importación desde Excel ----------
export const importarIntervencionesFile = async (e) => {
  if (!soloAdmin()) return;
  const file = e.target.files[0]; if (!file) return;
  try {
    const rows = await parseFileAnyFormat(file);
    const payloads = rows.map(item => ({
      afi: limpiarAfi(getVal(item, "afi")),
      fecha: formatIsoDateForSupabase(getVal(item, "fecha")),
      equipo: parseStr(getVal(item, "equipo")),
      lugar: parseStr(getVal(item, "lugar")),
      causa: parseStr(getVal(item, "causa")),
      tipo_mantencion: parseStr(getVal(item, "tipo mantencion")),
      horometro: parseNum(getVal(item, "horometro")),
      costo: parseNum(getVal(item, "costo")),
      numero_oc: parseStr(getVal(item, "oc")),
      numero_ot: parseStr(getVal(item, "ot"))
    })).filter(i => i.afi);
    if (!payloads.length) return alert("El archivo no tiene filas con AFI.");
    await sb(supabaseClient.from(TABLA_HISTORIAL).insert(payloads));
    await cargarDatosDesdeSupabase(['historial']);
    alert(`¡Importados ${payloads.length} registros de historial!`);
  } catch (err) {
    alert("Error al importar historial: " + errMsg(err));
  } finally { resetInputFile(e); }
};
