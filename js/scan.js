// Сканер өзегі: қағаздың жиегін табу, перспективаны түзеу, сүзгілер. Сыртқы кітапхана жоқ.

/** Сұр түсті кескін (Float32Array 0..255). */
export function toGray(data, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  return g;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / n;
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function otsu(g) {
  const hist = new Float64Array(256);
  for (let i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, g[i] | 0))]++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; t = i; }
  }
  return t;
}

/** Ең үлкен байланысқан аймақ (маска 1 болатын пикселдер). Қайтарады: {count, rows: [minX,maxX] әр жолға} */
function largestComponent(mask, w, h) {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let best = null, id = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || label[s]) continue;
    id++;
    let sp = 0, count = 0, touch = 0;
    stack[sp++] = s; label[s] = id;
    while (sp) {
      const p = stack[--sp];
      count++;
      const x = p % w, y = (p / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch++;
      if (x > 0 && mask[p - 1] && !label[p - 1]) { label[p - 1] = id; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !label[p + 1]) { label[p + 1] = id; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] && !label[p - w]) { label[p - w] = id; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] && !label[p + w]) { label[p + w] = id; stack[sp++] = p + w; }
    }
    // жиекке көп тиетін аймақ — көбіне фон
    const score = count * (touch > (w + h) * 0.6 ? 0.3 : 1);
    if (!best || score > best.score) best = { id, count, score, touch };
  }
  if (!best) return null;
  const pts = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (label[y * w + x] === best.id) { if (a < 0) a = x; b = x; }
    if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); }
  }
  return { count: best.count, touch: best.touch, pts };
}

function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}

const polyArea = (q) => {
  let a = 0;
  for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
};

/** Төрт нүктені ретке келтіреді: сол-жоғары, оң-жоғары, оң-төмен, сол-төмен. */
export function orderQuad(q) {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let k = 0;
  for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[k][0] + s[k][1]) k = i;
  return [0, 1, 2, 3].map((i) => s[(k + i) % 4]);
}

export function defaultQuad(w, h, inset = 0.04) {
  return [[w * inset, h * inset], [w * (1 - inset), h * inset], [w * (1 - inset), h * (1 - inset)], [w * inset, h * (1 - inset)]];
}

/**
 * Қағаздың төрт бұрышын табады. imageData — кішірейтілген кескін (≈400px).
 * Қайтарады: {quad: [[x,y]×4] (сол кескіннің координатасында), ok: сенімді ме}
 */
export function detectQuad(imageData) {
  const { data, width: w, height: h } = imageData;
  const g = boxBlur(boxBlur(toGray(data, w, h), w, h, 2), w, h, 2);
  // қараңғы немесе біркелкі кадр (камера әлі ашылмаған) — қағаз жоқ
  let sum = 0, sq = 0;
  for (let i = 0; i < g.length; i++) { sum += g[i]; sq += g[i] * g[i]; }
  const mean = sum / g.length, sd = Math.sqrt(Math.max(0, sq / g.length - mean * mean));
  if (sd < 12 || mean < 25) return { quad: defaultQuad(w, h), ok: false };
  // «қағаздық»: ашық және түссіз (ағаш үстел, қоңыр/түсті фон қағаздан бөлінеді)
  const pap = new Float32Array(w * h);
  for (let i = 0, p = 0; i < pap.length; i++, p += 4) {
    const mx = Math.max(data[p], data[p + 1], data[p + 2]), mn = Math.min(data[p], data[p + 1], data[p + 2]);
    pap[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2] - 1.3 * (mx - mn);
  }
  const pg = boxBlur(boxBlur(pap, w, h, 2), w, h, 2);
  const t = otsu(g), tp = otsu(pg.map((v) => Math.max(0, v)));
  const tries = [];
  for (const [src, thr, bright] of [[pg, tp, true], [g, t, true], [g, t, false]]) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = bright ? src[i] > thr : src[i] <= thr;
    const comp = largestComponent(mask, w, h);
    if (!comp || comp.count < w * h * 0.12 || comp.count > w * h * 0.985) continue;
    if (comp.touch > (w + h) * 0.5) continue;   // кадрдың шетін көп қамтыса — бұл фон
    let hl = hull(comp.pts);
    if (hl.length < 4) continue;
    if (hl.length > 48) { const step = hl.length / 48; hl = Array.from({ length: 48 }, (_, i) => hl[Math.floor(i * step)]); }
    // ең үлкен ауданды төртбұрыш (дөңес қабықтың нүктелерінен)
    let best = null, bestA = 0;
    const n = hl.length;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
      const q = [hl[a], hl[b], hl[c], hl[d]];
      const ar = polyArea(q);
      if (ar > bestA) { bestA = ar; best = q; }
    }
    if (!best) continue;
    const fill = bestA / polyArea(hl);
    tries.push({ quad: orderQuad(best), score: bestA * fill, ok: fill > 0.9 && bestA > w * h * 0.15 });
  }
  tries.sort((a, b) => (b.ok - a.ok) || (b.score - a.score));
  if (tries.length && tries[0].ok) return { quad: refineQuad(g, w, h, tries[0].quad), ok: true };
  return { quad: defaultQuad(w, h), ok: false };
}

const sample = (g, w, h, x, y) => {
  if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
  if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
  const x0 = x | 0, y0 = y | 0, ax = x - x0, ay = y - y0, i = y0 * w + x0;
  const t = g[i] + (g[i + 1] - g[i]) * ax, b = g[i + w] + (g[i + w + 1] - g[i + w]) * ax;
  return t + (b - t) * ay;
};

/** Нүктелерге түзу сызық (бас компоненттер әдісі). {px, py, dx, dy} */
function fitLine(pts) {
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= pts.length; my /= pts.length;
  let sxx = 0, sxy = 0, syy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
  const a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { px: mx, py: my, dx: Math.cos(a), dy: Math.sin(a) };
}
const lineDist = (L, [x, y]) => Math.abs((x - L.px) * L.dy - (y - L.py) * L.dx);
function intersect(A, B) {
  const den = A.dx * B.dy - A.dy * B.dx;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((B.px - A.px) * B.dy - (B.py - A.py) * B.dx) / den;
  return [A.px + A.dx * t, A.py + A.dy * t];
}

/**
 * Бұрыштарды нақтылау: әр жақтың бойында жарықтығы ең күрт өзгеретін нүктелерді іздеп,
 * оларға түзу сызық жүргіземіз; көрші сызықтардың қиылысы — жаңа бұрыш.
 */
export function refineQuad(g, w, h, q) {
  const R = Math.max(3, Math.round(Math.min(w, h) * 0.035));
  const lines = [];
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const L = dist(a, b);
    if (L < 12) return q;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const pts = [];
    for (let k = 1; k < 32; k++) {
      const t = k / 32;
      if (t < 0.1 || t > 0.9) continue;
      const cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      let best = 0, bo = null;
      for (let o = -R; o <= R; o += 0.5) {
        const x = cx + nx * o, y = cy + ny * o;
        const d = Math.abs(sample(g, w, h, x + nx, y + ny) - sample(g, w, h, x - nx, y - ny));
        if (d > best) { best = d; bo = [x, y]; }
      }
      if (bo && best > 10) pts.push(bo);
    }
    if (pts.length < 8) { lines.push(fitLine([a, b])); continue; }
    let Lf = fitLine(pts);
    const ds = pts.map((p) => lineDist(Lf, p)).sort((x, y) => x - y);
    const lim = Math.max(1, ds[ds.length >> 1] * 2.5);
    const inl = pts.filter((p) => lineDist(Lf, p) <= lim);
    if (inl.length >= 6) Lf = fitLine(inl);
    lines.push(Lf);
  }
  const out = [];
  for (let i = 0; i < 4; i++) {
    const c = intersect(lines[(i + 3) % 4], lines[i]);
    out.push(c && dist(c, q[i]) <= R * 1.6 && c[0] > -2 && c[1] > -2 && c[0] < w + 2 && c[1] < h + 2 ? c : q[i]);
  }
  return out;
}

// --- перспектива ---

function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

/** from[i] → to[i] гомографиясы (3×3, h33 = 1). */
function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return [...h, 1];
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Шығатын беттің өлшемі (ұзын жағы maxSide-тан аспайды). */
export function outputSize(quad, maxSide = 2200) {
  let w = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2]));
  let h = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
  const k = Math.min(1, maxSide / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Төртбұрышты тікбұрышқа жазады. src — ImageData, quad — src координатасында. */
export function warp(src, quad, outW, outH, makeImageData) {
  const out = makeImageData(outW, outH);
  const H = homography([[0, 0], [outW, 0], [outW, outH], [0, outH]], quad);
  const s = src.data, o = out.data, sw = src.width, sh = src.height;
  let p = 0;
  for (let y = 0; y < outH; y++) {
    const yy = y + 0.5;
    for (let x = 0; x < outW; x++, p += 4) {
      const xx = x + 0.5;
      const z = H[6] * xx + H[7] * yy + H[8];
      let fx = (H[0] * xx + H[1] * yy + H[2]) / z - 0.5;
      let fy = (H[3] * xx + H[4] * yy + H[5]) / z - 0.5;
      if (fx < 0) fx = 0; else if (fx > sw - 1.001) fx = sw - 1.001;
      if (fy < 0) fy = 0; else if (fy > sh - 1.001) fy = sh - 1.001;
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        const top = s[i00 + c] + (s[i10 + c] - s[i00 + c]) * ax;
        const bot = s[i01 + c] + (s[i11 + c] - s[i01 + c]) * ax;
        o[p + c] = top + (bot - top) * ay;
      }
      o[p + 3] = 255;
    }
  }
  return out;
}

// --- сүзгілер ---

function percentiles(g, lo, hi) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, g[i] | 0))]++;
  const n = g.length;
  let acc = 0, a = 0, b = 255;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * lo) { a = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * (1 - hi)) { b = i; break; } }
  return [a, Math.max(a + 1, b)];
}

/**
 * Қағаздың жарықтығы (әр нүктеде): блоктағы ең ашық мәндер бойынша — жазу фонды «қарайтпайды».
 * Нәтиже — толық өлшемдегі Float32Array.
 */
function paperLight(g, w, h) {
  const s = Math.max(4, Math.round(Math.max(w, h) / 160));
  const sw = Math.ceil(w / s), sh = Math.ceil(h / s);
  const sm = new Float32Array(sw * sh);
  const hist = new Uint16Array(64);
  for (let by = 0; by < sh; by++) for (let bx = 0; bx < sw; bx++) {
    hist.fill(0);
    let n = 0;
    for (let y = by * s; y < Math.min(h, by * s + s); y++) for (let x = bx * s; x < Math.min(w, bx * s + s); x++) { hist[Math.min(63, g[y * w + x] >> 2)]++; n++; }
    // блоктың 90-перцентилі (жеке жарқыл нүктелерге алданбау үшін)
    let acc = 0, v = 63;
    for (let i = 63; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.1) { v = i; break; } }
    sm[by * sw + bx] = v * 4 + 2;
  }
  // кеңейту (жазу/сурет аралығындағы қағазды алу) және тегістеу
  const dil = new Float32Array(sw * sh), R = 2;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let m = 0;
    for (let yy = Math.max(0, y - R); yy <= Math.min(sh - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(sw - 1, x + R); xx++) if (sm[yy * sw + xx] > m) m = sm[yy * sw + xx];
    dil[y * sw + x] = m;
  }
  const bl = boxBlur(boxBlur(dil, sw, sh, 3), sw, sh, 3);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / s - 0.5)), y0 = fy | 0, ay = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / s - 0.5)), x0 = fx | 0, ax = fx - x0;
      const i = y0 * sw + x0;
      const t = bl[i] + (bl[i + 1] - bl[i]) * ax, b = bl[i + sw] + (bl[i + sw + 1] - bl[i + sw]) * ax;
      out[y * w + x] = t + (b - t) * ay;
    }
  }
  return out;
}

/** Анықтық (unsharp mask): v + amount·(v − бұлыңғыр v). */
function sharpen(d, w, h, amount) {
  const ch = new Float32Array(w * h);
  for (let c = 0; c < 3; c++) {
    for (let i = 0, p = c; i < ch.length; i++, p += 4) ch[i] = d[p];
    const b = boxBlur(ch, w, h, 1);
    for (let i = 0, p = c; i < ch.length; i++, p += 4) d[p] = Math.max(0, Math.min(255, ch[i] + amount * (ch[i] - b[i])));
  }
}

/**
 * Сүзгілер: 'original' | 'color' (құжат: ақ қағаз, анық жазу, түстері сақталады) | 'gray' | 'bw' (ақ-қара).
 * img — ImageData (орнында өзгертіледі).
 */
export function applyFilter(img, kind) {
  if (kind === 'original') return img;
  const { data: d, width: w, height: h } = img;
  const g = toGray(d, w, h);
  const light = paperLight(g, w, h);
  // жарықты теңестіру: қағаз барлық жерде бірдей ақ болады
  const gain = new Float32Array(w * h);
  for (let i = 0; i < gain.length; i++) {
    const L = light[i];
    // қағаз емес (үлкен сурет, қараңғы аймақ) жерде күшейтуді шектейміз
    gain[i] = L > 140 ? Math.min(1.9, 242 / L) : Math.min(1.5, 242 / Math.max(L, 60));
  }
  const ng = new Float32Array(w * h);
  for (let i = 0; i < ng.length; i++) ng[i] = Math.min(255, g[i] * gain[i]);
  if (kind === 'bw') {
    // Брэдли бейімделген шегі: жергілікті орташадан қараңғырақ — қара
    const r = Math.max(8, Math.round(Math.max(w, h) / 50));
    const mean = boxBlur(ng, w, h, r);
    for (let i = 0, p = 0; i < ng.length; i++, p += 4) {
      const v = ng[i] < mean[i] * 0.88 && ng[i] < 215 ? Math.max(0, ng[i] * 0.45 - 25) : 255;
      d[p] = d[p + 1] = d[p + 2] = v;
    }
    return img;
  }
  // қара нүкте: ең қараңғы 0,5% — қара болады
  const [lo] = percentiles(ng, 0.005, 0.995);
  const black = Math.min(lo, 110) * 0.85, white = 228;
  // тон қисығы: қағаз — ақ, жазу — қанық қара (орта реңктер сәл қараяды)
  const curve = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const x = Math.max(0, Math.min(1, (v - black) / (white - black)));
    curve[v] = Math.round(255 * Math.pow(x, 1.35));
  }
  if (kind === 'gray') {
    for (let i = 0, p = 0; i < ng.length; i++, p += 4) d[p] = d[p + 1] = d[p + 2] = curve[Math.min(255, ng[i] | 0)];
    sharpen(d, w, h, 0.6);
    return img;
  }
  // ақ теңгерімі: қағаздың түсін әр арна бойынша өлшейміз.
  // Ақ қағаз (жылы/суық шам жарығында да) — аппақ; анық түсті қағаз (сары, көк…) — өз түсінде, тек ашылады.
  const chan = [0, 1, 2].map((c) => { const a = new Float32Array(w * h); for (let i = 0, p = c; i < a.length; i++, p += 4) a[i] = d[p]; return paperLight(a, w, h); });
  const samp = [[], [], []];
  for (let i = 0; i < light.length; i += 97) if (light[i] > 140) for (let c = 0; c < 3; c++) samp[c].push(chan[c][i]);
  const med = (a) => { if (!a.length) return 240; a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const paper = samp.map(med);
  const pmax = Math.max(...paper), pmin = Math.min(...paper);
  const colored = pmax > 0 && (pmax - pmin) / pmax >= 0.2;
  const tint = colored ? paper.map((v) => v / pmax) : [1, 1, 1];
  for (let i = 0, p = 0; i < ng.length; i++, p += 4) {
    const L = light[i];
    let r, gg, b;
    if (L > 140) {
      r = Math.min(255, d[p] * Math.min(2.2, 242 * tint[0] / Math.max(40, chan[0][i])));
      gg = Math.min(255, d[p + 1] * Math.min(2.2, 242 * tint[1] / Math.max(40, chan[1][i])));
      b = Math.min(255, d[p + 2] * Math.min(2.2, 242 * tint[2] / Math.max(40, chan[2][i])));
    } else {
      const k = gain[i];
      r = Math.min(255, d[p] * k); gg = Math.min(255, d[p + 1] * k); b = Math.min(255, d[p + 2] * k);
    }
    const y = 0.299 * r + 0.587 * gg + 0.114 * b;
    const ty = curve[y | 0];
    const sc = y > 1 ? ty / y : 0;
    // жарықтықты қисықпен, түсті сәл қанықтырып
    const m = ty;
    d[p] = Math.max(0, Math.min(255, m + (r * sc - m) * 1.15));
    d[p + 1] = Math.max(0, Math.min(255, m + (gg * sc - m) * 1.15));
    d[p + 2] = Math.max(0, Math.min(255, m + (b * sc - m) * 1.15));
  }
  sharpen(d, w, h, 0.6);
  return img;
}

/**
 * Жазудың бағыты: мәтін жолдары тік тұрса, бетті 90° немесе 270° бұру керек.
 * Қайтарады: 0 | 90 | 270 (сағат тілімен бұрылыс) — сенімсіз болса 0.
 */
export function detectOrientation(img) {
  const { data: d, width: W, height: H } = img;
  const k = Math.min(1, 700 / Math.max(W, H));
  const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (Math.min(H - 1, (y / k) | 0) * W + Math.min(W - 1, (x / k) | 0)) * 4;
    g[y * w + x] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  }
  const mean = boxBlur(g, w, h, Math.max(6, Math.round(Math.max(w, h) / 40)));
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) ink[i] = g[i] < mean[i] * 0.8 && g[i] < 170 ? 1 : 0;
  // тек әріп көлеміндегі дақтар қалады (сурет, сызық, жиек алынып тасталады)
  {
    const lab = new Int32Array(w * h), st = new Int32Array(w * h), keep = new Uint8Array(w * h);
    const lim = Math.max(w, h) * 0.035;
    let id = 0;
    for (let s0 = 0; s0 < ink.length; s0++) {
      if (!ink[s0] || lab[s0]) continue;
      id++;
      let sp = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, cnt = 0;
      st[sp++] = s0; lab[s0] = id;
      const list = [];
      while (sp) {
        const p = st[--sp]; list.push(p); cnt++;
        const x = p % w, y = (p / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && ink[p - 1] && !lab[p - 1]) { lab[p - 1] = id; st[sp++] = p - 1; }
        if (x < w - 1 && ink[p + 1] && !lab[p + 1]) { lab[p + 1] = id; st[sp++] = p + 1; }
        if (y > 0 && ink[p - w] && !lab[p - w]) { lab[p - w] = id; st[sp++] = p - w; }
        if (y < h - 1 && ink[p + w] && !lab[p + w]) { lab[p + w] = id; st[sp++] = p + w; }
      }
      if (cnt >= 3 && x1 - x0 <= lim && y1 - y0 <= lim) for (const p of list) keep[p] = 1;
    }
    ink.set(keep);
  }
  // жолдар бағыты: әріптер арасындағы кішкене бос орындарды толтырсақ, мәтін бойымен ұзын жолақтар шығады
  const runLen = (horiz) => {
    const n = horiz ? h : w, m = horiz ? w : h, G = gapPx;
    let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      let start = -1, last = -1;
      for (let j = 0; j <= m; j++) {
        const v = j < m && (horiz ? ink[i * w + j] : ink[j * w + i]);
        if (v) { if (start < 0) start = j; last = j; }
        else if (start >= 0 && (j - last > G || j === m)) {
          const L = last - start + 1;
          if (L >= G) { sum += L; cnt++; }
          start = -1;
        }
      }
    }
    return cnt ? sum / cnt : 0;
  };
  // әріптің шамамен өлшемі
  let gapPx = Math.max(3, Math.round(Math.max(w, h) * 0.008));
  const hz = runLen(true), vt = runLen(false);
  let total = 0; for (let i = 0; i < ink.length; i++) total += ink[i];
  if (total < ink.length * 0.004 || !(vt > hz * 1.6)) return 0;
  // тік жолдар: қай жаққа бұру керек — жолдардың басы (түзу шет) қай жақта
  // бағандар бойынша жолдарды табамыз, әр жолдың басы мен соңының таралуын салыстырамыз
  const colInk = new Float32Array(w);
  for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < h; y++) s += ink[y * w + x]; colInk[x] = s; }
  const thr = Math.max(...colInk) * 0.08;
  const tops = [], bots = [];
  for (let x = 0; x < w;) {
    if (colInk[x] <= thr) { x++; continue; }
    let x1 = x; while (x1 < w && colInk[x1] > thr) x1++;
    if (x1 - x >= 2) {
      let t = -1, b = -1;
      for (let y = 0; y < h; y++) { let any = 0; for (let xx = x; xx < x1; xx++) any |= ink[y * w + xx]; if (any) { if (t < 0) t = y; b = y; } }
      if (t >= 0 && b - t > h * 0.08) { tops.push(t); bots.push(b); }
    }
    x = x1;
  }
  if (tops.length < 3) return 270;
  // түзу шет — көп жолдың басы бір деңгейде
  const aligned = (arr) => {
    const tol = h * 0.012;
    let best = 0;
    for (const v of arr) { let c = 0; for (const u of arr) if (Math.abs(u - v) <= tol) c++; if (c > best) best = c; }
    return best / arr.length;
  };
  const aT = aligned(tops), aB = aligned(bots);
  // жолдардың басы (тураланған шет) жоғарыда → бетті сағат тіліне қарсы бұрамыз (270°); төменде → 90°
  if (aT > aB + 0.05) return 270;
  if (aB > aT + 0.05) return 90;
  return 270;
}

/** Бұрыштарды үлкенірек кескінде қайта нақтылау (quad — сол кескіннің координатасында). */
export function refineOn(imageData, quad) {
  const { data, width: w, height: h } = imageData;
  const g = boxBlur(toGray(data, w, h), w, h, 1);
  return refineQuad(g, w, h, quad);
}

/** Кадрдың анықтығы (Лаплас дисперсиясы): үлкен — анық, кіші — бұлыңғыр. */
export function sharpness(imageData) {
  const { data, width: w, height: h } = imageData;
  const g = toGray(data, w, h);
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const i = y * w + x;
    const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
    s += v; s2 += v * v; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}
