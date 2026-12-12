// @ts-check
// The ONLY place the runtime touches objective-specific rules (world building, judging, colour of regions/ball).
// Everything else in game/render/ui receives these functions; swap them here when the objective changes.
// see working/agent-notes/runtime.md § HOLD
import { TUNABLES } from '../devpanel/tunables.js';

/**
 * @typedef {Object} RunResult
 * @property {'rest'|'timeout'|'escaped'} outcome
 * @property {{x:number,y:number,vx:number,vy:number}} ball
 * @property {string[]} touchedGels
 * @property {[number,number][]} trajectory
 * @property {number} steps
 * @property {boolean} onFloor
 *
 * @typedef {Object} LiveRun
 * @property {any} world
 * @property {() => {done:boolean, entered:string[], contacts:any[]}} step   one fixed physics step
 * @property {() => RunResult} result
 * @property {(judge:(level:any, r:RunResult)=>{success:boolean}, level:any) => boolean} resume  live levels: true (and the run continues) when it ended only by resting short of a win
 *
 * @typedef {Object} Rules
 * @property {(level:any, transforms:Record<string,{x:number,y:number,rot:number}>) => any} buildWorld
 * @property {(world:any) => LiveRun} createRun
 * @property {(level:any, run:RunResult) => {success:boolean, reason:string, ballColour?:{colourId:string|null, hex:string}, restX?:number}} judge
 * @property {(level:any) => any[]} regionShapes   objects taking part in the overlap arrangement, paint order
 * @property {(shapes:any[]) => {hex:string, colourId:string|null}|null} regionColour   displayed colour of an overlap set
 * @property {(level:any, colour:{hex:string, colourId:string|null}|null) => 'solid'|'passable'} classify
 * @property {(level:any, enteredIds:string[]) => {hex:string}|null} ballColour  colour the ball shows mid-run (null = its own)
 * @property {(run:LiveRun, level:any, transforms:Record<string,{x:number,y:number,rot:number}>, dt:number) => void} syncLive  push moved shapes into the running world as kinematic solids
 * @property {{speed:number, omega:number}} kinematic  caps the physics proxies follow while live
 * @property {number} dt
 * @property {boolean} provisional  true when a dev-only fallback stands in for a missing real module
 */

/**
 * Step-wise run that ends on exactly the conditions `runToRest` uses, so live play and validation agree.
 * @param {any} physics module exporting stepWorld, PHYSICS
 * @param {any} world
 * @returns {LiveRun}
 */
export function createLiveRun(physics, world) {
  const p = world.params || physics.PHYSICS;
  const maxSteps = Math.ceil(p.maxTime / p.dt);
  const b = world.ball;
  /** @type {[number,number][]} */
  const trajectory = [[b.x, b.y]];
  let steps = 0;
  /** @type {'rest'|'timeout'|'escaped'|null} */
  let outcome = null;
  return {
    world,
    step() {
      if (outcome) return { done: true, entered: [], contacts: [] };
      const r = physics.stepWorld(world);
      steps++;
      trajectory.push([b.x, b.y]);
      if (world.escaped) outcome = 'escaped';
      else if (world.restTime >= p.settleTime) outcome = 'rest';
      else if (steps >= maxSteps || world.time >= p.maxTime) outcome = 'timeout';
      return { done: !!outcome, entered: r.gelEntered || r.entered || [], contacts: r.contacts || [] };
    },
    resume(judge, level) {
      if (outcome !== 'rest') return false;
      const won = judge(level, this.result());
      if (won && won.success) return false;
      outcome = null;
      world.restTime = 0;
      return true;
    },
    result() {
      const o = outcome || 'timeout';
      return {
        outcome: o,
        ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy },
        touchedGels: (world.touchedOrder || []).slice(),
        trajectory,
        steps,
        onFloor: o === 'rest' && !!world.walls?.floor && b.y + b.r >= world.height - 2,
      };
    },
  };
}

/** World polygon of a game object at a transform. */
export function objectWorldPolygon(obj, t, segments = 48) {
  if (obj.shape.type === 'circle') {
    const out = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      out.push([t.x + Math.cos(a) * obj.shape.r, t.y + Math.sin(a) * obj.shape.r]);
    }
    return out;
  }
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return obj.shape.points.map(([x, y]) => [t.x + x * c - y * s, t.y + x * s + y * c]);
}

/**
 * Dev-only world builder used when src/rules/judge.js has not landed: each object is solid unless its own colour
 * is the background or target colour; floor at the frame's bottom edge. Ignores overlap regions (the real judge won't).
 */
export const backgroundOf = (level) => level.background ?? level.palette?.background;
export const targetIdsOf = (level) => (level.target?.colourIds ? level.target.colourIds : [level.target?.colourId]).filter(Boolean);

function fallbackBuildWorld(physics, level, transforms) {
  const solids = [];
  const pass = new Set(level.collisionMode === 'allSolid' ? [] : [backgroundOf(level), ...targetIdsOf(level)].filter(Boolean));
  for (const o of level.objects) {
    if (o.role === 'decorative') continue;
    if (o.colourId && pass.has(o.colourId)) continue;
    const t = transforms[o.id] || o;
    if (o.shape.type === 'circle') solids.push({ id: o.id, kind: 'circle', x: t.x, y: t.y, r: o.shape.r });
    else solids.push({ id: o.id, kind: 'polygon', points: objectWorldPolygon(o, t) });
  }
  const f = playFrame(level);
  return physics.createWorld({
    width: level.poster.width, height: f.y + f.h,
    ball: { x: level.ball.x, y: level.ball.y, r: level.ball.r },
    solids, gels: [], walls: { left: true, right: true, floor: true },
  });
}

/**
 * @param {{physics:any, judge?:any, colour?:any}} mods  real modules (judge/colour may be missing during development)
 * @returns {Rules}
 */
export function createRules({ physics, judge, colour }) {
  const resolve = colour && colour.resolveColour;
  const hexOf = (id) => { try { return colour.getColour(id).hex; } catch { return '#888888'; } };
  /** @param {any[]} shapes */
  const regionColour = (shapes) => {
    if (!shapes.length) return null;
    const ids = (blend) => [...new Set(shapes.filter((g) => (g.blend === 'difference') === blend && g.colourId).map((g) => g.colourId))];
    const mix = ids(false), difference = ids(true);
    if (resolve) { const r = resolve({ mix, difference }); return { hex: r.hex, colourId: r.colourId }; }
    const top = shapes[shapes.length - 1];
    return top.colourId ? { hex: hexOf(top.colourId), colourId: top.colourId } : null;
  };
  const hasJudge = !!(judge && judge.buildWorldForLevel && judge.judgeRun);
  return {
    dt: physics.PHYSICS.dt,
    provisional: !hasJudge || !resolve,
    buildWorld: hasJudge ? (level, tr) => { const w = judge.buildWorldForLevel(level, tr); w.builtFrom = tr; return w; } : (level, tr) => fallbackBuildWorld(physics, level, tr),
    createRun: (world) => {
      if (Object.keys(TUNABLES.physics).length) world.params = { ...(world.params || physics.PHYSICS), ...TUNABLES.physics };
      return createLiveRun(physics, world);
    },
    judge: hasJudge
      ? (level, run) => judge.judgeRun(level, run)
      : (level, run) => {
        // DEV-ONLY stand-in until src/rules/judge.js exists: settled on the frame's bottom edge.
        const f = playFrame(level);
        const onBottom = run.ball.y + level.ball.r >= f.y + f.h - 2;
        return { success: run.outcome === 'rest' && onBottom, reason: 'dev-fallback' };
      },
    regionShapes: (level) => (judge && judge.regionShapes ? judge.regionShapes(level) : level.objects),
    regionColour: judge && judge.regionColour ? judge.regionColour : regionColour,
    classify: judge && judge.classifyColour
      ? judge.classifyColour
      : (level, c) => (level.collisionMode !== 'allSolid' && c && c.colourId && (c.colourId === backgroundOf(level) || targetIdsOf(level).includes(c.colourId)) ? 'passable' : 'solid'),
    ballColour: () => null,
    kinematic: { speed: physics.PHYSICS.kinematicMaxSpeed, omega: physics.PHYSICS.kinematicMaxOmega },
    syncLive: (run, level, transforms, dt) => {
      if (hasJudge && judge.syncKinematic && judge.solidInputs) {
        const w = run.world;
        const prev = w.kinPrev || judge.solidInputs(level, w.builtFrom || {});
        w.kinPrev = judge.syncKinematic(w, judge.solidInputs(level, transforms), prev, dt);
        return;
      }
      if (!physics.syncSolids) return;
      const built = hasJudge ? judge.buildWorldForLevel(level, transforms) : fallbackBuildWorld(physics, level, transforms);
      physics.syncSolids(run.world, built.solidInputs || [], dt);
    },
  };
}

/** Make v2 level data usable by the renderer (it reads palette.background/ink/paper). Idempotent. */
export function normaliseLevel(level) {
  const bg = level.background ?? level.palette?.background ?? '#ffffff';
  const pal = level.palette || (level.palette = {});
  if (!pal.background) pal.background = bg;
  if (!pal.paper) pal.paper = bg;
  if (!pal.ink) pal.ink = '#111111';
  if (!level.frame) level.frame = { x: 0, y: 0, w: level.poster.width, h: level.poster.height };
  return level;
}

/** The playable image frame (rev03); whole poster when the level predates it. */
export function playFrame(level) {
  return level.frame || { x: 0, y: 0, w: level.poster.width, h: level.poster.height };
}
