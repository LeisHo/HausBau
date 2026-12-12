// @ts-check
// Seed -> the character of one poster's score: tempo, swing, root, pitch set, voices. Pure and deterministic.
import { createRng, deriveSeed } from '../core/rng.js';

/**
 * @param {{ seed: string, styleFamily?: string }} levelCtx
 * @param {any} music
 */
export function createFeel(levelCtx, music) {
  const cfg = music.feel;
  const rng = createRng(deriveSeed(String(levelCtx.seed), 'audio-feel'));
  const fam = cfg.styleFamilies[levelCtx.styleFamily ?? ''] ?? cfg.styleFamilies._default;
  const [bLo, bHi] = cfg.bpm;
  const bpm = Math.round(bLo + (bHi - bLo) * Math.max(0, Math.min(1, fam.tempo + rng.float(-0.18, 0.18))));
  const swing = +rng.float(cfg.swing[0], cfg.swing[1]).toFixed(3);
  const root = rng.pick(cfg.roots);
  const setName = rng.pick(fam.sets);
  const percColour = rng.weighted(Object.keys(cfg.percColourWeights), (k) => cfg.percColourWeights[k]);
  return {
    seed: String(levelCtx.seed),
    styleFamily: levelCtx.styleFamily,
    bpm, swing, root, setName,
    intervals: cfg.pitchSets[setName],
    percColour,
    perc: cfg.percColours[percColour],
    keys: rng.pick(cfg.keysVoices),
    mallet: rng.pick(cfg.malletVoices),
  };
}

/** Root offset (semitones) for a bar: mostly 0, occasionally a slow shift every few bars. */
export function driftOffset(feel, barIndex, music) {
  const d = music.feel.drift;
  const seg = Math.floor(barIndex / d.everyBars);
  const rng = createRng(deriveSeed(feel.seed, 'drift', seg));
  const idx = rng.weighted(d.offsets.map((_, i) => i), (i) => d.weights[i]);
  return d.offsets[idx];
}

/** Place pitch class `pc` into the MIDI range [lo, lo+12). */
export function placePc(pc, lo) {
  return lo + ((((pc - lo) % 12) + 12) % 12);
}

/**
 * Resolve a pitch token to a MIDI note. Tokens: r, 5, lo, x, hi, iN, y, a, hue.
 * @param {string} token
 * @param {any} feel
 * @param {{ next: () => number }} rng
 * @param {{ drift?: number, y?: number, angle?: number, hue?: number }} [o]
 */
export function pitchFromToken(token, feel, rng, o = {}) {
  const base = feel.root + (o.drift ?? 0);
  const pcs = [...new Set(feel.intervals.map((iv) => (base + iv) % 12))].sort((a, b) => a - b);
  const pick = () => pcs[Math.floor(rng.next() * pcs.length)];
  const scaled = (t) => {
    const steps = pcs.length * 2;
    const k = Math.max(0, Math.min(steps - 1, Math.round(t * (steps - 1))));
    return placePc(pcs[k % pcs.length], 57) + (k >= pcs.length ? 12 : 0) - 0;
  };
  switch (token) {
    case 'r': return placePc(base % 12, 28);
    case '5': return placePc((base + 7) % 12, 28);
    case 'lo': return placePc(pick(), 31);
    case 'x': return placePc(pick(), 57);
    case 'hi': return placePc(pick(), 69);
    case 'y': return scaled(1 - Math.max(0, Math.min(1, o.y ?? 0.5)));
    case 'a': return scaled((((o.angle ?? 0) % 360) + 360) % 360 / 360);
    case 'hue': return scaled(((o.hue ?? 0) % 360) / 360);
    default: {
      const m = /^i(\d+)$/.exec(token);
      if (m) {
        const k = Number(m[1]);
        return placePc(pcs[k % pcs.length], 60) + 12 * Math.floor(k / pcs.length);
      }
      throw new Error(`unknown pitch token ${token}`);
    }
  }
}
