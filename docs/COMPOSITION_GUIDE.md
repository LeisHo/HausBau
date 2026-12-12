# Composition Guide

How a HAUBAU poster is laid out. This describes what `src/composition/*` does as of 2026-12-12, following the Revision 03 frame model, with the Rev04 text and gameplay changes listed below. Puzzle construction and validation live in `src/level/generator.js` and `src/level/validator.js` (see `GENERATION_RULES.md`).

## Output: the composition spec

`compose(rng, input)` returns one spec, or `null`. Its main fields:

| Field | Meaning |
|---|---|
| `strategyIds` | The structural strategy, then any modifiers |
| `border` | Border kind (`keyline`, `hairline`, `base-band`, `masthead`, `side-column`, `offset`), band widths, colour and rule |
| `frame` | `{x,y,w,h}` in poster units: the playable image frame, filled with the background colour. Its sides are the walls. |
| `destination` | `{kind:'frame-bottom', y, x0, x1}`: the bottom edge of the frame |
| `ball` | `{x, y, r, colour, hex, styleId}`: the reserved ball start, upper part of the frame |
| `decor` | Every artwork shape, sorted by `z` (see "Two layers of geometry") |
| `fixedGeometry` | Ids of the in-frame shapes |
| `borderArt` | Ids of the border shapes |
| `passable` | `{background, target}`: the colour ids that do not collide |
| `textSlots` | Positioned text blocks: tier, role, lines, size, weight, colour, contrast, `underColours`, layer (`frame` or `border`) |
| `zones` | `protected` (nothing may cover), `restricted` (only up to a tolerance), `open` (free space) |
| `gameplayRegions` | `route` (the clear corridor), `routeSide`, `parking` (free rects outside the corridor), `anchors` (object slots with design roles), `angles`, `routeClear` |
| `controlSlot` / `controls` | Start/reset/undo icon slot, orientation and colours |
| `swatchSlot` | Target-colour swatch, square or circle |
| `scores` | `design`, `gameplay`, `total`, plus the number of valid candidates |
| `notes` | Repairs made and scoring notes |

## Two layers of geometry

- **Border artwork** (`layer: 'border'`, `collision: 'none'`): band fills, the keyline/hairline rule, and a small accent detail. It never collides.
- **In-frame geometry** (`layer: 'frame'`, `interactive: false`): every strategy and decor shape, clipped to the frame. Each shape is classified by its displayed colour:
  - `collision: 'passable'` if the colour is the background or the target;
  - `collision: 'solid'` otherwise.
  - `colourRole` is `background`, `target` or `structure`.

All composition geometry is fixed. Interactive pieces are added later, by the puzzle step. On game levels (1 and up), `assemble` keeps only the border decor and removes `composition.zones` from the output.

## Rev04 changes (2026-12-12)

**Copy input.** The generator passes `textsFor` into `planPoster`, built on the copy agent's `makeCopyHook`. The composer reads these fields:
- `texts.primaryText`: `{text, kind}`, the explicit §3.5 primary. When it is present, it becomes the primary item, and `texts.secondary` the secondary.
- The level number drops to tertiary when the primary does not show it, unless `showLevel: false`.
- The colour name drops to tertiary when `texts.showColour` is set and the primary does not show it.

**Fine print.**
- `texts.fineMaxLines` caps the fine block at 4 lines through level 8 and 6 after.
- The maximum font size shrinks as the cap grows: `md·(0.026 − 0.002·fineMaxLines)`.
- When `texts.fineRequired` is set, a candidate that drops the fine block fails (`lastFail: 'fine-dropped'`).

**Target.** From level 5 a swatch slot is requested, so the target colour or palette is always visible.

**Controls.** Per-level controls come from `progression.json`. Level 0 has Start only, Archive appears from 1 and Undo from 3. They are carried in LevelData `controls` for the runtime.

## Pipeline (one candidate)

1. **Border and frame.** `chooseBorder` picks a kind from the family's border weights. Side-column is not allowed in portrait. The kind sets the band widths, which set the frame.
2. **Framework.** The structural strategy runs in frame-local coordinates: a modular grid, axes, angle or centre. It sets the corridor (`route`, full frame height, at least `routeMinWidth` wide), text areas, signature forms, anchors, angles, focus points, and candidate x positions for the ball.
3. **Modifiers and decor.** 0–2 modifiers (probabilities 0.25 / 0.5 / 0.25), then the family's decor generators.
4. **Translate and clip.** Everything moves into poster space. Overlap pairs get their intersection drawn as a third flat colour. Shapes are clipped to the frame and tagged with layer and collision.
5. **Typography.** The primary is the colour (p 0.5), the level (p 0.5), or both (p 0.22 when a second large area exists, otherwise 0.1).
   - Items: primary, secondary, title, instruction, fine print, and `meta` items (edition number, date, publisher).
   - They are allocated to strategy areas and border areas:
     - A thick band (≥ 0.11 of the short side) may take the primary (p 0.45) or the title (p 0.8).
     - A tall band rotates its text ±90°.
     - Thin edges take meta lines along the border.
   - Each area is filled top-down by tier. Sizes follow the style's type scale; every size is the largest that fits.
   - Wide bands and edges use a row layout: one line per item, spread across the band.
   - If a primary or secondary cannot fit, the candidate is rejected; tertiary and fine items may be dropped.
6. **Text colour.** Each block takes the most contrasting allowed palette colour against everything beneath it, with a minimum of 3:1 for large text and 4.5:1 otherwise. The colour's own name is only ever set in ink, paper, paper-ink or the target colour itself, never in a misleading hue.
7. **Text zones.** `textZoneFor` derives a protected inner zone and a restricted halo. Padding scales with size, weight, ink density and contrast; the restricted tolerance tightens as the expected object density rises.
8. **Ball start.**
   - Candidates are the corridor x positions (strategy grid lines, anchors, 20–80% across the corridor) crossed with y positions in the upper ~30% of the frame (grid rows, edges of nearby type).
   - Scored for alignment to grid lines, nesting near forms without touching them, and height.
   - If no clear spot exists, the best spot is used and solid shapes get a circular knockout (radius 1.45 r).
   - A protected disc of 1.6 r is reserved.
9. **Feasibility pre-check.** A grid flood fill checks that the ball can get from its start to the frame bottom through non-solid space (ball radius inflation; moves down, sideways and diagonally down).
   - If it can't, the solid shape blocking most of the corridor is recoloured to the target colour (making it passable) or, for `field` shapes, removed.
   - Up to 8 repairs; otherwise the candidate is rejected.
10. **Swatch and controls.**
    - The swatch goes next to the colour text, else in a band or a frame corner.
    - Controls go in a band that can hold them, next to the swatch, at a strategy hint, or in a frame corner.
    - In-frame UI never sits in the corridor or on solid non-field geometry.
11. **Free space.** Occupancy grids (cell = short side / 48) give `open` zones and `parking` rects outside the corridor and off solid geometry. At least 2 parking rects of 0.15 × short side are required.
12. **Score.** See below.

## Candidates and selection

- `composeCandidates` builds 7 candidates. Distinct structural strategies are tried first, weighted down if the previous posters used them (0.15 for the last, 0.5 for older).
- `selectCandidate` subtracts a recency penalty for shared strategies (heavier when the structural strategy repeats) and for a repeated border kind.
- It then picks by softmax (T = 0.04) among the top 4, so the best design usually wins but not always.

## Scoring

`scoreComposition(spec, ctx)`. The total is 0.6 × design + 0.4 × gameplay.

- **Design:**
  - balance 0.2, negative space within the frame 0.16, hierarchy 0.18, legibility 0.18, alignment 0.12, scale contrast 0.08, rhythm 0.04, presence 0.04.
  - Legibility is reduced when type crosses several colours: −0.3 per extra colour for primary/secondary, −0.12 for others, capped at −0.6.
- **Gameplay:** corridor width 0.22, corridor clearance 0.22, parking 0.2, clutter 0.14, controls 0.14, anchors 0.08.

## Measured behaviour

Sample: 2 seeds × 2 orientations × 25 levels = 100 posters, Node 26, `approxMeasure` text metrics.

- 100/100 posters planned.
- Time per poster (style, palette and composition with 7 candidates): median 686 ms, p90 1,351 ms, max 2,230 ms.
- Valid candidates per poster: median 3, min 1.
- Palette/composition retries: max 2, mean 1.01.
- Structural strategies used: central-axis 19, diagonal 14, asym-grid 13, wedge 13, circle-bar 12, split-field 10, overlap-regions 8, radial 6, bands 5.
- Borders: base-band 30, masthead 20, keyline 19, offset 17, hairline 8, side-column 6.
- Primary: level 48, colour 35, both 17.

Remaining candidate rejections in a 12-level × 2-orientation tally (84 of 168 built):
- split-field parking 15, split-field controls 12, radial impassable 10;
- overlap-regions parking 8, bands parking 8;
- the rest are small numbers.

## Text measurement

`typeset.js` measures with an injected function: `setTextMeasure(fn)`.

Until `src/text/fonts.js` exists, it uses `approxMeasure`, a per-character width heuristic. Previews are approximate, and real fonts may run wider or narrower. Call `setTextMeasure(measureText)` once fonts are available.
