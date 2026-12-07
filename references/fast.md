<!-- Powered by https://skillbay.dev -->

# Fast on the machine people actually use

The third fault found in the first scene, once it ran on a real laptop and not in the cloud, was that it stuttered. It took about 50 ms a frame at 1920 × 1080 on an Apple-silicon laptop in a Chromium browser, and on Apple GPUs it drew neither its containers nor its ground. Every cloud check had passed. It now takes 14 to 16 ms on a first visit with far more detailed models, and nothing in the picture was removed to get there.

The kit carries everything that got it there. This file is for knowing what a new place can undo, and how to measure, because **the cloud cannot tell you**: the container draws WebGL on the CPU, where nothing below shows up.

One honest limit: the figures here are the first scene's, measured on that laptop, unless a paragraph names the whiteout or the forest. The kit's own sample has only been run in the cloud's software WebGL. Measure each new scene on the target machine before calling it done ([section 8](#8-timing-on-the-target-machine)).

## Contents

1. [Measure a pass, not a feeling](#1-measure-a-pass-not-a-feeling)
2. [Sixteen textures a shader](#2-sixteen-textures-a-shader)
3. [The shader that is slow only the first time](#3-the-shader-that-is-slow-only-the-first-time)
4. [Move the work out of the frame](#4-move-the-work-out-of-the-frame)
5. [Pixels](#5-pixels)
   - [5b. Pace: sixty at most](#5b-pace-sixty-at-most)
6. [Triangles](#6-triangles)
7. [What a new place can break](#7-what-a-new-place-can-break)
8. [Timing on the target machine](#8-timing-on-the-target-machine)
9. [What was not worth doing](#9-what-was-not-worth-doing)
10. [In a headset](#10-in-a-headset)

## 1. Measure a pass, not a feeling

A frame-rate counter says that it is slow. It does not say what is slow, and a browser's frame times are full of things that are not yours. Time the frame by hand, in the page, at `?capture=1&taa=1&dbg=1` (`taa=1` makes a capture draw the scene once a frame, as the live page does; without it a captured frame is eight draws):

```js
const { renderer } = window.__fv, gl = renderer.getContext(), px = new Uint8Array(4);
let t = 6;
function frame() {
  window.__SKILLBAY__.seek((t += 1 / 30)); // draw one frame of the walk
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // wait until the GPU has really finished it
}
const a = performance.now(); frame(); console.log(performance.now() - a);
```

`gl.finish()` does not wait in Chromium. Reading one pixel back does.

Four rules made the numbers trustworthy:

1. **The cost of one pass: draw it again.** Wrap `renderer.render` so the n-th call of a frame runs K times, and divide the extra time by K − 1. Skipping a pass does not work: the passes after it read stale or empty targets and cost something else.
2. **Compare variants frame by frame.** Run A, B, A, B and take the minimum of ten or twenty each. Ten of A and then ten of B drifts by milliseconds as the laptop warms or another tab wakes.
3. **Swap one thing.** To test a cheaper shader, swap the material of that one pass and leave the rest.
4. **Reload before believing a new shader** (section 3).

Two more ways to find the dear part, from the third scene (a forest, 2026-12-03), where no one pass stood out because the scene itself was most of the frame:

- **Take a group away, or swap it for a plain material, and time the frame.** Hide the leaves, the bark, the ground's cover, the terrain, what people made, one at a time, interleaved with the whole frame. Hiding changes what is behind (the ground under the leaves gets shaded instead), so confirm a big number by giving that group a plain `MeshStandardMaterial` instead: the forest floor was 29.5 against 22.5 ms that way, its patterns and not its triangles.
- **GPU timer queries work on the Apple-silicon laptop** (`EXT_disjoint_timer_query_webgl2` in Chromium there). A result can only be read once the event loop has turned, so begin and end round each `renderer.render` of a frame, keep the queries, and read them in a later call. Each query costs something of its own: the seventeen small passes read 75 ms a frame between them inside a 31 ms frame. Use them to rank the big draws (the wide scene 17 ms, the middle 7.5), never to add up a frame.

Where the first scene's 15 ms went on the Apple-silicon laptop at 1920 × 1080, high tier: the scene (four times multisampled) 8.9 ms, the ground mirror 1.85, the air 1.05, the camera pass 0.87, the seventeen small passes 2 to 3 between them. The build-up over frames, the rain's own target and the small-lamp patches added under a millisecond together. As a rule of thumb on that machine: about 5 ms per megapixel of scene, 0.9 ms per megapixel of picture, and 6.8 ms whatever the size.

## 2. Sixteen textures a shader

WebGL promises a fragment shader only 16 texture units, and Apple's GPUs and most phones give exactly 16. A desktop card gives 32, and so does the software WebGL every headless check runs on. A shader that reads 17 textures works everywhere you test and fails to link on a MacBook: **the material is simply not drawn, and nothing on screen says why.** The first scene's ground asked for 18 and its containers for 17, so on a Mac the page showed lamps, rain and fog over nothing.

three.js spends units quickly: one per shadow map, one per spot light `map`, the environment map, your own. What keeps every kit program at 12 or fewer:

- No spot carries a `map`. One shared pattern texture serves every `"pools"` head, and beams are closed form ([light-air-water.md](light-air-water.md#2-what-each-fitting-throws)).
- Ten lamps' baked shadows live in three textures, four lamps to a texture, one per channel.
- Real shadow maps for three lamps only (one on the low tier).

The guard: `study().gl` reports `{ units, programs, failed, samplers }` (units this GPU has, programs built, programs that failed to link, the most textures any one reads), and `check-scene.mjs` asserts `failed === 0` and `samplers <= 16`. Every texture you add to a material moves that number. Check it after adding one.

## 3. The shader that is slow only the first time

The strangest finding and the largest. In Chromium on a Mac, WebGL runs through ANGLE on Metal, and a program linked from source there ran about four times slower in full-screen passes than the very same program on the next visit, when Chromium hands it back from its program cache:

| Apple-silicon laptop, 1920 × 1080 | Whole frame | Air | Camera pass | Scene |
| --- | --- | --- | --- | --- |
| Shaders new to the cache | 19.6 ms | 3.6 | 2.8 | 8.9 |
| The same build on a second visit | 14.9 ms | 1.07 | 0.85 | 8.9 |
| New to the cache, built twice at load | 15.3 ms | 1.0 | 0.77 | 8.75 |

The evidence that it is the cache and not the shader: adding one comment line to cached text made it slow again; reloading made it fast; compiling the same source a second time in the same page, after disposing the first program, was fast at once.

It matters twice. A visitor's first visit, the one that decides whether they stay, is the slow one. And every time you edit a shader and measure it, you measure the penalty, so a real improvement can look like a regression (it did, for an afternoon).

The kit's fix costs about 0.2 s at load (`relinkShaders` in `main.js`): draw once with culling off so every program is built, dispose every material, draw again. It runs only where the effect was measured (`linksFasterTwice` in `quality.js`: the renderer string says ANGLE on Metal). `?relink=0` and `?relink=1` force it; `?cold=<any word>` appends that word as a comment to every shader, so nothing comes from the cache and a true first visit can be measured again and again.

A material you create after the page is ready misses that second build. Create every material inside `buildPlace`.

## 4. Move the work out of the frame

Most of what a night place computes never changes: the lamps do not move and neither do the buildings. Each of these was the dearest pass when it was moved.

| What was slow | Why | What the kit reads instead |
| --- | --- | --- |
| Shadows: a ray marched toward each of ten lamps in every material | 16 steps × 10 lamps a pixel | Maps baked at load: each blocker is a box, so its shadow is exact geometry drawn top-down once |
| Lamps that give nothing | three.js runs the whole surface model for every spot, lit or not | A lamp behind the surface, outside its cone or cut off by a blocker is skipped before the surface model |
| Air: every lamp's cone, pattern and shadow at every step of every sight line | 28 steps × 10 lamps | Light baked into a 3D texture at 1 to 1.5 m a cell: one lookup a step, 16 steps, packed floats, a mip chain for far samples |
| Noise in the air | eight hashes a sample | A small noise texture; the sampler's filtering interpolates |
| The ground | forty-odd rounds of noise a pixel | Two textures drawn at load: where water, oil and patches lie, and a repeating grain tile. 3.8 ms became 2.2 |
| Stars, lens water, air smoothing | dozens of lookups a pixel at full size | Small passes at a quarter or half size, read once |

Two rules when you bake something of your own:

- **Bake with the same function the shader used**, so nothing moves: the puddles stay where they were. Then compare frames before and after.
- **A table must not look soft or stepped near the camera.** Add detail computed in the shader there and fade it with distance, or raise the table's resolution. These tables are filled by code at load; none is an image file.

On the first scene, far container walls were also swapped for flat panels whose shader draws what the corrugation would show from that angle: 350 strips each thinner than a pixel cost a pixel's shading once per triangle that touches it. If a place has fine repeated relief seen from far away (louvres, cladding, fencing, grilles), expect the same and solve it the same way.

## 5. Pixels

The cost of a frame follows the pixel count, and what the screen stretches is the picture. The target screens were a large ultrawide and a high-DPI laptop's own panel at its native resolution.

This section used to open with "a camera body this soft gains nothing past about two megapixels". It was tested on the second scene, when its near things were found mushy, and it held that morning and not that evening; both tests are kept because the difference between them is the lesson. On a high-DPI laptop's screen the page draws a 1798 × 1168 picture and enlarges it 1.68 times. The picture was tried at 2185 × 1419, 2494 × 1620 and the screen's full native resolution, each with the scene sized to cost the same 13.5 to 13.9 ms: in a walk the four could not be told apart at full size, and stopped the largest was only a little crisper. The reason is the lens: it shows the middle of the scene 1.87 times enlarged (`fv_lensN`), so the middle of the picture gets about a quarter of the screen's sharpness whatever the picture's size, and only four times the scene's pixels would change that. What had made it soft was the air and the materials ([lookdev.md](lookdev.md#on-the-screen-it-is-judged-on-moving-and-stopped)). Later the same day near things were still mushy and their edges flashed, and the answer was the one that sentence points at without paying for it everywhere: give the middle its samples and nothing else (below, "the middle drawn again"). On that scene a frame costs about 2.7 ms, plus 0.86 ms per million picture pixels, plus 3.4 ms per million scene pixels; multisampling is 1.25 ms of a 1.5 million pixel scene, so trading it for pixels buys a tenth more width.

That evening, with the middle drawn again, the lettering was still blurred, even close up. The lettering was a sheet then. It was re-made as a distance-field sheet and then as shapes, and on the target screen the three could not be told apart, because the lettering was never the soft thing: the picture was, 1798 × 1168 stretched 1.68 times, every edge in it three or four screen pixels wide. Why the morning's test missed it is not settled. That test was judged on a tractor in thick air, before the air was fixed, with half a sample under each pixel of the middle; that evening, at a sign a step away, a picture at the screen's size was plainly crisper even without the middle's second drawing, though it laid a screen of dots over flat walls, which the middle's drawing and a sharpening that knows the picture's size (`uSharp`) take away. With both, 2387 × 1550 (stretched 1.27 times) is plainly crisper than 1798 × 1168, standing and walking, from the same two drawings of the scene. A test that once found nothing is a test at one place and one moment: run it again where the complaint is. So before changing how a soft thing is drawn, compare the page's picture with the screen it is stretched to (`study().size` against `innerWidth * devicePixelRatio`), and try the picture finer first (`?fine=`): it is one number.

There are two sizes: the **picture** (the canvas, where the camera passes and the build-up run) and the **scene** behind the lens, which is most of the cost.

- **A cap on the picture.** `pixelBudget` in `quality.js`: 2.1 megapixels on the high tier, 1.1 on the low, whatever the window and screen.
- **Dynamic resolution that holds sixty, on the scene.** The scene starts one step (0.85) below the picture's size, steps down after a window of late frames by as much as the lateness calls for, and steps back up after a calm spell. The picture keeps its size, and the build-up fills in what the smaller scene leaves out, so a step down softens fine texture a little instead of blurring the frame. If going all the way down bought nothing, pixels are not what is slow (a hidden tab, a busy CPU, a 50 Hz screen), so it returns and stops trying for 24 late windows, about half a minute, then tries again. It used to stop for good: a page whose first seconds were slow (sounds and shaders still being made) could be left at the top rung, half as slow again as the machine could draw, with the card flat out.
- **The middle drawn again** (`FOVEA` in `post.js`, live frames on the high tier; [camera-body.md](camera-body.md#what-only-a-live-frame-does)). A second drawing of the scene through the same camera with its sides pulled in, 0.38 of the picture's height up and 0.48 across from the centre, at 0.85 of a scene pixel for a picture pixel there: 1150 × 850 for the laptop's 1798 × 1168 picture, two thirds as many pixels again as the wide drawing. Its size follows the picture's, not the governor's scale. What it cost on that laptop, hand-timed in turn against the version before, frames of the walk in the open, mid-yard and close to the main building: 9.7, 8.4 and 9.8 ms without, 12.8, 11.6 and 14.3 ms with. The cost is the scene's own shading: about 4 ms per million of its pixels where they are all paint, with the fine shade a small part. A sample for every picture pixel (density 1) was 5.9 ms close to the building for two points more of edge, halving its multisampling saved 0.3 ms, and a smaller reach (0.32 by 0.42) saved 1.4 ms for a quarter less of the picture.
- **The picture nearer the screen's pixels** (`PICTURE` in `engine.js`; `resize` in `main.js`, `setSize` in `post.js`; live frames with a middle of their own). Only the picture is finer: the two passes that run once for every picture pixel, the build-up and the last pass. Hand-timed per pass on the laptop they cost 0.8 and 0.4 ms per million picture pixels, so the whole 5.9 million pixel screen was 4.5 ms more, a walk past the main building at 19 ms a frame. The level is a budget, 3.7 million (`PICTURE.most`, 1.33 times finer on that laptop), and it is paid for out of the two drawings under it, which a finer picture leans on less: the middle at 0.72 of a pixel for a pixel of the usual picture instead of 0.85 (0.4 ms), and both drawings multisampled twice instead of four times (0.9 ms; a walk's frame-to-frame jump read 7.3 against 7.7 before, so the edges are no less steady). Without any multisampling in the middle the sign borders and braces stair-stepped in a walking frame: keep two. Timed in turn against the version before in one sitting: 13.4 against 13.1 to 13.5 ms past the main building, 12.5 against 12.0 ms in the yard. The rain, the snow, the small lamps and the water on the dome are soft things and stay at the usual size (`DW`, `DH` in `post.js`). Under 1.12 times finer (`PICTURE.least`) the exchange is not worth making and the frame is drawn as before.
- **Sixty on a 120 Hz screen is a cliff, not a slope.** A 120 Hz laptop panel shows a frame that took 16.8 ms for 25, so a level is chosen by the ninetieth percentile at the heaviest spot, with a millisecond to spare, never by the mean (the lab's timing prints mean and 10th, 50th and 90th). A level that reads 15.3 [14.0 / 15.5 / 16.0] is too close; and when the mean of a window passes 19.2 ms the governor takes the top rung away and the picture goes soft again, which is the complaint.
- **Under a finer picture the wide drawing's samples must reach as far as they did.** Its nine samples are weighed by their distance in picture pixels; on a picture 1.68 times finer they lie 1.68 times as far apart, a weight that falls off within one pixel leaves each sample a dot with soft picture between, and the ring outside the middle showed as a fine screen of dots on the target machine. `uSharp.y = SHARP / fine²` in `post.js` keeps their reach; at the usual size it is the number it always was, so a capture does not change by a bit.
- **A sitting's numbers move more than a level does.** The same build read 14.6 ms in one sitting and 13.1 to 13.5 in the next, an hour apart. Levels are compared in turn, old, new, old, new, inside one sitting, and never across two.
- **The picture and the middle are the governor's top two rungs.** A machine that falls behind gives up the finer picture first, then the middle, and gets them back in the opposite order. The lighter drawings stay for as long as the middle is drawn (`light` in `resize`), so the first step down buys back everything the finer picture cost: on the walk past the main building 13.3 ms at the top, 11.6 with the usual picture, 9.2 with no middle, and the same on the way back up. In the first version that step went back to the heavier drawings as well, the frame before 1.0.7, and on the laptop it cost exactly what the rung above it did (13.4 against 13.3 ms): a slow machine would have lost its sharp picture for nothing and waited a window to find out. Time every rung of a ladder; a rung that saves nothing is a penalty. With the middle drawn the wide drawing stays a step under the picture's size (the last step sharpens only the picture's edges, where the lens squeezes the scene anyway, and cost 1.7 ms). The first windows of late frames take the finer picture and then the middle before any of the scene's size is touched, and from there the ladder is the old one, up to the scene at the picture's size; after a calm spell at the top the middle comes back with the scene a step down, then the finer picture, and a machine that cannot hold a rung waits twice as long before each new try. So a machine that cannot afford either draws as it did before there was a middle. The host site's test of the kit runs the governor as written against a stand-in; it has not been watched on a live page.
- **A scene that cannot hold its top rung.** The forest is the first scene whose top rung is over the cliff at its heaviest spot. On the laptop (picture 1798 × 1168, scene at 0.85, hardened build, all in one sitting, mean [90th percentile]): at the trail's start by the brook 24.0 [25.9] ms at the top, 18.7 [19.4] with no middle, 15.3 [16.0] with no middle and the scene at 0.7; mid-way through the beech 17.8, 13.3 and 10.7; at the bend under the high seat 20.2, 15.7 [16.6] and 12.7. So on that laptop the page walks the trail at sixty without the middle's second drawing, and at the trail's start with the scene a step lower again: say that in the report, with the numbers, rather than "60 fps". The cost is fill: the scene at 0.59 of the picture with the middle on was 19.2 ms against 28.9 at full size. Time the states the governor really reaches: `?fine=1` also gives up the lighter drawings under a finer picture, so it read 27.0 ms, slower than the top rung it was meant to be under.
- **A floor under the scene.** Never below 0.7 of the picture's size (`SCENE_SHARE` in `main.js`). With the lens showing the middle about twice as large, a smaller scene leaves more picture pixels than sixteen shifted frames can fill while the camera moves, and the frames show as a grid of dots (seen at 0.42, faintly at 0.61, not at 0.81). Below the floor the picture shrinks along with the scene.
- **Captures and lookdev frames draw the scene at the picture's size**, so the governor never changes a recorded frame.
- **Rung 0 is multisampled twice, not four times.** A machine that has given up the middle is behind, and four samples there were 2.7 ms of 23 at the forest's heaviest spot on the laptop (scene at the picture's size, hardened build): 23.6 ms with four, 20.9 with two, 18.0 with none. The build-up smooths the edges either way. (`light` in `resize` stays on whenever there is no middle.)

## 5b. Pace: sixty at most

The forest kept the machine loud and busy as soon as its page was open. The findings, on the laptop:

- **The governor fills the card.** It climbs while frames are on time and stops only at the top rung, so on a machine that cannot hold the top rung it sits wherever sixty frames just fit. A 40-second walk of the forest (below, "a 120 Hz screen in a hidden pane") drew 57 frames a second with the card busy 0.73 s of every second, the scene at 0.57 to 0.8 of the picture, and it read the same after rung 0 became 2.7 ms cheaper: the governor took the saving as a sharper picture. **Only fewer frames make the machine quieter.** The script was 6% of one core, so what was heard working was the graphics card and the browser's GPU process, not the CPU.
- **Sixty at most, at an even pace** (`paced` in `main.js`). A ProMotion screen ticks 120 times a second and a light frame was drawn on every tick. The page draws on every n-th tick, n = ⌊(1/60) / tick + 0.25⌋ from a running average of the tick: 120 Hz every second tick, 240 every fourth, 144 every second (72), and 60, 75, 90 and 100 Hz every tick, because dropping one tick in five is a stutter in every pan. The frame drawn is given all the time since the last one.
- **Thirty at rest was built and turned down.** Thirty frames a second by the clock while the walker had stood still two seconds or nobody had touched anything for a minute took the card from 0.77 to 0.47 s busy a second standing still, the script from 60 to 38 ms, walking unchanged. Given the choice between it, thirty always and sixty always, the answer was sixty always: the picture comes first. So the kit draws sixty; a scene that must be quiet asks the question again. (By the clock, not by counting ticks: ticks that wait on a busy card come at uneven times, and counting gave 39.)
- **Why not a governor that leaves room?** It needs the card's own time for a frame, and on Apple GPUs every reading of it is inflated: the card clocks down to fill the time it is given (the WebGL timer read 43 ms for a frame that took 28 with a sync after it). A governor that stepped down on it would step to the floor.

**A 120 Hz screen in a hidden pane.** The pane's `requestAnimationFrame` is throttled, so a live page cannot be watched there. A copy of the page's `index.html` with one script at the top of `<head>` replaces it: a `MessageChannel` loop ticks on a 120 Hz grid and after each tick reads one pixel back, so the next tick waits for the card as a vsync would. It logs ticks, frames drawn (a tick whose callbacks took over 0.3 ms), the script's time and the wait, every second; `study()` every two seconds gives the governor's state. Run the old build and the new one in turn in one sitting, 40 seconds each, and only on the preview: it spins the page's main thread between ticks.

## 6. Triangles

They are the cheap part, until they are as small as pixels. The first scene's equipment, about 268,000 triangles merged by material into 27 indexed meshes, cost about 1 ms on the Apple-silicon laptop with the mirror's second draw included (1.4 ms before the meshes were indexed). Draw calls measured about 3 microseconds each there, so buckets by material are the right trade. On a phone, measure again before trusting that.

Lettering cut as shapes (1.0.7 of the second scene) added 31,000 triangles to a frame, 8% more, and 0.35 ms where two signs were in view, 0 ms where none was: the count cost nothing, the shading did. A card shades a pixel once for every triangle that touches it, and a letter fifteen pixels tall is all thin triangles. The first cut, with the plate itself cut round every letter into fans a pixel wide, was 0.45 ms. So time a change twice, where the thing is in view and where it is not: one number alone would have sent the work after the triangle count (a spatial split of the bucket was written and thrown away).

The real shadow maps redraw only when the three lamps nearest the visitor change, so a place's triangles go into them a few times per walk, not every frame.

**Corners have a price where there are enough of them, and no check reports it.** Detail made of small boxes (a jamb, a hood, a flange, a row of bolts, a seam for every window of six towers) put about 170,000 more corners in view of the whole walk and cost 2 to 3.4 ms on every frame, with the mirror's second draw and the build-up's extra draws multiplying each one. The same outlines as one piece a window, at a third of the corners, cost about 0.3 ms. Two habits found it and sized it: time each build against the one before it in the same minutes (the laptop itself drifted a millisecond between one evening and the next), and give the scene address switches that leave whole families of parts out (`?off=towers,crops`), so a cost can be split without editing anything.

## 7. What a new place can break

The kit is fast for the place it was cut from. These are the ways a different place makes it slow or blank, roughly by how likely.

- **A texture too many.** A new material that reads a few maps of its own, on top of the lamps' three baked textures, the pattern, the environment and the real shadow maps. Read `study().gl.samplers` (section 2).
- **A big volume of air.** `WORLD.air` at 1 m a cell over 200 × 200 × 30 m is 1.2 million cells, baked at load and read sixteen times a pixel. Size it to the lamps and their beams, not to the horizon, and use 1.5 m cells for a big place.
- **Large transparent things near the camera.** Glass walls, a fence drawn as an alpha texture, steam drawn as stacked quads: each layer shades the pixel again. Model fences as geometry, keep glass small or opaque with a reflection, and put steam in the air's density function.
- **Many meshes.** A model emitted as hundreds of separate meshes instead of through `Parts` buckets. The mirror and the shadow maps draw them again.
- **Shader noise.** A material that computes several octaves of noise a pixel for wear or dirt. Bake it to a tile at load.
- **A floor drawn as patterns.** The forest's floor is leaf litter in three layers, roots, moss, stones and a worn trail, each value noise, sums of octaves or cells computed for every pixel, and in a trail frame it covers most of the picture: about 7 ms of the 29.5 at the trail's start, nearly all of it the patterns (the lamp's light is a small part). What took time off without changing one pixel (the cloud's frames byte for byte the same before and after): skip each detail where the factor that fades it by the pixel's footprint is exactly zero (`k = fv_res(0.07); if (k > 0.0) { … }`); evaluate stacked layers from the top and stop under one that covers (`l.z >= 1.0`); skip the neighbouring cells a shape cannot reach (a leaf reaches 0.693 of a cell, so a neighbour on the far side of a point within 0.3 of its own cell's edge cannot hold one); stop adding octaves once the `smoothstep` that reads the sum is saturated whatever they add (the remaining octaves sum to at most 0.125). Baking it to a tile would be cheaper still, but it changes the look tuned over rounds and is a picture on a surface, which the kit rules out: what is on a surface is drawn by code, never a picture.
- **One mesh for the whole ground or the whole cover.** three.js skips a mesh only when all of it is out of view, so a mountain as one mesh and the floor's cover as twelve were drawn whole every frame, behind the walker too, and again into the headlamp's shadow. Cut them into tiles about 24 m a side (the terrain's tiles share one set of attributes and each has its own index range and bounds).
- **A lamp that moves with the walker redraws its shadow every frame.** The kit's lamps bake theirs; the headlamp cannot. At 2048 × 2048 its map cost 2.7 to 2.8 ms of a frame on the laptop; at 1024 nobody could tell the shadows apart at a walk's distances, and that is the kit's size now (512 on the low tier). Its reach is the light's `distance`, so `shadow.camera.far` changes nothing (three.js sets it from the light).
- **Alpha-tested leaves.** Every leaf, needle and fern is a card whose shape is cut in the shader, so a pixel under the canopy is shaded by every card over it until one keeps it. The sprays' fine detail (the single leaves and needles) is drawn only near (`fl_res(0.12)`, faded out by footprint), which saved 3 to 4 ms at the trail's start; a depth pre-pass of the cards made it slower (the cut ran twice), and drawing the leaves last saved nothing.
- **Multisampling on the laptop's GPU is all or nothing here.** In the forest four samples and two cost the same (31.2 against 31.3 ms) and none saved 6 ms; the whiteout's lighter drawings saved 0.9 ms by going from four to two. With most edges cut in a shader rather than by triangles, measure both before counting on either.
- **A mirror over a small pool.** The kit's mirror draws the whole scene again into a half-size target, wherever the water is on the screen. The mushroom wood's pool fills a sliver of most frames, and drawn whole it cost 4.5 ms by the pool. Project the water's outline (a 24-gon a little wider than the pool) through the mirror's texture matrix and set the target's scissor to that rectangle, widened a few pixels for the ripples; give up and draw it all when any point is behind the camera (`waterRect` in that scene's `pool.js`). The picture is the same.
- **Where a frame goes, so you know what is worth trying.** The mushroom wood on the laptop's top rung (21 to 26 ms before these fixes): ten spot lamps about 6 ms, of which three.js's shadow lookups (a 5-tap disk on a comparison sampler, r186) were 2.7; the share of the sky each point sees (`fvSky`) 3 ms, and taking it out darkened every frame by a tenth, so it stays; its stand's paint 3.5 ms. The kit's paint worked out its rust noise even for paint with none: it now skips it at `uRust` 0, thirteen of the finish's twenty-six noises, 1.3 ms there, the same picture to the bit.
- **Work in `update`.** Allocating vectors, rebuilding geometry or walking the scene graph every frame. Animate by setting a uniform or a matrix.
- **Lamps that light everything.** A wide cone with a huge candela value reaches every surface, so no lamp is ever skipped. Real fittings have cut-off; give them cones.
- **Anything per pixel, twice over in a headset.** Two views of several million pixels each at 90 frames a second on a smaller GPU than the laptop's: a cost per pixel that is fine on the page can halve the headset's rate. Read `uFvLite` and do less ([section 10](#10-in-a-headset)).
- **A place that loads slowly.** Bakes run at load. On the cloud's software renderer the sample is ready in about 7 s; if a scene passes 15 s there, the release tools start timing out ([tooling-and-release.md](tooling-and-release.md#1-the-cloud-draws-on-the-cpu)).

## 8. Timing on the target machine

"Fast in the cloud check" means nothing. Before reporting a scene as done, measure it on the machine it will be judged on.

- **If you work on the machine the scene will be judged on**, serve it (`npx fov-maker serve`) and time it there in a visible window with the loop in section 1. The rest of this section is for an agent that works somewhere else and reaches that machine through a browser it may drive.
- Use a browser on the target machine that the agent can drive, such as an app's built-in browser pane. Never the person's own everyday browser: it may only be read, and tabs are not opened in it. Do not download files to the target machine without asking.
- The pane is usually hidden, so `requestAnimationFrame` is throttled and an on-screen frame rate cannot be read from it. Time by hand with the loop in section 1. A script call that runs past about 30 seconds fails, so time in batches of a few hundred frames.
- The page must be reachable from the target machine: a preview address (a host that sells its source puts only a hardened build there).
- **Hold the size while timing.** `seek(t)` hands its time step to the resolution governor: stepping 1/30 s reads as late frames and the scene shrinks to half within about 120 frames, after which the frame looks wonderfully cheap. Time at `?capture=1&taa=1` or with `?scale=1`, and read `study().size` and `sceneSize` after the run.
- Compare interleaved (A, B, A, B). The laptop drifts by 1 to 2 ms within a minute.
- **Do not `await` a `seek()` there.** In a hidden pane the promise waits on a throttled timer, about a second a frame. Call `seek()` in a plain loop and read one pixel back at the end (section 1).
- **Two builds that both time at 16.6 to 16.7 ms are capped at sixty**, not equal. Time them on a larger picture, or in the top page instead of a frame inside it.
- **To look, not time:** the pane's screenshot is far smaller than the picture (800 × 600 of 2048 × 1536 on one laptop), and a wall's surface cannot be judged from it. Lay a canvas the screenshot's size over the page (`position: fixed`, `100vw` by `100vh`), `drawImage` onto it the region of the scene's canvas to be judged, pixel for pixel, and screenshot that. Remove it afterwards.
- Measure a first visit as well as a second (`?cold=word`).

### Frames from the target GPU

The pane's page is hidden, so nothing can be seen in it, but it can draw and send. One setup that worked (the route is the host's own, not part of this skill): a small route on the preview Worker takes a frame and files it in a scratch bucket, and the cloud reads it back:

- **The Worker** serves the hardened build as static assets and has one more route in front of them (`run_worker_first` for that path only): `PUT /__lab/<token>/<name>` writes an image under a scratch prefix of an R2 bucket. The token only stops stray posts. Take the route and the scratch objects away when the work is done.
- **Each build under its own path** (`/v/<hash of the hardened scripts>/demos/<slug>/`), with the hash in a small manifest. Edge nodes go on serving the last build's files for some seconds after a deploy, and twice a batch of "new" frames was the old code: byte-identical sizes gave it away. The page waits for the manifest to name the build, and loads a frame again when a file of it comes back 404.
- **A batch in the page**: for each job, a same-origin `iframe` of the wanted size on `?capture=1&quality=high&taa=1&scale=…`, `await __SKILLBAY__.ready`, `seek` forward frame by frame (the live path: one draw a frame onto the picture so far), then `drawImage` the canvas to an `OffscreenCanvas`, `convertToBlob` and `PUT`. For a timing, read one pixel back after each `seek` and divide. Start the batch without awaiting it and ask for its state in later calls: a call that runs past about 45 seconds fails, and timers in a hidden page are slow.
- **What the visitor sees** is the picture at the size `resize()` gives their screen (read `screen` and `devicePixelRatio` in the pane; on the laptop 1798 × 1168 with the scene at 0.85), enlarged to the screen. Compare crops at full size, and keep every round's frames: the closing summary is written from them.
- **What flashes** is in no single frame. Keep a crop of eight frames in a row in the page as luma (nothing big is sent) and take the mean of |f(i−1) − 2 f(i) + f(i+1)|: how far each pixel is from the line through its neighbours in time. Switch the grain and the flakes off for it (`&grain=0&sng=0&weather=snow:0,lensSnow:0,lensWater:0`); with them on they are most of the number (16.3 against 14.6 on the walk that read 6.5 against 2.3 without). Send a strip of a few of the frames to look at.
- **A reference frame is only one for what it averages.** `&taa=16&scale=1.87` makes a frame of sixteen draws at twice the size: a fair reference for edges, measured as the share of its edge strength a frame keeps. It still has one march of the fog in it, at full grain, so with the air on a noisier frame scores as "sharper". Compare against it with the air off (`weather=air:0,…`), and use the jump between frames for the air.

A frame takes about a second this way against eight minutes at that size in the cloud's software WebGL, so a change can be judged on the target GPU a minute after it is written.

Three things that cost time the second time round (2026-12-02): a page hidden for more than five minutes has its timers held back to one a minute and each upload then takes about twelve seconds, so wait on small requests instead of `setTimeout`, crop to what is being judged, and navigate the pane afresh before a long batch; loading the batch script a second time fails without a word if it declares a top-level `const` (use `var`, or reload the page); and a JPEG halves the colour's detail, which draws blocks of its own on red against white, so fetch what is judged for blockiness as PNG.

Two more from the forest (2026-12-03). **A first visit cannot be timed in the hidden pane** when the page yields between build steps (`await` a `setTimeout`, as the forest does about thirty times while it grows its trees): a hidden page's timers are held back, and the forest read 16.4 s to its first frame there with only 1.4 s of long tasks in it, against 10 s in the cloud's software WebGL. Read the work from `new PerformanceObserver(…).observe({ type: "longtask", buffered: true })` and the network from resource timing, and say the load was not timed. And **the pane's tools can stop answering for half an hour** ("Could not verify the remote session") while the device itself answers: a batch started un-awaited kept running in the page and its results were read when the tools came back.

Report what was measured and what was not, in these words: the hand-timed cost of a frame at a named size is not the frame rate on the target screen. The first scene's report said 14 to 16 ms a frame, and that the on-screen rate was still to be read by someone watching the screen. Phones and Safari were not tried, and the report said so.

## 9. What was not worth doing

- Turning the paint's rust and grime noise into textures: a small gain once shaders are warm, and it would have changed patterns that took rounds of lookdev to tune.
- Trimming the rain (about 1.5 ms) or the camera pass: they are the look.
- A cheaper mirror: it is already half size, and every lamp's streak on the ground comes from it.
- Giving the lamps a `distance` (a range), so three.js skips what is past it: nothing measurable in the mushroom wood, whose lamps already have cones.
- Writing the shadow lookup as an `if` instead of the ternary three.js uses: no change; the GPU runs both either way.

## 10. In a headset

A headset draws each eye straight into its own picture, at its own size, twice a frame (Apple Vision Pro: two views of 4493 by 3604 pixels, drawn coarser toward their edges by the browser, at 90 Hz). Its speed is the panel's pixels times what a pixel costs, so what is cheap on a 1920 by 1080 page can be most of a headset's frame. What `vr.js` adds to a frame, and why it stays small:

- **Each eye's depth, drawn small** (a quarter of the eye's width, at most 640 pixels; a depth-only material, nothing blended), and the air marched from it at that size: two draws of the scene's depth and two small marches a frame, none at the lightest level.
- **The ground's mirror, once for both eyes**, at a quarter of an eye's height (at most 512), with the shadow maps redrawn inside it only when the lamps nearest the head change.
- **The exposure's picture**, 128 by 80, every fourth frame, read back without waiting.

The runtime lowers the level at once when frames run late and raises it while they keep time; below half way every surface takes its cheapest shading (`uFvLite`: paint without weathering, ground without rain rings and with fewer mirror taps), and at the lightest level there is no air and less rain ([vr.md](vr.md#4-the-levels)). For scale: the host site's first VR scene, a penthouse walkthrough, ran at 90, 85 and 60 frames a second at Light, Medium and Full on a Vision Pro. This kit's air and rain cost more a pixel than that scene's, and its headset has not been measured yet: expect Full to run below 90 there. The rate is read in the headset by whoever wears it (`?vr-stats`); `?vr-bench=<token>` times each level and lever on the device ([vr.md](vr.md#8-on-the-headset)).
