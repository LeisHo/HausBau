import { describe, it, expect } from 'vitest';
import { PHYSICS, createWorld, stepWorld, runToRest, cloneWorld, snapshotBall, restoreBall } from '../src/physics/world.js';
import { rotatedRectPolygon, rectPolygon } from '../src/core/geometry.js';

const W = 1200, H = 900, R = 36;
const beam = (id, cx, cy, len, rot, th = 14) => ({ id, kind: 'polygon', points: rotatedRectPolygon(cx, cy, len, th, rot) });
const make = (over = {}) => createWorld({ width: W, height: H, ball: { x: 600, y: 100, r: R }, ...over });

describe('physics world', () => {
  it('free fall lands on the floor and rests', () => {
    const res = runToRest(make());
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(true);
    expect(res.ball.y).toBeCloseTo(H - R, 0);
    expect(res.ball.x).toBeCloseTo(600, 3);
  });

  it('bounces decay', () => {
    const w = make();
    const peaks = [];
    let prevVy = 0;
    for (let i = 0; i < 1500; i++) {
      stepWorld(w);
      if (prevVy < 0 && w.ball.vy >= 0) peaks.push(w.ball.y);
      prevVy = w.ball.vy;
    }
    expect(peaks.length).toBeGreaterThanOrEqual(2);
    const heights = peaks.map((y) => H - R - y);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeLessThan(heights[i - 1]);
  });

  it('rolls down a 30 degree ramp and off its end', () => {
    const rot = Math.PI / 6;
    const w = make({ ball: { x: 330, y: 250, r: R }, solids: [beam('ramp', 500, 500, 500, rot)] });
    let hitRamp = false;
    for (let i = 0; i < 4000 && !w.escaped; i++) {
      const { contacts } = stepWorld(w);
      if (contacts.some((c) => c.solidId === 'ramp')) hitRamp = true;
      if (w.restTime >= w.params.settleTime) break;
    }
    expect(hitRamp).toBe(true);
    const rampEnd = 500 + 250 * Math.cos(rot);
    expect(w.ball.x).toBeGreaterThan(rampEnd);
    expect(w.ball.y).toBeCloseTo(H - R, 0);
  });

  it('funnelled between two angled beams the ball wedges between them', () => {
    const w = make({
      ball: { x: 560, y: 100, r: R },
      solids: [beam('a', 450, 400, 300, 0.5), beam('b', 750, 400, 300, -0.5)],
    });
    const res = runToRest(w);
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(false);
    expect(res.ball.x).toBeGreaterThan(560);
    expect(res.ball.x).toBeLessThan(640);
    expect(res.ball.y).toBeLessThan(H - 3 * R);
  });

  it('does not tunnel through a 14-unit beam at max speed', () => {
    for (const vx of [0, 300, -900, 1800]) {
      for (const ang of [0, 0.4, -0.7]) {
        const w = make({
          ball: { x: 600, y: 60, r: R, vx, vy: PHYSICS.maxSpeed },
          solids: [beam('b', 600, 500, 2000, ang)],
          walls: { left: false, right: false, floor: true },
        });
        const res = runToRest(w, { record: true, maxSteps: 60 });
        // beam centre line at ball x must stay below the ball centre
        for (const [x, y] of res.trajectory) {
          const cy = 500 + (x - 600) * Math.tan(ang);
          expect(y).toBeLessThan(cy);
        }
      }
    }
  });

  it('substepping is what prevents tunnelling of a thin beam at extreme speed', () => {
    const thin = { id: 't', kind: 'polygon', points: rectPolygon(0, 399, 1200, 2) };
    // sweep start heights so some phase straddles the beam between two single-substep positions
    const run = (params) => {
      let tunnelled = 0;
      for (let y0 = 60; y0 < 90; y0 += 1) {
        const w = createWorld({
          width: W, height: H, ball: { x: 600, y: y0, r: 10, vy: 3500 }, solids: [thin],
          walls: { left: true, right: true, floor: false }, params: { maxSpeed: 4000, ...params },
        });
        if (runToRest(w, { record: true, maxSteps: 40 }).trajectory.some(([, y]) => y > 401)) tunnelled++;
      }
      return tunnelled;
    };
    expect(run({ maxSubsteps: 1 })).toBeGreaterThan(0);
    expect(run({})).toBe(0);
  });

  it('ball resting on a horizontal beam reports rest with onFloor=false', () => {
    const w = make({ solids: [beam('b', 600, 500, 400, 0)] });
    const res = runToRest(w);
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(false);
    expect(res.ball.y).toBeCloseTo(500 - 7 - R, 0);
  });

  it('walls contain the ball and stop it', () => {
    for (const vx of [-2000, 2000]) {
      const w = make({ ball: { x: 600, y: 100, r: R, vx } });
      const res = runToRest(w, { record: true });
      expect(res.outcome).toBe('rest');
      for (const [x] of res.trajectory) {
        expect(x).toBeGreaterThanOrEqual(R - 1e-6);
        expect(x).toBeLessThanOrEqual(W - R + 1e-6);
      }
    }
  });

  it('escapes through an open side', () => {
    const w = make({ ball: { x: 600, y: 100, r: R, vx: 1500 }, walls: { left: true, right: false, floor: true } });
    expect(runToRest(w).outcome).toBe('escaped');
  });

  it('reports gel touches in first-touch order, once only', () => {
    const gel = (id, y) => ({ id, polygon: rectPolygon(500, y, 200, 40), colourId: 'c' + id, blend: 'full' });
    const w = make({ gels: [gel('low', 600), gel('high', 300), gel('never', 0)].map((g, i) => (i === 2 ? { ...g, polygon: rectPolygon(0, 800, 50, 20) } : g)) });
    const entered = [];
    for (let i = 0; i < 900; i++) entered.push(...stepWorld(w).gelEntered);
    expect(entered).toEqual(['high', 'low']);
    const res = runToRest(cloneWorld(make({ gels: w.gels.map((g) => ({ id: g.id, polygon: g.polygon })) })));
    expect(res.touchedGels).toEqual(['high', 'low']);
  });

  it('ball starting above y=0 enters the poster', () => {
    const w = make({ ball: { x: 600, y: -200, r: R }, gels: [{ id: 'g', polygon: rectPolygon(500, 100, 200, 50) }] });
    const res = runToRest(w);
    expect(res.outcome).toBe('rest');
    expect(res.touchedGels).toEqual(['g']);
  });

  it('is deterministic (byte-identical trajectories)', () => {
    const spec = {
      ball: { x: 310, y: -50, r: R },
      solids: [beam('a', 450, 400, 300, 0.5), beam('b', 750, 600, 300, -0.3), { id: 'c', kind: 'circle', x: 300, y: 700, r: 60 }],
    };
    const a = runToRest(make(spec), { record: true });
    const b = runToRest(make(spec), { record: true });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.trajectory.length).toBeGreaterThan(10);
  });

  it('snapshot/restore replays identically', () => {
    const w = make({ solids: [beam('a', 600, 400, 300, 0.3)], gels: [{ id: 'g', polygon: rectPolygon(500, 150, 200, 40) }] });
    for (let i = 0; i < 50; i++) stepWorld(w);
    const snap = snapshotBall(w);
    const first = runToRest(w, { record: true });
    restoreBall(w, snap);
    const second = runToRest(w, { record: true });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('benchmark: 20 s simulation, 10 solids, 6 gels', () => {
    const solids = [];
    for (let i = 0; i < 10; i++) solids.push(beam('s' + i, 150 + i * 100, 300 + (i % 3) * 120, 160, (i % 2 ? 0.6 : -0.6)));
    const gels = [];
    for (let i = 0; i < 6; i++) gels.push({ id: 'g' + i, polygon: rectPolygon(80 + i * 180, 150 + (i % 2) * 300, 150, 60) });
    const spec = { ball: { x: 140, y: -40, r: R }, solids, gels, params: { settleTime: 1e9 } };
    const N = 20;
    runToRest(make(spec));
    const t0 = performance.now();
    let steps = 0;
    for (let i = 0; i < N; i++) steps += runToRest(make(spec)).steps;
    const ms = (performance.now() - t0) / N;
    console.log(`physics bench: ${ms.toFixed(3)} ms per simulation (${(steps / N).toFixed(0)} steps)`);
    expect(steps / N).toBeGreaterThan(2000);
    expect(ms).toBeLessThan(25);
  });
});

const ring = (x, y, w, h) => rectPolygon(x, y, w, h);
const region = (id, ...polys) => ({ id, kind: 'region', polygons: polys });

describe('physics regions', () => {
  it('ball falls through a gap in a non-convex band and rests on the floor', () => {
    // band y 400..440 with a 120-wide gap at x 540..660 (a C-shaped union of two slabs)
    const left = [ring(0, 400, 540, 40)], right = [ring(660, 400, 540, 40)];
    const w = make({ solids: [region('band', left, right)] });
    const res = runToRest(w);
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(true);
  });

  it('ball blocked by a U-shaped region rests inside the U', () => {
    const U = [[[500, 400], [520, 400], [520, 560], [680, 560], [680, 400], [700, 400], [700, 580], [500, 580]]];
    const res = runToRest(make({ solids: [region('u', U)] }));
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(false);
    expect(res.ball.x).toBeGreaterThan(520 + R - 1);
    expect(res.ball.x).toBeLessThan(680 - R + 1);
    expect(res.ball.y).toBeCloseTo(560 - R, 0);
  });

  it('annulus: a ball inside the hole stays in it and rests on the inner floor; outside it rests on the ring', () => {
    const annulus = [ring(400, 300, 400, 400), ring(500, 400, 200, 200)];
    const inside = runToRest(make({ ball: { x: 600, y: 450, r: R }, solids: [region('a', annulus)] }));
    expect(inside.outcome).toBe('rest');
    expect(inside.ball.y).toBeCloseTo(600 - R, 0);
    expect(inside.ball.x).toBeCloseTo(600, 0);
    const outside = runToRest(make({ ball: { x: 430, y: 100, r: R }, solids: [region('a', annulus)] }));
    expect(outside.onFloor).toBe(false);
    expect(outside.ball.y).toBeCloseTo(300 - R, 0);
  });

  it('thin diagonal region (10 units) is never tunnelled', () => {
    const th = [[[100, 300], [1100, 560], [1100, 570], [100, 310]]];
    for (const vy of [PHYSICS.maxSpeed, 800]) {
      for (const x of [200, 600, 1000]) {
        const w = make({ ball: { x, y: 60, r: R, vy }, solids: [region('d', th)], walls: { floor: false } });
        const res = runToRest(w, { record: true, maxSteps: 120 });
        for (const [px, py] of res.trajectory) {
          if (px > 1090) continue;
          const cy = 300 + (px - 100) * 0.26 + 5;
          expect(py).toBeLessThan(cy);
        }
      }
    }
  });

  it('frame offset moves walls and floor; onFloor uses the frame bottom', () => {
    const w = make({ width: 1000, height: 1000, ball: { x: 400, y: 100, r: R, vx: -1500 }, frame: { x: 100, y: 50, w: 600, h: 700 } });
    const res = runToRest(w, { record: true });
    expect(res.outcome).toBe('rest');
    expect(res.onFloor).toBe(true);
    expect(res.ball.y).toBeCloseTo(750 - R, 0);
    for (const [x] of res.trajectory) expect(x).toBeGreaterThanOrEqual(100 + R - 1e-6);
  });

  it('passable entry is reported once, in order', () => {
    const passables = [
      { id: 'lo', polygons: [[ring(500, 600, 200, 60)]] },
      { id: 'hi', polygons: [[ring(500, 300, 200, 60)]] },
    ];
    const w = make({ passables });
    const entered = [];
    for (let i = 0; i < 900; i++) entered.push(...stepWorld(w).passableEntered);
    expect(entered).toEqual(['hi', 'lo']);
    const res = runToRest(make({ passables }));
    expect(res.touchedPassables).toEqual(['hi', 'lo']);
  });

  it('region runs are deterministic', () => {
    const spec = { solids: [region('u', [[[500, 400], [520, 400], [520, 560], [680, 560], [680, 400], [700, 400], [700, 580], [500, 580]]])], ball: { x: 560, y: -50, r: R } };
    const a = runToRest(make(spec), { record: true }), b = runToRest(make(spec), { record: true });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('benchmark: 8 regions of ~40 edges, 2400 steps', () => {
    const solids = [];
    for (let k = 0; k < 8; k++) {
      const pts = [];
      const cx = 120 + k * 135, cy = 250 + (k % 3) * 150;
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2, rad = 50 + (i % 2) * 12;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
      }
      solids.push(region('r' + k, [pts]));
    }
    const spec = { ball: { x: 130, y: -40, r: R }, solids, params: { settleTime: 1e9 } };
    runToRest(make(spec));
    const N = 20, t0 = performance.now();
    let steps = 0;
    for (let i = 0; i < N; i++) steps += runToRest(make(spec)).steps;
    const ms = (performance.now() - t0) / N;
    console.log(`region bench: ${ms.toFixed(3)} ms per simulation (${(steps / N).toFixed(0)} steps)`);
    expect(steps / N).toBe(2400);
    expect(ms).toBeLessThan(25);
  });
});
