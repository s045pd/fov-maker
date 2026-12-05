<!-- Powered by https://skillbay.dev -->

# The headset and the gamepad

Every scene made from the kit opens in a headset, on the shared runtime in `<app>/public/demos/_shared/` (`xr.js` and `xr-runtime.js`, which `npx fov-maker init` writes), and walks with an Xbox pad on the page too. `kit/vr.js` is the whole of it; a scene changes nothing there unless it adds something the headset must draw differently (section 5).

Four rules hold: the headset and the page draw the same place with the same code; an eye's resolution never drops; the eyes are at the visitor's own height, seated or standing; an Xbox pad walks and turns, the head looks, and with no pad a pinch held walks slowly.

## Contents

1. [What the visitor gets](#1-what-the-visitor-gets)
2. [What a headset draws, and what it leaves out](#2-what-a-headset-draws-and-what-it-leaves-out)
3. [How vr.js hands the place over](#3-how-vrjs-hands-the-place-over)
4. [The levels](#4-the-levels)
5. [When a scene adds something](#5-when-a-scene-adds-something)
6. [The pad on the page](#6-the-pad-on-the-page)
7. [Checking it without a headset](#7-checking-it-without-a-headset)
8. [On the headset](#8-on-the-headset)
9. [What is and is not proven](#9-what-is-and-is-not-proven)

## 1. What the visitor gets

- **The purple VR button**, first in the toolbar, shown only by a browser that can open an immersive session: Safari on Apple Vision Pro, the Quest browser, a desktop browser with a PC headset. Everywhere else the page is as it was. Before entry a card says how to move; a scene can write its own as `BRIEF.vr = { title, text }` in `config.js`.
- **In the headset** the place opens where the page's walker stood, facing the same way. The head looks. An Xbox pad paired with the headset walks with the left stick where the head faces (or straight ahead of the body, from the menu or the D-pad's down) and snap-turns 30 degrees with the right; a guide low ahead shows what each stick and button does. With no pad, a pinch held and pointed walks slowly the way it points. The pad's X and the menu's rooms go to the lookdev shots (`SHOTS`) that a body can stand at.
- **Nothing is walked through.** Every step goes through the page's own `player.stepTo`, the same slide along faces as on the page; a head pushed into a solid dims the view (`inWall`).
- **The waist menu** has the levels (section 4), turning, seated height and leaving. Leaving puts the page's walker where the head was, facing where it faced.
- **Sound** starts with the button (a browser needs a press for it) and goes on in the headset: rain, wind, footsteps at the visitor's own pace, the place's own layers.

## 2. What a headset draws, and what it leaves out

**In a headset the eyes are the camera.** The camera body is what makes the page look filmed, and every part of it is a camera's fault: worn on a face, it would be a fault of the visitor's own eyes. So none of it is drawn there:

| Left out in a headset | Why |
| --- | --- |
| The bent lens (`uLensK` near 0 in a session) | A bent picture moves against the head and makes people sick. |
| The frames built up over time, the shake offsets | Each eye is drawn once a frame. Edges come from the headset's layer, multisampled above the lightest level. |
| Grain, water on the dome, the glow, motion blur | Screen-space passes after the scene: the runtime draws nothing into a picture first. |
| The walk's bob and sway, the mount's tilt limits | The head moves the eyes. |

**What stays is the place and its light, drawn by the page's own code:** the same materials and lamps, the baked shadow maps and the live shadows of the lamps nearest the head, the light in the air, the rain and the splashes, the wet ground with its mirror, the lightning (softer, since it fills the whole view, and none under reduced motion), all under the camera body's tone curve at an exposure that is metered and lags as the page's does.

How, given that the runtime draws each eye straight into the headset's picture with nothing after it (an eye of Apple Vision Pro is 4493 by 3604 pixels, drawn coarser toward its edges by the browser; no target of the page's could be that large):

- **Every material tone maps itself.** `vr.js` replaces the stub that three.js ships for `CustomToneMapping` with the camera body's curve (Hable to `BODY.white`, the drift of the shadows, the saturation, the black level, the page's dither against banding). Three.js compiles tone mapping only into a program drawn straight into a picture someone looks at, never into the page's own float targets, so the page's programs are untouched. Check both after any upgrade of three.js (the host site's test of the kit fails if either moves).
- **The air** is marched per eye at a quarter of the eye's width (at most 640 pixels), from that eye's own depth drawn small, by the page's own march (`post.airFor`); each surface lays it over itself (`VR_SURFACE`), and light added over the scene is dimmed by it (`VR_LIGHT`). At depth edges the small picture shows as a soft fringe, the price of not marching at the panel's size.
- **Light that is added** (lamp heads, glare, rain) takes the curve's gain but not its black level or shadow drift (`VR_ADD`): those came off what lies under it already.
- **Once a frame for both eyes:** the ground's mirror, at a quarter of an eye's height (at most 512), drawn from a camera that sees what either eye sees; the shadow maps redraw inside it when the set of lamps nearest the head changes.
- **The exposure:** a 128 by 80 picture of what the head faces, with its air, metered every fourth frame as the page meters, packed into two bytes and read back without waiting; until a reading comes back, the page's own exposure stands.
- **The rain** keeps its depth in a headset (`DROPS_VERT`), so each eye's depth test hides what is behind the scene, and falls round the head.

## 3. How vr.js hands the place over

`main.js` calls `attachVr(...)` once, after the place is built, with the renderer, the scene and its drops, the page's camera and uniforms, the world, the toolbar, and two calls: `enter()` (leave pointer lock, hide the card, take over from the walk) and `leave(x, z, yaw)` (stand the walker there and draw the page again). While a session is open the page draws nothing (`render()` returns at once): the headset's frames drive everything.

The adapter (the runtime's contract is at the top of `_shared/xr-runtime.js`):

- `warm(target)` compiles the scene and the drops for the headset's picture; `prime` draws everything once into one pixel of it behind the first frame (the eyes' depth and air, the mirror and the shadows, the meter, the whole place with nothing culled, the rain), so no program, buffer or texture is first used in a frame the visitor sees.
- `update(dt, view)` does everything that is not the headset's picture, in this order: the page's camera to the head (the lamps' ranking, the place's moving parts and the sound go by it), the time, the footsteps' pace, the lamps and their shadows, `place.update`, the lightning, the rain round the head, the sound; then the mirror (and the shadows when due), the metering every fourth frame, and each eye's depth and air.
- `drawEye(camera, target, i)` only draws: that eye's air bound, the scene, then the drops. It clears nothing, sets no target and uploads nothing. A headset's GPU draws in tiles, and anything else between the eyes ends the layer's pass: every sample of the layer is stored and loaded again, hundreds of megabytes a frame on Vision Pro.
- `end(view)` puts back everything a session changed (tone mapping, exposure, lens, the air, the march's steps, the rain's depth test, the mirror's size) and calls `leave`.

Nothing is made in a frame: every target, camera and material is made once in `attachVr`, sized when the headset's size is known, and reused.

## 4. The levels

The runtime's menu offers three, and late frames step the level down at once and climb back while frames keep time (to 0.35 at least, unless the visitor picks Light):

| Level | What the place draws |
| --- | --- |
| 1 · Full (1) | everything: the air marched in 16 steps, all the rain and splashes, the full shading |
| 2 · Medium (0.75) | the air in 14 steps, a little less rain |
| from 0.5 down | the cheapest shading too (`uFvLite`): paint without its weathering, the wet ground without its rain rings and with 4 looks into its mirror instead of 10 |
| 3 · Light (0) | also no air, 40 % of the near rain and none of the far, a plain (not multisampled) layer |

No level compiles anything (the cheap shading is a uniform, not a define), and no level lowers an eye's resolution: the runtime keeps the layer's own size, by the site's rule. The page never sees `uFvLite`: it is read only inside `#ifdef TONE_MAPPING`, which only a headset's programs have.

## 5. When a scene adds something

- **A surface** made with `paintMaterial` (and `decalMaterial`, which is one) already takes the air and the curve, as the ground does. A material of three.js's own kinds calls `withHeadset(shader, uniforms)` (materials.js) from its `onBeforeCompile`, after any other change to its shaders. A `ShaderMaterial` of the scene's own adds the `VR_*` chunks from `glsl.js` as `sky.js` does: `VR_VERT` and `VR_VERT_END` in the vertex shader, `VR_FRAG` and `VR_SURFACE` in the fragment shader before its tone mapping. Without them it shows in a headset as if there were no air in front of it.
- **Anything that glows** is `lampMaterial` (it already ends with `VR_LIGHT` and `VR_ADD`). A blended or additive material of its own ends with `VR_ADD` in place of three.js's `#include <tonemapping_fragment>`, or it is darkened twice.
- **Anything thin and fast** goes into `drops`, like the rain: it is drawn after the scene in each eye.
- **Anything that changes in time** changes in `place.update(args)`: the headset calls it every frame with the page's camera at the head.
- **A geometry that moves** (a flag, a sheet of plastic, a swinging cable) is bent in its vertex shader from uniforms, never rewritten on the CPU: an attribute changed in a frame is uploaded as the first eye draws it, which `check-vr.mjs` reports as `bufferSubData` between the eyes. whiteout-polar-station's flags first did that (48 to 84 uploads a frame) and now read only the time and the gust (`yard.js` makeFlags).
- **A texture that changes** goes up in `update()` (`renderer.initTexture`) as a new texture, never inside an eye; a canvas written while a frame in flight still reads it makes the browser wait.
- **A shader that is expensive per pixel** reads `uFvLite` and does less from the level's half way down.
- **A scene that is not flat** gives the adapter `floorAt(x, z)` (the kit's ground is flat, so it does not).

Then run `check-vr.mjs` (section 7) and look at `vr-eyes.webp`.

## 6. The pad on the page

On the page an Xbox pad (any pad in the standard mapping) walks too: the left stick walks, the right looks, the left trigger runs. The first push of a stick or press of A takes over from the automatic walk and hides the card, as the mouse does. Under reduced motion, where the page draws only when asked, the page looks for a pad five times a second and starts drawing when one is used. The card says so in one line; keep it when rewriting the card's text.

## 7. Checking it without a headset

```bash
node <skill>/scripts/check-vr.mjs <slug | kit> [asset root] [output dir] [--only quest,visionpro]
```

It installs Meta's WebXR emulator (IWER, pinned) into a scratch folder the first time, opens the scene in headless Chromium with a Quest 3 profile and an Xbox pad it holds the sticks of, and makes two visits, two and a half minutes in all on four CPUs:

- **quest** (Chromium's path, in real time): the button, entry, both eyes drawn and lit, nothing but draws between the eyes (the runtime counts uploads, binds and readbacks while the layer is half drawn: `?vr-stats`), the page idle meanwhile; the left stick walks, never into a solid, and stops at a solid's face; Light's settings (on the CPU every frame is late, so the runtime drops to the lightest level by itself); leaving restores the page where the head was; a second entry.
- **visionpro** (Safari on Apple Vision Pro's agent, so the runtime takes WebKit's path, where a level keeps the layer; every frame on time, so a level picked holds): each level's own settings, the eye's resolution unchanged by any level, leaving.

The stick test walks toward a solid the walk can reach and checks the walker stops at its face. It picks one with room to stand in front of it (clear 0.5 and 1.3 m out from that face): in the mushroom wood its first pick, the nearest solid in front of the start, lay outside the walk's bounds, so the walker stopped at the bounds instead, and the test failed a scene that was right.

It writes `vr-check.json` and `vr-eyes.webp` beside the scene's other evidence and exits 1 on a failure. Run it on the hardened build too, as `check-scene.mjs` is. After a fix, run only the visit that failed.

## 8. On the headset

The emulator proves the logic and the picture, never the speed, and nothing about Safari's compositor or a tiled GPU. That comes from the headset:

- **`?vr-stats`** on the page's address puts the frame rate and the script's milliseconds on the menu and the hip, to be read off in the headset.
- **`?vr-bench=<token>`** times the scene on the headset one change at a time (levels, the `levers` vr.js names: `no air`, `no rain`, `no mirror`, `cheap shading`), under three minutes, and posts the report to the deployment it was opened on (`POST /__vr-bench`): the host has to keep what arrives there, and the static server that comes with this skill does not.

Have whoever wears the headset try, in this order: the button, the first look round (is it the place, and is it the page's colours), walking with the pad into something, the pinch walk without the pad, each level, and leaving (is the page where they stood). Report their frame rates with the level each was read at.

## 9. What is and is not proven

- **Proven in the cloud** (software WebGL, the emulator) on the kit's sample: both visits of `check-vr.mjs` (32 checks, on the readable kit and on its hardened build); the page's own picture byte for byte the same as before the headset was added (the capture poster and a fixed shot); no upload, bind or readback between the eyes at any level; walking stops 0.4 m short of a solid's face.
- **Proven on `typhoon-container-terminal` 1.1.0**, the first scene given the kit's VR after it shipped: both visits on the readable page, 34 checks (the 16 texture units check came with it: 57 programs, at most 12 samplers); its capture poster and a fixed shot byte for byte as before. On the CPU its headset draws about a frame a second and the runtime steps at most a tenth of a second a frame, so `check-vr.mjs` holds the pad for frames as well as for seconds.
- **Not yet measured on any headset.** The first scene's walkable look cost 14 to 16 ms a frame for one 1920 by 1080 picture on an Apple-silicon laptop; a headset draws two much larger views at 90 Hz on a smaller GPU. Expect Full to run below 90 frames a second on Vision Pro and the runtime to settle lower; the numbers belong in this section once they have been read on a headset.
- **Known approximations:** the air at a quarter of an eye's size (a soft fringe at depth edges); added light tone mapped on its own, not with what lies under it; a material that cuts holes with `alphaTest` or moves its vertices is drawn whole in the eyes' small depth.
