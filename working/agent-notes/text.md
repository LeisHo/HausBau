# text agent notes

Started 2026-12-12 01:42.

## Status
- done: (nothing yet)
- in progress: numerals
- next: i18n, vocabulary, copy library (en + fr/es/ja/ko/hi), fonts registry + measure script, tests

## Deviations from CONTRACTS.md
(tracked below as they arise)

## 02:00 Revision 03 re-aim (lead message)
Objective changed: route the ball to the BOTTOM EDGE of the image frame. Colour rules: background colour and
target colour are passable; every other colour is solid; overlaps mix, so mixing the target colour carves a
passable hole. Copy mechanics re-aimed: reach, route, obstacle, drag, rotate, mix (make passable by mixing target),
passTarget, passBackground, difference (a way to reach a colour), decoy (colours that won't help), separate,
rail, pivot. "Ball collects colour" framing dropped. Editorial copy set (headline, subhead, caption, metadata,
dates, edition numbers, small print) added per language.
Done so far: numerals.js + numerals.json, i18n.js + languages.json + ui.json, vocabulary.json.

## Status (02:22): complete
All deliverables done. `npx vitest run tests/text.test.js tests/fonts.test.js`: 35/35 pass (full suite 149/149). eslint is clean on src/text, both tests and scripts/measure-fonts.js.

## Design notes for docs

### Copy system structure
- **Libraries:** `src/data/copy/<lang>.json`, one per language with an identical schema: `refs`, `mechanics`, `fine`, `editorial`.
- **Entry form:** a string, or `{t, f, d, req, form, v, code, after, m, tags}`.
  - `f`: stages (onb/dev/int/adv). Defaults: instruction → dev/int/adv; other slots → all stages. adv implies "end".
  - `d`: touch | pointer (default any).
  - `req`: game mechanics that must be active.
  - `form`: imperative / noun / statement / fragment / continuation.
  - `code: true`: the entry reads correctly when {target} is a colour code.
  - `after: "imperative"`: a continuation, allowed only after an imperative objective.
  - `m`: mechanics for fine print.
- **Placeholders:**
  - `{target}`: the colour display text.
  - `{target:을|이|은|으로|과}`: Korean only; the particle is chosen by batchim. Digits 0/1/3/6/7/8 and l/m/n/r count as final consonants.
  - `{swatch}`, `{bg}`: phrases from refs.
  - `{V:group}`: a vocabulary verb, chosen by stage.
  - `{level}`: the level text.
  - Editorial: {N}, {NA} (noun with article, fr/es), {n} {k} {v} {d} {d2} {m} {M} {M2} {Y} {city} {org} {date}.
- **Copy mechanics (13):** reach, route, obstacle, drag, rotate, mix, passTarget, passBackground, difference, decoy, separate, rail, pivot.
  - Game → copy mapping is in `GAME_TO_COPY` (active mechanics) and `NEW_TO_COPY` (which copy mechanics a new game mechanic must be explained through; mix → mix + passTarget).
  - reach and route are always active.
- **`assembleCopy(rng, opts)` steps:**
  1. Place explicit lines for new mechanics.
  2. Pick the objective, weighted toward new mechanics, reach and passTarget.
  3. Pick an instruction for the least-familiar non-universal mechanic, if one is due.
  4. Optional elaboration (rate by stage), explanation (forced for new mix/pass/difference/decoy), and fine print (0.35).
- **Validation on each candidate:** device; req; difficulty band; code safety; `{target}` used at most once and `{swatch}` at most once; continuation needs an imperative objective; visual length within `SLOT_LIMITS` (objective 34, elaboration 60, instruction 64, explanation 96, fine 110; CJK counts double; overridable with `opts.maxChars`); no redundancy with earlier parts.
- **Redundancy check:** no shared verb lemma, and the content-token overlap must be under 50% of the smaller set and under 2 tokens.
  - Tokens: stopword-filtered and stemmed words (en/fr/es); kanji and katakana runs (ja); 2-syllable stems (ko); words minus postpositions (hi).
  - Always-present nouns (ball, shape, colour) are ignored.
- **Recent combinations:** components in recent comboKeys are down-weighted ×0.15; an exact recent comboKey is retried up to 8 times.
- **Extra options beyond CONTRACTS §5:** `level`, `backgroundDisplay`, `maxChars`, `slots` (force or suppress), and the `extraInstructions` + `stages` outputs.
- **`assembleEditorial(rng, {lang, styleFamily, level, levelText, recent, include, maxChars})`:**
  - Returns headline (55% noun template, 45% themed fixed), plus optional subhead, caption, meta (city/org/date), date (years 1919–1975, local formats), edition and smallprint, and a comboKey.
  - Style tags weight choices ×3.
  - fr/es contractions (de le → du, de el → del) are applied.
  - Output is rejected if it is over length or still contains a placeholder.

### Instruction-progression policy
The stage is the less advanced of two:
- **Familiarity stage**, from prior levels featuring the mechanic: <2 onb, <6 dev, <15 int, otherwise adv.
- **Tier stage:** onboarding onb; beginner/easy dev; intermediate int; advanced/expert adv.

adv becomes "end" from level 60. A new or escalated mechanic is always onb, so it always gets an explicit instruction. Instruction chance for a familiar mechanic: onb 1, dev 0.65, int 0.3, adv 0.12, end 0.05. Vocabulary by stage: onb canonical only; dev exact; int adds contextual; adv/end adds evocative.

### Numeral rules
- **Formats:** arabic, words (en/fr/es/hi; "words" means kanji for ja and hangul for ko), roman (1–3999, otherwise arabic), binary, morse (5-symbol digits joined by spaces), kanji, hangul, devanagari, fullwidth.
- **Novelty formats:** binary and morse each take 5% when they fit (≤12 bits, ≤4 digits).
- **The other 90%** use per-language weights, after filtering out cumbersome formats: words over 14/16/16/10 characters or above 1000, roman over 9 characters, kanji over 6, hangul over 5, devanagari over 3 digits.
- **Fallback:** if `maxChars` excludes everything, the visually shortest non-novelty format.

### Language rules
- **Mix by level:** levels 1–6 English only. Levels 7–15 en 0.7, others 0.06 each. Levels 16–40 en 0.5, others 0.1. Level 41+ en 0.3, others 0.14.
- **Colour display:** 80% the translated colloquial name; 20% split evenly between RGB `250, 128, 114`, HEX `#FA8072` and CMYK `0, 49, 54, 2`.
- **UI strings:** 26 keys in all 6 languages, with English fallback.

### Font assignment rules
- **Latin languages:** primary is the style family's first font (styles.json `fonts`); companion is the next. With `opts.rng`, any style font can be primary.
- **ja/ko/hi:** primary is Noto Sans JP/KR/Devanagari; companion is the style's Latin font. `fontForText(text, fonts, lang)` sends all-Latin strings (codes, arabic/roman/binary/morse numerals) to the companion.
- **Coverage:** verified on the real woff2 files (400 and heaviest weight) for every string the system can produce. No gaps.
- **`measureText`:** per-class em advances interpolated between measured weights (300/400/500/700/900 where available, clamped); letterSpacing in em per character; height = lines × size × lineHeight (default 1.2).

### Measured library sizes (02:20)
| lang | components | objective | elaboration | instruction | explanation | fine | min per mechanic (o/e/i/x) |
|---|---|---|---|---|---|---|---|
| en | 680 | 195 | 156 | 153 | 156 | 20 | 15/12/9/12 |
| fr | 620 | 155 | 141 | 153 | 151 | 20 | 11/10/9/11 |
| es | 675 | 190 | 156 | 153 | 156 | 20 | 13/12/9/12 |
| ja | 648 | 165 | 153 | 154 | 156 | 20 | 12/10/10/12 |
| ko | 659 | 176 | 153 | 153 | 157 | 20 | 11/9/9/12 |
| hi | 666 | 182 | 155 | 153 | 156 | 20 | 13/11/9/12 |

- **Editorial, per language:** 24 nouns, 11–12 headline templates, 16 headlines, 12 subheads, 9 captions, 8 organisations, 12 cities, 12 months, 5–6 date formats, 6 edition formats, 6 meta templates, 20 smallprint.
- **Vocabulary groups:** move 30, mix 30, difference 10, rotate 10, separate 10, clear 8, avoid 8, reach 10, arrange 8, rail 6, pivot 6, passable 6.
- **Translations:** written by 5 parallel sub-agents (fr/es/ja/ko/hi), then checked by the tests. Their open points are listed below.

### Open points from the translators
- **hi:** oblique-case agreement rules out a postposition after {swatch}/{bg}/"{target} रंग". The library avoids it; code must not build such strings. The allowed character set had no hyphen, so reduplicated pairs are spaced (एक एक).
- **ko:** date ranges use "~". Long codes with particles can exceed 16 characters; the length check rejects those.
- **es:** `{NA}` fills the lowercase article form. One objective uses "al color {target}".
- **ja:** uses 差の合成 for difference.
