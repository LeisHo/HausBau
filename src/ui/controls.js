// @ts-check
// Icon-only HTML controls placed over each poster's controls.slot, plus the archive-view chrome.
import { iconSvg } from './icons.js';
import { contrastHex } from '../render/colourUtil.js';
import { GAME_VERSIONS, getGameVersion } from '../core/version.js';
import { deriveSeed } from '../core/rng.js';

/** ver >= 1: deterministic (from the level seed) glyph style and a poster-palette colour that keeps >= 3:1 against what is behind the buttons. */
/** @param {string|string[]} bg the backdrop colour(s) behind the buttons; the colour must reach 3:1 against every one. */
export function pickV1Look(level, seed, bg, hexOf, style0, fg0) {
  const backs = Array.isArray(bg) ? bg : [bg];
  const pick = (tag, n) => parseInt(deriveSeed(String(seed), tag).slice(0, 6), 16) % n;
  const styles = ['solid', 'line', 'block', 'cutout', 'solid', 'line'];
  const style = styles[pick('btnStyle', styles.length)] || style0;
  const pal = level.palette || {};
  const ids = [pal.ink, pal.accent, ...(pal.active || []), pal.paper, pal.background].filter(Boolean);
  const cands = [];
  for (const id of ids) {
    let h;
    try { h = hexOf ? hexOf(id) : null; } catch { h = null; }
    if (h && /^#/.test(h) && !cands.includes(h) && backs.every((k) => contrastHex(h, k) >= 3)) cands.push(h);
  }
  if (cands.length) return { style, fg: cands[pick('btnColour', cands.length)] };
  // No palette colour clears every backdrop: the neutral with the best worst-case contrast.
  const worst = (h) => Math.min(...backs.map((k) => contrastHex(h, k)));
  return { style, fg: [fg0, '#111111', '#f6f4ef'].filter(Boolean).sort((a, b) => worst(b) - worst(a))[0] };
}

const MIN_PX = 32;
const MAX_PX = 68;
// ver >= 1: tap targets never below 44px, and the size varies per level between a floor and what the slot allows.
export const V1_MIN_PX = 44;
export const V1_MAX_PX = 92;
export const V1_SIZE_FLOOR_FRAC = 0.55;

/** Deterministic 0..1 from the level seed (stable per level). @param {string} seed */
export function sizeFactorFromSeed(seed) { return (parseInt(deriveSeed(String(seed), 'buttons').slice(0, 6), 16) % 1000) / 999; }

/**
 * Button size and positions for n buttons inside a slot (CSS px). Pure, for tests.
 * @param {{x:number,y:number,w:number,h:number}} slot @param {number} n @param {string} orientation
 * @param {{version?:number, seed?:string}} [opt] ver >= 1 varies the size from the seed within the slot's capacity
 */
export function layoutButtons(slot, n, orientation, opt = {}) {
  const along = orientation === 'column' ? slot.h : slot.w;
  const across = orientation === 'column' ? slot.w : slot.h;
  const fromAlong = along / (n + (n - 1) * 0.3);
  let size;
  if ((opt.version ?? 0) >= 1) {
    const cap = Math.min(V1_MAX_PX, across, fromAlong);
    const lo = Math.min(cap, Math.max(V1_MIN_PX, cap * V1_SIZE_FLOOR_FRAC));
    size = Math.round(Math.max(V1_MIN_PX, lo + (cap - lo) * sizeFactorFromSeed(opt.seed ?? '')));
  } else size = Math.round(Math.max(MIN_PX, Math.min(MAX_PX, across, fromAlong)));
  const gap = Math.round(size * 0.3);
  const total = n * size + (n - 1) * gap;
  const cx = slot.x + slot.w / 2, cy = slot.y + slot.h / 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const off = -total / 2 + i * (size + gap);
    out.push(orientation === 'column'
      ? { x: Math.round(cx - size / 2), y: Math.round(cy + off), size }
      : { x: Math.round(cx + off), y: Math.round(cy - size / 2), size });
  }
  return out;
}

/**
 * ver 1 split groups (composer controls.split): map each group's poster slot into px with the same transform as slot -> slotPx.
 * Returns null when there is no split or slotPx is not a plain mapping of slot (a fallback strip). Pure, for tests.
 */
export function splitPositions(c, slotPx, n, opt, vw, vh) {
  const sp = c?.split, sl = c?.slot;
  if (!sp?.length || !sl || !sl.w || !sl.h) return null;
  const kx = slotPx.w / sl.w, ky = slotPx.h / sl.h;
  if (Math.abs(kx / ky - 1) > 0.02) return null;
  const out = [];
  sp.forEach((g, i) => {
    const count = i === sp.length - 1 ? n - out.length : Math.min(g.count, n - out.length);
    if (count <= 0) return;
    const r = { x: slotPx.x + (g.slot.x - sl.x) * kx, y: slotPx.y + (g.slot.y - sl.y) * ky, w: g.slot.w * kx, h: g.slot.h * ky };
    out.push(...clampIntoViewport(layoutButtons(r, count, g.orientation === 'column' ? 'column' : 'row', opt), vw, vh));
  });
  const size = Math.min(...out.map((p) => p.size));
  return out.map((p) => ({ ...p, x: p.x + (p.size - size) / 2, y: p.y + (p.size - size) / 2, size }));
}

/** Keep a run of buttons fully on screen. */
function clampIntoViewport(pos, vw, vh) {
  if (!pos.length) return pos;
  const s = pos[0].size;
  let dx = 0, dy = 0;
  const minX = Math.min(...pos.map((p) => p.x)), maxX = Math.max(...pos.map((p) => p.x + s));
  const minY = Math.min(...pos.map((p) => p.y)), maxY = Math.max(...pos.map((p) => p.y + s));
  if (minX < 4) dx = 4 - minX; else if (maxX > vw - 4) dx = vw - 4 - maxX;
  if (minY < 4) dy = 4 - minY; else if (maxY > vh - 4) dy = vh - 4 - maxY;
  return pos.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
}

function makeButton(cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `hb-btn ${cls}`;
  return b;
}

/** Which buttons a poster shows (prompt v2 section 2). `levelNo` is 0-based. Pure, for tests. */
export function buttonNames(levelNo, mode, flags = {}) {
  const names = ['start'];
  if (mode === 'replay') names.push('watch');
  if (levelNo >= 3 && flags.undo !== false) names.push('undo');
  if (levelNo >= 1 && flags.archive !== false) names.push('archive');
  if (levelNo >= 1 && flags.mute !== false && !flags.globalMute) names.push('mute');
  return names;
}

/**
 * Per-poster controls.
 * @param {{host:HTMLElement, onAction:(name:string)=>void, hex?:(id:string)=>string}} o
 */
export function createControls(o) {
  const root = document.createElement('div');
  root.className = 'hb-controls';
  root.setAttribute('role', 'toolbar');
  o.host.appendChild(root);
  /** @type {{name:string, el:HTMLButtonElement}[]} */
  let buttons = [];
  let orientation = 'row';
  let fg = '#111', bg = '#fff', style = 'solid';
  let muted = false;
  let seed = '';
  /** @type {any} */
  let ctl = {};
  const version = getGameVersion();
  let muteLabels = { on: 'Mute sound', off: 'Turn sound on' };
  let startLabels = { start: 'Start', restart: 'Restart' };
  let startRunning = false;
  const s = (t, k, dflt) => (t[k] && t[k] !== k ? t[k] : dflt);

  function configure({ level, strings, mode, bgHex, levelNo = 0 }) {
    root.textContent = '';
    const c = level.controls || {};
    ctl = c;
    seed = String(level.seed ?? '');
    orientation = c.orientation === 'column' ? 'column' : 'row';
    style = c.iconStyle || level.style?.iconStyle || 'solid';
    fg = c.colour || '#111111';
    bg = c.bg || c.localBg || bgHex || '#ffffff';
    if (version >= 1) ({ style, fg } = pickV1Look(level, seed, c.backdrops?.length ? c.backdrops : bg, o.hex, style, fg));
    if (!(version >= 1 && c.backdrops?.length) && contrastHex(fg, bg) < 3) fg = contrastHex('#111111', bg) > contrastHex('#f6f4ef', bg) ? '#111111' : '#f6f4ef';
    root.style.setProperty('--hb-fg', fg);
    root.style.setProperty('--hb-bg', bg);
    root.setAttribute('aria-label', strings.fmt('poster', { n: level.level }));
    const names = buttonNames(levelNo, mode, { ...c, globalMute: version >= 1 });
    startRunning = false;
    startLabels = { start: strings.start, restart: s(strings, 'restart', strings.resetLevel || 'Restart') };
    muteLabels = { on: s(strings, 'mute', 'Mute sound'), off: s(strings, 'unmute', 'Turn sound on') };
    const labels = {
      start: strings.start, undo: strings.undo, archive: strings.openArchive,
      watch: s(strings, 'watchSolution', 'Watch solution'),
      mute: muted ? muteLabels.off : muteLabels.on,
    };
    buttons = names.map((name) => {
      const el = makeButton(`hb-${name}`);
      el.innerHTML = iconSvg(name === 'mute' ? (muted ? 'muted' : 'sound') : name, style, fg, bg, version);
      if (name === 'mute') el.setAttribute('aria-pressed', String(muted));
      el.setAttribute('aria-label', labels[name]);
      el.title = labels[name];
      el.addEventListener('click', (e) => { e.stopPropagation(); o.onAction(name); });
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      root.appendChild(el);
      return { name, el };
    });
    root.setAttribute('aria-orientation', orientation === 'column' ? 'vertical' : 'horizontal');
  }

  return {
    root,
    configure,
    get count() { return buttons.length; },
    /** @param {{canStart:boolean, canUndo:boolean, canWatch?:boolean, running:boolean}} s */
    setState(s) {
      if (!!s.running !== startRunning) {
        startRunning = !!s.running;
        const b = buttons.find((x) => x.name === 'start');
        if (b) {
          b.el.innerHTML = iconSvg(startRunning ? 'reset' : 'start', style, fg, bg, version);
          const label = startRunning ? startLabels.restart : startLabels.start;
          b.el.setAttribute('aria-label', label);
          b.el.title = label;
        }
      }
      for (const { name, el } of buttons) {
        const enabled = name === 'start' ? s.canStart : name === 'watch' ? (s.canWatch ?? s.canStart) : name === 'undo' ? s.canUndo : true;
        if (el.disabled === !enabled) continue;
        if (!enabled && document.activeElement === el) el.blur();
        el.disabled = !enabled;
      }
      root.classList.toggle('is-running', !!s.running);
    },
    /** @param {{x:number,y:number,w:number,h:number}|null} slotPx @param {number} vw @param {number} vh */
    place(slotPx, vw, vh) {
      if (!slotPx) { root.hidden = true; return; }
      root.hidden = false;
      const pos = splitPositions(ctl, slotPx, buttons.length, { version, seed }, vw, vh)
        || clampIntoViewport(layoutButtons(slotPx, buttons.length, orientation, { version, seed }), vw, vh);
      buttons.forEach(({ el }, i) => {
        const p = pos[i];
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
        el.style.width = el.style.height = `${p.size}px`;
      });
    },
    setVisible(v) { root.classList.toggle('is-hidden', !v); root.inert = !v; },
    setMuted(m) {
      muted = !!m;
      const b = buttons.find((x) => x.name === 'mute');
      if (!b) return;
      b.el.innerHTML = iconSvg(muted ? 'muted' : 'sound', style, fg, bg, version);
      b.el.setAttribute('aria-pressed', String(muted));
      b.el.setAttribute('aria-label', muted ? muteLabels.off : muteLabels.on);
      b.el.title = b.el.getAttribute('aria-label') || '';
    },
    dispose() { root.remove(); },
  };
}

/**
 * Archive view chrome: Reset Progress (two-step, no modal) and back-to-current.
 * @param {{host:HTMLElement, onResetProgress:()=>void, onReturn:()=>void}} o
 */
export function createArchiveChrome(o) {
  const root = document.createElement('div');
  root.className = 'hb-archive-chrome';
  o.host.appendChild(root);
  const version = getGameVersion();
  const reset = makeButton('hb-reset-progress');
  const back = makeButton('hb-current');
  const ver = makeVersionSelector();
  const promptBtn = makeButton('hb-prompt-btn');
  promptBtn.innerHTML = iconSvg('prompt', 'line', '#1b1b19', '#e8e5de', version);
  promptBtn.setAttribute('aria-label', 'Prompt behind this version');
  promptBtn.setAttribute('aria-haspopup', 'dialog');
  promptBtn.title = 'Prompt behind this version';
  promptBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const { openPromptPanel } = await import('./promptPanel.js');
    await openPromptPanel({ version, host: o.host, returnFocus: promptBtn });
  });
  root.append(back, ver.el, promptBtn, reset);
  let armed = false;
  /** @type {any} */
  let strings = null;
  const fg = '#1b1b19', bg = '#e8e5de', warn = '#d4371c';

  function paint() {
    reset.innerHTML = armed ? iconSvg('resetProgress', 'cutout', warn, '#ffffff', version) : iconSvg('resetProgress', 'line', fg, bg, version);
    reset.classList.toggle('is-armed', armed);
    reset.setAttribute('aria-pressed', String(armed));
    if (strings) reset.setAttribute('aria-label', armed ? strings.confirmResetProgress : strings.resetProgress);
    reset.title = reset.getAttribute('aria-label') || '';
  }
  function disarm() { if (armed) { armed = false; paint(); } }

  reset.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!armed) { armed = true; paint(); return; }
    armed = false;
    paint();
    o.onResetProgress();
  });
  back.addEventListener('click', (e) => { e.stopPropagation(); disarm(); o.onReturn(); });
  for (const b of [reset, back, ver.el, promptBtn]) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  const elsewhere = (e) => { if (armed && !reset.contains(/** @type {Node} */ (e.target))) disarm(); };
  const onKey = (e) => { if (e.key === 'Escape') disarm(); };
  document.addEventListener('pointerdown', elsewhere, true);
  document.addEventListener('keydown', onKey);
  reset.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== reset) disarm(); }, 0));

  back.innerHTML = iconSvg('current', 'line', fg, bg, version);
  paint();

  return {
    root,
    get armed() { return armed; },
    disarm,
    setStrings(s) {
      strings = s;
      back.setAttribute('aria-label', s.backToCurrent);
      back.title = s.backToCurrent;
      paint();
    },
    setVisible(v) { root.classList.toggle('is-hidden', !v); root.inert = !v; if (!v) { disarm(); ver.close(); } },
    dispose() {
      ver.dispose();
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}

/** Search string with ?ver replaced, other params kept. @param {string} search @param {number} v */
export function searchWithVersion(search, v) {
  const p = new URLSearchParams(search);
  p.set('ver', String(v));
  return `?${p.toString()}`;
}

/** Version button ("v1") + dropdown of every GAME_VERSIONS entry; picking one reloads with ?ver=N. Present in every version. */
function makeVersionSelector() {
  const el = document.createElement('div');
  el.className = 'hb-version';
  const cur = getGameVersion();
  const btn = makeButton('hb-version-btn');
  btn.innerHTML = `<span class="hb-version-label">v${cur}</span><svg viewBox="0 0 24 24" class="hb-version-caret" aria-hidden="true"><path d="M5 17 L12 7 L19 17 Z" fill="currentColor"/></svg>`;
  btn.setAttribute('aria-label', 'Game version');
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.title = 'Game version';
  const list = document.createElement('ul');
  list.className = 'hb-version-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  for (const v of GAME_VERSIONS) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hb-version-item';
    b.textContent = `v${v}`;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(v === cur));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (v === cur) { close(); return; }
      location.search = searchWithVersion(location.search, v);
    });
    li.appendChild(b);
    list.appendChild(li);
  }
  el.append(btn, list);
  function close() { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  btn.addEventListener('click', (e) => { e.stopPropagation(); list.hidden = !list.hidden; btn.setAttribute('aria-expanded', String(!list.hidden)); });
  const away = (e) => { if (!list.hidden && !el.contains(/** @type {Node} */ (e.target))) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('pointerdown', away, true);
  document.addEventListener('keydown', onKey);
  return { el, close, dispose() { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', onKey); el.remove(); } };
}

/** ver >= 1: one small faint mute toggle fixed to the window's bottom-right corner, always present. */
export function createGlobalMute(/** @type {{host:HTMLElement, onToggle:()=>void}} */ o) {
  const el = makeButton('hb-global-mute');
  el.classList.add('hb-global-mute');
  let muted = false;
  let labels = { on: 'Mute sound', off: 'Turn sound on' };
  function paint() {
    el.innerHTML = iconSvg(muted ? 'muted' : 'sound', 'cutout', '#1b1b19', '#e8e5de', 1);
    const l = muted ? labels.off : labels.on;
    el.setAttribute('aria-label', l);
    el.setAttribute('aria-pressed', String(muted));
    el.title = l;
  }
  el.addEventListener('click', (e) => { e.stopPropagation(); o.onToggle(); });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  o.host.appendChild(el);
  paint();
  return {
    el,
    setMuted(m) { muted = !!m; paint(); },
    setLabels(l) { labels = l; paint(); },
    dispose() { el.remove(); },
  };
}
