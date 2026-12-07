// =====================================================================
// CORE · Descargar un HTML como PDF (html2canvas + jsPDF) · 2026-12-03
// A4 horizontal, ancho completo; si es más alto que la hoja se reparte en páginas.
// =====================================================================
const cargarScript = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + glob + ' (¿sin internet?)')); document.head.appendChild(s); }));
export const descargarPDFHtml = async (html, nombre) => {
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:1100px;height:800px;border:0';
  document.body.appendChild(fr);
  try {
    await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas');
    await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
    await new Promise(ok => { fr.onload = ok; fr.srcdoc = html; });
    const doc = fr.contentDocument;
    await Promise.all([...doc.images].map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))));
    doc.body.style.padding = '24px';
    fr.style.height = doc.body.scrollHeight + 60 + 'px';
    const canvas = await window.html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 1100 });
    const pdf = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const W = 297, H = 210, m = 6, w = W - 2 * m, h = canvas.height * w / canvas.width;
    const img = canvas.toDataURL('image/jpeg', 0.92);
    if (h <= H - 2 * m) pdf.addImage(img, 'JPEG', m, m, w, h);
    else for (let y = 0, p = 0; y < h; y += H - 2 * m, p++) { if (p) pdf.addPage(); pdf.addImage(img, 'JPEG', m, m - y, w, h); }
    pdf.save(nombre);
  } catch (e) { alert('No se pudo generar el PDF: ' + (e.message || e)); }
  finally { fr.remove(); }
};
