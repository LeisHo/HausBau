// @ts-check
// Pure arrangement: (feel, bar, intensity) -> note events built from a bank of pattern fragments, plus
// one-shot reactions to game events. No Web Audio here, so it is deterministic and unit-testable.
import { createRng, deriveSeed } from '../core/rng.js';
import { driftOffset, pitchFromToken } from './feel.js';

export const LAYER_IDS = ['kit', 'perc', 'bass', 'keys', 'mallet'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Exponential approach to a target; beats = elapsed time, tau = state fadeBeats. Never overshoots. */
export function stepIntensity(current, target, beats, tau) {
  return target + (current - target) * Math.exp(-Math.max(0, beats) / Math.max(0.25, tau));
}

/** Hue 0..360 from '#rrggbb' (or 'rrggbb'); null if unparsable. */
export function hueOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}

function resolveInst(inst, feel) {
  switch (inst) {
    case '$hi': return feel.perc.hi;
    case '$lo': return feel.perc.lo;
    case '$drum': return feel.perc.drum;
    case '$keys': return feel.keys;
    case '$mallet': return feel.mallet;
    default: return inst;
  }
}

/**
 * Events for one bar. Hit times are straight beats 0..4 (the engine applies swing); the humanisation
 * (timing, velocity, detune) is already baked in so the same inputs always give the same events.
 * @returns {{ beat: number, inst: string, layer: string, vel: number, midi?: number, detune: number }[]}
 */
export function generateBar(feel, barIndex, intensity, music) {
  const out = [];
  const hum = music.humanise;
  const drift = driftOffset(feel, barIndex, music);
  for (const layer of LAYER_IDS) {
    const cfg = music.layers[layer];
    if (intensity < cfg.on) continue;
    const density = cfg.floor + (1 - cfg.floor) * clamp((intensity - cfg.on) / Math.max(1e-6, cfg.full - cfg.on), 0, 1);
    const barRng = createRng(deriveSeed(feel.seed, layer, 'bar', barIndex));
    if (barRng.chance(cfg.rest * (1 - 0.6 * clamp(intensity, 0, 1)))) continue;
    const bank = music.patterns[layer];
    const eligible = bank.filter((f) => intensity >= (f.minI ?? 0) && intensity <= (f.maxI ?? 1));
    const frags = eligible.length ? eligible : bank;
    const hold = cfg.hold[1];
    const segRng = createRng(deriveSeed(feel.seed, layer, 'seg', Math.floor(barIndex / hold)));
    const frag = barRng.chance(0.28) ? barRng.weighted(frags, (f) => f.w) : segRng.weighted(frags, (f) => f.w);
    for (const [beat0, inst0, vel0, prob, token] of frag.hits) {
      if (!barRng.chance(prob * density)) continue;
      const inst = resolveInst(inst0, feel);
      const vel = clamp(vel0 * (1 + barRng.gauss(0, hum.velocitySd)) * (0.7 + 0.45 * intensity), 0.04, 1);
      const beat = clamp(beat0 + barRng.gauss(0, hum.timingSdBeats) + (hum.layBack[inst] ?? 0), 0, 3.99);
      const ev = { beat, inst, layer, vel, detune: barRng.gauss(0, hum.detuneCentsSd) };
      if (token) ev.midi = pitchFromToken(token, feel, barRng, { drift });
      out.push(ev);
    }
    if (layer === 'kit' && barRng.chance(hum.ghostChance * density)) {
      out.push({ beat: barRng.pick([0.5, 1.5, 2.5, 3.5]) + barRng.gauss(0, hum.timingSdBeats), inst: 'brushTap', layer, vel: barRng.float(0.1, 0.2), detune: 0 });
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/**
 * One-shot response to a game event. `seq` makes repeated events differ while staying deterministic.
 * @param {string} name reaction key in music.reactions
 * @param {any} payload { speed, colourHex, y, angle }
 * @returns {{ offset: number, inst: string, vel: number, midi?: number, detune: number }[]}
 */
export function reaction(name, payload, feel, music, seq = 0) {
  const cfg = music.reactions[name];
  if (!cfg) return [];
  const rng = createRng(deriveSeed(feel.seed, 'react', name, seq));
  const hum = music.humanise;
  const out = [];
  let hits = cfg.hits;
  let velScale = 1;
  let hue = hueOf(payload?.colourHex);
  if (name === 'collision') {
    const norm = clamp(((payload?.speed ?? 0) - cfg.minSpeed) / (cfg.maxSpeed - cfg.minSpeed), 0, 1);
    velScale = cfg.velRange[0] + (cfg.velRange[1] - cfg.velRange[0]) * Math.sqrt(norm);
    if (hue === null) hue = rng.float(0, 360);
    const band = cfg.hueBands.find((b) => hue < b.upTo) ?? cfg.hueBands[cfg.hueBands.length - 1];
    hits = norm >= cfg.hardAt ? [...band.hits, ...cfg.hardExtra] : band.hits;
  }
  for (const [offset, inst0, vel0, token] of hits) {
    const inst = resolveInst(inst0, feel);
    const vel = clamp(vel0 * velScale * (1 + rng.gauss(0, hum.velocitySd)), 0.04, 1);
    const ev = { offset: Math.max(0, offset + rng.gauss(0, hum.timingSdBeats * 0.5)), inst, vel, detune: rng.gauss(0, hum.detuneCentsSd) };
    if (token) ev.midi = pitchFromToken(token, feel, rng, { y: payload?.y, angle: payload?.angle, hue: hue ?? 0 });
    out.push(ev);
  }
  return out;
}
