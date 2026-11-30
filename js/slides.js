// Презентация: модель, тақырыптар, үлгілер, салу, PDF/PowerPoint сақтау және өңдегіш (Mac нұсқасындағыдай).
// Слайд координаталары: 1280 × 720 (16:9), бастауы — сол жақ жоғарғы бұрыш, y төмен қарай.
// Файл пішімі (.qalamslides) Mac нұсқасымен бірдей — бір-бірінде ашуға болады.

export const SW = 1280, SH = 720;

// ======================= түстер =======================

const C = (hex, a = 1) => ({ r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255, a });
const withA = (c, a) => ({ ...c, a });
const ceq = (x, y) => !!x && !!y && ['r', 'g', 'b', 'a'].every((k) => Math.abs((x[k] ?? 1) - (y[k] ?? 1)) < 0.002);
const css = (c) => (c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a ?? 1})` : 'transparent');
const hex6 = (c) => [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
export const toHex = (c) => '#' + hex6(c || C(0));
export const fromHex = (h) => C(parseInt(h.slice(1), 16));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
})).toUpperCase();

// ======================= тақырыптар =======================

const T = (id, name, bg, title, body, accent, accent2, soft, titleFont = 'Arial', bodyFont = 'Arial', extra = {}) =>
  ({ id, name, bg: C(bg), title: C(title), body: C(body), accent: C(accent), accent2: C(accent2), soft: C(soft), titleFont, bodyFont, mono: 'Courier New', ...extra });

export const THEMES = [
  T('violet', 'Күлгін', 0xFFFFFF, 0x312E81, 0x334155, 0x6D28D9, 0xF59E0B, 0xEDE9FE),
  T('night', 'Түнгі', 0x0F172A, 0xFFFFFF, 0xCBD5E1, 0x38BDF8, 0xF472B6, 0x1E293B),
  T('forest', 'Орман', 0xF7FBF4, 0x14532D, 0x365314, 0x16A34A, 0xCA8A04, 0xDCFCE7),
  T('sea', 'Теңіз', 0xF0F9FF, 0x0C4A6E, 0x1E3A5F, 0x0284C7, 0x14B8A6, 0xE0F2FE),
  T('sun', 'Күн', 0xFFFBF5, 0x9A3412, 0x44403C, 0xEA580C, 0xE11D48, 0xFFEDD5),
  T('classic', 'Классика', 0xFFFFFF, 0x111827, 0x374151, 0x1D4ED8, 0x9CA3AF, 0xF3F4F6, 'Times New Roman', 'Times New Roman'),
  T('orman-dark', 'Орман PRO (қараңғы)', 0x07110B, 0xF1F5EE, 0xB4C2B8, 0x86E05A, 0xF97316, 0x16261C, 'Arial', 'Arial',
    { style: 'grid-dark', card: C(0xFFFFFF, 0.045), cardStroke: C(0xFFFFFF, 0.10) }),
  T('orman-light', 'Орман PRO (ашық)', 0xF5F7F2, 0x0E1A12, 0x4B5563, 0x1F8A3B, 0xD97706, 0xE3F1DF, 'Arial', 'Arial',
    { style: 'grid-light', card: C(0xFFFFFF, 0.92), cardStroke: C(0x0E1A12, 0.08) }),
  T('orman-ember', 'Орман PRO (қызғылт)', 0x120806, 0xFFF4EC, 0xC9B3A6, 0xFF7A3D, 0x86E05A, 0x2A140D, 'Arial', 'Arial',
    { style: 'grid-ember', card: C(0xFFFFFF, 0.04), cardStroke: C(0xFFFFFF, 0.10) }),
];
export const themeBy = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
const roleColor = (t, r) => ({ title: t.title, body: t.body, accent: t.accent, accent2: t.accent2, soft: t.soft, card: t.card || t.soft }[r] || null);

// ======================= элементтер мен үлгілер =======================

const blank = (kind, x, y, w, h, role = 'plain') => ({
  id: uuid(), kind, x, y, w, h, role, text: '', fontSize: 28, bold: false, italic: false, align: 0, bullets: false,
  color: C(0x111111), fill: null, stroke: null, strokeW: 0, radius: 0, image: null, font: null, hi: null, hiColor: null, kern: null,
});

function text(t, [x, y, w, h], size, role, th, o = {}) {
  const e = blank('text', x, y, w, h, o.color ? 'plain' : role);
  e.text = t; e.fontSize = size; e.bold = !!o.bold; e.align = o.align || 0; e.bullets = !!o.bullets;
  e.font = o.mono ? th.mono : role === 'title' ? th.titleFont : th.bodyFont;
  e.color = o.color || roleColor(th, role) || C(0x111111);
  if (o.kern != null) e.kern = o.kern;
  if (o.hi) { e.hi = o.hi; e.hiColor = th.accent; }
  return e;
}
function shape(kind, [x, y, w, h], role, th, radius = 0) {
  const e = blank(kind, x, y, w, h, role);
  e.fill = roleColor(th, role); e.radius = radius;
  if (kind === 'line') { e.fill = null; e.stroke = roleColor(th, role); e.strokeW = 4; }
  return e;
}
const imageSlot = ([x, y, w, h], radius = 0) => { const e = blank('image', x, y, w, h); e.radius = radius; return e; };
function card([x, y, w, h], th, radius = 18) {
  const e = blank('rect', x, y, w, h, 'card');
  e.fill = th.card || th.soft; e.stroke = th.cardStroke || withA(th.accent, 0.25); e.strokeW = 1.5; e.radius = radius;
  return e;
}
const mctx = document.createElement('canvas').getContext('2d');
function tag(label, x, y, th) {
  const t = '●  ' + label.toUpperCase();
  mctx.font = `bold 15px ${cssFont(th.mono)}`;
  const w = mctx.measureText(t).width + t.length * 2.2 + 40;
  const pill = blank('rect', x, y, w, 36);
  pill.fill = withA(th.accent, 0.12); pill.stroke = withA(th.accent, 0.35); pill.strokeW = 1.5; pill.radius = 18;
  return [pill, text(t, [x + 18, y + 8, w - 20, 24], 15, 'accent', th, { bold: true, mono: true, kern: 2.2 })];
}
const header = (th) => text('Жоба · Мекеме', [800, 42, 394, 22], 13, 'body', th, { align: 2, mono: true, kern: 2, color: withA(th.body, 0.7) });
function ring(cx, cy, r, th, a) { const e = blank('ellipse', cx - r, cy - r, 2 * r, 2 * r); e.stroke = withA(th.accent, a); e.strokeW = 1.5; return e; }
function dot(cx, cy, r, col) { const e = blank('ellipse', cx - r, cy - r, 2 * r, 2 * r); e.fill = col; return e; }

export const LAYOUTS = [
  ['title', 'Титул слайд'], ['bullets', 'Тақырып және тізім'], ['cards4', 'Төрт карточка (белгішемен)'], ['grid6', 'Алты модуль (01–06)'],
  ['stats', 'Мәтін және сандар'], ['compare', 'Бұрын → Қазір салыстыру'], ['textImage', 'Мәтін және сурет'], ['photoStats', 'Сурет және үш көрсеткіш'],
  ['twoColumns', 'Екі баған'], ['section', 'Бөлім басы'], ['imageFull', 'Үлкен сурет'], ['blank', 'Бос слайд'], ['thanks', 'Соңғы слайд (рахмет)'],
];

function richSlide(l, th) {
  const styled = !!th.style;
  const e = [];
  const titleR = [86, 142, 1108, 76];
  switch (l) {
    case 'title':
      if (!styled) return null;
      [70, 140, 210, 280].forEach((r, k) => e.push(ring(955, 340, r, th, 0.30 - k * 0.05)));
      e.push(dot(955, 340, 9, th.accent));
      for (const [x, y] of [[770, 220], [1095, 200], [1080, 470], [820, 505], [1235, 330]]) e.push(dot(x, y, 5, withA(th.accent, 0.9)));
      e.push(dot(1052, 412, 7, th.accent2));
      e.push(imageSlot([86, 160, 100, 100], 22));
      e.push(text('ЖОБА · DIGITAL TWIN', [208, 198, 560, 26], 17, 'accent', th, { bold: true, mono: true, kern: 3.5 }));
      e.push(text('ЖОБА PRO', [80, 276, 860, 150], 118, 'title', th, { bold: true, kern: -1, hi: 'PRO' }));
      e.push(text('ЖОБАНЫҢ ҚЫСҚАША\nСИПАТТАМАСЫ', [86, 428, 700, 96], 34, 'title', th, { bold: true }));
      e.push(text('Бір сөйлеммен: жоба не істейді және кімге көмектеседі. Мәтінді өзгерту үшін екі рет басыңыз.', [86, 534, 680, 80], 23, 'body', th));
      e.push(text('сайт.kz · © 2026 Автордың аты-жөні', [86, 662, 900, 22], 14, 'body', th, { mono: true, kern: 1, color: withA(th.body, 0.75) }));
      break;
    case 'thanks':
      if (!styled) return null;
      e.push(imageSlot([592, 190, 96, 96], 22));
      e.push(text('ЖОБА PRO', [140, 300, 1000, 140], 112, 'title', th, { bold: true, align: 1, kern: -1, hi: 'PRO' }));
      e.push(text('ҚЫСҚАША ҰРАН НЕМЕСЕ РАХМЕТ', [140, 438, 1000, 48], 30, 'title', th, { bold: true, align: 1 }));
      e.push(text('сайт.kz', [140, 500, 1000, 36], 26, 'accent', th, { bold: true, align: 1, mono: true }));
      e.push(text('© 2026 Автордың аты-жөні · жоба', [140, 662, 1000, 22], 14, 'body', th, { align: 1, mono: true, kern: 1, color: withA(th.body, 0.75) }));
      break;
    case 'section':
      if (!styled) return null;
      e.push(header(th), ...tag('Бөлім', 560, 250, th));
      e.push(text('Бөлімнің атауы', [120, 306, 1040, 90], 66, 'title', th, { bold: true, align: 1, hi: 'атауы' }));
      e.push(text('Қысқаша түсініктеме — бір-екі сөйлем', [160, 410, 960, 50], 26, 'body', th, { align: 1 }));
      break;
    case 'stats': {
      e.push(header(th), ...tag('Негізгі ой', 86, 92, th));
      e.push(text('СІЗ НӘТИЖЕНІ КӨРЕСІЗ.\nАСТЫНДА — ТҰТАС ЖҮЙЕ', [86, 146, 560, 256], 48, 'title', th, { bold: true, hi: 'АСТЫНДА — ТҰТАС ЖҮЙЕ' }));
      e.push(text('Мұнда негізгі ойды түсіндіретін 2–3 сөйлем жазылады. Мәтінді өзгерту үшін екі рет басыңыз.', [86, 412, 540, 140], 23, 'body', th));
      [['31 491', 'бірінші көрсеткіш'], ['≈497', 'екінші көрсеткіш']].forEach(([big, small], i) => {
        const x = 86 + i * 262;
        e.push(card([x, 566, 248, 108], th));
        e.push(text(big, [x + 18, 580, 220, 50], 42, 'accent', th, { bold: true }));
        e.push(text(small, [x + 18, 634, 220, 28], 18, 'body', th));
      });
      e.push(card([640, 110, 580, 560], th), imageSlot([650, 120, 560, 540], 18));
      break;
    }
    case 'compare': {
      e.push(header(th), ...tag('Бұрынғы тәсіл', 86, 92, th));
      e.push(text('Бұрын және қазір: «айырмашылық»', titleR, 46, 'title', th, { bold: true, hi: '«айырмашылық»' }));
      const rows = [['Қағазбен, қолмен жасалатын жұмыс', 'Цифрлық, бір басумен'], ['Ауданды қолмен есептеу', 'Жүйе өзі есептейді'],
        ['Әр компьютерде бөлек файл', 'Бір база, браузерде'], ['Деректі телефонмен сұрау', 'Телефонда, офлайн'],
        ['Қайда екені белгісіз', 'Картада, тарихымен'], ['Есепті қайта-қайта жазу', 'PDF және Excel өзі шығады']];
      rows.forEach(([old, nw], i) => {
        const x = 86 + (i % 2) * 562, y = 222 + Math.floor(i / 2) * 116;
        e.push(card([x, y, 546, 100], th, 14));
        e.push(text('БҰРЫН', [x + 18, y + 14, 200, 18], 12, 'body', th, { bold: true, mono: true, kern: 2, color: withA(th.body, 0.6) }));
        e.push(text(old, [x + 18, y + 38, 220, 56], 19, 'body', th, { color: withA(th.body, 0.6) }));
        e.push(text('→', [x + 248, y + 30, 40, 40], 30, 'accent', th, { bold: true, align: 1, color: th.accent2 }));
        e.push(text('ҚАЗІР', [x + 296, y + 14, 200, 18], 12, 'accent', th, { bold: true, mono: true, kern: 2, color: th.accent2 }));
        e.push(text(nw, [x + 296, y + 38, 236, 56], 19, 'title', th));
      });
      break;
    }
    case 'grid6':
      e.push(header(th), ...tag('Құрамы', 86, 92, th));
      e.push(text('Алты модуль — бір жүйе', titleR, 46, 'title', th, { bold: true, hi: 'бір жүйе' }));
      for (let i = 0; i < 6; i++) {
        const x = 86 + (i % 3) * 376, y = 228 + Math.floor(i / 3) * 202;
        e.push(card([x, y, 356, 186], th));
        e.push(text(String(i + 1).padStart(2, '0'), [x + 22, y + 22, 80, 24], 18, 'body', th, { bold: true, mono: true, color: withA(th.body, 0.7) }));
        e.push(text('Модульдің атауы', [x + 22, y + 54, 316, 66], 24, 'title', th, { bold: true }));
        e.push(text('Қысқа сипаттама: не істейді.', [x + 22, y + 118, 316, 56], 19, 'body', th));
      }
      break;
    case 'photoStats':
      e.push(header(th), ...tag('Нақты мысал', 86, 92, th));
      e.push(text('Нақты мысалдың атауы', titleR, 46, 'title', th, { bold: true, hi: 'атауы' }));
      e.push(card([86, 214, 600, 420], th, 10), imageSlot([96, 224, 580, 400], 6));
      [['174,95 га', 'бірінші көрсеткіш'], ['10 телім', 'екінші көрсеткіш'], ['A2 · 1:25 000', 'үшінші көрсеткіш']].forEach(([big, small], i) => {
        const y = 210 + i * 142;
        e.push(card([724, y, 432, 128], th));
        e.push(text(big, [748, y + 18, 396, 58], 46, 'accent', th, { bold: true }));
        e.push(text(small, [748, y + 80, 396, 30], 19, 'body', th));
      });
      break;
    case 'cards4':
      e.push(header(th), ...tag('Мүмкіндіктер', 86, 92, th));
      e.push(text('Төрт негізгі мүмкіндік, бір жерде', titleR, 46, 'title', th, { bold: true, hi: 'бір жерде' }));
      ['✦', '✎', '◎', '➤'].forEach((sym, i) => {
        const x = 86 + (i % 2) * 562, y = 228 + Math.floor(i / 2) * 200;
        e.push(card([x, y, 546, 182], th));
        const ic = blank('rect', x + 24, y + 26, 46, 46);
        ic.fill = withA(th.accent, 0.14); ic.stroke = withA(th.accent, 0.35); ic.strokeW = 1.5; ic.radius = 11;
        e.push(ic);
        e.push(text(sym, [x + 24, y + 34, 46, 32], 22, 'accent', th, { bold: true, align: 1 }));
        e.push(text('Мүмкіндіктің атауы', [x + 88, y + 34, 430, 36], 26, 'title', th, { bold: true }));
        e.push(text('Екі-үш жолдық түсіндірме: не істейді, қалай көмектеседі.', [x + 24, y + 92, 496, 80], 19, 'body', th));
      });
      break;
    default: return null;
  }
  return { id: uuid(), bg: { ...th.bg }, style: th.style || null, elements: e };
}

export function makeSlide(l, th) {
  const rich = richSlide(l, th);
  if (rich) return rich;
  const s = { id: uuid(), bg: { ...th.bg }, style: th.style || null, elements: [] };
  const e = s.elements;
  switch (l) {
    case 'title':
      e.push(shape('rect', [0, 0, 40, 720], 'accent', th), shape('ellipse', [960, -140, 460, 460], 'soft', th), shape('ellipse', [1110, 520, 260, 260], 'accent2', th));
      e.push(text('Презентацияның тақырыбы', [120, 230, 900, 170], 60, 'title', th, { bold: true }));
      e.push(shape('rect', [124, 418, 140, 8], 'accent2', th));
      e.push(text('Автордың аты-жөні · мекеме · 2026', [120, 450, 900, 60], 26, 'body', th));
      break;
    case 'bullets':
      e.push(shape('rect', [0, 0, 1280, 14], 'accent', th));
      e.push(text('Слайдтың тақырыбы', [90, 60, 1100, 80], 44, 'title', th, { bold: true }));
      e.push(shape('rect', [92, 148, 110, 6], 'accent2', th));
      e.push(text('Бірінші негізгі ой\nЕкінші негізгі ой\nҮшінші негізгі ой\nТөртінші негізгі ой', [90, 200, 1100, 440], 30, 'body', th, { bullets: true }));
      break;
    case 'textImage':
      e.push(shape('rect', [0, 0, 1280, 14], 'accent', th));
      e.push(text('Слайдтың тақырыбы', [80, 70, 560, 130], 42, 'title', th, { bold: true }));
      e.push(text('Мұнда түсіндірме мәтін жазылады. Мәтінді өзгерту үшін екі рет басыңыз.', [80, 220, 540, 400], 26, 'body', th));
      e.push(shape('rect', [690, 90, 520, 540], 'soft', th, 24), imageSlot([710, 110, 480, 500]));
      break;
    case 'twoColumns':
      e.push(shape('rect', [0, 0, 1280, 14], 'accent', th));
      e.push(text('Слайдтың тақырыбы', [90, 60, 1100, 80], 44, 'title', th, { bold: true }));
      e.push(shape('rect', [90, 180, 530, 470], 'soft', th, 20), shape('rect', [660, 180, 530, 470], 'soft', th, 20));
      e.push(text('Бірінші бағыт', [120, 205, 470, 60], 30, 'accent', th, { bold: true }));
      e.push(text('Бірінші ой\nЕкінші ой\nҮшінші ой', [120, 275, 470, 350], 26, 'body', th, { bullets: true }));
      e.push(text('Екінші бағыт', [690, 205, 470, 60], 30, 'accent', th, { bold: true }));
      e.push(text('Бірінші ой\nЕкінші ой\nҮшінші ой', [690, 275, 470, 350], 26, 'body', th, { bullets: true }));
      break;
    case 'section': {
      s.bg = { ...th.accent };
      e.push(shape('ellipse', [-160, 420, 520, 520], 'accent2', th));
      const tt = text('Бөлімнің атауы', [160, 270, 960, 110], 64, 'plain', th, { bold: true, align: 1 });
      tt.color = C(0xFFFFFF); tt.font = th.titleFont;
      const st = text('Қысқаша түсініктеме', [160, 390, 960, 60], 28, 'plain', th, { align: 1 });
      st.color = C(0xFFFFFF, 0.85);
      e.push(tt, st);
      break;
    }
    case 'imageFull': {
      e.push(imageSlot([0, 0, 1280, 580]), shape('rect', [0, 580, 1280, 140], 'accent', th));
      const tt = text('Суреттің сипаттамасы', [80, 615, 1120, 70], 36, 'plain', th, { bold: true });
      tt.color = C(0xFFFFFF);
      e.push(tt);
      break;
    }
    case 'thanks':
      e.push(shape('ellipse', [1000, -120, 420, 420], 'soft', th), shape('ellipse', [-120, 520, 340, 340], 'accent2', th));
      e.push(text('Назарларыңызға рахмет!', [140, 250, 1000, 110], 64, 'title', th, { bold: true, align: 1 }));
      e.push(text('Сұрақтарыңыз болса, қуана жауап беремін', [140, 380, 1000, 60], 28, 'body', th, { align: 1 }));
      break;
    default: break;
  }
  return s;
}

export function starterDeck(th) {
  const ls = th.style ? ['title', 'stats', 'compare', 'grid6', 'photoStats', 'cards4', 'thanks'] : ['title', 'bullets', 'textImage', 'thanks'];
  return { theme: th.id, slides: ls.map((l) => makeSlide(l, th)) };
}

/** Бүкіл презентацияның түстерін жаңа тақырыпқа ауыстырады. */
export function applyTheme(deck, t) {
  const old = themeBy(deck.theme);
  deck.theme = t.id;
  for (const s of deck.slides) {
    if ((s.style || null) === (old.style || null)) s.style = t.style || null;
    if (ceq(s.bg, old.bg)) s.bg = { ...t.bg };
    else if (ceq(s.bg, old.accent)) s.bg = { ...t.accent };
    for (const e of s.elements) {
      const c = roleColor(t, e.role);
      if (c) {
        if (e.kind === 'text') e.color = { ...c }; else if (e.kind === 'line') e.stroke = { ...c }; else e.fill = { ...c };
        if (e.role === 'card') e.stroke = t.cardStroke || withA(t.accent, 0.25);
      }
      if (ceq(e.hiColor, old.accent)) e.hiColor = { ...t.accent };
      if (e.kind !== 'text' && e.role === 'plain') {
        if (ceq(e.stroke, withA(old.accent, 0.35))) e.stroke = withA(t.accent, 0.35);
        if (ceq(e.fill, withA(old.accent, 0.12))) e.fill = withA(t.accent, 0.12);
        if (ceq(e.stroke, withA(old.accent, 0.22))) e.stroke = withA(t.accent, 0.22);
      }
      if (e.kind === 'text' && e.role === 'plain' && ceq(e.color, old.accent)) e.color = { ...t.accent };
      if (e.kind === 'text' && e.font && (e.font === old.titleFont || e.font === old.bodyFont)) e.font = e.role === 'title' ? t.titleFont : t.bodyFont;
    }
  }
}

// ======================= мәтін орналастыру =======================

export function cssFont(name) {
  const n = name || 'Arial';
  if (/courier|mono/i.test(n)) return `"${n}", "Courier New", Courier, "Liberation Mono", monospace`;
  if (/times|serif|georgia/i.test(n)) return `"${n}", "Times New Roman", Times, "Liberation Serif", serif`;
  return `"${n}", Arial, "Liberation Sans", Helvetica, sans-serif`;
}
const metrics = (name) => (/courier/i.test(name || '') ? { asc: 0.833, lh: 1.133 } : /times/i.test(name || '') ? { asc: 0.891, lh: 1.15 } : { asc: 0.905, lh: 1.15 });
export const fontCss = (e, k = 1) => `${e.italic ? 'italic ' : ''}${e.bold ? 'bold ' : ''}${Math.max(4, e.fontSize * k)}px ${cssFont(e.font)}`;

/**
 * Мәтін блогын жолдарға бөледі. Қайтарады: [{base, segs: [{x, s, w, hi}]}] (слайд бірлігімен, блоктың сол жақ жоғарғы бұрышынан).
 * Mac-тағыдай: сөз бойынша тасымалдау, абзацтан кейін 0,25 өлшем аралық, маркер «•» және ілінген шегініс.
 */
export function layoutText(e) {
  mctx.font = fontCss(e);
  const kern = e.kern || 0;
  const mw = (s) => mctx.measureText(s).width + kern * [...s].length;
  const m = metrics(e.font), size = e.fontSize, lh = size * m.lh;
  const ind = e.bullets ? size * 1.1 : 0;
  const lines = [];
  let y = 0, off = 0;
  let hiA = -1, hiB = -1;
  if (e.hi) { const i = e.text.indexOf(e.hi); if (i >= 0) { hiA = i; hiB = i + e.hi.length; } }
  for (const para of e.text.split('\n')) {
    const toks = [];
    for (const mm of para.matchAll(/\S+|\s+/g)) toks.push({ s: mm[0], at: off + mm.index, sp: /^\s+$/.test(mm[0]) });
    const bullet = e.bullets && para.length > 0;
    const width = Math.max(1, e.w - ind);
    let cur = [], cw = 0;
    const flush = (last) => {
      while (cur.length && cur[cur.length - 1].sp) { cw -= cur[cur.length - 1].w; cur.pop(); }
      const shift = e.align === 1 ? (width - cw) / 2 : e.align === 2 ? width - cw : 0;
      let x = ind + shift;
      const segs = [];
      for (const t of cur) {
        // ерекшеленген бөлік (hi) бойынша бөлшектейміз
        const parts = [];
        const a = t.at, b = t.at + t.s.length;
        if (hiA < 0 || b <= hiA || a >= hiB) parts.push([t.s, false]);
        else {
          const p0 = Math.max(0, hiA - a), p1 = Math.min(t.s.length, hiB - a);
          if (p0 > 0) parts.push([t.s.slice(0, p0), false]);
          parts.push([t.s.slice(p0, p1), true]);
          if (p1 < t.s.length) parts.push([t.s.slice(p1), false]);
        }
        for (const [s, hi] of parts) { const w = mw(s); segs.push({ x, s, w, hi }); x += w; }
      }
      lines.push({ base: y + size * m.asc, segs, bullet: bullet && lines.length === firstLine, w: cw });
      y += lh;
      cur = []; cw = 0;
      void last;
    };
    const firstLine = lines.length;
    for (const t of toks) {
      t.w = mw(t.s);
      if (t.sp) { if (cur.length) { cur.push(t); cw += t.w; } continue; }
      if (cw + t.w > width + 0.5 && cur.length) flush(false);
      if (t.w > width) {
        // тым ұзын сөз — әріптеп бөлеміз
        let piece = '', pa = t.at;
        for (const ch of t.s) {
          const w = mw(piece + ch);
          if (w > width && piece) { cur.push({ s: piece, at: pa, w: mw(piece) }); cw += mw(piece); flush(false); pa += piece.length; piece = ''; }
          piece += ch;
        }
        if (piece) { const w = mw(piece); cur.push({ s: piece, at: pa, w }); cw += w; }
        continue;
      }
      cur.push(t); cw += t.w;
    }
    flush(true);
    y += size * 0.25;
    off += para.length + 1;
  }
  return { lines, height: y - size * 0.25 };
}

// ======================= салу =======================

const imgCache = new Map();
/** base64 → ImageBitmap (бір рет ашылады). */
export function imageOf(b64) {
  if (!b64) return null;
  let v = imgCache.get(b64);
  if (!v) {
    v = { bmp: null, p: null };
    v.p = (async () => {
      try {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        v.bmp = await createImageBitmap(new Blob([bin]));
      } catch { v.bmp = null; }
      return v.bmp;
    })();
    if (imgCache.size > 200) imgCache.delete(imgCache.keys().next().value);
    imgCache.set(b64, v);
  }
  return v;
}
/** Слайдтың барлық суреттері ашылғанша күтеді. */
export async function loadImages(s) { await Promise.all(s.elements.filter((e) => e.kind === 'image' && e.image).map((e) => imageOf(e.image).p)); }

function rrect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
  g.beginPath();
  if (r > 0 && g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

/** Фон безендіру: жұмсақ жарық дақтар және тор. */
function decorate(g, style) {
  const glow = (x, y, r, col) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(col)); gr.addColorStop(1, css(withA(col, 0)));
    g.fillStyle = gr; g.fillRect(0, 0, SW, SH);
  };
  if (style === 'grid-light') { glow(1180, 40, 520, C(0xC8F0A8, 0.75)); glow(40, 720, 420, C(0xBFEFD8, 0.6)); }
  else if (style === 'grid-ember') { glow(1280, 720, 760, C(0x8A2D0E, 0.55)); glow(0, 0, 420, C(0x3A1408, 0.6)); }
  else { glow(0, 720, 520, C(0x1E5E3A, 0.55)); glow(980, 320, 520, C(0x173A22, 0.55)); glow(1280, 720, 420, C(0x0F2A3A, 0.5)); }
  g.strokeStyle = style !== 'grid-light' ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= SW; x += 40) { g.moveTo(x, 0); g.lineTo(x, SH); }
  for (let y = 0; y <= SH; y += 40) { g.moveTo(0, y); g.lineTo(SW, y); }
  g.stroke();
}

export function drawBackground(g, s) {
  g.fillStyle = css(s.bg); g.fillRect(0, 0, SW, SH);
  if (s.style) decorate(g, s.style);
}

/** Мәтінді салады. texts берілсе — PDF мәтін қабаты үшін жолдарды жинайды. */
function drawText(g, e, texts) {
  const { lines } = layoutText(e);
  g.font = fontCss(e);
  g.textBaseline = 'alphabetic';
  const kern = e.kern || 0;
  for (const ln of lines) {
    const y = e.y + ln.base;
    if (ln.bullet) { g.fillStyle = css(e.color); g.fillText('•', e.x, y); }
    for (const sg of ln.segs) {
      g.fillStyle = css(sg.hi ? e.hiColor || e.color : e.color);
      if (kern) { let x = e.x + sg.x; for (const ch of sg.s) { g.fillText(ch, x, y); x += g.measureText(ch).width + kern; } }
      else g.fillText(sg.s, e.x + sg.x, y);
    }
    if (texts) {
      const str = ln.segs.map((s) => s.s).join('');
      if (str.trim() && ln.segs.length) texts.push({ x: e.x + ln.segs[0].x, y, size: e.fontSize, str, w: ln.segs.reduce((a, s) => a + s.w, 0) });
    }
  }
}

export function drawElement(g, e, { placeholders = false, texts = null } = {}) {
  g.save();
  if (e.kind === 'rect' || e.kind === 'ellipse') {
    if (e.kind === 'ellipse') { g.beginPath(); g.ellipse(e.x + e.w / 2, e.y + e.h / 2, Math.abs(e.w / 2), Math.abs(e.h / 2), 0, 0, Math.PI * 2); }
    else rrect(g, e.x, e.y, e.w, e.h, e.radius);
    if (e.fill) { g.fillStyle = css(e.fill); g.fill(); }
    if (e.stroke && e.strokeW > 0) { g.strokeStyle = css(e.stroke); g.lineWidth = e.strokeW; g.stroke(); }
  } else if (e.kind === 'line') {
    g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x + e.w, e.y + e.h);
    g.strokeStyle = css(e.stroke || e.color); g.lineWidth = Math.max(1, e.strokeW); g.lineCap = 'round'; g.stroke();
  } else if (e.kind === 'text') {
    drawText(g, e, texts);
  } else if (e.kind === 'image') {
    const bmp = e.image ? imageOf(e.image).bmp : null;
    if (bmp) {
      rrect(g, e.x, e.y, e.w, e.h, e.radius); g.clip();
      const k = Math.max(e.w / bmp.width, e.h / bmp.height);
      g.drawImage(bmp, e.x + e.w / 2 - (bmp.width * k) / 2, e.y + e.h / 2 - (bmp.height * k) / 2, bmp.width * k, bmp.height * k);
    } else if (placeholders) {
      g.fillStyle = 'rgba(128,128,128,0.12)'; g.fillRect(e.x, e.y, e.w, e.h);
      g.strokeStyle = 'rgba(115,115,115,0.7)'; g.lineWidth = 3; g.setLineDash([14, 10]);
      g.strokeRect(e.x + 1.5, e.y + 1.5, e.w - 3, e.h - 3); g.setLineDash([]);
      const fs = Math.min(32, e.w / 10);
      g.fillStyle = 'rgb(89,89,89)'; g.font = `500 ${fs}px -apple-system, "Segoe UI", Arial, sans-serif`; g.textAlign = 'center';
      g.fillText('Сурет қою үшін', e.x + e.w / 2, e.y + e.h / 2 - fs * 0.15);
      g.fillText('екі рет басыңыз', e.x + e.w / 2, e.y + e.h / 2 + fs * 1.05);
    }
  }
  g.restore();
}

/** Слайдты салады (контекст слайд координатасында). */
export function drawSlide(g, s, { placeholders = false, skip = null, texts = null } = {}) {
  drawBackground(g, s);
  for (const e of s.elements) if (e.id !== skip) drawElement(g, e, { placeholders, texts });
}

/** Слайдтың суреті (canvas) — нобай, көрсету, PDF үшін. */
export async function slideCanvas(s, width, opts = {}) {
  await loadImages(s);
  const c = document.createElement('canvas');
  c.width = Math.round(width); c.height = Math.round((width * SH) / SW);
  const g = c.getContext('2d');
  g.scale(c.width / SW, c.height / SH);
  drawSlide(g, s, opts);
  return c;
}

// ======================= PDF =======================

export async function deckToPdf(deck, title, progress = () => {}) {
  const { writePdf } = await import('./office.js');
  const pages = [];
  const W = 960, H = 540, k = W / SW;
  for (const [i, s] of deck.slides.entries()) {
    progress(i, deck.slides.length);
    const texts = [];
    const c = await slideCanvas(s, 1920, { texts });
    const jpeg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer());
    c.width = c.height = 1;
    pages.push({ W, H, jpeg, texts: texts.map((t) => ({ x: t.x * k, y: t.y * k, size: t.size * k, str: t.str, w: t.w * k })) });
  }
  return writePdf(pages, title);
}

// ======================= PowerPoint (.pptx) =======================

const EMU = 9525;
const ex = (v) => Math.round(v * EMU);
const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xfrm = (x, y, w, h) => `<a:xfrm><a:off x="${ex(x)}" y="${ex(y)}"/><a:ext cx="${ex(Math.max(w, 1))}" cy="${ex(Math.max(h, 1))}"/></a:xfrm>`;
const solid = (c) => `<a:solidFill><a:srgbClr val="${hex6(c)}">${(c.a ?? 1) < 0.999 ? `<a:alpha val="${Math.round(c.a * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`;

function textShape(el, id) {
  const algn = ['l', 'ctr', 'r'][Math.max(0, Math.min(2, el.align))];
  const font = xesc(el.font || 'Arial');
  const spc = el.kern != null ? ` spc="${Math.round(el.kern * 75)}"` : '';
  const rpr = (c) => `<a:rPr lang="kk-KZ" sz="${Math.round(el.fontSize * 75)}" b="${el.bold ? 1 : 0}" i="${el.italic ? 1 : 0}"${spc} dirty="0">${solid(c)}<a:latin typeface="${font}"/><a:cs typeface="${font}"/></a:rPr>`;
  let paras = '';
  for (const line of el.text.split('\n')) {
    const sa = `<a:spcAft><a:spcPts val="${Math.round(el.fontSize * 0.75 * 25)}"/></a:spcAft>`;
    const bu = el.bullets && line
      ? `<a:pPr marL="${ex(el.fontSize * 1.1)}" indent="-${ex(el.fontSize * 1.1)}" algn="${algn}">${sa}<a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>`
      : `<a:pPr algn="${algn}">${sa}<a:buNone/></a:pPr>`;
    let runs = '';
    const i = el.hi ? line.indexOf(el.hi) : -1;
    if (el.hi && i >= 0) {
      for (const [t, c] of [[line.slice(0, i), el.color], [el.hi, el.hiColor || el.color], [line.slice(i + el.hi.length), el.color]]) if (t) runs += `<a:r>${rpr(c)}<a:t>${xesc(t)}</a:t></a:r>`;
    } else if (line) runs = `<a:r>${rpr(el.color)}<a:t>${xesc(line)}</a:t></a:r>`;
    paras += `<a:p>${bu}${line ? runs : `<a:endParaRPr lang="kk-KZ" sz="${Math.round(el.fontSize * 75)}"/>`}</a:p>`;
  }
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
    + `<p:spPr>${xfrm(el.x, el.y, el.w, el.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
    + `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

function geomShape(el, id) {
  if (el.kind === 'line') {
    const flipH = el.w < 0, flipV = el.h < 0;
    const x = Math.min(el.x, el.x + el.w), y = Math.min(el.y, el.y + el.h);
    return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Line ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>`
      + `<p:spPr><a:xfrm${flipH ? ' flipH="1"' : ''}${flipV ? ' flipV="1"' : ''}><a:off x="${ex(x)}" y="${ex(y)}"/><a:ext cx="${ex(Math.abs(el.w))}" cy="${ex(Math.abs(el.h))}"/></a:xfrm>`
      + `<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${ex(Math.max(1, el.strokeW))}" cap="rnd">${solid(el.stroke || el.color)}</a:ln></p:spPr></p:cxnSp>`;
  }
  let geom = `<a:prstGeom prst="${el.kind === 'ellipse' ? 'ellipse' : 'rect'}"><a:avLst/></a:prstGeom>`;
  if (el.kind === 'rect' && el.radius > 0) {
    const adj = Math.round(Math.min(50000, (el.radius / Math.max(1, Math.min(el.w, el.h))) * 100000));
    geom = `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`;
  }
  const fill = el.fill ? solid(el.fill) : '<a:noFill/>';
  const ln = el.stroke && el.strokeW > 0 ? `<a:ln w="${ex(el.strokeW)}">${solid(el.stroke)}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el.x, el.y, el.w, el.h)}${geom}${fill}${ln}</p:spPr></p:sp>`;
}

const canvasPng = async (c) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());

/** Суретті жақтауға толтыра қиып, PNG етеді. */
async function croppedPng(el) {
  const v = imageOf(el.image); const bmp = await v.p;
  if (!bmp) return null;
  const k2 = 2, w = Math.max(1, Math.round(el.w * k2)), h = Math.max(1, Math.round(el.h * k2));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const k = Math.max(w / bmp.width, h / bmp.height);
  g.drawImage(bmp, (w - bmp.width * k) / 2, (h - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  return canvasPng(c);
}

function themeXML(t) {
  const c = (n, col) => `<a:${n}><a:srgbClr val="${hex6(col)}"/></a:${n}>`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="QalamPRO"><a:themeElements>'
    + '<a:clrScheme name="QalamPRO">' + c('dk1', C(0)) + c('lt1', C(0xFFFFFF)) + c('dk2', t.title) + c('lt2', t.soft)
    + c('accent1', t.accent) + c('accent2', t.accent2) + c('accent3', C(0x10B981)) + c('accent4', C(0x6366F1))
    + c('accent5', C(0xF59E0B)) + c('accent6', C(0xEF4444)) + c('hlink', C(0x2563EB)) + c('folHlink', C(0x7C3AED)) + '</a:clrScheme>'
    + `<a:fontScheme name="QalamPRO"><a:majorFont><a:latin typeface="${xesc(t.titleFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>`
    + `<a:minorFont><a:latin typeface="${xesc(t.bodyFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>`
    + '<a:fmtScheme name="QalamPRO"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>'
    + '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>'
    + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
    + '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>'
    + '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
}

export async function deckToPptx(deck) {
  const { zip } = await import('./convert.js');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  const CT = 'application/vnd.openxmlformats-officedocument.';
  const n = deck.slides.length, th = themeBy(deck.theme);
  const files = [];
  const put = (name, data) => files.push({ name, data });
  let types = head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
    + `<Override PartName="/ppt/presentation.xml" ContentType="${CT}presentationml.presentation.main+xml"/>`
    + `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}presentationml.slideMaster+xml"/>`
    + `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}presentationml.slideLayout+xml"/>`
    + `<Override PartName="/ppt/theme/theme1.xml" ContentType="${CT}theme+xml"/>`
    + `<Override PartName="/ppt/presProps.xml" ContentType="${CT}presentationml.presProps+xml"/>`
    + `<Override PartName="/ppt/viewProps.xml" ContentType="${CT}presentationml.viewProps+xml"/>`
    + `<Override PartName="/ppt/tableStyles.xml" ContentType="${CT}presentationml.tableStyles+xml"/>`
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    + `<Override PartName="/docProps/app.xml" ContentType="${CT}extended-properties+xml"/>`;
  for (let i = 1; i <= n; i++) types += `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="${CT}presentationml.slide+xml"/>`;
  put('[Content_Types].xml', types + '</Types>');
  put('_rels/.rels', head + `<Relationships ${RELS}><Relationship Id="rId1" Type="${REL}officeDocument" Target="ppt/presentation.xml"/>`
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + `<Relationship Id="rId3" Type="${REL}extended-properties" Target="docProps/app.xml"/></Relationships>`);
  put('docProps/core.xml', head + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>QalamPRO</dc:title><dc:creator>QalamPRO</dc:creator></cp:coreProperties>');
  put('docProps/app.xml', head + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>QalamPRO</Application><Slides>${n}</Slides></Properties>`);
  let presRels = `<Relationship Id="rId1" Type="${REL}slideMaster" Target="slideMasters/slideMaster1.xml"/>`, sldIds = '';
  for (let i = 0; i < n; i++) { presRels += `<Relationship Id="rId${i + 10}" Type="${REL}slide" Target="slides/slide${i + 1}.xml"/>`; sldIds += `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`; }
  presRels += `<Relationship Id="rId2" Type="${REL}theme" Target="theme/theme1.xml"/><Relationship Id="rId3" Type="${REL}presProps" Target="presProps.xml"/>`
    + `<Relationship Id="rId4" Type="${REL}viewProps" Target="viewProps.xml"/><Relationship Id="rId5" Type="${REL}tableStyles" Target="tableStyles.xml"/>`;
  put('ppt/_rels/presentation.xml.rels', head + `<Relationships ${RELS}>${presRels}</Relationships>`);
  put('ppt/presentation.xml', head + `<p:presentation ${ns} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`
    + (n ? `<p:sldIdLst>${sldIds}</p:sldIdLst>` : '') + '<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>'
    + '<p:defaultTextStyle><a:defPPr><a:defRPr lang="kk-KZ"/></a:defPPr></p:defaultTextStyle></p:presentation>');
  put('ppt/presProps.xml', head + `<p:presentationPr ${ns}/>`);
  put('ppt/viewProps.xml', head + `<p:viewPr ${ns}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`);
  put('ppt/tableStyles.xml', head + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>');
  const tree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  put('ppt/slideMasters/slideMaster1.xml', head + `<p:sldMaster ${ns}><p:cSld>${tree}</p:spTree></p:cSld>`
    + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
    + '<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>');
  put('ppt/slideMasters/_rels/slideMaster1.xml.rels', head + `<Relationships ${RELS}><Relationship Id="rId1" Type="${REL}slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${REL}theme" Target="../theme/theme1.xml"/></Relationships>`);
  put('ppt/slideLayouts/slideLayout1.xml', head + `<p:sldLayout ${ns} type="blank" preserve="1"><p:cSld name="Blank">${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', head + `<Relationships ${RELS}><Relationship Id="rId1" Type="${REL}slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
  put('ppt/theme/theme1.xml', themeXML(th));

  let media = 0;
  const bgCache = new Map();
  for (const [i, s] of deck.slides.entries()) {
    let rels = `<Relationship Id="rId1" Type="${REL}slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`;
    let shapes = '', id = 2;
    let rn = 100;
    const pic = (png, x, y, w, h, name, prst = 'rect') => {
      // бірдей сурет (фон) бір рет қана жазылады
      let file = typeof png === 'string' ? png : null;
      if (!file) { media++; file = `image${media}.png`; put(`ppt/media/${file}`, png); }
      const rid = `rId${++rn}`;
      rels += `<Relationship Id="${rid}" Type="${REL}image" Target="../media/${file}"/>`;
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
        + `<p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(x, y, w, h)}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    if (s.style) {
      const key = s.style + hex6(s.bg);
      if (!bgCache.has(key)) {
        const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
        const g = c.getContext('2d'); g.scale(1.5, 1.5); drawBackground(g, s);
        media++;
        put(`ppt/media/image${media}.png`, await canvasPng(c));
        bgCache.set(key, `image${media}.png`);
      }
      shapes += pic(bgCache.get(key), 0, 0, SW, SH, 'Background');
    }
    for (const el of s.elements) {
      id++;
      if (el.kind === 'text') shapes += textShape(el, id);
      else if (el.kind === 'image') {
        if (!el.image) continue;
        const png = await croppedPng(el);
        if (png) shapes += pic(png, el.x, el.y, el.w, el.h, `Picture ${id}`, el.radius > 0 ? 'roundRect' : 'rect');
      } else shapes += geomShape(el, id);
    }
    const body = `<p:cSld><p:bg><p:bgPr>${solid(s.bg)}<a:effectLst/></p:bgPr></p:bg>${tree}${shapes}</p:spTree></p:cSld>`;
    put(`ppt/slides/slide${i + 1}.xml`, head + `<p:sld ${ns}>${body}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    put(`ppt/slides/_rels/slide${i + 1}.xml.rels`, head + `<Relationships ${RELS}>${rels}</Relationships>`);
  }
  return zip(files, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}

// ======================= .qalamslides (Mac нұсқасымен бірдей JSON) =======================

const KEYS = ['text', 'fontSize', 'bold', 'italic', 'align', 'bullets', 'strokeW', 'radius'];
export function toFile(deck) {
  return JSON.stringify({
    theme: deck.theme,
    slides: deck.slides.map((s) => {
      const o = { id: s.id, bg: s.bg, elements: s.elements.map((e) => {
        const r = { id: e.id, kind: e.kind, frame: [[e.x, e.y], [e.w, e.h]], role: e.role, color: e.color };
        for (const k of KEYS) r[k] = e[k];
        for (const k of ['fill', 'stroke', 'image', 'font', 'hi', 'hiColor', 'kern']) if (e[k] != null) r[k] = e[k];
        return r;
      }) };
      if (s.style) o.style = s.style;
      return o;
    }),
  });
}
export function fromFile(text) {
  const d = JSON.parse(text);
  if (!Array.isArray(d?.slides) || !d.slides.length) throw new Error('презентация файлы емес');
  const col = (c, def) => (c && typeof c.r === 'number' ? { r: c.r, g: c.g, b: c.b, a: c.a ?? 1 } : def);
  return {
    theme: d.theme || 'violet',
    slides: d.slides.map((s) => ({
      id: s.id || uuid(), bg: col(s.bg, C(0xFFFFFF)), style: s.style || null,
      elements: (s.elements || []).map((e) => {
        const f = e.frame || [[0, 0], [100, 100]];
        const [x, y, w, h] = Array.isArray(f[0]) ? [f[0][0], f[0][1], f[1][0], f[1][1]] : f;
        const o = blank(e.kind || 'rect', x, y, w, h, e.role || 'plain');
        o.id = e.id || uuid();
        for (const k of KEYS) if (e[k] != null) o[k] = e[k];
        o.color = col(e.color, C(0x111111)); o.fill = col(e.fill, null); o.stroke = col(e.stroke, null); o.hiColor = col(e.hiColor, null);
        o.image = e.image || null; o.font = e.font || null; o.hi = e.hi || null; o.kern = e.kern ?? null;
        return o;
      }),
    })),
  };
}

export const cloneEl = (e) => ({ ...JSON.parse(JSON.stringify({ ...e, image: null })), image: e.image, id: uuid() });
export { blank, uuid, C, withA, css };
