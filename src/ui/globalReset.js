// @ts-check
// ver >= 1: faint fixed Reset Progress button above the global mute; same two-step confirm as the archive's.
import { iconSvg } from './icons.js';

/** @param {{host:HTMLElement, onReset:()=>void}} o */
export function createGlobalReset(o) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'hb-btn hb-global-mute hb-global-reset';
  let armed = false;
  /** @type {any} */
  let strings = null;
  function paint() {
    el.innerHTML = armed ? iconSvg('resetProgress', 'cutout', '#d4371c', '#ffffff', 1) : iconSvg('resetProgress', 'cutout', '#1b1b19', '#e8e5de', 1);
    const l = strings ? (armed ? strings.confirmResetProgress : strings.resetProgress) : (armed ? 'Confirm: reset all progress' : 'Reset progress');
    el.setAttribute('aria-label', l);
    el.setAttribute('aria-pressed', String(armed));
    el.title = l;
    el.classList.toggle('is-armed', armed);
  }
  const disarm = () => { if (armed) { armed = false; paint(); } };
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!armed) { armed = true; paint(); return; }
    armed = false;
    paint();
    o.onReset();
  });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== el) disarm(); }, 0));
  document.addEventListener('pointerdown', (e) => { if (armed && !el.contains(/** @type {Node} */ (e.target))) disarm(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') disarm(); });
  o.host.appendChild(el);
  paint();
  return { el, setStrings(s) { strings = s; paint(); }, disarm };
}
