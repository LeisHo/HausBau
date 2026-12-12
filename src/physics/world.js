// @ts-check
// Deterministic, DOM-free ball physics shared by the live game and the level validator.
// Poster units, +y down. One ball (circle) vs convex polygons / circles, side walls and floor.
import { circleIntersectsPolygon } from '../core/geometry.js';

/*
 * KINEMATIC SOLIDS (live movement, levels 26-29; prompt v2 section 5.6)
 *   The ball is the only dynamic body. During a run a solid may be driven from outside as a kinematic body:
 *     setSolidPose(world, id, {x, y, rot}, dt)   rigid polygon/circle solid; moves toward the pose at a CAPPED speed
 *     setSolidGeometry(world, id, input, dt)      replace a solid's geometry (regions, non-rigid changes); jump + implied velocity
 *     syncSolids(world, inputs, dt)               setSolidGeometry for every input id, remove solids no longer listed
 *   Contract:
 *     - Call once per step, before stepWorld; dt = the step duration (normally world.params.dt).
 *     - setSolidPose: pose is the new transform of the solid's ORIGIN (the {x,y,rot} the solid input was built from; give
 *       it as solid.origin, default = vertex mean / circle centre with rot 0). The solid moves from its current pose toward
 *       the target by at most kinematicMaxSpeed*dt (units) and kinematicMaxOmega*dt (rad), swept through the step's
 *       substeps, so it cannot tunnel the ball. Returns {x,y,rot,reached}.
 *     - The solid's implied velocity (translation + rotation about its origin) is used for contacts: the ball is pushed
 *       out of penetration and the contact impulse works on the velocity RELATIVE to the surface, so a rising platform
 *       carries or throws the ball and a sweeping beam pushes it along. Velocity lasts one step (setSolidGeometry: ceil(dt/params.dt) steps).
 *     - setSolidGeometry has no sweep: the caller must keep per-call displacement small (<= kinematicMaxSpeed*dt). Its implied
 *       velocity is translation of the vertex mean, capped at kinematicMaxSpeed.
 *     - createWorld keeps the original inputs as world.solidInputs (what syncSolids wants when mirroring another world).
 *     - The ball is hard-clamped inside the frame walls after every substep, so it can never be squeezed out of the frame.
 *   kinematicMaxSpeed / kinematicMaxOmega are judgement calls (not measured): chosen so one step moves a solid less than
 *   a ball radius for the poster scale in use.
 */

/**
 * @typedef {{dt:number, gravity:number, restitution:number, friction:number, rollingDamping:number,
 *   maxSpeed:number, settleSpeed:number, settleTime:number, maxTime:number, restVelocity:number,
 *   contactMargin:number, solverIterations:number, maxStepFraction:number, maxSubsteps:number,
 *   kinematicMaxSpeed:number, kinematicMaxOmega:number}} PhysicsParams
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
  kinematicMaxSpeed: 900,
  kinematicMaxOmega: 6,
});

/** Fill prepared polygon arrays in place from world points (same vertex count). */
function fillPolygon(s, pts) {
  const n = pts.length;
  const { xs, ys, ex, ey, nx, ny } = s;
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
    nx[i] = 0; ny[i] = 0;
    if (l > 0) {
      let ox = dy / l, oy = -dx / l;
      if (ox * ((xs[i] + xs[j]) / 2 - cx) + oy * ((ys[i] + ys[j]) / 2 - cy) < 0) { ox = -ox; oy = -oy; }
      nx[i] = ox; ny[i] = oy;
    }
  }
  s.minX = minX; s.minY = minY; s.maxX = maxX; s.maxY = maxY;
  s.mx = cx; s.my = cy;
}

/** @param {{id:string, points:[number,number][], origin?:{x:number,y:number,rot?:number}}} s */
function prepPolygon(s) {
  const n = s.points.length;
  const o = { id: s.id, circle: false, n, xs: new Float64Array(n), ys: new Float64Array(n),
    ex: new Float64Array(n), ey: new Float64Array(n), nx: new Float64Array(n), ny: new Float64Array(n),
    minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0, cr: 0, mx: 0, my: 0,
    origin: s.origin || null, kin: null };
  fillPolygon(o, s.points);
  return o;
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
    ex: Float64Array.from(EX), ey: Float64Array.from(EY), nx: null, ny: null, minX, minY, maxX, maxY, cx: 0, cy: 0, cr: 0,
    mx: X.length ? X.reduce((a, b) => a + b, 0) / X.length : 0, my: Y.length ? Y.reduce((a, b) => a + b, 0) / Y.length : 0, origin: null, kin: null };
}

/** @param {SolidInput} s */
function prepSolid(s) {
  if (s.kind === 'region') return prepRegion(s);
  if (s.kind === 'circle') {
    return { id: s.id, circle: true, n: 0, xs: null, ys: null, ex: null, ey: null, nx: null, ny: null,
      minX: s.x - s.r, minY: s.y - s.r, maxX: s.x + s.r, maxY: s.y + s.r, cx: s.x, cy: s.y, cr: s.r,
      mx: s.x, my: s.y, origin: s.origin || null, kin: null };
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
    solidInputs: spec.solids || [],
    gels,
    walls,
    time: 0,
    steps: 0,
    restTime: 0,
    inContact: false,
    escaped: false,
    touchedFlags: new Uint8Array(gels.length),
    touchedOrder: /** @type {string[]} */ ([]),
    moving: /** @type {any[]} */ ([]),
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
    moving: [],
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

/** Push out along n and apply restitution + Coulomb friction impulse, relative to a surface moving at (svx, svy). */
function resolve(ball, nx, ny, depth, p, svx = 0, svy = 0) {
  if (depth > 0) { ball.x += nx * depth; ball.y += ny * depth; }
  if (svx !== 0 || svy !== 0) { ball.vx -= svx; ball.vy -= svy; resolveStatic(ball, nx, ny, p); ball.vx += svx; ball.vy += svy; return; }
  resolveStatic(ball, nx, ny, p);
}

function resolveStatic(ball, nx, ny, p) {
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
  const moving = w.moving;
  let ksp = 0;
  for (let m = 0; m < moving.length; m++) {
    const k = moving[m].kin;
    const sp = Math.hypot(k.vx, k.vy) + Math.abs(k.omega) * k.reach;
    if (sp > ksp) ksp = sp;
  }
  const speed0 = Math.sqrt(ball.vx * ball.vx + (ball.vy + p.gravity * dt) ** 2) + ksp;
  let ns = Math.ceil((speed0 * dt) / (r * p.maxStepFraction));
  ns = ns < 1 ? 1 : ns > p.maxSubsteps ? p.maxSubsteps : ns;
  const sdt = dt / ns;
  const F = w.frame, FL = F.x, FR = F.x + F.w, FB = F.y + F.h;
  let touching = false;
  const solids = w.solids, gels = w.gels, margin = p.contactMargin;

  for (let s = 0; s < ns; s++) {
    for (let m = 0; m < moving.length; m++) kinPlace(moving[m], (s + 1) / ns);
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
        if (sol.kin && sol.kin.active) {
          const k = sol.kin, qx = ball.x - hit.nx * r, qy = ball.y - hit.ny * r;
          resolve(ball, hit.nx, hit.ny, hit.depth, p, k.vx - k.omega * (qy - k.ty), k.vy + k.omega * (qx - k.tx));
        } else resolve(ball, hit.nx, hit.ny, hit.depth, p);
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
    if (w.walls.left && ball.x < FL + r) { ball.x = FL + r; if (ball.vx < 0) ball.vx = 0; }
    if (w.walls.right && ball.x > FR - r) { ball.x = FR - r; if (ball.vx > 0) ball.vx = 0; }
    if (w.walls.floor && ball.y > FB - r) { ball.y = FB - r; if (ball.vy > 0) ball.vy = 0; }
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

  if (moving.length) {
    for (let m = moving.length - 1; m >= 0; m--) {
      const k = moving[m].kin;
      kinPlace(moving[m], 1);
      k.cur = { x: k.to.x, y: k.to.y, rot: k.to.rot };
      if (k.hold > 1) { k.hold--; continue; }
      k.vx = 0; k.vy = 0; k.omega = 0; k.active = false; k.hold = 0;
      moving.splice(m, 1);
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

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function findSolid(world, id) {
  for (let i = 0; i < world.solids.length; i++) if (world.solids[i].id === id) return world.solids[i];
  return null;
}

/** Lazily capture the rigid local geometry of a polygon/circle solid relative to its origin. */
function ensureKin(s) {
  if (s.kin) return s.kin;
  const o = s.origin || { x: s.mx, y: s.my, rot: 0 };
  const rot = o.rot || 0, c = Math.cos(-rot), sn = Math.sin(-rot);
  const toLocal = (px, py) => [(px - o.x) * c - (py - o.y) * sn, (px - o.x) * sn + (py - o.y) * c];
  /** @type {[number,number][]} */
  const local = [];
  let reach = 0;
  if (s.circle) { local.push(toLocal(s.cx, s.cy)); reach = s.cr + Math.hypot(local[0][0], local[0][1]); }
  else for (let i = 0; i < s.n; i++) { const l = toLocal(s.xs[i], s.ys[i]); local.push(l); reach = Math.max(reach, Math.hypot(l[0], l[1])); }
  const cur = { x: o.x, y: o.y, rot };
  s.kin = { local, reach, cur, from: cur, to: cur, tx: o.x, ty: o.y, vx: 0, vy: 0, omega: 0, active: false, hold: 0, rigid: true };
  return s.kin;
}

/** Place the solid at the pose a fraction f of the way from k.from to k.to. */
function kinPlace(s, f) {
  const k = s.kin;
  if (!k.rigid) return;
  const x = k.from.x + (k.to.x - k.from.x) * f, y = k.from.y + (k.to.y - k.from.y) * f;
  const rot = k.from.rot + wrapAngle(k.to.rot - k.from.rot) * f;
  k.tx = x; k.ty = y;
  const c = Math.cos(rot), sn = Math.sin(rot);
  if (s.circle) {
    const l = k.local[0];
    s.cx = x + l[0] * c - l[1] * sn; s.cy = y + l[0] * sn + l[1] * c;
    s.minX = s.cx - s.cr; s.maxX = s.cx + s.cr; s.minY = s.cy - s.cr; s.maxY = s.cy + s.cr;
    return;
  }
  const pts = k.local.map((l) => [x + l[0] * c - l[1] * sn, y + l[0] * sn + l[1] * c]);
  fillPolygon(s, pts);
}

/**
 * Drive a rigid (polygon/circle) solid as a kinematic body toward `pose` (see the header contract).
 * @param {*} world @param {string} id @param {{x:number,y:number,rot?:number}} pose @param {number} [dt]
 * @returns {{x:number,y:number,rot:number,reached:boolean}|null} null if the id is unknown or not rigid
 */
export function setSolidPose(world, id, pose, dt = world.params.dt) {
  const s = findSolid(world, id);
  if (!s || s.region) return null;
  const k = ensureKin(s);
  if (!k.rigid) return null;
  const p = world.params;
  const cur = k.cur;
  let dx = pose.x - cur.x, dy = pose.y - cur.y;
  const d = Math.hypot(dx, dy), maxD = p.kinematicMaxSpeed * dt;
  if (d > maxD) { dx *= maxD / d; dy *= maxD / d; }
  const wantRot = pose.rot === undefined ? cur.rot : pose.rot;
  let dr = wrapAngle(wantRot - cur.rot);
  const maxR = p.kinematicMaxOmega * dt;
  if (Math.abs(dr) > maxR) dr = Math.sign(dr) * maxR;
  const to = { x: cur.x + dx, y: cur.y + dy, rot: cur.rot + dr };
  k.from = cur; k.to = to;
  k.vx = dx / dt; k.vy = dy / dt; k.omega = dr / dt;
  k.hold = 1;
  if (!k.active) { k.active = true; world.moving.push(s); }
  const reached = d <= maxD && Math.abs(wrapAngle(wantRot - cur.rot)) <= maxR;
  return { x: to.x, y: to.y, rot: to.rot, reached };
}

/**
 * Replace a solid's geometry (adds it if the id is new). Implied velocity = translation of the vertex mean over `dt`,
 * capped at kinematicMaxSpeed, applied for ceil(dt/params.dt) steps.
 * @param {*} world @param {SolidInput} input @param {number} [dt]
 */
export function setSolidGeometry(world, input, dt = world.params.dt) {
  const fresh = prepSolid(input);
  const idx = world.solids.findIndex((q) => q.id === input.id);
  if (idx < 0) { world.solids.push(fresh); return; }
  const old = world.solids[idx];
  let vx = (fresh.mx - old.mx) / dt, vy = (fresh.my - old.my) / dt;
  const sp = Math.hypot(vx, vy), cap = world.params.kinematicMaxSpeed;
  if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
  fresh.kin = { local: [], reach: 0, cur: { x: 0, y: 0, rot: 0 }, from: { x: 0, y: 0, rot: 0 }, to: { x: 0, y: 0, rot: 0 },
    tx: fresh.mx, ty: fresh.my, vx, vy, omega: 0, active: sp > 1e-9, hold: Math.max(1, Math.ceil(dt / world.params.dt - 1e-9)), rigid: false };
  world.solids[idx] = fresh;
  if (old.kin && old.kin.active) { const m = world.moving.indexOf(old); if (m >= 0) world.moving.splice(m, 1); }
  if (fresh.kin.active) world.moving.push(fresh);
}

/** setSolidGeometry for every input; solids whose id is no longer listed are removed. */
export function syncSolids(world, inputs, dt = world.params.dt) {
  const keep = new Set(inputs.map((q) => q.id));
  for (let i = world.solids.length - 1; i >= 0; i--) {
    if (!keep.has(world.solids[i].id)) {
      const m = world.moving.indexOf(world.solids[i]);
      if (m >= 0) world.moving.splice(m, 1);
      world.solids.splice(i, 1);
    }
  }
  for (const q of inputs) setSolidGeometry(world, q, dt);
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
