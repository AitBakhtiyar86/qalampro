// Ең қарапайым PDF жазушы: әр бет — бір JPEG сурет. Сыртқы кітапхана жоқ.

const enc = new TextEncoder();

/** Мәтінді PDF жолына (UTF-16BE, hex) айналдырады — қазақ әріптері де дұрыс шығады. */
function pdfString(s) {
  let hex = 'FEFF';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c > 0xffff) {
      const v = c - 0x10000;
      hex += (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0');
    } else hex += c.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
}

/** JPEG файлдың өлшемі мен түс компоненттерінің саны (SOF маркерінен). */
export function jpegInfo(bytes) {
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const m = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], comps: bytes[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error('JPEG өлшемі табылмады');
}

/**
 * pages: [{jpeg: Uint8Array, pageW, pageH}] — pageW/H пункттармен (1/72 дюйм). Сурет бетке толық сыйдырылып, ортаға қойылады.
 * Қайтарады: Uint8Array (PDF файл).
 */
export function makePdf(pages, title = '') {
  const chunks = [];
  let offset = 0;
  const offsets = [];
  const push = (data) => { const b = typeof data === 'string' ? enc.encode(data) : data; chunks.push(b); offset += b.length; };
  const obj = (n, body) => { offsets[n] = offset; push(`${n} 0 obj\n`); for (const b of body) push(b); push('\nendobj\n'); };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // нөмірлер: 1 каталог, 2 беттер, 3 ақпарат, сосын әр бетке 3 объект (бет, сурет, мазмұн)
  const pageId = (i) => 4 + i * 3;
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, [`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`]);
  obj(3, [`<< /Title ${pdfString(title)} /Producer ${pdfString('QalamPRO')} /Creator ${pdfString('QalamPRO сканер')} >>`]);
  pages.forEach((p, i) => {
    const info = jpegInfo(p.jpeg);
    const pw = p.pageW, ph = p.pageH;
    const k = Math.min(pw / info.width, ph / info.height);
    const dw = info.width * k, dh = info.height * k;
    const dx = (pw - dw) / 2, dy = (ph - dh) / 2;
    const content = `q ${dw.toFixed(3)} 0 0 ${dh.toFixed(3)} ${dx.toFixed(3)} ${dy.toFixed(3)} cm /Im0 Do Q`;
    const id = pageId(i);
    obj(id, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`]);
    const cs = info.comps === 1 ? '/DeviceGray' : info.comps === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    obj(id + 1, [`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream']);
    obj(id + 2, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
  });
  const total = 4 + n * 3;
  const xref = offset;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(offset);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

/** Беттің өлшемі: A4-ке жақын болса — A4 (кітап/альбом), әйтпесе суреттің пішініндей (ені A4 ені). */
export function pageSizeFor(w, h) {
  const A4 = [595.28, 841.89];
  const portrait = h >= w;
  const ratio = portrait ? h / w : w / h;
  if (Math.abs(ratio - A4[1] / A4[0]) < 0.18) return portrait ? A4 : [A4[1], A4[0]];
  return portrait ? [A4[0], A4[0] * h / w] : [A4[1], A4[1] * h / w];
}
