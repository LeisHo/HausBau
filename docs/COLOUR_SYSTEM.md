# Colour System

What is actually implemented in `src/colour/`, `src/data/colours.json` and the colour scripts.
All modules are pure ES modules (no DOM) and run in Node, Vitest and the browser.

**Rev04 scope note.** Difference blending (§3.2, §3.3 and the `difference` options of `findRecipes`, `checkRecipe` and `recipeCandidates`) is implemented in code and tested but is out of scope for Rev04: no level uses it, the progression table never requests it, and ball colour is not mixed during play. The runtime only uses `mixIds`/`resolveColour` without difference ids to name overlap-region colours and to precompute recipes (`src/data/recipes.json`). Where this document says "gel", read "ingredient colour"; there are no gel objects in the game.

| File | Role |
|---|---|
| `scripts/colour-source.js` | Hand-curated source rows: id, hex, six names, curated tags |
| `scripts/build-colours.js` | Derives every other field, rejects near-duplicates/name collisions, writes `src/data/colours.json` |
| `scripts/measure-recipes.js` | Measures recipe counts (numbers below) |
| `src/colour/colourMath.js` | Colour-space maths, ΔE2000, WCAG, OKLab |
| `src/colour/colourIndex.js` | Lookup: `getColour`, `allColours`, `nearestColour`, `colourName`, `colourCode`, `deltaEIds`, `labOf` |
| `src/colour/mixing.js` | The mixing model: `mixIds`, `differenceRgb`, `resolveColour`, `findRecipes`, `mixingTable`, `BLANK` |
| `src/colour/palette.js` | Palette strategies, `generatePalette`, `evaluatePalette`, `scorePalette`, `recipeCandidates`, `checkRecipe` |
| `tests/colour.test.js` | 25 tests covering all of the above |

## 1. The colour index

244 colours (the brief's target is ~250; see §6 for how the count was reached). Each record:

```
{ id, name: {en, fr, es, ja, ko, hi}, hex, rgb, cmyk, hsl, hsv, lab, oklch,
  hueFamily, temperature, tags, weight, luminance }
```

**Authoritative values:** `hex` (and the identical `rgb`). Everything else is computed from it by
`scripts/build-colours.js`; the test suite recomputes every derived field and fails if the JSON disagrees.

| Field | Derivation |
|---|---|
| `rgb` | `hex` parsed, 0–255 |
| `cmyk` | Naive formula (§1.1), 0–100 ints |
| `hsl`, `hsv` | Standard formulas, hue 0–360, others 0–100, 1 dp |
| `lab` | CIELAB, sRGB (IEC 61966-2-1) → XYZ → Lab, D65 white (0.95047, 1, 1.08883), 2 dp |
| `oklch` | OKLab (Ottosson 2020) → LCh: L 0–1 (3 dp), C (3 dp), h degrees (1 dp) |
| `hueFamily` | From OKLCH: C < 0.03 (or L > 0.93 and C < 0.045) → neutral; h 25–100° and (L < 0.6, or C < 0.09 and L < 0.84) → brown; otherwise by hue band: red 345–40°, orange 40–75°, yellow 75–125° (green if h ≥ 95° and L < 0.66, i.e. olives), green 125–178°, cyan 178–218°, blue 218–278°, violet 278–312°, magenta 312–345°; red and magenta with L ≥ 0.74 → pink |
| `temperature` | neutral family → neutral; OKLCH h ≥ 312° or < 118° → warm; 150–312° → cool; 118–150° split at 134° |
| `weight` | Visual weight 0–1: `(1 − L)·0.8 + (C / 0.32)·0.45`, clamped. Darker and more chromatic = heavier (black 0.80, white 0) |
| `luminance` | WCAG 2.x relative luminance |
| `tags` | Auto tags (below) plus curated tags from the source row |

Auto tags (OKLCH): `neutral`; `light` L ≥ 0.86; `dark` L ≤ 0.36; `vivid` C ≥ 0.17; `electric` C ≥ 0.24 and L ≥ 0.55;
`pastel` L ≥ 0.82 and 0.03 ≤ C ≤ 0.13; `muted` 0.03 ≤ C < 0.09 (not pastel); `dusty` 0.03 ≤ C < 0.1 and 0.45 ≤ L ≤ 0.8
(not pastel); `earthy` brown family or warm low-chroma darks; `paper` L ≥ 0.9 and C ≤ 0.05; `ink` L ≤ 0.32 and C ≤ 0.09.
Curated tags include `primary`, `bauhaus`, `pigment`, `print-process`, `traditional`, `industrial`, `metallic`,
`deep`, `mix-result` (added because measured mixes land there, §6).

Current counts. Families: green 46, brown 34, yellow 31, neutral 28, red 26, blue 26, orange 13, cyan 12,
magenta 10, violet 10, pink 8. Tags: earthy 52, muted 52, vivid 48, dusty 48, light 39, neutral 30, pastel 29,
mix-result 27, deep 25, dark 17, industrial 17, paper 16, pigment 15, electric 15, traditional 10, ink 9.

### 1.1 CMYK is not a print profile

`cmyk` uses the naive device-independent conversion:
`K = 1 − max(R,G,B)`, `C = (1 − R − K)/(1 − K)` (same for M, Y), with RGB in 0–1, rounded to whole percent.
It is what most "RGB to CMYK" converters print and it reproduces the brief's example (salmon `#FA8072` →
`0, 49, 54, 2`). It is **not** what a press would use: real print separations depend on an ICC profile
(e.g. FOGRA39 for coated European offset, GRACoL/SWOP in North America), which applies gamut mapping,
total ink limits and black generation (GCR/UCR). The same RGB colour can have several valid CMYK builds.
The game only displays CMYK as a code next to the swatch; RGB/HEX remain authoritative.

### 1.2 Names and translations

Names are established colloquial names where they exist (vermilion, ultramarine, Prussian blue, salmon,
ochre, chartreuse, Klein blue, केसरिया saffron, 群青色 ultramarine, 쪽빛 indigo …). Where no canonical name exists
the name is plainly descriptive (e.g. "olive khaki", "greyed jade", "storm grey"). No name is claimed to be a
universal standard, and the hex value attached to a pigment name is one reasonable rendering, not the only one.

Every record has `en, fr, es, ja, ko, hi`; Japanese uses established colour terms or katakana loanwords,
Korean uses established terms or Hangul loanwords, Hindi is in Devanagari. Each translation maps to the same
id, and names are unique within each language (the build fails on a collision), so a displayed name always
identifies one colour. **The translations are machine-authored and have not been reviewed by native speakers.**

## 2. Perceptual distance and thresholds

All colour distances use **CIEDE2000** (`deltaE2000`), implemented from Sharma, Wu & Dalal (2005) with
kL = kC = kH = 1. The test suite checks all 34 published test pairs to 4 decimal places, in both argument orders.

| Constant | Value | Used for |
|---|---:|---|
| `NEAR_DUPLICATE_DELTA_E` (build) | 3 | Index entries closer than this fail the build unless listed in `ALLOWED_NEAR_PAIRS` (currently empty) |
| `SNAP_DELTA_E` (mixing) | 5 | A mix/difference result within this distance becomes that indexed colour exactly |
| `DUPLICATE_RESULT_DELTA_E` (mixing) | 3 | Two recipes whose raw results are closer than this are flagged as duplicates |
| `MIN_PAIR_DELTA_E` (palette) | 12 | Minimum distance between any two active/gameplay colours, and between a target and each ingredient |
| `HIGHLY_DISTINCT_DELTA_E` (palette) | 25 | "Highly distinct" for the 50% rule |
| `MIN_BACKGROUND_DELTA_E` (palette) | 12 | Background vs every active colour (pickers ask for 15) |
| `MIN_TEXT_CONTRAST` | 4.5 | WCAG ratio, ink on background and paper ink on paper |
| `MIN_LARGE_TEXT_CONTRAST` | 3 | Reported (`inkLargeTextOk`) |

The thresholds are judgement calls anchored on common ΔE2000 practice (around 1 is just noticeable side by
side, 2–3 is a small difference, above about 10 reads as a different colour). They were not tuned against
playtest data. Snap 5 was chosen by measurement: at the 244-colour index, ΔE ≤ 3 snaps far fewer pair mixes than
ΔE ≤ 5, and ΔE ≤ 7 would let results drift visibly from the swatch. Exact pair counts at 3/5/7 were measured on
the 201-colour intermediate index (2,774 / 9,210 / 15,514 of 20,100 pairs) and were not re-run for the final index.

## 3. Mixing model (`mixing.js`)

### 3.1 Mix

`mixIds(ids)`:

1. **Distinct-set semantics.** Ids are de-duplicated and sorted (`canonicalIds`). A+A+B ≡ A+B; order is irrelevant.
2. **One distinct colour** returns itself exactly (same rgb, same id). Overlapping copies of one colour never make a new colour.
3. **Two or more** are mixed with `spectral.js` v3.0.0 (MIT): `spectral.mix([Color(A), 1], [Color(B), 1], …)`.
   - Each sRGB colour is upsampled to a 38-band spectral reflectance curve as a weighted sum of seven primary
     curves (white, cyan, magenta, yellow, red, green, blue).
   - Per band, `K/S = (1 − R)² / 2R` (single-constant Kubelka–Munk).
   - Each colour gets concentration `c = factor² · tintingStrength² · Y`. Factor is 1 for every distinct
     colour, tinting strength is 1, and Y is the colour's luminance. Concentrations are therefore equal in
     intent; the luminance weighting is part of spectral.js's model.
   - `K/S_mix = Σ c·K/S / Σ c`, then `R = 1 + K/S − √((K/S)² + 2·K/S)`, then CIE 1931 2° CMFs under D65 → XYZ → sRGB.
   - Out-of-gamut results are gamut-mapped with spectral.js's OKLCh chroma reduction (`toGamut({method:'map'})`);
     channels are rounded to 8-bit.
   - The K/S sum is commutative. Sorting the ids also fixes the floating-point summation order, so the result is
     bit-identical for any input order. The tests check this over permutations.
4. **Snapping.** The rounded result is compared (ΔE2000) with all indexed colours. If the nearest is within
   `SNAP_DELTA_E`, the result *is* that colour: its `rgb`/`hex`/`snappedId` are returned, and `rawRgb` keeps the
   unsnapped value. Otherwise `snappedId` is null, and gameplay treats the result as "not a named colour".

**Limitations, stated plainly.** This is physically *inspired*, not a paint simulation. The reflectance curves
are synthesised from RGB, not measured from real pigments; single-constant K-M assumes equal scattering; real
paints have different tinting strengths (here all 1); there is no opacity, layering, glazing or substrate.
Results are plausible subtractive behaviour (yellow + blue → green, complements → dark muddy tones) and fully
deterministic, but they do not predict what two real tubes of paint would do.

### 3.2 Difference (a compositing mode, not mixing)

`differenceRgb(a, b) = |a − b|` per 8-bit sRGB channel, the CSS / Photoshop "Difference" blend mode. It lives in
separate functions and is never called by `mixIds`. Difference of a colour with itself is black.

### 3.3 `resolveColour({ mix, difference })`

The colour of a ball or overlap region that has collected `mix` ingredients and `difference` ingredients (the latter unused in Rev04):

1. base = `mixIds(distinct mix).rawRgb`. If there are no mix ids, base = **BLANK** = `paper-white` `#F4F1E8`,
   the paper the poster is printed on (an uncoloured ball and an empty region).
2. For each distinct difference id **in sorted order**: `base = |base − colour|`. Difference is not associative
   in general, so the canonical order is what keeps the result independent of touch order.
3. The final result is snapped (`SNAP_DELTA_E`). Returns `{ rgb, rawRgb, hex, colourId, snapDeltaE }`.
   `colourId` is null when nothing is close enough.

With no difference ids, the result equals `mixIds` (snapped). Results are memoised by canonical key.

### 3.4 Recipes and duplicates

`findRecipes(candidateIds, { maxMix, allowDifference, maxDifference, minSize })` enumerates every non-empty
distinct-colour recipe: 2ⁿ − 1 mix subsets, or 3ⁿ − 1 assignments (absent / mix / difference) with difference
allowed, capped by `maxMix`/`maxDifference`. Each recipe lists `sameResultAs`: other recipes that snap to the same
colour or whose raw results are within `DUPLICATE_RESULT_DELTA_E`. Different recipes producing the same or a
near-identical colour are therefore reported, never assumed unique. `mixingTable(ids)` returns every subset's mix.

`checkRecipe(mix, difference)` (in `palette.js`) is the rule the generator relies on. A recipe is valid when:
- it resolves to a snapped indexed colour that is not BLANK and not one of its own ingredients;
- the target is ΔE2000 ≥ 12 from every ingredient;
- every ingredient is necessary: dropping any one no longer yields the target.

## 4. Palettes (`palette.js`)

### 4.1 Strategies

`complementary`, `analogous`, `monochromatic`, `split-complementary`, `triadic`, `warm-cool`, `muted-vivid`,
`earthy`, `pastel`, `industrial`, `bauhaus` (red/yellow/blue primaries with black/white), and `unexpected`
(hues about 105° from the anchor, kept coherent by matching chroma). Each strategy has:
- a `fit(colour, anchorHue)` score in 0–1;
- optional `requires(active)` constraints, e.g. warm-cool needs both temperatures, monochromatic needs an OKLab
  L range ≥ 0.25, muted-vivid needs one of each, industrial allows at most 2 chromatic colours;
- background-mode weights (light paper / dark / bold colour);
- an accent probability.

Strategies can be **combined**: pass an array, and the fit is the geometric mean of the members' fits.

### 4.2 `generatePalette(rng, opts)`

Options: `activeCount` (2–5), `strategy?` (id or array), `targetId?`, `ingredientIds?`, `decoyIds?`,
`requiredIds?`, `targetInActive` (default true), `background?` ('light'|'dark'|'colour'), `excludeIds?`,
`areaShares?`, `attempts` (default 18).

1. The required colours (target, ingredients, decoys, extras) are placed in `active` first. The function returns
   **null** immediately if they exceed `activeCount`, or if any two gameplay colours are within ΔE2000 12.
2. With no strategy given, a strategy is drawn weighted by how well the required colours fit it. If it yields
   nothing, up to two more are tried before returning null.
3. The anchor hue comes from a required chromatic colour, or from a strategy-weighted anchor colour.
4. Remaining slots are filled from the top 14 candidates by `fit² × (1 if ≥ 25 from all chosen, else 0.55)`.
   Candidates closer than 12 to a chosen colour are excluded.
5. Background (≥ 15 from every active colour), ink (WCAG ≥ 5 preferred, ≥ 4.5 required), paper (the background
   itself when it is a light paper, else a light paper colour) and paper ink are chosen. An optional accent must
   be ≥ 15 from every active colour and ≥ 20 from the background.
6. Each attempt is evaluated. The highest `scorePalette` among *passing* candidates is returned; if none pass,
   the function returns null. It never relaxes a rule silently.

Returned `PaletteSpec`: `{ strategy, strategies, background, ink, paper, paperInk, active, accent, target,
roles, report: { anchorHue, attempts, evaluation, score } }`. Roles: `target`, `ingredient`, `decoy`, `decor`
(other active colours), `background`, `paper`, `structure` (ink), `accent`.

### 4.3 `evaluatePalette(spec, areaShares?)`

Hard rules (any failure → `ok: false`, listed in `issues`):
- 2–5 unique active colours;
- **50% rule:** the largest subset of active colours that are pairwise ΔE2000 ≥ 25 has at least ⌈n/2⌉ members
  (exact brute-force search, n ≤ 5);
- every active pair, and every gameplay pair (target/ingredient/decoy, even if not active), is ΔE2000 ≥ 12;
- ink on background and paper ink on paper are WCAG ≥ 4.5;
- background is not an active colour and is ΔE2000 ≥ 12 from each of them;
- the accent (if any) is ≥ 12 from each active colour.

Warnings (lower the score; do not fail):
- luminance contrast < 1.15 between an active colour and the background;
- flat values (OKLab L range < 0.12 with ≥ 3 colours).

Reported as well: warm/cool/neutral counts and value range.

**Proportion-aware checks.** `areaShares` maps colour id → fraction of poster area, as measured by the
composition. Results are reported in `proportion`, with these warnings:
- a heavy saturated colour (weight ≥ 0.55, C ≥ 0.15) covering more than 45% of the poster, unless the strategy
  allows heavy dominance (bauhaus, industrial);
- an accent covering more than 12%;
- a gameplay colour with less than 0.4% of the area;
- area-weighted visual weight above 0.62 (too heavy) or below 0.08 (washed out).

The report also gives the dominant and secondary colours and their shares.

### 4.4 `scorePalette(spec, areaShares?)`

`0.3·coherence (mean strategy fit) + 0.15·contrast + 0.2·pair separation + 0.15·value spread + 0.1·background
separation + 0.1·distinctness margin − 0.06 per warning`, minus 1 if any hard rule fails. Higher is better.

### 4.5 Constructive recipe search: `recipeCandidates(rng, opts)`

Options: `ingredientCount` (1–5), `allowDifference?`, `requireDifference?`, `pool?`, `targetPool?`, `count`
(default 12), `minDeltaE` (12), `maxSamples`.

The search follows prompt §5's "choose a target, find ingredient combinations" in reverse:
1. Sample distinct ingredient sets from the pool, seeded. Members of a set are pairwise ≥ 12.
2. With difference allowed, one ingredient becomes a difference ingredient (always, with `requireDifference`).
3. Keep only sets that pass `checkRecipe`.

The default pool is every chromatic, non-paper, non-ink colour (204 colours). Results are reproducible for a
given rng.

Measured costs:
- one `recipeCandidates` + `generatePalette` call: about 62 ms in Node (60 calls, 2-ingredient recipes,
  3 active colours);
- `generatePalette` returned a palette for 55 of those 60 recipes. The rest returned null correctly, because no
  strategy could satisfy the rules with those colours.

## 5. Measured recipe counts

From `node scripts/measure-recipes.js 20000`, on the 244-colour index, SNAP 5:

| Measure | Result |
|---|---|
| 2-colour mixes (all 29,646 pairs) | 18,243 snap to an indexed colour (61.5%) |
| Valid 2-ingredient recipes (`checkRecipe`, pool of 204) | 8,141 of 20,706 pairs, 213 distinct targets |
| Valid 1-mix + 1-difference recipes | 19,735 of 41,412 ordered pairs |
| Valid 3-ingredient recipes (seeded sample, all mix) | 6,336 of 20,000 sampled (31.7%); ≈ 441,684 of 1,394,204 triples (extrapolated, not enumerated); 184 distinct targets in the sample |

The generator therefore has thousands of distinct 2- and 3-ingredient recipes to choose from.

## 6. How the index was curated

1. Wrote 212 source rows by hand across reds, pinks, oranges, yellows, greens, cyans, blues, violets, browns,
   papers, greys and deep darks. Emphasis went on what poster palettes need: vivid primaries, earthy pigments,
   pastels, dusty and muted tones, industrial greys and signal colours, electric/neon colours, papers and inks.
2. The build rejected 14 near-duplicate pairs (ΔE2000 < 3). 11 entries were dropped (e.g. canary vs process
   yellow 0.84, amber vs sunflower 1.94, blue vs sapphire 2.24) and 2 hexes were adjusted (ultramarine, parchment).
3. Mixed every pair and clustered the unsnapped results greedily (ΔE2000 5 neighbourhoods). Colours with an
   honest name were added at the biggest clusters, e.g. leaf green, fern green, brass, loden, jungle green,
   redwood, Carolina blue, asparagus. Colours for under-covered hues were added too (iris, blue violet, peony,
   lapis, duck-egg blue …). These rows carry the `mix-result` tag where applicable. Adding them raised the
   2-colour snap rate to 61.5% on the final index.
4. Rebuilt with zero near-duplicates and zero name collisions: 244 colours.

## 7. Extending the index

1. Add a row to `scripts/colour-source.js`: `id|#RRGGBB|en|fr|es|ja|ko|hi|curated tags`. The id is a lowercase
   slug and must stay stable once used, since saves and levels reference ids.
2. Run `node scripts/build-colours.js --report`. It refuses to write on a bad id or hex, a missing or wrong-script
   name, a per-language name collision, or a near-duplicate below ΔE2000 3. To keep a deliberate near pair, add
   `[idA, idB, reason]` to `ALLOWED_NEAR_PAIRS`.
3. Run `npx vitest run tests/colour.test.js`. Optionally re-run `node scripts/measure-recipes.js` and update §5.
4. Changing `SNAP_DELTA_E` or any threshold changes which recipes are valid, so previously generated levels may
   no longer resolve the same way. Stored LevelData keeps its own target id, but re-validation uses the current
   model.
