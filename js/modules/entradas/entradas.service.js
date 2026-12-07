// =====================================================================
// ENTRADAS Y SALIDAS DE EQUIPOS (2026-12-07)
// Registro con 4 fotos obligatorias + fotos extra con título, estado (Disponible / Fuera de servicio),
// lugar de origen / destino, horómetro y observación. Lo llenan los técnicos (taller y terreno) desde
// la app y Operaciones desde la web. Tabla bd_entradas_salidas (sql/entradas_salidas.sql).
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { usuarioActivo, dbEquipos } from '../../core/store.js';
import { mismoAfi, limpiarAfi, formatDateForDisplay } from '../../core/utils.js';

const { ref } = Vue;
export const TABLA_ES = 'bd_entradas_salidas';
export const SQL_ES = 'Falta ejecutar sql/entradas_salidas.sql en Supabase (tabla bd_entradas_salidas).';
export const FOTOS_OBLIGATORIAS = ['Frontal', 'Trasera', 'Lateral izquierdo', 'Lateral derecho'];
export const MAX_EXTRAS = 8;
export const ESTADOS_ES = { DISPONIBLE: { t: 'Disponible', cls: 'bg-emerald-100 text-emerald-800' }, FUERA_SERVICIO: { t: 'Fuera de servicio', cls: 'bg-rose-100 text-rose-700' } };
export const TIPOS_ES = { ENTRADA: { t: 'Entrada', icon: 'fa-right-to-bracket', cls: 'bg-sky-100 text-sky-800' }, SALIDA: { t: 'Salida', icon: 'fa-right-from-bracket', cls: 'bg-amber-100 text-amber-800' } };

export const dbES = ref([]);
export const cargandoES = ref(false);
export const faltaTablaES = ref(false);
let ultimaCarga = 0;
export const cargarES = async (forzar = false) => {
  if (!forzar && Date.now() - ultimaCarga < 60000 && dbES.value.length) return;
  ultimaCarga = Date.now(); cargandoES.value = true;
  try { dbES.value = (await sb(supabaseClient.from(TABLA_ES).select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(1000))) || []; faltaTablaES.value = false; }
  catch (e) { if (/bd_entradas_salidas|relation|schema cache|does not exist/i.test(errMsg(e))) faltaTablaES.value = true; }
  finally { cargandoES.value = false; }
};
const quien = () => { const u = usuarioActivo.value; return (u && (u.nombre || u.usuario)) || ''; };
const hoy = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ahoraHM = () => new Date().toTimeString().slice(0, 5);

export const nuevoRegistroES = (eq = null, tipo = 'ENTRADA') => ({
  tipo, afi: eq ? eq.afi : '', fecha: hoy(), hora: ahoraHM(), estado: 'DISPONIBLE', lugar: '', horometro: '',
  observacion: '', fotos: FOTOS_OBLIGATORIAS.map(t => ({ titulo: t, url: '', fija: true })), tecnico: quien()
});
/** Sube una foto (comprimida) y la deja en f.url. */
export const subirFotoES = async (afi, f, file) => {
  const { comprimirImagen } = await import('../inventario/fotos-equipo.js');
  // 2026-12-07: foto 1280 px (detalle y PDF) + miniatura 320 px (tabla y dashboard) → menos almacenamiento y egress
  const [blob, mini] = await Promise.all([comprimirImagen(file, 1280, 0.8), comprimirImagen(file, 320, 0.7)]);
  const base = `entradas_salidas/${limpiarAfi(afi || 'SIN-AFI').replace(/[^\w-]/g, '')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const subir = (n, b) => subirArchivoStorage(n, new File([b], n.split('/').pop(), { type: 'image/jpeg' }));
  const [u, m] = await Promise.all([subir(base + '.jpg', blob), subir(base + '_m.jpg', mini)]);
  f.url = u; f.mini = m;
};
export const validarES = (r) => {
  if (!r.afi) return 'Elige el equipo (AFI).';
  if (!r.fecha) return 'Falta la fecha.';
  const faltan = r.fotos.filter(f => f.fija && !f.url).map(f => f.titulo);
  if (faltan.length) return 'Faltan las fotos obligatorias: ' + faltan.join(', ') + '.';
  if (r.fotos.some(f => !f.fija && f.url && !String(f.titulo || '').trim())) return 'Pon un título a cada foto extra.';
  if (!String(r.tecnico || '').trim()) return 'Escribe quién registra.';
  return '';
};
export const guardarES = async (r) => {
  const eq = dbEquipos.value.find(e => mismoAfi(e.afi, r.afi)) || {};
  const fila = {
    tipo: r.tipo, afi: limpiarAfi(r.afi), equipo: eq.tipo || null, marca: eq.marca || null, modelo: eq.modelo || null,
    fecha: r.fecha, hora: r.hora || null, estado: r.estado, lugar: String(r.lugar || '').trim() || null,
    horometro: r.horometro === '' || r.horometro == null ? null : Number(String(r.horometro).replace(',', '.')),
    observacion: String(r.observacion || '').trim() || null,
    fotos: r.fotos.filter(f => f.url).map(f => ({ titulo: String(f.titulo || '').trim(), url: f.url, mini: f.mini || null, fija: Boolean(f.fija) })),
    registrado_por: String(r.tecnico || '').trim() || quien(), cargo: (usuarioActivo.value && usuarioActivo.value.cargo) || null
  };
  try { const [n] = await sb(supabaseClient.from(TABLA_ES).insert([fila]).select()); dbES.value = [n || fila, ...dbES.value]; return n || fila; }
  catch (e) { throw new Error(/bd_entradas_salidas|relation|schema cache/i.test(errMsg(e)) ? SQL_ES : errMsg(e)); }
};
export const eliminarES = async (r) => {
  if (!confirm(`¿Eliminar el registro de ${r.tipo === 'ENTRADA' ? 'entrada' : 'salida'} del AFI ${r.afi} (${formatDateForDisplay(r.fecha)})?`)) return;
  try { await sb(supabaseClient.from(TABLA_ES).delete().eq('id', r.id)); dbES.value = dbES.value.filter(x => x.id !== r.id); }
  catch (e) { alert('No se pudo eliminar: ' + errMsg(e)); }
};

// ---------- PDF del registro (formato FRC) ----------
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const descargarPDFES = async (r) => {
  const t = TIPOS_ES[r.tipo] || TIPOS_ES.ENTRADA, es = ESTADOS_ES[r.estado] || { t: r.estado };
  const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'icons/logo-frc-neon.png';
  const dato = (l, v) => `<div class="d"><small>${l}</small><b>${esc(v || '—')}</b></div>`;
  const fotos = (r.fotos || []).map(f => `<div class="ft"><div class="ph"><img crossorigin="anonymous" src="${esc(f.url)}"></div><div>${esc(f.titulo)}</div></div>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:0;font-size:12px}.hoja{width:746px;margin:0 auto}
    .hd{background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:4px solid #35ff69;border-radius:6px}.hd img{height:40px;width:133px;display:block}.hd b{font-size:20px;display:block;text-align:right}.hd span{font-size:9px;letter-spacing:2px;color:#94a3b8;text-transform:uppercase}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:12px 0}.d{border:1px solid #e2e8f0;border-radius:6px;padding:5px 8px 9px;background:#f8fafc}.d small{display:block;font-size:8px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:700}.d b{font-size:13px}
    .est{display:inline-block;padding:2px 10px 5px;border-radius:10px;font-weight:700;color:#fff;background:${r.estado === 'DISPONIBLE' ? '#16a34a' : '#dc2626'}}
    h3{font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:12px 0 6px;color:#0f172a}.ob{border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px 10px;min-height:40px;white-space:pre-wrap}
    .fs{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ft{border:1px solid #cbd5e1;border-radius:6px;overflow:hidden}.ft .ph{height:230px;overflow:hidden;background:#e2e8f0;display:flex;align-items:center;justify-content:center}.ft img{max-width:100%;max-height:230px;width:auto;height:auto;display:block}.ft div{background:#0f172a;color:#fff;font-weight:700;padding:3px 8px 7px;font-size:11px}
    .pie{margin-top:10px;font-size:9px;color:#94a3b8;display:flex;justify-content:space-between}</style></head><body><div class="hoja">
    <div class="hd"><img src="${logo}" onerror="this.style.display='none'"><div><span>Operaciones · Registro de equipos</span><b>${r.tipo === 'ENTRADA' ? 'INGRESO' : 'SALIDA'} DE EQUIPO · AFI ${esc(r.afi)}</b></div></div>
    <div class="g">${dato('Equipo', [r.equipo, r.marca, r.modelo].filter(Boolean).join(' '))}${dato('Fecha', formatDateForDisplay(r.fecha) + (r.hora ? ' · ' + String(r.hora).slice(0, 5) : ''))}<div class="d"><small>Estado</small><span class="est">${esc(es.t)}</span></div>
      ${dato(r.tipo === 'ENTRADA' ? 'Viene de' : 'Va a', r.lugar)}${dato('Horómetro', r.horometro != null && r.horometro !== '' ? r.horometro + ' h' : '')}${dato('Registrado por', r.registrado_por + (r.cargo ? ' · ' + r.cargo : ''))}</div>
    <h3>Observación</h3><div class="ob">${esc(r.observacion || 'Sin observaciones')}</div>
    <h3>Fotos (${(r.fotos || []).length})</h3><div class="fs">${fotos}</div>
    <div class="pie"><span>Fast Rental Chile · ${t.t} de equipo N° ${esc(r.id || '')}</span><span>Generado ${new Date().toLocaleString('es-CL')}</span></div></div></body></html>`;
  const { descargarPDFHtml } = await import('../../core/pdf-html.js');
  await descargarPDFHtml(html, `${r.tipo === 'ENTRADA' ? 'Ingreso' : 'Salida'}_AFI_${r.afi}_${r.fecha}.pdf`.replace(/[^\w.-]+/g, '_'), { vertical: true });
};
