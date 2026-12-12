// @ts-check
// Deterministic, DOM-free ball physics shared by the live game and the level validator.
// Poster units, +y down. One ball (circle) vs convex polygons / circles, side walls and floor.
import { circleIntersectsPolygon } from '../core/geometry.js';

/**
 * @typedef {{dt:number, gravity:number, restitution:number, friction:number, rollingDamping:number,
 *   maxSpeed:number, settleSpeed:number, settleTime:number, maxTime:number, restVelocity:number,
 *   contactMargin:number, solverIterations:number, maxStepFraction:number, maxSubsteps:number}} PhysicsParams
 * @typedef {{id:string, kind:'region', polygons:[number,number][][][]} | {id:string, kind:'polygon', points:[number,number][]} | {id:string, kind:'circle', x:number, y:number, r:number}} SolidInput
 * @typedef {{id:string, polygon:[number,number][], colourId?:string, blend?:string}} GelInput
 * @typedef {{x:number, y:number, vx:number, vy:number}} BallState
 * @typedef {{solidId:string, normal:[number,number], depth:number}} Contact
 */

/** Defaults. maxStepFraction/maxSubsteps: a substep moves the ball at most r*fraction, so thin beams cannot be skipped. */
export const PHYSICS = Object.freeze({
  dt: 1 / 120,
  gravity: 2000,
  restitution: 0.3,
  friction: 0.25,
  rollingDamping: 0.8,
  maxSpeed: 2600,
  settleSpeed: 10,
  settleTime: 0.5,
  maxTime: 20,
  restVelocity: 60,
  contactMargin: 0.25,
  solverIterations: 4,
  maxStepFraction: 0.25,
  maxSubsteps: 16,
});

/** @param {{id:string, points:[number,number][]}} s */
function prepPolygon(s) {
  const pts = s.points, n = pts.length;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  const ex = new Float64Array(n), ey = new Float64Array(n), nx = new Float64Array(n), ny = new Float64Array(n);
  let cx = 0, cy = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    xs[i] = pts[i][0]; ys[i] = pts[i][1];
    cx += xs[i]; cy += ys[i];
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  cx /= n; cy /= n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = xs[j] - xs[i], dy = ys[j] - ys[i];
    const l = Math.hypot(dx, dy);
    ex[i] = dx; ey[i] = dy;
    if (l > 0) {
      let ox = dy / l, oy = -dx / l;
      if (ox * ((xs[i] + xs[j]) / 2 - cx) + oy * ((ys[i] + ys[j]) / 2 - cy) < 0) { ox = -ox; oy = -oy; }
      nx[i] = ox; ny[i] = oy;
    }
  }
  return { id: s.id, circle: false, n, xs, ys, ex, ey, nx, ny, minX, minY, maxX, maxY, cx: 0, cy: 0, cr: 0 };
}

/** Arbitrary multipolygon (non-convex, holes): every ring edge is a collision edge. */
function prepRegion(s) {
  const X = [], Y = [], EX = [], EY = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of s.polygons) {
    for (const ring of poly) {
      let n = ring.length;
      if (n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]) n--;
      if (n < 2) continue;
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        X.push(a[0]); Y.push(a[1]); EX.push(b[0] - a[0]); EY.push(b[1] - a[1]);
        if (a[0] < minX) minX = a[0];
        if (a[0] > maxX) maxX = a[0];
        if (a[1] < minY) minY = a[1];
        if (a[1] > maxY) maxY = a[1];
      }
    }
  }
  return { id: s.id, circle: false, region: true, n: X.length, xs: Float64Array.from(X), ys: Float64Array.from(Y),
    ex: Float64Array.from(EX), ey: Float64Array.from(EY), nx: null, ny: null, minX, minY, maxX, maxY, cx: 0, cy: 0, cr: 0 };
}

/** @param {SolidInput} s */
function prepSolid(s) {
  if (s.kind === 'region') return prepRegion(s);
  if (s.kind === 'circle') {
    return { id: s.id, circle: true, n: 0, xs: null, ys: null, ex: null, ey: null, nx: null, ny: null,
      minX: s.x - s.r, minY: s.y - s.r, maxX: s.x + s.r, maxY: s.y + s.r, cx: s.x, cy: s.y, cr: s.r };
  }
  return prepPolygon(s);
}

/** @param {GelInput} g */
function prepGel(g) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of g.polygon) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return { id: g.id, polygon: g.polygon, minX, minY, maxX, maxY };
}

/**
 * @param {{width:number, height:number, ball:{x:number,y:number,r:number,vx?:number,vy?:number},
 *   solids?:SolidInput[], gels?:GelInput[], passables?:{id:string, polygons:[number,number][][][]}[],
 *   frame?:{x:number,y:number,w:number,h:number}, walls?:{left?:boolean,right?:boolean,floor?:boolean},
 *   params?:Partial<PhysicsParams>}} spec
 */
export function createWorld(spec) {
  const walls = { left: true, right: true, floor: true, ...(spec.walls || {}) };
  const solids = (spec.solids || []).map(prepSolid);
  const gels = (spec.gels || []).map(prepGel);
  const passables = (spec.passables || []).map((q) => prepRegion({ id: q.id, polygons: q.polygons }));
  return {
    width: spec.width,
    height: spec.height,
    frame: spec.frame ? { ...spec.frame } : { x: 0, y: 0, w: spec.width, h: spec.height },
    passables,
    passFlags: new Uint8Array(passables.length),
    passOrder: /** @type {string[]} */ ([]),
    params: /** @type {PhysicsParams} */ ({ ...PHYSICS, ...(spec.params || {}) }),
    ball: { x: spec.ball.x, y: spec.ball.y, r: spec.ball.r, vx: spec.ball.vx || 0, vy: spec.ball.vy || 0 },
    solids,
    gels,
    walls,
    time: 0,
    steps: 0,
    restTime: 0,
    inContact: false,
    escaped: false,
    touchedFlags: new Uint8Array(gels.length),
    touchedOrder: /** @type {string[]} */ ([]),
  };
}

/** Independent copy; immutable prepared geometry is shared. */
export function cloneWorld(w) {
  return {
    ...w,
    params: { ...w.params },
    ball: { ...w.ball },
    walls: { ...w.walls },
    frame: { ...w.frame },
    touchedFlags: new Uint8Array(w.touchedFlags),
    touchedOrder: w.touchedOrder.slice(),
    passFlags: new Uint8Array(w.passFlags),
    passOrder: w.passOrder.slice(),
  };
}

/** Full simulation-state snapshot (ball plus timers and gel touches). */
export function snapshotBall(w) {
  const b = w.ball;
  return { x: b.x, y: b.y, vx: b.vx, vy: b.vy, time: w.time, steps: w.steps, restTime: w.restTime,
    inContact: w.inContact, escaped: w.escaped, touched: w.touchedOrder.slice(), passed: w.passOrder.slice() };
}

export function restoreBall(w, s) {
  const b = w.ball;
  b.x = s.x; b.y = s.y; b.vx = s.vx; b.vy = s.vy;
  w.time = s.time; w.steps = s.steps; w.restTime = s.restTime;
  w.inContact = s.inContact; w.escaped = s.escaped;
  w.touchedOrder = s.touched.slice();
  w.passOrder = (s.passed || []).slice();
  w.passFlags.fill(0);
  for (const id of w.passOrder) {
    const i = w.passables.findIndex((g) => g.id === id);
    if (i >= 0) w.passFlags[i] = 1;
  }
  w.touchedFlags.fill(0);
  for (const id of w.touchedOrder) {
    const i = w.gels.findIndex((g) => g.id === id);
    if (i >= 0) w.touchedFlags[i] = 1;
  }
}

// Scratch result of a collision query (avoids per-call allocation in the hot loop).
const hit = { nx: 0, ny: 0, depth: 0 };

/** Circle (bx,by,r) vs prepared solid. Fills `hit`; true if within r + margin. */
function collide(s, bx, by, r, margin) {
  if (bx + r + margin < s.minX || bx - r - margin > s.maxX || by + r + margin < s.minY || by - r - margin > s.maxY) return false;
  if (s.circle) {
    const dx = bx - s.cx, dy = by - s.cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= r + s.cr + margin) return false;
    if (d < 1e-9) { hit.nx = 0; hit.ny = -1; } else { hit.nx = dx / d; hit.ny = dy / d; }
    hit.depth = r + s.cr - d;
    return true;
  }
  if (s.region) return collideRegion(s, bx, by, r, margin);
  const { n, xs, ys, ex, ey, nx, ny } = s;
  let maxd = -Infinity, maxi = 0, best = Infinity, qx = 0, qy = 0;
  for (let i = 0; i < n; i++) {
    const px = bx - xs[i], py = by - ys[i];
    const d = px * nx[i] + py * ny[i];
    if (d > maxd) { maxd = d; maxi = i; }
    const l2 = ex[i] * ex[i] + ey[i] * ey[i];
    let t = l2 > 0 ? (px * ex[i] + py * ey[i]) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const rx = xs[i] + ex[i] * t, ry = ys[i] + ey[i] * t;
    const d2 = (bx - rx) * (bx - rx) + (by - ry) * (by - ry);
    if (d2 < best) { best = d2; qx = rx; qy = ry; }
  }
  if (maxd <= 0) { hit.nx = nx[maxi]; hit.ny = ny[maxi]; hit.depth = r - maxd; return true; }
  const dist = Math.sqrt(best);
  if (dist >= r + margin) return false;
  if (dist < 1e-9) { hit.nx = nx[maxi]; hit.ny = ny[maxi]; } else { hit.nx = (bx - qx) / dist; hit.ny = (by - qy) / dist; }
  hit.depth = r - dist;
  return true;
}

/** Circle vs region edges; even-odd inside test over all rings so the push-out side is right. */
function collideRegion(s, bx, by, r, margin) {
  const { n, xs, ys, ex, ey } = s;
  let best = Infinity, qx = 0, qy = 0, odd = false;
  for (let i = 0; i < n; i++) {
    const ax = xs[i], ay = ys[i], dx = ex[i], dy = ey[i];
    if ((ay > by) !== (ay + dy > by) && bx < ax + ((by - ay) * dx) / dy) odd = !odd;
    const px = bx - ax, py = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? (px * dx + py * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const rx = ax + dx * t, ry = ay + dy * t;
    const d2 = (bx - rx) * (bx - rx) + (by - ry) * (by - ry);
    if (d2 < best) { best = d2; qx = rx; qy = ry; }
  }
  const dist = Math.sqrt(best);
  if (odd) {
    if (dist < 1e-9) { hit.nx = 0; hit.ny = -1; } else { hit.nx = (qx - bx) / dist; hit.ny = (qy - by) / dist; }
    hit.depth = r + dist;
    return true;
  }
  if (dist >= r + margin) return false;
  if (dist < 1e-9) { hit.nx = 0; hit.ny = -1; } else { hit.nx = (bx - qx) / dist; hit.ny = (by - qy) / dist; }
  hit.depth = r - dist;
  return true;
}

/** Push out along n and apply restitution + Coulomb friction impulse. */
function resolve(ball, nx, ny, depth, p) {
  if (depth > 0) { ball.x += nx * depth; ball.y += ny * depth; }
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn >= 0) return;
  const e = -vn > p.restVelocity ? p.restitution : 0;
  const jn = -(1 + e) * vn;
  ball.vx += nx * jn; ball.vy += ny * jn;
  const tx = -ny, ty = nx;
  const vt = ball.vx * tx + ball.vy * ty;
  const red = p.friction * jn;
  const dv = vt < -red ? -red : vt > red ? red : vt;
  ball.vx -= tx * dv; ball.vy -= ty * dv;
}

function note(list, id, nx, ny, depth) {
  for (const c of list) {
    if (c.solidId === id) { if (depth > c.depth) { c.depth = depth; c.normal = [nx, ny]; } return; }
  }
  list.push({ solidId: id, normal: [nx, ny], depth });
}

/** One fixed step. @param {*} w @param {Contact[]|null} out */
function advance(w, out) {
  const p = w.params, ball = w.ball, r = ball.r, dt = p.dt;
  const speed0 = Math.sqrt(ball.vx * ball.vx + (ball.vy + p.gravity * dt) ** 2);
  let ns = Math.ceil((speed0 * dt) / (r * p.maxStepFraction));
  ns = ns < 1 ? 1 : ns > p.maxSubsteps ? p.maxSubsteps : ns;
  const sdt = dt / ns;
  const F = w.frame, FL = F.x, FR = F.x + F.w, FB = F.y + F.h;
  let touching = false;
  const solids = w.solids, gels = w.gels, margin = p.contactMargin;

  for (let s = 0; s < ns; s++) {
    ball.vy += p.gravity * sdt;
    const sp = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (sp > p.maxSpeed) { const k = p.maxSpeed / sp; ball.vx *= k; ball.vy *= k; }
    ball.x += ball.vx * sdt;
    ball.y += ball.vy * sdt;

    let subTouch = false;
    for (let it = 0; it < p.solverIterations; it++) {
      let pen = false;
      for (let i = 0; i < solids.length; i++) {
        const sol = solids[i];
        if (!collide(sol, ball.x, ball.y, r, margin)) continue;
        subTouch = true;
        if (hit.depth > 0.01) pen = true;
        if (out) note(out, sol.id, hit.nx, hit.ny, hit.depth);
        resolve(ball, hit.nx, hit.ny, hit.depth, p);
      }
      if (w.walls.left && ball.x - r < FL + margin) {
        subTouch = true; const d = r - (ball.x - FL);
        if (d > 0.01) pen = true;
        if (out) note(out, 'wall', 1, 0, d);
        resolve(ball, 1, 0, d, p);
      }
      if (w.walls.right && ball.x + r > FR - margin) {
        subTouch = true; const d = ball.x + r - FR;
        if (d > 0.01) pen = true;
        if (out) note(out, 'wall', -1, 0, d);
        resolve(ball, -1, 0, d, p);
      }
      if (w.walls.floor && ball.y + r > FB - margin) {
        subTouch = true; const d = ball.y + r - FB;
        if (d > 0.01) pen = true;
        if (out) note(out, 'floor', 0, -1, d);
        resolve(ball, 0, -1, d, p);
      }
      if (!pen) break;
    }
    if (subTouch) {
      touching = true;
      const k = 1 - p.rollingDamping * sdt;
      ball.vx *= k; ball.vy *= k;
    }

    for (let g = 0; g < gels.length; g++) {
      if (w.touchedFlags[g]) continue;
      const gel = gels[g];
      if (ball.x + r < gel.minX || ball.x - r > gel.maxX || ball.y + r < gel.minY || ball.y - r > gel.maxY) continue;
      if (circleIntersectsPolygon(ball.x, ball.y, r, gel.polygon)) {
        w.touchedFlags[g] = 1;
        w.touchedOrder.push(gel.id);
      }
    }
    for (let g = 0; g < w.passables.length; g++) {
      if (w.passFlags[g]) continue;
      if (collide(w.passables[g], ball.x, ball.y, r, 0)) {
        w.passFlags[g] = 1;
        w.passOrder.push(w.passables[g].id);
      }
    }
  }

  w.time += dt;
  w.steps++;
  w.inContact = touching;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  w.restTime = touching && speed < p.settleSpeed ? w.restTime + dt : 0;
  if (!(ball.x + ball.y + ball.vx + ball.vy === ball.x + ball.y + ball.vx + ball.vy) ||
      ball.x < FL - r || ball.x > FR + r || (!w.walls.floor && ball.y > FB + r)) w.escaped = true;
}

/**
 * One fixed step; mutates world.ball.
 * @returns {{contacts: Contact[], gelEntered: string[]}}
 */
export function stepWorld(world) {
  const before = world.touchedOrder.length, pBefore = world.passOrder.length;
  /** @type {Contact[]} */
  const contacts = [];
  advance(world, contacts);
  return { contacts, gelEntered: world.touchedOrder.slice(before), passableEntered: world.passOrder.slice(pBefore) };
}

/**
 * Run until rest / timeout / escape. Mutates the world (clone first to keep it).
 * @param {*} world
 * @param {{maxSteps?:number, record?:boolean, recordEvery?:number}} [opts]
 * @returns {{outcome:'rest'|'timeout'|'escaped', ball:BallState, touchedGels:string[], trajectory:[number,number][], steps:number, onFloor:boolean}}
 */
export function runToRest(world, opts = {}) {
  const p = world.params, b = world.ball;
  const maxSteps = opts.maxSteps ?? Math.ceil(p.maxTime / p.dt);
  const every = Math.max(1, opts.recordEvery ?? 1);
  /** @type {[number,number][]} */
  const trajectory = [];
  if (opts.record) trajectory.push([b.x, b.y]);
  /** @type {'rest'|'timeout'|'escaped'} */
  let outcome = 'timeout';
  let n = 0;
  while (n < maxSteps && world.time < p.maxTime) {
    advance(world, null);
    n++;
    if (opts.record && n % every === 0) trajectory.push([b.x, b.y]);
    if (world.escaped) { outcome = 'escaped'; break; }
    if (world.restTime >= p.settleTime) { outcome = 'rest'; break; }
  }
  if (opts.record && n % every !== 0) trajectory.push([b.x, b.y]);
  return {
    outcome,
    ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy },
    touchedGels: world.touchedOrder.slice(),
    touchedPassables: world.passOrder.slice(),
    trajectory,
    steps: n,
    onFloor: outcome === 'rest' && world.walls.floor && b.y + b.r >= world.frame.y + world.frame.h - 2,
  };
}
