// @ts-check
// ver 1: the page behind the posters gets its own paper grain, mapped independently of every poster's texture.
import * as THREE from 'three';

const VERT = 'varying vec2 vPos; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }';
// Integer-cell hash that stays precise at large world coordinates.
const FRAG = `
uniform float uCell; uniform float uAmount; varying vec2 vPos;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = mat2(0.8, -0.6, 0.6, 0.8) * vPos / uCell;
  float n = vnoise(p);
  gl_FragColor = vec4(vec3(n > 0.5 ? 1.0 : 0.0), abs(n - 0.5) * 2.0 * uAmount);
}`;

/** @param {{cell?:number, amount?:number}} [o] */
export function createPaperBackground(o = {}) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uCell: { value: o.cell ?? 1.7 }, uAmount: { value: o.amount ?? 0.06 } },
  }));
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return {
    mesh,
    /** Cover the visible world rect. @param {{x0:number,x1:number,y0:number,y1:number}} vb */
    cover(vb) {
      mesh.position.set((vb.x0 + vb.x1) / 2, (vb.y0 + vb.y1) / 2, 0);
      mesh.scale.set((vb.x1 - vb.x0) * 1.05, (vb.y1 - vb.y0) * 1.05, 1);
    },
  };
}
