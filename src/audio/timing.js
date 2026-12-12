// @ts-check
// Swing and quantisation math. Positions are in beats (quarter notes); a bar is 4 beats.

export const BEATS_PER_BAR = 4;
export const GRID = { bar: 4, beat: 1, eighth: 0.5, sixteenth: 0.25 };

/** Swing ratio for a tempo: ~triplet (0.66) at medium tempo, straighter when fast. */
export function swingRatioForTempo(bpm) {
  const t = Math.min(1, Math.max(0, (bpm - 120) / 80));
  return 0.66 - t * 0.09;
}

/**
 * Map a straight position to a swung one. Within each beat, the off-beat eighth (0.5)
 * moves to `ratio`; positions in between are stretched linearly so sixteenths stay ordered.
 * @param {number} pos beats @param {number} ratio 0.5 (straight) .. ~0.75
 */
export function swingPosition(pos, ratio) {
  const beat = Math.floor(pos);
  const f = pos - beat;
  const mapped = f <= 0.5 ? (f / 0.5) * ratio : ratio + ((f - 0.5) / 0.5) * (1 - ratio);
  return beat + mapped;
}

export const secondsPerBeat = (bpm) => 60 / bpm;

/** Next boundary on a grid at or after `beat` + minLead (both in beats). */
export function nextBoundary(beat, grid, minLead = 0) {
  const target = beat + minLead;
  const eps = 1e-9;
  return Math.ceil(target / grid - eps) * grid;
}

/**
 * Light quantisation: snap forward to the next grid line if it is within maxDelay beats,
 * otherwise play immediately.
 */
export function quantiseLight(beat, grid, maxDelay) {
  const b = nextBoundary(beat, grid);
  return b - beat <= maxDelay ? b : beat;
}

/**
 * A tempo map anchored at (time, beat) so tempo changes keep the beat continuous.
 */
export function createClock(bpm, startTime = 0, startBeat = 0) {
  const clock = {
    bpm,
    anchorTime: startTime,
    anchorBeat: startBeat,
    beatAt(time) { return clock.anchorBeat + (time - clock.anchorTime) / secondsPerBeat(clock.bpm); },
    timeAt(beat) { return clock.anchorTime + (beat - clock.anchorBeat) * secondsPerBeat(clock.bpm); },
    /** Change tempo from a given beat onwards. */
    setTempo(newBpm, atBeat) {
      const t = clock.timeAt(atBeat);
      clock.anchorTime = t;
      clock.anchorBeat = atBeat;
      clock.bpm = newBpm;
    },
  };
  return clock;
}
