// =====================================================================
// INVENTARIO · PDF "EQUIPOS DISPONIBLES PARA ARRIENDO" (2026-12-17)
// Hoja comercial (A4 horizontal) con los equipos en estado DISPONIBLE: foto chica, AFI, descripción, marca,
// modelo, año y estado. Encabezado con logo y fecha del día; pie con los datos de contacto de FRC.
// Varias páginas si no caben (20 por hoja), cada una con su encabezado, pie y "Página X de N".
// =====================================================================
import { dbEquipos } from '../../core/store.js';
import { normalizarClave } from '../../core/utils.js';
import { esEquipoOtros } from './inventario.mapper.js';
import { usoDe } from './accesorios.js';   // 2026-12-23: los de USO PROPIO no se ofrecen

const POR_PAGINA = 15;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cargarScript = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); }));

/** Equipos DISPONIBLES (sin AFI OTROS), ordenados por descripción y AFI. */
export const equiposDisponibles = () => dbEquipos.value
  .filter(e => !esEquipoOtros(e) && normalizarClave(e.disponibilidad) === normalizarClave('Disponible') && usoDe(e) !== 'PROPIO')
  .filter(e => !/CAMIONETA|PICK ?-?UP/.test(String(e.tipo || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')))   // 2026-12-17: las camionetas no se ofrecen
  .sort((a, b) => String(a.tipo).localeCompare(String(b.tipo)) || String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true }));

const CONTACTO = [
  ['fa-phone', '+56 9 8294 1694'],
  ['fa-envelope', 'arriendos@fastrentalchile.cl<br>ventas@fastrentalchile.cl'],
  ['fa-globe', 'https://fastrentalchile.cl/'],
  ['fa-location-dot', 'Machalí, Rancagua']
];
// Íconos dibujados (SVG) para no depender de fuentes externas en el PDF
const ICONO = {
  'fa-phone': '<path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/>',
  'fa-envelope': '<path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/>',
  'fa-globe': '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.9a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4H4.3zm.8 2h3a15.7 15.7 0 0 0 1.3 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6C8.8 5.5 8.3 6.7 8 8zm4 12c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4h-3.4z"/>',
  'fa-location-dot': '<path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>'
};
const svg = (k, col = '#0b3d2e') => `<svg viewBox="0 0 24 24" width="18" height="18" fill="${col}">${ICONO[k]}</svg>`;

// Íconos de los títulos de columna (SVG, mismo estilo de la app)
const IC_COL = {
  foto: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/>',
  afi: '<path d="M10 3 9 9H4v2h4.7l-.6 4H3v2h4.8L7 21h2l.8-4h4l-.8 4h2l.8-4H21v-2h-5l.6-4H21V9h-4.2l.9-6h-2l-.9 6h-4l.9-6h-2zm.4 8h4l-.6 4h-4l.6-4z"/>',
  desc: '<path d="M4 5h16v2H4zm0 6h16v2H4zm0 6h10v2H4z"/>',
  marca: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zm4.5-5A1.5 1.5 0 1 0 9 8.5 1.5 1.5 0 0 0 7.5 7z"/>',
  modelo: '<path d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 2.3L18.5 8 12 11.7 5.5 8 12 4.3zM5 9.7l6 3.4v6.6l-6-3.3V9.7zm8 10v-6.6l6-3.4v6.7l-6 3.3z"/>',
  anio: '<path d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z"/>',
  estado: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.3 14.3-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z"/>'
};
const icc = (k, col = '#35ff69', t = 14) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="${col}" style="display:block">${IC_COL[k]}</svg>`;
const th = (k, t) => `<th><div class="thc">${icc(k)}<span>${t}</span></div></th>`;

// Colores de la app: pizarra oscuro (#0f172a / #1e293b), verde neón FRC (#35ff69), ámbar para el AFI, esmeralda para el estado
/** Tipos de equipo de una hoja con su cantidad: [['TORRE ILUMINACION', 10], …] */
const tiposDe = (filas) => { const m = new Map(); filas.forEach(e => { const t = String(e.tipo || 'SIN TIPO').toUpperCase(); m.set(t, (m.get(t) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const htmlPagina = ({ filas, pag, total, fecha, nTotal, logo }) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1123px;height:794px;font-family:"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:#fff;color:#1e293b;overflow:hidden}
.hoja{width:1123px;height:794px;display:flex;flex-direction:column}
.hd{flex:none;height:112px;background:#0f172a;display:flex;align-items:center;padding:0 26px;gap:22px;border-bottom:5px solid #35ff69;position:relative;overflow:hidden}
.hd .logo{height:74px;width:210px;display:flex;align-items:center}
.hd .fe{width:210px;padding-left:8px;padding-right:8px}
.hd .logo img{max-height:74px;max-width:210px;display:block}
.hd .sep{width:2px;height:64px;background:#334155}
.hd .sep2{width:2px;height:64px;background:#334155}
.hd .tt{flex:1;text-align:center}
.hd .tt small{display:block;font-size:12px;letter-spacing:3px;color:#35ff69;font-weight:700;padding:0 0 4px}
.hd .tt b{display:block;font-size:30px;color:#fff;font-weight:800;letter-spacing:.3px;white-space:nowrap;padding:0 0 6px}
.hd .tt em{display:block;font-style:normal;font-size:13px;color:#94a3b8}
.hd .fe{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:8px 18px 10px;text-align:center;min-width:170px}
.hd .fe span{display:block;font-size:10px;letter-spacing:2px;color:#94a3b8;font-weight:700;padding:0 0 3px}
.hd .fe b{display:block;white-space:nowrap;font-size:22px;color:#35ff69;font-weight:800;padding:0 0 4px}
.hd .glow{position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,rgba(53,255,105,.18),rgba(53,255,105,0) 70%)}
.kp{flex:none;margin:10px 24px 0;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px 8px}
.kp .tot{background:#0f172a;color:#fff;border-radius:999px;padding:5px 14px;line-height:16px;font-size:12px;font-weight:700}
.kp .tot b{color:#35ff69;font-size:15px}
.kp .ti{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:999px;padding:4px 12px;line-height:16px;font-size:11.5px;font-weight:700;color:#334155}
.kp .ti b{color:#0f172a;font-size:13px}
.tb{flex:1;margin:10px 24px 0;overflow:hidden}
table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
th{background:#1e293b;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:.8px;font-weight:700;padding:9px 12px;white-space:nowrap;text-align:center}
th:first-child{border-radius:10px 0 0 0}th:last-child{border-radius:0 10px 0 0}
.thc{display:flex;align-items:center;justify-content:center;gap:6px}
td{padding:4px 12px;text-align:center;vertical-align:middle;white-space:nowrap;border-bottom:1px solid #e2e8f0;font-weight:600}
tr:nth-child(odd) td{background:#f8fafc}
td.foto{padding:0 6px}
.foto img{width:38px;height:20px;object-fit:cover;border-radius:5px;border:1px solid #cbd5e1;display:block;margin:2px auto}
.foto i{display:block;width:38px;height:20px;border-radius:5px;background:#e2e8f0;margin:2px auto}
.afi{display:inline-block;padding:3px 8px;line-height:14px;border-radius:6px;background:#fffbeb;border:1px solid #fcd34d;color:#b45309;font-weight:800;font-family:Consolas,"Courier New",monospace}
.desc{color:#0f172a;font-weight:800}
.est{display:inline-block;padding:3px 10px;line-height:14px;border-radius:999px;background:#d1fae5;color:#047857;font-weight:800;font-size:11.5px}
.pie{flex:none;margin-top:8px;height:64px;background:#0f172a;border-top:4px solid #35ff69;display:flex;align-items:center;justify-content:center;padding:0 22px;gap:14px;color:#e2e8f0;position:relative}
.pie .it{display:flex;align-items:center;gap:8px;font-size:12px;padding:0 14px 0 0;border-right:1px solid #334155}
.pie .it:nth-last-child(2){border-right:0}
.pie .ic{width:30px;height:30px;border-radius:50%;background:#35ff69;display:flex;align-items:center;justify-content:center;flex:none}
.pie .pg{position:absolute;right:22px;top:9px;text-align:center;background:#1e293b;border:1px solid #334155;border-radius:10px;padding:4px 14px 6px}
.pie .pg span{display:block;font-size:9px;letter-spacing:2px;color:#94a3b8;font-weight:700;padding:0 0 2px}
.pie .pg b{display:block;font-size:18px;color:#35ff69;padding:0 0 3px}
</style></head><body><div class="hoja">
  <div class="hd"><div class="glow"></div>
    <div class="logo">${logo ? `<img src="${logo}">` : '<b style="font-size:34px;color:#35ff69">FRC</b>'}</div>
    <div class="sep"></div>
    <div class="tt"><small>FAST RENTAL CHILE · ARRIENDO DE EQUIPOS</small><b>EQUIPOS DISPONIBLES PARA ARRIENDO</b><em>Arrendamos soluciones, impulsamos tu proyecto</em></div>
    <div class="sep2"></div><div class="fe"><span>FECHA</span><b>${esc(fecha)}</b></div>
  </div>
  <div class="kp"><span class="tot">Equipos disponibles: <b>${nTotal}</b></span>${tiposDe(filas).map(([t, n]) => `<span class="ti">${esc(t)}: <b>${n}</b></span>`).join('')}</div>
  <div class="tb"><table>
    <tr>${th('foto', 'Foto')}${th('afi', 'AFI')}${th('desc', 'Descripción')}${th('marca', 'Marca')}${th('modelo', 'Modelo')}${th('anio', 'Año')}${th('estado', 'Estado')}</tr>
    ${filas.map(e => `<tr><td class="foto">${e.foto ? `<img src="${esc(e.foto)}" crossorigin="anonymous">` : '<i></i>'}</td><td><span class="afi">${esc(e.afi)}</span></td><td class="desc">${esc(String(e.tipo || '').toUpperCase())}</td><td>${esc(String(e.marca || '').toUpperCase())}</td><td>${esc(String(e.modelo || '-').toUpperCase())}</td><td>${esc(e.anioReg || '-')}</td><td><span class="est">● Disponible</span></td></tr>`).join('')}
  </table></div>
  <div class="pie">
    ${CONTACTO.map(([k, t]) => `<div class="it"><div class="ic">${svg(k, '#0f172a')}</div><div>${t}</div></div>`).join('')}
    <div class="pg"><span>PÁGINA</span><b>${pag} / ${total}</b></div>
  </div>
</div></body></html>`;

/** Fotos y logo → data: URL (así el dibujo nativo no queda bloqueado por imágenes de otro dominio). */
const fotosADataURL = async (doc) => {
  await Promise.all([...doc.images].map(async (im) => {
    if (!im.src || im.src.startsWith('data:')) return;
    try {
      const b = await (await fetch(im.src, { mode: 'cors' })).blob();
      const url = await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(b); });
      await new Promise(ok => { im.onload = im.onerror = ok; im.src = url; });
    } catch (_) { im.style.visibility = 'hidden'; }
  }));
};
/** Arma y descarga el PDF (A4 horizontal). */
export const descargarDisponiblesPDF = async () => {
  const lista = equiposDisponibles();
  if (!lista.length) return alert('No hay equipos en estado Disponible.');
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas');
  await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
  const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'icons/logo-frc-neon.png';
  const hoy = new Date(), fecha = `${String(hoy.getDate()).padStart(2, '0')}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${hoy.getFullYear()}`;
  const paginas = []; for (let i = 0; i < lista.length; i += POR_PAGINA) paginas.push(lista.slice(i, i + POR_PAGINA));
  const pdf = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  for (let k = 0; k < paginas.length; k++) {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:1123px;height:794px;border:0';
    document.body.appendChild(fr);
    try {
      await new Promise(ok => { fr.onload = ok; fr.srcdoc = htmlPagina({ filas: paginas[k], pag: k + 1, total: paginas.length, fecha, nTotal: lista.length, logo }); });
      const doc = fr.contentDocument;
      await Promise.all([...doc.images].map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))));
      [...doc.images].forEach(im => { if (!im.naturalWidth) im.style.visibility = 'hidden'; });   // foto que no cargó: queda el recuadro
      // 2026-12-17: dibujo NATIVO del navegador (foreignObject): el modo normal de html2canvas bajaba el texto en Windows.
      // Las fotos se pasan antes a data: para que el canvas no quede "contaminado"; si falla, se usa el modo normal.
      await fotosADataURL(doc);
      const op = { scale: 2, backgroundColor: '#ffffff', useCORS: true, width: 1123, height: 794, windowWidth: 1123, windowHeight: 794 };
      let canvas;
      try { canvas = await window.html2canvas(doc.body, { ...op, foreignObjectRendering: true }); canvas.toDataURL('image/jpeg', 0.5); }
      catch (e) { console.warn('[PDF disponibles] modo normal', e); canvas = await window.html2canvas(doc.body, op); }
      if (k) pdf.addPage('a4', 'landscape');
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
    } finally { fr.remove(); }
  }
  pdf.save(`Equipos_disponibles_${fecha}.pdf`);
};
