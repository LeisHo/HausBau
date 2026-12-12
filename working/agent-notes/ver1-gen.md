# ver1 generator agent: resume notes
Started 2026-12-12 05:59 EST. Task: opts.version in generateLevel (0 = byte-identical to tag deliverable-v0, 1 = Leis items 2-6).
Status: reading generator.js / validator.js.
- 06:20 v0 snapshot: tests/fixtures/v0-snapshot.mjs (cases + levelHash: drops `version` + validation timing) and v0-snapshot.json (hashes from unchanged code == tag). Run scripts with node --import <scratchpad>/reg.mjs (JSON import hook) or via vitest.
Design plan v1 (new module src/level/generatorV1.js, generator.js branches on version):
- field families: sheared multi-band tile field in lower part of frame; kinked slanted channel (1 tile per band, zero seam at band boundary); ingredient pieces = same polygon as channel tile (several pieces, alternate colours for pairs); ball rolls along channel lower wall.
- L1: V of two bars, solution = drag ONE away, ball rolls down the other. L2-4: lids over an open kinked channel.
- L0/21-29: reuse with vocab decor, thicker bars, no-overlap parking.
- validator v1: start-overlap check, roll metric (contact time + horizontal travel on non-wall solids).

## 2026-12-12 06:55 resume state
- All v1 families build and validate on seed a1b2 L0-40 landscape (sweep before the L4/L19 fixes: 39/41; both fixed after).
- Fixes since 06:20: trap redesign (ball on upper half of keep bar), collars above fieldTop, looser channel search,
  v1 rects ignore large text (only low-contrast text blocks shapes), steeper shear (38-48 deg) for roll, routeSteps
  (drag gestures around the ball start), mixN parks pieces flat, lid2 fitted to the sheared span, lid/collar vs low-contrast text,
  v1 cups non-overlapping (generator.js cup(..., v1)), live deflector keeps v0 size with requirements.longOk exemption.
- Composer v1: chooseBorder adds a thick band 50% when none; primaryHome band chance 0.85 (was 0.45); primaryScale pick;
  swatch gap >= 0.6 * text size from every text block; splitControlsV1 -> controls.split; ui/controls.js splitPositions.
- tests/generator-v1.test.js written. Remaining: full vitest, build, timing sweep, docs, log, report.

## 2026-12-12 08:58 done
- All 21 tests pass in generator-v1 and generator-levels; the other 15 files (228 tests) pass. Lint is clean and the build passes.
- Later fixes: greedy drag routing checked with levelState (snapshot-incremental); the last band stops 1.5 short of the frame bottom; widened channel copies are offset vertically; per-backdrop button contrast (controls.backdrops).
- Known latent issue: the polygon-clipping hang (working/agent-notes/clip-hang-repro.json).
