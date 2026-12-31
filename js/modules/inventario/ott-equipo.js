// =====================================================================
// PERFIL DEL EQUIPO · OT TERRENO (OTT-N) DEL EQUIPO (2026-12-30)
// Una sola carga para el aviso de arriba, la pestaña "OT asignadas" y su contador.
// Trae TODAS las OT Terreno del equipo (abiertas y completas) con el estado de sus fallas.
// Datos: bd_mec_intervenciones (modo INSPECCION) + bd_taller_problemas (sus fallas).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
import { mismoAfi } from '../../core/utils.js';

const { ref } = Vue;
const ABIERTAS = ['PENDIENTE', 'AGREGADO'];

const datos = ref({ afi: null, lista: [] });
export const cargandoOTT = ref(false);
export const errorOTT = ref('');
let turno = 0;   // si se cambia de equipo mientras carga, manda la última

/** OT Terreno del equipo cargado: abiertas primero, luego la más nueva. */
export const ottDelEquipo = (afi) => (mismoAfi(datos.value.afi, afi) ? datos.value.lista : []);
export const ottAbiertasDelEquipo = (afi) => ottDelEquipo(afi).filter(o => o.abiertas.length);

export const cargarOTTEquipo = async (afi) => {
  const t = ++turno, clave = String(afi ?? '').trim();
  if (!mismoAfi(datos.value.afi, clave)) datos.value = { afi: clave, lista: [] };
  errorOTT.value = '';
  if (!clave) { cargandoOTT.value = false; return; }
  cargandoOTT.value = true;
  try {
    const prob = (await sb(supabaseClient.from(TABLAS.TALLER_PROBLEMAS).select('id,afi,descripcion,sistema,estado,intervencion_id')
      .ilike('afi', clave).not('intervencion_id', 'is', null)) || []).filter(p => mismoAfi(p.afi, clave));
    const ids = [...new Set(prob.filter(p => ABIERTAS.includes(p.estado)).map(p => p.intervencion_id))];
    const cols = 'id,afi,modo,folio_falla,fecha,fecha_falla,fallas,horometro';
    const levs = (await sb(supabaseClient.from(TABLAS.MEC_INTERVENCIONES).select(cols).ilike('afi', clave).eq('modo', 'INSPECCION')) || []).filter(l => mismoAfi(l.afi, clave));
    const faltan = ids.filter(id => !levs.some(l => String(l.id) === String(id)));   // con fallas abiertas del equipo aunque la OT tenga otro AFI o modo
    if (faltan.length) levs.push(...(await sb(supabaseClient.from(TABLAS.MEC_INTERVENCIONES).select(cols).in('id', faltan)) || []));
    if (t !== turno) return;
    const lista = levs.map(l => {
      const suyas = prob.filter(p => String(p.intervencion_id) === String(l.id));
      const fallas = suyas.length ? suyas : (l.fallas || []);
      return { id: l.id, folio: l.folio_falla || l.id, fecha: l.fecha_falla || l.fecha, fallas, lectura: { afi: clave, fecha: l.fecha, horometro: l.horometro },   // horómetro al levantar la falla
        total: (l.fallas || []).length || suyas.length,
        reparadas: suyas.filter(p => p.estado === 'REPARADO').length,
        abiertas: suyas.filter(p => ABIERTAS.includes(p.estado)) };
    }).sort((a, b) => (Boolean(b.abiertas.length) - Boolean(a.abiertas.length)) || String(b.fecha).localeCompare(String(a.fecha)) || (b.id - a.id));
    datos.value = { afi: clave, lista };
  } catch (e) {
    if (t === turno) errorOTT.value = errMsg(e);
    console.warn('[Perfil] OT Terreno del equipo', e);
  } finally { if (t === turno) cargandoOTT.value = false; }
};
