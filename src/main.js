// @ts-check
// App bootstrap: session restore, poster wall, play/replay/archive modes, progression, autosave, audio hooks.
import './style.css';
import * as physics from './physics/world.js';
import * as colourIndex from './colour/colourIndex.js';
import * as mixing from './colour/mixing.js';
import { uiStrings } from './text/i18n.js';
import * as store from './persist/session.js';
import { createPosterRecord } from './persist/schema.js';
import { createRules, createLiveRun, normaliseLevel } from './game/rulesAdapter.js';
import { createLevelState } from './game/levelState.js';
import { createController } from './game/controller.js';
import { attachInteraction } from './game/interaction.js';
import { createApp3d } from './render/app3d.js';
import { createCameraRig } from './render/camera.js';
import { createPosterView } from './render/posterView.js';
import { archiveColumns, archiveLayout, gridView, attachArchiveInput } from './render/archive.js';
import { textResolution } from './render/textCanvas.js';
import { loadFontCss, cssForLevel, createFontResolver } from './render/fontLoader.js';
import { createControls, createArchiveChrome, createGlobalMute } from './ui/controls.js';
import { TUNABLES } from './devpanel/tunables.js';
import * as judgeMod from './rules/judge.js';
import { createLevelClient, languageFor } from './level/levelWorkerCore.js';
import { getGameVersion, generatorVersionFor } from './core/version.js';
import { createGlobalReset } from './ui/globalReset.js';
import { createPaperBackground } from './render/paperBackground.js';

// Modules owned by other build agents are loaded optionally so the shell runs while they are in progress.
const OPTIONAL = import.meta.glob(['./text/fonts.js', './audio/index.js'], { eager: true });
const opt = (p) => /** @type {any} */ (OPTIONAL[p]) || null;
const fontsMod = opt('./text/fonts.js');
const audioMod = opt('./audio/index.js');
const DEV_FIXTURES = import.meta.env.DEV ? import.meta.glob('../tests/fixtures/*.json', { eager: true, import: 'default' }) : {};
const USE_FIXTURE = import.meta.env.DEV && new URLSearchParams(location.search).get('fixture') === '1';

// Generation runs in a worker (validation takes seconds); falls back to the main thread when Workers are unavailable.
const levelClient = (() => {
  try {
    if (typeof Worker === 'undefined') throw new Error('no Worker');
    return createLevelClient(new Worker(new URL('./level/levelWorker.js', import.meta.url), { type: 'module' }));
  } catch (e) {
    console.warn('level worker unavailable, generating on the main thread', e);
    return { generate: async (a) => (await import('./level/generator.js')).generateLevel(a.sessionSeed, a.level, { orientation: a.orientation, lang: a.lang, version: a.version }) };
  }
})();

// Game version (?ver=), read once; storage and generation are keyed by it.
const VERSION = getGameVersion();
store.setStorageVersion(VERSION);

const WALL = '#e8e5de';

const colour = { ...colourIndex, ...mixing };
const rules = createRules({ physics, judge: judgeMod, colour });
const fonts = createFontResolver(fontsMod);
const hex = (id) => {
  if (!id) return '#111111';
  if (String(id).startsWith('#')) return id;
  try { return colourIndex.getColour(id).hex; } catch { return '#888888'; }
};

// ---------- DOM ----------
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
const uiHost = /** @type {HTMLElement} */ (document.getElementById('ui'));
const loading = /** @type {HTMLElement} */ (document.getElementById('loading'));
const live = /** @type {HTMLElement} */ (document.getElementById('live'));

// ---------- audio (optional module; every call is guarded) ----------
const audio = makeAudio();
function makeAudio() {
  let d = null;
  try { d = audioMod && audioMod.createAudioDirector ? audioMod.createAudioDirector() : null; } catch (e) { console.warn('audio unavailable', e); }
  const call = (name, ...args) => { try { return d && typeof d[name] === 'function' ? d[name](...args) : undefined; } catch (e) { console.warn(`audio.${name}`, e); } };
  return {
    unlock: () => call('unlock'),
    event: (name, data) => call('event', name, data),
    setState: (s) => call('setState', s),
    setLevelContext: (ctx) => call('setLevelContext', ctx),
    setMuted: (m) => call('setMuted', m),
    setVolume: (v) => call('setVolume', v),
    suspend: () => call('suspend'),
    resume: () => call('resume'),
    get available() { return !!d; },
  };
}
const unlockOnce = () => { audio.unlock(); window.removeEventListener('pointerdown', unlockOnce, true); window.removeEventListener('keydown', unlockOnce, true); };
window.addEventListener('pointerdown', unlockOnce, true);
window.addEventListener('keydown', unlockOnce, true);

// ---------- app state ----------
/** @type {import('./persist/schema.js').SessionRecord} */
let session;
/** @type {Map<number, import('./persist/schema.js').PosterRecord>} */
let posters = new Map();
/** @type {Map<number, ReturnType<typeof createPosterView>>} */
const views = new Map();
/** @type {'play'|'replay'|'archive'|'transition'} */
let mode = 'play';
/** @type {null | {level:number, rec:any, view:ReturnType<typeof createPosterView>, ls:ReturnType<typeof createLevelState>, ctrl:ReturnType<typeof createController>, mode:'play'|'replay'}} */
let game = null;
/** @type {Promise<any>|null} */
let nextGen = null;
/** level -> poster record generated ahead of time; kept off the wall until the player gets there. */
const prefetched = new Map();
/** level -> in-flight generation promise */
const building = new Map();
let prefs = store.loadPrefs();
let lastContactAt = 0;
/** @type {Map<number, {x:number,y:number}>} */
const restPoses = new Map();

/** @type {ReturnType<typeof createCameraRig>|null} */
let camRef = null;
const app = createApp3d({ canvas, background: WALL, onFrame, onResize });
const cam = createCameraRig(app.camera);
// ver 1: separately mapped paper texture on the page behind the posters (deployed grain amount, x1.0).
const paperBg = VERSION >= 1 ? createPaperBackground({ amount: 0.06 }) : null;
if (paperBg) app.scene.add(paperBg.mesh);
camRef = cam;
cam.setAspect(app.width / app.height);
let layout = archiveLayout({ posterW: 1, posterH: 1, cols: 4 });

const controls = createControls({ host: uiHost, onAction, hex });
const globalMute = VERSION >= 1 ? createGlobalMute({ host: uiHost, onToggle: () => toggleMute() }) : null;
const globalReset = VERSION >= 1 ? createGlobalReset({ host: uiHost, onReset: () => void doResetProgress() }) : null;
const chrome = createArchiveChrome({ host: uiHost, onResetProgress: () => void doResetProgress(), onReturn: () => focusCurrent() });
chrome.setVisible(false);

const interaction = attachInteraction({
  target: canvas,
  rightClickRotate: VERSION >= 1,
  toPoster: (cx, cy) => {
    if (!game) return null;
    const r = canvas.getBoundingClientRect();
    const w = cam.screenToWorld(cx - r.left, cy - r.top, app.width, app.height);
    return game.view.worldToPoster(w.x, w.y);
  },
  pxToPoster: () => cam.view.h / app.height,
  getGame: () => (game && (mode === 'play' || mode === 'replay') ? { levelState: game.ls, controller: game.ctrl } : null),
  view: {
    showSelection: (id, knob) => { if (!game) return; if (id) game.view.outline.show(id, knob); else game.view.outline.hide(); },
    setCursor: (c) => { canvas.style.cursor = c; },
  },
  isEnabled: () => (mode === 'play' || mode === 'replay') && !cam.animating && !!game && levelNoOf(game.level) > 0,
  onEvent: (name, data) => audio.event(name, data),
});

const archiveInput = attachArchiveInput({
  target: canvas,
  isActive: () => mode === 'archive',
  unitsPerPx: () => cam.view.h / app.height,
  scrollBy: (dy) => {
    const g = gridView(layout, wallCount(), app.width / app.height);
    cam.cancel();
    cam.set({ x: g.x, h: g.h, y: Math.max(g.yMin, Math.min(g.yMax, cam.view.y + dy)) });
    session.camera.archiveScrollY = cam.view.y;
    store.saveSession(session);
  },
  pick: (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    const w = cam.screenToWorld(cx - r.left, cy - r.top, app.width, app.height);
    const idx = layout.indexAt(w.x, w.y, wallCount());
    if (idx >= 0) focusLevel(idx + 1);
  },
});

// ---------- level records ----------
// prefers-reduced-motion: camera moves become (near-)instant cuts.
const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function moveCam(to, ms, done, opts) { cam.moveTo(to, reducedMotion() ? 1 : ms, done, reducedMotion() ? { arc: 0 } : opts); }
/** App level keys are 1-based (persist schema); level data and gating use the 0-based level number (level 0 = title poster). */
const levelNoOf = (key) => key - 1;
const orientationNow = () => (window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait');
const wallCount = () => Math.max(session.currentLevel, ...[...posters.keys()]);

/** Return the stored record for `level`, generating (and saving) it if missing. */
async function ensureRecord(level) {
  const have = posters.get(level);
  if (have && have.levelData) return have;
  const early = prefetched.get(level);
  if (early) {
    prefetched.delete(level);
    posters.set(level, early);
    return early;
  }
  const rec = await buildRecord(level);
  posters.set(level, rec);
  return rec;
}

/** Generate (worker) and persist a record without exposing it on the wall. De-duplicated per level. */
function buildRecord(level) {
  let p = building.get(level);
  if (p) return p;
  const key = session.sessionId;
  p = generate(level).then((levelData) => {
    const rec = createPosterRecord({ sessionId: key, level, levelData });
    if (session.sessionId === key) store.savePoster(rec);
    return rec;
  }).finally(() => building.delete(level));
  building.set(level, p);
  return p;
}

/** Start generating the next poster in the background; the finished record waits in `prefetched` (and in IndexedDB). */
function prefetchNext(level) {
  const next = level + 1;
  if (posters.has(next) || prefetched.has(next) || building.has(next)) return;
  const key = session.sessionId;
  buildRecord(next).then((rec) => {
    if (session.sessionId !== key || posters.has(next)) return;
    prefetched.set(next, rec);
  }).catch((e) => console.warn('prefetch failed', e));
}

async function generate(level) {
  if (!USE_FIXTURE) {
    return levelClient.generate({ sessionSeed: session.seed, level: levelNoOf(level), orientation: session.posterOrientation, lang: languageFor(session.seed, levelNoOf(level)), version: generatorVersionFor(VERSION) });
  }
  const fixtures = Object.values(DEV_FIXTURES);
  if (import.meta.env.DEV && fixtures.length) {
    const v2 = fixtures.filter((x) => x && x.schema >= 2);
    const pool = v2.length ? v2 : fixtures;
    const f = structuredClone(pool[(level - 1) % pool.length]);
    f.level = f.schema >= 2 ? levelNoOf(level) : level;
    return f;
  }
  throw new Error('Level generator is not available.');
}

// ---------- views ----------
function ensureView(level) {
  let v = views.get(level);
  if (v) return v;
  const rec = posters.get(level);
  if (!rec) return null;
  normaliseLevel(rec.levelData);
  v = createPosterView({ version: VERSION, level: rec.levelData, hex, fonts, regionShapes: rules.regionShapes, regionColour: rules.regionColour, classify: rules.classify });
  const c = layout.cellOf(level - 1);
  v.setOrigin(c.x, c.y);
  app.scene.add(v.group);
  views.set(level, v);
  showRestingState(level);
  void loadFontCss(cssForLevel(rec.levelData, fontsMod))
    .then(() => v && v.renderText(textPxFor(level, !!game && game.level === level && mode !== 'archive')));
  return v;
}

/** Archived posters show their solved composition with the ball where it came to rest; the current one its live state. */
function showRestingState(level) {
  const v = views.get(level), rec = posters.get(level);
  if (!v || !rec) return;
  if (rec.completed && rec.solvedTransforms) {
    v.applyTransforms(rec.solvedTransforms);
    const p = restPoseFor(rec);
    v.setBall(p.x, p.y, null);
  } else {
    v.applyTransforms(rec.player && rec.player.transforms);
    v.setBall(rec.levelData.ball.x, rec.levelData.ball.y, null);
  }
  v.outline.hide();
}

function restPoseFor(rec) {
  const cached = restPoses.get(rec.level);
  if (cached) return cached;
  let pose = { x: rec.levelData.ball.x, y: rec.levelData.ball.y };
  try {
    const run = createLiveRun(physics, rules.buildWorld(rec.levelData, rec.solvedTransforms));
    while (!run.step().done) { /* simulate to rest */ }
    const r = run.result();
    pose = { x: r.ball.x, y: r.ball.y };
  } catch { /* keep start pose */ }
  restPoses.set(rec.level, pose);
  return pose;
}

function relayout() {
  const anyRec = posters.values().next().value;
  if (!anyRec) return;
  const p = anyRec.levelData.poster;
  const { cols } = archiveColumns(app.width, app.height, p.width / p.height);
  layout = archiveLayout({ posterW: p.width, posterH: p.height, cols });
  for (const [lvl, v] of views) { const c = layout.cellOf(lvl - 1); v.setOrigin(c.x, c.y); }
}

function posterFit(level) {
  const rec = posters.get(level);
  const p = rec.levelData.poster;
  const c = layout.centreOf(level - 1);
  const margin = Math.min(app.width, app.height) < 600 ? 0.025 : 0.05;
  return cam.fitRect(c.x, c.y, p.width, p.height, margin);
}

/** Text canvas resolution: crisp for the focused poster, thumbnail-sized on the wall. */
function textPxFor(level, focused) {
  const rec = posters.get(level);
  const p = rec.levelData.poster;
  const view = focused ? posterFit(level) : gridView(layout, wallCount(), app.width / app.height);
  const screenH = (p.height / view.h) * app.height;
  const cap = Math.min(8192, app.renderer.capabilities.maxTextureSize || 4096);
  // ver 0 keeps the original text resolution (no supersample, 4096 cap).
  if (VERSION < 1) return textResolution(p, screenH, app.dpr, 4096, 1);
  return textResolution(p, screenH, app.dpr, focused ? cap : 2048);
}

// ---------- game binding ----------
function bindGame(level, as) {
  unbindGame();
  const rec = posters.get(level);
  const view = ensureView(level);
  if (!rec || !view) return;
  const ls = createLevelState(rec.levelData, as === 'play' ? rec.player : null);
  const ctrl = createController({
    levelState: ls,
    rules,
    replay: as === 'replay',
    holdMs: TUNABLES.holdMs,
    hooks: {
      onState: (s) => { audio.setState(s); refreshControls(); announce(s); },
      onRelease: () => audio.event('start'),
      onBallReset: () => audio.event('reset'),
      onContact: (c, speed) => {
        const now = performance.now();
        if (now - lastContactAt > 90 && speed > 40) audio.event('collision', { speed, colourHex: contactColourHex(c, ls, view) });
        lastContactAt = now;
      },
      onEntered: (ids) => audio.event('passage', { ids }),
      onSuccess: () => { audio.event('success'); if (as === 'play') completeLevel(); },
      onFail: (j) => audio.event('fail', { reason: j && j.reason }),
      onAdvance: () => void advance(),
    },
  });
  ls.onChange((why) => {
    view.applyTransforms(ls.transforms);
    if (why !== 'live' && as === 'play') { rec.player = ls.serialise(); store.savePoster(rec); }
    refreshControls();
  });
  view.applyTransforms(ls.transforms);
  view.setBall(rec.levelData.ball.x, rec.levelData.ball.y, null);
  game = { level, rec, view, ls, ctrl, mode: as };
  mode = as;
  const lang = langOf(rec.levelData);
  controls.configure({ level: rec.levelData, strings: uiStrings(lang), mode: as, levelNo: levelNoOf(level), bgHex: hex(rec.levelData.palette.background) });
  controls.setMuted(!!prefs.muted);
  globalMute?.setMuted(!!prefs.muted);
  globalReset?.setStrings(uiStrings(lang));
  controls.setVisible(true);
  chrome.setVisible(false);
  audio.setLevelContext({ level, seed: rec.levelData.seed, style: rec.levelData.style, difficulty: rec.levelData.difficulty, mechanics: rec.levelData.mechanics, replay: as === 'replay' });
  refreshControls();
  void view.renderText(textPxFor(level, true));
  if (as === 'play') prefetchNext(level);
}

function unbindGame() {
  if (!game) return;
  game.ctrl.abort();
  interaction.clear();
  const lvl = game.level;
  game = null;
  showRestingState(lvl);
}

/** Hex colour of the surface the ball hit hardest (shape colour, or the overlap region's displayed colour). */
function contactColourHex(contacts, ls, view) {
  let best = null;
  for (const c of contacts) if (!best || c.depth > best.depth) best = c;
  if (!best) return null;
  const obj = ls.object(best.solidId);
  if (obj && obj.colourId) return hex(obj.colourId);
  const reg = view.regions && view.regions.find((r) => r.id === best.solidId || (r.ids && r.ids.includes(best.solidId)));
  return reg && reg.hex ? reg.hex : null;
}

const langOf = (ld) => (ld.texts && ld.texts.find((t) => t.tier === 'primary')?.lang) || (ld.texts && ld.texts[0]?.lang) || 'en';

function refreshControls() {
  if (!game) return;
  const s = game.ctrl.state;
  const toggleable = (s === 'ready' || s === 'running' || s === 'failed') && !game.ctrl.paused;
  const busy = s !== 'ready' && s !== 'failed' && s !== 'running';
  controls.setState({
    canStart: toggleable && !cam.animating,
    canUndo: !busy && (game.ls.canUndo() || s === 'running'),
    canWatch: s === 'ready' && !cam.animating,
    running: s === 'running' || s === 'failed',
  });
}

function announce(s) {
  if (!game) return;
  const t = uiStrings(langOf(game.rec.levelData));
  const msg = s === 'running' ? t.running : s === 'holding' ? t.solved : s === 'failed' ? t.tryAgain : '';
  if (msg) live.textContent = msg;
}

function toggleMute() {
  prefs = { ...prefs, muted: !prefs.muted };
  store.savePrefs(prefs);
  audio.setMuted(prefs.muted);
  controls.setMuted(prefs.muted);
  globalMute?.setMuted(prefs.muted);
}

function onAction(name) {
  if (!game) return;
  const { ctrl } = game;
  switch (name) {
    case 'start': { const r = ctrl.toggle(); if (r) interaction.clear(); break; }
    case 'watch': if (game.rec.solvedTransforms && ctrl.watch(game.rec.solvedTransforms)) interaction.clear(); break;
    case 'undo': { if (levelNoOf(game.level) < 3) break; const wasRunning = ctrl.state !== 'ready'; if (ctrl.undo() || wasRunning) audio.event('undo'); interaction.clear(); break; }
    case 'archive': if (levelNoOf(game.level) >= 1) openArchive(); break;
    case 'mute': toggleMute(); break;
  }
  refreshControls();
}

// ---------- progression ----------
function completeLevel() {
  if (!game) return;
  const { rec, ls, level } = game;
  rec.completed = true;
  rec.completedAt = Date.now();
  rec.solvedTransforms = ls.snapshot();
  rec.player = ls.serialise();
  restPoses.delete(level);
  store.savePoster(rec);
  session.highestCompleted = Math.max(session.highestCompleted, level);
  if (!session.archiveOrder.includes(level)) session.archiveOrder.push(level);
  store.saveSession(session);
  // generate the next poster while the completed one holds on screen
  nextGen = new Promise((res, rej) => setTimeout(() => ensureRecord(level + 1).then(res, rej), 16));
  nextGen.catch((e) => showError(e));
}

async function advance() {
  if (!game || !nextGen) return;
  const from = game.level;
  const waiting = !posters.has(from + 1) || !(posters.get(from + 1)?.levelData);
  if (waiting) showLoading(true, true);
  const rec = await nextGen.catch(() => null);
  nextGen = null;
  showLoading(false);
  if (!rec) return;
  const to = from + 1;
  session.currentLevel = to;
  session.camera.focusLevel = to;
  store.saveSession(session);
  void store.flushAll();
  relayout();
  ensureView(to);
  // ver 1: completed posters in the rows the camera crosses must exist as views, or their cells look empty during the pan.
  if (VERSION >= 1) {
    const rows = new Set([layout.cellOf(from - 1).row, layout.cellOf(to - 1).row]);
    for (const l of posters.keys()) if (l <= to && rows.has(layout.cellOf(l - 1).row)) ensureView(l);
  }
  game.view.outline.hide();
  mode = 'transition';
  controls.setVisible(false);
  audio.event('transition', { from, to });
  const rowChange = layout.cellOf(to - 1).row !== layout.cellOf(from - 1).row;
  moveCam(posterFit(to), rowChange ? TUNABLES.panMs * 1.35 : TUNABLES.panMs, () => bindGame(to, 'play'), { arc: rowChange ? 0.18 : 0.1 });
}

// ---------- archive ----------
function openArchive() {
  if (mode === 'archive') return;
  if (game) game.ctrl.abort();
  unbindGame();
  mode = 'archive';
  controls.setVisible(false);
  const cur = posters.get(session.currentLevel);
  chrome.setStrings(uiStrings(cur ? langOf(cur.levelData) : 'en'));
  chrome.setVisible(true);
  canvas.style.cursor = 'default';
  relayout();
  const g = gridView(layout, wallCount(), app.width / app.height);
  const saved = session.camera.archiveScrollY;
  const focusRow = layout.centreOf(Math.max(0, session.currentLevel - 1)).y;
  const y = session.camera.mode === 'archive' && Number.isFinite(saved) && saved !== 0 ? saved : focusRow;
  moveCam({ x: g.x, h: g.h, y: Math.max(g.yMin, Math.min(g.yMax, y)) }, TUNABLES.focusMs);
  session.camera.mode = 'archive';
  store.saveSession(session);
  audio.event('archive');
  for (let l = 1; l <= wallCount(); l++) if (posters.has(l)) ensureView(l);
}

function focusLevel(level) {
  if (mode !== 'archive' || !posters.has(level)) return;
  if (level === session.currentLevel) { focusCurrent(); return; }
  if (!posters.get(level).completed) return;
  leaveArchive();
  mode = 'transition';
  moveCam(posterFit(level), TUNABLES.focusMs, () => bindGame(level, 'replay'));
}

function focusCurrent() {
  if (mode === 'archive') leaveArchive();
  else unbindGame();
  mode = 'transition';
  controls.setVisible(false);
  moveCam(posterFit(session.currentLevel), TUNABLES.focusMs, () => bindGame(session.currentLevel, 'play'));
}

function leaveArchive() {
  if (mode !== 'archive') return;
  session.camera.archiveScrollY = cam.view.y;
  session.camera.mode = 'play';
  store.saveSession(session);
  chrome.setVisible(false);
  archiveInput.stop();
  audio.event('archiveClose');
}

async function doResetProgress() {
  unbindGame();
  for (const v of views.values()) v.dispose();
  views.clear();
  restPoses.clear();
  prefetched.clear();
  building.clear();
  showLoading(true);
  const res = await store.resetProgress({ orientation: orientationNow() });
  await start(res);
}

// ---------- frame loop ----------
function onFrame(dt) {
  const ms = dt * 1000;
  const wasAnimating = cam.animating;
  cam.update(ms);
  archiveInput.update(ms);
  if (game) {
    game.ctrl.update(dt);
    const p = game.ctrl.ballPose();
    const c = game.ctrl.state === 'running' ? rules.ballColour(game.rec.levelData, game.ctrl.touched) : null;
    game.view.setBall(p.x, p.y, c ? c.hex : null);
  }
  const vb = visibleBounds();
  paperBg?.cover(vb);
  for (const [lvl, v] of views) {
    const cell = layout.cellOf(lvl - 1);
    const p = v.level.poster;
    v.group.visible = cell.x < vb.x1 && cell.x + p.width > vb.x0 && cell.y > vb.y0 && cell.y - p.height < vb.y1;
    if (v.group.visible) v.flush();
  }
  if (game && (mode === 'play' || mode === 'replay')) {
    game.view.outline.update(game.ls, cam.view.h / app.height, app.width, app.height, app.dpr);
    placeControls();
    if (wasAnimating && !cam.animating) refreshControls();
  }
}

function visibleBounds() {
  const hw = (cam.view.h * cam.aspect) / 2, hh = cam.view.h / 2;
  return { x0: cam.view.x - hw, x1: cam.view.x + hw, y0: cam.view.y - hh, y1: cam.view.y + hh };
}

function placeControls() {
  if (!game) return;
  const ld = game.rec.levelData;
  const P = ld.poster;
  // generator always supplies a slot; the fallback keeps controls usable with older/partial data
  const slot = ld.controls?.slot || { x: P.width * 0.05, y: P.height * 0.915, w: P.width * 0.4, h: P.height * 0.06 };
  const o = game.view.group.position;
  const a = cam.worldToScreen(o.x + slot.x, o.y - slot.y, app.width, app.height);
  const b = cam.worldToScreen(o.x + slot.x + slot.w, o.y - slot.y - slot.h, app.width, app.height);
  let px = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  // the slot is too small for 44px targets on narrow screens: move the row just below the poster instead
  const n = Math.max(1, controls.count);
  const need = n * 32 + (n - 1) * 10;
  const along = ld.controls?.orientation === 'column' ? px.h : px.w;
  if (along < need * 0.98) {
    const pl = cam.worldToScreen(o.x, o.y - P.height, app.width, app.height);
    const pr = cam.worldToScreen(o.x + P.width, o.y, app.width, app.height);
    const room = app.height - pl.y;
    const h = Math.min(64, Math.max(48, room * 0.6));
    px = room >= 52
      ? { x: pl.x, y: pl.y + Math.min(18, room * 0.15), w: pr.x - pl.x, h }
      : { x: pl.x, y: pl.y - h - 8, w: pr.x - pl.x, h };
  }
  controls.place(px, app.width, app.height);
}

function onResize(w, h) {
  if (!camRef) return;
  cam.setAspect(w / h);
  if (!session) return;
  relayout();
  if (mode === 'archive') {
    const g = gridView(layout, wallCount(), w / h);
    cam.set({ x: g.x, h: g.h, y: Math.max(g.yMin, Math.min(g.yMax, cam.view.y)) });
  } else if (game) {
    cam.set(posterFit(game.level));
    void game.view.renderText(textPxFor(game.level, true));
  }
}

// ---------- lifecycle ----------
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    game?.ctrl.pause();
    app.stop();
    audio.suspend();
    void store.flushAll();
  } else {
    game?.ctrl.resume();
    app.start();
    audio.resume();
  }
});
store.installAutoFlush();
// No page zoom / pinch / scroll while playing: ctrl+wheel and Safari's gesture events are cancelled over the stage.
window.addEventListener('wheel', (e) => { if ((e.ctrlKey || mode !== 'archive') && e.target === canvas) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());

function showLoading(on, overlay = false) { loading.hidden = !on; loading.classList.toggle('is-wait', on && overlay); }
function showError(e) {
  console.error(e);
  loading.hidden = false;
  loading.classList.add('is-error');
  loading.setAttribute('role', 'alert');
  loading.textContent = String(e && e.message ? e.message : e);
}

async function start(result) {
  session = result.session;
  posters = result.posters;
  prefetched.clear();
  for (const [l, r] of [...posters]) if (l > session.currentLevel && !r.completed) { prefetched.set(l, r); posters.delete(l); }
  if (fontsMod && Array.isArray(fontsMod.cssImports) && fontsMod.cssImports.length) void loadFontCss(fontsMod.cssImports);
  const rec = await ensureRecord(session.currentLevel);
  relayout();
  ensureView(session.currentLevel);
  cam.set(posterFit(session.currentLevel));
  bindGame(session.currentLevel, 'play');
  audio.setMuted(!!prefs.muted);
  globalMute?.setMuted(!!prefs.muted);
  showLoading(false);
  app.start();
  void rec;
}

async function boot() {
  try {
    const res = await store.loadOrCreateSession({ orientation: orientationNow() });
    await start(res);
    const jump = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('level')) : NaN;
    if (Number.isFinite(jump) && jump >= 0) await /** @type {any} */ (window).__haubau.goto(jump);
  } catch (e) {
    showError(e);
  }
}

if (import.meta.env.DEV) {
  /** @type {any} */ (window).__haubau = {
    getState: () => ({
      mode, level: game?.level ?? null, state: game?.ctrl.state ?? null, transforms: game?.ls.snapshot() ?? null,
      undoDepth: game?.ls.undoDepth ?? 0, session: session && { seed: session.seed, currentLevel: session.currentLevel, highestCompleted: session.highestCompleted },
      camera: { ...cam.view }, provisionalRules: rules.provisional, regions: game?.view.regions.map((r) => ({ ids: r.ids, hex: r.hex, colourId: r.colourId, cls: r.cls })) ?? [],
    }),
    currentLevel: () => game?.rec.levelData ?? null,
    solveCurrent: () => {
      if (!game || !game.rec.levelData.solution) return false;
      game.ctrl.abort();
      const tr = game.rec.levelData.solution.transforms;
      game.ls.begin('solve', Object.keys(tr));
      for (const [id, t] of Object.entries(tr)) game.ls.setLive(id, t);
      game.ls.commit();
      return true;
    },
    /** Dev: place one shape as a player drag would (works while running on live levels). */
    pose: (id, t) => { if (!game) return false; game.ls.begin('dev', [id]); game.ls.setLive(id, t); game.ls.commit(); return true; },
    start: () => onAction('start'),
    undo: () => onAction('undo'),
    reset: () => onAction('start'),
    openArchive: () => openArchive(),
    focusLevel: (n) => focusLevel(n),
    /** Jump to a (1-based key = level0+1) poster, generating it if needed; for browser testing only. */
    goto: async (level0) => {
      const key = level0 + 1;
      unbindGame();
      if (mode === 'archive') leaveArchive();
      const rec = await ensureRecord(key);
      session.currentLevel = key;
      session.camera.focusLevel = key;
      session.camera.mode = 'play';
      store.saveSession(session);
      relayout();
      ensureView(key);
      cam.set(posterFit(key));
      bindGame(key, 'play');
      return rec.levelData.level;
    },
    select: (id) => interaction.select(id),
    // --- dev panel hooks (src/devpanel/haubauPanel.js) ---
    setVolume: (v) => audio.setVolume(v),
    regions: () => (game ? game.view.regions : []),
    ballPose: () => (game ? game.ctrl.ballPose() : null),
    /** Poster-local (y down) point -> CSS px on the stage canvas, for the current game's poster. */
    posterToScreen: (x, y) => {
      if (!game) return null;
      const o = game.view.group.position;
      return cam.worldToScreen(o.x + x, o.y - y, app.width, app.height);
    },
    /** Rebuild the current level from a different seed (dev only; the new record replaces the saved one). */
    regenerateCurrent: async (salt) => {
      if (!game) return false;
      const level = game.level;
      unbindGame();
      const old = views.get(level);
      if (old) { app.scene.remove(old.group); old.dispose(); views.delete(level); }
      posters.delete(level);
      prefetched.clear();
      restPoses.delete(level);
      const keep = session.seed;
      session.seed = `${keep}~dev${salt}`;
      try { await ensureRecord(level); } finally { session.seed = keep; }
      relayout();
      ensureView(level);
      cam.set(posterFit(level));
      bindGame(level, 'play');
      return true;
    },
  };
}

// DEV-PANEL GATE: workspace standard CLAUDE.md §12b (dev build, localhost, file:, or ?dev=1); dynamic import keeps it out of normal visitors' execution.
if (import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname) || location.protocol === 'file:' || new URLSearchParams(location.search).get('dev') === '1') {
  import('./devpanel/index.js').then((m) => m.startDevPanel()).catch((e) => console.warn('dev panel failed to load', e));
}

void boot();
