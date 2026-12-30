// =====================================================================
// ANÁLISIS DE FALLAS · PREDICTIVO (2026-12-02)
//  1) Acciones directas desde cada recomendación: Ver equipo · Crear OT predictiva · Enviar inspección a la app
//  2) Inspección predictiva A LA MEDIDA: checklist con lo que más le falla a ESE equipo (piezas, sistemas,
//     mantención vencida…). Se guarda en bd_predictivo (sql/predictivo.sql) y le aparece al técnico en la
//     ficha del equipo (mecanicos/predictivo-equipo.view.js). Desde 2026-12-30 es SOLO revisión: ticket por punto,
//     una firma y un solo report en el Historial (no abre fallas).
//  4) Próxima falla estimada: con el tiempo medio entre fallas (días y, si hay horómetro, horas) y lo que
//     lleva desde la última → semáforo "ya debería haber fallado / pronto / ok" y fecha estimada.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbEquipos, usuarioActivo, currentTab, soloEditor } from '../../core/store.js';
import { sumarDiasISO, hoyISO, mismoAfi } from '../../core/utils.js';
import { analisisFallas, recomendaciones } from './fallas.service.js';

const { ref, computed } = Vue;
export const TABLA_PRED = 'bd_predictivo';
export const SQL_PRED = 'Falta ejecutar sql/predictivo.sql en Supabase (SQL Editor → Run).';
const quien = () => (usuarioActivo.value && (usuarioActivo.value.nombre || usuarioActivo.value.usuario)) || '';
const eqDe = (afi) => dbEquipos.value.find(e => mismoAfi(e.afi, afi));
export const rankDe = (afi) => analisisFallas.value.equiposRank.find(e => mismoAfi(e.afi, afi));

// ---------- 4) PRÓXIMA FALLA ESTIMADA ----------
export const verTodasProx = ref(false);
export const proximaFalla = computed(() => {
  const lista = analisisFallas.value.lista;
  return analisisFallas.value.equiposRank.map(e => {
    const xs = lista.filter(x => mismoAfi(x.afi, e.afi) && x.cat.key !== 'SERVICIO');
    if (xs.length < 3 || !e.mtbf || e.diasDesdeUltima == null) return null;
    const eq = eqDe(e.afi);
    const pct = e.diasDesdeUltima / e.mtbf;
    // en horas (si los registros tienen horómetro): promedio entre fallas y horas desde la última
    const conH = xs.map(x => Number(x.r.horometro) || 0).filter(h => h > 0).sort((a, b) => a - b);
    const difs = []; for (let i = 1; i < conH.length; i++) { const d = conH[i] - conH[i - 1]; if (d > 0 && d < 20000) difs.push(d); }
    const mtbfH = difs.length >= 2 ? Math.round(difs.reduce((s, d) => s + d, 0) / difs.length) : null;
    const hHoy = Number(eq?.horometros?.hAprox) || 0, hUlt = conH.length ? conH[conH.length - 1] : 0;
    const hDesde = mtbfH && hHoy && hUlt && hHoy >= hUlt ? Math.round(hHoy - hUlt) : null;
    const pctH = mtbfH && hDesde != null ? hDesde / mtbfH : null;
    const p = Math.max(pct, pctH ?? 0);
    const nivel = p >= 1 ? 'VENCIDA' : p >= 0.75 ? 'PRONTO' : 'OK';
    return {
      afi: e.afi, tipo: e.tipo, marca: e.marca, modelo: e.modelo, estado: eq?.disponibilidad || '', ubicacion: eq?.ubicacion || '',
      n: xs.length, mtbf: e.mtbf, dias: e.diasDesdeUltima, diasRest: Math.round(e.mtbf - e.diasDesdeUltima),
      fechaEst: sumarDiasISO(e.ultima, e.mtbf), ultima: e.ultima, mtbfH, hDesde, hRest: mtbfH && hDesde != null ? mtbfH - hDesde : null,
      pct: p, nivel, catTop: e.catTop, piezaTop: e.piezaTop
    };
  }).filter(Boolean).sort((a, b) => b.pct - a.pct);
});
export const proximaVisible = computed(() => proximaFalla.value.filter(x => verTodasProx.value || x.nivel !== 'OK'));
export const NIVEL_PROX = {
  VENCIDA: { label: 'Ya debería haber fallado', cls: 'bg-rose-50 border-rose-300', badge: 'bg-rose-600 text-white', barra: 'bg-rose-600' },
  PRONTO: { label: 'Falla próxima', cls: 'bg-amber-50 border-amber-300', badge: 'bg-amber-500 text-white', barra: 'bg-amber-500' },
  OK: { label: 'En plazo', cls: 'bg-white border-slate-200', badge: 'bg-emerald-600 text-white', barra: 'bg-emerald-500' }
};
export const proximaDe = (afi) => proximaFalla.value.find(x => mismoAfi(x.afi, afi));

// ---------- 2) CHECKLIST A LA MEDIDA ----------
const capital = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export const puntosSugeridos = (afi) => {
  const e = rankDe(afi), eq = eqDe(afi), pts = [];
  const add = (texto, detalle = '') => { if (!pts.some(p => p.texto.toLowerCase() === texto.toLowerCase())) pts.push({ texto, detalle }); };
  (e?.piezas || []).slice(0, 5).forEach(pz => add(`Revisar ${pz.label.toLowerCase()}`, `Falló ${pz.n} ${pz.n === 1 ? 'vez' : 'veces'}${pz.motivoTop ? ' · sobre todo ' + pz.motivoTop.label.toLowerCase() : ''}`));
  (e?.cats || []).filter(c => !['SERVICIO', 'OTROS'].includes(c.key)).slice(0, 3).forEach(c => add(`Inspeccionar sistema ${c.label.toLowerCase()}`, `${c.n} falla(s) · ${c.pct}% de sus fallas`));
  (e?.ejemplosRep || []).slice(-2).forEach(r => add(`Verificar reparación anterior en ${r.cat.label.toLowerCase()}`, `Volvió a fallar a los ${r.dias} días`));
  const h = eq?.horometros;
  if (h && h.horasFaltantes <= 0) add('Revisar niveles, filtros y aceite', `Mantención por horómetro vencida (${Math.abs(Math.round(h.horasFaltantes))} h)`);
  add('Revisar fugas (aceite, refrigerante, combustible, hidráulico)');
  add('Revisar cableado, conexiones y tableros (sueltos, sulfatados, recalentados)');
  add('Prueba de funcionamiento con carga (ruidos, vibración, temperatura)');
  return pts.map((p, i) => ({ n: i + 1, ...p, texto: capital(p.texto) }));
};

/** Modal "Inspección predictiva": se revisan / editan los puntos antes de enviarlos a la app. */
export const predForm = ref(null);
export const enviandoPred = ref(false);
export const abrirPredictivo = (afi) => {
  if (!soloEditor()) return;
  const eq = eqDe(afi) || { afi };
  const r = recomendaciones.value.find(x => mismoAfi(x.afi, afi));
  predForm.value = { afi: eq.afi, tipo: eq.tipo || r?.tipo || '', marca: eq.marca || '', modelo: eq.modelo || '', puntos: puntosSugeridos(afi), nota: r ? r.acciones.slice(0, 2).join(' ') : '', prioridad: r ? r.nivel : 'MEDIO' };
};
export const agregarPunto = () => { predForm.value.puntos.push({ n: predForm.value.puntos.length + 1, texto: '', detalle: '' }); };
export const quitarPunto = (i) => { predForm.value.puntos.splice(i, 1); predForm.value.puntos.forEach((p, k) => { p.n = k + 1; }); };
export const pendientesPred = ref([]);   // inspecciones predictivas pendientes (para marcar "ya enviada")
export const cargarPendientesPred = async () => {
  try { pendientesPred.value = await sb(supabaseClient.from(TABLA_PRED).select('id,afi,estado,created_at').eq('estado', 'PENDIENTE')) || []; } catch (_) { pendientesPred.value = []; }
};
export const predPendienteDe = (afi) => pendientesPred.value.find(p => mismoAfi(p.afi, afi));
export const enviarPredictivo = async () => {
  const f = predForm.value;
  const puntos = f.puntos.filter(p => String(p.texto).trim()).map((p, i) => ({ n: i + 1, texto: String(p.texto).trim(), detalle: String(p.detalle || '').trim() }));
  if (!puntos.length) return alert('Agrega al menos un punto a revisar.');
  enviandoPred.value = true;
  try {
    const [fila] = await sb(supabaseClient.from(TABLA_PRED).insert([{ afi: f.afi, puntos, nota: String(f.nota || '').trim() || null, prioridad: f.prioridad, estado: 'PENDIENTE', creado_por: quien() }]).select());
    pendientesPred.value = [...pendientesPred.value, fila];
    predForm.value = null;
    alert(`Revisión enviada: le aparece al técnico como check list en la ficha del AFI ${f.afi} (app de técnicos).`);
  } catch (e) { alert((/bd_predictivo|schema cache|does not exist/i.test(errMsg(e)) ? SQL_PRED + '\n\n' : '') + 'No se pudo enviar: ' + errMsg(e)); }
  finally { enviandoPred.value = false; }
};

// ---------- 1) ACCIONES DIRECTAS ----------
export const verEquipo = async (afi) => {
  const { abrirPerfilEquipo } = await import('../inventario/perfil.service.js');
  const eq = eqDe(afi);
  if (eq) abrirPerfilEquipo(eq); else alert(`El AFI ${afi} no está en el inventario.`);
};
/** Abre el módulo OT con una OT nueva PREDICTIVA ya llenada: AFI, equipo y las actividades sugeridas (el folio se revisa y se guarda). */
export const crearOTPredictiva = async (afi) => {
  const O = await import('../ot/ot.service.js');
  O.nuevaOT(afi);
  const ot = O.otActual.value;
  if (!ot) return;
  ot.tipo_mantencion = 'PREDICTIVA';
  if (!ot.folio) ot.folio = O.folioSugerido.value;
  const r = recomendaciones.value.find(x => mismoAfi(x.afi, afi));
  const acts = [...puntosSugeridos(afi).map(p => p.texto + (p.detalle ? ` (${p.detalle})` : '')), ...(r ? r.acciones : [])];
  [...new Set(acts)].slice(0, ot.actividades.length).forEach((t, i) => { ot.actividades[i].descripcion = t; });
  O.vistaOT.value = 'REPARACION';
  currentTab.value = 'ot';
};
export const hoyTxt = () => hoyISO();
