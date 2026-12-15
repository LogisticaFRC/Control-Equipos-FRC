// =====================================================================
// OFICINA TÉCNICA · INFORME PDF DE ACTIVIDADES DE UN CONTRATO (2026-12-15)
// Todo lo hecho a los equipos del contrato en el periodo (mes o año), según el Historial:
// puestas en marcha, mantenciones, reparaciones / fallas, inspecciones, conexiones, retiros…
// + movimientos de equipos (entran / salen de las áreas del contrato) + avisos de documentos.
// Sin valores ($): es el informe de actividades (el de valores es "PDF del mes").
// =====================================================================
import { formatDateForDisplay } from '../../core/utils.js';
import { claseMantencion } from '../../core/horometros.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const up = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const corto = (t, n = 230) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Categoría de la actividad (para el resumen y el color). */
export const CATEGORIAS = [
  { k: 'PEM', t: 'Puesta en marcha', c: '#16a34a', re: /PUESTA EN MARCHA/ },
  { k: 'MAN', t: 'Mantención', c: '#0891b2', re: /MANTENCION|SERVICIO/ },
  { k: 'REP', t: 'Reparación / falla', c: '#dc2626', re: /FALLA|REPARACION|DANO/ },
  { k: 'INS', t: 'Inspección / pruebas', c: '#7c3aed', re: /INSPECCION|CHECK LIST|PRUEBAS/ },
  { k: 'CON', t: 'Conexión / desconexión', c: '#ea580c', re: /CONEXION|DESCONEXION/ },
  { k: 'IMP', t: 'Implementación / estandarización', c: '#0f766e', re: /IMPLEMENTACION|ESTANDARIZACION/ },
  { k: 'RET', t: 'Retiro', c: '#64748b', re: /RETIRO/ },
  { k: 'OTR', t: 'Otras', c: '#475569', re: /.*/ }
];
export const categoriaDe = (r) => {
  if (claseMantencion(r)) return CATEGORIAS[1];
  const u = up(r.causa);
  return CATEGORIAS.find(c => c.re.test(u)) || CATEGORIAS[CATEGORIAS.length - 1];
};

/** Arma y descarga el PDF. regs = [{ r, eq }], movs = [{ m, fecha, sentido, eq }]. */
export const informeActividades = async ({ c, regs, movs, periodo, ubic }) => {
  const cats = CATEGORIAS.map(k => ({ ...k, n: regs.filter(x => categoriaDe(x.r).k === k.k).length })).filter(k => k.n);
  const afisConAct = new Set(regs.map(x => up(x.r.afi)));
  const tecnicos = (r) => [r.mec1, r.mec2, r.mec3, r.mec4].filter(Boolean).join(', ');
  const kpi = (t, v, col = '#0f172a') => `<div><small>${t}</small><b style="color:${col}">${v}</b></div>`;
  const filaAct = (x) => {
    const r = x.r, cat = categoriaDe(r);
    const trabajo = [r.causa, r.tipoMant && r.tipoMant !== r.causa ? r.tipoMant : ''].filter(Boolean).join(' · ');
    return `<tr><td>${formatDateForDisplay(r.fecha)}</td><td class="l"><b>AFI ${esc(r.afi)}</b><br><span class="m">${esc(x.eq ? [x.eq.tipo, x.eq.marca, x.eq.modelo].filter(Boolean).join(' ') : r.equipo)}</span></td>
      <td><span class="cat" style="background:${cat.c}">${cat.t}</span><div class="m">${esc(trabajo)}</div></td>
      <td class="l">${esc(corto([r.causaDetallada, r.descripcion].filter(Boolean).join(' — ')))}</td>
      <td class="l">${esc(tecnicos(r))}</td><td>${esc(r.horometro || '')}</td><td>${esc(r.horaTotal || '')}</td><td>${esc(r.numeroOT || r.numeroFolio || '')}</td></tr>`;
  };
  const eqs = [...c.actuales].sort((a, b) => String(a.afi).localeCompare(String(b.afi), undefined, { numeric: true }));
  const filasEq = eqs.map(e => `<tr><td><b>AFI ${esc(e.afi)}</b></td><td class="l">${esc(e.tipo)}</td><td class="l">${esc([e.marca, e.modelo].filter(Boolean).join(' '))}</td><td class="l">${esc(ubic(e))}</td><td>${esc(e.estado || '')}</td><td><b>${regs.filter(x => up(x.r.afi) === up(e.afi)).length}</b></td></tr>`).join('');
  const filasMov = movs.map(x => `<tr><td>${formatDateForDisplay(x.fecha)}</td><td class="l"><b>AFI ${esc(x.m.afi)}</b> <span class="m">${esc(x.eq ? x.eq.tipo : '')}</span></td><td><span class="cat" style="background:${x.sentido === 'ENTRA' ? '#16a34a' : '#d97706'}">${x.sentido}</span></td><td>${esc(x.m.tipo)}</td><td class="l">${esc(x.m.origen || '—')} → <b>${esc(x.m.destino || '—')}</b></td><td>${esc(x.m.estado)}</td></tr>`).join('');
  const filasAv = c.avisos.map(a => `<tr><td><b>${esc(a.v.patente)}</b></td><td class="l">${esc(a.titulo)}</td><td class="l" style="color:${a.rojo ? '#dc2626' : '#b45309'};font-weight:700">${esc(a.detalle)}</td></tr>`).join('');
  const seccion = (t, n, cuerpo) => `<h2>${t} <span>${n}</span></h2>${cuerpo}`;
  const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'icons/logo-frc-neon.png';
  const areas = (c.areas && c.areas.length ? c.areas : [c.nombre]).map(a => esc(a)).join(' · ');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:0;font-size:10.5px}.hoja{width:1040px;margin:0 auto}
    .hd{background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:4px solid #35ff69;border-radius:6px}.hd img{height:42px;width:140px;display:block}.hd>div{flex:1;text-align:center;padding-right:140px}.hd b{font-size:20px;display:block;text-align:center}.hd span{font-size:10px;color:#94a3b8;display:block;text-align:center;text-transform:uppercase;letter-spacing:1px}
    .sub{font-size:10px;color:#475569;margin:8px 2px 0;text-align:center}
    .kp{display:flex;gap:8px;margin:12px 0}.kp div{flex:1;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px 10px;background:#f8fafc;text-align:center}.kp small{display:block;font-size:8px;text-transform:uppercase;color:#64748b;font-weight:700}.kp b{font-size:18px}
    .cats{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-bottom:6px}.cats div{border-radius:6px;color:#fff;padding:4px 10px 7px;font-weight:700}.cats b{font-size:14px;margin-left:6px}
    h2{font-size:12px;text-transform:uppercase;text-align:center;margin:16px 0 6px;padding:4px 0 7px;border-bottom:2px solid #0f172a}h2 span{background:#0f172a;color:#35ff69;border-radius:9px;padding:1px 7px 3px;font-size:10px;margin-left:4px}
    table{width:100%;border-collapse:collapse}th{background:#1e293b;color:#fff;padding:5px 6px 9px;font-size:8.5px;text-transform:uppercase;text-align:center;vertical-align:top}td{padding:4px 6px 7px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:top}tr:nth-child(even) td{background:#f8fafc}
    .l{text-align:center}.m{color:#64748b;font-size:9px}.cat{display:inline-block;color:#fff;border-radius:4px;padding:1px 6px 4px;font-size:8.5px;font-weight:700;white-space:nowrap}.vacio{color:#94a3b8;padding:10px;text-align:center}
    tr{page-break-inside:avoid}.ft{margin-top:12px;text-align:center;font-size:9px;color:#94a3b8;display:flex;justify-content:space-between}</style></head><body><div class="hoja">
    <div class="hd"><img src="${logo}" onerror="this.style.display='none'"><div><span>Oficina Técnica · Informe de actividades del contrato</span><b>${esc(c.nombre)} · ${esc(periodo)}</b></div></div>
    <p class="sub"><b>Cliente:</b> ${esc(c.empresa)} &nbsp; · &nbsp; <b>Áreas:</b> ${areas}</p>
    <div class="kp">${kpi('Equipos en el contrato', eqs.length)}${kpi('Equipos intervenidos', afisConAct.size)}${kpi('Actividades', regs.length)}${kpi('Puestas en marcha', cats.find(k => k.k === 'PEM')?.n || 0, '#16a34a')}${kpi('Mantenciones', cats.find(k => k.k === 'MAN')?.n || 0, '#0891b2')}${kpi('Reparaciones / fallas', cats.find(k => k.k === 'REP')?.n || 0, '#dc2626')}${kpi('Movimientos', movs.length)}${kpi('Avisos documentos', c.avisos.length, c.avisos.length ? '#dc2626' : '#16a34a')}</div>
    ${cats.length ? `<div class="cats">${cats.map(k => `<div style="background:${k.c}">${k.t}<b>${k.n}</b></div>`).join('')}</div>` : ''}
    ${seccion('Actividades realizadas', regs.length, regs.length ? `<table><tr><th>Fecha</th><th class="l">Equipo</th><th>Actividad</th><th class="l">Detalle</th><th class="l">Técnicos</th><th>Horóm.</th><th>Horas</th><th>N° OT</th></tr>${regs.map(filaAct).join('')}</table>` : '<p class="vacio">Sin actividades registradas en el periodo.</p>')}
    ${seccion('Movimientos de equipos', movs.length, movs.length ? `<table><tr><th>Fecha</th><th class="l">Equipo</th><th>Sentido</th><th>Tipo</th><th class="l">Origen → destino</th><th>Estado</th></tr>${filasMov}</table>` : '<p class="vacio">Sin movimientos hacia o desde el contrato en el periodo.</p>')}
    ${seccion('Equipos del contrato', eqs.length, eqs.length ? `<table><tr><th>AFI</th><th class="l">Tipo</th><th class="l">Marca / modelo</th><th class="l">Ubicación</th><th>Estado</th><th>Actividades</th></tr>${filasEq}</table>` : '<p class="vacio">Sin equipos hoy en las áreas del contrato.</p>')}
    ${seccion('Avisos de documentos (hoy)', c.avisos.length, c.avisos.length ? `<table><tr><th>Equipo</th><th class="l">Documento</th><th class="l">Estado</th></tr>${filasAv}</table>` : '<p class="vacio">Sin documentos vencidos ni por vencer.</p>')}
    <div class="ft"><span>Fast Rental Chile · actividades según el Historial de mantenciones y Movimientos</span><span>Generado ${new Date().toLocaleString('es-CL')}</span></div></div></body></html>`;
  const { descargarPDFHtml } = await import('../../core/pdf-html.js');
  await descargarPDFHtml(html, `Informe_actividades_${c.nombre}_${periodo}.pdf`.replace(/[^\w.-]+/g, '_'));
};
