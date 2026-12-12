// @ts-check
// Icon-only HTML controls placed over each poster's controls.slot, plus the archive-view chrome.
import { iconSvg } from './icons.js';
import { contrastHex } from '../render/colourUtil.js';

const MIN_PX = 32;
const MAX_PX = 68;

/** Button size and positions for n buttons inside a slot (CSS px). Pure, for tests. */
export function layoutButtons(slot, n, orientation) {
  const along = orientation === 'column' ? slot.h : slot.w;
  const across = orientation === 'column' ? slot.w : slot.h;
  const fromAlong = along / (n + (n - 1) * 0.3);
  const size = Math.round(Math.max(MIN_PX, Math.min(MAX_PX, across, fromAlong)));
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
  if (levelNo >= 1 && flags.mute !== false) names.push('mute');
  return names;
}

/**
 * Per-poster controls.
 * @param {{host:HTMLElement, onAction:(name:string)=>void}} o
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
  let muteLabels = { on: 'Mute sound', off: 'Turn sound on' };
  let startLabels = { start: 'Start', restart: 'Restart' };
  let startRunning = false;
  const s = (t, k, dflt) => (t[k] && t[k] !== k ? t[k] : dflt);

  function configure({ level, strings, mode, bgHex, levelNo = 0 }) {
    root.textContent = '';
    const c = level.controls || {};
    orientation = c.orientation === 'column' ? 'column' : 'row';
    style = c.iconStyle || level.style?.iconStyle || 'solid';
    fg = c.colour || '#111111';
    bg = c.bg || c.localBg || bgHex || '#ffffff';
    if (contrastHex(fg, bg) < 3) fg = contrastHex('#111111', bg) > contrastHex('#f6f4ef', bg) ? '#111111' : '#f6f4ef';
    root.style.setProperty('--hb-fg', fg);
    root.style.setProperty('--hb-bg', bg);
    root.setAttribute('aria-label', strings.fmt('poster', { n: level.level }));
    const names = buttonNames(levelNo, mode, c);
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
      el.innerHTML = iconSvg(name === 'mute' ? (muted ? 'muted' : 'sound') : name, style, fg, bg);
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
          b.el.innerHTML = iconSvg(startRunning ? 'reset' : 'start', style, fg, bg);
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
      const pos = clampIntoViewport(layoutButtons(slotPx, buttons.length, orientation), vw, vh);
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
      b.el.innerHTML = iconSvg(muted ? 'muted' : 'sound', style, fg, bg);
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
  const reset = makeButton('hb-reset-progress');
  const back = makeButton('hb-current');
  root.append(back, reset);
  let armed = false;
  /** @type {any} */
  let strings = null;
  const fg = '#1b1b19', bg = '#e8e5de', warn = '#d4371c';

  function paint() {
    reset.innerHTML = armed ? iconSvg('resetProgress', 'cutout', warn, '#ffffff') : iconSvg('resetProgress', 'line', fg, bg);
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
  for (const b of [reset, back]) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  const elsewhere = (e) => { if (armed && !reset.contains(/** @type {Node} */ (e.target))) disarm(); };
  const onKey = (e) => { if (e.key === 'Escape') disarm(); };
  document.addEventListener('pointerdown', elsewhere, true);
  document.addEventListener('keydown', onKey);
  reset.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== reset) disarm(); }, 0));

  back.innerHTML = iconSvg('current', 'line', fg, bg);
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
    setVisible(v) { root.classList.toggle('is-hidden', !v); root.inert = !v; if (!v) disarm(); },
    dispose() {
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
