# CLAUDE CODE MASTER PROMPT
# Procedural Poster Puzzle Game

## 0. Mission and authority of this specification

Build the complete, playable game described in this document in the existing project. This is a full implementation task, not a prototype, mock-up, visual demo, or architecture proposal.

This document consolidates and corrects the game's central objective, poster composition requirements, ball behaviour, geometry manipulation, colour rules, level progression, procedural generation, persistence, and implementation expectations.

**If any earlier instruction, assumption, generated code, or interpretation conflicts with this document, this document takes precedence.** In particular, do not interpret the game as a conventional colour-matching game, pinball game, or a physics game in which the ball must hit a particular object.

The fundamental game objective is:

> **The player must create a continuous traversable route that allows a ball, released near the top of a designed poster, to fall to the bottom edge of the poster's image frame.**

The player creates that route by manipulating static geometry and, in later levels, changing the colours of geometric regions. Geometry in the background colour or the designated target colour is passable. Geometry in other colours is solid.

The ball, typography, geometry, colour palette, and all other graphic elements must be composed together as one intentional poster design. The ball's initial placement is part of the composition, not an arbitrary gameplay spawn point added after the artwork has been generated.

Do not silently omit complex requirements to save time. Do not replace requested systems with placeholders. Build the complete experience, make sensible engineering decisions, and verify that the actual game works.

---

## 1. Product concept and core gameplay loop

Each level is presented as a designed poster. The poster contains, at minimum:

- A background and a defined playable image frame.
- Graphic geometry arranged as part of the poster's visual composition.
- Typography and text that contribute to the poster's design.
- A ball placed near the upper portion of the playable image area.
- A bottom destination at the bottom edge of the playable image frame.
- Where applicable, a target colour and a set of colours that can be used in the level's colour-mixing mechanic.

The player studies the composition and manipulates geometry to make a route from the ball's starting position to the bottom destination.

The broad loop is:

1. Present a procedurally generated poster puzzle.
2. Let the player inspect the layout and identify the obstructions.
3. Let the player manipulate geometry and, when the level introduces it, use colour mixing to make areas passable.
4. The player presses START.
5. The ball is released and falls under gravity.
6. The ball collides with solid geometry, rolls along surfaces where appropriate, and passes freely through passable regions.
7. The level is won when the ball reaches the bottom edge of the playable image frame and settles.
8. Hold the completed poster in its final static composition for approximately two seconds.
9. Begin a smooth, eased camera pan to the next poster.

The player is solving a spatial path-creation puzzle. Colour mixing is one of the tools for creating the route; matching a colour is not, by itself, the win condition.

---

## 2. Poster composition: the artwork is the game board

Treat each level as a complete graphic-design composition, not a generic game board with decorative artwork placed around it.

The poster should look like a deliberately art-directed printed poster. Its typography, text, geometry, ball, palette, negative space, framing, and visual hierarchy must work together.

### 2.1 Poster structure

Each poster should have a coherent structure that may include:

- A clearly defined outer poster boundary.
- A deliberate border or frame treatment.
- A clearly defined inner image frame / playable area.
- A background colour.
- Geometric objects that form both the artwork and the interactive puzzle.
- Typography, titles, labels, captions, numbers, dates, small-print details, or other appropriate poster text.
- The ball, integrated into the upper part of the composition.
- A clear bottom destination at the bottom edge of the image frame.

The bottom destination is the bottom edge of the playable image frame. In a poster with a bottom border, this will generally be the upper edge of that bottom border. The ball must reach this destination, not merely the bottom of the browser viewport or an unrelated decorative border.

Keep the poster's visual and playable boundaries explicit in the implementation. The camera, collision system, ball, and level-completion trigger must all agree on the same playable frame.

### 2.2 Typography and text are required design elements

Do not generate posters consisting only of coloured shapes.

Every poster must include intentional typography and text as part of its composition. Text should feel designed into the poster, not added as an afterthought or presented as generic interface labels.

Use a varied but coherent typographic system. Depending on the poster's art direction, this may include:

- A prominent headline or title.
- Secondary headings or supporting text.
- Small captions, annotations, metadata, dates, edition numbers, or other editorial details.
- Deliberate typographic hierarchy through scale, weight, spacing, alignment, and placement.
- A considered relationship between text and geometric forms.

The exact wording can be procedurally generated from a controlled content system. Keep text appropriate to the visual theme and style of the individual poster. Use plausible, concise editorial copy rather than random strings or meaningless filler. Avoid repetitive placeholder text across levels.

Text must be legible at the intended display size. Do not allow the ball or geometry to obscure essential text accidentally. Where overlap is intentionally used as a graphic-design technique, preserve legibility and ensure that the overlap is deliberate.

Use actual typographic layout rules: alignment, margins, line lengths, hierarchy, spacing, scale, and contrast. Do not simply scatter words around the page.

Typography must remain part of the poster artwork during gameplay and level transitions. It should not be confused with gameplay controls or debug labels.

### 2.3 The ball is part of the composition

The ball's initial placement must be considered during poster composition.

- Place it generally in the upper portion of the playable image area.
- Its position need not be centred or symmetrical.
- It may be integrated among geometric forms or placed in a deliberate area of negative space.
- Its scale, colour, and relationship to nearby shapes and typography must be compositionally intentional.
- It must be clearly identifiable as the ball and visually distinguishable from surrounding artwork.
- Do not generate the poster first and then arbitrarily overlay the ball.
- The poster composition generator must reserve and account for the ball's initial position from the beginning.
- The initial ball position must also be valid for the puzzle and permit at least one solution.

Aesthetic placement and gameplay validity are joint requirements. Do not sacrifice one without considering the other.

### 2.4 Composition quality

Use graphic-design principles rather than arbitrary random placement:

- Visual hierarchy and focal points.
- Balance, asymmetry, rhythm, repetition, and scale.
- Negative space and controlled density.
- Alignment, margins, grids, and proportion.
- Contrast and legibility.
- Relationships between typography and geometry.
- Cohesive colour distribution.
- Intentional use of the poster frame and image area.

Create a range of recognisably different poster compositions and art directions. Vary layout structures, typographic treatments, geometric vocabulary, scale relationships, and visual rhythms. Do not make every level a minor rearrangement of the same template.

Procedural variation must still look art-directed. Randomness is a source of variation, not a substitute for design judgment.

---

## 3. The ball: movement, physics, and destination

### 3.1 Initial state

At the beginning of a level, the ball is stationary at its designed starting position near the top of the playable image frame.

The player can inspect the poster and manipulate the geometry before releasing the ball.

### 3.2 Start action

When the player presses START:

- Release the ball.
- Apply gravity.
- Simulate the ball's movement and collisions.
- Do not automatically move or rearrange static geometry.
- Do not have the ball autonomously seek a route or steer itself toward the destination.

### 3.3 Ball movement

The ball should behave consistently and believably:

- Gravity causes it to fall.
- Solid geometry can stop or redirect it.
- It can land on surfaces, roll along them, and fall from edges.
- Use appropriate collision response, momentum, friction, and damping.
- Avoid jitter, tunnelling, visibly interpenetrating geometry, or unstable collision behaviour.
- The ball must remain within the intended playable frame unless a level explicitly defines otherwise.

The ball is the primary physics object. Do not give all poster geometry dynamic physics.

### 3.4 Geometry is static by default

Geometric objects do not move, rotate, fall, bounce, or otherwise change autonomously.

They only move or change when the player explicitly manipulates them through the game's controls. Geometry manipulation is a puzzle action, not a consequence of gravity.

Do not implement dynamic physics for geometric objects unless a particular level explicitly calls for it. The default model is static geometry plus a moving ball.

### 3.5 The bottom destination

The destination is the bottom edge of the poster's playable image frame. It is generally the upper edge of the decorative bottom border.

Define this destination explicitly in level data and use it consistently for:

- Level generation.
- Solvability validation.
- Ball simulation.
- Win detection.
- Completion animation.

The ball must physically reach the destination. Merely matching a colour, moving a shape, or satisfying an intermediate condition does not win the level.

---

## 4. Geometry manipulation and the early levels

The first levels teach the player the simplest form of the central mechanic: move obstructions out of the way so the ball can reach the bottom.

### 4.1 Early-level behaviour

In the first few levels:

- The ball starts near the top of the poster.
- Geometric objects obstruct its descent.
- The player moves selected objects to create a continuous route.
- Once the player is satisfied, they press START.
- The ball falls, may roll along the sides or surfaces of remaining geometry, and eventually reaches the bottom destination.

The first levels should be relatively simple and should teach the player to read the poster as a spatial puzzle.

If a level contains no obstructing geometry, pressing START should cause the ball to fall directly to the bottom and win. This is the baseline behaviour.

### 4.2 Geometry manipulation

Implement the geometry manipulation controls specified by the existing project design. Keep the interaction clear and responsive on desktop and mobile.

Manipulation should be intentional and predictable. Do not allow accidental selection of typography, the ball, borders, or decorative elements when the player intends to select a movable puzzle object.

Only objects designated as manipulable should respond to the manipulation controls. Keep the distinction between decorative poster elements and interactive puzzle geometry explicit in the level data.

Do not invent extra manipulation mechanics that change the core objective. If the existing control specification defines how objects are selected, moved, rotated, or otherwise manipulated, preserve it.

### 4.3 Teach through progression

The opening levels should communicate the rules through play rather than overwhelming the player with explanations.

Start with a small number of obvious obstructions and straightforward manipulations. Introduce complexity gradually.

---

## 5. Colour-based collision rules

Colour mixing is introduced after the player understands the basic path-creation mechanic.

The ball's collision behaviour depends on the displayed colour of each geometric region.

There are three collision classifications:

### 5.1 Solid geometry

Any geometric region whose displayed colour is neither the background colour nor the designated target colour is solid.

- The ball collides with it normally.
- It blocks the ball's movement.
- Its boundaries and occupied area must be included in collision detection.

### 5.2 Background-coloured geometry

A geometric region displaying the exact background colour is non-solid.

- The ball passes through it freely.
- It must not produce collision responses.
- Its boundaries must not obstruct the ball.

### 5.3 Target-coloured geometry

A geometric region displaying the exact designated target colour is also non-solid.

- The ball passes through it freely.
- It must not produce collision responses.
- Its boundaries must not obstruct the ball.
- Even a large object in the middle of the poster must be ignored by the ball if that object's displayed colour is the target colour.

In short:

**Background colour = passable. Target colour = passable. Every other geometry colour = solid.**

Implement this as a real collision classification, not a visual trick. If a region changes from a solid colour to the background or target colour, its collision state must update accordingly. If it changes back to another colour, it becomes solid again.

Use a consistent colour identity or canonical colour value for classification. Avoid unreliable comparisons caused by display rounding, colour interpolation, or inconsistent representations. Where the mixing system produces a target match within a defined tolerance, make that tolerance explicit and use the same rule in gameplay and validation.

---

## 6. Colour mixing as a way to carve the route

The player uses colour mixing to transform obstructing geometry into passable regions.

For example:

1. A geometric object is currently a solid obstacle.
2. The player uses the available colour-mixing mechanic to produce the designated target colour.
3. The relevant geometry displays the target colour.
4. That geometry becomes non-solid.
5. The ball can now pass through the region.

The player can therefore create a route using both:

- Existing background-coloured regions.
- Geometry transformed into the target colour.

The player does not necessarily need to recolour or move every object. The requirement is to create one continuous route that the ball can traverse.

Keep the following systems separate but coordinated:

- Colour index and colour data.
- Colour-mixing calculation.
- Palette selection.
- Geometry's displayed colour.
- Collision classification.
- Puzzle generation and solvability validation.

A colour change must update the visual appearance and the collision state consistently.

---

## 7. Colour library and colour data

Create a curated colour index of approximately **250 colours** from the outset. This is the intended full initial library, not a prototype target that requires a later expansion phase.

Do not add hundreds of arbitrary or redundant entries merely to reach the count. The library should provide useful palette variety and meaningful mixing relationships.

Each colour entry should include, as appropriate:

- Stable unique ID.
- Recognisable colloquial colour name.
- HEX value.
- RGB values.
- CMYK values.
- Documented conversion assumptions for CMYK.
- Perceptual colour-space values, such as CIELAB.
- Hue, saturation, and lightness or brightness.
- Useful descriptive classifications, such as warm/cool, muted/vivid, pastel/earthy/electric/neutral.
- Any metadata required by palette selection and mixing.

Keep the data consistent. Derive equivalent representations from a canonical source rather than independently inventing RGB, HEX, and CMYK values.

The index should cover a broad range of hue families, warm and cool colours, neutrals, muted colours, pastels, and vivid colours.

Not every indexed colour needs to be equally versatile. Prefer a useful core of colours with many palette and mixing relationships, supported by specialist colours that add distinctive character.

The mixing engine should calculate results dynamically according to the game's defined mixing model. Do not assume every possible mixing result must be a separate entry in the index.

---

## 8. Palette generation and distinctness

Each poster uses a limited active palette. The number of active geometry colours should vary with difficulty:

| Difficulty | Typical active geometry colours |
|---|---:|
| Beginner | 2 |
| Easy | 2–3 |
| Intermediate | 3 |
| Advanced | 3–4 |
| Expert | 4–5 |

Five is the maximum, not a target. These counts refer to active geometry colours, not the total size of the colour index. Account for the background and target colour separately where the implementation's palette model requires it.

Each selected palette must satisfy both:

1. It must be aesthetically coherent as a poster palette.
2. Its colours and available combinations must support the actual gameplay and mixing rules.

### 8.1 Perceptual distinctness requirement

At least **50% of the colours in every selected palette must be highly distinct from one another**, so that a palette of several barely distinguishable shades is not accepted.

Use a perceptual colour space such as CIELAB and a perceptual distance measure such as ΔE rather than relying only on raw RGB distance.

For the minimum count, round up:

| Palette size | Minimum highly distinct colours |
|---:|---:|
| 2 | 1 |
| 3 | 2 |
| 4 | 2 |
| 5 | 3 |

Do not interpret this as a requirement that every colour must clash with every other colour. A good palette can combine highly distinct colours with moderately related and closely related supporting colours.

The aim is visual variety within a coherent design.

### 8.2 Palette and mixing must be solved together

Do not select an attractive palette first and then discover that its colours cannot support a playable puzzle.

The generation process must consider:

- Which combinations can produce the designated target colour under the actual mixing model.
- Whether the ingredient colours form an attractive palette.
- Whether enough colours are perceptually distinct.
- Whether the resulting poster remains legible.
- Whether the puzzle can be solved using the actual controls.
- Whether the same ingredient colours can support useful combinations for other targets.

Do not sacrifice solvability to satisfy palette aesthetics, or visual quality to satisfy a simplistic numerical rule. Search for combinations that satisfy both. Reject a candidate if it cannot meet the essential requirements.

The background colour, target colour, geometry colours, and typography colours must be considered together when checking overall contrast and legibility.

---

## 9. Procedural level and poster generation

Every new game session must generate a fresh sequence of levels. Level 1 should not always produce the same poster or puzzle.

Generation must produce both a visually considered poster and a playable, solvable puzzle. These are not separate deliverables.

### 9.1 Session seed

Use a high-quality random session seed, preferably 128 bits.

- A new game session receives a new seed.
- The seed determines that session's procedural level sequence.
- Level generation within a session must be deterministic from the seed and level index, so the same level can be reconstructed.
- A browser refresh must preserve the current session, seed, progress, and generated levels.
- Starting a genuinely new game should generate a new seed.
- Different devices starting new games independently should normally generate independent sequences.
- Do not maintain a global database merely to prevent two players from coincidentally receiving the same seed. A 128-bit seed makes collisions negligible for this purpose.

Different seeds do not guarantee that every visible design will be unique. The generator must have enough variation in composition, geometry, palette, typography, text, and poster art direction to make repeated-looking designs uncommon.

### 9.2 Generate the puzzle and composition as a coordinated process

The generator must coordinate:

- Poster art direction and layout.
- Typography and text content.
- Ball position and appearance.
- Geometry types, positions, scales, and relationships.
- Background and border treatment.
- Colour palette.
- Target colour.
- Mixing possibilities.
- Collision classifications.
- Route and obstacle structure.
- Difficulty and required player actions.

Do not generate an attractive poster and bolt an unrelated puzzle onto it. Do not generate a puzzle and then decorate it without regard for the gameplay.

The ball's starting position and the route to the bottom must be part of the composition-generation and validation process.

### 9.3 Solvability before presentation

Every generated level must have at least one verified solution using the actual game controls and actual physics/collision rules.

A level should not be accepted merely because a simplified grid or abstract graph suggests a route exists. Validate against the real geometry and the same collision classifications used during play.

If a candidate fails validation, regenerate or revise it. Do not present an unsolvable level to the player.

---

## 10. Level progression and difficulty

The game should introduce its mechanics progressively.

### Opening levels

Focus on moving geometry out of the ball's way.

- Few objects.
- Clear obstructions.
- Simple routes.
- Minimal manipulation requirements.
- No unnecessary complexity.
- Teach the player that the goal is to get the ball to the bottom.

### Intermediate levels

Introduce colour mixing and the passability rules.

- Background-coloured regions are passable.
- Target-coloured regions are passable.
- Other colours remain solid.
- Combine moving objects with recolouring where appropriate.

### Advanced levels

Combine more sophisticated spatial and colour puzzles:

- More complex geometric arrangements.
- More involved routes.
- More demanding colour combinations.
- Greater need to plan which objects to move and which to recolour.
- More elaborate but still solvable compositions.

Difficulty should come from meaningful puzzle complexity, not from unclear rules, arbitrary timing, unreliable physics, or visual clutter.

---

## 11. Start, completion, and camera transition

### 11.1 Before START

The ball is stationary. The player can inspect the poster and manipulate the designated geometry.

### 11.2 On START

The ball is released and the physics simulation begins. Geometry remains static unless the player has explicitly manipulated it before starting or a level specifically defines an additional action.

### 11.3 On successful completion

A level is won only when the ball reaches the bottom destination and settles.

The completion sequence is:

1. The ball reaches the bottom edge of the playable image frame.
2. The ball settles into a stationary position.
3. The completed poster holds in its final static composition for approximately **2 seconds**.
4. The camera begins a smooth pan towards the next poster.
5. The next poster arrives naturally in the viewport.

Do not immediately pan as soon as the ball touches the bottom. Confirm that the ball has settled and that the completion state is genuine.

Use smooth easing with gradual acceleration and deceleration. Avoid abrupt camera movement, sudden jumps, or jarring changes in composition.

The completed poster should remain visually intact during the hold. Do not immediately remove, dim, or rearrange its artwork.

---

## 12. Controls and responsive experience

The game must work on desktop and mobile.

Preserve the control scheme already specified in the project. The implementation should provide clear, reliable interaction for:

- Desktop mouse and keyboard.
- Mobile touch interaction.
- Mobile dragging where required by the existing design.
- Responsive layouts across portrait and landscape orientations.

Controls must not obscure the poster or consume unnecessary screen space, especially on mobile. Keep the poster and the puzzle readable and usable at different viewport sizes.

Ensure that:

- The poster scales proportionally.
- The playable frame and collision coordinates remain aligned.
- Touch targets are usable.
- Scrolling and browser gestures do not accidentally interfere with gameplay.
- Resizing does not corrupt the ball's position, geometry, or physics.
- The camera and poster transition remain smooth at different aspect ratios.

Do not implement controls that are merely visual. Every displayed control must perform its stated action.

---

## 13. Music and sound

The soundtrack should be lively, melodic, and jazz-inspired, with a sense of rhythmic personality. It should respond to gameplay rather than behaving as an unrelated loop.

The musical direction may draw on the broad musical character of artists and bandleaders such as Louis Armstrong, Billie Holiday, Ella Fitzgerald, Gene Krupa, Buddy Rich, Louis Prima, Xavier Cugat, Chet Baker, Nat King Cole, Nina Simone, Glenn Miller, Count Basie, and the Mills Brothers. Use these as high-level stylistic references only. Do not copy existing recordings, melodies, or protected compositions.

Potential instrumentation includes:

- Drum kit.
- African and/or Indian percussion elements where musically appropriate.
- Trumpet.
- Oboe.
- Double bass.
- Baritone saxophone.
- Trombone.

Vocals are not required.

Music and sound should respond to meaningful game events, such as:

- Player manipulation.
- Ball release.
- Collisions and changes in movement.
- Successful passage through a newly passable region.
- Level completion.
- Transition to the next poster.

Transitions between musical states should be smooth and coherent. Avoid abrupt cuts, jarring volume changes, or a collection of disconnected sound effects. Keep sound design supportive of the poster's visual character and the pace of play.

If the project uses procedural or synthesized audio, keep the musical system modular so instruments, patterns, intensity, and event responses can be adjusted without rewriting gameplay code.

---

## 14. Archive, saving, and session persistence

Use browser local storage for the initial implementation.

- Save the active session seed.
- Save current progress and completed level state.
- Preserve the current session across ordinary page refreshes.
- Preserve generated poster/level data or enough deterministic seed data to reconstruct it exactly.
- Maintain an archive of completed posters for the current game session.
- Revisiting an archived poster should reproduce its completed composition.
- Starting a new game should create a new seed and a new procedural sequence.

Do not make the game depend on a remote database or deployment secret for its basic save/load behaviour.

**Vercel deployment, environment variables, tokens, and deployment configuration are explicitly deferred.** Do not ask for or invent deployment credentials. Build and verify the local application first.

---

## 15. Architecture and implementation quality

Keep the major systems modular and clearly separated, while allowing them to communicate through explicit data and interfaces.

At minimum, separate responsibilities for:

- Application state and progression.
- Poster composition and typography.
- Procedural level generation.
- Geometry representation and manipulation.
- Ball physics and collision detection.
- Colour index and palette generation.
- Colour mixing.
- Collision classification based on colour.
- Solvability validation.
- Input and responsive controls.
- Audio and event response.
- Persistence and poster archive.
- Camera movement and level transitions.

Avoid tightly coupling poster styling to physics or colour calculations. A change to one system should not require rewriting unrelated systems.

Use clear data structures for levels, poster elements, geometry, colours, collision classifications, ball state, and progression.

Do not create a giant monolithic file if the project structure supports a sensible modular architecture. At the same time, do not over-engineer the application with unnecessary abstractions.

---

## 16. Code quality, resource management, and preservation of working systems

### Preserve working systems

- Do not unnecessarily rewrite, replace, refactor, or restructure systems that are already working correctly.
- Before modifying an existing system, inspect its dependencies and understand how it interacts with the rest of the application.
- When debugging, identify the specific source of the problem and make the smallest appropriate targeted change.
- Avoid introducing regressions in previously completed functionality.
- Reuse existing components, utilities, and architecture wherever practical.
- Do not repeatedly try alternative implementations of something that already works.
- If an approach fails, investigate why before replacing it. Do not blindly cycle through implementations.

### Complete the game without cutting corners

- Implement the complete game described here.
- Do not omit, stub out, or replace complex features with placeholders to finish faster.
- Do not simulate functionality that should genuinely work.
- Do not reduce the procedural poster generator to random geometric shapes.
- Do not use arbitrary colour combinations or generic layouts as a substitute for art direction.
- Do not weaken physics, collision detection, or solvability validation to make implementation easier.
- Do not sacrifice typography, visual hierarchy, composition, animation quality, responsiveness, or gameplay depth.
- Maintain a consistent visual language across the entire application.

### Work efficiently

- Make sensible architectural decisions early.
- Keep track of completed features.
- Avoid redundant code generation and repeated rewrites.
- Prefer targeted fixes over broad rewrites.
- Do not spend time polishing isolated details while major required systems remain unimplemented.
- Efficiency means avoiding wasted work, not lowering the quality or ambition of the finished game.

---

## 17. Verification and acceptance criteria

Before declaring the implementation complete, verify the actual application and its important interactions.

At minimum, confirm:

### Core objective and ball

- The ball begins near the top of the playable image frame.
- The ball's initial position is integrated into the poster composition.
- Pressing START releases the ball.
- Gravity causes the ball to fall.
- Solid geometry blocks it.
- It can roll along geometry and fall from edges.
- It does not automatically navigate around obstacles.
- With no obstructions, it reaches the bottom directly.
- The win condition is reaching the bottom edge of the image frame.

### Geometry

- Geometry remains static by default.
- Only player-directed manipulation changes geometry.
- Decorative poster elements cannot accidentally behave as movable puzzle objects.
- Manipulable geometry responds correctly to the specified controls.

### Colour and collision

- Background-coloured geometry is passable.
- Target-coloured geometry is passable.
- All other geometry colours are solid.
- Recolouring an object updates its collision state.
- The actual mixing model is used consistently by gameplay and validation.

### Poster design

- Posters contain intentional typography and meaningful text.
- Text is legible and compositionally integrated.
- The ball is part of the composition, not an afterthought.
- Geometry, text, ball, palette, and framing form a cohesive design.
- Different levels have genuine compositional variety.
- Posters do not look like generic random-shape arrangements.

### Procedural generation

- New sessions use new seeds.
- Levels within a session are reproducible.
- Every generated level has a verified solution.
- The validator uses the real gameplay rules.
- The selected palette meets the distinctness and mixing requirements.

### Completion and persistence

- The ball settles before completion is triggered.
- The completed poster holds for approximately two seconds.
- The camera pan is smooth and eased.
- Refreshing preserves the current session.
- Completed posters remain available in the session archive.
- Starting a new game generates a new session.

### Responsive experience

- Desktop controls work.
- Mobile controls work.
- Portrait and landscape layouts work.
- Resizing preserves alignment between artwork, physics, and collision geometry.

### Final quality

Do not declare the game complete merely because the application launches or a basic gameplay loop works. The poster generator, typography, colour system, mixing, puzzle generation, validation, physics, controls, progression, audio, animations, persistence, archive, and responsive interface must all be implemented to a coherent standard.

If something cannot be verified, state that accurately rather than claiming it works.

---

## 18. Final instruction

Build a complete, playable, visually sophisticated procedural poster puzzle game.

The artwork must be genuinely designed. The text and typography must be integral to each poster. The ball's starting position must be part of the composition. The puzzle must be understandable and solvable. The physics and collision rules must match the specified mechanics.

Above all, preserve the central objective:

**The player creates a continuous route through the poster so that, when START is pressed, the ball can fall from its starting position near the top to the bottom edge of the playable image frame.**

The player creates that route by moving obstructions and, as the game progresses, by using colour mixing to turn geometry into passable regions. Background-coloured and target-coloured geometry are passable; all other geometry is solid.

Do not reinterpret this objective. Do not turn the game into a conventional colour-matching puzzle or a pinball game.

Deliver the complete game, not a simplified approximation of it.
