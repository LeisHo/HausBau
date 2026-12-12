# physics agent notes

## Done
- `src/physics/world.js`: PHYSICS, createWorld, stepWorld, runToRest, cloneWorld, snapshotBall/restoreBall.
- `tests/physics.test.js`: 14 tests pass; eslint clean.
- Perf (Node, full 2400-step run, 10 solids, 6 gels, incl. createWorld): ~4.1 ms.

## Model
- Fixed dt 1/120, adaptive substeps (ball moves <= r*0.25 per substep, max 16), semi-implicit Euler.
- Circle vs convex polygon (face normal if centre inside, else closest-point normal), circle vs circle, walls/floor.
- Up to 4 solver iterations per substep; restitution only above restVelocity; Coulomb friction limited by mu*normal impulse; rollingDamping while touching.
- Rest = touching and speed < settleSpeed for settleTime. onFloor = rest and y+r >= height-2.

## Deviations / notes
- Extra exports/fields beyond CONTRACTS: runToRest returns onFloor; optional ball.vx/vy; params override.
- Solid polygons need not be wound consistently; normals are oriented via vertex centroid (convex only).
- Gels touch per substep; first touch only.
