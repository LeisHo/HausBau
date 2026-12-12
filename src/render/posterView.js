// @ts-check
// One poster as a THREE.Group: background, decor (+print textures), text, gels/overlap regions, solids, marks, ball.
// The group is flipped (scale.y = -1) so every child works directly in poster units with +y down.
import * as THREE from 'three';
import { computeArrangement, colourRegions, createRegionUpdater } from './regions.js';
import { drawTexts, loadPosterFonts } from './textCanvas.js';
import { createBallView } from './ballView.js';
import { createOutline } from './outline.js';
import { objectWorldPolygon } from '../game/rulesAdapter.js';
import { zOrder } from '../game/interaction.js';
import { contrastHex } from './colourUtil.js';
import { disposeTree } from './app3d.js';
import { getGameVersion } from '../core/version.js';

const Z = { bg: 0, misreg: 5, decor: 10, text: 300, rail: 380, gel: 400, solid: 500, mark: 550, swatch: 560, ball: 700, grain: 800 };

const flatMat = (hex, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...extra });

/** polygon-clipping MultiPolygon → ShapeGeometry (closing duplicate points dropped). */
export function multiPolygonGeometry(mp) {
  const shapes = [];
  for (const poly of mp) {
    const ring = (r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
    const outer = ring(poly[0]);
    if (outer.length < 3) continue;
    const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
    for (let i = 1; i < poly.length; i++) s.holes.push(new THREE.Path(ring(poly[i]).map(([x, y]) => new THREE.Vector2(x, y))));
    shapes.push(s);
  }
  return new THREE.ShapeGeometry(shapes, 24);
}

function polyGeometry(points) {
  return new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
}

/** Decor shape → geometry in poster coordinates. */
export function decorGeometry(shape) {
  if (shape.type === 'circle') {
    const g = new THREE.CircleGeometry(shape.r, Math.max(48, Math.min(160, Math.round(shape.r * 0.6))));
    g.translate(shape.cx ?? shape.x, shape.cy ?? shape.y, 0);
    return g;
  }
  if (shape.holes) return multiPolygonGeometry([[shape.points, ...shape.holes]]);
  return polyGeometry(shape.points);
}

// ver 0 only: per-element halftone dots and the original fixed-cell grain (the pre-uniform-print look).
const HALFTONE_FRAG = `
uniform vec3 uColor; uniform float uPitch; uniform float uAngle; uniform float uDot;
varying vec2 vPos;
void main() {
  float c = cos(uAngle), s = sin(uAngle);
  vec2 p = mat2(c, -s, s, c) * vPos / uPitch;
  float d = length(fract(p) - 0.5);
  float aa = fwidth(d) * 0.75;
  float a = 1.0 - smoothstep(uDot - aa, uDot + aa, d);
  if (a <= 0.0) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}`;
const GRAIN_FRAG = `
uniform float uSeed; uniform float uCell; uniform float uAmount;
varying vec2 vPos;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float n = h(floor(vPos / uCell));
  float a = abs(n - 0.5) * 2.0 * uAmount;
  gl_FragColor = vec4(vec3(n > 0.5 ? 1.0 : 0.0), a);
}`;
const POS_VERT = `varying vec2 vPos; void main(){ vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// ver 1: per-poster texture mapping (offset, rotation, scale jitter from the seed) so no two posters share one texture layout.
const PRINT_VERT = `
uniform vec2 uUvOff; uniform float uUvRot; uniform float uUvScale; varying vec2 vPos;
void main(){ float c = cos(uUvRot), s = sin(uUvRot); vPos = (mat2(c, -s, s, c) * position.xy) * uUvScale + uUvOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// Uniform print texture over the whole poster (shapes, type, ball alike). uMode: 0 grain, 1 halftone screen, 2 fibre.
const PRINT_FRAG = `
uniform float uSeed; uniform float uCell; uniform float uAmount; uniform float uMode; uniform float uPitch;
varying vec2 vPos;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float a; vec3 col;
  if (uMode < 0.5) {
    float n = vnoise(vPos / uCell);
    a = abs(n - 0.5) * 2.0 * uAmount; col = vec3(n > 0.5 ? 1.0 : 0.0);
  } else if (uMode < 1.5) {
    float c = 0.7071;
    vec2 p = mat2(c, -c, c, c) * vPos / uPitch;
    float d = length(fract(p) - 0.5);
    float aa = fwidth(d);
    a = (1.0 - smoothstep(0.3 - aa, 0.3 + aa, d)) * uAmount; col = vec3(0.0);
  } else {
    float n = vnoise(vec2(vPos.x / (uCell * 6.0), vPos.y / (uCell * 0.8)));
    a = abs(n - 0.5) * 2.0 * uAmount; col = vec3(n > 0.5 ? 1.0 : 0.0);
  }
  gl_FragColor = vec4(col, a);
}`;

/** Deterministic 0..1 from the i-th 6-hex-digit slice of a seed. */
function seedFrac(hex, i) { return (parseInt(String(hex || '0').slice(i * 6, i * 6 + 6) || '0', 16) % 1000) / 1000; }
function seedFloat(hex) { return (parseInt(String(hex || '0').slice(0, 6), 16) % 1000) / 1000; }

/**
 * @param {{
 *   level:any,
 *   hex:(id:string|null)=>string,
 *   fonts:import('./textCanvas.js').FontResolver,
 *   regionShapes:(level:any)=>any[],
 *   regionColour:(shapes:any[])=>{hex:string, colourId:string|null}|null,
 *   classify:(level:any, colour:any)=>'solid'|'passable',
 * }} o
 */
export function createPosterView(o) {
  const { level } = o;
  // ver >= 1: sharp text + uniform print texture; ver 0 keeps the original per-element look exactly.
  const v1 = (o.version ?? level.version ?? getGameVersion()) >= 1;
  const W = level.poster.width, H = level.poster.height;
  const pal = level.palette;
  const group = new THREE.Group();
  group.scale.set(1, -1, 1);
  const hexOf = (c) => (!c ? o.hex(pal.ink) : String(c).startsWith('#') ? c : o.hex(c));
  const bgHex = o.hex(pal.background);

  // background
  const bg = new THREE.Mesh(polyGeometry([[0, 0], [W, 0], [W, H], [0, H]]), flatMat(bgHex));
  bg.renderOrder = Z.bg;
  group.add(bg);

  // decor
  const styleTexture = level.style?.texture || 'none';
  // ver 1: every poster gets a print texture; a style with none gets one chosen deterministically from the seed.
  const texture = v1 && styleTexture === 'none' ? ['grain', 'halftone', 'misregister'][Math.floor(seedFloat(level.seed) * 3) % 3] : styleTexture;
  const decor = (level.composition?.decor || []).slice().sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  /** @type {{poly:[number,number][], hex:string}[]} */
  const decorPolys = [];
  let halftoneTargets = new Set(v1 ? [] : decor.filter((d) => d.texture === 'halftone').map((d) => d.id));
  if (!v1 && texture === 'halftone' && !halftoneTargets.size && decor.length) {
    const areaOf = (d) => (d.shape.type === 'circle' ? Math.PI * d.shape.r * d.shape.r : bboxArea(d.shape.points));
    const big = decor.filter((d) => d.role !== 'field').sort((a, b) => areaOf(b) - areaOf(a))[0];
    if (big) halftoneTargets = new Set([big.id]);
  }
  const misregHex = hexOf(pal.accent || pal.ink);
  decor.forEach((d, i) => {
    const colour = hexOf(d.colour);
    const geo = decorGeometry(d.shape);
    let mesh;
    if (halftoneTargets.has(d.id)) {
      mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        vertexShader: POS_VERT, fragmentShader: HALFTONE_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color(colour) }, uPitch: { value: W / 90 }, uAngle: { value: Math.PI / 4 }, uDot: { value: 0.36 } },
      }));
    } else mesh = new THREE.Mesh(geo, flatMat(colour));
    mesh.renderOrder = Z.decor + i;
    group.add(mesh);
    if (!v1 && (texture === 'misregister' || d.texture === 'misregister') && contrastHex(colour, misregHex) > 1.15) {
      const off = new THREE.Mesh(geo, flatMat(misregHex));
      off.position.set(W * 0.0035, H * 0.0028, 0);
      off.renderOrder = Z.misreg + i * 0.001;
      group.add(off);
    }
    const poly = d.shape.type === 'circle'
      ? objectWorldPolygon({ shape: { type: 'circle', r: d.shape.r } }, { x: d.shape.cx ?? d.shape.x, y: d.shape.cy ?? d.shape.y, rot: 0 }, 32)
      : d.shape.points;
    decorPolys.push({ poly, hex: colour });
  });

  // text (async: fonts must load first)
  const textCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  /** @type {THREE.Mesh|null} */
  let textMesh = null;
  let textPx = 0;
  let textJob = Promise.resolve();
  function renderText(pxPerUnit) {
    if (!textCanvas || !level.texts?.length) return Promise.resolve();
    // never keep a canvas drawn below the needed resolution (that is what blurs type); allow some headroom above
    if (v1 ? (textMesh && textPx >= pxPerUnit && textPx <= pxPerUnit * 1.6) : (Math.abs(pxPerUnit - textPx) / Math.max(textPx, 1e-6) < 0.15 && textMesh)) return textJob;
    textPx = pxPerUnit;
    textJob = textJob.then(async () => {
      await loadPosterFonts(level.texts, o.fonts);
      if (disposed || textPx !== pxPerUnit) return;
      drawTexts(textCanvas, level.texts, level.poster, pxPerUnit, o.fonts);
      const newTex = () => {
        const tex = new THREE.CanvasTexture(textCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = 4;
        return tex;
      };
      if (!textMesh) {
        const tex = newTex();
        const geo = new THREE.PlaneGeometry(W, H);
        geo.translate(W / 2, H / 2, 0);
        // plane UVs run v=0 at bottom (y=0 here = poster top after the flip), matching flipY=false
        textMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: false }));
        textMesh.renderOrder = Z.text;
        group.add(textMesh);
      } else if (v1) {
        // GPU texture storage is allocated once at its first size; a resized canvas needs a fresh texture or it stays at the old (blurry) size.
        const mat = /** @type {any} */ (textMesh.material);
        const old = mat.map;
        mat.map = newTex();
        mat.needsUpdate = true;
        old?.dispose();
      } else {
        const tex = /** @type {THREE.CanvasTexture} */ (/** @type {any} */ (textMesh.material).map);
        tex.image = textCanvas;
        tex.needsUpdate = true;
      }
    }).catch(() => {});
    return textJob;
  }

  // pivot markers follow their objects (the objects themselves are drawn as overlap regions below)
  /** @type {Map<string, THREE.Object3D>} */
  const objMeshes = new Map();
  const ordered = zOrder(level);
  const shapes = o.regionShapes(level);
  const shapeById = new Map(shapes.map((g) => [g.id, g]));
  for (const obj of ordered) {
    if (!(obj.pivot || (obj.rotatable && !obj.movable))) continue;
    const dotHex = contrastHex(hexOf(obj.colourId), o.hex(pal.paper)) > 2 ? o.hex(pal.paper) : o.hex(pal.ink);
    const r = Math.max(level.ball.r * 0.16, 2);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(r, 32), flatMat(dotHex));
    dot.renderOrder = Z.solid + 90;
    group.add(dot);
    objMeshes.set(obj.id, dot);
  }

  // rails: thin track showing the allowed travel
  for (const obj of level.objects) {
    if (!obj.rail) continue;
    const a = obj.rail;
    const p0 = [obj.x + a.ax * a.min, obj.y + a.ay * a.min], p1 = [obj.x + a.ax * a.max, obj.y + a.ay * a.max];
    const w = Math.max(level.ball.r * 0.08, 1);
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * w, ny = (dx / l) * w;
    const track = new THREE.Mesh(polyGeometry([[p0[0] + nx, p0[1] + ny], [p1[0] + nx, p1[1] + ny], [p1[0] - nx, p1[1] - ny], [p0[0] - nx, p0[1] - ny]]), flatMat(o.hex(pal.ink), { transparent: true, opacity: 0.55 }));
    track.renderOrder = Z.rail;
    group.add(track);
    for (const p of [p0, p1]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(w * 2.2, 24), flatMat(o.hex(pal.ink), { transparent: true, opacity: 0.55 }));
      cap.position.set(p[0], p[1], 0);
      cap.renderOrder = Z.rail;
      group.add(cap);
    }
  }

  // in-frame geometry: overlap arrangement over every participating shape, each region in its displayed colour
  const regionLayer = new THREE.Group();
  group.add(regionLayer);
  /** @type {Record<string,{x:number,y:number,rot:number}>} */
  let transforms = {};
  for (const ob of level.objects) transforms[ob.id] = { x: ob.x, y: ob.y, rot: ob.rot || 0 };
  /** @type {{ids:string[], hex:string|null, colourId:string|null, key:string, mp:any, cls:string}[]} */
  let lastRegions = [];
  const regionUpdater = createRegionUpdater(() => {
    for (const c of [...regionLayer.children]) disposeTree(c);
    const polys = shapes.map((g) => ({ id: g.id, polygon: objectWorldPolygon(g, transforms[g.id] || g, 64) }));
    const regions = colourRegions(computeArrangement(polys), shapeById, o.regionColour)
      .map((r) => ({ ...r, cls: o.classify(level, r.hex ? { hex: r.hex, colourId: r.colourId } : null) }));
    lastRegions = regions;
    regions.forEach((r, i) => {
      const top = shapeById.get(r.ids[r.ids.length - 1]);
      const m = new THREE.Mesh(multiPolygonGeometry(r.mp), flatMat(r.hex || hexOf(top?.colourId)));
      m.renderOrder = Z.gel + i * 0.01;
      regionLayer.add(m);
    });
  });

  // destination receiver + target swatch
  if (level.destination?.kind === 'receiver') {
    const d = level.destination;
    const markHex = contrastHex(o.hex(pal.ink), bgHex) >= 2.2 ? o.hex(pal.ink) : o.hex(pal.paper);
    const th = Math.max(level.ball.r * 0.28, 3);
    const bar = new THREE.Mesh(polyGeometry([[d.x0, H - th], [d.x1, H - th], [d.x1, H], [d.x0, H]]), flatMat(markHex));
    bar.renderOrder = Z.mark;
    group.add(bar);
    const tick = level.ball.r * 0.9;
    for (const x of [d.x0, d.x1]) {
      const t = new THREE.Mesh(polyGeometry([[x - th * 0.25, H - tick], [x + th * 0.25, H - tick], [x + th * 0.25, H], [x - th * 0.25, H]]), flatMat(markHex));
      t.renderOrder = Z.mark;
      group.add(t);
    }
  }
  const swatchSlot = level.composition?.swatchSlot;
  const targetIds = level.target?.colourIds?.length ? level.target.colourIds : level.target?.colourId ? [level.target.colourId] : [];
  if (swatchSlot && targetIds.length) {
    const s = swatchSlot;
    // a palette target is shown as one stripe per palette colour
    const stripeW = s.w / targetIds.length;
    targetIds.forEach((cid, i) => {
      const x0 = s.x + stripeW * i;
      const sw = new THREE.Mesh(polyGeometry([[x0, s.y], [x0 + stripeW, s.y], [x0 + stripeW, s.y + s.h], [x0, s.y + s.h]]), flatMat(o.hex(cid)));
      sw.renderOrder = Z.swatch;
      group.add(sw);
    });
    if (targetIds.some((cid) => contrastHex(o.hex(cid), bgHex) < 1.4)) {
      const k = Math.max(Math.min(s.w, s.h) * 0.04, 1);
      const frame = new THREE.Mesh(multiPolygonGeometry([[rectRing(s.x - k, s.y - k, s.w + 2 * k, s.h + 2 * k), rectRing(s.x, s.y, s.w, s.h)]]), flatMat(o.hex(pal.ink)));
      frame.renderOrder = Z.swatch;
      group.add(frame);
    }
  }

  // uniform print texture overlay
  if (v1 || texture === 'grain') {
    const geo = new THREE.PlaneGeometry(W, H);
    geo.translate(W / 2, H / 2, 0);
    const grain = new THREE.Mesh(geo, v1 ? new THREE.ShaderMaterial({
      vertexShader: PRINT_VERT, fragmentShader: PRINT_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uSeed: { value: seedFloat(level.seed) }, uCell: { value: W / 700 }, uPitch: { value: W / 160 },
        uMode: { value: texture === 'halftone' ? 1 : texture === 'misregister' ? 2 : 0 },
        // deployed amounts (grain/fibre 0.06, halftone 0.07) x1.05
        uAmount: { value: texture === 'halftone' ? 0.0735 : 0.063 },
        uUvOff: { value: new THREE.Vector2(seedFrac(level.seed, 1) * 900, seedFrac(level.seed, 2) * 900) },
        uUvRot: { value: seedFrac(level.seed, 3) * Math.PI * 2 },
        uUvScale: { value: 0.85 + seedFrac(level.seed, 4) * 0.4 },
      },
    }) : new THREE.ShaderMaterial({
      vertexShader: POS_VERT, fragmentShader: GRAIN_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uSeed: { value: seedFloat(level.seed) }, uCell: { value: W / 900 }, uAmount: { value: 0.085 } },
    }));
    grain.renderOrder = Z.grain;
    group.add(grain);
  }

  const ball = createBallView({ group, level, hex: o.hex });
  ball.root.renderOrder = Z.ball;
  ball.setPose(level.ball.x, level.ball.y);
  const outline = createOutline({ group, level, hex: o.hex, decorPolys });

  function applyTransforms(map) {
    transforms = {};
    for (const ob of level.objects) {
      const t = (map && map[ob.id]) || { x: ob.x, y: ob.y, rot: ob.rot || 0 };
      transforms[ob.id] = t;
      const m = objMeshes.get(ob.id);
      if (m) m.position.set(t.x, t.y, 0);
    }
    regionUpdater.invalidate();
  }
  applyTransforms(null);

  let disposed = false;
  return {
    group,
    level,
    outline,
    ball,
    decorPolys,
    get regions() { return lastRegions; },
    setOrigin(wx, wy) { group.position.set(wx, wy, 0); },
    /** Poster-local point from world (y up) coordinates. */
    worldToPoster(wx, wy) { return { x: wx - group.position.x, y: group.position.y - wy }; },
    applyTransforms,
    renderText,
    /** Per frame: rebuild gel regions at most once. */
    flush() { regionUpdater.flush(); },
    setBall(x, y, hex) { ball.setPose(x, y); ball.setColour(hex); },
    dispose() { disposed = true; outline.dispose(); disposeTree(group); },
  };
}

function bboxArea(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return (x1 - x0) * (y1 - y0);
}

function rectRing(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]; }
