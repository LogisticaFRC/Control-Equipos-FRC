// =====================================================================
// LECTURA GRATIS DE DOCUMENTOS ESCANEADOS (OCR en el navegador, sin costo ni claves)
// ---------------------------------------------------------------------
// Usa pdf.js (para ver las páginas del PDF) + Tesseract.js (lee el texto IMPRESO).
// La letra a mano NO se lee bien con este método, así que solo se sacan datos impresos:
//   · Qué es cada página: INTERVENCIÓN MECÁNICA, PAUTA DE MANTENCIÓN, ART u ORDEN DE COMPRA
//   · N° de folio de la hoja (impreso en color, ej. Nº 000214)
//   · Si el PDF trae ART → "Uso de ART = SI"
//   · Si trae una OC impresa → N° de OC
//   · El tipo de equipo de la pauta ("PAUTA MANTENCION COMPRESOR" → COMPRESOR)
// Las librerías se cargan solo la primera vez que se usa (no hacen más lenta la página).
// Regla: una hoja de INTERVENCIÓN siempre es intervención; una PAUTA es mantención
// (la intervención a veces se escribe en una pauta, eso lo corrige el usuario).
// =====================================================================
const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const MAX_PAGINAS = 15;      // páginas que se revisan por documento (se dibujan de a una)
const ESCALA = 2;            // resolución con que se dibuja cada página (2 ≈ 150 dpi)

const sinTildes = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const cargas = {};
const cargarScript = (url, global) => {
  if (window[global]) return Promise.resolve(window[global]);
  if (!cargas[url]) cargas[url] = new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = url; s.onload = () => ok(window[global]);
    s.onerror = () => { delete cargas[url]; mal(new Error('No se pudo cargar el lector de documentos (revisa la conexión).')); };
    document.head.appendChild(s);
  });
  return cargas[url];
};

let workerP = null;
const getWorker = async () => {
  if (!workerP) workerP = (async () => {
    const T = await cargarScript(TESS_URL, 'Tesseract');
    return T.createWorker('spa');
  })().catch(e => { workerP = null; throw e; });
  return workerP;
};
/** Libera la memoria del lector (al cerrar el panel). */
export const cerrarLector = async () => { if (workerP) { try { (await workerP).terminate(); } catch (_) {} workerP = null; } };

const extDe = (n) => String(n || '').split('.').pop().toLowerCase();

/** Prepara el archivo (PDF o imagen). Las páginas se dibujan de a UNA cuando se piden
 *  (así un PDF de 15 páginas no llena la memoria). Devuelve { total, n, pagina(k) → canvas }. */
const abrirArchivo = async (file) => {
  const ext = extDe(file.name);
  if (ext === 'pdf' || file.type === 'application/pdf') {
    const pdfjs = await cargarScript(PDFJS_URL, 'pdfjsLib');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    return {
      total: pdf.numPages, n: Math.min(pdf.numPages, MAX_PAGINAS),
      pagina: async (k) => {
        const page = await pdf.getPage(k + 1);
        const vp = page.getViewport({ scale: ESCALA });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        page.cleanup();
        return c;
      },
      cerrar: () => { try { pdf.destroy(); } catch (_) {} }
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return { total: 1, n: 1, pagina: async () => c, cerrar: () => {} };
  } finally { URL.revokeObjectURL(url); }
};

/** Canvas girado en sentido horario (90 / 180 / 270 grados). */
const rotarCanvas = (src, grados) => {
  const c = document.createElement('canvas');
  const lado = grados % 180 !== 0;
  c.width = lado ? src.height : src.width; c.height = lado ? src.width : src.height;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(grados * Math.PI / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
};
/** Copia de una zona del canvas usando solo el canal ROJO y en blanco/negro:
 *  así la tinta de color del folio (verde/azul/rojo oscuro) se ve negra y el fondo blanco. */
const recorteRojo = (src, x, y, w, h) => {
  x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
  w = Math.min(src.width - x, Math.floor(w)); h = Math.min(src.height - y, Math.floor(h));
  if (w < 10 || h < 10) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, x, y, w, h, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  for (let k = 0; k < d.data.length; k += 4) {
    const v = d.data[k] < 140 ? 0 : 255;
    d.data[k] = d.data[k + 1] = d.data[k + 2] = v;
  }
  ctx.putImageData(d, 0, 0);
  return c;
};

// ---------------------------------------------------------------------
// Qué es cada página (por sus textos impresos; tolera errores del OCR)
// ---------------------------------------------------------------------
// Se compara SIN espacios (el OCR a veces junta o separa palabras). Título = 3 puntos, resto = 1.
const CLAVES = {
  INTERVENCION: { titulo: ['INTERVENCIONMECANICA', 'CAUSADELAINTERVENCION', 'DESCRIPCIONDELOREALIZADO'],
    otras: ['LUGARINTERVENCION', 'USUARIOARRIENDO', 'VALEDECONSUMO', 'CAUSADELAFALLA', 'FALLAOPERACIONAL', 'HORAFALLA', 'MECANICORESPONSABLE', 'LUBRICANTEUTILIZADO', 'SERVICIOTECNICO'] },
  PAUTA: { titulo: ['PAUTAMANTENCION', 'PAUTADEMANTENCION', 'MECANICOSINVOLUCRADOS'],
    otras: ['REEMPLAZO', 'REFERENCIAFILTRO', 'LUBRICANTES', 'REPUESTOS', 'PROXMANT', 'FILTRODECOMBUSTIBLE', 'COMBUSTIBLEPRIMARIO', 'COMBUSTIBLESECUNDARIO', 'UNIDADCOMPRESORA', 'NIVELDEACEITE', 'NIVELDEREFRIGERANTE', 'LIQUIDOREFRIGERANTE', 'TIPOMANTENCION'] },
  ART: { titulo: ['CONTROLESCRITICOS', 'TARJETAVERDE', 'PREGUNTASTRANSVERSALES', 'VALIDACIONART'],
    otras: ['CONTROLCRITICO', 'TRABAJOSENSIMULTANEO', 'RIESGOSCRITICOS', 'OTROSRIESGOS', 'SUPERVISORQUE', 'ASIGNAELTRABAJO', 'EPPDEFINIDOS', 'SEGREGACION', 'FRECUENCIARADIAL', 'MEDIDADECONTROL', 'EQUIPOEJECUTOR', 'TRABAJADOR1', 'PLANIFICACIONDELTRABAJO', 'PROTOCOLODEEMERGENCIA'] },
  // 2026-12-14: REGISTRO DE BLOQUEO (FRC-RE-OP-015) para separarlo del PDF completo
  BLOQUEO: { titulo: ['REGISTRODEBLOQUEO', 'BLOQUEOPERSONAL', 'REGLASDEORO', 'ENERGIACERO', 'BLOQUEODEEQUIPO'],
    otras: ['SOLICITANTEDELBLOQUEO', 'MOTIVODELBLOQUEO', 'ENERGIASACONTROLAR', 'VERIFICACIONDEENERGIA', 'AISLAR', 'CANDADO', 'TARJETADEBLOQUEO', 'FRCREOP015', 'DETENEREQUIPO', 'CORTEDEENERGIA', 'INSTALARBLOQUEO'] },
  OC: { titulo: ['ORDENDECOMPRA'],
    otras: ['PROVEEDOR', 'CONDICIONDEPAGO', 'FORMADEPAGO', 'PRECIOUNITARIO', 'VALORNETO', 'SUBTOTAL', 'FACTURARA', 'DESPACHARA', 'FECHAENTREGA'] }
};
export const ETIQUETA_PAGINA = { INTERVENCION: 'Intervención mecánica', PAUTA: 'Pauta de mantención', ART: 'ART', BLOQUEO: 'Bloqueo de equipo', OC: 'Orden de compra', OTRO: 'Otro' };

const clasificar = (txt) => {
  const t = sinTildes(txt).replace(/[^A-Z0-9]/g, '');
  // 2026-12-14: el título "REGISTRO DE BLOQUEO" manda (aunque la hoja nombre el ART o el OCR cambie O por 0)
  if (/REG[I1L]STR[O0]DEBL[O0]QUE[O0]|BL[O0]QUE[O0]PERS[O0]NAL|REGLASDE[O0]R[O0]/.test(t)) return 'BLOQUEO';
  let mejor = 'OTRO', pts = 0;
  Object.entries(CLAVES).forEach(([k, c]) => {
    const p = c.titulo.reduce((s, w) => s + (t.includes(w) ? 3 : 0), 0) + c.otras.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0);
    if (p > pts) { pts = p; mejor = k; }
  });
  return pts >= 2 ? mejor : 'OTRO';
};

const palabrasDe = (data) => {
  if (data.words && data.words.length) return data.words;
  const out = [];
  (data.blocks || []).forEach(b => (b.paragraphs || []).forEach(p => (p.lines || []).forEach(l => (l.words || []).forEach(w => out.push(w)))));
  return out;
};

/** Busca en el texto (solo dígitos) un folio de 6 cifras que empiece con 0 (ej. 000214, 005119).
 *  Si el "Nº" se leyó como un dígito ("2005119") se toman las últimas 6. */
const folioDeTexto = (texto) => {
  for (const linea of String(texto || '').split('\n')) {
    for (const tok of linea.replace(/(\d)\s(?=\d)/g, '$1').match(/\d+/g) || []) {
      if (tok.length === 6 && tok[0] === '0') return tok;
      if (tok.length === 7 && tok[1] === '0' && tok[2] === '0') return tok.slice(1);
    }
  }
  return '';
};

/** N° de folio: se busca a la derecha del título (pauta) o bajo el título (intervención). */
const leerFolio = async (worker, canvas, palabras, tipo, textoPagina) => {
  const W = canvas.width, H = canvas.height;
  const ancla = palabras.find(w => w.bbox && w.bbox.y0 < H * 0.25 && (tipo === 'PAUTA' ? /PAUTA/.test(sinTildes(w.text)) : /INTERVEN/.test(sinTildes(w.text))));
  const zonas = [];
  if (ancla) {
    const h = ancla.bbox.y1 - ancla.bbox.y0;
    if (tipo === 'PAUTA') zonas.push([ancla.bbox.x0 + W * 0.25, ancla.bbox.y0 - h, W * 0.38, h * 3.2]);
    else zonas.push([ancla.bbox.x0, ancla.bbox.y1, W * 0.5, h * 3.5]);
  }
  zonas.push([W * 0.45, H * 0.02, W * 0.4, H * 0.1]);   // respaldo: arriba a la derecha
  await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '6' });
  try {
    for (const [x, y, w, h] of zonas) {
      const c = recorteRojo(canvas, x, y, w, h);
      if (!c) continue;
      const { data } = await worker.recognize(c);
      const f = folioDeTexto(data.text);
      if (f) return f;
    }
  } finally {
    await worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' });
  }
  const m = sinTildes(textoPagina).match(/N\s*[°º2O]?\s*[-:]?\s*(0\d{5})/);
  return m ? m[1] : '';
};

const leerOC = (txt) => {
  const t = sinTildes(txt);
  const num = (t.match(/ORDEN\s+DE\s+COMPRA[^0-9\n]{0,25}(\d{3,10})/) || t.match(/\bO\.?\s?C\.?\s*N?\s*[°º:#]?\s*(\d{3,10})/) || [])[1] || '';
  const tot = (t.match(/TOTAL[^0-9\n]{0,20}([\d.,]{4,})/) || [])[1] || '';
  return num ? { numero: num, total: tot ? Number(tot.replace(/[.,](\d{3})/g, '$1').replace(/[.,]\d{1,2}$/, '').replace(/\D/g, '')) || 0 : 0 } : null;
};

/** Monto chileno "1.234.567" / "1,234,567.00" → número. */
const aMonto = (s) => Number(String(s || '').replace(/[.,](\d{3})/g, '$1').replace(/[.,]\d{1,2}$/, '').replace(/\D/g, '')) || 0;
/** Datos de una ORDEN DE COMPRA desde su texto: N°, total, neto y proveedor (lo que se encuentre). */
export const datosOCDeTexto = (txt) => {
  const t = sinTildes(txt);
  const numero = (t.match(/ORDEN\s+DE\s+COMPRA[^0-9\n]{0,25}(\d{3,10})/) || t.match(/\bO\.?\s?C\.?\s*N?\s*[°º:#]?\s*(\d{3,10})/)
    || t.match(/COTIZACION[^0-9\n]{0,15}(\d{2,10})/) || [])[1] || '';
  // TOTAL final (no SUBTOTAL / TOTAL NETO): se toma el mayor monto que aparece en líneas "TOTAL"
  const totales = [...t.matchAll(/(^|[^B])TOTAL(?!\s*NETO)[^0-9\n]{0,25}\$?\s*([\d.,]{4,})/g)].map(m => aMonto(m[2]));
  const neto = aMonto((t.match(/(?:VALOR\s+NETO|TOTAL\s+NETO|NETO|SUBTOTAL)[^0-9\n]{0,20}\$?\s*([\d.,]{4,})/) || [])[1]);
  const total = totales.length ? Math.max(...totales) : 0;
  const lineas = String(txt || '').split(/\n/).map(l => l.trim()).filter(Boolean);
  let proveedor = '';
  const PROV = /^(PROVEEDOR|SE[ÑN]OR\s*\(?(ES)?\)?|SR(ES)?\.?|RAZ[OÓ]N SOCIAL|CLIENTE PROVEEDOR)\s*[:.]?\s*/i;
  const iProv = lineas.findIndex(l => /^(PROVEEDOR|SENOR|SR\b|SRES|RAZON SOCIAL)/.test(sinTildes(l)));
  if (iProv >= 0) {
    const resto = lineas[iProv].replace(PROV, '').trim();
    proveedor = (resto.length > 2 ? resto : (lineas[iProv + 1] || '')).replace(/\s{2,}.*/, '').slice(0, 60);
  }
  return { numero, total, neto, proveedor: proveedor.toUpperCase(), items: itemsDeTexto(txt) };
};
/** Montos de dinero de una línea, sin confundirlos con códigos de producto (2026-12-09):
 *  vale "$ 18.990", "18.990", "1.234.567,00", "$18990"; un número sin puntos ni $ solo si la línea no trae otro
 *  monto y no está pegado a letras / guiones (P550160, PE-2200, 80AH) ni es el 1er dato de la línea (código / ítem). */
export const montosDe = (l) => {
  const toks = String(l || '').replace(/\$\s+/g, '$').split(/\s+/).map(t => t.replace(/[;:)]+$/, '').replace(/[.,]$/, ''));
  const dinero = [], planos = [];
  const primeraPalabra = toks.findIndex(t => /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}/.test(t));   // los códigos suelen ir ANTES de la descripción
  toks.forEach((t, i) => {
    const pesos = t.startsWith('$'); const n = t.replace(/^\$/, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(n)) dinero.push(Number(n.replace(/\./g, '').replace(/,\d+$/, '')));
    else if (pesos && /^\d{3,9}(,\d{1,2})?$/.test(n)) dinero.push(Number(n.replace(/,\d+$/, '')));
    else if (i > 0 && primeraPalabra >= 0 && i > primeraPalabra && /^[1-9]\d{2,6}$/.test(n) && !/[A-Za-z\-\/]/.test(toks[i - 1].slice(-1) || '')) planos.push(Number(n));
  });
  return (dinero.length ? dinero : planos).filter(n => n >= 100);
};
/** Líneas de detalle (ítems) de una cotización / OC: "descripción  cant  precio unit.  total" o "descripción  total". */
export const itemsDeTexto = (txt) => {
  const out = [];
  const NO = /(SUB\s*TOTAL|TOTAL|NETO|I\.?V\.?A|DESCUENTO|EXENTO|RUT|FONO|TEL[EÉ]FONO|FECHA|P[AÁ]GINA|DIRECCI[OÓ]N|GIRO|CONDICI[OÓ]N|VENCIMIENTO)/i;
  String(txt || '').split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).forEach(l => {
    if (l.length < 6 || NO.test(sinTildes(l))) return;
    let m = l.match(/^(?:\d{1,3}[.)]?\s+)?(.*?[A-Za-zÁÉÍÓÚÑáéíóúñ].*?)\s+(\d{1,4}(?:[.,]\d{1,2})?)\s+(?:UN|UND|UNID|C\/U|PZA|KIT|LT|LTS)?\s*\$?\s*([\d.]{3,}(?:,\d{1,2})?)\s+\$?\s*([\d.]{3,}(?:,\d{1,2})?)$/i);
    if (m && !montosDe(l).includes(aMonto(m[4]))) m = null;   // el "total" era un código, no un monto
    if (m) { const total = aMonto(m[4]), unit = aMonto(m[3]); if (total >= 100) out.push({ descripcion: m[1].trim(), cantidad: Number(String(m[2]).replace(',', '.')) || 1, unitario: unit, total }); return; }
    m = l.match(/^(?:\d{1,3}[.)]?\s+)?(.*?[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}.*?)\s+\$\s*([\d.]{4,}(?:,\d{1,2})?)$/);   // "descripción  $ 45.000"
    if (m) { const total = aMonto(m[2]); if (total >= 100) out.push({ descripcion: m[1].trim(), cantidad: 1, unitario: total, total }); }
  });
  return out.slice(0, 40);
};
/** Lee una OC (PDF o foto): primero el texto del PDF (exacto y rápido); si es escaneado, OCR de las 2 primeras páginas. */
export const leerDatosOC = async (file, onProgreso = () => {}) => {
  let txt = '';
  if (extDe(file.name) === 'pdf' || file.type === 'application/pdf') {
    try {
      onProgreso('Leyendo el PDF…');
      const pdfjs = await cargarScript(PDFJS_URL, 'pdfjsLib');
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      for (let k = 1; k <= Math.min(pdf.numPages, 3); k++) {
        const c = await (await pdf.getPage(k)).getTextContent();
        // arma líneas por posición vertical (tolerancia de 3 pt: las columnas de una fila no siempre quedan a la misma altura)
        // y dentro de cada línea ordena de izquierda a derecha
        const filas = [];
        c.items.filter(it => String(it.str || '').trim()).forEach(it => {
          const y = it.transform[5], x = it.transform[4];
          let f = filas.find(r => Math.abs(r.y - y) <= 3);
          if (!f) { f = { y, partes: [] }; filas.push(f); }
          f.partes.push({ x, s: it.str });
        });
        txt += filas.sort((a, b) => b.y - a.y).map(r => r.partes.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim()).join('\n') + '\n';
      }
      pdf.destroy();
    } catch (e) { console.warn('[OC] texto PDF', e); }
  }
  if (txt.replace(/\s/g, '').length < 40) {   // escaneado o foto → OCR
    const worker = await getWorker();
    const arch = await abrirArchivo(file);
    try {
      for (let k = 0; k < Math.min(arch.n, 2); k++) {
        onProgreso(`Leyendo página ${k + 1}…`);
        const { data } = await worker.recognize(await arch.pagina(k));
        txt += (data.text || '') + '\n';
      }
    } finally { arch.cerrar(); }
  }
  onProgreso('');
  return { ...datosOCDeTexto(txt), texto: txt };
};

/**
 * Lee un documento. onProgreso(texto) se llama con el avance.
 * Devuelve { paginas:[{n,tipo}], total, tipo:'INTERVENCION'|'PAUTA'|'', esIntervencion, folio, art, oc, equipoPauta }
 */
let cola = Promise.resolve();
/** Uno a la vez (el lector es uno solo): las lecturas se ponen en fila. */
export const leerDocumento = (file, onProgreso = () => {}) => {
  const p = cola.then(() => leerUno(file, onProgreso));
  cola = p.catch(() => {});
  return p;
};
const equipoDeTexto = (txt) => {
  const m = sinTildes(txt).match(/PAUTA\s*(?:DE\s*)?MANTENCI\S*\s+([A-Z]{4,}(?:\s+DE\s+[A-Z]{4,})?)/);
  if (!m) return '';
  const e = m[1];
  return /^COMPRES/.test(e) ? 'COMPRESOR' : /^GENERAD/.test(e) ? 'GENERADOR' : /^TORRE/.test(e) ? 'TORRE DE ILUMINACION'
    : /^MANIPUL/.test(e) ? 'MANIPULADOR' : /^MINICARG/.test(e) ? 'MINICARGADOR' : /^CAMIONET/.test(e) ? 'CAMIONETA' : e;
};

const leerUno = async (file, onProgreso) => {
  onProgreso('Preparando lector…');
  const worker = await getWorker();
  const arch = await abrirArchivo(file);
  // principales = hojas de intervención / pauta. Una pauta de 2 hojas (generador, manipulador…) es UNA sola:
  // la página siguiente del mismo tipo sin folio (o con el mismo folio) se considera continuación.
  const res = { paginas: [], total: arch.total, principales: [], tipo: '', esIntervencion: false, folio: '', art: false, bloqueo: false, oc: null, ocs: [], equipoPauta: '', rotaciones: {} };
  try {
    for (let k = 0; k < arch.n; k++) {
      onProgreso(`Leyendo página ${k + 1} de ${arch.n}…`);
      let c = await arch.pagina(k);
      let { data } = await worker.recognize(c, {}, { text: true, blocks: true });
      let txt = data.text || '';
      let tipo = clasificar(txt), rot = 0;
      // 2026-12-14: hoja escaneada DE LADO (ej. Registro de Bloqueo horizontal): si no se reconoce, se gira 90° y 270° y se lee de nuevo
      for (const g of [90, 270]) {
        if (tipo !== 'OTRO') break;
        onProgreso(`Leyendo página ${k + 1} de ${arch.n} (girada)…`);
        const cg = rotarCanvas(c, g);
        const r2 = await worker.recognize(cg, {}, { text: true, blocks: true });
        const t2 = clasificar(r2.data.text || '');
        if (t2 !== 'OTRO') { tipo = t2; rot = g; data = r2.data; txt = r2.data.text || ''; c = cg; }
      }
      res.paginas.push({ n: k + 1, tipo, rot });
      if (rot) res.rotaciones[k + 1] = rot;
      if (tipo === 'ART') res.art = true;
      if (tipo === 'BLOQUEO') res.bloqueo = true;
      if (tipo === 'OC') { const oc = leerOC(txt); if (oc && !res.ocs.some(o => o.numero === oc.numero)) res.ocs.push(oc); }
      if (tipo === 'INTERVENCION' || tipo === 'PAUTA') {
        let folio = '';
        try { folio = await leerFolio(worker, c, palabrasDe(data), tipo, txt); } catch (e) { console.warn('[OCR] folio', e); }
        const ult = res.principales[res.principales.length - 1];
        const continua = ult && ult.tipo === tipo && ult.paginas[ult.paginas.length - 1] >= k - 1 && (!folio || !ult.folio || folio === ult.folio);
        if (continua) { ult.paginas.push(k + 1); if (!ult.folio) ult.folio = folio; if (!ult.equipo) ult.equipo = equipoDeTexto(txt); }
        else res.principales.push({ tipo, folio, equipo: tipo === 'PAUTA' ? equipoDeTexto(txt) : '', paginas: [k + 1] });
      }
      c = null;   // libera memoria
    }
  } finally { arch.cerrar(); }
  const p1 = res.principales[0];
  if (p1) { res.tipo = p1.tipo; res.esIntervencion = p1.tipo === 'INTERVENCION'; res.folio = p1.folio; res.equipoPauta = p1.equipo; }
  res.oc = res.ocs[0] || null;
  onProgreso('');
  return res;
};

/** Si el PDF trae más de una hoja principal: texto de aviso (o ''). */
export const avisoVariasHojas = (r) => !r || (r.principales || []).length < 2 ? ''
  : `Este PDF trae ${r.principales.length} hojas: ` + r.principales.map(h => `${h.tipo === 'PAUTA' ? 'pauta' : 'intervención'}${h.folio ? ' ' + h.folio : ''} (pág. ${h.paginas.join('-')})`).join(' + ')
    + '. Solo se usó la primera; registra la otra aparte.';

/** Texto corto para mostrar el resultado. */
export const resumenLectura = (r) => {
  if (!r) return '';
  const partes = [];
  if (r.tipo) partes.push(ETIQUETA_PAGINA[r.tipo] + (r.equipoPauta ? ' ' + r.equipoPauta.toLowerCase() : ''));
  if (r.folio) partes.push('folio ' + r.folio);
  if (r.art) partes.push('trae ART');
  if (r.bloqueo) partes.push('trae bloqueo');
  if ((r.ocs || []).length) partes.push('OC ' + r.ocs.map(o => o.numero).join(', '));
  if ((r.principales || []).length > 1) partes.push(r.principales.length + ' hojas principales');
  partes.push(`${r.paginas.length}${r.total > r.paginas.length ? '/' + r.total : ''} pág.`);
  // 2026-12-14: qué se reconoció en cada página (para ver si el ART / bloqueo se detectó)
  if ((r.paginas || []).length > 1) partes.push('(' + r.paginas.map(p => `p${p.n}: ${p.tipo === 'OTRO' ? '?' : ETIQUETA_PAGINA[p.tipo]}`).join(', ') + ')');
  return partes.join(' · ');
};

// ---------------------------------------------------------------------
// SEPARAR PÁGINAS DE UN PDF (2026-12-14): ART y Bloqueo de equipo se sacan del PDF completo
// (el PDF completo queda igual, con todo). Usa pdf-lib (se carga solo la primera vez).
// ---------------------------------------------------------------------
const PDFLIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
/** Nuevo PDF (Blob) solo con las páginas pedidas (números desde 1). */
export const pdfConPaginas = async (file, paginas, rotaciones = {}) => {   // rotaciones: { n: grados } → la hoja queda derecha
  const PDFLib = await cargarScript(PDFLIB_URL, 'PDFLib');
  const src = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const out = await PDFLib.PDFDocument.create();
  const copias = await out.copyPages(src, paginas.map(n => n - 1).filter(i => i >= 0 && i < src.getPageCount()));
  const ns = paginas.filter(n => n - 1 >= 0 && n - 1 < src.getPageCount());
  copias.forEach((p, i) => { const g = rotaciones[ns[i]]; if (g) p.setRotation(PDFLib.degrees(((p.getRotation().angle || 0) + g) % 360)); out.addPage(p); });
  return new Blob([await out.save()], { type: 'application/pdf' });
};
/** Páginas de cada tipo según la lectura: { ART: [2,3], BLOQUEO: [4] } */
export const paginasPorTipo = (r) => (r && r.paginas ? r.paginas : []).reduce((o, p) => { (o[p.tipo] = o[p.tipo] || []).push(p.n); return o; }, {});
