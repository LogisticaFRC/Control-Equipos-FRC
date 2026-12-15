// =====================================================================
// HISTORIAL · "VER" CON TODO (2026-12-15)
// Al apretar Ver se arma UN PDF con: el report (escaneado subido a mano, o el de la app armado al momento)
// + el ART + el Registro de Bloqueo si se subieron aparte. Si el ART / bloqueo se SEPARARON del mismo PDF
// completo (ya vienen adentro), no se repiten. Las fotos (JPG/PNG) se agregan como página.
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { TABLAS } from '../../core/tablas.js';
import { abrirDocumento, idDocApp } from '../mecanicos/doc-app.js';
import { generarPDF } from '../mecanicos/mecanicos.service.js';

const PDFLIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
let cargaLib = null;
const pdfLib = () => {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!cargaLib) cargaLib = new Promise((ok, mal) => { const s = document.createElement('script'); s.src = PDFLIB_URL; s.onload = () => ok(window.PDFLib); s.onerror = () => { cargaLib = null; mal(new Error('No se pudo cargar el armador de PDF (revisa la conexión).')); }; document.head.appendChild(s); });
  return cargaLib;
};
const nombreArchivo = (u) => { try { return decodeURIComponent(String(u || '').split('?')[0].split('/').pop()); } catch (_) { return String(u || ''); } };
/** ¿El ART / bloqueo se separó del mismo PDF completo? (nombre "<n>_ART_<archivo original>.pdf") */
const separadoDe = (u, completo) => {
  if (!u || !completo || idDocApp(completo)) return false;
  const base = nombreArchivo(completo).replace(/^\d+_/, '').replace(/\.pdf$/i, '');
  const n = nombreArchivo(u);
  return !!base && /_(ART|BLOQUEO)_/.test(n) && n.replace(/\.pdf$/i, '').endsWith(base);
};
/** Documentos extra (ART / bloqueo) que NO vienen dentro del report. */
export const extrasDe = (i) => [['ART', i.linkArt], ['Bloqueo', i.linkBloqueo]].filter(([, u]) => u && !separadoDe(u, i.linkDrive));

export const armandoVer = Vue.ref(null);
export const verDocumento = async (i) => {
  const extras = extrasDe(i);
  if (!extras.length && i.linkDrive) return abrirDocumento(i.linkDrive);   // solo el report: como siempre
  const movil = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const w = movil ? null : window.open('', '_blank');
  if (w) w.document.write('<p style="font-family:Arial;padding:30px">Armando el documento (report + ART + bloqueo)…</p>');
  armandoVer.value = i.id;
  try {
    const PDFLib = await pdfLib();
    const out = await PDFLib.PDFDocument.create();
    const agregar = async (blob, etiqueta) => {
      const tipo = blob.type || '';
      const bytes = await blob.arrayBuffer();
      const cab = new Uint8Array(bytes.slice(0, 4));
      const esPdf = /pdf/i.test(tipo) || (cab[0] === 0x25 && cab[1] === 0x50);
      if (esPdf) {
        const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
        return;
      }
      const esPng = cab[0] === 0x89 && cab[1] === 0x50;
      const img = esPng ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      const A4 = [595.28, 841.89], hor = img.width > img.height, [W, H] = hor ? [A4[1], A4[0]] : A4;
      const k = Math.min((W - 40) / img.width, (H - 40) / img.height);
      const pg = out.addPage([W, H]);
      pg.drawImage(img, { x: (W - img.width * k) / 2, y: (H - img.height * k) / 2, width: img.width * k, height: img.height * k });
    };
    const bajar = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('no se pudo descargar (' + r.status + ')'); return r.blob(); };
    // 1) report
    if (i.linkDrive) {
      const id = idDocApp(i.linkDrive);
      if (id) {
        const r = (await sb(supabaseClient.from(TABLAS.MEC_INTERVENCIONES).select('*').eq('id', id).limit(1)))[0];
        if (!r) throw new Error(`No existe el report APP-${id} (pudo ser eliminado).`);
        await agregar(await generarPDF(r), 'Report');
      } else await agregar(await bajar(i.linkDrive), 'Report');
    }
    // 2) ART y bloqueo subidos aparte
    const fallas = [];
    for (const [t, u] of extras) { try { await agregar(await bajar(u), t); } catch (e) { fallas.push(`${t}: ${errMsg(e)}`); } }
    const nombre = `Documento AFI ${i.afi} ${String(i.fecha || '').slice(0, 10)}${extras.length ? ' (con ' + extras.map(x => x[0]).join(' y ') + ')' : ''}.pdf`;
    const url = URL.createObjectURL(new File([await out.save()], nombre, { type: 'application/pdf' }));
    if (fallas.length) alert('Se armó el documento, pero no se pudo agregar:\n' + fallas.join('\n'));
    if (w) { w.location.href = url; return; }
    const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    if (w) w.close();
    alert('No se pudo armar el documento: ' + errMsg(err));
  } finally { armandoVer.value = null; }
};
