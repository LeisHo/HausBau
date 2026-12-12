# copy agent notes (Rev04)

## Interface (src/text/copy.js, re-used by posterText.js)
- `copySets(lang)` -> { setId: [{id,setId,short,long,device}] }; `libraryStats`, `SET_SIZES`, `SET_IDS`, `allCopyStrings(lang)`, `keyWords(lang)`.
- `assembleFinePrint(rng, {level, lang, device:'mouse'|'touch'|'desktop', newMechanics, requiredMechanics, mustInclude, targetDisplay:{mode,text}, paletteDisplay, maxLines, measure(text)=>lines, recent:[comboKey], sessionSeed})`
  -> `{lines:[{text,setId,band,entryId}], mandatorySetIds, comboKey, overflow, text, lineCount}`. Mandatory first, never dropped (overflow flag); short bands first, upgraded to long while it fits maxLines. Default maxLines 4 (<=8) else 6; default measure = ceil(visualLength/44). {colour} entries only with a name display; {palette} entries only with paletteDisplay.
- Mechanic keys for newMechanics/requiredMechanics: rotate|rotation, mix|mixing|mix3, palette, platform, live|liveMovement.
- Grid cue: guaranteed on `gridCueLevel(sessionSeed)` in {3,4,5} (hash of session seed; 25% chance on other levels 1-5). Pass the same sessionSeed on every level.
- `primarySecondaryText(rng,{level,lang,targetDisplay,levelText,newMechanic,paletteName})` -> {primary:{text,kind}, secondary:{text,kind}|null}; kinds title|level|word|colour|palette.
- `paletteName(rng, colourIds, lang)`, `paletteCharacter(colourIds)`; data src/data/palette-names.json (32 names x 6 langs).
- `makeCopyHook(ctx)` returns (rng,{lang,level,styleId,targetName|targetDisplay,paletteColourIds,levelText,maxLines,measure}) => {primaryText, secondary, fine:{text,lines,mandatorySetIds,overflow}, meta, paletteName, copyKeys, copy, editorial}. NOTE field is `primaryText` (not `primary`): planPoster spreads the hook result into texts and the composer already uses texts.primary as 'colour'|'level'|'both'.
- Editorial decoration is off unless ctx.editorial = true.
## Data
sets-<lang>.json (vocab expanded verbs x frames); en/fr/...json now editorial only (originals archived in archive/rev03-copy/, with old copy.js and vocabulary.json). ui.json gained `restart`, `watch`.
## Known
planPoster currently returns null in the working tree (generator mid-edit); wiring tests skip in that case.
