// @ts-check
// Light kit (brushes, ride) and hand percussion (shakers, wood, sparse hand drums), rendered offline in JS.
// Everything is filtered noise or modal partials with soft envelopes. No claps, snaps or stick snare.
import { createRng } from '../../core/rng.js';
import { TAU, biquad, noise, normalise, fadeEdges } from './dsp.js';

export const PERCUSSION_IDS = [
  'brushTap', 'brushSwish', 'brushSnare', 'ride', 'shaker', 'shakerSoft', 'woodblock', 'woodblockLow',
  'congaLow', 'congaOpen', 'djembeBass', 'tablaNa', 'tablaGe', 'frameDrum',
];

/** Inharmonic membrane: modal partials with individual decays, a small pitch drop and a noise attack. */
function membrane(sr, dur, f0, { ratios = [1, 1.59, 2.14, 2.3, 2.65], amps = [1, 0.5, 0.35, 0.25, 0.15], decay = 0.3, drop = 0.06, noiseAmt = 0.12, noiseBand = 1800, glide = 0, rng }) {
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
  return fadeEdges(normalise(out), sr, 2, 30);
}

/** Square-wave cluster at inharmonic ratios: the core of a cymbal. */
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

const cache = new Map();
/**
 * Render every percussion voice (memoised per sample rate; treat the result as read-only). Returns { id: Float32Array[] } (1 or 2 channels).
 * @param {number} sr
 * @returns {Record<string, Float32Array[]>}
 */
export function renderPercussion(sr) {
  if (cache.has(sr)) return cache.get(sr);
  const rng = createRng('haubau-percussion-rev04');
  /** @type {Record<string, Float32Array[]>} */
  const S = {};
  const done = (id, buf, inMs = 2, outMs = 30) => { S[id] = [fadeEdges(buf, sr, inMs, outMs)]; };

  // Brush sweep: slow-attack grainy scrape of filtered noise.
  {
    const n = Math.floor(sr * 0.5);
    const out = biquad(biquad(noise(n, rng), sr, 'bp', 4800, 0.5), sr, 'hp', 1700);
    const grain = biquad(noise(n, rng), sr, 'lp', 55);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = t < 0.1 ? Math.pow(t / 0.1, 1.6) : Math.exp(-(t - 0.1) / 0.14);
      out[i] *= env * (0.65 + 4 * grain[i]);
    }
    done('brushSwish', normalise(out, 0.7), 6, 60);
  }
  // Brush tap: short wire splash over a hint of head.
  {
    const n = Math.floor(sr * 0.22);
    const out = biquad(noise(n, rng), sr, 'bp', 3400, 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const att = Math.min(1, t / 0.004);
      out[i] = (out[i] * Math.exp(-t / 0.05) + Math.sin(TAU * 190 * t) * 0.12 * Math.exp(-t / 0.03)) * att;
    }
    done('brushTap', normalise(out, 0.75));
  }
  // Brushed snare accent: a tap that smears into a short sweep.
  {
    const n = Math.floor(sr * 0.34);
    const wires = biquad(biquad(noise(n, rng), sr, 'bp', 3900, 0.6), sr, 'hp', 1400);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const att = Math.min(1, t / 0.007);
      const body = Math.sin(TAU * 205 * t) * 0.22 * Math.exp(-t / 0.045);
      wires[i] = (wires[i] * (0.9 * Math.exp(-t / 0.05) + 0.5 * Math.exp(-t / 0.13)) + body) * att;
    }
    done('brushSnare', normalise(wires, 0.75), 4, 50);
  }
  // Ride: a soft ping plus a thin wash, stereo.
  {
    const n = Math.floor(sr * 1.4);
    const chans = [0, 1].map((c) => {
      const m = biquad(biquad(metal(sr, n, 410 + c * 7, rng), sr, 'bp', 5200, 0.9), sr, 'hp', 2600);
      const nz = biquad(noise(n, rng), sr, 'hp', 7000);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const att = Math.min(1, t / 0.002);
        out[i] = att * (m[i] * (0.5 * Math.exp(-t / 0.7) + 0.9 * Math.exp(-t / 0.02)) + nz[i] * 0.18 * Math.exp(-t / 0.4)
          + Math.sin(TAU * (2350 + c * 9) * t) * 0.15 * Math.exp(-t / 0.5));
      }
      return out;
    });
    const peak = Math.max(...chans.map((ch) => ch.reduce((p, v) => Math.max(p, Math.abs(v)), 0)));
    S.ride = chans.map((ch) => { for (let i = 0; i < ch.length; i++) ch[i] *= 0.75 / peak; return fadeEdges(ch, sr, 2, 80); });
  }
  // Shakers: band-passed noise bursts with a soft attack.
  for (const [id, dur, band, att, dec, peak] of [['shaker', 0.14, 7000, 0.014, 0.035, 0.75], ['shakerSoft', 0.18, 5200, 0.03, 0.05, 0.6]]) {
    const n = Math.floor(sr * dur);
    const out = biquad(biquad(noise(n, rng), sr, 'bp', band, 0.8), sr, 'hp', 3500);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] *= (t < att ? t / att : Math.exp(-(t - att) / dec));
    }
    done(id, normalise(out, peak), 3, 40);
  }
  // Wood blocks: two stiff modes and a faint click.
  for (const [id, f1, f2, dec] of [['woodblock', 1180, 1930, 0.035], ['woodblockLow', 780, 1290, 0.05]]) {
    const n = Math.floor(sr * 0.2);
    const click = biquad(noise(n, rng), sr, 'bp', f1 * 1.5, 2);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] = (Math.sin(TAU * f1 * t) + 0.45 * Math.sin(TAU * f2 * t)) * Math.exp(-t / dec) * Math.min(1, t / 0.0015) + click[i] * 0.4 * Math.exp(-t / 0.004);
    }
    done(id, normalise(out, 0.7), 1, 25);
  }
  // Hand drums, used sparingly.
  S.congaLow = [membrane(sr, 0.55, 215, { decay: 0.26, drop: 0.04, noiseAmt: 0.08, rng })];
  S.congaOpen = [membrane(sr, 0.45, 325, { decay: 0.22, drop: 0.04, noiseAmt: 0.08, rng })];
  S.djembeBass = [membrane(sr, 0.6, 76, { decay: 0.3, drop: 0.12, noiseAmt: 0.05, rng, ratios: [1, 1.6], amps: [1, 0.2] })];
  S.tablaNa = [membrane(sr, 0.5, 440, { ratios: [1, 2, 3, 4, 5], amps: [0.7, 1, 0.55, 0.35, 0.2], decay: 0.35, drop: 0.015, noiseAmt: 0.18, noiseBand: 3000, rng })];
  S.tablaGe = [membrane(sr, 0.8, 98, { ratios: [1, 2, 3], amps: [1, 0.35, 0.12], decay: 0.45, drop: 0, glide: 0.28, noiseAmt: 0.04, rng })];
  S.frameDrum = [membrane(sr, 0.6, 118, { decay: 0.32, drop: 0.1, noiseAmt: 0.06, rng, ratios: [1, 1.5, 2.1], amps: [1, 0.35, 0.15] })];
  cache.set(sr, S);
  return S;
}
