# HAUBAU build — PROGRESS checkpoint (resume file)

**If a session was cut off: read this file first, then `docs/PROJECT_LOG.md`, then `working/CONTRACTS.md`,
then `working/agent-notes/*.md`. Run `git log --oneline` to see the last committed step. Every step below is
safe to re-run: an agent re-checks what already exists on disk before writing.**

Live logs the person can read during the build:
- `docs/PROJECT_LOG.md` — design/decision log (ONESHOT_LOGGING_INSTRUCTIONS format)
- `working/PROGRESS.md` — this file, step status
- `working/agent-notes/<agent>.md` — each subagent's live notes and status

## Plan (phases)

| # | Phase | Owner | Status |
|---|---|---|---|
| 0 | Read instructions, architecture contracts, scaffold Vite+Three project, git, logs | lead (Opus) | done |
| 1a | Colour index (~250), colour math, mixing model, palette engine + tests | agent `colour` (Opus) | running |
| 1b | Copy library, vocabulary, numerals, languages, fonts registry + tests | agent `text` (Opus) | running |
| 1c | 2D physics world + tests | agent `physics` (Sonnet) | running |
| 1d | IndexedDB persistence, schema/migrations, session seeds + tests | agent `persist` (Sonnet) | running |
| 2a | Styles, composition engine, level generator, route builder, solvability validator + tests | agent `generator` (Opus) | running, objective parts ON HOLD |
| 2b | Three.js renderer, interaction, controller, controls UI, camera/archive, main.js | agent `runtime` (Opus) | running, objective parts ON HOLD |
| 3 | Integration: wire generator↔runtime↔persistence, run in browser, fix | lead | not started |
| 4 | Visual quality pass on posters (browser screenshots across many seeds) | lead + agent | not started |
| 5 | Dev panel (CLAUDE.md §12), docs (6 required + README), lint/test/build | lead + Sonnet agent | not started |
| 6 | Final validation + completion report | lead | not started |

## Step log (newest last)

- 2026-12-12 01:31 — session started; read build prompt, ONESHOT_LOGGING_INSTRUCTIONS, global CLAUDE.md, Working_With_Me §7-11.
- 2026-12-12 01:35 — git init; saved prompt + additional instructions to `reference/`.
- 2026-12-12 01:40 — wrote `working/CONTRACTS.md` (binding module interfaces).
- 2026-12-12 01:44 — Phase 0 committed (4d1d6ac). Phase 1 agents (colour, text, physics, persist) running; Phase 2 agents (generator, runtime) launched early.
- 2026-12-12 01:44 — Leis: the game objective in the gameplan is INCORRECT; correction pending. Generator/runtime holding objective-dependent work (route/gel/judge/success logic).
