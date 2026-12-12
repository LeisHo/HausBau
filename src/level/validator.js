// @ts-check
// Solvability and rule validator (prompt v2 rev04 §6.2-6.4). Pure: no DOM, safe in a web worker.
// see docs/GENERATION_RULES.md § Validation
import { createRng } from '../core/rng.js';
import * as physics from '../physics/world.js';
import { simulateLevel, channelExists, startTransforms, buildWorldForLevel, judgeRun, frameOf, solidInputs } from '../rules/judge.js';
import { createLevelState, isRotatable } from '../game/levelState.js';
import { GENERATION } from './difficulty.js';
import { v1StaticChecks, rollMetric, V1_ROLL } from './validatorV1.js';

const V = GENERATION.validation;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const ROT_SAME = 0.05;

/**
 * @param {any} level LevelData v2 with `requirements`
 * @param {{rng?:any, quick?:boolean}} [opts]
 * @returns {{ok:boolean, reasons:string[], checks:Record<string, any>, physicsRuns:number, oracleRuns:number, ms:number, robustness:number|null}}
 */
export function validateLevel(level, opts = {}) {
  const t0 = now();
  const rng = opts.rng ?? createRng(level.seed && /^[0-9a-f]{32}$/.test(level.seed) ? level.seed : '0123456789abcdef0123456789abcdef');
  const req = level.requirements || {};
  /** @type {string[]} */
  const reasons = [];
  /** @type {Record<string, any>} */
  const checks = {};
  let runs = 0, oracles = 0;
  const sim = (o) => { runs++; return simulateLevel(level, o); };
  const oracle = (t, o = {}) => { oracles++; return channelExists(level, t, { clearance: 0.85, ...o }); };
  const fail = (why) => { reasons.push(why); return finish(); };
  /** @type {Record<string, number>} */
  const phaseMs = {};
  let tp = now();
  const lap = (k) => { const n = now(); phaseMs[k] = Math.round(n - tp); tp = n; };
  const finish = () => ({ phaseMs, ok: reasons.length === 0, reasons, checks, physicsRuns: runs, oracleRuns: oracles, ms: Math.round(now() - t0), robustness: checks.robustness ?? null });

  // Static rules: colour counts, controls, fine print, target in the poster.
  const colours = new Set(level.objects.filter((o) => o.role !== 'decorative').map((o) => o.colourId));
  checks.colours = colours.size;
  const [cmin, cmax] = level.spec.colours;
  if (colours.size < cmin || colours.size > Math.min(5, cmax)) return fail(`colour-count ${colours.size} not in ${cmin}-${cmax}`);
  const c = level.controls;
  if (!c.start) return fail('controls-start');
  if (level.level === 0 && (c.undo || c.archive)) return fail('controls-level0');
  if (level.level >= 1 && !c.archive) return fail('controls-archive');
  if (level.level >= 3 && !c.undo) return fail('controls-undo');
  if (!level.texts.some((t) => t.id === 'fine') || !level.fine.lines.length || level.fine.overflow) return fail('fine-print');
  if (level.level >= 5 && !level.composition.swatchSlot && !level.texts.some((t) => t.role === 'colour' || t.role === 'palette')) return fail('target-not-shown');

  const start = startTransforms(level);
  const movable = level.objects.filter((o) => o.role === 'movable');
  const st = createLevelState(level);
  for (const o of movable) if (!st.poseValid(o.id)) return fail(`start-illegal ${o.id}`);
  const v1 = (level.version ?? 0) >= 1;
  if (v1) {
    const why = v1StaticChecks(level);
    if (why) return fail(why);
  }
  const rollOk = (t) => {
    const m = rollMetric(level, t);
    checks.roll = m;
    return m.contactTime >= V1_ROLL.minContactTime && m.travel >= V1_ROLL.minTravelR * level.ball.r;
  };

  if (req.selfWin) {
    const w = buildWorldForLevel(level, start);
    const touched = new Set();
    const maxSteps = Math.ceil(w.params.maxTime / w.params.dt);
    let outcome = 'timeout';
    for (let i = 0; i < maxSteps; i++) {
      const s = physics.stepWorld(w);
      for (const ct of s.contacts) touched.add(ct.solidId);
      if (w.escaped) { outcome = 'escaped'; break; }
      if (w.restTime >= w.params.settleTime) { outcome = 'rest'; break; }
    }
    runs++;
    const j = judgeRun(level, { outcome, ball: w.ball });
    checks.selfWin = j.success;
    checks.touched = [...touched];
    if (!j.success) return fail(`title-no-win ${j.reason}`);
    if (!touched.has(req.touchId)) return fail('title-not-touched');
    if (level.objects.length < 3) return fail('title-pieces');
    if (v1 && !rollOk(start)) return fail('no-roll');
    return finish();
  }

  // Untouched start (and small perturbations of it) must not win.
  const u = sim({});
  checks.untouched = u.judgement.reason;
  if (u.success) return fail('untouched-wins');
  for (let k = 0; k < 4; k++) {
    const t = perturbFrom(level, rng.fork(`u${k}`), start, movable.map((o) => o.id), 0.12, 0.02);
    if (oracle(t) && sim({ transforms: t }).success) return fail('untouched-perturbed-wins');
  }

  // Solution replay through the real placement rules, then the real physics.
  const replay = replaySolution(level);
  if (!replay.ok) return fail(`solution-illegal ${replay.why}`);
  const solT = { ...start, ...replay.transforms };
  if (req.live) {
    const lv = validateLive(level, solT, sim, rng);
    Object.assign(checks, lv.checks);
    if (!lv.ok) return fail(lv.why);
    if (v1 && req.roll && !rollOk(solT)) return fail('no-roll');
  } else {
    const s = sim({ transforms: solT });
    checks.solved = s.success;
    if (!s.success) return fail(`solution-fails ${s.judgement.reason}`);
    if (v1 && req.roll && !rollOk(solT)) return fail('no-roll');
    if (req.rotationNatural && !level.solution.steps.some((x) => Math.abs(x.rot - (start[x.objectId]?.rot ?? 0)) > ROT_SAME)) return fail('no-rotation-solution');
    // Perturbation robustness.
    const ids = [...new Set(level.solution.steps.map((x) => x.objectId))];
    let ok = 0;
    for (let k = 0; k < V.perturbTrials; k++) {
      const pz = req.perturb || { x: 0.12, y: 0.12, rot: 0.02 };
      const t = perturbFrom(level, rng.fork(`p${k}`), solT, ids, pz.x, pz.rot, pz.y);
      if (sim({ transforms: t }).success) ok++;
    }
    checks.robustness = ok / V.perturbTrials;
    if (checks.robustness < 0.66) return fail(`fragile ${ok}/${V.perturbTrials}`);
  }

  lap('solution');
  // Necessity proofs.
  const groups = req.groups || [];
  if (level.collisionMode === 'byColour' && !req.platform && !req.live) {
    for (const g of groups) {
      if (oracle(solT, { exclude: g })) {
        if (sim({ transforms: solT, exclude: g }).success) return fail(`group-unneeded ${g.join('+')}`);
      }
    }
  }
  if (req.noPlainWin) {
    const r = searchPlainWin(level, start, solT, sim, oracle, rng);
    checks.plainSearch = r.tried;
    lap('plainSearch');
    if (r.found) return fail('move-only-solution');
  }
  if (req.rotationIds?.length && !req.live && !req.platform) {
    const r = searchNoRotation(level, solT, sim, oracle);
    checks.rotationSearch = r.tried;
    lap('rotationSearch');
    if (r.found) return fail('rotation-not-needed');
  }
  if (req.platform) {
    const r = platformProofs(level, start, solT, sim, rng);
    Object.assign(checks, r.checks);
    if (!r.ok) return fail(r.why);
  }
  if (level.collisionMode === 'byColour' && !req.platform && !req.live) {
    const r = fuzzLoopholes(level, start, sim, oracle, rng, groups, req);
    checks.fuzz = r.tried;
    lap('fuzz');
    if (r.found) return fail(`loophole ${r.found}`);
  }
  return finish();
}

/** Small random shifts of the given objects, through the placement rules. */
function perturbFrom(level, rng, base, ids, shiftR, rot, shiftYR = shiftR) {
  const st = createLevelState(level);
  st.applyTransforms(base);
  const r = level.ball.r;
  for (const id of ids) {
    const t = st.get(id);
    if (!t) continue;
    const want = { x: t.x + rng.float(-1, 1) * shiftR * r, y: t.y + rng.float(-1, 1) * shiftYR * r };
    st.begin('move', [id]);
    const p = st.constrain(id, want.x, want.y, t.rot);
    st.setLive(id, { ...p, rot: t.rot });
    st.commit();
    if (rot > 0 && isRotatable(level, st.object(id))) {
      st.begin('rotate', [id]);
      const q = st.constrainRotation(id, t.rot + rng.float(-1, 1) * rot);
      st.setLive(id, q);
      st.commit();
    }
  }
  return st.snapshot();
}

/** Replays solution steps as player gestures; every step must land where it says. */
function replaySolution(level) {
  const st = createLevelState(level);
  const tol = 1.5;
  for (const s of level.solution.steps) {
    const t = st.get(s.objectId);
    if (!t) return { ok: false, why: `unknown ${s.objectId}` };
    const obj = st.object(s.objectId);
    if (obj.role !== 'movable') return { ok: false, why: `not-movable ${s.objectId}` };
    if (Math.abs(s.rot - t.rot) > 1e-6) {
      if (!isRotatable(level, obj)) return { ok: false, why: `rotation-locked ${s.objectId}` };
      st.begin('rotate', [s.objectId]);
      st.setLive(s.objectId, st.constrainRotation(s.objectId, s.rot));
      st.commit();
    }
    st.begin('move', [s.objectId]);
    const p = st.constrain(s.objectId, s.x, s.y, st.get(s.objectId).rot);
    st.setLive(s.objectId, { ...p, rot: st.get(s.objectId).rot });
    st.commit();
    const got = st.get(s.objectId);
    if (Math.hypot(got.x - s.x, got.y - s.y) > tol || Math.abs(got.rot - s.rot) > 0.01) return { ok: false, why: `${s.objectId} blocked at ${got.x.toFixed(1)},${got.y.toFixed(1)}` };
  }
  return { ok: true, transforms: st.snapshot() };
}

/** Random legal configuration: each movable object, with probability p, dragged toward a random pose. */
function randomConfig(level, rng, base, p, keepRot = null) {
  const st = createLevelState(level);
  st.applyTransforms(base);
  const F = frameOf(level);
  for (const o of level.objects) {
    if (o.role !== 'movable' || !rng.chance(p)) continue;
    const t = st.get(o.id);
    if (isRotatable(level, o) && !(keepRot && keepRot.has(o.id)) && rng.chance(0.6)) {
      const rot = rng.pick([0, Math.PI / 2, -Math.PI / 2, rng.float(-Math.PI, Math.PI)]);
      st.begin('rotate', [o.id]);
      st.setLive(o.id, st.constrainRotation(o.id, rot));
      st.commit();
    }
    st.begin('move', [o.id]);
    const q = st.constrain(o.id, rng.float(F.x, F.x + F.w), rng.float(F.y, F.y + F.h), st.get(o.id).rot);
    st.setLive(o.id, { ...q, rot: st.get(o.id).rot });
    st.commit();
    void t;
  }
  return st.snapshot();
}

/** Move/rotate-only (no mixing) search: every overlap counts as solid. */
function searchPlainWin(level, start, solT, sim, oracle, rng) {
  const mode = 'allSolid';
  let tried = 0;
  const test = (t) => {
    tried++;
    if (!oracle(t, { mode })) return false;
    return sim({ transforms: t, mode }).success;
  };
  const F = frameOf(level);
  const r = level.ball.r;
  const movable = level.objects.filter((o) => o.role === 'movable');
  // Targeted: drag each piece (alone, then after one neighbour moved) far in 8 directions.
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const drag = (st, id, dx, dy) => {
    const t = st.get(id);
    st.begin('move', [id]);
    st.setLive(id, { ...st.constrain(id, t.x + dx * F.w, t.y + dy * F.h, t.rot), rot: t.rot });
    st.commit();
  };
  const near = movable.filter((o) => Math.abs(o.x - level.ball.x) < F.w * 0.25);
  /** @type {Map<string, Record<string, any>>} */
  const single = new Map();
  for (const o of near) {
    for (const [dx, dy] of dirs) {
      const st = createLevelState(level);
      drag(st, o.id, dx, dy);
      const snap = st.snapshot();
      single.set(`${o.id}|${dx}|${dy}`, snap);
      if (test(snap)) return { found: true, tried };
    }
  }
  for (const [dx, dy] of dirs) {
    for (const o of near) {
      for (const o2 of near) {
        if (o2 === o || tried > V.searchSingles) continue;
        const st2 = createLevelState(level);
        st2.applyTransforms(single.get(`${o2.id}|${dx}|${dy}`));
        drag(st2, o.id, dx, dy);
        if (test(st2.snapshot())) return { found: true, tried };
      }
    }
  }
  for (let k = 0; k < V.searchPairs; k++) {
    const t = randomConfig(level, rng.fork(`plain${k}`), k % 2 ? start : solT, 0.45);
    if (test(t)) return { found: true, tried };
  }
  void r;
  return { found: false, tried };
}

/** Rotation necessity: rotation-required pieces kept at their start angle, slid over the whole channel area. */
function searchNoRotation(level, solT, sim, oracle) {
  const ids = level.requirements.rotationIds;
  const start = startTransforms(level);
  const F = frameOf(level);
  const r = level.ball.r;
  let tried = 0;
  for (const id of ids) {
    const rot = start[id].rot;
    for (let x = F.x; x <= F.x + F.w; x += r * 0.5) {
      for (const yFrac of [0, 0.25, 0.5, 0.75, 1]) {
        const st = createLevelState(level);
        st.applyTransforms({ ...solT, [id]: { ...start[id] } });
        st.begin('move', [id]);
        st.setLive(id, { ...st.constrain(id, x, F.y + yFrac * F.h, rot), rot });
        st.commit();
        const t = st.snapshot();
        tried++;
        if (oracle(t) && sim({ transforms: t }).success) return { found: true, tried };
      }
    }
  }
  return { found: false, tried };
}

/** Random legal configurations that open a channel must still satisfy every requirement. */
function fuzzLoopholes(level, start, sim, oracle, rng, groups, req) {
  let tried = 0;
  const rotIds = req.rotationIds || [];
  for (let k = 0; k < V.fuzzTrials; k++) {
    const t = randomConfig(level, rng.fork(`fz${k}`), start, V.fuzzP ?? 0.6);
    tried++;
    if (!oracle(t)) continue;
    for (const g of groups) {
      if (oracle(t, { exclude: g }) && sim({ transforms: t, exclude: g }).success) return { found: `without ${g.join('+')}`, tried };
    }
    if (rotIds.length && rotIds.every((id) => Math.abs(t[id].rot - start[id].rot) < ROT_SAME) && sim({ transforms: t }).success) return { found: 'no-rotation', tried };
    if (oracle(t, { mode: 'allSolid' }) && sim({ transforms: t, mode: 'allSolid' }).success) return { found: 'no-mix', tried };
  }
  return { found: null, tried };
}

/** Platform: neither bar alone, nor flat bars, nor the empty cup lets the ball out. */
function platformProofs(level, start, solT, sim, rng) {
  const [g1, g2] = level.requirements.groups;
  const all = [...g1, ...g2];
  const checks = {};
  for (const ex of [g1, g2, all]) {
    if (sim({ transforms: solT, exclude: ex }).success) return { ok: false, why: `platform-unneeded ${ex.join('+')}`, checks };
  }
  for (const dy of [-0.6, 0, 0.6, 1.2]) {
    const t = { ...solT };
    for (const id of all) t[id] = { x: solT[id].x, y: solT[id].y + dy * level.ball.r, rot: start[id].rot };
    if (sim({ transforms: t }).success) return { ok: false, why: 'platform-flat-wins', checks };
  }
  let tried = 0;
  for (let k = 0; k < 24; k++) {
    const t = randomConfig(level, rng.fork(`pf${k}`), k % 2 ? start : solT, 0.7);
    tried++;
    const s = sim({ transforms: t });
    if (!s.success) continue;
    if (sim({ transforms: t, exclude: all }).success) return { ok: false, why: 'cup-bypass', checks };
    if (all.every((id) => Math.abs(t[id].rot - start[id].rot) < ROT_SAME)) return { ok: false, why: 'platform-no-rotation', checks };
  }
  checks.platformFuzz = tried;
  return { ok: true, checks };
}

/** Live movement: no static configuration wins; a timed move does, inside a human-sized window. */
function validateLive(level, solT, sim, rng) {
  const checks = {};
  const id = level.requirements.liveId;
  const { p2 } = level.requirements.poses;
  const start = startTransforms(level);
  const statics = [solT, { ...solT, [id]: p2 }, start];
  for (let k = 0; k < 6; k++) statics.push(randomConfig(level, rng.fork(`lv${k}`), k % 2 ? start : solT, 0.8));
  for (const t of statics) if (sim({ transforms: t }).success) return { ok: false, why: 'live-static-wins', checks };
  const action = level.solution.actions[0];
  const dist = Math.hypot(p2.x - solT[id].x, p2.y - solT[id].y);
  const duration = Math.max(action.duration, dist / (physics.PHYSICS.kinematicMaxSpeed * 0.75));
  const run = (t) => sim({ transforms: solT, actions: [{ objectId: id, t, duration, to: p2 }] }).success;
  const step = 0.2;
  const hits = [];
  const base = sim({ transforms: solT, record: false });
  const horizon = Math.min(6, (base.result.steps ?? 720) * physics.PHYSICS.dt);
  for (let t = 0.2; t <= horizon + 1e-9; t += step) {
    hits.push(run(t));
    const n = hits.length;
    if (n >= 3 && !hits[n - 1] && !hits[n - 2] && hits.some(Boolean)) break;
  }
  let best = [0, -1], cur = -1;
  hits.forEach((h, i) => {
    if (h && cur < 0) cur = i;
    if ((!h || i === hits.length - 1) && cur >= 0) { const end = h ? i : i - 1; if (end - cur > best[1] - best[0]) best = [cur, end]; cur = -1; }
  });
  let lo = 0.2 + best[0] * step, hi = 0.2 + best[1] * step;
  if (best[1] >= best[0]) {
    if (best[0] > 0 && run(lo - step / 2)) lo -= step / 2;
    if (best[1] < hits.length - 1 && run(hi + step / 2)) hi += step / 2;
  }
  const window = best[1] >= best[0] ? hi - lo + step / 2 : 0;
  checks.liveWindow = Math.round(window * 100) / 100;
  if (window < GENERATION.live.minWindow) return { ok: false, why: `live-window ${window.toFixed(2)}s`, checks };
  const tMid = Math.round(((lo + hi) / 2) * 100) / 100;
  action.t = tMid;
  action.duration = Math.round(duration * 100) / 100;
  action.window = [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
  let ok = 0;
  for (let k = 0; k < 4; k++) {
    const dt = rng.fork(`lt${k}`).float(-0.15, 0.15);
    if (sim({ transforms: solT, actions: [{ objectId: id, t: tMid + dt, duration, to: p2 }] }).success) ok++;
  }
  checks.robustness = ok / 4;
  checks.solved = true;
  if (ok < 3) return { ok: false, why: `live-fragile ${ok}/4`, checks };
  return { ok: true, checks };
}

export { solidInputs };
