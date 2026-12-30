// =====================================================================
// MECÁNICOS · App móvil + panel de firmas (sql/mecanicos.sql)
// ---------------------------------------------------------------------
// Usuarios (usuarios.permisos.mecanicos):
//   'subadmin' → MECÁNICO: entra directo a la app móvil (equipos, horómetro, intervenciones)
//   'admin'    → SUPERVISOR: ve el área MECÁNICOS del menú (panel), revisa y firma
//   El área MECÁNICOS del menú solo la ve el Admin general y los supervisores.
// Flujo de una intervención:
//   1) El mecánico la llena en el celular (mecánica o eléctrica, + registro de bloqueo opcional) y firma.
//   2) Firma del supervisor:
//        · Supervisor FRC: firma ahí mismo, o se envía con la firma del mecánico y le llega a TODOS los supervisores FRC (botón "Por firmar").
//        · Supervisor de otra empresa (cliente, solo terreno): firma obligatoria ahí mismo.
//        · en taller: queda PENDIENTE y el supervisor FRC firma en su PC / celular (panel MECÁNICOS).
//   3) Con las dos firmas pasa SOLA al Historial del equipo, con la hoja en PDF igual al formato oficial.
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
import { listaEmpresas, usuarioActivo, dbEquipos, dbIntervenciones, dbUsuarios, nivelEnArea, esAdminGeneral, cargarDatosDesdeSupabase, permisosDe, cargoDe, modoTecnicoDe, recalcularHorometros } from '../../core/store.js';
import { hoyISO, limpiarAfi, mismoAfi, normalizarFecha, calcularRestaHoras } from '../../core/utils.js';
import { esVehiculo, empresaDe, EMPRESA_TALLER } from '../inventario/inventario.mapper.js';
import { logoDataURL } from '../../core/excel.js';
import { listaCausas } from '../historial/historial.service.js';
import { ACEITES } from '../historial/historial.mapper.js';
import { naveDeAfi, TABLA_PROBLEMAS } from '../taller/taller.service.js';   // TALLER: solo equipos en nave (2026-11-17)
import { crearFallasDeInspeccion, marcarFallaReparada, fallaPorId, textoFalla, asegurarFallas, SQL_FALLAS, dbProblemasRef, afiExternoDe, registrarLevsExterno } from './fallas-equipo.js';   // 2026-11-18
import * as OFF from '../../core/offline.js';   // SIN INTERNET (2026-11-19)
import { pautaDeEquipo, pautaVacia, hojaPauta, resumenPauta } from './pautas.js';   // PAUTAS DE MANTENCIÓN (2026-11-26)
import { requeridosPorModelo } from '../filtros/filtros.service.js';
import { contratoDeEquipo, contratoEfectivo } from '../oficina/contratos.service.js';   // contrato de la intervención (2026-12-15)
import { hojaInspeccion, resumenInspeccion, hallazgoVacio, esRevision, nombreInspeccion } from './inspeccion.js';   // INSPECCIÓN (solo visual) 2026-11-27
import { PLANTILLA_INT, hojaIntervencion, hojaBloqueo, bloqueoVacio, ANCHO_VERTICAL, ANCHO_HORIZONTAL, TIPOS_EQUIPO_BLOQUEO } from './hojas.js';

const { ref, computed, watch } = Vue;
export const TABLA_MEC = TABLAS.MEC_INTERVENCIONES;

// ---------- Quién es quién ----------
const nivelMec = (u = usuarioActivo.value) => (u ? (u.rol === 'admin' ? 'admin' : (permisosDe(u).mecanicos || 'lectura')) : 'lectura');
/** Mecánico "puro": entra directo a la app móvil. */
export const esModoMecanico = computed(() => {
  const u = usuarioActivo.value;
  return Boolean(u && u.rol !== 'admin' && nivelMec(u) === 'subadmin' && modoTecnicoDe(u) !== 'totem');
});
/** Supervisor (o Admin general): ve el panel MECÁNICOS y firma. */
export const esSupervisorMec = computed(() => Boolean(usuarioActivo.value && (esAdminGeneral.value || nivelMec() === 'admin')));
/** Puede llenar intervenciones / cambiar horómetro desde la app. */
export const puedeUsarApp = computed(() => {
  const u = usuarioActivo.value; if (!u) return false;
  return u.rol === 'admin' || ['subadmin', 'admin'].includes(nivelMec(u)) || ['subadmin', 'admin'].includes(nivelEnArea('operaciones', u));
});
/** Vista previa de la app dentro del sistema (panel → "Ver app como mecánico"). */
export const vistaAppForzada = ref(false);

// ---------- TALLER / TERRENO (2026-11-16) ----------
// Técnicos (permisos.mecanicos = 'subadmin') tienen un modo: permisos.mec_modo = 'taller' | 'terreno' (sin modo = terreno).
//   TERRENO: Equipos · Mis documentos · Mis tareas
//   TALLER:  Equipos · Taller (naves del programa de reparación) · Mantención · Mis documentos · Mis tareas
//            y el horómetro solo se actualiza en equipos que están dentro de una nave.
/** Modo elegido en la vista previa del panel (Admin / supervisor). */
export const modoPreview = ref('taller');
export const modoApp = computed(() => {
  if (vistaAppForzada.value || !esModoMecanico.value) return modoPreview.value;
  return modoTecnicoDe(usuarioActivo.value) || 'terreno';
});
export const esTaller = computed(() => modoApp.value === 'taller');
/** CHOFER (2026-11-17): ve equipos (solo consulta) y registra el check list / report del camión (movimientos). */
export const esChofer = computed(() => modoApp.value === 'chofer');
/** TERRENO CRTG (2026-11-17): solo equipos que están en CRTG + programa de mantención CRTG + pedir repuestos. */
export const esCrtg = computed(() => modoApp.value === 'crtg');
export const esEquipoCrtg = (e) => /CRTG/i.test(empresaDe(e) || '') || /CRTG/i.test(String(e?.ubicacion || ''));
/** Cargo del usuario conectado (se muestra arriba). */
export const cargoActual = computed(() => cargoDe(usuarioActivo.value));
/** AFI elegido para la mantención (desde una carta del taller o la lista). */
export const mantAfi = ref('');

// ---------- Equipos ----------
export const busquedaEq = ref('');
const up = (s) => String(s || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const equiposApp = computed(() => {
  const q = up(busquedaEq.value).replace(/\s+/g, ' ');
  return dbEquipos.value
    .filter(e => !esVehiculo(e) && String(e.disponibilidad || '').toUpperCase() !== 'VENTA')
    .filter(e => !esCrtg.value || esEquipoCrtg(e))   // CRTG: solo sus equipos
    .filter(e => !q || up([e.afi, e.tipo, e.marca, e.modelo, e.ubicacion, empresaDe(e)].join(' ')).includes(q))
    .sort((a, b) => ((empresaDe(b) === EMPRESA_TALLER) - (empresaDe(a) === EMPRESA_TALLER))
      || String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true }));
});
export const equipoSel = ref(null);
/** Pantalla de la app: 'inicio' (menú en tarjetas) | 'equipos' | 'taller' | 'registros' | 'tareas'. */
export const tabApp = ref('inicio');   // 'inicio' = menú en tarjetas
export const abrirEquipo = (e) => { equipoSel.value = e; horoForm.value = { valor: '', fecha: hoyISO() }; };
export const cerrarEquipo = () => { equipoSel.value = null; };
/** EQUIPO EXTERNO (2026-12-07): equipo que no está en la base FRC (de otra empresa). Se arma en memoria con
 *  AFI / descripción / empresa / horómetro y se abre su ficha para hacer intervenciones y mantenciones. */
export const AFI_OTROS = 'OTROS';
export const extForm = ref(null);
// 2026-12-11: los EXTERNOS CREADOS quedan registrados (tabla bd_equipos_externos · sql/equipos_externos.sql) y se listan
// en Equipos para volver a elegirlos. Cada externo ve SOLO sus OT Terreno / fallas / registros (se separan por el AFI externo,
// que va en el texto "equipo": "DESCRIPCIÓN · AFI X · EMPRESA").
export const TABLA_EXTERNOS = 'bd_equipos_externos';
export const dbExternos = ref([]);
export const faltaSqlExternos = ref(false);
export const cargarExternos = async () => {
  try {
    const d = (await sb(supabaseClient.from(TABLA_EXTERNOS).select('*').order('created_at', { ascending: false }))) || [];
    const ks = new Set(d.map(x => String(x.afi || '').trim().toUpperCase()));
    dbExternos.value = [...dbExternos.value.filter(x => x._local && !ks.has(String(x.afi).toUpperCase())), ...d];   // los creados sin señal / sin SQL se mantienen
    faltaSqlExternos.value = false;
  }
  catch (err) { faltaSqlExternos.value = /bd_equipos_externos|schema cache|does not exist/i.test(errMsg(err)); }
};
const claveExt = (v) => String(v || '').trim().toUpperCase();
/** Externos creados: los de la tabla + los que ya tienen reports en la app (por si se crearon antes de la tabla). */
export const externosCreados = computed(() => {
  const m = new Map();
  dbExternos.value.forEach(x => { const k = claveExt(x.afi); if (k) m.set(k, { afi: k, descripcion: x.descripcion || '', empresa: x.empresa || '', horometro: Number(x.horometro) || null, fecha: String(x.created_at || '').slice(0, 10), creado_por: x.creado_por || '' }); });
  dbMec.value.filter(r => mismoAfi(r.afi, AFI_OTROS)).forEach(r => {
    const k = afiExternoDe(r.equipo); if (!k) return;
    const partes = String(r.equipo).split('·').map(t => t.trim());
    const o = m.get(k) || { afi: k, descripcion: partes[0] || '', empresa: partes[2] || '', horometro: null, fecha: r.fecha || '', creado_por: r.creado_por || '' };
    const h = Number(r.horometro) || 0;
    if (h && (!o._fh || String(r.fecha) >= o._fh)) { o.horometro = h; o._fh = String(r.fecha); }
    if (!o.ultimo || String(r.fecha) > o.ultimo) o.ultimo = r.fecha;
    m.set(k, o);
  });
  return [...m.values()].sort((a, b) => String(b.ultimo || b.fecha).localeCompare(String(a.ultimo || a.fecha)) || a.afi.localeCompare(b.afi));
});
/** Ficha en memoria de un externo (AFI "OTROS" en la base). */
export const fichaExterno = (x) => ({ id: 'EXT-' + x.afi, afi: AFI_OTROS, afiExterno: x.afi, tipo: x.descripcion, marca: '', modelo: '', ubicacion: x.empresa, empresaArriendo: x.empresa, disponibilidad: '', externo: true,
  horometros: { hTomado: x.horometro || null, fechaUltimoHorometro: x.horometro ? (x._fh || x.fecha || hoyISO()) : null } });
export const abrirExterno = (x) => { extForm.value = null; abrirEquipo(fichaExterno(x)); };
// OT Terreno de cada externo (para separar sus fallas de las de otros externos)
registrarLevsExterno((ext) => new Set(dbMec.value.filter(r => mismoAfi(r.afi, AFI_OTROS) && afiExternoDe(r.equipo) === claveExt(ext)).map(r => String(r.id))));
export const abrirEquipoExterno = () => { cargarExternos(); extForm.value = { afi: '', descripcion: '', empresa: '', horometro: '', existe: null }; };
/** Mientras se escribe el AFI: si ya está creado, se avisa y se ofrece ir a ese equipo. */
export const externoExistente = (afi) => externosCreados.value.find(x => x.afi === claveExt(afi)) || null;
export const guardandoExterno = ref(false);
export const confirmarEquipoExterno = async () => {
  const d = extForm.value || {};
  const afi = claveExt(d.afi), desc = String(d.descripcion || '').trim().toUpperCase(), emp = String(d.empresa || '').trim().toUpperCase();
  if (!afi) return alert('Escribe el AFI / N° interno.');
  const ya = externoExistente(afi);
  if (ya) { d.existe = ya; return; }   // no se crea de nuevo: la ventana ofrece ir al equipo ya creado
  if (!desc || !emp) return alert('Completa AFI, descripción del equipo y empresa.');
  const h = Number(String(d.horometro || '').replace(/\./g, '').replace(',', '.')) || 0;
  const x = { afi, descripcion: desc, empresa: emp, horometro: h || null, fecha: hoyISO(), creado_por: usuarioActivo.value?.usuario || '' };
  guardandoExterno.value = true;
  try {
    await sb(supabaseClient.from(TABLA_EXTERNOS).insert([{ afi, descripcion: desc, empresa: emp, horometro: h || null, creado_por: x.creado_por || null }]));
    await cargarExternos();
    if (!externoExistente(afi)) dbExternos.value = [{ ...x, _local: true, created_at: new Date().toISOString() }, ...dbExternos.value];
  } catch (err) {
    const m = errMsg(err);
    if (/duplicate|unique|23505/i.test(m)) { await cargarExternos(); const y = externoExistente(afi); if (y) { d.existe = y; return; } }
    else if (!/bd_equipos_externos|schema cache|does not exist/i.test(m)) console.warn('[Externos]', m);   // sin SQL o sin señal: se sigue igual
    dbExternos.value = [{ ...x, _local: true, created_at: new Date().toISOString() }, ...dbExternos.value.filter(z => claveExt(z.afi) !== afi)];
  } finally { guardandoExterno.value = false; }
  extForm.value = null;
  // en la base queda con AFI "OTROS" (conjunto de equipos externos); el nombre propio va en "equipo"
  abrirEquipo(fichaExterno(x));
};
export const enTaller = (e) => empresaDe(e) === EMPRESA_TALLER;

// ---------- Horómetro ----------
export const horoForm = ref({ valor: '', fecha: hoyISO() });
export const guardandoHoro = ref(false);
export const guardarHorometro = async (e) => {
  const v = Number(String(horoForm.value.valor).replace(/\./g, '').replace(',', '.'));
  if (!(v > 0)) return alert('Escribe el horómetro (solo números).');
  const actual = Number(e.horometros?.hTomado) || 0;
  if (actual && v < actual && !confirm(`El horómetro ${v.toLocaleString('es-CL')} es MENOR que el último (${actual.toLocaleString('es-CL')}). ¿Guardar igual?`)) return;
  if (actual && v - actual > 2000 && !confirm(`Subió ${(v - actual).toLocaleString('es-CL')} h desde el último. ¿Está bien escrito?`)) return;
  guardandoHoro.value = true;
  try {
    await sb(supabaseClient.rpc('frc_mec_horometro', { p_afi: String(e.afi), p_horometro: v, p_fecha: horoForm.value.fecha || hoyISO() }));
    // ahorro de datos: se actualiza el equipo en memoria (antes se bajaba todo el inventario con fotos)
    const eqMem = dbEquipos.value.find(x => mismoAfi(x.afi, e.afi));
    if (eqMem) { eqMem.horometroActual = v; eqMem.fechaHorometroManual = horoForm.value.fecha || hoyISO(); recalcularHorometros(); }
    equipoSel.value = eqMem || null;
    horoForm.value = { valor: '', fecha: hoyISO() };
    avisoApp('Horómetro actualizado ✔');
  } catch (err) {
    alert(/frc_mec_horometro|function/i.test(errMsg(err)) ? 'Falta ejecutar sql/mecanicos.sql en Supabase.' : 'No se pudo guardar: ' + errMsg(err));
  } finally { guardandoHoro.value = false; }
};

/** Último reporte de cada equipo (para la ficha). */
export const ultimosRegistros = (afi, n = 4, ext = '') => dbIntervenciones.value
  .filter(i => mismoAfi(i.afi, afi) && (!ext || afiExternoDe(i.equipo) === claveExt(ext)))   // externos: solo los de ESE equipo
  .sort((a, b) => String(normalizarFecha(b.fecha)).localeCompare(String(normalizarFecha(a.fecha))))
  .slice(0, n);

// ---------- Aviso corto en pantalla ----------
export const toastApp = ref('');
let toastT = null;
export const avisoApp = (t) => { toastApp.value = t; clearTimeout(toastT); toastT = setTimeout(() => { toastApp.value = ''; }, 3000); };

// ---------- Intervenciones ----------
export const dbMec = ref([]);
export const cargandoMec = ref(false);
export const faltaSQLMec = ref(false);
export const cargarMec = async () => {
  cargandoMec.value = true;
  try {
    const data = await sb(supabaseClient.from(TABLA_MEC).select('*').order('id', { ascending: false }).limit(500));
    dbMec.value = data;
    faltaSQLMec.value = false;
  } catch (err) {
    if (/bd_mec_intervenciones|does not exist|schema cache/i.test(errMsg(err))) faltaSQLMec.value = true;
    else console.warn('[Mecánicos]', errMsg(err));
  } finally { cargandoMec.value = false; }
};
// ---------- Contactos de supervisores de otras empresas (2026-11-20 · sql/contactos_clientes.sql) ----------
// Se guardan al enviar; al escribir el nombre en la app aparecen y autocompletan apellido, empresa y correo (editables).
export const contactos = ref([]);
let contactosCargados = false;
export const cargarContactos = async (forzar = false) => {
  if (contactosCargados && !forzar) return;
  try {
    const { data, error } = await supabaseClient.from(TABLAS.CONTACTOS_CLIENTES).select('*').order('actualizado_at', { ascending: false }).limit(1000);
    if (!error) { contactos.value = data || []; contactosCargados = true; }
  } catch (_) { /* sin la tabla o sin señal: sin sugerencias */ }
};
const sinTilde = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const sugerirContactos = (sup) => {
  const q = sinTilde(`${sup?.nombre_pila || ''} ${sup?.apellido || ''}`).trim();
  if (q.length < 2) return [];
  const partes = q.split(/\s+/);
  return contactos.value.filter(c => {
    const t = sinTilde(`${c.nombre} ${c.apellido} ${c.empresa} ${c.correo}`);
    return partes.every(p => t.includes(p));
  }).filter(c => c.id !== sup.contacto_id || sinTilde(c.correo) !== sinTilde(sup.correo)).slice(0, 5);
};
export const elegirContacto = (sup, c) => {
  Object.assign(sup, { nombre_pila: c.nombre, apellido: c.apellido || '', empresa: c.empresa || sup.empresa || '', correo: c.correo, contacto_id: c.id });
};
const guardarContacto = async (sup) => {
  try {
    const { data, error } = await supabaseClient.rpc('frc_contacto_guardar', { p_id: sup.contacto_id || null, p_nombre: sup.nombre_pila || sup.nombre, p_apellido: sup.apellido || '', p_empresa: sup.empresa || '', p_correo: sup.correo, p_quien: usuarioActivo.value?.usuario || '' });
    if (error) throw error;
    const c = { id: data, nombre: sup.nombre_pila, apellido: sup.apellido, empresa: sup.empresa, correo: sup.correo };
    contactos.value = [c, ...contactos.value.filter(x => x.id !== data && sinTilde(x.correo) !== sinTilde(sup.correo))];
  } catch (err) { console.warn('[Mecánicos] No se guardó el contacto:', errMsg(err)); }
};
// ---------- Carpetas por cuenta (2026-11-13) ----------
// Cada intervención queda en la carpeta de quien la creó Y de los compañeros agregados con su cuenta
// (mecanicos[].usuario). Todos ven el PDF aunque falte la firma; pasa a "Realizados" con la firma del supervisor.
const yo = () => String(usuarioActivo.value?.usuario || '').toLowerCase();
export const participa = (r, u = yo()) => Boolean(u) && (String(r.creado_por || '').toLowerCase() === u || (r.mecanicos || []).some(m => String(m.usuario || '').toLowerCase() === u));
export const misRegistros = computed(() => dbMec.value.filter(r => participa(r)));
export const esRealizado = (r) => r.estado === 'EN_HISTORIAL' || r.estado === 'LEVANTAMIENTO';   // el levantamiento no lleva firmas
export const misSinFirma = computed(() => misRegistros.value.filter(r => !esRealizado(r)));
export const misRealizados = computed(() => misRegistros.value.filter(esRealizado));
export const carpetaApp = ref('SIN_FIRMA');   // 'SIN_FIRMA' | 'REALIZADOS'
/** Cuentas para agregar como compañero: primero los mecánicos. */
export const cuentasUsuarios = computed(() => dbUsuarios.value
  .map(u => ({ usuario: u.usuario, nombre: u.nombre || u.usuario, mec: ['subadmin', 'admin'].includes(permisosDe(u).mecanicos) }))
  .sort((a, b) => (b.mec - a.mec) || a.nombre.localeCompare(b.nombre)));
export const nombreDeCuenta = (usuario) => (cuentasUsuarios.value.find(c => c.usuario === usuario) || {}).nombre || '';
/** Panel: carpetas por cuenta (todas las que aparecen en algún documento). */
export const carpetasPanel = computed(() => {
  const m = new Map();
  dbMec.value.forEach(r => {
    const cuentas = new Set([String(r.creado_por || '').toLowerCase(), ...(r.mecanicos || []).map(x => String(x.usuario || '').toLowerCase())].filter(Boolean));
    cuentas.forEach(u => {
      const c = m.get(u) || m.set(u, { usuario: u, nombre: nombreDeCuenta(u) || u, sinFirma: 0, realizados: 0 }).get(u);
      if (esRealizado(r)) c.realizados++; else c.sinFirma++;
    });
  });
  return [...m.values()].sort((a, b) => b.sinFirma - a.sinFirma || a.nombre.localeCompare(b.nombre));
});
export const carpetaPanel = ref('');   // usuario elegido en el panel ('' = todas)
export const ESTADOS_MEC = {
  LEVANTAMIENTO: { t: 'OT Terreno creada', c: 'bg-amber-100 text-amber-800 border-amber-300', i: 'fa-list-ol' },
  PENDIENTE_FIRMA: { t: 'Falta firma supervisor', c: 'bg-amber-100 text-amber-800 border-amber-300', i: 'fa-hourglass-half' },
  FIRMADA: { t: 'Firmada (pasando al Historial)', c: 'bg-sky-100 text-sky-800 border-sky-300', i: 'fa-signature' },
  EN_HISTORIAL: { t: 'En el Historial', c: 'bg-emerald-100 text-emerald-800 border-emerald-300', i: 'fa-circle-check' },
  RECHAZADA: { t: 'Rechazada · corregir', c: 'bg-rose-100 text-rose-800 border-rose-300', i: 'fa-rotate-left' }
};

// ---------- Formulario (app) ----------
const BORRADOR = () => 'frc_mec_borrador_' + String(usuarioActivo.value?.usuario || '').toLowerCase();
/** 2026-11-27: un borrador por actividad (equipo + tipo + falla, o registro que se corrige), con firmas y el paso en que iba. */
const BORRADOR_KEY = (afi, tipo, fallaId = null, id = null) => `${BORRADOR()}__${limpiarAfi(afi)}__${tipo}${fallaId ? '__f' + fallaId : ''}${id ? '__id' + id : ''}`;
const claveDe = (f) => BORRADOR_KEY(f.afi_externo ? f.afi + '-' + f.afi_externo : f.afi, f.tipo, f.id ? null : f.revision ? 'rev' + f.revision.id : f.modoFijo ? f.falla_id : null, f.id);
const leerBorrador = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (x) { return null; } };
export const borrarBorrador = (f) => { try { if (f) localStorage.removeItem(claveDe(f)); localStorage.removeItem(BORRADOR()); } catch (e) { /* */ } refrescarBorradores(); };
/** Lista de actividades sin terminar guardadas en este celular (menú de inicio). */
export const borradores = ref([]);
export const refrescarBorradores = () => {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(BORRADOR() + '__')) continue;
      const b = leerBorrador(k); if (b && b.afi) out.push({ k, b });
    }
  } catch (e) { /* */ }
  borradores.value = out.sort((a, b) => String(b.b._guardado || '').localeCompare(String(a.b._guardado || '')));
};
export const nombreTipoBorrador = (b) => (b.tipo === 'MANTENCION' ? 'Pauta de mantención' : b.tipo === 'INSPECCION' ? (esRevision(b) ? 'Revisión (check list)' : 'Inspección (solo visual)') : b.modo === 'INSPECCION' ? 'OT Terreno' : b.modo === 'REPARACION' ? 'Reparación' : b.tipo === 'ELECTRICA' ? 'Intervención eléctrica' : 'Intervención mecánica') + (b.id ? ' (corrección N° ' + b.id + ')' : '');
export const continuarBorrador = (x) => {
  const e = dbEquipos.value.find(q => mismoAfi(q.afi, x.b.afi));
  if (e) equipoSel.value = e;
  formInt.value = x.b; pasoInt.value = x.b._paso || 1; asegurarFallas();
  if (x.b.tipo !== 'INSPECCION') cargarOTsAbiertas(x.b.afi);
};
// ---------- OT ABIERTAS DEL EQUIPO (2026-12-07) ----------
// Al registrar una mantención / intervención en la app se muestran las OT abiertas del AFI; las marcadas
// (f.ots_cerrar = [{ id, folio }]) se cierran al enviar y su N° queda en el Historial. sql/ot_abiertas_app.sql
export const otsAbiertasInt = ref([]);
export const cargarOTsAbiertas = async (afi) => {
  otsAbiertasInt.value = [];
  if (!afi || String(afi).toUpperCase() === 'OTROS') return;
  try {
    const d = await sb(supabaseClient.rpc('frc_ot_abiertas_afi', { p_afi: limpiarAfi(afi) }));
    otsAbiertasInt.value = Array.isArray(d) ? d : [];
  } catch (err) { console.warn('[Mecánicos] OT abiertas:', errMsg(err)); }   // sin señal o sin el SQL: no se muestran
};
export const otMarcada = (f, o) => (f.ots_cerrar || []).some(x => String(x.id) === String(o.id));
export const alternarOT = (f, o) => {
  const l = f.ots_cerrar || [];
  f.ots_cerrar = otMarcada(f, o) ? l.filter(x => String(x.id) !== String(o.id)) : [...l, { id: o.id, folio: o.folio }];
};
export const descartarBorrador = (x) => { if (!confirm(`¿Descartar lo que llevabas de ${nombreTipoBorrador(x.b)} · AFI ${x.b.afi}? Se borra de este celular.`)) return; try { localStorage.removeItem(x.k); } catch (e) { /* */ } refrescarBorradores(); };
const horaAhora = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export { horaAhora };
/** Ítem del levantamiento de fallas (2026-11-18): falla + repuesto (código, serie motor) + hasta 2 fotos. */
export const itemFallaVacio = () => ({ descripcion: '', sistema: '', necesita_repuesto: false, repuesto: '', cantidad: '', codigo_repuesto: '', serie_motor: '', fotos: [] });
/** PAUTA DE MANTENCIÓN (2026-11-26): pauta vacía del tipo de equipo, con los filtros del modelo (módulo Filtros) ya cargados. */
const pautaNueva = (e) => {
  const p = pautaDeEquipo(e); if (!p) return null;
  let fil = [];
  try { fil = requeridosPorModelo(e.marca, e.modelo).map(g => { const o = g.mejor || g.filas[0] || {}; return { filtro: g.tipo, marca: o.marca || '', ref: o.codigo || '', cant: '' }; }); } catch (_) { fil = []; }   // la cantidad la pone el mecánico
  return pautaVacia(p, e, fil);
};
export { hallazgoVacio };
export const tienePauta = (e) => Boolean(pautaDeEquipo(e));
/** Empresa que no estaba en la lista → se registra como EMPRESA en el módulo Áreas (si falla, no corta el envío). */
const registrarEmpresaNueva = async (nombre) => {
  const n = String(nombre || '').trim().toUpperCase();
  if (!n || listaEmpresas.value.includes(n)) return;
  try { const { crearNodo } = await import('../areas/areas.service.js'); await crearNodo('EMPRESA', n); }
  catch (err) { console.warn('[Pauta] No se pudo registrar la empresa:', errMsg(err)); }
};
export const nuevaIntervencion = (tipo, e) => ({
  id: null, tipo, afi: String(e.afi), afi_externo: e.externo ? e.afiExterno : '', equipo: e.externo ? `${e.tipo} · AFI ${e.afiExterno} · ${e.empresaArriendo}` : [e.tipo, e.marca, e.modelo].filter(Boolean).join(' '),
  fecha: hoyISO(), horometro: e.horometros?.hTomado ? String(e.horometros.hTomado) : '', turno: new Date().getHours() >= 20 || new Date().getHours() < 8 ? 'NOCHE' : 'DÍA',
  lugar: enTaller(e) ? 'TALLER FRC' : (e.ubicacion || empresaDe(e) || ''), hora_falla: '', hora_inicio: horaAhora(), hora_termino: '',
  uso_art: false, bloqueo: false,
  // 2026-11-27: con firma en el momento NO se pone la cuenta (ej. "TERRENO"): escriben los nombres de quienes hicieron la actividad
  mecanicos: [FIRMA_EN_EL_MOMENTO ? { nombre: '', usuario: '', firma: '' } : { nombre: usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || '', usuario: usuarioActivo.value?.usuario || '', firma: '' }],
  causa_intervencion: '', descripcion: '', interferencia: '', causa_falla: '',
  // 2026-11-18: modo INSPECCION (observación + fallas enumeradas) | REPARACION (una falla abierta) · cada envío = un report
  modo: '', fallas: [itemFallaVacio()], falla_id: null, falla_texto: '', levantamiento_id: null,
  art_fotos: [], bloqueo_foto: '', modoFijo: false, fecha_termino: hoyISO(), terminado: false, fecha_falla: hoyISO(),   // ART (2 hojas) y bloqueo (1 hoja) en fotos: el papel se llena físico
  lubricantes: [], usuario_arriendo: enTaller(e) ? '' : (empresaDe(e) || ''), operador: '', vale_consumo: '',
  registro_bloqueo: null,
  ...(tipo === 'MANTENCION' ? { modo: null, pauta: pautaNueva(e), hora_termino: '' } : {}),
  ...(tipo === 'INSPECCION' ? { modo: null, descripcion_insp: '', hallazgos_si: null, hallazgos: [], hora_termino: '' } : {}),   // 2026-11-27: inspección solo visual
  supervisor: { modo: modoFirmaInicial(), nombre: '', nombre_pila: '', apellido: '', empresa: '', correo: '', contacto_id: null, tipo: 'FRC', firma: '' }
});
export const formInt = ref(null);       // intervención en edición (app)
export const pasoInt = ref(1);
/** Falla (o su OT Terreno) que habla de mantención → se atiende con la pauta. */
const RX_MANT = /MANT[EÉ]N(CI[OÓ]N|IMIENTO)|\bMANTENC|PREVENTIV|PAUTA/i;
export const esFallaMantencion = (h) => {
  if (!h) return false;
  const lev = h.intervencion_id ? dbMec.value.find(x => String(x.id) === String(h.intervencion_id)) : null;
  return RX_MANT.test([h.descripcion, h.sistema, textoFalla(h), lev && lev.descripcion, lev && lev.causa_intervencion].filter(Boolean).join(' '));
};
export const abrirIntervencion = (tipo, e, falla = null) => {
  // TALLER: intervenciones solo en equipos que están en una nave · CHOFER: nunca (2026-11-17)
  if (esChofer.value) { alert('El perfil Chofer no hace intervenciones: registra el check list / report del camión.'); return; }
  if (tipo !== 'INSPECCION' && !esChofer.value) cargarOTsAbiertas(e.afi);
  if (esTaller.value && !e.externo && !naveDeAfi(e.afi)) { alert(`El AFI ${e.afi} no está en una nave. En taller primero se ingresa el equipo a una nave.`); return; }
  if (tipo === 'MANTENCION' && !pautaDeEquipo(e)) { alert(`Todavía no hay una pauta de mantención para "${e.tipo || 'este tipo de equipo'}".`); return; }
  let b = leerBorrador(BORRADOR_KEY(e.externo ? e.afi + '-' + e.afiExterno : e.afi, tipo, falla ? falla.id : null));   // externos: un borrador por equipo
  if (!b) { const v = leerBorrador(BORRADOR()); if (v && v.afi === String(e.afi) && v.tipo === tipo && !v.id) b = v; }   // borrador del formato anterior
  if (b && confirm('Tienes lo que dejaste a medias de esta actividad (con sus firmas). ¿Seguir desde ahí?\n\n"Cancelar" = empezar de nuevo.')) { formInt.value = b; pasoInt.value = b._paso || 1; asegurarFallas(); return; }
  formInt.value = nuevaIntervencion(tipo, e);
  if (falla) { elegirFalla(formInt.value, falla); formInt.value.modoFijo = true; if (tipo === 'MANTENCION') formInt.value.terminado = true; }   // la pauta cierra la falla de la OT
  pasoInt.value = 1;
  asegurarFallas();
};
// ---------- REVISIÓN (CHECK LIST) enviada por Operaciones (2026-12-30) ----------
// Solo se verifica: ticket por punto + una firma = UN report. No abre fallas (eso es la OT Terreno, que sigue igual).
export { esRevision, nombreInspeccion };
/** Ids de bd_predictivo ya enviados desde este celular (también los guardados sin señal): dejan de salir como pendientes. */
export const revisionesEnviadas = ref([]);
const marcarRevisionEnviada = (id) => { const k = String(id); if (!revisionesEnviadas.value.includes(k)) revisionesEnviadas.value = [...revisionesEnviadas.value, k]; };
export const abrirRevision = (p, e) => {
  if (esChofer.value) return alert('El perfil Chofer no hace revisiones.');
  const b = leerBorrador(BORRADOR_KEY(e.afi, 'INSPECCION', 'rev' + p.id));
  if (b && confirm('Tienes esta revisión a medias. ¿Seguir desde ahí?\n\n"Cancelar" = empezar de nuevo.')) { formInt.value = b; pasoInt.value = b._paso || 1; return; }
  formInt.value = { ...nuevaIntervencion('INSPECCION', e), hallazgos_si: false,
    revision: { id: p.id, nota: p.nota || '', creado_por: p.creado_por || '' },
    checks: (p.puntos || []).map((x, i) => ({ n: i + 1, texto: x.texto || '', detalle: x.detalle || '', ok: false, obs: '', nota: false })) };
  pasoInt.value = 1;
};
/** Deja la revisión como REALIZADA en bd_predictivo (el report ya está guardado: si falla, solo se avisa). */
const cerrarRevision = async (f, reg, avisar) => {
  marcarRevisionEnviada(f.revision.id);
  try {
    await sb(supabaseClient.from('bd_predictivo').update({ estado: 'REALIZADA', realizado_at: new Date().toISOString(), realizado_por: (reg.mecanicos || [])[0]?.nombre || '', hallazgos: 0,
      resultados: (f.checks || []).map(c => ({ n: c.n, texto: c.texto, estado: c.ok ? 'REVISADO' : 'NO REVISADO', obs: c.obs || '', report: reg.id })) }).eq('id', f.revision.id));
  } catch (err) { avisar('El report se envió, pero la revisión sigue como pendiente en el equipo: ' + errMsg(err)); }
};
/** Paso "Trabajo": elige INSPECCIÓN o REPARACIÓN. */
export const elegirModo = (f, modo) => {
  f.modo = modo;
  if (modo === 'INSPECCION') {
    if (f.tipo === 'ELECTRICA') { f.causa_intervencion = 'INSPECCIÓN'; } else { f.causa_falla = 'INSPECCION'; }
    if (!(f.fallas || []).length) f.fallas = [itemFallaVacio()];
  } else if (f.tipo === 'ELECTRICA' ? f.causa_intervencion === 'INSPECCIÓN' : f.causa_falla === 'INSPECCION') {
    if (f.tipo === 'ELECTRICA') f.causa_intervencion = ''; else f.causa_falla = '';
  }
};
/** Reparación de una falla abierta: deja el título con el texto de la falla (se puede cambiar). */
export const elegirFalla = (f, h) => {
  elegirModo(f, 'REPARACION');
  f.falla_id = h ? h.id : null;
  f.falla_texto = h ? textoFalla(h) : '';
  // enlace con el levantamiento de fallas que la creó (y su hora de falla)
  f.levantamiento_id = h && h.intervencion_id ? h.intervencion_id : null;
  const lev = f.levantamiento_id ? dbMec.value.find(x => String(x.id) === String(f.levantamiento_id)) : null;
  f.hora_falla = lev ? (lev.hora_falla || '') : (h ? '' : f.hora_falla);
  f.fecha_falla = lev ? (lev.fecha_falla || lev.fecha || '') : (h ? '' : f.fecha_falla);
  f.ot_fallas_folio = lev ? (lev.folio_falla || null) : null;
  const titulo = h ? String(h.descripcion || '').trim() : '';
  if (f.tipo === 'ELECTRICA') f.causa_falla = titulo; else f.causa_intervencion = titulo;
};
/** Minutos entre inicio y término (acepta días distintos). null si falta algo o queda negativo. */
export const duracionMin = (f) => {
  const fi = normalizarFecha(f.fecha), ft = normalizarFecha(f.fecha_termino || f.fecha);
  if (!fi || !ft || !/^\d{1,2}:\d{2}/.test(f.hora_inicio || '') || !/^\d{1,2}:\d{2}/.test(f.hora_termino || '')) return null;
  const t = (d, h) => { const [y, m, dd] = d.split('-').map(Number); const [hh, mm] = h.split(':').map(Number); return Date.UTC(y, m - 1, dd, hh, mm) / 60000; };
  const n = t(ft, f.hora_termino) - t(fi, f.hora_inicio);
  return n >= 0 ? n : null;
};
export const textoDuracion = (min) => (min == null ? '—' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + (min % 60) + ' min' : ''}`);
/** Menú del equipo → "Levantamiento de fallas" (2026-11-18). */
export const abrirLevantamiento = (e) => {
  abrirIntervencion('MECANICA', e);
  const f = formInt.value;
  if (!f) return;
  if (f.modo == null || (f.modo && f.modo !== 'INSPECCION')) return;   // borrador antiguo o de otra cosa
  elegirModo(f, 'INSPECCION'); f.modoFijo = true;
};
/** ART (hoja 0 y 1) y BLOQUEO: foto del papel físico → se achica y se sube. */
export const subiendoFoto = ref('');
export const subirFotoDoc = async (f, cual, i, file) => {
  if (!file) return;
  subiendoFoto.value = cual + i;
  try {
    const { comprimirImagen } = await import('../inventario/fotos-equipo.js');
    const blob = await comprimirImagen(file, 1600, 0.82);
    const nombre = `intervenciones_app/fotos/${limpiarAfi(f.afi).replace(/[^\w-]/g, '')}_${cual}_${Date.now()}_${i + 1}.jpg`;
    const url = await subirArchivoStorage(nombre, new File([blob], nombre.split('/').pop(), { type: 'image/jpeg' }));
    if (cual === 'ART') { const a = [...(f.art_fotos || [])]; a[i] = url; f.art_fotos = a; }
    else if (typeof cual === 'string' && cual.startsWith('HALL')) { const h = (f.hallazgos || [])[Number(cual.slice(4))]; if (h) h.foto = url; }
    else if (typeof cual === 'string' && cual.startsWith('FALLA')) { const it = f.fallas[Number(cual.slice(5))]; if (it) { const a = [...(it.fotos || [])]; a[i] = url; it.fotos = a; } }
    else f.bloqueo_foto = url;
  } catch (err) { alert('No se pudo subir la foto: ' + errMsg(err)); }
  finally { subiendoFoto.value = ''; }
};
export const editarRegistro = (r) => {
  const bk = leerBorrador(BORRADOR_KEY(r.afi, r.tipo, null, r.id));   // 2026-11-27: cambios que dejó a medias al corregir
  if (bk && confirm('Tienes cambios sin enviar de este registro (con sus firmas). ¿Seguir desde ahí?\n\n"Cancelar" = partir del registro guardado.')) { formInt.value = bk; pasoInt.value = bk._paso || 1; return; }
  formInt.value = { ...JSON.parse(JSON.stringify(r)), horometro: r.horometro ? String(r.horometro) : '', supervisor: r.supervisor && !r.supervisor.firma ? { modo: modoFirmaInicial(), nombre: '', nombre_pila: r.supervisor.nombre_pila ?? r.supervisor.nombre ?? '', apellido: '', empresa: '', correo: '', contacto_id: null, tipo: 'FRC', ...r.supervisor, ...(FIRMA_EN_EL_MOMENTO ? { modo: 'AHORA', nombre: r.supervisor.nombre || '' } : {}), firma: '' } : { modo: modoFirmaInicial(), nombre: '', nombre_pila: '', apellido: '', empresa: '', correo: '', contacto_id: null, tipo: 'FRC', firma: '' } };
  if (formInt.value.modo) {   // formato 2026-11-18
    if (!formInt.value.fecha_termino) formInt.value.fecha_termino = formInt.value.fecha;
    if (!(formInt.value.fallas || []).length) formInt.value.fallas = [itemFallaVacio()];
  }
  if (formInt.value.tipo === 'INSPECCION') {   // 2026-11-27: vuelve a armar el formulario de la inspección
    const pa = formInt.value.pauta || {};
    if (pa.revision) { formInt.value.revision = pa.revision; formInt.value.checks = (pa.checks || []).map(c => ({ ...c, nota: Boolean(c.obs) })); }   // 2026-12-30: check list
    formInt.value.descripcion_insp = pa.descripcion || '';
    formInt.value.hallazgos = (formInt.value.fallas || []).map(h => ({ descripcion: h.descripcion || '', categoria: h.categoria || '', foto: h.foto || '' }));
    formInt.value.hallazgos_si = pa.hallazgos_si ?? formInt.value.hallazgos.length > 0;
  }
  pasoInt.value = 1;
};
export const guardarBorrador = () => {   // 2026-11-27: también al corregir un registro; guarda firmas y el paso en que iba
  const f = formInt.value; if (!f || !f.afi) return;
  const k = claveDe(f), txt = JSON.stringify({ ...f, _paso: pasoInt.value, _guardado: new Date().toISOString() });
  try { localStorage.setItem(k, txt); }
  catch (e) {   // celular lleno: se borran los borradores más antiguos y se reintenta
    try { refrescarBorradores(); borradores.value.filter(x => x.k !== k).slice(-3).forEach(x => localStorage.removeItem(x.k)); localStorage.setItem(k, txt); } catch (_) { /* sin espacio */ }
  }
};
export const cerrarIntervencion = () => { guardarBorrador(); formInt.value = null; refrescarBorradores(); };
export const activarBloqueo = (f) => {
  if (!f.registro_bloqueo) {
    const b = bloqueoVacio();
    const eq = dbEquipos.value.find(x => mismoAfi(x.afi, f.afi)) || {};
    b.solicitante = f.mecanicos[0]?.nombre || ''; b.encargado = f.mecanicos[0]?.nombre || '';
    b.area = f.lugar; b.fecha = f.fecha; b.hora_inicio = f.hora_inicio; b.equipo = `AFI ${f.afi} · ${f.equipo}`;
    b.actividad = f.causa_intervencion;
    b.tipo_equipo = TIPOS_EQUIPO_BLOQUEO.find(t => up(eq.tipo).includes(up(t).split(' ')[0])) || 'Otro';
    if (b.tipo_equipo === 'Otro') b.otro = eq.tipo || '';
    b.personal[0].nombre = f.mecanicos[0]?.nombre || '';
    b.personal[0].h_inicio = f.hora_inicio;
    b.verificacion.nombre = f.mecanicos[0]?.nombre || '';
    f.registro_bloqueo = b;
  }
};

/** FIRMAS (2026-11-27): true = el supervisor y TODOS los mecánicos firman en el momento, en el celular.
 *  Para volver al sistema anterior (supervisor firma después en "Por firmar" o por correo el cliente), poner false. */
export const FIRMA_EN_EL_MOMENTO = true;
export const modoFirmaInicial = () => (FIRMA_EN_EL_MOMENTO ? 'AHORA' : 'DESPUES');
/** Qué falta para poder enviar (lista de textos). */
export const faltantes = (f) => {
  const x = faltantesBase(f);
  if (FIRMA_EN_EL_MOMENTO && f.modo !== 'INSPECCION') {   // el levantamiento (OT Terreno) se crea sin firmas
    (f.mecanicos || []).forEach((m, i) => { if (i > 0 && String(m.nombre || '').trim() && !m.firma) x.push(`Firma de ${String(m.nombre).trim()}`); });
    if (f.supervisor && f.supervisor.modo !== 'AHORA') x.push('Firma del supervisor (firma en el momento)');
  }
  return x;
};
const faltantesBase = (f) => {
  const x = [];
  if (!f.fecha) x.push('Fecha');
  if (f.tipo === 'INSPECCION') {   // INSPECCIÓN (solo visual) 2026-11-27: sin ART ni bloqueo
    if (esRevision(f)) {   // 2026-12-30: check list → ticket en cada punto (o por qué no se revisó)
      const sin = (f.checks || []).filter(c => !c.ok && !String(c.obs || '').trim()).map(c => c.n);
      if (sin.length) x.push(`Punto(s) ${sin.join(', ')}: marcar el ticket o escribir por qué no se revisó`);
      if (duracionMin(f) > 720) x.push('Corregir la fecha y la hora de inicio (quedó con más de 12 horas)');
    } else if (!String(f.descripcion_insp || '').trim()) x.push('Descripción de la inspección');
    if (f.hallazgos_si == null) x.push('¿Encontraste algo por realizar? (Sí / No)');
    if (f.hallazgos_si && !(f.hallazgos || []).some(h => String(h.descripcion || '').trim())) x.push('Al menos un punto por realizar');
    if (!f.hora_inicio) x.push('Hora inicio');
    if (!f.hora_termino) x.push('Hora término'); else if (duracionMin(f) == null) x.push('El término no puede ser antes del inicio');
    if (!f.mecanicos.some(m => String(m.nombre).trim())) x.push('Nombre del mecánico');
    if (!f.mecanicos[0]?.firma) x.push('Firma del mecánico responsable');
    if (f.supervisor?.modo === 'AHORA' && (!String(f.supervisor.nombre || '').trim() || !f.supervisor.firma)) x.push('Nombre y firma del supervisor'); if (f.supervisor?.modo !== 'AHORA' && f.supervisor?.tipo === 'CLIENTE') { if (!String(f.supervisor.nombre_pila || '').trim()) x.push('Nombre del supervisor (cliente)'); if (!String(f.supervisor.apellido || '').trim()) x.push('Apellido del supervisor (cliente)'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.supervisor.correo || '').trim())) x.push('Correo de empresa del supervisor (cliente)'); }
    return x;
  }
  if (f.tipo === 'MANTENCION') {   // PAUTA DE MANTENCIÓN (2026-11-26)
    const pa = f.pauta || {};
    if (!f.hora_inicio) x.push('Hora inicio');
    if (!f.hora_termino) x.push('Hora término');
    if (!pa.tipo_mant) x.push('Tipo de mantención');
    const sin = (pa.items || []).filter(i => !i.e).length;
    if (sin) x.push(`${sin} ítem(s) de la pauta sin marcar`);
    if (f.uso_art && (f.art_fotos || []).filter(Boolean).length < 2) x.push('Fotos de las 2 hojas del ART');
    if (f.bloqueo && !f.bloqueo_foto) x.push('Foto del registro de bloqueo');
    if ((pa.lubricantes || []).some(l => (l.key || String(l.tipo || '').trim()) && !(Number(String(l.litros).replace(',', '.')) > 0))) x.push('Litros de cada lubricante');
    if (!f.mecanicos.some(m => String(m.nombre).trim())) x.push('Nombre del mecánico');
    if (!f.mecanicos[0]?.firma) x.push('Firma del mecánico responsable');
    if (f.supervisor?.modo === 'AHORA' && (!String(f.supervisor.nombre || '').trim() || !f.supervisor.firma)) x.push('Nombre y firma del supervisor'); if (f.supervisor?.modo !== 'AHORA' && f.supervisor?.tipo === 'CLIENTE') { if (!String(f.supervisor.nombre_pila || '').trim()) x.push('Nombre del supervisor (cliente)'); if (!String(f.supervisor.apellido || '').trim()) x.push('Apellido del supervisor (cliente)'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.supervisor.correo || '').trim())) x.push('Correo de empresa del supervisor (cliente)'); }
    return x;
  }
  if (f.modo === 'INSPECCION') {   // 2026-11-18: el levantamiento solo lleva datos, observación y fallas (se crea en el paso 2)
    if (!String(f.descripcion || '').trim()) x.push('Observación del equipo');
    if (!(f.fallas || []).some(i => String(i.descripcion || '').trim())) x.push('Al menos una falla');
    (f.fallas || []).forEach((i, k) => { if (String(i.descripcion || '').trim() && i.necesita_repuesto && !String(i.repuesto || '').trim()) x.push(`Falla ${k + 1}: qué repuesto`); });
    return x;
  }
  if (!f.hora_inicio) x.push('Hora inicio');
  if (!f.hora_termino) x.push('Hora término');
  if (f.modo != null) {   // formato nuevo (2026-11-18) · registros antiguos (modo null) siguen como antes
    if (!f.modo) x.push('Elegir: OT Terreno o Reparación');
    if (f.hora_inicio && f.hora_termino && duracionMin(f) == null) x.push('El término no puede ser antes del inicio');
    if (f.modo === 'INSPECCION') {
      if (!String(f.descripcion || '').trim()) x.push('Observación del equipo');
      (f.fallas || []).forEach((i, k) => { if (String(i.descripcion || '').trim() && i.necesita_repuesto && !String(i.repuesto || '').trim()) x.push(`Falla ${k + 1}: qué repuesto`); });
      if ((f.lubricantes || []).some(l => l.key && !(Number(String(l.cantidad).replace(',', '.')) > 0))) x.push('Litros de cada lubricante');
      if (!f.mecanicos.some(m => String(m.nombre).trim())) x.push('Nombre del mecánico');
      if (!f.mecanicos[0]?.firma) x.push('Firma del mecánico responsable');
      if (f.supervisor?.modo === 'AHORA' && (!String(f.supervisor.nombre || '').trim() || !f.supervisor.firma)) x.push('Nombre y firma del supervisor'); if (f.supervisor?.modo !== 'AHORA' && f.supervisor?.tipo === 'CLIENTE') { if (!String(f.supervisor.nombre_pila || '').trim()) x.push('Nombre del supervisor (cliente)'); if (!String(f.supervisor.apellido || '').trim()) x.push('Apellido del supervisor (cliente)'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.supervisor.correo || '').trim())) x.push('Correo de empresa del supervisor (cliente)'); }
      if (!f.terminado) x.push('Marcar ✓ terminado');
      return x;
    }
    // 2026-12-15: la REPARACIÓN se puede enviar sin ✓ terminado = AVANCE del día (la falla sigue abierta, EN PROCESO)
    if (f.uso_art && (f.art_fotos || []).filter(Boolean).length < 2) x.push('Fotos de las 2 hojas del ART');
    if (f.bloqueo && !f.bloqueo_foto) x.push('Foto del registro de bloqueo');
  }
  if (f.tipo === 'MECANICA' && !f.causa_falla) x.push('Causa de la intervención');
  if (!String(f.causa_intervencion || '').trim()) x.push(f.tipo === 'MECANICA' ? 'Causa detallada (título)' : 'Causa de la intervención');
  if ((f.lubricantes || []).some(l => l.key && !(Number(String(l.cantidad).replace(',', '.')) > 0))) x.push('Litros de cada lubricante');
  if (!String(f.descripcion || '').trim()) x.push('Descripción de lo realizado');
  if (!f.mecanicos.some(m => String(m.nombre).trim())) x.push('Nombre del mecánico');
  if (!f.mecanicos[0]?.firma) x.push('Firma del mecánico responsable');
  if (f.modo == null && f.bloqueo && !f.registro_bloqueo) x.push('Registro de bloqueo');
  if (f.supervisor?.modo === 'AHORA' && (!String(f.supervisor.nombre || '').trim() || !f.supervisor.firma)) x.push('Nombre y firma del supervisor'); if (f.supervisor?.modo !== 'AHORA' && f.supervisor?.tipo === 'CLIENTE') { if (!String(f.supervisor.nombre_pila || '').trim()) x.push('Nombre del supervisor (cliente)'); if (!String(f.supervisor.apellido || '').trim()) x.push('Apellido del supervisor (cliente)'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.supervisor.correo || '').trim())) x.push('Correo de empresa del supervisor (cliente)'); }
  return x;
};

const filaDB = (f) => ({
  tipo: f.tipo, afi: limpiarAfi(f.afi), equipo: f.equipo || null, fecha: normalizarFecha(f.fecha) || hoyISO(),
  horometro: Number(String(f.horometro).replace(/\./g, '').replace(',', '.')) || null,
  turno: f.turno || null, lugar: String(f.lugar || '').trim() || null,
  hora_falla: f.hora_falla || null, hora_inicio: f.hora_inicio || null, hora_termino: f.hora_termino || null,
  uso_art: Boolean(f.uso_art), bloqueo: Boolean(f.bloqueo),
  mecanicos: (f.mecanicos || []).filter(m => String(m.nombre || '').trim()),
  causa_intervencion: String(f.causa_intervencion || '').trim() || null, descripcion: String(f.descripcion || '').trim() || null,
  interferencia: String(f.interferencia || '').trim() || null, causa_falla: String(f.causa_falla || '').trim() || null,   // MECÁNICA: causa de la lista · ELÉCTRICA: razón de la falla
  lubricantes: (f.lubricantes || []).filter(l => l.key || String(l.tipo || '').trim()),
  usuario_arriendo: String(f.usuario_arriendo || '').trim() || null, operador: String(f.operador || '').trim() || null,
  vale_consumo: String(f.vale_consumo || '').trim() || null,
  ...(String(f.contrato || '').trim() ? { contrato: String(f.contrato).trim() } : {}),   // 2026-12-15: contrato elegido (sql/contratos_grupos.sql)
  registro_bloqueo: f.bloqueo && f.modo == null && f.tipo !== 'MANTENCION' ? f.registro_bloqueo : null,   // 2026-11-18: formato nuevo = foto del papel
  ...(f.tipo === 'MANTENCION' && f.pauta ? {   // PAUTA DE MANTENCIÓN (2026-11-26, sql/pauta_mantencion.sql)
    pauta: f.pauta,
    causa_intervencion: `${String(f.pauta.titulo || 'PAUTA DE MANTENCION').replace(/^PAUTA\s+(MANTENCION\s+)?/i, 'PAUTA ')}${f.pauta.frecuencia ? ' ' + f.pauta.frecuencia + ' HRS' : ''}`,
    causa_falla: 'MANTENCION', descripcion: resumenPauta(f),
    lubricantes: (f.pauta.lubricantes || []).filter(l => l.key || String(l.tipo || '').trim()).map(l => ({ key: l.key || '', tipo: l.tipo || '', cantidad: l.litros || '' })),
    art_fotos: f.uso_art ? (f.art_fotos || []).filter(Boolean) : [], bloqueo_foto: f.bloqueo ? (f.bloqueo_foto || null) : null
  } : {}),
  ...(f.tipo === 'INSPECCION' ? {   // INSPECCIÓN (solo visual) 2026-11-27: puntos por realizar → columna fallas · descripción → pauta.descripcion
    causa_intervencion: esRevision(f) ? 'REVISIÓN (CHECK LIST)' : 'INSPECCIÓN VISUAL', causa_falla: 'INSPECCION', descripcion: resumenInspeccion(f),
    pauta: { tipo: 'INSPECCION', descripcion: String(f.descripcion_insp || '').trim(), hallazgos_si: Boolean(f.hallazgos_si),
      ...(esRevision(f) ? { revision: f.revision, checks: (f.checks || []).map(c => ({ n: c.n, texto: c.texto, detalle: c.detalle || '', ok: Boolean(c.ok), obs: String(c.obs || '').trim() })) } : {}) },
    fallas: f.hallazgos_si ? (f.hallazgos || []).filter(h => String(h.descripcion || '').trim()).map((h, k) => ({ n: k + 1, descripcion: String(h.descripcion).trim(), categoria: h.categoria || '', foto: h.foto || '' })) : [],
    duracion_min: duracionMin(f), uso_art: false, bloqueo: false, art_fotos: [], bloqueo_foto: null, lubricantes: [], registro_bloqueo: null
  } : {}),
  ...(f.modo ? {   // 2026-11-18 (sql/intervencion_fallas.sql)
    modo: f.modo, fecha_termino: normalizarFecha(f.fecha_termino) || null, terminado: Boolean(f.terminado), duracion_min: duracionMin(f),
    fallas: f.modo === 'INSPECCION' ? (f.fallas || []).filter(i => String(i.descripcion || '').trim()).map((i, k) => ({
      n: k + 1, id: i.id || null, descripcion: String(i.descripcion).trim(), sistema: i.sistema || '',
      necesita_repuesto: Boolean(i.necesita_repuesto), repuesto: i.necesita_repuesto ? String(i.repuesto || '').trim() : '', cantidad: i.necesita_repuesto ? String(i.cantidad || '').trim() : '',
      codigo_repuesto: i.necesita_repuesto ? String(i.codigo_repuesto || '').trim() : '', serie_motor: String(i.serie_motor || '').trim(), fotos: (i.fotos || []).filter(Boolean)
    })) : [],
    falla_id: f.modo === 'REPARACION' ? (f.falla_id || null) : null, falla_texto: f.modo === 'REPARACION' ? (f.falla_texto || null) : null,
    levantamiento_id: f.modo === 'REPARACION' ? (f.levantamiento_id || null) : null,
    ot_fallas_folio: f.modo === 'REPARACION' ? (f.ot_fallas_folio || null) : null,
    fecha_falla: normalizarFecha(f.fecha_falla) || null,
    art_fotos: f.uso_art ? (f.art_fotos || []).filter(Boolean) : [], bloqueo_foto: f.bloqueo ? (f.bloqueo_foto || null) : null
  } : {}),
  updated_at: new Date().toISOString()
});

export const enviando = ref(false);
const etiquetaInt = (f) => `${esRevision(f) ? 'Revisión' : f.modo === 'INSPECCION' ? 'OT Terreno' : f.modo === 'REPARACION' ? 'Reparación' : 'Intervención'} · AFI ${f.afi}`;
/** SIN INTERNET (2026-11-19): el report completo queda guardado en el equipo y se envía solo al volver la señal. */
const guardarSinSenal = async (f) => {
  const datos = JSON.parse(JSON.stringify(f));
  datos._usuario = usuarioActivo.value?.usuario || null;
  datos._creado = Date.now();
  const esLev = datos.modo === 'INSPECCION' && !datos.id;
  if (esLev) {   // OT Terreno sin señal: id provisorio para ella y sus fallas → se pueden REPARAR sin señal
    datos._tmp_id = OFF.nuevoTempId();
    (datos.fallas || []).forEach(i => { if (String(i.descripcion || '').trim() && !i.id && !i.tmp_id) i.tmp_id = OFF.nuevoTempId(); });
  }
  await OFF.guardarTrabajo('intervencion', datos, etiquetaInt(f));
  borrarBorrador(f);
  formInt.value = null;
  await aplicarPendientesLocales();
  if (esLev) { tabApp.value = 'equipos'; levAbrir.value = datos._tmp_id; }   // queda en el equipo con su carpeta
  else { equipoSel.value = null; tabApp.value = 'inicio'; }
  avisoApp(esLev ? 'Sin señal: la OT Terreno quedó guardada en el equipo. Ya puedes reparar sus fallas; todo se enviará solo al volver internet.'
    : 'Sin señal: el report quedó guardado en el equipo y se enviará solo al volver internet.');
};
/** Reports guardados sin señal → se ven en la app como provisorios (OT Terreno con sus fallas, fallas reparadas). */
let aplicando = false;
export const aplicarPendientesLocales = async () => {
  if (aplicando || !OFF.dispositivoOffline()) return;
  aplicando = true;
  try {
    const jobs = await OFF.trabajosPendientes('intervencion');
    const problemas = dbProblemasRef().value;
    for (const d of jobs) {
      if (d.revision) marcarRevisionEnviada(d.revision.id);   // revisión guardada sin señal: ya no sale como pendiente
      if (d.modo === 'INSPECCION' && d._tmp_id && !d.id) {
        const items = (d.fallas || []).filter(i => String(i.descripcion || '').trim());
        if (!dbMec.value.some(x => String(x.id) === String(d._tmp_id))) {
          dbMec.value.unshift({
            id: Number(d._tmp_id), tipo: d.tipo, afi: limpiarAfi(d.afi), equipo: d.equipo || null, fecha: normalizarFecha(d.fecha) || hoyISO(),
            modo: 'INSPECCION', estado: 'LEVANTAMIENTO', creado_por: d._usuario, mecanicos: d.mecanicos || [], descripcion: d.descripcion || '',
            hora_falla: d.hora_falla || null, fecha_falla: d.fecha_falla || null, folio_falla: null, _provisorio: true,
            fallas: items.map((i, k) => ({ n: k + 1, id: i.tmp_id ? Number(i.tmp_id) : i.id || null, descripcion: String(i.descripcion).trim(), sistema: i.sistema || '',
              necesita_repuesto: Boolean(i.necesita_repuesto), repuesto: i.repuesto || '', cantidad: i.cantidad || '', codigo_repuesto: i.codigo_repuesto || '', serie_motor: i.serie_motor || '', fotos: (i.fotos || []).filter(Boolean) }))
          });
        }
        items.forEach((i, k) => {
          if (!i.tmp_id || problemas.some(h => String(h.id) === String(i.tmp_id))) return;
          problemas.push({ id: Number(i.tmp_id), afi: limpiarAfi(d.afi), intervencion_id: Number(d._tmp_id), item_n: k + 1, descripcion: String(i.descripcion).trim(), sistema: i.sistema || null,
            necesita_repuesto: Boolean(i.necesita_repuesto), repuesto: i.repuesto || null, cantidad: i.cantidad || null, fotos: (i.fotos || []).filter(Boolean), foto_url: (i.fotos || [])[0] || null,
            estado: 'PENDIENTE', reportado_por: (d.mecanicos || [])[0]?.nombre || d._usuario || '', created_at: new Date(d._creado || Date.now()).toISOString(), _provisorio: true });
        });
      }
      if (d.modo === 'REPARACION' && d.falla_id && d.terminado) {   // un avance (sin ✓) no la repara
        const h = problemas.find(x => String(x.id) === String(d.falla_id));
        if (h && h.estado !== 'REPARADO') Object.assign(h, { estado: 'REPARADO', reparado_por: (d.mecanicos || [])[0]?.nombre || '', reparado_at: new Date(d._creado || Date.now()).toISOString(), _reparadoSinSenal: true });
      }
    }
  } catch (err) { console.warn('[Sin internet] vista local:', err); }
  finally { aplicando = false; }
};
/** Envía desde la app. Si el supervisor firmó ahí mismo, pasa directo al Historial. */
export const enviarIntervencion = async () => {
  const f = formInt.value;
  if (esRevision(f) && !f.id) { f.hora_termino = horaAhora(); f.fecha_termino = hoyISO(); }   // el término de la revisión es al enviarla
  const falta = faltantes(f);
  if (falta.length) return alert('Falta completar:\n• ' + falta.join('\n• '));
  const offline = OFF.dispositivoOffline();
  if (offline && OFF.sinSenal()) return guardarSinSenal(f);
  enviando.value = true;
  try {
    await OFF.enDirecto(() => procesarIntervencion(f, { ui: true }));
  } catch (err) {
    if (offline && err && err.antesDeGuardar && OFF.esErrorRed(err)) return guardarSinSenal(f);   // se cortó al enviar: queda guardado
    const m = errMsg(err);
    if (/'contrato'/i.test(m)) return alert('Falta ejecutar sql/contratos_grupos.sql en Supabase (columna contrato de las intervenciones de la app). Mientras tanto deja el contrato en "Automático".');
    if (/'pauta'|column.*pauta/i.test(m)) return alert('Falta ejecutar sql/pauta_mantencion.sql en Supabase (SQL Editor → Run) para guardar las pautas de mantención.');
    alert(/'(modo|fallas|falla_id|falla_texto|fecha_termino|terminado|duracion_min|levantamiento_id|art_fotos|bloqueo_foto|codigo_repuesto|serie_motor|fecha_falla|disp_anterior|ot_fallas_folio|folio_falla)'/i.test(m) ? SQL_FALLAS : /bd_mec_intervenciones|schema cache|does not exist/i.test(m) ? 'Falta ejecutar sql/mecanicos.sql en Supabase.' : 'No se pudo enviar: ' + m);
  } finally { enviando.value = false; }
};
/** Lo que hace el envío (se usa al enviar con señal y al subir un report guardado sin señal). ui=false: sin pantallas ni alertas. */
const procesarIntervencion = async (f, { ui = true, alInsertar = null } = {}) => {
  const avisar = (t) => (ui ? alert(t) : console.warn('[Envío guardado]', t));
  const fila = filaDB(f);
  const esLev = f.modo === 'INSPECCION';   // el levantamiento se CREA sin firmas (las llevan las reparaciones)
  const conFirma = !esLev && f.supervisor?.modo === 'AHORA';
  if (esLev) { fila.hora_inicio = null; fila.hora_termino = null; fila.fecha_termino = null; fila.duracion_min = null; fila.lubricantes = []; fila.uso_art = false; fila.bloqueo = false; fila.art_fotos = []; fila.bloqueo_foto = null; fila.terminado = true; }
  fila.supervisor = conFirma ? { nombre: f.supervisor.nombre.trim(), empresa: String(f.supervisor.empresa || '').trim().toUpperCase() || (f.supervisor.tipo === 'CLIENTE' ? '' : 'FAST RENTAL CHILE'), tipo: f.supervisor.tipo || 'CLIENTE', firma: f.supervisor.firma, fecha: new Date().toISOString() } : null;
  // 2026-11-20: sin firma → queda quién debe firmar (FRC o cliente con su correo); el mecánico ya no firma por el supervisor
  if (!conFirma && !esLev) fila.supervisor = f.supervisor?.tipo === 'CLIENTE'
    ? { tipo: 'CLIENTE', nombre_pila: String(f.supervisor.nombre_pila || '').trim(), apellido: String(f.supervisor.apellido || '').trim(), nombre: (String(f.supervisor.nombre_pila || '').trim() + ' ' + String(f.supervisor.apellido || '').trim()).trim(), empresa: String(f.supervisor.empresa || '').trim().toUpperCase(), correo: String(f.supervisor.correo || '').trim().toLowerCase(), contacto_id: f.supervisor.contacto_id || null, firma: '', pendiente: true }
    : { tipo: 'FRC', nombre: '', empresa: 'FAST RENTAL CHILE', firma: '', pendiente: true };
  fila.estado = esLev ? 'LEVANTAMIENTO' : conFirma ? 'FIRMADA' : 'PENDIENTE_FIRMA';
  fila.motivo_rechazo = null;
  let reg;
  fila.plantilla = PLANTILLA_INT;   // 2026-11-20: versión del formato (sql/pdf_al_momento.sql)
  const otsCerrar = esLev ? [] : (f.ots_cerrar || []).filter(x => x && x.id != null);
  if (otsCerrar.length) fila.ots_cerradas = otsCerrar.map(x => x.folio);   // 2026-12-07: N° de las OT que cierra este report
  const guardar = () => f.id ? sb(supabaseClient.from(TABLA_MEC).update(fila).eq('id', f.id).select())
    : sb(supabaseClient.from(TABLA_MEC).insert([{ ...fila, creado_por: f._usuario || usuarioActivo.value?.usuario || null }]).select());
  try {
    try { reg = (await guardar())[0]; }
    catch (e1) {   // sin el SQL nuevo (plantilla / ots_cerradas): se guarda sin esa columna
      if (/ots_cerradas/i.test(errMsg(e1))) delete fila.ots_cerradas; else if (/plantilla/i.test(errMsg(e1))) delete fila.plantilla; else throw e1;
      try { reg = (await guardar())[0]; }
      catch (e2) { if (/plantilla/i.test(errMsg(e2))) { delete fila.plantilla; reg = (await guardar())[0]; } else if (/ots_cerradas/i.test(errMsg(e2))) { delete fila.ots_cerradas; reg = (await guardar())[0]; } else throw e2; }
    }
  } catch (err) { if (err && typeof err === 'object') err.antesDeGuardar = true; throw err; }
  if (reg && alInsertar) await alInsertar(reg.id);
  if (reg && f.revision) await cerrarRevision(f, reg, avisar);   // 2026-12-30
  if (reg && fila.supervisor?.tipo === 'CLIENTE') await guardarContacto(fila.supervisor);
  if (reg && otsCerrar.length) {   // 2026-12-07: cierra las OT abiertas marcadas
    try { await sb(supabaseClient.rpc('frc_ot_cerrar_app', { p_ids: otsCerrar.map(x => Number(x.id)), p_afi: limpiarAfi(f.afi) })); }
    catch (err) { avisar('El report se envió, pero no se pudieron cerrar las OT ' + otsCerrar.map(x => x.folio).join(', ') + ': ' + errMsg(err)); }
  }
  if (reg && f.tipo === 'MANTENCION') await registrarEmpresaNueva(fila.usuario_arriendo);   // 2026-11-26: empresa escrita a mano → queda en Áreas   // 2026-11-20: agenda de supervisores de otras empresas
  // Fallas del equipo (2026-11-18): la inspección las deja abiertas · la reparación cierra la elegida
  let avisoFallas = '';
  if (reg && f.modo === 'INSPECCION' && fila.fallas.length) {
    try {
      const conId = await crearFallasDeInspeccion(reg, fila.fallas);
      await sb(supabaseClient.from(TABLA_MEC).update({ fallas: conId }).eq('id', reg.id));
      reg.fallas = conId;
      avisoFallas = ` ${conId.length} falla(s) quedaron abiertas en el equipo.`;
      // 2026-11-30: la OT Terreno YA NO deja el equipo fuera de servicio (queda como estaba). Para volver a activarlo: OT_TERRENO_FUERA_SERVICIO = true
      if (OT_TERRENO_FUERA_SERVICIO) try { const d = await sb(supabaseClient.rpc('frc_levantamiento_fs', { p_id: reg.id })); if (d) { reg.disp_anterior = reg.disp_anterior || 'SI'; dispLocal(reg.afi, d); avisoFallas += ' El equipo quedó FUERA DE SERVICIO.'; } }
      catch (err) { console.warn('[Mecánicos] No se pudo dejar fuera de servicio:', errMsg(err)); }
    } catch (err) { avisar((/intervencion_id|tipo_intervencion|reparacion_id|null value|column|schema cache/i.test(errMsg(err)) ? SQL_FALLAS + '\n\n' : '') + 'El report se envió, pero las fallas no quedaron en el equipo: ' + errMsg(err)); }
  }
  if (reg && f.modo === 'REPARACION' && f.falla_id && !f.terminado) avisoFallas = ' Avance del día registrado: la falla sigue abierta (EN PROCESO). Mañana sigue con Reparar en la misma falla.';
  if (reg && f.modo === 'REPARACION' && f.falla_id && f.terminado && (!ui || fallaPorId(f.falla_id)?.estado !== 'REPARADO')) {   // sin señal la falla ya se ve reparada en el equipo
    try {
      const d = await marcarFallaReparada(f.falla_id, reg); avisoFallas = ' La falla quedó reparada en el equipo.';
      if (d) { dispLocal(reg.afi, d); avisoFallas += ` OT Terreno completa: el equipo volvió a "${d}".`; }
    }
    catch (err) { avisar((/frc_falla_reparada|function|schema cache/i.test(errMsg(err)) ? SQL_FALLAS + '\n\n' : '') + 'El report se envió, pero la falla no se marcó reparada: ' + errMsg(err)); }
  }
  if (!ui) {   // report guardado sin señal: solo los pasos al Historial
    if (conFirma && reg) await pasarAHistorial(reg);
    else if (reg && !esLev) await pasarAHistorial(reg, { provisional: true });
    return reg;
  }
  borrarBorrador(f);
  formInt.value = null;
  if (esLev) {   // vuelve al equipo: ahí aparece la carpeta del levantamiento con sus fallas y el botón Reparar
    if (reg && !dbMec.value.some(x => x.id === reg.id)) dbMec.value = [reg, ...dbMec.value];
    tabApp.value = 'equipos';
    avisoApp(`OT Terreno N° ${reg ? folioOF(reg) : ''} creada ✔` + avisoFallas + ' Repáralas desde su carpeta.');
    await cargarMec();
    return reg;
  }
  equipoSel.value = null; tabApp.value = 'registros';   // vuelve a "Mis documentos"
  carpetaApp.value = fila.estado === 'FIRMADA' ? 'REALIZADOS' : 'SIN_FIRMA';

  if (conFirma && reg) {
    const ok = await pasarAHistorial(reg);
    avisoApp((ok ? '¡Enviada y guardada en el Historial! ✔' : 'Enviada. Quedó firmada; se pasará al Historial desde el panel.') + avisoFallas);
  } else if (reg) {   // 2026-11-20: todo report queda en el Historial al enviarlo, marcado FALTA FIRMA
    const ok = await pasarAHistorial(reg, { provisional: true });
    const quien = fila.supervisor?.tipo === 'CLIENTE' ? 'del supervisor del cliente (' + (fila.supervisor.correo || '') + ')' : 'de un supervisor FRC';
    avisoApp((ok ? '¡Enviada y registrada en el Historial! ⚠ Falta la firma ' : '¡Enviada! ⚠ Queda pendiente la firma ') + quien + '.' + avisoFallas);
  } else {
    avisoApp('¡Enviada! Queda pendiente la firma del supervisor.' + avisoFallas);
  }
  await cargarMec();
  return reg;
};
// Report guardado sin señal → se envía completo al volver internet (core/offline.js)
OFF.registrarTrabajo('intervencion', async (guardado, progreso) => {
  const datos = await OFF.resolverIds(guardado);   // falla / OT Terreno creadas sin señal → su id real
  if (!dbProblemasRef().value.length) await asegurarFallas(true).catch(() => {});
  if (datos.modo === 'REPARACION' && datos.levantamiento_id && !datos.ot_fallas_folio && !OFF.esIdProvisorio(datos.levantamiento_id)) {
    try { const l = await sb(supabaseClient.from(TABLA_MEC).select('folio_falla').eq('id', datos.levantamiento_id).maybeSingle()); if (l && l.folio_falla) datos.ot_fallas_folio = l.folio_falla; } catch (_) { /* sin N°: queda el id */ }
  }
  const reg = await procesarIntervencion(datos, { ui: false, alInsertar: async (id) => {
    datos.id = id;
    if (datos._tmp_id) await OFF.registrarId(datos._tmp_id, id);
    await progreso(datos);
  } });
  if (reg && datos.modo === 'INSPECCION') {   // fallas creadas: id provisorio → id real (para las reparaciones guardadas después)
    const items = (datos.fallas || []).filter(i => String(i.descripcion || '').trim());
    for (const [k, i] of items.entries()) if (i.tmp_id && reg.fallas?.[k]?.id) await OFF.registrarId(i.tmp_id, reg.fallas[k].id);
  }
});
// Al cargar registros o fallas se vuelven a mostrar los reports guardados sin señal
watch(() => dbMec.value, () => { aplicarPendientesLocales(); });
watch(() => dbProblemasRef().value, () => { aplicarPendientesLocales(); });

// ---------- OT TERRENO ABIERTAS en el menú de la app (2026-11-19) ----------
/** OT Terreno con fallas sin reparar de los equipos que ve el técnico (las más nuevas primero). */
export const otTerrenoAbiertas = computed(() => {
  const visibles = new Set(dbEquipos.value.filter(e => !esCrtg.value || esEquipoCrtg(e)).map(e => limpiarAfi(e.afi)));
  return dbMec.value
    .filter(r => r.modo === 'INSPECCION' && (r.fallas || []).length && visibles.has(limpiarAfi(r.afi)))
    .map(r => ({ r, av: avanceLevantamiento(r), eq: dbEquipos.value.find(e => mismoAfi(e.afi, r.afi)) || null }))
    .filter(o => o.av.total > o.av.listas)
    // 2026-11-27: las OT del taller (equipo hoy en TALLER FRC o levantamiento hecho en el taller) no van en el menú de terreno
    .filter(o => !(o.eq && enTaller(o.eq)) && !/TALLER/i.test(String(o.r.lugar || '')))
    .sort((a, b) => String(b.r.fecha || '').localeCompare(String(a.r.fecha || '')) || b.r.id - a.r.id);
});
/** Carpeta (OT Terreno) que se abre al entrar desde el menú. */
export const levAbrir = ref(null);
export const abrirOTTerreno = (o) => {
  const e = o.eq || dbEquipos.value.find(x => mismoAfi(x.afi, o.r.afi));
  if (!e) return alert(`No se encontró el equipo AFI ${o.r.afi}.`);
  tabApp.value = 'equipos';
  abrirEquipo(e);
  levAbrir.value = o.r.id;
  window.scrollTo(0, 0);
};

// ---------- PDF con el formato oficial ----------
const cargarScript = (url, global) => (window[global] ? Promise.resolve(window[global]) : new Promise((ok, mal) => {
  const s = document.createElement('script'); s.src = url; s.onload = () => ok(window[global]); s.onerror = () => mal(new Error('No se pudo cargar ' + url)); document.head.appendChild(s);
}));
export const libsPDF = async () => {
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas');
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
  return { html2canvas: window.html2canvas, jsPDF: window.jspdf.jsPDF };
};
export const renderHTML = async (html, ancho, html2canvas) => {
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:-${ancho + 200}px;top:0;width:${ancho}px;background:#fff;z-index:-1`;
  box.innerHTML = html;
  document.body.appendChild(box);
  await Promise.all([...box.querySelectorAll('img')].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
  try { const { recortarFirmasEn } = await import('../../core/firma-trim.js'); await recortarFirmasEn(box); } catch (_) { /* sigue sin recortar */ }   // firmas grandes y nítidas (2026-12-07)
  try { return await html2canvas(box.firstElementChild, { scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false }); }
  finally { box.remove(); }
};
const imagenDataURL = (url) => new Promise((ok, mal) => {
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); ok({ url: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height }); };
  img.onerror = () => mal(new Error('No se pudo leer la foto'));
  img.src = url;
});
/** Genera el PDF (hoja de intervención + registro de bloqueo si corresponde). Devuelve un Blob. */
/** 2026-12-01: OT Terreno de origen de una PAUTA (r.modo REPARACION con falla) → HTML de la OT con aviso de cierre por mantención. */
const paginaOTT = async (r, logo) => {
  if (!(r.modo === 'REPARACION' && (r.levantamiento_id || r.falla_id))) return null;
  try {
    let lev = levantamientoDe(r);
    if (!lev || lev.noCargado) {
      const id = r.levantamiento_id || (lev && lev.id);
      lev = id ? await sb(supabaseClient.from(TABLA_MEC).select('*').eq('id', id).maybeSingle()) : null;
    }
    if (!lev) return null;
    let prob = [];
    try { prob = await sb(supabaseClient.from(TABLA_PROBLEMAS).select('id,estado').eq('intervencion_id', lev.id)) || []; } catch (_) { /* sin estados */ }
    const fallas = (lev.fallas || []).map(i => {
      const p = prob.find(x => String(x.id) === String(i.id));
      const est = i.id && String(i.id) === String(r.falla_id) ? 'MANTENCIÓN' : p && p.estado === 'REPARADO' ? 'REPARADA' : 'ABIERTA';
      return { ...i, _estado: est };
    });
    const abiertas = fallas.filter(i => i._estado === 'ABIERTA').length;
    const pa = r.pauta || {};
    const tipoMant = pa.tipo_mant === 'PREVENTIVA' && pa.frecuencia ? `preventiva ${pa.frecuencia} hrs` : String(pa.tipo_mant || 'preventiva').toLowerCase();
    const fz = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
    const e = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const aviso = `<div style="width:${ANCHO_VERTICAL}px;box-sizing:border-box;padding:16px 30px 0;font-family:Arial,Helvetica,sans-serif;background:#fff">
  <div style="border:2px solid #0f7a3d;border-radius:8px;background:#ecfdf5;padding:8px 14px 12px;color:#0f172a">
    <div style="font-size:15px;font-weight:900;color:#0f7a3d">OT TERRENO OTT-${e(r.ot_fallas_folio || lev.folio_falla || lev.id)} · SE REALIZÓ UNA MANTENCIÓN</div>
    <div style="font-size:11px;margin-top:3px">La falla <b>"${e(r.falla_texto || '')}"</b> de esta OT se atendió con una <b>pauta de mantención ${e(tipoMant)}</b> el <b>${fz(r.fecha)}</b> (report N° ${e(r.id || '')}${r.horometro ? ' · horómetro ' + Number(r.horometro).toLocaleString('es-CL') : ''}).</div>
    <div style="font-size:10.5px;margin-top:3px;color:#334155">${abiertas ? `Quedan <b style="color:#b45309">${abiertas} falla(s) abierta(s)</b> en esta OT.` : 'Con esto la OT no tiene fallas abiertas.'} En la página siguiente va el report de la mantención.</div>
  </div></div>`;
    // 2026-12-02: fotos de las fallas de la OT Terreno → van en el PDF justo después de la OT
    const folio = r.ot_fallas_folio || lev.folio_falla || lev.id;
    const fotos = (lev.fallas || []).flatMap(i => (i.fotos || []).filter(Boolean).map((u, k) => [u, `OTT-${folio} · Falla ${i.n} · foto ${k + 1} · ${String(i.descripcion || '').slice(0, 60)}`]));
    return { html: `<div style="width:${ANCHO_VERTICAL}px;background:#fff">${aviso}${hojaIntervencion({ ...lev, fallas }, logo)}</div>`, fotos, afi: lev.afi };   // un solo elemento (renderHTML toma el primero)
  } catch (err) { console.warn('[Mecánicos] OT de la pauta no agregada al PDF', err); return null; }
};
export const generarPDF = async (r) => {
  const { html2canvas, jsPDF } = await libsPDF();
  const logo = (await logoDataURL())?.url || '';
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  if (r.tipo === 'MANTENCION') {   // PAUTA DE MANTENCIÓN (2026-11-27): siempre UNA hoja A4, sin cortes (se achica si no cabe y se centra)
    // 2026-12-01: pauta hecha desde una OT Terreno → primero la OT (con aviso "cerrada con mantención"), luego la pauta
    const ott = await paginaOTT(r, logo);
    if (ott) {
      const co = await renderHTML(ott.html, ANCHO_VERTICAL, html2canvas);
      let wo = 210, ho = co.height * 210 / co.width;
      if (ho > 297) { wo = 210 * 297 / ho; ho = 297; }
      pdf.addImage(co.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - wo) / 2, 0, wo, ho);
      for (const [url, titulo] of ott.fotos) {   // fotos de la OT Terreno, antes de la pauta
        try {
          const img = await imagenDataURL(url);
          pdf.addPage('a4', 'portrait');
          pdf.setFontSize(11); pdf.text(`${titulo} · AFI ${ott.afi}`, 10, 10);
          const k = Math.min(190 / img.w, 272 / img.h);
          pdf.addImage(img.url, 'JPEG', (210 - img.w * k) / 2, 15, img.w * k, img.h * k);
        } catch (e) { console.warn('[Mecánicos] Foto de la OT no agregada al PDF', e); }
      }
      pdf.addPage('a4', 'portrait');
    }
    const c = await renderHTML(hojaPauta(r, logo, ANCHO_VERTICAL), ANCHO_VERTICAL, html2canvas);
    let w = 210, h = c.height * 210 / c.width;
    if (h > 297) { w = 210 * 297 / h; h = 297; }
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w) / 2, (297 - h) / 2, w, h);
  } else {
  const c1 = await renderHTML(r.tipo === 'INSPECCION' ? hojaInspeccion(r, logo, ANCHO_VERTICAL) : hojaIntervencion(r, logo), ANCHO_VERTICAL, html2canvas);
  let w1 = 210, h1 = Math.min(297, c1.height * w1 / c1.width);
  if (esRevision(r) && c1.height * 210 / c1.width > 297) w1 = 297 * c1.width / c1.height;   // check list largo: se achica parejo, siempre UNA hoja
  pdf.addImage(c1.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w1) / 2, 0, w1, h1);
  if (r.bloqueo && r.registro_bloqueo) {
    const c2 = await renderHTML(hojaBloqueo(r, logo), ANCHO_HORIZONTAL, html2canvas);
    pdf.addPage('a4', 'landscape');
    const w2 = 297, h2 = Math.min(210, c2.height * w2 / c2.width);
    pdf.addImage(c2.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w2, h2);
  }
  }
  // Fotos de los papeles (2026-11-18): ART (2 hojas) y registro de bloqueo, una por página
  const fotos = [...(r.tipo === 'INSPECCION' ? (r.fallas || []).filter(h => h.foto).map(h => [h.foto, `Punto ${h.n} · ${String(h.descripcion || '').slice(0, 60)}`]) : []), ...(r.modo === 'INSPECCION' ? (r.fallas || []).flatMap(i => (i.fotos || []).map((u, k) => [u, `Falla ${i.n} · foto ${k + 1} · ${String(i.descripcion || '').slice(0, 60)}`])) : []), ...(r.uso_art ? (r.art_fotos || []).map((u, i) => [u, `ART · hoja ${i + 1}`]) : []), ...(r.bloqueo && r.bloqueo_foto ? [[r.bloqueo_foto, 'Registro de bloqueo FRC-RE-OP-015']] : [])].filter(x => x[0]);
  // 2026-11-27: documentos ENLAZADOS por el Admin (ART / bloqueo que no se hicieron en el momento) → al final del PDF
  const pdfsExtra = [];
  (r.adjuntos || []).forEach(a => { if (!a || !a.url) return; const t = `${a.tipo === 'BLOQUEO' ? 'Registro de bloqueo' : a.tipo === 'RESUMEN_COMPRAS' ? 'Resumen de compras' : 'ART'} · enlazado${a.nombre ? ' · ' + a.nombre : ''}`; if (a.pdf || /\.pdf(\?|$)/i.test(a.url)) pdfsExtra.push([a.url, t]); else fotos.push([a.url, t]); });
  for (const [url, titulo] of fotos) {
    try {
      const img = await imagenDataURL(url);
      pdf.addPage('a4', 'portrait');
      pdf.setFontSize(11); pdf.text(`${titulo} · AFI ${r.afi} · ${r.modo === 'INSPECCION' ? 'OTT-' + folioOF(r) : 'registro N° ' + (r.id || '')}`, 10, 10);   // 2026-12-02: la OT Terreno muestra su N° OTT (antes el N° interno)
      const k = Math.min(190 / img.w, 272 / img.h);
      pdf.addImage(img.url, 'JPEG', (210 - img.w * k) / 2, 15, img.w * k, img.h * k);
    } catch (e) { console.warn('[Mecánicos] Foto no agregada al PDF', e); }
  }
  if (!pdfsExtra.length) return pdf.output('blob');
  try {   // documentos PDF enlazados: se pegan completos al final (pdf-lib)
    const PDFLib = await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js', 'PDFLib');
    const out = await PDFLib.PDFDocument.load(pdf.output('arraybuffer'));
    for (const [url, titulo] of pdfsExtra) {
      try {
        const src = await PDFLib.PDFDocument.load(await (await fetch(url)).arrayBuffer(), { ignoreEncryption: true });
        (await out.copyPages(src, src.getPageIndices())).forEach(pg => out.addPage(pg));
      } catch (e) { const pg = out.addPage([595, 842]); pg.drawText(`No se pudo adjuntar: ${titulo}`, { x: 40, y: 790, size: 12 }); pg.drawText(String(url).slice(0, 90), { x: 40, y: 770, size: 8 }); }
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  } catch (e) { console.warn('[Mecánicos] PDF enlazado no agregado', e); return pdf.output('blob'); }
};

/** ENLAZAR ART / BLOQUEO (2026-11-27, solo Admin general): no modifica el report; agrega el documento en la columna adjuntos
 *  y aparece al final del PDF (sql/mec_adjuntos.sql). Acepta foto o PDF. */
export const SQL_ADJUNTOS = 'Falta ejecutar sql/mec_adjuntos.sql en Supabase (SQL Editor → Run) para enlazar documentos.';
export const enlazando = ref('');
const guardarAdjuntos = async (r, lista) => {
  try { await sb(supabaseClient.from(TABLA_MEC).update({ adjuntos: lista }).eq('id', r.id)); r.adjuntos = lista; const m = dbMec.value.find(x => x.id === r.id); if (m) m.adjuntos = lista; return true; }
  catch (err) { alert(/adjuntos|column|schema cache/i.test(errMsg(err)) ? SQL_ADJUNTOS : 'No se pudo guardar: ' + errMsg(err)); return false; }
};
export const enlazarAdjunto = async (r, tipo, file) => {
  if (!file || !r?.id) return;
  enlazando.value = tipo;
  try {
    const esPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name || '');
    let cuerpo = file, ext = 'pdf';
    if (!esPdf) { const { comprimirImagen } = await import('../inventario/fotos-equipo.js'); cuerpo = new File([await comprimirImagen(file, 1800, 0.85)], 'x.jpg', { type: 'image/jpeg' }); ext = 'jpg'; }
    const nombre = `intervenciones_app/enlazados/${limpiarAfi(r.afi).replace(/[^\w-]/g, '')}_${r.id}_${tipo}_${Date.now()}.${ext}`;
    const url = await subirArchivoStorage(nombre, new File([cuerpo], nombre.split('/').pop(), { type: esPdf ? 'application/pdf' : 'image/jpeg' }));
    const a = { tipo, url, pdf: esPdf, nombre: file.name || '', fecha: new Date().toISOString(), por: usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || '' };
    if (await guardarAdjuntos(r, [...(r.adjuntos || []), a])) avisoApp(`${tipo === 'BLOQUEO' ? 'Registro de bloqueo' : 'ART'} enlazado ✔ (sale al final del PDF)`);
  } catch (err) { alert('No se pudo subir el documento: ' + errMsg(err)); }
  finally { enlazando.value = ''; }
};
export const quitarAdjunto = async (r, i) => {
  const a = (r.adjuntos || [])[i]; if (!a) return;
  if (!confirm(`¿Quitar el enlace "${a.nombre || a.tipo}" de este report?`)) return;
  await guardarAdjuntos(r, (r.adjuntos || []).filter((_, k) => k !== i));
};
export const descargarPDF = async (r) => {
  try {
    const blob = await generarPDF(r);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = r.tipo === 'MANTENCION' ? `Pauta mantencion AFI ${r.afi} ${r.fecha || ''}.pdf` : r.tipo === 'INSPECCION' ? `${esRevision(r) ? 'Revision check list' : 'Inspeccion visual'} AFI ${r.afi} ${r.fecha || ''}.pdf` : `${r.modo === 'INSPECCION' ? 'OT Terreno ' + (r.tipo === 'ELECTRICA' ? 'electrico' : 'mecanico') : 'Intervencion ' + (r.tipo === 'ELECTRICA' ? 'electrica' : 'mecanica')} AFI ${r.afi} ${r.fecha || ''}.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) { alert('No se pudo generar el PDF: ' + errMsg(err)); }
};

// ---------- Paso al Historial ----------
const CAUSA_HIST_MEC = { 'FALLA MECANICA': 'FALLA MECANICA', 'FALLA OPERACIONAL': 'FALLA OPERACIONAL', ACCIDENTE: 'DAÑO OPERACIÓN', 'CONDICION DE LA OPERACION': 'FALLA CONDICION' };
const CAUSA_HIST_ELEC = { 'FALLA OPERACIONAL': 'FALLA ELECTRICA', 'PUESTA EN MARCHA': 'PUESTA EN MARCHA', 'CONEXIÓN/DESCONEXIÓN DE EQUIPO': 'CONEXIÓN/DESCONEXION', 'INSPECCIÓN': 'INSPECCION (ELECTRICA)', 'PRUEBAS MEDICIONES': 'PRUEBAS MEDICIONES' };
// MECÁNICA (2026-11-13): causa_falla guarda la CAUSA elegida de la lista del Historial (REPARACION, IMPLEMENTACION…)
// y causa_intervencion la RAZÓN de la causa (título corto). Registros antiguos: ACCIDENTE/… → equivalente.
const causaHistorial = (r) => (r.tipo === 'MANTENCION' ? 'MANTENCION' : r.tipo === 'INSPECCION' ? 'INSPECCION' : r.tipo === 'ELECTRICA' ? (CAUSA_HIST_ELEC[String(r.causa_intervencion || '').toUpperCase()] || 'FALLA ELECTRICA') : (CAUSA_HIST_MEC[r.causa_falla] && !listaCausas.includes(r.causa_falla) ? CAUSA_HIST_MEC[r.causa_falla] : (r.causa_falla || 'REPARACION')));

/** PAUTA: "PREVENTIVA 250 HRS" (como en el formulario del Historial) o el tipo elegido. */
const tipoMantPauta = (r) => { const pa = r.pauta || {}; return pa.tipo_mant === 'PREVENTIVA' && pa.frecuencia ? `PREVENTIVA ${pa.frecuencia} HRS` : (pa.tipo_mant || 'PREVENTIVA'); };
/** Crea el registro del Historial con la hoja en PDF. Devuelve true si quedó EN_HISTORIAL. */
export const pasarAHistorial = async (r, opciones = {}) => {
  if (r.estado === 'EN_HISTORIAL') return true;
  // 2026-11-18: provisional = la REPARACIÓN entra al Historial al enviarla (sin firma del supervisor);
  // al firmar, el mismo registro del Historial cambia su PDF por el firmado.
  const provisional = Boolean(opciones.provisional);
  try {
    // 1) 2026-11-20: el PDF ya NO se guarda como archivo; se arma al momento con este enlace (modules/mecanicos/doc-app.js)
    const url = `${location.origin}${location.pathname}?doc=APP-${r.id}`;
    // 2) Registro en el Historial
    const mecs = (r.mecanicos || []).map(m => m.nombre);
    // Lubricantes de la lista → columnas de aceites del Historial (litros); otros → al texto
    const aceites = {};
    (r.lubricantes || []).forEach(l => { const a = ACEITES.find(x => x.key === l.key); const v = Number(String(l.cantidad || '').replace(',', '.')) || 0; if (a && v) aceites[a.col] = (aceites[a.col] || 0) + v; });
    const extras = [
      ...(r.lubricantes || []).filter(l => !ACEITES.some(x => x.key === l.key) && l.tipo).map(l => `Lubricante: ${l.tipo}${l.cantidad ? ' (' + l.cantidad + ')' : ''}`),
      r.operador ? `Operador: ${r.operador}` : '', r.vale_consumo ? `Vale de consumo N° ${r.vale_consumo}` : ''
    ].filter(Boolean);
    const payload = {
      afi: limpiarAfi(r.afi), fecha: r.fecha, equipo: (mismoAfi(r.afi, AFI_OTROS) && afiExternoDe(r.equipo) ? r.equipo : (dbEquipos.value.find(e => mismoAfi(e.afi, r.afi)) || {}).tipo || r.equipo || ''),   // externo: queda su AFI propio
      lugar: r.lugar || '', tipo_documento: r.tipo === 'MANTENCION' ? 'PAUTA MANTENCION' : r.tipo === 'INSPECCION' ? 'INSPECCION' : 'INTERVENCION', causa: causaHistorial(r),
      tipo_mantencion: r.tipo === 'MANTENCION' ? tipoMantPauta(r) : r.tipo === 'INSPECCION' ? 'INSPECCION VISUAL' : r.tipo === 'ELECTRICA' ? 'INTERVENCION ELECTRICA' : 'INTERVENCION MECANICA',
      horometro: Number(r.horometro) || null,
      mecanico_1: mecs[0] || '', mecanico_2: mecs[1] || '', mecanico_3: mecs[2] || '', mecanico_4: mecs[3] || '',
      bloqueo_de_equipo: r.bloqueo ? 'SI' : 'NO', hora_falla: r.hora_falla || '', hora_inicio: r.hora_inicio || '', hora_termino: r.hora_termino || '',
      hora_total: r.duracion_min != null ? String(Math.round(r.duracion_min / 6) / 10) : String(calcularRestaHoras(r.hora_inicio, r.hora_termino) || ''),
      causa_intervencion: r.modo === 'INSPECCION' ? `OT TERRENO (${(r.fallas || []).length})` : (r.tipo === 'ELECTRICA' ? (r.causa_falla || r.causa_intervencion) : r.causa_intervencion) || '', descripcion: [r.modo === 'INSPECCION' ? 'OBSERVACIÓN: ' + (r.descripcion || '') : (r.descripcion || ''),
        ...(r.modo === 'INSPECCION' ? (r.fallas || []).map(i => `Falla ${i.n}: ${i.sistema ? i.sistema + ' · ' : ''}${i.descripcion}`) : []),
        r.modo === 'REPARACION' && r.falla_texto ? (r.terminado === false ? 'AVANCE (reparación sin terminar): ' : 'Falla reparada: ') + r.falla_texto + (r.levantamiento_id ? ` (OT Terreno N° ${r.ot_fallas_folio || r.levantamiento_id})` : '') : '',
        r.fecha_termino && r.fecha_termino !== r.fecha ? `Término: ${r.fecha_termino} ${r.hora_termino || ''}` : '', ...extras].filter(Boolean).join('\n'),
      interferencia: r.interferencia || '', empresa: r.usuario_arriendo || '', link: url,
      art: r.uso_art ? 'SI' : 'NO', numero_folio: `APP-${r.id}`,
      causa_falla: r.tipo === 'MECANICA' && ['ACCIDENTE', 'FALLA OPERACIONAL', 'CONDICION DE LA OPERACION', 'FALLA MECANICA'].includes(r.causa_falla) ? r.causa_falla : '',
      ...aceites,
      contrato: contratoEfectivo(r.contrato) || contratoDeEquipo(dbEquipos.value.find(e => mismoAfi(e.afi, r.afi))) || '',   // 2026-12-15: el elegido o el de la ubicación del equipo
      falta_firma: provisional   // 2026-11-20: marca notoria en el Historial (sql/firma_pendiente.sql)
    };
    if (r.tipo === 'INSPECCION') payload.causa_falla = '';
    if (r.tipo === 'MANTENCION') {   // PAUTA: filtros usados → columna de filtros del Historial · horas en número
      const fil = ((r.pauta || {}).filtros || []).filter(x => String(x.filtro || x.ref || '').trim()).map(x => ({ tipo: String(x.filtro || '').toUpperCase(), marca: x.marca || '', codigo: x.ref || '', proveedor: '', precio: '', cantidad: Number(x.cant) || 1 }));
      if (fil.length) payload.kit_bodega = JSON.stringify(fil);
      payload.causa_falla = '';
    }
    if (r.modo === 'REPARACION' && r.ot_fallas_folio) payload.numero_ot = 'OTT-' + r.ot_fallas_folio;   // N° OT del Historial = OT Terreno
    else if ((r.ots_cerradas || []).length) payload.numero_ot = r.ots_cerradas.join(' / ');   // 2026-12-07: OT cerradas con este report
    let data;
    if (r.historial_id) {   // ya estaba en el Historial (enviada sin firma): solo se cambia el documento
      // 2026-11-20: además deja/quita la marca FALTA FIRMA (sql/firma_pendiente.sql); sin ese SQL, solo el documento
      const rf = await supabaseClient.rpc('frc_historial_doc_firma', { p_hist: r.historial_id, p_link: url, p_falta_firma: provisional });
      if (rf.error) await sb(supabaseClient.rpc('frc_historial_doc_app', { p_hist: r.historial_id, p_link: url }));
      data = [{ id: r.historial_id }];
    } else try { data = await sb(supabaseClient.from(TABLAS.HISTORIAL).insert([payload]).select('id')); }
    catch (err) {
      if (!/'(art|numero_folio|causa_falla|numero_ot|falta_firma|contrato)'|column/i.test(errMsg(err))) throw err;
      const p = { ...payload }; delete p.contrato; delete p.art; delete p.numero_folio; delete p.causa_falla; delete p.numero_ot; delete p.falta_firma;
      data = await sb(supabaseClient.from(TABLAS.HISTORIAL).insert([p]).select('id'));
    }
    const cambios = { historial_id: data?.[0]?.id || null, documento_url: url, ...(provisional ? {} : { estado: 'EN_HISTORIAL' }) };
    await sb(supabaseClient.from(TABLA_MEC).update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', r.id));
    Object.assign(r, cambios);
    cargarDatosDesdeSupabase(['historial']);
    return true;
  } catch (err) {
    console.warn('[Mecánicos] No pasó al Historial:', err);
    const m = errMsg(err);
    if (/frc_historial_doc_app|function|schema cache/i.test(m)) alert(SQL_FALLAS);
    else alert((provisional ? 'El report se envió, pero no se pudo poner en el Historial: ' : 'La intervención quedó firmada, pero no se pudo pasar al Historial: ') + m + '\nSe puede reintentar desde el panel MECÁNICOS.');
    return false;
  }
};

// ---------- Panel del supervisor ----------
export const filtroPanel = ref('PENDIENTE_FIRMA');
export const listaPanel = computed(() => dbMec.value.filter(r => (!filtroPanel.value || r.estado === filtroPanel.value) && (!carpetaPanel.value || participa(r, carpetaPanel.value))));
export const conteoPanel = computed(() => {
  const c = { PENDIENTE_FIRMA: 0, FIRMADA: 0, EN_HISTORIAL: 0, RECHAZADA: 0 };
  dbMec.value.forEach(r => { c[r.estado] = (c[r.estado] || 0) + 1; });
  return c;
});
export const regPanel = ref(null);      // intervención abierta en el panel (copia editable)
export const firmaPanel = ref({ nombre: '', empresa: 'FAST RENTAL CHILE', tipo: 'FRC', firma: '' });
export const abrirRegPanel = (r) => {
  regPanel.value = JSON.parse(JSON.stringify(r));
  firmaPanel.value = { nombre: usuarioActivo.value?.nombre || '', empresa: 'FAST RENTAL CHILE', tipo: 'FRC', firma: '' };
};
export const procesando = ref(false);
export const firmarYPasar = async () => {
  const r = regPanel.value; const fp = firmaPanel.value;
  if (!esSupervisorMec.value) return alert('Solo el supervisor o el Admin puede firmar.');
  if (!String(fp.nombre).trim() || !fp.firma) return alert('Escribe tu nombre y firma.');
  procesando.value = true;
  try {
    const cambios = {
      ...filaDB({ ...r, horometro: String(r.horometro || '') }),
      supervisor: { nombre: fp.nombre.trim(), empresa: fp.empresa, tipo: fp.tipo, firma: fp.firma, fecha: new Date().toISOString(), usuario: usuarioActivo.value?.usuario },
      estado: 'FIRMADA'
    };
    await sb(supabaseClient.from(TABLA_MEC).update(cambios).eq('id', r.id));
    Object.assign(r, cambios);
    if (await pasarAHistorial(r)) { regPanel.value = null; alert('Firmada y guardada en el Historial ✔'); }
    await cargarMec();
  } catch (err) { alert('No se pudo firmar: ' + errMsg(err)); }
  finally { procesando.value = false; }
};
export const reintentarHistorial = async (r) => { procesando.value = true; try { if (await pasarAHistorial(r)) await cargarMec(); } finally { procesando.value = false; } };
export const rechazarReg = async (r) => {
  const motivo = prompt('¿Qué debe corregir el mecánico?');
  if (motivo === null) return;
  try {
    await sb(supabaseClient.from(TABLA_MEC).update({ estado: 'RECHAZADA', motivo_rechazo: motivo, updated_at: new Date().toISOString() }).eq('id', r.id));
    regPanel.value = null; await cargarMec();
  } catch (err) { alert('Error: ' + errMsg(err)); }
};
export const eliminarReg = async (r) => {
  if (!esSupervisorMec.value) return;
  if (r.modo === 'INSPECCION') return borrarLevantamiento(r);
  const conFalla = r.modo === 'REPARACION' && r.falla_id && r.terminado !== false;   // borrar un avance no reabre nada
  if (!confirm(`¿Eliminar la intervención N° ${r.id} (AFI ${r.afi})?${conFalla ? '\nLa falla que cerraba vuelve a quedar ABIERTA en su OT Terreno.' : ''} No borra el registro del Historial si ya pasó.`)) return;
  try {
    await sb(supabaseClient.from(TABLA_MEC).delete().eq('id', r.id));
    if (conFalla) await reabrirFalla(r.falla_id, true);   // 2026-12-07: al borrar el report la falla no queda "reparada" sin report
    regPanel.value = null; await cargarMec();
  } catch (err) { alert('Error: ' + errMsg(err)); }
};
/** Admin: vuelve a ABRIR una falla de OT Terreno (quita "reparada"). sql/falla_reabrir.sql · 2026-12-07 */
export const reabrirFalla = async (fallaId, sinPreguntar = false) => {
  if (!esSupervisorMec.value) return alert('Solo un Admin puede reabrir una falla.');
  if (!sinPreguntar && !confirm('¿Volver a dejar ABIERTA esta falla? Quedará pendiente de reparar en su OT Terreno.')) return;
  try {
    await sb(supabaseClient.rpc('frc_falla_reabrir', { p_id: Number(fallaId) }));
    const h = fallaPorId(fallaId);
    if (h) Object.assign(h, { estado: 'PENDIENTE', reparado_por: null, reparado_at: null, reparado_int_id: null, trabajo_realizado: null });
  } catch (err) {
    const m = errMsg(err);
    alert(/frc_falla_reabrir|function|schema cache/i.test(m) ? 'Falta ejecutar sql/falla_reabrir.sql en Supabase.' : 'No se pudo reabrir la falla: ' + m);
  }
};
/** HTML de la hoja para verla en pantalla. */
/** Formato oficial EN BLANCO (sin datos) para Formatos › Nuevos documentos creados. tipo: MECANICA | ELECTRICA | BLOQUEO */
export const descargarFormatoVacio = async (tipo) => {
  try {
    const { html2canvas, jsPDF } = await libsPDF();
    const logo = (await logoDataURL())?.url || '';
    const r = { tipo: tipo === 'ELECTRICA' ? 'ELECTRICA' : 'MECANICA', mecanicos: [], lubricantes: [], registro_bloqueo: bloqueoVacio() };
    const horizontal = tipo === 'BLOQUEO';
    const pdf = new jsPDF({ orientation: horizontal ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    const c = await renderHTML(horizontal ? hojaBloqueo(r, logo) : hojaIntervencion(r, logo), horizontal ? ANCHO_HORIZONTAL : ANCHO_VERTICAL, html2canvas);
    const W = horizontal ? 297 : 210, Hmax = horizontal ? 210 : 297;
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, Math.min(Hmax, c.height * W / c.width));
    const nombre = { MECANICA: 'INTERVENCION MECANICA FRC-RE-OPE-017', ELECTRICA: 'INTERVENCION ELECTRICA IE-FRC', BLOQUEO: 'REGISTRO DE BLOQUEO FRC-RE-OP-015' }[tipo];
    const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.output('blob')); a.download = nombre + ' (en blanco).pdf'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) { alert('No se pudo generar el formato: ' + errMsg(err)); }
};

export const htmlHoja = (r, logo = '') => (r && r.tipo === 'MANTENCION' ? hojaPauta(r, logo, ANCHO_VERTICAL) : r && r.tipo === 'INSPECCION' ? hojaInspeccion(r, logo, ANCHO_VERTICAL) : hojaIntervencion(r, logo));
export const htmlBloqueo = (r, logo = '') => hojaBloqueo(r, logo);

/** TIEMPOS DE TRABAJO (2026-11-18): Excel con cada report (inspección / reparación), inicio, término y cuánto demoró. */
export const exportarTiempos = () => {
  if (!window.XLSX) return alert('No se cargó la librería Excel. Actualiza la página.');
  const filas = dbMec.value.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).map(r => {
    const min = r.duracion_min != null ? r.duracion_min : duracionMin({ ...r, fecha_termino: r.fecha_termino || r.fecha });
    return {
      'N° report': r.id, Tipo: r.tipo === 'ELECTRICA' ? 'Eléctrica' : 'Mecánica',
      Trabajo: r.modo === 'INSPECCION' ? 'OT Terreno' : r.modo === 'REPARACION' ? 'Reparación' : 'Intervención (formato antiguo)',
      AFI: r.afi, Equipo: r.equipo || '', Lugar: r.lugar || '',
      'Falla / título': r.modo === 'INSPECCION' ? `${(r.fallas || []).length} falla(s) encontradas` : (r.tipo === 'ELECTRICA' ? r.causa_falla : r.causa_intervencion) || '',
      'Fallas encontradas': r.modo === 'INSPECCION' ? (r.fallas || []).map(i => `${i.n}. ${i.descripcion}`).join(' | ') : '',
      'Fecha inicio': r.fecha || '', 'Hora inicio': r.hora_inicio || '', 'Fecha término': r.fecha_termino || r.fecha || '', 'Hora término': r.hora_termino || '',
      'Duración (min)': min ?? '', 'Duración (h)': min != null ? Math.round(min / 6) / 10 : '',
      Mecánicos: (r.mecanicos || []).map(m => m.nombre).filter(Boolean).join(', '), Terminado: r.terminado ? 'Sí' : '', Estado: (ESTADOS_MEC[r.estado] || {}).t || r.estado || ''
    };
  });
  const ws = window.XLSX.utils.json_to_sheet(filas);
  ws['!cols'] = Object.keys(filas[0] || { a: 1 }).map(k => ({ wch: Math.max(10, Math.min(45, k.length + 4)) }));
  const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Tiempos de trabajo');
  window.XLSX.writeFile(wb, `Tiempos de trabajo mecanicos ${hoyISO()}.xlsx`);
};

// ---------- ENLACE LEVANTAMIENTO ↔ REPARACIONES (2026-11-18) ----------
/** Report de levantamiento de una reparación (o null). */
export const levantamientoDe = (r) => {
  if (!r || r.modo !== 'REPARACION') return null;
  const id = r.levantamiento_id || (fallaPorId(r.falla_id) || {}).intervencion_id;
  return id ? dbMec.value.find(x => String(x.id) === String(id)) || { id, noCargado: true } : null;
};
/** Fallas de un levantamiento con su estado actual y los reports de reparación que las cerraron. */
export const fallasDeLevantamiento = (r) => (r && r.modo === 'INSPECCION' ? (r.fallas || []).map(i => {
  const h = i.id ? fallaPorId(i.id) : null;
  const reps = dbMec.value.filter(x => x.modo === 'REPARACION' && i.id && (String(x.falla_id) === String(i.id) || (h && h.reparado_int_id && String(x.id) === String(h.reparado_int_id)))).sort((a, b) => a.id - b.id);
  const estado = h ? h.estado : (reps.some(x => x.terminado !== false) ? 'REPARADO' : 'PENDIENTE');
  // 2026-12-15: AVANCES (reports sin ✓ terminado), horas sumadas y días de la falla (desde que se abrió hasta que se reparó, o hasta hoy)
  const avances = reps.filter(x => x.terminado === false);
  const min = reps.reduce((t, x) => t + (Number(x.duracion_min) || 0), 0);
  const desde = normalizarFecha(r.fecha_falla || r.fecha) || '';
  const ultima = reps.length ? normalizarFecha(reps[reps.length - 1].fecha_termino || reps[reps.length - 1].fecha) : '';
  const hasta = estado === 'REPARADO' ? (String(h?.reparado_at || '').slice(0, 10) || ultima || hoyISO()) : hoyISO();
  const dias = desde && hasta ? Math.max(0, Math.round((new Date(hasta + 'T12:00:00') - new Date(desde + 'T12:00:00')) / 864e5)) : null;
  return { ...i, estado, reparaciones: reps, avances, enProceso: estado !== 'REPARADO' && avances.length > 0, minutos: min, dias,
    reparado_por: h?.reparado_por || '', reparado_at: h?.reparado_at || '', reparado_hist_id: h?.reparado_hist_id || null };   // 2026-12-16: documento subido a mano
}) : []);
/** Avances (reports del día sin terminar) de una falla, del más antiguo al más nuevo. */
export const avancesDeFalla = (fallaId) => (fallaId == null ? [] : dbMec.value.filter(x => x.modo === 'REPARACION' && String(x.falla_id) === String(fallaId) && x.terminado === false).sort((a, b) => a.id - b.id));
export const textoHoras = (min) => (min ? (Math.round(min / 6) / 10).toLocaleString('es-CL') + ' h' : '0 h');
export const textoDias = (d) => (d == null ? '' : d === 0 ? 'mismo día' : d === 1 ? '1 día' : d + ' días');
/** "2/3" reparadas de un levantamiento (+ horas y días de la OT Terreno). */
export const avanceLevantamiento = (r) => {
  const l = fallasDeLevantamiento(r);
  const listas = l.filter(x => x.estado === 'REPARADO').length;
  const desde = normalizarFecha(r.fecha_falla || r.fecha) || '';
  const fin = listas === l.length && l.length ? l.map(x => String(x.reparado_at || '').slice(0, 10)).filter(Boolean).sort().pop() || hoyISO() : hoyISO();
  const dias = desde ? Math.max(0, Math.round((new Date(fin + 'T12:00:00') - new Date(desde + 'T12:00:00')) / 864e5)) : null;
  return { total: l.length, listas, enProceso: l.filter(x => x.enProceso).length, minutos: l.reduce((t, x) => t + x.minutos, 0), dias };
};

// ---------- DISPONIBILIDAD Y BORRADO DE LEVANTAMIENTOS (2026-11-18) ----------
/** Cambia la disponibilidad del equipo en memoria (la base ya la cambió la función del servidor). */
/** 2026-11-30: false = la OT Terreno no cambia la disponibilidad del equipo (el técnico usa el switch Trabajando / Fuera de servicio). */
export const OT_TERRENO_FUERA_SERVICIO = false;
export const dispLocal = (afi, disp) => { const e = dbEquipos.value.find(x => mismoAfi(x.afi, afi)); if (e && disp) e.disponibilidad = disp; if (equipoSel.value && mismoAfi(equipoSel.value.afi, afi) && disp) equipoSel.value.disponibilidad = disp; };
/** Admin: borra un levantamiento sin reparaciones (y sus fallas); devuelve la disponibilidad si lo había dejado fuera de servicio. */
export const borrarLevantamiento = async (r) => {
  if (!esSupervisorMec.value) return alert('Solo un Admin puede borrar una OT Terreno.');
  if (!confirm(`¿Borrar la OT Terreno N° ${folioOF(r)} (AFI ${r.afi}) y sus ${(r.fallas || []).length} falla(s)?\nTambién se quitan de Repuestos pedidos.`)) return false;
  try {
    const d = await sb(supabaseClient.rpc('frc_levantamiento_borrar', { p_id: r.id }));
    dbMec.value = dbMec.value.filter(x => x.id !== r.id);
    dbProblemasRef().value = dbProblemasRef().value.filter(h => String(h.intervencion_id) !== String(r.id));
    if (d) dispLocal(r.afi, d);
    if (regPanel.value && regPanel.value.id === r.id) regPanel.value = null;
    avisoApp(`OT Terreno N° ${folioOF(r)} borrada.` + (d ? ` El equipo volvió a "${d}".` : ''));
    return true;
  } catch (err) {
    const m = errMsg(err);
    alert(/frc_levantamiento_borrar|function|schema cache/i.test(m) ? SQL_FALLAS : 'No se pudo borrar: ' + m);
    return false;
  }
};

// ---------- N° DE LA OT TERRENO (2026-11-18) ----------
/** N° correlativo de una OT Terreno (OTT-1, OTT-2…). Si aún no corre el SQL, usa el id. */
export const folioOF = (r) => (r ? (r.folio_falla || (OFF.esIdProvisorio(r.id) ? 'S/N' : r.id)) : '');   // S/N = creada sin señal, aún sin número
/** Admin: cambia el N° de una OT Terreno (no se puede repetir). */
export const cambiarFolioOF = async (r) => {
  const v = prompt(`N° de la OT Terreno (ahora OTT-${folioOF(r)}):`, String(folioOF(r)));
  if (v === null) return;
  const n = Number(String(v).replace(/\D/g, ''));
  if (!(n > 0)) return alert('Escribe un número.');
  try {
    await sb(supabaseClient.rpc('frc_ot_fallas_folio', { p_id: r.id, p_folio: n }));
    r.folio_falla = n;
    dbMec.value.filter(x => String(x.levantamiento_id) === String(r.id)).forEach(x => { x.ot_fallas_folio = n; });
  } catch (err) { const m = errMsg(err); alert(/frc_ot_fallas_folio|function|schema cache/i.test(m) ? SQL_FALLAS : m); }
};

