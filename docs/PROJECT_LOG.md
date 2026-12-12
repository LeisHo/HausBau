# Project Development Log

## Project Overview

HAUBAU is a browser game (HTML/CSS/JS + Three.js) in which every level is a procedurally generated,
art-directed graphic-design poster that is also a playable colour-mixing and ball-routing puzzle.
Posters draw on Bauhaus, Constructivism, Swiss/International Typographic Style, Saul Bass and modernist
editorial design. Completed posters accumulate in an archive wall the camera pans across.
Source brief: `reference/2026-12-12_original-build-prompt.md`, plus
`reference/2026-12-12_additional-dev-instructions.md`.

## Revision History

- **Revision 01** (2026-12-12 01:31) — Initial one-shot build brief: complete procedural poster puzzle game. Status: in progress.
- **Revision 02** (2026-12-12 01:34) — Additional instructions: resilience against interruption (checkpoint file, frequent commits, re-runnable steps), live logs, and the "Code Quality, Scope and Priorities" instructions (full fidelity, no stubs, preserve working systems). Status: adopted as standing rules for the whole build.
- **Revision 03** (2026-12-12 01:52, PROVISIONAL) — Master prompt corrects the objective: create a route so the ball falls to the bottom of the image frame; colour-based passability (background + target colours pass, others solid); jazz audio. Status: provisional, awaiting possible further rewrite.

## Development Log

### 2026-12-12

#### [01:31] Revision 01 — build brief received

**Context:** Leis supplied a one-shot build prompt and asked for autonomous execution with no further input,
using Opus subagents for architecture/research/design-heavy work and Sonnet subagents for well-specified execution.

**Decision / Development:** Accepted as Revision 01. Work happens in `J:\CLAUDE\PROJECTS\HAUBAU`, reusing its
existing layout (`docs/`, `working/`, `reference/`, `assets/`, `archive/`). Game code lives at the project root
(`index.html`, `src/`, `tests/`, `scripts/`, `package.json`) because a Vite project expects that; all six required
design documents and this log go in `docs/`.

**Status:** In progress.

#### [01:34] Revision 02 — resilience, live logs, quality rules

**Context:** Leis may run out of usage credits or the computer may shut down; wants to resume later, read logs
during the build, and added explicit quality/scope instructions.

**Decision / Development:**
- `working/PROGRESS.md` is the resume file (phase table + step log), updated after every meaningful step.
- Git repo initialised; the lead commits after each phase. Subagents do not commit (parallel commits would
  contend for the git index); they write to disk incrementally and keep `working/agent-notes/<agent>.md` current.
- This log is appended as things happen, not reconstructed at the end.

**Status:** Adopted.

#### [01:40] Architecture and game-mechanics design (lead, autonomous)

**Context:** The brief specifies ten subsystems but leaves the core puzzle mechanic open: it needs colour mixing,
a ball reaching the bottom, draggable/rotatable geometry and a solver that uses the real rules.

**Decision / Development — the core mechanic:**
- Gameplay objects are of two kinds. **Gels** are flat translucent colour fields the ball passes *through*;
  **solids** (beams, blocks, pivots) are geometry the ball collides with.
- Pressing Start drops the ball. Every gel it touches adds that gel's colour to the ball. The ball's colour is
  a function of the **set** of distinct colours collected (A+A+B = A+B, order irrelevant). Difference gels are a
  separate compositing step applied after mixing, in a fixed canonical order, so they stay order-independent.
- Where gels overlap on the poster, the overlap region is drawn in exactly the colour the ball would get passing
  through it. So the poster *shows* the mix, and the ball *carries* the mix: one rule, two views.
- Win: the ball comes to rest on the bottom edge inside the destination span, carrying the target colour.
- Mixed results snap to the nearest indexed colour when within a small ΔE2000 tolerance, so a target is always a
  named, indexed colour and "made the target" is an exact ID comparison rather than a fuzzy threshold.

**Rationale:** Makes mixing, routing, rearranging and difference blending one coherent system; keeps the
win condition exact and testable; lets the validator use the very same physics + colour functions as the game.

**Alternatives:**
- *Colour-only puzzles (overlap gels to form the target, no ball dependency)* — rejected: the brief makes the ball
  route central.
- *Per-pixel mask shader for overlaps* — rejected in favour of polygon boolean ops (`polygon-clipping`): the same
  geometry then drives rendering, zone checks and hit testing, and runs in Node for tests.
- *Order-dependent difference blending* — rejected: the brief says order should not matter unless a mechanic
  needs it; canonical ordering keeps overlap display and ball result identical.

**Decision / Development — architecture:**
- Vite + vanilla ES modules with JSDoc types; Three.js orthographic renderer; Vitest; ESLint.
- All generation code (colour, text, style, composition, level, physics, rules) is pure and DOM-free so the
  solvability validator and the test suite can generate and verify hundreds of levels in Node.
- Text layout during generation uses font-metric estimates from a data table (deterministic, no canvas), and the
  renderer fits real glyphs into the reserved boxes. The full generated `LevelData` is persisted, so a refresh
  never depends on regeneration matching.
- Fonts: bundled OFL fonts via Fontsource packages (no CDN); Noto Sans JP / KR / Devanagari as coordinated
  companions for non-Latin posters; glyph coverage checked by a test that reads the font files.
- Binding interfaces: `working/CONTRACTS.md`.

**Status:** Design settled; implementation starting.

#### [01:42] Delegation plan

- Phase 1 (parallel): `colour` (Opus), `text` (Opus), `physics` (Sonnet), `persist` (Sonnet).
- Phase 2 (parallel): `generator` (Opus: styles, composition, level generation, validator), `runtime` (Opus:
  Three.js renderer, interaction, controls, camera/archive).
- Phase 3+: lead integrates, inspects posters in a real browser, fixes, runs lint/tests/build, writes docs;
  a Sonnet agent ports the standard dev panel.

#### [01:44] Objective flagged as incorrect by Leis

**Context:** After the gameplan was shared, Leis said the game objective described in the [01:40] entry (ball collects colour from gels it passes through; win = rest at destination with target colour) is incorrect. A correction is pending.

**Decision / Development:** Objective-dependent work (route builder, gel placement, judge/success rules, colour-pickup rendering) is on hold. Objective-independent work continues: colour index/mixing/palettes, copy/numerals/languages, physics engine, persistence, styles, composition, renderer shell, camera/archive, controls, interaction, undo/reset.

**Status:** Waiting for the corrected objective. The [01:40] mechanic decision stands only until then; it will be superseded, not erased.

#### [01:45] Save schema design

- **Context:** Refresh must restore the exact session; saves must survive corruption, old shapes and private mode.
- **Decision:** IndexedDB `haubau-poster-game` (stores `meta`, `posters` keyed [sessionId, level], `kv`), save version 1 on both
  session and poster records, validators plus a per-kind migration table (v0 pre-release shape included). Unreadable data
  (corrupt or future version) is copied to `kv` as `corrupt-backup-<ms>` before a fresh session replaces it. Writes are
  debounced and flushed on visibilitychange/pagehide. Reset deletes only this database and `haubau:` localStorage keys.
- **Rationale:** The full LevelData is stored, so reload never depends on regeneration; backups mean nothing is lost silently.
- **Alternatives:** localStorage only (size limits, no structure); regenerating from seed (breaks if generator changes).
- **Status:** Implemented and tested with fake-indexeddb.

#### [01:47] Physics model (src/physics/world.js)

**Context:** The same ball simulation must run live (one step per tick) and in the headless validator thousands of times per batch.

**Decision:** Fixed dt 1/120, semi-implicit Euler with adaptive substeps (ball travels at most 0.25 r per substep, up to 16), so a 14-unit beam cannot be skipped even at maxSpeed 2600. Circle vs convex polygon uses the face normal when the centre is inside and the closest-point normal otherwise; up to 4 solver iterations per substep handle wedges. Restitution 0.3 applies only above a 60 units/s approach speed (otherwise 0) so resting contact does not jitter; friction is Coulomb-limited (mu 0.25 of the normal impulse); rollingDamping 0.8/s while touching makes the ball settle. Rest = touching and speed < 10 for 0.5 s; onFloor reports floor vs beam rest. Gel touch is circle-overlaps-polygon, reported once per gel in first-touch order.

**Rationale:** Impulse-based single-body resolution is simple, deterministic and about 4 ms for a full 20 s run; no rotation keeps outcomes predictable for puzzle solvability.

**Alternatives:** Swept (continuous) collision — more code, same result at these speeds; a rigid-body rolling ball with spin — rejected as unnecessary and harder to keep stable.

**Status:** Implemented and tested (14 tests).

#### [01:54] Revision 03 (PROVISIONAL) — corrected objective: build a route to the bottom

**Context:** Leis supplied a rewritten master prompt (`reference/2026-12-12_master-prompt-rev03.md`) correcting the objective. It supersedes the original brief wherever they conflict; the rest of the original (icon-only controls, archive, languages, numerals, copy library, palettes, colour index, persistence, undo/reset) still applies. Shortly afterwards Leis said this version may itself still be unclear and might be rewritten, so Revision 03 is provisional.

**Previous state:** [01:40] mechanic: ball collects colour from gels; win = rest at destination carrying the target colour. **Superseded.**

**What changes (per the master prompt):**
- Win condition: the ball, released from a designed start position near the top, physically reaches the bottom edge of the playable image frame and settles. Nothing else wins.
- Geometry is static unless the player moves it. The ball is the only dynamic body; it never steers itself.
- Collision is classified by displayed colour: background colour = passable, target colour = passable, every other colour = solid. Recolouring must update collision for real.
- Colour mixing is a tool for turning obstructions passable; matching a colour is not itself a win.
- New subsystem: jazz-inspired, event-responsive procedural music and sound.
- Explicit playable image frame inside a border; the destination is its bottom edge, shared by generation, validation, physics, win detection and the completion animation.
- The ball's start position is reserved by the composition generator from the beginning.

**Lead's working interpretation of "mixing as a tool" (to confirm against any further rewrite):** keep the original brief's overlap rule. Where geometry of distinct colours overlaps, the overlap region displays the mixed colour; each displayed region is classified by its colour, so an overlap that mixes to the target colour becomes a passable hole. Physics therefore collides against the solid colour regions of the poster (arbitrary polygons with holes), not against whole objects.

**Status:** Physics region support, audio and other objective-independent work proceed. Generator/solver/win logic stay on hold until Leis confirms or rewrites the objective again.

#### [02:05] Physics: region solids, passables, frame

**Context:** Revision 03 classifies collision by displayed region colour, so solids are arbitrary multipolygons (non-convex, holes).

**Decision:** New solid kind `region` collides against every ring edge (closest point on segments); an even-odd crossing count over all rings decides inside/outside so the push-out direction is right when a substep leaves the centre inside. `passables` report first entry like gels (`passableEntered`). Optional `frame` moves walls/floor/escape bounds; onFloor uses the frame bottom.

**Rationale:** Edge-based collision needs no convex decomposition and reuses the existing substep and multi-contact solver; thin (>=10 unit) regions stay safe because substeps cap travel at 0.25 r.

**Alternatives:** Convex decomposition of regions — more code and seams that cause snagging.

**Status:** Implemented, 22 tests.

#### [02:04] Colour: mixing model (colour agent)

**Context:** Mixing must be deterministic, order-independent, set-based (A+A+B = A+B) and documented; the brief forbids passing RGB interpolation off as paint.

**Decision:** `spectral.js` v3.0.0 `mix([Color, 1], ...)` supports N colours natively (single-constant Kubelka–Munk over 38 spectral bands; concentration = factor² · tinting² · luminance). Ids are de-duplicated and sorted before mixing, so float summation order is fixed too. A single distinct colour returns itself exactly. Results are gamut-mapped (spectral's OKLCh chroma reduction) and snapped to the nearest indexed colour when ΔE2000 ≤ 5. Difference = |a−b| per 8-bit sRGB channel, applied after mixing in sorted-id order on the *unsnapped* mix; BLANK (no mix ingredients) = `paper-white` #F4F1E8.

**Rationale:** Physically inspired (not true paint), already installed, N-way, MIT. Snapping makes every target an exact indexed id, so overlap display, ball/region colour and win/passability checks compare ids, not tolerances.

**Alternatives:** Pairwise iterative mixing (order-dependent unless weights are fixed; unnecessary given native N-way); RGB/OKLab averaging (not subtractive; brief forbids presenting it as mixing).

**Status:** Implemented in `src/colour/mixing.js`, tested (A+A=A, A+A+B=A+B, permutations, difference separate).

#### [02:04] Colour: thresholds, CMYK and index curation (colour agent)

**Context:** The brief asks for ~250 curated colours, documented CMYK assumptions, perceptual distinctness thresholds, and a check that recipes really exist.

**Decision:**
- ΔE2000 (Sharma et al. 2005; all 34 published test pairs pass to 4 dp). Near-duplicate < 3 (build fails), recipe duplicate result < 3, snap ≤ 5, gameplay pair ≥ 12, "highly distinct" ≥ 25, background vs active ≥ 12, ink/background WCAG ≥ 4.5 (≥ 3 large text reported).
- CMYK = naive device-independent formula (K = 1 − max); documented as not an ICC print conversion (FOGRA39/GRACoL would differ).
- Curation: hand-authored source list (`scripts/colour-source.js`, hex + 6 names + curated tags); `scripts/build-colours.js` derives every other field and refuses to write on near-duplicates or name collisions. 11 near-duplicates removed and 2 hexes adjusted in the first pass; then 30 colours added at measured clusters of unsnapped mix results (e.g. leaf green, fern, brass, loden, Carolina blue) plus hue gaps. Final: 244 colours.
- Measured (`node scripts/measure-recipes.js`): 2-colour mixes snap 18,243 / 29,646 (61.5%); valid 2-ingredient recipes (snapped, target ≥ 12 from each ingredient, every ingredient needed) 8,141 of 20,706 pool pairs, 213 distinct targets; mix+difference pairs 19,735 / 41,412; 3-ingredient sample 6,336 / 20,000 valid (31.7%, ≈ 441,684 of 1,394,204 triples), 184 distinct targets in sample.

**Rationale:** Thresholds match common ΔE2000 practice (≈ 2–3 barely noticeable, > 10 clearly different) and leave plenty of recipes.

**Status:** Implemented; translations are machine-authored, not native-speaker reviewed.

#### [02:09] Runtime: rules seam, region-based poster rendering, bootstrap

- **Context:** Objective is provisional (Revision 03). The runtime must run now and swap rules later.
- **Decision:** All objective-specific logic sits in `src/game/rulesAdapter.js` (buildWorld, judge, regionShapes, regionColour, classify, ballColour), deferring to `src/rules/judge.js` when it exists. Every in-frame object is rendered through one overlap arrangement coloured by the injected regionColour. The live run steps physics with the same end conditions as `runToRest`. main.js loads generator/judge/fonts/audio optionally via `import.meta.glob`; DEV falls back to tests/fixtures/sample-level.json.
- **Rationale:** Rules can change without touching rendering, interaction or the controller; the player sees exactly what the validator judged.
- **Alternatives:** Hard-wiring gel colour pickup (rejected by the hold); separate solid/gel meshes (dropped for rev03).
- **Status:** Done. 18 runtime tests pass, lint clean, vite build succeeds, browser-checked with the fixture. Waiting on generator, judge, fonts.js and audio index.

#### [02:16] Audio: raw Web Audio, procedural jazz engine (audio agent)

- **Context:** §13 asks for lively, melodic, event-responsive jazz with smooth transitions and a modular, tunable system. No recordings may be used.
- **Decision:** Plain Web Audio API, no Tone.js. A 25 ms timer with a 0.16 s lookahead schedules one beat at a time from a pure, seeded arranger (`src/audio/arranger.js`). Drums and hand percussion are synthesised once in plain JS (modal membranes, square-wave cymbal clusters, filtered noise) into AudioBuffers. Bass, keys and horns are realtime voices (PeriodicWave spectra, a filter envelope for the brass "blat", formant peaks, breath noise, delayed vibrato, scoop and fall). The reverb impulse response is synthesised too. All tunables live in `src/data/music.json`: style-family → feel/tempo/leads/percussion, progression blocks, drum and percussion patterns, comping, section cells, state layer mixes, transitions, rate limits, instrument levels.
- **Rationale:** The scheduling Tone.js offers is about 60 lines here. Owning it keeps the bundle small, keeps every timing rule testable in Node, and avoids a 300 kB dependency. Rendering the percussion once keeps CPU low: each hit is a single BufferSource.
- **Alternatives:** Tone.js (heavier and opinionated about transport and state); AudioWorklet synthesis (more CPU work and complexity than needed).
- **Status:** Implemented. 24 tests pass and lint is clean. In the browser (audio-lab.html via Vite) every state and event runs without errors, peak output stays at or below 0.65, and suspend/resume works. The sound has not been listened to; the mix needs a human ear.

#### [02:16] Audio ↔ runtime integration notes (audio agent)

- **Context:** `main.js` calls `audio.setLevelContext({ level, style, ... })` with no seed, and calls `setState` with controller PlayStates.
- **Decision:** The director now accepts that shape. Style family comes from `style.familyId`; with no seed, the seed falls back to `level-<n>-<family>`. PlayStates are mapped: ready→inspect, failed→inspect, advancing→transition, holding ignored (the success vamp continues). Passage accepts `{ ids }` as well as `{ regionId }`.
- **Recommended (lead):** pass `seed: rec.levelData.seed` so each session gets its own tune per level, and pass `colourHex` with collisions so percussion varies by surface colour. Without colourHex every collision uses the conga voice.
- **Status:** Done on the audio side.

## Outstanding Issues

- Exact mixing implementation depends on whether `spectral.js` supports N-colour mixing (colour agent decides).
- Dev panel (global CLAUDE.md §12) and UI Layout Engine (§13): §13 does not fit a canvas-rendered procedural
  poster; this exception will be recorded in the project CLAUDE.md.
