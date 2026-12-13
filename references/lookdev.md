<!-- Powered by https://skillbay.dev -->

# Lookdev: how a place drawn in code gets to look filmed

The people who make real-time scenes that pass for footage do not get there in one go. They block the place out, then go round the same loop many times: look at fixed frames, have someone who was not involved say what gives it away, fix the worst thing, look again. The first scene of this series went round twenty-three times.

Most of what those rounds found is now in the kit: the rain, the air, the shadows, the wet ground, the camera. A new scene starts past them. What the loop is for now is the place: its scale, its light, its objects, and whatever its weather or its ground does that no scene before it did.

## Contents

1. [Six fixed frames](#1-six-fixed-frames)
2. [Render a round](#2-render-a-round)
3. [Look yourself first](#3-look-yourself-first)
4. [The blind critic](#4-the-blind-critic)
5. [Fix the worst thing, at its physical cause](#5-fix-the-worst-thing-at-its-physical-cause)
6. [Keep every round](#6-keep-every-round)
7. [What critics find, in the order they find it](#7-what-critics-find-in-the-order-they-find-it)
8. [What not to chase](#8-what-not-to-chase)
9. [When to stop](#9-when-to-stop)

## 1. Six fixed frames

Pick six first-person frames before building anything past the block-out, and store them in `SHOTS` in `scene.js` as a position, a look-at point and a roll. Between them they should show:

1. the long view down the place's main axis, where depth and the lamps' pools read;
2. one object at one metre, where modelling and lettering are judged;
3. the largest thing in the place, from far enough to see its scale;
4. a lamp with its air and its weather;
5. lit wet ground with something standing on it, where shadows and reflections meet;
6. the darkest or emptiest part, where noise, black level and far lamps are judged.

The first scene's six: a lane between container stacks, the door end of a box up close, the quay looking at the crane, a mast at the end of the aisle, the reefer row, the open apron.

Rules that keep the frames honest:

- **Chest height, and inside what the mount can do.** Every position is at `BODY.eye` and every look-at keeps the pitch inside `BODY.pitch`. A camera that looks up at a lamp from 1.4 m reads as knee height. Frame tall things from a distance. `check-scene.mjs` refuses a frame that breaks either.
- **Stand where a body can stand.** Not inside a solid, not outside `WORLD.walk`.
- **Never change a frame to hide a problem.** Change one only when it cannot show what it is for, and note that in the round.
- A little roll (0.03 to 0.08 rad) on each, different signs. A level horizon reads as a tripod.

### Six close-ups, for what things are made of

At 960 × 540 a wide frame shows a material as a colour, so six wide frames let materials through. The second scene went round six times on them and shipped at 4/10 with every part the same smooth paint in a different colour, snow on things that faded in like camouflage, and covers that were cushions. Its critics did say "factory-clean" and "toy models", and the rounds answered with snow on things and better modelling; what each thing was made of never came up as such. The first fault reported after release was exactly that: what the objects were made of did not read. Six frames a metre or two from things found all of it in the first look, and the first critic given them, after a first pass on the materials, still put "materials read as untextured clay" second.

So pick six close-up points too, before the first critic: one for each kind of surface the place is made of and the visitor will walk past (on the second scene: a track and its wheels, a fuel tank, two covered snowmobiles, a rack of drums, the stair's treads and door, a post with its rope), each with whatever the weather leaves on it. Stand at chest height and look down at the thing, the way a visitor does when they walk up to one. Write them down as `x,y,z,lx,ly,lz` in a list of their own next to `SHOTS` (a constant the page does not read), so every round renders the same six. Render them with `?shot=1&cam=…` ([section 2](#2-render-a-round)) and keep each one's name and number fixed across rounds, like the six.

What close-ups find that the six do not: one finish on everything; detail at the wrong size (anything bigger than real reads as clay); snow or dirt that sits *in* the surface instead of on it; a soft thing that is a rounded box. [solid-and-detailed.md](solid-and-detailed.md#what-each-thing-is-made-of) has the fixes.

### On the screen it is judged on, moving and stopped

The third pass at the second scene's materials, made because the objects still looked mushy, began with the paint again and found the fault somewhere else. What settled it was looking at frames drawn by the target machine's own GPU at the size its screen gets, with one layer switched off at a time ([fast.md](fast.md#frames-from-the-target-gpu)):

| Frame of the walk, tractor three metres off | Colour contrast left on its paint |
| --- | --- |
| nothing in the air (`?weather=air:0,snow:0,lensSnow:0,lensWater:0,lensDust:0`) | all of it |
| the air only switched off (`?weather=air:0`) | about three quarters |
| everything on | about a quarter |

So the air was taking the materials away before any of them could show, and two versions of work on paint, rubber and snow had been judged through it. The rules that came out of it:

- **Measure a patch, with each suspect off in turn.** The same rectangle of the same frame: its mean colour and how far its red is from its blue. A look says "pale"; the numbers say which layer.
- **Look moving and stopped.** `?shot=N` gives a frame the motion of a walking chest camera, blur included, which is right for judging footage and wrong for judging a material: a material is judged by someone stopped in front of a thing. `&still=1` is the stopped walker (no borrowed motion, the build-up settled).
- **Look at the size the screen gets.** At 960 × 540 in the cloud a material is a colour. A high-DPI laptop's screen got a 1798 × 1168 picture enlarged 1.68 times to its native resolution, with the lens enlarging the middle 1.87 times more; crops at full size from the target GPU show what that does to a scuff or a letter.
- **Compare the picture with the screen before anything else.** `study().size` against `innerWidth * devicePixelRatio`. A third fault the same day, lettering still blurred even close up, was answered twice in the lettering itself, a finer sheet and then shapes, before a crop from the target GPU showed all three looked alike: the picture was 1798 × 1168 on a high-DPI laptop screen at its native resolution, and a stretch of 1.68 makes any edge three pixels wide. `?fine=1.38` showed in one job what two rebuilds had not ([fast.md](fast.md#5-pixels)). Show such crops stretched to the screen's scale, old beside new, or the comparison flatters both.
- **Look at it old.** Every capture and every lookdev frame is taken in the first seconds of a page's life; a visitor leaves the page open and walks for minutes. `?t0=300` sets the place's clock five minutes on (and lets it run in a `?shot=N` frame). Whatever moves on its own is looked at that way, six frames in a row from a fixed camera: the third fault found in that scene by walking it, a mosaic on the flags, existed only on a page more than a few seconds old ([camera-body.md](camera-body.md#what-moves-on-its-own)).
- **Compare rounds at the same moments.** Frame N is drawn at 6 + 7.3 × (N − 1) seconds of the place's clock, whatever `PLACE.still` says (`still` is the poster moment, the frame the scene check's live step reads, so choose one with something near in the middle of the picture). `?t0=x` adds x and also the seconds the page has run before the frame is drawn (about 2 under `lookdev.mjs`), so `t0=0` is not the same as no `t0`. To put a round beside an earlier one, shoot both without `t0`: a texture round on a scene with a timed landing was once shot 4 s early that way, and the comparison showed a change of light that no edit had made.
- **Look at the frame the visitor gets, several in a row.** Every frame above is a capture: eight draws of the scene of its own, nothing owed to the frame before. The live page makes one draw a frame and builds on the last, and that frame had two faults no capture has, seen as near things that looked mushy with jagged edges that flashed: too few samples in the middle of the picture, and the air's grain dragged into the kept picture, new every frame ([camera-body.md](camera-body.md#what-only-a-live-frame-does)). `?capture=1&taa=1` is that frame under `seek`. Run up forty frames along the walk, keep eight in a row, and measure the jump between them ([fast.md](fast.md#frames-from-the-target-gpu)): a still cannot show what flashes, and a round of six stills had passed six times.
- **Keep the weather far and the things near.** In footage of a blizzard what is within a few metres is sharp and fully coloured, with streaks across it; the white takes things from about ten metres on. A scene where a thing three metres off is already a pale shape reads as soft, whatever its materials.

### A night lit only by what the walker carries

The forest's six frames and six close-ups were all taken with the headlamp on, and so were its eleven rounds. Most of the faults found on its preview (six rounds of notes in a day) were about states no frame showed: the lamp off, the tube down, a lamp across the valley, an animal at the edge of the beam. Where the only light is carried, render the same places in every state the walker can switch:

- **Lamp on and lamp off, and the seconds after each switch.** The exposure lags, so a switch is a few frames of change: with the lamp switched on the far lights dim, and after it is switched off they brighten and the surroundings slowly come into view. With the lamp off look up (the crowns must show against the stars), level (the floor stays black), at the farthest lamp and over the view.
- **The tube down, with the lamp off and on**, and every lamp in the place through it from far, middle, at it and under it: a lamp that is a dot to the camera can fill the eyepiece. Read both meters from `world.post.exposure` with `?dbg=1`.
- **The brightest lamp close up**, for anything the camera draws round it.
- **An animal at the edge of the beam and one in its middle**, for what shines back.
- **Darkness as a number.** Each lamp-off frame's mean, before and after a change: brightness is asked for in percent ([kit.md](kit.md#a-night-with-no-lamps-uneven-ground-a-headlamp-night-vision)).

`?lamp=0` opens with the lamp off, `?nvg=1` with the tube down, `?nvg=1&lamp=1` with both; `?evmax=` tries another ceiling.

## 2. Render a round

For a colour comparison add [`--swatches regions.json`](materials.md#measure-a-fixed-shot). Keep the view, time, light state and image size fixed across rounds. The same rendered pixels supply the measurements in `round.json`.

```bash
node <skill>/scripts/lookdev.mjs <slug> \
  --brief "a chest-mounted action camera, at <the place, the hour, the weather, what stands there>"
```

It opens each frame in a fresh headless page at `?capture=1&shot=N` and 960 × 540, seeks twice so the exposure settles, and saves `shot-N.png`, a contact sheet `sheet.jpg`, `critic-prompt.md` and `round.json` under `$FOV_OUT/<slug>/lookdev/rNN/` (a folder under the system temp folder when `FOV_OUT` is not set: point it at one that outlives the session). Rounds number themselves. Frames are working material: they never go into the repository.

**The round also walks the walk.** `walk.jpg` is twelve frames from the walker's own eye, evenly along the whole path (`--walk 20` for more, `--walk 0` for none; a round of chosen `--shots` leaves it out unless asked). The six frames are chosen places, and on one scene four of the six happened to fall in the few seconds its brightest lamp was on: the stretch between two lamps where the exposure opened and every window burned out, a flame that was a white rod from close by, a colour thrown over half the street were on none of them, and the first person to walk the scene saw all of it in a minute. Look at `walk.jpg` before the sheet.

For a scene with a line sketch ([sketch.md](sketch.md)), the round also lays the scene's own lines over each frame in cyan: `over-N.png` and `over-sheet.jpg`. The critic never sees those. Drawn from the same models through the same lens, the lines fall exactly on the rendered edges, so the light and the air can be judged against the drawing that was agreed.

A capture builds each frame from eight draws of the scene and owes nothing to the frame before, so the same code gives the same picture every round. In the cloud's software WebGL a frame takes 15 to 20 seconds and a round about two minutes; plan to look at something else meanwhile.

For the close-ups, one call each, from shot 1's moment:

```bash
node <skill>/scripts/lookdev.mjs <slug> --out <dir>/m3 --round 1 --shots 1 --query "cam=4.6,1.3,17.6,6.4,0.6,18.4"
```

Loop over your list (each call costs a frame plus the page's start), copy each `shot-1.png` out under the close-up's name, and keep them in the round's folder as `close-1.png` to `close-6.png` (each call writes `<dir>/m3/r01/shot-1.png`). `--query` takes other switches after an `&` (`cam=…&dbg=day`).

Useful variations: `--shots 2,4` for only those frames, `--query "dbg=day"` for the models in daylight ([solid-and-detailed.md](solid-and-detailed.md#7-look-at-it-in-daylight)), `--query "dbg=raw"` for the place without the camera body, `--query "weather=rain:0.3,wet:0.5"` to try other weather without editing `config.js`, `--out <dir>` to keep a side experiment out of the numbered rounds.

The script prints a warning when a shader failed to link or reads more than 16 textures. Treat that as a failed round whatever the frames look like ([fast.md](fast.md#2-sixteen-textures-a-shader)).

## 3. Look yourself first

Open the sheet, then any frame that looks odd at full size. Spend the critic on what you cannot see yourself. Things you can catch alone:

- a surface that is black or missing (a blocker bigger than its object, a face turned inside out, a material that failed to link);
- no shadow where there must be one, or a shadow with nothing to cast it;
- a lamp with no pool under it, or a pool with no lamp over it;
- an even grey fill (ambient too high), or rain visible against black (not the kit's rain, then);
- anything floating, sunk, or the wrong size against a door;
- stripes, rings or dots: look at `?dbg=raw` to learn whether the place or the camera makes them;
- on `walk.jpg`: a frame between two lamps with white holes in it (the lamps are too far apart, [light-air-water.md](light-air-water.md#1-one-list-of-lamps-for-everything)); a bright line or block that crosses what should hide it; a glow whose colour lies over half the street; a wall that meets the ground in a clean line ([solid-and-detailed.md](solid-and-detailed.md#what-years-of-use-look-like)).

**When the note is "it feels off", count.** Set six of the walker's frames beside six from a scene that reads as footage, at one size, and count four things: how near the nearest big thing is, how many times brighter the ground's brightest tenth is than its darkest, how much of the top third is near black, and how much of what is bright has no colour. A port that "felt a bit off" next to the storm-lit terminal was emptier (nothing within 8 m), its ground evenly lit (4 to 1 against 33 to 1), its sky pure black, and its brights all one grey-white: four things to fix, where the word had named none.

Look at the whole of every frame, not only at what the round changed. A bar of light running past the end of its wall was on two rounds of before-and-after sheets and went unseen, because those rounds were about walls and ground; the person the scene was for saw it at once.

To find which stage of the camera makes an artefact, switch stages off one at a time (`?taa=0`, `?grain=0`, the switches in [kit.md](kit.md#switches-in-the-address)). On the first scene, stripes where the ground met the distance were blamed on the rain for two rounds; they were the wet ground's reflection of the air, flipping row by row on a depth test.

## 4. The blind critic

Give the six images and the prompt to a reviewer who has never seen the code or the earlier rounds. A reviewer who knows how it was made forgives the right things.

In this project the critic is **a fresh agent, once a round**: its whole brief is `critic-prompt.md`, which lists the six image paths and the prompt below. It gets no code, no earlier critiques, no account of what changed. Save its answer as `critique.md` in the round's folder. This is the one place the skill asks for another agent by default, and it is a small call: six images in, 350 words out. It is not a code review. It sees nothing but the pictures, and whether a scene also gets a reviewer of its code is the project's skill procedure's decision, not this file's.

```
You are a cinematographer and VFX supervisor reviewing frames cold. Look at these six frames: <paths>.
They are meant to pass as real footage from <the camera> at <the place, the time, the weather, what is there>.
Do not guess how they were made and do not be polite. Name the 5 things that most give away that this is
computer generated, ranked worst first. For each: which frame(s), what exactly looks wrong, and what real
footage of this place and moment would show instead (concrete and physical: scale, light behaviour,
materials, camera behaviour, missing objects). Then give one realism score from 1 to 10 where 10 is
indistinguishable from real footage. Keep the whole answer under 350 words.
```

Once the close-ups exist, give the critic all twelve, the six frames and then the six close-ups, and say in the prompt what they are: after the brief, "Frames 7 to 12 are the wearer stopping a metre or two from things: <the six, in order>.", and before "Name the 5 things", "Look hardest at what each thing is made of: whether paint, bare metal, rubber, fabric, wood, plastic and the snow lying on and stuck to them read as those materials at arm's length." (`lookdev.mjs` writes the six-frame prompt; add the close-ups' paths and these two sentences to its `critic-prompt.md` by hand.) A round with close-ups finds more, so its score is not comparable with a round without them: on the second scene, rounds 1 to 6 scored 3 to 4 on six frames, and rounds 7 and 8 scored 3 with close-ups after the materials had been reworked. Start a new line in `critiques.md` saying where the close-ups came in.

Write the brief line the way a slate would: the device, the place, the hour, the weather, the main things in view. Do not say what you hope it looks like.

## 5. Fix the worst thing, at its physical cause

Fix the worst one or two things properly, not all five a little. Ask what the real place does that this one does not.

- "The lighting is flat" was never fixed by contrast. It was fixed by cutting the fill light and giving each mast head separately aimed floods with gaps between their pools.
- "The rain looks like an overlay" was not fixed by fewer streaks. It was fixed by lighting each streak only from the lamps that reach it.
- "The crane looks small" was not fixed by detail. It was fixed by real proportions and by framing it from far down the quay.

- "Near things are as grey as far ones" (the second scene, a whiteout) was not the snow on the paint and not the lens. Switching each suspect off and measuring a patch of the frame found it at once: the air was counting the snow within a few metres twice, as a veil and as the grains drawn one by one. A guess had cost a round before that.

- "The covers read as inflated pillows with camouflage snow" (the second scene: "cow-print camo" in round 7, "inflated rubber pillows" in round 8) was not the noise in the snow. It was the shape: a box with 22 cm round corners is a pillow whatever is painted on it, and its straps, built with `rbox`, came out as flat boards because `rbox` caps the radius at half the thinnest side. Tight corners, `strapOver`, and on cloth a thin windward coat fixed it ([solid-and-detailed.md](solid-and-detailed.md#what-each-thing-is-made-of)). It took three tries, judged in the close-ups alone: a fix that only a close-up can show needs no full round and no critic.

- Whether the snow should pile up (the second scene) was a question of physics, not of the frames: look it up before adding anything (see kit.md, "What snow does in a gale"). The first moats in front of things did not show at all; the tone curve's shoulder swallows a mark 10 % greyer than open snow, and the ground blizzard veils the rest. To tell "not there" from "too faint", stain the mark a loud colour through a channel the ground already draws (the stain channel) with the air thinned (`?weather=air:0.01`); once it is in the right place, it needs to be about a quarter darker than the open snow to show through the blizzard. Spindrift is white against white: a difference image of the same frame with and without it found where it shows.

- "The mycelium looks like neon tubing" (the mushroom wood's round 13) named a look, not a layer: the floor's glow had threads, cords and felt. Rendering that one frame twice from a copy of the scene (`lookdev.mjs --root <copy> --shots 2 --out <scratch>`), once without each, found the threads at once; the cords were innocent. Switch each suspect off in a copy and render the one frame: a minute, and no guessing.

- "It feels eerie" (the mushroom wood, asked to enchant, rounds 10 to 14) was not one fault. Night, fog, a mostly black frame and heavy noise read as a horror film to a cold eye whatever their colour; what helps is in [camera-body.md](camera-body.md#tuning-by-symptom), and what does not change (shapes that read as figures and lamp posts) was agreed in the drawing. Ask the critic the mood as its own question and record the answer; past that, the person who asked for the scene judges the mood on the screen.

- "Big soft halos read as damp fog" (a Mars city, rounds 1 to 8) was not the air. Thinning the air from 0.0005 to 0.00015, and then to nothing, and turning the bloom off left the veil as it was; `?glow=0` took it away at once. It is the soft glow every lit part wears (`uniforms.uGlow.value.x`, 1 unless the page says `?glow=`): the glow of the air round a lamp, but not tied to `WEATHER.air`. A flood bright enough keeps nearly the same halo at a tenth of that strength, since its edge is where the falloff meets black. Where the air is thin (a desert night, high mountains, Mars), set it in `buildPlace` (`if (!new URLSearchParams(location.search).has("glow")) uniforms.uGlow.value.x = 0;`) and keep the lens's bloom for what is left.

- Every brightness is judged against the meter. Take away a veil or dim a sign and the camera opens up to pull the frame's average back to `BODY.key`: what was right turns white again. In the Mars city the pad floods went from 120 to 50 lux to stop the steel ship clipping, and from 50 to 20 when the glow went. Change one ratio at a time and look at the frame again.

When the fix belongs to the machinery and the next scene would want it too, make it in the scene's copy and bring it back to `kit/` in the same pull request.

Write down what you changed, in a line or two, in the round's folder. When a later round gets worse, that list and the old frames are how you find out why.

## 6. Keep every round

`$FOV_OUT/<slug>/lookdev/` holds, for each round, the frames, the sheet, the prompt, the critique with its score, and the change list. Keep a running `critiques.md` beside them: one line a round with the score, the top giveaway and what was done about it.

Compare round 1 with the latest from time to time. Progress over a few rounds is easy to miss, and so is a slow drift somewhere nobody was looking.

These folders are also what the closing summary is written from: its process, its problems and its pictures ([tooling-and-release.md](tooling-and-release.md#6-the-process-summary-and-what-it-all-cost)).

## 7. What critics find, in the order they find it

These came up on the first scene, roughly in this order. The kit already answers the ones marked *kit*; they are listed so that when a critic names one again, you look for what the new place did to undo the answer.

| Giveaway | The physical fix |
| --- | --- |
| Rain is an overlay: the same streaks everywhere, even over black (*kit*) | Light each streak only by the lamps that reach it, almost all forward scatter, so rain shows where a lamp is behind it and vanishes against dark walls. Gusts make sheets: density from moving noise |
| Light has no source; an even grey fill (*kit*, and your lamp list) | No ambient fog. A weak hemisphere fill only. Lamps in candela with inverse-square falloff. A shadow of the big things for every lamp, so the gaps between them go black. A pattern per fitting so each head throws separate pools |
| Lamps are dots or rings (*kit*, and your modelling) | Model the head the way it is built. Add the glow of the wet air round each head and glare from the wet dome; no aperture stars (a chest camera has no iris) |
| The big thing reads as small | Real proportions, real construction (welded box legs, not tubes), small lamps along it that draw its outline against the cloud, and a frame from far enough away |
| Ground is dry and matte (*kit*) | A film of water nearly everywhere with patchy gloss, puddles in the low spots, reflections stretched downward and broken by the surface, raindrop crowns that only show in the reflections |
| Objects look like game assets | Real sizes; the construction a hand would find (bars, castings, hinges, bolts); codes in their real format; rust from the edges, repaint patches, grime darkening the edges and the foot |
| Not a real camera (*kit*) | Barrel distortion, 1/30 s blur, rolling-shutter skew, exposure that meters and lags, gain noise with blotchy colour, noise reduction smearing the shadows, a black level that crushes, water on the dome. A mount slightly below level |
| Stripes or arcs where the ground meets the distance (*kit*) | Not the rain: a tight depth test in the wet ground's reflection of the air. Find a camera artefact by switching stages off one at a time |
| Splashes as white rectangles, or a glittering band far away (*kit*) | A crown is a ring of droplets, drawn only within about 9 m; further out the broken reflections carry it |
| Floating props | Rest fallen things on the edge and the tip they would really rest on. Contact darkening under everything |
| By day everything within reach is pale and soft (found twice by walking it; critics said "washed out" in rounds 4 and 5 and it was only half fixed) (*kit*, `WEATHER.airNear`) | The air counted the flakes near the lens a second time, and its banks and sheets multiply to several times its nominal thickness there. The haze comes in over the first metres; fine shade in creases; paint that varies; sharpening that works against white ([kit.md](kit.md#daylight-an-overcast-and-snow), [solid-and-detailed.md](solid-and-detailed.md#in-flat-daylight)) |
| Edges crawl, far lamps shimmer (found by walking it, not by a critic: stills cannot show it) (*kit*) | The picture built up over frames; small lamps as patches on the picture ([camera-body.md](camera-body.md#smooth-edges-the-picture-is-built-up-over-frames)) |

## 8. What not to chase

- **Detail the frame cannot show.** At 960 × 540 after blur and noise reduction, nothing smaller than a few pixels registered with any critic. Spend on light and water first. (A visitor walking up to things is a different test, and that one does want detail: [solid-and-detailed.md](solid-and-detailed.md). The close-ups in [section 1](#six-close-ups-for-what-things-are-made-of) are that test, put before the critic.)
- **Critics who contradict each other.** One round asked for more fisheye, the next said the bent stacks looked fake. Keep the camera physically right and move on.
- **Fixing a frame instead of the place.** If frame 4 looks wrong, walk to it in the page and see why from a few metres either side.
- **The score.** It is a thermometer. On the first scene it read 2 for rounds 4 to 7, 3 for rounds 8 to 21 and 4 for the last two, while the picture changed out of recognition. A blind critic asked to find five faults finds five. What moves is which faults.

## 9. When to stop

Stills and critics judge light, air, water and the camera. They cannot judge what five minutes of walking found: things the walker could pass through, models that failed at arm's length, and a frame rate. So the loop ends in two steps.

1. Stop the rounds at the number agreed at the brief (`ASKED.rounds`, about ten), or sooner when two in a row name nothing that is both physical and new, or when the top giveaway is something a still cannot settle (motion, sound, how it feels to walk). `lookdev.mjs` refuses a round past the agreed number: show the last round to whoever wants the scene, and go on only if they say so (`--more "their words"`, kept in that round's `round.json`).
2. Then do what no critic does: walk the whole place in the page yourself, stopping a metre from each kind of thing, run `check-scene.mjs`, and measure on the target machine ([fast.md](fast.md#8-timing-on-the-target-machine)).

When the person who asked changes the look itself after the rounds have settled (the mushroom wood: blue instead of green, and not frightening, after round 8), the new look is new rounds. Rounds past the agreed number go on with their words, recorded in each round (`--more`), and the brief the critic reads changes with the look.

How many rounds a scene needs: the first scene went round twenty-three times before most of what it found went into the kit; on the kit, the snow scene took eight and the forest eleven. About ten is the suggestion at the brief. Record each scene's count in [scenes.md](scenes.md), so the next brief can plan by it.
