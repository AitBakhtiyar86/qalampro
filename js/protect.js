// PDF-ті құпиясөзбен қорғау (AES-256, PDF 2.0 «Standard» сүзгісі, R6) және қорғалған PDF-ті ашу.
// Шифрлау браузердің өз құралымен (WebCrypto) жасалады, ешқайда жіберілмейді.

import { pdflib } from './pdfdoc.js';

const te = new TextEncoder();
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const cat = (...a) => {
  const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of a) { o.set(x, p); p += x.length; }
  return o;
};
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const pwBytes = (s) => te.encode((s || '').normalize('NFKC')).slice(0, 127);
const ZERO16 = new Uint8Array(16);

async function aesKey(raw, use) { return crypto.subtle.importKey('raw', raw, 'AES-CBC', false, [use]); }
/** AES-CBC шифрлау. pad=false — толықтырусыз (деректер 16-ға еселі). */
async function aesEnc(key, iv, data, pad = true) {
  const e = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'encrypt'), data));
  return pad ? e : e.slice(0, data.length);
}
/** AES-CBC ашу. pad=false — толықтырусыз (соңына жалған толықтыру блогын қосып ашамыз). */
async function aesDec(key, iv, data, pad = true) {
  if (!pad) {
    const last = data.length >= 16 ? data.slice(data.length - 16) : iv;
    const padBlock = (await aesEnc(key, last, new Uint8Array(16).fill(16))).slice(0, 16);
    data = cat(data, padBlock);
  }
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'decrypt'), data));
}

/** ISO 32000-2, 7.6.4.3.4 (2.B алгоритмі): құпиясөздің хэші. */
async function hash2B(pw, salt, udata) {
  let K = new Uint8Array(await crypto.subtle.digest('SHA-256', cat(pw, salt, udata)));
  let E = new Uint8Array(0), i = 0;
  while (i < 64 || E[E.length - 1] > i - 32) {
    const unit = cat(pw, K, udata);
    const K1 = new Uint8Array(unit.length * 64);
    for (let j = 0; j < 64; j++) K1.set(unit, j * unit.length);
    E = await aesEnc(K.slice(0, 16), K.slice(16, 32), K1, false);
    let sum = 0;
    for (let j = 0; j < 16; j++) sum += E[j];
    K = new Uint8Array(await crypto.subtle.digest(['SHA-256', 'SHA-384', 'SHA-512'][sum % 3], E));
    i++;
  }
  return K.slice(0, 32);
}

/** Құжаттың барлық жолдары мен ағындарын fn арқылы өзгертеді (шифр құрылымының өзінен басқа). */
async function transform(lib, ctx, fn, skipRef) {
  const { PDFString, PDFHexString, PDFArray, PDFDict, PDFStream, PDFRawStream, PDFName } = lib;
  const hex = (b) => PDFHexString.of(Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''));
  const walk = async (o) => {
    if (o instanceof PDFString || o instanceof PDFHexString) return hex(await fn(o.asBytes()));
    if (o instanceof PDFArray) { for (let i = 0; i < o.size(); i++) o.set(i, await walk(o.get(i))); return o; }
    if (o instanceof PDFDict) { for (const [k, v] of o.entries()) o.set(k, await walk(v)); return o; }
    return o;
  };
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (skipRef && ref === skipRef) continue;
    if (obj instanceof PDFStream) {
      const type = obj.dict.get(PDFName.of('Type'));
      if (type === PDFName.of('XRef') || type === PDFName.of('ObjStm')) { ctx.delete(ref); continue; }
      await walk(obj.dict);
      const raw = obj instanceof PDFRawStream ? obj.contents : obj.getContents();
      ctx.assign(ref, PDFRawStream.of(obj.dict, await fn(raw)));
    } else if (obj instanceof PDFDict && obj.get(PDFName.of('Type')) === PDFName.of('Sig')) {
      continue;   // қолтаңба мазмұны шифрланбайды
    } else ctx.assign(ref, await walk(obj));
  }
  return hex;
}

/**
 * PDF-ті қорғайды. opts: {owner, user?, print, copy}
 * owner — иесінің құпиясөзі (өзгертуге рұқсат), user — ашу құпиясөзі (бос болса, PDF құпиясөзсіз ашылады, бірақ шектеулі).
 */
export async function protectPdf(bytes, opts) {
  const lib = await pdflib();
  const doc = await lib.PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  const K = rnd(32);
  const hex = await transform(lib, ctx, async (data) => { const iv = rnd(16); return cat(iv, await aesEnc(K, iv, data)); });

  // рұқсаттар: 3 — басып шығару, 5 — көшіру, 10 — арнайы мүмкіндіктер, 12 — сапалы басып шығару
  const P = (0xfffff0c0 | 512 | (opts.print ? 4 | 2048 : 0) | (opts.copy ? 16 : 0)) | 0;
  const u = pwBytes(opts.user), o = pwBytes(opts.owner), none = new Uint8Array(0);
  const uvs = rnd(8), uks = rnd(8), ovs = rnd(8), oks = rnd(8);
  const U = cat(await hash2B(u, uvs, none), uvs, uks);
  const UE = await aesEnc(await hash2B(u, uks, none), ZERO16, K, false);
  const O = cat(await hash2B(o, ovs, U), ovs, oks);
  const OE = await aesEnc(await hash2B(o, oks, U), ZERO16, K, false);
  const perms = new Uint8Array(16);
  new DataView(perms.buffer).setInt32(0, P, true);
  perms.set([255, 255, 255, 255], 4);
  perms.set(te.encode('Tadb'), 8);
  perms.set(rnd(4), 12);
  const Perms = await aesEnc(K, ZERO16, perms, false);

  const enc = ctx.obj({
    Filter: 'Standard', V: 5, R: 6, Length: 256,
    CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF',
    O: hex(O), U: hex(U), OE: hex(OE), UE: hex(UE), P, Perms: hex(Perms), EncryptMetadata: true,
  });
  ctx.trailerInfo.Encrypt = ctx.register(enc);
  const id = hex(rnd(16));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
}

/**
 * Қорғалған PDF-ті ашады (AES-256 — QalamPRO мен Acrobat-тың қазіргі қорғауы).
 * ask(kind) — құпиясөз сұрайды: 'open' (ашу үшін) немесе 'owner' (өзгерту үшін); бас тартса null.
 * Қайтарады: қорғаусыз байттар; қорғалмаған немесе басқа тәсілмен қорғалған болса — бастапқы байттар.
 */
export async function unprotectPdf(bytes, ask) {
  const lib = await pdflib();
  const { PDFName, PDFDict, PDFNumber } = lib;
  let doc;
  try { doc = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); } catch { return bytes; }
  const ctx = doc.context;
  const encRef = ctx.trailerInfo.Encrypt;
  if (!encRef) return bytes;
  const enc = ctx.lookup(encRef);
  if (!(enc instanceof PDFDict)) return bytes;
  const num = (k) => { const v = enc.get(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : 0; };
  if (num('V') !== 5) return bytes;   // ескі тәсіл (RC4/AES-128) — бұрынғыдай ашылады
  const str = (k) => enc.lookup(PDFName.of(k))?.asBytes?.() || new Uint8Array(0);
  const U = str('U').slice(0, 48), O = str('O').slice(0, 48), UE = str('UE'), OE = str('OE');
  const R = num('R');
  const none = new Uint8Array(0);
  // R5 (ескі Acrobat 9) — қарапайым SHA-256
  const h = R === 5 ? async (pw, salt, ud) => new Uint8Array(await crypto.subtle.digest('SHA-256', cat(pw, salt, ud))) : hash2B;
  const tryUser = async (pw) => (eq(await h(pw, U.slice(32, 40), none), U.slice(0, 32)) ? aesDec(await h(pw, U.slice(40, 48), none), ZERO16, UE, false) : null);
  const tryOwner = async (pw) => (eq(await h(pw, O.slice(32, 40), U), O.slice(0, 32)) ? aesDec(await h(pw, O.slice(40, 48), U), ZERO16, OE, false) : null);

  let K = await tryUser(pwBytes(''));
  const P = num('P') | 0;
  const canModify = (P & 8) !== 0;
  let owner = false;
  if (!K) {
    // ашу үшін құпиясөз керек (иесінің құпиясөзі де жарайды)
    for (;;) {
      const pw = await ask('open');
      if (pw == null) throw new Error('құпиясөз енгізілмеді');
      const b = pwBytes(pw);
      K = await tryOwner(b);
      if (K) { owner = true; break; }
      K = await tryUser(b);
      if (K) break;
      ask.wrong?.();
    }
  }
  if (!owner && !canModify) {
    // өзгертуге тыйым салынған — иесінің құпиясөзі керек
    for (;;) {
      const pw = await ask('owner');
      if (pw == null) throw new Error('бұл құжатты өзгертуге иесінің құпиясөзі керек');
      if (await tryOwner(pwBytes(pw))) break;
      ask.wrong?.();
    }
  }
  await transform(lib, ctx, async (data) => (data.length >= 32 && data.length % 16 === 0 ? aesDec(K, data.slice(0, 16), data.slice(16)) : data), encRef);
  if (encRef instanceof lib.PDFRef) ctx.delete(encRef);
  delete ctx.trailerInfo.Encrypt;
  return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
}
