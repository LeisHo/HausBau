# runtime agent notes

## Status (02:09)
- Done: src/game/{levelState,controller,interaction,rulesAdapter}.js; src/render/{app3d,camera,posterView,regions,textCanvas,outline,ballView,archive,colourUtil,fontLoader}.js; src/ui/{controls,icons}.js; src/main.js; index.html; src/style.css; tests/runtime.test.js (18 passing); tests/fixtures/sample-level.json (DEV only, hand-written, not generator output).
- Lint clean on the required file set. `npx vite build` succeeds (generator/judge/fonts/audio absent: loaded optionally via import.meta.glob).
- Browser-verified on the dev server with the fixture: render, select/drag, start → success → hold → pan to poster 2, archive wall, replay focus, reset-progress arm/disarm, portrait layout.

## HOLD / Revision 03 (PROVISIONAL)
- Objective is provisional. Everything objective-specific lives in `src/game/rulesAdapter.js`:
  buildWorld, judge, regionShapes, regionColour, classify, ballColour (null under rev03).
  Each defers to `src/rules/judge.js` exports of the same name when present (buildWorldForLevel, judgeRun, regionShapes, regionColour, classifyColour).
- Rev03 adopted: playable `frame` (clamping, destination = frame bottom); every in-frame object is drawn through the overlap arrangement; only `interactive` objects are selectable; zOrder = data order.
- Audio: main.js calls `createAudioDirector()` from src/audio/index.js if present (all calls guarded). unlock on first pointerdown/keydown; events: select, grab, drag (≤11/s), drop, rotate, release, collision (contact speed > 40, ≥90 ms apart), passage, success, fail, reset, undo, transition, archiveOpen, archiveClose. Also setState, setLevelContext, setMuted, suspend/resume. Mute toggle in the control cluster, persisted via persist `savePrefs`.

## Requests
- text: add i18n keys `watchSolution`, `mute`, `unmute` (English fallbacks used now). fonts.js: export `FONTS` (array or map with `id`, `family`, `package`) — runtime resolves families from it, else derives from the id.
- rules/judge: export `buildWorldForLevel(level, transforms)`, `judgeRun(level, result)`, optionally `regionShapes`, `regionColour(shapes)→{hex,colourId}`, `classifyColour(level, colour)`.
- generator: `generateLevel({sessionSeed, level, poster:{orientation}, history})` is what main.js calls; please confirm. Needs `frame`, `controls.slot`, `objects[].interactive`.
- physics: runtime mirrors runToRest's end conditions step-by-step (world.escaped, world.restTime>=settleTime, steps/time limits). Tell runtime if they change.

## Known gaps
- Production build has no levels until the generator lands (DEV uses the fixture).
- Font CSS for all bundled @fontsource weights 400–900 is emitted as lazy chunks (only requested per poster).
- An unprompted switch from replay to play was observed once and not reproduced; guarded (focusLevel only acts from the archive).

## Deviations
- DEV-only fallback buildWorld/judge in rulesAdapter (used only when src/rules/judge.js is missing).

## Rev04 runtime pass (03:10)
- Done: Start toggle (controller.toggle, debounced, config.js), controls per level (buttonNames), same-colour collision/frame clamp/ball-start rules in levelState (constrain, constrainRotation, poseValid, commit-revert), live movement (controller.syncLive + rules.syncLive -> physics.syncSolids), v2-tolerant adapter (normaliseLevel, backgroundOf, targetIdsOf, collisionMode), reduced-motion cuts, wheel/gesture guards, audio names start/move/archive/reset, collision colourHex, Master Volume 60 and no apply-on-load.
- App level key is 1-based (persist requires >=1); generator is called with level = key-1 (0-based) and DEV fixtures prefer schema 2.
- Tests: tests/runtimeRules.test.js, tests/physicsKinematic.test.js. Not browser-verified: levels >= 3 (rotation, undo button), live movement, v2 fixture, reduced motion, touch gestures.
- Requests: copy agent add i18n `restart` (falls back to resetLevel). gen: createWorld must be used by judge.buildWorldForLevel (syncLive reads world.solidInputs); region solid ids should be stable across calls.
