// @ts-check
// Original jazz-idiom chord progressions assembled from 4-bar building blocks in music.json.
import { makeChord, mod12, keyPrefersFlats } from './theory.js';
import { BEATS_PER_BAR } from './timing.js';

/**
 * @typedef {import('./theory.js').Chord & { start: number, beats: number, bar: number }} TimedChord
 * @typedef {Object} Progression
 * @property {number} tonic
 * @property {'major'|'minor'} mode
 * @property {number} bars
 * @property {number} lengthBeats
 * @property {TimedChord[]} chords
 */

/** Parse 'semitones:quality' relative to tonic. */
function parseToken(token, tonic, flats) {
  const [st, q] = token.split(':');
  return makeChord(mod12(tonic + Number(st)), q, flats);
}

/**
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ tonic: number, mode: 'major'|'minor', progressions: any }} opts
 * @returns {Progression}
 */
export function generateProgression(rng, { tonic, mode, progressions }) {
  const set = progressions[mode];
  const sub = progressions.substitution;
  const flats = keyPrefersFlats(tonic, mode);
  const a = rng.pick(set.open);
  const b = rng.pick(set.middle);
  const a2 = rng.chance(0.6) ? a : rng.pick(set.open);
  const c = rng.pick(set.close);
  const blocks = [a, b, a2, c];

  /** @type {TimedChord[]} */
  const chords = [];
  let bar = 0;
  for (const block of blocks) {
    for (const barStr of block) {
      const tokens = barStr.split(',');
      const beats = BEATS_PER_BAR / tokens.length;
      tokens.forEach((tok, i) => {
        chords.push({ ...parseToken(tok.trim(), tonic, flats), start: bar * BEATS_PER_BAR + i * beats, beats, bar });
      });
      bar++;
    }
  }

  // Reharmonisation, never touching the final turnaround dominant's resolution.
  for (let i = 0; i < chords.length; i++) {
    const ch = chords[i];
    const next = chords[(i + 1) % chords.length];
    const resolvesDownFifth = mod12(ch.root - 7) === next.root;
    if (ch.quality === '7' && resolvesDownFifth && rng.chance(sub.tritoneSub)) {
      Object.assign(ch, makeChord(ch.root + 6, rng.chance(sub.sharpEleven * 2) ? '7#11' : '7', flats));
      continue;
    }
    if (ch.quality === '7' && resolvesDownFifth && /^m(?!aj)/.test(next.quality) && rng.chance(sub.flatNine * 3)) {
      Object.assign(ch, makeChord(ch.root, '7b9', flats));
      continue;
    }
    if (ch.quality === '7' && !resolvesDownFifth && rng.chance(sub.sharpEleven)) {
      Object.assign(ch, makeChord(ch.root, '7#11', flats));
      continue;
    }
    if (mode === 'major' && ch.root === tonic && (ch.quality === 'maj7' || ch.quality === '6') && rng.chance(sub.majorSixth)) {
      Object.assign(ch, makeChord(ch.root, ch.quality === 'maj7' ? '6' : 'maj7', flats));
    }
  }

  return { tonic, mode, bars: bar, lengthBeats: bar * BEATS_PER_BAR, chords };
}

/** Chord sounding at a form-relative beat. */
export function chordAt(prog, beat) {
  const b = ((beat % prog.lengthBeats) + prog.lengthBeats) % prog.lengthBeats;
  for (let i = prog.chords.length - 1; i >= 0; i--) if (prog.chords[i].start <= b + 1e-9) return prog.chords[i];
  return prog.chords[0];
}

/** Index of the chord sounding at a form-relative beat. */
export function chordIndexAt(prog, beat) {
  const b = ((beat % prog.lengthBeats) + prog.lengthBeats) % prog.lengthBeats;
  for (let i = prog.chords.length - 1; i >= 0; i--) if (prog.chords[i].start <= b + 1e-9) return i;
  return 0;
}

/** A ii–V–I (or iiø–V7b9–i) cadence in the key, for endings: [ii, V, I] each with beats. */
export function cadence(tonic, mode) {
  const flats = keyPrefersFlats(tonic, mode);
  return mode === 'minor'
    ? [makeChord(tonic + 2, 'm7b5', flats), makeChord(tonic + 7, '7b9', flats), makeChord(tonic, 'm6', flats)]
    : [makeChord(tonic + 2, 'm7', flats), makeChord(tonic + 7, '7', flats), makeChord(tonic, '6', flats)];
}
