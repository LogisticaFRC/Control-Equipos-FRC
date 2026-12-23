// =====================================================================
// INVENTARIO AFI · Conversión fila Supabase (BD_INVENTARIO) -> objeto de la app
// =====================================================================
import { normalizarClave } from '../../core/utils.js';

import { TABLAS } from '../../core/tablas.js';
export const TABLA_INVENTARIO = TABLAS.INVENTARIO;

export const mapEquipo = (item) => ({
  id: item.id,
  afi: String(item.afi || ''),
  tipo: String(item.tipo || ''),
  marca: String(item.marca || ''),
  modelo: String(item.modelo || ''),
  ubicacion: String(item.ubicacion || ''),
  locacionId: item.locacion_id ?? null,          // módulo ÁREAS (Empresa → Área → Locación)
  empresaArriendo: String(item.empresa_arriendo || '').trim().toUpperCase(),
  disponibilidad: normalizarClave(item.disponibilidad),
  anio: item.anio || 2023,
  anioReg: item.anio ?? '',                      // año tal cual está guardado (vacío si no tiene) · 2026-11-30
  chasis: String(item.chasis || ''),             // N° de chasis (SIGEMA, sql/sigema_inventario.sql)
  nMotor: String(item.n_motor || ''),            // N° de motor (SIGEMA)
  afiSigema: String(item.afi_sigema || ''),      // AFI en SIGEMA (camiones: en la web están por patente)
  horometroActual: Number(item.horometroactual || 0),
  fechaHorometroManual: item.fecha_horometro_manual || '',
  frecuenciaMantencion: Number(item.frecuencia_mantencion) || 250,
  gps: item.gps || 'Sin GPS',
  imei_gps: item.imei_gps || '',
  foto: item.foto || '',
  categoria: String(item.categoria || '').toUpperCase(),   // 2026-12-17: ACCESORIO / EQUIPO (a mano; si no, por el tipo)
  montadoEn: String(item.montado_en || '').toUpperCase(),
  uso: String(item.uso || '').toUpperCase(),   // 2026-12-23: ARRIENDO / PROPIO (sql/inventario_uso.sql; vacío = según el tipo)
  ficha: item.ficha && typeof item.ficha === 'object' ? item.ficha : {},   // 2026-12-17: ficha técnica del accesorio (pluma: capacidad, alcance…)  // 2026-12-17: accesorio montado en el camión (AFI / patente)
  horometros: null
});

// ---------- Vehículos (AFI = PATENTE "XXXX-XX") ----------
/** Un equipo es VEHÍCULO si su AFI es una patente con formato XXXX-XX (ej. "RTZK-45"). Van al módulo Vehículos. */
const RE_PATENTE = /^[A-Z0-9]{4}-[A-Z0-9]{2}$/;
export const esPatente = (v) => {
  const s = String(v || '').trim().toUpperCase().replace(/\s+/g, '');
  return RE_PATENTE.test(s) && /[A-Z]/.test(s);
};
export const esVehiculo = (e) => esPatente(e?.afi);
/** 2026-11-24: AFI "OTROS" = ficha para documentos generales (inducciones, etc.). Sale en el listado de equipos,
 *  pero NO cuenta en KPI ni en Dashboard. (No confundir con AFI "OTRO" de Movimientos = subarrendados.) */
export const esEquipoOtros = (e) => String(e?.afi || '').trim().toUpperCase() === 'OTROS';
/** "rtzk45" / "RTZK 45" / "rtzk-45" → "RTZK-45" (si no calza con el formato, se devuelve en mayúsculas). */
export const normalizarPatente = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 6 ? `${s.slice(0, 4)}-${s.slice(4)}` : String(v || '').trim().toUpperCase();
};

// ---------- Empresa arrendada ----------
/** 2026-11-18: un equipo FUERA DE SERVICIO ya NO pasa solo a "TALLER FRC" (puede repararse en terreno). */
export const EMPRESA_TALLER = 'TALLER FRC';
export const esFueraDeServicio = (e) => normalizarClave(e?.disponibilidad) === 'Fuera de Servicio';
/** Empresa a mostrar: la del inventario o, si está vacía, la del último movimiento. */
export const empresaDe = (e) => {
  if (!e) return '';
  return e.empresaArriendo || e.empresaUltimoMov || '';
};
