// =====================================================================
// FORMATOS · PAUTAS DE MANTENCIÓN EN BLANCO (2026-12-15)
//   PDF: se genera con el mismo formato que llenan los técnicos en la app (siempre actualizado).
//   Excel: archivos en plantillas/pautas/ (para imprimir o llenar a mano).
// =====================================================================
import { PAUTAS, pautaVacia, hojaPauta } from '../mecanicos/pautas.js';
import { libsPDF, renderHTML } from '../mecanicos/mecanicos.service.js';
import { ANCHO_VERTICAL } from '../mecanicos/hojas.js';
import { logoDataURL } from '../../core/excel.js';

const ARCHIVO = { EX: 'EXCAVADORA', RE: 'RETROEXCAVADORA', MT: 'MANIPULADOR_TELESCOPICO', MC: 'MINICARGADOR', GEN: 'GENERADOR', BH: 'BOMBA_HORMIGON', COM: 'COMPRESOR', TORRE: 'TORRE_ILUMINACION' };
/** Lista para la pantalla de Formatos (orden por código). */
export const PAUTAS_FORMATO = PAUTAS.map(p => ({ clave: p.clave, titulo: p.titulo.replace(/^PAUTA\s+(MANTENCION\s+)?/i, ''), codigo: p.codigo,
  excel: `plantillas/pautas/PAUTA_MANTENCION_${ARCHIVO[p.clave] || p.clave}.xlsx` })).sort((a, b) => a.codigo.localeCompare(b.codigo));

export const generandoPauta = Vue.ref('');
/** PDF de la pauta en blanco (A4 vertical; si es larga se achica para que quepa). */
export const descargarPautaVacia = async (clave) => {
  const p = PAUTAS.find(x => x.clave === clave);
  if (!p || generandoPauta.value) return;
  generandoPauta.value = clave;
  try {
    const { html2canvas, jsPDF } = await libsPDF();
    const logo = (await logoDataURL())?.url || '';
    const r = { tipo: 'MANTENCION', pauta: pautaVacia(p), mecanicos: [], supervisor: {} };
    const c = await renderHTML(hojaPauta(r, logo, ANCHO_VERTICAL), ANCHO_VERTICAL, html2canvas);
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let w = 210, h = c.height * w / c.width;
    if (h > 297) { h = 297; w = c.width * h / c.height; }
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w) / 2, 0, w, h);
    const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.output('blob')); a.download = `${p.titulo} ${p.codigo} (en blanco).pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) { alert('No se pudo generar la pauta: ' + (err && err.message ? err.message : err)); }
  finally { generandoPauta.value = ''; }
};
