// @ts-check
// Draws a poster's TextBlocks into one canvas with the real fonts, fitting each block inside its box.

/**
 * @typedef {{family:string, fallbacks:string[]}} FontInfo
 * @typedef {(fontId:string, lang:string) => FontInfo} FontResolver
 */

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const MIN_SCALE = 0.25;

/** CSS font shorthand. */
export function fontString(info, weight, italic, px) {
  const fam = [info.family, ...info.fallbacks].map((f) => `"${f}"`).join(', ');
  return `${italic ? 'italic ' : ''}${weight} ${px}px ${fam}, sans-serif`;
}

/** Load every family/weight a poster needs; resolves even if some fail (falls back to the stack). */
export async function loadPosterFonts(texts, resolve) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const jobs = new Map();
  for (const t of texts) {
    const info = resolve(t.fontId, t.lang);
    const sample = t.upper ? t.text.toUpperCase() : t.text;
    for (const fam of [info.family, ...info.fallbacks]) {
      const key = `${fam}|${t.weight}|${t.italic}`;
      const prev = jobs.get(key);
      jobs.set(key, { fam, weight: t.weight, italic: t.italic, sample: (prev ? prev.sample : '') + sample });
    }
  }
  await Promise.all([...jobs.values()].map((j) =>
    document.fonts.load(`${j.italic ? 'italic ' : ''}${j.weight} 32px "${j.fam}"`, j.sample.slice(0, 200)).catch(() => [])));
}

/**
 * Break text into lines that fit `maxW` at the context's current font. Words for spaced scripts, characters for CJK.
 * Explicit newlines are respected.
 * @param {(s:string)=>number} measure
 */
export function wrapLines(text, maxW, measure, maxLines) {
  const out = [];
  for (const para of text.split('\n')) {
    const cjk = CJK.test(para);
    const tokens = cjk ? [...para] : para.split(/(\s+)/).filter((s) => s.length);
    let line = '';
    for (const tok of tokens) {
      const cand = line + tok;
      if (!line || measure(cand.trimEnd()) <= maxW) line = cand;
      else { out.push(line.trimEnd()); line = /^\s+$/.test(tok) ? '' : tok; }
    }
    out.push(line.trimEnd());
  }
  return out.length > maxLines ? null : out;
}

/**
 * Find the largest size ≤ requested at which the block fits its box within maxLines.
 * Pure given a measure function, so it can be unit-tested.
 * @param {{text:string, size:number, lineHeight:number, maxLines:number, box:{w:number,h:number}, rotation:number}} t
 * @param {(s:string, size:number)=>number} measureAt width in the same units as size
 */
export function fitBlock(t, measureAt) {
  const quarter = Math.abs(Math.round((t.rotation || 0) / (Math.PI / 2))) % 2 === 1;
  const boxW = t.box.w, boxH = t.box.h;
  const maxLines = Math.max(1, t.maxLines || 1);
  let size = t.size;
  for (let i = 0; i < 60; i++) {
    const lines = wrapLines(t.text, boxW, (s) => measureAt(s, size), maxLines);
    if (lines) {
      const widest = Math.max(...lines.map((l) => measureAt(l, size)));
      const h = size * (lines.length - 1) * (t.lineHeight || 1.1) + size;
      if (widest <= boxW + 1e-6 && h <= boxH + 1e-6) return { size, lines, quarter };
    }
    if (size <= t.size * MIN_SCALE) break;
    size *= 0.94;
  }
  const lines = wrapLines(t.text, Infinity, (s) => measureAt(s, size), Infinity) || [t.text];
  return { size, lines, quarter };
}

/**
 * Render all blocks into a canvas covering the poster.
 * @param {HTMLCanvasElement} canvas
 * @param {any[]} texts TextBlocks (poster units)
 * @param {{width:number,height:number}} poster
 * @param {number} pxPerUnit
 * @param {FontResolver} resolve
 */
export function drawTexts(canvas, texts, poster, pxPerUnit, resolve) {
  canvas.width = Math.max(1, Math.round(poster.width * pxPerUnit));
  canvas.height = Math.max(1, Math.round(poster.height * pxPerUnit));
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'alphabetic';
  const c = /** @type {any} */ (ctx);

  for (const t of texts) {
    const info = resolve(t.fontId, t.lang);
    const str = t.upper ? t.text.toUpperCase() : t.text;
    if ('lang' in c) c.lang = t.lang;
    canvas.setAttribute('lang', t.lang);
    const spacingEm = t.letterSpacing || 0;
    const measureAt = (s, size) => {
      ctx.font = fontString(info, t.weight, t.italic, size * pxPerUnit);
      if ('letterSpacing' in c) c.letterSpacing = `${spacingEm * size * pxPerUnit}px`;
      const m = ctx.measureText(s).width;
      const extra = 'letterSpacing' in c ? 0 : spacingEm * size * pxPerUnit * Math.max(0, [...s].length - 1);
      // letterSpacing adds trailing space after the last glyph; remove it so alignment is optical
      const trail = 'letterSpacing' in c ? spacingEm * size * pxPerUnit : 0;
      return (m + extra - trail) / pxPerUnit;
    };
    const fit = fitBlock({ ...t, text: str }, measureAt);
    const size = fit.size;
    const px = size * pxPerUnit;
    ctx.font = fontString(info, t.weight, t.italic, px);
    if ('letterSpacing' in c) c.letterSpacing = `${spacingEm * px}px`;
    ctx.fillStyle = t.colour;

    const cx = (t.box.x + t.box.w / 2) * pxPerUnit, cy = (t.box.y + t.box.h / 2) * pxPerUnit;
    const w = t.box.w * pxPerUnit, h = t.box.h * pxPerUnit;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t.rotation || 0);
    const lh = px * (t.lineHeight || 1.1);
    const blockH = lh * (fit.lines.length - 1) + px;
    const m = ctx.measureText('Hg');
    const ascent = m.actualBoundingBoxAscent || px * 0.8;
    const descent = m.actualBoundingBoxDescent || px * 0.2;
    const capBox = ascent + descent;
    let top;
    if (t.vAlign === 'top') top = -h / 2;
    else if (t.vAlign === 'bottom') top = h / 2 - blockH;
    else top = -blockH / 2;
    fit.lines.forEach((line, i) => {
      const lw = measureAt(line, size) * pxPerUnit;
      let x = -w / 2;
      if (t.align === 'center') x = -lw / 2;
      else if (t.align === 'right') x = w / 2 - lw;
      // baseline placed so the glyph box (ascent+descent) is centred in each px-tall line slot
      const baseline = top + i * lh + (px - capBox) / 2 + ascent;
      if ('letterSpacing' in c || !spacingEm) ctx.fillText(line, x, baseline);
      else drawSpaced(ctx, line, x, baseline, spacingEm * px);
    });
    ctx.restore();
  }
  return canvas;
}

function drawSpaced(ctx, s, x, y, spacing) {
  for (const ch of s) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + spacing; }
}

/** Resolution for a poster's text canvas: on-screen size × DPR, supersampled so mipmapped type stays sharp; capped for GPU memory. */
export const TEXT_SUPERSAMPLE = 1.5;
export function textResolution(poster, screenPxForPosterHeight, dpr, cap = 4096, supersample = TEXT_SUPERSAMPLE) {
  const target = screenPxForPosterHeight * dpr * supersample / poster.height;
  const maxByCap = cap / Math.max(poster.width, poster.height);
  return Math.max(0.05, Math.min(target, maxByCap));
}
