// Құжаттарды телефонның өзінде сақтау (IndexedDB). Ештеңе интернетке жіберілмейді.

const DB = 'qalampro', VER = 2;
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages', { keyPath: 'id' }).createIndex('doc', 'docId');
      const ps = r.transaction.objectStore('pages');
      if (!ps.indexNames.contains('src')) ps.createIndex('src', 'src');
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });   // ашылған PDF файлдар
      if (!d.objectStoreNames.contains('signs')) d.createObjectStore('signs', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  return dbp;
}

function tx(store, mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('сақталмады (жад толы болуы мүмкін)'));
  }));
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const Store = {
  listDocs: () => tx('docs', 'readonly', (s) => req(s.getAll())).then((a) => a.sort((x, y) => y.updated - x.updated)),
  getDoc: (id) => tx('docs', 'readonly', (s) => req(s.get(id))),
  putDoc: (doc) => tx('docs', 'readwrite', (s) => { doc.updated = Date.now(); s.put(doc); }),
  getPage: (id) => tx('pages', 'readonly', (s) => req(s.get(id))),
  putPage: (page) => tx('pages', 'readwrite', (s) => { s.put(page); }),
  deletePage: (id) => tx('pages', 'readwrite', (s) => { s.delete(id); }),
  async deleteDoc(id) {
    const doc = await this.getDoc(id);
    if (!doc) return;
    const srcs = new Set();
    for (const pid of doc.pages) { const pg = await this.getPage(pid); if (pg?.src) srcs.add(pg.src); }
    await tx('pages', 'readwrite', (s) => { for (const p of doc.pages) s.delete(p); });
    await tx('docs', 'readwrite', (s) => { s.delete(id); });
    // басқа құжатта қолданылмайтын PDF файлды да өшіреміз
    for (const src of srcs) {
      const n = await tx('pages', 'readonly', (s) => req(s.index('src').count(src)));
      if (!n) await tx('files', 'readwrite', (s) => { s.delete(src); });
    }
  },
  putFile: (f) => tx('files', 'readwrite', (s) => { s.put(f); }),
  getFile: (id) => tx('files', 'readonly', (s) => req(s.get(id))),
  listSigns: () => tx('signs', 'readonly', (s) => req(s.getAll())).then((a) => a.sort((x, y) => y.created - x.created)),
  putSign: (sg) => tx('signs', 'readwrite', (s) => { s.put(sg); }),
  deleteSign: (id) => tx('signs', 'readwrite', (s) => { s.delete(id); }),
};
