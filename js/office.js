// Word (.docx), Excel (.xlsx, .csv), PowerPoint (.pptx) және мәтін (.txt) файлдарынан PDF жасау.
// Беттер құрылғының өз қаріптерімен (қазақ әріптері де) суретке салынады, үстіне көрінбейтін мәтін қабаты
// қойылады — PDF-тегі мәтінді іздеуге және көшіруге болады. Бәрі құрылғының өзінде жасалады.

// ======================= ZIP оқу =======================

async function inflate(data) {
  if (typeof DecompressionStream === 'undefined') throw new Error('браузер ескі: zip ашылмайды');
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function unzip(buf) {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 22 || dv.getUint32(0, true) !== 0x04034b50) throw new Error('бұл файл .docx/.xlsx/.pptx емес (ескі .doc/.xls/.ppt пішімін алдымен Office-те жаңа пішімге сақтаңыз)');
  let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('файл бүлінген (zip)');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = new Map(), td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
    files.set(name.replace(/^\//, ''), { method, data: b.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize) });
  }
  const cache = new Map();
  const z = {
    names: [...files.keys()],
    has: (n) => files.has(n),
    async bytes(n) {
      const f = files.get(n);
      if (!f) return null;
      if (!cache.has(n)) cache.set(n, f.method === 0 ? Promise.resolve(f.data) : f.method === 8 ? inflate(f.data) : Promise.reject(new Error('zip тәсілі белгісіз')));
      return cache.get(n);
    },
    async text(n) { const d = await z.bytes(n); return d ? td.decode(d) : null; },
    async xml(n) {
      const t = await z.text(n);
      if (t == null) return null;
      const d = new DOMParser().parseFromString(t, 'application/xml');
      return d.getElementsByTagName('parsererror').length ? null : d.documentElement;
    },
    /** Байланыстар файлы: id → {target (толық жол), type, external} */
    async rels(part) {
      const i = part.lastIndexOf('/');
      const dir = part.slice(0, i + 1), base = part.slice(i + 1);
      const x = await z.xml(`${dir}_rels/${base}.rels`);
      const m = new Map();
      if (!x) return m;
      for (const r of kids(x, 'Relationship')) {
        const ext = r.getAttribute('TargetMode') === 'External';
        m.set(r.getAttribute('Id'), { target: ext ? r.getAttribute('Target') : resolve(dir, r.getAttribute('Target')), type: r.getAttribute('Type') || '', external: ext });
      }
      return m;
    },
  };
  return z;
}

function resolve(dir, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dir + target).split('/');
  const out = [];
  for (const s of parts) { if (s === '..') out.pop(); else if (s !== '.' && s !== '') out.push(s); }
  return out.join('/');
}

// ======================= XML көмекшілері =======================

const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, name) => (el ? [...el.children].find((c) => c.localName === name) || null : null);
const path = (el, ...names) => { for (const n of names) el = kid(el, n); return el; };
const desc = (el, name) => (el ? [...el.getElementsByTagNameNS('*', name)] : []);
function attr(el, name) {
  if (!el) return null;
  for (const a of el.attributes) if (a.localName === name) return a.value;
  return null;
}
/** r:id (байланыс) — қарапайым id-мен шатаспасын */
function relId(el) {
  for (const a of el.attributes) if (a.localName === 'id' && /relationships/.test(a.namespaceURI || '')) return a.value;
  return attr(el, 'id');
}
const num = (v, d = null) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const onOff = (el) => { if (!el) return null; const v = attr(el, 'val'); return !(v === '0' || v === 'false' || v === 'off' || v === 'none'); };

// ======================= сурет салу және мәтін қабаты =======================

const FALLBACK_SANS = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", Roboto, sans-serif';
const FALLBACK_SERIF = '"Times New Roman", Times, "Liberation Serif", "Noto Serif", serif';
const SERIF_RE = /times|serif|georgia|garamond|cambria|book antiqua|palatino|bookman|century schoolbook|kz times/i;
const MONO_RE = /courier|consolas|mono|menlo/i;

function cssFont(name) {
  const n = (name || '').replace(/["']/g, '').trim();
  const fb = MONO_RE.test(n) ? '"Courier New", Courier, monospace' : SERIF_RE.test(n) ? FALLBACK_SERIF : FALLBACK_SANS;
  return n ? `"${n}", ${fb}` : fb;
}

const mctx = document.createElement('canvas').getContext('2d');
const mcache = new Map();
/** Мәтіннің ені (пункт). st: {font, size, b, i} */
function measure(text, st) {
  const key = `${st.b ? 1 : 0}${st.i ? 1 : 0}${st.font}|${text}`;
  let w = mcache.get(key);
  if (w == null) {
    mctx.font = `${st.i ? 'italic ' : ''}${st.b ? 'bold ' : ''}100px ${cssFont(st.font)}`;
    w = mctx.measureText(text).width / 100;
    if (mcache.size > 50000) mcache.clear();
    mcache.set(key, w);
  }
  return w * st.size * (st.scaleX || 1);
}

/** Бір бет: суретке салынатын әрекеттер тізімі. */
class Page {
  constructor(W, H) { this.W = W; this.H = H; this.ops = []; this.bg = '#FFFFFF'; }
}

/** Бетті canvas-қа салу. Қайтарады: {jpeg, texts} */
async function paint(page, S, images) {
  const c = document.createElement('canvas');
  const k = Math.min(S, Math.sqrt(12e6 / (page.W * page.H)));
  c.width = Math.max(1, Math.round(page.W * k)); c.height = Math.max(1, Math.round(page.H * k));
  const g = c.getContext('2d');
  g.fillStyle = page.bg || '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.scale(k, k);
  g.textBaseline = 'alphabetic';
  const texts = [];
  for (const op of page.ops) {
    g.save();
    if (op.clip) { g.beginPath(); g.rect(op.clip.x, op.clip.y, op.clip.w, op.clip.h); g.clip(); }
    if (op.rot) {
      const cx = op.rc.x + op.rc.w / 2, cy = op.rc.y + op.rc.h / 2;
      g.translate(cx, cy); g.rotate(op.rot * Math.PI / 180); g.translate(-cx, -cy);
    }
    if (op.t === 'text') {
      const st = op.st;
      g.font = `${st.i ? 'italic ' : ''}${st.b ? 'bold ' : ''}${st.size}px ${cssFont(st.font)}`;
      g.fillStyle = st.color || '#000';
      if (st.scaleX && st.scaleX !== 1) { g.translate(op.x, op.y); g.scale(st.scaleX, 1); g.fillText(op.s, 0, 0); }
      else g.fillText(op.s, op.x, op.y);
      if (!op.rot && op.layer !== false) texts.push({ x: op.x, y: op.y, size: st.size, str: op.s, w: op.w });
    } else if (op.t === 'rect') {
      g.beginPath();
      if (op.shape === 'ellipse') g.ellipse(op.x + op.w / 2, op.y + op.h / 2, Math.abs(op.w / 2), Math.abs(op.h / 2), 0, 0, Math.PI * 2);
      else if (op.shape === 'round') { const r = Math.min(op.r ?? Math.min(op.w, op.h) * 0.16, op.w / 2, op.h / 2); g.roundRect ? g.roundRect(op.x, op.y, op.w, op.h, r) : g.rect(op.x, op.y, op.w, op.h); }
      else if (op.shape === 'triangle') { g.moveTo(op.x + op.w / 2, op.y); g.lineTo(op.x + op.w, op.y + op.h); g.lineTo(op.x, op.y + op.h); g.closePath(); }
      else g.rect(op.x, op.y, op.w, op.h);
      if (op.fill) { g.fillStyle = op.fill; g.fill(); }
      if (op.stroke) { g.strokeStyle = op.stroke; g.lineWidth = op.lw || 0.75; g.stroke(); }
    } else if (op.t === 'line') {
      g.beginPath(); g.moveTo(op.x1, op.y1); g.lineTo(op.x2, op.y2);
      g.strokeStyle = op.color || '#000'; g.lineWidth = op.lw || 0.75;
      if (op.dash) g.setLineDash(op.dash);
      g.stroke();
    } else if (op.t === 'img') {
      const bmp = await images(op.src);
      if (bmp) {
        if (op.crop) {
          const { l = 0, t = 0, r = 0, b = 0 } = op.crop;
          const sx = bmp.width * l, sy = bmp.height * t, sw = bmp.width * (1 - l - r), sh = bmp.height * (1 - t - b);
          if (sw > 0 && sh > 0) g.drawImage(bmp, sx, sy, sw, sh, op.x, op.y, op.w, op.h);
        } else g.drawImage(bmp, op.x, op.y, op.w, op.h);
      }
    }
    g.restore();
  }
  const jpeg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82))).arrayBuffer());
  c.width = c.height = 1;
  return { jpeg, texts };
}

/** Суреттерді (zip ішіндегі) бір рет ашып, сақтап тұрады. */
function imageCache(z) {
  const m = new Map();
  return (path) => {
    if (!m.has(path)) {
      m.set(path, (async () => {
        try {
          const d = await z.bytes(path);
          if (!d) return null;
          const ext = path.split('.').pop().toLowerCase();
          const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' }[ext];
          if (!type) return null;   // emf/wmf/tiff — браузер аша алмайды
          if (ext === 'svg') {
            const img = new Image();
            img.src = URL.createObjectURL(new Blob([d], { type }));
            await img.decode();
            return img;
          }
          return await createImageBitmap(new Blob([d], { type }));
        } catch { return null; }
      })());
    }
    return m.get(path);
  };
}

// ======================= мәтін қабаты бар PDF жазу =======================

const enc = new TextEncoder();
function jpegSize(b) {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error('JPEG');
}
async function zlib(data) {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); } catch { return null; }
}
const pdfStr = (s) => { let h = 'FEFF'; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0'); return `<${h.toUpperCase()}>`; };
const f2 = (v) => (Math.round(v * 100) / 100).toString();

/** pages: [{W, H, jpeg, texts: [{x, y, size, str, w}]}] → Uint8Array PDF */
export async function writePdf(pages, title = '') {
  const cids = new Map();   // таңба → CID
  const cidOf = (ch) => { let c = cids.get(ch); if (!c) { c = cids.size + 1; cids.set(ch, c); } return c; };
  const contents = [];
  for (const p of pages) {
    let s = `q ${f2(p.W)} 0 0 ${f2(p.H)} 0 0 cm /Im0 Do Q\n`;
    if (p.texts.length) {
      s += 'BT 3 Tr /F1 1 Tf\n';
      for (const t of p.texts) {
        const chars = [...t.str];
        if (!chars.length || !(t.size > 0)) continue;
        const natural = chars.length * 0.5 * t.size;
        const tz = Math.max(1, Math.min(1000, (100 * t.w) / natural));
        s += `${f2(tz)} Tz ${f2(t.size)} 0 0 ${f2(t.size)} ${f2(t.x)} ${f2(p.H - t.y)} Tm <${chars.map((ch) => cidOf(ch).toString(16).padStart(4, '0')).join('')}> Tj\n`;
      }
      s += 'ET\n';
    }
    contents.push(enc.encode(s));
  }
  // ToUnicode: CID → таңба
  const entries = [...cids.entries()];
  let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for (let i = 0; i < entries.length; i += 100) {
    const part = entries.slice(i, i + 100);
    cmap += `${part.length} beginbfchar\n`;
    for (const [ch, cid] of part) {
      let u = '';
      for (let j = 0; j < ch.length; j++) u += ch.charCodeAt(j).toString(16).padStart(4, '0');
      cmap += `<${cid.toString(16).padStart(4, '0')}> <${u}>\n`;
    }
    cmap += 'endbfchar\n';
  }
  cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';

  const chunks = [], offsets = [];
  let offset = 0;
  const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; chunks.push(b); offset += b.length; };
  const obj = (n, ...body) => { offsets[n] = offset; push(`${n} 0 obj\n`); for (const b of body) push(b); push('\nendobj\n'); };
  const stream = async (n, dict, data) => {
    const z = await zlib(data);
    if (z && z.length < data.length) obj(n, `<< ${dict} /Filter /FlateDecode /Length ${z.length} >>\nstream\n`, z, '\nendstream');
    else obj(n, `<< ${dict} /Length ${data.length} >>\nstream\n`, data, '\nendstream');
  };
  push('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n');
  const pid = (i) => 8 + i * 3;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pid(i)} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title ${pdfStr(title)} /Producer ${pdfStr('QalamPRO')} /Creator ${pdfStr('QalamPRO')} >>`);
  obj(4, '<< /Type /Font /Subtype /Type0 /BaseFont /QalamText /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 7 0 R >>');
  obj(5, '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /QalamText /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 6 0 R /DW 500 >>');
  obj(6, '<< /Type /FontDescriptor /FontName /QalamText /Flags 32 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>');
  await stream(7, '', enc.encode(cmap));
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], id = pid(i), info = jpegSize(p.jpeg);
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(p.W)} ${f2(p.H)}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> /Font << /F1 4 0 R >> >> /Contents ${id + 2} 0 R >>`);
    const cs = info.comps === 1 ? '/DeviceGray' : info.comps === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    obj(id + 1, `<< /Type /XObject /Subtype /Image /Width ${info.w} /Height ${info.h} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream');
    await stream(id + 2, '', contents[i]);
  }
  const total = 8 + pages.length * 3;
  const xref = offset;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i] ?? 0).padStart(10, '0')} 00000 ${offsets[i] != null ? 'n' : 'f'} \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(offset);
  let q = 0;
  for (const c of chunks) { out.set(c, q); q += c.length; }
  return out;
}

async function render(pages, S, images, title, progress, step = 0.5) {
  const out = [];
  for (let i = 0; i < pages.length; i++) {
    progress(step + (1 - step) * (i / pages.length), `${i + 1}/${pages.length} бет салынуда`);
    const r = await paint(pages[i], S, images);
    out.push({ W: pages[i].W, H: pages[i].H, ...r });
  }
  return writePdf(out, title);
}

// ======================= абзац орналастыру (бәріне ортақ) =======================

/**
 * Абзац: {runs: [{text, st} | {tab:true, st} | {br:true, st} | {img, w, h}], align, indL, indR, indFirst, tabs, line: {rule, v}, label}
 * st: {font, size, b, i, u, strike, color, hl, scaleX}
 * Қайтарады: жолдар [{items, w, asc, desc, h, last, hard}]
 */
function layoutPara(para, width) {
  const toks = [];
  for (const r of para.runs) {
    if (r.br || r.tab) { toks.push(r); continue; }
    if (r.img) { toks.push({ img: r.img, w: r.w, h: r.h, st: r.st }); continue; }
    if (!r.text) continue;
    // сөздер мен бос орындарға бөлеміз
    for (const m of r.text.matchAll(/[^\s ]+|[\s ]+/g)) {
      const s = m[0];
      toks.push({ s, st: r.st, space: /^[\s ]+$/.test(s) && !/ /.test(s), w: measure(s, r.st) });
    }
  }
  const lines = [];
  const first = (para.indFirst || 0);
  let line = null;
  const startX = () => (lines.length === 0 ? first : 0);
  const open = () => { line = { items: [], x: startX(), w: 0 }; if (lines.length === 0 && para.label) addLabel(); };
  const avail = () => width;
  const close = (hard) => {
    // соңғы бос орындарды алып тастаймыз
    while (line.items.length && line.items[line.items.length - 1].space) { const t = line.items.pop(); line.x -= t.w; }
    line.hard = hard;
    lines.push(line);
    line = null;
  };
  function addLabel() {
    const lb = para.label;
    const w = measure(lb.text, lb.st);
    // нөмір/таңбалауыш: бірінші жолдың басында, мәтін — шегіністен (hanging) кейін
    line.items.push({ s: lb.text, st: lb.st, w, x: line.x });
    let nx = line.x + w;
    // шегініс (hanging) болса мәтін indL-ден басталады, әйтпесе таңбалауыштан кейін
    nx = first < 0 && nx < -0.5 ? 0 : nx + measure(' ', lb.st) * 1.5;
    line.x = nx;
  }
  open();
  for (const t of toks) {
    if (t.br) { close(true); open(); continue; }
    if (t.tab) {
      const x0 = line.x;
      const stops = (para.tabs || []).filter((s) => s.pos > x0 + 0.5 && s.pos <= width + 0.5);
      if (stops.length) {
        const s = stops[0];
        line.items.push({ tab: true, x: x0, w: 0, st: t.st, stop: s, leader: s.leader });
        if (s.val === 'left') line.x = s.pos;
        line.pendingTab = s.val === 'left' ? null : { item: line.items[line.items.length - 1], start: line.items.length, s };
      } else {
        const step = 36;
        let nx = x0 < 0 ? 0 : (Math.floor(x0 / step) + 1) * step;
        if (nx - x0 < 2) nx += step;
        if (nx > avail()) { close(false); open(); continue; }
        line.items.push({ tab: true, x: x0, w: nx - x0, st: t.st });
        line.x = nx;
      }
      continue;
    }
    const w = t.w;
    if (t.space) {
      if (!line.items.length) continue;
      line.items.push({ s: t.s, st: t.st, w, x: line.x, space: true });
      line.x += w;
      continue;
    }
    if (line.x + w > avail() + 0.01 && line.items.some((it) => !it.space && !it.tab) ) { close(false); open(); }
    if (t.img) {
      line.items.push({ img: t.img, w: t.w, h: t.h, x: line.x, st: t.st });
      line.x += t.w;
      continue;
    }
    if (w > avail() + 0.01 && t.s.length > 1) {
      // сыймайтын ұзын сөз — әріптеп бөлеміз
      let cur = '';
      for (const ch of t.s) {
        const cw = measure(cur + ch, t.st);
        if (line.x + cw > avail() && cur) {
          line.items.push({ s: cur, st: t.st, w: measure(cur, t.st), x: line.x });
          close(false); open(); cur = ch;
        } else cur += ch;
      }
      if (cur) { const cw = measure(cur, t.st); line.items.push({ s: cur, st: t.st, w: cw, x: line.x }); line.x += cw; }
      continue;
    }
    line.items.push({ s: t.s, st: t.st, w, x: line.x });
    line.x += w;
  }
  if (line) close(true);
  // оң/ортаға тураланған табуляция
  for (const l of lines) {
    for (let k = 0; k < l.items.length; k++) {
      const it = l.items[k];
      if (!it.tab || !it.stop || it.stop.val === 'left') continue;
      let end = k + 1;
      while (end < l.items.length && !l.items[end].tab) end++;
      const seg = l.items.slice(k + 1, end);
      const segW = seg.reduce((a, b) => a + b.w, 0);
      const target = it.stop.val === 'center' ? it.stop.pos - segW / 2 : it.stop.pos - segW;
      const shift = Math.max(it.x, target) - (seg[0]?.x ?? it.x);
      for (const s of seg) s.x += shift;
      it.w = Math.max(0, target - it.x);
      for (let q = end; q < l.items.length; q++) l.items[q].x += shift;
    }
  }
  // биіктік
  const def = para.st || { size: 11 };
  for (const l of lines) {
    let asc = 0, desc = 0, size = 0;
    for (const it of l.items) {
      if (it.img) { asc = Math.max(asc, it.h); continue; }
      const sz = it.st?.size || def.size;
      size = Math.max(size, sz);
      asc = Math.max(asc, sz * 0.9); desc = Math.max(desc, sz * 0.23);
    }
    if (!l.items.length || !size) { size = Math.max(size, def.size); asc = Math.max(asc, def.size * 0.9); desc = Math.max(desc, def.size * 0.23); }
    const natural = Math.max(asc + desc, size * (para.lineFactor || 1.15));
    let h = natural;
    const ln = para.line;
    if (ln?.rule === 'exact') h = ln.v;
    else if (ln?.rule === 'atLeast') h = Math.max(natural, ln.v);
    else if (ln?.rule === 'auto') h = natural * ln.v;
    l.asc = asc; l.desc = desc; l.h = h;
    l.w = l.items.length ? Math.max(...l.items.map((it) => it.x + it.w)) : 0;
  }
  lines.forEach((l, i) => { l.last = i === lines.length - 1; });
  return lines;
}

/** Жолдарды бетке салу әрекеттеріне айналдырады. x0 — абзацтың сол жағы (шегіністен кейін). */
function emitLine(ops, para, l, x0, y, width, extra = {}) {
  const start = l === para._lines?.[0] ? (para.indFirst || 0) : 0;
  const lineW = width - start;
  const used = l.w - start;
  let dx = x0;
  let gap = 0;
  if (para.align === 'center') dx += (lineW - used) / 2;
  else if (para.align === 'right') dx += lineW - used;
  else if (para.align === 'justify' && !l.last && !l.hard) {
    const spaces = l.items.filter((it, i) => it.space && i > 0).length;
    if (spaces) gap = Math.max(0, (lineW - used) / spaces);
  }
  // бос орын сыйғызу — орындарды жаңартамыз
  let add = 0;
  const base = y + (l.h - (l.asc + l.desc)) / 2 + l.asc;
  const yBase = para.line?.rule === 'exact' ? y + l.h * 0.8 : base;
  const words = [];
  for (const it of l.items) {
    const x = dx + it.x + add;
    if (it.space && gap) add += gap;
    if (it.img) { ops.push({ t: 'img', src: it.img, x, y: yBase - it.h, w: it.w, h: it.h, ...extra }); continue; }
    if (it.tab) {
      if (it.leader && it.leader !== 'none' && it.w > 4) {
        const ly = yBase + (it.leader === 'underscore' ? 1.5 : -1);
        ops.push({ t: 'line', x1: x + 1, y1: ly, x2: x + it.w - 1, y2: ly, color: it.st?.color || '#000', lw: 0.6, dash: it.leader === 'dot' ? [0.8, 2] : it.leader === 'hyphen' ? [3, 2] : null, ...extra });
      }
      continue;
    }
    const st = it.st;
    let yy = yBase;
    if (st.va === 'superscript') yy -= st.size * 0.35;
    if (st.va === 'subscript') yy += st.size * 0.15;
    if (st.hl) ops.push({ t: 'rect', x, y: yBase - st.size * 0.9, w: it.w + (it.space ? gap : 0), h: st.size * 1.15, fill: st.hl, ...extra });
    if (!it.space) words.push({ x, y: yy, it });
    if (st.u) ops.push({ t: 'line', x1: x, y1: yy + st.size * 0.13, x2: x + it.w + (it.space ? gap : 0), y2: yy + st.size * 0.13, color: st.color || '#000', lw: Math.max(0.5, st.size * 0.06), ...extra });
    if (st.strike) ops.push({ t: 'line', x1: x, y1: yy - st.size * 0.28, x2: x + it.w, y2: yy - st.size * 0.28, color: st.color || '#000', lw: Math.max(0.5, st.size * 0.06), ...extra });
  }
  // сөздер: бір стильдегі көршілерін біріктіріп саламыз (мәтін қабаты үшін де)
  let run = null;
  const flush = () => { if (run) ops.push({ t: 'text', s: run.s, x: run.x, y: run.y, w: run.w, st: run.st, ...extra }); run = null; };
  for (const w of words) {
    if (run && run.st === w.it.st && Math.abs(run.y - w.y) < 0.01 && !gap && Math.abs(run.x + run.w + run.spaceW - w.x) < 0.5) {
      run.s += ' '.repeat(Math.max(1, Math.round(run.spaceW / Math.max(0.1, measure(' ', run.st))))) + w.it.s;
      run.w = w.x + w.it.w - run.x;
      continue;
    }
    flush();
    run = { s: w.it.s, x: w.x, y: w.y, w: w.it.w, st: w.it.st, spaceW: 0 };
    const idx = l.items.indexOf(w.it);
    const nx = l.items[idx + 1];
    run.spaceW = nx?.space ? nx.w : 0;
  }
  flush();
  // келесі сөздің ара-қашықтығын жаңарту
  return ops;
}

/** Абзацты салу. flow: {y, bottom, top, ops, newPage()} — бетке сыймаса жаңа бет. */
function flowPara(flow, para, x, width) {
  const inner = width - (para.indL || 0) - (para.indR || 0);
  const lines = layoutPara(para, Math.max(10, inner));
  para._lines = lines;
  if (para.pageBreakBefore && flow.y > flow.top + 0.5) flow.newPage();
  flow.y += para.before || 0;
  const x0 = x + (para.indL || 0);
  if (para.shd) {
    const h = lines.reduce((a, l) => a + l.h, 0);
    if (!flow.paged || flow.y + h <= flow.bottom) flow.ops.push({ t: 'rect', x: x0, y: flow.y, w: inner, h, fill: para.shd });
  }
  for (const l of lines) {
    if (flow.paged && flow.y + l.h > flow.bottom + 0.5 && flow.y > flow.top + 0.5) flow.newPage();
    emitLine(flow.ops, para, l, x0, flow.y, inner);
    flow.y += l.h;
  }
  if (para.borderBottom) flow.ops.push({ t: 'line', x1: x0, y1: flow.y + 1, x2: x0 + inner, y2: flow.y + 1, color: para.borderBottom.color, lw: para.borderBottom.w });
  flow.y += para.after || 0;
}

// ======================= Word (.docx) =======================

const TW = 1 / 20;           // twip → пункт
const EMU = 1 / 12700;       // EMU → пункт

function rProps(st, el) {
  if (!el) return st;
  st = { ...st };
  for (const c of el.children) {
    switch (c.localName) {
      case 'b': st.b = onOff(c); break;
      case 'i': st.i = onOff(c); break;
      case 'u': st.u = attr(c, 'val') !== 'none' && attr(c, 'val') !== '0'; break;
      case 'strike': case 'dstrike': st.strike = onOff(c); break;
      case 'sz': { const v = num(attr(c, 'val')); if (v) st.size = v / 2; break; }
      case 'color': { const v = attr(c, 'val'); st.color = v && v !== 'auto' && /^[0-9a-f]{6}$/i.test(v) ? '#' + v : st.color && v === 'auto' ? '#000000' : st.color; break; }
      case 'rFonts': { const f = attr(c, 'ascii') || attr(c, 'hAnsi') || attr(c, 'cs'); if (f) st.font = f; else if (attr(c, 'asciiTheme')) st.font = st.themeFont?.(attr(c, 'asciiTheme')) || st.font; break; }
      case 'caps': st.caps = onOff(c); break;
      case 'vanish': st.hidden = onOff(c); break;
      case 'vertAlign': st.va = attr(c, 'val'); break;
      case 'highlight': { const v = attr(c, 'val'); st.hl = HL[v] || null; break; }
      case 'shd': { const f = attr(c, 'fill'); if (f && f !== 'auto' && /^[0-9a-f]{6}$/i.test(f) && f.toUpperCase() !== 'FFFFFF') st.hl = '#' + f; break; }
      case 'w': { const v = num(attr(c, 'val')); if (v) st.scaleX = v / 100; break; }
    }
  }
  return st;
}
const HL = { yellow: '#FFFF00', green: '#00FF00', cyan: '#00FFFF', magenta: '#FF00FF', blue: '#0000FF', red: '#FF0000', darkBlue: '#000080', darkCyan: '#008080',
  darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#C0C0C0', black: '#000000' };

function pProps(pp, el) {
  if (!el) return pp;
  pp = { ...pp };
  for (const c of el.children) {
    switch (c.localName) {
      case 'jc': { const v = attr(c, 'val'); pp.align = v === 'center' ? 'center' : v === 'right' || v === 'end' ? 'right' : v === 'both' || v === 'distribute' ? 'justify' : 'left'; break; }
      case 'ind': {
        const l = attr(c, 'left') ?? attr(c, 'start'), r = attr(c, 'right') ?? attr(c, 'end'), f = attr(c, 'firstLine'), h = attr(c, 'hanging');
        if (l != null) pp.indL = num(l, 0) * TW;
        if (r != null) pp.indR = num(r, 0) * TW;
        if (f != null) pp.indFirst = num(f, 0) * TW;
        if (h != null) pp.indFirst = -num(h, 0) * TW;
        break;
      }
      case 'spacing': {
        const b = attr(c, 'before'), a = attr(c, 'after'), l = attr(c, 'line'), rule = attr(c, 'lineRule');
        if (b != null) pp.before = num(b, 0) * TW;
        if (a != null) pp.after = num(a, 0) * TW;
        if (attr(c, 'beforeAutospacing') === '1') pp.before = 14;
        if (attr(c, 'afterAutospacing') === '1') pp.after = 14;
        if (l != null) pp.line = rule === 'exact' ? { rule: 'exact', v: num(l) * TW } : rule === 'atLeast' ? { rule: 'atLeast', v: num(l) * TW } : { rule: 'auto', v: num(l) / 240 };
        break;
      }
      case 'numPr': {
        const id = attr(kid(c, 'numId'), 'val'), lv = attr(kid(c, 'ilvl'), 'val');
        if (id != null) pp.numId = id;
        if (lv != null) pp.ilvl = +lv;
        break;
      }
      case 'tabs': {
        const tabs = (pp.tabs || []).slice();
        for (const t of kids(c, 'tab')) {
          const v = attr(t, 'val'), pos = num(attr(t, 'pos'), 0) * TW;
          const i = tabs.findIndex((x) => Math.abs(x.pos - pos) < 0.5);
          if (v === 'clear') { if (i >= 0) tabs.splice(i, 1); continue; }
          const tab = { pos, val: v === 'right' || v === 'end' ? 'right' : v === 'center' ? 'center' : v === 'decimal' ? 'right' : 'left', leader: attr(t, 'leader') };
          if (i >= 0) tabs[i] = tab; else tabs.push(tab);
        }
        pp.tabs = tabs.sort((a, b) => a.pos - b.pos);
        break;
      }
      case 'pageBreakBefore': pp.pageBreakBefore = onOff(c); break;
      case 'framePr': { const xa = attr(c, 'xAlign'); if (xa === 'center') pp.align = 'center'; else if (xa === 'right' || xa === 'outside') pp.align = 'right'; break; }
      case 'shd': { const f = attr(c, 'fill'); pp.shd = f && f !== 'auto' && /^[0-9a-f]{6}$/i.test(f) && f.toUpperCase() !== 'FFFFFF' ? '#' + f : null; break; }
      case 'pBdr': { const b = kid(c, 'bottom'); if (b && attr(b, 'val') !== 'none' && attr(b, 'val') !== 'nil') pp.borderBottom = { w: Math.max(0.5, num(attr(b, 'sz'), 4) / 8), color: colorAttr(attr(b, 'color')) }; break; }
      case 'contextualSpacing': pp.contextual = onOff(c); break;
    }
  }
  return pp;
}
const colorAttr = (v) => (v && /^[0-9a-f]{6}$/i.test(v) ? '#' + v : '#000000');

function romanize(n, upper) {
  const t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = '';
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return upper ? s.toUpperCase() : s;
}
function letters(n, upper) { let s = ''; while (n > 0) { s = String.fromCharCode(97 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return upper ? s.toUpperCase() : s; }
const BULLETS = { '': '•', '': '▪', '': '➢', '': '❖', '': '✓', '': '□', '': '○', o: '◦', '': '–' };

async function readDocx(z, progress) {
  const docPath = (await z.xml('[Content_Types].xml')) && z.names.find((n) => /^word\/document\d*\.xml$/.test(n)) || 'word/document.xml';
  const doc = await z.xml(docPath);
  if (!doc) throw new Error('Word құжаты оқылмады');
  const rels = await z.rels(docPath);
  const images = imageCache(z);

  // тақырып қаріптері
  const theme = await z.xml('word/theme/theme1.xml');
  const majorF = attr(desc(theme, 'majorFont')[0] && kid(desc(theme, 'majorFont')[0], 'latin'), 'typeface');
  const minorF = attr(desc(theme, 'minorFont')[0] && kid(desc(theme, 'minorFont')[0], 'latin'), 'typeface');
  const themeFont = (t) => (/major/i.test(t) ? majorF : minorF) || null;

  // стильдер
  const stylesX = await z.xml('word/styles.xml');
  let baseSt = { font: minorF || 'Calibri', size: 10, color: '#000000', themeFont }, basePp = { after: 0, before: 0 };
  const styles = new Map();
  let defPara = null;
  if (stylesX) {
    const dd = kid(stylesX, 'docDefaults');
    baseSt = rProps(baseSt, path(dd, 'rPrDefault', 'rPr'));
    basePp = pProps(basePp, path(dd, 'pPrDefault', 'pPr'));
    for (const s of kids(stylesX, 'style')) {
      const id = attr(s, 'styleId');
      styles.set(id, { type: attr(s, 'type'), basedOn: attr(kid(s, 'basedOn'), 'val'), pPr: kid(s, 'pPr'), rPr: kid(s, 'rPr'), tblPr: kid(s, 'tblPr'), tcPr: kid(s, 'tcPr') });
      if (attr(s, 'type') === 'paragraph' && attr(s, 'default') === '1') defPara = id;
    }
  }
  const chain = (id) => { const out = []; const seen = new Set(); while (id && styles.has(id) && !seen.has(id)) { seen.add(id); out.unshift(styles.get(id)); id = styles.get(id).basedOn; } return out; };
  const paraStyle = new Map();
  const styleOf = (id) => {
    id = id || defPara;
    if (!paraStyle.has(id)) {
      let st = baseSt, pp = basePp;
      for (const s of chain(id)) { pp = pProps(pp, s.pPr); st = rProps(st, s.rPr); }
      paraStyle.set(id, { st, pp });
    }
    return paraStyle.get(id);
  };
  const charStyle = (id, st) => { for (const s of chain(id)) st = rProps(st, s.rPr); return st; };

  // нөмірлеу
  const numX = await z.xml('word/numbering.xml');
  const abstract = new Map(), nums = new Map();
  if (numX) {
    for (const a of kids(numX, 'abstractNum')) {
      const lv = new Map();
      for (const l of kids(a, 'lvl')) lv.set(+attr(l, 'ilvl'), { start: num(attr(kid(l, 'start'), 'val'), 1), fmt: attr(kid(l, 'numFmt'), 'val') || 'decimal', text: attr(kid(l, 'lvlText'), 'val') ?? '', pPr: kid(l, 'pPr'), rPr: kid(l, 'rPr') });
      abstract.set(attr(a, 'abstractNumId'), lv);
    }
    for (const n of kids(numX, 'num')) {
      const over = new Map();
      for (const o of kids(n, 'lvlOverride')) { const s = attr(kid(o, 'startOverride'), 'val'); if (s != null) over.set(+attr(o, 'ilvl'), +s); }
      nums.set(attr(n, 'numId'), { abs: attr(kid(n, 'abstractNumId'), 'val'), over });
    }
  }
  const counters = new Map();
  function numLabel(numId, ilvl, st) {
    const n = nums.get(numId);
    if (!n || numId === '0') return null;
    const lv = abstract.get(n.abs);
    if (!lv) return null;
    const key = n.abs;
    let cnt = counters.get(key);
    if (!cnt) { cnt = []; counters.set(key, cnt); }
    const L = lv.get(ilvl) || lv.get(0);
    if (!L) return null;
    cnt[ilvl] = cnt[ilvl] == null ? (n.over.get(ilvl) ?? L.start) : cnt[ilvl] + 1;
    for (let k = ilvl + 1; k < 10; k++) cnt[k] = null;
    const fmt = (k) => {
      const l = lv.get(k) || L;
      const v = cnt[k] ?? (n.over.get(k) ?? l.start);
      switch (l.fmt) {
        case 'lowerLetter': return letters(v, false);
        case 'upperLetter': return letters(v, true);
        case 'lowerRoman': return romanize(v, false);
        case 'upperRoman': return romanize(v, true);
        case 'none': return '';
        default: return String(v);
      }
    };
    let text;
    if (L.fmt === 'bullet') text = [...L.text].map((c) => BULLETS[c] || (c.charCodeAt(0) >= 0xf000 ? '•' : c)).join('') || '•';
    else text = L.text.replace(/%(\d)/g, (_, d) => fmt(+d - 1));
    let lst = rProps(st, L.rPr);
    if (L.fmt === 'bullet' && /symbol|wingdings/i.test(lst.font || '')) lst = { ...lst, font: 'Arial' };
    return { text, st: { ...lst, u: false, hl: null }, pPr: L.pPr };
  }

  async function imgFromBlip(blip) {
    const id = attr(blip, 'embed') || attr(blip, 'link');
    const r = rels.get(id);
    return r && !r.external ? r.target : null;
  }

  // ---- абзац ----
  async function readPara(p, ctxRels) {
    const pPr = kid(p, 'pPr');
    const sid = attr(kid(pPr, 'pStyle'), 'val');
    const base = styleOf(sid);
    let pp = pProps(base.pp, pPr);
    const markSt = rProps(base.st, kid(pPr, 'rPr'));
    const para = { ...pp, runs: [], st: markSt, anchors: [] };
    // нөмір
    if (pp.numId && pp.numId !== '0') {
      const lb = numLabel(pp.numId, pp.ilvl || 0, markSt);
      if (lb) {
        const lp = pProps({}, lb.pPr);
        if (pPr && !kid(pPr, 'ind')) { if (lp.indL != null) para.indL = lp.indL; if (lp.indFirst != null) para.indFirst = lp.indFirst; }
        if (lb.text) para.label = lb;
      }
    }
    let fld = 0;   // өріс ішіндегі нұсқау
    let fieldPage = false, pageDone = false;
    const walkRuns = async (parent, rstyle) => {
      for (const c of parent.children) {
        const ln = c.localName;
        if (ln === 'r') await readRun(c, rstyle);
        else if (ln === 'hyperlink' || ln === 'ins' || ln === 'smartTag' || ln === 'customXml' || ln === 'bdo' || ln === 'dir') await walkRuns(c, rstyle);
        else if (ln === 'sdt') await walkRuns(kid(c, 'sdtContent') || c, rstyle);
        else if (ln === 'fldSimple') {
          const instr = attr(c, 'instr') || '';
          if (/^\s*PAGE\b/.test(instr)) { const st = styleOf(sid).st; para.runs.push({ text: '#', page: true, st: rProps(st, desc(c, 'rPr')[0]) }); }
          else await walkRuns(c, rstyle);
        } else if (ln === 'oMath' || ln === 'oMathPara') {
          const t = desc(c, 't').map((x) => x.textContent).join('');
          if (t) para.runs.push({ text: t, st: { ...markSt, i: true } });
        }
      }
    };
    async function readRun(r, rstyle) {
      const rPr = kid(r, 'rPr');
      let st = base.st;
      const cs = attr(kid(rPr, 'rStyle'), 'val');
      if (cs) st = charStyle(cs, st);
      st = rProps(st, rPr);
      if (st.hidden) return;
      for (const c of r.children) {
        switch (c.localName) {
          case 't': {
            if (fld === 1) break;
            let t = c.textContent;
            if (st.caps) t = t.toUpperCase();
            if (fieldPage && fld === 2) { para.runs.push({ text: t, page: true, st }); pageDone = true; break; }
            para.runs.push({ text: t, st });
            break;
          }
          case 'tab': if (fld !== 1) para.runs.push({ tab: true, st }); break;
          case 'br': {
            const ty = attr(c, 'type');
            if (ty === 'page') para.runs.push({ pageBreak: true, st });
            else if (ty !== 'column') para.runs.push({ br: true, st });
            break;
          }
          case 'cr': para.runs.push({ br: true, st }); break;
          case 'noBreakHyphen': para.runs.push({ text: '-', st }); break;
          case 'softHyphen': break;
          case 'sym': { const ch = attr(c, 'char'); if (ch) { const code = parseInt(ch, 16); para.runs.push({ text: BULLETS[String.fromCharCode(code)] || (code >= 0xf000 ? '•' : String.fromCharCode(code)), st }); } break; }
          case 'fldChar': {
            const ty = attr(c, 'fldCharType');
            if (ty === 'begin') { fld = 1; fieldPage = false; pageDone = false; } else if (ty === 'separate') fld = 2;
            else if (ty === 'end') { if (fieldPage && !pageDone) para.runs.push({ text: '#', page: true, st }); fld = 0; fieldPage = false; }
            break;
          }
          case 'instrText': if (/^\s*PAGE\b/.test(c.textContent)) fieldPage = true; break;
          case 'drawing': await readDrawing(c, st); break;
          case 'pict': case 'object': {
            const im = desc(c, 'imagedata')[0];
            const shape = desc(c, 'shape')[0];
            if (im) {
              const rr = (ctxRels || rels).get(relId(im));
              const style = attr(shape, 'style') || '';
              const w = cssLen(style.match(/width:([^;]+)/)?.[1]), h = cssLen(style.match(/height:([^;]+)/)?.[1]);
              if (rr && w && h) para.runs.push({ img: rr.target, w, h, st });
            }
            break;
          }
          case 'AlternateContent': {
            const ch = kid(c, 'Choice') || kid(c, 'Fallback');
            const dr = ch && (desc(ch, 'drawing')[0]);
            if (dr) await readDrawing(dr, st);
            break;
          }
        }
      }
    }
    async function readDrawing(d, st) {
      const inl = kid(d, 'inline'), anc = kid(d, 'anchor');
      const el = inl || anc;
      if (!el) return;
      const ext = kid(el, 'extent');
      const w = num(attr(ext, 'cx'), 0) * EMU, h = num(attr(ext, 'cy'), 0) * EMU;
      const blip = desc(el, 'blip')[0];
      const rr = blip && (ctxRels || rels).get(attr(blip, 'embed'));
      // мәтін жолағы (wps:txbx)
      const txbx = desc(el, 'txbxContent')[0];
      if (!rr && !txbx) return;
      const src = rr && !rr.external ? rr.target : null;
      const srcRect = blip && desc(el, 'srcRect')[0];
      const crop = srcRect ? { l: num(attr(srcRect, 'l'), 0) / 1e5, t: num(attr(srcRect, 't'), 0) / 1e5, r: num(attr(srcRect, 'r'), 0) / 1e5, b: num(attr(srcRect, 'b'), 0) / 1e5 } : null;
      if (inl) { if (src) para.runs.push({ img: src, w, h, st, crop }); return; }
      // қалқымалы: бетте орны бойынша (мәтін ағынына әсер етпейді)
      const ph = kid(anc, 'positionH'), pv = kid(anc, 'positionV');
      const a = {
        src, w, h, crop, behind: attr(anc, 'behindDoc') === '1',
        hRel: attr(ph, 'relativeFrom') || 'column', vRel: attr(pv, 'relativeFrom') || 'paragraph',
        hOff: num(kid(ph, 'posOffset')?.textContent, 0) * EMU, vOff: num(kid(pv, 'posOffset')?.textContent, 0) * EMU,
        hAlign: kid(ph, 'align')?.textContent, vAlign: kid(pv, 'align')?.textContent,
        text: txbx ? await readBlocks(txbx, ctxRels) : null,
      };
      para.anchors.push(a);
    }
    await walkRuns(p, null);
    return para;
  }
  function cssLen(v) {
    if (!v) return 0;
    const n = parseFloat(v);
    if (/pt/.test(v)) return n; if (/in/.test(v)) return n * 72; if (/cm/.test(v)) return n * 28.35; if (/mm/.test(v)) return n * 2.835; if (/px/.test(v)) return n * 0.75;
    return n * 0.75;
  }

  // ---- кесте ----
  function borderOf(el) {
    if (!el) return undefined;
    const v = attr(el, 'val');
    if (!v || v === 'nil' || v === 'none') return null;
    return { w: Math.max(0.5, num(attr(el, 'sz'), 4) / 8), color: colorAttr(attr(el, 'color')) };
  }
  function bordersOf(el) {
    const o = {};
    if (!el) return o;
    for (const k of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV', 'start', 'end']) {
      const b = borderOf(kid(el, k));
      if (b !== undefined) o[k === 'start' ? 'left' : k === 'end' ? 'right' : k] = b;
    }
    return o;
  }
  async function readTable(t, ctxRels) {
    const tblPr = kid(t, 'tblPr');
    const sid = attr(kid(tblPr, 'tblStyle'), 'val');
    let borders = {};
    for (const s of chain(sid)) borders = { ...borders, ...bordersOf(kid(s.tblPr, 'tblBorders')) };
    borders = { ...borders, ...bordersOf(kid(tblPr, 'tblBorders')) };
    const grid = kids(kid(t, 'tblGrid'), 'gridCol').map((g) => num(attr(g, 'w'), 0) * TW);
    const jc = attr(kid(tblPr, 'jc'), 'val');
    const ind = num(attr(kid(tblPr, 'tblInd'), 'w'), 0) * TW;
    const mar = kid(tblPr, 'tblCellMar');
    const cm = { l: num(attr(kid(mar, 'left') || kid(mar, 'start'), 'w'), 108) * TW, r: num(attr(kid(mar, 'right') || kid(mar, 'end'), 'w'), 108) * TW, t: num(attr(kid(mar, 'top'), 'w'), 0) * TW, b: num(attr(kid(mar, 'bottom'), 'w'), 0) * TW };
    const rows = [];
    for (const tr of kids(t, 'tr')) {
      const trPr = kid(tr, 'trPr');
      const hEl = kid(trPr, 'trHeight');
      const row = { cells: [], h: num(attr(hEl, 'val'), 0) * TW, hRule: attr(hEl, 'hRule') || 'atLeast' };
      const before = num(attr(kid(trPr, 'gridBefore'), 'val'), 0);
      if (before) row.cells.push({ span: before, empty: true, blocks: [] });
      for (const tc of [...kids(tr, 'tc'), ...kids(tr, 'sdt').flatMap((s) => kids(kid(s, 'sdtContent'), 'tc'))]) {
        const tcPr = kid(tc, 'tcPr');
        const vm = kid(tcPr, 'vMerge');
        const shd = attr(kid(tcPr, 'shd'), 'fill');
        row.cells.push({
          span: num(attr(kid(tcPr, 'gridSpan'), 'val'), 1),
          vmerge: vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'continue') : null,
          shd: shd && shd !== 'auto' && /^[0-9a-f]{6}$/i.test(shd) ? '#' + shd : null,
          borders: bordersOf(kid(tcPr, 'tcBorders')),
          valign: attr(kid(tcPr, 'vAlign'), 'val') || 'top',
          blocks: await readBlocks(tc, ctxRels),
        });
      }
      rows.push(row);
    }
    return { table: true, grid, rows, borders, jc, ind, cm };
  }

  async function readBlocks(parent, ctxRels) {
    const out = [];
    for (const c of parent.children) {
      if (c.localName === 'p') {
        const para = await readPara(c, ctxRels);
        // бет үзілісі абзац ішінде — абзацты бөлеміз
        if (para.runs.some((r) => r.pageBreak)) {
          let cur = { ...para, runs: [], anchors: para.anchors, label: para.label };
          for (const r of para.runs) {
            if (r.pageBreak) { out.push(cur); out.push({ pageBreak: true }); cur = { ...para, runs: [], anchors: [], label: null, before: 0 }; } else cur.runs.push(r);
          }
          if (cur.runs.length) out.push(cur);
        } else out.push(para);
        const sp = path(c, 'pPr', 'sectPr');
        if (sp) out.push({ sect: sp });
      } else if (c.localName === 'tbl') out.push(await readTable(c, ctxRels));
      else if (c.localName === 'sdt') out.push(...await readBlocks(kid(c, 'sdtContent') || c, ctxRels));
      else if (c.localName === 'customXml') out.push(...await readBlocks(c, ctxRels));
      else if (c.localName === 'sectPr') out.push({ sect: c, final: true });
    }
    return out;
  }

  progress(0.05, 'Құжат оқылуда');
  const body = kid(doc, 'body');
  const blocks = await readBlocks(body, null);

  // бөлімдер
  async function sectInfo(sp) {
    const sz = kid(sp, 'pgSz'), m = kid(sp, 'pgMar');
    const info = {
      W: num(attr(sz, 'w'), 11906) * TW, H: num(attr(sz, 'h'), 16838) * TW,
      top: Math.abs(num(attr(m, 'top'), 1440)) * TW, bottom: Math.abs(num(attr(m, 'bottom'), 1440)) * TW,
      left: num(attr(m, 'left') ?? attr(m, 'start'), 1440) * TW, right: num(attr(m, 'right') ?? attr(m, 'end'), 1440) * TW,
      header: num(attr(m, 'header'), 720) * TW, footer: num(attr(m, 'footer'), 720) * TW,
      titlePg: !!kid(sp, 'titlePg') && onOff(kid(sp, 'titlePg')),
      cols: num(attr(kid(sp, 'cols'), 'num'), 1),
      hdr: {}, ftr: {},
    };
    for (const [tag, key] of [['headerReference', 'hdr'], ['footerReference', 'ftr']]) {
      for (const r of kids(sp, tag)) {
        const rr = rels.get(relId(r));
        if (!rr) continue;
        const x = await z.xml(rr.target);
        if (!x) continue;
        const hr = await z.rels(rr.target);
        info[key][attr(r, 'type') || 'default'] = await readBlocks(x, hr);
      }
    }
    return info;
  }
  const sections = [];
  let cur = [];
  for (const b of blocks) {
    if (b.sect) { sections.push({ blocks: cur, sp: b.sect }); cur = []; } else cur.push(b);
  }
  if (cur.length || !sections.length) sections.push({ blocks: cur, sp: kid(body, 'sectPr') });
  let prevInfo = null;
  for (const s of sections) {
    s.info = s.sp ? await sectInfo(s.sp) : prevInfo || await sectInfo(null);
    if (prevInfo) { for (const k of ['hdr', 'ftr']) if (!Object.keys(s.info[k]).length) s.info[k] = prevInfo[k]; }
    prevInfo = s.info;
  }
  return { sections, images, baseSt };
}

/** Кестенің бағаналары мен жолдарын есептеп салады. */
function flowTable(flow, tb, x, width) {
  let grid = tb.grid.slice();
  const ncol = Math.max(grid.length, ...tb.rows.map((r) => r.cells.reduce((a, c) => a + c.span, 0)));
  while (grid.length < ncol) grid.push(0);
  const known = grid.reduce((a, b) => a + b, 0);
  const missing = grid.filter((g) => !g).length;
  if (missing) { const each = Math.max(20, (width - known) / missing); grid = grid.map((g) => g || each); }
  let total = grid.reduce((a, b) => a + b, 0);
  if (total > width + 1) { const k = width / total; grid = grid.map((g) => g * k); total = width; }
  let tx = x + (tb.ind || 0);
  if (tb.jc === 'center') tx = x + (width - total) / 2;
  else if (tb.jc === 'right' || tb.jc === 'end') tx = x + width - total;
  const colX = [tx];
  for (const g of grid) colX.push(colX[colX.length - 1] + g);
  const B = tb.borders;
  // әр жолдың ұяшықтары: бағана нөмірі
  const rows = tb.rows.map((r) => { let ci = 0; return { ...r, cells: r.cells.map((c) => { const o = { ...c, ci }; ci += c.span; return o; }) }; });
  // ұяшық мазмұнын орналастыру (бетке бөлмей)
  for (const r of rows) {
    for (const c of r.cells) {
      const cx = colX[c.ci], cw = colX[Math.min(c.ci + c.span, colX.length - 1)] - cx;
      c.x = cx; c.w = cw;
      if (c.vmerge === 'continue' || c.empty) { c.ch = 0; c.ops = []; continue; }
      const f = { y: 0, top: 0, bottom: Infinity, ops: [], paged: false, newPage() {} };
      flowBlocks(f, c.blocks, tb.cm.l, Math.max(4, cw - tb.cm.l - tb.cm.r));
      c.ops = f.ops; c.ch = f.y + tb.cm.t + tb.cm.b;
    }
  }
  // жол биіктіктері (біріккен ұяшықтарды ескеріп)
  const hs = rows.map((r) => {
    const content = Math.max(0, ...r.cells.filter((c) => c.vmerge !== 'restart').map((c) => c.ch));
    return r.hRule === 'exact' && r.h ? r.h : Math.max(r.h || 0, content, 4);
  });
  rows.forEach((r, ri) => {
    for (const c of r.cells) {
      if (c.vmerge !== 'restart') continue;
      let span = 1;
      while (ri + span < rows.length && rows[ri + span].cells.some((d) => d.ci === c.ci && d.vmerge === 'continue')) span++;
      c.rspan = span;
      const have = hs.slice(ri, ri + span).reduce((a, b) => a + b, 0);
      if (c.ch > have) hs[ri + span - 1] += c.ch - have;
      if (span === 1) hs[ri] = Math.max(hs[ri], c.ch);
    }
  });
  const edge = (c, side, ri, last) => {
    if (c.borders[side] !== undefined) return c.borders[side];
    if (side === 'top') return ri === 0 ? B.top : B.insideH;
    if (side === 'bottom') return last ? B.bottom : B.insideH;
    if (side === 'left') return c.ci === 0 ? B.left : B.insideV;
    return c.ci + c.span >= ncol ? B.right : B.insideV;
  };
  rows.forEach((r, ri) => {
    const h = hs[ri];
    if (flow.paged && flow.y + h > flow.bottom + 0.5 && flow.y > flow.top + 0.5) flow.newPage();
    const y = flow.y;
    for (const c of r.cells) {
      if (c.empty) continue;
      if (c.shd) {
        let hh = h;
        if (c.vmerge === 'restart') hh = hs.slice(ri, ri + c.rspan).reduce((a, b) => a + b, 0);
        if (c.vmerge !== 'continue') flow.ops.push({ t: 'rect', x: c.x, y, w: c.w, h: hh, fill: c.shd });
      }
      if (c.ops.length) {
        let dy = y + tb.cm.t;
        const span = c.vmerge === 'restart' ? hs.slice(ri, ri + c.rspan).reduce((a, b) => a + b, 0) : h;
        const inner = c.ch - tb.cm.t - tb.cm.b;
        if (c.valign === 'center') dy = y + (span - inner) / 2;
        else if (c.valign === 'bottom') dy = y + span - inner - tb.cm.b;
        for (const op of c.ops) flow.ops.push(shift(op, c.x, dy));
      }
    }
    // жиектер
    const last = ri === rows.length - 1;
    for (const c of r.cells) {
      if (c.empty) continue;
      const top = edge(c, 'top', ri, last), bot = edge(c, 'bottom', ri, last), lf = edge(c, 'left', ri, last), rt = edge(c, 'right', ri, last);
      const contBelow = rows[ri + 1]?.cells.some((d) => d.ci === c.ci && d.vmerge === 'continue') && c.vmerge;
      if (top && c.vmerge !== 'continue') flow.ops.push({ t: 'line', x1: c.x, y1: y, x2: c.x + c.w, y2: y, color: top.color, lw: top.w });
      if (bot && !contBelow) flow.ops.push({ t: 'line', x1: c.x, y1: y + h, x2: c.x + c.w, y2: y + h, color: bot.color, lw: bot.w });
      if (lf) flow.ops.push({ t: 'line', x1: c.x, y1: y, x2: c.x, y2: y + h, color: lf.color, lw: lf.w });
      if (rt) flow.ops.push({ t: 'line', x1: c.x + c.w, y1: y, x2: c.x + c.w, y2: y + h, color: rt.color, lw: rt.w });
    }
    flow.y += h;
  });
}

function shift(op, dx, dy) {
  const o = { ...op };
  if ('x' in o) o.x += dx;
  if ('y' in o) o.y += dy;
  if ('x1' in o) { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy; }
  if (o.clip) o.clip = { ...o.clip, x: o.clip.x + dx, y: o.clip.y + dy };
  if (o.rc) o.rc = { ...o.rc, x: o.rc.x + dx, y: o.rc.y + dy };
  return o;
}

/** Блоктарды (абзац, кесте) ағынға салады. */
function flowBlocks(flow, blocks, x, width) {
  let prev = null;
  for (const b of blocks) {
    if (b.pageBreak) { if (flow.paged) flow.newPage(); continue; }
    if (b.table) { flowTable(flow, b, x, width); prev = null; continue; }
    if (!b.runs) continue;
    // беттің нөмірі (колонтитулда)
    const para = flow.pageNo ? { ...b, runs: b.runs.map((r) => (r.page ? { ...r, text: String(flow.pageNo) } : r)) } : b;
    if (prev && para.contextual && prev.contextual && prev.styleKey === para.styleKey) para.before = 0;
    const yTop = flow.y;
    const pageTop = flow.pageIndex;
    flowPara(flow, para, x, width);
    // қалқымалы суреттер мен жазу жолақтары
    for (const a of b.anchors || []) {
      if (!flow.page) continue;
      const pg = flow.page;
      const geo = flow.geo;
      let ax, ay;
      const hBase = a.hRel === 'page' ? 0 : a.hRel === 'margin' || a.hRel === 'column' ? geo.left : x;
      const hW = a.hRel === 'page' ? geo.W : geo.W - geo.left - geo.right;
      if (a.hAlign) ax = a.hAlign === 'center' ? hBase + (hW - a.w) / 2 : a.hAlign === 'right' ? hBase + hW - a.w : hBase;
      else ax = hBase + a.hOff;
      const vBase = a.vRel === 'page' ? 0 : a.vRel === 'margin' ? geo.top : (pageTop === flow.pageIndex ? yTop : geo.top);
      const vH = a.vRel === 'page' ? geo.H : geo.H - geo.top - geo.bottom;
      if (a.vAlign) ay = a.vAlign === 'center' ? vBase + (vH - a.h) / 2 : a.vAlign === 'bottom' ? vBase + vH - a.h : vBase;
      else ay = vBase + a.vOff;
      const ops = [];
      if (a.src) ops.push({ t: 'img', src: a.src, x: ax, y: ay, w: a.w, h: a.h, crop: a.crop });
      if (a.text) {
        const f = { y: 0, top: 0, bottom: Infinity, ops: [], paged: false, newPage() {} };
        flowBlocks(f, a.text, 0, Math.max(10, a.w - 14));
        for (const op of f.ops) ops.push(shift(op, ax + 7, ay + 3.6));
      }
      if (a.behind) pg.ops.unshift(...ops); else pg.ops.push(...ops);
    }
    prev = para;
  }
}

async function docxToPages(z, progress) {
  const { sections } = await readDocx(z, progress);
  progress(0.2, 'Беттер орналастырылуда');
  const pages = [];
  for (const s of sections) {
    const g = s.info;
    const contentW = g.W - g.left - g.right;
    const flow = {
      paged: true, ops: null, y: 0, top: g.top, bottom: g.H - g.bottom, geo: g, page: null, pageIndex: -1,
      newPage() {
        const p = new Page(g.W, g.H);
        p.geo = g; p.section = s;
        pages.push(p);
        this.page = p; this.ops = p.ops; this.y = this.top; this.pageIndex++;
      },
    };
    flow.newPage();
    flowBlocks(flow, s.blocks, g.left, contentW);
  }
  // колонтитулдар (бет нөмірі белгілі болған соң)
  pages.forEach((p, i) => {
    const g = p.geo;
    const first = pages.findIndex((q) => q.section === p.section) === i;
    const hb = (first && g.titlePg ? g.hdr.first : g.hdr.default) || (i % 2 === 1 ? g.hdr.even : null);
    const fb = (first && g.titlePg ? g.ftr.first : g.ftr.default);
    const add = (blocks, top) => {
      if (!blocks) return;
      const f = { y: 0, top: 0, bottom: Infinity, ops: [], paged: false, newPage() {}, pageNo: i + 1, page: p, geo: g, pageIndex: 0 };
      flowBlocks(f, blocks, g.left, g.W - g.left - g.right);
      const dy = top ? g.header : g.H - g.footer - f.y;
      p.ops.unshift(...f.ops.map((op) => shift(op, 0, dy)));
    };
    add(hb, true); add(fb, false);
  });
  return pages;
}

// ======================= мәтін (.txt) =======================

function txtToPages(text) {
  const g = { W: 595.28, H: 841.89, top: 56.7, bottom: 56.7, left: 70.9, right: 42.5 };
  const st = { font: 'Arial', size: 11, color: '#000' };
  const blocks = text.replace(/\r\n?/g, '\n').split('\n').map((l) => ({ runs: [{ text: l.replace(/\t/g, '    '), st }], st, after: 2 }));
  const pages = [];
  const flow = { paged: true, y: 0, top: g.top, bottom: g.H - g.bottom, ops: null, newPage() { const p = new Page(g.W, g.H); pages.push(p); this.ops = p.ops; this.y = this.top; } };
  flow.newPage();
  flowBlocks(flow, blocks, g.left, g.W - g.left - g.right);
  return pages;
}

// ======================= Excel (.xlsx, .csv) =======================

const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];

function tint(hex, t) {
  if (!t) return hex;
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const f = (c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t);
  return [f(r), f(g), f(b)].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function xColor(el, themeCols) {
  if (!el) return null;
  const rgb = attr(el, 'rgb');
  const t = num(attr(el, 'tint'), 0);
  if (rgb) return '#' + tint(rgb.slice(-6), t);
  const ix = attr(el, 'indexed');
  if (ix != null) { const i = +ix; if (i === 64 || i === 65) return null; return INDEXED[i] ? '#' + tint(INDEXED[i], t) : null; }
  const th = attr(el, 'theme');
  if (th != null && themeCols) {
    // Excel тақырып реті: lt1, dk1, lt2, dk2, accent1…
    const order = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    const c = themeCols[order[+th]];
    return c ? '#' + tint(c, t) : null;
  }
  return null;
}

async function themeColors(z, p) {
  const x = await z.xml(p);
  const out = {};
  const cs = desc(x, 'clrScheme')[0];
  if (!cs) return out;
  for (const c of cs.children) {
    const s = kid(c, 'srgbClr'), y = kid(c, 'sysClr');
    out[c.localName] = (attr(s, 'val') || attr(y, 'lastClr') || '000000').toUpperCase();
  }
  return out;
}

function excelDate(serial) {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  return new Date(ms);
}
function fmtNumber(v, code) {
  if (!code || code === 'General' || code === '@') {
    if (Number.isInteger(v)) return String(v);
    return Number(v.toPrecision(11)).toLocaleString('ru-RU', { useGrouping: false, maximumFractionDigits: 10 });
  }
  const sec = code.split(';');
  let c = v < 0 && sec[1] ? sec[1] : v === 0 && sec[2] ? sec[2] : sec[0];
  if (v < 0 && sec[1]) v = -v;
  c = c.replace(/\[[^\]]*\]/g, '').replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1').replace(/_.|\*./g, '');
  // күн/уақыт
  if (/[dmyhs]/i.test(c.replace(/General/i, '')) && !/0\.0/.test(c)) {
    const d = excelDate(v);
    const p = (n) => String(n).padStart(2, '0');
    const D = d.getUTCDate(), M = d.getUTCMonth() + 1, Y = d.getUTCFullYear(), h = d.getUTCHours(), m = d.getUTCMinutes(), s = d.getUTCSeconds();
    let out = c.toLowerCase();
    const hasTime = /h/.test(out);
    out = out.replace(/yyyy|yy|y+/, (t) => (t.length <= 2 ? p(Y % 100) : String(Y)))
      .replace(/dd/, p(D)).replace(/(^|[^d])d(?!d)/, (m0, a) => a + D)
      .replace(/hh|h/, p(h)).replace(/ss/, p(s));
    out = out.replace(/mmmm|mmm|mm|m/g, (t, off, str) => {
      const near = str.slice(Math.max(0, off - 3), off).includes(':') || str.slice(off + t.length, off + t.length + 3).includes(':');
      if (near && hasTime) return p(m);
      return t.length === 4 ? d.toLocaleString('ru-RU', { month: 'long', timeZone: 'UTC' }) : t.length === 3 ? d.toLocaleString('ru-RU', { month: 'short', timeZone: 'UTC' }) : t === 'mm' ? p(M) : String(M);
    });
    return out;
  }
  const pct = c.includes('%');
  if (pct) v *= 100;
  const dec = (c.match(/\.([0#?]+)/) || ['', ''])[1].length;
  const group = /#,##|0,0/.test(c);
  let s = Math.abs(v).toLocaleString('ru-RU', { minimumFractionDigits: (c.match(/\.(0+)/) || ['', ''])[1].length, maximumFractionDigits: dec, useGrouping: group });
  if (v < 0) s = '-' + s;
  const pre = c.match(/^[^0#?.,]*/)[0].replace(/%/g, ''), post = c.match(/[^0#?.,%]*%?[^0#?.,]*$/)[0];
  return pre + s + (pct && !post.includes('%') ? '%' : '') + post;
}

async function readXlsx(z) {
  const wbPath = 'xl/workbook.xml';
  const wb = await z.xml(wbPath);
  if (!wb) throw new Error('Excel кітабы оқылмады');
  const rels = await z.rels(wbPath);
  const themeRel = [...rels.values()].find((r) => r.type.endsWith('/theme'));
  const themeCols = themeRel ? await themeColors(z, themeRel.target) : {};
  const ssRel = [...rels.values()].find((r) => r.type.endsWith('/sharedStrings'));
  const shared = [];
  if (ssRel) {
    const ss = await z.xml(ssRel.target);
    for (const si of kids(ss, 'si')) {
      const runs = kids(si, 'r');
      shared.push(runs.length ? runs.map((r) => kid(r, 't')?.textContent || '').join('') : kid(si, 't')?.textContent || '');
    }
  }
  const stRel = [...rels.values()].find((r) => r.type.endsWith('/styles'));
  const sx = stRel ? await z.xml(stRel.target) : null;
  const numFmts = new Map([[0, 'General'], [1, '0'], [2, '0.00'], [3, '#,##0'], [4, '#,##0.00'], [9, '0%'], [10, '0.00%'], [11, '0.00E+00'], [14, 'dd.mm.yyyy'], [15, 'd-mmm-yy'], [16, 'd-mmm'], [17, 'mmm-yy'],
    [18, 'h:mm AM/PM'], [19, 'h:mm:ss AM/PM'], [20, 'hh:mm'], [21, 'hh:mm:ss'], [22, 'dd.mm.yyyy hh:mm'], [37, '#,##0 ;(#,##0)'], [38, '#,##0 ;(#,##0)'], [39, '#,##0.00;(#,##0.00)'], [40, '#,##0.00;(#,##0.00)'], [45, 'mm:ss'], [46, '[h]:mm:ss'], [47, 'mm:ss.0'], [49, '@']]);
  for (const f of kids(kid(sx, 'numFmts'), 'numFmt')) numFmts.set(+attr(f, 'numFmtId'), attr(f, 'formatCode'));
  const fonts = kids(kid(sx, 'fonts'), 'font').map((f) => ({
    size: num(attr(kid(f, 'sz'), 'val'), 11), b: onOff(kid(f, 'b')) || false, i: onOff(kid(f, 'i')) || false, u: !!kid(f, 'u'), strike: onOff(kid(f, 'strike')) || false,
    font: attr(kid(f, 'name'), 'val') || 'Calibri', color: xColor(kid(f, 'color'), themeCols) || '#000000',
  }));
  const fills = kids(kid(sx, 'fills'), 'fill').map((f) => {
    const pf = kid(f, 'patternFill');
    if (pf && attr(pf, 'patternType') && attr(pf, 'patternType') !== 'none') return xColor(kid(pf, 'fgColor'), themeCols) || (attr(pf, 'patternType') === 'solid' ? null : null);
    const gf = kid(f, 'gradientFill');
    if (gf) return xColor(kid(kids(gf, 'stop')[0], 'color'), themeCols);
    return null;
  });
  const borders = kids(kid(sx, 'borders'), 'border').map((b) => {
    const o = {};
    for (const s of ['left', 'right', 'top', 'bottom']) {
      const e = kid(b, s);
      const style = attr(e, 'style');
      if (style && style !== 'none') o[s] = { w: /thick/.test(style) ? 2 : /medium/.test(style) ? 1.2 : /hair/.test(style) ? 0.3 : 0.6, color: xColor(kid(e, 'color'), themeCols) || '#000000', dash: /dash|dot/i.test(style) };
    }
    return o;
  });
  const xfs = kids(kid(sx, 'cellXfs'), 'xf').map((x) => {
    const al = kid(x, 'alignment');
    return {
      fmt: numFmts.get(num(attr(x, 'numFmtId'), 0)) || 'General', font: fonts[num(attr(x, 'fontId'), 0)] || fonts[0], fill: fills[num(attr(x, 'fillId'), 0)] || null,
      border: borders[num(attr(x, 'borderId'), 0)] || {}, h: attr(al, 'horizontal'), v: attr(al, 'vertical') || 'bottom', wrap: attr(al, 'wrapText') === '1' || attr(al, 'wrapText') === 'true',
      rot: num(attr(al, 'textRotation'), 0), indent: num(attr(al, 'indent'), 0),
    };
  });
  const defFont = fonts[0] || { size: 11, font: 'Calibri', color: '#000' };
  const sheets = [];
  for (const s of desc(wb, 'sheet')) {
    if (attr(s, 'state') === 'hidden' || attr(s, 'state') === 'veryHidden') continue;
    const r = rels.get(relId(s));
    if (!r) continue;
    const x = await z.xml(r.target);
    if (!x) continue;
    sheets.push(readSheet(x, attr(s, 'name'), shared, xfs, defFont));
  }
  return sheets;
}

const colIdx = (ref) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };
function parseRef(ref) { const m = /^([A-Z]+)(\d+)$/.exec(ref); return m ? { c: colIdx(m[1]), r: +m[2] - 1 } : null; }

function readSheet(x, name, shared, xfs, defFont) {
  const fmtPr = kid(x, 'sheetFormatPr');
  const defH = num(attr(fmtPr, 'defaultRowHeight'), 15);
  const charW = defFont.size * 0.55 * 0.96;   // бір таңбаның шамамен ені (пункт)
  const defW = num(attr(fmtPr, 'defaultColWidth'), num(attr(fmtPr, 'baseColWidth'), 8) + 0.71) * charW + 2;
  const colW = [], hiddenC = new Set();
  for (const c of kids(kid(x, 'cols'), 'col')) {
    const w = num(attr(c, 'width'), null);
    for (let i = +attr(c, 'min') - 1; i <= +attr(c, 'max') - 1 && i < 2000; i++) {
      if (attr(c, 'hidden') === '1') hiddenC.add(i);
      if (w != null) colW[i] = w * charW + 2;
    }
  }
  const cells = new Map(), rowH = [], hiddenR = new Set();
  let maxR = -1, maxC = -1;
  for (const row of kids(kid(x, 'sheetData'), 'row')) {
    const ri = +attr(row, 'r') - 1;
    if (attr(row, 'hidden') === '1') hiddenR.add(ri);
    const ht = num(attr(row, 'ht'), null);
    if (ht != null && attr(row, 'customHeight') === '1') rowH[ri] = ht;
    else if (ht != null) rowH[ri] = ht;
    let ci = -1;
    for (const c of kids(row, 'c')) {
      const ref = attr(c, 'r');
      ci = ref ? colIdx(ref) : ci + 1;
      const t = attr(c, 't'), s = num(attr(c, 's'), 0), v = kid(c, 'v')?.textContent;
      const xf = xfs[s] || xfs[0];
      let text = '', isNum = false;
      if (t === 's') text = shared[+v] ?? '';
      else if (t === 'inlineStr') text = desc(kid(c, 'is'), 't').map((e) => e.textContent).join('');
      else if (t === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
      else if (t === 'e' || t === 'str') text = v ?? '';
      else if (v != null && v !== '') { const n = Number(v); if (Number.isFinite(n)) { text = fmtNumber(n, xf?.fmt); isNum = true; } else text = v; }
      const hasStyle = xf && (xf.fill || Object.keys(xf.border).length);
      if (!text && !hasStyle) continue;
      cells.set(ri * 20000 + ci, { text, isNum, xf });
      if (text || hasStyle) { maxR = Math.max(maxR, ri); maxC = Math.max(maxC, ci); }
    }
  }
  const merges = kids(kid(x, 'mergeCells'), 'mergeCell').map((m) => {
    const [a, b] = (attr(m, 'ref') || '').split(':').map(parseRef);
    return a && b ? { r0: a.r, c0: a.c, r1: b.r, c1: b.c } : null;
  }).filter(Boolean);
  for (const m of merges) { maxR = Math.max(maxR, m.r1); maxC = Math.max(maxC, m.c1); }
  const land = attr(kid(x, 'pageSetup'), 'orientation') === 'landscape';
  const gridOn = attr(kid(kid(x, 'sheetViews'), 'sheetView'), 'showGridLines') !== '0';
  return { name, cells, merges, maxR, maxC, colW: (i) => (hiddenC.has(i) ? 0 : colW[i] ?? defW), rowH: (i) => (hiddenR.has(i) ? 0 : rowH[i] ?? defH), land, gridOn };
}

function csvSheet(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const font = { size: 10, font: 'Arial', color: '#000000' };
  const xf = { fmt: 'General', font, fill: null, border: {}, v: 'bottom' };
  const cells = new Map();
  let maxC = -1;
  rows.forEach((r, ri) => r.forEach((t, ci) => { if (t) { const isNum = /^-?\d+([.,]\d+)?$/.test(t.trim()); cells.set(ri * 20000 + ci, { text: t, isNum, xf: { ...xf, font: ri === 0 ? { ...font, b: true } : font } }); maxC = Math.max(maxC, ci); } }));
  const widths = [];
  rows.forEach((r) => r.forEach((t, ci) => { widths[ci] = Math.max(widths[ci] || 30, Math.min(220, measure(t, font) + 8)); }));
  return { name: 'CSV', cells, merges: [], maxR: rows.length - 1, maxC, colW: (i) => widths[i] || 50, rowH: () => 15, land: false, gridOn: true, forceGrid: true };
}

function sheetToPages(sh) {
  if (sh.maxR < 0 || sh.maxC < 0) return [];
  const pages = [];
  const ncol = sh.maxC + 1, nrow = sh.maxR + 1;
  const cx = [0];
  for (let c = 0; c < ncol; c++) cx.push(cx[c] + sh.colW(c));
  const totalW = cx[ncol];
  const margin = 36;
  const portrait = { W: 595.28, H: 841.89 }, landscape = { W: 841.89, H: 595.28 };
  const P = sh.land || totalW > portrait.W - 2 * margin ? landscape : portrait;
  const k = Math.min(1, (P.W - 2 * margin) / totalW);
  const anyBorder = [...sh.cells.values()].some((c) => Object.keys(c.xf?.border || {}).length);
  const drawGrid = sh.forceGrid || !anyBorder;
  const mergeAt = new Map(), covered = new Set();
  for (const m of sh.merges) {
    mergeAt.set(m.r0 * 20000 + m.c0, m);
    for (let r = m.r0; r <= m.r1; r++) for (let c = m.c0; c <= m.c1; c++) if (r !== m.r0 || c !== m.c0) covered.add(r * 20000 + c);
  }
  let r = 0;
  while (r < nrow) {
    const page = new Page(P.W, P.H);
    pages.push(page);
    const ops = page.ops;
    let y = margin;
    const startR = r;
    const rowsY = [];
    while (r < nrow) {
      const h = sh.rowH(r) * k;
      if (y + h > P.H - margin && r > startR) break;
      rowsY[r] = y; y += h; r++;
    }
    const endR = r;
    const X = (c) => margin + cx[c] * k;
    // фон, мәтін
    for (let ri = startR; ri < endR; ri++) {
      const rh = sh.rowH(ri) * k;
      if (!rh) continue;
      for (let ci = 0; ci < ncol; ci++) {
        const key = ri * 20000 + ci;
        if (covered.has(key)) continue;
        const cell = sh.cells.get(key);
        const m = mergeAt.get(key);
        const x0 = X(ci), y0 = rowsY[ri];
        let w = sh.colW(ci) * k, h = rh;
        if (m) { w = X(m.c1 + 1) - x0; h = 0; for (let q = m.r0; q <= m.r1; q++) h += (q < endR ? sh.rowH(q) * k : 0); }
        if (!w) continue;
        if (cell?.xf?.fill) ops.push({ t: 'rect', x: x0, y: y0, w, h, fill: cell.xf.fill });
        if (drawGrid) ops.push({ t: 'rect', x: x0, y: y0, w, h, stroke: '#C8CDD3', lw: 0.4 });
        if (!cell?.text) continue;
        const f = cell.xf.font || { size: 11, font: 'Calibri' };
        const st = { font: f.font, size: f.size * k, b: f.b, i: f.i, u: f.u, strike: f.strike, color: f.color };
        const align = cell.xf.h === 'center' || cell.xf.h === 'centerContinuous' ? 'center' : cell.xf.h === 'right' ? 'right' : cell.xf.h === 'left' ? 'left' : cell.isNum ? 'right' : 'left';
        const pad = 2.2 * k + (cell.xf.indent || 0) * 9 * k;
        // сыймаса — оң жақтағы бос ұяшықтарға шығады (Excel-дегідей), тасымалданбаса
        let availW = w - 2 * pad, clipW = w;
        if (!cell.xf.wrap && !m && align === 'left') {
          let cc = ci + 1;
          const tw = measure(cell.text, st);
          while (tw > availW && cc < ncol && !sh.cells.get(ri * 20000 + cc)?.text && !covered.has(ri * 20000 + cc)) { availW += sh.colW(cc) * k; clipW += sh.colW(cc) * k; cc++; }
        }
        const para = { runs: [{ text: cell.wrapText ?? cell.text, st }], align, st, lineFactor: 1.2 };
        if (!cell.xf.wrap) para.runs = cell.text.split('\n').flatMap((t, i) => (i ? [{ br: true, st }, { text: t, st }] : [{ text: t, st }]));
        const lines = layoutPara(para, cell.xf.wrap ? Math.max(4, availW) : 1e6);
        para._lines = lines;
        const th = lines.reduce((a, l) => a + l.h, 0);
        let ty = y0 + (cell.xf.v === 'top' ? 1 : cell.xf.v === 'center' ? (h - th) / 2 : h - th - 1);
        const lw = cell.xf.wrap ? availW : (align === 'left' ? availW : w - 2 * pad);
        const clip = { x: x0, y: y0, w: clipW, h };
        for (const l of lines) { emitLine(ops, para, l, x0 + pad, ty, lw, { clip }); ty += l.h; }
      }
    }
    // жиектер
    for (let ri = startR; ri < endR; ri++) {
      for (let ci = 0; ci < ncol; ci++) {
        const key = ri * 20000 + ci;
        if (covered.has(key)) continue;
        const b = sh.cells.get(key)?.xf?.border;
        if (!b) continue;
        const m = mergeAt.get(key);
        const x0 = X(ci), y0 = rowsY[ri];
        const x1 = m ? X(m.c1 + 1) : X(ci + 1);
        let y1 = y0 + sh.rowH(ri) * k;
        if (m) { y1 = y0; for (let q = m.r0; q <= m.r1 && q < endR; q++) y1 += sh.rowH(q) * k; }
        const L = (s, a, c, d, e2) => { if (s) ops.push({ t: 'line', x1: a, y1: c, x2: d, y2: e2, color: s.color, lw: s.w * Math.max(0.6, k), dash: s.dash ? [2, 1.5] : null }); };
        L(b.top, x0, y0, x1, y0); L(b.bottom, x0, y1, x1, y1); L(b.left, x0, y0, x0, y1); L(b.right, x1, y0, x1, y1);
        // біріккен ұяшықтың оң/астыңғы жиегі соңғы ұяшықта жазылған болуы мүмкін
        if (m) {
          const br = sh.cells.get(m.r1 * 20000 + m.c1)?.xf?.border;
          if (br) { L(br.right, x1, y0, x1, y1); L(br.bottom, x0, y1, x1, y1); }
        }
      }
    }
  }
  return pages;
}

// ======================= PowerPoint (.pptx) =======================

function hslAdjust(hex, mods) {
  let r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  for (const [k, v] of mods) {
    if (k === 'shade') { r *= v; g *= v; b *= v; }
    if (k === 'tint') { r = 1 - (1 - r) * v; g = 1 - (1 - g) * v; b = 1 - (1 - b) * v; }
  }
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0, l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  for (const [k, v] of mods) { if (k === 'lumMod') l *= v; if (k === 'lumOff') l += v; if (k === 'satMod') s *= v; }
  l = Math.max(0, Math.min(1, l)); s = Math.max(0, Math.min(1, s));
  const hue = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  let R, G, Bc;
  if (s === 0) R = G = Bc = l;
  else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; R = hue(p, q, h + 1 / 3); G = hue(p, q, h); Bc = hue(p, q, h - 1 / 3); }
  return [R, G, Bc].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function readPptx(z, progress) {
  const presPath = 'ppt/presentation.xml';
  const pres = await z.xml(presPath);
  if (!pres) throw new Error('PowerPoint файлы оқылмады');
  const sz = kid(pres, 'sldSz');
  const W = num(attr(sz, 'cx'), 12192000) * EMU, H = num(attr(sz, 'cy'), 6858000) * EMU;
  const prels = await z.rels(presPath);
  const images = imageCache(z);
  const masters = new Map();

  async function part(p) {
    const x = await z.xml(p);
    return x ? { x, rels: await z.rels(p), path: p } : null;
  }
  async function masterInfo(p) {
    if (masters.has(p)) return masters.get(p);
    const m = await part(p);
    const themeRel = [...m.rels.values()].find((r) => r.type.endsWith('/theme'));
    const theme = themeRel ? await themeColors(z, themeRel.target) : {};
    const tx = themeRel ? await z.xml(themeRel.target) : null;
    const fonts = { major: attr(kid(desc(tx, 'majorFont')[0], 'latin'), 'typeface') || 'Calibri', minor: attr(kid(desc(tx, 'minorFont')[0], 'latin'), 'typeface') || 'Calibri' };
    const clrMap = {};
    const cm = kid(m.x, 'clrMap');
    if (cm) for (const a of cm.attributes) clrMap[a.localName] = a.value;
    const info = { ...m, theme, clrMap, fonts, txStyles: kid(m.x, 'txStyles') };
    masters.set(p, info);
    return info;
  }

  const slides = [];
  const ids = kids(kid(pres, 'sldIdLst'), 'sldId');
  for (let si = 0; si < ids.length; si++) {
    progress(0.05 + 0.3 * (si / ids.length), `${si + 1}/${ids.length} слайд оқылуда`);
    const r = prels.get(relId(ids[si]));
    if (!r) continue;
    const slide = await part(r.target);
    if (!slide) continue;
    if (attr(slide.x, 'show') === '0') continue;
    const layRel = [...slide.rels.values()].find((q) => q.type.endsWith('/slideLayout'));
    const layout = layRel ? await part(layRel.target) : null;
    const mRel = layout && [...layout.rels.values()].find((q) => q.type.endsWith('/slideMaster'));
    const master = mRel ? await masterInfo(mRel.target) : { theme: {}, clrMap: {}, fonts: { major: 'Calibri', minor: 'Calibri' }, x: null, rels: new Map() };
    slides.push({ slide, layout, master });
  }
  return { W, H, slides, images };
}

function pptxPage(W, H, { slide, layout, master }) {
  const page = new Page(W, H);
  const ops = page.ops;
  const mapClr = (v) => { const m = master.clrMap[v]; return m || ({ tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[v] || v); };
  const color = (el, ph) => {
    if (!el) return null;
    let c = null, mods = [];
    const s = kid(el, 'srgbClr') || kid(el, 'scrgbClr') || kid(el, 'schemeClr') || kid(el, 'sysClr') || kid(el, 'prstClr');
    if (!s) return null;
    if (s.localName === 'srgbClr') c = attr(s, 'val');
    else if (s.localName === 'sysClr') c = attr(s, 'lastClr') || '000000';
    else if (s.localName === 'prstClr') c = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00', gray: '808080' }[attr(s, 'val')] || '000000';
    else if (s.localName === 'scrgbClr') c = [attr(s, 'r'), attr(s, 'g'), attr(s, 'b')].map((v) => Math.round(num(v, 0) / 1e5 * 255).toString(16).padStart(2, '0')).join('');
    else { const v = attr(s, 'val'); c = v === 'phClr' ? ph : master.theme[mapClr(v)]; }
    if (!c) return null;
    for (const m of s.children) { const v = num(attr(m, 'val'), 0) / 1e5; mods.push([m.localName, v]); }
    let alpha = 1;
    for (const [k, v] of mods) if (k === 'alpha') alpha = v;
    const hex = mods.length ? hslAdjust(c.toUpperCase(), mods) : c.toUpperCase();
    if (alpha < 0.999) { const n = parseInt(hex, 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`; }
    return '#' + hex;
  };
  const fillOf = (spPr, styleRef) => {
    if (!spPr) return undefined;
    if (kid(spPr, 'noFill')) return null;
    const sf = kid(spPr, 'solidFill');
    if (sf) return { color: color(sf) };
    const gf = kid(spPr, 'gradFill');
    if (gf) { const stops = desc(gf, 'gs'); return { color: color(stops[Math.floor(stops.length / 2)] || stops[0]) }; }
    const bf = kid(spPr, 'blipFill');
    if (bf) return { blip: bf };
    if (kid(spPr, 'grpFill')) return undefined;
    return undefined;
  };
  const resolveImg = (blip, rels) => { const r = rels.get(attr(blip, 'embed')); return r && !r.external ? r.target : null; };

  // фон
  const bgOf = (p) => {
    const bg = path(p?.x, 'cSld', 'bg');
    if (!bg) return undefined;
    const pr = kid(bg, 'bgPr');
    if (pr) { const f = fillOf(pr); if (f?.blip) return { img: resolveImg(kid(f.blip, 'blip'), p.rels) }; if (f?.color) return { color: f.color }; }
    const ref = kid(bg, 'bgRef');
    if (ref) { const c = color(ref); if (c) return { color: c }; }
    return undefined;
  };
  const bg = bgOf(slide) ?? bgOf(layout) ?? bgOf(master) ?? { color: '#FFFFFF' };
  page.bg = bg.color || '#FFFFFF';
  if (bg.img) ops.push({ t: 'img', src: bg.img, x: 0, y: 0, w: W, h: H });

  // толтырғыштар (placeholder): макет пен шебердегі орны және мәтін стилі
  const phKey = (sp) => {
    const ph = desc(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr') || kid(sp, 'nvGraphicFramePr') || sp, 'ph')[0];
    if (!ph) return null;
    return { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') };
  };
  const findPh = (p, key) => {
    if (!p || !key) return null;
    const all = desc(path(p.x, 'cSld', 'spTree'), 'sp');
    const norm = (t) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t);
    return all.find((s) => { const k = phKey(s); return k && key.idx != null && k.idx === key.idx; })
      || all.find((s) => { const k = phKey(s); return k && norm(k.type) === norm(key.type); }) || null;
  };
  const xfrmOf = (sp) => {
    const x = kid(kid(sp, 'spPr') || kid(sp, 'grpSpPr'), 'xfrm') || kid(sp, 'xfrm');
    if (!x) return null;
    const off = kid(x, 'off'), ext = kid(x, 'ext');
    if (!off || !ext) return null;
    return { x: num(attr(off, 'x'), 0) * EMU, y: num(attr(off, 'y'), 0) * EMU, w: num(attr(ext, 'cx'), 0) * EMU, h: num(attr(ext, 'cy'), 0) * EMU, rot: num(attr(x, 'rot'), 0) / 60000 };
  };

  function lvlProps(listEl, lvl) {
    if (!listEl) return null;
    return kid(listEl, `lvl${lvl + 1}pPr`);
  }
  function textStyleChain(key, sp, src) {
    // мастер мәтін стилі → мастер толтырғышы → макет толтырғышы → пішіннің өзі
    const out = [];
    const ts = master.txStyles;
    const t = key?.type;
    const kind = !key ? 'other' : t === 'title' || t === 'ctrTitle' ? 'title' : ['body', 'subTitle', 'obj', undefined, null].includes(t) || t === 'body' ? 'body' : 'other';
    if (ts) out.push(kid(ts, kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle'));
    if (key) {
      const mph = findPh(master, key);
      if (mph) out.push(path(mph, 'txBody', 'lstStyle'));
      if (src !== layout) { const lph = findPh(layout, key); if (lph) out.push(path(lph, 'txBody', 'lstStyle')); }
    }
    out.push(path(sp, 'txBody', 'lstStyle'));
    return out.filter(Boolean);
  }
  const bodyPrChain = (key, sp, src) => {
    const out = [];
    if (key) { const m = findPh(master, key); if (m) out.push(path(m, 'txBody', 'bodyPr')); if (src !== layout) { const l = findPh(layout, key); if (l) out.push(path(l, 'txBody', 'bodyPr')); } }
    out.push(path(sp, 'txBody', 'bodyPr'));
    return out.filter(Boolean);
  };

  function runStyle(st, rPr, fontRefColor) {
    if (!rPr) return st;
    st = { ...st };
    const sz = num(attr(rPr, 'sz'));
    if (sz) st.size = sz / 100;
    const b = attr(rPr, 'b'), i = attr(rPr, 'i'), u = attr(rPr, 'u'), strike = attr(rPr, 'strike');
    if (b != null) st.b = b === '1' || b === 'true';
    if (i != null) st.i = i === '1' || i === 'true';
    if (u != null) st.u = u !== 'none';
    if (strike != null) st.strike = strike !== 'noStrike';
    const f = kid(rPr, 'solidFill');
    if (f) st.color = color(f) || st.color;
    const lat = kid(rPr, 'latin')?.getAttribute('typeface') || kid(rPr, 'cs')?.getAttribute('typeface');
    if (lat) st.font = lat === '+mj-lt' ? master.fonts.major : lat === '+mn-lt' ? master.fonts.minor : lat;
    const base = num(attr(rPr, 'baseline'), 0);
    if (base > 0) st.va = 'superscript'; else if (base < 0) st.va = 'subscript';
    const cap = attr(rPr, 'cap');
    if (cap === 'all') st.caps = true;
    return st;
  }

  function textBody(sp, src, key, box, defColor) {
    const tb = kid(sp, 'txBody');
    if (!tb) return;
    const paras = kids(tb, 'p');
    if (!paras.length || !paras.some((p) => desc(p, 't').some((t) => t.textContent))) return;
    const chain = textStyleChain(key, sp, src);
    const bodies = bodyPrChain(key, sp, src);
    const bp = (name, d) => { for (let i = bodies.length - 1; i >= 0; i--) { const v = attr(bodies[i], name); if (v != null) return v; } return d; };
    const ins = { l: num(bp('lIns'), 91440) * EMU, r: num(bp('rIns'), 91440) * EMU, t: num(bp('tIns'), 45720) * EMU, b: num(bp('bIns'), 45720) * EMU };
    const anchor = bp('anchor', key?.type === 'title' || key?.type === 'ctrTitle' ? 'ctr' : 't');
    const wrapNone = bp('wrap', 'square') === 'none';
    const bodyPr = kid(tb, 'bodyPr');
    const nf = kid(bodyPr, 'normAutofit');
    const scale = nf ? num(attr(nf, 'fontScale'), 100000) / 1e5 : 1;
    const lnRed = nf ? num(attr(nf, 'lnSpcReduction'), 0) / 1e5 : 0;
    const vert = attr(bodyPr, 'vert');
    const width = Math.max(4, (wrapNone ? 5000 : box.w) - ins.l - ins.r);
    const blocks = [];
    for (const p of paras) {
      const pPr = kid(p, 'pPr');
      const lvl = num(attr(pPr, 'lvl'), 0);
      let st = { font: key?.type === 'title' || key?.type === 'ctrTitle' ? master.fonts.major : master.fonts.minor, size: 18, color: defColor || color(kid(path(master.txStyles, 'otherStyle', 'lvl1pPr', 'defRPr'), 'solidFill')) || '#000000' };
      let align = 'left', marL = 0, indent = 0, bullet = null, lnSpc = null, spcBef = 0, spcAft = 0, buNone = false;
      const props = [...chain.map((c) => lvlProps(c, lvl)), pPr].filter(Boolean);
      for (const pr of props) {
        const a = attr(pr, 'algn');
        if (a) align = a === 'ctr' ? 'center' : a === 'r' ? 'right' : a === 'just' || a === 'dist' ? 'justify' : 'left';
        if (attr(pr, 'marL') != null) marL = num(attr(pr, 'marL'), 0) * EMU;
        if (attr(pr, 'indent') != null) indent = num(attr(pr, 'indent'), 0) * EMU;
        if (kid(pr, 'buNone')) { buNone = true; bullet = null; }
        const bc = kid(pr, 'buChar');
        if (bc) { bullet = { ch: attr(bc, 'char') || '•' }; buNone = false; }
        const ba = kid(pr, 'buAutoNum');
        if (ba) { bullet = { auto: attr(ba, 'type') || 'arabicPeriod', start: num(attr(ba, 'startAt'), 1) }; buNone = false; }
        const bclr = kid(pr, 'buClr');
        if (bclr && bullet) bullet.color = color(bclr);
        const ls = kid(pr, 'lnSpc');
        if (ls) { const pct = kid(ls, 'spcPct'), pts = kid(ls, 'spcPts'); lnSpc = pct ? { rule: 'auto', v: num(attr(pct, 'val'), 100000) / 1e5 } : pts ? { rule: 'exact', v: num(attr(pts, 'val'), 0) / 100 } : lnSpc; }
        const sb = kid(pr, 'spcBef'), sa = kid(pr, 'spcAft');
        if (sb) { const pt = kid(sb, 'spcPts'), pc = kid(sb, 'spcPct'); spcBef = pt ? num(attr(pt, 'val'), 0) / 100 : pc ? 'pct' + num(attr(pc, 'val'), 0) / 1e5 : spcBef; }
        if (sa) { const pt = kid(sa, 'spcPts'), pc = kid(sa, 'spcPct'); spcAft = pt ? num(attr(pt, 'val'), 0) / 100 : pc ? 'pct' + num(attr(pc, 'val'), 0) / 1e5 : spcAft; }
        st = runStyle(st, kid(pr, 'defRPr'));
      }
      const runs = [];
      let firstSt = null;
      for (const r of p.children) {
        if (r.localName === 'r' || r.localName === 'fld') {
          let rs = runStyle(st, kid(r, 'rPr'));
          rs = { ...rs, size: rs.size * scale };
          let t = kid(r, 't')?.textContent || '';
          if (rs.caps) t = t.toUpperCase();
          if (t) { runs.push({ text: t, st: rs }); firstSt ||= rs; }
        } else if (r.localName === 'br') runs.push({ br: true, st: runStyle(st, kid(r, 'rPr')) });
      }
      const endSt = { ...runStyle(st, kid(p, 'endParaRPr')) };
      endSt.size *= scale;
      const pst = { ...st, size: st.size * scale };
      const para = { runs, align, indL: marL, indFirst: indent, st: firstSt || endSt, line: lnSpc ? (lnSpc.rule === 'auto' ? { rule: 'auto', v: Math.max(0.5, lnSpc.v - lnRed) } : lnSpc) : (lnRed ? { rule: 'auto', v: 1 - lnRed } : null), lineFactor: 1.2 };
      const sizeRef = (firstSt || endSt).size;
      para.before = typeof spcBef === 'string' ? sizeRef * 1.2 * parseFloat(spcBef.slice(3)) : spcBef;
      para.after = typeof spcAft === 'string' ? sizeRef * 1.2 * parseFloat(spcAft.slice(3)) : spcAft;
      if (bullet && !buNone && runs.some((r) => r.text?.trim())) {
        let text = bullet.ch;
        if (bullet.auto) {
          const prevCount = blocks.filter((b) => b._auto === bullet.auto && b._lvl === lvl).length;
          const n = bullet.start + prevCount;
          text = /alphaLc/.test(bullet.auto) ? letters(n, false) : /alphaUc/.test(bullet.auto) ? letters(n, true) : /romanLc/.test(bullet.auto) ? romanize(n, false) : /romanUc/.test(bullet.auto) ? romanize(n, true) : String(n);
          text += /Paren[RB]?$/.test(bullet.auto) ? ')' : '.';
          para._auto = bullet.auto; para._lvl = lvl;
        }
        if (BULLETS[text]) text = BULLETS[text];
        else if (text.charCodeAt(0) >= 0xf000) text = '•';
        para.label = { text, st: { ...(firstSt || pst), color: bullet.color || (firstSt || pst).color, u: false } };
      }
      void pst;
      blocks.push(para);
    }
    // орналастыру
    const f = { y: 0, top: 0, bottom: Infinity, ops: [], paged: false, newPage() {} };
    for (const b of blocks) { flowPara(f, b, 0, width); }
    let dy = box.y + ins.t;
    if (anchor === 'ctr') dy = box.y + (box.h - f.y) / 2;
    else if (anchor === 'b') dy = box.y + box.h - ins.b - f.y;
    let dx = box.x + ins.l;
    if (wrapNone) { const maxW = Math.max(0, ...f.ops.filter((o) => o.t === 'text').map((o) => o.x + o.w)); const algn = blocks[0]?.align; if (algn === 'center') dx = box.x + (box.w - maxW) / 2; }
    const extra = box.rot ? { rot: box.rot, rc: { x: box.x, y: box.y, w: box.w, h: box.h } } : {};
    if (vert === 'vert' || vert === 'vert270') extra.rot = (extra.rot || 0) + (vert === 'vert' ? 90 : 270), extra.rc = { x: box.x, y: box.y, w: box.w, h: box.h };
    for (const op of f.ops) ops.push({ ...shift(op, dx, dy), ...extra });
  }

  function drawShape(sp, src, tf, inherit) {
    const ln = sp.localName;
    if (ln === 'grpSp') {
      const x = desc(kid(sp, 'grpSpPr'), 'xfrm')[0];
      let inner = tf;
      if (x) {
        const off = kid(x, 'off'), ext = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt');
        const o = { x: num(attr(off, 'x'), 0), y: num(attr(off, 'y'), 0), w: num(attr(ext, 'cx'), 1), h: num(attr(ext, 'cy'), 1) };
        const c = { x: num(attr(co, 'x'), o.x), y: num(attr(co, 'y'), o.y), w: num(attr(ce, 'cx'), o.w) || 1, h: num(attr(ce, 'cy'), o.h) || 1 };
        inner = (r) => tf({ x: (o.x + (r.x / EMU - c.x) * (o.w / c.w)) * EMU, y: (o.y + (r.y / EMU - c.y) * (o.h / c.h)) * EMU, w: r.w * (o.w / c.w), h: r.h * (o.h / c.h), rot: r.rot });
      }
      for (const ch of sp.children) drawShape(ch, src, inner, inherit);
      return;
    }
    if (ln === 'AlternateContent') { const ch = kid(sp, 'Choice') || kid(sp, 'Fallback'); if (ch) for (const c of ch.children) drawShape(c, src, tf, inherit); return; }
    if (!['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(ln)) return;
    const key = phKey(sp);
    if (inherit && key) return;   // шебер/макеттің толтырғыштары слайдта көрінбейді
    let xf = ln === 'graphicFrame' ? (() => { const x = kid(sp, 'xfrm'); if (!x) return null; const off = kid(x, 'off'), ext = kid(x, 'ext'); return { x: num(attr(off, 'x'), 0) * EMU, y: num(attr(off, 'y'), 0) * EMU, w: num(attr(ext, 'cx'), 0) * EMU, h: num(attr(ext, 'cy'), 0) * EMU, rot: 0 }; })() : xfrmOf(sp);
    if (!xf && key) {
      const lph = src !== layout ? findPh(layout, key) : null;
      const mph = findPh(master, key);
      xf = (lph && xfrmOf(lph)) || (mph && xfrmOf(mph));
    }
    if (!xf) return;
    const box = tf(xf);
    box.rot = xf.rot || 0;
    const extra = box.rot ? { rot: box.rot, rc: { x: box.x, y: box.y, w: box.w, h: box.h } } : {};
    const rels = src.rels;
    if (ln === 'pic') {
      const blip = desc(sp, 'blip')[0];
      const img = blip && resolveImg(blip, rels);
      const sr = desc(sp, 'srcRect')[0];
      const crop = sr ? { l: num(attr(sr, 'l'), 0) / 1e5, t: num(attr(sr, 't'), 0) / 1e5, r: num(attr(sr, 'r'), 0) / 1e5, b: num(attr(sr, 'b'), 0) / 1e5 } : null;
      if (img) ops.push({ t: 'img', src: img, x: box.x, y: box.y, w: box.w, h: box.h, crop, ...extra });
      return;
    }
    if (ln === 'graphicFrame') {
      const tbl = desc(sp, 'tbl')[0];
      if (tbl) drawTable(tbl, box, src);
      return;
    }
    const spPr = kid(sp, 'spPr');
    const style = kid(sp, 'style');
    const geom = attr(kid(spPr, 'prstGeom'), 'prst') || (kid(spPr, 'custGeom') ? 'rect' : null);
    let fill = fillOf(spPr);
    if (fill === undefined && style) { const fr = kid(style, 'fillRef'); if (fr && num(attr(fr, 'idx'), 0) > 0) fill = { color: color(fr) }; }
    if (fill === undefined && key) { const lph = findPh(layout, key); fill = lph ? fillOf(kid(lph, 'spPr')) : undefined; }
    const lnEl = kid(spPr, 'ln');
    let stroke = null, lw = 0.75;
    if (lnEl) {
      if (!kid(lnEl, 'noFill')) { stroke = color(kid(lnEl, 'solidFill')) || null; lw = num(attr(lnEl, 'w'), 9525) * EMU; }
      if (!stroke && !kid(lnEl, 'noFill') && style) { const lr = kid(style, 'lnRef'); if (lr && num(attr(lr, 'idx'), 0) > 0) stroke = color(lr); }
    } else if (style) { const lr = kid(style, 'lnRef'); if (lr && num(attr(lr, 'idx'), 0) > 0) stroke = color(lr); }
    const isLine = ln === 'cxnSp' || /line|connector/i.test(geom || '');
    if (isLine) {
      if (stroke || ln === 'cxnSp') {
        const xfEl = desc(spPr, 'xfrm')[0];
        const fh = attr(xfEl, 'flipH') === '1', fv = attr(xfEl, 'flipV') === '1';
        ops.push({ t: 'line', x1: fh ? box.x + box.w : box.x, y1: fv ? box.y + box.h : box.y, x2: fh ? box.x : box.x + box.w, y2: fv ? box.y : box.y + box.h, color: stroke || '#000', lw: Math.max(0.5, lw), ...extra });
      }
    } else if (geom || fill) {
      if (fill?.blip) { const img = resolveImg(kid(fill.blip, 'blip'), rels); if (img) ops.push({ t: 'img', src: img, x: box.x, y: box.y, w: box.w, h: box.h, ...extra }); }
      const shape = /ellipse|oval|circle/i.test(geom || '') ? 'ellipse' : /roundRect/i.test(geom || '') ? 'round' : /triangle/i.test(geom || '') ? 'triangle' : 'rect';
      if ((fill && fill.color) || stroke) ops.push({ t: 'rect', shape, x: box.x, y: box.y, w: box.w, h: box.h, fill: fill?.color || null, stroke, lw: Math.max(0.5, lw), ...extra });
    }
    const fontRef = style && kid(style, 'fontRef');
    textBody(sp, src, key, box, fontRef ? color(fontRef) : null);
  }

  function drawTable(tbl, box, src) {
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => num(attr(g, 'w'), 0) * EMU);
    const tw = cols.reduce((a, b) => a + b, 0) || box.w;
    const k = box.w / tw;
    let y = box.y;
    const trs = kids(tbl, 'tr');
    const anyStyle = desc(tbl, 'tcPr').some((p) => kid(p, 'solidFill') || desc(p, 'solidFill').length);
    trs.forEach((tr, ri) => {
      const h0 = num(attr(tr, 'h'), 0) * EMU;
      let x = box.x, ci = 0;
      const cells = [];
      for (const tc of kids(tr, 'tc')) {
        const span = num(attr(tc, 'gridSpan'), 1);
        const w = cols.slice(ci, ci + span).reduce((a, b) => a + b, 0) * k;
        if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') { x += w; ci += span; continue; }
        // мәтінін өлшеу
        const fake = { localName: 'sp', children: [] };
        void fake;
        const f = { y: 0, top: 0, bottom: Infinity, ops: [], paged: false, newPage() {} };
        const tcPr = kid(tc, 'tcPr');
        const mar = { l: num(attr(tcPr, 'marL'), 91440) * EMU, r: num(attr(tcPr, 'marR'), 91440) * EMU, t: num(attr(tcPr, 'marT'), 45720) * EMU, b: num(attr(tcPr, 'marB'), 45720) * EMU };
        const txb = kid(tc, 'txBody');
        for (const p of kids(txb, 'p')) {
          let st = { font: master.fonts.minor, size: 18, color: ri === 0 && !anyStyle ? '#FFFFFF' : '#000000', b: ri === 0 };
          const pPr = kid(p, 'pPr');
          const runs = [];
          for (const r of kids(p, 'r')) { const rs = runStyle(st, kid(r, 'rPr')); const t = kid(r, 't')?.textContent; if (t) runs.push({ text: t, st: rs }); }
          const a = attr(pPr, 'algn');
          flowPara(f, { runs, st: runs[0]?.st || st, align: a === 'ctr' ? 'center' : a === 'r' ? 'right' : 'left', lineFactor: 1.2 }, 0, Math.max(4, w - mar.l - mar.r));
        }
        cells.push({ x, w, f, mar, fill: color(kid(tcPr, 'solidFill')), tcPr });
        x += w; ci += span;
      }
      const h = Math.max(h0, ...cells.map((c) => c.f.y + c.mar.t + c.mar.b));
      for (const c of cells) {
        const fillC = c.fill || (!anyStyle ? (ri === 0 ? '#4472C4' : ri % 2 ? '#CFD5EA' : '#E9EBF5') : null);
        if (fillC) ops.push({ t: 'rect', x: c.x, y, w: c.w, h, fill: fillC });
        const lnColor = (n) => { const e = kid(c.tcPr, n); return e && !kid(e, 'noFill') ? color(kid(e, 'solidFill')) : null; };
        const bl = lnColor('lnL'), br = lnColor('lnR'), bt = lnColor('lnT'), bb = lnColor('lnB');
        const def = anyStyle ? null : '#FFFFFF';
        if (bl || def) ops.push({ t: 'line', x1: c.x, y1: y, x2: c.x, y2: y + h, color: bl || def, lw: 1 });
        if (br || def) ops.push({ t: 'line', x1: c.x + c.w, y1: y, x2: c.x + c.w, y2: y + h, color: br || def, lw: 1 });
        if (bt || def) ops.push({ t: 'line', x1: c.x, y1: y, x2: c.x + c.w, y2: y, color: bt || def, lw: 1 });
        if (bb || def) ops.push({ t: 'line', x1: c.x, y1: y + h, x2: c.x + c.w, y2: y + h, color: bb || def, lw: 1 });
        const anchor = attr(c.tcPr, 'anchor');
        const dy = anchor === 'ctr' ? y + (h - c.f.y) / 2 : anchor === 'b' ? y + h - c.mar.b - c.f.y : y + c.mar.t;
        for (const op of c.f.ops) ops.push(shift(op, c.x + c.mar.l, dy));
      }
      y += h;
    });
  }

  const id = (r) => r;
  const tree = (p) => path(p?.x, 'cSld', 'spTree');
  const showMaster = attr(slide.x, 'showMasterSp') !== '0' && attr(layout?.x, 'showMasterSp') !== '0';
  if (showMaster && master.x) for (const sp of tree(master)?.children || []) drawShape(sp, master, id, true);
  if (layout) for (const sp of tree(layout)?.children || []) drawShape(sp, layout, id, true);
  for (const sp of tree(slide)?.children || []) drawShape(sp, slide, id, false);
  return page;
}

// ======================= негізгі =======================

export const OFFICE_KINDS = [
  { k: 'word2pdf', title: 'Word → PDF', badge: 'W', c: '#2B6CE4', accept: '.docx,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain', verb: 'Word-тан PDF жасалуда' },
  { k: 'excel2pdf', title: 'Excel → PDF', badge: 'X', c: '#1E8E4E', accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', verb: 'Excel-ден PDF жасалуда' },
  { k: 'ppt2pdf', title: 'PowerPoint → PDF', badge: 'P', c: '#E2622B', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', verb: 'PowerPoint-тан PDF жасалуда' },
];

/**
 * Office файлын PDF-ке айналдырады. progress(fraction, message).
 * Қайтарады: {blob, filename, pages}
 */
export async function officeToPdf(file, progress = () => {}) {
  const name = file.name.replace(/\.[^.]+$/, '') || 'құжат';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (['doc', 'xls', 'ppt', 'rtf', 'odt', 'ods', 'odp'].includes(ext)) throw new Error(`.${ext} пішімі қолдау көрмейді — файлды Office-те .${ext[0] === 'd' || ext === 'rtf' || ext === 'odt' ? 'docx' : ext[0] === 'x' || ext === 'ods' ? 'xlsx' : 'pptx'} етіп сақтап, қайталаңыз`);
  const buf = await file.arrayBuffer();
  let pages, S = 2, images = async () => null;
  if (ext === 'txt' || ext === 'text' || ext === 'md') {
    pages = txtToPages(new TextDecoder().decode(buf));
  } else if (ext === 'csv' || ext === 'tsv') {
    pages = sheetToPages(csvSheet(new TextDecoder().decode(buf).replace(/^﻿/, '')));
  } else {
    const z = await unzip(buf);
    if (z.has('word/document.xml') || z.names.some((n) => /^word\/document\d*\.xml$/.test(n))) {
      const r = await docxToPages(z, progress);
      pages = r; images = imageCache(z);
      // docxToPages ішіндегі сурет кэші бөлек — бірдей жолдар, қайта оқылады
    } else if (z.has('xl/workbook.xml')) {
      progress(0.1, 'Кесте оқылуда');
      const sheets = await readXlsx(z);
      pages = sheets.flatMap((s) => sheetToPages(s));
    } else if (z.has('ppt/presentation.xml')) {
      const d = await readPptx(z, progress);
      images = d.images;
      pages = d.slides.map((s) => pptxPage(d.W, d.H, s));
      S = Math.min(2.4, 2000 / d.W);
    } else throw new Error('файл түрі танылмады (.docx, .xlsx, .pptx, .csv, .txt керек)');
  }
  if (!pages.length) throw new Error('файлда мазмұн табылмады');
  const bytes = await render(pages, S, images, name, progress, 0.4);
  return { blob: new Blob([bytes], { type: 'application/pdf' }), filename: `${name}.pdf`, pages: pages.length };
}
