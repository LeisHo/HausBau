// @ts-check
// Seeded randomness. All generation code must draw from an Rng, never Math.random().

/** @returns {string} 32 hex chars (128 bits) */
export function randomSeedHex() {
  const bytes = new Uint8Array(16);
  const c = /** @type {any} */ (globalThis).crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** cyrb128 string hash → four 32-bit words. */
function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

const toHex = (words) => words.map((w) => (w >>> 0).toString(16).padStart(8, '0')).join('');

/**
 * Derive a new 128-bit seed from a seed plus labels (e.g. deriveSeed(session, 'level', 7)).
 * @param {string} seedHex
 * @param {...(string|number)} parts
 */
export function deriveSeed(seedHex, ...parts) {
  return toHex(cyrb128(`${seedHex}|${parts.join('|')}`));
}

/**
 * @typedef {Object} Rng
 * @property {() => number} next            uniform [0,1)
 * @property {(min:number, max:number) => number} int   inclusive
 * @property {(min:number, max:number) => number} float
 * @property {<T>(arr:T[]) => T} pick
 * @property {<T>(items:T[], weight:(t:T)=>number) => T} weighted
 * @property {<T>(arr:T[]) => T[]} shuffle  returns a new array
 * @property {(p:number) => boolean} chance
 * @property {(mean:number, sd:number) => number} gauss
 * @property {(label:string|number) => Rng} fork  independent child stream
 * @property {string} seed
 */

/**
 * sfc32 generator seeded from a 128-bit hex seed.
 * @param {string} seedHex
 * @returns {Rng}
 */
export function createRng(seedHex) {
  const hex = String(seedHex).padEnd(32, '0').slice(0, 32);
  let a = parseInt(hex.slice(0, 8), 16) >>> 0;
  let b = parseInt(hex.slice(8, 16), 16) >>> 0;
  let c = parseInt(hex.slice(16, 24), 16) >>> 0;
  let d = parseInt(hex.slice(24, 32), 16) >>> 0;
  if ((a | b | c | d) === 0) d = 1;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();

  /** @type {Rng} */
  const rng = {
    seed: hex,
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    float: (min, max) => min + next() * (max - min),
    pick: (arr) => {
      if (!arr.length) throw new Error('rng.pick on empty array');
      return arr[Math.floor(next() * arr.length)];
    },
    weighted: (items, weight) => {
      const ws = items.map((it) => Math.max(0, weight(it)));
      const total = ws.reduce((s, w) => s + w, 0);
      if (!(total > 0)) return rng.pick(items);
      let r = next() * total;
      for (let i = 0; i < items.length; i++) {
        r -= ws[i];
        if (r < 0) return items[i];
      }
      return items[items.length - 1];
    },
    shuffle: (arr) => {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    chance: (p) => next() < p,
    gauss: (mean, sd) => {
      let u = 0;
      while (u === 0) u = next();
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    fork: (label) => createRng(deriveSeed(hex, 'fork', label)),
  };
  return rng;
}
