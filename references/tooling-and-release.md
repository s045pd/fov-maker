<!-- Powered by https://skillbay.dev -->

# Tooling and release

How a scene is rendered and checked, the traps that are particular to a page this heavy on the GPU, what a finished scene consists of, and how its making is recorded and reported. A host's own procedure for shipping (packaging, gates, release steps, review) is not part of this skill. Paths in the app that serves the scenes are written `<app>/...`.

## Contents

1. [The cloud draws on the CPU](#1-the-cloud-draws-on-the-cpu)
2. [The seven scripts](#2-the-seven-scripts)
3. [The scene's own check and test](#3-the-scenes-own-check-and-test)
4. [What a finished scene consists of](#4-what-a-finished-scene-consists-of)
5. [The ledger](#5-the-ledger)
6. [The process summary, and what it all cost](#6-the-process-summary-and-what-it-all-cost)
7. [What to report](#7-what-to-report)

## 1. The cloud draws on the CPU

The container has no graphics card. Headless Chromium draws WebGL in software (SwiftShader), which gets the picture right and everything about speed wrong. Measured on the kit's sample on an idle four-CPU container: ready in 7 to 8 seconds; one captured frame (eight draws of the scene) about 9 seconds at 1280 × 720; a lookdev round of six about two minutes; the whole of `check-scene.mjs` about two minutes. The first scene, much heavier, took 27 seconds a captured frame.

What that does to the tools, and what the kit already does about it:

- **A tool's first look queues behind the GPU work.** The release tools open the page and wait a few seconds for `window.__SKILLBAY__`. In software WebGL that first look does not get in while drawing the page already asked for is still under way: the hook was up at 7 s and the tool saw it at 43 s, reported as a timeout on a healthy page. So on a CPU renderer the kit waits for the page's `load` plus half a second before any bake or frame (`firstLook` in `main.js`), and its first frame is one draw. Keep both: do no GPU work in `scene.js` at import time, only inside `buildPlace`.
- **`ready` is a promise.** Wait for `__SKILLBAY__.study` to exist, then `await __SKILLBAY__.ready`. Waiting for `ready === true` waits for ever. `scripts/lib.mjs` `load()` does it right.
- **`gl.finish()` returns at once in Chromium.** To time a step, read one pixel back (`?dbg=time` does for the load marks).
- **Run one browser job at a time.** Two side by side on four CPUs slow each other past the tools' time limits.
- **Captures cost eight draws.** A host tool that records a clip from captures seeks about 150 times for 12 seconds and may print nothing until the end: the first scene's clip took 68 minutes. Start such a job in the background with a long limit, run nothing beside it, and watch its progress in `/proc/<pid>/io` (`rchar` grows about 290 KB a screenshot).
- **Look at a new poster before shipping it.** A capture whose first seek jumps in time must not treat the start-up frame as "the frame before": the first scene's 1.0.0 poster was smeared by nine seconds of motion blur. The kit starts the build-up again on a jump; a scene that adds its own frame-to-frame state must do the same.

Where the machine carries a Chromium of its own (a cloud image's `/opt/pw-browsers/chromium`), export `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to it before any host script that opens a browser: a host app that pins another Playwright build otherwise fails with "Executable doesn't exist". The scripts of this skill fall back to that path by themselves.

## 2. The seven scripts

All seven run from the repository root with the app's own Playwright and `sharp`; the two that deal in sound also need ffmpeg.

**`scripts/new-scene.mjs <slug> [--with animals,floors,slopes,people]`** prints the five questions of the brief (a real machine, a headset, the sound, how many lookdev rounds, the plan in 2D first or not; `--questions` prints them as JSON in the shape of Claude Code's AskUserQuestion, in calls of four at most; whether `ELEVENLABS_API_KEY` is set where it runs, never its value), copies `kit/` to `<app>/public/demos/<slug>/` with its `config.js` `ASKED` emptied for the answers, and writes `<app>/scripts/showcase/check-<slug>.mjs` and the file of the scene's line sketch, `<app>/scripts/showcase/sketch-<slug>.json` (the labels and the six sentences on the drawing; its rounds and the yes come later). `--with` copies the modules a place needs beside the kit (`modules/`, [modules.md](modules.md)). It refuses a folder that exists.

**`scripts/sketch.mjs <slug | kit> [--out <dir>] [--walk [fps]] [--size 1440x810] [--root <asset root>]`** opens the scene's page with `?lines=1&quality=high` (it builds the place and stops before any bake) and draws every piece in lines: a sheet with the plan and the six frames through the camera's own lens, a sheet of close-ups of the main things (`scene.js` `CLOSEUPS`, [sketch.md](sketch.md#close-ups)), each drawing on its own, and with `--walk` the walk as a line animatic. A drawing of a changed place is a new round in `sketch-<slug>.json`, with its fingerprint; detail added to an approved round is drawn in blue and needs no new yes. Each round also prints what the scene check would refuse later (`LAYOUT` lines: the walk within 0.8 m of a solid, a frame where a body cannot stand, anything walked through, with its piece). `--plan` draws the plan in 2D alone, from `scene.js` `PLAN`, before any model (`plan-rNN/plan.png`), and `--approve-plan "their words"` records its yes; where the brief asked for the plan first, the 3D drawing refuses to start without that yes ([sketch.md](sketch.md#the-plan-in-2d)). `--approve "their words"` records the yes for the latest round while the build still matches it, `--approve-walk "their words"` the yes after walking that round in lines, `--skip` / `--skip-walk "their words"` that they said to go straight to the scene; `--over <lookdev round folder>` lays the lines over a round's frames ([sketch.md](sketch.md#3-drawing-it)); `--live <dir>` writes the drawing as a place to walk in, static files with the scene's own page started live, and a look at it running ([sketch.md](sketch.md#5-walking-it-in-lines)). The drawing is `scripts/sketch/draw.js`, added to the scene's own page (`scripts/sketch/live.js` starts it live in the exported copy); `scripts/sketch/rounds.mjs` compares rounds, for this script and the scene check.

**`scripts/lookdev.mjs <slug | kit>`** renders a round ([lookdev.md](lookdev.md#2-render-a-round)). Options: `--brief`, `--shots 1,4`, `--size 960x540`, `--query "k=v&k=v"`, `--out <dir>`, `--round <n>`, `--root <asset root>` to render a hardened build, `--more "their words"` to go past the rounds agreed at the brief (`ASKED.rounds`): without it a round past that count is refused.

**`scripts/check-scene.mjs <slug | kit> [asset root] [output dir] [--quick] [--only asked,capture,sketch,pace,live,walk,phone,calm,fallback,files]`** is what every scene passes before anyone is shown it. It writes `self-check.json` and screenshots to `<app>/public/evidence/visual/<slug>/`.

| Part | Asserts |
| --- | --- |
| `files` | at most 24 files and 900 KiB (or what the host names for this scene in `<app>/lib/showcase-policy.mjs` `DEMO_LIMITS`), 256 KiB a file, code only (`.html .js .mjs .css .json .svg`) |
| `asked` | `config.js` `ASKED` answers the four questions of the brief, each with the words it was given in: `device` (`test`, and `which` when true), `vr` (`want`), `sound` (`by`: `elevenlabs`, `code` or `none`), `rounds` (`count`, a whole number), and `plan` (`first`, true or false) where the key is there. The kit's sample answers for itself; a hardened copy's is read on the readable copy |
| `sketch` | opens the scene with `?lines=1&quality=high` and fingerprints it piece by piece: a scene with a sketch file was approved and walked in lines (or the walk was skipped, on recorded words), every piece drawn in that round is still there with its vertices within a millimetre, every piece added since is detail (a metre across, or 12 cm thick and two metres long, at most), and the solids, the six frames, the walk and the lamps (hung and aimed) are as drawn; a difference fails with what moved, until it is drawn, shown and approved as a new round. The kit is held to its own last round exactly. A scene whose file records that both steps were skipped passes with a note; a scene with no sketch file fails until it is drawn or the skip is recorded. Shown to fail on the kit with one bollard moved 10 cm, and with a frame turned; on a copy of the kit approved in lines, shown to pass with a bolt, a plate and a 1.8 m rail added, and to fail with a 3 × 2 × 1 m box added, a bollard moved 5 cm, and a solid added |
| `capture` | the scene is not the kit's sample; no shader failed to link and none reads over 16 textures; the scene is drawn at the picture's size, eight times a frame; the baked shadow maps agree with the rule within 10 cm; 1 to 10 lamps inside `WORLD.shadows` and `WORLD.air`; blockers inside `WORLD.heights` and under `maxH`; six frames at chest height, inside the mount's pitch, from a spot a body can stand on; the walk inside `WORLD.walk` and 0.8 m clear of every solid; **no drawn surface a body can pass through**; the frame is a night frame (dark median, some highlights, not black); the same moment drawn in a second page is the same picture, byte for byte |
| `pace` | for up to four of the place's `movers`, an hour into the page's life (`?t0=3600`) and at two moments: seen from above, something there moves in 1/60 s, and in a hundredth of that it changes under a fifth as much (honest motion: a fiftieth or less; a pace that jumps between frames changes as much in any step, 0.42 on this fault) |
| `live` | the frame a visitor gets, which no capture draws (`?capture=1&taa=1&quality=high`, at the poster's moment of the walk, 640 × 416): one draw of the scene a frame; every shader that only a live frame has links, within 16 textures; the middle's second drawing is there, no larger than the picture and over three tenths of it, and gone with `?fovea=0`; with the air off, the strongest tenth of the edges in the middle are at least 1.015 times as strong with it as without, the two frames are at most 4 of 255 apart (the same view), and the picture's top border is the same picture (under 0.6 apart); by day, with the air on, the middle jumps at most 0.8 times as much from frame to frame as with `?airbox=0`. Measured on whiteout-polar-station: 1.079, 2.12, 0.00 and 0.62; on the kit's night sample 1.026 and 0.56. Shown to fail on copies of the scene with the drawing made but not used (1.000), looked up 2% from where it was drawn (7.13 apart), and the air's range worked out but not added (1.00). Since the second scene's 1.0.7 the part ends on a page with twice the pixels a side (a laptop's screen): the picture is built finer there (at least 1.2 times, `study().fine`) over a lighter middle; then the governor's top rungs are stepped down and back by hand (`act({ rung })`: the finer picture, the usual picture, no middle, the finer picture again) with a frame drawn at each: the picture of the usual size comes back first, over the same lighter middle; then the middle goes; then both return as they were; and each rung's frame is within 12 of 255 of the first (two passes of one rung are about 5 apart already: the walker's sway and the meter carry over). On whiteout-polar-station: a 1280 × 832 picture over a 347 × 257 middle (410 × 303 on a screen with no pixels to spare), its frame one rung down, two down and back up 5.06, 5.66 and 4.97 of 255 from the top's. On the kit's night sample the same sizes, and 5.42, 8.35 and 8.38: the nearest to the bound so far. On a copy whose `resize` no longer asks the governor (`gov.fine`) the picture stays 1280 × 832 a rung down, where the part asks for 640 × 416 (the rungs were run alone on that copy, not the whole part). The 12 of 255 was not shown to fail: no fault tried made a rung draw nothing. Five pages by day, three by night, about a minute each |
| `walk` | at 1440 × 900 the overlay shows and starts; the walker moves; walking square into the largest reachable solid stops a body's radius from its face; the page has a headset button exactly when one was asked for, and no sound button on a page asked to be silent; pause and sound work; with the sound on, the boots the page sounded match the bounces of its camera (within one boot and a quarter of the bounces; a page that reports no `sound.footsteps` in `study()` is not counted), and the scene's recorded steps, if it names any, arrive; no console, request, external or CSP error |
| `phone` | at 390 × 844 the overlay covers at most 40% of the screen; a thumb drag walks |
| `calm` | with reduced motion the page holds a still and still walks |
| `fallback` | without WebGL the page says so in words and nothing throws |

`--only` reruns the part that failed, which is all that should be rerun after a fix: a check that passed on unchanged inputs is reused, never run a second time. `--quick` leaves out the second page of the repeat test while iterating; a release runs it.

It proves the logic and the picture. It cannot prove the frame rate ([fast.md](fast.md#8-timing-on-the-target-machine)) or that the place is good ([lookdev.md](lookdev.md)).

**`scripts/check-vr.mjs <slug | kit> [asset root] [output dir] [--only quest,visionpro]`** walks the scene in an emulated headset with an Xbox pad (a scene whose brief asked for no headset is skipped, with a line that says so): entry, both eyes, nothing but draws between them, walking into a solid, the levels, leaving, on Chromium's path and on Safari on Vision Pro's ([vr.md](vr.md#7-checking-it-without-a-headset)). It installs the emulator into a scratch folder the first time and writes `vr-check.json` and `vr-eyes.webp` beside `self-check.json`. Two and a half minutes; like `check-scene.mjs` it runs on the readable assets while working and on the hardened build before release.

**`scripts/record-sound.mjs <slug | kit> [--out <dir>] [--seconds 16] [--speed <m/s>] [--no-pack] [--root <asset root>]`** is the only check that hears anything (a page asked to be silent is skipped, with a line that says so). It reads the walker's pace from the scene's `player.js` (and refuses when that no longer reads as it expects), drives the scene's own `sound.js` in an offline audio context sixty times a second, and records three things: standing still, the boots alone, and the walk as it is heard. It prints boots a second against bounces of the camera a second, where in the bounce a boot lands, how many boots were recordings, and three levels as the ear weighs them (A-weighted, the loudest tenth of a second): a boot, the weather between gusts, the weather in a gust. It exits 1 when the count is off by more than a boot and a half or a boot lands away from the low point; how loud is only noted, because loudness is for a listener to judge, not for a script. It writes `walk.wav`, `boots.wav`, `still.wav` and `sound.json`; `--no-pack` records the synthesis where a scene has recorded steps. It was shown to fail on a copy of the scene with the old count put back (59 boots in 29.6 bounces).

**`scripts/make-sounds.mjs <slug> [--init] [--generate] [--hear] [--only <ids>] [--listen <dir>] [--costs]`** makes the recorded sounds of a scene whose brief asked for ElevenLabs ([sound.md](sound.md#4-the-script-and-its-checks)). `--init` writes the scene's list of sounds, `<app>/scripts/showcase/sounds-<slug>.mjs`. With `--generate` it asks the API for every take that is not yet in `<app>/.cache/fov-sounds/<slug>/` (it needs `ELEVENLABS_API_KEY`, and prints what each take cost, never the key); without it, it only measures, cuts and packs what is cached, which costs nothing. It drops a take for a fault it can measure, exits 1 while a sound is short of passing takes, and writes the pack to `<app>/public/demos/_shared/<pack>/`.

## 3. The scene's own check and test

- **`<app>/scripts/showcase/check-<slug>.mjs`** is the stub `new-scene.mjs` wrote. Its `facts(s, assert)` hook receives `study()` from a capture with whatever `scene.js` returns from `facts()`. Assert what only this place can be asked: six pumps under the canopy, the gate chained, every bay numbered, the lamp count. It takes the same arguments as the shared check, so a host can run it again on whatever it builds from the page.
- **`<app>/tests/<slug>.test.mjs`** (or wherever the host keeps its tests) runs in Node with no browser. Test the pure rules the scene added to its `engine.js` (codes with check digits, a layout grid that leaves the aisles clear, a timetable), and that the demo stays inside the host's contract for demos. The kit's own rules are tested once, against `kit/`, in the host site's test of the kit: if a scene changes one of them in its copy, bring the change back to the kit with its test.

## 4. What a finished scene consists of

| Path | What |
| --- | --- |
| `<app>/public/demos/<slug>/` | the page: the kit's files, the scene's own, the modules it took |
| `<app>/scripts/showcase/check-<slug>.mjs` | the scene's own check (section 3) |
| `<app>/scripts/showcase/sketch-<slug>.json` | the words on its line drawing, its rounds and the yeses |
| a Node test of the pure rules it added | section 3 |

- **The page is served from a site's root.** It loads three.js and the fonts from `/vendor/` and the stage and the headset runtime from `/demos/_shared/`, and fetches nothing from anywhere else. Any static host that serves `<app>/public/` as it is will do.
- **The file cap.** `check-scene.mjs` allows a scene 24 files and 900 KiB (256 KiB a file) unless the host names more for it in `<app>/lib/showcase-policy.mjs` `DEMO_LIMITS`. The kit is 22 files and about 600 KiB, so a scene with more than two files of its own is named there ([kit.md](kit.md#the-files)).
- **A host with a release procedure of its own** (packaging, metadata, release notes, gates, previews, a hardener for source it sells) applies it in full; none of it is part of this skill. Run the scene's check and `check-vr.mjs` again on whatever the host builds from the page, and read the live page back after it ships.
- **Recorded sound stays with the page it was made for** ([sound.md](sound.md#1-the-rule)).

## 5. The ledger

Every step of making a scene records its tokens and its cost, reported with a total when the work is done.

Keep a step ledger from the first step: one tab-separated line `<ISO time>\t<slug>\t<step>` appended when a step **starts**, in the project's shared folder. Useful steps for a scene: `brief`, `sketch` (one line a round), `models`, `lookdev` (one line a round), `sound`, `check`, `timing`, `release`. When the work is done, tally each step's tokens and cost from the usage records between its start and the next.

Write `unknown` for anything the usage records do not show. Never estimate.

What scenes have cost, for planning. The first scene, by its release after the three faults found by walking it were fixed, had cost about three times what it had to the first build that passed its checks, and about five times by the version with smooth edges; most of that later spending bought what is now in the kit. On the kit, the seventh scene took 1,144 turns from the brief to its release: a third of its cost was lookdev (fourteen rounds, about 27 turns a round), two fifths the checks, the timing on the target machine and the release, an eighth the line drawing, a twentieth the brief, and sound and modelling about a thirtieth each. What that means for the next one is in `SKILL.md`, "Spending less".

## 6. The process summary, and what it all cost

When a scene is finished, write one summary of how it was made, for whoever asked for it, in the language of the brief. No promotional copy: this is a record to read and plan the next scene by.

- **The brief and the four answers**, with their words.
- **The timeline**: each step with its date and time, from the brief through the line drawing's rounds and yeses, modelling, every lookdev round, the checks and the measurement, to release; and every round of notes after it.
- **The rounds**: how many of the agreed number were used, each one's score and top giveaway from `critiques.md`, and what was done about it; any round past the agreed number, with the words that allowed it.
- **The problems and how each was found and fixed**, at its physical cause, and what went back into the kit or the references.
- **What was measured, with the source of each number**: the checks, the frame's cost on the target machine at a named size, the triangles, the bytes.
- **What was not tried.**
- **What it all cost**: tokens and list-price cost for every step from the ledger, a subtotal for each phase (brief and drawing, modelling, lookdev, sound, checks and measuring, release, notes after release) and the total, with paid services beside it (ElevenLabs characters or credits). Write `unknown` where the records do not say; never estimate.
- **Pictures**: the approved line drawing, round 1 and the last round side by side for each frame, and the final frames.

Keep it as one Markdown file with the pictures beside it, in the shared folder the ledger lives in.

## 7. What to report

One reply, in the language of the brief, leading with the links: the page, and the pull request where there is one. Then:

- what was asked at the brief (`ASKED`) and what that left out: no real machine, no headset, the sound made in code or none;
- what was measured and where: the checks in the cloud, the frame's cost on the target machine at a named size;
- the round of the line drawing that was approved, and any round drawn and approved after it, with what changed;
- what to try in the headset, in order ([vr.md](vr.md#8-on-the-headset)), and that the frame rate there can only be read on the headset;
- what was **not** tried, in plain words: the frame rate on the target screen, a real headset, a real phone, Safari;
- anything the place needed that the kit did not have, and whether it went back into the kit;
- the cost, by step, with the total.

The scene will be walked by hand before it is accepted. The three faults found that way on the first scene were in no report: things a body could walk through, models that failed up close, and lag on the machine it was walked on. Check those three by walking it yourself, on the target machine, before reporting it ready.
