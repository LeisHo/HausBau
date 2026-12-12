// @ts-check
// Per-level tune character derived from the level seed and the poster's style family.
import { createRng, deriveSeed } from '../core/rng.js';
import { generateProgression } from './progression.js';
import { generateMotif } from './melody.js';
import { swingRatioForTempo } from './timing.js';

/**
 * @typedef {Object} Tune
 * @property {string} seed
 * @property {string} styleFamily
 * @property {number} tonic
 * @property {'major'|'minor'} mode
 * @property {number} bpm
 * @property {'swing'|'uptempo'|'latin'|'ballad'} feel
 * @property {number} swing
 * @property {string[]} leads
 * @property {string} percussion
 * @property {number} brightness
 * @property {import('./progression.js').Progression} progression
 * @property {import('./melody.js').Motif[]} motifs
 * @property {any} feelCfg
 */

/**
 * @param {{ seed: string, styleFamily?: string, tempoHint?: number }} ctx
 * @param {any} music music.json
 * @returns {Tune}
 */
export function createTune(ctx, music) {
  const seed = String(ctx.seed || '0');
  const family = ctx.styleFamily && music.styleFamilies[ctx.styleFamily] ? ctx.styleFamily : '_default';
  const fam = music.styleFamilies[family];
  const rng = createRng(deriveSeed(seed, 'music'));
  const mode = rng.chance(fam.minorChance) ? 'minor' : 'major';
  const keys = music.keys[mode];
  const tonic = rng.weighted(keys.pcs, (pc) => keys.weights[keys.pcs.indexOf(pc)]);
  let bpm = rng.int(fam.tempo[0], fam.tempo[1]);
  if (typeof ctx.tempoHint === 'number' && isFinite(ctx.tempoHint)) bpm = Math.round(ctx.tempoHint);
  bpm = Math.max(110, Math.min(190, bpm));
  const feel = fam.feel;
  const feelCfg = music.feels[feel];
  const swing = feelCfg.swing === 'auto' ? swingRatioForTempo(bpm) : feelCfg.swing;
  const progression = generateProgression(rng.fork('changes'), { tonic, mode, progressions: music.progressions });
  const mrng = rng.fork('motifs');
  const motifs = [0, 1, 2].map(() => generateMotif(mrng, music.melody));
  return {
    seed, styleFamily: family, tonic, mode, bpm, feel, swing, feelCfg,
    leads: rng.pick(fam.leads), percussion: fam.percussion, brightness: fam.brightness,
    progression, motifs,
  };
}
