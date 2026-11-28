// Құжаттарды телефонның өзінде сақтау (IndexedDB). Ештеңе интернетке жіберілмейді.

const DB = 'qalampro', VER = 1;
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages', { keyPath: 'id' }).createIndex('doc', 'docId');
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
    await tx('pages', 'readwrite', (s) => { for (const p of doc.pages) s.delete(p); });
    await tx('docs', 'readwrite', (s) => { s.delete(id); });
  },
  listSigns: () => tx('signs', 'readonly', (s) => req(s.getAll())).then((a) => a.sort((x, y) => y.created - x.created)),
  putSign: (sg) => tx('signs', 'readwrite', (s) => { s.put(sg); }),
  deleteSign: (id) => tx('signs', 'readwrite', (s) => { s.delete(id); }),
};
