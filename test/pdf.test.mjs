// node test/pdf.test.mjs <jpeg> <out.pdf>
import { readFileSync, writeFileSync } from 'node:fs';
import { makePdf, pageSizeFor, jpegInfo } from '../js/pdf.js';
const j = new Uint8Array(readFileSync(process.argv[2]));
const i = jpegInfo(j);
console.log('jpeg', i);
const [pw, ph] = pageSizeFor(i.width, i.height);
const pdf = makePdf([{ jpeg: j, pageW: 595.28, pageH: 841.89 }, { jpeg: j, pageW: pw, pageH: ph }], 'Сынақ құжаты — Өрт');
writeFileSync(process.argv[3], pdf);
console.log('жазылды', pdf.length);
