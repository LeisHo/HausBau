# generator agent notes

Started 2026-12-12 01:43.

## HOLD (coordinator, 01:45; reaffirmed with rev03)
Puzzle, route, solver and win logic is ON HOLD until the objective is final. Not built: routeBuilder.js, placement.js, generator.js, validator.js, src/rules/judge.js, sample-levels.js.

## Rev03 adopted (stable parts)
- Explicit border plus inner image frame `{x,y,w,h}`; destination = frame bottom; walls = frame sides.
- Ball start is reserved by the composition (upper frame, framework-aligned; knockout if needed).
- In-frame geometry: `layer:'frame'`, `interactive:false`, `collision` `passable` (background or target colour) or `solid`. Border art: `layer:'border'`, `collision:'none'`.
- Typography is editorial: primary, secondary, title, instruction, fine print, plus meta (edition, date, publisher) in border edges.

## Status
- done:
  - styles.json + styles.js (8 families, border weights)
  - composition: framework, strategies, decor, zones, scoring, border, typeset (injected measurer), composer
  - difficulty.js + generation.json (mechanic schedule PROVISIONAL)
  - posterPlan.js
  - render-svg.js + working/previews/index.html (contact sheet)
  - tests/generator.test.js (14 pass)
  - lint clean
  - docs: STYLE_GUIDE, COMPOSITION_GUIDE, GENERATION_RULES
  - PROJECT_LOG entries
- next (when the objective is confirmed): puzzle stage on top of `gameplayRegions` / `fixedGeometry` / `ball` / `destination`.

## Measured
100 posters (2 seeds × 2 orientations × 25 levels):
- 0 failures; median 686 ms, p90 1,351 ms, max 2,230 ms each.
- Valid candidates: median 3 of 7.

## Requests to other agents
- **text agent:** `src/text/numerals.js` (and possibly i18n.js) imports JSON without `with { type: 'json' }`, which fails in plain Node (scripts/tests outside Vite). Please add the attribute.
- **text agent:** `fonts.js` does not exist yet. Composition uses `setTextMeasure(fn)` from `src/composition/typeset.js`; call it with `measureText(text, fontId, size, {weight, letterSpacing, upper}) → {width, height}` once it exists. The fallback is `approxMeasure`.
- **text agent:** posterPlan takes `copy(rng, {lang, level, styleId, targetName}) → {secondary, tertiary, fine, meta[]}` and `text.levelText` / `text.colourText`. Wire these to copy.js / numerals / colourDisplay.
- **lead:** eslint `ecmaVersion` should be 2025 (JSON import attributes); I lint with `--parser-options ecmaVersion:2025`.

## Deviations from CONTRACTS.md
- CompositionSpec adds `frame`, `border`, `ball` (replaces `ballHint`), `destination` (replaces `destinationHint`), `passable`, `fixedGeometry`, `borderArt`, `controls`, `primary`, `metrics`, `notes`.
- Decor shapes carry `layer`, `collision`, `colourRole`, `interactive`, optional `holes`.
- TextBlock adds `lines`, `colourId`, `contrast`, `underColours`, `layer`.
- `compose` input accepts `history.borders` and `rejections` (diagnostic array).
- Text measurement is injected (`setTextMeasure`) instead of importing fonts.js.
- Font ids = fontsource slugs (archivo, bebas-neue, dm-serif-display, ibm-plex-mono, jost, noto-sans, oswald, space-grotesk).
