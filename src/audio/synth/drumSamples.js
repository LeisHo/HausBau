// @ts-check
// Drum kit and hand-percussion one-shots synthesised in plain JS (no recordings).
// Rendered once into Float32Arrays, then wrapped in AudioBuffers by the engine.
import { createRng } from '../../core/rng.js';

/** Pitched samples carry the MIDI note they sound at playbackRate 1. */
export const SAMPLE_BASE_MIDI = {
  tomLow: 42, tomMid: 48, tomHigh: 54,
  congaLow: 57, congaOpen: 64, congaSlap: 67,
  djembeBass: 38, djembeTone: 62, djembeSlap: 69,
  tablaNa: 69, tablaTin: 69, tablaGe: 43,
};

export const SAMPLE_NAMES = [
  'kick', 'snare', 'brushSwish', 'brushTap', 'ride', 'hat', 'crash', 'rim',
  'tomLow', 'tomMid', 'tomHigh', 'congaLow', 'congaOpen', 'congaSlap',
  'djembeBass', 'djembeTone', 'djembeSlap', 'tablaNa', 'tablaTin', 'tablaGe', 'shaker',
];

const TAU = Math.PI * 2;

/** RBJ biquad, processed in place. */
function biquad(buf, sr, type, freq, q = 0.707) {
  const w0 = TAU * Math.min(freq, sr * 0.45) / sr;
  const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
  else { b0 = alpha; b1 = 0; b2 = -alpha; } // band-pass, 0 dB peak
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    buf[i] = y;
  }
  return buf;
}

function noise(n, rng) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.next() * 2 - 1;
  return out;
}

function normalise(buf, peakTarget = 0.9) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  if (peak > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peakTarget / peak;
  return buf;
}

/** Inharmonic membrane: modal partials with individual decays and an initial pitch drop. */
function membrane(sr, dur, f0, { ratios = [1, 1.59, 2.14, 2.3, 2.65], amps = [1, 0.5, 0.35, 0.25, 0.15], decay = 0.3, drop = 0.06, noiseAmt = 0.15, noiseBand = 1800, glide = 0, rng }) {
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  const phases = ratios.map(() => 0);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const bend = (1 + drop * Math.exp(-t / 0.03)) * (1 + glide * (1 - Math.exp(-t / 0.08)));
    let s = 0;
    for (let k = 0; k < ratios.length; k++) {
      phases[k] += (TAU * f0 * ratios[k] * bend) / sr;
      s += Math.sin(phases[k]) * amps[k] * Math.exp(-t / (decay / (1 + k * 0.6)));
    }
    out[i] = s;
  }
  if (noiseAmt > 0) {
    const nz = biquad(noise(n, rng), sr, 'bp', noiseBand, 1.2);
    for (let i = 0; i < n; i++) out[i] += nz[i] * noiseAmt * 3 * Math.exp(-(i / sr) / 0.012);
  }
  return normalise(out);
}

/** Square-wave cluster at inharmonic ratios: the classic metallic cymbal core. */
function metal(sr, n, base, rng) {
  const ratios = [1, 1.483, 1.932, 2.546, 2.63, 3.897];
  const ph = ratios.map(() => rng.next());
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < ratios.length; k++) {
      ph[k] += (base * ratios[k]) / sr;
      s += (ph[k] % 1) < 0.5 ? 1 : -1;
    }
    out[i] = s / ratios.length;
  }
  return out;
}

/**
 * Render every sample. Returns { name: { channels: Float32Array[], baseMidi? } }.
 * @param {number} sr
 */
export function renderDrumBuffers(sr) {
  const rng = createRng('haubau-drumkit');
  const S = {};
  const mono = (name, buf) => { S[name] = { channels: [buf], baseMidi: SAMPLE_BASE_MIDI[name] }; };

  // Kick: pitch-swept sine body with a soft beater click.
  {
    const n = Math.floor(sr * 0.5), out = new Float32Array(n);
    let ph = 0;
    const click = biquad(noise(n, rng), sr, 'lp', 3000);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += (TAU * (46 + 70 * Math.exp(-t / 0.035))) / sr;
      out[i] = Math.tanh(1.4 * Math.sin(ph) * Math.exp(-t / 0.26)) + click[i] * 0.5 * Math.exp(-t / 0.004);
    }
    mono('kick', normalise(out));
  }
  // Snare (sticks): two-mode shell + bright wires.
  {
    const n = Math.floor(sr * 0.4), out = new Float32Array(n);
    const wires = biquad(biquad(noise(n, rng), sr, 'hp', 1400), sr, 'bp', 4200, 0.6);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const body = (Math.sin(TAU * 185 * t) * 0.8 + Math.sin(TAU * 332 * t) * 0.4) * Math.exp(-t / 0.07);
      out[i] = body * 0.6 + wires[i] * 2.2 * Math.exp(-t / 0.14);
    }
    mono('snare', normalise(out));
  }
  // Brush swish: a slow-attack, grainy scrape.
  {
    const n = Math.floor(sr * 0.42), out = biquad(biquad(noise(n, rng), sr, 'bp', 5200, 0.5), sr, 'hp', 1800);
    const grain = biquad(noise(n, rng), sr, 'lp', 60);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = t < 0.07 ? Math.pow(t / 0.07, 1.6) : Math.exp(-(t - 0.07) / 0.13);
      out[i] *= env * (0.65 + 4 * grain[i]);
    }
    mono('brushSwish', normalise(out, 0.8));
  }
  // Brush tap: short wire splash with a hint of head.
  {
    const n = Math.floor(sr * 0.22), out = biquad(noise(n, rng), sr, 'bp', 3600, 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] = out[i] * Math.exp(-t / 0.05) + Math.sin(TAU * 200 * t) * 0.15 * Math.exp(-t / 0.03);
    }
    mono('brushTap', normalise(out));
  }
  // Ride: stereo metallic ping + long wash.
  {
    const n = Math.floor(sr * 1.8);
    const chans = [0, 1].map((c) => {
      const m = biquad(biquad(metal(sr, n, 410 + c * 7, rng), sr, 'bp', 5400, 0.9), sr, 'hp', 2600);
      const nz = biquad(noise(n, rng), sr, 'hp', 7000);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        out[i] = m[i] * (0.6 * Math.exp(-t / 0.9) + 1.2 * Math.exp(-t / 0.018)) + nz[i] * 0.25 * Math.exp(-t / 0.5)
          + Math.sin(TAU * (2350 + c * 9) * t) * 0.18 * Math.exp(-t / 0.6);
      }
      return out;
    });
    const peak = Math.max(...chans.map((ch) => ch.reduce((p, v) => Math.max(p, Math.abs(v)), 0)));
    chans.forEach((ch) => { for (let i = 0; i < ch.length; i++) ch[i] *= 0.9 / peak; });
    S.ride = { channels: chans };
  }
  // Hi-hat foot "chick" on 2 and 4.
  {
    const n = Math.floor(sr * 0.14), m = biquad(metal(sr, n, 520, rng), sr, 'hp', 6500);
    const nz = biquad(noise(n, rng), sr, 'hp', 8000);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] = (m[i] + nz[i] * 0.6) * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.035);
    }
    mono('hat', normalise(out));
  }
  // Crash: bright stereo wash.
  {
    const n = Math.floor(sr * 2.4);
    const chans = [0, 1].map((c) => {
      const m = biquad(metal(sr, n, 330 + c * 11, rng), sr, 'hp', 3800);
      const nz = biquad(noise(n, rng), sr, 'hp', 4500);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        out[i] = (m[i] * 0.7 + nz[i]) * Math.min(1, t / 0.002) * Math.exp(-t / 0.75);
      }
      return out;
    });
    const peak = Math.max(...chans.map((ch) => ch.reduce((p, v) => Math.max(p, Math.abs(v)), 0)));
    chans.forEach((ch) => { for (let i = 0; i < ch.length; i++) ch[i] *= 0.9 / peak; });
    S.crash = { channels: chans };
  }
  // Cross-stick: woody click.
  {
    const n = Math.floor(sr * 0.12), out = biquad(noise(n, rng), sr, 'bp', 1900, 2.5);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] = out[i] * 3 * Math.exp(-t / 0.008) + Math.sin(TAU * 520 * t) * 0.6 * Math.exp(-t / 0.02);
    }
    mono('rim', normalise(out));
  }
  // Toms.
  mono('tomLow', membrane(sr, 0.7, 92, { decay: 0.38, drop: 0.35, noiseAmt: 0.12, rng, ratios: [1, 1.5, 1.98], amps: [1, 0.3, 0.12] }));
  mono('tomMid', membrane(sr, 0.6, 131, { decay: 0.32, drop: 0.3, noiseAmt: 0.12, rng, ratios: [1, 1.5, 1.98], amps: [1, 0.3, 0.12] }));
  mono('tomHigh', membrane(sr, 0.5, 185, { decay: 0.27, drop: 0.28, noiseAmt: 0.12, rng, ratios: [1, 1.5, 1.98], amps: [1, 0.3, 0.12] }));
  // Congas: open tones, low tumba, slap.
  mono('congaLow', membrane(sr, 0.6, 220, { decay: 0.28, drop: 0.04, noiseAmt: 0.1, rng }));
  mono('congaOpen', membrane(sr, 0.5, 330, { decay: 0.24, drop: 0.04, noiseAmt: 0.1, rng }));
  mono('congaSlap', membrane(sr, 0.25, 392, { decay: 0.07, drop: 0.02, noiseAmt: 0.6, noiseBand: 2400, rng, amps: [0.7, 0.6, 0.55, 0.45, 0.4] }));
  // Djembe: deep bass, tone, cracking slap.
  mono('djembeBass', membrane(sr, 0.6, 73, { decay: 0.3, drop: 0.12, noiseAmt: 0.06, rng, ratios: [1, 1.6], amps: [1, 0.2] }));
  mono('djembeTone', membrane(sr, 0.4, 294, { decay: 0.17, drop: 0.05, noiseAmt: 0.15, rng }));
  mono('djembeSlap', membrane(sr, 0.22, 440, { decay: 0.05, drop: 0.02, noiseAmt: 0.9, noiseBand: 3200, rng, amps: [0.5, 0.6, 0.6, 0.55, 0.5] }));
  // Tabla: near-harmonic ringing dayan strokes and the bending bayan.
  mono('tablaNa', membrane(sr, 0.6, 440, { ratios: [1, 2, 3, 4, 5], amps: [0.7, 1, 0.55, 0.35, 0.2], decay: 0.4, drop: 0.015, noiseAmt: 0.25, noiseBand: 3000, rng }));
  mono('tablaTin', membrane(sr, 0.9, 440, { ratios: [1, 2, 3, 4], amps: [1, 0.35, 0.2, 0.1], decay: 0.7, drop: 0.01, noiseAmt: 0.08, rng }));
  mono('tablaGe', membrane(sr, 0.9, 98, { ratios: [1, 2, 3], amps: [1, 0.35, 0.12], decay: 0.5, drop: 0, glide: 0.28, noiseAmt: 0.05, rng }));
  // Shaker.
  {
    const n = Math.floor(sr * 0.13), out = biquad(biquad(noise(n, rng), sr, 'bp', 7200, 0.8), sr, 'hp', 4000);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] *= (t < 0.014 ? t / 0.014 : Math.exp(-(t - 0.014) / 0.035));
    }
    mono('shaker', normalise(out, 0.8));
  }
  return S;
}

/**
 * Synthesised stereo room impulse response (decaying filtered noise, early reflections).
 * @param {number} sr @param {number} seconds
 */
export function renderImpulseResponse(sr, seconds = 2.2) {
  const rng = createRng('haubau-room');
  const n = Math.floor(sr * seconds);
  return [0, 1].map(() => {
    const out = noise(n, rng);
    // progressive darkening: one-pole low-pass whose coefficient falls over time
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const a = 0.6 * Math.exp(-t / 0.9) + 0.08;
      y += a * (out[i] - y);
      out[i] = y * Math.exp(-t / (seconds * 0.32));
    }
    for (const [d, g] of [[0.011, 0.6], [0.019, 0.45], [0.027, 0.35], [0.041, 0.25]]) {
      const k = Math.floor(d * sr * (1 + rng.next() * 0.1));
      if (k < n) out[k] += g * (rng.chance(0.5) ? 1 : -1);
    }
    return normalise(out, 0.5);
  });
}
