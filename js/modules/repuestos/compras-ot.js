// =====================================================================
// COMPRAS DE UNA OT · resumen en vivo + PDF "Resumen de compras" (2026-12-09)
// ---------------------------------------------------------------------
// Une lo que se pidió (repuestos de la OT), las cotizaciones y las OC subidas en Pedida de repuestos
// (bd_pedidos_docs / bd_oc con pedido_ref = OT-63 · OTT-7 · TALLER-<reparación>).
// El PDF lleva los links de cada documento (clic dentro del PDF) y queda ADJUNTO a la OT
// (bd_ot.adjuntos · bd_mec_intervenciones.adjuntos para OT Terreno), reemplazando el anterior.
// Se genera con el botón y solo al CERRAR una OT de taller que tenga compras. sql/compras_ot.sql
// =====================================================================
import { supabaseClient, sb, errMsg, subirArchivoStorage } from '../../core/supabase.js';
import { buscarEquipoPorAfi, usuarioActivo } from '../../core/store.js';
import { mapOC } from '../oc/oc.mapper.js';

export const TIPO_RESUMEN = 'RESUMEN_COMPRAS';
export const fmtCLP = (n) => '$' + Math.round(Number(n || 0)).toLocaleString('es-CL');
const fecha = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('-') : (s || '—'); };
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** N° de pedido que corresponden a una OT. ot = { tipo: 'OT' | 'OTT', id, folio, afi, reparacion_id } */
export const refsDeOT = (ot) => (ot.tipo === 'OTT' ? ['OTT-' + ot.folio]
  : ['OT-' + ot.folio, ...(ot.reparacion_id != null ? ['TALLER-' + ot.reparacion_id] : [])]);

/** Carga todo lo comprado / cotizado / pedido para la OT. */
export const cargarCompras = async (ot) => {
  const refs = refsDeOT(ot);
  const tabla = ot.tipo === 'OTT' ? 'bd_mec_intervenciones' : 'bd_ot';
  const filtroRep = ot.tipo === 'OTT' ? `intervencion_id.eq.${ot.id}`
    : `ot_id.eq.${ot.id}` + (ot.reparacion_id != null ? `,and(reparacion_id.eq.${ot.reparacion_id},ot_id.is.null)` : '');
  const [ocs, cots, reps, fila] = await Promise.all([
    sb(supabaseClient.from('bd_oc').select('*').in('pedido_ref', refs)).catch(() => []),
    sb(supabaseClient.from('bd_pedidos_docs').select('*').in('pedido_ref', refs)).catch(() => []),
    sb(supabaseClient.from('bd_taller_problemas').select('*').eq('necesita_repuesto', true).or(filtroRep)).catch(() => []),
    sb(supabaseClient.from(tabla).select('adjuntos').eq('id', ot.id)).catch(() => [])
  ]);
  const listaOC = (ocs || []).map(r => ({ ...mapOC(r), raw: r }));
  const adjuntos = (fila && fila[0] && Array.isArray(fila[0].adjuntos)) ? fila[0].adjuntos : [];
  return {
    refs, ocs: listaOC, cots: (cots || []).filter(c => c.tipo === 'COTIZACION'),
    repuestos: (reps || []).filter(h => h.estado !== 'RECHAZADO'),
    total: listaOC.reduce((s, o) => s + (o.precio || 0), 0),
    totalCot: (cots || []).reduce((s, c) => s + (Number(c.monto) || 0), 0),
    adjuntos, resumen: adjuntos.find(a => a && a.tipo === TIPO_RESUMEN) || null
  };
};

/** Archivos de una OC / cotización (columna archivos; si no, el link de siempre). */
export const archivosDe = (d) => (Array.isArray(d.archivos) && d.archivos.length ? d.archivos
  : Array.isArray(d.raw?.archivos) && d.raw.archivos.length ? d.raw.archivos
  : (d.link || d.raw?.link) ? [{ url: d.link || d.raw.link, nombre: d.archivoNombre || d.raw?.archivo_nombre || 'Documento' }] : []);

// ---------------------------------------------------------------------
// HTML del resumen (A4 vertical, formato FRC)
// ---------------------------------------------------------------------
// html2canvas dibuja el texto unos px más abajo: menos espacio arriba y más abajo para que quede centrado en la celda
const th = 'background:#0f7a3d;color:#fff;font-size:10px;padding:4px 6px 7px;text-align:left;border:1px solid #0b5e2f;vertical-align:middle';
const td = 'font-size:10.5px;padding:2px 6px 8px;border:1px solid #cbd5e1;vertical-align:middle';
const links = (arch) => arch.map((a, i) => `<a data-href="${esc(a.url)}" style="color:#1d4ed8;text-decoration:underline;font-weight:bold;margin-right:8px">${esc(a.nombre || 'Documento ' + (i + 1))}</a>`).join('') || '—';
const tablaItems = (items) => (items && items.length ? `<table style="width:100%;border-collapse:collapse;margin-top:4px"><tr><th style="${th}">Ítem</th><th style="${th};width:50px">Cant.</th><th style="${th};width:90px">Unitario</th><th style="${th};width:95px">Monto</th><th style="${th};width:80px">Origen</th></tr>`
  + items.map(it => `<tr><td style="${td}">${esc(it.descripcion)}</td><td style="${td};text-align:center">${esc(it.cantidad || 1)}</td><td style="${td};text-align:right">${it.unitario ? fmtCLP(it.unitario) : '—'}</td><td style="${td};text-align:right;font-weight:bold">${it.monto ? fmtCLP(it.monto) : '—'}</td><td style="${td};font-size:9px">${it.pedido_key || it.problema_id ? 'Pedido de la OT' : '<b style="color:#b45309">Añadido</b>'}</td></tr>`).join('')
  + '</table>' : '<p style="font-size:10px;color:#64748b;margin:4px 0">Sin detalle de ítems.</p>');

export const htmlResumen = (ot, d, logo = '') => {
  const e = buscarEquipoPorAfi(ot.afi) || {};
  const equipo = [e.tipo, e.marca, e.modelo].filter(Boolean).join(' ') || ot.equipo || '';
  const nombreOT = ot.tipo === 'OTT' ? `OT TERRENO OTT-${ot.folio}` : `OT N° ${ot.folio}`;
  const agregados = d.ocs.flatMap(o => (o.raw.items || []).filter(it => !it.pedido_key && !it.problema_id).map(it => ({ ...it, oc: o.numero, proveedor: o.proveedor })));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;padding:0;width:770px}h2{font-size:13px;margin:14px 0 5px;color:#0f7a3d;border-bottom:2px solid #0f7a3d;padding-bottom:7px;line-height:1.1}td,th{line-height:1.2}</style></head><body>
<table style="width:100%;border-collapse:collapse;border:2px solid #0f172a"><tr>
<td style="width:150px;padding:4px 8px 12px;border-right:1px solid #0f172a;text-align:center;vertical-align:middle">${logo ? `<img src="${logo}" style="width:120px;height:auto">` : '<b style="font-size:20px">FRC</b>'}</td>
<td style="padding:4px 8px 12px;text-align:center;vertical-align:middle"><div style="font-size:17px;font-weight:900;color:#0f7a3d">RESUMEN DE COMPRAS</div><div style="font-size:12px;font-weight:bold;margin-top:3px">${esc(nombreOT)} · Pedido ${esc(d.refs.join(' / '))}</div></td>
<td style="width:170px;padding:2px 8px 9px;border-left:1px solid #0f172a;font-size:10px;line-height:1.6;vertical-align:middle"><b>Fecha:</b> ${fecha(new Date().toISOString())}<br><b>AFI:</b> ${esc(ot.afi)}<br><b>Equipo:</b> ${esc(equipo)}</td>
</tr></table>
<table style="width:100%;border-collapse:collapse;margin-top:8px"><tr>
<td style="${td};background:#ecfdf5;text-align:center"><div style="font-size:9px;color:#047857;font-weight:bold">TOTAL COMPRADO (OC)</div><div style="font-size:18px;font-weight:900;color:#065f46">${fmtCLP(d.total)}</div></td>
<td style="${td};text-align:center"><div style="font-size:9px;color:#475569;font-weight:bold">OC</div><div style="font-size:16px;font-weight:900">${d.ocs.length}</div></td>
<td style="${td};text-align:center"><div style="font-size:9px;color:#475569;font-weight:bold">COTIZACIONES</div><div style="font-size:16px;font-weight:900">${d.cots.length}</div></td>
<td style="${td};text-align:center"><div style="font-size:9px;color:#475569;font-weight:bold">REPUESTOS PEDIDOS</div><div style="font-size:16px;font-weight:900">${d.repuestos.length}</div></td>
</tr></table>
<h2>1. Repuestos pedidos en la OT</h2>
${d.repuestos.length ? `<table style="width:100%;border-collapse:collapse"><tr><th style="${th};width:24px">N°</th><th style="${th}">Repuesto</th><th style="${th};width:50px">Cant.</th><th style="${th};width:90px">Estado</th><th style="${th};width:110px">Pidió</th></tr>`
  + d.repuestos.map((h, i) => `<tr><td style="${td};text-align:center">${i + 1}</td><td style="${td}"><b>${esc(h.repuesto || h.descripcion)}</b>${h.descripcion && h.repuesto ? `<div style="font-size:9px;color:#64748b">${esc(h.descripcion)}</div>` : ''}</td><td style="${td};text-align:center">${esc(h.cantidad || '')}</td><td style="${td}">${esc(h.repuesto_estado || 'PENDIENTE')}</td><td style="${td}">${esc(h.reportado_por || '')}</td></tr>`).join('') + '</table>'
  : '<p style="font-size:10px;color:#64748b">Sin repuestos registrados en la OT.</p>'}
<h2>2. Órdenes de compra</h2>
${d.ocs.length ? d.ocs.map(o => `<div style="border:1px solid #cbd5e1;border-radius:6px;padding:3px 8px 9px;margin-bottom:8px">
<table style="width:100%;font-size:11px"><tr><td><b style="font-size:12px">OC N° ${esc(o.numero)}</b> · ${esc(o.proveedor || 'Sin proveedor')} · ${fecha(o.fecha)}</td><td style="text-align:right;font-size:13px;font-weight:900;color:#065f46">${fmtCLP(o.precio)}</td></tr></table>
${tablaItems(o.raw.items)}<div style="font-size:10px;margin-top:6px;padding-bottom:3px"><b>Documentos:</b> ${links(archivosDe(o))}</div></div>`).join('')
  : '<p style="font-size:10px;color:#64748b">Aún no hay OC.</p>'}
${agregados.length ? `<h2>3. Añadido (no estaba en el pedido de la OT)</h2><table style="width:100%;border-collapse:collapse"><tr><th style="${th}">Ítem</th><th style="${th};width:80px">OC</th><th style="${th};width:150px">Proveedor</th><th style="${th};width:95px">Monto</th></tr>`
  + agregados.map(a => `<tr><td style="${td}">${esc(a.descripcion)}</td><td style="${td}">${esc(a.oc)}</td><td style="${td}">${esc(a.proveedor)}</td><td style="${td};text-align:right;font-weight:bold">${a.monto ? fmtCLP(a.monto) : '—'}</td></tr>`).join('') + '</table>' : ''}
<h2>${agregados.length ? 4 : 3}. Cotizaciones</h2>
${d.cots.length ? `<table style="width:100%;border-collapse:collapse"><tr><th style="${th}">Proveedor</th><th style="${th};width:80px">N°</th><th style="${th};width:80px">Fecha</th><th style="${th};width:95px">Monto</th><th style="${th}">Documentos</th></tr>`
  + d.cots.map(c => `<tr><td style="${td}"><b>${esc(c.proveedor || '—')}</b></td><td style="${td}">${esc(c.numero || '—')}</td><td style="${td}">${fecha(c.fecha)}</td><td style="${td};text-align:right">${c.monto ? fmtCLP(c.monto) : '—'}</td><td style="${td}">${links(archivosDe(c))}</td></tr>`).join('') + '</table>'
  : '<p style="font-size:10px;color:#64748b">Sin cotizaciones.</p>'}
<p style="font-size:9px;color:#64748b;margin-top:14px">Generado por ${esc(usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || '')} · Sistema FRC · Los nombres subrayados abren el documento.</p>
</body></html>`;
};

// ---------------------------------------------------------------------
// PDF con links que se pueden hacer clic (html2canvas + jsPDF + anotaciones de link)
// ---------------------------------------------------------------------
const cargarScript = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + glob)); document.head.appendChild(s); }));
export const pdfConLinks = async (html) => {
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas');
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
  const ancho = 794, fr = document.createElement('iframe');
  fr.style.cssText = `position:fixed;left:-12000px;top:0;width:${ancho}px;height:800px;border:0`;
  document.body.appendChild(fr);
  try {
    await new Promise(ok => { fr.onload = ok; fr.srcdoc = html; });
    const doc = fr.contentDocument;
    await Promise.all([...doc.images].map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))));
    doc.body.style.padding = '12px';
    fr.style.height = doc.body.scrollHeight + 40 + 'px';
    const base = doc.body.getBoundingClientRect();
    const zonas = [...doc.querySelectorAll('a[data-href]')].map(a => { const r = a.getBoundingClientRect(); return { url: a.getAttribute('data-href'), x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; });
    const canvas = await window.html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: ancho });
    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const m = 6, W = 210 - 2 * m, Hp = 297 - 2 * m, k = W / doc.body.offsetWidth;   // mm por px de la página
    const altoMm = doc.body.offsetHeight * k, img = canvas.toDataURL('image/jpeg', 0.92);
    const paginas = Math.max(1, Math.ceil(altoMm / Hp));
    for (let p = 0; p < paginas; p++) { if (p) pdf.addPage(); pdf.addImage(img, 'JPEG', m, m - p * Hp, W, altoMm); }
    // links: cada zona en su página
    zonas.forEach(z => {
      const ymm = z.y * k, p = Math.floor(ymm / Hp);
      if (p >= paginas) return;
      pdf.setPage(p + 1);
      pdf.link(m + z.x * k, m + ymm - p * Hp, Math.max(z.w * k, 4), Math.max(z.h * k, 3), { url: z.url });
    });
    return pdf.output('blob');
  } finally { fr.remove(); }
};

// ---------------------------------------------------------------------
// PDF DIRECTO con jsPDF (texto real, links nativos, sin html2canvas) · 2026-12-09
// (la versión dibujada con html2canvas podía salir NEGRA en algunos equipos)
// ---------------------------------------------------------------------
const L1 = (v) => String(v ?? '').replace(/[—–]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF]/g, '');   // fuente estándar = Latin-1
export const pdfResumen = async (ot, d, logo = '') => {
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const M = 12, W = 210 - 2 * M, ALTO = 297 - 14;
  const VERDE = [15, 122, 61], GRIS = [100, 116, 139], NEGRO = [15, 23, 42], BORDE = [203, 213, 225];
  let y = M;
  const nuevaPagina = () => { pdf.addPage(); y = M; };
  const espacio = (h) => { if (y + h > ALTO) nuevaPagina(); };
  const txt = (t, x, yy, o = {}) => { pdf.setFont('helvetica', o.b ? 'bold' : 'normal'); pdf.setFontSize(o.s || 9); pdf.setTextColor(...(o.c || NEGRO)); pdf.text(L1(t), x, yy, { align: o.al || 'left', baseline: 'middle' }); };
  const e = buscarEquipoPorAfi(ot.afi) || {};
  const equipo = [e.tipo, e.marca, e.modelo].filter(Boolean).join(' ') || ot.equipo || '';
  const nombreOT = ot.tipo === 'OTT' ? `OT TERRENO OTT-${ot.folio}` : `OT N° ${ot.folio}`;
  // Encabezado
  pdf.setDrawColor(...NEGRO); pdf.setLineWidth(0.5); pdf.rect(M, y, W, 22);
  pdf.line(M + 40, y, M + 40, y + 22); pdf.line(M + W - 52, y, M + W - 52, y + 22);
  const lg = typeof logo === 'string' ? { url: logo, ratio: 2 } : logo;
  if (lg && lg.url) { try { const r = lg.ratio || 2, lw = Math.min(32, 16 * r), lh = lw / r; pdf.addImage(lg.url, 'PNG', M + 20 - lw / 2, y + 11 - lh / 2, lw, lh, undefined, 'FAST'); } catch (_) { txt('FRC', M + 20, y + 11, { b: true, s: 16, al: 'center' }); } }
  else txt('FRC', M + 20, y + 11, { b: true, s: 16, al: 'center' });
  txt('RESUMEN DE COMPRAS', M + 40 + (W - 92) / 2, y + 8, { b: true, s: 14, c: VERDE, al: 'center' });
  txt(`${nombreOT} · Pedido ${d.refs.join(' / ')}`, M + 40 + (W - 92) / 2, y + 15, { b: true, s: 9, al: 'center' });
  txt('Fecha: ' + fecha(new Date().toISOString()), M + W - 50, y + 5.5, { s: 8 });
  txt('AFI: ' + (ot.afi || ''), M + W - 50, y + 11, { s: 8, b: true });
  txt(pdf.splitTextToSize(L1('Equipo: ' + equipo), 48)[0] || '', M + W - 50, y + 16.5, { s: 7.5 });
  y += 26;
  // KPI
  const kpis = [['TOTAL COMPRADO (OC)', fmtCLP(d.total), 70], ['OC', String(d.ocs.length), 36], ['COTIZACIONES', String(d.cots.length), 40], ['REPUESTOS PEDIDOS', String(d.repuestos.length), W - 146]];
  let x = M;
  kpis.forEach(([t, v, w], i) => {
    pdf.setDrawColor(...BORDE); pdf.setLineWidth(0.3);
    if (i === 0) { pdf.setFillColor(236, 253, 245); pdf.rect(x, y, w, 14, 'FD'); } else pdf.rect(x, y, w, 14);
    txt(t, x + w / 2, y + 4, { s: 6.5, b: true, c: i === 0 ? [4, 120, 87] : GRIS, al: 'center' });
    txt(v, x + w / 2, y + 10, { s: i === 0 ? 13 : 12, b: true, c: i === 0 ? [6, 95, 70] : NEGRO, al: 'center' });
    x += w;
  });
  y += 19;
  const titulo = (t) => { espacio(14); txt(t, M, y, { b: true, s: 11, c: VERDE }); pdf.setDrawColor(...VERDE); pdf.setLineWidth(0.6); pdf.line(M, y + 3, M + W, y + 3); y += 7; };
  /** Tabla: cols = [{ t, w, al }] · filas = [[celda, …]] (celda = texto | { t, b, c, link }) */
  const tabla = (cols, filas) => {
    const fila = (celdas, cab) => {
      const lineas = celdas.map((c, i) => pdf.splitTextToSize(L1(typeof c === 'object' && c ? c.t : c), cols[i].w - 3));
      const h = Math.max(6, ...lineas.map(l => l.length * 3.8 + 2.4));
      espacio(h);
      let xx = M;
      celdas.forEach((c, i) => {
        const w = cols[i].w, o = (typeof c === 'object' && c) || {};
        pdf.setLineWidth(0.25);
        if (cab) { pdf.setFillColor(...VERDE); pdf.setDrawColor(11, 94, 47); pdf.rect(xx, y, w, h, 'FD'); }
        else { pdf.setDrawColor(...BORDE); pdf.rect(xx, y, w, h); }
        const al = cols[i].al || 'left', tx = al === 'right' ? xx + w - 1.5 : al === 'center' ? xx + w / 2 : xx + 1.5;
        pdf.setFont('helvetica', cab || o.b ? 'bold' : 'normal'); pdf.setFontSize(cab ? 7.5 : 8);
        pdf.setTextColor(...(cab ? [255, 255, 255] : o.link ? [29, 78, 216] : (o.c || NEGRO)));
        const ls = lineas[i], y0 = y + h / 2 - ((ls.length - 1) * 3.8) / 2;
        ls.forEach((l, k) => pdf.text(l, tx, y0 + k * 3.8, { align: al, baseline: 'middle' }));
        if (o.link) { const tw = Math.min(pdf.getTextWidth(ls[0] || ''), w - 3); pdf.link(al === 'right' ? tx - tw : tx, y + 0.5, tw, h - 1, { url: o.link }); pdf.setDrawColor(29, 78, 216); pdf.line(tx, y0 + 1.6, tx + tw, y0 + 1.6); }
        xx += w;
      });
      y += h;
    };
    fila(cols.map(c => c.t), true);
    filas.forEach(f => fila(f, false));
    y += 4;
  };
  const vacio = (t) => { espacio(7); txt(t, M, y + 1, { s: 8.5, c: GRIS }); y += 7; };
  /** Links de documentos en una línea (cada nombre se abre desde el PDF). */
  const docs = (arch) => {
    espacio(7); txt('Documentos:', M + 2, y + 2, { b: true, s: 8.5 }); let xx = M + 22;
    if (!arch.length) { txt('-', xx, y + 2, { s: 8.5 }); y += 7; return; }
    arch.forEach((a, i) => {
      const n = L1(a.nombre || 'Documento ' + (i + 1)); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
      const tw = pdf.getTextWidth(n);
      if (xx + tw > M + W) { y += 5; espacio(7); xx = M + 22; }
      pdf.setTextColor(29, 78, 216); pdf.textWithLink(n, xx, y + 2, { url: a.url, baseline: 'middle' });
      pdf.setDrawColor(29, 78, 216); pdf.setLineWidth(0.2); pdf.line(xx, y + 3.8, xx + tw, y + 3.8);
      xx += tw + 6;
    });
    y += 8;
  };
  // 1. Repuestos
  titulo('1. Repuestos pedidos en la OT');
  if (d.repuestos.length) tabla([{ t: 'N°', w: 10, al: 'center' }, { t: 'Repuesto', w: 88 }, { t: 'Cant.', w: 16, al: 'center' }, { t: 'Estado', w: 28 }, { t: 'Pidió', w: W - 142 }],
    d.repuestos.map((h, i) => [String(i + 1), { t: (h.repuesto || h.descripcion || '') + (h.repuesto && h.descripcion ? ' - ' + h.descripcion : ''), b: true }, String(h.cantidad || ''), h.repuesto_estado || 'PENDIENTE', h.reportado_por || '']));
  else vacio('Sin repuestos registrados en la OT.');
  // 2. OC
  titulo('2. Órdenes de compra');
  if (!d.ocs.length) vacio('Aún no hay OC.');
  d.ocs.forEach(o => {
    espacio(18);
    txt(`OC N° ${o.numero}`, M, y + 1, { b: true, s: 10 }); txt(`${o.proveedor || 'Sin proveedor'} · ${fecha(o.fecha)}`, M + 30, y + 1, { s: 9 });
    txt(fmtCLP(o.precio), M + W, y + 1, { b: true, s: 11, c: [6, 95, 70], al: 'right' }); y += 5;
    const items = o.raw.items || [];
    if (items.length) tabla([{ t: 'Ítem', w: 80 }, { t: 'Cant.', w: 14, al: 'center' }, { t: 'Unitario', w: 26, al: 'right' }, { t: 'Monto', w: 28, al: 'right' }, { t: 'Origen', w: W - 148 }],
      items.map(it => [it.descripcion, String(it.cantidad || 1), it.unitario ? fmtCLP(it.unitario) : '-', { t: it.monto ? fmtCLP(it.monto) : '-', b: true }, it.pedido_key || it.problema_id ? 'Pedido de la OT' : { t: 'Añadido', b: true, c: [180, 83, 9] }]));
    docs(archivosDe(o));
  });
  // 3. Añadido
  const agregados = d.ocs.flatMap(o => (o.raw.items || []).filter(it => !it.pedido_key && !it.problema_id).map(it => ({ ...it, oc: o.numero, proveedor: o.proveedor })));
  let n = 3;
  if (agregados.length) {
    titulo(`${n++}. Añadido (no estaba en el pedido de la OT)`);
    tabla([{ t: 'Ítem', w: 80 }, { t: 'OC', w: 24 }, { t: 'Proveedor', w: 52 }, { t: 'Monto', w: W - 156, al: 'right' }],
      agregados.map(a => [a.descripcion, String(a.oc), a.proveedor || '', { t: a.monto ? fmtCLP(a.monto) : '-', b: true }]));
  }
  // 4. Cotizaciones
  titulo(`${n}. Cotizaciones`);
  if (d.cots.length) tabla([{ t: 'Proveedor', w: 50 }, { t: 'N°', w: 20 }, { t: 'Fecha', w: 22 }, { t: 'Monto', w: 28, al: 'right' }, { t: 'Documento', w: W - 120 }],
    d.cots.flatMap(c => { const a = archivosDe(c); return (a.length ? a : [null]).map((f, i) => [i ? '' : { t: c.proveedor || '-', b: true }, i ? '' : (c.numero || '-'), i ? '' : fecha(c.fecha), i ? '' : (c.monto ? fmtCLP(c.monto) : '-'), f ? { t: f.nombre || 'Documento', link: f.url, b: true } : '-']); }));
  else vacio('Sin cotizaciones.');
  espacio(8);
  txt(`Generado por ${usuarioActivo.value?.nombre || usuarioActivo.value?.usuario || ''} · Sistema FRC · Los nombres en azul abren el documento.`, M, y + 2, { s: 7, c: GRIS });
  const total = pdf.getNumberOfPages();
  for (let p = 1; p <= total; p++) { pdf.setPage(p); txt(`Página ${p} de ${total}`, 210 - M, 297 - 7, { s: 7, c: GRIS, al: 'right' }); }
  return pdf.output('blob');
};

// ---------------------------------------------------------------------
// Crear el resumen: PDF → se sube → queda ADJUNTO a la OT (reemplaza el anterior) → opcionalmente se descarga
// ---------------------------------------------------------------------
export const crearResumenOT = async (ot, { descargar = true, silencioso = false } = {}) => {
  const d = await cargarCompras(ot);
  if (!d.ocs.length && !d.cots.length && !d.repuestos.length) { if (!silencioso) alert('Esta OT no tiene repuestos, cotizaciones ni OC para resumir.'); return null; }
  if (silencioso && !d.ocs.length) return null;   // al cerrar la OT: solo si hubo compras
  let logo = null;
  try { logo = await (await import('../../core/excel.js')).logoDataURL(); } catch (_) { /* sin logo */ }
  const blob = await pdfResumen(ot, d, logo);
  const nombre = `Resumen_compras_${ot.tipo === 'OTT' ? 'OTT-' : 'OT-'}${ot.folio}.pdf`;
  if (descargar) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }
  // adjuntar a la OT
  try {
    const url = await subirArchivoStorage(`resumenes/${Date.now()}_${nombre}`, new File([blob], nombre, { type: 'application/pdf' }));
    const adj = { tipo: TIPO_RESUMEN, url, nombre, pdf: true, fecha: new Date().toISOString(), por: usuarioActivo.value?.nombre || '', total: d.total };
    const lista = [...d.adjuntos.filter(a => !a || a.tipo !== TIPO_RESUMEN), adj];
    await sb(supabaseClient.from(ot.tipo === 'OTT' ? 'bd_mec_intervenciones' : 'bd_ot').update({ adjuntos: lista }).eq('id', ot.id));
    return adj;
  } catch (err) {
    const m = errMsg(err);
    if (!silencioso) alert(/adjuntos|column|schema cache/i.test(m) ? 'El PDF se descargó, pero para dejarlo en la OT falta ejecutar sql/compras_ot.sql en Supabase.' : 'El PDF se descargó, pero no se pudo dejar en la OT: ' + m);
    return null;
  }
};

// ---------------------------------------------------------------------
// OC del pedido → N° OC de los registros del Historial de esa OT (costos / Contratos)
// ---------------------------------------------------------------------
/** ¿El N° OT de un registro del Historial es esta OT? ref = 'OT-63' | 'OTT-7' */
const esDeLaOT = (numOT, ref) => {
  const n = String(numOT || '').toUpperCase(), [pref, fol] = ref.split('-');
  const nums = n.match(/\d+/g) || [];
  return pref === 'OTT' ? (/OTT|OTF|\bOF/.test(n) && nums.includes(fol)) : (!/OTT|OTF|\bOF/.test(n) && nums.includes(fol));
};
export const vincularOCHistorial = async (ref, afi, numeroOC) => {
  if (!/^(OT|OTT)-\d+$/.test(ref) || !numeroOC) return 0;
  try {
    const { TABLA_HISTORIAL } = await import('../historial/historial.mapper.js');
    const { ocsDeTexto, textoDeOcs, claveOC } = await import('../oc/oc.mapper.js');
    const filas = await sb(supabaseClient.from(TABLA_HISTORIAL).select('id,numero_ot,numero_oc,afi').eq('afi', String(afi || '').trim()));
    let n = 0;
    for (const f of (filas || []).filter(x => esDeLaOT(x.numero_ot, ref))) {
      const lista = ocsDeTexto(f.numero_oc);
      if (lista.some(x => claveOC(x) === claveOC(numeroOC))) continue;
      await sb(supabaseClient.from(TABLA_HISTORIAL).update({ numero_oc: textoDeOcs([...lista, numeroOC]) }).eq('id', f.id));
      n++;
    }
    return n;
  } catch (err) { console.warn('[Compras] OC → Historial:', errMsg(err)); return 0; }
};
