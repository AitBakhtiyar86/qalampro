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
  const t = otsu(g);
  const tries = [];
  for (const bright of [true, false]) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = bright ? g[i] > t : g[i] <= t;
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
  if (tries.length && tries[0].ok) return { quad: tries[0].quad, ok: true };
  return { quad: defaultQuad(w, h), ok: false };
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
 * Сүзгілер: 'original' | 'color' (ашық, анық) | 'gray' | 'bw' (құжат: ақ фон, қара жазу).
 * img — ImageData (орнында өзгертіледі).
 */
export function applyFilter(img, kind) {
  if (kind === 'original') return img;
  const { data: d, width: w, height: h } = img;
  const g = toGray(d, w, h);
  if (kind === 'bw') {
    // Брэдли бейімделген шегі: жергілікті орташадан қараңғырақ — қара
    const r = Math.max(8, Math.round(Math.max(w, h) / 40));
    const mean = boxBlur(g, w, h, r);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) {
      const v = g[i] < mean[i] * 0.86 ? Math.max(0, g[i] * 0.5 - 20) : 255;
      d[p] = d[p + 1] = d[p + 2] = v;
    }
    return img;
  }
  // фонды ағартып, жазуды анықтау: жергілікті фон бойынша бөлу (жарықтың біркелкі еместігін кетіреді)
  const r = Math.max(8, Math.round(Math.max(w, h) / 30));
  const bg = boxBlur(boxBlur(g, w, h, r), w, h, r);
  const [lo, hi] = percentiles(g, 0.01, 0.995);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    const k = Math.min(1.6, 235 / Math.max(40, bg[i]));     // фон → ақ
    if (kind === 'gray') {
      let v = g[i] * k;
      v = (v - lo * 0.6) * 255 / (255 - lo * 0.6);
      d[p] = d[p + 1] = d[p + 2] = Math.max(0, Math.min(255, v));
    } else {
      for (let c = 0; c < 3; c++) {
        let v = d[p + c] * k;
        v = (v - lo * 0.5) * 255 / (Math.max(hi, 200) - lo * 0.5);
        d[p + c] = Math.max(0, Math.min(255, v));
      }
      // түсті сәл қанықтыру
      const m = (d[p] + d[p + 1] + d[p + 2]) / 3;
      for (let c = 0; c < 3; c++) d[p + c] = Math.max(0, Math.min(255, m + (d[p + c] - m) * 1.15));
    }
  }
  return img;
}
