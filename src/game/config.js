// @ts-check
// Runtime rule switches (prompt v2 appendix defaults). Documented in docs/GAMEPLAY_RULES.md.

/**
 * What a second Start press does to the shapes. false (default): only the ball returns to its stationary start and
 * physics state is cleared; the player's arrangement stays (Undo walks it back). true: the arrangement also returns to
 * the generated start, recorded as ONE undo step.
 */
export const RESET_RESTORES_SHAPES = false;

/** Minimum time between two Start toggles, ms of runtime update time (guards double taps). */
export const START_DEBOUNCE_MS = 180;

/** First level (0-based) where shapes stay movable while the ball runs, when level data does not say. */
export const LIVE_MOVEMENT_FROM = 26;

/** First 0-based levels that show Undo / Archive / allow rotation (prompt v2 section 2 and 5). */
export const UNDO_FROM = 3;
export const ARCHIVE_FROM = 1;
export const ROTATION_FROM = 3;

/** Overlap tolerance (poster units): shapes that merely touch do not overlap. */
export const OVERLAP_EPS = 0.05;
