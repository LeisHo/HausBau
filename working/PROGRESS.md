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
| 1a | Colour index (~250), colour math, mixing model, palette engine + tests | agent `colour` (Opus) | done (244 colours, 25 tests) |
| 1b | Copy library, vocabulary, numerals, languages, fonts registry + tests | agent `text` (Opus) | running |
| 1c | 2D physics world + tests | agent `physics` (Sonnet) | done (14 tests pass) |
| 1d | IndexedDB persistence, schema/migrations, session seeds + tests | agent `persist` (Sonnet) | done (11 tests pass) |
| 2a | Styles, composition engine, level generator, route builder, solvability validator + tests | agent `generator` (Opus) | running, objective parts ON HOLD |
| 2b | Three.js renderer, interaction, controller, controls UI, camera/archive, main.js | agent `runtime` (Opus) | done (18 tests; rules seam awaits judge) |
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
- 2026-12-12 01:46 — persist agent done; 11/11 tests verified by lead; committed.
- 2026-12-12 01:48 — physics agent done; 14/14 tests verified by lead; committed.
- 2026-12-12 01:54 — Revision 03 master prompt received (reference/2026-12-12_master-prompt-rev03.md); PROVISIONAL, Leis may rewrite again. Objective-dependent work still on hold.
- 2026-12-12 01:57 — physics extended for Rev 03 (region solids, passables, frame); 22/22 tests; committed.
- 2026-12-12 02:08 — colour agent done; 25/25 tests verified; eslint ecmaVersion → latest; committed.
- 2026-12-12 02:10 — runtime agent done (18 tests, vite build ok, browser-checked on fixture); committed.
- 2026-12-12 02:18 — audio agent done (24 tests, not listened to by ear); committed. TODO integration: pass colourHex on collision events.
- 2026-12-12 02:22 — generator agent: composition/styles/posterPlan done (14 tests); puzzle stage still on HOLD; committed.
- 2026-12-12 02:24 — text agent done (35 tests, full suite 149/149); committed. Devpanel agent still running (owns main.js/eslint/rulesAdapter/archive edits).
- 2026-12-12 02:27 — devpanel agent done; text→posterPlan wiring (src/text/posterText.js) added + tested; committed. All objective-independent modules done; generator puzzle stage awaits Leis's final objective.
- 2026-12-12 02:51 — REV04 (prompt v2, final) received; plan in working/REV04_PLAN.md; spawning gen (Opus), copy, audio, runtime (Sonnet).
- 2026-12-12 03:04 — pushed to github.com/LeisHo/HausBau (local master → remote main). Push again after each phase commit: git push origin master:main
- 2026-12-12 03:05 — Leis: NO interim pushes. Push to origin (master:main) only once, when the game is usable and Vercel-ready.
- 2026-12-12 03:07 — audio Rev04 done (29 tests); committed. Old audio files in archive/audio-rev03.
- 2026-12-12 03:11 — runtime Rev04 done (64 runtime/physics tests); committed. Waiting: gen (judge/generator), copy.
- 2026-12-12 03:16 — copy Rev04 done (55 tests); committed. Only gen still running.
- 2026-12-12 04:00 — Claude restarted; gen agent interrupted. WIP generator/judge/validator committed as checkpoint; resuming gen agent.
- 2026-12-12 04:27 — gen done (suite 214/214, lint, build OK); committed. Next: integration (worker generation + prefetch, judge in runtime, syncKinematic, palette swatch, browser pass) then docs + push.
- 2026-12-12 04:45 — integration done (219 tests, lint, build OK; browser play-through OK); committed. Next: composition fixes (fine print under shapes, L0 headline clip), docs, push.
- 2026-12-12 04:49 — docs done; committed (PROJECT_LOG staged later with quality agent's entry).
- 2026-12-12 05:11 — quality pass done (219 tests); committed. Last: control contrast + portrait fine-print size, then push.
- 2026-12-12 05:46 — FINAL: 224/224 tests, lint, build OK; pushed to origin main. Build complete.
- 2026-12-12 05:59 — Leis feedback round → game version 1 (?ver=1 default, ?ver=0 = tag deliverable-v0). Plan: working/VER1_PLAN.md. Agents: plumbing (Sonnet), ver1 generator (Opus).
- 2026-12-12 06:07 — usage limit hit (resets 6:20am ET). ver1 generator agent stopped early (notes: working/agent-notes/ver1-gen.md). Plumbing agent queue also has: text re-render on later posters, always-on visible texture, version selector button, Bauhaus icons, varied button sizes, fixed faint mute bottom-right. Resume both agents after reset; single push at end.
- 2026-12-12 07:40 — INTERIM pushed to origin/main = c926559 (branch interim-v1, built from checkpoint 5d0a5fc in scratchpad worktree): ver-1 UI/render with generation forced to version 0 (3 lines: levelWorkerCore.js, main.js generate fallback, posterView v1 flag uses getGameVersion). FINAL PUSH: merge interim-v1 into master and undo those 3 lines; bump the ver-1 IndexedDB name so ver-0-generated levels cached under v1 are not reused; then push.

## 2026-12-12 final push (188ee64 on origin/main)
- Version 1 complete: new generator (shapes, rotation, rolling routes), collision rule (background-coloured shapes solid in ver 1), split/border buttons with per-backdrop contrast, global reset button. Interim lines undone; ver-1 IndexedDB renamed (`-v1b`) so ver-1 progress resets once.
- Checks: vitest 249/249 (276.59 s), eslint clean, vite build OK, preview boots ver 0 and ver 1 with no console errors.
- Open risk: polygon-clipping can hang on some piece arrangements (repro `working/agent-notes/clip-hang-repro.json`); not fixed, pre-existing in ver 0 too.
- Open gaps: row-end pan fix not verified live; concave shapes never generated; "transparent look" cause not found.
