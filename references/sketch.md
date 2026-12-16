<!-- Powered by https://skillbay.dev -->

# The line sketch: the scene in lines, agreed and walked before it is lit, and built exactly to it

Right after the brief, before anything is modelled up close, lit or heard, every thing in the place is built in its true size and shape and drawn in lines: a plan from above and the six frames every lookdev round will render, each through the camera body's own lens from chest height, and the walk as a line animatic. The drawing comes from the geometry itself, every piece as it is built, so what the person approves is exactly what the visitor will walk through. It is shown to whoever asked for the scene and drawn again on their notes until they say yes; then the same round is handed to them as a place to walk in, still in lines, in a browser, for a second yes. From then on every piece that was drawn stays where it was to the millimetre, and so do what stops a walker, the frames, the walk and the lamps: modelling for one metre only adds detail to it, and the light, the air and the sound go onto it. Anything else is drawn and shown again.

## Contents

1. [Why the scene is agreed in lines](#1-why-the-scene-is-agreed-in-lines)
2. [What goes in before the first drawing](#2-what-goes-in-before-the-first-drawing)
   - [The plan in 2D](#the-plan-in-2d)
3. [Drawing it](#3-drawing-it)
   - [Close-ups](#close-ups)
   - [Every thing on its own](#every-thing-on-its-own)
4. [Showing it, and the first yes](#4-showing-it-and-the-first-yes)
5. [Walking it in lines, and the second yes](#5-walking-it-in-lines)
   - [When they say to skip](#when-they-say-to-skip)
6. [Held to it](#6-held-to-it)
7. [How the drawing is made](#7-how-the-drawing-is-made)
8. [What a line drawing cannot say](#8-what-a-line-drawing-cannot-say)

## 1. Why the scene is agreed in lines

The large corrections to a scene are about the place itself: what stands where, how big it is, how detailed, where the walk starts, what each frame looks at. Made in words, those choices are first seen after the lamps, the baked shadows, the air, the weather and a round of lookdev frames exist, and changing one then means redoing all of that. Models alone are cheap by comparison: a round of drawing takes seconds (the kit's yard 11 s, a walled capital of 760,000 triangles 15 s, in the cloud's software WebGL) and needs no bake.

A sketch made of stand-in shapes is cheaper still, but it is not what gets built, and a scene built from one drifts from it in a hundred small ways nobody agreed to. The drawing here is the build: the same parts, at the same places, seen through the same lens from the same six frames. What the person says yes to is what they get, and the check makes sure of it.

## 2. What goes in before the first drawing

- `config.js`: the brief (its title and lede head the sheet), the camera body, the weather in a line, `WORLD` (the ground's extent, the walk's area).
- `scene.js`: every thing in the place at its real size and in its real shape as it is seen from a few steps away, with its solids, `LAMPS` where each fitting hangs, where it points and how wide it throws, with a first strength from the lux it should put down (the lamps are placed now, not in lookdev: the drawing shows where each one's light lands), `BLOCKERS`, the `PATH` and the six `SHOTS` ([lookdev.md](lookdev.md#1-six-fixed-frames) says how to choose them). Paint on a flat ground goes in `PLACE.surface.markings` as it will be lit: the drawing outlines it.
- `<app>/scripts/showcase/sketch-<slug>.json`, which `new-scene.mjs` writes: the words on the drawing.

```json
{
  "labels": [{ "name": "Lantern Gate", "at": [0, 7, -4] }],
  "sees": ["The gate from the road outside the wall: the towers, the arch and its lanterns.", "...six in all"],
  "rounds": [],
  "approved": null
}
```

A label is written at a point of the place: on the plan it always shows; in a frame it shows where nothing stands well in front of its point, so put the point on or just in front of what it names. Name what the person will want to talk about. `sees` is one sentence per frame, for the person reading the sheet. `rounds` and `approved` are written by `sketch.mjs`, never by hand. The file lives beside the scene's check, not in the demo folder: a demo's files are counted, hardened and shipped, and this is a working record of the build. The kit's own is [scripts/sketch/kit.json](../scripts/sketch/kit.json).

How far to take the models before the first drawing: every shape that shows from a few steps away, true to size. A gable's pitch, a skip's raked ends, the arm and the floods on a pole, a doorway's depth, steps, rails and kerbs are shapes; they are drawn and agreed. Bolts, plates, hinges, seams, lettering, a cable run along a wall are detail, added in the next step without a new round ([§6](#6-held-to-it)). A first round may be rougher, to settle the layout, if that is what they want to see first; the round that gets the yes has every shape, because nothing drawn in it can move afterwards.

### The plan in 2D

Where the brief asked for it (`ASKED.plan.first`, the fifth question), the place is agreed first as a plan, and no model is built until it is: a layout that is wrong (too little in it, a tower in the wrong place, a walk that misses what matters) costs nothing to change on a plan, and a day of modelling to change in 3D. `scene.js` exports `PLAN`, one entry for every thing in the place, with its name, the height of its top and its footprint:

```js
export const PLAN = [
  { name: "Port terminal", h: 12, box: [13, -4, 38, 28] },           // x0, z0, x1, z1
  { name: "Parked rover", h: 3, rect: [-11.5, 49.5, 3.7, 7.4, 0.15] }, // x, z, width, depth, ry
  { name: "Colonists' dome", h: 22, round: [0, 150, 22] },             // x, z, radius
  { name: "Tower A", h: 46, pts: [[18, 45], [32, 45], [32, 61], [18, 61]] },
  { name: "Glass bridge", y0: 21.5, h: 23.8, rect: [33, 54, 3.6, 25.5, 0.6] },  // y0: held off the ground
];
```

With `LAMPS`, `PATH` and the six `SHOTS` (and their sentences in the sketch file), that is all the plan needs; `buildPlace` may return nothing yet. Write the footprints from the same numbers the models will be built from (a layout block at the top of `scene.js`), so the 3D build cannot drift from them.

```bash
node <skill>/scripts/sketch.mjs <slug> --plan                        # plan-rNN/plan.png
node <skill>/scripts/sketch.mjs <slug> --approve-plan "their words"
```

The sheet is the plan from above with each thing's outline, name and height, every lamp with its 10 and 2 lux outlines, the walk and the six frames' wedges, beside a table of every thing (footprint and height) and the six frames in words. A long narrow place (a roof, a lane) is drawn as a tall plan, not as a strip in a wide frame, and a name that would sit on another moves a line or two before it is left out. Three more things are marked when the scene has them: the sun of a clear day (`DAY.sun`), as an arrow at the plan's edge pointing the way it stands, with its height (every shadow falls the other way); whatever lies beyond the plan and matters on it, named in `PLACE.bearings` (`[{ name, azimuth }]`, the azimuth turning from -z, 0, toward +x, 90, as the sun's does: a far light, a town, the sea); and where the walk stands still, `PLACE.stops` (`[{ at, for, name, look }]`: at that point of `PATH`, for so many seconds, turned to `look`; the page's own walk keeps them, [kit.md](kit.md#scenejs)), written beside the point and counted in the walk's time. The sun and the stops are part of what is agreed: changing either is a new round. Models already built are not drawn on it. A changed plan is a new round of the plan (`plans` in the sketch file); the yes is recorded against the latest round while the plan still matches it (`planApproved`). Until then `sketch.mjs` refuses to draw in 3D and `check-scene.mjs`'s `sketch` part fails. Once the models are built, every 3D round draws the agreed footprints dashed in blue under them on its plan, so a thing that left its footprint shows at a glance.

## 3. Drawing it

Use the same Playwright build and vendored fonts when drawing and checking a place. The scripts disable Chromium font hinting so a desktop setting cannot move the traced edges of a sign. If an earlier drawing relied on system hinting, use `FOV_FONT_HINTING=system` on its original host for both steps. Compare the original source in that environment before attributing changes in lettering to modelling.

```bash
node <skill>/scripts/sketch.mjs <slug>              # the sheet
node <skill>/scripts/sketch.mjs <slug> --walk       # and the walk, as a line animatic (walk.mp4)
```

The script opens the scene's own page with `?lines=1&quality=high`: `main.js` builds the place exactly as a visitor's page does and stops there, before any bake, light, weather or frame, and the drawing ([scripts/sketch/draw.js](../scripts/sketch/draw.js)) is added to it. It writes `<out>/rNN/` under `$FOV_OUT/<slug>/sketch` (or the system temp folder): `sheet.png`, the plan and the six frames on their own (`plan.png`, `shot-N.png`), the close-ups (`closeups.png`, `close-N.png`: [below](#close-ups)) and `round.json`.

Each drawing of a changed place is a new round, numbered in the sketch file, with its date and its record: a fingerprint of every piece, what stops a walker, the six frames, the walk and the lamps. Drawing an unchanged place draws the same round again. Pieces that are new or changed since the approved round, or before any yes since the round before, are drawn in red; detail added to an approved round is drawn in blue; lamps moved or added are drawn in red too; and the sheet says how many of each there are and how many are gone. A round that changes only lamps needs the drawing's yes alone: the walk in lines that was approved still stands (`lampsOnly` and `stage` in `rounds.mjs`).

Each round also checks the layout before anyone sees it, and prints what the scene check would later refuse (`LAYOUT ...` lines, and `layout` in `round.json`): the walk passing nearer than 0.8 m to a solid, a frame standing where a body cannot, and any surface between 0.3 m and 1.75 m up that a walker could pass through, each with the piece it is on and its size (a step 0.35 m high is a thing to lower under 0.3 m or to stand on with `heightAt`). Fix those before the sheet is sent. A drawing with any of them is a draft: its sheet is drawn so the faults can be seen, but it is not recorded in the sketch file, so the drawing after the fix keeps the same number and its red still counts from the round before (the one the person last saw).

A thing that moves but ends its walk at rest (a ship that lands, a lift that arrives) is built at its resting pose and moved in `update()` without `userData.moves`: the drawing and the check then hold it where it comes to rest, and only what is never at rest (its flame, a turning fan) carries `userData.moves`. The drawing shows it at that one pose; to show its way there, draw a copy with the pose set to a few moments and send those frames beside the sheet.

### Close-ups

A plan and six frames say where things stand, not what each one looks like, so every round also draws the main things one by one, close: `closeups.png` beside the sheet, and each on its own (`close-N.png`). Each is the scene's own models in the same lines (red and blue as on the sheet), through a plain lens, three-quarters from the side the walk sees and raised a little, the thing filling the frame; what stands between it and the camera is cut away so it is seen whole, and what stands behind it stays, for scale. `scene.js` `CLOSEUPS` picks them, up to twelve: names of things in `PLAN`, or `{ name, size, pos, look }` for a view of your own (a doorway at eye height, a sign up close).

```js
export const CLOSEUPS = ["Port terminal", "Control tower", "Glass bridge", { name: "The lock's door", size: "2.4 m high", pos: [3, 1.5, 128], look: [0, 1.4, 133] }];
```

Without it the biggest things in `PLAN` are drawn, a series ("Tower A" to "Tower F", "Shops 1" to "Shops 4") once, and without `PLAN` the biggest blockers, unnamed. Choose them: what the person will judge by its shape (a building's front, a vehicle, a monument), not what only fills a corner. Send the close-ups with the sheet every round; their shapes are agreed with it.

The sheet carries the scene's title and lede, the weather in a line, the round and its status, the plan (every part from above, the lamps with a number, their height and the lux straight under each, a lamp that moves where it starts with its route dashed, the walk from its start to an arrow, each frame as a numbered wedge of what it takes in, a 5 m grid, a scale bar), the six frames with their names and what each sees, a key, the walk's length and time, and the parts, triangles and fingerprint.

### Every thing on its own

A frame from the walk shows a thing among others, from one side, a few pixels to the centimetre. Someone who will stand a metre from a washing line, a bicycle or a shop front judges each of them alone, and a place of boxes with a few panels on them reads as rough in lines long before it is lit. So build each distinct thing in a builder of its own, in its own frame (standing at the origin, its front toward +z), to real measurements, with what shows at a metre (seams, screws, hinges, grilles, valves, straps), and list them in `scene.js`:

```js
// one entry a kind: its name, a sentence of what it is and what is on it, its builder, and any parts worth a look of their own
export const OBJECTS = [{ name: "Bicycle", note: "A roadster against the parapet: ...", build: (P) => bicycle(P), close: [{ name: "The chainset and the lock", box: [-0.45, 0.1, -0.2, 0.15, 0.6, 0.3], from: [0.4, 0.3, 1.5] }] }];
// one of them alone, with the materials buildPlace gives the place (share the table of them)
export async function buildObject({ scene, uniforms, env, item }) {
  const P = new Parts();
  item.build(P);
  emit(scene, P, materials(uniforms, env));
  return { solids: [], facts: () => ({ object: item.name }) };
}
```

```bash
node <skill>/scripts/sketch.mjs <slug> --objects                    # every thing
node <skill>/scripts/sketch.mjs <slug> --objects "Bicycle,Radio"    # or by name or number, while one is being built
```

The script opens the scene's page once a thing (`?lines=1&object=N`: `main.js` calls `buildObject` in place of `buildPlace`) and writes `<out>/objects/NN-<name>.png`: the thing square on from the front, the back, both sides and above, at one scale and measured, from three-quarters at the front and at the back, then each `close` box (`box` in the thing's own frame, `from` the way the look comes), with its name, its note, its size, and its pieces and triangles; and `index.png`, all of them on a page. It is not a round and records nothing. Look at every sheet yourself before anyone else does: a thing built a quarter turn round, a strap that floats, a leg through a shelf show here and nowhere else. Send the sheets with the 3D round (forty of them read better as one PDF).

Build the place from the same list, or the sheets show one thing and the place another: a table of where each thing stands, its builder and what stops a walker, each builder's output turned and moved into place. What sheets of this kind have taught:

- **A smooth sheet draws as a blank outline.** A line is drawn only where the facing turns by about 25 degrees, a piece ends or the distance bends, so hung washing, a tarpaulin, a cushion or a sack modelled as a gently curved sheet is a rectangle with nothing in it. Cloth needs its folds as geometry (ridges that deepen toward the hem, a hem that steps out), a cushion its piping and its dent.
- **A ball is as faceted as it is drawn.** An icosahedron divided once draws as its outline, undivided as every edge: choose by what the thing is (a lemon, a cut stone).
- **What is repeated by the thousand needs levels.** A terraced house with its window frames, gutters and chimney pots is some 550 triangles; the same house at 300 m needs 90, at 500 m 24, and beyond that 12. Draw one sheet a level, and count the place before the first round (`Parts.triangles()`).

## 4. Showing it, and the first yes

Send the sheet and the close-ups to whoever asked for the scene, with the walk when the walk matters. Say in a line what the drawing leaves out: light, materials, weather and sound come next, on these models. Ask about what it shows: what stands where, how big, how detailed, where the walk goes, what each frame looks at.

Change the models on their notes and draw again; every round's folder is kept. Their yes is recorded with

```bash
node <skill>/scripts/sketch.mjs <slug> --approve "their words"
```

which writes `approved: { round, on, said }` against the latest round, and only while the build is still exactly what that round drew.

## 5. Walking it in lines

After the first yes, the same round, drawn live: a page that builds the models and draws their lines many times a second, full window, for the person to walk through before anything is lit. It is the cheapest way to stand in the place: no bake, no light, no texture, no weather, nothing to make but a copy of files.

```bash
node <skill>/scripts/sketch.mjs <slug> --live <dir>
```

writes `<dir>/site`, static files for the root of any host, and `<dir>/live-*.png`, a look at it running (the tour, frame 3, a few steps forward). `site/index.html` opens `/demos/<slug>/lines.html`: a copy of the scene's own page that also loads [scripts/sketch/live.js](../scripts/sketch/live.js), which waits for the place, adds the drawing and starts it live with the labels and the round from `site/sketch/words.json`. The scene's files are copied as they are; harden them before the copy goes anywhere public, the way a scene's preview is hardened.

- **The body is the scene's own.** `?lines=1` hands `createPlayer` from `player.js` to the drawing, so a step goes where the visitor's will: the same solids, the same bounds, the same step, sway and wind. The lens is `BODY.fov` and `BODY.lens`, so a frame here is the frame the sheet drew.
- **Keys.** It opens on a tour of the walk. A click (or a tap, or a pad's stick) walks in from where the tour stands; W A S D or the arrows walk, the mouse or the right thumb looks, Shift runs, Esc lets the mouse go. 1 to 6 stand in the six frames, T goes back to the tour from the nearest point of the walk, M hides the plan, L the labels, H the keys.
- **On screen.** The plan sits in a corner with where the walker stands and which way the chest points. Labels stand at their points and show only when nothing is in front of them (the drawing's own distances, read back a few times a second without waiting on them). Changed parts are red against the yes, or against the round before when there is none.
- **Speed.** One look per pixel and a smaller ring for the far repeats; the coloured lines are hidden by the drawing's distances instead of drawing every model twice; at most 4.2 million pixels a frame. A walled capital of 760,000 triangles took 2.5 ms a frame at 2048 × 1536 on an Apple-silicon laptop, each frame waited for. `window.__SKETCH__.liveBench(120)` times it on whatever machine opens the page: it draws along the walk and waits for every frame, so a hidden tab's slowed clock does not count. `liveStats()` says what it is doing.
- **The second yes.** Send the link (hardened, on a preview address) and ask what the drawing could not show: how far things are, what a turn reveals, what is in the way, how the walk feels at walking pace. A change on their notes is a new round: draw it, show the sheet, record that yes, and let them walk it again. Their yes after walking is recorded with

  ```bash
  node <skill>/scripts/sketch.mjs <slug> --approve-walk "their words"
  ```

  which writes `walked: { round, on, said }`, only for the round whose drawing they approved and only while the build is still that round.

### When they say to skip

Both steps are for the person who asked for the scene; if they say to go straight to it, go straight to it. Record their words, so the check, the report and the next person know it was their call:

```bash
node <skill>/scripts/sketch.mjs <slug> --skip "their words"        # neither the drawing nor the walk
node <skill>/scripts/sketch.mjs <slug> --skip-walk "their words"   # the drawing, but not the walk
```

`skipped: { what, on, said }` goes in the sketch file. With both skipped, the scene has nothing to be held to and the check passes it with their words. With only the walk skipped, the drawing's yes is still needed and the scene is held to that round. A yes recorded later (`--approve`) clears a skip of both.

## 6. Held to it

`check-scene.mjs` (its `sketch` part) fails a scene whose round was approved but not walked (unless the walk was skipped), opens the scene in the same build-only mode, fingerprints it piece by piece, and fails unless

- every piece drawn in the approved round is still there, every vertex within a millimetre of where it was drawn;
- every piece added since is detail: at most a metre across, or thin (12 cm at most) and no longer than two metres (`isDetail` in [scripts/sketch/rounds.mjs](../scripts/sketch/rounds.mjs)): a bolt, a plate, a handle, a hinge, lettering, a hose or a cable run, never a new mass, wall, vehicle or doorway;
- what stops a walker (the scene's solids) is what was walked;
- the six frames, the walk and the lamps hang and aim where they were drawn.

A lamp that stays where it hangs and aims where it aimed is the same round however its strength, colour or cone changed: the fingerprint holds only where lamps hang and aim. The rings on the plan do move with the cone, so draw the sheet again and send it; no new yes is asked.

It fails a scene with no sketch file or one that was never approved, and passes one whose sketch file records that both steps were skipped. Any other change after the yes, a moved bollard or a new building, is drawn as a new round, shown, and approved again, and then the scene is held to that round; it is cheapest to get the shapes right before the first yes. A drawing made after detail was added shows it in blue and says that nothing needs approving again. Light, materials, the air, the weather and the sound are not in the fingerprint, so lookdev never needs a new round.

What a piece is: each thing a scene hands to `Parts.add` (kit.js keeps each a group of its own inside the merged part it goes in), each instance of an instanced part, and any other part as a whole. A piece that a scene merges by itself before adding it is one piece; keep detail out of the agreed shapes' merges, or adding it changes them.

Every lookdev round of a scene with a sketch also lays the scene's lines over its frames, in cyan (`over-N.png`, `over-sheet.jpg`; `sketch.mjs <slug> --over <round folder>` does it for any round). Being drawn from the same geometry through the same lens, they fall exactly on the rendered edges; the critic never sees them.

## 7. How the drawing is made

Every part is drawn once into a picture of its facing, its own number (each instance of an instanced part its own) and its distance. A line goes wherever the number changes (one part meets another, or the sky), where the facing turns by more than about 25 degrees, or where the distance bends (its inverse is flat across any plane, so only a crease or an edge shows). The paint on a flat ground is drawn the same way, each kind of paint a number of its own, in a brown of its own so it is not taken for an edge of something built. Fine repeats too far off to draw (the ribs of a sheet a street away) go grey instead of beating against the pixels. Glows, beams and the air are left out of the drawing, though not out of the fingerprint. The coloured lines (walk, frames, lamps, grid, contours on uneven ground) are hidden behind the models. The picture is bent by the camera's own lens polynomial (`BODY.fov`, `BODY.lens`, the same as post.js), with a slight wobble of the hand.

The fingerprint is one number per piece: its vertices in the world rounded to the millimetre and its triangles (an instance: its shape's number and where it stands). The place's fingerprint is that list sorted, so pieces built in another order, or moved into another part, are the same place. The sketch file keeps the list, packed, for the rounds still needed (the approved and walked ones and the last two), and the solids as `[cx, cz, hx, hz, ry]`.

What it has cost so far, in the cloud's software WebGL: the kit's yard (18 parts, 14,108 triangles) draws its sheet in about 11 seconds, and a walled capital (17 parts, 762,605 triangles) in about 15, its lines falling exactly on its lookdev frames.

## 8. What a line drawing cannot say

- **Light.** Where a lamp hangs, where it points and where its light lands on the ground (a solid ring for the full beam, a dashed one for the edge of its cone) are drawn and agreed here; how bright it is exactly, its colour, its shadows and the air come with lookdev.
- **Materials and what a shader alone draws.** A pattern a material paints (bricks drawn by a shader, a decal's colour) is not a line; a leaf card cut out by its shader is drawn as its card. A part a shader moves (a flag in the wind, rippling water) is drawn at rest.
- **Weather and sound.** Neither is in a line drawing.
- **What stands beyond the camera's far plane is not drawn at all.** The camera sees 1,500 m. A city centre 6.5 km off, built where it is, is clipped away, in lines and in the lit scene alike. Build what is far at its true place and size and then draw each thing in along its line of sight from where the walk looks out: its bearing and its height over the horizon kept, its distance pressed into the last few hundred metres this side of the far plane (a roof looking out from 800 m on: `r' = 800 + 680 (1 - exp(-(r - 800) / 3500))`, every height scaled by `r' / r`). Over a walk of forty metres, things kilometres off shift by less than a degree, so nothing gives it away. The ground needs a ring of vertices exactly where the pressing starts, or the near ground's last triangles span it and bury the nearest roads.
- **What stands beyond the plan's frame.** The plan covers the walked place; a far skyline (more domes, lit towers, a mast, 380 m off) is one line of text under it and a few strokes at the edge of a frame. It was agreed unseen, then lit, and the person the scene was for asked what those things behind the dome were and had them removed. Before anything far is lit, show a frame from the walk that faces it, in lines, and say what each thing is.
- **Something built the wrong way round.** A drawing from the walk shows the faces the walk sees. A vault a quarter turn round, half under the ground, drew the same from the road as a right one ([solid-and-detailed.md](solid-and-detailed.md#7-look-at-it-in-daylight)).
- **Snow on a flat ground** is drawn as the flat ground; uneven ground is the scene's own mesh, with contours every 2 m (`PLACE.contour`).
- **A long walk in a wide place draws as a thin strip.** The plan takes in the walk area, every blocker, the walk, the frames and the lamps, so blocks put far off for the view (a street running on past the crossing, an avenue going into the haze) shrink a 4 m pavement to a few pixels and its labels to nothing. `PLACE.planFrame` (`{ x0, x1, z0, z1 }`) names the plan's extent instead: the walk and what stands along it, with a few metres round.
- **Under a canopy** the plan from above is all crowns. `PLACE.planTop` cuts the plan at a height over the datum (a wood: a little under the lowest crowns): everything above it is left out of the plan only, and the trunks show as their cut rounds. The frames are drawn whole. It is one height for the whole plan, not a height over the ground: put it a man's height or more over the highest ground the walk crosses, or the ground there is cut away with everything on it (a wood on a plateau over a hollow: over the plateau, and in the hollow the lower crowns show).
- **Whether it will be fast.** The sheet counts the triangles; the frame time comes with the scene ([fast.md](fast.md)).
