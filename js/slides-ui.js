// Презентация өңдегіші (Mac нұсқасындағыдай): сол жақта слайдтар, ортасында слайд, жоғарыда құралдар.

import * as S from './slides.js';

const SVG = (p) => `<svg class="i" viewBox="0 0 24 24">${p}</svg>`;
const IC = {
  slide: SVG('<rect x="3" y="5" width="14" height="10" rx="2"/><path d="M7 19h14V9M19 3v4M17 5h4"/>'),
  text: SVG('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  image: SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  shape: SVG('<rect x="3" y="3" width="10" height="10" rx="1.5"/><circle cx="15.5" cy="15.5" r="5.5"/>'),
  folder: SVG('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  palette: SVG('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.6-1.3-.6-2.1 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4C21 6.7 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>'),
  play: SVG('<path d="M7 4v16l13-8z" fill="currentColor"/>'),
  bullets: SVG('<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>'),
  al0: SVG('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>'),
  al1: SVG('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>'),
  al2: SVG('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>'),
  redo: SVG('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  down: SVG('<path d="m6 9 6 6 6-6"/>'),
};
const SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 88, 96];
const KEY = 'slides:current';

export async function SlidesScreen(scr, api) {
  const { el, icon, esc, toast, back, busy, askName, confirmBox, fileReady, printBytes, Store } = api;
  const st = scr.st || (scr.st = { deck: null, cur: 0, sel: null, undo: [], redo: [], name: 'Презентация', fresh: false });

  // ---- сақталған презентация (браузерде) немесе жаңасы ----
  if (!st.deck) {
    try {
      const f = await Store.getFile(KEY);
      if (f?.deck) { st.deck = S.fromFile(f.deck); st.name = f.name || st.name; }
    } catch { /* жаңасын бастаймыз */ }
    if (!st.deck) { st.deck = S.starterDeck(S.THEMES[0]); st.fresh = true; }
  }

  const s = el(`<div class="screen sl">
    <div class="bar mac"><button class="ib bk" aria-label="Артқа">${icon('left')}</button><img class="lg" src="icons/logo-64.png" alt=""><b class="qp">Qalam<span>PRO</span></b><div class="quick">
        <button data-q="save" style="--c:#6366F1" title="Сақтау: PDF, PowerPoint немесе QalamPRO файлы">${icon('save')}</button>
        <button data-q="print" class="qo" style="--c:#10B981" title="Басып шығару">${icon('print')}</button>
      </div><h1 class="nm"></h1><span class="pg"></span>
      <button class="tb un" aria-label="Болдырмау" title="Болдырмау (⌘Z)" disabled>${icon('undo')}</button>
      <button class="tb re" aria-label="Қайталау" title="Қайталау (⇧⌘Z)" disabled>${IC.redo}</button></div>
    <div class="stb">
      <button class="pl" data-a="slide" style="--c:#8B5CF6" title="Жаңа слайд қосу">${IC.slide}<span>Слайд</span>${IC.down}</button>
      <button class="pl" data-a="text" style="--c:#F8616A" title="Мәтін қосу">${IC.text}<span>Мәтін</span></button>
      <button class="pl" data-a="image" style="--c:#10B981" title="Сурет қосу (немесе суретті слайдқа сүйреп әкеліңіз)">${IC.image}<span>Сурет</span></button>
      <button class="pl" data-a="shape" style="--c:#0EA5E9" title="Фигура қосу">${IC.shape}<span>Фигура</span>${IC.down}</button>
      <i class="sep"></i>
      <select class="sz" title="Мәтін өлшемі">${SIZES.map((v) => `<option>${v}</option>`).join('')}</select>
      <button class="tg" data-a="bold" title="Қалың"><b>B</b></button>
      <button class="tg" data-a="italic" title="Көлбеу"><i style="font-family:Georgia,serif">I</i></button>
      <button class="tg" data-a="bullets" title="Тізім (маркер)">${IC.bullets}</button>
      <span class="seg"><button data-al="0" title="Солға">${IC.al0}</button><button data-al="1" title="Ортаға">${IC.al1}</button><button data-al="2" title="Оңға">${IC.al2}</button></span>
      <label class="cw" title="Мәтін түсі">Мәтін түсі<input type="color" class="tc"></label>
      <label class="cw" title="Фон түсі: таңдалған фигураның/мәтін блогының іші; ештеңе таңдалмаса — бүкіл слайдтың фоны">Фон түсі<input type="color" class="fc"></label>
      <span class="sp"></span>
      <button class="pl" data-a="file" style="--c:#6366F1" title="Жаңа презентация немесе сақталғанын ашу">${IC.folder}<span>Файл</span>${IC.down}</button>
      <button class="pl" data-a="theme" style="--c:#D946EF" title="Барлық слайдтардың түсін ауыстыру">${IC.palette}<span>Тақырып</span>${IC.down}</button>
      <button class="pl big" data-a="show" style="--c:#F97316" title="Толық экранда көрсету (шығу — Esc)">${IC.play}<span>Көрсету</span></button>
    </div>
    <div class="sbody"><div class="sthumbs"></div><div class="scv"><canvas></canvas><div class="sov"></div></div></div>
    <div class="foot sst"></div>
  </div>`);
  app().append(s);
  const $ = (q) => s.querySelector(q);
  const cv = $('.scv canvas'), wrap = $('.scv'), ov = $('.sov'), thumbs = $('.sthumbs'), status = $('.sst');
  const g = cv.getContext('2d');
  const HINT = 'Мәтінді өзгерту үшін екі рет басыңыз · жылжыту — сүйреу · өлшем — бұрыштағы нүкте · ←→ слайд ауыстыру (ештеңе таңдалмаса)';
  const setStatus = (t) => { status.textContent = t || HINT; };
  setStatus();
  $('.nm').textContent = st.name;
  $('.nm').onclick = async () => { const n = await askName('Презентацияның аты', st.name); if (n) { st.name = n; $('.nm').textContent = n; saveSoon(); } };
  $('.bk').onclick = () => back();

  const deck = () => st.deck;
  const slide = () => st.deck.slides[st.cur];
  const selEl = () => slide()?.elements.find((e) => e.id === st.sel) || null;
  const theme = () => S.themeBy(st.deck.theme);

  // ---- сақтау (браузердің өзінде) ----
  let saveT = 0;
  const saveSoon = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => Store.putFile({ id: KEY, name: st.name, deck: S.toFile(st.deck), created: Date.now() }).catch(() => toast('Сақталмады: жад толы болуы мүмкін')), 500);
  };

  // ---- болдырмау ----
  const snap = () => JSON.stringify({ d: st.deck, c: st.cur });
  const unBtn = $('.un'), reBtn = $('.re');
  const syncUndo = () => { unBtn.disabled = !st.undo.length; reBtn.disabled = !st.redo.length; };
  const checkpoint = () => { st.undo.push(snap()); if (st.undo.length > 60) st.undo.shift(); st.redo = []; syncUndo(); };
  const restore = (x) => { const o = JSON.parse(x); st.deck = o.d; st.cur = Math.min(o.c, o.d.slides.length - 1); st.sel = null; };
  const undo = () => { if (editing) endEdit(); const x = st.undo.pop(); if (!x) return; st.redo.push(snap()); restore(x); syncUndo(); saveSoon(); full(); };
  const redo = () => { const x = st.redo.pop(); if (!x) return; st.undo.push(snap()); restore(x); syncUndo(); saveSoon(); full(); };
  unBtn.onclick = undo; reBtn.onclick = redo;
  syncUndo();
  /** Өзгеріс: алдымен күйі сақталады, сосын f орындалады. */
  const change = (f, { thumbsAll = false } = {}) => { checkpoint(); f(st.deck); saveSoon(); if (thumbsAll) drawThumbs(); else drawThumb(st.cur); draw(); };

  // ---- слайдты салу ----
  let K = 1, ox = 0, oy = 0;   // слайд → экран
  const fit = () => {
    const r = wrap.getBoundingClientRect();
    const m = r.width < 600 ? 10 : 28;
    K = Math.max(0.05, Math.min((r.width - 2 * m) / S.SW, (r.height - 2 * m) / S.SH));
    const w = S.SW * K, h = S.SH * K;
    ox = (r.width - w) / 2; oy = (r.height - h) / 2;
    const dpr = window.devicePixelRatio || 1;
    cv.style.cssText = `left:${ox}px;top:${oy}px;width:${w}px;height:${h}px`;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  };
  let drawTok = 0;
  async function draw() {
    const tok = ++drawTok;
    const sl = slide();
    if (!sl) return;
    await S.loadImages(sl);
    if (tok !== drawTok) return;
    g.setTransform(cv.width / S.SW, 0, 0, cv.height / S.SH, 0, 0);
    S.drawSlide(g, sl, { placeholders: true, skip: editing?.id });
    drawSel();
    syncControls();
    $('.pg').textContent = `Слайд ${st.cur + 1} / ${deck().slides.length}`;
  }
  const full = () => { fit(); drawThumbs(); draw(); };

  // ---- таңдау жақтауы ----
  function drawSel() {
    if (editing) return;   // өңдеу өрісі тұрады
    ov.replaceChildren();
    const e = selEl();
    if (!e) return;
    const v = toView(e);
    const box = el(`<div class="ssel" style="left:${v.x - 2}px;top:${v.y - 2}px;width:${v.w + 4}px;height:${v.h + 4}px"></div>`);
    ov.append(box);
    handles(v).forEach(([x, y], k) => ov.append(el(`<div class="shd" data-k="${k}" style="left:${x - 6}px;top:${y - 6}px"></div>`)));
  }
  const toView = (e) => {
    if (e.kind === 'line') {
      const x = Math.min(e.x, e.x + e.w), y = Math.min(e.y, e.y + e.h);
      return { x: ox + x * K, y: oy + y * K, w: Math.abs(e.w) * K, h: Math.abs(e.h) * K };
    }
    return { x: ox + e.x * K, y: oy + e.y * K, w: e.w * K, h: e.h * K };
  };
  const handles = (v) => [[v.x, v.y], [v.x + v.w, v.y], [v.x, v.y + v.h], [v.x + v.w, v.y + v.h]];
  const toSlide = (ev) => { const r = wrap.getBoundingClientRect(); return [(ev.clientX - r.left - ox) / K, (ev.clientY - r.top - oy) / K]; };
  function hit(x, y) {
    const tol = 6 / K;
    for (const e of [...slide().elements].reverse()) {
      if (e.kind === 'line') {
        const ax = e.x, ay = e.y, bx = e.x + e.w, by = e.y + e.h, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
        if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) < Math.max(tol, e.strokeW) + 4) return e;
      } else if (x >= e.x - tol && x <= e.x + e.w + tol && y >= e.y - tol && y <= e.y + e.h + tol) return e;
    }
    return null;
  }
  const select = (id) => { st.sel = id; drawSel(); syncControls(); };

  // ---- тышқан / саусақ ----
  let drag = null;
  wrap.addEventListener('pointerdown', (ev) => {
    if (ev.button === 2) return;
    if (editing && ev.target === editing.ta) return;
    if (editing) endEdit();
    wrap.focus({ preventScroll: true });
    const [x, y] = toSlide(ev);
    const hd = ev.target.closest?.('.shd');
    const cur = selEl();
    if (hd && cur) { drag = { k: +hd.dataset.k, r0: { x: cur.x, y: cur.y, w: cur.w, h: cur.h }, sx: ev.clientX, sy: ev.clientY, moved: false }; wrap.setPointerCapture(ev.pointerId); return; }
    const e = hit(x, y);
    if (!e) { select(null); return; }
    select(e.id);
    drag = { k: -1, r0: { x: e.x, y: e.y, w: e.w, h: e.h }, sx: ev.clientX, sy: ev.clientY, moved: false };
    wrap.setPointerCapture(ev.pointerId);
  });
  wrap.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const e = selEl(); if (!e) return;
    const dx = (ev.clientX - drag.sx) / K, dy = (ev.clientY - drag.sy) / K;
    if (!drag.moved) { if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 3) return; drag.moved = true; checkpoint(); }
    const r0 = drag.r0;
    if (drag.k < 0) {
      let nx = r0.x + dx, ny = r0.y + dy;
      if (e.kind !== 'line') {
        if (Math.abs(nx + r0.w / 2 - 640) < 8 / K) nx = 640 - r0.w / 2;
        if (Math.abs(ny + r0.h / 2 - 360) < 8 / K) ny = 360 - r0.h / 2;
      }
      e.x = nx; e.y = ny;
    } else if (e.kind === 'line') {
      // сызық: ұшын жылжытамыз (0,2 — басы, 1,3 — соңы — экрандағы бұрыш бойынша)
      const x0 = Math.min(r0.x, r0.x + r0.w), y0 = Math.min(r0.y, r0.y + r0.h), x1 = Math.max(r0.x, r0.x + r0.w), y1 = Math.max(r0.y, r0.y + r0.h);
      const cx = drag.k % 2 === 0 ? x0 + dx : x1 + dx, cy = drag.k < 2 ? y0 + dy : y1 + dy;
      const fx = drag.k % 2 === 0 ? x1 : x0, fy = drag.k < 2 ? y1 : y0;
      e.x = fx; e.y = fy; e.w = cx - fx; e.h = cy - fy;
    } else {
      let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h;
      if (drag.k === 0 || drag.k === 2) x0 += dx; else x1 += dx;
      if (drag.k === 0 || drag.k === 1) y0 += dy; else y1 += dy;
      let r = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(12, Math.abs(x1 - x0)), h: Math.max(12, Math.abs(y1 - y0)) };
      if ((ev.shiftKey || e.kind === 'image') && r0.h > 0) {
        const h = r.w / (r0.w / r0.h);
        if (drag.k === 0 || drag.k === 1) r.y = r.y + r.h - h;
        r.h = h;
      }
      Object.assign(e, r);
    }
    draw();
  });
  const endDrag = () => { if (drag?.moved) { saveSoon(); drawThumb(st.cur); } drag = null; };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);
  wrap.addEventListener('dblclick', (ev) => {
    const [x, y] = toSlide(ev);
    const e = hit(x, y);
    if (!e) return;
    select(e.id);
    if (e.kind === 'text') beginEdit(e);
    else if (e.kind === 'image') pickImage();
  });
  wrap.addEventListener('contextmenu', (ev) => {
    const [x, y] = toSlide(ev);
    const e = hit(x, y);
    if (!e) return;
    ev.preventDefault();
    if (editing) endEdit();
    select(e.id);
    menu(ev.clientX, ev.clientY, [
      ['Көшірмесін жасау', duplicateEl], ['Алдыңғы қатарға шығару', bringFront], ['Артқы қатарға жіберу', sendBack], ['Жою', deleteEl, true],
    ]);
  });

  // ---- мәтінді орнында өңдеу ----
  let editing = null;
  function beginEdit(e) {
    if (editing) endEdit();
    const ta = el('<textarea class="sedit" spellcheck="false"></textarea>');
    ta.value = e.text;
    editing = { id: e.id, ta };
    styleEdit();
    ov.replaceChildren(ta);
    draw();
    ta.focus(); ta.select();
    ta.addEventListener('input', growEdit);
    ta.addEventListener('keydown', (k) => { if (k.key === 'Escape') { k.preventDefault(); endEdit(); wrap.focus(); } });
    setStatus('Мәтінді жазыңыз · жаңа жол — ↩ · аяқтау — Esc немесе сыртын басу');
  }
  function styleEdit() {
    if (!editing) return;
    const e = slide().elements.find((x) => x.id === editing.id); if (!e) return;
    const ta = editing.ta, m = /courier/i.test(e.font || '') ? 1.133 : 1.15;
    ta.style.cssText = `left:${ox + e.x * K}px;top:${oy + e.y * K}px;width:${e.w * K}px;font:${S.fontCss(e, K)};line-height:${m};color:${S.css(e.color)};`
      + `text-align:${['left', 'center', 'right'][e.align] || 'left'};letter-spacing:${(e.kern || 0) * K}px;padding-left:${e.bullets ? e.fontSize * 1.1 * K : 0}px`;
    growEdit();
  }
  function growEdit() {
    const ta = editing?.ta; if (!ta) return;
    const e = slide().elements.find((x) => x.id === editing.id);
    ta.style.height = 'auto';
    ta.style.height = Math.max(e ? e.h * K : 20, ta.scrollHeight) + 'px';
  }
  function endEdit() {
    if (!editing) return;
    const { id, ta } = editing;
    editing = null;
    const t = ta.value;
    ta.remove();
    const i = slide().elements.findIndex((x) => x.id === id);
    if (i >= 0) {
      if (!t.trim()) { change((d) => d.slides[st.cur].elements.splice(i, 1)); st.sel = null; }
      else if (t !== slide().elements[i].text) change((d) => { d.slides[st.cur].elements[i].text = t; });
    }
    setStatus();
    draw();
  }

  // ---- пернетақта ----
  wrap.tabIndex = 0;
  const onKey = (ev) => {
    if (!s.isConnected) return;
    if (document.querySelector('.veil, .sshow, .smenu')) return;
    const tag = document.activeElement?.tagName;
    if (editing || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const cmd = ev.metaKey || ev.ctrlKey;
    if (cmd && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
    if (cmd && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicateEl(); return; }
    if (cmd && ev.key === 'Enter') { present(); return; }
    const e = selEl(), step = ev.shiftKey ? 10 : 1;
    switch (ev.key) {
      case 'Delete': case 'Backspace': if (e) { ev.preventDefault(); deleteEl(); } break;
      case 'Escape': select(null); break;
      case 'Enter': if (e?.kind === 'text') { ev.preventDefault(); beginEdit(e); } break;
      case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
        ev.preventDefault();
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
        if (e) change(() => { e.x += dx; e.y += dy; });
        else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') go(st.cur - 1);
        else go(st.cur + 1);
        break;
      }
      default: break;
    }
  };
  document.addEventListener('keydown', onKey);

  // ---- слайдтар тізімі ----
  const thumbW = () => (matchMedia('(max-width: 759px)').matches ? 120 : 168);
  function drawThumbs() {
    thumbs.replaceChildren();
    deck().slides.forEach((_, i) => {
      const t = el(`<div class="sth ${i === st.cur ? 'on' : ''}"><span>${i + 1}</span><canvas></canvas></div>`);
      t.onclick = () => go(i);
      t.oncontextmenu = (ev) => { ev.preventDefault(); slideMenu(i, ev.clientX, ev.clientY); };
      let lp = 0;
      t.addEventListener('touchstart', (ev) => { lp = setTimeout(() => { const p = ev.touches[0]; slideMenu(i, p.clientX, p.clientY); }, 550); }, { passive: true });
      t.addEventListener('touchend', () => clearTimeout(lp));
      t.addEventListener('touchmove', () => clearTimeout(lp), { passive: true });
      thumbs.append(t);
      drawThumb(i);
    });
    const add = el(`<button class="sadd">${icon('plus')}<span>Слайд қосу</span></button>`);
    add.onclick = (ev) => layoutMenu(ev);
    thumbs.append(add);
    thumbs.children[st.cur]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  async function drawThumb(i) {
    const node = thumbs.children[i]?.querySelector('canvas');
    const sl = deck().slides[i];
    if (!node || !sl) return;
    const w = thumbW(), dpr = window.devicePixelRatio || 1;
    await S.loadImages(sl);
    node.width = Math.round(w * dpr); node.height = Math.round((w * S.SH / S.SW) * dpr);
    node.style.width = w + 'px';
    const tg = node.getContext('2d');
    tg.setTransform(node.width / S.SW, 0, 0, node.height / S.SH, 0, 0);
    S.drawSlide(tg, sl, { placeholders: true });
  }
  function go(i) {
    if (i < 0 || i >= deck().slides.length) return;
    if (editing) endEdit();
    st.cur = i; st.sel = null;
    [...thumbs.querySelectorAll('.sth')].forEach((t, j) => t.classList.toggle('on', j === i));
    thumbs.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    draw();
  }
  function slideMenu(i, x, y) {
    menu(x, y, [
      ['Көшірмесін жасау', () => { change((d) => { const c = JSON.parse(JSON.stringify(d.slides[i])); c.id = S.uuid(); c.elements.forEach((e) => { e.id = S.uuid(); }); d.slides.splice(i + 1, 0, c); }, { thumbsAll: true }); go(i + 1); }],
      ['Жоғары жылжыту', () => { if (i > 0) { change((d) => { const [x1] = d.slides.splice(i, 1); d.slides.splice(i - 1, 0, x1); }, { thumbsAll: true }); go(i - 1); } }],
      ['Төмен жылжыту', () => { if (i < deck().slides.length - 1) { change((d) => { const [x1] = d.slides.splice(i, 1); d.slides.splice(i + 1, 0, x1); }, { thumbsAll: true }); go(i + 1); } }],
      ['Жою', () => {
        if (deck().slides.length === 1) { toast('Соңғы слайдты жоюға болмайды'); return; }
        change((d) => d.slides.splice(i, 1), { thumbsAll: true });
        go(Math.min(st.cur, deck().slides.length - 1));
      }, true],
    ]);
  }

  // ---- құралдар ----
  const layoutMenu = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    menu(r.left, r.bottom + 4, S.LAYOUTS.map(([k, name]) => [name, () => {
      change((d) => d.slides.splice(st.cur + 1, 0, S.makeSlide(k, theme())), { thumbsAll: true });
      go(st.cur + 1);
    }]));
  };
  function insert(e) { change((d) => d.slides[st.cur].elements.push(e)); select(e.id); }
  function addText() {
    const e = S.blank('text', 340, 300, 600, 80, 'plain');
    const th = theme();
    e.text = 'Мәтін жазыңыз'; e.fontSize = 32; e.font = th.bodyFont; e.color = { ...th.body };
    insert(e); beginEdit(e);
  }
  function addShape(k) {
    const th = theme();
    const e = k === 3 ? S.blank('line', 440, 360, 400, 0) : S.blank(k === 2 ? 'ellipse' : 'rect', k === 2 ? 540 : 490, 260, k === 2 ? 200 : 300, 200);
    if (k === 3) { e.stroke = { ...th.accent }; e.strokeW = 4; } else e.fill = { ...(k === 2 ? th.accent2 : th.accent) };
    if (k === 1) e.radius = 28;
    insert(e);
  }
  function pickImage() {
    const inp = el('<input type="file" accept="image/*" hidden>');
    document.body.append(inp);
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) placeImage(f); };
    inp.click();
  }
  async function placeImage(file, at) {
    let data;
    try { data = await compress(file); } catch { toast('Сурет ашылмады'); return; }
    const e0 = selEl();
    if (e0?.kind === 'image' && !at) { change(() => { e0.image = data.b64; }); return; }
    const k = Math.min(640 / data.w, 480 / data.h, 1.5);
    const w = data.w * k, h = data.h * k, [cx, cy] = at || [640, 360];
    const e = S.blank('image', cx - w / 2, cy - h / 2, w, h);
    e.image = data.b64;
    insert(e);
  }
  function deleteEl() { const i = slide().elements.findIndex((x) => x.id === st.sel); if (i < 0) return; change((d) => d.slides[st.cur].elements.splice(i, 1)); select(null); }
  function duplicateEl() { const e = selEl(); if (!e) return; const c = S.cloneEl(e); c.x += 24; c.y += 24; insert(c); }
  function bringFront() { const els = slide().elements, i = els.findIndex((x) => x.id === st.sel); if (i < 0) return; change(() => els.push(els.splice(i, 1)[0])); }
  function sendBack() { const els = slide().elements, i = els.findIndex((x) => x.id === st.sel); if (i < 0) return; change(() => els.unshift(els.splice(i, 1)[0])); }
  const modify = (f) => { const e = selEl(); if (!e) return; change(() => f(e)); styleEdit(); };

  const act = {
    slide: layoutMenu,
    text: addText,
    image: pickImage,
    shape: (ev) => { const r = ev.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [['Тіктөртбұрыш', () => addShape(0)], ['Дөңгеленген тіктөртбұрыш', () => addShape(1)], ['Шеңбер / эллипс', () => addShape(2)], ['Сызық', () => addShape(3)]]); },
    bold: () => modify((e) => { e.bold = !e.bold; }),
    italic: () => modify((e) => { e.italic = !e.italic; }),
    bullets: () => modify((e) => { e.bullets = !e.bullets; }),
    file: (ev) => {
      const r = ev.currentTarget.getBoundingClientRect();
      menu(r.left, r.bottom + 4, [['Жаңа презентация…', newDeck], ['Сақталған презентацияны ашу…', openDeck], ['QalamPRO файлы етіп сақтау', saveDeckFile]]);
    },
    theme: (ev) => {
      const r = ev.currentTarget.getBoundingClientRect();
      menu(r.left, r.bottom + 4, [...S.THEMES.map((t) => [t.name, () => change((d) => S.applyTheme(d, t), { thumbsAll: true })]), ['Тақырыптар галереясы…', () => chooseTheme(false)]]);
    },
    show: () => present(),
  };
  s.querySelectorAll('.stb [data-a]').forEach((b) => { b.onclick = (ev) => { if (editing && !['bold', 'italic', 'bullets'].includes(b.dataset.a)) endEdit(); act[b.dataset.a](ev); }; });
  // мәтін өңделіп жатқанда стиль батырмалары фокусты алмасын
  s.querySelectorAll('.stb .tg, .stb .seg button').forEach((b) => b.addEventListener('pointerdown', (ev) => ev.preventDefault()));
  s.querySelectorAll('.seg [data-al]').forEach((b) => { b.onclick = () => modify((e) => { e.align = +b.dataset.al; }); });
  const sz = $('.sz'), tc = $('.tc'), fc = $('.fc');
  sz.onchange = () => modify((e) => { e.fontSize = +sz.value; });
  tc.onchange = () => modify((e) => { e.color = S.fromHex(tc.value); e.role = 'plain'; });
  fc.onchange = () => {
    const c = S.fromHex(fc.value), e = selEl();
    if (e) change(() => { if (e.kind === 'line') e.stroke = c; else if (e.kind === 'text') e.color = c; else e.fill = c; e.role = 'plain'; });
    else change((d) => { d.slides[st.cur].bg = c; });
  };
  function syncControls() {
    const e = selEl(), isText = e?.kind === 'text';
    for (const c of s.querySelectorAll('.stb .sz, .stb .tg, .stb .seg button, .stb .tc')) c.disabled = !isText;
    if (isText) {
      const v = Math.round(e.fontSize);
      if (![...sz.options].some((o) => +o.value === v)) sz.append(el(`<option>${v}</option>`));
      sz.value = String(v);
      s.querySelector('[data-a=bold]').classList.toggle('on', e.bold);
      s.querySelector('[data-a=italic]').classList.toggle('on', e.italic);
      s.querySelector('[data-a=bullets]').classList.toggle('on', e.bullets);
      s.querySelectorAll('.seg [data-al]').forEach((b) => b.classList.toggle('on', +b.dataset.al === e.align));
      tc.value = S.toHex(e.color);
    } else s.querySelectorAll('.stb .tg, .seg button').forEach((b) => b.classList.remove('on'));
    const fcol = e ? (e.kind === 'line' ? e.stroke : e.kind === 'text' ? e.color : e.fill) : slide()?.bg;
    if (fcol) fc.value = S.toHex(fcol);
  }

  // ---- суретті сүйреп әкелу ----
  wrap.addEventListener('dragover', (ev) => { ev.preventDefault(); wrap.classList.add('drop'); });
  wrap.addEventListener('dragleave', () => wrap.classList.remove('drop'));
  wrap.addEventListener('drop', async (ev) => {
    ev.preventDefault(); wrap.classList.remove('drop');
    const p = toSlide(ev);
    for (const f of ev.dataTransfer.files) {
      if (f.type.startsWith('image/')) await placeImage(f, p);
      else if (/\.qalamslides$|\.json$/i.test(f.name)) await loadDeckFile(f);
    }
  });

  // ---- тақырып таңдау ----
  async function chooseTheme(initial) {
    const v = el(`<div class="veil center"><div class="sheet sthemes"><h2>${initial ? 'Жаңа презентация: тақырыпты таңдаңыз' : 'Тақырып'}</h2>
      <p>Кейін «Тақырып» мәзірінен кез келген уақытта ауыстыруға болады.</p><div class="tgrid"></div>
      <div class="row2"><button class="no">Болдырмау</button><button class="ok">Таңдау</button></div></div></div>`);
    let choice = Math.max(0, S.THEMES.findIndex((t) => t.id === deck().theme));
    const grid = v.querySelector('.tgrid');
    for (const [i, t] of S.THEMES.entries()) {
      const tile = el(`<button class="ttile ${i === choice ? 'on' : ''}"><span>${esc(t.name)}</span></button>`);
      S.slideCanvas(S.makeSlide('title', t), 360).then((c) => { c.style.width = '100%'; tile.prepend(c); });
      tile.onclick = () => { choice = i; grid.querySelectorAll('.ttile').forEach((x, j) => x.classList.toggle('on', j === i)); };
      tile.ondblclick = () => v.querySelector('.ok').click();
      grid.append(tile);
    }
    document.body.append(v);
    return new Promise((res) => {
      v.querySelector('.no').onclick = () => { v.remove(); res(false); };
      v.querySelector('.ok').onclick = () => {
        v.remove();
        const t = S.THEMES[choice];
        if (initial) { st.deck = S.starterDeck(t); st.undo = []; st.redo = []; st.cur = 0; st.sel = null; syncUndo(); saveSoon(); full(); }
        else change((d) => S.applyTheme(d, t), { thumbsAll: true });
        res(true);
      };
    });
  }
  async function newDeck() {
    if (!(await confirmBox('Жаңа презентация бастау керек пе?', 'Қазіргі презентация жабылады. Керек болса, алдымен «Сақтау» арқылы файл етіп сақтап алыңыз.', 'Жаңасын бастау'))) return;
    st.name = 'Презентация'; $('.nm').textContent = st.name;
    await chooseTheme(true);
  }
  function openDeck() {
    const inp = el('<input type="file" accept=".qalamslides,.json,application/json" hidden>');
    document.body.append(inp);
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) loadDeckFile(f); };
    inp.click();
  }
  async function loadDeckFile(f) {
    try {
      const d = S.fromFile(await f.text());
      checkpoint();
      st.deck = d; st.cur = 0; st.sel = null; st.name = f.name.replace(/\.(qalamslides|json)$/i, '');
      $('.nm').textContent = st.name;
      saveSoon(); full();
      toast(`Ашылды: ${d.slides.length} слайд`);
    } catch (e) { toast('Презентация ашылмады: ' + (e?.message || e), 4000); }
  }

  // ---- сақтау / басып шығару ----
  const fname = (ext) => (st.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Презентация') + ext;
  async function saveDeckFile() {
    if (editing) endEdit();
    const file = new File([S.toFile(deck())], fname('.qalamslides'), { type: 'application/json' });
    await fileReady(file, 'QalamPRO презентациясы', 'qalamslides', false, ' Кейін QalamPRO-да (вебте немесе Mac-та) ашып, жалғастыра аласыз.');
  }
  async function savePdf() {
    const b = busy('PDF жасалуда…');
    let bytes;
    try { bytes = await S.deckToPdf(deck(), st.name, (i, n) => b.set(`PDF жасалуда… ${i + 1}/${n}`)); }
    catch (e) { b.done(); toast('PDF жасалмады: ' + (e?.message || e), 4000); return; }
    b.done();
    await fileReady(new File([bytes], fname('.pdf'), { type: 'application/pdf' }), 'PDF құжаты', 'pdf', true);
  }
  async function savePptx() {
    const b = busy('PowerPoint файлы жасалуда…');
    let blob;
    try { blob = await S.deckToPptx(deck()); }
    catch (e) { b.done(); toast('Жасалмады: ' + (e?.message || e), 4000); return; }
    b.done();
    await fileReady(new File([blob], fname('.pptx'), { type: blob.type }), 'PowerPoint презентациясы', 'pptx', false);
  }
  const quick = {
    save: async () => {
      if (editing) endEdit();
      await api.sheet('Презентацияны қалай сақтайсыз?', [
        { label: 'PDF', badge: { c: '#E5484D', t: 'PDF' }, run: savePdf },
        { label: 'PowerPoint (.pptx)', badge: { c: '#D24726', t: 'P' }, run: savePptx },
        { label: 'QalamPRO файлы (кейін жалғастыру үшін)', badge: { c: '#6366F1', i: 'save' }, run: saveDeckFile },
      ], 'PDF — кез келген құрылғыда ашылады. PowerPoint — PowerPoint/Keynote-та өзгертуге болады. QalamPRO файлы — кейін осы жерде ашып, жалғастыру үшін.');
    },
    print: () => {
      if (editing) endEdit();
      printBytes((b) => S.deckToPdf(deck(), st.name, (i, n) => b.set(`Басып шығаруға дайындалуда… ${i + 1}/${n}`)));
    },
  };
  s.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => quick[b.dataset.q](); });

  // ---- толық экранда көрсету ----
  async function present() {
    if (editing) endEdit();
    let i = st.cur;
    const v = el('<div class="sshow"><canvas></canvas><span class="sshint">→ / бос орын — келесі · ← — алдыңғы · Esc — шығу</span></div>');
    const c = v.querySelector('canvas'), cg = c.getContext('2d');
    document.body.append(v);
    v.requestFullscreen?.().catch(() => {});
    const paint = async () => {
      const dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
      const k = Math.min(W / S.SW, H / S.SH);
      c.style.cssText = `width:${S.SW * k}px;height:${S.SH * k}px`;
      c.width = Math.round(S.SW * k * dpr); c.height = Math.round(S.SH * k * dpr);
      const sl = deck().slides[i];
      await S.loadImages(sl);
      cg.setTransform(c.width / S.SW, 0, 0, c.height / S.SH, 0, 0);
      S.drawSlide(cg, sl);
    };
    const close = () => {
      document.removeEventListener('keydown', key, true);
      removeEventListener('resize', paint);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      v.remove();
      go(Math.min(i, deck().slides.length - 1));
    };
    const step = (d) => { const n = i + d; if (n >= deck().slides.length) { close(); return; } if (n >= 0) { i = n; paint(); } };
    const key = (ev) => {
      ev.stopPropagation();
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(ev.key)) { ev.preventDefault(); step(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(ev.key)) { ev.preventDefault(); step(-1); }
      else if (ev.key === 'Escape') close();
    };
    document.addEventListener('keydown', key, true);
    addEventListener('resize', paint);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && v.isConnected && innerHeight < screen.height - 40) { /* қолмен шықса — көрсету жалғасады */ } });
    v.addEventListener('click', (ev) => { const r = v.getBoundingClientRect(); step(ev.clientX < r.width * 0.25 ? -1 : 1); });
    v.addEventListener('contextmenu', (ev) => { ev.preventDefault(); step(-1); });
    setTimeout(() => v.querySelector('.sshint')?.classList.add('hide'), 2500);
    await paint();
  }

  // ---- ашылатын мәзір ----
  function menu(x, y, items) {
    document.querySelector('.smenu')?.remove();
    const m = el('<div class="smenu"></div>');
    for (const [label, run, red] of items) {
      const b = el(`<button class="${red ? 'red' : ''}"></button>`);
      b.textContent = label;
      b.onclick = () => { m.remove(); run(); };
      m.append(b);
    }
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
    const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true));
  }

  // ---- іске қосу ----
  const onResize = () => { if (!s.isConnected) return; fit(); draw(); styleEdit(); };
  addEventListener('resize', onResize);
  new ResizeObserver(() => onResize()).observe(wrap);
  scr.leave = () => {
    if (editing) endEdit();
    clearTimeout(saveT);
    Store.putFile({ id: KEY, name: st.name, deck: S.toFile(st.deck), created: Date.now() }).catch(() => {});
    document.removeEventListener('keydown', onKey);
    removeEventListener('resize', onResize);
    document.querySelector('.smenu')?.remove();
  };
  full();
  if (st.fresh) { st.fresh = false; chooseTheme(true); }
}

const app = () => document.getElementById('app');

/** Суретті кішірейтеді (ұзын қабырғасы 2000 px-тен аспайды). Қайтарады: {b64, w, h}. */
async function compress(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  let blob = file;
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  if (k < 1 || file.size > 3e6 || !/png|jpe?g/.test(file.type)) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const png = /png|gif|webp/.test(file.type);
    blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.86));
  }
  bmp.close?.();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { b64: btoa(bin), w, h };
}
