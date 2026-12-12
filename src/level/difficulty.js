// @ts-check
// Difficulty curve: onboarding levels, tiers, five-level milestones, multidimensional parameters (data: generation.json).
import gen from '../data/generation.json' with { type: 'json' };

/** @type {any} */
export const GENERATION = gen;

/**
 * @typedef {Object} DifficultyParams
 * @property {number} activeColours
 * @property {[number, number]} colourRange
 * @property {number} objects
 * @property {number} recipeIngredients
 * @property {number} deflections
 * @property {number} decoys
 * @property {number} precision        1 = very forgiving, lower = tighter (never pixel-perfect)
 * @property {number} robustness       required fraction of perturbation trials that still solve
 * @property {string} instruction
 * @property {number} stepInMilestone  0..4 position inside the current five-level band
 *
 * @typedef {Object} Difficulty
 * @property {'onboarding'|'beginner'|'easy'|'intermediate'|'advanced'|'expert'} tier
 * @property {number} rating
 * @property {number|null} milestone
 * @property {boolean} isMilestone
 * @property {string[]} mechanics
 * @property {string[]} newMechanics
 * @property {DifficultyParams} params
 */

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** @param {number} level 1-based */
export function difficultyFor(level) {
  if (!Number.isInteger(level) || level < 1) throw new Error(`level must be a positive integer, got ${level}`);
  const ob = gen.onboarding;
  if (level <= ob.levels) {
    const e = ob.schedule[level - 1];
    /** @type {Difficulty} */
    const d = {
      tier: 'onboarding', rating: 0, milestone: null, isMilestone: false,
      mechanics: e.mechanics.slice(), newMechanics: e.new.slice(),
      params: {
        activeColours: e.colours, colourRange: [e.colours, e.colours], objects: e.objects, recipeIngredients: 0,
        deflections: 0, decoys: 0, precision: 1, robustness: 0.85, instruction: e.instruction, stepInMilestone: level - 1,
      },
    };
    d.rating = ratingOf(d.params, d.mechanics.length);
    return d;
  }

  const tier = gen.tiers.find((t) => level >= t.from && (t.to === null || level <= t.to)) ?? gen.tiers[gen.tiers.length - 1];
  const every = gen.milestones.every;
  const milestone = Math.floor(level / every) * every;
  const isMilestone = level % every === 0;
  const step = level - milestone;

  // Mechanics accumulate at milestones; later milestones may only escalate existing dimensions.
  const mechanics = ['drag', 'rotate'];
  let newMechanics = [];
  const esc = { recipe: 0, deflections: 0, objects: 0 };
  for (const [k, v] of Object.entries(gen.milestones.introduce)) {
    const m = Number(k);
    if (m > level) continue;
    for (const mech of v.mechanics) if (!mechanics.includes(mech)) mechanics.push(mech);
    if (v.escalate) for (const [ek, ev] of Object.entries(v.escalate)) esc[ek] += ev;
    if (m === level) newMechanics = v.mechanics.slice();
  }
  // Endless play beyond the last scheduled milestone keeps escalating within caps.
  const lastScheduled = Math.max(...Object.keys(gen.milestones.introduce).map(Number));
  const endlessSteps = level > lastScheduled ? Math.floor((level - lastScheduled) / gen.milestones.endless.every) : 0;
  const caps = gen.milestones.endless.caps;

  const span = tier.to === null ? 30 : tier.to - tier.from;
  const t = clamp((level - tier.from) / Math.max(1, span), 0, 1);
  // Inside a milestone band difficulty rises gently; the milestone level itself steps up.
  const band = step / every;
  const pick = (range, extra = 0) => Math.round(lerp(range[0], range[1], clamp(t * 0.7 + band * 0.3, 0, 1)) + extra);

  const colours = clamp(pick(tier.colours), tier.colours[0], Math.min(5, tier.colours[1]));
  const objects = clamp(pick(tier.objects, esc.objects + (isMilestone ? 0 : step >= 3 ? 1 : 0) + Math.floor(endlessSteps / 2)), 1, caps.objects);
  const recipe = clamp(pick(tier.recipe, esc.recipe), 2, caps.recipe);
  const deflections = clamp(pick(tier.deflections, esc.deflections + Math.floor(endlessSteps / 2)), 0, caps.deflections);
  const decoys = mechanics.includes('decoy') ? clamp(pick(tier.decoys, Math.floor(endlessSteps / 3)), 0, caps.decoys) : 0;
  const precision = Math.max(caps.precisionFloor, tier.precision - 0.02 * endlessSteps - 0.04 * band);
  const robustness = Math.max(caps.robustnessFloor, tier.robustness - 0.01 * endlessSteps);
  // Instruction reappears on a milestone that introduces something new.
  const instruction = newMechanics.length ? 'explicit-new' : tier.instruction;

  /** @type {Difficulty} */
  const d = {
    tier: tier.id, rating: 0, milestone, isMilestone, mechanics, newMechanics,
    params: {
      activeColours: colours, colourRange: [tier.colours[0], tier.colours[1]], objects, recipeIngredients: mechanics.includes('mix') ? recipe : 0,
      deflections, decoys, precision: Math.round(precision * 1000) / 1000, robustness: Math.round(robustness * 1000) / 1000,
      instruction, stepInMilestone: step,
    },
  };
  d.rating = ratingOf(d.params, mechanics.length);
  return d;
}

/** Composite difficulty rating (0..~10) combining every dimension, not object count alone. */
export function ratingOf(p, mechanicCount) {
  const r = 0.55 * p.objects + 0.6 * (p.activeColours - 2) + 0.7 * Math.max(0, p.recipeIngredients - 1) + 0.5 * p.deflections
    + 0.5 * p.decoys + 2.5 * (1 - p.precision) + 0.35 * mechanicCount;
  return Math.round(r * 100) / 100;
}
