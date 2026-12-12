// @ts-check
// Event rate limiter: minimum spacing in ms plus a cap on events per musical beat.

/** @param {{ minIntervalMs?: number, maxPerBeat?: number }} cfg */
export function createRateLimiter(cfg = {}) {
  const minInterval = cfg.minIntervalMs ?? 80;
  const maxPerBeat = cfg.maxPerBeat ?? Infinity;
  let lastMs = -Infinity;
  let beatIndex = -Infinity;
  let countInBeat = 0;
  return {
    /** @param {number} nowMs @param {number} [beat] */
    allow(nowMs, beat = 0) {
      if (nowMs - lastMs < minInterval) return false;
      const bi = Math.floor(beat);
      if (bi !== beatIndex) { beatIndex = bi; countInBeat = 0; }
      if (countInBeat >= maxPerBeat) return false;
      countInBeat++;
      lastMs = nowMs;
      return true;
    },
    reset() { lastMs = -Infinity; beatIndex = -Infinity; countInBeat = 0; },
  };
}
