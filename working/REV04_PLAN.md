# Revision 04 — reconciliation plan (binding)

Source of truth: `reference/2026-12-12_prompt-v2-rev04.md` (prompt v2). It supersedes the original prompt,
the additional-instructions doc where they conflict, and the Rev03 master prompt. Read the sections named
for your area; do not re-read the whole thing unless needed.

## What changed vs. what is built

| Area | Built | Rev04 change | Owner |
|---|---|---|---|
| Objective | — | Ball released near top must reach the BOTTOM EDGE of the image frame and settle (§1). Level 0 self-wins; levels ≥1 never win untouched. | gen |
| Progression | `src/data/generation.json` mechanic schedule (pre-Rev03) | Replace with `src/data/progression.json` = the §5 table, levels 0–40, cap at 40 (§5). | gen |
| Collision | physics region kind exists | By displayed colour: background + target (or target palette) passable, everything else solid; levels 0–4 everything solid (mix cosmetic) (§1.5). | gen (judge) |
| Mixing | `resolveColour({mix, difference})` | **Difference is out of scope.** Mix of the distinct colour SET only. Keep the function signature, pass `difference: []` always; remove difference from data/copy/docs (§4.6). | gen (judge), copy |
| Palettes | target colour only | Target palette from level 20, plain-language palette names, translated (§5.5). | gen (logic), copy (names data) |
| Objects | `kind: gel/solid`, `movable` | `role: movable / fixed / decorative`. Fixed solid geometry from level 21 only. | gen, runtime |
| Controls | runtime controls row incl. reset | Start **toggle** (release / reset ball / release), Undo from level 3, Archive from level 1, NO Reset/Redo button, mute toggle; level 0 = Start only (§2). `RESET_RESTORES_SHAPES=false`. | runtime |
| Interaction | drag/rotate | Same-colour shapes cannot overlap (block at contact, slide); different colours overlap freely; clamp to image frame per axis; cannot drop over/enclosing ball start; shapes lock on release before level 26, stay movable from 26 (§1.6). | runtime |
| Physics | static solids | Kinematic shapes during live play (levels 26–29): moved shapes push the ball out of penetration, capped speed, no tunnelling/squeeze-out (§5.6). | runtime (physics/world.js) |
| Text tiers | colour/level primary, editorial | Primary/secondary rules by level (§3.5); fine print = bottom block, ≤6 lines (≤4 through level 8), short/long bands, mandatory copy first, only relevant mechanics (§3.6). Target colour/palette must appear in the poster (swatch etc.) (§4.4). | gen (composition), copy (content) |
| Copy library | 13 copy mechanics, editorial sets | Re-cut into the §7 sets with sizes, short+long bands, 6 languages; level-0 title synonyms (15); button cue sets retired after level 5. Editorial furniture may stay as optional decoration but never displaces mandatory fine print. | copy |
| Audio | jazz director with horn/woodwind voices | Quiet, Ape Out-style reactive percussion-led background; NO woodwinds/brass/claps/snaps; organic synthesis (filtered noise brushes, humanisation, soft envelopes, room reverb, low-pass); sparse, no foreground melody (§11). | audio |
| Docs | several | Add GAMEPLAY_RULES.md, ARCHITECTURE.md, AUDIO_GUIDE.md; update all to Rev04 (§8). | lead, at the end |

## LevelData v2 (delta over CONTRACTS.md §LevelData) — gen owns, runtime consumes

```
schema: 2
level: number                     // 0-based now (level 0 = title poster)
spec: { ...progression row }      // the §5 row used to generate it
frame: { x, y, w, h }             // playable image frame (inside border, or whole poster)
destination: { y }                // = frame.y + frame.h (bottom edge)
background: colourId              // passable
target: { colourIds: string[], kind: 'colour'|'palette'|'none', paletteName?: {lang:string}, display, recipes: string[][] }
                                  // kind 'none' on levels 0–4 (no target yet)
collisionMode: 'allSolid' | 'byColour'   // allSolid for levels 0–4
objects: GameObject[] with role: 'movable'|'fixed'|'decorative', kind 'shape', colourId, shape, x, y, rot
controls: { start: true, undo: bool, archive: bool, mute: true, slot..., liveMovement: bool }
solution: { steps: Step[] }       // Step = {t?:seconds-after-release (live only), objectId, x, y, rot}
validation: { ...checks run and results }
fine: { lines: TextLine[], mandatorySetIds: string[] }
```
Runtime must keep working with the DEV fixture until gen publishes `tests/fixtures/sample-level-v2.json`.

## File ownership (no overlapping writes)
- **gen** (Opus): `src/level/**`, `src/rules/**`, `src/composition/**`, `src/style/**`, `src/data/progression.json`, `src/data/generation.json`, `src/data/styles.json`, `tests/generator*.test.js`, `tests/rules*.test.js`, `tests/fixtures/sample-level-v2.json`, `scripts/render-svg.js`, `docs/GENERATION_RULES.md`, `docs/COMPOSITION_GUIDE.md`, `docs/STYLE_GUIDE.md`.
- **copy** (Sonnet): `src/text/**`, `src/data/copy/**`, `src/data/vocabulary.json`, `src/data/palette-names.json`, `tests/text*.test.js`, `tests/posterText.test.js`, `tests/fonts.test.js`.
- **audio** (Sonnet): `src/audio/**`, `src/data/music.json`, `audio-lab.html`, `tests/audio*.test.js`, `docs/AUDIO_GUIDE.md`.
- **runtime** (Sonnet): `src/game/**`, `src/render/**`, `src/ui/**`, `src/physics/**`, `src/main.js`, `src/style.css`, `index.html`, `src/devpanel/haubauPanel.js`, `tests/runtime*.test.js`, `tests/physics*.test.js`, `docs/GAMEPLAY_RULES.md`.
- `src/colour/**`: read-only for everyone except a one-line change is allowed by gen if strictly needed (log it).
- Everyone appends to `docs/PROJECT_LOG.md` (append only) and keeps `working/agent-notes/<owner>.md`. Nobody runs git; the lead commits.

## Budget
Usage is limited. Be efficient: targeted reads (grep, line ranges), no redundant re-reads, no speculative
audits, tight tests. Write incrementally so an interruption loses little.
