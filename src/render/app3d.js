// @ts-check
// Three.js shell: renderer, orthographic camera, DPR-aware resize, render loop with pause and disposal.
import * as THREE from 'three';

export const MAX_DPR = 2;

/**
 * @param {{canvas:HTMLCanvasElement, background:string, onFrame:(dt:number, now:number)=>void, onResize?:(w:number,h:number,dpr:number)=>void}} o
 */
export function createApp3d(o) {
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(new THREE.Color(o.background), 1);
  renderer.sortObjects = true;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  camera.position.z = 10;

  let width = 1, height = 1, dpr = 1;
  let raf = 0;
  let running = false;
  let last = 0;
  let disposed = false;

  function resize() {
    const r = o.canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    o.onResize?.(width, height, dpr);
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    o.onFrame(dt, now);
    renderer.render(scene, camera);
  }

  const ro = new ResizeObserver(() => resize());
  ro.observe(o.canvas);
  /** @type {MediaQueryList|null} */
  let dprQuery = null;
  const onDpr = () => { resize(); watchDpr(); };
  function watchDpr() {
    dprQuery?.removeEventListener('change', onDpr);
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprQuery.addEventListener('change', onDpr);
  }
  watchDpr();
  resize();

  return {
    renderer, scene, camera,
    get width() { return width; },
    get height() { return height; },
    get dpr() { return dpr; },
    setBackground(hex) { renderer.setClearColor(new THREE.Color(hex), 1); },
    start() { if (running || disposed) return; running = true; last = 0; raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); },
    get running() { return running; },
    renderOnce() { renderer.render(scene, camera); },
    resize,
    dispose() {
      disposed = true;
      this.stop();
      ro.disconnect();
      dprQuery?.removeEventListener('change', onDpr);
      scene.traverse((obj) => disposeObject(obj));
      renderer.dispose();
    },
  };
}

/** Free geometry/material/texture GPU resources of one object (not its children). */
export function disposeObject(obj) {
  const m = /** @type {any} */ (obj);
  if (m.geometry) m.geometry.dispose();
  const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
  for (const mat of mats) {
    for (const k of Object.keys(mat)) {
      const v = mat[k];
      if (v && v.isTexture) v.dispose();
    }
    if (mat.uniforms) for (const u of Object.values(mat.uniforms)) if (u && u.value && u.value.isTexture) u.value.dispose();
    mat.dispose();
  }
}

/** Dispose a whole subtree and detach it. */
export function disposeTree(root) {
  root.traverse((obj) => disposeObject(obj));
  root.removeFromParent();
}
