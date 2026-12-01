// QalamPRO — телефонға арналған құжат сканері: камерамен түсіру, PDF етіп сақтау, мәтін қосу, қол қою.
import { detectQuad, defaultQuad, warp, outputSize, applyFilter, orderQuad, detectOrientation, refineOn, sharpness } from './scan.js';
import { makePdf, pageSizeFor } from './pdf.js';
import { Store, uid } from './store.js';
import { loadPdf, pagesInfo, renderPdfPage, displayToPdf, pdflib, pageText } from './pdfdoc.js';
import { ocrLine, ocrReady } from './ocr.js';
import { KINDS, convertPdf, imagesToPdf } from './convert.js';
import { protectPdf, unprotectPdf } from './protect.js';
import { planCut, planAddRow, applyCutsCanvas, mapThroughCut, analyzeText, textRunAt, textLinesIn, inkRunAt } from './edit.js';

const MAX_PAGES = 100;
const app = document.getElementById('app');
const FILTERS = [['original', 'Түпнұсқа'], ['color', 'Түсті'], ['gray', 'Сұр'], ['bw', 'Ақ-қара']];
const TEXT_COLORS = ['#111827', '#1D4ED8', '#C81E1E'];
const MARK_COLORS = ['#FDE047', '#86EFAC', '#F9A8D4', '#7DD3FC'];
const MARK_STYLES = [['hl', 'Бояу'], ['ul', 'Асты'], ['st', 'Сызу']];
const markPref = { color: MARK_COLORS[0], style: 'hl' };
const DRAW_MODES = ['cut', 'addrow', 'mark', 'copy'], TAP_MODES = ['text', 'date', 'edit'];
// мәтіннің ақ фоны: жол биіктігінің (1,25em) ішінде әріп денесі тұратын бөлігі
const BG_TOP = 0.06, BG_BOT = 1.19;
let textBgPref = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// құжаттардағы қалыпты қаріп — Arial (Windows, Mac, Android-та бірдей көрінуі үшін бірінші тұр)
const FONT = 'Arial, "Liberation Sans", Helvetica, "Helvetica Neue", Roboto, sans-serif';
const SERIF = '"Times New Roman", Times, "Noto Serif", "Liberation Serif", serif';
const fontOf = (it) => (it.font === 'serif' ? SERIF : FONT);

// ---------- кішкентай көмекшілер ----------

const ICONS = {
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  crop: '<path d="M6 2v16h16"/><path d="M2 6h16v16"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  copyarea: '<rect x="3" y="3" width="11" height="11" rx="1.5" stroke-dasharray="3 2"/><rect x="10" y="10" width="11" height="11" rx="1.5"/>',
  down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  sign: '<path d="M3 17c3-1 4-6 6-6s1 6 3 6 3-4 5-4 2 2 4 2"/><path d="M3 21h18"/>',
  save: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v8h14v-8"/>',
  flash: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M7 12h10"/>',
  file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h4"/>',
  merge: '<path d="M7 4v6a5 5 0 0 0 5 5h0a5 5 0 0 1 5 5"/><path d="M17 4v6a5 5 0 0 1-5 5"/><path d="M14 18l3 3 3-3"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1L20 20M8.1 15.9L20 4"/>',
  addrow: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.5h18M3 15h18"/><path d="M12 10.8v3M10.5 12.3h3"/>',
  mark: '<path d="M9 15l-3 3v3h3l3-3"/><path d="M9 15l7-11 4 3-7 11z"/><path d="M14 21h7"/>',
  cursor: '<path d="M9 4h6M9 20h6M12 4v16"/><path d="M4 9v6M20 9v6"/>',
  convert: '<path d="M4 8h14l-3.5-3.5"/><path d="M20 16H6l3.5 3.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
ICONS.slides = '<rect x="3" y="6" width="14" height="11" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v9"/>';
const icon = (n) => `<svg class="i" viewBox="0 0 24 24">${ICONS[n]}</svg>`;

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg, ms = 2200) {
  const t = el(`<div class="toast">${esc(msg)}</div>`);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

function busy(msg) {
  const b = el(`<div class="busy"><div><span class="spin"></span><span class="m">${esc(msg)}</span></div></div>`);
  document.body.append(b);
  return { set: (m) => { b.querySelector('.m').textContent = m; }, done: () => b.remove() };
}

/** Төменнен шығатын терезе. items: [{label, icon, badge: {c, t?, i?}, red, run}]; note — түсті жолақтағы ескерту (мыс. пішімі) */
function sheet(title, items, text, note) {
  return new Promise((resolve) => {
    const v = el(`<div class="veil"><div class="sheet">${title ? `<h2>${esc(title)}</h2>` : ''}${text ? `<p>${esc(text)}</p>` : ''}${note ? `<div class="fmtnote">${note}</div>` : ''}</div></div>`);
    const s = v.firstElementChild;
    const close = (val) => { v.remove(); resolve(val); };
    for (const it of items) {
      const lead = it.badge ? `<i class="bdg" style="--c:${it.badge.c}">${it.badge.t ? esc(it.badge.t) : icon(it.badge.i)}</i>` : it.icon ? icon(it.icon) : '';
      const b = el(`<button class="opt ${it.red ? 'red' : ''}">${lead}<span>${esc(it.label)}</span></button>`);
      b.onclick = () => { close(it.value ?? it.label); it.run?.(); };
      s.append(b);
    }
    v.addEventListener('click', (e) => { if (e.target === v) close(null); });
    document.body.append(v);
  });
}

function confirmBox(title, text, okLabel = 'Иә', red = false) {
  return new Promise((resolve) => {
    const v = el(`<div class="veil center"><div class="sheet"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="row2"><button class="no">Жоқ</button><button class="${red ? 'red' : 'ok'}">${esc(okLabel)}</button></div></div></div>`);
    v.querySelector('.no').onclick = () => { v.remove(); resolve(false); };
    v.querySelector('.row2 button:last-child').onclick = () => { v.remove(); resolve(true); };
    document.body.append(v);
  });
}

// ---- беттерді нөмірлеу ----
const NUM_FMTS = { n: (n) => `${n}`, dash: (n) => `- ${n} -`, of: (n, N) => `${n} / ${N}` };
/** i-беттің нөмірі (жазуы) немесе null. */
function numLabel(num, i, N) {
  if (!num || (num.skipFirst && i === 0)) return null;
  return (NUM_FMTS[num.fmt] || NUM_FMTS.n)(num.start + i, num.start + N - 1);
}
const NUM_MARGIN = 28, NUM_SIZE = 11;   // пункт: жиектен ~1 см, 11 pt
/** Беттегі нөмірдің орны (үлеспен, жоғарғы сол бұрыштан): {x, base, anchor}. */
function numPlace(num, wPt, hPt) {
  const x = num.al === 'l' ? NUM_MARGIN / wPt : num.al === 'r' ? 1 - NUM_MARGIN / wPt : 0.5;
  const base = num.pos === 't' ? (NUM_MARGIN + NUM_SIZE * 0.75) / hPt : 1 - NUM_MARGIN / hPt;
  return { x, base, anchor: num.al === 'l' ? 0 : num.al === 'r' ? 1 : 0.5 };
}

function numberDialog(cur) {
  const st = { pos: 'b', al: 'c', fmt: 'n', start: 1, skipFirst: false, ...(cur || {}) };
  return new Promise((resolve) => {
    const cell = (pos, al) => `<button class="nc" data-p="${pos}" data-a="${al}" aria-label="${pos === 't' ? 'Жоғарыда' : 'Төменде'}, ${al === 'l' ? 'солда' : al === 'r' ? 'оңда' : 'ортасында'}"><i></i></button>`;
    const v = el(`<div class="veil center"><div class="sheet numdlg"><h2>Беттерді нөмірлеу</h2>
      <p>Нөмірдің орны:</p>
      <div class="ngrid"><div class="npage">${['l', 'c', 'r'].map((a) => cell('t', a)).join('')}<span></span>${['l', 'c', 'r'].map((a) => cell('b', a)).join('')}</div>
        <div class="nlbl"><b>Жоғарыда</b><b>Төменде</b></div></div>
      <p>Түрі:</p>
      <div class="chips fm"><button class="chip" data-f="n">1, 2, 3</button><button class="chip" data-f="dash">- 1 -</button><button class="chip" data-f="of">1 / 7</button></div>
      <label class="nrow">Неден басталады: <input type="number" class="st" min="0" max="9999" inputmode="numeric"></label>
      <label class="nrow"><input type="checkbox" class="sk"> Бірінші бетке қоймау (титул парақ)</label>
      <div class="row2">${cur ? '<button class="red rm">Алып тастау</button>' : ''}<button class="no">Болдырмау</button><button class="ok">Қою</button></div></div></div>`);
    const paint = () => {
      v.querySelectorAll('.nc').forEach((b) => b.classList.toggle('on', b.dataset.p === st.pos && b.dataset.a === st.al));
      v.querySelectorAll('.fm .chip').forEach((b) => b.classList.toggle('on', b.dataset.f === st.fmt));
    };
    v.querySelectorAll('.nc').forEach((b) => { b.onclick = () => { st.pos = b.dataset.p; st.al = b.dataset.a; paint(); }; });
    v.querySelectorAll('.fm .chip').forEach((b) => { b.onclick = () => { st.fmt = b.dataset.f; paint(); }; });
    const si = v.querySelector('.st'), sk = v.querySelector('.sk');
    si.value = st.start; sk.checked = st.skipFirst;
    const done = (val) => { v.remove(); resolve(val); };
    v.querySelector('.no').onclick = () => done(undefined);
    v.querySelector('.rm')?.addEventListener('click', () => done(null));
    v.querySelector('.ok').onclick = () => {
      st.start = Math.max(0, Math.min(9999, parseInt(si.value, 10) || 1));
      st.skipFirst = sk.checked;
      done(st);
    };
    paint();
    document.body.append(v);
  });
}

function askName(title, value, okLabel = 'Сақтау') {
  return new Promise((resolve) => {
    const v = el(`<div class="veil center"><div class="sheet"><h2>${esc(title)}</h2>
      <input type="text" enterkeyhint="done" maxlength="120">
      <div class="row2"><button class="no">Болдырмау</button><button class="ok">${esc(okLabel)}</button></div></div></div>`);
    const inp = v.querySelector('input');
    inp.value = value;
    const done = (val) => { v.remove(); resolve(val); };
    v.querySelector('.no').onclick = () => done(null);
    v.querySelector('.ok').onclick = () => done(inp.value.trim() || value);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim() || value); };
    document.body.append(v);
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

/** Құпиясөз сұрау (жүктелу терезесінің үстінен шығады). Бас тартса — null. */
function askPassword(title, text, okLabel = 'Ашу') {
  return new Promise((resolve) => {
    const v = el(`<div class="veil center top"><div class="sheet"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      <input type="password" class="pw" autocomplete="off" enterkeyhint="done">
      <div class="row2"><button class="no">Болдырмау</button><button class="ok">${esc(okLabel)}</button></div></div></div>`);
    const inp = v.querySelector('input');
    const done = (val) => { v.remove(); resolve(val); };
    v.querySelector('.no').onclick = () => done(null);
    v.querySelector('.ok').onclick = () => done(inp.value);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value); };
    document.body.append(v);
    setTimeout(() => inp.focus(), 50);
  });
}

const fmtDate = (t) => new Date(t).toLocaleString('kk-KZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const defaultName = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `Скан ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
};
const safeFile = (s) => (s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'құжат') + '.pdf';

// ---------- экрандар жинағы (артқа батырмасы да жұмыс істейді) ----------

const stack = [];
function show(render, { replace = false } = {}) {
  const prev = stack[stack.length - 1];
  prev?.leave?.();
  if (replace && stack.length) stack.pop(); else history.pushState({ d: stack.length + 1 }, '');
  const scr = { render, leave: null };
  stack.push(scr);
  app.replaceChildren();
  render(scr);
}
function back() { history.back(); }
let afterUnwind = null;
/** Жоғарғы k экранды бірден жабады (тексерусіз), сосын then() орындалады. */
function unwind(k, then) {
  for (let i = 0; i < k && stack.length > 1; i++) stack.pop().leave?.();
  afterUnwind = then;
  history.go(-k);
}
window.addEventListener('popstate', () => {
  if (afterUnwind) { const f = afterUnwind; afterUnwind = null; const top = stack[stack.length - 1]; app.replaceChildren(); if (f() !== 'shown') top.render(top); return; }
  if (document.querySelector('.veil')) { document.querySelectorAll('.veil').forEach((v) => v.remove()); history.pushState({}, ''); return; }
  if (stack.length <= 1) { history.pushState({}, ''); return; }
  const cur = stack.pop();
  if (cur.guard && !cur.guard()) { stack.push(cur); history.pushState({}, ''); return; }
  cur.leave?.();
  const top = stack[stack.length - 1];
  app.replaceChildren();
  top.render(top);
});

// ---------- суреттермен жұмыс ----------

async function bitmap(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    await img.decode();
    URL.revokeObjectURL(url);
    return img;
  }
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function drawScaled(img, maxSide) {
  const w = img.width, h = img.height, k = Math.min(1, maxSide / Math.max(w, h));
  const c = canvas(Math.round(w * k), Math.round(h * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const toBlob = (c, q = 0.88, type = 'image/jpeg') => new Promise((r) => c.toBlob(r, type, q));
const mkData = (w, h) => new ImageData(w, h);

// бір уақытта бір ғана ауыр жұмыс (телефонның жады аз)
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn, fn));

/** Түсірілген суреттен жаңа бет: кішірейтілген түпнұсқа + табылған жиек. */
async function ingest(blob, hint = null) {
  const bmp = await bitmap(blob);
  const raw = drawScaled(bmp, 2400);
  bmp.close?.();
  const small = drawScaled(raw, 420);
  const sd = small.getContext('2d').getImageData(0, 0, small.width, small.height);
  let det = detectQuad(sd);
  // суретте табылмаса — тірі кадрда тұрақты табылған жиекті аламыз (үлеспен)
  if (!det.ok && hint && Math.abs(raw.width / raw.height - hint.aspect) < 0.03) det = { ok: true, quad: hint.map(([x, y]) => [x * small.width, y * small.height]) };
  let quad = det.quad.map(([x, y]) => [x * raw.width / small.width, y * raw.height / small.height]);
  if (det.ok) {
    // бұрыштарды үлкенірек кескінде нақтылау
    const mid = drawScaled(raw, 1100);
    const km = mid.width / raw.width;
    quad = refineOn(mid.getContext('2d').getImageData(0, 0, mid.width, mid.height), quad.map(([x, y]) => [x * km, y * km]))
      .map(([x, y]) => [x / km, y / km]);
  }
  const page = {
    id: uid(), raw: await toBlob(raw, 0.92), rawW: raw.width, rawH: raw.height,
    quad, auto: det.ok, autoRot: false,
    filter: 'color', rotation: 0, items: [], proc: null, procKey: '', thumb: '',
  };
  return page;
}

const procKey = (p) => (p.kind === 'pdf'
  ? JSON.stringify(['pdf', p.src, p.index, p.rotation])
  : JSON.stringify([p.quad.map((q) => q.map((v) => Math.round(v))), p.filter, p.rotation]))
  + (p.cuts?.length ? JSON.stringify(p.cuts) : '');

const openPdf = (src) => loadPdf(src, async () => {
  const f = await Store.getFile(src);
  if (!f) throw new Error('PDF файлы табылмады');
  return new Uint8Array(await f.blob.arrayBuffer());
});

/** Бетті дайындау: сканер беті — жиек бойынша кесу, түзеу, сүзгі, бұру; PDF беті — суретке салу. */
async function processPage(p) {
  const key = procKey(p);
  if (p.proc && p.procKey === key) return p;
  if (p.kind === 'pdf') {
    const pdf = await openPdf(p.src);
    const out = await renderPdfPage(pdf, p.index, (p.baseRot + p.rotation) % 360, 2000);
    applyCutsCanvas(out, p.cuts);
    p.proc = await toBlob(out, 0.9);
    p.procW = out.width; p.procH = out.height;
    p.thumb = drawScaled(out, 260).toDataURL('image/jpeg', 0.7);
    p.procKey = key;
    return p;
  }
  const bmp = await bitmap(p.raw);
  const rc = canvas(bmp.width, bmp.height);
  rc.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close?.();
  const src = rc.getContext('2d').getImageData(0, 0, rc.width, rc.height);
  const [w, h] = outputSize(p.quad, 2200);
  const img = applyFilter(warp(src, p.quad, w, h, mkData), p.filter);
  // бірінші рет: жазу бүйірімен тұрса, бетті өзі бұрады
  if (p.autoRot === false) {
    p.autoRot = true;
    const r = detectOrientation(img);
    if (r) p.rotation = (p.rotation + r) % 360;
  }
  const wc = canvas(w, h);
  wc.getContext('2d').putImageData(img, 0, 0);
  const rot = ((p.rotation % 360) + 360) % 360;
  let out = wc;
  if (rot) {
    out = rot % 180 ? canvas(h, w) : canvas(w, h);
    const c = out.getContext('2d');
    c.translate(out.width / 2, out.height / 2);
    c.rotate((rot * Math.PI) / 180);
    c.drawImage(wc, -w / 2, -h / 2);
  }
  applyCutsCanvas(out, p.cuts);
  p.proc = await toBlob(out, 0.88);
  p.procW = out.width; p.procH = out.height;
  p.thumb = drawScaled(out, 260).toDataURL('image/jpeg', 0.7);
  p.procKey = procKey(p);
  return p;
}

// ---------- PDF ашу ----------

/** Телефоннан PDF таңдату. */
function pickPdfFiles(multiple = true) {
  return new Promise((resolve) => {
    const inp = el(`<input type="file" accept="application/pdf,.pdf" ${multiple ? 'multiple' : ''} hidden>`);
    document.body.append(inp);
    inp.onchange = () => { const f = [...inp.files]; inp.remove(); resolve(f); };
    inp.click();
  });
}

/** PDF файлды сақтап, оның беттерін (бет жазбалары) қайтарады. */
async function importPdf(file, docId) {
  const id = uid();
  // құпиясөзбен қорғалған PDF: құпиясөзді сұрап, қорғаусыз көшірмесін сақтаймыз (өзгертуге болуы үшін)
  const raw = new Uint8Array(await file.arrayBuffer());
  const ask = (kind) => askPassword(kind === 'open' ? 'Құпиясөз керек' : 'Иесінің құпиясөзі керек',
    kind === 'open' ? `«${file.name}» құпиясөзбен қорғалған. Ашу үшін құпиясөзді енгізіңіз.`
      : `«${file.name}» қорғалған: өзгертуге тыйым салынған. Өзгерту үшін иесінің құпиясөзін енгізіңіз.`);
  ask.wrong = () => toast('Құпиясөз қате', 2500);
  const plain = await unprotectPdf(raw, ask);
  const blob = plain === raw ? file : new Blob([plain], { type: 'application/pdf' });
  await Store.putFile({ id, name: file.name, blob, created: Date.now() });
  let pdf;
  try { pdf = await openPdf(id); }
  catch (e) {
    if (e?.name === 'PasswordException') throw new Error('құпиясөзбен қорғалған PDF ашылмайды');
    throw new Error('PDF ашылмады (файл бүлінген болуы мүмкін)');
  }
  const info = await pagesInfo(pdf);
  return info.map((pi, index) => ({
    id: uid(), docId, kind: 'pdf', src: id, index, baseRot: pi.rot, w: pi.w, h: pi.h,
    rotation: 0, items: [], proc: null, procKey: '', thumb: '',
  }));
}

const baseName = (n) => n.replace(/\.pdf$/i, '');

/** PDF файлдарды жаңа құжат етіп ашады. Қайтарады: құжаттардың id-лері. */
async function openPdfFiles(files) {
  const ids = [];
  const b = busy('PDF ашылуда…');
  try {
    for (const [i, f] of files.entries()) {
      b.set(`PDF ашылуда… ${i + 1}/${files.length}`);
      const doc = { id: uid(), name: baseName(f.name), created: Date.now(), pages: [], thumb: '' };
      const pages = await importPdf(f, doc.id);
      await enqueue(() => processPage(pages[0]));
      doc.thumb = pages[0].thumb;
      for (const p of pages) { await Store.putPage(p); doc.pages.push(p.id); }
      await Store.putDoc(doc);
      ids.push(doc.id);
    }
  } catch (e) {
    toast('«' + (files[ids.length]?.name || '') + '»: ' + (e?.message || e), 4500);
  } finally { b.done(); }
  return ids;
}

/** Құжаттың беттерін көшіреді (біріктіру үшін): PDF беттері сол файлға сілтейді, сканер беттерінің суреті көшіріледі. */
async function clonePages(docId, toDocId) {
  const d = await Store.getDoc(docId);
  const out = [];
  for (const pid of d?.pages || []) {
    const p = await Store.getPage(pid);
    if (!p) continue;
    out.push({ ...p, id: uid(), docId: toDocId, items: JSON.parse(JSON.stringify(p.items || [])) });
  }
  return out;
}

// ---------- басты бет ----------

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

/** Кең экран (ноутбук, компьютер): басты бет Mac нұсқасындағыдай редактор түрінде ашылады. */
const wide = matchMedia('(min-width: 760px)');
wide.addEventListener('change', () => {
  const top = stack[stack.length - 1];
  if (top?.render === Home) { top.leave?.(); app.replaceChildren(); Home(top); }
});

/** PDF ашып, редакторға өтеді (tool — ашылған соң қосылатын құрал). */
async function openToEditor(tool) {
  const files = await pickPdfFiles(true);
  if (!files.length) return;
  const ids = await openPdfFiles(files);
  if (!ids.length) return;
  show((x) => { x.tool = tool; return Editor(x, ids[0]); });
  if (ids.length > 1) toast(`Қалғаны «Соңғы құжаттар» тізімінде (${ids.length} құжат ашылды)`, 3500);
}

function Desk(scr) {
  const s = el(`<div class="screen ed desk home">
    <div class="bar mac"><img class="lg" src="icons/logo-64.png" alt=""><b class="qp">Qalam<span>PRO</span></b><div class="quick">
        <button data-q="open" style="--c:#3B82F6" title="PDF ашу">${icon('folder')}</button>
        <button data-q="scan" style="--c:#0EA5E9" title="Сканерлеу">${icon('scan')}</button>
        <button data-q="merge" style="--c:#10B981" title="Біріктіру">${icon('merge')}</button>
        <button data-q="conv" style="--c:#E5484D" title="Конвертация (Word, Excel, PowerPoint, сурет…)">${icon('convert')}</button>
      </div><h1 class="nm">Құжат ашылмаған</h1><span class="pg"></span><button class="tb un" aria-label="Болдырмау" disabled>${icon('undo')}</button></div>
    <div class="stage"><div class="deskmsg">
      <p>PDF ашыңыз немесе біріктіру үшін бірнеше PDF қосыңыз.<br>Файлдарды осы терезеге сүйреп әкелуге де болады.</p>
      <div class="deskbtn"><button data-q="open" class="pri">${icon('folder')}<span>PDF ашу</span></button><button data-q="conv">${icon('convert')}<span>Word, Excel… → PDF</span></button></div>
      <div class="recent"></div>
    </div></div>
    <div class="extra"></div>
    <div class="strip"></div>
${dockHtml()}
    <div class="foot">Файлдар компьютерден ешқайда жіберілмейді.</div>
  </div>`);
  app.append(s);
  const refresh = () => { app.replaceChildren(); Desk(scr); };
  const act = {
    open: () => openToEditor(null),
    scan: () => show((x) => Capture(x, newSession())),
    merge: () => show((x) => MergePick(x)),
    conv: () => convertMenu(null),
  };
  s.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => act[b.dataset.q](); });
  s.querySelectorAll('.dock button').forEach((b) => {
    const t = b.dataset.t;
    // беттер бөлігі (күн, нөмір, бұру…) — PDF ашылған соң ғана; үлкен батырмалар әрдайым белсенді
    b.disabled = !!b.closest('.pgx');
    b.onclick = () => {
      if (t === 'scan') return act.scan();
      if (t === 'pres') return show(Slides);
      if (t === 'x:addpdf') return act.merge();
      toast('Алдымен PDF ашыңыз', 1800);
      openToEditor(t === 'x:del' ? null : t);
    };
  });
  // файлдарды терезеге сүйреп әкелу
  const stage = s.querySelector('.stage');
  stage.ondragover = (e) => { e.preventDefault(); stage.classList.add('drop'); };
  stage.ondragleave = () => stage.classList.remove('drop');
  stage.ondrop = async (e) => {
    e.preventDefault(); stage.classList.remove('drop');
    const files = [...e.dataTransfer.files].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!files.length) { toast('Тек PDF файлдарын сүйреп әкеліңіз'); return; }
    const ids = await openPdfFiles(files);
    if (ids.length) show((x) => Editor(x, ids[0]));
  };
  // соңғы құжаттар: ортада тізім, сол жақ бағанда кішкентай суреттер
  const recent = s.querySelector('.recent'), strip = s.querySelector('.strip');
  Store.listDocs().then((docs) => {
    if (!docs.length) return;
    recent.append(el('<h3 class="sec">Соңғы құжаттар</h3>'));
    for (const d of docs) {
      const c = el(`<div class="doc">${d.thumb ? `<img src="${d.thumb}" alt="">` : '<div class="ph"></div>'}
        <div class="meta"><b>${esc(d.name)}</b><span>${d.pages.length} бет · ${fmtDate(d.updated)}</span></div>
        <button class="more" aria-label="Әрекеттер">${icon('more')}</button></div>`);
      c.onclick = () => show((x) => Editor(x, d.id));
      c.querySelector('.more').onclick = (e) => { e.stopPropagation(); docMenu(d, refresh); };
      recent.append(c);
      const t = el(`<button class="th" title="${esc(d.name)}" ${d.thumb ? `style="background-image:url(${d.thumb})"` : ''}><span></span></button>`);
      t.querySelector('span').textContent = d.name.length > 14 ? d.name.slice(0, 13) + '…' : d.name;
      t.onclick = () => show((x) => Editor(x, d.id));
      strip.append(t);
    }
  });
}

function Home(scr) {
  if (wide.matches) return Desk(scr);
  const s = el(`<div class="screen home">
    <div class="bar mac"><div class="brand"><img src="icons/logo-64.png" alt=""><div><b>Qalam<span>PRO</span></b><small>PDF редактор және сканер</small></div></div></div>
    <div class="body">
      <div class="tools3 four">
        <button data-k="open" style="--c:#3B82F6"><i>${icon('file')}</i><span>PDF ашу</span></button>
        <button data-k="scan" style="--c:#0EA5E9"><i>${icon('scan')}</i><span>Сканерлеу</span></button>
        <button data-k="merge" style="--c:#10B981"><i>${icon('merge')}</i><span>Біріктіру</span></button>
        <button data-k="conv" style="--c:#E5484D"><i>${icon('convert')}</i><span>Конвертация</span></button>
      </div>
      <h3 class="sec">Менің құжаттарым</h3>
    </div>
  </div>`);
  app.append(s);
  const body = s.querySelector('.body');
  const refresh = () => { app.replaceChildren(); Home(scr); };
  s.querySelector('[data-k=scan]').onclick = () => show((x) => Capture(x, newSession()));
  s.querySelector('[data-k=open]').onclick = async () => {
    const files = await pickPdfFiles(true);
    if (!files.length) return;
    const ids = await openPdfFiles(files);
    if (ids.length === 1) show((x) => Editor(x, ids[0])); else if (ids.length) refresh();
  };
  s.querySelector('[data-k=merge]').onclick = () => show((x) => MergePick(x));
  s.querySelector('[data-k=conv]').onclick = () => convertMenu(null);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!standalone && ios) body.append(el(`<div class="hint">📲 <span>Бағдарлама ретінде орнату: Safari-де «Бөлісу» → «Басты экранға қосу» (На экран «Домой»).</span></div>`));
  if (!standalone && installEvt) {
    const h = el(`<div class="hint">📲 <span>QalamPRO-ны телефонға бағдарлама ретінде орнатуға болады.</span><button>Орнату</button></div>`);
    h.querySelector('button').onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; h.remove(); };
    body.append(h);
  }
  Store.listDocs().then((docs) => {
    if (!docs.length) {
      body.append(el(`<div class="empty"><b>Әзірге құжат жоқ</b>Телефондағы PDF-ті ашыңыз немесе қағазды камерамен сканерлеңіз (бір құжатқа ${MAX_PAGES} бетке дейін).<br><br>Файлдар тек осы телефонда сақталады, ешқайда жіберілмейді.</div>`));
      return;
    }
    for (const d of docs) {
      const c = el(`<div class="doc">${d.thumb ? `<img src="${d.thumb}" alt="">` : '<div class="ph"></div>'}
        <div class="meta"><b>${esc(d.name)}</b><span>${d.pages.length} бет · ${fmtDate(d.updated)}</span></div>
        <button class="more" aria-label="Әрекеттер">${icon('more')}</button></div>`);
      c.onclick = () => show((x) => Editor(x, d.id));
      c.querySelector('.more').onclick = (e) => { e.stopPropagation(); docMenu(d, refresh); };
      body.append(c);
    }
  });
}

async function docMenu(d, refresh) {
  await sheet(d.name, [
    { label: 'Ашу және өзгерту', icon: 'edit', run: () => show((x) => Editor(x, d.id)) },
    { label: 'PDF етіп сақтау / жіберу / басып шығару', icon: 'save', run: () => exportDoc(d.id) },
    { label: 'Құпиясөзбен қорғау', icon: 'lock', run: () => protectDoc(d.id) },
    { label: 'Конвертация (Word, Excel…)', icon: 'convert', run: () => convertMenu(d.id) },
    { label: 'Атын өзгерту', icon: 'text', run: async () => {
      const n = await askName('Құжаттың аты', d.name);
      if (n) { const doc = await Store.getDoc(d.id); doc.name = n; await Store.putDoc(doc); refresh(); }
    } },
    { label: 'Жою', icon: 'trash', red: true, run: async () => {
      if (await confirmBox('Құжатты жою керек пе?', `«${d.name}» (${d.pages.length} бет) телефоннан біржола өшіріледі.`, 'Жою', true)) {
        await Store.deleteDoc(d.id); refresh();
      }
    } },
  ]);
}

// ---------- түсіру ----------

const newSession = (docId = null) => ({ pages: [], docId });

/** Редактордың сол жақ панелі (кең экранда — Mac нұсқасындағыдай тік панель). */
const dockHtml = () => `    <div class="dock">
      <button data-t="x:addpdf" class="wide" style="--c:#10B981" title="PDF қосу / біріктіру (соңына)"><i>${icon('merge')}</i><span>PDF қосу</span></button>
      <button data-t="scan" class="wide" style="--c:#0EA5E9" title="Сканер — камерамен бет қосу"><i>${icon('scan')}</i><span>Сканер</span></button>
      <button data-t="pres" class="wide gap" style="--c:#F97316" title="Презентация жасау: дайын тақырыптар, мәтін, сурет, фигура; «Сақтау» — PDF немесе PowerPoint"><i>${icon('slides')}</i><span>Презентация</span></button>
      <button data-t="edit" style="--c:#06B6D4" title="Мәтінді түзету"><i>${icon('cursor')}</i><span>Түзету</span></button>
      <button data-t="cut" style="--c:#14B8A6" title="Жолды жою"><i>${icon('cut')}</i><span>Жолды жою</span></button>
      <button data-t="addrow" style="--c:#22C55E" title="Кестеге жол қосу"><i>${icon('addrow')}</i><span>Жол қосу</span></button>
      <button data-t="text" style="--c:#F8616A" title="Мәтін қосу"><i>${icon('text')}</i><span>Мәтін</span></button>
      <button data-t="mark" style="--c:#F59E0B" title="Белгілеу"><i>${icon('mark')}</i><span>Белгілеу</span></button>
      <button data-t="sign" style="--c:#8B5CF6" title="Қол қою"><i>${icon('sign')}</i><span>Қол қою</span></button>
      <button data-t="x:del" class="wide" style="--c:#D946EF" title="Бетті жою"><i>${icon('trash')}</i><span>Бетті жою</span></button>
      <button data-t="protect" class="wide" style="--c:#0F766E" title="Құпиясөзбен қорғау"><i>${icon('lock')}</i><span>Қорғау</span></button>
      <button data-t="more" class="narrow" style="--c:#3B82F6" title="Тағы: бұру, жылжыту, бет қосу, жою"><i>${icon('more')}</i><span>Тағы</span></button>
      <div class="pgx wide"><b>БЕТТЕР</b>
        <button data-t="x:date" title="Күнді қою">${icon('calendar')}</button>
        <button data-t="x:num" title="Беттерді нөмірлеу"><em>1·2</em></button>
        <button data-t="x:rotl" title="Бетті солға бұру">${icon('rotate')}</button>
        <button data-t="x:rotate" title="Бетті оңға бұру">${icon('rotate')}</button>
        <button data-t="x:up" title="Бетті алға жылжыту">${icon('up')}</button>
        <button data-t="x:down" title="Бетті артқа жылжыту">${icon('down')}</button>
        <button data-t="x:copyarea" title="Аймақты көшіру: керек жерді (мысалы, санды) қоршап, көшірмесін фонымен бірге басқа жерге апару">${icon('copyarea')}</button>
        <button data-t="x:crop" title="Жиектерін түзету / сүзгі (скан бет)">${icon('crop')}</button>
        <button data-t="x:undo" title="Болдырмау">${icon('undo')}</button>
      </div>
    </div>`;

function Capture(scr, session) {
  const live = window.isSecureContext && navigator.mediaDevices?.getUserMedia;
  const s = el(`<div class="screen cam">
    <div class="view">
      <div class="top"><button class="ib close" aria-label="Жабу">${icon('x')}</button><div class="t">Сканерлеу</div><button class="ib torch" aria-label="Жарық" hidden>${icon('flash')}</button><label class="ib hq" aria-label="Телефонның өз камерасы (ең сапалы)" hidden>${icon('camera')}<input type="file" accept="image/*" capture="environment" hidden></label></div>
    </div>
    <div class="bot">
      <label class="side gal">${icon('image')}<span>Галерея</span><input type="file" accept="image/*" multiple hidden></label>
      <button class="shut" aria-label="Түсіру"></button>
      <button class="side done"><div class="last"><i>0</i></div><span>Дайын</span></button>
    </div>
  </div>`);
  app.append(s);
  const view = s.querySelector('.view');
  const counter = s.querySelector('.last i'), last = s.querySelector('.last');
  let stream = null, timer = 0, track = null, torchOn = false;

  const title = s.querySelector('.top .t'), doneLbl = s.querySelector('.done span');
  let note = null, noteTimer = 0;
  // бірнеше бет қатарынан: әр түсірілген бет бір құжатқа (бір PDF файлға) жиналады
  const refresh = () => {
    const n = session.pages.length;
    counter.textContent = n;
    title.textContent = n ? `Сканерлеу · ${n} бет` : 'Сканерлеу';
    doneLbl.textContent = n ? 'Дайын — сақтау' : 'Дайын';
    const lp = session.pages[n - 1];
    if (lp?.thumb) last.style.backgroundImage = `url(${lp.thumb})`;
    const main = s.querySelector('.pick label.main span');
    if (main) main.textContent = n ? `${n + 1}-бетті түсіру` : 'Камерамен түсіру';
    const pn = s.querySelector('.pick .n');
    if (pn) pn.innerHTML = n ? `<b>${n} бет түсірілді.</b> Келесі бетті түсіре беріңіз — барлығы бір PDF файл болып сақталады. Біткен соң «Дайын» басыңыз.` : '';
  };
  refresh();
  const said = (n) => {
    if (!note) return;
    note.textContent = `✓ ${n}-бет қосылды — келесі бетті қойып, түсіріңіз`;
    note.classList.add('ok');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.classList.remove('ok'), 1800);
  };

  const add = async (blob, hint = null) => {
    if (session.pages.length >= MAX_PAGES) { toast(`Бір құжатқа ${MAX_PAGES} беттен артық болмайды`); return; }
    const p = await enqueue(() => ingest(blob, hint));
    session.pages.push(p);
    refresh();
    said(session.pages.length);
    enqueue(() => processPage(p).then(refresh));
  };

  s.querySelector('.close').onclick = () => back();
  scr.guard = () => {
    if (!session.pages.length || session.saved) return true;
    confirmBox('Түсірілген беттер жойылсын ба?', `${session.pages.length} бет сақталмаған.`, 'Жою', true).then((ok) => {
      if (ok) { session.saved = true; back(); }
    });
    return false;
  };
  s.querySelector('.done').onclick = () => {
    if (!session.pages.length) { toast('Алдымен кем дегенде бір бет түсіріңіз'); return; }
    show((x) => Review(x, session));
  };
  s.querySelector('.gal input').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    const b = busy('Суреттер қосылуда…');
    for (const [i, f] of files.entries()) { b.set(`Суреттер қосылуда… ${i + 1}/${files.length}`); await add(f); }
    b.done();
  };

  const fallback = (why) => {
    view.querySelectorAll('video, canvas.ov, .msg, .flash').forEach((n) => n.remove());
    clearTimeout(timer);
    s.querySelector('.shut').style.visibility = 'hidden';
    const pk = el(`<div class="pick">
      <label class="main">${icon('camera')}<span>Камерамен түсіру</span><input type="file" accept="image/*" capture="environment"></label>
      <label>${icon('image')}<span>Галереядан таңдау</span><input type="file" accept="image/*" multiple></label>
      <p class="n"></p><p>${esc(why)}<br>Әр суреттен кейін тағы түсіре бересіз, біткен соң «Дайын» басыңыз.</p></div>`);
    pk.querySelectorAll('input').forEach((inp) => {
      inp.onchange = async (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        const b = busy('Өңделуде…');
        for (const f of files) await add(f);
        b.done();
      };
    });
    view.append(pk);
    refresh();
  };

  if (!live) { fallback('Камераны тікелей көрсету үшін бағдарламаны қауіпсіз (https) мекенжайдан ашу керек — әзірге телефонның өз камерасы ашылады.'); return; }

  // iPhone (Safari): muted/playsInline қасиет ретінде берілмесе және play() шақырылмаса, кадр қара болып қалады
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.autoplay = true;
  video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.setAttribute('webkit-playsinline', '');
  const ov = el('<canvas class="ov"></canvas>');
  const flash = el('<div class="flash"></div>');
  const msg = el('<div class="msg">Қағазды кадрға толық сыйғызыңыз</div>');
  view.prepend(video, ov);
  view.append(flash, msg);
  note = msg;
  // телефонның өз камерасы — ең анық сурет (автофокус, толық ажыратымдылық)
  const hq = s.querySelector('.hq');
  hq.hidden = false;
  hq.querySelector('input').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    const b = busy('Өңделуде…');
    for (const f of files) await add(f);
    b.done();
  };

  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } }, audio: false })
    .then((st) => {
      stream = st;
      video.srcObject = st;
      video.play().catch(() => {});
      // кейбір телефондарда бірінші play() өтпейді — экранды басқанда қайта
      view.addEventListener('click', () => { if (video.paused) video.play().catch(() => {}); });
      track = st.getVideoTracks()[0];
      const caps = track.getCapabilities?.() || {};
      if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      if (caps.torch) {
        const tb = s.querySelector('.torch');
        tb.hidden = false;
        tb.onclick = () => { torchOn = !torchOn; track.applyConstraints({ advanced: [{ torch: torchOn }] }).catch(() => {}); tb.classList.toggle('on', torchOn); };
      }
      loop();
    })
    .catch((e) => fallback(e?.name === 'NotAllowedError' ? 'Камераға рұқсат берілмеді. Телефонның баптауларынан рұқсат беріңіз немесе төмендегі батырманы басыңыз.' : 'Камера ашылмады.'));

  // тірі кадрда қағаздың жиегін көрсету: бірнеше кадр бойы тегістеледі (рамка дірілдемейді)
  const small = canvas(360, 270);
  let smooth = null, hits = 0, miss = 0, stable = 0;
  const loop = () => {
    timer = setTimeout(() => {
      if (!video.videoWidth || video.paused || video.readyState < 2) { loop(); return; }
      const vw = video.videoWidth, vh = video.videoHeight;
      const k = 360 / Math.max(vw, vh);
      small.width = Math.round(vw * k); small.height = Math.round(vh * k);
      const sc = small.getContext('2d', { willReadFrequently: true });
      sc.drawImage(video, 0, 0, small.width, small.height);
      const det = detectQuad(sc.getImageData(0, 0, small.width, small.height));
      const span = Math.max(small.width, small.height);
      if (det.ok) {
        hits++; miss = 0;
        const move = smooth ? Math.max(...det.quad.map((q, i) => Math.hypot(q[0] - smooth[i][0], q[1] - smooth[i][1]))) : Infinity;
        if (!smooth || move > span * 0.12) { smooth = det.quad.map((q) => q.slice()); stable = 0; }
        else {
          // аз қозғалыс — тегістеу (кішкене діріл байқалмайды), көп қозғалыс — тезірек ілесу
          const a = move < span * 0.015 ? 0.25 : 0.55;
          smooth = smooth.map((q, i) => [q[0] + (det.quad[i][0] - q[0]) * a, q[1] + (det.quad[i][1] - q[1]) * a]);
          stable = move < span * 0.02 ? stable + 1 : 0;
        }
      } else if (++miss > 4) { smooth = null; hits = 0; stable = 0; }
      const show = smooth && hits >= 2;
      liveQuad = show ? Object.assign(smooth.map(([x, y]) => [x / small.width, y / small.height]), { aspect: vw / vh }) : null;
      const r = view.getBoundingClientRect();
      ov.width = r.width * devicePixelRatio; ov.height = r.height * devicePixelRatio;
      const c = ov.getContext('2d');
      c.clearRect(0, 0, ov.width, ov.height);
      // object-fit: cover сәйкестігі
      const cover = Math.max(r.width / small.width, r.height / small.height);
      const ox = (r.width - small.width * cover) / 2, oy = (r.height - small.height * cover) / 2;
      const n = session.pages.length;
      if (msg.classList.contains('ok')) { /* «бет қосылды» жазуы әлі көрінеді */ }
      else if (show) msg.textContent = stable >= 3 ? (n ? `Дайын — ${n + 1}-бетті түсіріңіз` : 'Дайын — түсіріңіз') : 'Қағаз табылды — телефонды қозғалтпаңыз';
      else msg.textContent = n ? `${n + 1}-бетті кадрға толық сыйғызыңыз` : 'Қағазды кадрға толық сыйғызыңыз';
      if (show) {
        c.beginPath();
        smooth.forEach(([x, y], i) => { const px = (ox + x * cover) * devicePixelRatio, py = (oy + y * cover) * devicePixelRatio; i ? c.lineTo(px, py) : c.moveTo(px, py); });
        c.closePath();
        const good = stable >= 3;
        c.fillStyle = good ? 'rgba(34,197,94,.18)' : 'rgba(14,165,233,.15)'; c.fill();
        c.lineWidth = 3 * devicePixelRatio; c.strokeStyle = good ? '#22C55E' : '#0EA5E9'; c.stroke();
      }
      loop();
    }, 120);
  };
  let liveQuad = null;

  // бірнеше кадрдың ең анығын алу (қол дірілдесе де бұлыңғыр болмайды)
  const grabSharpest = async () => {
    const vw = video.videoWidth, vh = video.videoHeight;
    const probe = canvas(Math.round(vw * 480 / Math.max(vw, vh)), Math.round(vh * 480 / Math.max(vw, vh)));
    const pc = probe.getContext('2d', { willReadFrequently: true });
    let best = null, bestS = -1;
    for (let i = 0; i < 4; i++) {
      if (i) await sleep(90);
      const f = canvas(vw, vh);
      f.getContext('2d').drawImage(video, 0, 0);
      pc.drawImage(f, 0, 0, probe.width, probe.height);
      const sh = sharpness(pc.getImageData(0, 0, probe.width, probe.height));
      if (sh > bestS) { bestS = sh; best = f; }
    }
    return toBlob(best, 0.95);
  };

  s.querySelector('.shut').onclick = async () => {
    if (!video.videoWidth) return;
    if (session.pages.length >= MAX_PAGES) { toast(`Бір құжатқа ${MAX_PAGES} беттен артық болмайды`); return; }
    const hint = liveQuad;
    flash.style.transition = 'none'; flash.style.opacity = '0.9';
    requestAnimationFrame(() => { flash.style.transition = 'opacity .3s'; flash.style.opacity = '0'; });
    navigator.vibrate?.(30);
    let blob = null;
    try { if ('ImageCapture' in window) blob = await new ImageCapture(track).takePhoto(); } catch { blob = null; }
    if (!blob) blob = await grabSharpest();
    add(blob, hint);
  };

  scr.leave = () => { clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
}

// ---------- тексеру (түсірілген беттер) ----------

function Review(scr, session) {
  const s = el(`<div class="screen">
    <div class="bar"><button class="ib bk" aria-label="Артқа">${icon('left')}</button><h1></h1><button class="tb sv">Сақтау</button></div>
    <div class="body"><div class="chips"></div><div class="grid"></div></div>
    <div class="dock"><button class="more">${icon('camera')}<span>Тағы түсіру</span></button></div>
  </div>`);
  app.append(s);
  const grid = s.querySelector('.grid'), title = s.querySelector('h1'), chips = s.querySelector('.chips');
  s.querySelector('.bk').onclick = () => back();
  s.querySelector('.more').onclick = () => back();

  chips.append(el('<span style="align-self:center;font-size:13px;color:var(--muted);flex:none">Барлығына:</span>'));
  for (const [k, label] of FILTERS) {
    const c = el(`<button class="chip">${label}</button>`);
    c.onclick = () => {
      session.pages.forEach((p) => { p.filter = k; });
      chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
      draw();
      session.pages.forEach((p) => enqueue(() => processPage(p).then(draw)));
    };
    if (session.pages.every((p) => p.filter === k)) c.classList.add('on');
    chips.append(c);
  }

  const draw = () => {
    title.textContent = `${session.pages.length} бет`;
    grid.replaceChildren();
    session.pages.forEach((p, i) => {
      const fresh = p.proc && p.procKey === procKey(p);
      const t = el(`<div class="tile"><div class="im">${fresh ? '' : '<span class="spin"></span>'}</div>
        <div class="row"><b>${i + 1}</b>
          <button data-a="crop" aria-label="Түзету">${icon('crop')}</button>
          <button data-a="rot" aria-label="Бұру">${icon('rotate')}</button>
          <button data-a="up" aria-label="Алға">${icon('up')}</button>
          <button data-a="del" aria-label="Жою">${icon('trash')}</button></div></div>`);
      if (fresh) t.querySelector('.im').style.backgroundImage = `url(${p.thumb})`;
      t.querySelector('.im').onclick = () => show((x) => Adjust(x, p, () => enqueue(() => processPage(p))));
      t.querySelectorAll('button').forEach((b) => {
        b.onclick = async () => {
          const a = b.dataset.a;
          if (a === 'crop') show((x) => Adjust(x, p, () => enqueue(() => processPage(p))));
          if (a === 'rot') { p.rotation = (p.rotation + 90) % 360; draw(); enqueue(() => processPage(p).then(draw)); }
          if (a === 'up' && i > 0) { session.pages.splice(i - 1, 0, session.pages.splice(i, 1)[0]); draw(); }
          if (a === 'del' && await confirmBox(`${i + 1}-бетті жою керек пе?`, '', 'Жою', true)) { session.pages.splice(i, 1); draw(); }
        };
      });
      grid.append(t);
    });
  };
  draw();
  session.pages.forEach((p) => { if (!(p.proc && p.procKey === procKey(p))) enqueue(() => processPage(p).then(draw)); });

  s.querySelector('.sv').onclick = async () => {
    if (!session.pages.length) return;
    let doc = session.docId ? await Store.getDoc(session.docId) : null;
    if (!doc) {
      const name = await askName('Құжаттың аты', defaultName());
      if (!name) return;
      doc = { id: uid(), name, created: Date.now(), pages: [], thumb: '' };
    }
    const b = busy('Сақталуда…');
    try {
      for (const [i, p] of session.pages.entries()) {
        b.set(`Сақталуда… ${i + 1}/${session.pages.length}`);
        await enqueue(() => processPage(p));
        p.docId = doc.id;
        await Store.putPage(p);
        doc.pages.push(p.id);
      }
      if (!doc.thumb) doc.thumb = session.pages[0].thumb;
      await Store.putDoc(doc);
      session.saved = true;
      b.done();
      // түсіру және тексеру экрандарын жауып, құжатқа өтеміз
      const docId = doc.id, added = session.pages.length;
      toast('Сақталды');
      unwind(2, () => {
        if (session.docId) { const top = stack[stack.length - 1]; top.cur = doc.pages.length - added; return; }
        show((x) => Editor(x, docId));
        return 'shown';
      });
    } catch (e) {
      b.done();
      toast('Сақталмады: ' + (e?.message || e), 4000);
    }
  };
}

// ---------- бұрыштарды түзету ----------

function Adjust(scr, page, onDone) {
  const p = page;
  const orig = { quad: p.quad.map((q) => q.slice()), filter: p.filter, rotation: p.rotation };
  const s = el(`<div class="screen adj">
    <div class="bar"><button class="ib bk" aria-label="Артқа">${icon('x')}</button><h1>Жиектерін түзету</h1></div>
    <div class="stage"><img alt=""><svg class="q"><polygon fill="rgba(14,165,233,.15)" stroke="#0EA5E9" stroke-width="2.5"/></svg><canvas class="loupe" width="240" height="240"></canvas></div>
    <div class="tools"><div class="chips"></div>
      <div class="btns"><button class="auto">${icon('scan')}Авто</button><button class="full">${icon('crop')}Толық</button><button class="rot">${icon('rotate')}Бұру</button><button class="ok">${icon('check')}Дайын</button></div></div>
  </div>`);
  app.append(s);
  const stage = s.querySelector('.stage'), img = s.querySelector('img'), poly = s.querySelector('polygon'), loupe = s.querySelector('.loupe');
  const chips = s.querySelector('.chips');
  const url = URL.createObjectURL(p.raw);
  img.src = url;
  let box = { x: 0, y: 0, k: 1 };
  const handles = [0, 1, 2, 3].map(() => { const h = el('<div class="h"></div>'); stage.append(h); return h; });

  for (const [k, label] of FILTERS) {
    const c = el(`<button class="chip ${p.filter === k ? 'on' : ''}">${label}</button>`);
    c.onclick = () => { p.filter = k; chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); };
    chips.append(c);
  }

  const layout = () => {
    const r = stage.getBoundingClientRect();
    const k = Math.min((r.width - 40) / p.rawW, (r.height - 40) / p.rawH);
    box = { x: (r.width - p.rawW * k) / 2, y: (r.height - p.rawH * k) / 2, k };
    Object.assign(img.style, { left: box.x + 'px', top: box.y + 'px', width: p.rawW * k + 'px', height: p.rawH * k + 'px' });
    place();
  };
  const toScreen = ([x, y]) => [box.x + x * box.k, box.y + y * box.k];
  const place = () => {
    const pts = p.quad.map(toScreen);
    poly.setAttribute('points', pts.map((q) => q.join(',')).join(' '));
    pts.forEach(([x, y], i) => { handles[i].style.left = x + 'px'; handles[i].style.top = y + 'px'; });
  };
  img.onload = layout;
  addEventListener('resize', layout);

  // бұрышты жылжыту (үлкейткіш әйнекпен)
  let rawBmp = null;
  bitmap(p.raw).then((b) => { rawBmp = b; });
  const showLoupe = (i) => {
    if (!rawBmp) return;
    const [sx, sy] = p.quad[i];
    const c = loupe.getContext('2d');
    const z = 60 / box.k * 0.5;
    c.clearRect(0, 0, 240, 240);
    c.drawImage(rawBmp, sx - z, sy - z, z * 2, z * 2, 0, 0, 240, 240);
    c.strokeStyle = '#0EA5E9'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(120, 90); c.lineTo(120, 150); c.moveTo(90, 120); c.lineTo(150, 120); c.stroke();
    const [x, y] = toScreen(p.quad[i]);
    loupe.style.display = 'block';
    loupe.style.left = Math.max(0, Math.min(stage.clientWidth - 120, x - 60)) + 'px';
    loupe.style.top = Math.max(0, y - 170) + 'px';
  };
  handles.forEach((h, i) => {
    h.onpointerdown = (e) => {
      h.setPointerCapture(e.pointerId);
      const r = stage.getBoundingClientRect();
      const move = (ev) => {
        const x = (ev.clientX - r.left - box.x) / box.k, y = (ev.clientY - r.top - box.y) / box.k;
        p.quad[i] = [Math.max(0, Math.min(p.rawW, x)), Math.max(0, Math.min(p.rawH, y))];
        place(); showLoupe(i);
      };
      showLoupe(i);
      h.onpointermove = move;
      h.onpointerup = h.onpointercancel = () => { h.onpointermove = null; loupe.style.display = 'none'; };
    };
  });

  s.querySelector('.auto').onclick = async () => {
    const bmp = await bitmap(p.raw);
    const sm = drawScaled(bmp, 420);
    const det = detectQuad(sm.getContext('2d').getImageData(0, 0, sm.width, sm.height));
    const k = p.rawW / sm.width;
    p.quad = det.quad.map(([x, y]) => [x * k, y * k]);
    if (!det.ok) toast('Жиек анық табылмады — бұрыштарды қолмен жылжытыңыз');
    place();
  };
  s.querySelector('.full').onclick = () => { p.quad = defaultQuad(p.rawW, p.rawH, 0); place(); };
  s.querySelector('.rot').onclick = () => { p.rotation = (p.rotation + 90) % 360; toast(`Бұрылды: ${p.rotation}°`, 1000); };
  s.querySelector('.bk').onclick = () => { Object.assign(p, { quad: orig.quad, filter: orig.filter, rotation: orig.rotation }); back(); };
  s.querySelector('.ok').onclick = async () => {
    p.quad = orderQuad(p.quad);
    const b = busy('Өңделуде…');
    try { await onDone?.(); } finally { b.done(); }
    back();
  };
  scr.leave = () => { URL.revokeObjectURL(url); removeEventListener('resize', layout); rawBmp?.close?.(); };
}

// ---------- құжатты өзгерту: мәтін, қол қою, беттер ----------

async function Editor(scr, docId) {
  const doc = await Store.getDoc(docId);
  if (!doc) { back(); return; }
  let pages = [];
  for (const id of doc.pages) { const pg = await Store.getPage(id); if (pg) pages.push(pg); }
  let cur = Math.min(scr.cur || 0, pages.length - 1);
  let mode = null;       // 'text' — бетті басқанда мәтін қойылады
  let selected = null;   // таңдалған элемент {item, node}
  const signCache = new Map();

  const s = el(`<div class="screen ed">
    <div class="bar mac"><button class="ib bk" aria-label="Артқа">${icon('left')}</button><img class="lg" src="icons/logo-64.png" alt=""><b class="qp">Qalam<span>PRO</span></b><div class="quick">
        <button data-q="open" class="qo" style="--c:#3B82F6" title="Ашу — басқа PDF">${icon('folder')}</button>
        <button data-q="save" style="--c:#6366F1" title="Сақтау / жіберу">${icon('save')}</button>
        <button data-q="print" class="qo" style="--c:#10B981" title="Басып шығару">${icon('print')}</button>
        <button data-q="conv" style="--c:#E5484D" title="Конвертация (Word, Excel, PowerPoint, сурет…)">${icon('convert')}</button>
      </div><h1 class="nm"></h1><span class="pg"></span><button class="tb un" aria-label="Болдырмау" disabled>${icon('undo')}</button></div>
    <div class="stage"></div>
    <div class="extra"></div>
    <div class="strip"></div>
${dockHtml()}
    <div class="foot">Файлдар компьютерден ешқайда жіберілмейді.</div>
  </div>`);
  app.append(s);
  const stage = s.querySelector('.stage'), strip = s.querySelector('.strip'), extra = s.querySelector('.extra');
  const nm = s.querySelector('.nm');
  nm.textContent = doc.name;
  nm.onclick = async () => { const n = await askName('Құжаттың аты', doc.name); if (n) { doc.name = n; nm.textContent = n; await Store.putDoc(doc); } };
  s.querySelector('.bk').onclick = () => back();
  const quick = {
    save: () => exportDoc(doc.id),
    print: () => printDoc(doc.id),
    conv: () => convertMenu(doc.id),
    open: async () => {
      const files = await pickPdfFiles(true);
      if (!files.length) return;
      const ids = await openPdfFiles(files);
      if (ids.length) show((x) => Editor(x, ids[0]));
      if (ids.length > 1) toast(`Қалғаны «Менің құжаттарым» тізімінде (${ids.length} құжат ашылды)`, 3500);
    },
  };
  // өзгерістер сақталып үлгерсін (беттер 0,4 с кейін жазылады)
  const flush = async () => { deselect(); clearTimeout(saveTimer); if (page()) await Store.putPage(page()); };
  for (const b of s.querySelectorAll('[data-q]')) b.onclick = async () => { await flush(); quick[b.dataset.q](); };

  let pageEl = null, pageUrl = null, saveTimer = 0;
  let zoom = 1, pinching = false;   // бетті үлкейту
  const page = () => pages[cur];
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => Store.putPage(page()), 400); };

  // ---- болдырмау: әр өзгерістің алдында беттің күйі сақталады ----
  const hist = [];
  const unBtn = s.querySelector('.un');
  const checkpoint = () => {
    const p = page();
    if (!p) return;
    hist.push({ id: p.id, items: JSON.stringify(p.items), cuts: JSON.stringify(p.cuts || []) });
    if (hist.length > 80) hist.shift();
    unBtn.disabled = false;
  };
  // таңдалған элементті ↑ ↓ ← → пернелерімен дәл жылжыту (0,5 pt; ⇧ — 3 pt)
  let nudgeAt = 0;
  const onKey = (e) => {
    if (!selected || selected.node.classList.contains('editing') || !s.isConnected) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    e.preventDefault();
    const [pw, ph] = ptSize(page());
    const step = e.shiftKey ? 3 : 0.5;
    if (Date.now() - nudgeAt > 1200) checkpoint();
    nudgeAt = Date.now();
    const it = selected.item;
    it.x += d[0] * step / pw; it.y += d[1] * step / ph;
    applyItem(selected.node, it);
    saveSoon();
  };
  addEventListener('keydown', onKey);
  unBtn.onclick = async () => {
    if (selected) deselect();
    const h = hist.pop();
    unBtn.disabled = !hist.length;
    if (!h) return;
    const i = pages.findIndex((x) => x.id === h.id);
    if (i < 0) return;
    const p = pages[i];
    p.items = JSON.parse(h.items);
    p.cuts = JSON.parse(h.cuts);
    cur = i; scr.cur = i;
    await drawPage();
    await Store.putPage(p);
    drawStrip();
  };

  // ---- беттің суреті (пиксельдер) және мәтіні — түзету, жою, белгілеу үшін ----
  let rast = null, textCache = null;
  /** Беттің суреті (Blob) оқылмай қалса: базадан жаңасын аламыз, болмаса бетті қайта өңдейміз. */
  async function refreshProc(p) {
    const st = await Store.getPage(p.id).catch(() => null);
    if (st?.proc && st.procKey === p.procKey) {
      try { await st.proc.slice(0, 16).arrayBuffer(); p.proc = st.proc; return; } catch {}
    }
    if (st?.raw) p.raw = st.raw;
    if (st?.src) p.src = st.src;
    p.proc = null;
    await enqueue(() => processPage(p));
    await Store.putPage(p);
  }
  async function raster(p) {
    if (rast?.key === p.id + p.procKey) return rast.img;
    let bmp;
    try { bmp = await bitmap(p.proc); } catch { await refreshProc(p); bmp = await bitmap(p.proc); }
    const c = canvas(bmp.width, bmp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    bmp.close?.();
    rast = { key: p.id + p.procKey, img: g.getImageData(0, 0, c.width, c.height) };
    return rast.img;
  }
  async function textRuns(p) {
    if (p.kind !== 'pdf') return [];
    if (textCache?.key === p.id + p.procKey) return textCache.runs;
    const pdf = await openPdf(p.src);
    let runs = await pageText(pdf, p.index, (p.baseRot + p.rotation) % 360, p.procW);
    // жойылған жолдарды ескереміз
    const W = p.procW, H = p.procH;
    for (const cut of p.cuts || []) {
      runs = runs.flatMap((r) => {
        const m = mapThroughCut(cut, (r.x + r.w / 2) / W, r.base / H);
        return m ? [{ ...r, base: m[1] * H }] : [];
      });
    }
    textCache = { key: p.id + p.procKey, runs };
    return runs;
  }
  /** Беттің пункттағы өлшемі (экрандағыдай бұрылған күйде). */
  const ptSize = (p) => {
    if (p.kind === 'pdf') { const R = (p.baseRot + p.rotation) % 360; return R % 180 ? [p.h, p.w] : [p.w, p.h]; }
    return pageSizeFor(p.procW, p.procH);
  };

  // беттің нөмірі — экранда да көрінеді (сақтағанда PDF-ке жазылады)
  const drawNum = () => {
    pageEl?.querySelector('.pnum')?.remove();
    const label = pageEl && numLabel(doc.num, cur, pages.length);
    if (!label) return;
    const [wPt, hPt] = ptSize(page());
    const pl = numPlace(doc.num, wPt, hPt);
    const k = pageEl.clientWidth / wPt;
    const n = el(`<div class="pnum"></div>`);
    n.textContent = label;
    n.style.cssText = `left:${pl.x * 100}%;top:${pl.base * 100}%;font-size:${NUM_SIZE * k}px;transform:translate(${-pl.anchor * 100}%,-80%)`;
    pageEl.append(n);
  };

  const drawStrip = () => {
    s.querySelector('.pg').textContent = `Бет ${cur + 1} / ${pages.length}`;
    s.querySelector('[data-t="x:crop"]').disabled = page()?.kind === 'pdf';
    strip.replaceChildren();
    pages.forEach((p, i) => {
      const t = el(`<button class="th ${i === cur ? 'on' : ''}" ${p.thumb ? `style="background-image:url(${p.thumb})"` : ''}><span>${i + 1}</span></button>`);
      t.onclick = () => { if (i !== cur) { deselect(); cur = i; scr.cur = i; drawPage(); drawStrip(); } };
      strip.append(t);
    });
    const add = el(`<button class="add" aria-label="Бет қосу">${icon('plus')}</button>`);
    add.onclick = () => {
      if (pages.length >= MAX_PAGES) { toast(`Бір құжатқа ${MAX_PAGES} беттен артық болмайды`); return; }
      show((x) => Capture(x, newSession(doc.id)));
    };
    strip.append(add);
    strip.children[cur]?.scrollIntoView({ inline: 'center', block: 'nearest' });
    fillThumbs();
  };
  // PDF беттерінің кішкентай суреттері — фонда, бір-бірлеп
  let thumbJob = false;
  async function fillThumbs() {
    if (thumbJob) return;
    thumbJob = true;
    for (const [i, p] of pages.entries()) {
      if (p.thumb || p.kind !== 'pdf' || !s.isConnected) continue;
      try {
        const pdf = await openPdf(p.src);
        const c = await renderPdfPage(pdf, p.index, (p.baseRot + p.rotation) % 360, 200);
        p.thumb = c.toDataURL('image/jpeg', 0.7);
        Store.putPage(p);
        const th = strip.children[i];
        if (th) th.style.backgroundImage = `url(${p.thumb})`;
      } catch { /* келесісі */ }
    }
    thumbJob = false;
  }

  const setMode = (m) => {
    mode = m;
    s.querySelectorAll('.dock button').forEach((b) => b.classList.toggle('on', b.dataset.t === m || (m === 'date' && b.dataset.t === 'text')));
    pageEl?.classList.toggle('placing', TAP_MODES.includes(m));
    pageEl?.classList.toggle('drawing', DRAW_MODES.includes(m));
    drawExtra();
  };

  const TIPS = {
    text: 'Мәтін жазатын жерді басыңыз — сол жерден бірден жазасыз',
    date: 'Күнді қоятын жерді басыңыз',
    edit: 'Өзгертетін мәтінді басыңыз — сол жерде түзетесіз (кесте ұяшығы да)',
    cut: 'Жойылатын жолдарды саусақпен қоршаңыз — астындағысы жоғары көтеріледі',
    addrow: 'Кестенің бір жолын саусақпен қоршаңыз — астына дәл сондай бос жол қосылады',
    mark: 'Белгілейтін мәтінді саусақпен қоршаңыз',
    copy: 'Көшіретін жерді (мысалы, санды) саусақпен қоршаңыз — көшірмесі пайда болады, оны керек жерге сүйреп апарыңыз',
  };
  function drawExtra() {
    extra.replaceChildren();
    if (mode && TIPS[mode] && !selected) {
      extra.append(el(`<div class="tip">${TIPS[mode]}</div>`));
      if (mode === 'mark') extra.append(markBar(markPref, () => drawExtra()));
      return;
    }
    if (!selected) return;
    const it = selected.item;
    const bar = el('<div class="style"></div>');
    if (it.type === 'text') {
      const cols = TEXT_COLORS.includes(it.color) ? TEXT_COLORS : [it.color, ...TEXT_COLORS];
      cols.forEach((c) => {
        const b = el(`<button class="c ${it.color === c ? 'on' : ''}" style="background:${c}" aria-label="Түс"></button>`);
        b.onclick = () => { checkpoint(); it.color = c; applyItem(selected.node, it); saveSoon(); drawExtra(); };
        bar.append(b);
      });
      const bold = el(`<button class="s ${it.bold ? 'on' : ''}">Ж</button>`);
      bold.title = 'Жуан';
      bold.onclick = () => { checkpoint(); it.bold = !it.bold; applyItem(selected.node, it); saveSoon(); drawExtra(); };
      const minus = el('<button class="s">A−</button>'), plus = el('<button class="s">A+</button>');
      minus.onclick = () => { checkpoint(); it.size = Math.max(0.005, it.size / 1.1); applyItem(selected.node, it); saveSoon(); };
      plus.onclick = () => { checkpoint(); it.size = Math.min(0.2, it.size * 1.1); applyItem(selected.node, it); saveSoon(); };
      const fam = el(`<button class="s" style="font-family:${it.font === 'serif' ? FONT : SERIF}">${it.font === 'serif' ? 'Aa' : 'Аа'}</button>`);
      fam.title = 'Қаріп: Times / қарапайым';
      fam.onclick = () => { checkpoint(); it.font = it.font === 'serif' ? 'sans' : 'serif'; applyItem(selected.node, it); saveSoon(); drawExtra(); };
      const bgB = el(`<button class="s ${it.bg ? 'on' : ''}">Ақ фон</button>`);
      bgB.title = 'Астына ақ фон — астындағы ескі жазу көрінбейді';
      bgB.onclick = () => { checkpoint(); it.bg = it.bg ? undefined : '#ffffff'; textBgPref = !!it.bg; applyItem(selected.node, it); saveSoon(); drawExtra(); };
      bar.append(bold, fam, minus, plus, bgB);
    } else if (it.type === 'mark') {
      bar.append(...markBar(it, () => { applyItem(selected.node, it); saveSoon(); drawExtra(); }).childNodes);
    } else {
      const minus = el('<button class="s">Кішірейту</button>'), plus = el('<button class="s">Үлкейту</button>');
      minus.onclick = () => { checkpoint(); it.w = Math.max(0.06, it.w / 1.15); applyItem(selected.node, it); saveSoon(); };
      plus.onclick = () => { checkpoint(); it.w = Math.min(1, it.w * 1.15); applyItem(selected.node, it); saveSoon(); };
      bar.append(minus, plus);
    }
    const del = el(`<button class="s" style="margin-left:auto;color:var(--danger)" aria-label="Жою">${icon('trash')}</button>`);
    if (it.cover) {
      del.title = 'Түзетуді алып тастау (бастапқы мәтін қайтады)';
      const er = el(`<button class="s">Жазуды өшіру</button>`);
      er.onclick = () => {
        checkpoint();
        it.erase = true; it.text = '';
        const tn = selected.node.firstChild;
        if (tn?.nodeType === 3) tn.nodeValue = '';
        deselect();
      };
      bar.append(er);
    }
    del.onclick = () => { checkpoint(); removeItem(it); };
    const ok = el('<button class="s on">Дайын</button>');
    ok.onclick = () => deselect();
    bar.append(del, ok);
    extra.append(bar);
  }

  /** Белгілеудің түсі мен түрі (жаңа белгілерге де, таңдалғанына да). */
  function markBar(t, after) {
    const bar = el('<div class="style"></div>');
    MARK_COLORS.forEach((c) => {
      const b = el(`<button class="c ${t.color === c ? 'on' : ''}" style="background:${c}" aria-label="Түс"></button>`);
      b.onclick = () => { if (t !== markPref) checkpoint(); t.color = c; markPref.color = c; after(); };
      bar.append(b);
    });
    for (const [k, label] of MARK_STYLES) {
      const b = el(`<button class="s ${t.style === k ? 'on' : ''}">${label}</button>`);
      b.onclick = () => { if (t !== markPref) checkpoint(); t.style = k; markPref.style = k; after(); };
      bar.append(b);
    }
    return bar;
  }

  // элементтің DOM-дағы түрі (бет енінің үлесімен — кез келген экранда бірдей)
  function applyItem(node, it) {
    const W = pageEl.clientWidth, H = pageEl.clientHeight;
    node.style.left = it.x * W + 'px';
    node.style.top = it.y * H + 'px';
    if (node._cov) Object.assign(node._cov.style, { left: it.cover.x * W + 'px', top: it.cover.y * H + 'px', width: it.cover.w * W + 'px', height: it.cover.h * H + 'px', background: it.cover.bg });
    if (it.type === 'mark') {
      node.style.width = it.w * W + 'px';
      node.style.height = it.h * H + 'px';
      node.style.setProperty('--mc', it.color);
      node.className = node.className.replace(/\b(hl|ul|st)\b/g, '').trim() + ' ' + it.style;
    } else if (it.type === 'text') {
      node.style.fontSize = it.size * W + 'px';
      node.style.fontFamily = fontOf(it);
      node.style.color = it.color;
      node.style.fontWeight = it.bold ? '700' : '400';
      // ақ фон: әр жолдың әріп биіктігіне ғана (көрші жолдарды жаппасын) — сақтағанда да дәл осылай салынады
      node.style.background = it.bg ? `repeating-linear-gradient(transparent 0 ${BG_TOP}em, ${it.bg} ${BG_TOP}em ${BG_BOT}em, transparent ${BG_BOT}em 1.25em)` : '';
    } else {
      node.style.width = it.w * W + 'px';
    }
  }

  async function signUrl(id) {
    if (signCache.has(id)) return signCache.get(id);
    const all = await Store.listSigns();
    const sg = all.find((x) => x.id === id);
    const u = sg ? URL.createObjectURL(sg.png) : '';
    signCache.set(id, u);
    return u;
  }

  function select(it, node, edit = false, selectAll = false) {
    if (selected?.node !== node) deselect();
    selected = { item: it, node };
    node.classList.add('sel');
    if (it.type === 'text' && !(node.firstChild && node.firstChild.nodeType === 3)) node.prepend(document.createTextNode(''));
    if (it.type !== 'mark' && !node.querySelector('.rz')) {
      const rz = el('<div class="rz" contenteditable="false"></div>');
      node.append(rz);
      rz.onpointerdown = (e) => {
        e.stopPropagation();
        rz.setPointerCapture(e.pointerId);
        const r = pageEl.getBoundingClientRect();
        checkpoint();
        const startX = e.clientX, start = it.type === 'text' ? it.size : it.w;
        const w0 = node.getBoundingClientRect().width;
        rz.onpointermove = (ev) => {
          const f = Math.max(0.2, (w0 + ev.clientX - startX) / w0);
          if (it.type === 'text') it.size = Math.max(0.01, Math.min(0.2, start * f)); else it.w = Math.max(0.06, Math.min(1, start * f));
          applyItem(node, it);
        };
        rz.onpointerup = () => { rz.onpointermove = null; saveSoon(); };
        void r;
      };
    }
    if (edit && it.type === 'text') {
      try { node.contentEditable = 'plaintext-only'; } catch { /* қолдамайды */ }
      if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
      node.classList.add('editing');
      node.focus();
      const range = document.createRange();
      const tn = node.firstChild;
      if (selectAll) range.selectNodeContents(tn);
      else { range.setStart(tn, tn.nodeValue.length); range.collapse(true); }
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    }
    drawExtra();
  }

  function deselect() {
    if (!selected) return;
    const { item, node } = selected;
    selected = null;
    node.classList.remove('sel', 'editing');
    node.contentEditable = 'false';
    node.querySelector('.rz')?.remove();
    if (item.type === 'text') {
      item.text = textOf(node);
      // түзетілген мәтінді толық өшірсе — сол жер бос қалады (фонмен жабылған)
      // ештеңе жазылмаса — бұрынғы жазу қайтады («Жазуды өшіру» басылса ғана бос қалады)
      if (!item.text.trim() && !item.erase) { removeItem(item); return; }
      // танылған мәтін өзгертілмесе — түпнұсқа (скан) өз күйінде қалады
      if (item.ocr !== undefined && !item.erase && item.text.trim() === item.ocr) { removeItem(item); return; }
    }
    saveSoon();
    drawExtra();
  }

  const textOf = (node) => {
    // contenteditable ішіндегі жол бөлулерін сақтау
    let t = '';
    node.childNodes.forEach((c) => {
      if (c.nodeType === 3) t += c.nodeValue;
      else if (c.nodeName === 'BR') t += '\n';
      else if (c.classList?.contains('rz')) return;
      else t += (t && !t.endsWith('\n') ? '\n' : '') + c.textContent;
    });
    return t.replace(/ /g, ' ');
  };

  function removeItem(it) {
    const p = page();
    p.items = p.items.filter((x) => x !== it);
    if (selected?.item === it) selected = null;
    drawPage();
    saveSoon();
  }

  async function addNode(it) {
    let node;
    if (it.type === 'text') {
      node = el('<div class="it txt"></div>');
      node.textContent = it.text;
      node.oninput = () => { it.text = textOf(node); saveSoon(); };
      if (it.cover) {
        node._cov = el('<div class="cov"></div>');
        pageEl.insertBefore(node._cov, pageEl.children[1] || null);
      }
    } else if (it.type === 'mark') {
      node = el(`<div class="it mark ${it.style}"></div>`);
    } else if (it.type === 'clip') {
      node = el('<div class="it sign clip"><img alt=""></div>');
      node.firstChild.src = it.src;
    } else {
      node = el('<div class="it sign"><img alt=""></div>');
      node.firstChild.src = await signUrl(it.sign);
    }
    pageEl.append(node);
    applyItem(node, it);
    // басу: таңдау; жылжыту; таңдалған мәтінді қайта басу — түзету
    node.onpointerdown = (e) => {
      if (node.classList.contains('editing')) return;
      e.stopPropagation();
      const wasSel = selected?.node === node;
      const r = pageEl.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY, x0 = it.x, y0 = it.y;
      let moved = false;
      node.setPointerCapture(e.pointerId);
      node.onpointermove = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        if (!moved) checkpoint();
        moved = true;
        it.x = Math.max(-0.05, Math.min(0.98, x0 + dx / r.width));
        it.y = Math.max(-0.02, Math.min(0.98, y0 + dy / r.height));
        applyItem(node, it);
      };
      node.onpointerup = () => {
        node.onpointermove = null;
        if (moved) { if (!wasSel) select(it, node); saveSoon(); return; }
        if (wasSel && it.type === 'text') checkpoint();
        select(it, node, wasSel);
      };
    };
    return node;
  }

  async function drawPage() {
    stage.replaceChildren();
    selected = null;
    const p = page();
    if (!p) { stage.append(el('<div class="empty">Бет жоқ</div>')); return; }
    p.items = p.items.filter((it) => it.type !== 'text' || it.text.trim() || it.erase);   // бос мәтіндерді тастаймыз
    if (!(p.proc && p.procKey === procKey(p))) {
      const b = busy('Бет ашылуда…');
      try { await enqueue(() => processPage(p)); } catch (e) { b.done(); stage.append(el(`<div class="empty">Бет ашылмады: ${esc(e?.message || e)}</div>`)); return; }
      b.done(); Store.putPage(p); drawStrip();
    }
    if (pageUrl) URL.revokeObjectURL(pageUrl);
    pageUrl = URL.createObjectURL(p.proc);
    pageEl = el(`<div class="page"><img alt=""></div>`);
    const pimg = pageEl.firstChild;
    // iPhone Safari: базада қайта сақталған беттің ескі Blob-ы оқылмай қалуы мүмкін — жаңасын аламыз
    pimg.onerror = async () => {
      pimg.onerror = null;
      try { await refreshProc(p); } catch { return; }
      if (pageEl?.firstChild !== pimg) return;
      if (pageUrl) URL.revokeObjectURL(pageUrl);
      pageUrl = URL.createObjectURL(p.proc);
      pimg.src = pageUrl;
    };
    pimg.src = pageUrl;
    stage.append(pageEl);
    const fit = () => {
      const r = stage.getBoundingClientRect();
      const k = Math.min((r.width - 24) / p.procW, (r.height - 28) / p.procH) * zoom;
      pageEl.style.width = p.procW * k + 'px';
      pageEl.style.height = p.procH * k + 'px';
      pageEl.querySelectorAll('.it').forEach((n, i) => applyItem(n, p.items[i]));
      drawNum();
    };
    fit();
    scr.fit = fit;
    for (const it of p.items) await addNode(it);
    pageEl.classList.toggle('placing', TAP_MODES.includes(mode));
    pageEl.classList.toggle('drawing', DRAW_MODES.includes(mode));
    pageEl.onpointerdown = (e) => {
      if (pinching) return;
      if (selected && selected.node.contains(e.target)) return;   // түзетіліп жатқан мәтіннің ішін басу
      if (DRAW_MODES.includes(mode)) { if (selected) deselect(); dragRect(e); return; }
      // басу — саусақ көтерілгенде ғана (жылжытса немесе екі саусақпен үлкейтсе — басу емес)
      const sx = e.clientX, sy = e.clientY;
      const done = () => { pageEl.removeEventListener('pointerup', up); pageEl.removeEventListener('pointercancel', done); };
      const up = (ev) => {
        done();
        if (pinching || Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) return;
        tapAt(ev);
      };
      pageEl.addEventListener('pointerup', up);
      pageEl.addEventListener('pointercancel', done);
    };
    const tapAt = async (e) => {
      if (selected) { deselect(); if (!mode) return; }
      if (mode === 'edit') { editAt(e); return; }
      if (mode !== 'text' && mode !== 'date') return;
      checkpoint();
      const r = pageEl.getBoundingClientRect();
      const size = Math.max(0.012, 0.04 / zoom);
      const it = {
        type: 'text', text: mode === 'date' ? new Date().toLocaleDateString('kk-KZ', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '',
        x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height - size * r.width * 0.62 / r.height,
        size, color: TEXT_COLORS[0], bold: false, ...(textBgPref ? { bg: '#ffffff' } : {}),
      };
      const wasDate = mode === 'date';
      p.items.push(it);
      const node = await addNode(it);
      setMode(null);
      select(it, node, !wasDate);
      saveSoon();
    };
  }
  scr.onresize = () => scr.fit?.();
  addEventListener('resize', scr.onresize);

  // ---- бетті үлкейту: екі саусақпен немесе +/− батырмаларымен ----
  const zoomBox = el(`<div class="zoom"><button data-z="-" aria-label="Кішірейту">−</button><button data-z="+" aria-label="Үлкейту">+</button></div>`);
  s.append(zoomBox);
  function setZoom(z, cx, cy) {
    const old = zoom;
    zoom = Math.max(1, Math.min(6, z));
    if (Math.abs(zoom - old) < 0.001 || !pageEl) return;
    const r = stage.getBoundingClientRect();
    const fx = cx ?? r.width / 2, fy = cy ?? r.height / 2;
    const pr = pageEl.getBoundingClientRect();
    // үлкейту нүктесінің беттегі орны (үлес) өзгермейді
    const ux = (r.left + fx - pr.left) / pr.width, uy = (r.top + fy - pr.top) / pr.height;
    scr.fit?.();
    const nr = pageEl.getBoundingClientRect();
    stage.scrollLeft += nr.left + ux * nr.width - (r.left + fx);
    stage.scrollTop += nr.top + uy * nr.height - (r.top + fy);
    zoomBox.classList.toggle('on', zoom > 1.01);
  }
  zoomBox.querySelectorAll('button').forEach((b) => { b.onclick = () => setZoom(b.dataset.z === '+' ? zoom * 1.5 : zoom / 1.5); });
  let pinch0 = null;
  const tdist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinching = true;
      const r = stage.getBoundingClientRect();
      pinch0 = { d: tdist(e.touches), z: zoom, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top };
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!pinch0 || e.touches.length !== 2) return;
    e.preventDefault();
    setZoom(pinch0.z * tdist(e.touches) / pinch0.d, pinch0.cx, pinch0.cy);
  }, { passive: false });
  stage.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinch0 = null;
    if (!e.touches.length) setTimeout(() => { pinching = false; }, 50);
  });

  // ---- саусақпен тіктөртбұрыш сызу (жолды жою, белгілеу) ----
  function dragRect(e) {
    const r = pageEl.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    let ex = sx, ey = sy;
    const box = el(`<div class="selbox ${mode}"></div>`);
    pageEl.append(box);
    pageEl.setPointerCapture(e.pointerId);
    const upd = () => Object.assign(box.style, { left: Math.min(sx, ex) + 'px', top: Math.min(sy, ey) + 'px', width: Math.abs(ex - sx) + 'px', height: Math.abs(ey - sy) + 'px' });
    upd();
    pageEl.onpointermove = (ev) => {
      ex = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      ey = Math.max(0, Math.min(r.height, ev.clientY - r.top));
      upd();
    };
    pageEl.onpointerup = pageEl.onpointercancel = async () => {
      pageEl.onpointermove = pageEl.onpointerup = pageEl.onpointercancel = null;
      const rect = { x0: Math.min(sx, ex) / r.width, y0: Math.min(sy, ey) / r.height, x1: Math.max(sx, ex) / r.width, y1: Math.max(sy, ey) / r.height };
      if ((rect.x1 - rect.x0) * r.width < 10 || (rect.y1 - rect.y0) * r.height < 4) {
        box.remove();
        toast(mode === 'cut' ? 'Жойылатын жолдарды саусақпен сүйреп қоршаңыз' : mode === 'copy' ? 'Көшіретін жерді саусақпен сүйреп қоршаңыз' : mode === 'addrow' ? 'Кестенің жолын саусақпен сүйреп қоршаңыз' : 'Мәтінді саусақпен сүйреп қоршаңыз');
        return;
      }
      try { if (mode === 'cut') await doCut(rect, box); else if (mode === 'addrow') await doAddRow(rect, box); else if (mode === 'copy') await doCopy(rect, box); else await doMark(rect, box); }
      catch (err) { box.remove(); toast('Болмады: ' + (err?.message || err), 3500); }
    };
  }

  // элементтің «тірек» нүктесі — жол жойылғанда бірге жылжиды
  const anchor = (it) => it.type === 'mark' ? [it.x + it.w / 2, it.y + it.h / 2] : [it.x + 0.005, it.y + 0.005];

  /** Аймақты көшіру: беттің сол бөлігінің суреті (фонымен бірге) жылжитын элемент болады. */
  async function doCopy(rect, box) {
    const p = page();
    const img = await raster(p);
    const W = img.width, H = img.height;
    const x0 = Math.round(rect.x0 * W), y0 = Math.round(rect.y0 * H);
    const w = Math.max(1, Math.round((rect.x1 - rect.x0) * W)), h = Math.max(1, Math.round((rect.y1 - rect.y0) * H));
    const c = canvas(w, h);
    c.getContext('2d').putImageData(img, -x0, -y0, x0, y0, w, h);
    box.remove();
    checkpoint();
    const rh = h / H;
    // көшірме бастапқының сәл астында пайда болады — сосын керек жерге сүйреледі
    const it = { type: 'clip', src: c.toDataURL('image/png'), x: rect.x0 + 0.01, y: Math.min(0.97 - rh, rect.y1 + rh * 0.4), w: w / W };
    p.items.push(it);
    const node = await addNode(it);
    setMode(null);
    select(it, node);
    saveSoon();
    toast('Көшірмені керек жерге сүйреп апарыңыз; дәл келтіру — ↑ ↓ ← →');
  }

  async function doCut(rect, box) {
    const p = page();
    if ((p.cuts?.length || 0) >= 15) { box.remove(); toast('Бір бетте жою тым көп — алдымен PDF етіп сақтап, қайта ашыңыз', 3500); return; }
    const img = await raster(p);
    const W = img.width, H = img.height;
    const plan = planCut(img, { x0: rect.x0 * W, y0: rect.y0 * H, x1: rect.x1 * W, y1: rect.y1 * H }, W / ptSize(p)[0]);
    if (!plan) { box.remove(); return; }
    Object.assign(box.style, { left: plan.x0 / W * 100 + '%', top: plan.y0 / H * 100 + '%', width: (plan.x1 - plan.x0) / W * 100 + '%', height: (plan.y1 - plan.y0) / H * 100 + '%' });
    box.classList.add('snap');
    await sleep(350);
    checkpoint();
    const cut = { x0: plan.x0 / W, x1: plan.x1 / W, y0: plan.y0 / H, y1: plan.y1 / H, bb: plan.bb / H };
    p.items = p.items.filter((it) => {
      const [ax, ay] = anchor(it);
      const m = mapThroughCut(cut, ax, ay);
      if (!m) return false;
      const dy = m[1] - ay;
      it.y += dy;
      if (it.cover) it.cover.y += dy;
      return true;
    });
    p.cuts = [...(p.cuts || []), cut];
    const b = busy('Жолдар жойылуда…');
    try { await enqueue(() => processPage(p)); } finally { b.done(); }
    await Store.putPage(p);
    await drawPage();
    drawStrip();
  }

  async function doAddRow(rect, box) {
    const p = page();
    if ((p.cuts?.length || 0) >= 15) { box.remove(); toast('Бір бетте өзгеріс тым көп — алдымен PDF етіп сақтап, қайта ашыңыз', 3500); return; }
    const img = await raster(p);
    const W = img.width, H = img.height, k = W / ptSize(p)[0];
    const plan = planAddRow(img, { x0: rect.x0 * W, y0: rect.y0 * H, x1: rect.x1 * W, y1: rect.y1 * H }, k);
    if (!plan) { box.remove(); return; }
    Object.assign(box.style, { left: plan.x0 / W * 100 + '%', top: plan.y0 / H * 100 + '%', width: (plan.x1 - plan.x0) / W * 100 + '%', height: (plan.y1 - plan.y0) / H * 100 + '%' });
    box.classList.add('snap');
    await sleep(350);
    if (plan.full) { box.remove(); toast('Бетте орын жетпейді — кестенің астында жаңа жол сиятын бос орын жоқ', 4000); return; }
    checkpoint();
    const cut = { add: true, x0: plan.x0 / W, x1: plan.x1 / W, y0: plan.y0 / H, y1: plan.y1 / H, bb: plan.bb / H,
      pad: 1.3 * k / H, cells: plan.cells.map(([a, b, bg]) => [a / W, b / W, bg]) };
    for (const it of p.items) {
      const [ax, ay] = anchor(it);
      const dy = mapThroughCut(cut, ax, ay)[1] - ay;
      it.y += dy;
      if (it.cover) it.cover.y += dy;
    }
    p.cuts = [...(p.cuts || []), cut];
    const b = busy('Жол қосылуда…');
    try { await enqueue(() => processPage(p)); } finally { b.done(); }
    await Store.putPage(p);
    await drawPage();
    drawStrip();
    toast('Бос жол қосылды — «Мәтін» арқылы толтырыңыз', 3000);
  }

  async function doMark(rect, box) {
    const p = page();
    const img = await raster(p);
    const W = img.width, H = img.height;
    let lines = textLinesIn(await textRuns(p), { x0: rect.x0 * W, y0: rect.y0 * H, x1: rect.x1 * W, y1: rect.y1 * H })
      .map((l) => ({ x: l.x0 / W, y: l.y0 / H, w: (l.x1 - l.x0) / W, h: (l.y1 - l.y0) / H }));
    if (!lines.length) lines = [{ x: rect.x0, y: rect.y0, w: rect.x1 - rect.x0, h: rect.y1 - rect.y0 }];
    box.remove();
    checkpoint();
    for (const l of lines) {
      const it = { type: 'mark', ...l, color: markPref.color, style: markPref.style };
      p.items.push(it);
      await addNode(it);
    }
    saveSoon();
  }

  // ---- скан (сурет) бетіндегі жазуды түзету: жазуды фонмен жауып, үстінен жаңасын жазу ----
  async function editInk(p, img, tx, ty) {
    const W = img.width, H = img.height;
    const k = W / ptSize(p)[0];
    const f = inkRunAt(img, tx, ty, k);
    if (!f) { toast('Бұл жерде жазу табылмады — жазудың дәл үстін басыңыз'); return; }
    const an = analyzeText(img, { x0: f.box.x0 - 2 * k, y0: f.box.y0 - 2 * k, x1: f.box.x1 + 2 * k, y1: f.box.y1 + 2 * k });
    const b = f.box, m = Math.max(1, 0.4 * k);
    const fh = Math.max(f.bandH * 1.1, (f.box.y1 - f.box.y0) * 1.02);
    const g = canvas(1, 1).getContext('2d');
    g.font = `400 ${fh}px ${SERIF}`;
    const mm = g.measureText('Ҷg');
    const asc = mm.fontBoundingBoxAscent ?? fh * 0.8, desc = mm.fontBoundingBoxDescent ?? fh * 0.2;
    const base = b.y1 - fh * 0.2;
    // жазуды тану (алғаш рет кітапхана жүктеледі)
    let text = '';
    const bz = busy(ocrReady() ? 'Мәтін танылуда…' : 'Мәтін тану құралы жүктелуде (бір рет)…');
    try {
      const pad = Math.round(fh * 0.35);
      const cx0 = Math.max(0, b.x0 - pad), cy0 = Math.max(0, b.y0 - pad);
      const cw = Math.min(W, b.x1 + pad) - cx0, chh = Math.min(H, b.y1 + pad) - cy0;
      const sc = Math.max(1, Math.min(4, 48 / Math.max(1, b.y1 - b.y0)));
      const src = canvas(cw, chh);
      src.getContext('2d').putImageData(img, -cx0, -cy0, cx0, cy0, cw, chh);
      const big = canvas(Math.round(cw * sc), Math.round(chh * sc));
      const bg2 = big.getContext('2d');
      bg2.imageSmoothingQuality = 'high';
      bg2.drawImage(src, 0, 0, big.width, big.height);
      const r = await ocrLine(big);
      if (r.text && r.conf >= 30) text = r.text;
    } catch (err) {
      toast('Мәтінді тану мүмкін болмады: ' + (err?.message || err), 3500);
    } finally { bz.done(); }
    checkpoint();
    const it = {
      type: 'text', text, ocr: text, font: 'serif', x: b.x0 / W, y: (base - ((fh * 1.25 - asc - desc) / 2 + asc)) / H, size: fh / W, color: an.ink, bold: an.stroke > 0.12 * fh + 1.8,
      cover: { x: (b.x0 - m) / W, y: (b.y0 - m) / H, w: (b.x1 - b.x0 + 2 * m) / W, h: (b.y1 - b.y0 + 2 * m) / H, bg: an.bg },
    };
    p.items.push(it);
    const node = await addNode(it);
    select(it, node, true);
    saveSoon();
    toast(text ? 'Мәтін танылды — қажет жерін өзгертіңіз. Қате танылса, түзетіңіз.' : 'Мәтін танылмады — жолдың орнына жаңасын жазыңыз. Жазбасаңыз, бұрынғысы қалады.', 3500);
  }

  // ---- бар мәтінді сол жерде түзету ----
  async function editAt(e) {
    const p = page();
    const r = pageEl.getBoundingClientRect();
    const img = await raster(p);
    const W = img.width, H = img.height;
    const tx = (e.clientX - r.left) / r.width * W, ty = (e.clientY - r.top) / r.height * H;
    const run = textRunAt(await textRuns(p), tx, ty);
    if (!run) { await editInk(p, img, tx, ty); return; }
    const pad = run.fh * 0.15;
    const an = analyzeText(img, { x0: run.box.x0 - pad, y0: run.box.y0 - pad, x1: run.box.x1 + pad, y1: run.box.y1 + pad });
    const m = Math.max(1.5, run.fh * 0.06), cb = an.box;
    // жуан ба: қаріп атауынан, болмаса әріп сызығының қалыңдығынан
    run.bold = run.bold || an.stroke > 0.105 * run.fh + 1.3;
    const g = canvas(1, 1).getContext('2d');
    g.font = `${run.bold ? 700 : 400} ${run.fh}px ${run.serif ? SERIF : FONT}`;
    const mm = g.measureText('Ҷg');
    const asc = mm.fontBoundingBoxAscent ?? run.fh * 0.8, desc = mm.fontBoundingBoxDescent ?? run.fh * 0.2;
    const top = run.base - ((run.fh * 1.25 - asc - desc) / 2 + asc);
    checkpoint();
    const it = {
      type: 'text', text: run.text, font: run.serif ? 'serif' : 'sans', x: run.box.x0 / W, y: top / H, size: run.fh / W, color: an.ink, bold: !!run.bold,
      cover: { x: (cb.x0 - m) / W, y: (cb.y0 - m) / H, w: (cb.x1 - cb.x0 + 2 * m) / W, h: (cb.y1 - cb.y0 + 2 * m) / H, bg: an.bg },
    };
    p.items.push(it);
    const node = await addNode(it);
    select(it, node, true, true);
    saveSoon();
  }

  s.querySelectorAll('.dock button').forEach((b) => {
    b.onclick = async () => {
      const t = b.dataset.t;
      deselect();
      if (TAP_MODES.includes(t) || DRAW_MODES.includes(t)) { setMode(mode === t ? null : t); return; }
      setMode(null);
      if (t === 'sign') {
        const id = await pickSign();
        if (!id) return;
        const p = page();
        checkpoint();
        const it = { type: 'sign', sign: id, x: 0.55, y: 0.78, w: 0.32 };
        p.items.push(it);
        const node = await addNode(it);
        select(it, node);
        saveSoon();
        toast('Қолды керек жерге сүйреп апарыңыз');
      }
      if (t === 'scan') { show((x) => Capture(x, newSession(doc.id))); return; }
      if (t === 'pres') { await flush(); show(Slides); return; }
      if (t === 'save') { exportDoc(doc.id); return; }
      if (t === 'protect') { await flush(); protectDoc(doc.id); return; }
      if (t === 'more') await sheet(`${cur + 1}-бет`, moreItems().filter((m) => !m.hide));
      if (t.startsWith('x:')) moreItems().find((m) => m.key === t.slice(2))?.run();
    };
  });

  /** «Тағы» әрекеттері (телефонда — тізім, кең экранда — сол жақ панельдегі батырмалар). */
  async function rotatePage(deg) {
    const p = page();
    if ((p.items.length || p.cuts?.length) && !(await confirmBox('Бетті бұру керек пе?', 'Бұл беттегі мәтін, қолдар және жойылған жолдар алынып тасталады (бұрылған бетте орындары сәйкес келмейді).', 'Бұру'))) return;
    for (let i = hist.length - 1; i >= 0; i--) if (hist[i].id === p.id) hist.splice(i, 1);
    unBtn.disabled = !hist.length;
    p.rotation = (p.rotation + deg) % 360; p.items = []; p.cuts = []; await enqueue(() => processPage(p)); await Store.putPage(p); drawPage(); drawStrip();
  }

  function moreItems() {
    const pg0 = page();
    return [
          { key: 'date', label: 'Күнді қою', icon: 'calendar', run: () => setMode('date') },
          { key: 'copyarea', label: 'Аймақты көшіру', icon: 'copyarea', run: () => setMode('copy') },
          { key: 'protect', label: 'Құпиясөзбен қорғау', icon: 'lock', run: async () => { await flush(); protectDoc(doc.id); } },
          ...(pg0.kind === 'pdf' ? [] : [{ key: 'crop', label: 'Жиектерін түзету / сүзгі', icon: 'crop', run: () => {
            const p = page(), q0 = JSON.stringify(p.quad), r0 = p.rotation;
            show((x) => Adjust(x, p, async () => {
              if (p.cuts?.length && (JSON.stringify(p.quad) !== q0 || p.rotation !== r0)) p.cuts = [];   // пішіні өзгерсе, жойылған жолдар қайтады
              await enqueue(() => processPage(p)); await Store.putPage(p);
            }));
          } }]),
          { key: 'num', label: doc.num ? 'Беттерді нөмірлеу (өзгерту)' : 'Беттерді нөмірлеу', icon: 'text', run: async () => {
            const r = await numberDialog(doc.num);
            if (r === undefined) return;
            if (r) doc.num = r; else delete doc.num;
            await Store.putDoc(doc);
            drawNum();
            toast(r ? 'Беттер нөмірленді — сақтағанда PDF-ке жазылады' : 'Нөмірлер алынды');
          } },
          { key: 'rotate', label: 'Бетті бұру (90°)', icon: 'rotate', run: () => rotatePage(90) },
          { key: 'rotl', label: 'Бетті солға бұру', icon: 'rotate', hide: true, run: () => rotatePage(270) },
          { key: 'undo', label: 'Болдырмау', icon: 'undo', hide: true, run: () => unBtn.click() },
          { key: 'up', label: 'Бетті алға жылжыту', icon: 'up', run: async () => { if (cur > 0) { [pages[cur - 1], pages[cur]] = [pages[cur], pages[cur - 1]]; cur--; await persistOrder(); } } },
          { key: 'down', label: 'Бетті артқа жылжыту', icon: 'down', run: async () => { if (cur < pages.length - 1) { [pages[cur + 1], pages[cur]] = [pages[cur], pages[cur + 1]]; cur++; await persistOrder(); } } },
          { key: 'addscan', label: 'Бет қосу (сканерлеу)', icon: 'camera', run: () => show((x) => Capture(x, newSession(doc.id))) },
          { key: 'addpdf', label: 'PDF қосу (соңына біріктіру)', icon: 'merge', run: async () => {
            const files = await pickPdfFiles(true);
            if (!files.length) return;
            const b = busy('PDF қосылуда…');
            try {
              for (const f of files) {
                const add = await importPdf(f, doc.id);
                if (pages.length + add.length > 2000) { toast('Беттер тым көп'); break; }
                for (const p of add) { await Store.putPage(p); pages.push(p); }
              }
              cur = Math.min(cur + 1, pages.length - 1);
            } catch (e) { toast(e?.message || String(e), 4000); }
            b.done();
            await persistOrder();
          } },
          { key: 'del', label: 'Бетті жою', icon: 'trash', red: true, run: async () => {
            if (pages.length === 1) { toast('Соңғы бетті жоюға болмайды — құжатты басты беттен жойыңыз'); return; }
            if (!(await confirmBox(`${cur + 1}-бетті жою керек пе?`, '', 'Жою', true))) return;
            const [gone] = pages.splice(cur, 1);
            await Store.deletePage(gone.id);
            cur = Math.min(cur, pages.length - 1);
            await persistOrder();
          } },
    ];
  }

  async function persistOrder() {
    doc.pages = pages.map((p) => p.id);
    doc.thumb = pages[0]?.thumb || '';
    await Store.putDoc(doc);
    scr.cur = cur;
    drawPage(); drawStrip();
  }

  await drawPage();
  drawStrip();
  if (scr.tool) { const t = scr.tool; scr.tool = null; s.querySelector(`.dock [data-t="${t}"]`)?.click(); }
  scr.leave = () => {
    deselect();
    clearTimeout(saveTimer);
    if (page()) Store.putPage(page());
    removeEventListener('resize', scr.onresize);
    removeEventListener('keydown', onKey);
    if (pageUrl) URL.revokeObjectURL(pageUrl);
  };
}

// ---------- қол ----------

async function pickSign() {
  const list = await Store.listSigns();
  return new Promise((resolve) => {
    const v = el(`<div class="veil"><div class="sheet"><h2>Қол қою</h2>
      ${list.length ? '<p>Сақталған қолды таңдаңыз немесе жаңасын салыңыз.</p>' : '<p>Қолыңызды бір рет саласыз — ол телефонда сақталып, кейін кез келген құжатқа қойылады.</p>'}
      <div class="signs"></div><button class="opt new">${icon('plus')}<span>Жаңа қол салу</span></button></div></div>`);
    const grid = v.querySelector('.signs');
    const urls = [];
    const close = (val) => { urls.forEach(URL.revokeObjectURL); v.remove(); resolve(val); };
    for (const sg of list) {
      const u = URL.createObjectURL(sg.png); urls.push(u);
      const c = el(`<div class="sg"><img src="${u}" alt="қол"><button class="x" aria-label="Жою">×</button></div>`);
      c.onclick = () => close(sg.id);
      c.querySelector('.x').onclick = async (e) => {
        e.stopPropagation();
        if (await confirmBox('Бұл қолды жою керек пе?', 'Құжаттарға бұрын қойылған қолдар өзгермейді, тек тізімнен алынады.', 'Жою', true)) { await Store.deleteSign(sg.id); c.remove(); }
      };
      grid.append(c);
    }
    v.querySelector('.new').onclick = async () => { v.remove(); urls.forEach(URL.revokeObjectURL); resolve(await drawSign()); };
    v.addEventListener('click', (e) => { if (e.target === v) close(null); });
    document.body.append(v);
  });
}

function drawSign() {
  return new Promise((resolve) => {
    const s = el(`<div class="screen pad" style="z-index:60">
      <div class="bar"><button class="ib bk" aria-label="Жабу">${icon('x')}</button><h1>Қолыңызды салыңыз</h1></div>
      <div class="area"><div class="line"></div><div class="lbl">Саусақпен осы сызықтың үстіне қол қойыңыз</div><canvas></canvas></div>
      <div class="tools"><button class="c1" style="color:#1D4ED8">● Көк</button><button class="c2">● Қара</button><button class="clr">Тазалау</button><button class="ok">Сақтау</button></div>
    </div>`);
    document.body.append(s);
    const cv = s.querySelector('canvas'), area = s.querySelector('.area');
    const dpr = devicePixelRatio || 1;
    let color = '#1D4ED8', strokes = 0;
    const size = () => { const r = area.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; };
    size();
    const c = cv.getContext('2d');
    const done = (v) => { s.remove(); resolve(v); };
    s.querySelector('.bk').onclick = () => done(null);
    s.querySelector('.c1').onclick = () => { color = '#1D4ED8'; };
    s.querySelector('.c2').onclick = () => { color = '#111827'; };
    s.querySelector('.clr').onclick = () => { c.clearRect(0, 0, cv.width, cv.height); strokes = 0; };
    let last = null, lastW = 3;
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      const r = cv.getBoundingClientRect();
      last = { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr, t: e.timeStamp };
      strokes++;
      cv.onpointermove = (ev) => {
        const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
        for (const q of evs) {
          const p = { x: (q.clientX - r.left) * dpr, y: (q.clientY - r.top) * dpr, t: q.timeStamp };
          const v = Math.hypot(p.x - last.x, p.y - last.y) / Math.max(1, p.t - last.t);
          const w = Math.max(1.6, Math.min(4.2, 4.2 - v * 0.9)) * dpr;   // жылдам сызық — жіңішке (қаламдай)
          c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
          c.lineWidth = (w + lastW) / 2;
          c.beginPath(); c.moveTo(last.x, last.y); c.lineTo(p.x, p.y); c.stroke();
          last = p; lastW = w;
        }
      };
      cv.onpointerup = () => { cv.onpointermove = null; };
    };
    s.querySelector('.ok').onclick = async () => {
      if (!strokes) { toast('Алдымен қол қойыңыз'); return; }
      // бос жиектерін кесу
      const d = c.getImageData(0, 0, cv.width, cv.height).data;
      let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const pad = 8 * dpr;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width, x1 + pad); y1 = Math.min(cv.height, y1 + pad);
      const out = canvas(x1 - x0, y1 - y0);
      out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      const png = await toBlob(out, 1, 'image/png');
      const sg = { id: uid(), png, w: out.width, h: out.height, created: Date.now() };
      await Store.putSign(sg);
      done(sg.id);
    };
  });
}

// ---------- PDF етіп сақтау ----------

/** Беттің соңғы суреті: өңделген бет + мәтін мен қолдар. */
async function renderFinal(p, signs) {
  if (!(p.proc && p.procKey === procKey(p))) { await processPage(p); await Store.putPage(p); }
  const bmp = await bitmap(p.proc);
  const W = bmp.width, H = bmp.height;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  bmp.close?.();
  for (const it of p.items) if (it.cover && (it.text?.trim() || it.erase)) { g.fillStyle = it.cover.bg; g.fillRect(it.cover.x * W, it.cover.y * H, it.cover.w * W, it.cover.h * H); }
  for (const it of p.items) {
    if (it.type !== 'mark') continue;
    for (const [x, y, w, h, a] of markRects(it)) {
      g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = a; g.fillStyle = it.color;
      g.fillRect(x * W, y * H, w * W, Math.max(h * H, 1.5)); g.restore();
    }
  }
  for (const it of p.items) {
    if (it.type === 'mark') continue;
    if (it.type === 'text') {
      const fs = it.size * W;
      g.font = `${it.bold ? 700 : 400} ${fs}px ${fontOf(it)}`;
      g.fillStyle = it.color;
      g.textBaseline = 'alphabetic';
      const m = g.measureText('Ҷg');
      const asc = m.fontBoundingBoxAscent ?? fs * 0.8, desc = m.fontBoundingBoxDescent ?? fs * 0.2;
      const lh = fs * 1.25;
      if (it.bg) {
        g.fillStyle = it.bg;
        it.text.split('\n').forEach((line, i) => g.fillRect(it.x * W, it.y * H + i * lh + BG_TOP * fs, g.measureText(line).width, (BG_BOT - BG_TOP) * fs));
        g.fillStyle = it.color;
      }
      it.text.split('\n').forEach((line, i) => {
        g.fillText(line, it.x * W, it.y * H + i * lh + (lh - asc - desc) / 2 + asc);
      });
    } else if (it.type === 'clip') {
      const sb = await bitmap(await (await fetch(it.src)).blob());
      const w = it.w * W, h = w * sb.height / sb.width;
      g.drawImage(sb, it.x * W, it.y * H, w, h);
      sb.close?.();
    } else {
      const sg = signs.find((x) => x.id === it.sign);
      if (!sg) continue;
      const sb = await bitmap(sg.png);
      const w = it.w * W, h = w * sb.height / sb.width;
      g.drawImage(sb, it.x * W, it.y * H, w, h);
      sb.close?.();
    }
  }
  return { blob: await toBlob(c, 0.85), w: W, h: H };
}

/** Белгінің боялатын тіктөртбұрыштары (бет үлесімен) және мөлдірлігі. */
function markRects(it) {
  if (it.style === 'ul') { const t = Math.max(it.h * 0.09, 0.0012); return [[it.x, it.y + it.h - t, it.w, t, 1]]; }
  if (it.style === 'st') { const t = Math.max(it.h * 0.08, 0.0012); return [[it.x, it.y + it.h * 0.55 - t / 2, it.w, t, 1]]; }
  return [[it.x, it.y, it.w, it.h, 0.5]];
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Мәтін элементін мөлдір PNG етіп салу (PDF-ке қою үшін). k — бір пунктке пиксель. */
async function textPng(it, dispW, k = 4) {
  const fs = it.size * dispW * k;
  const c0 = canvas(1, 1).getContext('2d');
  c0.font = `${it.bold ? 700 : 400} ${fs}px ${fontOf(it)}`;
  const lines = it.text.split('\n');
  const m = c0.measureText('Ҷg');
  const asc = m.fontBoundingBoxAscent ?? fs * 0.8, desc = m.fontBoundingBoxDescent ?? fs * 0.2;
  const lh = fs * 1.25;
  const w = Math.max(1, Math.ceil(Math.max(...lines.map((l) => c0.measureText(l).width)) + fs * 0.1));
  const h = Math.max(1, Math.ceil(lh * lines.length));
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.font = c0.font; g.textBaseline = 'alphabetic';
  if (it.bg) { g.fillStyle = it.bg; lines.forEach((line, i) => g.fillRect(0, i * lh + BG_TOP * fs, g.measureText(line).width, (BG_BOT - BG_TOP) * fs)); }
  g.fillStyle = it.color;
  lines.forEach((line, i) => g.fillText(line, 0, i * lh + (lh - asc - desc) / 2 + asc));
  return { png: new Uint8Array(await (await toBlob(c, 1, 'image/png')).arrayBuffer()), w: w / k, h: h / k };
}

/** Құжатты PDF етіп жинайды. PDF беттері түпнұсқа сапасында қалады (мәтіні таңдалады), үстіне қосылғандар қойылады. */
async function buildPdf(doc, progress) {
  const L = await pdflib();
  const { PDFDocument, degrees } = L;
  const out = await PDFDocument.create();
  out.setTitle(doc.name);
  out.setProducer('QalamPRO');
  out.setCreator('QalamPRO');
  const srcs = new Map();
  const signs = await Store.listSigns();
  const signImg = new Map();
  const N = doc.pages.length;
  const font = doc.num ? await out.embedFont(L.StandardFonts.Helvetica) : null;
  // беттің нөмірі (векторлық мәтін), бет қалай бұрылса да дұрыс тұрады
  const putNum = (pg, i, R, box) => {
    const label = numLabel(doc.num, i, N);
    if (!label) return;
    const w = box.width, h = box.height, dW = R % 180 ? h : w, dH = R % 180 ? w : h;
    const pl = numPlace(doc.num, dW, dH);
    const tw = font.widthOfTextAtSize(label, NUM_SIZE);
    const [x, y] = displayToPdf(R, w, h, pl.x * dW - tw * pl.anchor, pl.base * dH);
    pg.drawText(label, { x: box.x + x, y: box.y + y, size: NUM_SIZE, font, color: L.rgb(0.1, 0.1, 0.1), rotate: degrees(R) });
  };
  for (const [i, id] of doc.pages.entries()) {
    progress(i);
    const p = await Store.getPage(id);
    if (!p) continue;
    if (p.kind !== 'pdf') {
      const f = await enqueue(() => renderFinal(p, signs));
      const img = await out.embedJpg(new Uint8Array(await f.blob.arrayBuffer()));
      const [pw, ph] = pageSizeFor(f.w, f.h);
      const pg = out.addPage([pw, ph]);
      const k = Math.min(pw / f.w, ph / f.h);
      pg.drawImage(img, { x: (pw - f.w * k) / 2, y: (ph - f.h * k) / 2, width: f.w * k, height: f.h * k });
      if (font) putNum(pg, i, 0, { x: 0, y: 0, width: pw, height: ph });
      continue;
    }
    let src = srcs.get(p.src);
    if (!src) {
      const file = await Store.getFile(p.src);
      src = await PDFDocument.load(new Uint8Array(await file.blob.arrayBuffer()), { ignoreEncryption: true });
      srcs.set(p.src, src);
    }
    const R0 = (p.baseRot + p.rotation) % 360;
    let pg, R = R0, box;
    if (p.cuts?.length) {
      // жолдар жойылған бет: түпнұсқаны (векторлық, мәтіні таңдалатын) бөліктеп қайта саламыз
      const sp = src.getPage(p.index);
      const cb = sp.getCropBox();
      const emb = await out.embedPage(sp, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
      const sw = cb.width, sh = cb.height;
      const W2 = R0 % 180 ? sh : sw, H2 = R0 % 180 ? sw : sh;
      pg = out.addPage([W2, H2]);
      const M = { 0: [1, 0, 0, 1, 0, 0], 90: [0, -1, 1, 0, 0, sw], 180: [-1, 0, 0, -1, sw, sh], 270: [0, 1, -1, 0, sh, 0] }[R0];
      const draw = (k) => {
        if (k === 0) {
          pg.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(...M));
          pg.drawPage(emb, { x: 0, y: 0 });
          pg.pushOperators(L.popGraphicsState());
          return;
        }
        const c = p.cuts[k - 1];
        const X0 = c.x0 * W2, X1 = c.x1 * W2, T = H2 - c.y0 * H2, B = H2 - c.y1 * H2, BB = H2 - c.bb * H2, hh = T - B;
        if (c.add) {
          // жол қосу: астындағы блок пен жолдың көшірмесі hh-қа төмен, ұяшықтары фонмен
          pg.pushOperators(L.pushGraphicsState(), L.rectangle(-10, -10, W2 + 20, H2 + 20), L.rectangle(X0, BB - hh, X1 - X0, B - BB + hh), L.clipEvenOdd(), L.endPath());
          draw(k - 1);
          pg.pushOperators(L.popGraphicsState());
          pg.pushOperators(L.pushGraphicsState(), L.rectangle(X0, BB - hh, X1 - X0, T - BB), L.clip(), L.endPath(), L.concatTransformationMatrix(1, 0, 0, 1, 0, -hh));
          draw(k - 1);
          pg.pushOperators(L.popGraphicsState());
          const pad = c.pad * H2;
          for (const [a, b, bg] of c.cells || []) {
            pg.drawRectangle({ x: a * W2, y: B - hh + pad, width: (b - a) * W2, height: hh - 2 * pad, color: L.rgb(...hexRgb(bg)) });
          }
          return;
        }
        pg.pushOperators(L.pushGraphicsState(), L.rectangle(-10, -10, W2 + 20, H2 + 20), L.rectangle(X0, BB, X1 - X0, T - BB), L.clipEvenOdd(), L.endPath());
        draw(k - 1);
        pg.pushOperators(L.popGraphicsState());
        if (T - BB - hh > 0.01) {
          pg.pushOperators(L.pushGraphicsState(), L.rectangle(X0, BB + hh, X1 - X0, T - BB - hh), L.clip(), L.endPath(), L.concatTransformationMatrix(1, 0, 0, 1, 0, hh));
          draw(k - 1);
          pg.pushOperators(L.popGraphicsState());
        }
      };
      draw(p.cuts.length);
      R = 0;
      box = { x: 0, y: 0, width: W2, height: H2 };
    } else {
      [pg] = await out.copyPages(src, [p.index]);
      pg.setRotation(degrees(R));
      out.addPage(pg);
      box = pg.getCropBox();
    }
    if (font) putNum(pg, i, R, box);
    if (!p.items?.length) continue;
    const w = box.width, h = box.height;
    const dW = R % 180 ? h : w, dH = R % 180 ? w : h;
    const rectPdf = (x, y, rw, rh) => {
      const [ax, ay] = displayToPdf(R, w, h, x * dW, y * dH), [bx, by] = displayToPdf(R, w, h, (x + rw) * dW, (y + rh) * dH);
      return { x: box.x + Math.min(ax, bx), y: box.y + Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
    };
    for (const it of p.items) if (it.cover && (it.text?.trim() || it.erase)) pg.drawRectangle({ ...rectPdf(it.cover.x, it.cover.y, it.cover.w, it.cover.h), color: L.rgb(...hexRgb(it.cover.bg)) });
    for (const it of p.items) {
      if (it.type !== 'mark') continue;
      for (const [x, y, rw, rh, a] of markRects(it)) {
        pg.drawRectangle({ ...rectPdf(x, y, rw, rh), color: L.rgb(...hexRgb(it.color)), opacity: a, blendMode: L.BlendMode.Multiply });
      }
    }
    for (const it of p.items) {
      if (it.type === 'mark') continue;
      let img, iw, ih;
      if (it.type === 'text') {
        if (!it.text.trim()) continue;
        const t = await textPng(it, dW);
        img = await out.embedPng(t.png); iw = t.w; ih = t.h;
      } else if (it.type === 'clip') {
        img = await out.embedPng(new Uint8Array(await (await fetch(it.src)).arrayBuffer()));
        iw = it.w * dW; ih = iw * img.height / img.width;
      } else {
        const sg = signs.find((x) => x.id === it.sign);
        if (!sg) continue;
        if (!signImg.has(sg.id)) signImg.set(sg.id, await out.embedPng(new Uint8Array(await sg.png.arrayBuffer())));
        img = signImg.get(sg.id);
        iw = it.w * dW; ih = iw * img.height / img.width;
      }
      const dx = it.x * dW, dy = it.y * dH;
      const [x, y] = displayToPdf(R, w, h, dx, dy + ih);   // суреттің төменгі сол бұрышы
      pg.drawImage(img, { x: box.x + x, y: box.y + y, width: iw, height: ih, rotate: degrees(R) });
    }
  }
  return out.save();
}

async function exportDoc(docId) {
  const doc = await Store.getDoc(docId);
  if (!doc) return;
  const b = busy('PDF дайындалуда…');
  let file;
  try {
    const bytes = await buildPdf(doc, (i) => b.set(`PDF дайындалуда… ${i + 1}/${doc.pages.length}`));
    file = new File([bytes], safeFile(doc.name), { type: 'application/pdf' });
  } catch (e) {
    b.done();
    toast('PDF жасалмады: ' + (e?.message || e), 4000);
    return;
  }
  b.done();
  const mb = (file.size / 1048576).toFixed(1);
  const canShare = navigator.canShare?.({ files: [file] });
  const items = [];
  if (canShare) items.push({ label: 'Телефонға сақтау / жіберу', icon: 'share', run: () => navigator.share({ files: [file], title: doc.name }).catch(() => {}) });
  items.push({ label: canShare ? 'Жүктеулерге сақтау' : 'Телефонға сақтау', icon: 'save', run: () => {
    const u = URL.createObjectURL(file);
    const a = el(`<a href="${u}" download="${esc(file.name)}"></a>`);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } });
  items.push({ label: 'Басып шығару', icon: 'print', run: () => {
    const u = URL.createObjectURL(file);
    const w = window.open(u, '_blank');
    if (!w) toast('Басып шығару үшін «Телефонға сақтау / жіберу» → «Напечатать» таңдаңыз', 4000);
    setTimeout(() => URL.revokeObjectURL(u), 300000);
  } });
  await sheet('PDF дайын', items, `«${file.name}» — ${doc.pages.length} бет, ${mb} МБ. iPhone-да «Сохранить в Файлы», Android-та «Файлдар» немесе керек бағдарламаны таңдаңыз. Басып шығару: ашылған PDF-те «Бөлісу» → «Напечатать».`,
    fmtNote('PDF құжаты', 'pdf'));
}

/** «… болып сақталады» деген түсті жолақ (сақтау терезесінде). */
const fmtNote = (fmt, ext) => `<b>.${esc(ext)}</b><span>${esc(fmt)} (.${esc(ext)}) болып сақталады</span>`;

/** Файлды «Жүктеулерге» сақтау. */
function downloadFile(file) {
  const u = URL.createObjectURL(file);
  const a = el(`<a href="${u}" download="${esc(file.name)}"></a>`);
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ---------- басып шығару ----------

async function printDoc(docId) {
  const doc = await Store.getDoc(docId);
  if (!doc) return;
  await printBytes((b) => buildPdf(doc, (i) => b.set(`Басып шығаруға дайындалуда… ${i + 1}/${doc.pages.length}`)));
}

/** PDF-ті басып шығарады. make — байттарды жасайтын функция (немесе дайын байттар). */
async function printBytes(make) {
  const touch = matchMedia('(pointer: coarse)').matches;
  const safari = /^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(navigator.userAgent);
  // телефонда және Safari-де PDF жаңа бетте ашылады (терезе дереу ашылмаса, браузер оны бөгейді)
  const w = touch || safari ? window.open('', '_blank') : null;
  w?.document.write('<p style="font:16px sans-serif;padding:24px">PDF дайындалуда…</p>');
  let bytes = make;
  if (typeof make === 'function') {
    const b = busy('Басып шығаруға дайындалуда…');
    try { bytes = await make(b); }
    catch (e) { b.done(); w?.close(); toast('PDF жасалмады: ' + (e?.message || e), 4000); return; }
    b.done();
  }
  const u = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  setTimeout(() => URL.revokeObjectURL(u), 600000);
  if (touch || safari) {
    if (w) { w.location.href = u; return; }
    toast('Басып шығару үшін «Сақтау» → «Басып шығару» таңдаңыз', 4000);
    return;
  }
  // компьютерде: жасырын терезеде ашып, бірден басып шығару терезесін шақырамыз
  document.querySelectorAll('iframe.printframe').forEach((f) => f.remove());
  const f = el('<iframe class="printframe" title="print"></iframe>');
  f.onload = () => setTimeout(() => {
    try { f.contentWindow.focus(); f.contentWindow.print(); }
    catch { window.open(u, '_blank'); }
  }, 300);
  f.src = u;
  document.body.append(f);
}

// ---------- презентация ----------

async function Slides(scr) {
  const m = await import('./slides-ui.js');
  return m.SlidesScreen(scr, { el, icon, esc, toast, back, busy, sheet, askName, confirmBox, fileReady, printBytes, Store });
}

// ---------- конвертация ----------

/** Конвертация мәзірі. docId — ашық құжат (болмаса — файл таңдалады). */
async function convertMenu(docId) {
  const kind = await sheet('Конвертация', KINDS.map((K) => ({
    label: K.title, value: K.k, badge: { c: K.c, t: K.badge, i: K.icon },
  })), 'Не істейміз? Ашық құжатты немесе құрылғыдағы басқа файлды айналдыруға болады.');
  if (!kind) return;
  const K = KINDS.find((x) => x.k === kind);
  let name, getBytes;
  if (K.input === 'image') {
    const files = await pickFiles('image/*', true);
    if (!files.length) return;
    const nm = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : defaultName().replace('Скан', 'Суреттер');
    return runConvert(K, nm, () => imagesToPdf(files, nm, (i, n) => K.b?.set(`${K.verb}… ${i + 1}/${n}`)));
  }
  if (K.input === 'office') {
    const [f] = await pickFiles(K.accept, false);
    if (!f) return;
    return runConvert(K, f.name, async (b) => {
      const { officeToPdf } = await import('./office.js');
      return officeToPdf(f, (_, msg) => b.set(`${K.verb}… ${msg}`));
    });
  }
  const doc = docId ? await Store.getDoc(docId) : null;
  let src = 'file';
  if (doc) {
    src = await sheet(K.title, [
      { label: `Ашық құжат: ${doc.name}`, icon: 'file', value: 'doc' },
      { label: 'Басқа файл таңдау…', icon: 'folder', value: 'file' },
    ], 'Қай файлды айналдырамыз?');
    if (!src) return;
  }
  if (src === 'doc') {
    name = doc.name;
    getBytes = (b) => buildPdf(doc, (i) => b.set(`PDF дайындалуда… ${i + 1}/${doc.pages.length}`));
  } else {
    const [f] = await pickPdfFiles(false);
    if (!f) return;
    name = baseName(f.name);
    getBytes = async () => new Uint8Array(await f.arrayBuffer());
  }
  return runConvert(K, name, async (b) => {
    const bytes = await getBytes(b);
    b.set(`${K.verb}…`);
    return convertPdf(K.k, bytes, name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'құжат', (i, n) => b.set(`${K.verb}… ${i + 1}/${n}`));
  });
}

function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const inp = el(`<input type="file" accept="${accept}" ${multiple ? 'multiple' : ''} hidden>`);
    document.body.append(inp);
    inp.onchange = () => { const f = [...inp.files]; inp.remove(); resolve(f); };
    inp.click();
  });
}

async function runConvert(K, name, work) {
  const b = busy(`${K.verb}…`);
  K.b = b;
  let res;
  try { res = await work(b); }
  catch (e) { b.done(); toast('Айналдырылмады: ' + (e?.message || e), 4500); return; }
  finally { K.b = null; }
  b.done();
  const file = new File([res.blob], res.filename, { type: res.blob.type || K.mime });
  const ext = res.filename.split('.').pop();
  await fileReady(file, ext === 'zip' ? `${K.fmt}тер, zip бумасы` : K.fmt, ext, K.ext === 'pdf');
}

/** Дайын файл: сақтау / жіберу (және PDF болса — QalamPRO-да ашу). */
async function fileReady(file, fmt, ext, openable, extra = '') {
  const kb = file.size / 1024;
  const size = kb > 1024 ? (kb / 1024).toFixed(1) + ' МБ' : Math.max(1, Math.round(kb)) + ' КБ';
  const canShare = navigator.canShare?.({ files: [file] });
  const items = [];
  if (openable) items.push({ label: 'QalamPRO-да ашу', icon: 'edit', run: async () => {
    const ids = await openPdfFiles([file]);
    if (ids.length) show((x) => Editor(x, ids[0]));
  } });
  if (canShare) items.push({ label: 'Құрылғыға сақтау / жіберу', icon: 'share', run: () => navigator.share({ files: [file], title: file.name }).catch(() => {}) });
  items.push({ label: canShare ? 'Жүктеулерге сақтау' : 'Сақтау (Жүктеулер)', icon: 'save', run: () => downloadFile(file) });
  await sheet('Дайын', items, `«${file.name}» — ${size}.${extra}`, fmtNote(fmt, ext));
}

// ---------- қорғау ----------

/** Қорғау параметрлері терезесі. Қайтарады: {owner, user, print, copy} немесе null. */
function protectDialog(name) {
  return new Promise((resolve) => {
    const v = el(`<div class="veil center"><div class="sheet protect">
      <h2>Құжатты қорғау</h2>
      <p>«${esc(name)}» құпиясөзбен қорғалған PDF болып сақталады (AES-256). Түпнұсқасы өзгермейді.</p>
      <label class="fl">Иесінің құпиясөзі <small>(өзгертуге рұқсат, кемінде 4 таңба)</small></label>
      <input type="password" class="o1" autocomplete="new-password" placeholder="Құпиясөз">
      <input type="password" class="o2" autocomplete="new-password" placeholder="Құпиясөзді қайталаңыз">
      <label class="ck"><input type="checkbox" class="cu"> Ашу үшін де құпиясөз сұралсын</label>
      <div class="ublk" hidden>
        <input type="password" class="u1" autocomplete="new-password" placeholder="Ашу құпиясөзі">
        <input type="password" class="u2" autocomplete="new-password" placeholder="Ашу құпиясөзін қайталаңыз">
      </div>
      <label class="ck"><input type="checkbox" class="cp" checked> Басып шығаруға рұқсат</label>
      <label class="ck"><input type="checkbox" class="cc"> Мәтінді көшіруге рұқсат</label>
      <div class="err" hidden></div>
      <div class="row2"><button class="no">Болдырмау</button><button class="ok">Қорғау және сақтау</button></div>
    </div></div>`);
    const q = (c) => v.querySelector(c);
    const err = (m) => { const e = q('.err'); e.textContent = m; e.hidden = false; };
    q('.cu').onchange = () => { q('.ublk').hidden = !q('.cu').checked; };
    q('.no').onclick = () => { v.remove(); resolve(null); };
    q('.ok').onclick = () => {
      const o = q('.o1').value, u = q('.u1').value;
      if (o.length < 4) return err('Иесінің құпиясөзі кемінде 4 таңба болсын');
      if (o !== q('.o2').value) return err('Иесінің құпиясөздері сәйкес емес');
      if (q('.cu').checked) {
        if (u.length < 4) return err('Ашу құпиясөзі кемінде 4 таңба болсын');
        if (u !== q('.u2').value) return err('Ашу құпиясөздері сәйкес емес');
        if (u === o) return err('Ашу құпиясөзі иесінің құпиясөзінен өзгеше болсын');
      }
      v.remove();
      resolve({ owner: o, user: q('.cu').checked ? u : '', print: q('.cp').checked, copy: q('.cc').checked });
    };
    document.body.append(v);
    setTimeout(() => q('.o1').focus(), 50);
  });
}

async function protectDoc(docId) {
  const doc = await Store.getDoc(docId);
  if (!doc) return;
  const opts = await protectDialog(doc.name);
  if (!opts) return;
  const b = busy('PDF дайындалуда…');
  let bytes;
  try {
    const plain = await buildPdf(doc, (i) => b.set(`PDF дайындалуда… ${i + 1}/${doc.pages.length}`));
    b.set('Қорғалуда (шифрлау)…');
    bytes = await protectPdf(plain, opts);
  } catch (e) { b.done(); toast('Қорғалмады: ' + (e?.message || e), 4500); return; }
  b.done();
  const name = (doc.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'құжат') + '-қорғалған.pdf';
  const file = new File([bytes], name, { type: 'application/pdf' });
  const rules = [opts.user ? 'ашу үшін құпиясөз сұрайды' : 'құпиясөзсіз ашылады',
    opts.print ? 'басып шығаруға болады' : 'басып шығаруға болмайды', opts.copy ? 'мәтінді көшіруге болады' : 'мәтінді көшіруге болмайды',
    'өзгерту — тек иесінің құпиясөзімен'].join(', ');
  await fileReady(file, 'Қорғалған PDF құжаты', 'pdf', false, ` Қорғалды: ${rules}. Құпиясөзді ұмытпаңыз — оны қалпына келтіру мүмкін емес.`);
}

// ---------- біріктіру ----------

function MergePick(scr) {
  const s = el(`<div class="screen">
    <div class="bar"><button class="ib bk" aria-label="Артқа">${icon('left')}</button><h1>Біріктіру</h1></div>
    <div class="body"><p class="note">Біріктіретін құжаттарды ретімен басыңыз (1, 2, 3 …). Телефондағы PDF-терді де қосуға болады.</p>
      <button class="addpdf">${icon('file')}<span>Телефоннан PDF қосу</span></button><div class="list"></div></div>
    <div class="dock"><button class="go" disabled>${icon('merge')}<span>Біріктіру</span></button></div>
  </div>`);
  app.append(s);
  scr.order ??= [];
  const list = s.querySelector('.list'), go = s.querySelector('.go');
  s.querySelector('.bk').onclick = () => back();
  const draw = async () => {
    const docs = await Store.listDocs();
    scr.order = scr.order.filter((id) => docs.some((d) => d.id === id));
    list.replaceChildren();
    if (!docs.length) list.append(el('<div class="empty">Әзірге құжат жоқ — жоғарыдағы батырмамен PDF қосыңыз.</div>'));
    for (const d of docs) {
      const n = scr.order.indexOf(d.id) + 1;
      const c = el(`<div class="doc ${n ? 'chosen' : ''}">${d.thumb ? `<img src="${d.thumb}" alt="">` : '<div class="ph"></div>'}
        <div class="meta"><b>${esc(d.name)}</b><span>${d.pages.length} бет</span></div><div class="num">${n || ''}</div></div>`);
      c.onclick = () => { if (n) scr.order.splice(n - 1, 1); else scr.order.push(d.id); draw(); };
      list.append(c);
    }
    go.disabled = scr.order.length < 2;
    go.querySelector('span').textContent = scr.order.length >= 2 ? `Біріктіру (${scr.order.length})` : 'Кемінде 2 құжат таңдаңыз';
  };
  draw();
  s.querySelector('.addpdf').onclick = async () => {
    const files = await pickPdfFiles(true);
    if (!files.length) return;
    const ids = await openPdfFiles(files);
    scr.order.push(...ids);
    draw();
  };
  go.onclick = async () => {
    const docs = await Promise.all(scr.order.map((id) => Store.getDoc(id)));
    const name = await askName('Біріккен құжаттың аты', docs.map((d) => d.name).join(' + ').slice(0, 80), 'Біріктіру');
    if (!name) return;
    const b = busy('Біріктірілуде…');
    const doc = { id: uid(), name, created: Date.now(), pages: [], thumb: '' };
    try {
      for (const d of docs) for (const p of await clonePages(d.id, doc.id)) { await Store.putPage(p); doc.pages.push(p.id); }
      doc.thumb = docs[0].thumb;
      await Store.putDoc(doc);
    } catch (e) { b.done(); toast('Біріктірілмеді: ' + (e?.message || e), 4000); return; }
    b.done();
    scr.order = [];
    toast(`Біріктірілді: ${doc.pages.length} бет. Бастапқы құжаттар өзгерген жоқ.`, 3500);
    unwind(1, () => { show((x) => Editor(x, doc.id)); return 'shown'; });
  };
}

// ---------- іске қосу ----------

if ('serviceWorker' in navigator && window.isSecureContext && location.hostname !== 'localhost') {
  const hadSw = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  // жаңа нұсқа орнатылды: басты бетте болса — бірден жаңартамыз, әйтпесе ескертеміз
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSw || swReloaded) return;
    if (document.querySelector('.home')) { swReloaded = true; location.reload(); }
    else toast('QalamPRO жаңарды — жаңа нұсқа үшін бетті жаңартыңыз (F5)', 5000);
  });
}
history.replaceState({ d: 0 }, '');
show(Home, { replace: true });

// тексеруге арналған (браузерде консольден шақыруға болады)
window.__qalam = { buildPdf, openPdfFiles, importPdf, MergePick, ingest, processPage, exportDoc, Store, renderFinal, makePdf, pageSizeFor, show, Review, Editor, Capture, newSession, enqueue };
