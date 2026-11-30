// Бар PDF файлдарды ашу (pdf.js) және өзгертілген құжатты PDF етіп жинау (pdf-lib).
// Кітапханалар тек керек кезде жүктеледі — бағдарлама тез ашылады.

let pdfjsP = null, pdflibP = null;
const base = new URL('../vendor/', import.meta.url).href;

function pdfjs() {
  pdfjsP ??= import('../vendor/pdfjs/pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = base + 'pdfjs/pdf.worker.min.mjs';
    return m;
  });
  return pdfjsP;
}
export function pdflib() {
  pdflibP ??= import('../vendor/pdf-lib/pdf-lib.esm.min.js');
  return pdflibP;
}

/** pdf.js кітапханасының өзі (конвертация үшін). */
export const pdfjsLib = pdfjs;

/** Байттардан PDF ашады (кэшсіз — конвертация үшін). */
export async function openBytes(bytes) {
  const lib = await pdfjs();
  return lib.getDocument({
    data: bytes.slice(), cMapUrl: base + 'pdfjs/cmaps/', cMapPacked: true,
    standardFontDataUrl: base + 'pdfjs/standard_fonts/', isEvalSupported: false,
  }).promise;
}

const open = new Map();   // файл id → pdf.js құжаты

/** PDF-ті ашады. bytes — Uint8Array (көшірмесі беріледі, өйткені pdf.js оны worker-ге береді). */
export async function loadPdf(id, getBytes) {
  if (open.has(id)) return open.get(id);
  const p = (async () => {
    const lib = await pdfjs();
    const bytes = await getBytes();
    return lib.getDocument({
      data: bytes.slice(), cMapUrl: base + 'pdfjs/cmaps/', cMapPacked: true,
      standardFontDataUrl: base + 'pdfjs/standard_fonts/', isEvalSupported: false,
    }).promise;
  })();
  open.set(id, p);
  p.catch(() => open.delete(id));
  return p;
}

/** Әр беттің өлшемі (пункттармен, бұрылмаған) және өз бұрылысы. */
export async function pagesInfo(pdf) {
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i);
    const [x0, y0, x1, y1] = pg.view;
    out.push({ w: x1 - x0, h: y1 - y0, rot: pg.rotate || 0 });
    pg.cleanup();
  }
  return out;
}

/** Бетті суретке салады: ұзын жағы maxSide пиксель. rotation — толық бұрылыс (беттің өзінікі + пайдаланушынікі). */
export async function renderPdfPage(pdf, index, rotation, maxSide) {
  const pg = await pdf.getPage(index + 1);
  const v1 = pg.getViewport({ scale: 1, rotation });
  const scale = maxSide / Math.max(v1.width, v1.height);
  const vp = pg.getViewport({ scale, rotation });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: vp }).promise;
  pg.cleanup();
  return c;
}

/** Көрсетілген беттегі нүктені (жоғарғы сол жақтан, пунктпен) PDF координатасына айналдырады. */
export function displayToPdf(R, w, h, dx, dy) {
  switch (R) {
    case 90: return [dy, dx];
    case 180: return [w - dx, dy];
    case 270: return [w - dy, h - dx];
    default: return [dx, h - dy];
  }
}

/**
 * Беттегі мәтін бөліктері — бет W пиксель енімен (бұрылыспен) көрсетілгендегі орындары.
 * Тек көлденең жазылған мәтін. {str, x, base, w, fh, asc, desc}
 */
export async function pageText(pdf, index, rotation, W) {
  const lib = await pdfjs();
  const pg = await pdf.getPage(index + 1);
  const v1 = pg.getViewport({ scale: 1, rotation });
  const vp = pg.getViewport({ scale: W / v1.width, rotation });
  const tc = await pg.getTextContent();
  // қаріптің нағыз атауы (мыс. «ABCDEF+Arial-BoldMT») — жуан/көлбеу және серифті анықтау үшін
  try { await pg.getOperatorList(); } catch { /* атаусыз да жұмыс істейді */ }
  const fontInfo = (name) => {
    let f = null;
    try { if (pg.commonObjs.has(name)) f = pg.commonObjs.get(name); } catch { /* жоқ */ }
    const n = String(f?.name || f?.loadedName || '').replace(/^[A-Z]{6}\+/, '');
    const bold = !!f?.bold || !!f?.black || /bold|black|heavy|semibold|demi|,b(old)?$|-b$/i.test(n);
    const serifName = /times|georgia|garamond|cambria|book ?antiqua|palatino|serif/i.test(n) && !/sans/i.test(n);
    const sansName = /arial|helvetica|calibri|verdana|tahoma|segoe|sans|roboto|liberation ?sans/i.test(n);
    return { bold, serif: serifName ? true : sansName ? false : null };
  };
  const out = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const t = lib.Util.transform(vp.transform, it.transform);
    const fh = Math.hypot(t[2], t[3]);
    if (fh < 1 || t[0] <= 0 || Math.abs(t[1]) > 0.05 * fh) continue;
    const st = tc.styles[it.fontName] || {};
    const fi = fontInfo(it.fontName);
    const asc = st.ascent > 0.3 && st.ascent < 1.3 ? st.ascent : 0.8;
    const desc = st.descent < 0 && st.descent > -0.6 ? -st.descent : 0.2;
    out.push({ str: it.str, x: t[4], base: t[5], w: it.width * vp.scale, fh, asc, desc, serif: fi.serif ?? (/serif/i.test(st.fontFamily || '') && !/sans/i.test(st.fontFamily || '')), bold: fi.bold });
  }
  pg.cleanup();
  return out;
}
