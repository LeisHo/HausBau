# Gameplay rules (runtime)

Source: prompt v2 (reference/2026-12-12_prompt-v2-rev04.md) sections 1.6, 2, 5.6, 9, 10 and the appendix. Switches live in `src/game/config.js`.
Level numbers below are 0-based (level 0 = title poster). App/persist keys are 1-based (`key = level + 1`).

## Controls (icon-only, ARIA-labelled, placed in the poster's `controls.slot`; below the poster when the slot is too small)
| Control | Shown | Behaviour |
|---|---|---|
| Start | every level | three-state toggle |
| Undo | level >= 3 | one meaningful action per press, unlimited back to the untouched state |
| Archive | level >= 1 | opens the poster grid |
| Mute | every level | discreet; preference persisted |
| Watch | replay of a solved poster only | replays the stored solution |

No Reset button and no Redo. Level 0: Start (and Mute) only, no shape interaction. Reset Progress exists only in the archive: first click arms (icon changes), second click on the same icon confirms, any other click or Escape cancels; no modal.

## Start toggle
Press 1 releases the ball. Press 2 (running, or finished without winning) returns the ball to its stationary start and clears the physics state (audio event `reset`). Press 3 releases again. Presses within `START_DEBOUNCE_MS` (180 ms of update time) are ignored; presses during success/hold/advance are ignored. The icon is the play glyph when ready and the restart glyph while running or failed (aria-label changes too).
`RESET_RESTORES_SHAPES = false` (appendix 2): a reset keeps the current arrangement. If true, the arrangement also returns to the generated start as one undo step.

## Placing shapes
- Same-colour shapes (movable or fixed) never overlap: a drag stops at contact and slides along it (swept in 4-unit steps, then bisected; candidates direct / x-then-y / y-then-x, nearest to the pointer wins). Rotation is blocked at the angle where it would overlap (swept in 0.03 rad steps). Touching (overlap <= 0.05 units) is allowed. Different colours overlap freely.
- Frame clamp: shapes stay inside `levelData.frame`, each axis clamped independently so a shape slides along the edge (appendix 1).
- A shape cannot overlap or enclose the ball's start: the drag stops short; a final pose that is still invalid at drop reverts to the pose before the gesture.
- Shapes already overlapping at gesture start (bad generated data) are grandfathered for that gesture so they cannot be trapped.
- Rotation exists from level 3 (`ROTATION_FROM`); fixed and decorative objects are never selectable.
- Before level 26 shapes lock when the ball is released; from level 26 (`controls.liveMovement`, default level >= 26) they stay movable during play.
- Undo history is recorded from level 1 with exact positions and rotations; Undo during a run aborts the run first.

## Selection
Tap shows a temporary outline; it disappears when a drag starts, after release, and on an empty tap. Repeated taps at the same point cycle only through shapes under that point. Selecting never changes colour, collision or state.

## Input
Desktop: click to select, drag to move, wheel over a shape (or Q/E on the selected shape; Shift = 1 degree instead of 5) to rotate; arrow keys nudge. The page never scrolls or zooms while the wheel is over the stage during play (ctrl+wheel too). Mobile: tap, one-finger drag, two-finger twist to rotate; the stage uses `touch-action: none`, `overscroll-behavior: none`, and Safari gesture events are cancelled.

## Live movement (levels 26-29)
Moved shapes drive the physics world as kinematic solids: the physics side follows the player's transforms at no more than `kinematicMaxSpeed` (900 units/s) and `kinematicMaxOmega` (6 rad/s), so the ball is pushed out of penetration without tunnelling and is hard-clamped inside the frame. A ball that merely comes to rest short of the bottom stays in play on live levels until the run times out. API: header of `src/physics/world.js`. Both caps are judgement calls, not measurements.

## Completion
The level is won only when the ball reaches the frame's bottom edge and settles (`src/rules/judge.js` via `rulesAdapter`). The solved poster holds `TUNABLES.holdMs` (2000 ms), then the camera eases to the next poster. With `prefers-reduced-motion: reduce` camera moves become near-instant cuts.

## Appendix defaults implemented here (prompt v2 appendix)
1. Edge clamping slides along the edge (each axis clamped independently): `levelState.constrain`.
2. A second Start press resets only the ball; `RESET_RESTORES_SHAPES` in `src/game/config.js` defaults to false.
3. Level 3 is designed so rotation is the natural solution, not strictly the only one (progression `rotation: natural`; the validator proves a solution exists but does not require rotation on levels 3-4). Rotation is mandatory (`always`/`some`) only where the progression row says so.
4. The same-colour-collide fine-print line is mandatory on levels 1 and 2, then optional (`assembleFinePrint` mandatory sets per level).
5. Levels 21-25 carry the platform mechanic; levels 20-25 may add "must mix N colours" or rotation mandates (`require.mustMixN`, `require.rotation` in `src/data/progression.json`).
6. Fixed solid geometry is allowed from level 21 (`require.fixedSolids`).
7. The target colour or palette appears in the poster itself (a name or swatch display; palette targets render one swatch stripe per colour).
8. A discreet mute toggle exists and its preference persists.
Items 3-7 are enforced by the generator, validator and copy system, not by the runtime. Level numbers in item 3-6 are 0-based.
