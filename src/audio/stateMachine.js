// @ts-check
// Musical state machine: base states with allowed transitions, transient overlays,
// and quantised scheduling of when a change takes effect.
import { GRID, nextBoundary } from './timing.js';

export const BASE_STATES = ['inspect', 'manipulate', 'running', 'success', 'transition', 'archive'];
export const OVERLAY_STATES = ['passage', 'collision'];

/**
 * @param {{ states: any, transitions: Record<string, string[]> }} cfg
 * @param {string} [initial]
 */
export function createStateMachine(cfg, initial = 'inspect') {
  let current = initial;
  /** @type {{ state: string, at: number } | null} */
  let pending = null;

  const sm = {
    get state() { return current; },
    get pending() { return pending; },
    canTransition(from, to) {
      return Boolean(cfg.transitions[from] && cfg.transitions[from].includes(to));
    },
    /** Beat at which a change into `to` requested at `beat` takes effect. */
    scheduleAt(to, beat, minLead = 0.05) {
      const q = cfg.states[to]?.quantize || 'beat';
      return nextBoundary(beat, GRID[q] ?? 1, minLead);
    },
    /**
     * Request a state. Overlays never change the base state; they return their scheduled beat.
     * @returns {{ ok: boolean, overlay?: boolean, state: string, at?: number, reason?: string }}
     */
    request(to, beat) {
      if (OVERLAY_STATES.includes(to)) return { ok: true, overlay: true, state: to, at: sm.scheduleAt(to, beat) };
      if (!BASE_STATES.includes(to)) return { ok: false, state: current, reason: `unknown state ${to}` };
      const from = pending ? pending.state : current;
      if (!sm.canTransition(from, to)) return { ok: false, state: current, reason: `${from} -> ${to} not allowed` };
      const at = sm.scheduleAt(to, beat);
      pending = { state: to, at };
      return { ok: true, state: to, at };
    },
    /** Apply a pending change once the clock reaches it. Returns the new state if it changed. */
    tick(beat) {
      if (pending && beat >= pending.at - 1e-9) {
        const changed = pending.state !== current;
        current = pending.state;
        pending = null;
        return changed ? current : null;
      }
      return null;
    },
    /** Force a state (used for archive close restoring the remembered state). */
    force(state) { current = state; pending = null; },
  };
  return sm;
}
