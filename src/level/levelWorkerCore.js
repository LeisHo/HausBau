// @ts-check
// Message protocol shared by the level worker and its client. Pure logic: testable without a real Worker.
// Request  {id, sessionSeed, level (0-based), orientation, lang?, version?}
// Response {id, ok:true, levelData} | {id, ok:false, error}
import { createRng, deriveSeed } from '../core/rng.js';
import { chooseLanguage } from '../text/i18n.js';

/** Language of a level: deterministic from (sessionSeed, level), English-only while onboarding. */
export function languageFor(sessionSeed, level) {
  return chooseLanguage(createRng(deriveSeed(String(sessionSeed), 'lang', String(level))), level + 1);
}

/**
 * @param {{id:number, sessionSeed:string, level:number, orientation?:string, lang?:string, version?:number}} msg
 * @param {(seed:string, level:number, opts:any) => any} generate
 */
export function handleRequest(msg, generate) {
  try {
    const orientation = msg.orientation === 'portrait' ? 'portrait' : 'landscape';
    const lang = msg.lang || languageFor(msg.sessionSeed, msg.level);
    return { id: msg.id, ok: true, levelData: generate(String(msg.sessionSeed), msg.level, { orientation, lang, version: Number.isInteger(msg.version) ? msg.version : 0 }) };
  } catch (e) {
    return { id: msg.id, ok: false, error: String(e && /** @type {any} */ (e).message ? /** @type {any} */ (e).message : e) };
  }
}

/**
 * Client over any worker-like object ({postMessage, onmessage}). Coalesces identical in-flight requests.
 * @param {{postMessage:(m:any)=>void, onmessage:any, onerror?:any}} worker
 */
export function createLevelClient(worker) {
  let nextId = 1;
  /** @type {Map<number,{res:(v:any)=>void, rej:(e:Error)=>void, key:string}>} */
  const pending = new Map();
  /** @type {Map<string,Promise<any>>} */
  const inflight = new Map();
  worker.onmessage = (ev) => {
    const m = ev.data;
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    inflight.delete(p.key);
    if (m.ok) p.res(m.levelData); else p.rej(new Error(m.error));
  };
  worker.onerror = (ev) => {
    for (const p of pending.values()) p.rej(new Error(ev && ev.message ? ev.message : 'level worker failed'));
    pending.clear();
    inflight.clear();
  };
  return {
    /** @returns {Promise<any>} LevelData */
    generate({ sessionSeed, level, orientation, lang, version }) {
      const key = `${sessionSeed}|${level}|${orientation}|${lang || ''}|${version ?? 0}`;
      const have = inflight.get(key);
      if (have) return have;
      const id = nextId++;
      const p = new Promise((res, rej) => {
        pending.set(id, { res, rej, key });
        worker.postMessage({ id, sessionSeed, level, orientation, lang, version });
      });
      inflight.set(key, p);
      return p;
    },
    pendingCount: () => pending.size,
  };
}
