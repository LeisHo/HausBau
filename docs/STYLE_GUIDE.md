# Style Guide

How HAUBAU's poster styles are defined and chosen. Describes what is implemented in `src/data/styles.json` and `src/style/styles.js` as of 2026-12-12.

## Style families

A family is a set of design rules, not a fixed template. Each family lists which composition strategies, fonts, palette strategies, decor generators and border treatments it may use, plus weights for type case, texture, text rotation, icon style and ball style. Within those rules, every poster is built fresh.

| id | Label | Structural strategies | Fonts | Palette strategies | Borders (weights) |
|---|---|---|---|---|---|
| bauhaus | Bauhaus | asym-grid, circle-bar, split-field, overlap-regions, radial | jost, archivo | bauhaus, complementary, warm-cool, industrial | base-band 1.3, keyline 1.2, side-column 1 |
| constructivist | Constructivist | diagonal, wedge, split-field, radial | oswald, bebas-neue, archivo | warm-cool, complementary, industrial, monochromatic, triadic | side-column 1.3, base-band 1.1, masthead 1, hairline 0.4 |
| swiss | Swiss / International | asym-grid, bands, central-axis, split-field | archivo, space-grotesk, noto-sans | monochromatic, complementary, analogous, muted-vivid | hairline 1.4, offset 1.2, keyline 1, masthead 0.9 |
| bass | Cut-paper (mid-century film poster) | circle-bar, central-axis, overlap-regions, diagonal, wedge | bebas-neue, oswald, jost | complementary, warm-cool, earthy, monochromatic | keyline 1.3, base-band 1.2, offset 0.8 |
| editorial | Editorial / experimental | bands, split-field, asym-grid, central-axis | dm-serif-display, space-grotesk, ibm-plex-mono | muted-vivid, monochromatic, analogous, unexpected | masthead 1.3, offset 1.2, hairline 1, side-column 1 |
| abstraction | Geometric abstraction | overlap-regions, radial, central-axis, circle-bar, diagonal | jost, space-grotesk, archivo | analogous, split-complementary, unexpected, pastel | hairline 1.2, keyline 1, base-band 0.8 |
| op-rhythm | Op / rhythm | bands, radial, split-field, central-axis | space-grotesk, archivo, ibm-plex-mono | monochromatic, complementary, muted-vivid | keyline 1.2, hairline 1, side-column 0.8 |
| riso | Risograph / print | overlap-regions, split-field, asym-grid, bands | archivo, oswald, dm-serif-display | pastel, unexpected, warm-cool, split-complementary | keyline 1.3, base-band 1, offset 1 |

Family names describe a movement or technique. No family imitates a named designer's actual works.

Modifiers (0–2 per poster, drawn from the family's list): `big-numeral`, `vertical-column`, `corner-anchor`, `rhythm`.

Decor generators: disc, half-disc, quarter-disc, bar-stack, rule-lines, triangle, wedge, ray-fan, concentric, grid-dots, stripe-run, cut-shape, silhouette-band. Each family lists the ones it uses; the number placed is `round(decorDensity × 3)`.

Palette strategy ids must match `STRATEGY_IDS` in `src/colour/palette.js`.

## Choosing a style

`chooseStyle(rng, {recent, allow, fontsAvailable})`:
- picks a family by weight;
- multiplies the weight by a recency penalty: 0.08 for the last family used, 0.35 for the one before, 0.7 for the two before that;
- returns a `StyleSpec` with every per-poster choice already resolved: font, texture, icon style, ball style, type case, type scale, primary weight, letter spacing, text rotation, margin, negative-space band, outline, and the candidate lists (structural, modifiers, palette strategies, decor, border weights).

`fontsAvailable` restricts font choice to fonts that are actually loaded.

In a 100-poster sample (2 seeds × 2 orientations × 25 levels, with recency history), every family appeared: constructivist 20, bass 17, bauhaus 14, swiss 14, riso 13, op-rhythm 8, abstraction 8, editorial 6.

## Rendering notes

`scripts/render-svg.js` renders textures as follows:
- `grain`: an SVG turbulence filter.
- `halftone`: a dot pattern over figure shapes.
- `misregister`: an offset ghost copy of each in-frame shape.

The live renderer is owned by another agent and may render these differently.
