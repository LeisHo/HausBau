# Generation Rules

What the level generator does as of 2026-12-12 (prompt v2, revision 04). The pre-Rev04 version is in `archive/2026-12-12_GENERATION_RULES-pre-rev04.md`.

## Entry point

`generateLevel(sessionSeed, level, {orientation, lang, validate = true, maxAttempts = 24})` in `src/level/generator.js` returns LevelData v2. It also accepts the object form `{sessionSeed, level, poster:{orientation}}`.

- **Level numbering:** levels are 0-based. Level 0 is the title poster.
- **Determinism:** the seed is `deriveSeed(sessionSeed, 'level', String(level))`. `history` is ignored, so the same (seed, level, orientation) always gives the same level.
- **Never unsolvable:** every candidate goes through `validateLevel`. If no candidate passes within `maxAttempts`, the call throws; it never returns an unvalidated level.

## Progression (`src/data/progression.json`, `src/level/difficulty.js`)

The §5 table as data: one row per level from 0 to 40 (`capLevel`). Levels above 40 reuse row 40, with `capped: true`.

Each row gives:
- `family`, or a weighted `familyPool`
- the colour range
- `collisionMode` (`allSolid` up to level 4, `byColour` after)
- `require` (mixN, pairs, rotation, palette, platform, live, decoys, fixedSolids, mustMixN)
- `controls`, `fine.maxLines`, and `difficulty`

`specFor(level)` returns a row; `difficultyFor(level)` returns the tier, rating, mechanics and newMechanics.

| Levels | Family | Teaches |
|---|---|---|
| 0 | title | the ball self-wins over at least 3 fixed pieces and touches one; Start is the only control |
| 1 | clear-trap | drag a single-colour trap out of the way |
| 2–4 | field-clear | clear a locked field (3–4: lids to lower, rotate and park; Undo appears at 3) |
| 5–8 | field-mix | an A+B overlap is the only way through (two split pieces on level 8) |
| 9–11 | field-pairs | two different pairs, both mixing to the target |
| 12–16 | pool: mix/pairs | decoys from 12, 4 colours from 13, rotation required from 15 |
| 17–19 | field-mixN | three-colour mixes (2–4 on 18–19) |
| 20 | field-palette | palette target: two of the palette, not one |
| 21–25 | platform | two passable palette bars overlap into a solid slanted platform into a cup |
| 26–29 | live | move the deflector while the ball is running (timed window) |
| 30–40 | pool | mix, pairs, mixN, palette, platform |

Colour counts never exceed the row's range or 5.

## Recipes (`src/data/recipes.json`)

Precomputed by `scripts/build-recipes.mjs`, using the real mixer with a minimum ingredient ΔE of 12. One run took 150,302 ms.

| Set | Rows found | Kept |
|---|---|---|
| pairs | 8,141 | 8,141 |
| pairPairs | 4,940 | 1,500 |
| palettes | 307,418 | 1,500 |
| mix3 | — | 900 |
| mix4 | — | 500 |

Rebuild after any change to the colour index or the mixing.

## Colour plan

For each attempt, `colourPlan` does the following:
1. Picks a recipe row for the family.
2. Adds decoys inside the row's colour range.
3. Builds the palette with `generatePalette`: the geometry colours are required and the target is not in the active set.
4. Checks every colour is ΔE-distinct from the background.
5. Runs the passability guard, which tests every subset of the geometry colours:
   - a subset without a recipe must be solid;
   - an exact recipe set must be passable;
   - a recipe plus extra colours may be either.

## Construction

Construction happens after `planPoster`, which sets the style, the composition and the copy through `makeCopyHook`.

**Field families.**
- A locked field of colour-A tiles: same-colour collisions lock them, and the seams are under 2r.
- A channel tile sits under the ball.
- Ingredient bars are parked off-channel. When rotation is required they are rotated ±90°, or ±24/32° if a 90° rotation does not fit.
- Decoys are placed.

**Other families.**
- Trap and title: built directly.
- Lids: lower, then rotate, then park.
- Platform: a cup, plus two passable palette bars that overlap into a solid slanted platform.
- Live: cup A, a deflector, a return shelf and cup B. The deflector is moved during the run.

## Validation (`src/level/validator.js`)

`validateLevel(level, {rng})` returns `{ok, reasons, checks, physicsRuns, oracleRuns, ms, phaseMs, robustness}`. It is pure, takes no DOM, and is worker-friendly.

Checks, in order:
1. Colour count, controls, fine-print slot, and the target shown in the poster from level 5.
2. Start poses are legal under the real placement rules (`src/game/levelState.js`).
3. **Level 0:** a stepped run must win and touch `touchId`.
4. **Untouched start:** it must not win, and neither may 4 small perturbations of it.
5. **Solution:** it is replayed as real gestures (drag and rotate through `levelState`), then simulated with the real physics. Rotation levels must rotate a piece.
6. **Robustness:** at least 4 of 6 perturbed solutions must win. Field levels perturb only horizontally (±0.15r).
7. **Necessity:**
   - every ingredient group is needed;
   - no move-only (allSolid) solution, via targeted drags of nearby pieces in 8 directions, pairs of drags, and random configurations;
   - no solution without rotation;
   - the platform proofs.
8. **Fuzz:** random legal configurations that open a channel must still need every group, rotation and mixing.
9. **Live:** static configurations must not win. Action times are scanned from 0.2 s to 6 s; the winning window must be at least 0.8 s, and the solution must survive a ±0.15 s timing error.

`channelExists` is a raster BFS oracle used as a cheap pre-filter. Physics runs only when the oracle finds a channel.

## Judge (`src/rules/judge.js`)

The single source of truth:
- A region's colour is the mix of its distinct colour set.
- Background and target colours are passable; ingredients are solid. Everything is solid in allSolid mode.
- Overlap clusters are opened morphologically (`OPEN_RADIUS` 0.4), and slivers thinner than 0.75 are dropped.
- Win rule: the ball rests on the destination edge, within 2.5 units.
- `syncKinematic` moves rigid shapes as swept kinematic bodies and replaces regions without an implied velocity.

## Measured timing

Wall-clock time per `generateLevel` call, including validation, measured with `npx vite-node` on the dev machine on 2026-12-12. Seed `a1b2c3d4…8f90`, landscape. Levels 30–60 were measured before the final live fix, which changes only the live builder.

| Levels | ms |
|---|---|
| 0–4 (title, trap, field-clear) | 247, 422, 369, 201, 173 |
| 5–8 (field-mix) | 2,787, 1,418, 2,170, 2,521 |
| 9–11 (pairs) | 2,421, 2,672, 1,672 |
| 12–19 | 1,319, 2,118, 3,846, 2,957, 2,707, 2,943, 2,098, 5,460 |
| 20 (palette) | 6,626 |
| 21–25 (platform) | 218, 264, 734, 148, 213 |
| 26–29 (live) | 3,114, 2,305, 2,068, 2,076 |
| 30–40 | 3,629, 4,819, 464, 7,293, 5,742, 4,170, 3,258, 4,786, 2,490, 6,415, 680 |
| 47, 60 | 5,862, 4,059 |

Summary over these 43 levels:
- median 2,421 ms; p90 5,742 ms; max 7,293 ms;
- 15 of 43 are under 2 s.

Portrait, seed `5eed…5eed`:

| Level | ms |
|---|---|
| 0 | 358 |
| 1 | 290 |
| 5 | 3,678 |
| 9 | 3,524 |
| 15 | 4,635 |
| 20 | 7,126 |
| 21 | 1,370 |
| 26–29, after the live fix | 3,725, 2,946, 3,149, 3,174 |
| 33 | 4,259 |

The ~2 s target is met for the title, trap, field-clear and platform levels, but not for the field mix, pairs, mixN and palette levels.

Validation dominates. For level 6: replay and solution 116 ms, move-only search 1,780 ms, fuzz 844 ms. The searches drag pieces through the runtime's `levelState.constrain` (a swept placement), which costs about 5–12 ms per configuration.

## Version 1 (`opts.version`, default 1 = `LATEST_VERSION`)

`generateLevel(seed, level, { version })` writes `version` into LevelData. Version 0 is byte-identical to tag `deliverable-v0` (`tests/fixtures/v0-snapshot.*`, checked in `tests/generator-v1.test.js`). Every ver-1 change is gated on `version >= 1`.

Builders (`src/level/generatorV1.js`), one per family:
- Shapes come from a vocabulary: rect/square, circle, semicircle, quarter-circle, right/isosceles/scalene triangles, trapezoid. All are convex polygons or circles.
- Rotations come from the composition's framework angles and their perpendiculars.
- Fields are sheared bands (2, or 3 when the field is taller than 15 r). The shear is 38–48° (or a framework angle in 0.66–0.84 rad). The channel is built from one tile per band, so the route needs several pieces. About 22% of off-channel tiles are left empty.
- No movable piece is longer than 5.5× its width. The one exception is the live-level deflector, listed in `requirements.longOk`.
- Level 1 is a V of two bars. The ball lands on the upper half of one bar; moving the other bar lets it roll off.
- Levels 2–4 are lids over an open sheared channel.
- Platform bars are split into two halves each.
- Pieces are parked clear of every object, of the ball, and of low-contrast text (WCAG < 3).
- Solutions are dragged in steps that go around the ball start.
- On mixN levels, pieces are parked lying flat, so an unrotated piece cannot span a band.

Validator (`src/level/validatorV1.js`, ver 1 only):
- Static checks: no start overlap between any two shapes (area > 0.5); no over-long movable piece; no shape overlapping text whose colour contrast with it is < 3; swatch at least 0.6 × text size away from every text block.
- Roll metric on the solution run (and the untouched title run): the ball must touch a non-boundary solid for at least 0.3 s and travel at least 1.5 r horizontally while touching it.

Judge (ver 1):
- Only target-colour areas are passable (palette colours count from level 20). A background-coloured shape is solid; in ver 0 it was passable.
- allSolid levels (0–4) stay all-solid.
- Same colours collide and different colours pass through each other. This rule is unchanged.

Composition (ver 1):
- Posters without a thick border band get one half the time.
- The main text goes to a thick band with chance 0.85 (ver 0: 0.45).
- The main text's maximum size is scaled by a factor drawn from 0.32–1.15.
- The controls are split into two groups on different sides 55% of the time. The data is `controls.split = [{slot, orientation, from, count}]`; `slot` is the first group's slot. The second group must sit on the same background colours as the first. `src/ui/controls.js` `splitPositions` lays the groups out at one shared button size (at least 44 px).
- `controls.backdrops` lists the hex colours behind every button (from the border art or the frame decor at level start). `pickV1Look` only picks a palette colour with at least 3:1 contrast against each of them. If no palette colour qualifies, it uses whichever of the two neutrals has the better worst-case contrast.
- Field solutions are checked against the runtime's drag rules (`levelState.constrain`) inside the builder. Pieces are moved greedily, each along the first route that works: around the ball, an L-shape, a direct drag, or over the top. If no route works, decoys that block every route are dropped.

Measured ver-1 timing, seed 5eed…, landscape, levels 0–40, all 41 valid, before the last routing change:

| Measure | Median | p90 | Max |
|---|---|---|---|
| `generateLevel`, including retries | 2,190 ms | 16,733 ms | 65,803 ms (L31) |
| Validation of the accepted attempt | 1,114 ms | 3,356 ms | 35,063 ms |

The slow levels are field levels that retry several times (L31 took 9 attempts).

## Previews

`node scripts/render-svg.js [seedHex] [levels] [landscape|portrait] [--zones]` writes `working/previews/<seed8>-<level>.svg`.
