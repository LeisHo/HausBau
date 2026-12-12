// @ts-check
// Minimal promise IndexedDB wrapper with an in-memory fallback (private mode / open failure).

export const DB_NAME = 'haubau-poster-game';
export const DB_VERSION = 1;
export const STORES = ['meta', 'posters', 'kv'];
const INDEXES = { bySession: { store: 'posters', path: 'sessionId' } };

/**
 * @typedef {Object} Db
 * @property {boolean} persistent   false → saves live only in memory for this page load
 * @property {string} [reason]      why the fallback was used
 * @property {string} name
 * @property {(store:string, key:any) => Promise<any>} get
 * @property {(store:string, value:any, key?:any) => Promise<void>} put
 * @property {(store:string, key:any) => Promise<void>} delete
 * @property {(store:string) => Promise<any[]>} getAll
 * @property {(index:string, query:any) => Promise<any[]>} getAllByIndex
 * @property {(store:string) => Promise<void>} clear
 * @property {() => void} close
 */

const clone = (v) => (v === undefined ? v : structuredClone(v));

/** @param {string} name @param {string} [reason] @returns {Db} */
export function createMemoryDb(name, reason) {
  /** @type {Record<string, Map<string, any>>} */
  const data = {};
  for (const s of STORES) data[s] = new Map();
  const k = (store, key) => (store === 'posters' && Array.isArray(key) ? key.join('\u0000') : String(key));
  const pk = (v) => `${v.sessionId}\u0000${v.level}`;
  return {
    persistent: false,
    reason,
    name,
    get: async (store, key) => clone(data[store].get(k(store, key))),
    put: async (store, value, key) => {
      data[store].set(store === 'posters' ? pk(value) : String(key), clone(value));
    },
    delete: async (store, key) => void data[store].delete(k(store, key)),
    getAll: async (store) => [...data[store].values()].map(clone),
    getAllByIndex: async (index, query) => {
      const ix = INDEXES[index];
      if (!ix) throw new Error(`unknown index ${index}`);
      return [...data[ix.store].values()].filter((v) => v[ix.path] === query).map(clone);
    },
    clear: async (store) => void data[store].clear(),
    close: () => {},
  };
}

function run(raw, store, mode, make) {
  return new Promise((resolve, reject) => {
    const t = raw.transaction(store, mode);
    let result;
    const r = make(t.objectStore(store));
    r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error || r.error);
    t.onabort = () => reject(t.error || new Error('transaction aborted'));
  });
}

/** @param {IDBDatabase} raw @param {string} name @returns {Db} */
function wrap(raw, name) {
  return {
    persistent: true,
    name,
    get: (store, key) => run(raw, store, 'readonly', (s) => s.get(key)),
    put: async (store, value, key) => {
      await run(raw, store, 'readwrite', (s) => (key === undefined ? s.put(value) : s.put(value, key)));
    },
    delete: async (store, key) => { await run(raw, store, 'readwrite', (s) => s.delete(key)); },
    getAll: (store) => run(raw, store, 'readonly', (s) => s.getAll()),
    getAllByIndex: (index, query) => {
      const ix = INDEXES[index];
      if (!ix) return Promise.reject(new Error(`unknown index ${index}`));
      return run(raw, ix.store, 'readonly', (s) => s.index(index).getAll(query));
    },
    clear: async (store) => { await run(raw, store, 'readwrite', (s) => s.clear()); },
    close: () => raw.close(),
  };
}

/**
 * Open the game database; never rejects — falls back to memory.
 * @param {{ name?: string }} [opts]
 * @returns {Promise<Db>}
 */
export async function openDb({ name = DB_NAME } = {}) {
  const idb = globalThis.indexedDB;
  if (!idb) return createMemoryDb(name, 'indexedDB unavailable');
  try {
    const raw = await new Promise((resolve, reject) => {
      const req = idb.open(name, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('meta');
        const posters = d.createObjectStore('posters', { keyPath: ['sessionId', 'level'] });
        posters.createIndex('bySession', 'sessionId');
        d.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('open failed'));
      req.onblocked = () => reject(new Error('open blocked'));
    });
    raw.onversionchange = () => raw.close();
    return wrap(raw, name);
  } catch (e) {
    return createMemoryDb(name, e instanceof Error ? e.message : 'open failed');
  }
}

/**
 * Delete the whole database. Resolves 'deleted' | 'blocked' (another tab kept it open past the timeout) | 'unavailable'.
 * @param {string} [name]
 * @param {number} [timeoutMs]
 * @returns {Promise<'deleted'|'blocked'|'unavailable'>}
 */
export function deleteDb(name = DB_NAME, timeoutMs = 2000) {
  const idb = globalThis.indexedDB;
  if (!idb) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => finish('blocked'), timeoutMs);
    try {
      const req = idb.deleteDatabase(name);
      req.onsuccess = () => finish('deleted');
      req.onerror = () => finish('unavailable');
      // 'blocked' only means a connection is still open; success follows once it closes, else the timeout fires.
      req.onblocked = () => {};
    } catch {
      finish('unavailable');
    }
  });
}
