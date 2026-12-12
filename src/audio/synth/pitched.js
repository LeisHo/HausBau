// @ts-check
// Pitched instruments as physically-inspired offline models (one mono note per call):
//   bass     plucked string (Karplus-Strong loop) with body resonances and a finger thump
//   vibes    three bar modes tuned 1:4:10, slow motor tremolo, soft mallet knock
//   marimba  bar modes ~1:3.9:9.2 with a short decay and a wooden knock
//   rhodes   soft FM tine with a decaying modulation index and a bar-like sub partial
//   upright  felted (muted) upright piano: slightly inharmonic partials, dull hammer
import { createRng, deriveSeed } from '../../core/rng.js';
import { TAU, biquad, noise, normalise, fadeEdges, onePole, midiToHz } from './dsp.js';

export const PITCHED_IDS = ['bass', 'vibes', 'marimba', 'rhodes', 'upright'];
/** Playable MIDI range per instrument. */
export const RANGE = { bass: [28, 52], vibes: [53, 89], marimba: [48, 84], rhodes: [48, 84], upright: [40, 84] };

/** Higher notes ring shorter, as on real bars and strings. */
const pitchDecay = (midi, ref = 60, octaves = 3) => Math.pow(2, -(midi - ref) / (12 * octaves));

function bass(midi, sr, rng) {
  const f = midiToHz(midi);
  const n = Math.floor(sr * 1.8);
  const L = Math.max(8, Math.round(sr / f - 0.5));
  const line = new Float32Array(L);
  const exc = biquad(noise(L, rng), sr, 'lp', 1400);
  // pluck position comb: removes the harmonics that share a node with the plucked point
  const pos = Math.floor(L * 0.18);
  for (let i = 0; i < L; i++) line[i] = exc[i] - (i >= pos ? exc[i - pos] : 0) * 0.8;
  const out = new Float32Array(n);
  const g = 0.9972 + Math.min(0.0018, 0.00004 * (52 - midi));
  let idx = 0, prev = line[0];
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    out[i] = cur;
    const nextVal = g * 0.5 * (cur + prev);
    prev = cur;
    line[idx] = nextVal;
    idx = (idx + 1) % L;
  }
  onePole(out, sr, 700);
  // body: two broad resonances plus a short finger thump
  const body = biquad(Float32Array.from(out), sr, 'bp', 95, 5);
  const body2 = biquad(Float32Array.from(out), sr, 'bp', 190, 4);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    out[i] = out[i] * 0.8 + body[i] * 0.9 + body2[i] * 0.5 + Math.sin(TAU * 70 * t) * 0.12 * Math.exp(-t / 0.025);
  }
  return fadeEdges(normalise(out, 0.85), sr, 2, 60);
}

function modal(midi, sr, rng, { ratios, amps, decays, dur, knockHz, knock, tremolo = 0, beat = 0 }) {
  const f = midiToHz(midi);
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  const ds = pitchDecay(midi);
  for (let k = 0; k < ratios.length; k++) {
    const fk = f * ratios[k];
    if (fk > sr * 0.42) continue;
    const ph = rng.next() * TAU;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let s = Math.sin(TAU * fk * t + ph);
      if (k === 0 && beat) s = 0.6 * s + 0.4 * Math.sin(TAU * (fk + beat) * t + ph);
      out[i] += s * amps[k] * Math.exp(-t / (decays[k] * ds));
    }
  }
  if (tremolo) for (let i = 0; i < n; i++) out[i] *= 1 - tremolo * 0.5 * (1 - Math.cos(TAU * 4.1 * (i / sr)));
  const kn = biquad(noise(n, rng), sr, 'bp', knockHz, 1.5);
  for (let i = 0; i < n; i++) out[i] += kn[i] * knock * Math.exp(-(i / sr) / 0.006) * Math.min(1, (i / sr) / 0.001);
  return fadeEdges(normalise(out, 0.8), sr, 3, 70);
}

function rhodes(midi, sr, rng) {
  const f = midiToHz(midi);
  const n = Math.floor(sr * 2.2);
  const out = new Float32Array(n);
  const ds = pitchDecay(midi, 60, 2.5);
  const v = rng.next() * TAU;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const index = 1.6 * Math.exp(-t / 0.35) + 0.15;
    const carrier = Math.sin(TAU * f * t + index * Math.sin(TAU * f * t + v));
    const tine = Math.sin(TAU * f * 14.0 * t) * 0.05 * Math.exp(-t / 0.05);
    const sub = Math.sin(TAU * f * 0.5 * t) * 0.12;
    out[i] = (carrier + tine + sub * Math.exp(-t / 0.8)) * Math.exp(-t / (1.3 * ds)) * Math.min(1, t / 0.006);
  }
  onePole(out, sr, 3200);
  return fadeEdges(normalise(out, 0.8), sr, 4, 80);
}

function upright(midi, sr, rng) {
  const f = midiToHz(midi);
  const n = Math.floor(sr * 1.7);
  const out = new Float32Array(n);
  const ds = pitchDecay(midi, 60, 3);
  const B = 0.0005;
  for (let k = 1; k <= 9; k++) {
    const fk = f * k * Math.sqrt(1 + B * k * k);
    if (fk > sr * 0.4) break;
    const ph = rng.next() * TAU;
    const dec = (0.9 * ds) / (1 + 0.45 * k);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] += Math.sin(TAU * fk * t + ph) * Math.pow(k, -1.15) * Math.exp(-t / dec);
    }
  }
  const thump = biquad(noise(n, rng), sr, 'lp', 900);
  for (let i = 0; i < n; i++) out[i] += thump[i] * 0.5 * Math.exp(-(i / sr) / 0.012);
  onePole(out, sr, 1500); // felt mute: dull the hammer
  return fadeEdges(normalise(out, 0.8), sr, 3, 70);
}

const MODELS = {
  bass,
  vibes: (m, sr, r) => modal(m, sr, r, { ratios: [1, 4.0, 10.1], amps: [1, 0.35, 0.1], decays: [2.4, 0.8, 0.25], dur: 2.6, knockHz: 2200, knock: 0.12, tremolo: 0.12, beat: 0.5 }),
  marimba: (m, sr, r) => modal(m, sr, r, { ratios: [1, 3.93, 9.2], amps: [1, 0.5, 0.12], decays: [0.95, 0.22, 0.06], dur: 1.3, knockHz: 1400, knock: 0.3 }),
  rhodes,
  upright,
};

/**
 * Render one note. Deterministic: the same (inst, midi, sr) always gives the same samples.
 * @param {string} inst @param {number} midi @param {number} sr
 * @returns {Float32Array}
 */
export function renderNote(inst, midi, sr) {
  const model = MODELS[inst];
  if (!model) throw new Error(`unknown pitched instrument ${inst}`);
  const [lo, hi] = RANGE[inst];
  const m = Math.max(lo, Math.min(hi, Math.round(midi)));
  return model(m, sr, createRng(deriveSeed('haubau-note', inst, m)));
}
