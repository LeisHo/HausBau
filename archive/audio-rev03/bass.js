// @ts-check
// Bass lines generated from a progression: walking (4), two-feel (2) and tumbao/bossa.
import { chordPcs, scalePcs, nearestWithPc, mod12, QUALITIES } from './theory.js';

/**
 * @typedef {{ beat: number, dur: number, midi: number, vel: number, role: 'root'|'chord'|'passing'|'approach' }} BassNote
 */

function fold(n, lo, hi) {
  let x = n;
  while (x < lo) x += 12;
  while (x > hi) x -= 12;
  return x;
}

/** Root of `chord` in the octave nearest to `from`, kept inside the range. */
function rootNear(chord, from, lo, hi) {
  return fold(nearestWithPc(chord.root, from), lo, hi);
}

/** Chromatic or whole-step approach into target from the side we are coming from. */
function approachNote(rng, target, from, chord, lo, hi) {
  const above = from > target;
  const scale = new Set(scalePcs(chord));
  const options = [];
  options.push({ n: target + (above ? 1 : -1), w: 3 });
  options.push({ n: target + (above ? -1 : 1), w: 1 });
  for (const s of [2, -2]) if (scale.has(mod12(target + s))) options.push({ n: target + s, w: 1.5 });
  const ok = options.filter((o) => o.n >= lo && o.n <= hi && o.n !== from);
  return (ok.length ? rng.weighted(ok, (o) => o.w) : options[0]).n;
}

/** Chord tone (not the root) between `from` and `towards`, preferring the middle. */
function chordToneTowards(chord, from, towards, lo, hi) {
  const pcs = chordPcs(chord).slice(1);
  const dir = towards >= from ? 1 : -1;
  let best = null, bestScore = Infinity;
  for (let n = from - 9; n <= from + 9; n++) {
    if (n < lo || n > hi || n === from) continue;
    if (!pcs.includes(mod12(n))) continue;
    const moving = (n - from) * dir;
    const score = Math.abs(n - (from + towards) / 2) + (moving < 0 ? 6 : 0);
    if (score < bestScore) { bestScore = score; best = n; }
  }
  return best ?? rootNear(chord, from + 7 * dir, lo, hi);
}

/** Passing note between a and b: scale tone strictly between, else chromatic neighbour, else chord tone. */
function passingNote(rng, chord, a, b, lo, hi) {
  const scale = new Set(scalePcs(chord));
  const between = [];
  const [x, y] = a < b ? [a, b] : [b, a];
  for (let n = x + 1; n < y; n++) if (scale.has(mod12(n))) between.push(n);
  if (between.length) return rng.pick(between);
  if (Math.abs(b - a) === 0) {
    const tones = chordPcs(chord);
    const up = fold(nearestWithPc(tones[2] ?? tones[0], a + 3), lo, hi);
    return up === a ? a + 2 : up;
  }
  const n = a + (b > a ? 1 : -1);
  return n === b ? fold(a + (b > a ? -2 : 2), lo, hi) : n;
}

/**
 * Generate one chorus of bass.
 * @param {import('../core/rng.js').Rng} rng
 * @param {import('./progression.js').Progression} prog
 * @param {{ style?: 'walk'|'two'|'tumbao', range?: [number, number], startNote?: number }} [opts]
 * @returns {BassNote[]}
 */
export function generateBassLine(rng, prog, opts = {}) {
  const style = opts.style || 'walk';
  const [lo, hi] = opts.range || [28, 52];
  let last = opts.startNote ?? fold(36 + prog.chords[0].root, lo, hi);
  /** @type {BassNote[]} */
  const out = [];
  const chords = prog.chords;
  for (let i = 0; i < chords.length; i++) {
    const ch = chords[i];
    const next = chords[(i + 1) % chords.length];
    const n0 = rootNear(ch, last, lo, hi);
    const nextRoot = rootNear(next, n0, lo + 1, hi - 1);
    const start = ch.start;
    const accent = (b) => (Math.abs((b % 4)) < 1e-9 ? 0.9 : 0.78) + rng.float(-0.05, 0.05);

    if (style === 'walk') {
      if (ch.beats >= 4) {
        const n2 = chordToneTowards(ch, n0, nextRoot, lo, hi);
        const n1 = passingNote(rng, ch, n0, n2, lo, hi);
        const n3 = approachNote(rng, nextRoot, n2, ch, lo, hi);
        out.push({ beat: start, dur: 1, midi: n0, vel: accent(start), role: 'root' });
        out.push({ beat: start + 1, dur: 1, midi: n1, vel: accent(start + 1), role: 'passing' });
        out.push({ beat: start + 2, dur: 1, midi: n2, vel: accent(start + 2), role: 'chord' });
        out.push({ beat: start + 3, dur: 1, midi: n3, vel: accent(start + 3), role: 'approach' });
        for (let k = 4; k < ch.beats; k++) out.push({ beat: start + k, dur: 1, midi: n2, vel: 0.75, role: 'chord' });
        last = n3;
      } else {
        const n1 = approachNote(rng, nextRoot, n0, ch, lo, hi);
        out.push({ beat: start, dur: 1, midi: n0, vel: accent(start), role: 'root' });
        if (ch.beats >= 2) out.push({ beat: start + ch.beats - 1, dur: 1, midi: n1, vel: accent(start + 1), role: 'approach' });
        last = n1;
      }
    } else if (style === 'two') {
      if (ch.beats >= 4) {
        const fifthPc = mod12(ch.root + QUALITIES[ch.quality].tones[2]);
        const n2 = fold(nearestWithPc(fifthPc, n0 + (nextRoot >= n0 ? 4 : -4)), lo, hi);
        out.push({ beat: start, dur: 2, midi: n0, vel: accent(start), role: 'root' });
        const pickup = rng.chance(0.35);
        out.push({ beat: start + 2, dur: pickup ? 1.5 : 2, midi: n2, vel: accent(start + 2), role: 'chord' });
        if (pickup) out.push({ beat: start + 3.5, dur: 0.5, midi: approachNote(rng, nextRoot, n2, ch, lo, hi), vel: 0.65, role: 'approach' });
        last = n2;
      } else {
        out.push({ beat: start, dur: ch.beats, midi: n0, vel: accent(start), role: 'root' });
        last = n0;
      }
    } else {
      // tumbao / bossa: root, anticipated fifth, approach into the next chord
      const fifthPc = mod12(ch.root + QUALITIES[ch.quality].tones[2]);
      const n5 = fold(nearestWithPc(fifthPc, n0 + 5), lo, hi);
      if (ch.beats >= 4) {
        out.push({ beat: start, dur: 1.5, midi: n0, vel: accent(start), role: 'root' });
        out.push({ beat: start + 1.5, dur: 0.5, midi: n5, vel: 0.7, role: 'chord' });
        out.push({ beat: start + 2, dur: 1.5, midi: n5, vel: 0.8, role: 'chord' });
        const n3 = approachNote(rng, nextRoot, n5, ch, lo, hi);
        out.push({ beat: start + 3.5, dur: 0.5, midi: n3, vel: 0.72, role: 'approach' });
        last = n3;
      } else {
        out.push({ beat: start, dur: 1.5, midi: n0, vel: accent(start), role: 'root' });
        const n1 = approachNote(rng, nextRoot, n0, ch, lo, hi);
        out.push({ beat: start + ch.beats - 0.5, dur: 0.5, midi: n1, vel: 0.7, role: 'approach' });
        last = n1;
      }
    }
  }
  return out;
}
