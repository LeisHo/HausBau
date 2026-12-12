// @ts-check
// Version-1 validator checks: no start overlaps, no over-long movable piece, no low-contrast text over shapes,
// swatch clear of text, and a rolling (not straight-drop) solution trajectory.
// see docs/GENERATION_RULES.md § Version 1
import * as physics from '../physics/world.js';
import { buildWorldForLevel, objectPolygon, regionShapes } from '../rules/judge.js';
import { overlapArea } from '../core/geometry.js';
import { shapeDims, V1_MAX_ASPECT, contrastIds, V1_TEXT_CONTRAST } from './generatorV1.js';

/** Roll requirement on the solution run: time in contact with real geometry (not walls/floor) and horizontal travel while in contact. */
export const V1_ROLL = { minContactTime: 0.3, minTravelR: 1.5 };
/** Gap between swatch and text, in letter widths of that text (Leis item d). */
const LETTER_W = 0.6;

const bbox = (p) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const rectPoly = (b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];

/** @returns {string|null} first failing reason */
export function v1StaticChecks(level) {
  const items = regionShapes(level).map((o) => { const p = objectPolygon(o); return { o, p, bb: bbox(p) }; });
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (hit(a.bb, b.bb) && overlapArea(a.p, b.p) > 0.5) return `start-overlap ${a.o.id}+${b.o.id}`;
    }
  }
  for (const { o } of items) {
    if (o.role !== 'movable' || (level.requirements?.longOk || []).includes(o.id)) continue;
    const d = shapeDims(o.shape);
    if (d.length / d.width > V1_MAX_ASPECT + 1e-6) return `long-piece ${o.id}`;
  }
  for (const t of level.texts || []) {
    if (!t.box || !t.colourId) continue;
    const tb = { x0: t.box.x, y0: t.box.y, x1: t.box.x + t.box.w, y1: t.box.y + t.box.h };
    for (const { o, p, bb } of items) {
      if (!hit(tb, bb)) continue;
      if (contrastIds(t.colourId, o.colourId) >= V1_TEXT_CONTRAST) continue;
      if (overlapArea(p, rectPoly(t.box)) > 0.5) return `text-contrast ${t.id}/${o.id}`;
    }
  }
  const sw = level.composition?.swatchSlot;
  if (sw) {
    for (const t of level.texts || []) {
      if (!t.box || !t.text) continue;
      const g = (t.size || 0) * LETTER_W;
      const dx = Math.max(0, t.box.x - (sw.x + sw.w), sw.x - (t.box.x + t.box.w));
      const dy = Math.max(0, t.box.y - (sw.y + sw.h), sw.y - (t.box.y + t.box.h));
      if (Math.hypot(dx, dy) < g - 0.5) return `swatch-gap ${t.id}`;
    }
  }
  return null;
}

/** Contact time (s) with non-boundary solids and horizontal travel while in such contact, over a static run. */
export function rollMetric(level, transforms) {
  const w = buildWorldForLevel(level, transforms);
  const maxSteps = Math.ceil(w.params.maxTime / w.params.dt);
  let contactTime = 0, travel = 0, px = w.ball.x, turns = 0, lastSign = 0;
  for (let i = 0; i < maxSteps; i++) {
    const s = physics.stepWorld(w);
    const touching = s.contacts.some((c) => c.solidId !== 'wall' && c.solidId !== 'floor');
    const dx = w.ball.x - px;
    px = w.ball.x;
    if (touching) {
      contactTime += w.params.dt;
      travel += Math.abs(dx);
      const sg = Math.abs(dx) > 1e-3 ? Math.sign(dx) : 0;
      if (sg && lastSign && sg !== lastSign) turns++;
      if (sg) lastSign = sg;
    }
    if (w.escaped || w.restTime >= w.params.settleTime) break;
  }
  return { contactTime: Math.round(contactTime * 100) / 100, travel: Math.round(travel), turns };
}
