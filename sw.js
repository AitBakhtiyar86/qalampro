// Интернетсіз жұмыс істеу үшін бағдарламаның файлдарын сақтап қояды.
const CACHE = 'qalampro-v28';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/scan.js', 'js/pdf.js', 'js/store.js', 'js/pdfdoc.js', 'js/edit.js', 'js/ocr.js', 'js/convert.js', 'js/protect.js', 'js/office.js', 'js/slides.js', 'js/slides-ui.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdf-lib/pdf-lib.esm.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/logo-64.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// алдымен желіден (жаңа нұсқа болса), болмаса — сақталғаннан
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // браузердің өз кэшін айналып өту (жаңа нұсқа бірден келуі үшін; өзгермесе 304 — жылдам)
  const same = new URL(e.request.url).origin === self.location.origin;
  e.respondWith(fetch(e.request, same ? { cache: 'no-cache' } : undefined).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
