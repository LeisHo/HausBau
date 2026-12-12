// @ts-check
// Web Audio engine: mixer graph, lookahead scheduler, state-driven arrangement and one-shots.
import { createClock, swingPosition, nextBoundary, quantiseLight, secondsPerBeat, BEATS_PER_BAR } from './timing.js';
import { createStateMachine } from './stateMachine.js';
import { createRateLimiter } from './rateLimit.js';
import { createTune } from './tune.js';
import { createArranger } from './arranger.js';
import { renderDrumBuffers, renderImpulseResponse, SAMPLE_BASE_MIDI } from './synth/drumSamples.js';
import { playHorn, playBass, playKeys, HORNS } from './synth/voices.js';

const LAYERS = ['drums', 'perc', 'bass', 'keys', 'section', 'lead', 'follow', 'fx'];
const LOOKAHEAD = 0.16;
const TICK_MS = 25;

/** Voice family for polyphony limits. */
function familyOf(inst) {
  if (inst === 'bass') return 'bass';
  if (inst === 'keys') return 'keys';
  if (HORNS[inst]) return 'horn';
  if (SAMPLE_BASE_MIDI[inst] !== undefined || inst === 'shaker') return 'perc';
  return 'drums';
}

/**
 * @param {AudioContext} ctx
 * @param {any} music
 */
export function createEngine(ctx, music) {
  const mix = music.mix;
  // ---- mixer graph --------------------------------------------------
  const masterGain = ctx.createGain();
  masterGain.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass'; toneFilter.frequency.value = 6000; toneFilter.Q.value = 0.5;
  const dry = ctx.createGain();
  const reverb = ctx.createConvolver();
  const irCh = renderImpulseResponse(ctx.sampleRate);
  const ir = ctx.createBuffer(2, irCh[0].length, ctx.sampleRate);
  irCh.forEach((d, i) => ir.copyToChannel(d, i));
  reverb.buffer = ir;
  const revSend = ctx.createGain();
  revSend.gain.value = 0.25;
  dry.connect(toneFilter);
  revSend.connect(reverb); reverb.connect(toneFilter);
  toneFilter.connect(comp); comp.connect(masterGain); masterGain.connect(ctx.destination);
  /** @type {AnalyserNode|null} */
  let meter = null;
  const meterBuf = new Float32Array(2048);

  /** @type {Record<string, GainNode>} */
  const layerGain = {};
  for (const l of LAYERS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(dry); g.connect(revSend);
    layerGain[l] = g;
  }
  layerGain.fx.gain.value = 1;

  /** Per (instrument, layer) channel strip: level + pan. */
  const strips = new Map();
  function strip(inst, layer) {
    const key = `${inst}|${layer}`;
    let s = strips.get(key);
    if (!s) {
      const g = ctx.createGain();
      g.gain.value = mix.instruments[inst] ?? 0.4;
      let out = /** @type {AudioNode} */ (g);
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = mix.pan[inst] ?? 0;
        g.connect(p); out = p;
      }
      out.connect(layerGain[layer] || layerGain.fx);
      s = g;
      strips.set(key, s);
    }
    return s;
  }

  // ---- synthesised samples ----------------------------------------
  const raw = renderDrumBuffers(ctx.sampleRate);
  /** @type {Record<string, { buffer: AudioBuffer, baseMidi?: number }>} */
  const samples = {};
  for (const [name, s] of Object.entries(raw)) {
    const b = ctx.createBuffer(s.channels.length, s.channels[0].length, ctx.sampleRate);
    s.channels.forEach((d, i) => b.copyToChannel(d, i));
    samples[name] = { buffer: b, baseMidi: s.baseMidi };
  }

  // ---- musical state ------------------------------------------------
  const sm = createStateMachine(music);
  /** @type {ReturnType<typeof createTune> | null} */
  let tune = null;
  /** @type {ReturnType<typeof createArranger> | null} */
  let arranger = null;
  let clock = createClock(120, ctx.currentTime, 0);
  let songStart = 0;          // absolute beat where the current tune's beat 0 sits
  let nextBeat = 0;           // next absolute integer beat to schedule
  let holdUntil = -Infinity;  // base arrangement silent until this beat (endings, fills)
  let vamp = false;
  /** @type {{ ctx: any, at: number|null } | null} */
  let pendingTune = null;
  let archiveReturn = 'inspect';
  let started = false;
  let timer = null;
  const voices = { drums: [], perc: [], bass: [], keys: [], horn: [] };
  const limiters = {
    collision: createRateLimiter(music.events.collision),
    drag: createRateLimiter(music.events.drag),
    passage: createRateLimiter(music.events.passage),
    gesture: createRateLimiter({ minIntervalMs: 90, maxPerBeat: 2 }),
  };

  const nowBeat = () => clock.beatAt(ctx.currentTime);
  /** Earliest beat that has not been scheduled yet (changes land here or later). */
  const earliest = () => Math.max(nowBeat() + 0.02, nextBeat);

  function applyStateMix(stateName, atBeat) {
    const st = music.states[stateName];
    if (!st || st.overlay) return;
    const t = Math.max(ctx.currentTime, clock.timeAt(atBeat));
    const fade = Math.max(0.05, (st.fadeBeats || 2) * secondsPerBeat(clock.bpm));
    for (const l of LAYERS) {
      if (l === 'fx') continue;
      layerGain[l].gain.cancelScheduledValues(t);
      layerGain[l].gain.setTargetAtTime(st.layers[l] ?? 0, t, fade / 3);
    }
    const bright = tune ? tune.brightness : 0.85;
    const freq = 450 * Math.pow(40, Math.max(0, Math.min(1, st.filter * bright)));
    toneFilter.frequency.cancelScheduledValues(t);
    toneFilter.frequency.setTargetAtTime(Math.min(18000, freq), t, fade / 3);
    revSend.gain.setTargetAtTime(st.reverb ?? 0.25, t, fade / 3);
  }

  // ---- scheduling ----------------------------------------------------
  function prune(list, t) {
    let i = 0;
    while (i < list.length) if (list[i].e < t) list.splice(i, 1); else i++;
  }

  /** Schedule one event at an absolute (already swung) beat. */
  function play(e, absBeat) {
    const time = Math.max(ctx.currentTime + 0.004, clock.timeAt(absBeat) + (e.layer === 'drums' || e.layer === 'perc' ? (Math.random() - 0.5) * 0.008 : 0));
    const fam = familyOf(e.inst);
    const list = voices[fam];
    prune(list, ctx.currentTime);
    let sounding = 0;
    for (const v of list) if (v.s <= time + 0.001 && v.e > time) sounding++;
    if (sounding >= (mix.maxVoices[fam] ?? 16)) return;
    const dest = strip(e.inst, e.layer);
    const durS = e.dur * secondsPerBeat(clock.bpm);
    let end;
    if (fam === 'bass') end = playBass(ctx, dest, { time, dur: durS, midi: e.midi, vel: e.vel });
    else if (fam === 'keys') end = playKeys(ctx, dest, { time, dur: durS, midi: e.midi, vel: e.vel });
    else if (fam === 'horn') end = playHorn(ctx, dest, { inst: e.inst, time, dur: durS, midi: e.midi, vel: e.vel, art: e.art, mute: e.mute, brightness: tune ? tune.brightness : 1 });
    else {
      const s = samples[e.inst];
      if (!s) return;
      const src = ctx.createBufferSource();
      src.buffer = s.buffer;
      if (e.midi !== undefined && s.baseMidi !== undefined) src.playbackRate.value = Math.max(0.5, Math.min(2, Math.pow(2, (e.midi - s.baseMidi) / 12)));
      const g = ctx.createGain();
      const v = Math.max(0, Math.min(1.2, e.vel));
      g.gain.value = v * v * 0.9 + 0.1 * v;
      if (e.inst === 'crash' || e.inst === 'ride') {
        g.gain.setValueAtTime(g.gain.value, time + Math.max(0.3, durS));
        g.gain.setTargetAtTime(0.0001, time + Math.max(0.3, durS), 0.25);
      }
      src.connect(g); g.connect(dest);
      src.start(time);
      end = time + s.buffer.duration / src.playbackRate.value;
      src.onended = () => { src.disconnect(); g.disconnect(); };
    }
    list.push({ s: time, e: end });
  }

  /** Song-relative straight beat → absolute swung beat. */
  const toAbs = (songBeat) => songStart + swingPosition(songBeat, tune ? tune.swing : 0.5);

  /** Schedule one-shot events given in song beats. */
  function playOneShot(events) {
    for (const e of events) play(e, toAbs(e.beat));
  }

  function startTune(levelCtx, atBeat) {
    tune = createTune(levelCtx, music);
    arranger = createArranger(tune, music);
    clock.setTempo(tune.bpm, atBeat);
    songStart = atBeat;
    vamp = false;
    applyStateMix(sm.state, atBeat);
  }

  function onStateApplied(state, beat) {
    applyStateMix(state, beat);
    if (!arranger) return;
    const sb = beat - songStart;
    if (state === 'success') {
      playOneShot(arranger.successEnding(sb));
      holdUntil = beat + 8;
      vamp = true;
    } else if (state === 'transition') {
      const end = nextBoundary(beat + 2, BEATS_PER_BAR);
      playOneShot(arranger.transitionFill(sb, end - songStart));
      holdUntil = end;
      if (pendingTune) pendingTune.at = end;
    } else {
      vamp = false;
    }
  }

  function scheduleBeat(beat) {
    const changed = sm.tick(beat);
    if (changed) onStateApplied(changed, beat);
    if (pendingTune && pendingTune.at !== null && beat >= pendingTune.at) {
      startTune(pendingTune.ctx, beat);
      pendingTune = null;
      holdUntil = Math.min(holdUntil, beat);
      play({ inst: 'crash', layer: 'fx', beat: 0, dur: 2, vel: 0.5 }, beat);
      play({ inst: 'kick', layer: 'fx', beat: 0, dur: 0.5, vel: 0.6 }, beat);
    }
    if (!arranger || beat < holdUntil) return;
    const sb = beat - songStart;
    const state = vamp && sm.state === 'success' ? 'success' : sm.state;
    const events = arranger.beatSlice(sb, state === 'success' ? 'inspect' : state, { vamp: state === 'success' });
    for (const e of events) play(e, toAbs(e.beat));
  }

  function tick() {
    if (ctx.state !== 'running') return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    // if we fell far behind (tab throttled), skip ahead instead of bursting
    if (clock.timeAt(nextBeat) < ctx.currentTime - 0.5) nextBeat = Math.ceil(nowBeat());
    let guard = 0;
    while (clock.timeAt(nextBeat) < horizon && guard++ < 8) {
      scheduleBeat(nextBeat);
      nextBeat++;
    }
  }

  // ---- public engine API -------------------------------------------
  const engine = {
    start() {
      if (started) return;
      started = true;
      clock = createClock(clock.bpm, ctx.currentTime + 0.1, 0);
      nextBeat = 0;
      applyStateMix(sm.state, 0);
      timer = setInterval(tick, TICK_MS);
      tick();
    },
    setLevelContext(levelCtx) {
      if (!tune || !started) {
        startTune(levelCtx, started ? Math.ceil(earliest()) : 0);
        if (started) nextBeat = Math.max(nextBeat, songStart);
        return;
      }
      if (sm.state === 'transition' || sm.pending?.state === 'transition') {
        const fillEnd = holdUntil > nowBeat() ? holdUntil : null;
        pendingTune = { ctx: levelCtx, at: fillEnd ?? nextBoundary(earliest() + 1, BEATS_PER_BAR) };
        return;
      }
      // restart/jump mid-play: short fill, then the new tune on the next bar line
      const at = nextBoundary(earliest() + 1.5, BEATS_PER_BAR);
      pendingTune = { ctx: levelCtx, at };
      if (arranger) playOneShot(arranger.transitionFill(at - 1 - songStart, at - songStart));
      holdUntil = at - 1;
    },
    setState(name) {
      if (name === 'archive' && sm.state !== 'archive') archiveReturn = sm.state === 'transition' ? 'inspect' : sm.state;
      const r = sm.request(name, earliest());
      if (r.ok && r.overlay && name === 'passage') engine.event('passage', {});
      return r;
    },
    get state() { return sm.state; },
    get tune() { return tune; },
    event(name, payload = {}) {
      if (!arranger) return;
      const nowMs = ctx.currentTime * 1000;
      const b = earliest();
      const sb = (x) => x - songStart;
      switch (name) {
        case 'collision': {
          const cfg = music.events.collision;
          if ((payload.speed ?? 0) < cfg.minSpeed) return;
          if (!limiters.collision.allow(nowMs, b)) return;
          const at = quantiseLight(nowBeat() + 0.03 / secondsPerBeat(clock.bpm), 0.25, cfg.maxDelayBeats);
          // collision one-shots are placed on the real timeline (not re-swung)
          for (const e of arranger.collision(sb(at), payload)) play(e, at);
          return;
        }
        case 'passage': {
          if (!limiters.passage.allow(nowMs, b)) return;
          playOneShot(arranger.passage(sb(nextBoundary(b, 0.5)), payload.regionId ?? (Array.isArray(payload.ids) ? payload.ids.join(',') : '')));
          return;
        }
        case 'drag': {
          if (sm.state === 'inspect') engine.setState('manipulate');
          if (typeof payload.y !== 'number' || !limiters.drag.allow(nowMs, b)) return;
          playOneShot(arranger.follow(sb(nextBoundary(b, 0.5)), payload));
          return;
        }
        case 'grab':
        case 'rotate':
          if (sm.state === 'inspect') engine.setState('manipulate');
          if (limiters.gesture.allow(nowMs, b)) playOneShot(arranger.gesture(name, sb(nextBoundary(b, 0.5))));
          return;
        case 'drop':
          if (limiters.gesture.allow(nowMs, b)) playOneShot(arranger.gesture('drop', sb(nextBoundary(b, 0.5))));
          if (sm.state === 'manipulate') engine.setState('inspect');
          return;
        case 'release': {
          const at = nextBoundary(b + 1, 1);
          playOneShot(arranger.gesture('release', sb(at)));
          if (sm.canTransition(sm.pending?.state ?? sm.state, 'running')) sm.request('running', at - 0.06);
          return;
        }
        case 'success': engine.setState('success'); return;
        case 'fail':
          playOneShot(arranger.gesture('fail', sb(nextBoundary(b, 1))));
          engine.setState('inspect');
          return;
        case 'reset':
        case 'undo':
          if (limiters.gesture.allow(nowMs, b)) playOneShot(arranger.gesture(name, sb(nextBoundary(b, 0.5))));
          if (sm.state === 'running' || sm.state === 'manipulate') engine.setState('inspect');
          return;
        case 'transition': engine.setState('transition'); return;
        case 'archiveOpen': engine.setState('archive'); return;
        case 'archiveClose': {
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
    dispose() {
      if (timer) clearInterval(timer);
      timer = null;
      try { masterGain.disconnect(); } catch { /* ignore */ }
    },
    /** Debug snapshot for the lab page. */
    debug() {
      if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 2048; masterGain.connect(meter); }
      meter.getFloatTimeDomainData(meterBuf);
      let peak = 0, sum = 0;
      for (let i = 0; i < meterBuf.length; i++) { peak = Math.max(peak, Math.abs(meterBuf[i])); sum += meterBuf[i] * meterBuf[i]; }
      return {
        peak: +peak.toFixed(3), rms: +Math.sqrt(sum / meterBuf.length).toFixed(4), ctxState: ctx.state,
        state: sm.state, pending: sm.pending, bpm: clock.bpm, beat: nowBeat(), songBeat: nowBeat() - songStart,
        tune: tune && { key: tune.tonic, mode: tune.mode, feel: tune.feel, swing: tune.swing, leads: tune.leads, percussion: tune.percussion, styleFamily: tune.styleFamily, chords: tune.progression.chords.map((c) => c.symbol) },
        voices: Object.fromEntries(Object.entries(voices).map(([k, v]) => [k, v.filter((x) => x.s <= ctx.currentTime && x.e > ctx.currentTime).length])),
      };
    },
  };
  return engine;
}
