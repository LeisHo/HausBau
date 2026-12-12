# ver1 generator agent: resume notes
Started 2026-12-12 05:59 EST. Task: opts.version in generateLevel (0 = byte-identical to tag deliverable-v0, 1 = Leis items 2-6).
Status: reading generator.js / validator.js.
- 06:20 v0 snapshot: tests/fixtures/v0-snapshot.mjs (cases + levelHash: drops `version` + validation timing) and v0-snapshot.json (hashes from unchanged code == tag). Run scripts with node --import <scratchpad>/reg.mjs (JSON import hook) or via vitest.
Design plan v1 (new module src/level/generatorV1.js, generator.js branches on version):
- field families: sheared multi-band tile field in lower part of frame; kinked slanted channel (1 tile per band, zero seam at band boundary); ingredient pieces = same polygon as channel tile (several pieces, alternate colours for pairs); ball rolls along channel lower wall.
- L1: V of two bars, solution = drag ONE away, ball rolls down the other. L2-4: lids over an open kinked channel.
- L0/21-29: reuse with vocab decor, thicker bars, no-overlap parking.
- validator v1: start-overlap check, roll metric (contact time + horizontal travel on non-wall solids).
