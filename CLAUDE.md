# Notes for Claude

- See `README.md` for the folder layout and naming conventions.
- Put new documents in `docs/`, drafts in `working/`, outside material in `reference/`, media in `assets/`.
- Never delete files. Move superseded versions to `archive/`.

## File map
- `src/`: `core` (rng, geometry), `colour`, `style`, `composition`, `text`, `level` (generator, validator, worker), `rules/judge.js`, `physics`, `game` (runtime rules), `render` (Three.js), `persist`, `audio`, `ui`, `devpanel` (DEV only), `data` (all JSON data), `main.js`.
- `scripts/`: colour and recipe builders, SVG preview, `log-append.mjs`. `tests/`: Vitest suites plus `fixtures/`.
- `docs/`: living docs (ARCHITECTURE, COLOUR_SYSTEM, STYLE_GUIDE, COMPOSITION_GUIDE, GENERATION_RULES, GAMEPLAY_RULES, AUDIO_GUIDE, PROJECT_LOG). `working/`: plans, agent notes, screenshots. `reference/`: source prompts. `archive/`: superseded code and data (nothing is deleted). `dist/`: build output.

## Load-bearing systems
- `src/rules/judge.js` is the single source of truth for colour-to-solid classification, region colours, world building and winning. The validator, generator and runtime all call it; never duplicate its logic.
- `src/data/recipes.json` must be rebuilt (`scripts/build-recipes.mjs`, about 150 s) after any change to colours, mixing or thresholds.
- `src/data/progression.json` is the authoritative level table; change it instead of hard-coding level numbers.
- Level generation must stay a pure function of (sessionSeed, level, orientation).

## Known gotchas
- Plain `node` cannot import the JSON data files (import attributes); use vite-node or Vitest.
- `requestAnimationFrame` is throttled in the built-in browser pane; use real time or the DEV helpers (`__haubau.goto`, `solveCurrent`) when checking animation.
- `createRng` needs hex seeds.
- Friction is 0.25 (Coulomb): a ball stops on slopes under about 14 degrees, so designed slopes must be at least about 16 degrees.
- The app's level key is 1-based (persistence); the generator and `__haubau.goto` are 0-based.
- The full test suite takes about 77 s.

## Deliberate exceptions to the workspace CLAUDE.md
- UI Layout Engine (§13) is not adopted: the poster is canvas/Three.js-rendered procedural art, and the few DOM controls are icon buttons placed from level data.
- The dev panel (§12) is vendored into `src/devpanel/` from the template and loaded only when the dev gate passes (dev build, localhost, `file:`, or `?dev=1`).
