// @ts-check
// Writes poster previews as SVG for visual inspection: node scripts/render-svg.js [seedHex] [levels e.g. 1-6] [landscape|portrait] [--zones]
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { getColour } from '../src/colour/colourIndex.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (id) => (id && id.startsWith('#') ? id : getColour(id).hex);
const pts = (p) => p.map(([x, y]) => `${x},${y}`).join(' ');

let fontFamilies = {};
try {
  const fonts = (await import('../src/data/fonts.json', { with: { type: 'json' } })).default;
  for (const f of fonts.fonts || fonts) fontFamilies[f.id] = f.family;
} catch { fontFamilies = {}; }
const family = (id) => `'${fontFamilies[id] || id}', sans-serif`;

/** SVG for a shape {type:'circle'|'polygon'}. */
function shapeSvg(shape, fill, extra = '', holes) {
  if (shape.type === 'circle') return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" fill="${fill}" ${extra}/>`;
  if (holes && holes.length) {
    const d = [shape.points, ...holes].map((ring) => `M${ring.map(([x, y]) => `${x} ${y}`).join(' L')} Z`).join(' ');
    return `<path d="${d}" fill="${fill}" fill-rule="evenodd" ${extra}/>`;
  }
  return `<polygon points="${pts(shape.points)}" fill="${fill}" ${extra}/>`;
}

/** Text block → SVG group (rotation about box centre, one <text> per line). */
function textSvg(t) {
  const cx = t.box.x + t.box.w / 2, cy = t.box.y + t.box.h / 2;
  const deg = (t.rotation * 180) / Math.PI;
  const anchor = t.align === 'right' ? 'end' : t.align === 'center' ? 'middle' : 'start';
  const x = t.align === 'right' ? t.box.x + t.box.w : t.align === 'center' ? cx : t.box.x;
  const lines = t.lines || [t.text];
  const out = lines.map((l, i) => {
    const y = t.box.y + t.size * 0.78 + i * t.size * t.lineHeight;
    return `<text x="${x}" y="${y}" font-family="${esc(family(t.fontId))}" font-size="${t.size}" font-weight="${t.weight}" letter-spacing="${(t.letterSpacing * t.size).toFixed(2)}" text-anchor="${anchor}" fill="${t.colour}"${t.upper ? ' style="text-transform:uppercase"' : ''}>${esc(l)}</text>`;
  }).join('');
  return `<g transform="rotate(${deg.toFixed(3)} ${cx} ${cy})" data-tier="${t.tier}" data-role="${t.role}">${out}</g>`;
}

function ballSvg(b, bg) {
  const c = b.hex || hex(b.colour);
  if (b.styleId === 'ring') return `<circle cx="${b.x}" cy="${b.y}" r="${b.r * 0.86}" fill="none" stroke="${c}" stroke-width="${b.r * 0.28}"/>`;
  if (b.styleId === 'ring-dot') return `<circle cx="${b.x}" cy="${b.y}" r="${b.r * 0.86}" fill="none" stroke="${c}" stroke-width="${b.r * 0.28}"/><circle cx="${b.x}" cy="${b.y}" r="${b.r * 0.34}" fill="${c}"/>`;
  if (b.styleId === 'halved') return `<circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="${bg}" stroke="${c}" stroke-width="${b.r * 0.12}"/><path d="M${b.x - b.r} ${b.y} A${b.r} ${b.r} 0 0 0 ${b.x + b.r} ${b.y} Z" fill="${c}"/>`;
  return `<circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="${c}"/>`;
}

function controlsSvg(c) {
  const s = c.iconSize, out = [];
  const icons = ['start', 'reset', 'undo'];
  icons.forEach((name, i) => {
    const x = c.orientation === 'row' ? c.slot.x + i * (s + c.gap) : c.slot.x;
    const y = c.orientation === 'row' ? c.slot.y : c.slot.y + i * (s + c.gap);
    if (c.bg) out.push(`<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${c.bg}"/>`);
    const m = s * 0.25, col = c.colour;
    if (name === 'start') out.push(`<polygon points="${x + m},${y + m} ${x + s - m},${y + s / 2} ${x + m},${y + s - m}" fill="${col}"/>`);
    if (name === 'reset') out.push(`<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s * 0.27}" fill="none" stroke="${col}" stroke-width="${s * 0.09}"/><rect x="${x + s / 2 - s * 0.06}" y="${y + m * 0.6}" width="${s * 0.12}" height="${s * 0.3}" fill="${col}"/>`);
    if (name === 'undo') out.push(`<path d="M${x + s - m} ${y + s - m} L${x + s - m} ${y + s / 2} L${x + m * 1.6} ${y + s / 2}" fill="none" stroke="${col}" stroke-width="${s * 0.09}"/><polygon points="${x + m},${y + s / 2} ${x + m * 1.8},${y + s / 2 - s * 0.14} ${x + m * 1.8},${y + s / 2 + s * 0.14}" fill="${col}"/>`);
  });
  return out.join('');
}

/**
 * @param {{ poster:{width:number,height:number}, palette:any, style:any, composition:any, objects?:any[], ball?:any, target?:any }} view
 * @param {{ zones?: boolean }} [opts]
 */
export function renderSvg(view, opts = {}) {
  const { width: W, height: H } = view.poster;
  const C = view.composition;
  const bg = hex(view.palette.background);
  const tex = view.style?.texture ?? 'none';
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  parts.push(`<defs>
    <pattern id="halftone" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.6" fill="#000" fill-opacity="0.18"/></pattern>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
  </defs>`);
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${bg}"/>`);
  const F = C.frame;
  if (F) parts.push(`<rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" fill="${bg}"/>`);
  for (const d of C.decor) {
    const fill = hex(d.colour);
    if (tex === 'misregister' && d.layer !== 'border' && d.role !== 'field') parts.push(`<g transform="translate(3,-2)" opacity="0.35">${shapeSvg(d.shape, fill, '', d.holes)}</g>`);
    parts.push(shapeSvg(d.shape, fill, `data-layer="${d.layer}" data-collision="${d.collision}" data-role="${d.role}"`, d.holes));
    if (tex === 'halftone' && d.layer !== 'border' && d.role === 'figure') parts.push(shapeSvg(d.shape, 'url(#halftone)', '', d.holes));
  }
  for (const o of view.objects || []) {
    const local = o.shape.type === 'circle' ? { type: 'circle', cx: o.x, cy: o.y, r: o.shape.r } : { type: 'polygon', points: o.shape.points.map(([x, y]) => [o.x + x * Math.cos(o.rot) - y * Math.sin(o.rot), o.y + x * Math.sin(o.rot) + y * Math.cos(o.rot)]) };
    parts.push(shapeSvg(local, hex(o.colourId ?? view.palette.ink), `data-object="${o.id}" stroke="${hex(view.palette.ink)}" stroke-width="1.5" stroke-dasharray="5 4"`));
  }
  for (const t of C.textSlots) parts.push(textSvg(t));
  if (C.swatchSlot) {
    const s = C.swatchSlot, fill = hex(view.target?.colourId ?? view.palette.target ?? view.palette.accent ?? view.palette.ink);
    parts.push(s.shape === 'circle' ? `<circle cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" r="${s.w / 2}" fill="${fill}"/>` : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${fill}"/>`);
  }
  if (C.controls) parts.push(controlsSvg(C.controls));
  const ball = view.ball ?? C.ball;
  if (ball) parts.push(ballSvg(ball, bg));
  if (tex === 'grain') parts.push(`<rect x="0" y="0" width="${W}" height="${H}" filter="url(#grain)" fill="#000"/>`);
  if (opts.zones) {
    const o = [];
    for (const z of C.zones.protected) o.push(`<polygon points="${pts(z.poly)}" fill="#ff0000" fill-opacity="0.12" stroke="#ff0000" stroke-width="1.5"/>`);
    for (const z of C.zones.restricted) o.push(`<polygon points="${pts(z.poly)}" fill="none" stroke="#ff8800" stroke-dasharray="6 4"/>`);
    const R = C.gameplayRegions.route;
    o.push(`<rect x="${R.x}" y="${R.y}" width="${R.w}" height="${R.h}" fill="#0066ff" fill-opacity="0.07" stroke="#0066ff" stroke-dasharray="10 6"/>`);
    for (const p of C.gameplayRegions.parking) o.push(`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="#00aa44" fill-opacity="0.12" stroke="#00aa44"/>`);
    for (const a of C.gameplayRegions.anchors) o.push(`<circle cx="${a.x}" cy="${a.y}" r="5" fill="#aa00ff"/>`);
    for (const d of C.decor) if (d.collision === 'solid') o.push(shapeSvg(d.shape, 'none', 'stroke="#000" stroke-width="1" stroke-dasharray="2 3"', d.holes));
    if (F) o.push(`<rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" fill="none" stroke="#ff00aa" stroke-width="2"/>`);
    parts.push(`<g data-overlay="zones">${o.join('')}</g>`);
  }
  parts.push('</svg>');
  return parts.join('\n');
}

/** Placeholder editorial copy for previews only (real copy comes from src/text). */
function previewCopy(rng, ctx) {
  const heads = ['Form Follows Colour', 'Studies in Passage', 'The Open Field', 'Notes on Weight', 'A Line Descends', 'Gravity and Ground'];
  const subs = ['Exhibition of works on paper', 'Lectures and demonstrations', 'A series in five parts', 'Printed matter, 1926 edition'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return {
    secondary: { text: rng.pick(heads), role: 'title' },
    tertiary: { text: `Bring the ball to the ground in ${ctx.targetName}`, role: 'instruction' },
    fine: { text: rng.pick(subs), role: 'caption' },
    meta: [
      { text: `No. ${String(ctx.level).padStart(3, '0')}`, role: 'edition' },
      { text: `${rng.int(1, 28)} ${rng.pick(months)} ${rng.int(1919, 1968)}`, role: 'date' },
      { text: rng.pick(['Haus der Farbe', 'Atelier Nord', 'Galerie Linie', 'Werkstatt 7']), role: 'publisher' },
    ],
  };
}

/** Parse "1-6" or "3,5,9". */
function parseLevels(s) {
  if (!s) return [1, 2, 3, 4, 5, 6];
  if (s.includes('-')) { const [a, b] = s.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }
  return s.split(',').map(Number);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const seed = args[0] || 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const levels = parseLevels(args[1]);
  const orientation = args[2] || 'landscape';
  const zones = process.argv.includes('--zones');
  const { planPoster } = await import('../src/level/posterPlan.js');
  const dir = join(ROOT, 'working', 'previews');
  mkdirSync(dir, { recursive: true });
  const history = { strategies: [], styles: [], borders: [] };
  for (const level of levels) {
    const t0 = performance.now();
    const p = planPoster({ sessionSeed: seed, level, orientation, history, copy: previewCopy });
    const ms = Math.round(performance.now() - t0);
    if (!p) { console.log(`level ${level}: no composition`); continue; }
    const svg = renderSvg({ poster: p.poster, palette: p.palette, style: p.style, composition: p.composition }, { zones });
    const file = join(dir, `${seed.slice(0, 8)}-${level}${zones ? '-zones' : ''}.svg`);
    writeFileSync(file, svg);
    const c = p.composition;
    console.log(`L${level} ${p.style.familyId}/${c.strategyIds.join('+')} border=${c.border.kind} primary=${c.primary} design=${c.scores.design} gameplay=${c.scores.gameplay} cands=${c.scores.candidates} ${ms}ms -> ${file}`);
    history.strategies.unshift(c.strategyIds); history.styles.unshift(p.style.familyId); history.borders.unshift(c.border.kind);
  }
}
