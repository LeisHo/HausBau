# audio agent notes

## Done (01:55–02:17)
- `src/audio/`: index.js (director), engine.js (Web Audio graph and scheduler), arranger.js (pure arrangement), tune.js, progression.js, bass.js, melody.js, theory.js, timing.js, stateMachine.js, rateLimit.js, synth/drumSamples.js (JS-DSP one-shots and reverb IR), synth/voices.js (bass, keys, horns).
- `src/data/music.json`: all tunables.
- `tests/audio.test.js`: 24 tests pass. `npx eslint src/audio tests/audio.test.js` is clean.
- `audio-lab.html`: dev listening page (Vite dev server: /audio-lab.html). It is not in the build inputs.
- Browser check through the lead's dev server (localhost:5191): ran every state and event, no console errors, master peak at most 0.65, polyphony caps hold, suspend/resume works. 200 collisions in one go took 1.4 ms and the rate limiter collapsed them to one voice.
- PROJECT_LOG entries [02:16] ×2.

## In progress
- Nothing.

## Next / for the lead
- main.js should pass `seed: rec.levelData.seed` in setLevelContext, and `colourHex` with collision events.
- Mix balance was set by arithmetic and meters, not by ear. Retune `music.json` → `mix.instruments` and `states.*.layers` after listening.

## Deviations
- No Tone.js (see log).
- The comping instrument is a soft FM "keys" voice (not in §13's list, which is non-exclusive) so inspect can have light comping, as the brief asks.
- `passage`/`collision` are overlays: they never replace the base state.

## Design notes for docs

### Module map
| File | Role | Pure? |
|---|---|---|
| `index.js` | `createAudioDirector()`; preferences (`haubau:audio` → `{muted, volume}`); lazy-loads engine.js on unlock; no-op without AudioContext; auto suspend/resume on `visibilitychange` | yes (no audio until unlock) |
| `engine.js` | mixer graph, lookahead scheduler, state application, one-shot routing, rate limits, polyphony caps | Web Audio |
| `arranger.js` | tune + state → note events per bar (cached, deterministic); one-shots: passage stab, collision hit, movement follow, gestures, success ending, transition fill | pure |
| `tune.js` | seed + styleFamily (+ tempoHint) → key, mode, bpm 110–190, feel, swing ratio, lead pair, percussion colour, progression, 3 motifs | pure |
| `progression.js` | 16-bar form A B A' C from music.json blocks plus seeded reharmonisation (tritone subs, b9 into minor, #11 on non-resolving dominants, maj7/6) | pure |
| `bass.js` | walking (root on the downbeat, chord tone on beat 3, scale passing tone, chromatic or whole-step approach), two-feel, tumbao/bossa | pure |
| `melody.js` | two-bar motifs (8th grid, shape arch/rise/fall/wave) rendered onto the changes: chord tones on strong beats, scale steps between; response transforms sequence/invert/displace/truncate | pure |
| `theory.js` | chord qualities, symbols, scales, rootless voice-led voicings, drop-2 section voicings | pure |
| `timing.js` | swing mapping, tempo-dependent swing ratio, grid quantisation, tempo-continuous clock | pure |
| `stateMachine.js` | allowed transitions (music.json `transitions`), per-state quantisation (bar/beat/eighth/sixteenth), overlays | pure |
| `synth/drumSamples.js` | JS DSP: kick, snare, brush swish/tap, ride, hat, crash, cross-stick, 3 toms, conga low/open/slap, djembe bass/tone/slap, tabla na/tin/ge, shaker; synthetic room IR | pure (Float32Arrays) |
| `synth/voices.js` | double bass, FM keys, trumpet / trombone / baritone sax / oboe | Web Audio |

### Public API
`createAudioDirector()` returns `{ available, unlock(), setLevelContext({seed, styleFamily, tempoHint?} | runtime shape), setState(state), event(name, payload), setMuted, isMuted, setVolume(0..1), suspend, resume, dispose, debug }`.
- States: inspect, manipulate, running, success, transition, archive. passage and collision are overlays. Controller aliases: ready, failed, advancing, holding.
- Events: grab, drag({y 0..1}), drop, rotate, release, collision({speed, colourHex}), passage({regionId|ids}), success, fail, reset, undo, transition, archiveOpen, archiveClose. Events also imply state moves: drag/grab → manipulate, drop → inspect, release → running (with a snare-triplet pickup and a crash on the beat), success → success, fail/reset → inspect, transition → transition, archiveOpen → archive, archiveClose → the remembered state.

### Musical behaviour per state
- **inspect:** two-feel or walking bass, brushes, sparse comping, a soft muted-trumpet or oboe call every 4th phrase; darker tone filter; changes on the bar line, 4-beat crossfade.
- **manipulate:** ride and hi-hat or medium brushes, snare comping, a few section pads, the lead every other phrase; drag plays tabla or conga notes pitched from the current chord's scale by vertical position. Changes on the beat.
- **running:** full kit (ride pattern, hat on 2 and 4, feathered kick, snare chatter, kick bombs, fills at phrase ends, crash every 8 bars), percussion colour, section backgrounds, lead call-and-response (4-bar phrases: call by lead A, transformed answer by lead B). Changes on the beat with a 1-beat fade.
- **passage:** four-horn section stab on the current chord's voicing (3 variants chosen by region id), quantised to the next eighth, with snare and kick.
- **collision:** pitched hand-drum or tom hit. Hue picks the drum; speed picks velocity and a chord tone (higher when faster); a crash is added for very hard hits. Light quantisation: snaps to the next 16th only if that is under 0.18 beat away. Limited to 85 ms spacing and 3 per beat.
- **success:** 8-beat shout and button ending over V7 to I: tutti stabs, a trumpet rip, a held tonic with vibrato and a snare roll, then the button. After that, a quiet I | ii V vamp.
- **transition:** a tom/snare fill runs to the next bar line at least 2 beats away. The next poster's tune (new key, tempo and feel) starts there with a crash. Tempo changes are beat-continuous.
- **archive:** brush ballad, half-time lead phrases (oboe or muted trumpet), two-feel bass, more reverb, darker filter. Changes on the bar line.

### Mixer
Each instrument has a strip (level and pan from music.json). Strips feed 8 layer gains (drums, perc, bass, keys, section, lead, follow, fx). Layers go to a dry bus plus a reverb send into the convolver, then the tone low-pass (state-driven sweep), the compressor and master gain. All state changes use setTargetAtTime ramps, so there are no hard cuts. Mute and volume ramp in about 0.1 s.

### Style family → tune
constructivist: up-tempo 168–190; op-rhythm: up-tempo 160–184 with tabla; bass: latin 112–136 with congas; riso: latin with djembe; swiss: medium swing 128–150; bauhaus: swing 140–166 with shaker; editorial: ballad-ish 110–124; abstraction: cool swing 118–136 with tabla. Unknown families use the `_default` entry.

### Limitations
- Nobody has listened to it yet. Timbre and mix balance are untested by ear.
- Voices are synthesised approximations (subtractive brass and reeds), not physical models.
- Tempo jumps at the tune switch after the fill; there is no gradual accelerando.
- Polyphony caps drop the newest note when exceeded. They do not steal voices.
