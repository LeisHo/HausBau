# gen agent notes (Rev04): resume here

## Built
- `src/data/progression.json`: the §5 table as data, levels 0-40 (`capLevel` 40; higher levels reuse row 40). Each row has family/familyPool, colours, collisionMode, require{mixN, pairs, rotation none|some|natural|always, palette, platform, live, decoys, fixedSolids, mustMixN}, controls, text, fine{maxLines}, difficulty.
- `src/data/generation.json` v2: construction/validation tunables. The pre-Rev04 version is archived in `archive/2026-12-12_generation-pre-rev04.json`.
- `src/data/recipes.json`: precomputed recipes from `scripts/build-recipes.mjs` (pairs, two-pair triples, palettes, 3- and 4-colour mixes). Rebuild it after any colour or mixing change (about 150 s).
- `src/level/difficulty.js`: `specFor(level)`, `difficultyFor(level)`, `GENERATION`, `PROGRESSION`, `CAP_LEVEL`.
- `src/rules/judge.js`: the single source of truth (see interfaces below).
- `src/level/generator.js`: `generateLevel(sessionSeed, level, opts)` or `generateLevel({sessionSeed, level, poster:{orientation}})`.
- `src/level/validator.js`: `validateLevel(levelData, {rng})`.
- Composer: an explicit §3.5 primary (`texts.primaryText`), required fine print (`texts.fineRequired`), and a fine line cap (`texts.fineMaxLines`) that also caps the font size.

## Interfaces for runtime
- `generateLevel(sessionSeed, level0Based, {orientation})` returns LevelData v2. Extra fields:
  - `requirements`
  - `solution.steps` (ordered gestures; a rotation-only step has the same x/y)
  - `solution.transforms` (final pose per moved id)
  - `solution.actions` (live: `[{objectId, t, duration, to, window}]`)
  - `controls.liveMovement`
  - `colours.geometry`, `meta`
- `history` is ignored on purpose: the output depends only on (seed, level, orientation).
- Throws if no valid level is found. It never returns an unvalidated level unless `validate:false` is passed.
- judge exports:
  - `buildWorldForLevel(level, transforms, {mode, exclude, params})`: built through `createWorld`.
  - `judgeRun(level, run)`, `regionShapes(level)`, `regionColour(shapes)`, `classifyColour(level, colour)`.
  - `classifySet(level, ids)`, `solidInputs(level, transforms)`.
  - `simulateLevel(level, {transforms, actions, mode, exclude, record})`.
  - `channelExists(...)`, `syncKinematic(world, inputs, prevInputs, dt)`.
- Region solid ids are `c:<sorted member ids>`, stable while membership is unchanged.
- **Live sync recommendation:** use `syncKinematic`. Rigid single shapes go through `setSolidPose` (swept, with real surface velocity). Overlap regions are replaced with no implied velocity. A plain `syncSolids` gives a region whose hole moves a fake velocity that drags the ball along (measured: the ball was pushed 60 units sideways and stuck).
- Overlap clusters are morphologically opened (`OPEN_RADIUS` 0.4) and slivers dropped (`SLIVER` 0.75). A bar pushed against the ball start (stops 0.05 short) therefore leaves no solid ledge.
- The validator uses `src/game/levelState.js` (read-only import) to replay the solution as real gestures (frame clamp, same-colour collision, ball-start block).

## Interfaces for copy (consumed)
- `makeCopyHook({sessionSeed, newMechanics, requiredMechanics, device:'desktop'})(rng, {lang, level, styleId, levelText, maxLines, targetDisplay, paletteColourIds})`.
- Mechanic keys sent: rotate, mix, mix3, palette, platform, live.

## Open / notes
- Live levels 26-29 use one design: the deflector moves during the run from above cup A to a sloped lid over cup B (tucked under the shelf end), which sheds the ball past cup B to the floor. The §5.6 "recolour while moving" variant is not generated.
- The level 3-4 rotation solution is lower, rotate, park. It exists and is validated, but rotation is not the only way (collars only block sliding at the lid's row).
- Physics friction is 0.25 (Coulomb), so a ball stops on slopes under about 14°. The live shelf is therefore 20-25° and any sloped lid at least 16°.
- Validation timing is in `docs/GENERATION_RULES.md` § Measured timing. Field levels take about 1.3-7.3 s; the ~2 s target is not met there.
- Fine print: the copy hook returns 5 entries on levels 1-2 although maxLines is 4 (4 mandatory plus the grid cue), and still reports overflow:false. The tests assert overflow:false rather than the cap. Raise this with copy.
- Scratch and debug scripts are in `archive/gen-scratch/`.
