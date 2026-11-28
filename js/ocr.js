// Суреттегі (скан) жазуды тану — Tesseract.js, қазақ және орыс тілдері. Телефонның өзінде жұмыс істейді.
// Кітапхана (≈12 МБ) тек «Түзету» скан бетінде алғаш қолданылғанда жүктеледі.

const base = new URL('../vendor/tesseract/', import.meta.url).href;
let wp = null;
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

function worker() {
  wp ??= (async () => {
    const T = (await import('../vendor/tesseract/tesseract.esm.min.js')).default;
    const w = await T.createWorker(['kaz', 'rus'], 1, {
      workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang',
      gzip: true, workerBlobURL: false, cacheMethod: 'none',
      errorHandler: () => { wp = null; },
    });
    await w.setParameters({ tessedit_pageseg_mode: '7', preserve_interword_spaces: '1' });   // бір жол
    return w;
  })();
  wp.catch(() => { wp = null; });
  return wp;
}

/** Бір жолдың суреті (canvas) → {text, conf}. */
export async function ocrLine(c) {
  let w;
  try { w = await withTimeout(worker(), 90000, 'тану құралы жүктелмеді (интернетті тексеріңіз)'); }
  catch (e) { wp = null; throw e; }
  const { data } = await withTimeout(w.recognize(c), 30000, 'тану тым ұзаққа созылды');
  return { text: (data.text || '').replace(/\s+/g, ' ').trim(), conf: data.confidence || 0 };
}

export const ocrReady = () => wp !== null;
