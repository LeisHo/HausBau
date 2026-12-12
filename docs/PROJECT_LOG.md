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

## Outstanding Issues

- Exact mixing implementation depends on whether `spectral.js` supports N-colour mixing (colour agent decides).
- Dev panel (global CLAUDE.md §12) and UI Layout Engine (§13): §13 does not fit a canvas-rendered procedural
  poster; this exception will be recorded in the project CLAUDE.md.
