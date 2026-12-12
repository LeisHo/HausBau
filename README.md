# HAUBAU

A browser puzzle game in which every level is a procedurally generated, art-directed graphic-design poster (Bauhaus, Constructivism, Swiss/International Typographic Style, Saul Bass, modernist editorial) that is also a playable puzzle. A ball sits at the top of the poster's image frame. The player arranges coloured shapes so the ball can reach the bottom edge of the frame: shapes of the background colour or the target colour are passable, every other displayed colour is solid, and overlapping shapes produce mixed colours that change what is passable. Pressing Start releases the ball. Solved posters accumulate on an archive wall the camera pans across. Level 0 is a title poster that solves itself.

Stack: Vite, vanilla ES modules, Three.js, Vitest. Runs entirely in the browser; there is no server and no network use at run time.

## Install, run, test, build

```
npm install
npm run dev        # dev server (the dev panel is available)
npm test           # vitest run: 14 test files, 219 tests at the last full run (about 77 s)
npm run lint       # eslint src tests scripts
npm run build      # static build into dist/
npm run preview    # serve dist/ locally
```

Plain `node` cannot import the JSON data files (they use import attributes); use `vite-node`, Vitest or the browser. Scripts under `scripts/` that need JSON are written to cope with this.

### Deploying on Vercel

The build is a static site. Import the repository into Vercel: the Vite preset is detected automatically, the build command is `npm run build`, the output directory is `dist`. No environment variables, tokens or server functions are needed. `vite.config.js` sets `base: './'`, so the build also works from a sub-path or a file server.

## Architecture (the 14 systems of prompt section 8)

| # | System | Where |
|---|---|---|
| 1 | Poster style system | `src/style/styles.js`, `src/data/styles.json`, `src/data/fonts.json` |
| 2 | Composition engine | `src/composition/` (framework, strategies, zones, decor, border, typeset, scoring, composer) |
| 3 | Colour index and palette engine | `src/colour/colourIndex.js`, `src/colour/palette.js`, `src/colour/colourMath.js`, `src/data/colours.json` |
| 4 | Colour mixing engine | `src/colour/mixing.js` (spectral.js, deterministic), `src/data/recipes.json` |
| 5 | Collision classification | `src/rules/judge.js` (`classifyColour`, `regionShapes`, `regionColour`) |
| 6 | Level generator | `src/level/generator.js`, `difficulty.js`, `posterPlan.js`, `levelWorker.js`, data in `src/data/progression.json` and `generation.json` |
| 7 | Solvability and rule validator | `src/level/validator.js` |
| 8 | Physics and interaction | `src/physics/world.js`, `src/game/levelState.js`, `controller.js`, `interaction.js`, `rulesAdapter.js`, `config.js` |
| 9 | Poster renderer (Three.js) | `src/render/` |
| 10 | Copy and text | `src/text/` (copy, posterText, fonts, i18n, numerals), `src/data/copy/` |
| 11 | Session, persistence, archive | `src/persist/`, `src/render/archive.js` |
| 12 | UI and controls | `src/ui/controls.js`, `src/ui/icons.js`, `src/style.css` |
| 13 | Audio | `src/audio/`, `src/data/music.json` |
| 14 | Camera and transitions | `src/render/camera.js`, `src/main.js` |

`src/main.js` wires everything together. See `docs/ARCHITECTURE.md` for data flow and interfaces.

## Where the data lives

| Data | Location |
|---|---|
| Colour index (244 records) | `src/data/colours.json`, built by `scripts/colour-source.js` and `scripts/build-colours.js` |
| Copy libraries and translations (en, fr, es, hi, ja, ko) | `src/data/copy/` (`sets-<lang>.json` for the fine-print copy sets, `<lang>.json` editorial lines, `ui.json` UI strings) |
| Palette names | `src/data/palette-names.json` (32 names x 6 languages) |
| Progression table, levels 0-40 (higher levels reuse row 40) | `src/data/progression.json` |
| Generation and validation tunables | `src/data/generation.json` |
| Precomputed mixing recipes | `src/data/recipes.json`, built by `scripts/build-recipes.mjs` (about 150 s); rebuild after any colour or mixing change |
| Music and sound parameters | `src/data/music.json` |
| Poster styles, fonts, numerals | `src/data/styles.json`, `fonts.json`, `numerals.json` |
| Interaction switches | `src/game/config.js` (for example `RESET_RESTORES_SHAPES`, `START_DEBOUNCE_MS`, `ROTATION_FROM`) |
| Physics constants | `PHYSICS` in `src/physics/world.js` |

## Persistence

- IndexedDB database `haubau-poster-game` with three stores: `meta` (the session record under key `session`), `posters` (one record per generated poster: level data, player transforms, undo history, completed flag, solved transforms) and `kv` (corruption backups `corrupt-backup-<ms>`). Records are versioned (`SAVE_VERSION`) and migrate through a pipeline; a corrupt poster is dropped and backed up without losing the session.
- Saves are debounced (300 ms) and flushed when the page is hidden. A prefetched next poster is stored but kept off the wall until reached.
- `localStorage`: the audio preferences (key `haubau:audio`: mute, volume). Other preferences go through `loadPrefs`/`savePrefs` in `src/persist/session.js`.
- Reset Progress exists only in the archive (first click arms, second confirms) and starts a new session seed.

## DEV-only tools

Available under `npm run dev`, on localhost, on `file:`, or with `?dev=1` (normal visitors never load the code).

- Dev panel (vendored from the workspace template into `src/devpanel/`): press `D` to hide or show it; it exposes physics, camera timing and archive tunables.
- URL parameters: `?dev=1`, `?level=N` (0-based jump), `?fixture=1` (use `tests/fixtures/sample-level-v2.json` instead of real generation).
- `window.__haubau` (dev builds only): `getState`, `currentLevel`, `solveCurrent`, `pose(id, t)`, `start`, `undo`, `reset`, `openArchive`, `focusLevel`, `goto(level0)`, `regenerateCurrent`, `setVolume`, `posterToScreen`, `ballPose`.
- `audio-lab.html`: stand-alone audition page for every voice, state and event of the audio engine.

## Implemented features

- Levels 0-40 from the progression table: title poster; clear-trap levels; lid levels with rotation; colour mixing of 2 to 4 colours; target palettes; platform mechanic (levels 21-25); live movement (levels 26-29); the same table repeats its last row beyond level 40.
- Eight poster style families with designed compositions, borders, editorial typography and a poster-specific fine-print block assembled from 16 copy sets x short/long x 6 languages, with per-level mandatory lines.
- Deterministic spectral colour mixing, 244-colour index with names in 6 languages, palette generation with a distinctness constraint (CIE ΔE2000).
- Generator that builds levels constructively, then validates them with real gesture replay, move-only and no-rotation searches, fuzzing and loophole checks. Never returns an unvalidated level (it throws instead).
- Generation runs in a Web Worker with prefetch of the next poster.
- Start toggle, same-colour collision blocking, frame clamping, ball-start guard, undo (level 3 onward), icon-only controls, archive wall with replay, mute.
- Quiet percussion-led reactive score synthesised with Web Audio (no samples).
- Mouse and touch input; responsive landscape and portrait posters; reduced-motion handling.

## Genuine limitations

- Generation takes about 1.3 to 7.3 s per level on field-style levels (median 2.4 s over the 43 sampled levels), against a roughly 2 s design target. The worker and next-level prefetch hide this during normal play; a player who advances faster than the prefetch finishes sees a small wait mark.
- Live levels 26-29 all use one design (a deflector that moves from above one cup to a lid over another). The "recolour while moving" variant of the brief is not generated.
- On levels 3 and 4 rotating the lid is the natural solution but not strictly the only one (this matches appendix default 3).
- The fine print on some posters overlaps a movable shape at its start position, and the palette name appears on the poster only about 40% of the time.
- Level 0 shows the mute button although the level data says `controls.mute: false`.
- The audio has never been listened to. Levels, balance and timbre are set by arithmetic and meter readings; retune by ear.
- Touch gestures (two-finger twist), reduced-motion behaviour and the Undo button were verified in tests or by code reading, not on a real touch device or in a browser run of every case. Levels 3-6, 8, 9, 14, 19-21, 25, 26, 30 and 40 were browser-checked via the dev solver; others were checked by the validator only.
- Translations (French, Spanish, Hindi, Japanese, Korean) were written by the build agents and have not been reviewed by native speakers.
- The mixing model is physically inspired (synthesised reflectance curves), not a paint simulation. Difference blending exists in `src/colour/mixing.js` but is not used by any level.
- Physics friction is 0.25 (Coulomb), so a ball stops on slopes below about 14 degrees; designs use at least 16 degrees.

## Folder layout

| Folder | Contents |
|---|---|
| `src/` | The game (see the table above) |
| `tests/` | Vitest suites and `tests/fixtures/` |
| `scripts/` | Data build scripts (colours, recipes), SVG preview render, log helper |
| `docs/` | Living documents: `ARCHITECTURE.md`, `COLOUR_SYSTEM.md`, `STYLE_GUIDE.md`, `COMPOSITION_GUIDE.md`, `GENERATION_RULES.md`, `GAMEPLAY_RULES.md`, `AUDIO_GUIDE.md`, `PROJECT_LOG.md` |
| `working/` | Plans, agent notes, screenshots |
| `reference/` | The source prompts |
| `assets/` | Media |
| `archive/` | Superseded versions. Nothing is deleted; it moves here |
