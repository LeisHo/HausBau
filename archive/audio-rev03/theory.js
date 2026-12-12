// @ts-check
// Pitch, chord and scale helpers. Pure functions, MIDI note numbers throughout.

export const QUALITIES = {
  maj7:  { tones: [0, 4, 7, 11], tensions: [2, 9], scale: [0, 2, 4, 7, 9, 11] },
  6:     { tones: [0, 4, 7, 9], tensions: [2], scale: [0, 2, 4, 5, 7, 9, 11] },
  m7:    { tones: [0, 3, 7, 10], tensions: [2, 5], scale: [0, 2, 3, 5, 7, 9, 10] },
  m6:    { tones: [0, 3, 7, 9], tensions: [2], scale: [0, 2, 3, 5, 7, 9, 11] },
  mMaj7: { tones: [0, 3, 7, 11], tensions: [2], scale: [0, 2, 3, 5, 7, 9, 11] },
  7:     { tones: [0, 4, 7, 10], tensions: [2, 9], scale: [0, 2, 4, 5, 7, 9, 10] },
  '7b9': { tones: [0, 4, 7, 10], tensions: [1, 8], scale: [0, 1, 4, 5, 7, 8, 10] },
  '7#11': { tones: [0, 4, 7, 10], tensions: [2, 6], scale: [0, 2, 4, 6, 7, 9, 10] },
  m7b5:  { tones: [0, 3, 6, 10], tensions: [5], scale: [0, 1, 3, 5, 6, 8, 10] },
  dim7:  { tones: [0, 3, 6, 9], tensions: [2], scale: [0, 2, 3, 5, 6, 8, 9, 11] },
};

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NAME_TO_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const CHORD_SYMBOL_RE = /^([A-G])(b|#)?(maj7|6|m7|m6|mMaj7|7b9|7#11|7|m7b5|dim7)$/;

export const mod12 = (n) => ((n % 12) + 12) % 12;
export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** @param {number} pc @param {boolean} [flat] */
export const pcName = (pc, flat = true) => (flat ? FLAT_NAMES : SHARP_NAMES)[mod12(pc)];

/** Keys with flats in their signature spell with flats; F# / B / E / A / D / G use sharps. */
export const keyPrefersFlats = (tonicPc, mode = 'major') => {
  const relMajor = mode === 'minor' ? mod12(tonicPc + 3) : mod12(tonicPc);
  return ![2, 4, 6, 7, 9, 11].includes(relMajor);
};

/**
 * @typedef {Object} Chord
 * @property {number} root  pitch class
 * @property {string} quality
 * @property {string} symbol
 */

/** @returns {Chord} */
export function makeChord(rootPc, quality, flats = true) {
  if (!QUALITIES[quality]) throw new Error(`unknown chord quality ${quality}`);
  const root = mod12(rootPc);
  return { root, quality, symbol: pcName(root, flats) + quality };
}

/** @param {string} symbol @returns {Chord|null} */
export function parseChord(symbol) {
  const m = CHORD_SYMBOL_RE.exec(symbol);
  if (!m) return null;
  let pc = NAME_TO_PC[m[1]];
  if (m[2] === 'b') pc -= 1;
  if (m[2] === '#') pc += 1;
  return { root: mod12(pc), quality: m[3], symbol };
}

/** Chord tones as pitch classes. */
export const chordPcs = (chord) => QUALITIES[chord.quality].tones.map((t) => mod12(chord.root + t));
export const tensionPcs = (chord) => QUALITIES[chord.quality].tensions.map((t) => mod12(chord.root + t));
export const scalePcs = (chord) => QUALITIES[chord.quality].scale.map((t) => mod12(chord.root + t));
export const isDominant = (chord) => chord.quality.startsWith('7');

/** Nearest MIDI note with pitch class pc to target. */
export function nearestWithPc(pc, target) {
  const base = target - mod12(target - pc);
  return target - base <= 6 ? base : base + 12;
}

/** Fold a note into [lo, hi] by octaves. */
export function foldIntoRange(n, lo, hi) {
  let x = n;
  while (x < lo) x += 12;
  while (x > hi) x -= 12;
  return x < lo ? lo + mod12(x - lo) : x;
}

/** Nearest note to target whose pc is in the set. */
export function nearestInSet(pcs, target) {
  let best = target, bestD = Infinity;
  for (const pc of pcs) {
    const n = nearestWithPc(pc, target);
    const d = Math.abs(n - target);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

/** Sorted list of all MIDI notes in [lo,hi] whose pc is in the set. */
export function notesInRange(pcs, lo, hi) {
  const set = new Set(pcs.map(mod12));
  const out = [];
  for (let n = lo; n <= hi; n++) if (set.has(mod12(n))) out.push(n);
  return out;
}

/**
 * Rootless 4-note voicing (3-5-7-9 / 7-9-3-5 family) voice-led from prev.
 * @param {Chord} chord @param {number[]|null} prev @param {[number, number]} range
 * @returns {number[]} ascending MIDI notes
 */
export function voiceChord(chord, prev, range) {
  const q = QUALITIES[chord.quality];
  const t = q.tones;
  const ninth = q.tensions[0] ?? 2;
  const set = chord.quality === 'dim7' ? t : [t[1], t[2], t[3], ninth];
  const pcs = set.map((x) => mod12(chord.root + x));
  const [lo, hi] = range;
  const centre = prev && prev.length ? prev.reduce((s, n) => s + n, 0) / prev.length : (lo + hi) / 2;
  let best = null, bestCost = Infinity;
  for (let rot = 0; rot < 4; rot++) {
    const order = pcs.slice(rot).concat(pcs.slice(0, rot));
    for (let base = lo; base <= hi - 6; base++) {
      if (mod12(base) !== order[0]) continue;
      const v = [base];
      for (let i = 1; i < 4; i++) {
        let n = v[i - 1] + 1;
        while (mod12(n) !== order[i]) n++;
        v.push(n);
      }
      if (v[3] > hi) continue;
      let cost;
      if (prev && prev.length === 4) cost = v.reduce((s, n, i) => s + Math.abs(n - prev[i]), 0);
      else cost = Math.abs(v.reduce((s, n) => s + n, 0) / 4 - centre) * 2;
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
  }
  return best || pcs.map((pc) => foldIntoRange(nearestWithPc(pc, (lo + hi) / 2), lo, hi)).sort((a, b) => a - b);
}

/** Four-part horn-section voicing: drop-2 of a close voicing, bass voice gets a guide tone. */
export function sectionVoicing(chord, prev, range) {
  const close = voiceChord(chord, prev, [range[0] + 10, range[1]]);
  const v = close.slice();
  v[2] -= 12; // drop the second voice from the top
  v.sort((a, b) => a - b);
  if (v[0] < range[0]) return close;
  return v;
}
