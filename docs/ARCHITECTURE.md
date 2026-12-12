# Architecture

Describes what is implemented as of 2026-12-12 (prompt v2, revision 04). Folder-to-system mapping is in `README.md`; this file covers data flow, interfaces, determinism and where tunables live.

## Module map

| Folder | Role |
|---|---|
| `src/core/` | `rng.js` (seeded RNG, `deriveSeed`), `geometry.js` |
| `src/colour/` | Colour maths and ΔE2000, the 244-colour index, deterministic mixing, palette generation |
| `src/style/`, `src/data/styles.json` | Eight poster style families and their parameters |
| `src/composition/` | Poster composition: framework, strategies, zones, decor, border, typeset, scoring, composer |
| `src/text/` | Copy sets and fine-print assembly (`copy.js`), poster text slots (`posterText.js`), fonts and measurement, languages, numerals |
| `src/level/` | `generator.js`, `validator.js`, `difficulty.js` (progression table access), `posterPlan.js`, `levelWorker.js` and `levelWorkerCore.js` |
| `src/rules/judge.js` | Single source of truth for colour-to-solid classification, region colours, world building, run judging, kinematic sync |
| `src/physics/world.js` | The ball physics (the only dynamic object) |
| `src/game/` | Runtime: `levelState.js` (shape poses, undo, same-colour/clamp/ball-start rules), `controller.js` (Start toggle and run state machine), `interaction.js` (pointer, touch, keys), `rulesAdapter.js` (bridge to judge and physics), `config.js` |
| `src/render/` | Three.js app, camera, poster view, regions, text canvas, outlines, ball, archive wall, fonts |
| `src/persist/` | IndexedDB wrapper, versioned schema, session handling |
| `src/audio/` | Audio director, arranger, engine and synth voices |
| `src/ui/` | Icon-only controls |
| `src/devpanel/` | DEV-only vendored dev panel |
| `src/main.js` | Boot, wiring, level flow, prefetch, archive, DEV hooks |

## Data flow

1. **Session.** `persist/session.js` loads or creates a session: a 128-bit hex `seed`, orientation, `currentLevel`, `highestCompleted`, camera state, prefs.
2. **Request.** `main.js` asks the level client (`levelWorkerCore.createLevelClient`) for `(sessionSeed, level0, orientation)`. A module worker (`levelWorker.js`) runs the generator off the UI thread; if Workers are unavailable the generator is imported on the main thread. The next poster is prefetched when a poster is bound for play.
3. **Generate.** `generateLevel` reads the row for the level from `progression.json` (`difficulty.specFor`), picks a family, and builds the poster: palette (`colour/palette.js`) and a target recipe (`recipes.json`), composition (`composition/composer.js`, text measured with real font metrics), copy and fine print (`text/copy.js` via `makeCopyHook`), then constructs shapes and a reference solution.
4. **Validate.** `validateLevel` replays the solution through `levelState` as real gestures and simulates it with `judge.simulateLevel`; it rejects levels that win untouched, need no mixing when they should, are not robust, have a shortcut, or violate the table's requirements. The generator retries up to `maxAttempts` candidates and throws if none pass; it never returns an unvalidated level.
5. **Store.** The result (LevelData v2) is saved as a poster record (`savePoster`, debounced). Prefetched records are kept off the wall until the player reaches them.
6. **Play.** The renderer draws the poster (`render/posterView.js`; overlapping shapes are drawn through `judge.arrangement`/`regions.js` so the displayed colour of every overlap region matches the colour the judge uses). The player drags and rotates shapes under `levelState` rules. Start builds a physics world with `judge.buildWorldForLevel` (through `rulesAdapter`), steps it, and `judgeRun` decides success (ball at the frame's bottom edge and settled). On live levels (26+) `rulesAdapter.syncLive` calls `judge.syncKinematic` every frame.
7. **Complete.** On success the poster holds for `TUNABLES.holdMs`, the solved transforms are stored, `highestCompleted` is updated, the camera pans to the next poster; the archive wall shows completed posters and can replay a stored solution.

## Key interfaces

### LevelData v2
Produced by `generateLevel`, stored in poster records, consumed by renderer, runtime and judge. Top-level fields (`schema: 2`): `level` (0-based), `seed`, `sessionSeed`, `spec`, `difficulty`, `mechanics`, `newMechanics`, `poster {width,height}`, `frame {x,y,w,h}`, `destination {kind,y,x0,x1}`, `background`, `style`, `palette`, `composition`, `texts[]`, `collisionMode` (`byColour`), `objects[]`, `ball {x,y,r,colour,hex,styleId}`, `target {kind,colourIds,colourId,paletteName,display,recipes,recipe}`, `colours {geometry,roles}`, `controls {slot,start,undo,archive,mute,liveMovement,...}`, `solution {steps,transforms,actions}`, `requirements`, `fine {lines,mandatorySetIds,overflow}`, `copyKeys`, `scores`, `meta`, `validation`. Each object has `id, kind, shape, x, y, rot, colourId, role, movable, rotatable, interactive, designRole`. The `rail`, `pivot` and `blend` keys exist in the data shape but are always `null`/`false`; the game has no rails, pivots or blend modes. The only fixture is `tests/fixtures/sample-level-v2.json`.

### Judge (`src/rules/judge.js`)
`regionShapes(level)`, `regionColour(shapes)`, `classifyColour(level, colour)`, `classifySet(level, ids)`, `solidInputs(level, transforms)`, `buildWorldForLevel(level, transforms, {mode, exclude, params})`, `judgeRun(level, run)`, `simulateLevel(level, {transforms, actions, mode, exclude, record})`, `channelExists(...)` (raster oracle), `syncKinematic(world, inputs, prevInputs, dt)`. Region solid ids are `c:<sorted member ids>`, stable while membership is unchanged. Colour comparison is by displayed (snapped) colour id; an unsnapped colour matches nothing and is solid.

### Kinematic API (`src/physics/world.js`)
`createWorld(spec)`, `stepWorld`, `runToRest`, `cloneWorld`, `snapshotBall`/`restoreBall`, `setSolidPose` (swept, real surface velocity), `setSolidGeometry`, `syncSolids`. Kinematic motion is capped by `kinematicMaxSpeed` (900 units/s) and `kinematicMaxOmega` (6 rad/s). `syncKinematic` moves rigid single shapes with `setSolidPose` and replaces overlap regions with no implied velocity, because `syncSolids` on a moving region gives its hole a fake velocity that drags the ball.

### Level worker protocol (`src/level/levelWorkerCore.js`)
Request `{id, sessionSeed, level (0-based), orientation?, lang?}`; response `{id, ok:true, levelData}` or `{id, ok:false, error}`. `handleRequest(msg, generate)` is pure and tested without a Worker; `createLevelClient(worker)` coalesces identical in-flight requests. The language of a level is `languageFor(sessionSeed, level)`, deterministic and English-only while onboarding.

### Copy hook
`makeCopyHook(ctx)(rng, {lang, level, styleId, levelText, maxLines, measure, targetDisplay, paletteColourIds})` returns `{primaryText, secondary, fine:{text,lines,mandatorySetIds,overflow}, paletteName, ...}`. `assembleFinePrint` takes mandatory lines first and never drops them (it reports `overflow` instead), then fills with short entries and upgrades to long ones while they fit.

### Audio director (`src/audio/index.js`)
`createAudioDirector()` returns `{available, unlock, setLevelContext, setState, event(name, payload), setMuted, isMuted, setVolume, suspend, resume, dispose, debug, audition}`. Events: `select, move, rotate, drop, start, reset, collision, passage, success, fail, undo, transition, archive, archiveClose` (plus legacy `grab, drag, release, archiveOpen`). States: `inspect, manipulate, running, passage, collision, success, transition, archive`. `main.js` calls it with every call guarded; the context unlocks on the first pointerdown or keydown.

## Determinism

Everything is a pure function of seeds. A level depends only on `(sessionSeed, level, orientation)`: its seed is `deriveSeed(sessionSeed, 'level', String(level))`, and the generator ignores any history. `createRng` needs hex seeds. Mixing sorts ingredient ids before mixing so touch order never changes a colour. Physics uses a fixed time step (1/120 s) with adaptive substeps and no randomness. The audio score is seeded from the level context. Different machines can differ only in floating-point details of the browser's Math functions, which the validator's tolerance and robustness checks are designed to absorb.

## Where tunables live

| Area | File |
|---|---|
| Per-level requirements, family, controls, fine-print caps | `src/data/progression.json` |
| Generation and validation (attempts, search budgets, timing window, fuzz) | `src/data/generation.json` |
| Colour thresholds (snap, distinctness) | constants in `src/colour/mixing.js` and `palette.js`; recipes must be rebuilt (`scripts/build-recipes.mjs`) after changing them |
| Runtime switches | `src/game/config.js` |
| Camera timings, archive padding, physics overrides (DEV) | `src/devpanel/tunables.js` |
| Physics | `PHYSICS` in `src/physics/world.js` |
| Judge geometry | `MATCH_DELTA_E`, `DEST_TOLERANCE`, `SLIVER`, `OPEN_RADIUS` in `src/rules/judge.js` |
| Audio | `src/data/music.json` |
| Styles and fonts | `src/data/styles.json`, `fonts.json` |

## Constraints worth knowing

- Judge is the single source of truth for what is solid and what wins; the validator, the runtime and the generator all call it. Do not reimplement it.
- Physics friction is 0.25, so a ball stops on slopes under about 14 degrees; generated slopes are at least 16 degrees.
- Difference blending exists in `src/colour/mixing.js` but is not part of Rev04 gameplay.
