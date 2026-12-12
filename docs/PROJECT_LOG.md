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
- **Revision 03** (2026-12-12 01:52, SUPERSEDED by 04) — Master prompt corrects the objective: create a route so the ball falls to the bottom of the image frame; colour-based passability (background + target colours pass, others solid); jazz audio. Status: provisional, awaiting possible further rewrite.
- **Revision 04** (2026-12-12 02:55, FINAL) — Prompt v2 replaces all earlier prompts: route to the bottom edge of the image frame, authoritative level table 0–40 as data, Start toggle, collision by displayed colour (no Difference mixing), palettes/platforms/live movement, v2 fine-print and copy sets, quiet organic Ape Out-style audio. Source: reference/2026-12-12_prompt-v2-rev04.md; reconciliation: working/REV04_PLAN.md. Status: in progress.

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

#### [02:20] Composition engine: strategies, adaptive zones, scored candidates (generator agent)
**Context:** Prompt §3.1 asks for a composition workflow (framework → roles → typography → artwork → zones → gameplay regions) that gives real variety without random placement.
**Decision:** `src/composition/` is built from small strategies.
- One **structural** strategy per poster (asym-grid, central-axis, diagonal, radial, split-field, bands, overlap-regions, circle-bar, wedge) sets the grid or axis, a clear corridor, text areas, signature forms and object anchors.
- 0–2 **modifiers** follow (big-numeral, vertical-column, corner-anchor, rhythm), then the family's decor generators.
- Text zones are adaptive: padding scales with size, weight, ink density and contrast; the restricted halo's tolerance tightens with object density.
- 7 candidates are built (distinct strategies first). Each is scored 0.6 design / 0.4 gameplay. One is picked by softmax (T 0.04) among the top 4, with recency penalties.
**Rationale:** Strategies compose into many distinct layouts. The softmax keeps quality high without always picking the same "best" layout.
**Alternatives:** Fixed templates per style (rejected: repetitive). Purely random placement plus a filter (rejected: weak hierarchy, low yield).
**Status:** Implemented and tested. 100/100 posters planned; median 686 ms each (see docs/COMPOSITION_GUIDE.md).

#### [02:20] Composition adopts the Revision 03 frame model (generator agent)
**Context:** Coordinator relayed the stable parts of rev03: explicit border plus inner image frame, destination at the frame bottom, ball start reserved by the composition, all in-frame geometry collides by colour, typography is mandatory and editorial.
**Decision:**
- `border.js` picks one of 6 border kinds per the family's weights. Strategies run in frame-local coordinates and are translated into the poster.
- In-frame shapes are clipped to the frame and tagged `layer:'frame'`, `interactive:false`, and `collision` `passable` (background or target colour) or `solid`. Border art is `layer:'border'`, `collision:'none'`.
- The ball start is chosen from framework-aligned positions in the upper ~30% of the frame. If nothing is clear, solid shapes get a circular knockout.
- A flood-fill pre-check guarantees the fixed geometry alone leaves a way down: a blocker is recoloured to the target colour, or a field is removed.
- Thick bands may carry the primary or the title; thin edges carry meta lines (edition, date, publisher).
- The colour's name is never set in a different hue.
**Rationale:** Keeps the composition objective-neutral while respecting the stable rev03 rules. Route and object placement stay a later step.
**Alternatives:** Keep decor non-colliding and add obstacles later (rejected: contradicts rev03 "all in-frame geometry is gameplay"). Reject every candidate where the ball start is covered (tried first: ~15% candidate yield, many rejections).
**Status:** Implemented. Puzzle, route, solver and judge work is still ON HOLD.

#### [02:20] Failed approaches and fixes during composition build (generator agent)
**Context:** First end-to-end runs.
**Decision / findings:**
1. Candidate yield started at 60/413 (15%), mostly from typography rejections.
   - Cause: the gap after a huge primary (0.42 × its size) left no room for the secondary, and wide bands stacked text vertically.
   - Fix: capped gap; reserve includes the gap; row layout for wide bands and edges; primary only in bands ≥ 0.11 of the short side; tall bands rotate ±90°.
   - Yield went to 52/161, then 84/168 (50%) after the ball knockout and relaxed control placement.
2. `colSpan` read past the last grid column and produced NaN geometry that crashed polygon-clipping. Spans are now clamped.
3. The radial strategy used the grid before the framework existed. Fixed by exposing the base grid as `plan.grid0`.
4. `src/text/numerals.js` imports JSON without `with { type: 'json' }`, so it fails in plain Node. `posterPlan` now takes the colour and level text as injected functions instead of importing it (request logged for the text agent).
**Status:** Fixed. 14/14 generator tests pass; eslint clean (`--parser-options ecmaVersion:2025`).

#### [02:21] Text: copy library structure and Revision 03 re-aim (text agent)
**Context:** The copy library has to produce poster copy from parts that keep grammar, meaning and length intact, in six languages. Revision 03 changed the objective, so the copy has to describe the new one.
**Decision:**
- **Data:** `src/data/copy/{en,fr,es,ja,ko,hi}.json` share one schema.
  - `refs` holds the swatch and background phrases.
  - `mechanics` holds 13 copy mechanics × 4 slots (objective / elaboration / instruction / explanation).
  - `fine` holds small print; `editorial` holds the poster editorial copy.
  - Entries carry stage tags (`f`), device (`d`), required game mechanics (`req`), grammatical form, `code` (reads well with a colour code), `after` (continuations) and verb stems (`v`).
- **Copy mechanics:** reach, route, obstacle, drag, rotate, mix, passTarget, passBackground, difference, decoy, separate, rail and pivot. The game mechanics map onto these in `GAME_TO_COPY` (src/text/copy.js); reach and route are always active. "Ball collects colour" framings are gone; a test bans them.
- **Translations:** each language is written natively, not translated in English word order.
  - fr uses the infinitive register.
  - es uses the tú imperative.
  - ja uses volitional 〜しよう.
  - ko uses 〜세요, with batchim-resolved particle placeholders `{target:을}` etc.
  - hi uses the polite imperative.
**Rationale:** A stage tag on each entry lets one library serve onboarding through endless play without a second set of texts.
**Alternatives:** Per-tier text files were rejected, because the same idea would be duplicated per tier.
**Status:** Done. en has 680 components; the other languages have 620–675 each (see agent notes).

#### [02:21] Text: progressive instruction policy (text agent)
**Context:** Prompt §3.6 requires explicit instructions for new mechanics, and fading instructions as the player learns.
**Decision:**
- **Stage:** the less advanced of a familiarity stage and a tier stage.
  - Familiarity stage, from prior levels with the mechanic: <2 → onb, <6 → dev, <15 → int, otherwise adv.
  - Tier stage: onboarding → onb, beginner/easy → dev, intermediate → int, advanced/expert → adv.
  - adv becomes "end" from level 60.
- **New mechanics:** a mechanic in `newMechanics` always gets an explicit (`f:["onb"]`) line. The first new mechanic goes in the instruction slot, the second in the explanation slot, the third in the elaboration slot, and any more in `extraInstructions`. If nothing else fits, the redundancy check is relaxed for these lines.
- **Instruction chance for familiar mechanics:** onb 1, dev 0.65, int 0.3, adv 0.12, end 0.05.
- **Vocabulary by stage:** onb uses canonical verbs only, dev adds exact synonyms, int adds contextual ones, and adv/end allow evocative ones.
**Rationale:** Taking the less advanced stage means an unfamiliar mechanic is always explained, even late in the game.
**Status:** Done; tests cover it.

#### [02:21] Text: fonts, assignment rules and coverage (text agent)
**Context:** Prompt §3.4 asks for measured metrics and per-language fonts.
**Decision:**
- **Measurement:** `scripts/measure-fonts.js` measures the real Fontsource woff2 files with fontkit.
  - It picks each character's file by its CSS unicode-range plus the file's cmap.
  - It records per-weight class advances (upper, lower, digit, space, narrow/wide punctuation, latinExt, kana, cjk, hangul, devanagari) and vertical metrics.
  - It writes `src/data/fonts.json`.
- **`fontsFor(style, lang)`:**
  - Latin languages: primary is the style's first font (from styles.json); companion is the next one. With an rng, any style font can be primary.
  - ja/ko/hi: primary is Noto Sans JP/KR/Devanagari; companion is the style's Latin font. `fontForText` uses the companion only for all-Latin strings (codes, arabic/roman/binary/morse numerals).
- **Coverage test:** `tests/fonts.test.js` checks every character that copy, UI, vocabulary, numerals (n = 1–200, every available format, all languages) and colour names/codes can put on a font. It checks the weight-400 and heaviest-weight files. No gaps were found, so the assignment rules needed no change.
**Status:** Done.

#### [02:21] Text: JSON imports without import attributes (text agent)
**Context:** ESLint's `ecmaVersion: 2023` rejects `import x from './x.json' with { type: 'json' }`.
**Decision:** src/text uses plain JSON imports. These work in Vite/Vitest but fail in plain Node. The generator agent hit this too (see its [02:20] entry).
**Alternatives:** Bump `eslint.config.js` to `ecmaVersion: 2025` and add `with { type: 'json' }` to the 4 src/text modules. This is a one-line change for the lead; the text agent may not edit the eslint config.
**Status:** Open (recommendation for the lead).

#### [02:27] Dev tuning panel vendored (workspace §12) and gated to development
**Context:** HAUBAU needed the workspace-standard dev panel with game-specific tuning controls.
**Decision:** Vendored J:/CLAUDE/PROJECTS/.claude/TEMPLATE_DEV_PANEL.html into src/devpanel/ (css, markup html, classic-script engine loaded via ?raw, index.js entry). Project controls (Physics, Camera, Audio groups; Debug additions) live in src/devpanel/haubauPanel.js and are registered with registerDevControlArray(). Dynamic import from main.js only when the §12b gate passes (dev build, localhost, file:, or ?dev=1); it builds as a separate lazy chunk. Live tunables go through a small shared object, src/devpanel/tunables.js, read by main.js (pan/focus ms, hold ms), render/archive.js (archive padding) and rulesAdapter.createRun (physics overrides merged into world.params, live runs only).
**Rationale:** The template is a classic global script with inline onclick handlers, so it is injected unchanged rather than converted to a module. Overrides default to shipped values, so production behaviour is unchanged. Archive rest-pose simulation bypasses createRun and ignores physics overrides on purpose.
**Alternatives:** Rewriting the template as an ES module (rejected: drift from the template). Putting the tunables inside main.js (rejected: archive.js and rulesAdapter need them without importing main).
**Status:** Done. Debug hooks (regenerateCurrent, regions, posterToScreen, ballPose, setVolume) exist only in the DEV-only window.__haubau; with ?dev=1 on a production build the panel loads but those Debug/Audio controls are inert.

### [02:30] Lead — text wiring, dev panel and text commits
- Added `src/text/posterText.js`. It wires `fonts.measureText` into the typesetter, and number and colour display into `planPoster`. It also provides a copy hook that combines gameplay copy with editorial copy. Covered by `tests/posterText.test.js` (2 tests).
- Checked the text and devpanel agents' work: full suite 151/151, lint clean, `vite build` OK. Committed 5a54d37 and 7127df5.
- Every module that does not depend on the objective is done. The generator's puzzle stage, solver and win logic wait for Leis's final objective.

### [02:55] Lead: Revision 04 received (prompt v2, final)
- Leis sent the rewritten prompt, saved as `reference/2026-12-12_prompt-v2-rev04.md`. It is the single source of truth and supersedes the original prompt, Rev03 and conflicting earlier instructions. This ends the objective hold.
- `working/REV04_PLAN.md` records the reconciliation of the built work against Rev04, the LevelData v2 delta and file ownership.
- Main changes:
  - The goal is now the bottom edge of the image frame.
  - Progression table 0–40, as data.
  - Difference mixing is removed.
  - The Start button is a toggle; there is no Reset button.
  - Same-colour shapes collide with each other.
  - Target palettes from level 20, platforms from 21, live movement from 26.
  - Fine-print rules and the copy sets are restructured.
  - Audio is reworked to a quiet, organic, Ape Out-style score with no brass or woodwinds.
- Usage budget is limited, so Sonnet runs most of the work and Opus only the generator and validator.

### [03:07] Audio: Rev04 rework to a quiet reactive percussion-led score
**Context:** Rev04 section 11 replaced the swing-jazz brief (tune, walking bass, horn leads) with a quiet, Ape Out-style reactive background without melody, brass, woodwinds, claps or snaps.
**Decision:** Kept the working shell (state machine, rate limiter, swing clock, director API) and rebuilt the musical core. A seed picks a "feel" (tempo 64 to 86, swing, root, pitch set, percussion colour, keys and mallet voice). Each bar is drawn from a data bank of pattern fragments per layer (kit, perc, bass, keys, mallet), thinned by a smoothed intensity (0..1) that follows the game state plus decaying bumps from events. All instruments are rendered offline in JS as physically-inspired models: brushes and ride from filtered noise and a metal cluster, hand drums as modal membranes, double bass as Karplus-Strong with body resonances, vibes and marimba as modal bars, a soft FM Rhodes, a felted upright piano. Humanisation (timing, velocity, detune, ghost taps) is baked into deterministic events. Output: convolution room reverb (generated IR), per-state low-pass, limiting compressor, tanh soft clip; default output 0.33, sfx duck the music slightly. Events: select, move, rotate, drop, start, reset, collision (speed, colourHex), passage, success, fail, undo, transition, archive, archiveClose; old names (grab, drag, release, archiveOpen) are aliases. `audition()` added to the director for the lab.
**Rationale:** Smoothing intensity and layer gains with time constants of 4 to 6 beats avoids cuts and jumps. Pure (seed, bar, intensity) generation keeps it testable and deterministic. Pitched material is isolated notes from a slowly drifting set, so no tune emerges.
**Alternatives:** Tone.js or recorded samples (rejected: no new dependency, no assets). Keeping the 16-bar chord form (rejected: it implies a tune).
**Status:** Done and tested: `npx vitest run tests/audio`: 29/29 pass; browser check on the dev server: all states and events ran with no console errors, master peak 0.068. Not verified by ear (the author cannot listen). Old Rev03 files are in `archive/audio-rev03/`. See `docs/AUDIO_GUIDE.md`.

## 2026-12-12 runtime Rev04 pass
Start toggle, per-level controls (no Reset/Redo), same-colour collision + frame clamp + ball-start rules, kinematic solids in physics/world.js (setSolidPose, setSolidGeometry, syncSolids), live movement from level 26, v2-tolerant adapter, reduced-motion cuts, docs/GAMEPLAY_RULES.md. Tests: runtimeRules, physicsKinematic added.
### [03:25] Copy agent: Rev04 copy system
- Re-cut the copy library into the section 7 sets (16 sets, short and long bands, all 6 languages) in `src/data/copy/sets-<lang>.json`. Drag, rotate and mix are 30 verbs x 6 frames each. Device variants (m/t) exist in press-start, undo, grid and live-movement.
- `src/text/copy.js` rewritten: `assembleFinePrint`, `primarySecondaryText`, `paletteName`/`paletteCharacter`, `copySets`, `allCopyStrings`; editorial furniture kept as optional decoration. Plain-language palette names (32 characters x 6 languages) in `src/data/palette-names.json`, chosen from mean OKLCH lightness, chroma and hue sector/spread.
- Rev03 files (old copy.js, per-language gameplay copy, vocabulary.json) archived in `archive/rev03-copy/`; difference/rail/pivot/separate copy removed. Grid cue guaranteed on a level in 3-5 derived from the session seed. ui.json gained `restart` and `watch`.
- `makeCopyHook` now returns `primaryText` (not `primary`, which the composer reads as a string). Details in `working/agent-notes/copy.md`.
## 2026-12-12 gen Rev04 pass (generator, judge, validator)
- `src/data/progression.json` holds the §5 table as data (rows 0-40, capped at 40). `src/data/generation.json` is version 2; v1 is archived. `src/data/recipes.json` is precomputed by `scripts/build-recipes.mjs` (150,302 ms).
- `src/rules/judge.js` is the single source of truth:
  - colour of a region's distinct set; passable or solid;
  - overlap regions with stable `c:<ids>` solid ids, opened by 0.4 and with slivers under 0.75 dropped;
  - `buildWorldForLevel` (via `createWorld`), `judgeRun`, `simulateLevel` (with timed actions);
  - `syncKinematic`: rigid shapes move swept, regions are replaced with no velocity;
  - the `channelExists` raster oracle.
- `src/level/generator.js`: `generateLevel(seed, level0, opts)` returns validated LevelData v2. Families: title, clear-trap, field-clear (lids), field-mix, field-pairs, field-mixN, field-palette, platform, live.
- `src/level/validator.js`: colour/control/fine/target rules, legal start, title self-win, untouched start (and perturbations) must not win, gesture replay through `levelState`, robustness, group necessity, move-only search, no-rotation search, platform proofs, fuzz, and a live timing window of at least 0.8 s.
- Composer: explicit §3.5 primary from `texts.primaryText`, required fine print, and a fine line cap.
- Tests: `tests/rules-judge.test.js` (8) and `tests/generator-levels.test.js` (sampled seeds × levels 0-60, both orientations), plus the fixture `tests/fixtures/sample-level-v2.json` (seed a1b2…, level 9).
- Debug scripts are in `archive/gen-scratch/`. Resume notes are in `working/agent-notes/gen.md`.
## 2026-12-12 Integration pass (real generation end to end)

- Generation moved off the UI thread: `src/level/levelWorker.js` (module worker) + `src/level/levelWorkerCore.js` (request/response protocol, `createLevelClient`, deterministic `languageFor`). Main thread measured max timer gap 15 ms while a level generated (1995 ms). Falls back to a main-thread import if Workers are unavailable. `tests/levelWorker.test.js` covers the protocol (4 tests).
- Next level is prefetched when a poster is bound for play; the record is persisted to IndexedDB but kept off the wall (`prefetched`) until reached. A transparent bottom-centre mark (`.hb-loading.is-wait`) shows only if the next poster is still generating when the player advances.
- Live levels (26+) now sync through `judge.syncKinematic`. Browser-verified: level 26 solution (place deflector, release, move it at 1.3 s) wins in the live game.
- Palette targets render as one swatch stripe per colour (`posterView`).
- Fine print: the grid cue is no longer force-added past `maxLines`; `overflow` now reflects mandatory copy only (test added).
- Fixed a blurry-text race: font-load callback re-rendered text at thumbnail resolution over the focused poster.
- DEV helpers: `?level=N`, `?fixture=1`, `__haubau.goto(level0)`, `__haubau.pose(id, t)`.
## 2026-12-12 Final documentation pass

- Wrote `README.md` (install, run, test, lint, build, Vercel static deploy, architecture map, data locations, persistence, DEV tools, features, limitations) and `docs/ARCHITECTURE.md` (modules, data flow, LevelData v2, judge, kinematic API, worker protocol, copy hook, audio API, determinism, tunables).
- `docs/COLOUR_SYSTEM.md`: added a Rev04 scope note (Difference blending implemented but unused; no gel objects). `docs/GAMEPLAY_RULES.md`: appendix defaults 1-8 written out, stale "DEV fallback" wording removed. Project `CLAUDE.md`: file map, load-bearing systems, gotchas, exceptions.
- Outstanding Issues rewritten to the current open list.
## 2026-12-12 Poster composition quality pass
- Controls: composer now reserves a slot sized for the real button count (`needs.controlCount`, from the level's controls) at `iconSize` 80 units (was 40), so the slot is a protected zone no geometry enters; the renderer minimum button size is 32 px (was 44) and the below-poster fallback checks the slot's long axis (column slots no longer trigger it).
- Mute is hidden on level 0 (`buttonNames` honours `controls.mute`; shown from level 1).
- Fine print is the bottom text block: `typesetAll` puts it in the lowest upright area (bottom border first) and it is a protected text zone. Empty fine text is skipped instead of crashing the fitter.
- Text legibility: the level number is never placed in a thin edge row and has a minimum size (0.04 of the short side); tertiary text minimum 0.026; text along border bands keeps a 0.06 end margin. The stray "<" was the Roman numeral V (level 5) rotated 90 degrees in a thin edge, now fixed by the placement rule.
- Fields: tile jitter widened and about 22% of tiles away from the channel are left out (negative space); channel-adjacent tiles are untouched.
- Level 0 title "Settle" replaced in en/es/fr/hi/ko with falling words (Downfall, Derrumbe, Affaissement, pa-tan, jeon-rak); ja kept (the entry is already "landing").
- Tests: 14 files, 219 passed; eslint clean; vite build ok. Before/after screenshots in `working/screenshots/quality/` (seeded fixed RNG; levels 0,1,2,5,9,20,21,26 landscape, 0,5,9,21 portrait 375x812).

## 2026-12-12 Fix pass: control icon contrast and fine-print size

- Control colour: `src/colour/controlColour.js` (`pickControlColour`, `dimmedContrast`) picks the palette colour with the best worst-case WCAG contrast over every colour sampled under the controls slot (centre plus four inset corners), falling back to near-black or near-white. The composer previously sampled only the slot centre and, on a border with no artwork, used the palette background instead of the border colour; that is why the icons were cream on cream. A free slot is accepted at 4.5:1 (so the disabled state stays near 2:1); otherwise the best slot seen is used, and if that is still under 3:1 the glyph is drawn on a solid disc (`controls.plated`). `controls.localBg` carries the real background to `controls.js`; disabled opacity 0.32 to 0.5.
- Fine print: minimum size is `md * 9/375` (9 CSS px at a 375 px portrait phone, same fraction in landscape). `fitText` no longer returns sizes below `minSize` when `maxSize < minSize` (a bug that made a 1-line edge render 8.3 px). The fine home must be able to hold the text at that size; larger tiers reserve its height; a band holding fine print stacks instead of using the one-line edge layout. If it still does not fit, optional lines are dropped (mandatory lines never are) and, failing that, the candidate is rebuilt with a taller bottom border (`chooseBorder` `minBottom`).
- Tests: `tests/controlColour.test.js` (5), plus generator-levels now asserts fine size >= 9 px at 375 px and controls contrast >= 3.
- Known: in 2 of 24 sampled posters (seed `dead...`, level 5 portrait, level 9 landscape) the fine print sits near the top of the frame because a taller bottom band could not be built.

### [Final] Lead: build complete, pushed
- Final checks run by the lead: `npx vitest run` passed 224/224 in 15 files; `npx eslint src tests scripts` was clean; `npx vite build` succeeded.
- Pushed to github.com/LeisHo/HausBau (local `master` to remote `main`). The repo is ready for Vercel: the Vite preset, `npm run build` and the `dist` output, with no env vars.

### [05:55] Lead: blurry text and uneven texture (Leis's feedback)
- Cause 1: the text canvas could be drawn up to 15% below the on-screen resolution (re-render hysteresis), so the type was upscaled and blurred. Fix: the canvas is never kept below the needed resolution, and it is supersampled ×1.5 (`TEXT_SUPERSAMPLE`). The cap is raised to the GPU limit (≤ 8192) for the focused poster.
- Cause 2: texture was applied to some elements only. Halftone went on the single largest decor shape, and misregister added offset ghost copies to decor only; grain was already uniform. Fix: one uniform print overlay covers the whole poster, including shapes, type, ball and controls area. It is grain (value noise), a halftone screen, or fibre (for the former misregister styles). The per-element halftone and misregister code is removed.
- Checked in headless Chromium at the grain, halftone and none styles. Screenshots are `working/screenshots/quality/tex-L*.png`. Tests 224/224, lint clean, build OK.

### 2026-12-12 - ver 1 plumbing (plumbing agent)
- Added ?ver= (src/core/version.js, default latest = 1) threaded through main.js, worker protocol and generateLevel opts.version; storage separated per version (ver 0 keeps legacy IDB/localStorage names, ver N namespaced); Reset Progress clears only the active version.
- Rendering split by version in posterView/main.textPxFor: ver 0 = original per-element halftone/misregister/grain and 4096-cap unsupersampled text; ver 1 = sharp supersampled text (texture reallocated on resize - fixes blur on every poster after the first), uniform print texture on every poster (never none, amounts 0.13-0.15).
- ver 1 UI: right-button drag rotates (interaction.js), Bauhaus geometric icons, seed-varied button size (>=44px), global faint mute bottom-right; version selector in the archive view for both versions.
- Item 7 render side: shapes are already flat opaque; no alpha found. Transparent look would come from mix colour choice.
### 2026-12-12 - ver 1 render/ui round 2 (plumbing agent)
- Texture: ver 1 posters use a per-poster UV mapping (seed offset, rotation, scale 0.85-1.25) at deployed amounts x1.05 (grain/fibre 0.063, halftone 0.0735); new src/render/paperBackground.js gives the page behind the posters its own separately mapped grain at the deployed 0.06. Dev-only textInfo hook removed.
- Row-end pan (ver 1): advance() now ensures views for completed posters in the rows the camera crosses so their cells are not empty during the pan.
- Buttons (ver 1): glyph style and colour picked deterministically from the level seed; colours come from the poster palette and must keep >= 3:1 against the control backdrop (fallback to the old guarantee).
- Archive view (both versions): prompt button opens a lazy-loaded scrollable dialog with src/data/prompts/v<N>.md (import.meta.glob); closes on outside press or Esc, returns focus.
## 2026-12-12 — Game version 1 generator (generator agent)

- `generateLevel` takes `opts.version` (default `LATEST_VERSION` = 1) and LevelData carries `version`. Ver 0 is byte-identical to `deliverable-v0`; `tests/fixtures/v0-snapshot.*` and `tests/generator-v1.test.js` check this.
- Ver-1 builders live in `src/level/generatorV1.js`: shape vocabulary, framework rotations, sheared multi-piece band fields, an aspect cap of 5.5, decoys, and drag routes checked against `levelState`. Ver-1 validator checks live in `src/level/validatorV1.js`: start overlaps, long pieces, low-contrast text overlap, swatch gap, and the roll metric (at least 0.3 s of contact and at least 1.5 r of travel).
- Judge (version-gated): in ver 1 a background-coloured shape is solid; only target-colour areas are passable. Same colours collide and different colours pass, as before. Tests cover this at judge level and with physics.
- Composer (ver 1):
  - thick border bands are more frequent;
  - the title goes in a band with chance 0.85;
  - the title size varies by 0.32–1.15×;
  - the swatch keeps at least 0.6 em from all text;
  - the controls are split into two groups 55% of the time (`controls.split`);
  - `controls.backdrops` lists the colours behind the buttons, and button colours must reach 3:1 against each.
- Outstanding: `solidInputs`/`arrangement` (polygon-clipping) can hang indefinitely on some piece arrangements. One was hit in the validator's move-only search (repro: `working/agent-notes/clip-hang-repro.json`, run `buildWorldForLevel(level, t, {mode:"allSolid"})`). It is not ver-1 specific and the runtime judge could hit it too.
- Outstanding: some field levels (L15, L16, L30, L31) are slow because of retries (max measured 65.8 s for one level). Ver-1 L0–40 all validate on the sampled seeds.
## Outstanding Issues

(Updated 2026-12-12, final documentation pass.)

- Generation time: field-style levels take 1,319-7,293 ms each (median of 43 sampled levels 2,421 ms) against the ~2 s target. Hidden by the worker plus next-level prefetch; a fast player can still see the wait mark.
- Live levels 26-29 share one design; the "recolour while moving" variant is not generated.
- Levels 3-4: rotation is the natural solution, not strictly required (appendix default 3).
- Fine print can overlap a movable shape at its start position; the palette name shows on the poster only about 40% of the time.
- Level 0 shows the mute button although its data says `controls.mute: false`.
- Audio has not been listened to; every value is set by arithmetic and meters. Retune by ear.
- Not browser-verified: two-finger touch rotation, reduced-motion cuts, the Undo button on a real device, and levels outside the sampled set (3-6, 8, 9, 14, 19-21, 25, 26, 30, 40).
- Translations (fr, es, hi, ja, ko) have had no native review.
- Difference blending (`src/colour/mixing.js`) is implemented but unused in Rev04.
