import { describe, it, expect, vi, afterEach } from 'vitest';
import music from '../src/data/music.json';
import { swingPosition, nextBoundary, quantiseLight, createClock } from '../src/audio/timing.js';
import { createStateMachine } from '../src/audio/stateMachine.js';
import { createRateLimiter } from '../src/audio/rateLimit.js';
import { createFeel, pitchFromToken } from '../src/audio/feel.js';
import { generateBar, reaction, stepIntensity, hueOf, LAYER_IDS } from '../src/audio/arranger.js';
import { createEngine } from '../src/audio/engine.js';
import { createAudioDirector, normaliseLevelContext, AUDIO_EVENTS } from '../src/audio/index.js';
import { renderPercussion, PERCUSSION_IDS } from '../src/audio/synth/percussion.js';
import { renderNote, PITCHED_IDS, RANGE } from '../src/audio/synth/pitched.js';

const SEEDS = ['a1', 'b2', 'c3', 'deadbeef', '0123456789abcdef', 'level-7', 'xyz'];
const FAMILIES = [...Object.keys(music.feel.styleFamilies).filter((k) => !k.startsWith('_')), undefined];
const FORBIDDEN = /horn|trumpet|trombone|sax|oboe|flute|clarinet|brass|woodwind|bassoon|tuba|baritone|clap|snap|whistle/i;
const ALLOWED = new Set([...PERCUSSION_IDS, ...PITCHED_IDS]);

/** Every voice id any pattern or reaction can reach, for every percussion colour / keys / mallet choice. */
function reachableVoices() {
  const ids = new Set();
  const add = (inst) => {
    if (!inst.startsWith('$')) { ids.add(inst); return; }
    if (inst === '$keys') music.feel.keysVoices.forEach((v) => ids.add(v));
    else if (inst === '$mallet') music.feel.malletVoices.forEach((v) => ids.add(v));
    else for (const c of Object.values(music.feel.percColours)) ids.add(c[inst.slice(1)]);
  };
  for (const frags of Object.values(music.patterns)) for (const f of frags) for (const h of f.hits) add(h[1]);
  for (const [k, r] of Object.entries(music.reactions)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    for (const h of r.hits ?? []) add(h[1]);
    for (const b of r.hueBands ?? []) for (const h of b.hits) add(h[1]);
    for (const h of r.hardExtra ?? []) add(h[1]);
    void k;
  }
  return ids;
}

describe('instrument pool (Rev04)', () => {
  it('declares only light kit, hand percussion, double bass, mallets and keys; nothing brass, woodwind, clap or snap', () => {
    const declared = Object.keys(music.voices).filter((k) => !k.startsWith('_'));
    for (const id of declared) {
      expect(id).not.toMatch(FORBIDDEN);
      expect(ALLOWED.has(id)).toBe(true);
    }
    for (const id of [...PERCUSSION_IDS, ...PITCHED_IDS]) expect(id).not.toMatch(FORBIDDEN);
  });

  it('every voice reachable from patterns and reactions is declared and allowed', () => {
    for (const id of reachableVoices()) {
      expect(music.voices[id], id).toBeDefined();
      expect(ALLOWED.has(id), id).toBe(true);
      expect(id).not.toMatch(FORBIDDEN);
    }
  });

  it('every event produced across seeds, styles and intensities uses a declared voice', () => {
    for (const seed of SEEDS) for (const styleFamily of FAMILIES) {
      const feel = createFeel({ seed, styleFamily }, music);
      for (const I of [0.05, 0.3, 0.6, 0.95]) for (let bar = 0; bar < 6; bar++) for (const e of generateBar(feel, bar, I, music)) expect(ALLOWED.has(e.inst)).toBe(true);
      for (const name of Object.keys(music.reactions)) {
        if (typeof music.reactions[name] !== 'object') continue;
        for (const e of reaction(name, { speed: 1300, colourHex: '#3366cc', y: 0.3, angle: 90 }, feel, music, 1)) expect(ALLOWED.has(e.inst)).toBe(true);
      }
    }
  });
});

describe('feel and arranger determinism', () => {
  it('feel is deterministic per seed, in range, and varies across seeds', () => {
    const seen = new Set();
    for (const seed of SEEDS) {
      const a = createFeel({ seed, styleFamily: 'swiss' }, music);
      expect(createFeel({ seed, styleFamily: 'swiss' }, music)).toEqual(a);
      expect(a.bpm).toBeGreaterThanOrEqual(music.feel.bpm[0] - 1);
      expect(a.bpm).toBeLessThanOrEqual(music.feel.bpm[1] + 1);
      expect(a.swing).toBeGreaterThanOrEqual(music.feel.swing[0]);
      expect(a.swing).toBeLessThanOrEqual(music.feel.swing[1]);
      seen.add(`${a.bpm}|${a.root}|${a.setName}|${a.percColour}`);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('generateBar and reaction are deterministic given seed, bar and intensity', () => {
    const feel = createFeel({ seed: 'det', styleFamily: 'riso' }, music);
    for (let bar = 0; bar < 8; bar++) expect(generateBar(feel, bar, 0.5, music)).toEqual(generateBar(feel, bar, 0.5, music));
    const p = { speed: 700, colourHex: '#ff8800' };
    expect(reaction('collision', p, feel, music, 3)).toEqual(reaction('collision', p, feel, music, 3));
    const other = createFeel({ seed: 'other', styleFamily: 'riso' }, music);
    const sig = (f) => JSON.stringify([0, 1, 2, 3, 4, 5].map((b) => generateBar(f, b, 0.6, music)));
    expect(sig(feel)).not.toBe(sig(other));
  });

  it('is built from varied fragments, not a fixed loop, and keeps pitched material sparse', () => {
    const feel = createFeel({ seed: 'loop-test', styleFamily: 'swiss' }, music);
    const sigs = new Set();
    for (let bar = 0; bar < 32; bar++) {
      const ev = generateBar(feel, bar, 0.55, music);
      sigs.add(ev.map((e) => `${e.inst}@${e.beat.toFixed(2)}`).join(','));
      const melodic = ev.filter((e) => e.layer === 'keys' || e.layer === 'mallet');
      expect(melodic.length).toBeLessThanOrEqual(4);
    }
    expect(sigs.size).toBeGreaterThanOrEqual(12);
  });

  it('density follows intensity, layers enter in order, velocities and times stay in range', () => {
    const feel = createFeel({ seed: 'dens', styleFamily: 'swiss' }, music);
    const count = (I) => { let n = 0; for (let b = 0; b < 24; b++) n += generateBar(feel, b, I, music).length; return n; };
    expect(count(0.8)).toBeGreaterThan(count(0.1));
    const layersAt = (I) => new Set(generateBar(feel, 0, I, music).map((e) => e.layer));
    for (let b = 0; b < 24; b++) for (const e of generateBar(feel, b, 0.02, music)) expect(['kit', 'bass']).toContain(e.layer);
    for (const I of [0.1, 0.5, 1]) for (let b = 0; b < 10; b++) for (const e of generateBar(feel, b, I, music)) {
      expect(e.vel).toBeGreaterThan(0);
      expect(e.vel).toBeLessThanOrEqual(1);
      expect(e.beat).toBeGreaterThanOrEqual(0);
      expect(e.beat).toBeLessThan(4);
      expect(LAYER_IDS).toContain(e.layer);
      if (e.midi !== undefined) { expect(e.midi).toBeGreaterThanOrEqual(24); expect(e.midi).toBeLessThanOrEqual(96); }
    }
    expect(layersAt(0.9).size).toBeGreaterThanOrEqual(layersAt(0.1).size);
  });

  it('pitch tokens resolve to notes in the pitch set', () => {
    const feel = createFeel({ seed: 'pitch', styleFamily: 'swiss' }, music);
    const pcs = new Set(feel.intervals.map((iv) => (feel.root + iv) % 12));
    const rng = { next: () => 0.37 };
    for (const t of ['r', '5', 'lo', 'x', 'hi', 'i0', 'i3', 'i7']) {
      const m = pitchFromToken(t, feel, rng);
      expect(Number.isInteger(m)).toBe(true);
      if (t !== '5') expect(pcs.has(m % 12)).toBe(true);
    }
    expect(pitchFromToken('r', feel, rng)).toBeGreaterThanOrEqual(28);
    expect(() => pitchFromToken('bogus', feel, rng)).toThrow();
    for (const y of [0, 0.5, 1]) expect(pcs.has(pitchFromToken('y', feel, rng, { y }) % 12)).toBe(true);
  });

  it('collision reaction scales with speed and picks a voice by colour', () => {
    const feel = createFeel({ seed: 'col', styleFamily: 'swiss' }, music);
    const soft = reaction('collision', { speed: 100, colourHex: '#ff0000' }, feel, music, 0);
    const hard = reaction('collision', { speed: 1400, colourHex: '#ff0000' }, feel, music, 0);
    expect(hard[0].vel).toBeGreaterThan(soft[0].vel);
    expect(hard.length).toBeGreaterThan(soft.length);
    const insts = new Set(['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'].map((c) => reaction('collision', { speed: 500, colourHex: c }, feel, music, 0)[0].inst));
    expect(insts.size).toBeGreaterThanOrEqual(3);
    expect(hueOf('#00ff00')).toBeCloseTo(120);
    expect(hueOf('nope')).toBeNull();
  });
});

describe('intensity ramps', () => {
  it('stepIntensity approaches the target smoothly without overshoot or large jumps', () => {
    for (const [from, to] of [[0.1, 0.9], [0.9, 0.1], [0.2, 0.62]]) {
      let v = from, prev = from;
      const tau = music.states.running.fadeBeats;
      for (let i = 0; i < 40; i++) {
        v = stepIntensity(v, to, 1, tau);
        expect(Math.abs(v - prev)).toBeLessThanOrEqual(Math.abs(to - from) * (1 - Math.exp(-1 / tau)) + 1e-9);
        expect(from < to ? v <= to + 1e-9 : v >= to - 1e-9).toBe(true);
        prev = v;
      }
      expect(Math.abs(v - to)).toBeLessThan(0.01);
    }
  });

  it('every state has a smoothing time of at least two beats and layer targets within 0..1', () => {
    for (const [name, st] of Object.entries(music.states)) {
      if (name.startsWith('_') || st.overlay) continue;
      expect(st.fadeBeats).toBeGreaterThanOrEqual(2);
      expect(st.intensity).toBeGreaterThanOrEqual(0);
      expect(st.intensity).toBeLessThanOrEqual(1);
      for (const l of LAYER_IDS) { expect(st.layers[l]).toBeGreaterThanOrEqual(0); expect(st.layers[l]).toBeLessThanOrEqual(1); }
    }
    expect(music.states.running.intensity).toBeGreaterThan(music.states.inspect.intensity);
    expect(music.states.archive.intensity).toBeLessThan(music.states.inspect.intensity);
  });
});

describe('timing, state machine and rate limiter', () => {
  it('swing keeps beats and moves the off-beat', () => {
    expect(swingPosition(2, 0.62)).toBe(2);
    expect(swingPosition(2.5, 0.62)).toBeCloseTo(2.62);
    expect(swingPosition(2.5, 0.5)).toBe(2.5);
  });
  it('boundaries and light quantisation', () => {
    expect(nextBoundary(1.01, 1)).toBe(2);
    expect(nextBoundary(1, 1)).toBe(1);
    expect(quantiseLight(1.2, 0.25, 0.1)).toBeCloseTo(1.25);
    expect(quantiseLight(1.3, 0.25, 0.1)).toBeCloseTo(1.3);
  });
  it('clock keeps beats continuous through a tempo change', () => {
    const c = createClock(60, 0, 0);
    const t = c.timeAt(4);
    c.setTempo(120, 4);
    expect(c.timeAt(4)).toBeCloseTo(t);
    expect(c.timeAt(6)).toBeCloseTo(t + 1);
  });
  it('state machine honours allowed transitions and overlays', () => {
    const sm = createStateMachine(music);
    expect(sm.request('running', 0).ok).toBe(true);
    expect(sm.request('success', 0).ok).toBe(true);
    expect(sm.request('manipulate', 0).ok).toBe(false);
    expect(sm.request('collision', 0).overlay).toBe(true);
    expect(sm.state).toBe('inspect');
    expect(sm.tick(100)).toBe('success');
  });
  it('rate limiter enforces spacing and a per-beat cap', () => {
    const rl = createRateLimiter({ minIntervalMs: 100, maxPerBeat: 2 });
    expect(rl.allow(0, 0)).toBe(true);
    expect(rl.allow(50, 0)).toBe(false);
    expect(rl.allow(150, 0)).toBe(true);
    expect(rl.allow(300, 0)).toBe(false);
    expect(rl.allow(450, 1)).toBe(true);
  });
});

describe('synthesis', () => {
  const sr = 22050;
  const sane = (buf, name) => {
    let peak = 0, finite = true;
    for (let i = 0; i < buf.length; i++) { if (!Number.isFinite(buf[i])) finite = false; peak = Math.max(peak, Math.abs(buf[i])); }
    expect(finite, name).toBe(true);
    expect(peak, name).toBeGreaterThan(0.2);
    expect(peak, name).toBeLessThanOrEqual(0.9);
    expect(Math.abs(buf[buf.length - 1]), name).toBeLessThan(1e-3);
    expect(Math.abs(buf[0]), name).toBeLessThan(0.05);
  };
  it('percussion renders finite, soft-edged, headroom-safe buffers for every id', () => {
    const P = renderPercussion(sr);
    expect(Object.keys(P).sort()).toEqual([...PERCUSSION_IDS].sort());
    for (const [id, chans] of Object.entries(P)) chans.forEach((c) => sane(c, id));
  });
  it('pitched instruments render finite, soft-edged, deterministic notes across their range', () => {
    for (const inst of PITCHED_IDS) {
      const [lo, hi] = RANGE[inst];
      for (const m of [lo, Math.round((lo + hi) / 2), hi]) {
        const a = renderNote(inst, m, sr);
        sane(a, `${inst}${m}`);
        const again = renderNote(inst, m, sr);
        expect(again.every((v, i) => v === a[i]), `${inst}${m} deterministic`).toBe(true);
      }
    }
  });
  it('the bass model sounds at the requested pitch', () => {
    const sr2 = 44100, midi = 36, f = 440 * Math.pow(2, (midi - 69) / 12);
    const b = renderNote('bass', midi, sr2);
    let best = 0, lag0 = 0;
    for (let lag = Math.floor(sr2 / (f * 1.5)); lag < sr2 / (f * 0.7); lag++) {
      let c = 0;
      for (let k = 0; k < 6000; k++) c += b[8000 + k] * b[8000 + k + lag];
      if (c > best) { best = c; lag0 = lag; }
    }
    expect(Math.abs(1200 * Math.log2(sr2 / lag0 / f))).toBeLessThan(25);
  });
  it('rejects an unknown instrument', () => {
    expect(() => renderNote('trumpet', 60, sr)).toThrow();
  });
});

/** Minimal Web Audio double that records gains, source starts and ramps. */
function fakeContext() {
  const log = { gains: [], starts: [], ramps: [], setValues: [] };
  const param = (v, tag) => {
    const p = {
      _v: v,
      get value() { return p._v; },
      set value(x) { p._v = x; if (tag) log.setValues.push({ tag, x }); },
      setTargetAtTime(x, t, tau) { p._v = x; if (tag) log.ramps.push({ tag, x, t, tau }); },
      cancelScheduledValues() {}, setValueAtTime() {},
    };
    return p;
  };
  const node = (extra = {}) => ({ connect() {}, disconnect() {}, ...extra });
  const ctx = {
    sampleRate: 22050, currentTime: 0, state: 'running', destination: node(),
    createGain() { const n = node({ gain: param(1, 'gain') }); log.gains.push(n); return n; },
    createBiquadFilter: () => node({ frequency: param(0), Q: param(0), type: '' }),
    createDynamicsCompressor: () => node({ threshold: param(0), knee: param(0), ratio: param(0), attack: param(0), release: param(0) }),
    createWaveShaper: () => node({ curve: null, oversample: 'none' }),
    createConvolver: () => node({ buffer: null }),
    createStereoPanner: () => node({ pan: param(0) }),
    createAnalyser: () => node({ fftSize: 0, getFloatTimeDomainData() {} }),
    createBuffer: (ch, len, sr) => ({ numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, copyToChannel() {} }),
    createBufferSource() {
      const s = node({ buffer: null, playbackRate: param(1), start(t) { log.starts.push({ t, buffer: s.buffer, rate: s.playbackRate.value }); }, onended: null });
      return s;
    },
  };
  return { ctx, log };
}

describe('engine with a fake Web Audio context', () => {
  afterEach(() => vi.useRealTimers());

  function run(seconds, ctx, eachTick) {
    for (let i = 0; i < seconds / 0.025; i++) { ctx.currentTime += 0.025; vi.advanceTimersByTime(25); eachTick?.(i); }
  }

  it('plays music, never schedules a gain above unity, and ends at a low output level', () => {
    vi.useFakeTimers();
    const { ctx, log } = fakeContext();
    const eng = createEngine(ctx, music);
    eng.setLevelContext({ seed: 'unity', styleFamily: 'swiss' });
    eng.start();
    eng.setOutputGain(music.mix.defaultVolume * music.mix.master, 0.5);
    run(20, ctx);
    eng.event('select'); eng.setState('running'); run(10, ctx);
    eng.event('collision', { speed: 900, colourHex: '#2255aa' }); eng.event('passage', { ids: ['a'] }); run(6, ctx);
    eng.event('success'); run(8, ctx);
    expect(log.starts.length).toBeGreaterThan(20);
    for (const g of log.gains) expect(g.gain.value).toBeLessThanOrEqual(1);
    for (const r of log.ramps) expect(r.x).toBeLessThanOrEqual(1);
    for (const s of log.setValues) expect(s.x).toBeLessThanOrEqual(1);
    expect(music.mix.defaultVolume * music.mix.master).toBeLessThanOrEqual(0.35);
    eng.dispose();
  });

  it('state changes and intensity move by ramps, never by a jump', () => {
    vi.useFakeTimers();
    const { ctx, log } = fakeContext();
    const eng = createEngine(ctx, music);
    eng.setLevelContext({ seed: 'ramp' });
    eng.start();
    run(10, ctx);
    log.ramps.length = 0;
    const series = [];
    eng.setState('running');
    run(30, ctx, () => series.push(eng.intensity));
    expect(eng.state).toBe('running');
    expect(log.ramps.some((r) => r.tau > 0.05)).toBe(true);
    for (let i = 1; i < series.length; i++) expect(Math.abs(series[i] - series[i - 1])).toBeLessThan(0.12);
    expect(series[series.length - 1]).toBeGreaterThan(series[0] + 0.2);
    eng.dispose();
  });

  it('collision bursts are rate limited', () => {
    vi.useFakeTimers();
    const { ctx, log } = fakeContext();
    const eng = createEngine(ctx, music);
    eng.setLevelContext({ seed: 'burst' });
    eng.start();
    run(3, ctx);
    const before = log.starts.length;
    for (let i = 0; i < 200; i++) eng.event('collision', { speed: 800, colourHex: '#cc3322' });
    const added = log.starts.length - before;
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThanOrEqual(6);
    eng.dispose();
  });

  it('is deterministic: the same seed and event sequence schedule the same hits', () => {
    const once = () => {
      vi.useFakeTimers();
      const { ctx, log } = fakeContext();
      const eng = createEngine(ctx, music);
      eng.setLevelContext({ seed: 'repeat', styleFamily: 'bauhaus' });
      eng.start();
      run(12, ctx);
      eng.event('start'); run(8, ctx);
      eng.dispose();
      vi.useRealTimers();
      return log.starts.map((s) => `${s.t.toFixed(3)}|${s.rate.toFixed(4)}|${s.buffer.length}`);
    };
    expect(once()).toEqual(once());
  });

  it('answers every Rev04 event, plus the older aliases, without throwing', () => {
    vi.useFakeTimers();
    const { ctx } = fakeContext();
    const eng = createEngine(ctx, music);
    eng.setLevelContext({ seed: 'events' });
    eng.start();
    for (const name of ['select', 'move', 'rotate', 'drop', 'start', 'reset', 'collision', 'passage', 'success', 'fail', 'undo', 'transition', 'archive', 'archiveClose', 'grab', 'drag', 'release', 'archiveOpen', 'unknown']) {
      expect(() => eng.event(name, { speed: 500, y: 0.4, angle: 45, colourHex: '#00aa88' })).not.toThrow();
      run(2.5, ctx);
    }
    eng.dispose();
  });
});

describe('director API', () => {
  it('exposes the Rev04 events and the older aliases', () => {
    for (const e of ['select', 'move', 'rotate', 'start', 'reset', 'collision', 'passage', 'success', 'transition', 'archive', 'grab', 'drag', 'release', 'archiveOpen']) expect(AUDIO_EVENTS).toContain(e);
  });
  it('is a safe no-op without Web Audio and starts silent until unlock', async () => {
    const d = createAudioDirector();
    expect(d.available).toBe(false);
    expect(() => { d.setLevelContext({ seed: 's' }); d.setState('running'); d.event('select'); d.event('nonsense'); d.setVolume(0.2); d.setMuted(true); d.suspend(); d.resume(); d.dispose(); }).not.toThrow();
    await expect(d.unlock()).resolves.toBeUndefined();
    expect(d.debug()).toBeNull();
  });
  it('normalises the runtime and plain level-context shapes', () => {
    expect(normaliseLevelContext({ seed: 'x', styleFamily: 'riso' })).toEqual({ seed: 'x', styleFamily: 'riso', tempoHint: undefined });
    expect(normaliseLevelContext({ level: 3, style: { familyId: 'swiss' } }).styleFamily).toBe('swiss');
    expect(normaliseLevelContext(null)).toBeNull();
  });
  it('all static gains in the mix data are at or below unity', () => {
    const { instruments, master, defaultVolume, musicBus, sfxBus, duck } = music.mix;
    for (const v of [...Object.values(instruments), master, defaultVolume, musicBus, sfxBus, duck.amount]) expect(v).toBeLessThanOrEqual(1);
    for (const id of Object.keys(music.voices).filter((k) => !k.startsWith('_'))) expect(instruments[id], id).toBeDefined();
  });
});
