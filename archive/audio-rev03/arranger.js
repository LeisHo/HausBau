// @ts-check
// Pure arrangement: turns a tune + musical state into timed note events.
// Positions are straight (unswung) beats counted from the tune's start ("song beats").
import { createRng, deriveSeed } from '../core/rng.js';
import { chordAt, chordIndexAt, cadence } from './progression.js';
import { generateBassLine } from './bass.js';
import { renderMotif, TRANSFORMS } from './melody.js';
import { voiceChord, sectionVoicing, chordPcs, scalePcs, notesInRange, nearestInSet, nearestWithPc, makeChord, keyPrefersFlats } from './theory.js';
import { BEATS_PER_BAR } from './timing.js';

/**
 * @typedef {{ inst: string, layer: string, beat: number, dur: number, vel: number, midi?: number, art?: string, mute?: boolean }} NoteEvent
 */

export const SECTION_ORDER = ['baritone', 'trombone', 'oboe', 'trumpet'];
const BRASS = new Set(['trumpet', 'trombone']);

/** Hue (0..360) of a #rrggbb colour, or 0. */
export function hueOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 0;
  const v = parseInt(m[1], 16);
  const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * @param {import('./tune.js').Tune} tune
 * @param {any} music
 */
export function createArranger(tune, music) {
  const prog = tune.progression;
  const ranges = music.ranges;
  const bassCache = new Map();
  const phraseCache = new Map();
  const barCache = new Map();
  const flats = keyPrefersFlats(tune.tonic, tune.mode);

  // Voice-led voicings for every chord of the form, computed once.
  const keysVoicings = [];
  const sectionVoicings = [];
  let pk = null, ps = null;
  for (let pass = 0; pass < 2; pass++) {
    prog.chords.forEach((ch, i) => {
      pk = voiceChord(ch, pk, ranges.keys);
      ps = sectionVoicing(ch, ps, ranges.section);
      keysVoicings[i] = pk;
      sectionVoicings[i] = ps;
    });
  }

  // Vamp used after the success ending: I | ii V
  const [cii, cv, ci] = cadence(tune.tonic, tune.mode);
  const vampProg = {
    tonic: tune.tonic, mode: tune.mode, bars: 2, lengthBeats: 8,
    chords: [{ ...ci, start: 0, beats: 4, bar: 0 }, { ...cii, start: 4, beats: 2, bar: 1 }, { ...cv, start: 6, beats: 2, bar: 1 }],
  };

  function bassFor(chorus, style) {
    const key = `${chorus}|${style}`;
    if (!bassCache.has(key)) {
      const prevKey = `${chorus - 1}|${style}`;
      const prev = bassCache.get(prevKey);
      const startNote = prev && prev.length ? prev[prev.length - 1].midi : undefined;
      bassCache.set(key, generateBassLine(createRng(deriveSeed(tune.seed, 'bass', chorus, style)), prog, { style, range: ranges.bass, startNote }));
      if (bassCache.size > 12) bassCache.delete(bassCache.keys().next().value);
    }
    return bassCache.get(key);
  }

  function phraseFor(idx, kind) {
    const key = `${idx}|${kind}`;
    if (phraseCache.has(key)) return phraseCache.get(key);
    const rng = createRng(deriveSeed(tune.seed, 'phrase', idx, kind));
    const stretch = kind === 'ballad' ? 2 : 1;
    const phraseBeats = 16 * stretch;
    const start = idx * phraseBeats;
    const motif = tune.motifs[idx % tune.motifs.length];
    let [a, b] = tune.leads;
    if (kind !== 'normal') { a = tune.leads.includes('oboe') ? 'oboe' : 'trumpet'; b = a === 'oboe' ? 'trombone' : 'oboe'; }
    const velA = kind === 'sparse' ? 0.55 : 0.78;
    const call = renderMotif(motif, prog, start, { range: ranges[a], stretch, vel: velA, brass: BRASS.has(a), rng });
    const tname = rng.pick(Object.keys(TRANSFORMS).filter((t) => t !== 'repeat'));
    const respMotif = TRANSFORMS[tname](motif);
    const prev = call.length ? call[call.length - 1].midi : undefined;
    const prevInB = prev !== undefined ? foldTo(prev, ranges[b]) : undefined;
    const resp = kind === 'sparse' ? [] : renderMotif(respMotif, prog, start + 8 * stretch, { range: ranges[b], stretch, prev: prevInB, vel: velA - 0.05, brass: BRASS.has(b), rng });
    const mute = kind !== 'normal';
    /** @type {NoteEvent[]} */
    const events = [
      ...call.map((n) => ({ inst: a, layer: 'lead', ...n, mute: mute && a === 'trumpet' })),
      ...resp.map((n) => ({ inst: b, layer: 'lead', ...n, mute: mute && b === 'trumpet' })),
    ];
    phraseCache.set(key, events);
    if (phraseCache.size > 16) phraseCache.delete(phraseCache.keys().next().value);
    return events;
  }

  function drumsFor(bar, stateName, st, rng, out) {
    const rideStyle = stateName === 'archive' ? 'brush' : tune.feelCfg.ride;
    const level = st.drums || 'sparse';
    const pat = music.drums[rideStyle]?.[level] || {};
    const b0 = bar * BEATS_PER_BAR;
    for (const [inst, hits] of Object.entries(pat)) {
      for (const [pos, vel, p] of hits) {
        if (p < 1 && !rng.chance(p)) continue;
        out.push({ inst, layer: 'drums', beat: b0 + pos, dur: 0.5, vel: vel * rng.float(0.9, 1.08) });
      }
    }
    const busy = st.density;
    const phraseEnd = bar % 4 === 3;
    // left-hand snare comping, Krupa/Rich-style chatter growing with density
    if (rideStyle !== 'brush' && busy >= 0.5) {
      const cells = music.drums.snareComp.cells;
      for (const half of [0, 2]) {
        if (phraseEnd && half === 2) continue;
        if (!rng.chance(busy * 0.8)) continue;
        for (const [pos, vel] of rng.pick(cells)) out.push({ inst: 'snare', layer: 'drums', beat: b0 + half + pos, dur: 0.25, vel: vel * (0.7 + busy * 0.4) });
      }
      if (busy >= 0.85 && rng.chance(0.3)) out.push({ inst: 'kick', layer: 'drums', beat: b0 + rng.pick([1.5, 2.5, 3.5]), dur: 0.5, vel: 0.55 });
    }
    // fills at phrase ends
    if (phraseEnd && busy >= 0.5) {
      const triplet = tune.feel !== 'latin';
      const toms = ['tomHigh', 'tomMid', 'tomLow'];
      if (triplet) {
        for (let k = 0; k < 6; k++) {
          const pos = 2 + k / 3;
          out.push({ inst: k < 3 ? 'snare' : toms[(k - 3) % 3], layer: 'drums', beat: b0 + pos, dur: 0.25, vel: 0.35 + k * 0.08 * busy });
        }
      } else {
        for (let k = 0; k < 8; k++) out.push({ inst: k < 4 ? 'snare' : toms[Math.floor((k - 4) / 2) % 3], layer: 'drums', beat: b0 + 2 + k * 0.25, dur: 0.2, vel: 0.3 + k * 0.06 * busy });
      }
    } else if (phraseEnd && busy >= 0.25 && rideStyle !== 'straight') {
      out.push({ inst: 'brushTap', layer: 'drums', beat: b0 + 3.5, dur: 0.25, vel: 0.35 });
    }
    if (bar % 8 === 0 && busy >= 0.85) out.push({ inst: 'crash', layer: 'drums', beat: b0, dur: 2, vel: 0.45 });
  }

  function percFor(bar, st, rng, out, stateName) {
    const kind = tune.percussion;
    const set = music.percussion[kind] || music.percussion.none;
    let level = st.density >= 0.6 ? 'full' : st.density >= 0.25 ? 'sparse' : null;
    if (kind === 'toms' && !(stateName === 'running' || stateName === 'success')) level = null;
    if (!level) return;
    const b0 = bar * BEATS_PER_BAR;
    for (const [inst, pos, vel] of set[level]) {
      if (rng.chance(0.08)) continue; // a human drops the odd stroke
      out.push({ inst, layer: 'perc', beat: b0 + pos, dur: 0.5, vel: vel * rng.float(0.85, 1.1) });
    }
  }

  function bassStyleFor(stateName) {
    if (stateName === 'archive') return 'two';
    if (stateName === 'inspect') return tune.feelCfg.bassInspect;
    return tune.feelCfg.bass;
  }

  function compFor(bar, st, rng, out, stateName) {
    const style = stateName === 'archive' ? 'pad' : tune.feelCfg.comp;
    const b0 = bar * BEATS_PER_BAR;
    for (const [pos, dur, vel] of music.comping[style]) {
      if (style !== 'pad' && !rng.chance(0.35 + st.density * 0.6)) continue;
      const beat = b0 + pos;
      const idx = chordIndexAt(prog, beat);
      for (const midi of keysVoicings[idx]) out.push({ inst: 'keys', layer: 'keys', beat, dur, vel: vel + rng.float(-0.04, 0.04), midi });
    }
    // extra comp on a mid-bar chord change so harmony is never missed
    const mid = chordIndexAt(prog, b0 + 2);
    if (mid !== chordIndexAt(prog, b0) && style !== 'pad' && rng.chance(0.7)) {
      for (const midi of keysVoicings[mid]) out.push({ inst: 'keys', layer: 'keys', beat: b0 + 2 - (rng.chance(0.5) ? 0.5 : 0), dur: 0.6, vel: 0.38, midi });
    }
  }

  function sectionFor(bar, st, rng, out) {
    if (st.layers?.section <= 0.01 || st.density < 0.45) return;
    const b0 = bar * BEATS_PER_BAR;
    const cell = music.section.cells[createRng(deriveSeed(tune.seed, 'sec', Math.floor(bar / 2))).int(0, music.section.cells.length - 1)];
    for (const [pos, dur, vel, kind] of cell) {
      const beat = b0 + pos;
      const v = sectionVoicings[chordIndexAt(prog, beat)];
      v.forEach((midi, i) => out.push({ inst: SECTION_ORDER[i], layer: 'section', beat, dur, vel: vel * (kind === 'stab' ? 1.1 : 0.8), midi, art: kind === 'stab' ? 'stab' : 'pad' }));
    }
  }

  /**
   * Events for one bar in a state (cached; deterministic).
   * @param {number} bar song bar index
   * @param {string} stateName
   * @param {{ vamp?: boolean }} [opts]
   * @returns {NoteEvent[]}
   */
  function bar(barIdx, stateName, opts = {}) {
    const key = `${barIdx}|${stateName}|${opts.vamp ? 1 : 0}`;
    if (barCache.has(key)) return barCache.get(key);
    const st = music.states[stateName] || music.states.inspect;
    const rng = createRng(deriveSeed(tune.seed, 'bar', barIdx, stateName));
    /** @type {NoteEvent[]} */
    const out = [];
    const b0 = barIdx * BEATS_PER_BAR;
    if (opts.vamp) {
      drumsFor(barIdx, 'archive', { ...music.states.inspect, drums: 'sparse' }, rng, out);
      const line = generateBassLine(createRng(deriveSeed(tune.seed, 'vampbass')), vampProg, { style: 'two', range: ranges.bass });
      const off = (barIdx % 2) * 4;
      for (const n of line) if (n.beat >= off && n.beat < off + 4) out.push({ inst: 'bass', layer: 'bass', beat: b0 + n.beat - off, dur: n.dur, vel: n.vel * 0.85, midi: n.midi });
      const ch = vampProg.chords.find((c) => c.start <= off && off < c.start + c.beats) || ci;
      for (const midi of voiceChord(ch, null, ranges.keys)) out.push({ inst: 'keys', layer: 'keys', beat: b0, dur: 3.5, vel: 0.28, midi });
    } else {
      drumsFor(barIdx, stateName, st, rng, out);
      percFor(barIdx, st, rng, out, stateName);
      const chorus = Math.floor(b0 / prog.lengthBeats);
      const line = bassFor(chorus, bassStyleFor(stateName));
      const formBar0 = b0 - chorus * prog.lengthBeats;
      for (const n of line) if (n.beat >= formBar0 && n.beat < formBar0 + BEATS_PER_BAR) out.push({ inst: 'bass', layer: 'bass', beat: n.beat + chorus * prog.lengthBeats, dur: n.dur, vel: n.vel, midi: n.midi });
      compFor(barIdx, st, rng, out, stateName);
      if (stateName === 'running' || stateName === 'manipulate' || stateName === 'transition') sectionFor(barIdx, st, rng, out);
      // lead melody
      let kind = null, every = 1;
      if (stateName === 'running') kind = 'normal';
      else if (stateName === 'manipulate') { kind = 'normal'; every = 2; }
      else if (stateName === 'inspect') { kind = 'sparse'; every = music.melody.leadEveryPhraseInspect; }
      else if (stateName === 'archive') { kind = 'ballad'; every = music.melody.leadEveryPhraseArchive; }
      if (kind) {
        const phraseBars = kind === 'ballad' ? 8 : 4;
        const idx = Math.floor(barIdx / phraseBars);
        if (idx % every === 0) for (const e of phraseFor(idx, kind)) if (e.beat >= b0 && e.beat < b0 + BEATS_PER_BAR) out.push(e);
      }
    }
    barCache.set(key, out);
    if (barCache.size > 48) barCache.delete(barCache.keys().next().value);
    return out;
  }

  /** Events for the integer beat slice [beat, beat+1). */
  function beatSlice(beat, stateName, opts) {
    const b = Math.floor(beat / BEATS_PER_BAR);
    return bar(b, stateName, opts).filter((e) => e.beat >= beat - 1e-9 && e.beat < beat + 1 - 1e-9);
  }

  // ---- one-shots -------------------------------------------------------

  /** Horn-section stab on the current harmony for passing through a newly passable region. */
  function passage(beat, regionId = '') {
    const idx = chordIndexAt(prog, beat);
    const ch = prog.chords[idx];
    const v = sectionVoicings[idx].slice();
    const variant = hashStr(String(regionId)) % 3;
    /** @type {NoteEvent[]} */
    const out = [];
    const hit = (b, dur, vel) => v.forEach((midi, i) => out.push({ inst: SECTION_ORDER[i], layer: 'fx', beat: b, dur, vel, midi, art: 'stab' }));
    if (variant === 0) hit(beat, 0.45, 0.85);
    else if (variant === 1) { hit(beat, 0.3, 0.7); hit(beat + 0.5, 0.6, 0.9); }
    else {
      hit(beat, 1.2, 0.8);
      const top = nearestInSet(chordPcs(ch).concat(scalePcs(ch)), v[3] + 3);
      out.push({ inst: 'trumpet', layer: 'fx', beat: beat + 0.5, dur: 0.8, vel: 0.85, midi: Math.min(ranges.trumpet[1], top), art: 'fall' });
    }
    out.push({ inst: 'snare', layer: 'fx', beat, dur: 0.25, vel: 0.6 }, { inst: 'kick', layer: 'fx', beat, dur: 0.25, vel: 0.6 });
    return out;
  }

  /** Pitched percussive hit for a collision: instrument from colour hue, pitch/velocity from speed. */
  function collision(beat, { speed = 300, colourHex = '#000000' } = {}, cfg = music.events.collision) {
    const t = Math.max(0, Math.min(1, (speed - cfg.minSpeed) / (cfg.maxSpeed - cfg.minSpeed)));
    const insts = ['congaOpen', 'djembeTone', 'tablaNa', 'tomMid', 'tablaTin', 'congaSlap', 'djembeSlap', 'tomHigh'];
    const inst = insts[Math.floor(hueOf(colourHex) / 45) % insts.length];
    const ch = chordAt(prog, beat);
    const pool = notesInRange(chordPcs(ch), 50, 74);
    const midi = pool[Math.min(pool.length - 1, Math.floor(t * pool.length))];
    /** @type {NoteEvent[]} */
    const out = [{ inst, layer: 'fx', beat, dur: 0.5, vel: 0.3 + t * 0.6, midi }];
    if (t > 0.65) out.push({ inst: 'crash', layer: 'fx', beat, dur: 1, vel: 0.15 + (t - 0.65) * 0.6 });
    return out;
  }

  /** Movement-following note: vertical position picks a scale degree of the current chord. */
  function follow(beat, { y = 0.5 } = {}) {
    const ch = chordAt(prog, beat);
    const scale = notesInRange(scalePcs(ch), 55, 76);
    const i = Math.round((1 - Math.max(0, Math.min(1, y))) * (scale.length - 1));
    const inst = ['conga', 'djembe', 'toms'].includes(tune.percussion) ? 'congaOpen' : 'tablaNa';
    return [{ inst, layer: 'follow', beat, dur: 0.4, vel: 0.4, midi: scale[i] }];
  }

  /** Small UI gestures. */
  function gesture(name, beat) {
    const ch = chordAt(prog, beat);
    const tones = chordPcs(ch);
    switch (name) {
      case 'grab': return [{ inst: 'keys', layer: 'fx', beat, dur: 0.4, vel: 0.35, midi: nearestWithPc(tones[1], 72) }, { inst: 'brushTap', layer: 'fx', beat, dur: 0.2, vel: 0.3 }];
      case 'drop': return [{ inst: 'bass', layer: 'fx', beat, dur: 0.5, vel: 0.6, midi: nearestWithPc(ch.root, 36) }, { inst: 'kick', layer: 'fx', beat, dur: 0.2, vel: 0.35 }];
      case 'rotate': return [{ inst: 'shaker', layer: 'fx', beat, dur: 0.2, vel: 0.35 }];
      case 'release': return [0, 1 / 3, 2 / 3].map((p, k) => ({ inst: 'snare', layer: 'fx', beat: beat - 1 + p, dur: 0.2, vel: 0.35 + k * 0.15 })).concat([{ inst: 'kick', layer: 'fx', beat, dur: 0.3, vel: 0.7 }, { inst: 'crash', layer: 'fx', beat, dur: 1, vel: 0.35 }]);
      case 'fail': {
        const top = nearestWithPc(tones[2], 58);
        return [{ inst: 'trombone', layer: 'fx', beat, dur: 0.9, vel: 0.6, midi: top, art: 'normal' }, { inst: 'trombone', layer: 'fx', beat: beat + 1, dur: 1.6, vel: 0.55, midi: top - 3, art: 'fall' }];
      }
      case 'reset':
      case 'undo': {
        const arp = notesInRange(tones, 60, 79).slice(-4).reverse();
        return arp.map((midi, k) => ({ inst: 'keys', layer: 'fx', beat: beat + k * 0.25, dur: 0.3, vel: 0.32 - k * 0.04, midi })).concat([{ inst: 'brushSwish', layer: 'fx', beat, dur: 0.5, vel: 0.4 }]);
      }
      default: return [];
    }
  }

  /** Shout-chorus button ending over V7 → I, 8 beats long starting at `beat`. */
  function successEnding(beat) {
    const v7 = makeChord(cv.root, tune.mode === 'minor' ? '7b9' : '7', flats);
    const one = ci;
    const sv = sectionVoicing(v7, null, ranges.section);
    const s1 = sectionVoicing(one, sv, ranges.section);
    /** @type {NoteEvent[]} */
    const out = [];
    const tutti = (b, dur, voicing, vel, art = 'stab') => voicing.forEach((midi, i) => out.push({ inst: SECTION_ORDER[i], layer: 'fx', beat: b, dur, vel, midi, art }));
    tutti(beat, 0.6, sv, 0.9);
    tutti(beat + 1.5, 0.45, sv, 0.85);
    tutti(beat + 2.5, 1.2, sv, 0.8);
    // trumpet rip up the dominant scale into the tonic top note
    const scale = notesInRange(scalePcs(v7), s1[3] - 9, s1[3] - 1);
    scale.slice(-5).forEach((midi, k) => out.push({ inst: 'trumpet', layer: 'fx', beat: beat + 3 + k * 0.2, dur: 0.2, vel: 0.6 + k * 0.06, midi }));
    tutti(beat + 4, 3, s1, 0.85, 'vibrato');
    tutti(beat + 7.5, 0.3, s1, 0.95);
    const bassV = foldTo(nearestWithPc(v7.root, 38), ranges.bass);
    const bassI = foldTo(nearestWithPc(one.root, 36), ranges.bass);
    out.push({ inst: 'bass', layer: 'fx', beat, dur: 0.6, vel: 0.9, midi: bassV });
    out.push({ inst: 'bass', layer: 'fx', beat: beat + 1.5, dur: 0.45, vel: 0.85, midi: bassV });
    out.push({ inst: 'bass', layer: 'fx', beat: beat + 2.5, dur: 1, vel: 0.85, midi: bassV });
    out.push({ inst: 'bass', layer: 'fx', beat: beat + 3.5, dur: 0.5, vel: 0.75, midi: bassI + 1 });
    out.push({ inst: 'bass', layer: 'fx', beat: beat + 4, dur: 3, vel: 0.95, midi: bassI });
    out.push({ inst: 'bass', layer: 'fx', beat: beat + 7.5, dur: 0.3, vel: 0.95, midi: bassI });
    for (const p of [0, 1.5, 2.5, 4, 7.5]) out.push({ inst: 'kick', layer: 'fx', beat: beat + p, dur: 0.3, vel: 0.8 });
    out.push({ inst: 'crash', layer: 'fx', beat, dur: 2, vel: 0.6 }, { inst: 'crash', layer: 'fx', beat: beat + 4, dur: 3, vel: 0.65 }, { inst: 'crash', layer: 'fx', beat: beat + 7.5, dur: 1, vel: 0.7 });
    for (let k = 0; k < 12; k++) out.push({ inst: 'snare', layer: 'fx', beat: beat + 5 + k * 0.2, dur: 0.15, vel: 0.15 + k * 0.045 });
    for (const p of [0, 1.5, 2.5, 7.5]) out.push({ inst: 'snare', layer: 'fx', beat: beat + p, dur: 0.2, vel: 0.75 });
    return out;
  }

  /** Drum fill from `beat` to `endBeat` (tom cascade + snare crescendo). */
  function transitionFill(beat, endBeat) {
    /** @type {NoteEvent[]} */
    const out = [];
    const toms = ['tomHigh', 'tomHigh', 'tomMid', 'tomMid', 'tomLow', 'tomLow'];
    const len = endBeat - beat;
    const n = Math.max(3, Math.round(len * 3));
    for (let k = 0; k < n; k++) {
      const pos = beat + (k * len) / n;
      const prog01 = k / n;
      out.push({ inst: prog01 < 0.4 ? 'snare' : toms[Math.min(5, Math.floor((prog01 - 0.4) / 0.6 * 6))], layer: 'fx', beat: pos, dur: 0.25, vel: 0.35 + prog01 * 0.5 });
    }
    out.push({ inst: 'kick', layer: 'fx', beat: endBeat - 0.5, dur: 0.2, vel: 0.7 });
    return out;
  }

  return { bar, beatSlice, passage, collision, follow, gesture, successEnding, transitionFill, keysVoicings, sectionVoicings };
}

function foldTo(n, [lo, hi]) {
  let x = n;
  while (x < lo) x += 12;
  while (x > hi) x -= 12;
  return x;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

