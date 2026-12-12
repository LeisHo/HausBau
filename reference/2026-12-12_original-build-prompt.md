# Claude Code One-Shot Build Prompt

## Procedural Poster Puzzle Game

You are working in Claude Code. Build the complete, playable game
described below as a cohesive project, not merely a prototype, mock-up,
design document, or collection of disconnected demos.

The game is a procedural geometric colour-mixing puzzle presented as a
sequence of original graphic-design posters. Each level should feel like
a deliberately art-directed poster that also happens to be a playable
puzzle. The poster, typography, geometry, colours, gameplay objects, and
controls must form one integrated composition.

Work autonomously. Make sensible implementation decisions where details
are not fully specified, document those decisions, and prioritise a
complete, robust, playable result. Do not stop after scaffolding or ask
for approval at every stage. Do not assume a later testing or
development phase will fill in missing core functionality. Build the
complete initial implementation in this pass, including the colour index
and procedural systems. Do not hard-code a small handful of example
levels as a substitute for procedural generation.

Before implementation, inspect the project and its existing conventions.
Preserve useful existing work. Do not overwrite unrelated files or
global Claude configuration. If the project is empty, establish a clean,
maintainable structure.

------------------------------------------------------------------------

# 1. Product vision

Create a browser game using HTML, CSS, JavaScript and Three.js where
each level is a generated graphic poster.

The player manipulates geometric objects and a ball to solve
colour-mixing and navigation puzzles. The poster itself is the game
board. It should look like an intentional piece of graphic design, not a
conventional game screen with a poster image placed behind ordinary UI.

The visual identity should draw on established graphic-design traditions
and principles, including (but not limited to):

-   Bauhaus and Constructivist graphic design.
-   Swiss and International Typographic Style.
-   Saul Bass and mid-century film/poster design.
-   Modernist, experimental and editorial poster design.
-   Geometric abstraction, strong asymmetry, deliberate negative space,
    scale contrast, visual rhythm and typographic hierarchy.

These are sources of design principles, not a request to imitate one
artist or use one fixed style. Derive a broad visual vocabulary and
generate varied, coherent compositions. Avoid repetitive templates,
generic gradients, generic game UI, and arbitrary random placement.

The game should be visually rich through composition, shape, typography,
proportion, colour and spatial relationships. Do not rely on gradients,
shadows or shading as a substitute for good design. Use flat colour and
crisp graphic forms as the default; use texture or print-like effects
selectively when appropriate to a poster style.

The game must work on desktop and mobile, in both portrait and landscape
orientations, and respond gracefully to browser resizing.

------------------------------------------------------------------------

# 2. Build approach and architecture

Separate the major systems so they can communicate without becoming
tightly coupled:

1.  **Poster style system:** artistic identity, visual language,
    typography, colours, texture and graphic treatment.
2.  **Composition engine:** poster layout, hierarchy, grids, spatial
    relationships, negative space and placement of text and objects.
3.  **Colour index and palette engine:** colour data, palette selection,
    visual harmony, distinctness and palette distribution.
4.  **Colour mixing engine:** deterministic colour-combination rules and
    resulting colours.
5.  **Level generator:** puzzle objectives, target colours, ingredients,
    geometry, ball path and difficulty.
6.  **Solvability validator:** checks that generated puzzles can
    actually be completed under the real game rules.
7.  **Interaction and physics system:** selection, dragging, rotation,
    collision, ball movement and touch/mouse input.
8.  **Poster renderer:** draws the designed poster and its interactive
    objects.
9.  **Session and archive system:** seeds, persistence, progression and
    completed-poster archive.
10. **UI/control system:** icon-only controls integrated into each
    poster's composition.

Use clear modules, typed or well-documented data structures, and
maintainable code. Keep content/data separate from rendering and
interaction logic. Make the colour index, text libraries, composition
strategies and generation parameters data-driven so they can be extended
without rewriting core systems.

Create and maintain these project documentation files:

-   `STYLE_GUIDE.md`: artistic identity and visual language.
-   `COMPOSITION_GUIDE.md`: compositional principles and layout
    methodology.
-   `GENERATION_RULES.md`: executable generation constraints, validation
    rules and difficulty logic.
-   `COLOUR_SYSTEM.md`: colour index format, palette rules,
    colour-distance method and mixing model.
-   `GAMEPLAY_RULES.md`: controls, interactions, physics, undo/reset,
    completion and progression.
-   `ARCHITECTURE.md`: code structure and communication between systems.

Documentation must describe what is actually implemented, not
aspirational features that do not exist.

------------------------------------------------------------------------

# 3. Poster art direction and composition

## 3.1 Designed compositions, not random coordinates

Never generate posters by scattering elements at random positions. The
composition engine must make deliberate design decisions.

Use a workflow along these lines:

1.  Determine the level's gameplay requirements.
2.  Select an artistic direction or visual family.
3.  Select suitable compositional principles.
4.  Establish a geometric framework, such as a grid, central axis,
    diagonal, radial structure, asymmetrical grid, framed layout,
    overlapping regions, or a deliberate combination.
5.  Assign roles to typography, geometric artwork, gameplay objects,
    background and controls.
6.  Establish hierarchy, scale, alignment, proportion, rhythm, negative
    space and directional movement.
7.  Define text-protection and gameplay zones.
8.  Place gameplay objects in relation to the poster's graphic
    structure.
9.  Evaluate the composition for balance, legibility and visual
    coherence.
10. Validate puzzle mechanics and physical playability.
11. Refine or reject the candidate if either the design or puzzle is
    poor.

Generate multiple candidate compositions internally where practical,
using genuinely different design decisions. Score and select candidates
rather than accepting the first arrangement. The scoring system should
consider both graphic-design quality and gameplay quality. Do not let
numerical scoring create monotonous compositions: preserve controlled
variation and deliberate exceptions.

Use a varied library of compositional strategies. Strategies are tools,
not rigid templates. Allow combinations and novel arrangements. Vary
scale, anchor shapes, axes, asymmetry, density, alignment, framing,
negative space, typography placement and visual rhythm.

## 3.2 Gameplay geometry belongs to the composition

Gameplay objects must participate in the poster design. They can act as:

-   Anchor shapes.
-   Counterweights to typography.
-   Repeated motifs.
-   Directional elements.
-   Connectors between visual regions.
-   Focal points.
-   Structural or framing elements.

Do not paste a generic puzzle layout on top of a completed poster. The
composition and puzzle layout must be developed together, while
preserving playability.

## 3.3 Typography

Typography is a major compositional element, not merely a HUD label.

Text may appear centrally, vertically, asymmetrically, around shapes,
between geometric elements, or in other poster-appropriate positions. Do
not restrict text to headers, footers, borders or fixed text boxes.

The poster must retain clear hierarchy and legibility. If typography is
prominent, large, dense or central, avoid placing gameplay objects
behind it. Some overlap may be acceptable when intentional and legible,
but do not allow gameplay objects to obscure important text.

Create a composition map that identifies: - **Protected text zones:**
gameplay objects must not occupy these. - **Restricted zones:** limited
overlap is allowed. - **Open zones:** gameplay objects may occupy these.

Zone sizes and overlap tolerance must adapt to font size, weight,
density, contrast and object density. Do not use one universal overlap
percentage.

Use one font family throughout an individual poster wherever possible,
including its text, numbers and multilingual content. Different weights
and styles within that family are allowed. Verify glyph coverage for
every language and numeral system used. If a family lacks required
glyphs, use a deliberately coordinated companion family rather than
arbitrary fallback fonts. Account for region-specific CJK glyph forms.
Use fonts licensed for the intended embedding and redistribution.

## 3.4 Poster text hierarchy

Use these content tiers:

1.  **Primary text:** always present. It is either the colour name or
    the level number. Across generated posters, aim for roughly 50% of
    cases where the colour name is primary and 50% where the level
    number is primary. Both may appear at primary prominence when the
    composition supports it, for example in opposing corners or separate
    regions. They need not use the same colour.
2.  **Secondary text:** always present. It may be the level number,
    colour name, a supporting title or a short explanatory phrase,
    depending on what is primary.
3.  **Tertiary text:** interaction instructions or a short gameplay cue.
    Optional and progressive. It may function as a secondary or third
    tier but should remain more prominent than fine print.
4.  **Fine print:** optional. Use only when it contributes to the
    poster. Usually keep it short, around 15 words or fewer, but
    occasionally allow two to five lines or more when the poster style
    supports it.

Do not force every tier into every poster. Text should feel
art-directed, not mechanically populated.

## 3.5 Modular copy system

Create a separate modular poster-text and copy library. Do not rely on a
small collection of complete fixed sentences.

For each objective or mechanic, provide a useful range of modular copy
components. As a starting target, generate approximately: - 15 core
objective variations. - 10--15 secondary elaborations. - 10--15
interaction instruction variations. - 10--15 explanatory components.

Attach metadata such as mechanic, grammatical compatibility, intended
hierarchy, difficulty, device applicability, language and familiarity.
Assemble combinations dynamically, then validate grammar, meaning,
redundancy and length. Track recent combinations to reduce repetition.

Support objectives such as: - Reach the destination or bottom of the
poster. - Create a target colour. - Mix or combine colours. - Use
Difference blending. - Clear a path. - Align or arrange geometry. -
Separate objects. - Rotate or reposition objects.

Instructions may describe the action, the objective or the visual
result. They do not always need to state the target colour by name. For
example, a poster may tell the player to create a named colour, or may
point to a target swatch and say to make the colour shown.

## 3.6 Progressive instruction vocabulary

Introduce mechanics explicitly, then reduce instruction frequency as the
player becomes familiar with them.

-   Early onboarding: use clear action words such as DRAG, ROTATE, MIX
    and MOVE.
-   Developing levels: use fewer direct commands and introduce familiar
    synonyms.
-   Intermediate levels: explicit text mainly for new mechanics.
-   Advanced levels: rely mostly on visual cues, with occasional
    reminders.
-   Endless or later play: avoid constant explicit instructions.

Always introduce genuinely new mechanics clearly. Reintroduce
instructions when a familiar mechanic appears in a substantially more
complicated form.

Initially create vocabulary groups for: - DRAG / MOVE: target
approximately 30 useful alternatives. - MIX / COMBINE: target
approximately 30 useful alternatives. - Difference blending: target
approximately 10 alternatives.

Distinguish exact synonyms from evocative or contextual alternatives.
Record meaning, nuance, poster suitability and familiarity. Prefer
common, concise and visually attractive words; do not pad lists with
obscure or misleading terms. Difference is a compositing mode, not
physical mixing.

## 3.7 Numerals and languages

The level number may be displayed using: - Arabic numerals. - English
number words. - Roman numerals. - Binary. - Morse code. -
Character-based numeral systems where appropriate.

Use binary approximately 5% of the time and Morse approximately 5% of
the time. Morse should use the standard five-symbol digit codes:

-   0 `-----`
-   1 `.----`
-   2 `..---`
-   3 `...--`
-   4 `....-`
-   5 `.....`
-   6 `-....`
-   7 `--...`
-   8 `---..`
-   9 `----.`

Encode each digit separately. For example, 25 is `..--- .....`.

Other numeral formats may include English words and Roman numerals.
Choose formats with attention to legibility and available space.

Support French, Spanish, Japanese, Korean and Hindi for poster copy and
colour names. When a language is selected, translate both the
instruction text and colour name unless the colour is displayed as a
language-independent code such as RGB, HEX or CMYK. Map every translated
name to the same underlying colour ID and colour values; translations
must not create separate colours.

Adapt number representation to the script and available space. Avoid
long spelled-out numbers where they become visually cumbersome. Japanese
may use compact Kanji numerals; Hindi may use standard numerals for long
values. Binary, Morse, Roman numerals and colour codes are
language-independent.

Ensure correct Unicode rendering, accents, Japanese, Hangul and
Devanagari support.

------------------------------------------------------------------------

# 4. Colour index, palettes and mixing

## 4.1 Colour index

Build a complete initial colour index of approximately **250 curated
colours**. This is the target size, not a reason to add redundant
entries. A modest deviation is acceptable if needed to preserve quality,
but do not produce a tiny sample library.

Each indexed colour should have: - Stable unique ID. - Colloquial,
recognisable colour name. - HEX value. - RGB values. - CMYK values, with
the conversion assumptions/profile documented. - A visible swatch. - Hue
family. - Hue, saturation and lightness/value measurements. - Warm, cool
or neutral classification. - Character tags such as earthy, pastel,
electric, industrial, muted, vivid or dusty. - Visual-weight and
contrast-related metadata where useful. - Relevant palette and mixing
metadata.

RGB and HEX are the authoritative digital colour values. CMYK is
print-oriented and depends on the conversion profile; document the
chosen conversion assumptions and do not imply that one CMYK value is
universal across print conditions.

Use established colloquial names where appropriate. Not every possible
RGB value has a canonical everyday name. Where necessary, use clear
descriptive names rather than pretending that arbitrary names are
universally standard.

Generate and validate data programmatically where useful, then curate
the results. Do not manually invent inconsistent values. Avoid
near-duplicate entries unless they contribute a deliberate and useful
distinction.

## 4.2 Palette generation

Create a separate palette and harmony subsystem.

Use colour metadata and measurable relationships to generate palettes
using a broad range of strategies, including: - Complementary. -
Analogous. - Monochromatic. - Split-complementary. - Warm/cool
contrast. - Muted/vivid contrast. - Earthy palettes. - Pastel
palettes. - Industrial palettes. - Unexpected but coherent combinations.

These are starting strategies, not rigid templates. Mix strategies when
appropriate. The system must consider actual colour proportions and
distribution, not just whether a set of swatches looks harmonious in
isolation.

Evaluate: - Hue relationships. - Saturation and value distribution. -
Contrast and legibility. - Warm/cool balance. - Dominant, secondary and
accent roles. - Background and typography compatibility. - The poster's
composition and visual style. - Gameplay ingredient and target-colour
requirements.

The palette engine and composition engine must communicate. A palette
that looks attractive as a row of swatches may fail when used in actual
poster proportions. Evaluate the palette in context.

## 4.3 Palette distinctness constraint

Prevent palettes from containing only several colours that are barely
distinguishable from one another.

At least **50% of the active geometry colours in every palette must be
highly distinct from one another**, with the minimum count rounded up.
Examples:

    Active geometry colours   Minimum highly distinct colours
  ------------------------- ---------------------------------
                          2                                 1
                          3                                 2
                          4                                 2
                          5                                 3

Interpret this as a minimum number of colours that are clearly distinct
within the palette, not a requirement that every colour must be
maximally different from every other colour. A palette may still contain
related shades to create harmony.

Use a perceptual colour space and a documented colour-distance method,
such as CIELAB with ΔE, rather than raw RGB distance alone. Choose and
document sensible thresholds. Evaluate colours as they will actually
appear in the poster, including their sizes and surrounding colours
where feasible.

Do not let this requirement override puzzle solvability. Find palettes
that satisfy both. Reject a candidate that cannot satisfy the gameplay
and visual constraints together rather than silently breaking either
rule.

## 4.4 Number of colours in a level

A poster generally uses **2--5 active geometry colours**: - Beginner:
generally 2. - Easy: generally 2--3. - Intermediate: generally 3. -
Advanced: generally 3--4. - Expert: generally 4--5.

Five is an absolute maximum, not a target. Use the fewest colours needed
for an interesting, solvable puzzle. Do not add colours merely to make
the poster busier.

The palette is used throughout the poster, not only on gameplay shapes.
Background, typography, controls and decorative geometry may use palette
colours within the design constraints.

Distinguish the roles of: - Target colour. - Ingredient colours. -
Decorative colours. - Background colour. - Typography colour.

The target colour belongs to the palette. Some shapes may already be the
target colour if the puzzle logic supports it.

## 4.5 Colour name and code display

In approximately 80% of cases, display the colloquial colour name. In
approximately 20% of cases, display a colour code instead, randomly
selecting RGB, HEX or CMYK. The code must correspond exactly to the
indexed colour. Keep the visible colour swatch.

Example formats: - RGB: `250, 128, 114` - HEX: `#FA8072` - CMYK:
`0, 49, 54, 2`

When a code is displayed, it is language-independent. When a name is
displayed, translate it to the selected poster language.

## 4.6 Colour mixing model

Implement deterministic, documented mixing rules. Do not conflate
physical colour mixing with digital compositing modes.

The game may include: - A defined colour-mixing operation for combining
distinct ingredient colours. - Difference blending as a separate
compositing mode.

Document the mathematical model actually implemented, its input/output
behaviour, colour space, handling of repeated colours and any rounding
or tolerance rules. Do not claim that RGB interpolation is physical
paint mixing. If a physically inspired subtractive model is used,
document its assumptions and limitations.

Mixing rules: - Two or more shapes of the same colour do not create a
new colour merely by overlapping. - Mixing is based on distinct colours,
not the number of same-colour objects. - Repeated instances of the same
colour do not change the combination: A+A+B is equivalent to A+B. -
Ingredient order does not matter unless a specific mechanic explicitly
requires order. - A combination of distinct colours produces a
deterministic result. - Difference blending is not physical mixing and
must remain conceptually and technically separate.

For `n` available ingredient colours, the theoretical number of
non-empty distinct-colour combinations is `2^n - 1`. This describes
possible ingredient subsets, not a guarantee that every subset produces
a visually unique result. Different recipes may produce identical or
similar output colours.

The system must check for duplicate or near-duplicate results and handle
them deliberately. It must not assume every recipe yields a unique
colour.

------------------------------------------------------------------------

# 5. Level generation and puzzle solvability

Every generated level must be solvable under the actual game rules and
interaction model. A level may have multiple valid solutions; it does
not need exactly one.

Prefer constructive generation: 1. Choose a target colour. 2. Find valid
ingredient combinations that can produce it. 3. Choose a combination
that also supports an attractive palette. 4. Construct a plausible
solution sequence. 5. Place geometry and obstacles around that solution.
6. Establish a physically valid ball route. 7. Validate the level
forward using the same rules as the live game. 8. Reject or repair the
level if validation fails.

Provide enough ingredient objects to allow flexibility where
appropriate, but do not create clutter without purpose.

Evaluate three separate qualities: - **Mathematical solvability:** the
colour and rule combination can reach the target. - **Geometric
feasibility:** objects can be moved/rotated/overlapped as required, and
the ball has a valid route. - **Human interaction difficulty:** a person
can reasonably execute the solution using mouse or touch.

Use difficulty-dependent tolerance. Beginner levels should be forgiving.
Intermediate levels may be more constrained. Advanced and expert levels
may demand precision, but should not become fiddly or depend on
pixel-perfect manipulation.

Test small perturbations around intended solutions to detect fragile
puzzles. Use the actual physics, collision and control rules in
validation, not a simplified model that disagrees with gameplay.

## 5.1 Ball and route

The ball starts near the top edge of the poster. Its horizontal position
may vary according to the composition and puzzle.

The ball may be: - Inside the poster boundary. - Outside the boundary. -
Partially intersecting the boundary.

Its placement must be compositionally intentional and must permit a
valid route to the destination.

For an initial landscape poster approximately 12 inches wide, use a ball
diameter around 5--7% of poster width as a starting design target. Scale
responsively with poster dimensions. Adjust slightly when the
composition or playability warrants it. The visible ball size must
correspond to its collision size.

The ball must move under the game's actual physics and collision rules.
For a level whose objective is to reach the bottom, validate that: -
There is a continuous traversable route. - Clearance accounts for the
ball's radius. - Gravity and movement can carry the ball along the
route. - The ball cannot become trapped in an unintended way. - It
reaches the intended destination.

Do not use decorative geometry that accidentally blocks the solution
unless it is an intentional obstacle accounted for by the solver.

The exact visual styling of the ball may be chosen to fit the poster,
but preserve a predictable, consistent collision shape and communicate
its playable nature clearly.

------------------------------------------------------------------------

# 6. Interaction and controls

Support desktop and mobile.

Desktop: - Mouse click/tap equivalent to select. - Click and drag to
move objects. - Appropriate mouse/keyboard controls where implemented. -
Mouse wheel or other conventional input may be used for zoom only if it
does not interfere with gameplay.

Mobile: - Tap to select. - Touch-drag to move. - Support multi-touch
rotation if the mechanic is available. - Do not require awkward gestures
that obscure the play area.

## 6.1 Object selection and overlapping objects

When the player taps/clicks an object: - Select that object. - Show a
temporary selection outline. - The outline disappears as soon as
dragging begins. - The outline also disappears when the player
taps/clicks somewhere that is not a shape. - Do not leave the outline
visible after the object is released. The player must tap/click again to
select it.

When several objects overlap at the exact tapped point, repeated taps at
that same point cycle through the objects underneath, allowing the
player to select each one. Cycle only through objects under that precise
point, not every nearby object.

The outline is visual feedback only. It must not change object
properties, collision, overlap, colour mixing or gameplay state. Its
style, colour and thickness should adapt to the poster design and remain
visible against the local background.

Do not automatically mix colours merely because an object is selected.
Selection and mixing are separate actions. Mixing should occur only
according to the defined overlap/mixing mechanic.

## 6.2 Controls and UI

The following controls must be available on every level: - Start. -
Reset current level. - Undo.

There is no Redo button.

All controls are icon-only. Do not add text labels to the buttons.
Integrate controls into each poster's composition rather than placing
them in a fixed conventional row or generic top-right overlay. Their
location may vary by poster, for example in a header, footer, border, or
near a colour key, but they must remain discoverable, accessible and
usable.

Use appropriate accessible names/ARIA labels for assistive technology
even though visible labels are icons only.

### Start

The player presses Start to begin the ball movement/level action.
Implement a clear, consistent state transition. Prevent accidental
repeated starts and handle reset/undo states coherently.

### Reset

Reset immediately restores the current level to its original generated
state. It is distinct from Reset Progress. It must restore all relevant
object positions, rotations, colours, blend modes and properties.

### Undo

Undo reverses one meaningful player action at a time. It is unlimited
within the current level and continues until the original untouched
state is restored. Record enough state to restore exact positions,
rotations, colours, blend modes and other affected properties. Do not
add Redo.

------------------------------------------------------------------------

# 7. Completion and progression

When the player successfully completes a level: 1. Confirm that the
completion condition has genuinely been met. 2. Let the ball reach the
bottom edge of the poster boundary and settle stationary, where that is
the objective. 3. Hold the completed poster in a static pose for
approximately 2 seconds. 4. Then smoothly pan the camera to the next
poster, using gradual acceleration and deceleration (ease-in/ease-out).
5. Avoid abrupt transitions or jarring jumps.

Do not trigger progression merely because the ball touches the bottom
edge if the other objective conditions have not been satisfied.

## 7.1 Difficulty progression

The first few onboarding levels introduce basic controls and mechanics.
These onboarding levels are excluded from the five-level milestone
cadence.

After onboarding, major difficulty increases or major mechanic changes
occur at five-level milestones, such as levels 5, 10, 15 and so on.
Intermediate variations and semi-new mechanics may appear between
milestones.

Difficulty should be multidimensional. Consider: - Number of objects. -
Number of active colours. - Complexity of mixing sequences. - Geometric
restrictions. - Ball-route complexity. - Additional mechanics. -
Precision requirements. - Amount of explicit instruction.

Do not measure difficulty only by object count. Introduce mechanics
progressively and explain genuinely new mechanics clearly.

------------------------------------------------------------------------

# 8. Session generation, seeds and persistence

## 8.1 Fresh sessions

Each new game session should generate a fresh sequence. Level 1 should
not always look the same.

Vary: - Target and ingredient colours. - Geometry and object types. -
Object arrangement. - Poster style. - Typography. - Composition. -
Palette and colour distribution.

Use a random 128-bit session seed, or another well-justified
high-entropy seed. A seed alone does not guarantee visual diversity; the
generation systems must have enough meaningful variation.

A browser refresh must restore the current session and progress rather
than silently generating a new sequence. Starting a genuinely new game
or explicitly resetting all progress should create a new seed.

Different devices starting fresh should generate independent sessions
unless cross-device synchronisation is later implemented.

## 8.2 Local persistence for this build

Implement save/load locally for the initial version. Do not make
deployment credentials or Vercel tokens a prerequisite for local play.

Use an appropriate browser persistence mechanism, preferably IndexedDB
for structured game/session data, with localStorage only for small
preferences or lightweight metadata if useful.

Persist enough information to restore the exact current session: -
Session seed. - Current level and progression. - Generated poster data
or all generation parameters needed to reconstruct it exactly. -
Completed posters. - Current active poster and relevant game state. -
Any required object positions, rotations, colours, properties and
state. - Archive ordering and camera/navigation state where appropriate.

Do not rely only on a screenshot if the poster must be reopened,
replayed or animated. Store the actual structured poster composition and
gameplay data.

A refresh or return visit in the same browser should restore the saved
session. Handle missing, corrupt or outdated saved data gracefully.
Provide a versioned save-data schema and safe migration/default
behaviour.

Cross-device synchronisation, accounts, server-side storage and Vercel
deployment configuration are out of scope for this initial local
implementation. Do not invent or request deployment tokens. Deployment
can be configured separately later.

## 8.3 Reset Progress

Provide a Reset Progress icon in the archive/grid view.

Use a two-step confirmation without a modal: - First click arms the
reset and changes the icon's appearance, such as its colour or fill. -
Second click on the same icon confirms the reset. - Clicking elsewhere
cancels the armed state.

On confirmation, clear only this game's own saved data and restart the
onboarding sequence with a fresh session seed. Do not clear the
browser's general cache, unrelated local storage or other websites'
data.

------------------------------------------------------------------------

# 9. Poster archive and grid navigation

Completed posters remain available in a growing poster archive. Do not
replace the previous poster each time a new level begins.

Arrange posters left-to-right, then top-to-bottom. Do not snake back and
forth between rows.

After completing a poster: - Pan right to the next poster. - At the end
of a row, pan down to the next row and continue left-to-right. - Use
smooth camera movement.

An icon button opens the poster grid/archive view. In grid view: - Zoom
out to show the poster collection. - Display the posters themselves,
without textual level labels, status text or other conventional overlay
UI. - The level number is already part of each poster's artwork. -
Posters must be spaced apart, not touching edge-to-edge, so each remains
individually discernible. - The grid expands as more posters are
completed.

The user can select a completed poster to smoothly pan/zoom to it. From
there, they can replay it or watch its completion animation again.
Selecting the current/latest poster returns to the active level.

Preserve the camera position when returning to the archive where
appropriate.

Adapt the number of columns to viewport size and poster legibility: -
Mobile: approximately 4--5 columns maximum where legibility allows. -
Tablet: approximately 5--6 columns. - Desktop: up to approximately 8
columns.

These are approximate upper bounds, not rigid breakpoints. Preserve
poster aspect ratio, consistent scale within the viewport and clear
spacing. If there are more posters than fit, allow vertical
panning/scrolling. Support click-drag panning on desktop and touch-drag
panning on mobile. Selecting a poster should smoothly frame it.

Keep the grid visually clean. The archive should feel like a wall or
collection of designed posters, not a conventional level-select menu.

------------------------------------------------------------------------

# 10. Responsive design, accessibility and performance

The game must: - Work on modern desktop and mobile browsers. - Support
portrait and landscape. - Respond to viewport resizing and device pixel
ratio changes. - Preserve poster proportions. - Keep controls usable
without obscuring important gameplay. - Support mouse and touch without
input conflicts. - Avoid accidental browser scrolling/zooming during
intended game gestures while preserving normal accessibility where
possible. - Provide accessible names for icon-only controls. - Maintain
adequate contrast for essential controls and text. - Avoid unnecessarily
heavy assets and excessive rendering work. - Clean up event listeners,
animation loops and GPU resources appropriately. - Handle tab visibility
changes and pause/resume safely. - Avoid data loss if the page is
refreshed or suspended.

Use Three.js appropriately. Do not add unnecessary complexity or
external services when local implementation is sufficient.

------------------------------------------------------------------------

# 11. Quality assurance and self-validation

This is a one-shot build request, so perform as much automated and
internal validation as possible before declaring the implementation
complete. Do not rely on the user to discover basic omissions.

At minimum, verify:

## Colour and palette

-   All indexed colour records have valid unique IDs and valid HEX/RGB
    values.
-   RGB and HEX agree.
-   CMYK conversion assumptions are documented.
-   Names and translations map to the same colour IDs.
-   Palette distinctness is evaluated perceptually, not by raw RGB
    alone.
-   The 50% distinctness rule is enforced.
-   Palettes remain visually coherent in actual poster proportions.
-   Ingredient combinations and target colours follow the implemented
    mixing model.
-   Same-colour duplicates do not create unintended extra mixing states.
-   Difference blending remains separate from physical/inspired mixing.

## Puzzle generation

-   Generated levels have at least one verified solution.
-   The validator uses the actual game rules.
-   Ball routes account for collision radius and physical feasibility.
-   Difficulty increases progressively.
-   The game does not generate impossible or trivially broken states.

## Interaction

-   Selection outlines behave as specified.
-   Overlapping objects can be cycled through at the exact tap point.
-   Selection does not itself trigger mixing.
-   Dragging, rotation, Start, Reset and Undo behave correctly.
-   Undo restores exact prior state.
-   Reset restores the original generated state.

## Persistence and archive

-   Refresh restores the same session and progress.
-   Completed posters remain in the archive.
-   Archived posters can be reopened and replayed.
-   Reset Progress requires the two-step action.
-   Reset Progress clears only game-owned data and creates a fresh
    session.
-   Save data is versioned and robust to corruption or missing data.

## Responsive behaviour

-   Portrait and landscape layouts work.
-   Desktop and touch controls work.
-   Resizing does not distort posters or lose state.
-   The archive remains navigable as it grows.

Run available linting, type checks, tests and production builds. Fix
errors rather than merely listing them. If browser automation or visual
inspection tools are available in the environment, use them to inspect
representative gameplay, posters, responsive layouts and archive
behaviour. Do not claim a test passed unless it was actually run.

If a feature cannot be fully implemented due to an actual technical
limitation, explain precisely what is incomplete and why. Do not
silently substitute a mock-up.

------------------------------------------------------------------------

# 12. Deliverables and completion report

Deliver a working, runnable project with: - Complete game
implementation. - Procedural poster and level generation. -
Approximately 250 curated colour records. - Palette generation and
distinctness enforcement. - Documented deterministic mixing and
compositing rules. - Solvability validation. - Responsive desktop/mobile
controls. - Undo and Reset. - Local persistence and session
restoration. - Poster archive/grid navigation. - The documentation files
listed above. - Any required local assets and configuration.

Include a concise `README.md` explaining: - How to install
dependencies. - How to run the game locally. - How to build it. - The
main architecture and data locations. - How local persistence works. -
Which features are implemented. - Any genuine limitations or
assumptions.

Do not require Vercel deployment tokens or other deployment credentials
for local development. Do not deploy unless explicitly asked.

At the end, provide a factual completion report: 1. What was built. 2.
How to run it. 3. Which validation commands/tests were actually run and
their results. 4. Any incomplete items or known limitations. 5. Where
the main configuration, colour data, text libraries and generation rules
live.

Prioritise a complete and coherent playable experience over adding
unnecessary technologies. The result should feel like a collection of
intelligently generated graphic-design posters that happen to be
playable puzzles, not a generic puzzle game wearing a poster skin.
