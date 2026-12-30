// =====================================================================
// APP TÉCNICOS · INSPECCIÓN (SOLO VISUAL) · 2026-11-27
// Breve: Datos → Inspección (descripción, ¿algo por realizar que no sea falla? + lista, tiempo) → Firmas.
// Sin ART ni bloqueo (solo se mira el equipo). Se guarda en bd_mec_intervenciones con tipo = 'INSPECCION';
// los ítems por realizar van en la columna fallas (jsonb) como [{ n, descripcion, categoria, foto }].
// =====================================================================
export const CATEGORIAS_HALLAZGO = ['ESTÉTICO', 'LIMPIEZA / ASEO', 'PINTURA', 'SEÑALÉTICA / ROTULACIÓN', 'ORDEN', 'OTRO'];
export const hallazgoVacio = () => ({ descripcion: '', categoria: '', foto: '' });

const V = '#0f7a3d', VO = '#1f4d3a';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fecha = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : esc(iso); };
const firmaImg = (src, h = 30) => (src ? `<img src="${src}" style="height:${h}px;max-width:100%;object-fit:contain">` : '');
const td = 'border:1px solid #333;padding:1px 5px 4px;font-size:10px';
const th = `border:1px solid #333;padding:1px 5px 4px;font-size:10px;background:${V};color:#fff;font-weight:800`;
const durTxt = (min) => (min == null ? '' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + (min % 60) + ' min' : ''}`);

// ---------- REVISIÓN (CHECK LIST) pedida por Operaciones (2026-12-30) ----------
// Se guarda como tipo 'INSPECCION' con pauta.revision = { id, nota, creado_por } y pauta.checks = [{ n, texto, detalle, ok, obs }].
/** ¿El report (o el formulario) es una revisión con check list? */
export const esRevision = (r) => Boolean(r && r.tipo === 'INSPECCION' && (r.revision || (r.pauta && r.pauta.revision)));
/** Nombre para listas y títulos. */
export const nombreInspeccion = (r) => (esRevision(r) ? 'Revisión (check list)' : 'Inspección visual');

/** Hoja PDF de la revisión: todos los puntos con ticket y las firmas en UNA hoja.
 *  El motivo de cada punto ("Falló 3 veces…") NO va en la hoja, porque la puede firmar el cliente: solo se ve en la app. */
const hojaRevision = (r, logo = '', ancho = 794) => {
  const sup = r.supervisor || {}, pa = r.pauta || {}, ch = pa.checks || [], ok = ch.filter(c => c.ok).length;
  const mecs = (r.mecanicos || []).length ? r.mecanicos : [{ nombre: '', firma: '' }];
  const dato = (l, v) => `<td style="${td};background:#ecfdf5;font-weight:800;color:${V};white-space:nowrap">${l}</td><td style="${td};font-weight:700">${esc(v) || '&nbsp;'}</td>`;
  return `
<div style="width:${ancho}px;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:22px 30px;box-sizing:border-box">
 <div style="border:2px solid #333;padding:12px 16px">
  <table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr>
    <td style="width:140px">${logo ? `<img src="${logo}" style="height:44px">` : `<b style="font-size:22px;color:${VO}">FRC</b>`}</td>
    <td style="text-align:center;font-size:18px;color:${V};font-weight:700">REVISIÓN DE EQUIPO · CHECK LIST<div style="font-size:11px;color:#475569;font-weight:700">(solo revisión / verificación, no es reparación)</div></td>
    <td style="width:150px;text-align:right;font-size:9px;color:#475569">${r.id ? 'Registro N° ' + esc(r.id) : ''}</td></tr></table>
  <table style="width:100%;border-collapse:collapse;margin-bottom:8px">
    <tr>${dato('AFI', r.afi)}${dato('EQUIPO', r.equipo)}${dato('FECHA', fecha(r.fecha))}</tr>
    <tr>${dato('EMPRESA', r.usuario_arriendo)}${dato('LUGAR', r.lugar)}${dato('HORÓMETRO', r.horometro ? Number(r.horometro).toLocaleString('es-CL') : '')}</tr>
    <tr>${dato('PEDIDA POR', (pa.revision || {}).creado_por)}${dato('HORARIO', [r.hora_inicio, r.hora_termino].filter(Boolean).join(' a '))}${dato('REVISADOS', `${ok} de ${ch.length}`)}</tr>
  </table>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="${th};width:26px;text-align:center">N°</td><td style="${th}">PUNTO REVISADO</td><td style="${th};width:70px;text-align:center">REVISADO</td><td style="${th};width:210px">OBSERVACIÓN</td></tr>
    ${ch.map((c, i) => `<tr><td style="${td};text-align:center">${i + 1}</td><td style="${td}"><b>${esc(c.texto)}</b></td><td style="${td};text-align:center;font-weight:800;font-size:${c.ok ? 14 : 10}px;color:${c.ok ? V : '#b45309'}">${c.ok ? '✓' : 'NO'}</td><td style="${td}">${esc(c.obs) || '&nbsp;'}</td></tr>`).join('')}
  </table>
  <div style="${th};margin-top:8px">OBSERVACIÓN GENERAL</div>
  <div style="border:1px solid #333;border-top:0;min-height:26px;padding:4px 6px 8px;font-size:11px;white-space:pre-wrap">${esc(pa.descripcion) || 'Sin observaciones.'}</div>
  <table style="width:100%;border-collapse:collapse;margin-top:10px"><tr><td style="${th}">REVISADO POR</td><td style="${th};width:170px;text-align:center">FIRMA</td></tr>
    ${mecs.map(m => `<tr><td style="${td};height:30px;font-weight:700">${esc(m.nombre)}</td><td style="${td};text-align:center">${firmaImg(m.firma, 28)}</td></tr>`).join('')}</table>
  <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:10px"><tr><td style="width:55%"></td>
    <td style="text-align:center;vertical-align:bottom"><div style="height:40px">${firmaImg(sup.firma, 38)}</div>
      <div style="border-top:1px solid #333;padding-top:2px;font-weight:700">${esc(sup.nombre)}${sup.empresa ? ' · ' + esc(sup.empresa) : ''}</div>
      <div style="font-style:italic;color:${V}">Nombre y firma supervisor${sup.tipo === 'CLIENTE' ? ' (cliente)' : ''}</div></td></tr></table>
  <div style="text-align:right;font-size:8px;color:#94a3b8;margin-top:6px">Revisión · llenado en la app de técnicos${r.created_at ? ' · ' + fecha(String(r.created_at).slice(0, 10)) : ''}</div>
 </div>
</div>`;
};

/** Texto de la revisión para el Historial (sin el "falló 3 veces" de cada punto: el análisis lo leería como falla). */
const resumenRevision = (f) => {
  const ch = f.checks || (f.pauta && f.pauta.checks) || [], si = ch.filter(c => c.ok), no = ch.filter(c => !c.ok), obs = String(f.descripcion_insp || '').trim();
  return [
    `REVISIÓN CON CHECK LIST: ${si.length} de ${ch.length} puntos revisados.`,
    ...si.map(c => `✓ ${String(c.texto).trim()}${String(c.obs || '').trim() ? ' → ' + String(c.obs).trim() : ''}`),
    ...no.map(c => `No revisado: ${String(c.texto).trim()} → ${String(c.obs || '').trim()}`),
    obs ? 'Observación: ' + obs : ''
  ].filter(Boolean).join('\n');
};

/** Hoja PDF de la inspección (formato FRC). */
export const hojaInspeccion = (r, logo = '', ancho = 794) => {
  if (esRevision(r)) return hojaRevision(r, logo, ancho);
  const sup = r.supervisor || {};
  const mecs = [...(r.mecanicos || [])]; while (mecs.length < 2) mecs.push({ nombre: '', firma: '' });
  const hall = (r.fallas || []).filter(h => String(h.descripcion || '').trim());
  const dato = (l, v) => `<td style="${td};background:#ecfdf5;font-weight:800;color:${V};white-space:nowrap">${l}</td><td style="${td};font-weight:700">${esc(v) || '&nbsp;'}</td>`;
  return `
<div style="width:${ancho}px;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:22px 30px;box-sizing:border-box">
 <div style="border:2px solid #333;padding:12px 16px">
  <table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr>
    <td style="width:140px">${logo ? `<img src="${logo}" style="height:44px">` : `<b style="font-size:22px;color:${VO}">FRC</b>`}</td>
    <td style="text-align:center;font-size:18px;color:${V};font-weight:700">INSPECCIÓN DE EQUIPO<div style="font-size:11px;color:#475569;font-weight:700">(solo visual)</div></td>
    <td style="width:150px;text-align:right;font-size:9px;color:#475569">${r.id ? 'Registro N° ' + esc(r.id) : ''}</td></tr></table>
  <table style="width:100%;border-collapse:collapse;margin-bottom:8px">
    <tr>${dato('AFI', r.afi)}${dato('EQUIPO', r.equipo)}${dato('FECHA', fecha(r.fecha))}</tr>
    <tr>${dato('EMPRESA', r.usuario_arriendo)}${dato('LUGAR', r.lugar)}${dato('TURNO', r.turno)}</tr>
    <tr>${dato('HORÓMETRO', r.horometro ? Number(r.horometro).toLocaleString('es-CL') : '')}${dato('HORARIO', [r.hora_inicio, r.hora_termino].filter(Boolean).join(' a '))}${dato('DURACIÓN', durTxt(r.duracion_min))}</tr>
  </table>
  <div style="${th}">DESCRIPCIÓN DE LA INSPECCIÓN</div>
  <div style="border:1px solid #333;border-top:0;min-height:60px;padding:4px 6px 8px;font-size:11px;white-space:pre-wrap">${esc((r.pauta && r.pauta.descripcion) || r.descripcion_insp || '')}</div>
  <table style="width:100%;border-collapse:collapse;margin-top:8px">
    <tr><td colspan="3" style="${th}">PUNTOS POR REALIZAR (NO SON FALLAS)</td></tr>
    <tr><td style="${td};font-weight:800;width:26px;text-align:center">N°</td><td style="${td};font-weight:800">DESCRIPCIÓN</td><td style="${td};font-weight:800;width:170px">TIPO</td></tr>
    ${hall.length ? hall.map((h, i) => `<tr><td style="${td};text-align:center">${i + 1}</td><td style="${td}">${esc(h.descripcion)}${h.foto ? ' <span style="color:#64748b">(foto adjunta)</span>' : ''}</td><td style="${td}">${esc(h.categoria)}</td></tr>`).join('')
      : `<tr><td colspan="3" style="${td};text-align:center;color:#475569">Sin puntos por realizar: equipo en buen estado visual.</td></tr>`}
  </table>
  <table style="width:100%;border-collapse:collapse;margin-top:10px"><tr><td style="${th}">INSPECCIONADO POR</td><td style="${th};width:170px;text-align:center">FIRMA</td></tr>
    ${mecs.map(m => `<tr><td style="${td};height:30px;font-weight:700">${esc(m.nombre)}</td><td style="${td};text-align:center">${firmaImg(m.firma, 28)}</td></tr>`).join('')}</table>
  <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:10px"><tr><td style="width:55%"></td>
    <td style="text-align:center;vertical-align:bottom"><div style="height:40px">${firmaImg(sup.firma, 38)}</div>
      <div style="border-top:1px solid #333;padding-top:2px;font-weight:700">${esc(sup.nombre)}${sup.empresa ? ' · ' + esc(sup.empresa) : ''}</div>
      <div style="font-style:italic;color:${V}">Nombre y firma supervisor${sup.tipo === 'CLIENTE' ? ' (cliente)' : ''}</div></td></tr></table>
  <div style="text-align:right;font-size:8px;color:#94a3b8;margin-top:6px">Inspección visual · llenado en la app de técnicos${r.created_at ? ' · ' + fecha(String(r.created_at).slice(0, 10)) : ''}</div>
 </div>
</div>`;
};

/** Texto para el Historial / columna descripción. */
export const resumenInspeccion = (f) => {
  if (esRevision(f)) return resumenRevision(f);
  const hall = (f.hallazgos || f.fallas || []).filter(h => String(h.descripcion || '').trim());
  return [
    'INSPECCIÓN VISUAL: ' + String(f.descripcion_insp || '').trim(),
    hall.length ? `Puntos por realizar (${hall.length}):` : 'Sin puntos por realizar.',
    ...hall.map((h, i) => `${i + 1}. ${h.categoria ? '[' + h.categoria + '] ' : ''}${String(h.descripcion).trim()}`)
  ].join('\n');
};
