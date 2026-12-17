// =====================================================================
// INVENTARIO AFI · Perfil de Equipo (ficha, horómetro manual, dashboard individual)
// Se abre desde cualquier módulo al hacer clic en un AFI.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { empresaDe, esFueraDeServicio, EMPRESA_TALLER, esEquipoOtros } from './inventario.mapper.js';
import { listaEmpresas } from '../../core/store.js';
import { dbIntervenciones, dbEquipos, cargarDatosDesdeSupabase, buscarEquipoPorAfi, soloEditor } from '../../core/store.js';
import { normalizarFecha, formatExcelDate, formatIsoDateForSupabase, parseIsoDate, parseNum, mismoAfi, hoyISO } from '../../core/utils.js';
import { TABLA_INVENTARIO } from './inventario.mapper.js';
import { insertarItemPrograma } from '../programas/programas.service.js';
import { selDesdeLocacion, selCompleta, selVacia, resolverSeleccion, rutaDe, textoUbicacion, rutaTexto, nombresSel, abrirNodo, googleMapsUrl, AVISO_SQL } from '../areas/areas.service.js';
import { currentTab } from '../../core/store.js';
import { esAccesorio } from './accesorios.js';   // 2026-12-17: perfil propio de accesorios (pluma, rampla, cama baja)

const { ref, computed } = Vue;

export const showPerfilEquipoModal = ref(false);
export const perfilEquipo = ref({});
/** Pestaña del perfil: resumen | historial | fallas | datos | ficha | oc */
export const perfilTab = ref('resumen');
export const TABS_PERFIL = [
  { k: 'resumen', l: 'Resumen', i: 'fa-gauge-high' },
  { k: 'ots', l: 'OT asignadas', i: 'fa-file-signature' },
  { k: 'historial', l: 'Historial', i: 'fa-wrench' },
  { k: 'estandar', l: 'Estandarización', i: 'fa-shield-halved' },   // check list de estandarización + figura 3D (2026-11-18)
  { k: 'fallas', l: 'Fallas', i: 'fa-magnifying-glass-chart' },
  { k: 'datos', l: 'Datos y ubicación', i: 'fa-truck-monster' },
  { k: 'motor', l: 'Motor y fabricante', i: 'fa-gears' },   // motor, manual y pauta del fabricante (2026-11-19)
  { k: 'ficha', l: 'Filtros y ficha', i: 'fa-filter' },
  { k: 'costos', l: 'Costo mantención', i: 'fa-sack-dollar' },
  { k: 'oc', l: 'OC y traslados', i: 'fa-file-invoice-dollar' }
];
/** AFI OTROS (documentos generales): solo pestañas Documentos e Historial. (2026-11-24) */
export const esPerfilOtros = computed(() => esEquipoOtros(perfilEquipo.value));
/** ACCESORIOS (2026-12-17): sin horómetro, estandarización, motor, filtros ni costos; con su FICHA TÉCNICA. */
export const esPerfilAccesorio = computed(() => esAccesorio(perfilEquipo.value));
export const TABS_ACCESORIO = [
  { k: 'accFicha', l: 'Ficha técnica', i: 'fa-clipboard-list' },
  { k: 'historial', l: 'Historial', i: 'fa-wrench' },
  { k: 'ots', l: 'OT asignadas', i: 'fa-file-signature' },
  { k: 'fallas', l: 'Fallas', i: 'fa-magnifying-glass-chart' },
  { k: 'datos', l: 'Datos y ubicación', i: 'fa-truck-monster' },
  { k: 'oc', l: 'OC y traslados', i: 'fa-file-invoice-dollar' }
];
export const tabsPerfil = computed(() => esPerfilOtros.value
  ? [{ k: 'ficha', l: 'Documentos', i: 'fa-folder-open' }, { k: 'historial', l: 'Historial', i: 'fa-wrench' }]
  : esPerfilAccesorio.value ? TABS_ACCESORIO : TABS_PERFIL);

// ---------- Filtros del dashboard individual ----------
export const perfilFiltroFechaInicio = ref("");
export const perfilFiltroFechaFin = ref("");
export const perfilFiltroCausa = ref("ALL");

export const resetFiltrosPerfil = () => {
  perfilFiltroFechaInicio.value = "";
  perfilFiltroFechaFin.value = "";
  perfilFiltroCausa.value = "ALL";
};

/** Causas registradas para el equipo abierto (antes listaba las de toda la flota). */
export const listaCausasEquipo = computed(() => {
  const setC = new Set();
  dbIntervenciones.value.forEach(i => {
    if (mismoAfi(i.afi, perfilEquipo.value.afi) && i.causa && i.causa !== '-') setC.add(String(i.causa).trim().toUpperCase());
  });
  return Array.from(setC).sort();
});

export const getHistorialIntervencionesFiltradoAFI = (afi) => {
  let arr = dbIntervenciones.value.filter(i => mismoAfi(i.afi, afi));
  if (perfilFiltroCausa.value !== "ALL") arr = arr.filter(i => String(i.causa || '').trim().toUpperCase() === perfilFiltroCausa.value.toUpperCase());
  if (perfilFiltroFechaInicio.value) arr = arr.filter(i => formatExcelDate(i.fecha) >= perfilFiltroFechaInicio.value);
  if (perfilFiltroFechaFin.value) arr = arr.filter(i => formatExcelDate(i.fecha) <= perfilFiltroFechaFin.value);
  return arr.sort((a, b) => parseIsoDate(b.fecha) - parseIsoDate(a.fecha));
};

export const costoTotalIntervencionesFiltradasAFI = (afi) =>
  getHistorialIntervencionesFiltradoAFI(afi).reduce((acc, curr) => acc + Number(curr.costo || 0), 0);

export const causaMasFrecuenteEquipo = (afi) => {
  const arr = getHistorialIntervencionesFiltradoAFI(afi);
  if (arr.length === 0) return 'Sin datos';
  const counts = {};
  arr.forEach(i => { const c = String(i.causa || 'S/C').trim().toUpperCase(); counts[c] = (counts[c] || 0) + 1; });
  let maxC = '', maxN = -1;
  for (const [c, n] of Object.entries(counts)) if (n > maxN) { maxN = n; maxC = c; }
  return `${maxC} (${maxN})`;
};

// ---------- Abrir / guardar ----------
let horoOriginal = { h: 0, f: '' };
let sigemaOriginal = {};   // año / chasis / motor / AFI SIGEMA al abrir (solo se envían si cambian)
export const abrirPerfilEquipo = (equipo) => {
  perfilEquipo.value = JSON.parse(JSON.stringify(equipo));
  perfilEquipo.value.fechaHorometroManual = normalizarFecha(equipo.fechaHorometroManual) || hoyISO();
  // Valores originales del horómetro manual: "Guardar perfil" solo los envía si el usuario los cambió
  horoOriginal = { h: Number(equipo.horometroActual) || 0, f: normalizarFecha(equipo.fechaHorometroManual) || '' };
  sigemaOriginal = { anio: String(equipo.anioReg ?? '').trim() ? Math.round(Number(equipo.anioReg)) : null, chasis: String(equipo.chasis || '').trim().toUpperCase() || null, n_motor: String(equipo.nMotor || '').trim().toUpperCase() || null, afi_sigema: String(equipo.afiSigema || '').trim() || null };
  perfilEquipo.value.empresaArriendo = empresaDe(equipo);
  perfilEquipo.value.sel = selDesdeLocacion(equipo.locacionId);   // Empresa → Área → Sector → Locación (módulo Áreas)
  resetFiltrosPerfil();
  perfilTab.value = esEquipoOtros(equipo) ? 'ficha' : esAccesorio(equipo) ? 'accFicha' : 'resumen';
  perfilAsignacionFechaInicio.value = ''; perfilAsignacionFechaFin.value = '';
  showPerfilEquipoModal.value = true;
};

export const verDetallePorAfiString = (afiStr) => {
  const eq = buscarEquipoPorAfi(afiStr);
  if (eq) abrirPerfilEquipo(eq);
  else alert(`El AFI ${afiStr} no existe en el inventario.`);
};

export const guardarPerfilEquipo = async () => {
  if (!soloEditor()) return;
  const p = perfilEquipo.value;
  const sel = p.sel;
  if (sel && !selVacia(sel) && !selCompleta(sel)) return alert("Completa la ubicación: Empresa → Área → Sector → Locación (o elige \"➕ Crear nueva…\" y escribe el nombre).");
  // Crea la empresa / área / locación nueva si corresponde
  let locId = null;
  if (sel && selCompleta(sel)) {
    try { locId = await resolverSeleccion(sel); }
    catch (err) { return alert("No se pudo crear la locación: " + errMsg(err)); }
  }
  const ruta = rutaDe(locId);
  const empresaTxt = ruta.empresa ? ruta.empresa.nombre : String(p.empresaArriendo || '').trim().toUpperCase();
  const payload = {
    afi: String(p.afi || '').trim(),
    tipo: p.tipo, marca: p.marca, modelo: p.modelo,
    ubicacion: locId ? textoUbicacion(locId) : p.ubicacion,
    disponibilidad: p.disponibilidad, gps: p.gps, imei_gps: p.imei_gps,
    empresa_arriendo: empresaTxt || null,   // 2026-11-18: Fuera de Servicio ya no fuerza TALLER FRC
    frecuencia_mantencion: Math.round(parseNum(p.frecuenciaMantencion)) || 250
  };
  // Año, chasis, motor y AFI SIGEMA (2026-11-30 · columnas de sql/sigema_inventario.sql): solo si se cambiaron
  const datosSigema = { anio: String(p.anioReg ?? '').trim() ? Math.round(parseNum(p.anioReg)) : null, chasis: String(p.chasis || '').trim().toUpperCase() || null, n_motor: String(p.nMotor || '').trim().toUpperCase() || null, afi_sigema: String(p.afiSigema || '').trim() || null };
  const origSigema = sigemaOriginal || {};
  Object.keys(datosSigema).forEach(k => { if (String(datosSigema[k] ?? '') !== String(origSigema[k] ?? '')) payload[k] = datosSigema[k]; });
  // Horómetro manual: solo si el usuario lo modificó (así guardar la ubicación u otros datos no lo pisa)
  const hNuevo = parseNum(p.horometroActual), fNueva = normalizarFecha(p.fechaHorometroManual) || '';
  if (hNuevo !== horoOriginal.h || (fNueva !== horoOriginal.f && hNuevo > 0)) {
    payload.horometroactual = hNuevo;
    payload.fecha_horometro_manual = formatIsoDateForSupabase(p.fechaHorometroManual);
  }
  // Solo se envía locacion_id si se eligió una o si se quitó la que tenía (así funciona aunque falte sql/areas.sql)
  if (locId || p.locacionId != null) payload.locacion_id = locId;
  if (!payload.afi) return alert("El AFI no puede quedar vacío.");
  try {
    await sb(supabaseClient.from(TABLA_INVENTARIO).update(payload).eq('id', p.id));
  } catch (err) {
    if (/locacion_id/i.test(errMsg(err))) return alert(AVISO_SQL);
    if (/chasis|n_motor|afi_sigema/i.test(errMsg(err))) return alert("Faltan las columnas de chasis / motor en BD_INVENTARIO. Ejecuta en Supabase → SQL Editor el archivo sql/sigema_inventario.sql.");
    if (/empresa_arriendo/i.test(errMsg(err))) return alert("Falta la columna 'empresa_arriendo' en BD_INVENTARIO. Ejecuta en Supabase → SQL Editor el archivo sql/empresa_arriendo.sql:\n\nALTER TABLE public.\"BD_INVENTARIO\" ADD COLUMN IF NOT EXISTS empresa_arriendo text;\nNOTIFY pgrst, 'reload schema';");
    return alert("Error al guardar el perfil: " + errMsg(err));
  }
  await cargarDatosDesdeSupabase(['inventario']);
  showPerfilEquipoModal.value = false;
  alert("¡Perfil guardado correctamente!");
};

// ---------- Ubicación (módulo Áreas) ----------
export { rutaTexto, googleMapsUrl };
/** Empresa que sale de la selección Empresa → Área → Sector → Locación del perfil ('' si no hay). */
export const empresaDeSelPerfil = computed(() => {
  const sel = perfilEquipo.value?.sel;
  return sel ? nombresSel(sel).empresa : '';
});
/** Abre el módulo Áreas en la locación del equipo. */
export const verLocacionEnAreas = (locId) => {
  showPerfilEquipoModal.value = false;
  currentTab.value = 'areas';
  abrirNodo(locId);
};

// ---------- Actualizar solo horómetro / fecha / frecuencia (sin cerrar el perfil) ----------
export const actualizandoHorometro = ref(false);
export const actualizarHorometroPerfil = async () => {
  if (!soloEditor()) return;
  const p = perfilEquipo.value;
  const h = parseNum(p.horometroActual);
  if (!(h > 0)) return alert("Ingresa el horómetro tomado (mayor a 0).");
  if (!p.fechaHorometroManual) return alert("Ingresa la fecha del horómetro.");
  const hMant = Number(p.horometros?.hUltimaMant) || 0;
  if (hMant > 0 && h < hMant && !confirm(`El horómetro ingresado (${h}h) es MENOR que la última mantención (${hMant}h). ¿Guardar de todas formas?`)) return;
  actualizandoHorometro.value = true;
  try {
    await sb(supabaseClient.from(TABLA_INVENTARIO).update({
      horometroactual: h,
      fecha_horometro_manual: formatIsoDateForSupabase(p.fechaHorometroManual),
      frecuencia_mantencion: Math.round(parseNum(p.frecuenciaMantencion)) || 250
    }).eq('id', p.id));
    await cargarDatosDesdeSupabase(['inventario']);
    // Refresca los cálculos del perfil abierto sin perder lo que se está editando
    const eq = dbEquipos.value.find(e => e.id === p.id);
    if (eq) p.horometros = JSON.parse(JSON.stringify(eq.horometros || {}));
  } catch (err) {
    alert("Error al actualizar horómetro: " + errMsg(err));
  } finally {
    actualizandoHorometro.value = false;
  }
};

// ---------- Asignación a programa desde el perfil ----------
export const perfilAsignacionProgId = ref('');
export const perfilAsignacionTipo = ref('Reparación');
export const perfilAsignacionNave = ref('NAVE 1');
export const perfilAsignacionCondicion = ref('Arriendo');
export const perfilAsignacionFechaInicio = ref('');
export const perfilAsignacionFechaFin = ref('');

export const guardarAsignacionDesdePerfil = async () => {
  if (!soloEditor()) return;
  if (!perfilAsignacionProgId.value || !perfilAsignacionFechaInicio.value) return alert("Selecciona programa y fecha de inicio.");
  try {
    await insertarItemPrograma({
      programa_id: perfilAsignacionProgId.value,
      afi: perfilEquipo.value.afi,
      tipo: perfilAsignacionTipo.value,
      nave: perfilAsignacionNave.value,
      condicion: perfilAsignacionCondicion.value,
      fechaInicio: perfilAsignacionFechaInicio.value,
      fechaFin: perfilAsignacionFechaFin.value
    });
    alert("¡Equipo asignado al programa con éxito!");
    perfilAsignacionFechaInicio.value = ''; perfilAsignacionFechaFin.value = '';
  } catch (err) {
    alert("Error al asignar equipo: " + errMsg(err));
  }
};

// ---------- Empresa arrendada ----------
export { listaEmpresas, EMPRESA_TALLER, esFueraDeServicio };
/** Al cambiar la disponibilidad (2026-11-18): ya no cambia la empresa; Fuera de Servicio puede quedar en terreno. */
export const alCambiarDisponibilidadPerfil = () => {};
