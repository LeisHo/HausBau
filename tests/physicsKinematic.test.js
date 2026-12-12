// @ts-check
import { describe, it, expect } from 'vitest';
import { PHYSICS, createWorld, stepWorld, setSolidPose, setSolidGeometry, syncSolids } from '../src/physics/world.js';
import { rotatedRectPolygon, rectPolygon } from '../src/core/geometry.js';

const W = 1200, H = 900, R = 36, DT = PHYSICS.dt;
const beam = (id, cx, cy, len, th, rot = 0) => ({ id, kind: 'polygon', points: rotatedRectPolygon(cx, cy, len, th, rot), origin: { x: cx, y: cy, rot } });
const world = (solids, ball = { x: 600, y: 100, r: R }) => createWorld({ width: W, height: H, ball, solids });
const minXOf = (w, id) => w.solids.find((s) => s.id === id).minX;
const maxXOf = (w, id) => w.solids.find((s) => s.id === id).maxX;

describe('kinematic solids', () => {
  it('moves at no more than kinematicMaxSpeed regardless of how far the target is', () => {
    const w = world([beam('b', 300, 600, 200, 20)]);
    const x0 = minXOf(w, 'b');
    for (let i = 0; i < 60; i++) { setSolidPose(w, 'b', { x: 5000, y: 600, rot: 0 }); stepWorld(w); }
    const moved = minXOf(w, 'b') - x0;
    expect(moved).toBeCloseTo(PHYSICS.kinematicMaxSpeed * DT * 60, 6);
  });

  it('reports reached once the pose is within one capped step, and stops there', () => {
    const w = world([beam('b', 300, 600, 200, 20)]);
    let r = null;
    for (let i = 0; i < 20; i++) { r = setSolidPose(w, 'b', { x: 330, y: 600, rot: 0 }); stepWorld(w); }
    expect(r && r.reached).toBe(true);
    expect(minXOf(w, 'b')).toBeCloseTo(330 - 100, 6);
  });

  it('caps rotation speed and takes the short way round', () => {
    const w = world([beam('b', 300, 600, 200, 20)]);
    let r = null;
    for (let i = 0; i < 12; i++) { r = setSolidPose(w, 'b', { x: 300, y: 600, rot: -3.0 }); stepWorld(w); }
    expect(r.rot).toBeCloseTo(-PHYSICS.kinematicMaxOmega * DT * 12, 6);
  });

  it('a rising platform carries the resting ball up without penetration', () => {
    const w = world([beam('p', 600, 700, 400, 20)], { x: 600, y: 640, r: R });
    for (let i = 0; i < 120; i++) stepWorld(w);
    const yRest = w.ball.y;
    expect(yRest).toBeCloseTo(700 - 10 - R, 0);
    let worst = 0, fastest = 0;
    for (let i = 0; i < 180; i++) {
      setSolidPose(w, 'p', { x: 600, y: 300, rot: 0 });
      stepWorld(w);
      const top = w.solids[0].minY;
      worst = Math.max(worst, w.ball.y + R - top);
      fastest = Math.min(fastest, w.ball.vy);
    }
    expect(w.ball.y).toBeLessThan(yRest - 200);
    expect(worst).toBeLessThan(2);
    expect(fastest).toBeLessThan(-800);
  });

  it('a sweeping beam pushes the ball ahead of it and never passes through (no tunnelling)', () => {
    const w = world([beam('v', 200, 780, 6, 200, 0)], { x: 500, y: 100, r: R });
    for (let i = 0; i < 200; i++) stepWorld(w);
    expect(w.ball.y).toBeGreaterThan(H - R - 2);
    for (let i = 0; i < 240 && w.ball.x < W - 2 * R; i++) {
      setSolidPose(w, 'v', { x: 1100, y: 780, rot: 0 });
      stepWorld(w);
      expect(w.ball.x - R).toBeGreaterThan(maxXOf(w, 'v') - 3);
    }
    expect(w.ball.x).toBeGreaterThan(900);
  });

  it('cannot squeeze the ball out of the frame between a sweeping beam and the wall', () => {
    const w = world([beam('v', 800, 780, 40, 200, 0)], { x: 1100, y: 100, r: R });
    for (let i = 0; i < 200; i++) stepWorld(w);
    for (let i = 0; i < 600; i++) {
      setSolidPose(w, 'v', { x: 1190, y: 780, rot: 0 });
      stepWorld(w);
      expect(w.escaped).toBe(false);
      expect(w.ball.x).toBeLessThanOrEqual(W - R + 1e-9);
      expect(w.ball.y).toBeLessThanOrEqual(H - R + 1e-9);
      expect(Number.isFinite(w.ball.x + w.ball.y)).toBe(true);
    }
  });

  it('kinematic runs are deterministic', () => {
    const run = () => {
      const w = world([beam('p', 600, 700, 400, 20)], { x: 600, y: 300, r: R });
      for (let i = 0; i < 300; i++) { setSolidPose(w, 'p', { x: 600 + Math.sin(i / 20) * 200, y: 650, rot: Math.sin(i / 30) * 0.3 }); stepWorld(w); }
      return [w.ball.x, w.ball.y, w.ball.vx, w.ball.vy];
    };
    expect(run()).toEqual(run());
  });

  it('unknown or non-rigid ids are refused by setSolidPose', () => {
    const w = world([{ id: 'r', kind: 'region', polygons: [[rectPolygon(100, 600, 300, 20)]] }]);
    expect(setSolidPose(w, 'nope', { x: 0, y: 0 })).toBeNull();
    expect(setSolidPose(w, 'r', { x: 0, y: 0 })).toBeNull();
  });

  it('setSolidGeometry transfers implied velocity from a replaced region', () => {
    const reg = (y) => ({ id: 'g', kind: 'region', polygons: [[rectPolygon(400, y, 400, 20)]] });
    const w = world([reg(700)], { x: 600, y: 650, r: R });
    for (let i = 0; i < 120; i++) stepWorld(w);
    const y0 = w.ball.y;
    for (let i = 1; i <= 120; i++) { setSolidGeometry(w, reg(700 - i * 4)); stepWorld(w); }
    expect(w.ball.y).toBeLessThan(y0 - 400);
    expect(w.ball.y + R).toBeLessThan(700 - 480 + 4);
  });

  it('syncSolids adds, replaces and removes by id', () => {
    const w = world([beam('a', 300, 600, 100, 20), beam('b', 700, 600, 100, 20)]);
    syncSolids(w, [beam('b', 720, 600, 100, 20), beam('c', 100, 300, 50, 10)]);
    expect(w.solids.map((s) => s.id).sort()).toEqual(['b', 'c']);
    expect(w.solids.find((s) => s.id === 'b').minX).toBeCloseTo(670, 6);
  });
});
