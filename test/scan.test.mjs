// node test/scan.test.mjs — жиек табу мен перспективаны жасанды суретпен тексеру
import { detectQuad, warp, outputSize, applyFilter } from '../js/scan.js';
const mk = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
function inside(q, x, y) { let c = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
let fails = 0;
const cases = [
  [[60, 40], [330, 70], [310, 280], [40, 250]],
  [[120, 20], [380, 60], [300, 290], [20, 230]],
  [[10, 10], [390, 15], [385, 290], [15, 285]],
];
for (const q of cases) {
  const img = mk(400, 300);
  for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) {
    const p = (y * 400 + x) * 4;
    const v = inside(q, x + 0.5, y + 0.5) ? 225 + ((x * 7 + y * 3) % 20) : 60 + ((x + y) % 30);
    img.data[p] = img.data[p + 1] = img.data[p + 2] = v; img.data[p + 3] = 255;
  }
  // «мәтін» жолдары
  const r = detectQuad(img);
  const err = Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1])));
  console.log(r.ok ? 'ok ' : 'NOK', 'max қате', err.toFixed(1), JSON.stringify(r.quad.map(p => p.map(Math.round))));
  if (!r.ok || err > 6) fails++;
  const [ow, oh] = outputSize(r.quad, 800);
  const out = warp(img, r.quad, ow, oh, mk);
  let bright = 0; for (let i = 0; i < out.data.length; i += 4) if (out.data[i] > 200) bright++;
  const frac = bright / (ow * oh);
  console.log('   түзетілген', ow, oh, 'ақ үлесі', frac.toFixed(3));
  if (frac < 0.97) fails++;
  applyFilter(out, 'bw'); applyFilter(warp(img, r.quad, ow, oh, mk), 'color');
}
// жиексіз (біркелкі) сурет — сенімсіз деп шығуы керек
const flat = mk(400, 300); flat.data.fill(128);
console.log('біркелкі:', detectQuad(flat).ok ? 'ok (ҚАТЕ)' : 'сенімсіз (дұрыс)');
console.log(fails ? `ҚАТЕЛЕР: ${fails}` : 'БӘРІ ДҰРЫС');
process.exit(fails ? 1 : 0);
