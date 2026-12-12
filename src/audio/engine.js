// @ts-check
// Web Audio engine: mixer graph, lookahead scheduler, state-driven arrangement and one-shot reactions.
// All instruments are rendered offline into buffers (synth/), so playback is just buffer sources with
// per-hit gain, pan and a few cents of detune.
import { createClock, swingPosition, nextBoundary, quantiseLight, secondsPerBeat, BEATS_PER_BAR } from './timing.js';
import { createStateMachine } from './stateMachine.js';
import { createRateLimiter } from './rateLimit.js';
import { createFeel, pitchFromToken } from './feel.js';
import { generateBar, reaction, stepIntensity, LAYER_IDS } from './arranger.js';
import { renderPercussion } from './synth/percussion.js';
import { renderNote, PITCHED_IDS } from './synth/pitched.js';
import { renderImpulseResponse } from './synth/dsp.js';
import { createRng } from '../core/rng.js';

const LOOKAHEAD = 0.16;
const TICK_MS = 25;
const NOTE_CACHE_MAX = 90;

/** Public event names -> internal reaction keys (old names kept so existing callers keep working). */
export const EVENT_ALIASES = { grab: 'select', drag: 'move', release: 'start', archiveOpen: 'archive' };

/**
 * @param {AudioContext} ctx
 * @param {any} music
 */
export function createEngine(ctx, music) {
  const mix = music.mix;
  const sr = ctx.sampleRate;

  // ---- mixer graph --------------------------------------------------
  const masterGain = ctx.createGain();
  masterGain.gain.value = 0;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12; limiter.knee.value = 8; limiter.ratio.value = 10; limiter.attack.value = 0.004; limiter.release.value = 0.25;
  const softClip = ctx.createWaveShaper();
  const curve = new Float32Array(2048);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1)) * 2 - 1);
  softClip.curve = curve;
  softClip.oversample = '2x';
  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass'; toneFilter.frequency.value = 2400; toneFilter.Q.value = 0.5;
  const dry = ctx.createGain();
  const reverb = ctx.createConvolver();
  const irCh = renderImpulseResponse(sr, createRng('haubau-room-rev04'), mix.reverbSeconds);
  const ir = ctx.createBuffer(2, irCh[0].length, sr);
  irCh.forEach((d, i) => ir.copyToChannel(d, i));
  reverb.buffer = ir;
  const revSend = ctx.createGain();
  revSend.gain.value = 0.3;
  const musicBus = ctx.createGain();
  musicBus.gain.value = mix.musicBus;
  const sfxBus = ctx.createGain();
  sfxBus.gain.value = mix.sfxBus;
  musicBus.connect(dry); musicBus.connect(revSend);
  sfxBus.connect(dry); sfxBus.connect(revSend);
  dry.connect(toneFilter);
  revSend.connect(reverb); reverb.connect(toneFilter);
  toneFilter.connect(limiter); limiter.connect(softClip); softClip.connect(masterGain); masterGain.connect(ctx.destination);
  /** @type {AnalyserNode|null} */
  let meter = null;
  const meterBuf = new Float32Array(2048);

  /** @type {Record<string, GainNode>} */
  const layerGain = {};
  for (const l of LAYER_IDS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(musicBus);
    layerGain[l] = g;
  }
  const fxGain = ctx.createGain();
  fxGain.gain.value = 1;
  fxGain.connect(sfxBus);
  layerGain.fx = fxGain;

  const strips = new Map();
  function strip(inst, layer) {
    const key = `${inst}|${layer}`;
    let g = strips.get(key);
    if (!g) {
      g = ctx.createGain();
      g.gain.value = mix.instruments[inst] ?? 0.4;
      let out = /** @type {AudioNode} */ (g);
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = mix.pan[inst] ?? 0;
        g.connect(p); out = p;
      }
      out.connect(layerGain[layer] || fxGain);
      strips.set(key, g);
    }
    return g;
  }

  // ---- instrument buffers -------------------------------------------
  /** @type {Record<string, AudioBuffer>} */
  const percBuffers = {};
  for (const [id, chans] of Object.entries(renderPercussion(sr))) {
    const b = ctx.createBuffer(chans.length, chans[0].length, sr);
    chans.forEach((d, i) => b.copyToChannel(d, i));
    percBuffers[id] = b;
  }
  /** @type {Map<string, AudioBuffer>} */
  const noteCache = new Map();
  function noteBuffer(inst, midi) {
    const key = `${inst}|${Math.round(midi)}`;
    let b = noteCache.get(key);
    if (b) { noteCache.delete(key); noteCache.set(key, b); return b; }
    const data = renderNote(inst, midi, sr);
    b = ctx.createBuffer(1, data.length, sr);
    b.copyToChannel(data, 0);
    noteCache.set(key, b);
    if (noteCache.size > NOTE_CACHE_MAX) noteCache.delete(noteCache.keys().next().value);
    return b;
  }
  let warmTimer = null;
  function warm(feel) {
    if (warmTimer) clearTimeout(warmTimer);
    const rng = createRng('warm');
    const list = [['bass', pitchFromToken('r', feel, rng)], ['bass', pitchFromToken('5', feel, rng)]];
    for (let k = 0; k < 6; k++) { list.push([feel.keys, pitchFromToken(`i${k}`, feel, rng)], [feel.mallet, pitchFromToken(`i${k}`, feel, rng)]); }
    const step = () => { const n = list.shift(); if (!n) return; try { noteBuffer(n[0], n[1]); } catch { /* ignore */ } warmTimer = setTimeout(step, 15); };
    step();
  }

  // ---- musical state ------------------------------------------------
  const sm = createStateMachine(music);
  /** @type {ReturnType<typeof createFeel> | null} */
  let feel = null;
  /** @type {{ feel: any, at: number } | null} */
  let pendingFeel = null;
  let clock = createClock(76, ctx.currentTime, 0);
  let feelStart = 0;          // absolute beat where the current feel's bar 0 begins
  let nextBeat = 0;
  let holdUntil = -Infinity;  // base arrangement silent until this beat (so an ending can ring)
  let intensity = music.states.inspect.intensity;
  let bump = 0;
  let reactSeq = 0;
  let archiveReturn = 'inspect';
  let started = false;
  let timer = null;
  /** @type {{ bar: number, at: number, events: any[] } | null} */
  let barCache = null;
  const voices = { perc: [], bass: [], mallet: [], keys: [] };
  /** @type {Record<string, ReturnType<typeof createRateLimiter>>} */
  const limiters = {};
  const limiterFor = (name) => (limiters[name] ??= createRateLimiter(music.events[name] ?? music.events._default));
  const nowBeat = () => clock.beatAt(ctx.currentTime);
  const earliest = () => Math.max(nowBeat() + 0.02, nextBeat);

  function applyStateMix(stateName, atBeat) {
    const st = music.states[stateName];
    if (!st || st.overlay) return;
    const t = Math.max(ctx.currentTime, clock.timeAt(atBeat));
    const tau = Math.max(0.05, st.fadeBeats * secondsPerBeat(clock.bpm) / 3);
    for (const l of LAYER_IDS) {
      layerGain[l].gain.cancelScheduledValues(t);
      layerGain[l].gain.setTargetAtTime(st.layers[l] ?? 0, t, tau);
    }
    toneFilter.frequency.cancelScheduledValues(t);
    toneFilter.frequency.setTargetAtTime(st.filterHz, t, tau);
    revSend.gain.setTargetAtTime(st.reverb, t, tau);
  }

  function duck(time) {
    const d = mix.duck;
    musicBus.gain.cancelScheduledValues(time);
    musicBus.gain.setTargetAtTime(mix.musicBus * d.amount, time, 0.02);
    musicBus.gain.setTargetAtTime(mix.musicBus, time + d.holdSeconds, 0.18);
  }

  const prune = (list, t) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].e < t) list.splice(i, 1); };

  /** Schedule one hit at an audio-clock time. */
  function play(e, time, layer) {
    const spec = music.voices[e.inst];
    if (!spec) return;
    time = Math.max(ctx.currentTime + 0.004, time);
    const list = voices[spec.family];
    prune(list, ctx.currentTime);
    let sounding = 0;
    for (const v of list) if (v.s <= time + 0.001 && v.e > time) sounding++;
    if (sounding >= (mix.maxVoices[spec.family] ?? 8)) return;
    let buffer;
    if (spec.kind === 'pitched') {
      const defaultMidi = feel ? pitchFromToken(e.inst === 'bass' ? 'r' : 'i0', feel, { next: () => 0.5 }) : 48;
      buffer = noteBuffer(e.inst, e.midi ?? defaultMidi);
    } else buffer = percBuffers[e.inst];
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.pow(2, (e.detune ?? 0) / 1200);
    const g = ctx.createGain();
    g.gain.value = Math.min(1, Math.pow(Math.max(0, Math.min(1, e.vel)), 1.4));
    src.connect(g); g.connect(strip(e.inst, layer));
    src.start(time);
    src.onended = () => { src.disconnect(); g.disconnect(); };
    list.push({ s: time, e: time + buffer.duration / src.playbackRate.value });
  }

  const toAbs = (barIdx, beatInBar) => feelStart + barIdx * BEATS_PER_BAR + swingPosition(beatInBar, feel ? feel.swing : 0.5);

  function startFeel(f, atBeat) {
    feel = f;
    clock.setTempo(f.bpm, atBeat);
    feelStart = atBeat;
    barCache = null;
    warm(f);
    applyStateMix(sm.state, atBeat);
  }

  function onStateApplied(state, beat) {
    applyStateMix(state, beat);
    if (state === 'success') holdUntil = beat + 4;
    else if (state === 'transition') holdUntil = beat + 2;
  }

  function scheduleBeat(beat) {
    const changed = sm.tick(beat);
    if (changed) onStateApplied(changed, beat);
    if (pendingFeel && beat >= pendingFeel.at) { startFeel(pendingFeel.feel, beat); pendingFeel = null; }
    // smooth intensity toward the state's target plus a decaying bump from recent events
    bump *= Math.exp(-1 / music.reactions.bumpBeats);
    const st = music.states[sm.state];
    intensity = stepIntensity(intensity, Math.min(1, st.intensity + bump), 1, st.fadeBeats);
    if (!feel || beat < holdUntil || beat < feelStart) return;
    const rel = beat - feelStart;
    const bar = Math.floor(rel / BEATS_PER_BAR);
    const inBar = rel - bar * BEATS_PER_BAR;
    if (!barCache || barCache.bar !== bar || Math.abs(barCache.at - intensity) > 0.08) {
      barCache = { bar, at: intensity, events: generateBar(feel, bar, intensity, music) };
    }
    for (const e of barCache.events) {
      if (e.beat >= inBar && e.beat < inBar + 1) play(e, clock.timeAt(toAbs(bar, e.beat)), e.layer);
    }
  }

  function tick() {
    if (ctx.state !== 'running') return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    if (clock.timeAt(nextBeat) < ctx.currentTime - 0.5) nextBeat = Math.ceil(nowBeat());
    let guard = 0;
    while (clock.timeAt(nextBeat) < horizon && guard++ < 8) {
      scheduleBeat(nextBeat);
      nextBeat++;
    }
  }

  /** Play a named reaction now-ish (lightly quantised), on the sfx layer, ducking the music slightly. */
  function react(name, payload = {}) {
    if (!feel) return;
    const cfg = music.reactions[name];
    if (!cfg) return;
    const lead = 0.03 / secondsPerBeat(clock.bpm);
    const at = cfg.quant ? quantiseLight(nowBeat() + lead, cfg.quant, cfg.maxDelayBeats ?? music.reactions.maxDelayBeats) : nowBeat() + lead;
    const hits = reaction(name, payload, feel, music, reactSeq++);
    for (const h of hits) play(h, clock.timeAt(at + h.offset), 'fx');
    if (hits.length) duck(Math.max(ctx.currentTime, clock.timeAt(at)));
    bump = Math.min(music.reactions.bumpMax, bump + (cfg.bump ?? 0));
  }

  // ---- public engine API -------------------------------------------
  const engine = {
    start() {
      if (started) return;
      started = true;
      clock = createClock(feel ? feel.bpm : clock.bpm, ctx.currentTime + 0.1, 0);
      nextBeat = 0;
      applyStateMix(sm.state, 0);
      timer = setInterval(tick, TICK_MS);
      tick();
    },
    setLevelContext(levelCtx) {
      const f = createFeel(levelCtx, music);
      if (!feel || !started) {
        if (started) startFeel(f, Math.ceil(earliest())); else { feel = f; feelStart = 0; clock.setTempo(f.bpm, 0); warm(f); }
        return;
      }
      pendingFeel = { feel: f, at: nextBoundary(earliest() + 2, BEATS_PER_BAR) };
    },
    setState(name) {
      if (name === 'archive' && sm.state !== 'archive') archiveReturn = sm.state === 'transition' ? 'inspect' : sm.state;
      const r = sm.request(name, earliest());
      if (r.ok && r.overlay && name === 'passage') engine.event('passage', {});
      return r;
    },
    get state() { return sm.state; },
    get feel() { return feel; },
    get intensity() { return intensity; },
    event(rawName, payload = {}) {
      const name = EVENT_ALIASES[rawName] ?? rawName;
      if (!feel) return;
      const nowMs = ctx.currentTime * 1000;
      const b = earliest();
      switch (name) {
        case 'collision':
          if ((payload.speed ?? 0) < music.reactions.collision.minSpeed) return;
          if (limiterFor('collision').allow(nowMs, b)) react('collision', payload);
          return;
        case 'passage':
          if (limiterFor('passage').allow(nowMs, b)) react('passage', payload);
          return;
        case 'move':
          if (sm.state === 'inspect') engine.setState('manipulate');
          if (typeof payload.y === 'number' && limiterFor('move').allow(nowMs, b)) react('move', payload);
          return;
        case 'select':
        case 'rotate':
          if (sm.state === 'inspect') engine.setState('manipulate');
          if (limiterFor(name).allow(nowMs, b)) react(name, payload);
          return;
        case 'drop':
          if (limiterFor('drop').allow(nowMs, b)) react('drop', payload);
          if (sm.state === 'manipulate') engine.setState('inspect');
          return;
        case 'start': {
          react('start', payload);
          const at = nextBoundary(b + 1, 1);
          if (sm.canTransition(sm.pending?.state ?? sm.state, 'running')) sm.request('running', at - 0.06);
          return;
        }
        case 'success': react('success', payload); engine.setState('success'); return;
        case 'fail': react('fail', payload); engine.setState('inspect'); return;
        case 'reset':
        case 'undo':
          if (limiterFor(name).allow(nowMs, b)) react(name, payload);
          if (name === 'reset' && (sm.state === 'running' || sm.state === 'manipulate' || sm.state === 'success')) engine.setState('inspect');
          return;
        case 'transition': react('transition', payload); engine.setState('transition'); return;
        case 'archive': react('archive', payload); engine.setState('archive'); return;
        case 'archiveClose': {
          react('archiveClose', payload);
          const back = archiveReturn === 'success' ? 'inspect' : archiveReturn;
          if (!sm.request(back, earliest()).ok) sm.request('inspect', earliest());
          return;
        }
        default: return;
      }
    },
    setOutputGain(value, rampSeconds = 0.25) {
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(Math.max(0, value), t, rampSeconds / 3);
    },
    /** Audition one voice directly (audio-lab). */
    audition(inst, midi, vel = 0.6) {
      play({ inst, midi, vel, detune: 0 }, ctx.currentTime + 0.02, 'fx');
    },
    dispose() {
      if (timer) clearInterval(timer);
      if (warmTimer) clearTimeout(warmTimer);
      timer = null;
      try { masterGain.disconnect(); } catch { /* ignore */ }
    },
    debug() {
      if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 2048; masterGain.connect(meter); }
      meter.getFloatTimeDomainData(meterBuf);
      let peak = 0, sum = 0;
      for (let i = 0; i < meterBuf.length; i++) { peak = Math.max(peak, Math.abs(meterBuf[i])); sum += meterBuf[i] * meterBuf[i]; }
      return {
        peak: +peak.toFixed(3), rms: +Math.sqrt(sum / meterBuf.length).toFixed(4), ctxState: ctx.state,
        state: sm.state, pending: sm.pending, bpm: clock.bpm, beat: +nowBeat().toFixed(2),
        intensity: +intensity.toFixed(3), bump: +bump.toFixed(3),
        feel: feel && { root: feel.root, set: feel.setName, swing: feel.swing, perc: feel.percColour, keys: feel.keys, mallet: feel.mallet, styleFamily: feel.styleFamily },
        voices: Object.fromEntries(Object.entries(voices).map(([k, v]) => [k, v.filter((x) => x.s <= ctx.currentTime && x.e > ctx.currentTime).length])),
        notesCached: noteCache.size, pitched: PITCHED_IDS,
      };
    },
  };
  return engine;
}
