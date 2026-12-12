// HAUBAU-specific dev-panel controls: Physics, Camera, Audio groups + Debug additions + overlay canvas.
// Registered through the template's registerDevControlArray() (mandatory: it is what makes Show-in-Mobile rows work).
// Engine functions below are globals from the vendored classic script (devpanel.js).
/* global createDevGroupElement, renderControlArray, registerDevControlArray */
import { PHYSICS } from '../physics/world.js';
import { TUNABLES } from './tunables.js';

const $ = (id) => document.getElementById(id);
const hz = () => /** @type {any} */ (window).__haubau || null;

const slider = (group, id, label, min, max, step, value) => ({ tab: 'desktop', group, id, type: 'slider', label, min, max, step, value });
const checkbox = (group, id, label, value = false) => ({ tab: 'desktop', group, id, type: 'checkbox', label, value });
const button = (group, id, label) => ({ tab: 'desktop', group, id, type: 'button', label });

function bindSlider(id, apply) {
  const el = $(id);
  if (!el) return;
  const run = () => apply(parseFloat(/** @type {HTMLInputElement} */ (el).value));
  el.addEventListener('input', run);
  run();
}

function bindPhysics(id, key) {
  bindSlider(id, (v) => {
    if (v === PHYSICS[key]) delete TUNABLES.physics[key];
    else TUNABLES.physics[key] = v;
  });
}

function buildGroups() {
  const root = $('desktopTabContent');
  for (const name of ['Physics', 'Camera', 'Audio']) root.appendChild(createDevGroupElement(name, 'desktop'));

  const physics = [
    slider('Physics', 'sliderPhysGravity', 'Gravity (Px/S²):', 0, 6000, 10, PHYSICS.gravity),
    slider('Physics', 'sliderPhysRestitution', 'Restitution (Ratio):', 0, 1, 0.01, PHYSICS.restitution),
    slider('Physics', 'sliderPhysFriction', 'Friction (Ratio):', 0, 1, 0.01, PHYSICS.friction),
    slider('Physics', 'sliderPhysRollingDamping', 'Rolling Damping (1/S):', 0, 5, 0.05, PHYSICS.rollingDamping),
    slider('Physics', 'sliderPhysMaxSpeed', 'Max Ball Speed (Px/S):', 500, 6000, 50, PHYSICS.maxSpeed),
    slider('Physics', 'sliderPhysSettleSpeed', 'Settle Speed (Px/S):', 0, 60, 1, PHYSICS.settleSpeed),
    slider('Physics', 'sliderPhysSettleTime', 'Settle Time (S):', 0.05, 3, 0.05, PHYSICS.settleTime),
    button('Physics', 'buttonPhysResetOverrides', 'Reset Physics To Defaults'),
  ];
  const camera = [
    slider('Camera', 'sliderCamPanMs', 'Pan Duration (Ms):', 200, 6000, 50, TUNABLES.panMs),
    slider('Camera', 'sliderCamHoldMs', 'Hold Before Pan (Ms, Next Level):', 0, 6000, 50, TUNABLES.holdMs),
    slider('Camera', 'sliderCamFocusMs', 'Archive/Focus Move Duration (Ms):', 200, 4000, 50, TUNABLES.focusMs),
    slider('Camera', 'sliderCamArchivePadding', 'Archive Zoom Padding (X Gap):', 0, 6, 0.05, TUNABLES.archivePadding),
  ];
  const audio = [slider('Audio', 'sliderAudioMasterVolume', 'Master Volume (%):', 0, 100, 1, 60)];
  const debug = [
    checkbox('Debug', 'checkboxDbgRegions', 'Show Region Classification Overlay'),
    checkbox('Debug', 'checkboxDbgTrajectory', 'Show Ball Trajectory'),
    checkbox('Debug', 'checkboxDbgZones', 'Show Composition Zones'),
    slider('Debug', 'sliderDbgOverlayOpacity', 'Overlay Opacity (%):', 5, 100, 1, 35),
    slider('Debug', 'sliderDbgTrajectoryWidth', 'Trajectory Line Width (Px):', 1, 8, 0.5, 2),
    button('Debug', 'buttonDbgSkipLevel', 'Skip To Next Level'),
    button('Debug', 'buttonDbgRegenerate', 'Regenerate Level (New Seed)'),
  ];

  renderControlArray(physics, 'haubauPanel:physics');
  renderControlArray(camera, 'haubauPanel:camera');
  renderControlArray(audio, 'haubauPanel:audio');
  renderControlArray(debug, 'haubauPanel:debug');
  registerDevControlArray('HAUBAU_PHYSICS', physics);
  registerDevControlArray('HAUBAU_CAMERA', camera);
  registerDevControlArray('HAUBAU_AUDIO', audio);
  registerDevControlArray('HAUBAU_DEBUG', debug);
}

function wireControls() {
  bindPhysics('sliderPhysGravity', 'gravity');
  bindPhysics('sliderPhysRestitution', 'restitution');
  bindPhysics('sliderPhysFriction', 'friction');
  bindPhysics('sliderPhysRollingDamping', 'rollingDamping');
  bindPhysics('sliderPhysMaxSpeed', 'maxSpeed');
  bindPhysics('sliderPhysSettleSpeed', 'settleSpeed');
  bindPhysics('sliderPhysSettleTime', 'settleTime');
  $('buttonPhysResetOverrides').addEventListener('click', () => {
    for (const [key, id] of [['gravity', 'sliderPhysGravity'], ['restitution', 'sliderPhysRestitution'], ['friction', 'sliderPhysFriction'],
      ['rollingDamping', 'sliderPhysRollingDamping'], ['maxSpeed', 'sliderPhysMaxSpeed'], ['settleSpeed', 'sliderPhysSettleSpeed'], ['settleTime', 'sliderPhysSettleTime']]) {
      const el = /** @type {HTMLInputElement} */ ($(id));
      el.value = String(PHYSICS[key]);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  bindSlider('sliderCamPanMs', (v) => { TUNABLES.panMs = v; });
  bindSlider('sliderCamHoldMs', (v) => { TUNABLES.holdMs = v; });
  bindSlider('sliderCamFocusMs', (v) => { TUNABLES.focusMs = v; });
  bindSlider('sliderCamArchivePadding', (v) => { TUNABLES.archivePadding = v; });
  // applied only when the user moves it, so the persisted volume preference is not overwritten on load
  $('sliderAudioMasterVolume')?.addEventListener('input', (e) => hz()?.setVolume(parseFloat(/** @type {HTMLInputElement} */ (e.target).value) / 100));

  $('buttonDbgSkipLevel').addEventListener('click', () => {
    const h = hz();
    if (!h || !h.solveCurrent()) { console.warn('[devpanel] skip: no active level with a stored solution'); return; }
    h.start();
  });
  let salt = 0;
  $('buttonDbgRegenerate').addEventListener('click', () => {
    const h = hz();
    if (!h) { console.warn('[devpanel] regenerate: dev hooks unavailable'); return; }
    salt += 1;
    void h.regenerateCurrent(`${Date.now().toString(36)}${salt}`);
  });
}

// ---------- debug overlay ----------
const checked = (id) => !!(/** @type {HTMLInputElement|null} */ ($(id)))?.checked;
const num = (id, d) => { const el = /** @type {HTMLInputElement|null} */ ($(id)); return el ? parseFloat(el.value) : d; };

function findRects(node, out, path = '', depth = 0) {
  if (!node || typeof node !== 'object' || depth > 4) return;
  if (['x', 'y', 'w', 'h'].every((k) => typeof node[k] === 'number')) { out.push({ name: path, x: node.x, y: node.y, w: node.w, h: node.h }); return; }
  for (const [k, v] of Object.entries(node)) findRects(v, out, path ? `${path}.${k}` : k, depth + 1);
}

function installOverlay() {
  const stage = $('stage');
  const cv = document.createElement('canvas');
  cv.id = 'haubauDevOverlay';
  cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:50;';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let trail = [];
  let wasRunning = false;
  let lastLevel = null;

  const draw = () => {
    requestAnimationFrame(draw);
    const h = hz();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(window.innerWidth * dpr), ht = Math.round(window.innerHeight * dpr);
    if (cv.width !== w || cv.height !== ht) { cv.width = w; cv.height = ht; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!h) return;
    const st = h.getState();
    if (st.level !== lastLevel) { trail = []; lastLevel = st.level; }
    const running = st.state === 'running';
    if (running && !wasRunning) trail = [];
    wasRunning = running;
    if (running) {
      const p = h.ballPose();
      if (p && trail.length < 6000) trail.push([p.x, p.y]);
    }
    const showR = checked('checkboxDbgRegions'), showT = checked('checkboxDbgTrajectory'), showZ = checked('checkboxDbgZones');
    if (!showR && !showT && !showZ) return;
    const rect = stage ? stage.getBoundingClientRect() : { left: 0, top: 0 };
    const pt = (x, y) => { const s = h.posterToScreen(x, y); return s ? [s.x + rect.left, s.y + rect.top] : null; };
    const alpha = num('sliderDbgOverlayOpacity', 35) / 100;

    if (showR && st.mode !== 'archive') {
      for (const r of h.regions()) {
        const colour = r.cls === 'passable' ? `rgba(0,200,120,${alpha})` : `rgba(230,50,50,${alpha})`;
        ctx.beginPath();
        for (const poly of r.mp || []) for (const ring of poly) {
          ring.forEach(([x, y], i) => { const p = pt(x, y); if (!p) return; if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
          ctx.closePath();
        }
        ctx.fillStyle = colour;
        ctx.fill('evenodd');
      }
    }
    if (showZ && st.mode !== 'archive') {
      const level = h.currentLevel();
      const rects = [];
      if (level) { findRects(level.composition, rects, 'composition'); if (level.frame) rects.push({ name: 'frame', ...level.frame }); }
      ctx.lineWidth = 1.5;
      ctx.font = '11px monospace';
      for (const z of rects) {
        const a = pt(z.x, z.y), b = pt(z.x + z.w, z.y + z.h);
        if (!a || !b) continue;
        ctx.strokeStyle = `rgba(40,120,255,${Math.min(1, alpha + 0.4)})`;
        ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        ctx.fillStyle = 'rgba(40,120,255,0.9)';
        ctx.fillText(z.name, a[0] + 3, a[1] + 12);
      }
    }
    if (showT && trail.length > 1) {
      ctx.beginPath();
      trail.forEach(([x, y], i) => { const p = pt(x, y); if (!p) return; if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
      ctx.strokeStyle = 'rgba(255,140,0,0.95)';
      ctx.lineWidth = num('sliderDbgTrajectoryWidth', 2);
      ctx.stroke();
    }
  };
  requestAnimationFrame(draw);
}

/** Called by src/devpanel/index.js before the engine script runs; the engine invokes the hook from ensureDevPanelBuilt(). */
export function installHaubauPanel() {
  /** @type {any} */ (window).__haubauDevPanelBuild = () => {
    buildGroups();
    wireControls();
    installOverlay();
  };
}
