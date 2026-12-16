<!-- Powered by https://skillbay.dev -->

# Sound

What was answered at the brief decides how much of this file applies (`config.js` `ASKED.sound`): `none` is a silent page; `code` is the synthesis in `kit/sound.js` and `kit/scape.js` alone (sections 6 to 8); `elevenlabs` is all of it: `make-sounds.mjs` asks for the takes, measures them and writes the pack (section 4), and `record-sound.mjs` records what the page then plays (section 7).

On the host site every sound a visitor hears is a recording made with ElevenLabs: the place's beds, its animals and machines, the wearer's own switches, and the boots on each ground. The one exception is a device's electronic tone (a tube charging, a beep), which the model cannot pitch: that is made in code to a reference. Anything the site gives away as files plays a synthesis of each instead. Nobody who builds a scene can hear it, so every take is measured offline, heard by a speech-to-text model, and sent with the report as files for a person to listen to.

## Contents

1. [The rule](#1-the-rule)
2. [What a place needs](#2-what-a-place-needs)
3. [Writing the briefs](#3-writing-the-briefs)
4. [The script and its checks](#4-the-script-and-its-checks)
5. [Rounds](#5-rounds)
6. [Wiring it into the scene](#6-wiring-it-into-the-scene)
7. [The mix, measured](#7-the-mix-measured)
8. [What to report](#8-what-to-report)

## 1. The rule

Make every sound that has to pass for real with the ElevenLabs API, straight away, instead of spending rounds on a synthesis. It began with the footsteps; it now covers every sound in the place, checked over several rounds.

- **All of it, not only the boots.** Ambience, footsteps, every call and every click the wearer makes. Do not spend rounds on a synthesis of something that has to pass for real.
- **With the page only.** Read the terms of your ElevenLabs plan before handing recordings on as files or as a library of sounds. The host site keeps them in `<app>/public/demos/_shared/<pack>/`, served with the page, and whatever it gives away as files plays the synthesised voices in `kit/scape.js` and the weather in `kit/sound.js` instead, so every name a scene uses needs a voice there too.
- **Several takes, measured, round after round.** One take of each sound is a lottery. Ask for two or three, measure every one, and brief again what fails. Say how many rounds it took.
- **Think about what else is there.** Not just the one sound the brief names: what lives in that place at that hour and season, what the weather does to the trees, the water you would hear from the path, what the wearer's own kit sounds like.

## 2. What a place needs

| Kind | What it is | How many | Example (night forest, 02:00, late September) |
|---|---|---|---|
| bed | a loop that plays all the time; one may be placed at a point | 2 to 4 | crickets close by; wind in the crowns, swelling with the gusts; a brook in the gully, louder as you come down to it |
| call | one sound now and then from somewhere round the walker, fixed in the world as they turn | 5 to 10 | a tawny owl's hoot and the female's ke-wick; a red deer stag roaring across the valley (the rut); a fox barking; a boar rooting in leaves; a twig breaking 15 m off; something small scurrying; a trunk creaking |
| shot | the wearer's own: a switch, a clip, a zip | one per control | the night-vision tube switching off; the headlamp button (the tube's switch-on is an electronic tone, made in code: see below) |
| steps | boots on each ground the walk crosses | one set per ground | dry leaf litter; a path of earth and needles; a gravel forest road |

Pick calls that could happen there at that hour in that season, and say the season in the brief. A night forest is mostly quiet: calls tens of seconds apart, one at a time, far more often far than near. A twig breaking close by is the startle; use it rarely.

## 3. Writing the briefs

Plain sentences, one sound per brief, and say what is **not** in it. What worked and what did not:

- **Distance in metres.** "about eighty metres away", "half a kilometre away across the valley". The model then softens and echoes it; without it a fox barks into your ear.
- **"Only the owl."** Every brief for a call ends by excluding the rest (other birds, insects, wind). The script also adds `CLEAN`: no music, no voices, no hum.
- **Count the sounds.** "one long hoot, a pause, then a soft wavering hoo-hoo-hoooo"; "three or four hoarse barks with pauses". The script checks the count (`events`).
- **Beds: what moves in them, and silence between.** The first brief for the crickets ("a thin, steady chorus of crickets and bush crickets in the undergrowth, soft and sparse") came back as a steady hiss (speech-to-text: "[static noise]"; its 3 to 9 kHz band no more uneven than noise), and passed every other check. Naming three or four crickets, each repeating its own slow clear chirp with near silence between, gave chirps (speech-to-text: "[crickets chirping]"). The script now measures how uneven that band is (`chirps: true`).
- **Steps: close-up foley, one person, separate steps, a pace.** "Close-up foley of one person in hiking boots taking slow, separate steps on dry fallen beech leaves: each step a short, crisp crunch lasting a fraction of a second, then silence before the next. One step every 0.6 seconds." The first briefs ("footsteps … through deep dry fallen beech leaves: each step a crisp crunch and rustle of leaves, now and then a small twig cracking") came back as rustle that ran from one step into the next: one to three clean single boots in eight seconds, not enough to cut a walk from.
- **Shots: close up and dry.** "one crisp plastic click, close up and dry". Without "dry" the click comes with a room.
- **A quiet bed: ask for it clearly audible, and make it quiet in the mix.** In the walled capital, "the faintest breath of air round the eaves" came back at -55 LUFS: the model's idea of silence (speech-to-text: "[silence]"). The same brief with "clearly audible" came back as air; how loud it plays is the scene's `level`, not the brief's.
- **A bell: ask for one stroke.** "Four slow strokes" came back three times out of three as one stroke whose hum filled the gaps, and failed the count. One stroke is what the model makes, so the brief asks for "tolling once … a single deep stroke" (`events: [1, 3]`, the hum's own beats counted), and the scene's `every` makes the toll.
- **When one ground's steps never come back clean, walk it on another's.** Seven takes over two briefs for boots on a square's flagstones all failed (scuffs, a run of steps run together, a room round them). The capital's square took the setts' steps instead (`groundAt` returns one ground) and nobody walking it can tell; spend the credits on something that is heard.
- **Some sounds do not come back at all; stop asking.** In the mushroom wood a bed of drips onto soft wet ground never made a seamless loop (9 takes over three briefs): drops on spongy ground leave nothing continuous to join, so drips became a near call with the wind as the bed. A small animal scurrying over soft ground came back as rattling or coins in every take (6), and the scene dropped it.
- **A sound can change what the place is.** A fox's bark, a vixen's scream above all, is a horror film's sound in the dark. When a place is meant to enchant rather than frighten, leave out the calls a listener reads as a threat, however true they are to the place: the mushroom wood keeps its fox in sight and silent.
- **The brief is the fix.** A take that fails is rarely fixed by asking again with the same words; find what the brief let through and say it.
- **Something enormous: ask for a clean recording at a low level.** "An enormous roar", "a huge rocket landing": every take came back clipped, hundreds of peaks flat against full scale. "A clean recording at a low level of …, from a long way off" came back whole; how loud it plays is the scene's `level`.
- **A low sound needs a middle, or a laptop plays nothing.** The engines' roar that passed was all under 250 Hz (-56 dB above 500): in headphones the ground shook, on a laptop's speakers there was silence. Add a second layer of the same thing's rough middle, 150 to 500 Hz (the exhaust tearing), and check every bed's spectrum against what small speakers can play.
- **A steady machine comes back with a hum.** A helmet's fan was asked for three ways, nine takes: every one a tone between 118 and 1,400 Hz. Keep a steady air sound a voice made in code (`fan` in `scape.js`), and say so in the scene's list.
- **A device's tone is made in code, to a reference.** The first brief for the tube coming on ("one crisp plastic click, then a very faint high-pitched electronic whine rising for a moment") passed every check and came back as a scratchy squeak (speech-to-text: "[ratón]"), wrong the first time anyone listened to it. The second ("a clean rising electronic power-up whine sweeping up to a high pitch") gave a sweep from 600 Hz to 12 kHz, and that was wrong too: the sound meant, sent afterwards as a reference recording, was a clean tone 1.7 s long whose second harmonic is the loudest, rising only from 1.6 to about 2.5 kHz, with a bright blip as it strikes and two swells before it dies away. Eighteen more takes from six briefs (a pitch in kHz, "a sine-wave beep", "not a sweep", `influence` up to 1) either swept up to a squeal with noise in it or held one low beep: the Sound Effects model does not hold a pitch or a glide it is told. So an electronic tone (a tube or a flash charging, a beep, a hum) is synthesised: measure the reference (the loudest frequency and the level every 10 to 50 ms, the harmonics' balance, how much noise lies between them), write the voice to that, and compare its pitch track and envelope with the reference's (the night forest's: 23 cents apart, envelopes correlated 0.98). The site then plays the synthesis too, and the pack has no recording for it. ElevenLabs stays for what has to pass for a recording of the world: animals, water, wind, boots.
- **A sustained sound defeats the call checks.** A whine or hum that runs the whole take has no background to stand over and no separate sounds to count: two of the three sweep takes were marked "silent". Read the pitch track before believing that fault.

## 4. The script and its checks

`<skill>/scripts/make-sounds.mjs` makes, measures, cuts and packs every sound of a scene. `--init` writes the scene's list, `<app>/scripts/showcase/sounds-<slug>.mjs`: the pack's name and one entry per sound (`id`, `kind`, `seconds`, `takes`, `use`, the brief, and what speech-to-text should hear), with the fields explained at its top and one entry of each kind to write over. Keep a comment above each entry on what its earlier briefs came back as. Then:

```bash
node <skill>/scripts/make-sounds.mjs <slug> --generate --hear --listen <dir>   # ask for what is missing, hear it, write the pack
node <skill>/scripts/make-sounds.mjs <slug> --only owl,fox --generate          # again for some
node <skill>/scripts/make-sounds.mjs <slug> --costs                            # credits spent, per sound
node <skill>/scripts/make-sounds.mjs <slug>                                    # the pack again from the cached takes
```

It needs `ELEVENLABS_API_KEY` (never print it) and ffmpeg. Takes are cached in `<app>/.cache/fov-sounds/<slug>/` keyed on the brief, so cutting, measuring and packing again cost nothing, and changing a brief asks for new takes of that sound only; keep that folder, since it holds what was paid for. The pack goes to `<app>/public/demos/_shared/<pack>/`, and the script ends with the line the scene's `sound.js` takes (section 6). Sound Effects costs about 11 credits a second (a 30 s bed 330, an 8 s step take 88, a 2 s click 22).

Each take is decoded at 44.1 kHz and measured; a fault drops it:

| Kind | Measured | A fault |
|---|---|---|
| all | true peak (ffmpeg EBU R128), samples flat at full scale, DC, the strongest tone in its spectrum | clipped (a run of samples flat at full scale, not a crest); DC; silent |
| bed | asked for with `loop: true`, 30 s; cut to a loop with a 1.5 s equal-power crossfade; loudness levelled to the entry's `lufs` | something sticks out more than 6 dB over the take's median half second (it would come round every loop); a drop of 10 dB; a hum 18 dB over the spectrum; the loop point clicks (waveform match under 0.8, or a step over the largest sample) or the level jumps across it more than the bed's own usual change; for insects (`chirps`) a 3 to 9 kHz band as steady as hiss |
| call, shot | trimmed to its sound with a short tail, peak to −3 dBFS, mono | not the asked number of separate sounds; less than 20 dB over its own background; its last sound runs off the end of the take |
| steps | cut into single boots (at 32 kHz), each measured | fewer than four clean single steps; a pace outside 0.35 to 0.95 s |

**Speech-to-text as a second pair of ears** (`--hear`, `scribe_v1` with audio-event tags, `language_code: "en"` or it answers in Hindi or Italian). It names what it hears in brackets: "[owl hooting]", "[crickets chirping]". A take whose words agree with the entry's `hear` pattern is preferred over one whose words do not; words outside brackets (speech) are a fault; a take it names as the entry's `not` pattern fails (a boar running off through leaves came back twice, under two briefs, as "[snorts] [coins clinking]"; a pigeon's wing clatter as "[gun firing]"). Read its answers, not just the pass mark: it heard the first insect bed as "[static noise]", a stag as "[cow mooing]" (the take it called "[elk calling]" was shipped first), an owl's ke-wick as "[laughs]". It is a hint, not a judge: a fox's bark is "[dog barking]" and that is right.

`--listen <dir>` writes every take, each shipped cut (a bed twice round, so the seam is heard), `table.json` and an `index.html` to play them in: what is sent with the report for listening.

## 5. Rounds

1. Generate two or three takes of every sound (`--generate --hear --listen`).
2. Read the log: for each sound, which takes ship, and why the others did not.
3. For each sound short of passing takes, change the brief at the cause and generate again for that sound only (`--only`).
4. Repeat until every sound has its `use` of passing takes. Keep each round's listening folder in the project's shared files, under `<slug>/sound/round-N/`, and the final cut in `final/`.

The night forest: round 1, 19 sounds and 50 takes; the crickets came back as hiss and two step briefs gave rustle with no boots in it. Round 2 briefed those three again. Round 3 changed no take: the pack was too big for one module (the script now splits a part across modules under 1.1 MB each) and the stag's preferred take was moved to the one speech-to-text called an elk.

## 6. Wiring it into the scene

- **`config.js SOUNDSCAPE`** names what plays: beds (`voice`, `level`, optionally `at` and `near` for a placed one, `gust` to swell with the wind), calls (`voice`, `level`, `every`, `first`, `dist`, `high`), shots, grounds. Plain data, so `record-sound.mjs` can read it. The comment above it in the kit shows the night forest's.
- **`scene.js PLACE.groundAt(position)`** names the ground underfoot; `main.js` passes it to `sound.js` each frame with the head's position and heading (calls come from fixed points; the panner is HRTF).
- **`kit/scape.js VOICES`** holds a synthesised voice for each kind the kit knows (crickets, wind, brook, hoot, kewick, roar, bark, grunt, snap, rustle, creak, click, whine; a roe deer's alarm bark, something big crashing off, boar running off, a pigeon's wings; boots on leaves, earth, gravel; the lava fortress's fires, forges and cinders; the walled capital's downpipe spilling onto setts (`gutter`), a far cathedral bell (`bell`, four strokes in the synthesis where the recording is one), pigeons in a vault (`coo`) and a horse stamping in a stable (`horse`); great engines far off (`engines`, and `exhaust` for the part of them a small speaker plays) and the inside of a pressure suit (`fan`, `breath`, `radio`); a town by day from a roof (`town`), washing on a line (`linen`), a gull, sparrows (`cheep`) and a ship's horn, and a great blast kilometres off reaching the listener (`boom`), a street's windows going at once (`glass`) and car alarms far below (`alarm`); `VOICES` itself is the full list). A new name needs a new voice: it is what plays where there is no pack. Render a voice offline before trusting it: until 2026-12-03 `mix()` sized its output by its longest part and ignored each part's offset, so the fox's four barks laid one after another came out as one.
- **A bed the scene plays by hand.** A bed with `cue: true` is silent until the scene says how loud it is, each frame from `update`: `frame.sound.bed(name, v)`, 0 to 1 of its `level` (and past 1 close to). It is for a sound that lasts and follows something in the place: engines that burn for twenty seconds on the place's own clock, louder as the walker nears them. A `cue` call plays once and cannot do that. Work the level out from the same clock as the light and the dust, in one function the scene's test can call.
- **A place where something happens keeps what is heard in `cues.js`.** Where the sound follows the place's own clock (a flash at a set second of the walk, a shock sixteen seconds after it, and nothing after that as it was before), write it once, beside the scene and without the scene: `cues.js` exports `soundCues()`, which returns `seconds` (the clock's length), `play(stage, sound, at)` (called every frame from `update` with the second of the walk, the page's sound and where the listener is: it sets every `cue` bed's level and plays each `cue` call as its second goes by, also when the clock starts again), and optionally `from(name)` (the place's `callFrom`: `null` once the timed calls must stop, as birds do at a flash), `ground()` (what is underfoot now, for `groundAt`) and `where(stage)` (the page's own walk, `[x, z]`). It imports nothing that needs a browser or the scene, so `record-sound.mjs` loads it alone and plays the same clock into `event.wav`. Where its seconds are copies of the scene's (the flash, the walk's length), have `scene.js` compare them as it loads and throw when they differ. A sound that has not arrived yet is not played: at 6.5 km a burst is silent for sixteen seconds, and the town goes on under it.
- **A voice's name is its own.** `VOICES` is one object: a second voice with a name already in it silently takes the first one's place (an engine's `roar` took the stag's, and a fire's `crackle` took the engine's, and nothing failed). Search the file for the name before adding one; the kit's test holds the kit's own names apart.
- **Calls from animals.** Where the place has animals, `scene.js` returns `callFrom(name, here)`: each timed call comes from the animal that makes it, or waits when none can (`null`). A `cue: true` call is never timed; the place plays it as something happens (`frame.sound.callAt(name, at)`: a roe barks as it bounds off, wings clatter as a pigeon leaves its roost). The level still follows the entry's `dist[1]` over the real distance.
- **The pack**: one line in the scene's `sound.js`, `const SOUND_PACK = () => import("../_shared/<pack>/sounds.js");`. The page asks for the pack only after the visitor turns the sound on; the voices play until it is in. A copy of the scene given away as files sets the line back to `const SOUND_PACK = null;` and carries no path to the pack.

## 7. The mix, measured

`record-sound.mjs` drives the scene's own `sound.js` offline. With a soundscape it records 48 s of the walk across each ground in turn, the beds and calls alone standing still, the boots alone, and `calls.wav` (every call and shot once, six and a half seconds apart), and measures each with ffmpeg: integrated loudness, loudness range, true peak, samples at full scale. A clipped sample or a true peak above −1 dBTP fails it. Run it with `--no-pack` too: the package's voices go through the same mix.

Levels that held in the night forest are in its `config.js`. A night bed sits around −30 LUFS before its `level`; calls are levelled to a −3 dBFS peak and then scaled by distance (nearer than the far end is louder, as one over distance, and the air takes the top off far ones). A boot should sit between the beds' quiet and the loudest call.

With a `cues.js` (section 6) it also records `event.wav`: the place's clock played once from the page's own walk, standing where that stands, on the ground the place names, with every cue. Weigh it in parts (before, the event, after): one loudness for the whole says little when a quiet noon and a blast are in the same file. A town's noon first measured -29 dBFS before the flash and a blast's crack clipped 120 samples at a call level of 1.5; at 1.0 it peaked at -2.6 dBFS with the noon at -31, the wind after it at -26 and the minute after between -28 and -35.

What the night forest measured (2026-12-03, 48 s walks): on the site a walk at −29.3 LUFS, true peak −12.5 dBTP; a boot at −35.1 dB as the ear weighs it, between the beds and wind at their quietest (−38.3) and in a gust (−33.8); 89 boots in 88.8 bounces. The package's voices first came out 5 dB over the recordings (crickets 6.0, canopy 4.8, brook 5.2 dB), which put its boots under the wind (−33.8 against −32.7 at its quietest): `SYNTH_BEDS` in `kit/scape.js` brings the voices down to the recordings, and the package then measured −29.4 LUFS, a boot at −33.8 between −38.1 and −31.4. Measure both, every scene.

Run it before any check that turns the sound on. The first time this scene's sound was recorded it would not finish: every frame's update set a bed's gain to NaN and threw (`{ ...bed, level: gainNode }` hid the level asked for), which in the page stopped every frame from being drawn once the visitor pressed walk. `record-sound.mjs` now reports a throw instead of waiting for ever, and `check-scene.mjs` fails as soon as the walk and its sound start with an error.

## 8. What to report

Send `walk.wav` and `calls.wav` with the report, and the listening folder of the final round. Say that nobody has heard any of it, which sounds speech-to-text named as something else, how many rounds it took and the credits spent. A number says a sound is clean, loud enough and on time, never that it sounds right.
