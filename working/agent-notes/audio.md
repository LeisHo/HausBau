# audio agent notes (Rev04 rework, 2026-12-12)

## Done
- Replaced the Rev03 jazz director internals (tune/progression/bass/melody/theory/horn voices) with a
  fragment-bank, intensity-driven score. Old files copied to `archive/audio-rev03/` (src copies removed).
- New: `src/audio/feel.js`, new `arranger.js`, `engine.js`, `synth/dsp.js`, `synth/percussion.js`,
  `synth/pitched.js`. Kept: `timing.js`, `stateMachine.js`, `rateLimit.js`, `index.js` (additive only).
- `src/data/music.json` rewritten (voices, feel, states, layers, patterns, reactions, events, humanise, mix).
- `audio-lab.html` rewritten (per-voice audition, states, events, pad). `tests/audio.test.js` rewritten (29 tests).
- `docs/AUDIO_GUIDE.md` written. PROJECT_LOG entry appended.

## For the lead / other agents
- main.js can keep its current calls. Optional: send `select`/`move`/`start`/`archive` names (old names still work).
  Collisions already pass `speed`; adding `colourHex` picks the voice by hue.
- `src/devpanel/haubauPanel.js` has an Audio slider default 80 (%). If it applies at load it overrides the
  quieter default volume (0.6); consider defaulting it to 60.
- Full-suite failures seen at 03:03 were in tests/runtimeRules.test.js (2) and a stray tests/zdbg.test.js: not audio.

## Open
- Nobody has listened. Retune by ear: `mix.instruments`, `states.*.layers`, pattern velocities, synth decays.
