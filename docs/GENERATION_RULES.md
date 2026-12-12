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

## Previews

`node scripts/render-svg.js [seedHex] [levels] [landscape|portrait] [--zones]` writes `working/previews/<seed8>-<level>.svg`.
