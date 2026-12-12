// @ts-check
// Font CSS loading (bundled @fontsource packages) and fontId → CSS family resolution for the text canvas.

// Static glob so Vite bundles only these weight files; each is fetched lazily when a poster needs it.
const CSS = import.meta.glob('/node_modules/@fontsource/*/{400,500,600,700,800,900}.css');

const ACRONYM = { dm: 'DM', ibm: 'IBM', jp: 'JP', kr: 'KR', sc: 'SC', tc: 'TC' };
/** 'dm-serif-display' → 'DM Serif Display' (fontsource family naming). */
export const familyFromId = (id) =>
  String(id).split('-').map((w) => ACRONYM[w] || w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const LANG_COMPANION = { ja: 'noto-sans-jp', ko: 'noto-sans-kr', hi: 'noto-sans-devanagari' };

/** Spec strings like '@fontsource/archivo/700.css' (or bare 'archivo/700'). */
export function cssKey(spec) {
  const s = String(spec).replace(/^\/?(node_modules\/)?/, '');
  const full = s.startsWith('@fontsource/') ? s : `@fontsource/${s}`;
  return `/node_modules/${full.endsWith('.css') ? full : `${full}.css`}`;
}

const loaded = new Set();
/** Import the listed font CSS files once each. Unknown specs are ignored. */
export async function loadFontCss(specs) {
  await Promise.all(specs.map((spec) => {
    const key = cssKey(spec);
    if (loaded.has(key) || !CSS[key]) return null;
    loaded.add(key);
    return CSS[key]().catch(() => loaded.delete(key));
  }));
}

/** Default CSS list when the fonts module gives none: every bundled family at 400 and 700. */
export function defaultCssList() {
  return Object.keys(CSS).filter((k) => /\/(400|700)\.css$/.test(k));
}

/** CSS for every font id + weight a poster uses (plus companions for its languages). */
export function cssForLevel(level, fontsMod) {
  const out = new Set();
  const ids = new Set();
  for (const t of level.texts || []) {
    ids.add(t.fontId);
    if (LANG_COMPANION[t.lang]) ids.add(LANG_COMPANION[t.lang]);
    const w = Math.min(900, Math.max(400, Math.round((t.weight || 400) / 100) * 100));
    for (const id of ids) out.add(`@fontsource/${packageOf(id, fontsMod)}/${w}.css`);
    ids.clear();
  }
  return [...out];
}

function packageOf(id, fontsMod) {
  const rec = fontsMod?.FONTS && (Array.isArray(fontsMod.FONTS) ? fontsMod.FONTS.find((f) => f.id === id) : fontsMod.FONTS[id]);
  return (rec && (rec.package || rec.pkg)) ? String(rec.package || rec.pkg).replace('@fontsource/', '') : id;
}

/**
 * @param {any} fontsMod src/text/fonts.js when present
 * @returns {import('./textCanvas.js').FontResolver}
 */
export function createFontResolver(fontsMod) {
  const lookup = (id) => {
    const reg = fontsMod?.FONTS;
    const rec = reg && (Array.isArray(reg) ? reg.find((f) => f.id === id) : reg[id]);
    return rec && rec.family ? rec.family : familyFromId(id);
  };
  return (fontId, lang) => {
    const fallbacks = [];
    const comp = LANG_COMPANION[lang];
    if (comp && comp !== fontId) fallbacks.push(lookup(comp));
    if (fontId !== 'noto-sans') fallbacks.push(lookup('noto-sans'));
    return { family: lookup(fontId), fallbacks };
  };
}
