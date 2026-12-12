// @ts-check
// Motif-based melody: seeded motifs rendered onto the changes, with call-and-response variations.
import { chordAt } from './progression.js';
import { chordPcs, scalePcs, tensionPcs, notesInRange, nearestInSet } from './theory.js';

/**
 * @typedef {{ pos: number, dur: number }} RhythmNote
 * @typedef {{ rhythm: RhythmNote[], steps: number[], anchor: number, shape: string }} Motif
 * @typedef {{ beat: number, dur: number, midi: number, vel: number, art: string }} MelodyNote
 */

const SHAPES = {
  arch: (i, n) => (i < n / 2 ? 1 : -1),
  rise: () => 1,
  fall: () => -1,
  wave: (i) => (i % 2 ? -1 : 1),
};

/**
 * Two-bar motif on an eighth-note grid, ending on a longer note.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ notesPerMotif?: number[], restChance?: number }} cfg
 * @returns {Motif}
 */
export function generateMotif(rng, cfg = {}) {
  const [nMin, nMax] = cfg.notesPerMotif || [4, 7];
  const restChance = cfg.restChance ?? 0.15;
  const target = rng.int(nMin, nMax);
  /** @type {RhythmNote[]} */
  const rhythm = [];
  let pos = rng.pick([0, 0, 0.5, 1, -0.5]);
  while (rhythm.length < target && pos < 6.5) {
    const remaining = target - rhythm.length;
    let dur = remaining === 1 ? rng.pick([1.5, 2, 2.5]) : rng.weighted([0.5, 1, 1.5], (d) => (d === 0.5 ? 4 : d === 1 ? 2 : 1));
    if (pos + dur > 8) dur = 8 - pos;
    rhythm.push({ pos, dur });
    pos += dur;
    if (remaining > 1 && rng.chance(restChance)) pos += 0.5;
  }
  if (rhythm.length) {
    const last = rhythm[rhythm.length - 1];
    last.dur = Math.max(last.dur, Math.min(2, 8 - last.pos));
  }
  const shapeName = rng.pick(Object.keys(SHAPES));
  const shape = SHAPES[shapeName];
  const steps = rhythm.map((_, i) => {
    if (i === 0) return 0;
    const mag = rng.weighted([1, 2, 3, 4], (m) => [5, 4, 2, 1][m - 1]);
    const dir = rng.chance(0.8) ? shape(i, rhythm.length) : -shape(i, rhythm.length);
    return mag * dir;
  });
  return { rhythm, steps, anchor: rng.int(0, 2), shape: shapeName };
}

/** Variation transforms used for the response half of a phrase. */
export const TRANSFORMS = {
  repeat: (m) => m,
  sequence: (m) => ({ ...m, anchor: (m.anchor + 1) % 3 }),
  invert: (m) => ({ ...m, steps: m.steps.map((s) => -s) }),
  displace: (m) => ({
    ...m,
    rhythm: m.rhythm.map((r) => ({ pos: r.pos + 0.5, dur: r.dur })).filter((r) => r.pos < 7.5).map((r) => ({ pos: r.pos, dur: Math.min(r.dur, 8 - r.pos) })),
  }),
  truncate: (m) => {
    if (m.rhythm.length <= 3) return m;
    const rhythm = m.rhythm.slice(0, -2).map((r) => ({ ...r }));
    const last = rhythm[rhythm.length - 1];
    last.dur = Math.min(8 - last.pos, last.dur + 1.5);
    return { ...m, rhythm, steps: m.steps.slice(0, rhythm.length) };
  },
};

/**
 * Render a motif onto the changes starting at a form beat.
 * Strong positions (on beats 1/3 or long notes) land on chord tones.
 * @param {Motif} motif
 * @param {import('./progression.js').Progression} prog
 * @param {number} startBeat absolute beat (form-relative is derived)
 * @param {{ range: [number, number], prev?: number, stretch?: number, vel?: number, brass?: boolean, rng: import('../core/rng.js').Rng }} opts
 * @returns {MelodyNote[]}
 */
export function renderMotif(motif, prog, startBeat, opts) {
  const [lo, hi] = opts.range;
  const stretch = opts.stretch || 1;
  const rng = opts.rng;
  const baseVel = opts.vel ?? 0.75;
  /** @type {MelodyNote[]} */
  const out = [];
  let cur = null;
  motif.rhythm.forEach((r, i) => {
    const beat = startBeat + r.pos * stretch;
    if (beat < startBeat) return;
    const chord = chordAt(prog, beat);
    const tones = chordPcs(chord);
    const scale = notesInRange(scalePcs(chord), lo, hi);
    const isStrong = Math.abs(r.pos - Math.round(r.pos)) < 1e-9 && Math.round(r.pos) % 2 === 0;
    const isLast = i === motif.rhythm.length - 1;
    let note;
    if (cur === null) {
      const centre = opts.prev ?? Math.round(lo + (hi - lo) * 0.55);
      const anchorPc = tones[1 + (motif.anchor % 3)] ?? tones[0];
      note = nearestInSet([anchorPc], centre);
    } else {
      let idx = nearestIndex(scale, cur);
      let step = motif.steps[i] || 0;
      if (idx + step < 0 || idx + step >= scale.length) step = -step;
      idx = Math.max(0, Math.min(scale.length - 1, idx + step));
      note = scale[idx];
    }
    if (isStrong || r.dur * stretch >= 1.5 || isLast) {
      const pcs = isLast && rng.chance(0.3) ? tones.slice(1).concat(tensionPcs(chord).slice(0, 1)) : tones;
      note = nearestInSet(pcs, note);
    }
    while (note < lo) note += 12;
    while (note > hi) note -= 12;
    let art = 'normal';
    const dur = r.dur * stretch;
    if (i === 0 && opts.brass && rng.chance(0.3)) art = 'scoop';
    if (isLast && dur >= 1.5) art = 'vibrato';
    if (isLast && dur < 1.5 && opts.brass && rng.chance(0.35)) art = 'fall';
    const accent = Math.abs(r.pos % 1 - 0.5) < 1e-9 ? 0.08 : 0; // off-beat accents swing harder
    out.push({ beat, dur: dur * 0.92, midi: note, vel: Math.min(1, baseVel + accent + rng.float(-0.06, 0.06)), art });
    cur = note;
  });
  return out;
}

function nearestIndex(arr, n) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(arr[i] - n);
    if (d < bd) { bd = d; bi = i; }
  }
  return bi;
}
