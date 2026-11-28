// Беттің суретімен жұмыс: жолды жою (кесте сызықтарына тарту), мәтіннің фоны мен түсін табу.
// Барлық координаталар — беттің суретіндегі пиксельдер (жоғарғы сол бұрыштан).

const gray = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Аймақтағы толық сызықтар (ортасының координаталары). vertical=false — көлденең. */
function lines(img, x0, y0, x1, y1, vertical, fraction) {
  const { data, width } = img;
  const out = [];
  let run = [];
  const flush = () => { if (run.length) { out.push((run[0] + run[run.length - 1]) / 2); run = []; } };
  if (!vertical) {
    for (let y = y0; y < y1; y++) {
      let n = 0;
      for (let x = x0; x < x1; x++) if (gray(data, (y * width + x) * 4) < 150) n++;
      if (n > fraction * (x1 - x0)) run.push(y); else flush();
    }
  } else {
    for (let x = x0; x < x1; x++) {
      let n = 0;
      for (let y = y0; y < y1; y++) if (gray(data, (y * width + x) * 4) < 150) n++;
      if (n > fraction * (y1 - y0)) run.push(x); else flush();
    }
  }
  flush();
  return out;
}

const nearest = (v, arr, tol) => {
  let best = null;
  for (const a of arr) if (Math.abs(a - v) <= tol && (best === null || Math.abs(a - v) < Math.abs(best - v))) best = a;
  return best;
};
const clampI = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

/**
 * Сызылған тіктөртбұрышты кестенің сызықтарына тартады және астындағы блоктың соңын табады.
 * k — бір пунктке пиксель. Қайтарады: {x0, y0, x1, y1, bb} (пиксель) немесе null.
 */
export function planCut(img, rough, k) {
  const W = img.width, H = img.height;
  let x0 = clampI(Math.min(rough.x0, rough.x1), 0, W - 1), x1 = clampI(Math.max(rough.x0, rough.x1), 1, W);
  let y0 = clampI(Math.min(rough.y0, rough.y1), 0, H - 1), y1 = clampI(Math.max(rough.y0, rough.y1), 1, H);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  // көлденең сызықтар: жоғарғы және төменгі шетке ең жақыны (±12pt)
  const tol = 12 * k;
  const hl = lines(img, x0, clampI(y0 - tol, 0, H), x1, clampI(y1 + tol, 0, H), false, 0.6);
  const top = nearest(y0, hl, tol) ?? y0;
  const bottom = nearest(y1, hl.filter((v) => v > top + 2 * k), tol) ?? y1;
  y0 = Math.round(top); y1 = Math.round(bottom);
  if (y1 - y0 < 2) return null;
  // кестенің толық ені: жоғарғы сызық қай жерден қай жерге дейін созылса, аймақ та сонша
  {
    const { data } = img;
    const b0 = clampI(y0 - 1.5 * k, 0, H - 1), b1 = clampI(y0 + 1.5 * k, 0, H - 1);
    let bestRow = y0, bestG = Infinity;
    for (let y = b0; y <= b1; y++) {
      let g = 0;
      for (let x = x0; x < x1; x++) g += gray(data, (y * W + x) * 4);
      if (g < bestG) { bestG = g; bestRow = y; }
    }
    const dark = (x) => { for (let y = Math.max(0, bestRow - 1); y <= Math.min(H - 1, bestRow + 1); y++) if (gray(data, (y * W + x) * 4) < 140) return true; return false; };
    const mid = Math.round((x0 + x1) / 2);
    if (dark(mid)) {
      let lo = mid, hi = mid;
      while (lo > 0 && dark(lo - 1)) lo--;
      while (hi < W - 1 && dark(hi + 1)) hi++;
      x0 = Math.min(x0, Math.max(0, lo - Math.round(k))); x1 = Math.max(x1, Math.min(W, hi + 1 + Math.round(k)));
    }
  }
  // тік сызықтар: сол/оң шетке жақын болса, кестенің сыртқы шекарасын қамтимыз
  {
    const vt = 15 * k;
    const vl = lines(img, clampI(x0 - vt, 0, W), y0, clampI(x1 + vt, 0, W), y1, true, 0.8);
    const l = nearest(x0, vl, vt); if (l !== null) x0 = Math.max(0, Math.min(x0, Math.round(l - 2 * k)));
    const r = nearest(x1, vl, vt); if (r !== null) x1 = Math.min(W, Math.max(x1, Math.round(r + 2 * k)));
  }
  // астындағы блоктың соңы: кемінде 8pt бос (ақ) жолақ кездескенше
  let bb = H;
  {
    const { data } = img;
    let blank = 0;
    for (let y = y1; y < H; y++) {
      let empty = true;
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        if (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240) { empty = false; break; }
      }
      blank = empty ? blank + 1 : 0;
      if (blank >= 8 * k) { bb = y - blank + 1 + Math.round(0.25 * k); break; }
    }
  }
  return { x0, y0, x1, y1, bb: Math.max(bb, y1) };
}

/**
 * Кестеге жол қосу: таңдалған жолды сызықтарға тартады, ұяшықтарын және фонын табады,
 * астына жол сиятын бос орынды іздейді. Қайтарады: {x0,y0,x1,y1,bb,cells:[[cx0,cx1,bg]]} немесе {full:true}/null.
 * bb — төмен жылжитын блоктың соңы (одан төмен кемінде жол биіктігі + 4pt бос).
 */
export function planAddRow(img, rough, k) {
  const c = planCut(img, rough, k);
  if (!c) return null;
  const W = img.width, H = img.height, { data } = img;
  const { x0, x1, y0, y1 } = c, h = y1 - y0, need = h + 4 * k, floor = H - 4 * k;
  let bb = null, blank = 0;
  for (let y = y1; y < floor; y++) {
    let empty = true;
    for (let x = x0; x < x1; x++) {
      const i = (y * W + x) * 4;
      if (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240) { empty = false; break; }
    }
    blank = empty ? blank + 1 : 0;
    if (blank >= need) { bb = y - blank + 1 + Math.round(0.25 * k); break; }
  }
  if (bb === null) return { full: true, ...c };
  // ұяшықтар: жолдың ішіндегі тік сызықтардың арасы
  const iy0 = clampI(y0 + Math.min(2 * k, h / 4), 0, H), iy1 = clampI(y1 - Math.min(2 * k, h / 4), 0, H);
  let xs = lines(img, x0, iy0, x1, Math.max(iy1, iy0 + 1), true, 0.8);
  if (!xs.length || xs[0] > x0 + 4 * k) xs.unshift(x0 - 1.3 * k);
  if (xs[xs.length - 1] < x1 - 4 * k) xs.push(x1 + 1.3 * k);
  const pad = 1.3 * k, cells = [];
  for (let j = 0; j + 1 < xs.length; j++) {
    const cx0 = Math.round(xs[j] + pad), cx1 = Math.round(xs[j + 1] - pad);
    if (cx1 - cx0 < 2) continue;
    cells.push([cx0, cx1, edgeColor(img, cx0, Math.round(y0 + pad), cx1, Math.round(y1 - pad))]);
  }
  return { x0, y0, x1, y1, bb: Math.max(bb, y1), cells };
}

/** Аймақ шетіндегі ең жиі түс (фон), '#rrggbb'. */
function edgeColor(img, x0, y0, x1, y1) {
  const { data, width: W, height: H } = img;
  const cnt = new Map();
  const add = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4, key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | (data[i + 2] >> 3);
    const e = cnt.get(key) || [0, 0, 0, 0];
    e[0]++; e[1] += data[i]; e[2] += data[i + 1]; e[3] += data[i + 2];
    cnt.set(key, e);
  };
  for (let x = x0; x < x1; x++) { add(x, y0); add(x, y1 - 1); }
  for (let y = y0; y < y1; y++) { add(x0, y); add(x1 - 1, y); }
  let best = null;
  for (const e of cnt.values()) if (!best || e[0] > best[0]) best = e;
  return best ? hex(best[1] / best[0], best[2] / best[0], best[3] / best[0]) : '#ffffff';
}

/** Жойылған жолдарды суретке қолданады (c — canvas). cuts — бет өлшемінің үлесімен. */
export function applyCutsCanvas(c, cuts) {
  if (!cuts?.length) return;
  const W = c.width, H = c.height;
  const g = c.getContext('2d');
  for (const cut of cuts) {
    const x0 = Math.round(cut.x0 * W), x1 = Math.round(cut.x1 * W);
    const y0 = Math.round(cut.y0 * H), y1 = Math.round(cut.y1 * H), bb = Math.round(cut.bb * H);
    const h = y1 - y0, mh = bb - y1, w = x1 - x0;
    if (w <= 0 || h <= 0) continue;
    if (cut.add) {
      // жол қосу: астындағы блок h-қа төмен, жолдың көшірмесі астына, ұяшықтары фонмен
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = mh + h;
      tmp.getContext('2d').drawImage(c, x0, y0, w, mh + h, 0, 0, w, mh + h);
      g.drawImage(tmp, 0, h, w, mh, x0, y1 + h, w, mh);
      g.drawImage(tmp, 0, 0, w, h, x0, y1, w, h);
      for (const [a, b, bg] of cut.cells || []) {
        g.fillStyle = bg;
        g.fillRect(Math.round(a * W), y1 + Math.round(cut.pad * H), Math.round((b - a) * W), h - 2 * Math.round(cut.pad * H));
      }
      continue;
    }
    if (mh > 0) {
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = mh;
      tmp.getContext('2d').drawImage(c, x0, y1, w, mh, 0, 0, w, mh);
      g.drawImage(tmp, x0, y0);
    }
    g.fillStyle = '#fff';
    g.fillRect(x0, y0 + Math.max(0, mh), w, h);
  }
}

/** Жоюға дейінгі нүкте (үлеспен) жойғаннан кейін қайда тұрады. null — жойылған аймақта. */
export function mapThroughCut(cut, x, y) {
  if (x < cut.x0 || x > cut.x1) return [x, y];
  if (cut.add) return y >= cut.y1 && y < cut.bb ? [x, y + (cut.y1 - cut.y0)] : [x, y];
  if (y >= cut.y0 && y < cut.y1) return null;
  if (y >= cut.y1 && y < cut.bb) return [x, y - (cut.y1 - cut.y0)];
  return [x, y];
}

const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/**
 * Мәтіннің астындағы фон мен мәтін түсін, бояудың нақты шекарасын табады.
 * box — мәтіннің шамамен орны {x0,y0,x1,y1}. Қайтарады: {bg, ink, box}.
 */
export function analyzeText(img, box) {
  const W = img.width, H = img.height, d = img.data;
  const x0 = clampI(box.x0, 0, W - 1), x1 = clampI(box.x1, x0 + 1, W);
  const y0 = clampI(box.y0, 0, H - 1), y1 = clampI(box.y1, y0 + 1, H);
  // фон: шетіндегі ең жиі түс (16 деңгейге бөліп)
  const hist = new Map();
  const add = (x, y) => {
    const i = (y * W + x) * 4;
    const key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
    const e = hist.get(key) || [0, 0, 0, 0];
    e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2];
    hist.set(key, e);
  };
  for (let x = x0; x < x1; x++) { add(x, y0); add(x, y1 - 1); }
  for (let y = y0; y < y1; y++) { add(x0, y); add(x1 - 1, y); }
  let best = [1, 255, 255, 255];
  for (const e of hist.values()) if (e[0] > best[0]) best = e;
  const bg = [best[1] / best[0], best[2] / best[0], best[3] / best[0]];
  // бояу: фоннан алыс пиксельдер
  const dist = (i) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  let ix0 = x1, iy0 = y1, ix1 = x0, iy1 = y0;
  const far = [];
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) if (dist((y * W + x) * 4) > 90) n++;
    if (n > 0.92 * (x1 - x0)) continue;   // кесте сызығы — мәтін емес
    for (let x = x0; x < x1; x++) {
      const i = (y * W + x) * 4, v = dist(i);
      if (v > 90) {
        if (x < ix0) ix0 = x; if (x > ix1) ix1 = x; if (y < iy0) iy0 = y; if (y > iy1) iy1 = y;
        far.push([v, i]);
      }
    }
  }
  let ink = [17, 24, 39];
  if (far.length) {
    far.sort((a, b) => b[0] - a[0]);
    const top = far.slice(0, Math.max(1, Math.round(far.length * 0.3)));
    ink = [0, 1, 2].map((c) => top.reduce((s, [, i]) => s + d[i + c], 0) / top.length);
  }
  const found = ix1 >= ix0;
  // әріп сызығының қалыңдығы: жолдардағы бояу үзінділерінің медианасы (жуан қаріпті тану үшін)
  const runs = [];
  if (found) {
    for (let y = iy0; y <= iy1; y++) {
      let r = 0;
      for (let x = ix0; x <= ix1 + 1; x++) {
        if (x <= ix1 && dist((y * W + x) * 4) > 140) r++;
        else if (r) { runs.push(r); r = 0; }
      }
    }
    runs.sort((p, q) => p - q);
  }
  const stroke = runs.length ? runs[runs.length >> 1] : 0;
  return {
    bg: hex(...bg), ink: hex(...ink), stroke,
    box: found ? { x0: ix0, y0: iy0, x1: ix1 + 1, y1: iy1 + 1 } : { x0, y0, x1, y1 },
  };
}

/** Нүктедегі мәтін «ұяшығы»: бір жолдағы, арасы алшақ емес мәтін бөліктері. runs — pageText нәтижесі. */
export function textRunAt(runs, px, py) {
  const box = (r) => ({ x0: r.x, x1: r.x + r.w, y0: r.base - r.fh * r.asc, y1: r.base + r.fh * r.desc });
  let hit = null, bestD = Infinity;
  for (const r of runs) {
    if (!r.str.trim()) continue;
    const b = box(r);
    const pad = r.fh * 0.35;
    if (px < b.x0 - pad || px > b.x1 + pad || py < b.y0 - pad || py > b.y1 + pad) continue;
    const dx = Math.max(0, b.x0 - px, px - b.x1), dy = Math.max(0, b.y0 - py, py - b.y1);
    const dd = dx + dy;
    if (dd < bestD) { bestD = dd; hit = r; }
  }
  if (!hit) return null;
  const same = runs.filter((r) => r.str.trim() && Math.abs(r.base - hit.base) < hit.fh * 0.3 && Math.abs(r.fh - hit.fh) < hit.fh * 0.35)
    .sort((a, b) => a.x - b.x);
  let i = same.indexOf(hit), lo = i, hi = i;
  const gapOk = (a, b) => b.x - (a.x + a.w) < hit.fh * 0.6;
  while (lo > 0 && gapOk(same[lo - 1], same[lo])) lo--;
  while (hi < same.length - 1 && gapOk(same[hi], same[hi + 1])) hi++;
  const part = same.slice(lo, hi + 1);
  let text = '';
  part.forEach((r, j) => {
    if (j && !text.endsWith(' ') && !r.str.startsWith(' ') && r.x - (part[j - 1].x + part[j - 1].w) > hit.fh * 0.15) text += ' ';
    text += r.str;
  });
  const bs = part.map(box);
  return {
    text: text.trim(), fh: hit.fh, base: hit.base, serif: hit.serif, bold: hit.bold,
    box: { x0: Math.min(...bs.map((b) => b.x0)), x1: Math.max(...bs.map((b) => b.x1)), y0: Math.min(...bs.map((b) => b.y0)), y1: Math.max(...bs.map((b) => b.y1)) },
  };
}

/** Тіктөртбұрыштағы мәтін жолдары (белгілеу үшін): әр жолдың шекарасы. */
export function textLinesIn(runs, r) {
  const hits = runs.filter((t) => {
    if (!t.str.trim()) return false;
    const y0 = t.base - t.fh * t.asc, y1 = t.base + t.fh * t.desc;
    const cy = (y0 + y1) / 2;
    return cy > r.y0 && cy < r.y1 && t.x + t.w > r.x0 && t.x < r.x1;
  });
  const linesOut = [];
  for (const t of hits.sort((a, b) => a.base - b.base)) {
    const y0 = t.base - t.fh * t.asc, y1 = t.base + t.fh * t.desc;
    const x0 = Math.max(t.x, r.x0), x1 = Math.min(t.x + t.w, r.x1);
    const l = linesOut.find((q) => Math.abs(q.base - t.base) < t.fh * 0.3);
    if (l) { l.x0 = Math.min(l.x0, x0); l.x1 = Math.max(l.x1, x1); l.y0 = Math.min(l.y0, y0); l.y1 = Math.max(l.y1, y1); }
    else linesOut.push({ base: t.base, x0, x1, y0, y1 });
  }
  return linesOut;
}

/**
 * Суреттегі (скан) жазуды нүкте бойынша табады: сол жолдағы, арасы алшақ емес жазу (сөз/ұяшық).
 * k — бір пунктке пиксель. Қайтарады: {box:{x0,y0,x1,y1}, bandH} немесе null.
 */
export function inkRunAt(img, px, py, k) {
  const W = img.width, H = img.height, d = img.data;
  px = Math.round(px); py = Math.round(py);
  // қағаздың ақтығы: айналадағы ашық пиксельдер
  const R = Math.round(60 * k);
  const hist = new Uint32Array(64);
  let n = 0;
  for (let y = Math.max(0, py - R); y < Math.min(H, py + R); y += 2) for (let x = Math.max(0, px - R); x < Math.min(W, px + R); x += 2) { hist[gray(d, (y * W + x) * 4) >> 2]++; n++; }
  let acc = 0, white = 255;
  for (let i = 63; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.3) { white = i * 4 + 2; break; } }
  const thr = Math.min(white * 0.72, white - 45);
  const ink = (x, y) => x >= 0 && y >= 0 && x < W && y < H && gray(d, (y * W + x) * 4) < thr;
  // жолдың биіктігі: басылған жердің маңындағы көлденең жолақ
  const hw = Math.round(25 * k), maxH = Math.round(36 * k);
  const rowInk = (y) => { let c = 0; for (let x = px - hw; x <= px + hw; x++) if (ink(x, y)) c++; return c; };
  let cy = -1;
  for (let dy = 0; dy <= Math.round(7 * k) && cy < 0; dy++) { if (rowInk(py + dy)) cy = py + dy; else if (rowInk(py - dy)) cy = py - dy; }
  if (cy < 0) return null;
  // жолдың «өзегі» (әріптердің негізгі бөлігі), сосын жоғары/төмен шығыңқы бөліктері — көрші жолға өтпей
  let peak = 0;
  for (let y = cy - maxH; y <= cy + maxH; y++) peak = Math.max(peak, rowInk(y));
  const coreT = Math.max(1, peak * 0.25);
  let c0 = cy, c1 = cy;
  while (c0 > 0 && cy - c0 < maxH && rowInk(c0 - 1) >= coreT) c0--;
  while (c1 < H - 1 && c1 - cy < maxH && rowInk(c1 + 1) >= coreT) c1++;
  const coreH = c1 - c0 + 1;
  let y0 = c0, y1 = c1;
  while (y0 > 0 && c0 - y0 < coreH * 0.8 && rowInk(y0 - 1) > 0) y0--;
  while (y1 < H - 1 && y1 - c1 < coreH * 0.8 && rowInk(y1 + 1) > 0) y1++;
  const bandH = y1 - y0 + 1;
  if (bandH < 3 * k || bandH > maxH) return null;
  // көлденең: сөздер арасы жолдың биіктігінен аз болса, бір «ұяшық»; тік сызыққа дейін
  const colInk = (x) => { let c = 0; for (let y = y0; y <= y1; y++) if (ink(x, y)) c++; return c; };
  const isRule = (x) => colInk(x) >= bandH * 0.95 && ink(x, y0 - Math.round(2 * k)) && ink(x, y1 + Math.round(2 * k));
  const maxGap = Math.round(bandH * 0.9);
  let x0 = px, x1 = px, g = 0;
  for (let x = px; x > 0 && px - x < W * 0.9; x--) { if (isRule(x)) break; if (colInk(x)) { x0 = x; g = 0; } else if (++g > maxGap) break; }
  g = 0;
  for (let x = px; x < W - 1 && x - px < W * 0.9; x++) { if (isRule(x)) break; if (colInk(x)) { x1 = x; g = 0; } else if (++g > maxGap) break; }
  if (x1 - x0 < 2) return null;
  // бүкіл жол ені бойынша жоғары/төмен шығыңқы әріптерді (р, у, й…) қамту
  const rowAll = (y) => { for (let x = x0; x <= x1; x++) if (ink(x, y)) return true; return false; };
  let Y0 = y0, Y1 = y1;
  while (Y0 > 0 && c0 - Y0 < coreH * 0.8 && rowAll(Y0 - 1)) Y0--;
  while (Y1 < H - 1 && Y1 - c1 < coreH * 0.8 && rowAll(Y1 + 1)) Y1++;
  return { box: { x0, y0: Y0, x1: x1 + 1, y1: Y1 + 1 }, bandH };
}
