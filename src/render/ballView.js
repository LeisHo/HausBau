// @ts-check
// The ball: styled per poster, but its outer edge is always exactly the collision radius.
import * as THREE from 'three';
import { contrastHex } from './colourUtil.js';

const Z = 700;
const SEG = 96;

/**
 * @param {{group:THREE.Group, level:any, hex:(id:string|null)=>string}} o
 */
export function createBallView(o) {
  const { level } = o;
  const r = level.ball.r;
  const ink = o.hex(level.palette.ink);
  const paper = o.hex(level.palette.paper);
  const bg = o.hex(level.palette.background);
  const edge = contrastHex(ink, bg) >= 3 ? ink : paper;
  const ALIAS = { 'ring-dot': 'target', halved: 'split' };
  const raw = level.ball.styleId || level.style?.ballStyle || 'solid';
  const style = ALIAS[raw] || raw;

  const root = new THREE.Group();
  root.renderOrder = Z;
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, side: THREE.DoubleSide });

  const fillMat = mat(style === 'ring' ? paper : edge);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r, SEG), fillMat);
  fill.renderOrder = Z;
  root.add(fill);

  /** @type {THREE.Mesh|null} */
  let ring = null;
  /** @type {THREE.Mesh|null} */
  let core = null;
  const ringW = Math.max(r * 0.16, 1);
  if (style === 'ring' || style === 'target') {
    ring = new THREE.Mesh(new THREE.RingGeometry(r - ringW, r, SEG), mat(edge));
    ring.renderOrder = Z + 1;
    root.add(ring);
  }
  if (style === 'target') {
    core = new THREE.Mesh(new THREE.CircleGeometry(r * 0.34, SEG), mat(edge));
    core.renderOrder = Z + 2;
    root.add(core);
  }
  if (style === 'split') {
    const half = new THREE.Mesh(new THREE.CircleGeometry(r, SEG, 0, Math.PI), mat(paper));
    half.renderOrder = Z + 1;
    root.add(half);
    ring = new THREE.Mesh(new THREE.RingGeometry(r - ringW * 0.6, r, SEG), mat(edge));
    ring.renderOrder = Z + 2;
    root.add(ring);
  }
  o.group.add(root);
  const styleRing = !!ring;

  const baseFill = fillMat.color.clone();
  return {
    root,
    radius: r,
    setPose(x, y) { root.position.set(x, y, 0); },
    /** Show a carried colour (null = the poster's resting ball style). Edge ring keeps the radius readable. */
    setColour(hex) {
      if (!hex) { fillMat.color.copy(baseFill); if (ring) ring.visible = styleRing; return; }
      fillMat.color.set(hex);
      if (!ring) {
        ring = new THREE.Mesh(new THREE.RingGeometry(r - ringW * 0.5, r, SEG), mat(contrastHex(hex, bg) < 1.6 ? edge : hex));
        ring.renderOrder = Z + 1;
        root.add(ring);
      }
      ring.visible = contrastHex(hex, bg) < 1.6;
      if (core) core.visible = false;
    },
    reset() { this.setColour(null); if (core) core.visible = true; },
  };
}
