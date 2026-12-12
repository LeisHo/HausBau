// @ts-check
// Level schedule (progression.json, the §5 table) plus generation tunables (generation.json).
import gen from '../data/generation.json' with { type: 'json' };
import prog from '../data/progression.json' with { type: 'json' };

/** @type {any} */
export const GENERATION = gen;
/** @type {any} */
export const PROGRESSION = prog;
export const CAP_LEVEL = prog.capLevel;

/**
 * The progression row for a level (0-based). Levels above the cap reuse the cap row.
 * @param {number} level
 * @returns {any}
 */
export function specFor(level) {
  if (!Number.isInteger(level) || level < 0) throw new Error(`level must be a non-negative integer, got ${level}`);
  const row = prog.levels[Math.min(level, CAP_LEVEL)];
  return { ...structuredClone(row), level, capped: level > CAP_LEVEL };
}

const TIERS = [[0, 'title'], [1, 'onboarding'], [5, 'beginner'], [11, 'intermediate'], [21, 'advanced'], [30, 'expert']];

/**
 * Summary used by poster planning (object density, tier labels).
 * @param {number} level
 */
export function difficultyFor(level) {
  const s = specFor(level);
  let tier = 'title';
  for (const [from, id] of TIERS) if (Math.min(level, CAP_LEVEL) >= from) tier = id;
  return {
    tier, rating: s.difficulty.rating, capped: s.capped,
    mechanics: s.mechanics.slice(), newMechanics: s.capped ? [] : s.newMechanics.slice(),
    params: { activeColours: s.colours[1], colourRange: s.colours, objects: 2 + Math.round(s.difficulty.rating), ...s.difficulty },
  };
}
