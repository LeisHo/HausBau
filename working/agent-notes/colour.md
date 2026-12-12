# colour agent notes

## Status: COMPLETE (2026-12-12 02:07)
- [x] src/colour/colourMath.js
- [x] scripts/colour-source.js + scripts/build-colours.js → src/data/colours.json (244 colours)
- [x] scripts/measure-recipes.js (recipe counts)
- [x] src/colour/colourIndex.js
- [x] src/colour/mixing.js
- [x] src/colour/palette.js
- [x] tests/colour.test.js (25 tests, pass)
- [x] docs/COLOUR_SYSTEM.md
- [x] PROJECT_LOG entries [02:04] x2

## Findings
- spectral.js v3.0.0 is UMD/CJS; `import spectral from 'spectral.js'` works in Node 26, vitest and Vite. `spectral.mix([Color, factor], ...)` is natively N-way. Ids are sorted before mixing so float order is fixed.
- Measured: 2-colour snap rate 61.5% (18,243/29,646); valid 2-ingredient recipes 8,141 (213 targets); 3-ingredient sample 31.7% valid. See docs/COLOUR_SYSTEM.md §5.
- generatePalette + recipeCandidates ≈ 62 ms per call in Node.

## Deviations / notes for the lead
- **eslint.config.js `ecmaVersion: 2023` cannot parse `import data from '../data/colours.json' with { type: 'json' }`** (ES2025 import attributes), so `npm run lint` will report a parsing error in src/colour/colourIndex.js until it is changed to `2025` or `'latest'`. Not edited (outside this agent's scope). Verified clean with `npx eslint --parser-options ecmaVersion:2025 src/colour tests/colour.test.js scripts/build-colours.js scripts/colour-source.js scripts/measure-recipes.js`.
- colours.json is an object `{ schema, generatedBy, cmykConversion, ..., count, colours: ColourRecord[] }`, not a bare array; use `allColours()`.
- ColourRecord adds `oklch` (contract lists it as optional) — present on every record.
- differenceRgb is implemented in colourMath.js and re-exported from mixing.js (contract location).
- mixIds returns `{ rgb, rawRgb, hex, snappedId, snapDeltaE }` (contract: rgb, hex, snappedId). When snapped, `rgb`/`hex` are the indexed colour's exact values; `rawRgb` is the unsnapped mix.
- resolveColour returns `{ rgb, rawRgb, hex, colourId, snapDeltaE }`. Difference is applied to the UNSNAPPED mix.
- BLANK = `paper-white` #F4F1E8 (exported as BLANK {id, rgb, hex} and BLANK_ID).
- findRecipes returns Recipe[] with `sameResultAs` duplicate flags; extra opts maxDifference (default 1 when allowDifference), minSize.
- generatePalette accepts requiredIds / targetId / ingredientIds / decoyIds; target counts toward activeCount unless `targetInActive: false`. Returns null if the required colours exceed activeCount or are indistinguishable. PaletteSpec adds `strategies`, `paperInk`, `target`.
- evaluatePalette also returns gameplayMinDeltaE, inkContrast, paperInkContrast, inkLargeTextOk, minBackgroundDeltaE, warmCool, valueRange, proportion, warnings.
- Extra exports: recipeCandidates, checkRecipe, chooseStrategy, strategyFit, largestDistinctSet, STRATEGIES/STRATEGY_IDS, threshold constants, colourCode(id, 'hex'|'rgb'|'cmyk') (exact §4.5 strings), deltaEIds, labOf, hasColour.
- Revision 03 (passability by displayed colour): region colours should be compared by `resolveColour(...).colourId`; null (unsnapped) never equals background/target id, so such regions are solid.
