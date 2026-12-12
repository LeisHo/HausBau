# Generation Rules

What the level generator does as of 2026-12-12.

The puzzle stage (route construction, interactive object placement, solving, validation, win judging) is **on hold**: the game objective is still being revised (Revision 03 is provisional). This document covers the parts that are built: the difficulty curve and the poster plan.

## Determinism

A level's seed is `deriveSeed(sessionSeed, 'level', level)`. All randomness comes from that `Rng` and its labelled forks; nothing uses `Math.random`. The same session seed and level always give the same poster. This is checked by `tests/generator.test.js`.

## Difficulty (`src/level/difficulty.js`, `src/data/generation.json`)

`difficultyFor(level)` returns:
- `tier`;
- a composite `rating`;
- `milestone` and `isMilestone`;
- the cumulative `mechanics`, and the `newMechanics` introduced at this level;
- `params`:
  - activeColours, colourRange, objects, recipeIngredients, deflections, decoys;
  - precision (1 = forgiving), robustness (fraction of perturbed trials that must still solve);
  - instruction level, and the step within the current five-level band.

**Onboarding (levels 1–4):**

| Level | Mechanics | New | Objects | Instruction |
|---|---|---|---|---|
| 1 | drag | drag | 1 | explicit |
| 2 | drag | — | 2 | explicit |
| 3 | drag, rotate | rotate | 2 | explicit |
| 4 | drag, rotate | — | 3 | reminder |

**Tiers:**

| Tier | Levels | Colours | Objects | Recipe size | Deflections | Decoys | Precision | Robustness |
|---|---|---|---|---|---|---|---|---|
| beginner | 5–9 | 2 | 2–4 | 2 | 0–1 | 0 | 0.9 | 0.8 |
| easy | 10–14 | 2–3 | 3–5 | 2 | 1–2 | 0–1 | 0.8 | 0.75 |
| intermediate | 15–24 | 3 | 4–6 | 2–3 | 1–3 | 1 | 0.7 | 0.7 |
| advanced | 25–39 | 3–4 | 5–7 | 2–3 | 2–4 | 1–2 | 0.6 | 0.65 |
| expert | 40+ | 4–5 | 6–8 | 3–4 | 3–5 | 1–2 | 0.5 | 0.6 |

The colour count never exceeds the tier's cap, and never exceeds 5 (tested for levels 5–120).

**Milestones every 5 levels.** Each milestone introduces one mechanic:

| Level | Mechanic |
|---|---|
| 5 | mix |
| 10 | decoy |
| 15 | rail |
| 20 | pivot |
| 25 | difference |
| 30 | separate |

- Levels 35 and 40 escalate the recipe size, deflections and object count instead.
- Past level 40, every 5 levels escalates objects, deflections, decoys and precision, up to these caps: colours 5, objects 9, recipe 4, deflections 6, decoys 3, precision floor 0.45, robustness floor 0.55.
- Between milestones, parameters rise gently within the band.
- A milestone that introduces a mechanic shows an explicit instruction again.

The mechanic schedule is marked **PROVISIONAL** in `generation.json`. It was set before Revision 03 and may change when the objective is final; the tier and colour-count scaffolding is objective-neutral.

**Rating:** 0.55·objects + 0.6·(colours−2) + 0.7·max(0, recipe−1) + 0.5·deflections + 0.5·decoys + 2.5·(1−precision) + 0.35·mechanics.

Measured values: level 1 = 0.9, level 5 = 3.1, level 15 = 7, level 25 = 9, level 40 = 13.7, level 100 = 17.52. The trend rises tier over tier (tested), but it is not strictly monotonic within a band.

## Poster plan (`src/level/posterPlan.js`)

`planPoster({sessionSeed, level, orientation, lang, history, copy, text, fontsAvailable, maxAttempts})`, per attempt (up to 4):

1. `chooseStyle` with recency over `history.styles`.
2. **Palette.**
   - Recipe candidates (`recipeCandidates`, ingredient count = the difficulty's recipe size, at least 2).
   - Then `generatePalette` with the target and ingredients, trying 2 of the family's palette strategies and then any strategy.
   - Active colour count = recipe + 1 + decoys (+1 if the tier allows more colours), clamped to 3–5.
3. **Text inputs.**
   - The colour and level text come from the injected `text.colourText` / `text.levelText`. Fallbacks are the colour's name and an arabic numeral.
   - Editorial copy comes from the injected `copy` function: title, instruction, fine print, meta.
   - This injection is temporary, until the text module's API is final.
4. `compose` (see `COMPOSITION_GUIDE.md`) with an object density derived from the difficulty.

It returns `{seed, level, poster, style, palette, difficulty, texts, composition, attempts}`, or `null`.

Measured over 100 posters: 0 failures; median 686 ms, p90 1,351 ms per poster.

## Previews

`node scripts/render-svg.js [seedHex] [levels] [landscape|portrait] [--zones]` writes `working/previews/<seed8>-<level>.svg`.
- `--zones` overlays protected and restricted zones, the corridor, parking, anchors, solid outlines and the frame.
- The script's editorial copy is placeholder text, for previews only.
