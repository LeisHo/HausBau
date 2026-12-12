# Audio guide (Rev04)

Describes only what is implemented in `src/audio/`. Nobody has listened to this build: timbre, balance and
feel are untested by ear, and every level in `src/data/music.json` is set by arithmetic and meter readings
(see "Verification"). Retune by ear before treating any number as final.

## Direction (prompt section 11)

A quiet, atmospheric, percussion-led background that reacts to play, in the manner of Ape Out's procedural
score: rhythm and texture rather than tune, loose live-player feel, soft and unhurried (the restraint of
Chet Baker, Bill Evans and Erroll Garner as a mood reference only; no recording or composition is copied).
There is no foreground melody and no repeating tune.

## Instrument pool

Only these voice ids exist (`music.json` `voices`, rendered by `src/audio/synth/`):

| Family | Ids | Model |
|---|---|---|
| Light kit | `brushTap`, `brushSwish`, `brushSnare`, `ride` | band-passed / high-passed noise with grain modulation; ride is an inharmonic square cluster plus a thin wash |
| Hand percussion | `shaker`, `shakerSoft`, `woodblock`, `woodblockLow` | filtered noise bursts; two stiff modes plus a click |
| Sparse hand drums | `congaLow`, `congaOpen`, `djembeBass`, `tablaNa`, `tablaGe`, `frameDrum` | inharmonic modal membrane with a small pitch drop |
| Double bass | `bass` | Karplus-Strong loop (averaging filter), pluck-position comb, body resonances near 95 and 190 Hz, finger thump |
| Mallets | `vibes`, `marimba` | modal bars (1 : 4 : 10.1 and 1 : 3.93 : 9.2), pitch-dependent decay, motor tremolo and beating on vibes, knock noise |
| Keys | `rhodes`, `upright` | soft FM tine with decaying index; felted upright piano with slightly inharmonic partials and a one-pole mute |

No horn, brass or woodwind voice, no clap and no snap exist anywhere in the code or data. A test
(`tests/audio.test.js`, "instrument pool") fails if any declared or reachable voice id matches a forbidden
family or is outside this list.

Every pitched note and percussion hit is rendered offline in JS (`synth/pitched.js`, `synth/percussion.js`,
pure functions, deterministic), with a raised-cosine fade at both ends so nothing clicks. Pitched notes are
rendered on demand and cached (90 notes, least recently used out); the notes a seed will use are warmed in
the background when a level context is set.

## Signal path

voice buffer -> per-hit gain (velocity^1.4, at most 1) -> instrument strip (level and pan from `mix`) ->
layer gain (kit, perc, bass, keys, mallet; sfx has its own) -> music bus (0.7) or sfx bus (0.9) ->
dry + convolution reverb send (generated 2.0 s stereo impulse response) -> tone low-pass (per state) ->
limiting compressor -> tanh soft clip -> master gain.

Default output level is `mix.master (0.55) x mix.defaultVolume (0.6) = 0.33`. Every static gain in the data
is at most 1 (a test checks the data and every gain value the engine schedules). Sound effects duck the
music bus to 0.8 of its level for 0.22 s so they are not buried.

## How the score is made

1. **Feel** (`feel.js`): the level seed (and style family) deterministically pick tempo (64 to 86 bpm, nudged
   by family), swing (0.56 to 0.64), a bass root, one pitch set (min9, maj9, open, dorian, lydian, min11),
   a hand-percussion colour (wood, conga, djembe, tabla), the keys voice and the mallet voice. The root drifts
   by a few semitones every 8 bars (`feel.drift`), mostly staying put.
2. **Intensity** (0..1): each state has a target (`states.*.intensity`). The engine smooths toward it each
   beat with a time constant of `fadeBeats` (4 to 6 beats), plus a decaying bump from recent events
   (`reactions.*.bump`, 6-beat decay, capped at 0.25). Layer gains and the tone filter move with
   `setTargetAtTime` ramps of the same time constant. Nothing is cut or jumped.
3. **Bars** (`arranger.generateBar`): for each layer that is active at the current intensity (`layers.*.on`),
   a pattern fragment is drawn from the bank in `patterns` (weighted, filtered by each fragment's `minI` and
   `maxI`). Fragments are kept for the layer's `hold` bars, with a 28% chance per bar of a different
   fragment, and a per-layer chance of resting the whole bar. Each hit survives with probability
   `p x density`, where density rises with intensity. Notes come from the seed's pitch set via tokens
   (`r`, `5`, `lo`, `x`, `hi`, `iN`), so keys and mallets play isolated notes, not phrases.
4. **Humanisation** (baked into the events, `humanise`): timing jitter (sd 0.012 beat) plus a lay-back per
   instrument, velocity jitter (sd 8%), detune (sd 6 cents), occasional soft ghost brush taps. Swing is applied
   to off-beat eighths by the engine.
5. Everything above is a pure function of (seed, bar index, intensity), so a given seed and event sequence
   produces the same hits. Pitched sparse fragments cap melodic notes per bar at about 3.

## State machine

States (`stateMachine.js`, data in `states` and `transitions`): `inspect`, `manipulate`, `running`,
`success`, `transition`, `archive`; `passage` and `collision` are overlays that never change the base state.

| State | Intensity | Character |
|---|---|---|
| inspect | 0.20 | brush sweeps, a few ride notes, sparse bass and isolated notes |
| manipulate | 0.38 | more kit and hand percussion; entered on select / move / rotate |
| running | 0.62 | ride pattern with brush taps and snare accents, more hand percussion |
| success | 0.30 | kit and percussion drop back, mallets forward; base arrangement rests 4 beats under the completion chord |
| transition | 0.22 | softer, darker; base rests 2 beats; the next level's feel starts on a bar line |
| archive | 0.12 | very sparse, darkest filter, most reverb |

A new level context never cuts the music: the new feel takes over at the bar line at least 2 beats away.
Tempo changes there (it is not slewed).

## Events

Names the game may send to `director.event(name, payload)` (aliases in brackets are the older names, still
accepted): `select` [`grab`], `move` [`drag`] (payload `y` 0..1 picks the pitch), `rotate` (payload `angle`
degrees picks the pitch), `drop`, `start` [`release`], `reset`, `collision` (`speed`, optional `colourHex`),
`passage` (`ids` or `regionId`), `success`, `fail`, `undo`, `transition`, `archive` [`archiveOpen`],
`archiveClose`. Unknown names are ignored.

| Event | Response (all in `reactions`) |
|---|---|
| select | woodblock tap plus a quiet marimba note; state goes to manipulate if inspecting |
| move | a very quiet marimba tick pitched by `y` (rate limited to 150 ms, 2 per beat) |
| rotate | soft shaker plus a vibes note pitched by `angle` |
| drop | frame drum plus a low bass note; back to inspect |
| start | two rising brush sweeps, bass root, ride; state goes to running on the next beat |
| reset | two descending vibes notes and a soft sweep; state goes to inspect |
| collision | voice picked from six hue bands of `colourHex` (random if absent); velocity from speed; very hard hits add a ride tick and a low bass note; limited to 85 ms spacing, 3 per beat |
| passage | two vibes notes (open interval) plus a shaker; adds a larger intensity bump |
| success | rolled four-note vibes figure, bass root, ride, sweep |
| transition | two brush sweeps and a frame drum plus bass root; next feel on the bar line |
| archive / archiveClose | one soft upright or marimba note |
| fail, undo | a soft low note with a tap; a woodblock with a marimba note |

Reactions are lightly quantised: a hit snaps forward to the next 16th/8th/beat only if that grid line is
within `maxDelayBeats` (0.1 beat by default, 0.5 for start, success, transition, fail), otherwise it plays at
once so it stays responsive.

## Public API

`createAudioDirector()` returns `{ available, unlock, setLevelContext, setState, event, setMuted, isMuted,
setVolume, suspend, resume, dispose, debug, audition }`. It is unchanged from the previous build except for
additions: the new event names, and `audition(inst, midi?, vel?)` (dev only, used by the lab). Without
`AudioContext` every method is a no-op. No audio is created until `unlock()`, which the game calls from the
first pointer or key event. The tab being hidden suspends the context. Volume and mute persist in
`localStorage` key `haubau:audio`; default volume is `mix.defaultVolume` (0.6).

## Adjusting it without touching gameplay code

All in `src/data/music.json`: `voices` and `mix` (levels, pan, polyphony), `feel` (tempo, swing, roots, pitch
sets, percussion colours, style family nudges), `states`/`transitions`, `layers`, `patterns` (the fragment
bank; add a fragment and it joins the draw), `reactions`, `events` (rate limits), `humanise`. Voice synthesis
parameters live in `src/audio/synth/`.

## Audition

Open `/audio-lab.html` on the dev server. Unlock, then: states (the score follows), every voice as a single
hit (pitched ones use the MIDI box), every event, collision speed and colour, a drag pad (select, move, drop),
volume and mute. The readout shows state, intensity, feel, voice counts and the master meter.

## Verification

- `tests/audio.test.js` (29 tests): pool and forbidden voices, determinism with a seed, no fixed loop,
  intensity ramps, rate limiting, no scheduled gain above 1, every voice renders finite and click-free,
  the bass model's pitch, and an engine run against a recording fake `AudioContext`.
- Real browser (Vite dev server, audio lab): ran every state and event, no console errors; master peak
  0.068 over a 12 s running section at the old master level (0.45; now 0.55), so about -23 dBFS. Unlock
  took 3.8 s on the dev server including module loading; rendering the percussion bank costs about 320 ms,
  an impulse response 53 ms and one vibes note 112 ms in the browser pane.
- Not verified: how it sounds. The author cannot listen. Expect to retune `mix.instruments`,
  `states.*.layers`, the `patterns` velocities and the synthesis constants (decays, filter cutoffs) by ear.

## Known limits

- Tempo changes at the bar line without a ramp when the next level's feel takes over.
- Polyphony caps drop the newest hit when exceeded; they do not steal voices.
- Percussion pitch is fixed per id (detune only); no velocity-dependent timbre, only level.
- The first note of a seed that is not yet cached renders synchronously (about 20 to 120 ms); warm-up
  usually covers it.
