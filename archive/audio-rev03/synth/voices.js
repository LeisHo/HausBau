// @ts-check
// Realtime melodic voices (Web Audio): plucked double bass, FM keys, and breath-driven
// subtractive horns/reeds (trumpet, trombone, baritone sax, oboe).
import { midiToHz } from '../theory.js';

const waveCache = new WeakMap();
const noiseCache = new WeakMap();

/** Harmonic recipes for each horn's source waveform (amplitude per harmonic). */
const SPECTRA = {
  trumpet: [1, 0.85, 0.75, 0.62, 0.5, 0.4, 0.32, 0.25, 0.19, 0.14, 0.1, 0.07, 0.05, 0.035],
  trombone: [1, 0.8, 0.6, 0.45, 0.33, 0.24, 0.17, 0.12, 0.08, 0.05],
  baritone: [1, 0.9, 0.7, 0.55, 0.5, 0.35, 0.3, 0.22, 0.18, 0.12, 0.1, 0.07],
  oboe: [0.35, 0.9, 1, 0.75, 0.6, 0.45, 0.4, 0.25, 0.18, 0.12, 0.08],
};

/** Per-instrument shaping. Brightness multiplies filter cutoff (x fundamental). */
export const HORNS = {
  trumpet: { attack: 0.028, bright: [2.2, 9], q: 1.4, formants: [[1250, 3, 1.4]], breath: 0.06, vibRate: 5.3, vibCents: 16, scoopCents: -140 },
  trombone: { attack: 0.05, bright: [1.6, 6.5], q: 1.1, formants: [[520, 3, 1.2]], breath: 0.05, vibRate: 4.8, vibCents: 12, scoopCents: -220 },
  baritone: { attack: 0.035, bright: [2, 7], q: 0.9, formants: [[600, 5, 1.6], [1500, 4, 1.8]], breath: 0.12, vibRate: 5.0, vibCents: 14, scoopCents: -160 },
  oboe: { attack: 0.04, bright: [3, 7], q: 0.8, formants: [[1150, 6, 2.2], [2900, 4, 2.5]], breath: 0.035, vibRate: 5.7, vibCents: 11, scoopCents: -60 },
};

function getWave(ctx, name) {
  let m = waveCache.get(ctx);
  if (!m) { m = new Map(); waveCache.set(ctx, m); }
  if (!m.has(name)) {
    const amps = SPECTRA[name];
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array(amps.length + 1);
    amps.forEach((a, i) => { imag[i + 1] = a; });
    m.set(name, ctx.createPeriodicWave(real, imag));
  }
  return m.get(name);
}

function getNoise(ctx) {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 0x2545f491;
    for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

function cleanup(source, nodes) {
  source.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* already gone */ } } };
}

/**
 * Horn / reed voice.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest
 * @param {{ inst: string, time: number, dur: number, midi: number, vel: number, art?: string, mute?: boolean, brightness?: number }} n
 * @returns {number} end time
 */
export function playHorn(ctx, dest, n) {
  const p = HORNS[n.inst] || HORNS.trumpet;
  const f = midiToHz(n.midi);
  const t0 = n.time;
  const stab = n.art === 'stab';
  const attack = stab ? Math.min(p.attack, 0.014) : p.attack;
  const dur = Math.max(0.06, n.dur);
  const release = stab ? 0.06 : 0.09;
  const tEnd = t0 + dur;
  const bright = (n.brightness ?? 1) * (n.mute ? 0.6 : 1);
  const vel = Math.max(0.05, Math.min(1, n.vel));

  const osc = ctx.createOscillator();
  osc.setPeriodicWave(getWave(ctx, n.inst in SPECTRA ? n.inst : 'trumpet'));
  osc.frequency.value = f;
  const osc2 = ctx.createOscillator();
  osc2.setPeriodicWave(getWave(ctx, n.inst in SPECTRA ? n.inst : 'trumpet'));
  osc2.frequency.value = f;
  osc2.detune.value = 5;
  const mix2 = ctx.createGain();
  mix2.gain.value = 0.35;

  // brass "blat": the filter opens with the attack, more for louder notes
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = p.q;
  const cutLo = Math.min(18000, f * p.bright[0] * bright);
  const cutHi = Math.min(18000, f * (p.bright[0] + (p.bright[1] - p.bright[0]) * vel) * bright);
  lp.frequency.setValueAtTime(cutLo, t0);
  lp.frequency.linearRampToValueAtTime(cutHi * (stab ? 1.25 : 1.1), t0 + attack * 1.4);
  lp.frequency.setTargetAtTime(cutHi * 0.8, t0 + attack * 1.4, 0.12);
  lp.frequency.setTargetAtTime(cutLo, tEnd, release / 2);

  let chainEnd = /** @type {AudioNode} */ (lp);
  const nodes = [osc, osc2, mix2, lp];
  for (const [ff, gainDb, q] of p.formants) {
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = ff;
    pk.gain.value = gainDb;
    pk.Q.value = q;
    chainEnd.connect(pk);
    chainEnd = pk;
    nodes.push(pk);
  }
  if (n.mute) {
    // Harmon-style mute: thin out the lows, nasal mid peak
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 650;
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 9; pk.Q.value = 3;
    chainEnd.connect(hp); hp.connect(pk); chainEnd = pk;
    nodes.push(hp, pk);
  }

  const amp = ctx.createGain();
  const peak = 0.15 + vel * 0.35;
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(peak * (stab ? 1.1 : 1), t0 + attack);
  amp.gain.setTargetAtTime(peak * (stab ? 0.55 : 0.82), t0 + attack, stab ? 0.05 : 0.25);
  amp.gain.setTargetAtTime(0.0001, tEnd, release / 3);
  nodes.push(amp);

  osc.connect(lp);
  osc2.connect(mix2); mix2.connect(lp);
  chainEnd.connect(amp);
  amp.connect(dest);

  // breath: band-passed noise burst at the attack, a little under sustained notes
  const br = ctx.createBufferSource();
  br.buffer = getNoise(ctx);
  br.loop = true;
  const brf = ctx.createBiquadFilter();
  brf.type = 'bandpass'; brf.frequency.value = Math.min(9000, f * 3); brf.Q.value = 1.5;
  const brg = ctx.createGain();
  brg.gain.setValueAtTime(0.0001, t0);
  brg.gain.linearRampToValueAtTime(p.breath * (0.6 + vel), t0 + attack * 0.7);
  brg.gain.setTargetAtTime(p.breath * 0.25, t0 + attack, 0.05);
  brg.gain.setTargetAtTime(0.0001, tEnd, release / 3);
  br.connect(brf); brf.connect(brg); brg.connect(dest);
  nodes.push(br, brf, brg);

  // pitch articulation
  for (const o of [osc, osc2]) {
    const base = o === osc2 ? 5 : 0;
    if (n.art === 'scoop') {
      o.detune.setValueAtTime(base + p.scoopCents, t0);
      o.detune.linearRampToValueAtTime(base, t0 + 0.09);
    }
    if (n.art === 'fall') {
      o.detune.setValueAtTime(base, tEnd - 0.04);
      o.detune.linearRampToValueAtTime(base - 650, tEnd + 0.25);
    }
  }
  let stopAt = tEnd + release + (n.art === 'fall' ? 0.3 : 0.05);
  if (n.art === 'fall') amp.gain.setTargetAtTime(0.0001, tEnd + 0.12, 0.06);

  // delayed vibrato on held notes
  if (dur > 0.45 && n.art !== 'stab') {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = p.vibRate * (n.art === 'vibrato' ? 1.05 : 1);
    const depth = ctx.createGain();
    const cents = p.vibCents * (n.art === 'vibrato' ? 1.6 : 1);
    depth.gain.setValueAtTime(0, t0);
    depth.gain.setValueAtTime(0, t0 + Math.min(0.28, dur * 0.4));
    depth.gain.linearRampToValueAtTime(cents, t0 + Math.min(0.7, dur * 0.85));
    lfo.connect(depth); depth.connect(osc.detune); depth.connect(osc2.detune);
    lfo.start(t0); lfo.stop(stopAt);
    nodes.push(lfo, depth);
  }

  osc.start(t0); osc2.start(t0); br.start(t0, Math.random() * 1.5);
  osc.stop(stopAt); osc2.stop(stopAt); br.stop(stopAt);
  cleanup(osc, nodes);
  return stopAt;
}

/**
 * Plucked double bass: string partials through a closing low-pass, finger thump, slight pitch settle.
 * @returns {number} end time
 */
export function playBass(ctx, dest, n) {
  const f = midiToHz(n.midi);
  const t0 = n.time;
  const vel = Math.max(0.05, Math.min(1, n.vel));
  const dur = Math.max(0.08, n.dur);
  const tEnd = t0 + dur;
  const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = f;
  const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = f;
  const sawG = ctx.createGain(); sawG.gain.value = 0.28;
  const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = f;
  const subG = ctx.createGain(); subG.gain.value = 0.5;
  for (const o of [osc, saw, sub]) {
    o.detune.setValueAtTime(18, t0);
    o.detune.setTargetAtTime(0, t0, 0.02);
  }
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 2;
  lp.frequency.setValueAtTime(700 + vel * 1200, t0);
  lp.frequency.setTargetAtTime(Math.max(180, f * 2.2), t0 + 0.01, 0.12);
  const amp = ctx.createGain();
  const peak = 0.25 + vel * 0.3;
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(peak, t0 + 0.006);
  amp.gain.setTargetAtTime(peak * 0.35, t0 + 0.01, 0.35);
  amp.gain.setTargetAtTime(0.0001, tEnd, 0.03);
  osc.connect(lp); saw.connect(sawG); sawG.connect(lp); sub.connect(subG); subG.connect(lp);
  lp.connect(amp); amp.connect(dest);
  // finger thump
  const th = ctx.createBufferSource(); th.buffer = getNoise(ctx);
  const thf = ctx.createBiquadFilter(); thf.type = 'lowpass'; thf.frequency.value = 400;
  const thg = ctx.createGain();
  thg.gain.setValueAtTime(0.25 * vel, t0);
  thg.gain.setTargetAtTime(0.0001, t0, 0.012);
  th.connect(thf); thf.connect(thg); thg.connect(dest);
  const stopAt = tEnd + 0.15;
  for (const o of [osc, saw, sub]) { o.start(t0); o.stop(stopAt); }
  th.start(t0, Math.random()); th.stop(t0 + 0.08);
  cleanup(osc, [osc, saw, sawG, sub, subG, lp, amp]);
  cleanup(th, [th, thf, thg]);
  return stopAt;
}

/**
 * Soft FM keys for comping (mellow, vibraphone/felt-piano colour).
 * @returns {number} end time
 */
export function playKeys(ctx, dest, n) {
  const f = midiToHz(n.midi);
  const t0 = n.time;
  const vel = Math.max(0.05, Math.min(1, n.vel));
  const dur = Math.max(0.1, n.dur);
  const tEnd = t0 + dur;
  const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
  const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f;
  const idx = ctx.createGain();
  idx.gain.setValueAtTime(f * (0.8 + 1.6 * vel), t0);
  idx.gain.setTargetAtTime(f * 0.15, t0, 0.18);
  mod.connect(idx); idx.connect(car.frequency);
  const amp = ctx.createGain();
  const peak = 0.25 + vel * 0.45;
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(peak, t0 + 0.006);
  amp.gain.setTargetAtTime(peak * 0.2, t0 + 0.01, 0.9);
  amp.gain.setTargetAtTime(0.0001, tEnd, 0.08);
  car.connect(amp); amp.connect(dest);
  const stopAt = tEnd + 0.4;
  car.start(t0); mod.start(t0); car.stop(stopAt); mod.stop(stopAt);
  cleanup(car, [car, mod, idx, amp]);
  return stopAt;
}
