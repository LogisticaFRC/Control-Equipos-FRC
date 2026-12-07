// =====================================================================
// CORE · Firmas más grandes y nítidas al imprimir (2026-12-07)
// recortarFirma(src): quita el espacio en blanco alrededor del trazo (las firmas se guardaban
// con mucho margen y salían chicas). Sirve para las firmas ya guardadas.
// recortarFirmasEn(nodo): recorta las <img data-firma> de un HTML antes de pasarlo a PDF.
// =====================================================================
const cache = new Map();
export const recortarFirma = (src) => {
  if (!src || !String(src).startsWith('data:image')) return Promise.resolve(src);
  if (cache.has(src)) return cache.get(src);
  const p = new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
        const { data, width: W, height: H } = ctx.getImageData(0, 0, c.width, c.height);
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, a = data[i + 3];
          const tinta = a > 30 && !(data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235);   // trazo (no transparente ni blanco)
          if (tinta) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) return ok(src);
        const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04) + 4;
        x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        const k = Math.max(1, Math.min(3, 240 / h));   // firmas guardadas chicas → se agrandan con suavizado para que no se vean pixeladas
        const o = document.createElement('canvas'); o.width = Math.round(w * k); o.height = Math.round(h * k);
        const oc = o.getContext('2d'); oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high';
        oc.drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height);
        ok(o.toDataURL('image/png'));
      } catch (_) { ok(src); }
    };
    img.onerror = () => ok(src);
    img.src = src;
  });
  cache.set(src, p);
  return p;
};
export const recortarFirmasEn = async (nodo) => {
  const imgs = [...nodo.querySelectorAll('img[data-firma]')];
  await Promise.all(imgs.map(async (im) => {
    const nuevo = await recortarFirma(im.getAttribute('src'));
    if (nuevo && nuevo !== im.getAttribute('src')) await new Promise(r => { im.onload = im.onerror = r; im.src = nuevo; });
  }));
};
