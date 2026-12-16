<!-- Powered by https://skillbay.dev -->

# The kit: what you rewrite, what you call, what you leave alone

`kit/` is a runnable page: a small wet depot yard at night, seen through the chest camera. That yard is a test rig. It exists so every part of the machinery can be seen working before a place is built on it, and so a broken kit is found by a check instead of by the next scene. It is not a look to keep.

`scripts/new-scene.mjs <slug>` copies the kit to `<app>/public/demos/<slug>/`. From then on the copy is the scene and belongs to it: when a place needs the machinery to do something new, change the copy, and bring the change back to `kit/` in the same pull request if the next scene would want it too.

## Contents

1. [The files](#the-files)
2. [config.js](#configjs)
3. [scene.js](#scenejs)
4. [Modelling calls](#modelling-calls-kitjs-materialsjs)
5. [Lamps](#lamps-lightsjs)
6. [What the page reports](#what-the-page-reports-study)
7. [Switches in the address](#switches-in-the-address)
8. [Daylight: an overcast, and snow](#daylight-an-overcast-and-snow), [a clear day: the sun](#a-clear-day-the-sun)
9. [A night with no lamps: uneven ground, a headlamp, night vision](#a-night-with-no-lamps-uneven-ground-a-headlamp-night-vision)
10. [A river that glows, lava, and open fire](#a-river-that-glows-lava-and-open-fire)
11. [Sound](#sound-soundjs)
12. [What the kit cannot do yet](#what-the-kit-cannot-do-yet)

## The files

The kit is 22 files and about 617 KiB. `check-scene.mjs` allows a scene 24 files and 900 KiB (256 KiB a file) unless the host names more for it, so a scene with more than two files of its own, or more than about 300 KiB, is given its cap in `<app>/lib/showcase-policy.mjs` (`DEMO_LIMITS`: `"<slug>": { files: 28, bytes: 960 * 1024 }`). The scenes made on this kit took 26 to 29 files and 790 to 960 KiB. Split big model sets into modules by kind (`vehicles.js`, `furniture.js`), not by object.

| File | What it is | A new scene |
| --- | --- | --- |
| `config.js` | The brief, the camera body's numbers, the weather, the extents of the place | **rewrites** |
| `scene.js` | Lamps, blockers, the walk, six frames, the models and their solids | **rewrites** |
| `index.html` | The page; its title and description are what a search result shows. It carries the corner link to https://skillbay.dev (`#powered`, hidden in captures and line sketches; `main.js` `setupUI` shows it with the controls) | rewrites the title, the description and the fallback's first words; keeps the corner link |
| `engine.js` | Pure rules, runnable in Node: collision, the shadow rule, candela, the lens, the shake | adds its own pure rules (codes, grids, timetables) and tests them |
| `main.js` | The rig: builds everything in order, runs the frame, reports `study()` | leaves alone |
| `post.js` | The camera body, pass by pass | leaves alone (tune through `config.js` `BODY`) |
| `player.js` | The body that walks and the camera riding on it; `walkThroughs` | leaves alone |
| `lights.js` | The lamp list, what each fitting throws, the shadow pool, glare | leaves alone |
| `shadows.js` | Baked shadows of the blockers for every lamp, and the patch that makes three's standard materials read them | leaves alone |
| `air.js` | Light baked into the air, and what fills the air (`MEDIA`) | adds a medium when rain and haze are not it |
| `materials.js` | Weathered paint, [surface finishes](materials.md), signs and bands as shapes, lit glass | chooses `KIND` and sets the finish for each bucket |
| `kit.js` | Geometry calls, `Parts`, marks cut as shapes (`inlay`, `lettering`), solids | leaves alone |
| `ground.js` | The wet ground, its mirror, paint, metal inlays and local puddles | sets [`PLACE.surface`](materials.md#put-water-where-it-can-collect) |
| `rain.js` | Streaks, splash crowns, roof streams | leaves alone |
| `sky.js` | Night cloud, the environment map, lightning | leaves alone (colours through `PLACE.sky`) |
| `sound.js` | Synthesised rain, wind, loose metal, thunder, footsteps: one boot a bounce of the camera (`footfalls`), made boots on snow (`snowStep`), recorded ones where a scene names a pack (`SOUND_PACK`) | adds the place's own layers; names its pack of recorded steps, if it has one |
| `scape.js` | The soundscape: the beds, calls, shots and boots named in `config.js` `SOUNDSCAPE`, each a recording or a synthesised voice (`VOICES`) | adds a voice for each name it uses |
| `river.js` | A channel that glows from within, water or lava (`WORLD.river`); nothing without one | leaves alone |
| `vr.js` | The headset and the Xbox pad on the shared VR runtime: the purple button, the adapter, each eye's air, the exposure ([vr.md](vr.md)) | leaves alone; a shader of the scene's own takes the headset's chunks ([vr.md](vr.md#5-when-a-scene-adds-something)) |
| `glsl.js`, `quality.js`, `style.css` | Shared shader text (and the headset's chunks), quality tiers, the overlay | leaves alone |

"Leaves alone" is a default, not a wall. It means: the correctness in that file was expensive, so change it for a reason and run `scripts/check-scene.mjs` after.

## config.js

Plain objects.

- **`ASKED`**: the five questions of the brief and their answers, each with the words it was given in: `device` (`{ test, which, said }`: timed on a real machine, and which), `vr` (`{ want, said }`: `false` leaves out the headset button and `check-vr.mjs`), `sound` (`{ by, said }`: `"elevenlabs"`, `"code"`, or `"none"` for a silent page with no sound button), `rounds` (`{ count, said }`: how many lookdev rounds, about ten; `lookdev.mjs` stops there until told to go on), `plan` (`{ first, said }`: `true` draws the plan in 2D first, from `scene.js` `PLAN`, and the 3D drawing waits for its yes; a scene made before this question has no `plan` key and is let through). They are asked before anything is built, and the work waits for every answer. `new-scene.mjs` empties it and `check-scene.mjs` fails until it is answered.
- **`BRIEF`**: the seed every random choice grows from, the overlay's copy, the loader's two lines, the canvas's `aria-label`, and optionally `vr: { title, text }`, the card a headset shows before entry (the kit's own says how to move). Delete `sample: true`; the check refuses a scene that still carries it.
- **`BODY`**: the camera. Each number is explained in the file and in [camera-body.md](camera-body.md). `BODY.gait` is the wearer's step: `{ cadence, runCadence, bob, sway, breath }`, steps a second, the bounce and sway in metres, and how far the chest rises with a breath while the body stands (a standing chest camera is not a tripod: it breathes and shifts its weight; 0 for a body that does not); left out, a person in boots on Earth (1.85, 2.6, 0.018, 0.014, 0.004). A pressure suit in low gravity is slower and higher (1.5 and 0.028 on Mars); the VR stride and `record-sound.mjs` read the same numbers. These are the series' signature: change one only for what a different device or a different night would change, and say so in the pull request.
- **`WEATHER.gusts`** is one figure for three things, or `{ sound, shake, drive }` for one each: the wind's sound, how it shoves the camera, and how it drives the rain and the ground's ripples.
- **`WEATHER.airGlow`** and **`WORLD.skyFill`** are for a night whose whole sky glows (a storm's dust over a lit town): what the air scatters where no lamp lights it, and the fill light falling off between tall things as under an overcast. Black and `null` in the sample; set them with `PLACE.sky` and `PLACE.ambient` as one light ([light-air-water.md](light-air-water.md#5-light-in-the-air)). **`WEATHER.lensDust`** is dust on the dome.
- **`WEATHER`**: `rain`, `wet`, `gusts`, `lensWater` from 0 to 1; `wind` as a direction on the ground and `windSpeed` in metres a second; `lightning` as seconds between strikes (0: none); `air` as how much the air scatters. Rain at 0 builds no rain at all and the air falls back to `MEDIA.haze`.
- **`WORLD`**: rectangles on the ground, in metres. The shaders are written with these numbers inside them when the page loads, which is why they are data and not arguments.

| `WORLD` key | Covers | Size it by |
| --- | --- | --- |
| `ground` | the drawn ground plane | everything a visitor can see the ground of |
| `walk` | where a body may stand | the place, inside its fences |
| `heights` | the height map of the blockers (0.25 m cells) | every blocker, with a margin |
| `shadows` | the baked shadow maps (0.25 m cells) | everything a lamp lights; a lamp outside it has no baked shadows |
| `air` | the 3D texture of light in the air (`cell` 1 to 1.5 m, `h` its height) | every lamp and its beam; cost grows with volume |

`maxH` on `heights` and `shadows` is the tallest blocker the maps can hold. Heights are stored in eight bits, so a `maxH` of 16 keeps 6 cm steps and one of 64 keeps 25 cm: set it just above the tallest thing.

## scene.js

It exports six things the rig reads before any model exists, and one function. With the models, the first four are what the line drawing shows and the yes is given for ([sketch.md](sketch.md)); after it `check-scene.mjs` holds them, and every part, to the approved round.

```js
export const LAMPS = [ { pos, aim, color, cd, angle, penumbra, head, throw, mount }, ... ]; // at most ten
export const BLOCKERS = [ { x0, x1, z0, z1, h }, ... ];  // upright boxes standing on the ground; with y0, a roof over open ground
export const PATH = [ [x, z], ... ];                     // the walk the page plays by itself
export const SHOTS = [ { name, pos, look, roll }, ... ]; // exactly six
export const PLACE = { duration, still, pattern, sky, ambient, surface, medium };
export async function buildPlace({ scene, drops, renderer, uniforms, lightU, env, rand, quality, step }) {
  return { solids, spouts, movers, update, push, openness, facts };
}
```

- **`BLOCKERS`** are what the baked shadows, the sheltered rain and the sky visibility are worked out from. See [light-air-water.md](light-air-water.md#3-shadows-baked-once-and-the-25d-rule) for the rule that matters most: a blocker never sticks out past the surface it stands for.
- **`PATH`** is followed as a smooth curve through the points. Keep it 0.8 m from every solid: the curve, not the points. On a bend it swings some 0.1 m outside the straight lines between them, so a table 0.8 m from the line is 0.7 m from the walk (`engine.js` `pathClearance` measures the curve, and the drawing's layout check refuses the round). **Every stretch between two points takes the same time**: the curve is timed by point, not by distance, so a stretch twice as long as the others is walked twice as fast with the same step. Space the points evenly, and set `PLACE.duration` to about the path's length over `BODY.walk` (1.45 m/s): a 118 m walk played in 30 s goes by at 4 m/s with a walking step, and reads as a camera on a cart. It is also what a card clip and a poster record, so it should pass the best of the place inside `PLACE.duration` seconds.
- **A walk that stands still on the way** says where in `PLACE.stops`: `[{ at, for, name, look }]`, at that point of `PATH`, for so many seconds, turned to `look` (`[x, y, z]`, the thing the stop is for: left out, the walker keeps facing down the path). With any stop the walk is timed as a person's and not by point: `BODY.walk` by distance, slowing into each stop over 0.9 s and setting off as slowly, and whatever is left of `PLACE.duration` is spent standing at the last point, looking at `PLACE.rest.look` when the place gives one. A duration too short for the walk and its stops hurries the walking to fit, which shows as a camera on a cart: `engine.js` `walkTimeline(PATH, { speed, stops, duration })` returns `hurried`, the second each stop is reached (`arrive`) and the second the walk ends (`end`), so a scene can read its own timing and hang nothing on a guess. A standing body is not a tripod: the chest rises with each breath and the weight shifts (`BODY.gait.breath`), for the page's own walk at a stop and for a visitor who stands.
- **A walk that heads up +z** has its heading at the seam of the angle (`atan2` gives +π on one side of straight ahead and -π on the other), and a turn taken through the numbers is a full spin on the spot in a third of a second. `player.js` takes every turn the short way round; anything else that eases a heading (a sound's pan, a lamp that follows the body) has to do the same.
- **`SHOTS`** are positions at chest height (`BODY.eye`) with a look-at point that stays inside `BODY.pitch`. See [lookdev.md](lookdev.md) for how to choose them.
- **`PLACE.pattern`** is what a `"pools"` head throws (`poolsPattern` in `lights.js`); **`PLACE.surface`** paints the ground through one GLSL function, `fv_markings`; **`PLACE.medium`** picks what fills the air.
- **Which way is which**: three.js is right-handed with y up, so walking toward +z, +x is on your **left**, and the line drawing turns its plan so the walk runs up the page, the walker's left on the page's left. Say "left" and "right" in comments as the walker sees them.
- **`buildPlace`** returns `solids` (required), `spouts` (where water pours off a roof, as `[x, height, z]`), and four optional functions: `update({ time, stage, duration, shot, dt, camera, steady, calm, rig })` each frame (`time` is the clock, which on a visitor's page never loops; `stage` is the second of the page's own walk, 0 to `duration`, for a place where something happens at a set second of it; `shot` is the lookdev frame being held, from 0, or `null`; `camera` is the body's as it stands this frame, and a place may move it further, a blast's shove or a floor that shakes, by turning and shifting it here and calling `camera.updateMatrixWorld()`, by less than the body's 0.38 m so it never enters a solid, as a function of the place's own clock so a held second looks the same twice, and not at all in a lookdev frame or when `calm` says the visitor asked for reduced motion; `rig` is the day's own lights, below), `push(pos, dt)` for anything that moves the body, `openness(pos)` for how much wind reaches the visitor's ears, and `facts()` for whatever the scene's own check wants to read.
- **A place that changes the day's own light** (an eclipse, smoke over the sun, a flash that outshines it) does it through `rig` in `update`: `rig.sun` and `rig.fill` are the sun and the sky's fill as three.js lights (`intensity` in lux, `color`, and the fill's `groundColor`), `rig.sky.gain` (a `Vector3` the clear sky is multiplied by) and `rig.sky.veil` (a `Vector4`: the radiance of smoke or dust over the sky, and in `w` how much of the sky it hides), `rig.air` the air march's uniforms (`uAmbFog`: what the air scatters from all round; `uSunE`, `uSunDir`, `uDensity`), `rig.post` the camera, `rig.renderer` for a picture the place draws of its own (it hands the render target back as it found it), and `rig.redraw(sunToo)` after anything that casts a shadow has moved or gone (the shadow maps are drawn once and kept). Under a clear sun there are two more: `rig.bounce`, a `Vector3` in lux for the light of the place's own that the ground throws back up at walls and undersides (the sun's share follows `rig.sun` by itself), and `rig.reflect()`, which takes the reflections again where `PLACE.reflect` is set (see "A clear day: the light that is not the sun's own"). Keep the values the page began with and set every one from them each frame, as a function of the second, so a capture, a held frame and a visitor's page draw the same second alike. Three things the first scene to use it found:
  - **A light added over a sunlit picture comes out as a black hole.** A pixel holds 60,000 at most. A glow of 50,000 laid with additive blending over a roof of 30,000 passes it, the pixel turns to infinity, and every pass after drops an infinity as black. Lay such a layer on as a screen does, in units of that cap: source factor one, destination factor one minus the source's alpha, alpha the layer's brightest channel over 60,000. Far under the cap that is a plain sum, and it can never pass it.
  - **Stopped down too far, nothing can burn out.** The tone curve clips at `white / lift` times the exposure's grey, so with the kit's sunny floor of -17 stops the brightest pixel a picture holds comes out pale grey. A camera that should burn out (a flash, a welding arc) needs `BODY.evMin` near the sunlit exposure: read it from `study().exposure` (`metered`, `ev`, `min`, `max`) and set `evMin` a stop or two under what the sunlit place gives.
  - **What fills the air can change too.** `PLACE.medium` may be the scene's own (`{ g, halo, glsl, uniforms }`, the `glsl` defining `fv_density(p, t)`), and a uniform of its own, set in `update`, turns a clear day's thin haze into dust that goes by on a wind: carry the noise by how far the air has moved (the wind summed over time), never by `wind * time`, or the banks jump when the wind changes.
  - **The air march reaches 160 m.** What stands further off than that (a city seen from a roof, hills) gets no air from it, and a clear day's far things come out as crisp as near ones. Give each surface its far air in its own shader, by its true distance: wrap the material's `onBeforeCompile`, add a function that mixes the horizon's colour in by `1 - exp(-share * (distance - 160))`, call it on `outgoingLight` just before `#include <opaque_fragment>`, and add a suffix to `customProgramCacheKey`. The sky needs none (it is its own haze); dust or smoke that should also stand in front of the sky is drawn on a shell round the roof, inside the camera's reach, by the same function along each line of sight.
  - **A second sun is a `DirectionalLight` of the scene's own** with a shadow map fitted to `WORLD.shadows`, `shadow.autoUpdate = false`, and `rig.redraw(false)` when it has moved enough to show (a fifth of a degree). It costs one more texture in every lit material: read `study().gl.samplers` after adding it (sixteen is the most some graphics chips take).
  - **A fire that starts part way through is a lamp from `LAMPS` with a `gain`.** `rig.lamps` is the lamps in `LAMPS`' order; set a flame lamp's `gain` (0 to 1) every frame and its light, its glow in the air and its flicker follow, with its baked shadow as drawn. Draw its flames with `buildFlames` and set their `uRad` by the same number.
  - **A walk that ends where it cannot begin fades.** When the place at the last second is not the place at the first (it burnt, it flooded), take the picture down with `rig.post.compensate(stops)` over the round's last second and bring it back over the next one's first (0 is as metered, -15 is black). The meter runs on underneath, so the picture comes back already exposed for the new second. Never in a held frame.
  - **A layer laid over the picture as a screen is capped before it is weighted.** With the blending above, write `vec4(min(colour, cap) * alpha, alpha)`. Capped after the weighting, a thin layer over a pixel already at the cap still passes what the pixel holds, and smoke in front of a flash draws as black squares.
  - **What the event moves is still the drawing's.** A sheet torn off its line, a parasol carried away, plants laid flat: build them where the drawing has them, in a mesh of their own, and move them in the vertex shader or by the mesh's matrix as a function of the place's clock. The drawing's fingerprint reads the positions at load, so it holds, and a held second looks the same twice. A bucket emptied into such a mesh has no material left in the main set: make one for it, or it draws black. What casts the sun's shadow and moves needs `rig.redraw()` while it moves and once after it has stopped.
  - **What falls over stops a walker where it lies.** The player copies the solids once. When the event has moved something that stands in the way (a table on its side, a door shut), hand the solids as they now are to `resolid(list)`, which `place.update` receives, and hand the first list back when the round begins again. Things thrown clear lose their solid; a thing that goes over is turned about the edge of its own box that is most downwind, and its box where it lies is its new solid.
  - **What will be gone is kept out of the sky's map.** By day the kit draws everything that casts a shadow from above once, and shades the sky's fill by it. A sheet on a line, a parasol's cover, a chair that will be blown over leave their mark in that map after they have gone, as a dark patch with nothing over it. Set `userData.noCanopy = true` on any mesh the event will move or take. Under a clear sun the same map makes the shade under a thin cover (a parasol, washing) four stops darker than the sunlit deck, where a camera sees two to three: thin covers are better left out of it altogether.
  - **The ground takes the event through `PLACE.surface.dress(material)`.** The kit builds the ground after the place, with a shader of its own, so dust that lies after a blast, ash or a flood line cannot reach it from `buildPlace`. `dress` is called once with the ground's material before its first compile: wrap `onBeforeCompile` (call the one already there first), change `col` and `r` just before the line that sets `diffuseColor.rgb`, and add a suffix to `customProgramCacheKey`. In the fragment shader `p` is the point on the plan, and by day `fv_groundVis(p)` is the share of sky it sees: one minus that is where dust drifts, at the foot of whatever stands. Throw if the line you patch is missing, so a later kit says so at load.
  - **A small roof can lie under one patch of the ground's asphalt.** The ground mixes concrete and asphalt by a noise 28 m across, and a deck 15 m wide can fall wholly inside a dark patch: measured, a sunlit deck came out at 2,700 cd/m2, darker than the sky over it. Give a small place its floor through `PLACE.surface` (`markings` returning full cover in `w`, with `paver`, `paverSize`, `paverTone`), and read the lit ground's luminance once (`?dbg=1`, the scene target) against albedo times illuminance over pi.

Two rules keep a scene repeatable. Draw every random number from `rand` (seeded from `BRIEF.seed`), never from `Math.random`. And make whatever `update` animates a function of `time` alone: a captured frame must come out the same whichever frame was drawn before it.

**What happens in a place runs on the place's own clock, never on the walk.** `PLACE.duration` is how long the page's own walk takes, and it is tempting to hang an event on it (a ship that lands as the walker arrives): a visitor who stops, turns back or walks faster then sees the ship wait for them, and reads it as a progress bar. Give the place a period of its own (the port's is 240 s: a landing at 8 s, a launch at 140 s) counted on the wall clock, started from 0 in a capture so frames repeat, and give lookdev a switch that jumps it (`?port=N` there), or every look at the event costs minutes of waiting. A `?shot=N` frame holds one moment, `6.0 + (N - 1) * 7.3` seconds: use `?t0=` to move the clock under a fixed camera.

**A vehicle that drives** is a route of straight lines and arcs with a speed for each (slow into a bend, no bend tighter than it can turn), wheels that roll by the distance covered and steer by the arc, and a body that rides what its wheels cross. A list of points joined at constant speed turns on the spot at every point and reads as a toy. Anything painted by world position (dust, wear) swims over a thing that moves: paint a mover in its own coordinates.

**`movers`** lists what moves on its own, as `[x, y, z, reach in metres]` each (at most twelve): a flag, a tarp in the wind, a swinging sign, cups on a mast. The camera's build-up draws those smooth instead of in blocks, and the scene check looks at each an hour after the page opened. Anything whose speed changes (faster in a gust) takes its pace from `gusts().sum(time)` in `engine.js`, never from `time * speed`, and a mesh bent in its vertex shader is made with `paintMaterial({ bent: true })`. All three are in [camera-body.md](camera-body.md#what-moves-on-its-own).

## Modelling calls (`kit.js`, `materials.js`)

All sizes are metres. Each call returns three.js geometry already in place.

| Call | Makes |
| --- | --- |
| `box(w, h, d, x, y, z, ry, rx, rz)`, `rbox(w, h, d, r, …)` | plates, housings; `rbox` rounds the edges |
| `drape(w, h, d, r, x, y, z, { straps, seed, hem })` | a cover or tarp pulled over something: a rounded box with hanging folds, sags, the cloth drawn in flat under straps (local z) and a flared hem ([solid-and-detailed.md](solid-and-detailed.md#what-each-thing-is-made-of)); keep `r` near 0.12 m, a big one is a pillow; `vnoise(x, y, seed)` is the smooth noise it shapes with |
| `strapOver(w, h, r, x, y, z)` | the strap that lies on a `drape` of the same `w`, `h`, `r` at z: a band 5 cm wide, 4 mm proud of the cloth it draws in. Not `rbox`: it caps `r` at half the thinnest side, so a 5 cm band with a big `r` comes out a flat board with square corners standing off the cover |
| `cyl(r0, r1, h, x, y, z, seg, open)` | posts, drums; stands on `y` |
| `rod(a, b, r)`, `beam(a, b, w, d)` | a round or a square bar between two points |
| `tube(points, r)` | hoses, cables, handrails, hoops |
| `lathe(profile)` | anything turned: tyres, cones, bowls |
| `extrude(outline, depth, holes)` with `rrect(w, h, r)` | cut plate with openings; a rounded rectangle to cut |
| `taper(w0, w1, h, x, y, z)`, `bolt(r, h, x, y, z)`, `wheel(R, width, options)` | chamfers, hex heads, a disc wheel with nuts |
| `flat(g)` | hard edges on a faceted part (an eight-sided column) |
| `at(g, x, y, z, ry, rx, rz)`, `twoSided(g)` | move and turn; draw both faces |

`Parts` collects geometry by material name, and `emit(scene, P, materials)` makes one mesh per name:

```js
const P = new Parts();
P.add("galv", box(1.5, 0.07, 0.07, 0, 8.9, 0), cyl(0.07, 0.07, 0.16, 0, 8.88, 0, 8));
P.group(x, z, ry, (p) => buildCab(p)); // build in the thing's own frame, place it in the world
const meshes = emit(scene, P, {
  galv: paintMaterial({ env, uniforms, color: 0xa4a7a8, rough: 0.42, metal: 0.3, rust: 0.5, kind: KIND.metal }),
  decal: decalMaterial(env, uniforms),
  sodium: lampMaterial(uniforms, new THREE.Color(1.0, 0.42, 0.1), 3500),
});
```

- **`emit`** also hands each lit bucket's parts to the glow (their spots, patches and watch are drawn in scenes of their own). Those follow the mesh every frame and hide when it or a parent is hidden, so a lamp on a vehicle is built like any other: `emit` it, put the meshes in a group, move the group in `update`.
- **`paintMaterial`**: weathered paint over steel or concrete. Every painted bucket shares one compiled program, so twenty colours cost one program. `rust` runs from 0 (new paint) upward. `kind` (`KIND.paint` by default; `metal`, `rubber`, `cloth`, `wood`, `glass`, `plastic`, `snow`, `concrete`) says what the bucket is made of and gives it that stuff's fine detail and bump, still in the one program ([solid-and-detailed.md](solid-and-detailed.md#what-each-thing-is-made-of)). `bent: true` is for a mesh the scene bends in its own vertex shader (a flag): its finish and snow are laid out on it as it hangs at rest, in a program of its own ([camera-body.md](camera-body.md#what-moves-on-its-own)).
- **The decal bucket** (the name must be `decal`) holds everything a visitor reads, and none of it is a texture: `sign(w, h, bg, ink, rows, edge)` letters a plate (rows are `[text, letter height as a share of the plate, colour]`), `bands(n, a, b)` with `skin(g, bands)` cuts a part into colour bands along its own u, `swatch(css)` with `tint(g, swatch)` gives a part one flat colour. For anything else there is `inlay(loops)`: closed outlines that never cross, each `[points, paint, far]`, come back as one flat geometry, every outline filled and lying on the one that holds it (an outline in the paint of what its holder lies on is a hole in its holder); `lettering(text, size, x, y, ink, ground, fit)` and `hazard(w, h, a, b, pitch)` return such outlines, `rect(x0, y0, x1, y1)` is one, and `strip(loops, ground, pad)` is the bar a line of lettering turns to far off (the second scene's dial and class diamond are a dozen lines each this way). `far` is `[paint, stroke]`: what a mark turns to when its stroke, in metres, is thinner than a pixel. Place a plate 2 to 4 mm off its surface. `study().marks` counts glyphs traced, letters set, outlines and corners. See [solid-and-detailed.md](solid-and-detailed.md#5-lettering-and-stripes).
- **`lampMaterial(uniforms, colour, strength)`**: lit glass, for lenses, windows, signs and marker lamps. It lights nothing; it is what a lamp looks like. Small lit parts are taken off the scene and drawn as patches on the picture ([camera-body.md](camera-body.md#three-things-stay-out-of-the-build-up)), which happens by itself for any bucket whose material this is.
- **`solid(cx, cz, hx, hz, ry)`** and **`solidLocal(x, z, ry, x0, x1, z0, z1)`**: what a body cannot walk through. See [solid-and-detailed.md](solid-and-detailed.md).

**A name GLSL keeps for itself breaks the shader.** WebGL 2 shaders are GLSL ES 3.00, which reserves words a scene might reach for: `patch`, `sample`, `input`, `output`, `filter`, `common`, `partition`, `active`, `smooth`, `flat`, `centroid` and more. A variable called `patch` failed the mushroom wood's ground shader with "Illegal use of reserved word", and the ground was not drawn. Prefix the scene's names (`vpatch`, `fv_…`).

## Lamps (`lights.js`)

```js
{ pos: [0, 8.75, 4], aim: [0, 0, 4], color: [1.0, 0.84, 0.68], cd: candelaFor(75, 9),
  angle: 1.15, penumbra: 0.75, head: 0.45, throw: "pools", mount: 4.4 }
```

| Field | Meaning |
| --- | --- |
| `cd` | candela at the beam's peak. `candelaFor(lux, height)` in `engine.js` turns "this many lux on the ground under it" into candela |
| `angle`, `penumbra` | the cone, as three.js has it |
| `head` | radius of the lit head in metres: how soft its baked shadows are |
| `throw` | `"cone"`, `"pools"` (a head pointing straight down, throwing `PLACE.pattern`), or `"beam"` (a rectangle, wider across the way it points) |
| `mount` | how far from the lamp its own fitting and support reach: nothing nearer casts a real shadow. A lamp is a point, and a point inside a pole's column throws that column over half the yard |
| `flicker` | 0 to 1: a flame, not a lamp. Its light swells and gutters by up to this share of `cd`, each lamp its own way, as a function of the clock alone, so a captured frame always repeats (0.2 to 0.25 a fire basket, 0.1 a forge's coals under a blast). Its shadows and its light in the air keep the mean |
| `air` | 0 to 1 (default 1): what its light counts for in the air. Below 1 for a lamp that stands for a fire or an engine in thick air, or it veils the whole sky |
| `glare` | `false`: no glow drawn at its head, for a lamp that stands for something with a shape of its own (a flame, a plume, a screen) |
| `move` | `(t) => ({ pos, aim, gain })`: a lamp that moves (headlights driving past, a lantern swinging, a beacon turning, an engine that burns for a while), where it is at clock time `t`, a function of the clock alone so a captured frame repeats; `pos` and `aim` are where it is at `t = 0`; `gain` (default 1) turns it down to 0, off, everywhere it is read. A `"cone"` or a `"beam"`, at most two (`MOVERS`) |

At most ten. Everything else that glows is lit glass with no light of its own. A lamp holds still unless it has `move`: its shadows and its light in the air are baked at load. A lamp with `flicker` changes only its strength, every frame, in `lights.flicker(t, lightU)` (`main.js` and `vr.js` call it), which sets the three.js light and the custom shaders' lamp colours together. Lit glass that should flicker changes `material.uniforms.uColor` in `update`.

**A lamp that moves** has no baked shadow and is left out of the light baked into the air. `lights.flicker` moves it every frame, everywhere it is read (the three.js light, the custom shaders' lamp, its beam in the air); it always holds one of the real shadow maps, redrawn every frame (three at the full look, one at `low`: a second mover there casts no shadow); and its beam in the air is marched as the picture is drawn, unshadowed, so it shows through a wall it is behind. Its fitting and whatever carries it (a van, a lantern's arm) is a mesh the scene moves in `update` from the same function, marked `userData.moves`: the drawing leaves it out and dashes the lamp's route on the plan instead, with the lamp where it starts (labelled "moves", not with a lux figure). A mover may start or pass outside `WORLD.shadows` and `WORLD.air`. `gain` (0 to 1, from the same function) turns it down without a jump: an engine that lights for twenty seconds, a torch switched on. At 0 it still costs its shadow map, so keep the movers to the two that matter.

**A fire is a few hundred candela.** A basket of burning logs, a brazier or a forge's open hearth puts out a few hundred: at the tens a candle-like guess gives, the yard between them was a black hole under walls a lava moat lit, and raising the fill light from the sky changed nothing a camera could see. Give a fire its colour in linear light (below).

## What the page reports (`study()`)

`window.__SKILLBAY__.study()` is what the checks read. Useful by hand in the console too.

| Field | Says |
| --- | --- |
| `gl` | `{ units, programs, failed, samplers }`: texture units this GPU has, programs built, programs that failed to link, the most textures one reads |
| `shadowMapError` | metres between the baked ceiling map and `shadowCeiling` at sixty spots |
| `pathClearance`, `clearHere`, `solids` | the walk's least gap to a solid; whether the body stands free; how many solids |
| `triangles`, `calls` | the last frame as a whole, the mirror and every pass included |
| `exposure` | `{ metered, ev, min, max }`: the meter's reading (log2 of the picture's luminance), the exposure it gives in stops, and the two ends it is held between (`BODY.evMin`, `BODY.evMax`) |
| `size`, `sceneSize`, `scale`, `sub`, `fine` | the picture, the scene behind the lens, the governor's scale, draws of the scene per frame, and how many times finer the picture is than the size the drawings are counted from (1 in a capture, on a screen with no more pixels than the picture, or while the governor has it given up) |
| `middleSize`, `airKept` | what only a live frame has: the size of the middle's second drawing (`null` in a capture, on the low tier, with `?fovea=0`, or while the governor has it switched off), and whether the air's grain is kept out of the old picture's range (by day) |
| `load` | `[step, ms]` marks through the load |
| `sound` | `{ started, muted, footsteps }`; `footsteps` is `{ sounded, recorded, pack, bounces }`: boots sounded so far, how many were recordings, the pack's state, and the bounces of the camera so far. Boots and bounces rise together while the sound is on |
| `layout` | the lamps, blockers, walk, frames and `WORLD` as built |
| `act({ walkThroughs: true })` | every drawn surface between 0.3 m and 1.75 m that a body could pass through: must be 0 points |
| `act({ place: [x, z], face: yaw, engage: true })`, `act({ clear: [x, z] })`, `act({ solids: true })` | drive the walker; ask about a spot; list the solids |
| `act({ rung: 2 })`, `1`, `0` | the governor's top rungs as a machine that falls behind takes them: the finer picture over the middle's own drawing, the usual picture over the same lighter middle, no middle; returns the picture's size. The checks draw a frame at each |

## Switches in the address

| Switch | Does |
| --- | --- |
| `?capture=1` | the release tools' mode: nothing runs by itself, `seek(t)` draws a frame built from eight draws of the scene |
| `?shot=N` | fixed frame N (1 to 6), at its own fixed moment; `&cam=x,y,z,lx,ly,lz` frames any spot |
| `?dbg=day` | the models in flat daylight on dry paint, no camera body: how to look at modelling |
| `?dbg=raw` | the night scene without the camera body (`&exp=` sets exposure): how to tell a scene fault from a camera fault |
| `?dbg=time` | logs each step of the load with the graphics card caught up |
| `?dbg=1` | exposes `window.__fv` (`world`, `renderer`, `uniforms`, …) for timing by hand |
| `?quality=low` or `high` | the tier, instead of the guess |
| `?taa=0`, `?taa=1`, `?keep=`, `?scale=`, `?mp=` | the build-up off; one draw a frame in a capture (the live path under `seek`); how much of the old picture stays; hold the scene at a share of the picture; the pixel budget in megapixels |
| `?still=1` | with `?shot=N`: the walker stopped (no borrowed walking motion), for judging what things are made of |
| `?t0=N` | the place's clock as it reads N seconds after the page opened, and running in a `?shot=N` frame (which otherwise holds one moment): how to watch a flag from a fixed camera, and how to see what only goes wrong once the page has been open a while |
| `?movers=0`, `?mkeep=`, `?msig=` | what moves on its own (`movers`): the build-up's care for it off; the old picture's share there (0.35); how wide one frame's samples are spread there, in scene pixels (0.5) |
| `?fovea=0`, `?fovea=up,across,density,rim,samples`, `?airbox=0` | a live frame without the middle's second drawing, or with another reach (in picture heights from the centre), density (scene pixels for a picture pixel at the centre), rim (where the mixing starts, as a share of the reach) and multisampling; a live frame by day without the air's range ([camera-body.md](camera-body.md#what-only-a-live-frame-does)) |
| `?fine=`, `?fmp=` | a live frame's picture held at so many times the usual size (1 is the picture before there was a finer one; with `?scale=` held as well the governor leaves it alone); the most megapixels it may have (default 3.7, `PICTURE.most`). Under a finer picture the middle's density and both drawings' multisampling follow `PICTURE` unless `?fovea=` or `?msaa=` holds them |
| `?share=` | the smallest share of the picture's size the scene may be drawn at (default 0.7), for trying picture and scene sizes |
| `?shk=`, `?shr=` | the in-camera sharpening's strength and reach |
| `?occ=a,r,er,ea`, `?airnear=` | by day: the fine shade's strength and radius in metres, the edge rime's radius and strength (`0,0.5,0.022,0` is off); the distance over which the haze comes in |
| `?grain=0`, `?glow=`, `?rg=`, `?sg=` | a clean sensor; glow strength; rain gain; splash gain |
| `?air=haze`, `rain` or `blizzard` | swap what fills the air |
| `?cover=0..1` | by day with snow: how much snow lies on things (1 as built) |
| `?sng=` | by day with snow: the blowing snow's gain |
| `?weather=rain:0.3,wet:0.5,air:0.002` | try other numbers of `WEATHER` without editing `config.js` (any of its numeric keys) |
| `?fov=50` | with `?dbg=day`, the lens the models are looked at through (default 70 degrees) |
| `?relink=0` or `1`, `?cold=word` | force the second shader build off or on; make every shader new to the browser's cache |
| `?vr-stats` | in a headset: the frame rate, the script's milliseconds and the level on the menu and the hip, and a count of anything but draws between the eyes (with `?dbg=1`, `window.__FV_VR__` has the air's and the mirror's sizes and the exposure) |
| `?vr-bench=<token>` | in a headset: times the scene one change at a time and posts the report to the deployment ([vr.md](vr.md#8-on-the-headset)) |

## Daylight: an overcast, and snow

Added by the second scene (`whiteout-polar-station`). `config.js` `DAY = null` is the night the kit was cut for, and every file draws it byte for byte as before. Setting `DAY = { lux, sky, albedo }` switches the same files to a place under an overcast: fog, a storm, a whiteout. With `WEATHER.snow` above 0 as well, the ground is snow and the rain becomes blowing snow.

What changes, file by file:

| File | By day |
| --- | --- |
| `sky.js` | the sky is one grey-white source, `L(up) = L0 (1 + 0.6 up)` with `L0 = lux / (1.4 pi)`, so open level ground gets exactly `DAY.lux`; exports `DAY_SKY`, `DAY_SNOW`, `DAY_AIR` (what the air scatters: the mean of sky and ground) |
| `main.js` | the hemisphere fill is the overcast in lux (`sky`, `sky * albedo`, `lux`); the canopy map is baked after the place is built ("Reading the sky"); the mirror is not drawn on snow; a medium with a `tFlow` uniform (`withSpindrift`) gets `buildFlowMap(BLOCKERS, PLACE.mounds)` |
| `shadows.js` | `buildFlowMap(blockers, mounds)` and `FLOW_GLSL` `fv_flowH(xz)`: what the wind blows over, the blockers' tops and the scene's drifts (`PLACE.mounds`, each `{ x, z, len, wid, dir, height(u, v) }`), on the height map's grid. `bakeCanopy`: everything that casts a shadow drawn straight down once, the height of the highest surface over every 12.5 cm; `fv_dayVis(p, n)` asks it how much sky a point sees (eight directions at 0.35, 1, 2.6 and 7 m, and a roof term read 16 cm out from the face); the ground's share baked once. Thin things are kept out with `mesh.userData.noCanopy` (poles, stakes, ropes, wires: on that grid they roof their own sides and go black) |
| `post.js` | the dome by day in snow is its own lens shader (`LENS_SNOW`, `WEATHER.lensSnow`): melt beads in the middle, beads frozen white and a crust packed onto the cold windward rim (night keeps the old shader text byte for byte); a medium's own `uniforms` go to the march. The air march conserves energy (`a = 1 - exp(-density dt)`) and stores the mean light and mean thickness along each ray, not their sum; every reader finishes it at its own distance (`glsl.js` `fv_airAt`), so edges stay sharp in front of white air. The exposure may stop down to -14 EV, the bloom's Karis weighting uses a 64 times higher threshold (or the bright day dims the bloom into dark beads). **Fine shade** (`occl`, a pass between the scene and the build-up): the canopy map's cells are 12.5 cm, so the dark in a louvre slot, round a door or between road wheels is read from the scene's depth instead, nine points within half a metre round each pixel (six on the low tier) turned every frame, with a lighter hand on white surfaces, and rime on edges that stick out into the wind. The in-camera sharpening is held off only beside blown-out white (at night beside anything bright, which by day is everything) |
| `air.js` | `withSpindrift(medium)`: the ground blizzard rides over drifts and roofs and is torn off their lee edges in sinking plumes, read from the flow map (four looks at it a step within 30 m). `MEDIA.blizzard`: thinning with height, gust banks, streamers, sheets of snow racing past within 14 m, and a ground blizzard tens of times denser below the knee; the extra fades in from 1 m to 4 m, and the whole air from a quarter at 0.5 m to all of it at 4.5 m, because near the lens the snow is the grains `rain.js` draws, not a veil (counted twice, it greyed a door at 1.5 m more than a building at 8 m) |
| `ground.js` | `buildSnowGround`: sastrugi as a repeating tile, and the scene's `PLACE.surface.snow`, a GLSL `vec4 fv_snowMarks(vec2 p)` (pressed relief, trodden, stained, scoured) drawn once at load; hollows bluer, and a hollow that is also scoured (a wind moat) darker and bluer still |
| `glsl.js` | `fv_airAt` shortens the distance the haze is applied over by `WEATHER.airNear`: `d - airNear (1 - exp(-d / airNear))`. The flakes within a few metres are drawn one by one, and the medium's banks, streamers and sheets multiply to several times its nominal thickness there, so without it everything within reach is a pale shape (0: off, the kit's default; a whiteout: 6) |
| `materials.js` | paint, plastic and concrete are never one colour by day (`DAY_FINISH`): grime in clouds and runs, chips to dark steel with rust at their hearts, a few short scuffs, all scaled by the bucket's `rust`; worn edges go to dark steel; detail fades only below 1.2 to 3.5 pixels (2 to 6 at night); fine frost is a thin veil, since seen from further than its grains resolve it greyed black rubber. Snow on every painted part: lying on what faces up and sees the sky (and on ledges under overhangs within 2 m, where the wind carries it), wind crust, packed low down, the feet banked, lee dust and fine frost. `paintMaterial({ snow })` scales it per bucket |
| `rain.js` | `buildSnow`: a dense deck of grains within 4.5 m and a sparse one to 16 m, streaked by the body's own shutter, lit like the air and laid over what is behind at the air's transmittance |
| `sound.js` | snow hissing past the hood, the hood buffeting, boots on cold snow made one by one (`snowStep`: crunch, creak, weight) |
| `vr.js` | the same air for each eye (`uFvProjInv`), and an even white air at the lightest level instead of none |

The scene's own work by day: `DAY` and the weather in `config.js`, the marks in the snow (`PLACE.surface.snow`, including a moat in front of each thing that stands: whiteout-polar-station's `fv_moat` in `scene.js`), lee drifts behind what stands (the scene's `drift` helper in `yard.js` returns its own solids; list them once and hand the same list to the air as `PLACE.mounds`), the medium (`withSpindrift(MEDIA.blizzard)` when things stand in a gale), `WEATHER.airNear` with a thicker `air` to keep the distance as white, and the camera's `key` (snow is metered bright: 0.6) and `sharpen` (1.2 in flat light).

**What snow does in a gale** (researched for whiteout-polar-station 1.0.2, to settle whether snow builds up on the ground and on the lens). At 20 m/s and more, snow does not build up evenly on open ground: grains bounce along in a layer 10 to 15 cm deep and the wind takes away about as much as it brings, so open snow is carved (sastrugi, glaze), not filled. It piles up where the wind slows: in the lee of anything standing (drifts), in hollows and old tracks (half filled), on faces turned away. In front of anything standing the wind dives and digs a moat, deepest at the windward face, with tails past both flanks. On tops (a roof, a vehicle, a drift's crest) nothing settles: it streams off the lee edge as spindrift. In the minute or two of a walk the growth is a centimetre or two, so nothing should grow while the visitor watches. On a camera's dome dry snow mostly bounces off; what stays is melt beads where the camera's warmth reaches, beads that freeze white near the cold rim, and a crust packed onto the windward rim that builds for a minute and is shed by a gust. All of it is far out of focus: soft glow, never a shape. What is still night-only: lightning, the wet ground's mirror, the rain's crowns and roof streams.

### A clear day: the sun

`DAY.sun = { azimuth, elevation, lux, color }` on top of `DAY` makes a clear day. `DAY.lux` and `DAY.sky` are then the blue sky's light alone (10,000 to 20,000 lux on open ground on a clear day), and the sun adds its own: `lux` is what it gives ground square to it (60,000 to 100,000 near noon, much less low down, where its light crosses far more air), `color` warmer as it sinks. `azimuth` turns from -z (0) toward +x (90); `elevation` is 2 to 90 degrees (check-scene).

| File | With a sun |
| --- | --- |
| `sky.js` | `SUN`, its direction and strength. The sky is the CIE standard clear sky (brightest round the sun and toward the horizon), deeper blue overhead, paler low down and warmer round a low sun, scaled once at load (a sum over the sky) so that open level ground gets exactly `DAY.lux` of `DAY.sky`'s colour. The disc is half a degree across at 50,000 cd/m2, about what a half-float picture holds, and is left out of the reflections' bake (the sun's own light draws the glints). `DAY_SNOW`, the open ground's radiance, and `DAY_AIR` count the sun's light on the ground. `buildSun`: a directional light in lux, its shadow map over all of `WORLD.shadows` from 0 to the maps' `maxH` (4096 across, about 3 cm a texel on 112 by 80 m; 2048 on the low tier) |
| `main.js` | the sun's shadow map is drawn once, and again every frame only while a mesh that casts a shadow moves (`userData.moves`: animals, a van), which costs a pass over the place's geometry each frame. The hemisphere fill's ground is the ground's share of the sky and the sun. `study().daylight.sun` reports it; `shadowMapError` reads the sun's ceiling too |
| `shadows.js` | the sun's ceiling for the air, from a lamp 2 km off along its direction (the map is a degree or two across from there), in the twelfth channel, which no lamp holds (`SUN_AIR_GLSL` `fv_sunLit`). Every standard material holds its light under what a half float holds: a sunlit glint passed it, and a pixel over it is infinity, which every pass after drops as black |
| `post.js` | the air march adds the sun, weighted by the medium's forward scattering, where the blockers leave it: a bright haze toward the sun and shafts through a thick one. The exposure may stop down to -17 EV (sunlit paving is some 5,000 cd/m2), and the bloom's Karis weight starts sixteen times higher again |
| `vr.js` | the sun's shadow map is redrawn with the moving things in a headset too |

The scene's own work on a clear day: `DAY` with its sun; a camera for daylight (on the test yard: `key` 0.5, `white` 4, `grain` 0.3, `shutter` 0.15, `saturation` 1.15, `corners` 0.62); `WEATHER` dry (`rain` 0, `wet` 0, `lensWater` 0) and a thin air (`air` 0.0006 a clear afternoon; 0.012 a hazy morning, where the glow toward a low sun is most of the picture).

### A clear day: the light that is not the sun's own

Learnt on a sunlit roof, where a first pass looked like a clay model: paving, parapet and linen all one chalk, and black under everything on legs. A clear day's picture is carried by the light that reaches a surface second-hand, and the kit now works three kinds of it out at load.

| What | How | Where |
| --- | --- | --- |
| **Sky under a cover** | The canopy map kept only the highest surface over each cell, so a tank on a stand, a table or a panel on a frame was solid to the ground and the paving under it took no sky at all. It now also keeps the lowest face that looks down (a thing with none stands on the ground), and for each covered cell the share of sky the ground there sees: sixteen ways out, cell by cell for 7 m, to where the cover ends or something stands to the ground under it. Legs let the sky in; a room's walls shut it out. Beside a raised thing only the band between its underside and its top is hidden | `shadows.js` `bakeCanopy`, `fv_can`, `fv_dayVis` |
| **Bounce off the ground** | The lit ground is drawn once from straight above (12.5 cm a texel, with its mips), leaving out all that stands more than a hand over it, so the patch under a tank is drawn in the tank's shadow. A wall or an underside reads it a little way out along its own facing and blurred by its height: bright and paving-coloured over sunlit paving, dim over shade. The ground itself takes back half of that from whatever hides its sky (the ground map's second channel). It follows the sun as a place turns it; `rig.bounce` (a Vector3, lux on a face turned down) adds a light of the place's own | `bakeBounce`, `BOUNCE_GLSL`, `uniforms.uBounce` |
| **Reflections of the place** | `PLACE.reflect: [x, y, z]`, an open spot at eye height, has the reflections taken there from the lit place itself (a 256 cube, filtered into the texture every material already holds), so a steel tank holds the paving and the parapet and not only sky. `rig.reflect()` takes them again: about a frame's drawing and the filter, so on a cut or while the picture is one colour, never every frame | `sky.js` `reflectPlace` |

- **Only on level ground under `DAY.sun`.** On `WORLD.terrain`, under an overcast or at night the three are off and the fill is as it was.
- **A wall with no thickness is not seen from above.** A hut of single sheets reads as a roof on nothing, and sky comes in under it. Give walls thickness (a few centimetres is enough for the map's cells), or keep the inside out of sight.
- **A face that looks down must be wound to.** The map tells an underside by its winding. A box built inside out and drawn double-sided reads as a sheet at its top.
- **Mark what will go** `userData.noCanopy` as before; the bounce map is of the ground alone and needs no mark (`userData.noBounce` leaves a mesh out of it).
- **One spot's reflections serve the whole place.** Choose it in the open; beside a wall or a sheet, every glossy thing in the place holds that wall.
- **Expose for it.** With bounce and sky in the shadows the picture no longer needs lifting: a sunlit roof wants `key` about 0.42, which puts pale paving near three quarters of white, a white sheet in the sun clearly over it and a shadow two stops under. At 0.6 everything pale crowds the top of the curve.
- **What it costs at load:** the sun's shadow map is drawn for the bounce map (it would have been drawn for the first frame), then one top-down pass over the ground and six small ones for the cube. Four of three.js's filter programs stay alive when `PLACE.reflect` is set. A material other than the ground reads one texture more (`tBounce`): count `study().gl.samplers`.

**Weighed and left out**, so nobody weighs them again without a new reason: a second renderer with screen-space bounce and reflections (the kit's materials are GLSL patched into three.js's own, which that renderer does not take, and screen-space bounce cannot see ground the frame does not show: the paving behind the camera is what lights a wall); baked lightmaps (nothing here has a UV; the bounce map is the same idea drawn once from above); an image for the sky or scanned models (the kit is code only); path tracing (not at a walking frame rate on the machines these scenes are timed on).

Not yet: the sun holds still (no hour passing); the ground's own hills cut its light on surfaces only when the scene sets `castShadow` on its ground (check the slope for acne first) and never in the air; nothing outside `WORLD.shadows` is shaded; looking into the sun glares less than a real lens; snow under a sun has not been tried; the kit's ground shows its night stains by day.

## A night with no lamps: uneven ground, a headlamp, night vision

The third scene (night-vision-mountain-forest, 2026-12-03) is a forest trail up a mountainside on a moonless night. It taught the kit four things, each off by default so the first two scenes draw as before.

- **Uneven ground** (`config.js` `WORLD.terrain: true`). The scene builds its own ground and returns it from `buildPlace` as `ground` with `heightAt` (what a boot stands on) and `groundAt` (which ground is underfoot, for the boots' sound). The kit then leaves out its flat floor and its wet mirror, the walker follows `heightAt`, and the walk-through check and `check-scene.mjs` measure heights over that ground (`study().groundHere`, `layout.shots[].ground`). The trail must be **one resampled line** (`TRAIL_LINE`) used by the ground, the shader, the solids' clearances and the walk; a walk on a smoother curve than its bench leaves the tread at every switchback.
- **A headlamp** (`BODY.headlamp`): a spot light on the forehead that follows the head, `mount` above and ahead of the chest camera, `tilt` below its line, a hot spot (`cd`, `spot`) in a flood (`angle`, `flood`, `penumbra`), its own shadow map, and its light in the air drawn with the same profile (`main.js` `LAMP_PROFILE`, the `uHl*` uniforms in the air march). L switches it. It was the kit's first lamp that moves; lamps that drive past or swing came later (`move`, [Lamps](#lamps-lightsjs)).
- **Metering for a black frame** (`BODY.meter`): 0 meters the log average (a street full of lamps), 1 the plain mean (one lamp in the dark). With the log average, a frame that is mostly black opens the camera to its limit and everything the lamp touches blows out.
- **Night vision** (`BODY.nvg`, N): every material can carry a near-infrared reflectance and swap to it under the tube (`materials.js` `NIR_GLSL`, `fv_nir(colour, base, nir)`, `uFvNvg`; a scene's own materials call it once their colour is final). The final pass becomes the tube (`post.js`: gain, automatic brightness, halos, photon noise and sparks, saturation, a fibre-optic honeycomb, phosphor, the eyepiece's circle). An infrared illuminator replaces the headlamp (`ir`, `?ir=`). In a headset a negative tone-mapping exposure makes every material's own tone mapping the tube (`vr.js` `FvTube`). Keep the illuminator weak, or its pool blows out and the tube clamps down on the rest.
- **The white lamp under the tube.** The white headlamp switched on under night vision must do what it would in life: put something blinding in the eyepiece. Bringing the tube down puts the lamp out and taking it off puts it back (`main.js` `toggleNvg`; `?nvg=1` opens with the lamp off, `?nvg=1&lamp=1` with it on). L under the tube lights the white lamp as well: the tube sees it at `nvg.white` per candela against the illuminator, its automatic brightness clamps within a few frames (`nvg.abc`, the lag pair used while the tube is down) but only as far as `nvg.floor` stops, so the beam's pool burns out about one and a half stops over, its halo swells with how far over it is (`over` in `post.js`), and what the beam misses drops into black. Measured on the forest's shots: starlight and the illuminator meter to a tube gain of about 7 stops; the white lamp would need -1. A floor of 2 burned the whole eyepiece out; 0.5 keeps the trees beyond the pool.
- **A lamp in the place, under the tube.** A hut's porch bulb seen through night vision was a white cloud a tenth of the eyepiece across from 45 m, and filled the whole circle at the door. Two causes, both fixed in `post.js`.
  - The tube metered the wrong thing. The camera's meter reads the scene from a few dozen points before the glows go in, so it never saw the bulb and the gain stayed at about 6 stops. The tube now has a meter of its own in the green channel of the exposure target (`meter`, `adaptMat`): a centre-weighted average of the glow's smallest level, which holds the lit glass. It reads 6.4 stops of gain from 45 m, 2.2 from 25 m, 0.4 at the door and -1.3 (held at the floor) under the lamp. The headset keeps the camera's meter (`meterAir` writes it to both channels).
  - The glows were the camera's. `soft`, `softer` and `glare` are lens bloom: each up level of the chain is 62 percent the level below it, so a few percent of a lamp reaches a hundred pixels out. A camera never notices that, but a tube amplifying eighty times saturates all of it. A tube spreads light only a short way: its halo is a disc about five percent of the eyepiece across. Under the tube the glows are now cut off at the light close round the pixel: `min(glows, tTube × (0.8 + 1.2 × over))`, where `tTube` is `bloom[1].down`, a small blur with no tails. Over even ground the two agree, so the forest under the tube looks as before, and the white headlamp's pool still burns out (the floor and `over` are unchanged).
  - The aperture's six-point stars are off under the tube. The tube had amplified them into rays round the bulb. What the camera films then is the eyepiece, never brighter than its phosphor.
  - To check this, render the lamp under the tube from far, middle, at the door and under it, plus the forest with the white lamp on. Read the meter from `world.post.exposure` with `?dbg=1` (half floats: red is the camera's meter, green the tube's).
- **Lamp off: the sky shows and the floor stays black** (`BODY.evMax`, `post.js` `EV_MAX`; `PLACE.sky.gain` and `.nir`; `PLACE.ambient.nir`). It took three rounds in one evening:
  - First, with the headlamp off the surroundings slowly came into view, where they should have stayed black. The camera opened to the kit's ceiling of 5.5 stops, eight over the lamp-on -2.1 to -2.9. The floor under the trees then came up grey.
  - Capping the gain alone (at -1.5) made everything black, the sky too, so that looking up with the lamp off showed nothing at all, which is just as wrong.
  - The real cause was a floor lit as brightly as open ground. The hemisphere light knows nothing of the canopy, so the floor stood only 3 times under the sky, where under trees it is 10 to 30 times.
  - Now the floor gets a quarter (2.75e-4 lux) and the sky is three times the darkest (a country sky, about 21 mag/arcsec²), with the ceiling at 4.5. Looking up shows the stars and the crowns against them, the hut's lamp shows without the trees round it, and the floor stays black.
  - The third round, 30% less dark, put the ceiling at 4.88. A brightness asked for in percent is log2(1 + p) stops on the ceiling (here 0.38), and it moves only the lamp-off picture: with the lamp on the camera meters well under it.
  - Under the tube nothing changed: `sky.nir` (5 / gain) and `ambient.nir` keep the near infrared as it was tuned, and the frames' means moved under 0.3 of 255.
  - Try others with `?evmax=`, and in the forest `?skyg=` and `?amb=`. Judge lamp-off frames looking up, level, at the far lamp and over the valley.
- **No aperture stars by default** (`BODY.stars`, now 0 in the kit: six rays round a lamp were read as fake). A chest camera has no iris to draw six-point stars. With `stars: 0` the star pass is not drawn at all.
- **Eyeshine only in the hot spot** (the forest's `animals.js`: an animal's eyes shine back only when the lamp is pointed straight at it). A tapetum returns tens of thousands of times what fur does, so a lamp's flood (18% of the hot spot, out to 57°) lit eyes beside the beam before the animal was in it. Eyes now take only the beam's hot spot, which fades out at 1.5 times its width. On the axis they shine as before.
- **A clear sky** (`PLACE.sky.clear`): the night's own glow, brighter low down and toward the towns, a Milky Way, and stars as points that keep their size at any resolution, spread a thousand to one in brightness. Under the tube the airglow is five times brighter.
- **Far lamps far away.** A village 700 m off through a gap in the far ridges is a handful of `lampMaterial` boxes; the kit draws each as a patch on the picture. Aim the gap and the lights along the viewpoint's line of sight, not from the map's centre.

- **Animals that make the calls** (when a call sounds, an animal is there). A place may return `callFrom(name, here)` from `buildPlace`: the point a timed call comes from, or `null` when nothing that makes it can call now, and the call waits (`scape.js`). A call marked `cue` in SOUNDSCAPE is never timed: the place plays it itself with `frame.sound.callAt(name, at)` (an alarm bark as a deer runs off). `place.update(frame)` gets `headlamp` and `sound` for this. A place without animals keeps the old way, a point `dist` away in any direction.

What the scene built for itself and the kit does not have: the height function and the trail's bench, the far ridges, a forest of 900 trees and 780 saplings, the floor's cover, and the bridge and other works. Those are the scene's files (`terrain.js`, `forest.js`, `cover.js`, `works.js`); start from them for another forest.

## A river that glows, lava, and open fire

Added by the fourth and fifth scenes (a ruined town on a river that glows green, and a fortress on a moat of lava). Each is off unless a scene asks for it.

- **A channel that glows from within** (`config.js` `WORLD.river`, `river.js`): a path of straight runs, a width, a level below the street, a colour and a radiance, a flow speed, an albedo for its walls (`wall`), what the lit town gives back (`bounce`), a glowing mist over it (`mist`), a parapet along it (`edge`) and the bridges over it (`spans`, each a stretch along the river and its deck's height). Its light on everything is worked out in closed form (`RIVER_GLSL` `fv_riverLight`): a strip seen across at a distance, less its ends, the near edge, the parapet and the bridge decks that hide part of it. It reaches every material, the air's bake and the mist, and it is no lamp, so it takes none of the ten.
  - **What it lights is shaded by what it sees along the river too.** The light was first worked out across the channel only, so a face turned along the river (a bridge's face over the water, a parapet's end, a tunnel mouth's face) got none and stood black over a glowing river. It now tilts along the river by how much more of the water lies on one side: from a bridge's face, under its deck, all of it lies on one side. A few centimetres into the recesses of a wall below the lip still sees the water.
  - **Everything that moves on it moves rigidly.** A pattern drawn at a speed that varies across the channel (fast mid-stream, slow at the walls) shears a little more every second, and after a few minutes of an open page it is stripes. The water's pattern rides at one speed. Where something should shear (lava's molten skin between its rafts), use two copies that take turns over a short cycle (a flow map), so the shear never builds past one cycle.
- **Lava** (`WORLD.river.kind: "lava"`): no surface between the glow and the eye. Rafts of black crust ride the stream over about two thirds of it mid-stream and jam into a solid margin along the walls; a seam glows where the moving rafts tear past the jammed margin; a finer net of cracks crosses every raft; molten rock wells up round each raft's edge. `glow` is then the colour the lava casts, `radiance` its mean brightness, and the lava's own colour runs with how hot each part is.
  - **Colours in linear light.** The lava read as lit beige stone, and no exposure fixed it: a tint picked by eye as if it were sRGB, (1, 0.66, 0.3) for yellow heat, is a pale peach on the picture. Orange is sRGB 255, 110, 0, which is (1, 0.15, 0) in linear light. Use a black body's colours: about 1000 K for a crack's dull red (1, 0.04, 0), 1500 K for open molten rock (1, 0.2, 0.01), about 1900 K for a wood fire (1, 0.3, 0.05). The yellow and white in footage of lava and fire are the camera's red channel running out first where it is brightest; the tone curve does that by itself.
  - **Most of it is crust.** With rafts over under half the surface, the bright rock between them read as a lit sheet with holes in it; every crack as bright as open rock read as a lit tile floor. Most cracks are barely red; only a few lines run open to the molten rock under them, bright at their core.
  - **Meter it on the plain mean, or halfway.** A frame of dark walls with a strip of lava in it, metered on the log average, opens up until the lava is white; `BODY.meter: 0.5` held both.
  - **Nothing grows over lava.** Stone laid in courses (`KIND.stone`) greens at the foot of a wall over water; over lava the same band is baked dark.
- **Open fire** (`lights.js` `buildFlames({ scene, uniforms, fires, radiance })`): flames marched through a box over each fire in one draw, from `buildPlace`'s `fires` (`{ x, y, z, r, h }`: the top of the bed, its radius, how tall the flames stand; `PLACE.flames` their brightness). A flame adds light to what is behind it and nothing else; its light on the place is a lamp with `flicker` at the same spot. Put the lamp on the side of the flame that faces what it must light: on a post's line, the parapets' inner faces either side stood edge-on to it and stayed black.
- **Ash and embers** (`rain.js` `buildCinders`, `WEATHER.ash` and `buildPlace`'s `embers`, each `{ at, size, count, rise, life, hot }`): ash drifting down in a near box and a wide one, lit by the lamps and the river; embers rising off each fire on its plume, carried by the draught, cooling from orange to dull red. Ash at 0.6 read as snow; 0.3 is a steady fall.
- **Dry ground that stays matt** (`PLACE.surface.gloss`, `.rough`): how much of the mirror a dry ground keeps (0.35 swept concrete; 0.02 loose cinders) and its dry roughness (cinders about 0.95). At the asphalt's 0.6, a fire low over the yard still drew a long streak across it. A dry night also wants `WEATHER.wet: 0`, or the puddles come back.

## Sound (`sound.js`)

`createSound({ rain, gusts, wet, snow, rand })` returns `start()`, `setMuted(v)`, `update(time, { gust, speed, stepPhase, strikes, openness })` and what `record-sound.mjs` reads, `footsteps` (`{ sounded, recorded, pack }`; `pack` is `none`, `wanted`, `in` or `failed`).

| Name | What it is |
| --- | --- |
| `footfalls(phase)` | how many boots have landed by this step phase: `floor((phase + π + STEP_LEAD) / 2π)`. `player.js` turns the phase once a bounce and the picture is lowest at π, so this is one boot a bounce, 0.45 rad (about 40 ms at a walk) before the low point. An odd count is the right boot. `update()` sounds a boot when it changes. Change it whenever `player.js` changes its bounce; the kit's test and `record-sound.mjs` both hold the two together |
| `snowStep(rate, rand, { right, squeak, crisp, weight })` | one boot on cold snow as samples, about 0.4 s: a load curve (heel, forefoot, push-off), about 2,400 grains a second under it ringing between 340 Hz and 8 kHz, a creak near 1 and 2 kHz that climbs as the snow packs, and noise under 300 Hz with a thump for the weight. Four are made for each foot as they are needed (1.5 ms each at 24 kHz) |
| `SOUND_PACK` | `null`, or a function that imports a module `{ RATE, STEPS: { left: [...], right: [...] } }` of recorded boots (mono, signed 16-bit, base64). The kit's is `null`. A scene with recordings names them in this one line ([sound.md](sound.md#6-wiring-it-into-the-scene)) |
| `bed(name, v)` | how loud a bed with `cue: true` in `SOUNDSCAPE` is from now on (0 silent, 1 its `level`), eased over an eighth of a second: the scene calls it every frame from `update` (`frame.sound.bed("roar", v)`) for a sound that follows something in the place, such as engines by their own clock and the walker's distance. `false` for a name that is not a cued bed |
| `STEP` | `{ taken, made }`: how loud a recorded and a made boot are. Set from `record-sound.mjs`, so a boot sits between the weather's lulls and its gusts |

A boot is never the same one twice running, is played 5% faster or slower and a little louder or quieter, and is panned slightly to its side. Running plays them 15% faster and louder. On wet or dry ground (`snow` 0) the kit still plays the first scene's two short bursts of noise: in the night sample they are 14.6 dB under the rain, hardly heard. A place that is heard by its footsteps needs a step maker for its ground, as `snowStep` is for snow, or recorded steps.

## What the kit cannot do yet

Say so in the brief stage instead of finding out at round ten.

- **A sun that moves.** A clear day's sun is built ([above](#a-clear-day-the-sun)) but stands still; dusk and dawn as the hour passes would need its shadow map and the sky redrawn as it goes, and the light baked into the air rebuilt.
- **A mirror on uneven ground, or a slope by day.** Lamp-lit slopes are a module (`slopes.js`, with `WORLD.terrain`: the ground is in the height map and the lamps' shadows are walked over it, [modules.md](modules.md#slopes-slopesjs-uneven-ground-under-lamps)), but the wet mirror is flat ground's alone, and the overcast's canopy map has not been tried on a slope. Steps, platforms and ramps are a module too ([modules.md](modules.md#floors-floorsjs-steps-platforms-and-ramps)); roofs to walk under are blockers with an underside ([light-air-water.md](light-air-water.md#3-shadows-baked-once-and-the-25d-rule), rule 6).
- **More than two lamps that move, or a moving lamp's shadow in the air.** Two lamps can move (above); their beams in the air are not shadowed.
- **More than ten lamps.** People and animals are modules, not the kit ([modules.md](modules.md#people-peoplejs-passers-by-and-people-standing-about)); people who sit, run, climb steps or come close enough to need fingers and a face are not built.

Each is buildable. Each is also real engineering of the kind the first scene took (rounds of lookdev, then measuring on the target machine), so raise it in the brief before choosing a place that needs it.
