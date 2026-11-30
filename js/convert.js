// Конвертация: PDF → Word / Excel / PowerPoint / сурет / мәтін / HTML / XML / RTF, суреттер → PDF.
// Бәрі құрылғының өзінде жасалады, ешқайда жіберілмейді (Mac нұсқасындағы тәсілмен бірдей).

import { openBytes, pdfjsLib } from './pdfdoc.js';
import { makePdf, pageSizeFor } from './pdf.js';

export const KINDS = [
  { k: 'docx', title: 'PDF → Word', badge: 'W', c: '#2B6CE4', ext: 'docx', fmt: 'Word құжаты', verb: 'Word-қа айналдырылуда',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { k: 'xlsx', title: 'PDF → Excel', badge: 'X', c: '#1E8E4E', ext: 'xlsx', fmt: 'Excel кестесі', verb: 'Excel-ге айналдырылуда',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  { k: 'pptx', title: 'PDF → PowerPoint', badge: 'P', c: '#E2622B', ext: 'pptx', fmt: 'PowerPoint презентациясы', verb: 'PowerPoint-ке айналдырылуда',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { k: 'png', title: 'PDF → PNG сурет', icon: 'image', c: '#F08A4B', ext: 'png', fmt: 'PNG сурет', verb: 'Суретке айналдырылуда', mime: 'image/png' },
  { k: 'jpg', title: 'PDF → JPEG сурет', icon: 'image', c: '#F08A4B', ext: 'jpg', fmt: 'JPEG сурет', verb: 'Суретке айналдырылуда', mime: 'image/jpeg' },
  { k: 'rtf', title: 'PDF → RTF', badge: 'R', c: '#8B6CEF', ext: 'rtf', fmt: 'RTF құжаты', verb: 'RTF-ке айналдырылуда', mime: 'application/rtf' },
  { k: 'txt', title: 'PDF → TXT (мәтін)', badge: 'T', c: '#F5A524', ext: 'txt', fmt: 'Мәтін файлы', verb: 'Мәтін алынуда', mime: 'text/plain;charset=utf-8' },
  { k: 'html', title: 'PDF → HTML', badge: 'H', c: '#E5484D', ext: 'html', fmt: 'Веб-бет', verb: 'HTML-ге айналдырылуда', mime: 'text/html;charset=utf-8' },
  { k: 'xml', title: 'PDF → XML', badge: '</>', c: '#E5484D', ext: 'xml', fmt: 'XML файлы', verb: 'XML-ге айналдырылуда', mime: 'application/xml' },
  { k: 'word2pdf', title: 'Word → PDF', badge: 'W', c: '#2B6CE4', ext: 'pdf', fmt: 'PDF құжаты', verb: 'Word-тан PDF жасалуда', mime: 'application/pdf', input: 'office',
    accept: '.docx,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain' },
  { k: 'excel2pdf', title: 'Excel → PDF', badge: 'X', c: '#1E8E4E', ext: 'pdf', fmt: 'PDF құжаты', verb: 'Excel-ден PDF жасалуда', mime: 'application/pdf', input: 'office',
    accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv' },
  { k: 'ppt2pdf', title: 'PowerPoint → PDF', badge: 'P', c: '#E2622B', ext: 'pdf', fmt: 'PDF құжаты', verb: 'PowerPoint-тан PDF жасалуда', mime: 'application/pdf', input: 'office',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { k: 'img2pdf', title: 'Сурет → PDF', icon: 'image', c: '#F08A4B', ext: 'pdf', fmt: 'PDF құжаты', verb: 'PDF жасалуда', mime: 'application/pdf', input: 'image' },
];

const enc = new TextEncoder();
const xesc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  // XML-де рұқсат етілмеген басқару таңбалары
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// ---------------- ZIP (docx/xlsx/pptx — бәрі zip) ----------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function deflate(b) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const s = new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  } catch { return null; }
}

/** files: [{name, data: string|Uint8Array, stored?}] → Blob (zip). */
export async function zip(files, type = 'application/zip') {
  const parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const name = enc.encode(f.name);
    const crc = crc32(raw);
    let data = raw, method = 0;
    if (!f.stored && raw.length > 100) { const d = await deflate(raw); if (d && d.length < raw.length) { data = d; method = 8; } }
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, method, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cd = central.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cd, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type });
}

// ---------------- беттің мәтіні мен суреті ----------------

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const blobOf = (c, type, q) => new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('сурет жасалмады'))), type, q));
const bytesOf = async (b) => new Uint8Array(await b.arrayBuffer());

/** Бетті суретке салу (scale — пункттағы пиксель саны). */
async function renderPage(pg, scale) {
  const vp1 = pg.getViewport({ scale: 1, rotation: pg.rotate || 0 });
  const k = Math.min(scale, Math.sqrt(24e6 / (vp1.width * vp1.height)));   // өте үлкен беттерде жадқа сыйсын
  const vp = pg.getViewport({ scale: k, rotation: pg.rotate || 0 });
  const c = canvasOf(Math.round(vp.width), Math.round(vp.height));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: vp }).promise;
  return { c, g, k, vp1 };
}

/** Қаріптің PDF-тегі атауынан Word-тағы атауын табады. */
function wordFont(raw, serif) {
  const n = String(raw || '').replace(/^[A-Z]{6}\+/, '');
  const known = [[/times/i, 'Times New Roman'], [/arial|helvetica|liberation ?sans/i, 'Arial'], [/calibri/i, 'Calibri'], [/cambria/i, 'Cambria'],
    [/verdana/i, 'Verdana'], [/tahoma/i, 'Tahoma'], [/georgia/i, 'Georgia'], [/garamond/i, 'Garamond'], [/segoe/i, 'Segoe UI'],
    [/courier/i, 'Courier New'], [/roboto/i, 'Roboto'], [/book ?antiqua|palatino/i, 'Book Antiqua'], [/century/i, 'Century Gothic'], [/symbol/i, 'Symbol']];
  for (const [re, f] of known) if (re.test(n)) return f;
  const b = n.split(/[-,]/)[0].replace(/(PSMT|PS|MT)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  if (b.length >= 3 && /^[A-Za-z ]+$/.test(b)) return b;
  return serif ? 'Times New Roman' : 'Arial';
}

/** Суреттердің беттегі орындары (пункт, көрсетілген беттің жоғарғы сол бұрышынан). */
async function imageAreas(pg, vp1) {
  const lib = await pdfjsLib();
  const O = lib.OPS, T = lib.Util.transform;
  const ops = await pg.getOperatorList();
  let ctm = [1, 0, 0, 1, 0, 0], annot = 0;
  const st = [], out = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === O.save) st.push(ctm);
    else if (fn === O.restore) ctm = st.pop() || ctm;
    else if (fn === O.transform) ctm = T(ctm, a);
    else if (fn === O.paintFormXObjectBegin) { st.push(ctm); if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) ctm = T(ctm, [...a[0]]); }
    else if (fn === O.paintFormXObjectEnd) ctm = st.pop() || ctm;
    else if (fn === O.beginAnnotation) annot++;
    else if (fn === O.endAnnotation) annot--;
    else if (!annot && (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject || fn === O.paintImageXObjectRepeat)) {
      const m = T(vp1.transform, ctm);
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
      if (r.x1 - r.x0 > 4 && r.y1 - r.y0 > 4) out.push(r);
    }
  }
  return out;
}

/**
 * Беттің талдауы: көрінетін мәтін жолдары (ұяшықтарымен), өшірілетін орындар және беттің суреті.
 * Жасырын/жабылған мәтін (түзетуден қалған ескі мәтін т.б.) әріптерін беттегі бояумен салыстырып алынбайды.
 */
async function analyze(pdf, index, scale = 2) {
  const lib = await pdfjsLib();
  const pg = await pdf.getPage(index + 1);
  const { c, g, k, vp1 } = await renderPage(pg, scale);
  const W = vp1.width, H = vp1.height;
  const imgs = await imageAreas(pg, vp1);
  const tc = await pg.getTextContent();
  const fontOf = (name) => {
    let f = null;
    try { if (pg.commonObjs.has(name)) f = pg.commonObjs.get(name); } catch { /* жоқ */ }
    const n = String(f?.name || '');
    const st = tc.styles[name] || {};
    const serif = /times|georgia|garamond|cambria|antiqua|palatino|serif/i.test(n) ? !/sans/i.test(n) : /serif/i.test(st.fontFamily || '') && !/sans/i.test(st.fontFamily || '');
    return { name: n, serif, bold: !!f?.bold || !!f?.black || /bold|black|heavy|semibold|demi/i.test(n), italic: !!f?.italic || /italic|oblique/i.test(n),
      asc: st.ascent > 0.3 && st.ascent < 1.3 ? st.ascent : 0.8, desc: st.descent < 0 && st.descent > -0.6 ? -st.descent : 0.2 };
  };
  const fonts = new Map();
  const segs = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const t = lib.Util.transform(vp1.transform, it.transform);
    const fh = Math.hypot(t[2], t[3]);
    if (fh < 1 || t[0] <= 0 || Math.abs(t[1]) > 0.05 * fh) continue;   // тек көлденең жазу
    if (!fonts.has(it.fontName)) fonts.set(it.fontName, fontOf(it.fontName));
    const f = fonts.get(it.fontName);
    const w = Math.max(it.width, 0.3 * fh * it.str.length * 0.5);
    const seg = { str: it.str, x: t[4], base: t[5], w, fh, top: t[5] - f.asc * fh, bot: t[5] + f.desc * fh, f };
    const cx = seg.x + w / 2, cy = (seg.top + seg.bot) / 2;
    if (imgs.some((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1)) continue;   // суреттің ішіндегі жазу суретпен бірге қалады
    segs.push(seg);
  }
  // әр бөліктің көрінетінін тексереміз
  const img = g.getImageData(0, 0, c.width, c.height);
  for (const s of segs) Object.assign(s, glyphMatch(s, img, k));
  const keep = segs.filter((s) => s.score >= 0.4);
  // бір орында екі жазу — сәйкестігі жоғарысы
  const drop = new Set();
  for (let a = 0; a < keep.length; a++) {
    for (let b = a + 1; b < keep.length; b++) {
      if (drop.has(a) || drop.has(b)) continue;
      const A = keep[a], B = keep[b];
      const iw = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), ih = Math.min(A.bot, B.bot) - Math.max(A.top, B.top);
      if (iw > 0.5 * Math.min(A.w, B.w) && ih > 0.6 * Math.min(A.bot - A.top, B.bot - B.top)) drop.add(A.score >= B.score ? b : a);
    }
  }
  const vis = keep.filter((_, i) => !drop.has(i)).sort((a, b) => a.base - b.base);
  // жолдар
  const groups = [];
  for (const s of vis) {
    const g0 = groups[groups.length - 1];
    if (g0 && Math.abs(g0[0].base - s.base) < Math.max(1.5, Math.min(g0[0].fh, s.fh) * 0.4)) g0.push(s); else groups.push([s]);
  }
  const lines = [], erase = [];
  for (const grp of groups) {
    grp.sort((a, b) => a.x - b.x);
    const h = median(grp.map((s) => s.fh));
    const cells = [];
    let lastR = -1e9;
    for (const s of grp) {
      const cur = cells[cells.length - 1];
      if (cur && cur.runs.length && cur.runs[cur.runs.length - 1].s.str === s.str && Math.abs(cur.runs[cur.runs.length - 1].s.x - s.x) < 1) continue;   // екі рет салынған
      if (!cur || s.x - lastR > h * 0.9) cells.push({ x: s.x, runs: [] });
      const cell = cells[cells.length - 1];
      let text = s.str;
      const prev = cell.runs[cell.runs.length - 1];
      if (prev && s.x - lastR > s.fh * 0.18 && !/\s$/.test(prev.text) && !/^\s/.test(text)) text = ' ' + text;
      cell.runs.push({ text, s });
      lastR = Math.max(lastR, s.x + s.w);
      erase.push({ x0: s.x, y0: s.top, x1: s.x + s.w, y1: s.bot });
    }
    for (const cl of cells) { cl.runs[0].text = cl.runs[0].text.replace(/^\s+/, ''); cl.text = cl.runs.map((r) => r.text).join('').trim(); }
    const top = Math.min(...grp.map((s) => s.top)), bot = Math.max(...grp.map((s) => s.bot));
    lines.push({ top, height: bot - top, size: h, y: median(grp.map((s) => s.base)), cells: cells.filter((cl) => cl.text) });
  }
  pg.cleanup();
  return { W, H, c, g, k, img, lines: lines.filter((l) => l.cells.length), erase };
}

/** Бөліктің әріптерін салып, беттегі бояумен салыстырады. {score, color} */
function glyphMatch(s, img, k) {
  const pad = 2;
  const x0 = Math.max(0, Math.floor((s.x - 1) * k) - pad), y0 = Math.max(0, Math.floor((s.top - 1) * k) - pad);
  const x1 = Math.min(img.width, Math.ceil((s.x + s.w + 1) * k) + pad), y1 = Math.min(img.height, Math.ceil((s.bot + 1) * k) + pad);
  const w = x1 - x0, h = y1 - y0;
  if (w < 2 || h < 2) return { score: 0 };
  const d = img.data, IW = img.width;
  // фон түсі — аумақтағы ең жиі түс
  const hist = new Map();
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * IW + x) * 4, key = ((d[o] / 12) | 0) << 10 | ((d[o + 1] / 12) | 0) << 5 | ((d[o + 2] / 12) | 0);
    const v = hist.get(key); if (v) { v[0]++; v[1] += d[o]; v[2] += d[o + 1]; v[3] += d[o + 2]; } else hist.set(key, [1, d[o], d[o + 1], d[o + 2]]);
  }
  let best = null; for (const v of hist.values()) if (!best || v[0] > best[0]) best = v;
  const bg = [best[1] / best[0], best[2] / best[0], best[3] / best[0]];
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((y + y0) * IW + x + x0) * 4;
    on[y * w + x] = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) > 150 ? 1 : 0;
  }
  // әріптерді өз өлшемімен салу (ені PDF-тегі еніне келтіріледі)
  const m = canvasOf(w, h), mg = m.getContext('2d', { willReadFrequently: true });
  const fam = s.f.serif ? '"Times New Roman", Times, "Liberation Serif", serif' : 'Arial, Helvetica, "Liberation Sans", sans-serif';
  mg.font = `${s.f.italic ? 'italic ' : ''}${s.f.bold ? 'bold ' : ''}${(s.fh * k).toFixed(1)}px ${fam}`;
  const mw = mg.measureText(s.str).width || 1;
  mg.setTransform((s.w * k) / mw, 0, 0, 1, s.x * k - x0, s.base * k - y0);
  mg.fillText(s.str, 0, 0);
  const md = mg.getImageData(0, 0, w, h).data;
  const pts = [];
  for (let i = 0; i < w * h; i++) if (md[i * 4 + 3] > 128) pts.push(i);
  if (!pts.length) return { score: 0 };
  // бояуды 1 пиксельге кеңейтіп, ±2 пиксель ығысуды ескереміз (қаріп аздап өзгеше болуы мүмкін)
  const onD = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on[y * w + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) onD[yy * w + xx] = 1; }
  }
  let hit = 0, bx = 0, by = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    let n = 0;
    for (const i of pts) { const x = (i % w) + dx, y = ((i / w) | 0) + dy; if (x >= 0 && y >= 0 && x < w && y < h && onD[y * w + x]) n++; }
    if (n > hit) { hit = n; bx = dx; by = dy; }
  }
  // әріптен тыс жердегі бояу (түсті фон, басқа жазу) — сәйкестікті азайтады
  const near = new Uint8Array(w * h);
  for (const i of pts) {
    const px = (i % w) + bx, py = ((i / w) | 0) + by;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = px + dx, y = py + dy; if (x >= 0 && y >= 0 && x < w && y < h) near[y * w + x] = 1; }
  }
  let out = 0, rest = 0, cr = 0, cg = 0, cb = 0, cn = 0;
  for (let i = 0; i < w * h; i++) {
    if (near[i]) {
      if (on[i]) { const o = (((i / w) | 0) + y0) * IW * 4 + ((i % w) + x0) * 4; cr += d[o]; cg += d[o + 1]; cb += d[o + 2]; cn++; }
      continue;
    }
    rest++; if (on[i]) out++;
  }
  const score = Math.max(0, hit / pts.length - out / Math.max(1, rest));
  const hex = (v) => Math.round(v).toString(16).padStart(2, '0').toUpperCase();
  // қара/қою сұр жазу — таза қара (сурет шетіндегі жұмсарған пикселдер түсті бұзбасын)
  const color = !cn || Math.max(cr, cg, cb) / cn < 80 ? '000000' : hex(cr / cn) + hex(cg / cn) + hex(cb / cn);
  return { score, color };
}

/** Беттің фоны: мәтінсіз (шығарылатын жазулардың орны жанындағы түспен боялады). */
async function background(a) {
  const { c, g, k, img } = a;
  const d = img.data, IW = img.width;
  for (const r of a.erase) {
    const x0 = Math.max(0, Math.floor((r.x0 - 1.2) * k)), y0 = Math.max(0, Math.floor((r.y0 - 1.2) * k));
    const x1 = Math.min(c.width, Math.ceil((r.x1 + 1.2) * k)), y1 = Math.min(c.height, Math.ceil((r.y1 + 1.2) * k));
    if (x1 <= x0 || y1 <= y0) continue;
    const hist = new Map();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * IW + x) * 4, key = ((d[o] / 12) | 0) << 10 | ((d[o + 1] / 12) | 0) << 5 | ((d[o + 2] / 12) | 0);
      const v = hist.get(key); if (v) { v[0]++; v[1] += d[o]; v[2] += d[o + 1]; v[3] += d[o + 2]; } else hist.set(key, [1, d[o], d[o + 1], d[o + 2]]);
    }
    let best = null; for (const v of hist.values()) if (!best || v[0] > best[0]) best = v;
    g.fillStyle = `rgb(${best[1] / best[0]},${best[2] / best[0]},${best[3] / best[0]})`;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  return bytesOf(await blobOf(c, 'image/jpeg', 0.88));
}

// ---------------- Word ----------------

const tw = (pt) => Math.round(pt * 20), emu = (pt) => Math.round(pt * 12700);

function wRun(r) {
  const f = r.s.f, name = xesc(wordFont(f.name, f.serif));
  const sz = Math.max(2, Math.round(r.s.fh * 2));
  return `<w:r><w:rPr><w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}" w:eastAsia="${name}"/>${f.bold ? '<w:b/>' : ''}${f.italic ? '<w:i/>' : ''}`
    + `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:color w:val="${r.s.color || '000000'}"/></w:rPr><w:t xml:space="preserve">${xesc(r.text)}</w:t></w:r>`;
}
function wAnchor(rid, id, w, h) {
  return `<w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">`
    + `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>`
    + `<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>`
    + `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>`
    + `<wp:docPr id="${id}" name="Сурет ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>`
    + `<pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
    + `</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing>`;
}
const sectPr = (w, h) => `<w:sectPr><w:pgSz w:w="${tw(w)}" w:h="${tw(h)}"${w > h ? ' w:orient="landscape"' : ''}/>`
  + '<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
const EMPTY_P = '<w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>';

async function toDocx(pdf, progress) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const media = [];
  let body = '';
  for (let i = 0; i < pdf.numPages; i++) {
    progress(i);
    const a = await analyze(pdf, i);
    const jpg = await background(a);
    media.push(jpg);
    const id = media.length;
    const paras = [`<w:p>${EMPTY_P}<w:r>${wAnchor('rIdImg' + id, id, a.W, a.H)}</w:r></w:p>`];
    for (const l of a.lines) {
      const lh = Math.max(l.height, l.size * 1.15);
      for (const cl of l.cells) {
        paras.push(`<w:p><w:pPr><w:framePr w:wrap="none" w:hAnchor="page" w:vAnchor="page" w:x="${tw(Math.max(0, cl.x))}" w:y="${tw(Math.max(0, l.top))}"/>`
          + `<w:spacing w:before="0" w:after="0" w:line="${tw(lh)}" w:lineRule="exact"/><w:ind w:left="0" w:right="0"/></w:pPr>`
          + cl.runs.filter((r) => r.text).map(wRun).join('') + '</w:p>');
      }
    }
    const sect = sectPr(a.W, a.H);
    if (i < pdf.numPages - 1) body += paras.join('') + `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${sect}</w:pPr></w:p>`;
    else body += paras.join('') + `<w:p>${EMPTY_P}</w:p>` + sect;
  }
  const files = [
    { name: '[Content_Types].xml', data: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/_rels/document.xml.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      + media.map((_, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.jpg"/>`).join('')
      + '</Relationships>' },
    { name: 'word/styles.xml', data: head + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:lang w:val="kk-KZ"/></w:rPr></w:rPrDefault>'
      + '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>' },
    { name: 'word/document.xml', data: head + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
      + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
      + ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
      + ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
      + ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' + body + '</w:body></w:document>' },
    ...media.map((m, i) => ({ name: `word/media/image${i + 1}.jpg`, data: m, stored: true })),
  ];
  return zip(files, KINDS[0].mime);
}

// ---------------- Excel ----------------

const colName = (i) => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = ((n - 1) / 26) | 0; } return s; };

function grid(lines) {
  const cols = [];
  for (const x of lines.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b)) {
    if (cols.length && x - cols[cols.length - 1] < 6) continue;
    cols.push(x);
  }
  return lines.map((l) => {
    const row = Array(Math.max(1, cols.length)).fill('');
    let last = -1;
    for (const c of l.cells) {
      let j = 0;
      for (let q = 0; q < cols.length; q++) if (cols[q] <= c.x + 3) j = q;
      if (j <= last) j = Math.min(last + 1, row.length - 1);
      row[j] = row[j] ? row[j] + ' ' + c.text : c.text;
      last = j;
    }
    while (row.length > 1 && row[row.length - 1] === '') row.pop();
    return row;
  });
}

async function toXlsx(pdf, progress) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const sheets = [];
  for (let i = 0; i < pdf.numPages; i++) { progress(i); sheets.push(grid((await analyze(pdf, i, 1.5)).lines)); }
  const n = sheets.length;
  const files = [];
  let types = head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
  let wb = head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
  let rels = head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  sheets.forEach((g, i) => {
    types += `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
    wb += `<sheet name="Бет ${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
    rels += `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`;
    const ncol = Math.max(0, ...g.map((r) => r.length));
    let s = head + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    if (ncol) {
      s += '<cols>';
      for (let c = 0; c < ncol; c++) {
        const w = Math.min(60, Math.max(8, ...g.map((r) => (r[c] || '').length)) + 2);
        s += `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`;
      }
      s += '</cols>';
    }
    s += '<sheetData>';
    g.forEach((row, ri) => {
      s += `<row r="${ri + 1}">`;
      row.forEach((v, ci) => {
        if (!v) return;
        const ref = colName(ci) + (ri + 1);
        const num = v.replace(/[\s\u00A0]/g, '').replace(',', '.');
        if (num.length < 16 && /^-?[0-9]+(\.[0-9]+)?$/.test(num) && !(num.length > 1 && /^-?0[0-9]/.test(num))) s += `<c r="${ref}"><v>${Number(num)}</v></c>`;
        else s += `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
      });
      s += '</row>';
    });
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s + '</sheetData></worksheet>' });
  });
  rels += `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;
  files.unshift(
    { name: '[Content_Types].xml', data: types + '</Types>' },
    { name: '_rels/.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: wb + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: rels + '</Relationships>' },
    { name: 'xl/styles.xml', data: head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>' },
  );
  return zip(files, KINDS[1].mime);
}

// ---------------- PowerPoint ----------------

async function toPptx(pdf, progress) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const slides = [];
  for (let i = 0; i < pdf.numPages; i++) {
    progress(i);
    const pg = await pdf.getPage(i + 1);
    const { c, vp1 } = await renderPage(pg, 2);
    slides.push({ w: vp1.width, h: vp1.height, jpg: await bytesOf(await blobOf(c, 'image/jpeg', 0.9)) });
    pg.cleanup();
  }
  // слайд өлшемі — бірінші беттің пішіні (PowerPoint шегінде)
  const clampE = (v) => Math.max(914400, Math.min(51206400, v));
  let cx = emu(slides[0].w), cy = emu(slides[0].h);
  const big = Math.max(cx, cy);
  if (big > 51206400) { cx = Math.round(cx * 51206400 / big); cy = Math.round(cy * 51206400 / big); }
  cx = clampE(cx); cy = clampE(cy);
  const tree0 = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const files = [];
  let types = head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>'
    + '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
    + '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'
    + '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'
    + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>';
  let presRels = `<Relationship Id="rId1" Type="${R}slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="${R}theme" Target="theme/theme1.xml"/>`;
  let ids = '';
  slides.forEach((s, i) => {
    types += `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`;
    presRels += `<Relationship Id="rId${i + 10}" Type="${R}slide" Target="slides/slide${i + 1}.xml"/>`;
    ids += `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`;
    const k = Math.min(cx / emu(s.w), cy / emu(s.h));
    const w = Math.round(emu(s.w) * k), h = Math.round(emu(s.h) * k);
    files.push({ name: `ppt/media/image${i + 1}.jpg`, data: s.jpg, stored: true });
    files.push({ name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${R}slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${R}image" Target="../media/image${i + 1}.jpg"/></Relationships>` });
    files.push({ name: `ppt/slides/slide${i + 1}.xml`, data: head + `<p:sld ${ns}><p:cSld><p:spTree>${tree0}`
      + `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Бет ${i + 1}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
      + '<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
      + `<p:spPr><a:xfrm><a:off x="${Math.round((cx - w) / 2)}" y="${Math.round((cy - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
      + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>' });
  });
  const clr = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const ph = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  files.unshift(
    { name: '[Content_Types].xml', data: types + '</Types>' },
    { name: '_rels/.rels', data: head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}officeDocument" Target="ppt/presentation.xml"/></Relationships>` },
    { name: 'ppt/_rels/presentation.xml.rels', data: head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels}</Relationships>` },
    { name: 'ppt/presentation.xml', data: head + `<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`
      + `<p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/>`
      + '<p:defaultTextStyle><a:defPPr><a:defRPr lang="kk-KZ"/></a:defPPr></p:defaultTextStyle></p:presentation>' },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: head + `<p:sldMaster ${ns}><p:cSld><p:spTree>${tree0}</p:spTree></p:cSld>`
      + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
      + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
      + '<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>' },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${R}slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${R}theme" Target="../theme/theme1.xml"/></Relationships>` },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: head + `<p:sldLayout ${ns} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${tree0}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>` },
    { name: 'ppt/theme/theme1.xml', data: head + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="QalamPRO"><a:themeElements>'
      + '<a:clrScheme name="QalamPRO">' + clr('dk1', '000000') + clr('lt1', 'FFFFFF') + clr('dk2', '0B2A5B') + clr('lt2', 'EEF2FF') + clr('accent1', '3B82F6') + clr('accent2', '0EA5E9')
      + clr('accent3', '10B981') + clr('accent4', '6366F1') + clr('accent5', 'F59E0B') + clr('accent6', 'EF4444') + clr('hlink', '2563EB') + clr('folHlink', '7C3AED') + '</a:clrScheme>'
      + '<a:fontScheme name="QalamPRO"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'
      + `<a:fmtScheme name="QalamPRO"><a:fillStyleLst>${ph}${ph}${ph}</a:fillStyleLst>`
      + `<a:lnStyleLst><a:ln w="6350">${ph}</a:ln><a:ln w="12700">${ph}</a:ln><a:ln w="19050">${ph}</a:ln></a:lnStyleLst>`
      + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
      + `<a:bgFillStyleLst>${ph}${ph}${ph}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>` },
  );
  return zip(files, KINDS[2].mime);
}

// ---------------- суреттер ----------------

async function toImages(pdf, kind, base, progress) {
  const out = [];
  for (let i = 0; i < pdf.numPages; i++) {
    progress(i);
    const pg = await pdf.getPage(i + 1);
    const { c } = await renderPage(pg, 2);
    out.push(await bytesOf(await blobOf(c, kind === 'png' ? 'image/png' : 'image/jpeg', 0.92)));
    pg.cleanup();
  }
  if (out.length === 1) return { blob: new Blob([out[0]], { type: kind === 'png' ? 'image/png' : 'image/jpeg' }), ext: kind };
  // бірнеше бет — бәрі бір zip ішінде
  const blob = await zip(out.map((d, i) => ({ name: `${base}-${String(i + 1).padStart(String(out.length).length, '0')}.${kind}`, data: d, stored: true })));
  return { blob, ext: 'zip' };
}

// ---------------- мәтін, HTML, XML, RTF ----------------

async function allLines(pdf, progress) {
  const pages = [];
  for (let i = 0; i < pdf.numPages; i++) { progress(i); const a = await analyze(pdf, i, 1.5); pages.push({ W: a.W, H: a.H, lines: a.lines }); }
  return pages;
}
const lineText = (l) => l.cells.map((c) => c.text).join('\t');

function toTxt(pages) { return pages.map((p) => p.lines.map(lineText).join('\n')).join('\n\n\f\n'); }

function toHtml(pages, title) {
  const runHtml = (r) => {
    const f = r.s.f, st = [`font-size:${r.s.fh.toFixed(1)}pt`];
    if (f.bold) st.push('font-weight:bold');
    if (f.italic) st.push('font-style:italic');
    if (r.s.color && r.s.color !== '000000') st.push('color:#' + r.s.color);
    st.push(`font-family:'${wordFont(f.name, f.serif)}'`);
    return `<span style="${st.join(';')}">${xesc(r.text)}</span>`;
  };
  const body = pages.map((p, i) => `<section class="page" data-page="${i + 1}">\n`
    + p.lines.map((l) => `<p>${l.cells.map((c) => c.runs.map(runHtml).join('')).join('<span class="gap"></span>')}</p>`).join('\n') + '\n</section>').join('\n<hr>\n');
  return `<!DOCTYPE html>\n<html lang="kk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${xesc(title)}</title>`
    + '<style>body{font-family:Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#111}p{margin:0 0 4px;line-height:1.3}.gap{display:inline-block;width:2.5em}hr{border:0;border-top:1px dashed #bbb;margin:24px 0}</style>'
    + `</head><body>\n${body}\n</body></html>\n`;
}

function toXml(pages) {
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<document pages="${pages.length}">\n`;
  pages.forEach((p, i) => {
    s += `  <page number="${i + 1}" width="${Math.round(p.W)}" height="${Math.round(p.H)}">\n`;
    for (const l of p.lines) s += `    <line y="${Math.round(l.y)}">${l.cells.map((c) => `<text x="${Math.round(c.x)}">${xesc(c.text)}</text>`).join('')}</line>\n`;
    s += '  </page>\n';
  });
  return s + '</document>\n';
}

function toRtf(pages) {
  const u = (t) => {
    let o = '';
    for (const ch of t) {
      const c = ch.codePointAt(0);
      if (ch === '\\' || ch === '{' || ch === '}') o += '\\' + ch;
      else if (ch === '\t') o += '\\tab ';
      else if (c < 128) o += ch;
      else if (c > 0xffff) { const v = c - 0x10000; o += `\\u${(0xd800 + (v >> 10)) - 65536}?\\u${(0xdc00 + (v & 0x3ff)) - 65536}?`; }
      else o += `\\u${c > 32767 ? c - 65536 : c}?`;
    }
    return o;
  };
  const fonts = [];
  const fid = (n) => { let i = fonts.indexOf(n); if (i < 0) { fonts.push(n); i = fonts.length - 1; } return i; };
  let body = '';
  pages.forEach((p, pi) => {
    if (pi) body += '\\page\n';
    for (const l of p.lines) {
      body += '\\pard\\sa60 ';
      l.cells.forEach((c, ci) => {
        if (ci) body += '\\tab ';
        for (const r of c.runs) {
          const f = r.s.f;
          body += `{\\f${fid(wordFont(f.name, f.serif))}\\fs${Math.max(2, Math.round(r.s.fh * 2))}${f.bold ? '\\b' : ''}${f.italic ? '\\i' : ''} ${u(r.text)}}`;
        }
      });
      body += '\\par\n';
    }
  });
  if (!fonts.length) fonts.push('Arial');
  return `{\\rtf1\\ansi\\ansicpg1251\\deff0\\uc1{\\fonttbl${fonts.map((f, i) => `{\\f${i}\\fnil ${f};}`).join('')}}\n${body}}`;
}

// ---------------- негізгі ----------------

/**
 * PDF-ті басқа пішімге айналдырады. bytes — Uint8Array. progress(i, n) — бет нөмірі.
 * Қайтарады: {blob, filename}
 */
export async function convertPdf(kind, bytes, name, progress = () => {}) {
  let pdf;
  try { pdf = await openBytes(bytes); }
  catch (e) { throw new Error(e?.name === 'PasswordException' ? 'құпиясөзбен қорғалған PDF ашылмайды' : 'PDF ашылмады (файл бүлінген болуы мүмкін)'); }
  const p = (i) => progress(i, pdf.numPages);
  const K = KINDS.find((x) => x.k === kind);
  const file = (blob, ext = K.ext) => ({ blob, filename: `${name}.${ext}` });
  try {
    switch (kind) {
      case 'docx': return file(await toDocx(pdf, p));
      case 'xlsx': return file(await toXlsx(pdf, p));
      case 'pptx': return file(await toPptx(pdf, p));
      case 'png': case 'jpg': { const r = await toImages(pdf, kind, name, p); return file(r.blob, r.ext); }
      case 'txt': return file(new Blob(['\uFEFF' + toTxt(await allLines(pdf, p))], { type: K.mime }));
      case 'html': return file(new Blob([toHtml(await allLines(pdf, p), name)], { type: K.mime }));
      case 'xml': return file(new Blob([toXml(await allLines(pdf, p))], { type: K.mime }));
      case 'rtf': return file(new Blob([toRtf(await allLines(pdf, p))], { type: K.mime }));
      default: throw new Error('белгісіз пішім');
    }
  } finally { pdf.destroy(); }
}

/** Суреттерден PDF: әр сурет — бір бет. */
export async function imagesToPdf(files, name, progress = () => {}) {
  const pages = [];
  for (let i = 0; i < files.length; i++) {
    progress(i, files.length);
    let bmp;
    try { bmp = await createImageBitmap(files[i], { imageOrientation: 'from-image' }); }
    catch { throw new Error(`«${files[i].name}» суреті ашылмады`); }
    const k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
    const c = canvasOf(Math.round(bmp.width * k), Math.round(bmp.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const [pageW, pageH] = pageSizeFor(c.width, c.height);
    pages.push({ jpeg: await bytesOf(await blobOf(c, 'image/jpeg', 0.9)), pageW, pageH });
  }
  return { blob: new Blob([makePdf(pages, name)], { type: 'application/pdf' }), filename: `${name}.pdf` };
}
