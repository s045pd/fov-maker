<!-- Powered by https://skillbay.dev -->

# The camera body

Every scene in this series is shown through one device: a small waterproof action cam strapped to the chest of someone walking the place. Everything after the scene is drawn is that camera. Get it right and the viewer stops asking whether the place is real, because they are busy believing the camera. Get it wrong (a perfect lens, steady exposure, clean blacks) and the best lighting still reads as a game.

The body is the series' signature, and the kit ships it finished (`post.js`, `player.js`, tuned through `BODY` in `config.js`). This file is for the three times you need to understand it: when a frame looks wrong and you must decide whether the scene or the camera is at fault, when a place needs a number turned, and when someone asks for a different device.

## Contents

1. [The chain, in order](#the-chain-in-order)
2. [Smooth edges: the picture is built up over frames](#smooth-edges-the-picture-is-built-up-over-frames)
3. [What only a live frame does](#what-only-a-live-frame-does)
4. [Three things stay out of the build-up](#three-things-stay-out-of-the-build-up)
5. [What moves on its own](#what-moves-on-its-own)
6. [Movement](#movement)
7. [The numbers in `BODY`](#the-numbers-in-body)
8. [Tuning by symptom](#tuning-by-symptom)
9. [A different device](#a-different-device)
10. [In a headset the eyes are the camera](#in-a-headset-the-eyes-are-the-camera)

## The chain, in order

1. **The scene** into a float target, multisampled on the high tier and shifted by part of a pixel, a different part each frame. The rain is not in it.
2. **Light in the air** at half size (see [light-air-water.md](light-air-water.md)), laid over the scene by how much each pixel's sight line lets through.
3. **Barrel distortion and the build-up.** The scene is 104 degrees tall before distortion, bent with `k = 0.85` and zoomed so the corners fill. Verticals curve toward the edges. The same pass adds this frame to the picture kept from the frames before.
4. **Rain and small lamps, straight onto the picture.** Streaks, splashes and roof streams are drawn through the lens formula at the picture's own sharpness and tested against the scene's depth. Lamps a few pixels across are drawn here too, each as a soft patch of light.
5. **Rolling shutter.** Rows are read top to bottom over about 1/30 s, so a turning camera skews verticals.
6. **Water on the dome.** Two layers of beads in a grid of cells, more of them toward the top. A bead is far out of focus: inside it the picture is a blurred, bent, upside-down copy, and it catches glare from the lamps round it. Thin runs streak down where beads slid. By day in snow (`WEATHER.lensSnow`) the dome is colder at its rim than in its middle: beads near the windward rim freeze white and ragged, snow packs onto that rim in a soft lump that builds for about a minute and is shed by a gust, and dry snow bounces off the rest. Its brightness is the overcast's (`DAY_AIR`), slightly greyer where it is thick; it is never sharp.
7. **Colour fringing**, growing toward the edges.
8. **Motion blur** over a 1/30 s shutter, from the camera's movement since the last frame, with eight jittered taps so it is a smear and not a row of ghosts.
9. **Bloom and glare.** Six levels of bloom, a wide veil that grows with the water on the dome, short vertical streaks from the wet film. Six-point stars on the brightest lamps are off by default (`stars: 0`): a chest camera has no iris to draw them, and a reviewer who saw six rays round a lamp read the frame as fake.
10. **Auto-exposure.** The frame is metered from a small bloom level and exposure follows it with a lag, toward a dark night grey (`BODY.key`). Walking from the dark into a lit patch overexposes for a moment, then settles.
11. **Sensor noise and noise reduction.** Grain, blotchy colour noise in 2 × 2 blocks, both rising with the gain. In the darkest areas noise reduction smears the picture toward a blurred copy: the waxy shadows of a small sensor at night.
12. **Tone and colour.** A filmic curve, in-camera sharpening held off beside blown-out pixels (by day the limit sits at white itself: held off beside anything bright, as at night, nothing in a whiteout was ever sharpened), a tint in the shadows, a little saturation, a black level that crushes the deepest shadows, darker corners.

`?dbg=raw` skips all twelve. When a frame shows something odd (stripes, rings, flicker), look at it raw first: if it is still there, it is the scene.

## Smooth edges: the picture is built up over frames

Stepped edges were the first fault found after the first release. The cause is the lens. A wide lens bent this hard shows the middle of the picture about twice the size of the scene behind it (2.11 times at 16:9, `lensFill` in `engine.js`). A scene drawn once a frame, even four times multisampled, is soft and stepped exactly where people look. Drawing the scene twice as large would fix it and cost four times the frame.

What the kit does costs about one millisecond on a laptop:

- **Shift each frame.** The scene is drawn at the next of sixteen offsets inside a pixel (`shakeOffsets`) by nudging two terms of the projection matrix. The camera has not moved, so everything worked out from world positions is unaffected.
- **Add it up on the lens's side.** A pass at the picture's size finds, for each pixel, where the lens looks in the scene, takes the nine scene pixels round that spot and weights each by how near its true centre falls. It blends the result with the picture kept from earlier frames (nine parts in ten are the old picture), found by projecting the pixel's world position back into the previous frame.
- **Keep the old picture honest.** It is read with a sharp filter, so walking does not blur it a little more every frame, and clamped to the range of the nine new samples plus a little slack, so nothing that has left the frame lingers. A jump of the camera starts the picture again.
- **Weigh highlights down first.** Samples are averaged as `c / (1 + k · brightness)` and expanded afterwards. Otherwise one wet glint a thousand times brighter than its neighbours owns the average and the pixel flickers.
- **A capture owes nothing to the frame before.** `?capture=1` draws the scene eight times per frame at a fixed pattern of offsets and builds the frame from those alone. The same time always gives the same picture, and a video can be rendered out of order.

Dynamic resolution changes the size of the scene only. The picture keeps its size and the build-up fills in what a smaller scene leaves out, down to a scene 0.7 times the picture's size. Below that, sixteen offsets no longer cover a picture pixel while walking and the frames show as a grid of dots, so the picture shrinks along ([fast.md](fast.md#5-pixels)).

## What only a live frame does

A capture makes eight draws of the scene for every frame. A visitor's page makes one and leans on the frames before, and two things were wrong with that frame for six versions of the second scene before anyone saw them: looked at close up, the picture was mushy and stepped edges flashed in it, so it no longer passed for real. Neither shows in a capture, a lookdev frame or a still. Both are switched on only where a frame is one draw added to the frames before (`SUB === 1 && KEEP > 0`), so a captured frame is the same to the last bit as before they existed.

- **The middle is drawn a second time** (`FOVEA` in `post.js`, the high tier). The lens shows the middle of the scene 1.87 times enlarged, so with the scene a step under the picture's size the middle of the picture had 0.46 of a scene pixel for each of its own, and sixteen shifted frames cannot fill that in while the camera moves. The scene is drawn again through the same camera with its sides pulled in (`narrowed` in `engine.js`): 0.38 of the picture's height up and 0.48 across from the centre, at 0.85 of a scene pixel for a picture pixel (`MIDDLE`, `middleDrawing`), with its own shift, depth and fine shade. The build-up takes its nine samples from this drawing inside the rim and from the wide one outside, mixed over the last quarter of the reach along a box with rounded corners; depths come from the finer drawing wherever any of it is used. Sharpness then falls away from the middle the way a lens's does and there is no seam to look for. Everything that is not the picture's own pixels (the air, the glow, the meter, the small lamps' table, the snow's depth test) still reads the wide drawing. On a high-DPI laptop at its native resolution the middle's drawing is 1150 × 850 for a 1798 × 1168 picture, and a walk's middle kept 91% of the edge strength of a frame of sixteen draws at twice the size, against 85% without (air and flakes off). It costs 3 ms in the open and 4.5 ms close to a building, where every pixel of it is paint: [fast.md](fast.md#5-pixels) has what was tried and how the governor treats it.
- **The air's grain is kept out of the old picture's range** (`AIRBOX`, by day). The fog pass is half the scene's size and marched with a new jitter per pixel and frame, which is right: averaged over frames it is smooth. But the build-up clamps the old picture to the range of this frame's nine samples, and all nine have this frame's fog in front of them, so the range moved with the noise and the old picture was dragged after it every frame. What reached the screen was the fog's grain at full strength: soft blobs about four picture pixels across (seven on a high-DPI screen), new each frame, over everything more than a few metres off. On a walk it reads as mush that flashes. The fix is in the same pass: take the nearest sample, put it under the air as it is three fog texels away on four sides, and widen the range by how far that moved it. The average then holds. The jump from frame to frame in the middle of a walk fell by 65%, and by 22% standing a metre from a vehicle, for a tenth of a millisecond. A stratified march and a jitter that walks by the golden ratio were tried in its place and changed nothing measurable; a narrower sharpening inside the middle lost punch. It is on by day only because that is where it was measured: a night scene's air has not been looked at this way.

- **The picture is built nearer the screen's pixels** (`PICTURE` in `engine.js`, since the second scene's 1.0.7). The build-up can fill a picture finer than the usual size over a few frames, the way it fills the lens's enlargement, and with the middle's own drawing under it the middle has the samples to do it; so on a screen with more pixels than the picture, the picture alone grows (to 3.7 million on a high-DPI laptop, from 2.1), while the scene's two drawings, the rain, the snow and the lamps stay as they were or lighter. It needs one care: the wide drawing's samples keep the reach they have at the usual size (`uSharp`), or the ring outside the middle is a screen of dots. A capture has no middle of its own, so its picture is never finer and does not change by a bit. What it costs and what pays for it: [fast.md](fast.md#5-pixels).

How to see either: `?capture=1&taa=1&quality=high` is the live frame under `seek`; `&fovea=0` and `&airbox=0` switch them off one at a time; `&fine=1` is the picture at the usual size; `study()` reports `middleSize`, `fine` and `airKept`. Take eight frames in a row and measure the mean of |f(i−1) − 2 f(i) + f(i+1)| over a crop of the middle, with the grain and the flakes off: on a high-DPI laptop the old walk scored 6.5 and the new one 2.3, and standing still 1.9 and 1.4.

## Three things stay out of the build-up

This is the part a new scene can break, so it is worth knowing.

- **Rain, and anything thin and fast.** A streak crosses many pixels a frame. Kept nine parts in ten, it turns into a row of ghosts. Rain, splashes and streams go into their own target after the build-up (the `drops` scene `buildPlace` receives). Anything else thin and fast that a place adds (sparks, blown litter, snow, insects round a lamp) belongs there too, drawn the way `rain.js` draws: through the lens formula in the vertex shader, tested against `tSceneDepth`.
- **Small lamps.** A lamp head a pixel wide and hundreds of times brighter than white is hit by one shifted frame in sixteen and missed by the rest. No weighting keeps it steady: it shimmers, and a row of far lamps breaks into crawling fragments. So a lit part whose short side is under four scene pixels (fading into ordinary geometry by nine) is not drawn into the scene at all. It becomes a patch on the picture worked out by formula, a soft spot in the bloom's first level, and a row in a small table of how much of it shows past whatever stands in front. All of that happens by itself for any bucket whose material is `lampMaterial`. What you must do is use it: **everything that glows is `lampMaterial`**, never a bright `MeshBasicMaterial` or an emissive standard material.
- **The camera's own grain** is added after. (The fog's jitter is not: the air is put in front of each sample before the build-up, which is what lets frames average it, and what went wrong with it by day is under [what only a live frame does](#what-only-a-live-frame-does).)

Traps met while building this, so nobody meets them twice:

- A dark dotted ring round lamp heads was the sharpening pass beside blown-out pixels, not the build-up.
- The body's pose and the exposure depend on the frames before. Compare two builds only after the same sequence: open each fresh, seek the same times in the same order.
- Do not tune a lamp's glow by a brightness profile that includes the lamp's own image. Doubling the glow to "match" made near lamps more than twice as large. The glow stays at what the scene would have handed the bloom.

## What moves on its own

The build-up finds where a spot was a frame ago from the depth and the camera's own movement. A flag, a loose tarp, a swinging sign or cups spinning on a mast is not where that says, so the old picture there is of another part of it or of what was behind it. The neighbours' range throws most of that away, and what is left is one frame's samples: one a scene pixel, which the lens shows two picture pixels apart at the centre, each weighed as if later frames would fill the gaps. They never do. The thing is drawn in blocks two pixels wide whose edges crawl, and the sharpening draws a dark line round them. On whiteout-polar-station it read as a mosaic.

Three rules, all in the kit. A scene that adds anything that flaps, spins or swings needs all three:

1. **Its pace comes from how far it has got, never from the clock times its speed.** A flag that goes faster in a gust is drawn from the running sum of that speed: `base * time + extra * gusts().sum(time)` (`engine.js`; an exact integral, so any moment can still be drawn on its own and a capture repeats). Written as `time * (base + extra * gust)` it reads the same for a few seconds, then jumps by (the page's age) × (how fast the speed is changing) on every frame: 1.3 rad a frame a minute after the page opened, 2.7 after two, where 0.23 was meant. The thing is then a different shape in every frame and nothing below can help. No capture and no lookdev frame is ever taken that late, so it went out in four releases of whiteout-polar-station, in its flags and in its anemometer cups. `check-scene.mjs` now looks (its `pace` check, an hour after opening).
2. **A mesh bent in its vertex shader is painted as it hangs at rest**: `paintMaterial({ bent: true })`. The finish and the snow then read the rest position and the rest facing. Read where the bent surface is, the creases swim through the cloth, and the side each pattern is projected from, and the snow the wind packs onto whatever turns into it, flip from one face of the mesh to the next: patches the size of a mesh face that change several times a second. Put all of the movement in the vertex shader (a swing too), so the mesh itself never turns.
3. **The place lists it**: `movers: [[x, y, z, reach in metres], ...]` in what `buildPlace` returns, at most twelve. Within reach of one (all of the effect inside three quarters of the reach) this frame's samples are spread as wide as they stand apart, which draws the thing smooth and a little soft, as a thing in motion is; the old picture counts for a third; and by day the fine shade is left off (a thin sheet has no hollows, only folds the taps see as noise that nothing then averages). A captured frame is built from its own draws and keeps every sample. Cost on an Apple-silicon laptop: about 0.1 ms a frame for ten movers. Lookdev: `?movers=0` switches it off, `?mkeep=` sets the old picture's share (0.35), `?msig=` the spread in scene pixels (0.5).

How it was found, and how to look at the next one: one fixed camera three metres from the thing, the live path at the size a high-DPI laptop's screen gets, six frames in a row, and the page's clock set to a few seconds, a minute, two and five (`?capture=1&shot=4&cam=...&taa=1&scale=0.85&t0=280`; `?t0=N` moves the place's clock N seconds on and lets it run in a lookdev frame, which otherwise holds one moment). Then each stage off in turn. Fetch such frames as PNG: a JPEG halves the colour's detail and draws its own blocks on red against white.

The `pace` part of `check-scene.mjs` does the same from above each mover, an hour into the page's life, at three moments: a hundredth of a frame's time must change the thing under a fifth as much as a whole frame's does, after taking off what two draws of one moment differ by (thin lattice against the sky is never drawn twice alike). Honest motion measured 0.002 to 0.04 here and the fault 0.42 to 0.98. Its first version compared a tenth of a frame and let a flag with the fault through (0.29 against a line of 0.6) while honest cups read 0.47: a new check is finished only when it has failed on a copy with the fault put back.

## Movement

`player.js` walks the body and the camera rides on it: a step bounce, a sway that follows the step, a lean into the wind, buffeting in the gusts, a roll that never sits level. A chest mount turns with the torso, not the head, so looking round turns the body, slowly, with the camera a little behind (`BODY.lag`).

It sits slightly below level and cannot tip back far (`BODY.pitch`), because a torso does not. **A camera that looks up at a lamp from 1.4 m reads as knee height to every viewer.** Frame tall things from a distance. The check refuses a fixed frame that tips further than the mount can.

Fixed lookdev frames borrow the motion of a walking chest mount (about 25 degrees a second of sway), so their blur and skew match the moving page.

## The numbers in `BODY`

| Key | On screen | Leave it unless |
| --- | --- | --- |
| `fov`, `lens` | how wide, how bent | the device changes. Critics ask for more fisheye one round and complain of bent walls the next: keep it constant |
| `eye`, `pitch`, `lag` | height, how far it tips, how it trails a turn | the mount changes |
| `walk`, `run` | metres a second | the wearer changes (wading, climbing gear, a child) |
| `key` | how bright the meter makes the frame. 0.03 is a dark floodlit night, the first scene's; a lit street or a shopfront wants more (try 0.05 to 0.1 and judge it in a lookdev round) | the place is plainly brighter or darker than a floodlit yard |
| `meter` | 0 averages the log of each pixel (a place full of lamps), 1 the plain mean (one lamp in the dark: with the log average a mostly black frame opens the camera all the way and the lamp's pool blows out) | the only light is one the walker carries |
| `evMax` | the most the camera opens up, in stops (kit 5.5). A lit place never reaches it; with the walker's lamp off it decides what shows. Darken what should be dark at its light first (the forest's floor under the canopy), then set this: the forest's is 4.88 | the place has no lamps of its own ([kit.md](kit.md#a-night-with-no-lamps-uneven-ground-a-headlamp-night-vision)) |
| `evMin` | the least light the camera can let in, in stops (kit: -8 at night, -14 by day, -17 in sunlight, where it never binds). A small camera with a fixed aperture runs out of shutter a stop or two under a sunlit scene; set it there and anything far brighter burns the picture out instead of being metered down to grey | something in the place outshines the sun ([kit.md](kit.md#scenejs)) |
| `adapt` | seconds to open up in the dark, and to stop down for a lamp (until 2026-12-03 `post.js` used them the wrong way round: a frame that grew brighter took the slow one) | never, in practice |
| `white`, `lift` | where highlights clip, gain before the curve | lamps clip too early or the frame is thin |
| `bloom`, `stars`, `fringe` | glow, aperture stars, colour fringes | the air is dry and clear (less bloom) |
| `grain`, `sharpen`, `black`, `corners` | the sensor | the place is bright enough that a real sensor would be cleaner (lower `grain`) |
| `shadows`, `saturation` | what mixed lamp colours do to the shadows | the lamps are all one colour |
| `shutter`, `rolling` | blur and skew | never, in practice |

`WEATHER.lensWater` belongs here in spirit: 0 for a dry night, 0.3 for drizzle, 0.8 for driving rain. `WEATHER.lensDust` is a dry, dusty place's: a skin of dust on the dome throws a little of every lamp over the picture round it, and the grains and wipe marks show as soft discs and smears only where a lamp is near them (0.5 in a dust storm; 0, the sample's, on a clean dome). It is added after the exposure, from the glare, so it never shows in the dark.

## Tuning by symptom

- **It looks like a game.** Check the black level, the noise in the shadows and the exposure lag first. Then check that nothing is lit from nowhere ([light-air-water.md](light-air-water.md)).
- **It looks like a phone filter.** The lens water or the glare is too strong, or the beads are too sharp. Beads are soft blobs you notice over lamps, not marbles.
- **A dry place looks rendered: every lamp sits in clean black.** A real dome out of doors is never clean. `WEATHER.lensDust`, kept low enough that nobody sees discs until a lamp is close.
- **The exposure pumps from one lamp's pool to the next.** The meter averages logarithms, so a frame that is mostly pure black drives it to its limit. Cure it in the black (a sky and air that are lit, [light-air-water.md](light-air-water.md#8-the-sky-and-the-little-light-from-everywhere)), not at the lamps.
- **Edges crawl while walking.** Something bright and thin is in the scene instead of in `drops`, or something glowing is not `lampMaterial`.
- **Near things are mushy and the whole middle flashes while walking**, by day, with nothing thin or glowing to blame: the air's grain in the kept picture, or the middle short of samples ([what only a live frame does](#what-only-a-live-frame-does)). Check `study().airKept` and `middleSize` on the page as a visitor gets it, not in a capture.
- **Something that moves is a patchwork of blocks**, or flashes in patches, or gets worse the longer the page is open: [what moves on its own](#what-moves-on-its-own). Look at it with `?t0=300`.
- **A far row of lamps flickers.** Same cause: not `lampMaterial`, or a lamp's glass was merged with its housing in one part (a part is whatever geometry shares corners; keep glass a separate box).
- **A white fleck, or a black hole, that the bloom spreads.** A NaN from one pixel: the build-up keeps it and every blur passes it on. The forest's was a `normalize()` of a zero vector in a bump block of the canopy. Guard every normalise of something that can be zero, as the kit's `materials.js` does: `if (dot(n, n) > 1e-24) normal = normalize(n);`, and any division by a length or a sum.
- **The whole frame wears one colour**, a sheet over everything: something faint that covers most of the frame (a glowing floor, a fill from below) has pulled the average meter open. The meter takes the plain average, so a floor glowing 0.03 cd/m² everywhere is most of what it sees. Make the wide thing fainter and patchier, not the meter different.
- **A magenta (or any) cast over the black**, and a faint coloured light that cannot be seen: the colour blotches (`blotch`) are too strong. At 2.6, and still at 1.3, they cast the near black magenta and hid a floor's faint violet; at 0.6 the black is neutral and the violet shows.
- **It is meant to enchant, and every critic says eerie.** Night, fog, a mostly black frame and heavy noise read as a horror film to a cold eye, whatever the colour. What moved it: a `key` a little brighter (0.024 to 0.036, `evMax` 3.4 to 3.8), `grain` 1.3 to 1.0, colour blotches down, a faint fill so shapes hold between the glows, and no screaming animal in the sound. Shapes that read as figures and lamp posts stay: they were agreed in the drawing.
- **Do not add the wearer's jacket or chest to the bottom of the frame.** Every critic read it as a car bonnet and the footage as a dashcam.
- **Do not add an overlay that names the device** (a recording dot, a timestamp, "BODYCAM"). The first scene's references used one; this series does not copy it.

## A different device

Only the chest-strapped action cam has been built and judged. The numbers give untried starting points for near relatives: a helmet cam would be `eye` about 1.7 with a shorter `lag` and a wider `pitch`; a phone held up, `lens` near 0.15, `fov` about 70 and no dome water. Neither has been through a lookdev round, so treat the first frames as round one. Anything further (a doorbell camera, a dashcam with a bonnet, CCTV with a timestamp, a camcorder with tape noise) is a new body: its own rounds against real footage of that device, its own entry in this file, and a decision first that the series should change device at all, because the series is this lens.

## In a headset the eyes are the camera

Every part of the body is a camera's fault, and in a headset it would be a fault of the visitor's own eyes: a bent picture that swims as the head turns, grain, drops on a dome in front of the eyes, a bob the legs did not make. So a headset draws none of it. What crosses over is what the body does to light rather than to the picture: the tone curve (to `BODY.white`, with the shadows' drift, the saturation, the black level and the dither) and the exposure, metered from what the head faces and lagging as on the page, so walking out of a pool of light into the dark still takes a moment to open up. A number turned in `BODY` turns in the headset too, except `lens`, `fov`, `grain`, the dome and the movement, which are the page's alone. [vr.md](vr.md#2-what-a-headset-draws-and-what-it-leaves-out) has how.
