# HAUBAU — Module Contracts (binding for every build agent)

Working spec written 2026-12-12 before implementation. Every agent implements against these
interfaces. If an agent must deviate, it records the deviation in its own
`working/agent-notes/<agent>.md` and the change is reconciled into `docs/ARCHITECTURE.md`.

Source prompt: `reference/2026-12-12_original-build-prompt.md` (+ `reference/2026-12-12_additional-dev-instructions.md`).

## 0. Stack and ground rules

- Vite + vanilla ES modules (JS with JSDoc types, `// @ts-check` at the top of each module). Three.js for rendering.
- Vitest for tests (`npm test`). ESLint flat config (`npm run lint`). `npm run build` → `dist/`.
- **Pure core:** everything under `src/core`, `src/colour`, `src/text`, `src/style`, `src/composition`,
  `src/level`, `src/physics`, `src/rules` must run in Node with NO DOM, NO `window`, NO canvas.
  This is what lets the validator and the test suite generate and verify hundreds of levels headlessly.
- **Determinism:** all randomness goes through `src/core/rng.js`. Never call `Math.random()` in
  generation code. Same `(sessionSeed, level)` must always produce byte-identical `LevelData`.
- Content is data: colour index, copy library, vocabulary, numerals tables, style families and
  generation parameters live in `src/data/*.json` (or `.js` exporting plain data), never hard-coded in logic.
- Code comments: short headers and brief "why"s only (no history/prose — see global CLAUDE.md §7a).
- Coordinates: **poster units, origin top-left, +y downwards** everywhere in data and physics.
  Renderer converts to Three.js world space.
- Angles in radians. Colours referenced by **colour ID** (string) in data; hex only for derived/display values.

## 1. Folder layout

```
index.html
src/
  main.js                 app bootstrap (browser only)
  core/   rng.js geometry.js types.js
  colour/ colourMath.js colourIndex.js mixing.js palette.js
  text/   numerals.js copy.js i18n.js fonts.js
  style/  styles.js
  composition/ composer.js strategies.js scoring.js zones.js decor.js
  level/  difficulty.js generator.js routeBuilder.js placement.js validator.js
  physics/ world.js
  rules/  judge.js          single source of truth for "is this run a success"
  game/   levelState.js controller.js interaction.js
  render/ app3d.js posterView.js regions.js textCanvas.js outline.js camera.js archive.js ballView.js
  ui/     controls.js icons.js
  persist/ db.js schema.js session.js
  devpanel/                 dev-only tuning panel (CLAUDE.md §12)
  data/   colours.json copy/*.json vocabulary.json numerals.json styles.json generation.json fonts.json
tests/    *.test.js (vitest)
scripts/  build-time data generation / audit scripts (node)
docs/     STYLE_GUIDE.md COMPOSITION_GUIDE.md GENERATION_RULES.md COLOUR_SYSTEM.md GAMEPLAY_RULES.md ARCHITECTURE.md PROJECT_LOG.md
```

## 2. core

`src/core/rng.js`
```js
export function randomSeedHex(): string            // 128-bit, crypto.getRandomValues (browser) or node:crypto
export function deriveSeed(seedHex, ...parts): string  // hash (e.g. cyrb128 / sfc32 seeding) → new 128-bit hex
export function createRng(seedHex): Rng
// Rng: { next(): number in [0,1), int(min,maxInclusive), float(min,max), pick(arr), weighted(items, w=>weight),
//        shuffle(arr) (returns new), chance(p): boolean, gauss(mean, sd), fork(label): Rng }
```
`src/core/geometry.js` — vec helpers; `polygonArea`, `polygonCentroid`, `transformPoints(localPts, x, y, rot)`,
`circlePolygon(cx, cy, r, segments=48)`, `rectPolygon(x,y,w,h)`, `pointInPolygon`, `polygonBounds`,
`rectsOverlap`, `rectIntersectionArea`, `isConvex`, `polygonsIntersect` (SAT for convex),
`segmentDistance`, `offsetRect`. Polygons are `[[x,y], ...]`, CCW or CW (functions must not assume).
Boolean ops (union/intersection/difference) use the `polygon-clipping` npm package via thin wrappers
`clipIntersection(a,b)`, `clipUnion(list)`, `clipDifference(a,b)` returning multipolygons.

## 3. Data model (`src/core/types.js` holds the JSDoc typedefs)

```ts
ColourRecord {
  id: string                    // stable slug, e.g. "vermilion", "prussian-blue"
  name: { en, fr, es, ja, ko, hi } // colloquial names; translations map to the SAME id
  hex: "#RRGGBB"  rgb: [r,g,b] (0-255)   cmyk: [c,m,y,k] (0-100 ints, documented naive/profile)
  hsl: [h(0-360), s(0-100), l(0-100)]  hsv: [h, s, v]  lab: [L, a, b] (CIELAB D65)  oklch?: [L,C,h]
  hueFamily: "red"|"orange"|"yellow"|"green"|"cyan"|"blue"|"violet"|"magenta"|"pink"|"brown"|"neutral"
  temperature: "warm"|"cool"|"neutral"
  tags: string[]                // earthy pastel electric industrial muted vivid dusty deep ...
  weight: number                // visual weight 0..1 (darker+more saturated = heavier)
  luminance: number             // WCAG relative luminance
}

LevelData {                     // everything needed to render + play + validate one poster. JSON-serialisable.
  schema: 1
  level: number                 // 1-based
  seed: string                  // level seed hex (derived from session seed + level)
  difficulty: { tier: "onboarding"|"beginner"|"easy"|"intermediate"|"advanced"|"expert",
                rating: number, milestone: number|null, isMilestone: boolean }
  mechanics: string[]           // active mechanics: "drag","mix","rotate","obstacle","difference","decoy","rail","separate","pivot"
  newMechanics: string[]        // mechanics introduced (or substantially escalated) on this level
  poster: { width: number, height: number, orientation: "landscape"|"portrait" }
  style: StyleSpec              // see §6
  palette: PaletteSpec          // see §4
  composition: CompositionSpec  // see §7
  texts: TextBlock[]            // see §5/§7, already laid out in poster units
  objects: GameObject[]         // START state of all gameplay objects
  ball: { x, y, r, styleId }
  destination: { kind: "receiver"|"floor", x0, x1 }   // receiver = marked span of the bottom edge
  target: { colourId, recipe: { mix: string[], difference: string[] }, display: { mode: "name"|"hex"|"rgb"|"cmyk", text: string } }
  solution: { transforms: { [objectId]: { x, y, rot } } }   // one verified solving arrangement
  validation: { solved: true, startUnsolved: true, robustness: number, perturbTrials: number,
                trajectory: [x,y][] /* sampled solution path */, simSteps: number }
  controls: { slot: Rect, orientation: "row"|"column", iconStyle: string, colour: string /*hex*/, bg: string|null }
  scores: { design: number, gameplay: number, total: number, candidates: number }
}

GameObject {
  id: string
  kind: "gel" | "solid"
  shape: { type: "polygon", points: [x,y][] /* local coords around (0,0); solids MUST be convex */ }
       | { type: "circle", r: number }
  x, y, rot                     // world placement (poster units / radians)
  colourId: string|null         // gel: its colour; solid: palette colour id or null (null = ink colour)
  blend: "mix" | "difference" | null   // gels only
  movable: boolean
  rotatable: boolean
  rail: { ax, ay, min, max } | null    // if present, translation constrained to start + t*(ax,ay), t in [min,max]
  pivot: boolean                // rotate-only around its own centre (movable=false, rotatable=true)
  role: "ingredient"|"decoy"|"beam"|"obstacle"|"fixed"|"receiver-lip"
  designRole: "anchor"|"counterweight"|"motif"|"connector"|"focal"|"frame"|"directional"
}

TextBlock {
  id, tier: "primary"|"secondary"|"tertiary"|"fine"
  role: "colour"|"level"|"title"|"instruction"|"fine"
  text: string, lang: "en"|"fr"|"es"|"ja"|"ko"|"hi"
  box: { x, y, w, h }           // axis-aligned box BEFORE rotation, poster units
  rotation: number              // radians, rotation about box centre (0, ±PI/2 typical)
  fontId: string, weight: number, italic: boolean, size: number /*poster units*/, lineHeight: number,
  letterSpacing: number /*em*/, upper: boolean, align: "left"|"center"|"right", vAlign: "top"|"middle"|"bottom",
  colour: string /*hex*/, protection: "protected"|"restricted", maxLines: number
}
```

## 4. colour (`src/colour/*`, data `src/data/colours.json`)

```js
// colourMath.js (pure math)
hexToRgb, rgbToHex, srgbToLinear, linearToSrgb, rgbToXyz, xyzToLab, rgbToLab, labToRgb (clamped),
rgbToHsl, rgbToHsv, rgbToCmyk (documented naive conversion), deltaE2000(labA, labB), relativeLuminance, contrastRatio
// colourIndex.js
getColour(id): ColourRecord           // throws on unknown id
allColours(): ColourRecord[]
nearestColour(rgb, { maxDeltaE }?): { id, deltaE } | null
colourName(id, lang): string
// mixing.js — THE mixing model (live game + validator both use it)
mixIds(ids: string[]): { rgb, hex, snappedId: string|null }   // distinct-set semantics, order independent
differenceRgb(a: rgb, b: rgb): rgb                            // |a-b| per channel, 8-bit sRGB (compositing, not mixing)
resolveColour({ mix: string[], difference: string[] }): { rgb, hex, colourId: string|null }
     // = mix(distinct mix ids) [or BLANK base if none], then difference with each distinct difference id
     //   in canonical (sorted id) order; final result snapped to the index when ΔE2000 <= SNAP_DELTA_E.
BLANK: { rgb, hex }   // colour of an uncoloured ball / no ingredients
findRecipes(candidateIds, { maxMix, allowDifference }): Recipe[]  // all distinct subsets → snapped results
```
Mixing model: spectral Kubelka–Munk via `spectral.js` (MIT) if its API supports N-colour mixing,
otherwise an equivalent documented implementation. Equal concentration per DISTINCT colour.
`palette.js`:
```js
generatePalette(rng, { strategy?, activeCount, ingredientIds?, targetId?, needs }) : PaletteSpec | null
evaluatePalette(spec, areaShares?) : { ok, distinctCount, required, minPairDeltaE, issues[] }
// PaletteSpec { strategy: string, background: id, ink: id, paper: id,
//               active: id[] /* active geometry colours, 2..5 */, accent: id|null,
//               roles: { [id]: "target"|"ingredient"|"decoy"|"structure"|"decor" }, report }
```
Distinctness: "highly distinct" = ΔE2000 ≥ 25 (document & tune). At least ceil(n/2) of the n active colours must
be mutually highly distinct. Any two gameplay colours that the player must tell apart need ΔE2000 ≥ 12.

## 5. text (`src/text/*`)

```js
// numerals.js
formatLevelNumber(n, format, lang): string
// formats: "arabic","words","roman","binary","morse","kanji","hangul","devanagari","fullwidth"
chooseNumberFormat(rng, n, lang, { maxChars }): format   // binary≈5%, morse≈5%; avoids cumbersome words
MORSE_DIGITS                                             // exact 5-symbol codes; digits separated by a space
// copy.js
assembleCopy(rng, { mechanics, newMechanics, tier, lang, device: "any"|"touch"|"pointer",
                    familiarity: {[mechanic]: count}, recent: string[], targetDisplay, levelText })
  → { objective, elaboration?, instruction?, explanation?, fine?, comboKey }   // each: { text, meta }
// i18n.js: LANGS, chooseLanguage(rng, level) (English-dominant early, others mixed in), uiStrings(lang) for aria labels
colourDisplay(rng, colourId, lang): { mode, text }   // 80% name (translated), 20% code: rgb|hex|cmyk (exact)
// fonts.js
FONTS: registry from data/fonts.json { id, family /* CSS family */, scripts[], weights[], metrics:{avgAdvance, capHeight, xHeight, ascent, descent, upperAvgAdvance} }
fontsFor(styleFamilyId, lang): { primaryFontId, companionFontId|null }
measureText(text, fontId, size, { weight, letterSpacing, upper }): { width, height }  // pure estimate, no canvas
```
Copy library lives in `src/data/copy/` with metadata per component (mechanic, slot, tier, grammar tags,
difficulty, device, lang, familiarity). Vocabulary groups in `src/data/vocabulary.json`.

## 6. style (`src/style/styles.js`, data `src/data/styles.json`)

```js
STYLE_FAMILIES: [{ id: "bauhaus"|"constructivist"|"swiss"|"bass"|"editorial"|"abstraction"|...,
   strategies: string[] (composition strategies it favours), fonts: fontId[], paletteStrategies: string[],
   decor: string[] (decor generator ids), textures: string[] ("none","halftone","grain","misregister"),
   typeCase, typeScale, iconStyle, ballStyles[], outline: { width, dash } }]
chooseStyle(rng, { recent }) : StyleSpec   // StyleSpec = { familyId, fontId, companionFontId, texture, iconStyle, ballStyle, typeCase, ... }
```

## 7. composition (`src/composition/*`)

```js
compose(rng, { poster, style, palette, texts: textRequest, gameplay: gameplayNeeds }) → CompositionSpec
// CompositionSpec {
//   strategyIds: string[]          // e.g. ["diagonal","big-numeral"]
//   framework: { kind, axes, grid: {cols, rows, gutter, margin}, angle?, centre? }
//   decor: DecorShape[]            // background artwork: { id, shape: polygon|circle (WORLD coords), colour: id|hex, z, texture? }
//   textSlots: laid-out TextBlocks (filled into LevelData.texts)
//   zones: { protected: Poly[], restricted: { poly, tolerance }[], open: Poly[] }
//   gameplayRegions: { route: Rect /* where the ball route should run */, parking: Rect[] /* where scrambled pieces start */ }
//   ballHint: { x }, destinationHint: { x0, x1 }, controlSlot: Rect, swatchSlot: Rect|null
// }
scoreComposition(spec, level) → { design, gameplay, notes }
```

## 8. physics (`src/physics/world.js`) — shared by live game and validator

```js
PHYSICS = { dt: 1/120, gravity: 2000, restitution: 0.3, friction: 0.25, rollingDamping, maxSpeed, settleSpeed, settleTime, maxTime }
createWorld({ width, height, ball:{x,y,r}, solids: [{ id, kind:"polygon", points /*WORLD, convex*/ } | { id, kind:"circle", x,y,r }],
              gels: [{ id, polygon /*WORLD*/ , colourId, blend }], walls: { left:true, right:true, floor:true } })
stepWorld(world) → { contacts, gelEntered: string[] }     // one fixed step; mutates world.ball
runToRest(world, { maxSteps, record: boolean }) → { outcome: "rest"|"timeout"|"escaped", ball, touchedGels: string[] (first-touch order), trajectory, steps }
```
Ball = circle; walls at x=0, x=width and floor at y=height. Ball may start above y=0 (outside top edge).
Deterministic: fixed dt, no time-based randomness, no allocation-order dependence.

## 9. rules (`src/rules/judge.js`)

```js
buildWorldForLevel(level, transforms /* {[objectId]: {x,y,rot}} applied over level.objects */) → world
judgeRun(level, runResult) → { success, reason: "ok"|"wrong-colour"|"missed-destination"|"no-rest"|"escaped", ballColour: {colourId, hex}, restX }
simulateLevel(level, transforms) → judgeRun(...)        // convenience used by validator + tests + replay
```
Success = ball at rest on the floor, rest x within [destination.x0, destination.x1] (floor kind: anywhere),
AND `resolveColour(touched gels split by blend).colourId === level.target.colourId`.

## 10. level (`src/level/*`)

```js
difficultyFor(level) → { tier, rating, milestone, isMilestone, params }   // params from data/generation.json
generateLevel({ sessionSeed, level, poster, history }) → LevelData        // constructive + candidate scoring + validation; never returns unsolved
validateLevel(level) → { ok, issues[], robustness }                      // re-runnable full check
```
Generator pipeline: difficulty → mechanics → style → palette+target (recipe) → composition candidates →
route (solids) → simulate trajectory → place gels on actual trajectory → protect text → scramble start state →
validate (solution solves, start does not, perturbation robustness ≥ tier threshold) → score → pick best.

## 11. game / render / ui / persist (browser side)

- `game/levelState.js`: `createLevelState(level, savedPlayerState?)`; transforms map; `snapshot()`, `restore(s)`;
  undo stack (unlimited per level, one entry per meaningful action: drag end, rotate end); `reset()` → original.
- `game/controller.js`: state machine `ready → running → (success → holding → advancing) | (failed → ready)`.
  Start disabled while running. Undo while running = abort run, back to ready.
- `game/interaction.js`: pointer events (mouse+touch), hit testing in poster units, tap-cycle at exact point,
  temporary selection outline (hidden on drag start / tap on empty / release), drag with rail constraints,
  rotate via wheel / Q,E keys / two-finger twist / rotation knob.
- `render/*`: Three.js orthographic camera; each poster = THREE.Group at its archive grid cell; overlap regions via
  `regions.js` (polygon-clipping arrangement → each region coloured with `resolveColour` of the gels covering it).
  Text drawn to a CanvasTexture (real fonts, scaled to fit the box). Archive = the same world, zoomed out.
- `ui/controls.js`: HTML `<button>`s (icon-only SVG, aria-label) positioned over the poster's `controls.slot`.
- `persist/*`: IndexedDB `haubau-poster-game` db, versioned schema, migration, corruption handling; localStorage only
  for tiny prefs. Reset Progress deletes only this db + `haubau:*` keys.
