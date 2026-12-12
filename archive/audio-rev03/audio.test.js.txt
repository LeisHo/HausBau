import { describe, it, expect } from 'vitest';
import music from '../src/data/music.json';
import { createRng } from '../src/core/rng.js';
import { CHORD_SYMBOL_RE, parseChord, chordPcs, mod12, isDominant, voiceChord, makeChord } from '../src/audio/theory.js';
import { generateProgression, chordAt } from '../src/audio/progression.js';
import { generateBassLine } from '../src/audio/bass.js';
import { swingPosition, swingRatioForTempo, nextBoundary, quantiseLight, createClock } from '../src/audio/timing.js';
import { createStateMachine } from '../src/audio/stateMachine.js';
import { createRateLimiter } from '../src/audio/rateLimit.js';
import { createTune } from '../src/audio/tune.js';
import { createArranger, hueOf } from '../src/audio/arranger.js';
import { generateMotif, renderMotif, TRANSFORMS } from '../src/audio/melody.js';
import { createAudioDirector, normaliseLevelContext } from '../src/audio/index.js';
import { renderDrumBuffers, SAMPLE_NAMES } from '../src/audio/synth/drumSamples.js';

const SEEDS = ['a1', 'b2', 'c3', 'deadbeef', '0123456789abcdef', 'ff00ff', 'level-7', 'xyz'];
const prog = (seed, mode = 'major', tonic = 5) => generateProgression(createRng(seed), { tonic, mode, progressions: music.progressions });

describe('progression generator', () => {
  it('produces valid chord symbols that parse back to the same chord', () => {
    for (const s of SEEDS) for (const mode of ['major', 'minor']) {
      const p = prog(s, mode);
      for (const c of p.chords) {
        expect(c.symbol).toMatch(CHORD_SYMBOL_RE);
        const back = parseChord(c.symbol);
        expect(back.root).toBe(c.root);
        expect(back.quality).toBe(c.quality);
      }
    }
  });

  it('is 16 bars, starts on the tonic and ends on a dominant that resolves to it', () => {
    for (const s of SEEDS) for (const mode of ['major', 'minor']) for (const tonic of [0, 3, 5, 10]) {
      const p = prog(s, mode, tonic);
      expect(p.bars).toBe(16);
      expect(p.lengthBeats).toBe(64);
      expect(p.chords.reduce((sum, c) => sum + c.beats, 0)).toBe(64);
      expect(p.chords[0].root).toBe(tonic);
      const last = p.chords[p.chords.length - 1];
      expect(isDominant(last)).toBe(true);
      expect([7, 1]).toContain(mod12(last.root - tonic));
    }
  });

  it('contains at least one ii–V–I (or tritone-substituted) cadence', () => {
    for (const s of SEEDS) {
      const p = prog(s);
      const cs = p.chords;
      let found = false;
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i], b = cs[(i + 1) % cs.length], c = cs[(i + 2) % cs.length];
        const ii = /^m7/.test(a.quality) && [5, 11].includes(mod12(b.root - a.root)); // ii up a 4th to V, or to the tritone sub
        const v = isDominant(b) && [7, 1].includes(mod12(b.root - c.root));
        if (ii && v) found = true;
      }
      expect(found).toBe(true);
    }
  });

  it('is deterministic per seed and varies across seeds', () => {
    const a = prog('same').chords.map((c) => c.symbol).join(' ');
    const b = prog('same').chords.map((c) => c.symbol).join(' ');
    expect(a).toBe(b);
    const all = new Set(SEEDS.map((s) => prog(s).chords.map((c) => c.symbol).join(' ')));
    expect(all.size).toBeGreaterThan(3);
  });
});

describe('walking bass', () => {
  it('puts chord tones on strong beats and approaches each chord stepwise', () => {
    for (const s of SEEDS) for (const mode of ['major', 'minor']) {
      const p = prog(s, mode);
      const line = generateBassLine(createRng('bass-' + s), p, { style: 'walk', range: [28, 52] });
      expect(line.length).toBe(64);
      for (const n of line) {
        expect(n.midi).toBeGreaterThanOrEqual(28);
        expect(n.midi).toBeLessThanOrEqual(52);
        if (n.beat % 2 === 0) expect(chordPcs(chordAt(p, n.beat))).toContain(mod12(n.midi));
      }
      // last note before every chord change is within a whole step of the next note
      for (let i = 0; i + 1 < line.length; i++) {
        const nextChordStarts = p.chords.some((c) => c.start === line[i + 1].beat);
        if (nextChordStarts) expect(Math.abs(line[i + 1].midi - line[i].midi)).toBeLessThanOrEqual(2);
      }
      // mostly stepwise / small leaps overall
      const leaps = line.slice(1).map((n, i) => Math.abs(n.midi - line[i].midi));
      expect(leaps.filter((d) => d <= 5).length / leaps.length).toBeGreaterThan(0.7);
    }
  });

  it('two-feel and tumbao lines keep chord tones on strong beats', () => {
    for (const style of ['two', 'tumbao']) for (const s of SEEDS) {
      const p = prog(s);
      const line = generateBassLine(createRng(s), p, { style });
      for (const n of line) if (Number.isInteger(n.beat) && n.beat % 2 === 0) expect(chordPcs(chordAt(p, n.beat))).toContain(mod12(n.midi));
    }
  });

  it('is deterministic', () => {
    const p = prog('det');
    const a = generateBassLine(createRng('x'), p).map((n) => n.midi);
    const b = generateBassLine(createRng('x'), p).map((n) => n.midi);
    expect(a).toEqual(b);
  });
});

describe('swing timing', () => {
  it('keeps downbeats fixed and moves off-beat eighths to the ratio', () => {
    expect(swingPosition(0, 0.66)).toBe(0);
    expect(swingPosition(3, 0.66)).toBe(3);
    expect(swingPosition(2.5, 0.66)).toBeCloseTo(2.66, 10);
    expect(swingPosition(1.5, 0.5)).toBeCloseTo(1.5, 10);
  });
  it('is monotonic within a beat', () => {
    let prev = -1;
    for (let f = 0; f <= 1.0001; f += 0.05) {
      const v = swingPosition(f, 0.64);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });
  it('straightens at faster tempos', () => {
    expect(swingRatioForTempo(110)).toBeGreaterThan(swingRatioForTempo(150));
    expect(swingRatioForTempo(150)).toBeGreaterThan(swingRatioForTempo(190));
    expect(swingRatioForTempo(190)).toBeGreaterThan(0.5);
  });
  it('clock keeps beats continuous across tempo changes', () => {
    const c = createClock(120, 10, 0);
    expect(c.timeAt(4)).toBeCloseTo(12, 10);
    c.setTempo(180, 4);
    expect(c.timeAt(4)).toBeCloseTo(12, 10);
    expect(c.timeAt(7)).toBeCloseTo(13, 10);
    expect(c.beatAt(13)).toBeCloseTo(7, 10);
  });
});

describe('quantisation', () => {
  it('schedules to the next grid boundary', () => {
    expect(nextBoundary(3.2, 1)).toBe(4);
    expect(nextBoundary(4, 1)).toBe(4);
    expect(nextBoundary(4, 4, 0.05)).toBe(8);
    expect(nextBoundary(5.1, 4)).toBe(8);
    expect(nextBoundary(2.3, 0.5)).toBe(2.5);
  });
  it('light quantisation only waits a little', () => {
    expect(quantiseLight(2.2, 0.25, 0.1)).toBe(2.25);
    expect(quantiseLight(2.01, 0.25, 0.1)).toBe(2.01);
  });
});

describe('state machine', () => {
  it('follows the transition table and quantises per state', () => {
    const sm = createStateMachine(music);
    expect(sm.state).toBe('inspect');
    expect(sm.request('success', 1.2).ok).toBe(false); // must run first
    const r = sm.request('running', 1.2);
    expect(r.ok).toBe(true);
    expect(r.at).toBe(2); // running quantises to the beat
    expect(sm.tick(1.9)).toBe(null);
    expect(sm.tick(2)).toBe('running');
    const s = sm.request('success', 5.5);
    expect(s.at).toBe(6);
    sm.tick(6);
    const t = sm.request('transition', 6.4);
    expect(t.ok).toBe(true);
    sm.tick(t.at);
    const i = sm.request('inspect', 9.3);
    expect(i.at).toBe(12); // inspect waits for the bar line
    sm.tick(12);
    expect(sm.state).toBe('inspect');
  });
  it('treats passage and collision as overlays that never change the base state', () => {
    const sm = createStateMachine(music);
    sm.request('running', 0); sm.tick(1);
    const p = sm.request('passage', 3.1);
    expect(p.overlay).toBe(true);
    expect(p.at).toBe(3.5);
    expect(sm.state).toBe('running');
    expect(sm.request('nonsense', 1).ok).toBe(false);
  });
});

describe('rate limiting', () => {
  it('enforces minimum spacing and a per-beat cap', () => {
    const rl = createRateLimiter({ minIntervalMs: 100, maxPerBeat: 2 });
    expect(rl.allow(0, 0.1)).toBe(true);
    expect(rl.allow(50, 0.2)).toBe(false);
    expect(rl.allow(120, 0.3)).toBe(true);
    expect(rl.allow(240, 0.6)).toBe(false); // third in the same beat
    expect(rl.allow(360, 1.1)).toBe(true);
  });
});

describe('tune and arranger', () => {
  it('derives tempo/feel from style family and seed deterministically', () => {
    const a = createTune({ seed: 's1', styleFamily: 'constructivist' }, music);
    const b = createTune({ seed: 's1', styleFamily: 'constructivist' }, music);
    expect(a.bpm).toBe(b.bpm);
    expect(a.feel).toBe('uptempo');
    expect(a.bpm).toBeGreaterThanOrEqual(168);
    const l = createTune({ seed: 's1', styleFamily: 'bass' }, music);
    expect(l.feel).toBe('latin');
    expect(l.swing).toBe(0.5);
    for (const s of SEEDS) {
      const t = createTune({ seed: s, styleFamily: 'unknown-style' }, music);
      expect(t.bpm).toBeGreaterThanOrEqual(110);
      expect(t.bpm).toBeLessThanOrEqual(190);
    }
    expect(createTune({ seed: 'x', styleFamily: 'swiss', tempoHint: 400 }, music).bpm).toBe(190);
  });

  it('arranges every state with in-range, finite events and denser full-band running', () => {
    for (const fam of Object.keys(music.styleFamilies)) {
      const tune = createTune({ seed: 'arr-' + fam, styleFamily: fam }, music);
      const arr = createArranger(tune, music);
      const counts = {};
      for (const st of ['inspect', 'manipulate', 'running', 'transition', 'archive']) {
        let n = 0;
        for (let bar = 0; bar < 16; bar++) {
          for (const e of arr.bar(bar, st)) {
            expect(Number.isFinite(e.beat)).toBe(true);
            expect(e.beat).toBeGreaterThanOrEqual(bar * 4 - 1e-9);
            expect(e.beat).toBeLessThan(bar * 4 + 4);
            expect(e.vel).toBeGreaterThan(0);
            expect(e.vel).toBeLessThanOrEqual(1.2);
            if (e.midi !== undefined) expect(Number.isInteger(e.midi)).toBe(true);
            n++;
          }
        }
        counts[st] = n;
      }
      expect(counts.running).toBeGreaterThan(counts.inspect);
      expect(arr.bar(3, 'running')).toEqual(arr.bar(3, 'running'));
    }
  });

  it('section and keys voicings use chord tones/tensions and voice-lead smoothly', () => {
    const tune = createTune({ seed: 'vl', styleFamily: 'swiss' }, music);
    const arr = createArranger(tune, music);
    const chords = tune.progression.chords;
    arr.keysVoicings.forEach((v, i) => {
      expect(v).toHaveLength(4);
      const prev = arr.keysVoicings[(i - 1 + chords.length) % chords.length];
      if (i > 0) expect(v.reduce((s, n, k) => s + Math.abs(n - prev[k]), 0)).toBeLessThanOrEqual(14);
    });
    const v = voiceChord(makeChord(7, '7'), null, [52, 74]);
    for (const n of v) expect([11, 2, 5, 9]).toContain(mod12(n)); // B D F A: 3 5 b7 9 of G7
  });

  it('one-shots are harmonically tied to the current chord', () => {
    const tune = createTune({ seed: 'os', styleFamily: 'bauhaus' }, music);
    const arr = createArranger(tune, music);
    const beat = 9;
    const stab = arr.passage(beat, 'r1');
    expect(stab.length).toBeGreaterThan(3);
    const coll = arr.collision(beat, { speed: 900, colourHex: '#d03020' });
    expect(chordPcs(chordAt(tune.progression, beat))).toContain(mod12(coll[0].midi));
    const soft = arr.collision(beat, { speed: 80, colourHex: '#d03020' })[0];
    expect(soft.vel).toBeLessThan(coll[0].vel);
    expect(arr.successEnding(16).length).toBeGreaterThan(10);
    expect(arr.transitionFill(17, 20).length).toBeGreaterThan(3);
    expect(hueOf('#00ff00')).toBeCloseTo(120, 5);
  });

  it('call-and-response phrases render in instrument range', () => {
    const rng = createRng('m');
    const p = prog('m');
    for (let k = 0; k < 20; k++) {
      const m = generateMotif(rng, music.melody);
      expect(m.rhythm.length).toBeGreaterThanOrEqual(3);
      for (const t of Object.values(TRANSFORMS)) {
        const notes = renderMotif(t(m), p, 0, { range: [58, 82], rng });
        for (const n of notes) { expect(n.midi).toBeGreaterThanOrEqual(58); expect(n.midi).toBeLessThanOrEqual(82); }
      }
    }
  });
});

describe('synthesised drum buffers (pure DSP)', () => {
  it('renders every sample finite, bounded and not silent', () => {
    const bufs = renderDrumBuffers(22050);
    for (const name of SAMPLE_NAMES) {
      const b = bufs[name];
      expect(b, name).toBeDefined();
      let peak = 0;
      for (const ch of b.channels) for (let i = 0; i < ch.length; i++) {
        if (!Number.isFinite(ch[i])) throw new Error(`${name} not finite`);
        peak = Math.max(peak, Math.abs(ch[i]));
      }
      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak, name).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('audio director without Web Audio', () => {
  it('is a safe no-op object when AudioContext is undefined', async () => {
    expect(globalThis.AudioContext).toBeUndefined();
    const d = createAudioDirector();
    await d.unlock();
    d.setLevelContext({ seed: 'abc', styleFamily: 'swiss' });
    d.setState('running');
    d.event('collision', { speed: 500, colourHex: '#ff0000' });
    d.event('passage', { regionId: 'r' });
    d.event('nonsense');
    d.setVolume(0.5);
    d.setMuted(true);
    expect(d.isMuted()).toBe(true);
    d.setMuted(false);
    expect(d.isMuted()).toBe(false);
    d.suspend(); d.resume(); d.dispose();
    expect(d.available).toBe(false);
  });

  it('accepts the runtime level-context shape', () => {
    expect(normaliseLevelContext({ seed: 'ab', styleFamily: 'swiss' })).toEqual({ seed: 'ab', styleFamily: 'swiss', tempoHint: undefined });
    const r = normaliseLevelContext({ level: 4, style: { familyId: 'bass' } });
    expect(r.styleFamily).toBe('bass');
    expect(r.seed).toBe('level-4-bass');
    expect(normaliseLevelContext(null)).toBe(null);
  });
});
