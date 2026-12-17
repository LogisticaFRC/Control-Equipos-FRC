// =====================================================================
// INVENTARIO · PDF "EQUIPOS DISPONIBLES PARA ARRIENDO" (2026-12-17)
// Hoja comercial (A4 horizontal) con los equipos en estado DISPONIBLE: foto chica, AFI, descripción, marca,
// modelo, año y estado. Encabezado con logo y fecha del día; pie con los datos de contacto de FRC.
// Varias páginas si no caben (20 por hoja), cada una con su encabezado, pie y "Página X de N".
// =====================================================================
import { dbEquipos } from '../../core/store.js';
import { normalizarClave } from '../../core/utils.js';
import { esEquipoOtros } from './inventario.mapper.js';

const POR_PAGINA = 20;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cargarScript = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); }));

/** Equipos DISPONIBLES (sin AFI OTROS), ordenados por descripción y AFI. */
export const equiposDisponibles = () => dbEquipos.value
  .filter(e => !esEquipoOtros(e) && normalizarClave(e.disponibilidad) === normalizarClave('Disponible'))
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

const htmlPagina = ({ filas, pag, total, fecha, nTotal, logo }) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}body{width:1123px;height:794px;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a;overflow:hidden}
.hoja{width:1123px;height:794px;display:flex;flex-direction:column;position:relative}
.hd{height:118px;display:flex;align-items:stretch;background:#fff;position:relative;overflow:hidden}
.logo{width:300px;display:flex;flex-direction:column;justify-content:center;padding-left:26px}
.logo img{height:58px;width:auto;object-fit:contain;align-self:flex-start}
.logo small{font-size:7.5px;font-weight:800;letter-spacing:.3px;white-space:nowrap;color:#0b3d2e;margin-top:5px}
.cuna{position:absolute;top:0;bottom:0;width:22px;background:#7ac142;transform:skewX(-24deg)}
.titulo{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px 0 4px 60px}
.titulo .t1{font-size:38px;font-weight:900;font-style:italic;color:#0b3d2e;letter-spacing:-.5px;line-height:1}
.titulo .t2{display:flex;align-items:center;gap:14px;margin-top:6px}
.titulo .t2 b{font-size:26px;font-weight:900;font-style:italic;color:#6aae2b;line-height:1}
.titulo .t2 i{display:block;width:80px;height:3px;background:#6aae2b;border-radius:2px}
.fecha{width:250px;background:#0b3d2e;color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:center;clip-path:polygon(16% 0,100% 0,100% 100%,0 100%);padding-left:30px}
.fecha span{font-size:10px;letter-spacing:2px;color:#b6e38d;font-weight:700}
.fecha b{font-size:26px;font-weight:800;margin-top:2px}
.fecha em{font-style:normal;font-size:10px;color:#cbd5e1;margin-top:4px}
.barra{height:6px;background:linear-gradient(90deg,#0b3d2e,#6aae2b 60%,#b6e38d)}
table{width:calc(100% - 40px);margin:10px 20px 0;border-collapse:collapse;font-size:12.5px}
th{background:#0b3d2e;color:#fff;font-size:12px;text-transform:uppercase;letter-spacing:.6px;padding:7px 8px 10px;text-align:left;border-right:1px solid #1f5a44}
th:last-child{border-right:0}
td{padding:3px 8px 6px;border-bottom:1px solid #e2e8f0;vertical-align:middle;font-weight:700;height:27px}
tr:nth-child(even) td{background:#f3f8ee}
.afi{text-align:center;font-weight:900;color:#0b3d2e}
.foto{width:46px;padding:2px 4px 3px;text-align:center}
.foto img{width:38px;height:24px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;display:block;margin:0 auto}
.foto span{display:block;width:38px;height:24px;border-radius:4px;background:#e2e8f0;margin:0 auto}
.anio{text-align:center}
.est{color:#3f8f1f;font-weight:800;white-space:nowrap}
.est i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#6aae2b;margin-right:6px;box-shadow:0 0 0 3px #d9f2c2;vertical-align:1px}
.resumen{margin:8px 20px 0;font-size:11px;color:#475569;display:flex;justify-content:space-between}
.resumen b{color:#0b3d2e}
.pie{margin-top:auto;height:74px;background:#0b3d2e;display:flex;align-items:center;padding:0 24px;gap:18px;color:#fff;position:relative;overflow:hidden}
.pie .it{display:flex;align-items:center;gap:9px;font-size:13px;padding-right:18px;border-right:1px solid #2f6b52;line-height:1.35}
.pie .it:last-of-type{border-right:0}
.pie .ic{width:34px;height:34px;border-radius:50%;background:#7ac142;display:flex;align-items:center;justify-content:center;flex:none}
.pie .marca{margin-left:auto;text-align:right;font-weight:900;font-style:italic;font-size:24px;letter-spacing:1px}
.pie .marca small{display:block;font-size:9px;font-style:normal;letter-spacing:2px;font-weight:700;color:#b6e38d}
.pie .rayas{position:absolute;right:190px;top:0;bottom:0;width:60px;background:repeating-linear-gradient(115deg,transparent 0 14px,#6aae2b 14px 20px);opacity:.55}
</style></head><body><div class="hoja">
  <div class="hd">
    <div class="logo">${logo ? `<img src="${logo}">` : '<b style="font-size:34px;font-style:italic;color:#0b3d2e">FRC</b>'}<small>ARRENDAMOS SOLUCIONES, IMPULSAMOS TU PROYECTO</small></div>
    <div class="cuna" style="left:318px"></div><div class="cuna" style="left:346px;background:#0b3d2e;width:10px"></div>
    <div class="titulo"><div class="t1">EQUIPOS DISPONIBLES</div><div class="t2"><i></i><b>PARA ARRIENDO</b><i></i></div></div>
    <div class="fecha"><span>FECHA</span><b>${esc(fecha)}</b><em>Página ${pag} de ${total}</em></div>
  </div>
  <div class="barra"></div>
  <table>
    <tr><th style="width:52px">Foto</th><th style="width:80px;text-align:center">AFI</th><th>Descripción</th><th style="width:170px">Marca</th><th style="width:230px">Modelo</th><th style="width:70px;text-align:center">Año</th><th style="width:120px">Estado</th></tr>
    ${filas.map(e => `<tr><td class="foto">${e.foto ? `<img src="${esc(e.foto)}" crossorigin="anonymous">` : '<span></span>'}</td><td class="afi">${esc(e.afi)}</td><td>${esc(String(e.tipo || '').toUpperCase())}</td><td>${esc(String(e.marca || '').toUpperCase())}</td><td>${esc(String(e.modelo || '-').toUpperCase())}</td><td class="anio">${esc(e.anioReg || '-')}</td><td class="est"><i></i>Disponible</td></tr>`).join('')}
  </table>
  <div class="resumen"><span><b>${nTotal}</b> equipo(s) disponibles para arriendo</span><span>Sujeto a disponibilidad al momento de la reserva · valores y condiciones a consultar</span></div>
  <div class="pie">
    ${CONTACTO.map(([k, t]) => `<div class="it"><div class="ic">${svg(k)}</div><div>${t}</div></div>`).join('')}
    <div class="rayas"></div>
    <div class="marca">FRC<small>FAST RENTAL CHILE</small></div>
  </div>
</div></body></html>`;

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
      const canvas = await window.html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', useCORS: true, width: 1123, height: 794, windowWidth: 1123 });
      if (k) pdf.addPage('a4', 'landscape');
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
    } finally { fr.remove(); }
  }
  pdf.save(`Equipos_disponibles_${fecha}.pdf`);
};
