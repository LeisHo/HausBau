// @ts-check
// Public audio API. Gameplay talks only to the director; it never touches audio internals.
// Safe to call in any environment: without Web Audio every method is a no-op. Audio starts only in unlock(),
// which the game calls from the first user gesture.
import music from '../data/music.json';

const STORAGE_KEY = 'haubau:audio';
/** Rev04 names (select, move, start, archive) plus the older aliases the game already sends (grab, drag, release, archiveOpen). */
export const AUDIO_EVENTS = ['select', 'move', 'rotate', 'drop', 'start', 'reset', 'collision', 'passage', 'success', 'fail', 'undo', 'transition', 'archive', 'archiveClose', 'grab', 'drag', 'release', 'archiveOpen'];
export const AUDIO_STATES = ['inspect', 'manipulate', 'running', 'passage', 'collision', 'success', 'transition', 'archive'];

/** Controller play-states mapped onto musical states ('holding' keeps the success vamp). */
const STATE_ALIASES = { ready: 'inspect', failed: 'inspect', advancing: 'transition', holding: null };

/**
 * Accepts { seed, styleFamily, tempoHint } or the runtime's { level, style, ... } shape.
 * @returns {{ seed: string, styleFamily?: string, tempoHint?: number } | null}
 */
export function normaliseLevelContext(c) {
  if (!c || typeof c !== 'object') return null;
  const style = c.style && typeof c.style === 'object' ? c.style : null;
  const styleFamily = c.styleFamily ?? style?.familyId ?? style?.family ?? style?.id ?? (typeof c.style === 'string' ? c.style : undefined);
  let seed = c.seed ?? c.levelSeed ?? c.level?.seed;
  if (seed === undefined && (c.level !== undefined || styleFamily)) seed = `level-${typeof c.level === 'object' ? c.level?.level : c.level}-${styleFamily ?? ''}`;
  if (seed === undefined) return null;
  const tempoHint = typeof c.tempoHint === 'number' ? c.tempoHint : undefined;
  return { seed: String(seed), styleFamily, tempoHint };
}

function loadPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    const p = raw ? JSON.parse(raw) : {};
    return { muted: Boolean(p.muted), volume: typeof p.volume === 'number' ? Math.max(0, Math.min(1, p.volume)) : music.mix.defaultVolume };
  } catch {
    return { muted: false, volume: music.mix.defaultVolume };
  }
}

function savePrefs(p) {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}

/**
 * @typedef {Object} AudioDirector
 * @property {boolean} available           Web Audio exists in this environment
 * @property {() => Promise<void>} unlock   call from the first user gesture
 * @property {(ctx: { seed: string, styleFamily?: string, tempoHint?: number }) => void} setLevelContext
 * @property {(state: string) => void} setState
 * @property {(name: string, payload?: any) => void} event
 * @property {(m: boolean) => void} setMuted
 * @property {() => boolean} isMuted
 * @property {(v: number) => void} setVolume
 * @property {() => void} suspend
 * @property {() => void} resume
 * @property {() => void} dispose
 * @property {() => any} debug
 * @property {(inst: string, midi?: number, vel?: number) => void} audition   dev only: play one voice directly
 */

/** @returns {AudioDirector} */
export function createAudioDirector(options = {}) {
  const AC = /** @type {any} */ (globalThis).AudioContext || /** @type {any} */ (globalThis).webkitAudioContext;
  const prefs = loadPrefs();
  /** @type {any} */
  let ctx = null;
  /** @type {any} */
  let engine = null;
  let unlocking = null;
  let disposed = false;
  let wantSuspended = false;
  let levelCtx = null;
  let state = 'inspect';
  const gain = () => (prefs.muted ? 0 : prefs.volume * (music.mix.master ?? 0.75));

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) director.suspend(); else director.resume();
  };

  /** @type {AudioDirector} */
  const director = {
    available: Boolean(AC),
    async unlock() {
      if (!AC || disposed) return;
      if (unlocking) return unlocking;
      unlocking = (async () => {
        try {
          ctx = new AC({ latencyHint: 'interactive' });
          if (ctx.state === 'suspended') await ctx.resume();
          const { createEngine } = await import('./engine.js');
          engine = createEngine(ctx, options.music || music);
          if (levelCtx) engine.setLevelContext(levelCtx);
          if (state !== 'inspect') engine.setState(state);
          engine.start();
          engine.setOutputGain(gain(), 1.2);
          if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
        } catch (err) {
          console.warn('[audio] unavailable:', err);
          engine = null;
        }
      })();
      return unlocking;
    },
    setLevelContext(c) {
      const next = normaliseLevelContext(c);
      if (!next) return;
      if (levelCtx && next.seed === levelCtx.seed && next.styleFamily === levelCtx.styleFamily && next.tempoHint === levelCtx.tempoHint) return;
      levelCtx = next;
      engine?.setLevelContext(levelCtx);
    },
    setState(input) {
      const s = STATE_ALIASES[input] ?? input;
      if (!AUDIO_STATES.includes(s)) return;
      if (s !== 'passage' && s !== 'collision') state = s;
      if (s === 'collision') { engine?.event('collision', { speed: 400 }); return; }
      engine?.setState(s);
    },
    event(name, payload) {
      if (!AUDIO_EVENTS.includes(name)) return;
      try { engine?.event(name, payload || {}); } catch (err) { console.warn('[audio] event failed', name, err); }
    },
    setMuted(m) {
      prefs.muted = Boolean(m);
      savePrefs(prefs);
      engine?.setOutputGain(gain(), 0.3);
    },
    isMuted: () => prefs.muted,
    setVolume(v) {
      prefs.volume = Math.max(0, Math.min(1, Number(v) || 0));
      savePrefs(prefs);
      engine?.setOutputGain(gain(), 0.2);
    },
    suspend() {
      if (!ctx || ctx.state !== 'running') return;
      wantSuspended = true;
      engine?.setOutputGain(0, 0.05);
      setTimeout(() => { if (ctx && wantSuspended) ctx.suspend().catch(() => {}); }, 80);
    },
    resume() {
      wantSuspended = false;
      if (!ctx || ctx.state === 'closed') return;
      ctx.resume().then(() => engine?.setOutputGain(gain(), 0.6)).catch(() => {});
    },
    dispose() {
      disposed = true;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      engine?.dispose();
      engine = null;
      if (ctx) ctx.close().catch(() => {});
      ctx = null;
    },
    debug: () => engine?.debug() ?? null,
    audition(inst, midi, vel) { try { engine?.audition(inst, midi, vel); } catch (err) { console.warn('[audio] audition failed', inst, err); } },
  };
  return director;
}
