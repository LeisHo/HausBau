# Game version 1 (Leis's feedback round, 2026-12-12) — binding

Leis: "save this new edit round as a 2nd mode in the game so we retain the original deliverable", selectable by URL `?ver=0` / `?ver=1` (later rounds → 2, 3…).

- **ver 0** = the original deliverable, git tag `deliverable-v0` (commit 6fa9acc). Must behave exactly as that commit (generation, rendering, controls). Do not change ver-0 output.
- **ver 1** = this edit round. **Default when no `?ver` is given = latest (1).**
- Version is read once at boot: `src/core/version.js` → `GAME_VERSIONS`, `LATEST_VERSION`, `getGameVersion()` (parses `?ver=`, clamps to known versions, falls back to latest). Pure helper `versionFromSearch(search)` for tests.
- Version is part of determinism and storage: `generateLevel(seed, level, { ..., version })`; LevelData carries `version`; persistence is separate per version (own IndexedDB name or key prefix, own localStorage prefs prefix), so ver-0 and ver-1 sessions never mix; Reset Progress clears only the active version.

## Ver-1 changes (Leis's words in quotes)
1. Text sharp + texture uniform over everything (already implemented on master in commit 57603f9 — it must become **ver-1 only**; ver 0 restores the pre-57603f9 rendering).
2. "variety of shapes used needs to increase … triangles, rectangles, squares, circles, semi circles, triangles of different ratios" — movable and fixed geometry draws from a varied shape vocabulary.
3. "none of the shapes generated have any rotation. they should" — shapes are placed with varied rotations.
4. "shapes shouldn't be overlapping ever at the beginning of a level. they should be arranged graphically like a poster, not simply rectangles randomly placed".
5. "A lot of the levels have 1 long shape that is clearly the solution. don't have that."
6. "the path for the ball isn't just straight down. it should roll on things" — solutions route the ball along slopes/surfaces.
7. "shapes shouldn't look transparent. everything should look like a solid colour. only when shapes overlap do their colours mix. but it's not a transparency effect."
8. "on desktop, right click drag is also rotate".

## Ownership
- **plumbing agent (Sonnet):** `src/core/version.js`, `src/main.js`, `src/level/levelWorker*.js`, `src/persist/**`, `src/render/**`, `src/game/interaction.js`, `src/ui/**`, `tests/version*.test.js`, `tests/runtime*.test.js`. Items 1, 7 (render side), 8, plumbing.
- **generator agent (Opus):** `src/level/generator.js`, `src/level/validator.js`, `src/composition/**`, `src/data/generation.json`, `tests/generator*.test.js`. Items 2–6 (+7 if it is a palette/mix-choice issue). Must branch on `opts.version` so ver 0 output is byte-identical to tag `deliverable-v0`.
- Nobody runs git. Usage is very limited: targeted reads, minimal changes.
