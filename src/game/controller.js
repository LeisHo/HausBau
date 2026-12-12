// @ts-check
// Level state machine: ready → running → success → holding → advancing | running → failed → ready.
// Real physics at a fixed step (accumulator) with render interpolation; outcome comes only from rules.judge.

/** @typedef {'ready'|'running'|'success'|'holding'|'advancing'|'failed'} PlayState */

const MAX_FRAME_DT = 0.1;
const MAX_STEPS_PER_FRAME = 24;

/**
 * @param {{
 *   levelState: ReturnType<typeof import('./levelState.js').createLevelState>,
 *   rules: import('./rulesAdapter.js').Rules,
 *   replay?: boolean,
 *   holdMs?: number,
 *   failMs?: number,
 *   hooks?: {
 *     onState?: (s:PlayState, prev:PlayState) => void,
 *     onSuccess?: (judgement:any, run:any) => void,
 *     onFail?: (judgement:any, run:any) => void,
 *     onAdvance?: () => void,
 *     onEntered?: (ids:string[]) => void,
 *     onContact?: (contacts:any[], speed:number) => void,
 *     onRelease?: () => void,
 *   }
 * }} opts
 */
export function createController(opts) {
  const { levelState, rules } = opts;
  const hooks = opts.hooks || {};
  const holdMs = opts.holdMs ?? 2000;
  const failMs = opts.failMs ?? 900;
  const level = levelState.level;
  let replay = !!opts.replay;

  /** @type {PlayState} */
  let state = 'ready';
  let paused = false;
  let acc = 0;
  let timer = 0;
  /** @type {import('./rulesAdapter.js').LiveRun|null} */
  let run = null;
  const prev = { x: level.ball.x, y: level.ball.y };
  const curr = { x: level.ball.x, y: level.ball.y };
  /** @type {string[]} */
  let touched = [];
  /** @type {any} */
  let lastJudgement = null;

  function set(s) {
    if (s === state) return;
    const p = state;
    state = s;
    timer = 0;
    hooks.onState?.(s, p);
  }

  function homeBall() {
    prev.x = curr.x = level.ball.x;
    prev.y = curr.y = level.ball.y;
    touched = [];
    run = null;
    acc = 0;
  }

  /** Start the ball. Ignored unless ready (no double start). */
  function start() {
    if (state !== 'ready' || paused) return false;
    if (levelState.inAction) levelState.commit();
    const world = rules.buildWorld(level, levelState.snapshot());
    homeBall();
    run = rules.createRun(world);
    prev.x = curr.x = world.ball.x;
    prev.y = curr.y = world.ball.y;
    levelState.countRun();
    set('running');
    hooks.onRelease?.();
    return true;
  }

  /** Abort a run (or a failed pose) and return the ball to its start. Arrangement is kept. */
  function abort() {
    if (state === 'running' || state === 'failed') {
      homeBall();
      set('ready');
      return true;
    }
    return false;
  }

  function finishRun() {
    if (!run) return;
    const r = run.result();
    const j = rules.judge(level, r);
    lastJudgement = j;
    if (j && j.success) {
      set('success');
      hooks.onSuccess?.(j, r);
      set('holding');
    } else {
      set('failed');
      hooks.onFail?.(j, r);
    }
  }

  /** @param {number} dtSeconds real elapsed time since last frame */
  function update(dtSeconds) {
    if (paused) return;
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, dtSeconds));
    if (state === 'running' && run) {
      acc += dt;
      let n = 0;
      while (acc >= rules.dt && n < MAX_STEPS_PER_FRAME) {
        prev.x = curr.x; prev.y = curr.y;
        const s = run.step();
        curr.x = run.world.ball.x; curr.y = run.world.ball.y;
        if (s.entered.length) { touched = touched.concat(s.entered); hooks.onEntered?.(s.entered); }
        if (s.contacts.length) hooks.onContact?.(s.contacts, Math.hypot(run.world.ball.vx, run.world.ball.vy));
        acc -= rules.dt;
        n++;
        if (s.done) { acc = 0; prev.x = curr.x; prev.y = curr.y; finishRun(); break; }
      }
      if (n >= MAX_STEPS_PER_FRAME) acc = Math.min(acc, rules.dt);
      return;
    }
    timer += dt * 1000;
    if (state === 'failed' && timer >= failMs) { homeBall(); set('ready'); }
    else if (state === 'holding' && timer >= holdMs) {
      if (replay) { set('ready'); homeBall(); }
      else { set('advancing'); hooks.onAdvance?.(); }
    }
  }

  return {
    get state() { return state; },
    get paused() { return paused; },
    get touched() { return touched; },
    get judgement() { return lastJudgement; },
    get replay() { return replay; },
    set replay(v) { replay = !!v; },
    canStart: () => state === 'ready' && !paused,
    canEdit: () => state === 'ready',
    start,
    abort,
    update,
    /** Undo while running aborts the run first. */
    undo() { abort(); if (state !== 'ready') return false; return levelState.undo(); },
    /** Reset while running aborts first, then restores the generated start state. */
    reset() { abort(); if (state !== 'ready') return false; levelState.reset(); homeBall(); return true; },
    /** Replay: watch the stored solution run from the start state. */
    watch(solvedTransforms) {
      abort();
      if (state !== 'ready') return false;
      levelState.applyTransforms(solvedTransforms, 'replay');
      return start();
    },
    /** Called by the app once the camera pan has finished. */
    finishAdvance() { if (state === 'advancing') { homeBall(); set('ready'); } },
    pause() { paused = true; },
    resume() { paused = false; acc = 0; },
    /** Interpolated ball position for rendering. */
    ballPose() {
      const a = state === 'running' ? Math.min(1, acc / rules.dt) : 1;
      return { x: prev.x + (curr.x - prev.x) * a, y: prev.y + (curr.y - prev.y) * a, r: level.ball.r };
    },
  };
}
