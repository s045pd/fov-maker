<!-- Powered by https://skillbay.dev -->

# Light, air and water

A night scene looks filmed when its light behaves like light: it comes from somewhere you can see, it falls off, things cut it, the air shows it, and wet ground hands it back as long streaks. Over twenty-three rounds on the first scene, every large jump in the critics' score came from here, and none from adding detail to an object.

The kit does all of this from one lamp list. This file says how, what a new place has to give it, and the rules that keep it true.

## Contents

1. [One list of lamps for everything](#1-one-list-of-lamps-for-everything)
2. [What each fitting throws](#2-what-each-fitting-throws)
3. [Shadows, baked once, and the 2.5D rule](#3-shadows-baked-once-and-the-25d-rule)
4. [Lit glass: what a lamp looks like](#4-lit-glass-what-a-lamp-looks-like)
5. [Light in the air](#5-light-in-the-air) and [flames, plumes and steam](#5b-flames-plumes-and-steam)
6. [Rain that shows only where it is lit](#6-rain-that-shows-only-where-it-is-lit)
7. [Wet ground](#7-wet-ground)
8. [The sky and the little light from everywhere](#8-the-sky-and-the-little-light-from-everywhere)
9. [What was tried, and with what weather](#9-what-was-tried-and-with-what-weather)

## 1. One list of lamps for everything

`LAMPS` in `scene.js` is the only place a lamp is described: position, aim, colour, candela, cone, head size, what it throws. The same list drives four things, so they cannot disagree:

- the three.js spot lights that light every painted surface and the ground;
- the rain streaks, splash crowns and roof streams, lit per vertex;
- the light baked into the air, which the half-size air pass reads;
- the baked shadow maps, and the few real shadow maps that follow the visitor.

**Units are physical.** A lamp's strength is its candela, and candela comes from what the lamp should put on the ground: `candelaFor(lux, height)`. Exposure is the camera's job, never the lamps'. If a frame is too dark, the meter (`BODY.key`) or the place's layout is wrong, not the candela.

Rough working figures for choosing a first value. They are planning numbers, not a standard; look up the lighting guide for the real kind of place when it matters.

| Place | Lux on the ground under the lamps |
| --- | --- |
| Residential street, footpath | 5 to 15 |
| Car park, depot yard, container yard | 10 to 30 |
| Loading bay, goods platform, building site at work | 30 to 100 |
| Open railway platform | 10 to 50 |
| Petrol forecourt under its canopy, a shop's spill onto the pavement | 100 to 300 |

What sells the picture is the **ratio between the pools and the gaps**. A real yard is bright under a head and close to black forty metres on. An even wash reads as a game level however many lux it is.

**The gaps set the exposure for everything that glows.** The camera's exposure lags and opens up in the dark between two pools, and whatever is lit glass there (windows, a glazed dome, a sign, a grow lamp) is then stops over and burns to white holes, with its colour thrown over half the street. A walk of 125 m under three lamps did exactly that, and none of the six frames stood in a gap. The cure was lamps every 20 to 25 m at a lower strength, so the walk is never far from a pool's edge; dimmer glass only moved the problem. Judge it on `walk.jpg` ([lookdev.md](lookdev.md#2-render-a-round)).

**A lamp that stands for a thing with a shape** (a fire, an engine's plume, a furnace mouth) is there to light what is near that thing, no more. Give it the candela that does that and stop: an engine lamp of 1.2 million candela lit a whole town flat, and 50,000 lit the pad and the tower beside it. Switch its glare off (`glare: false`, or a white ball hangs where the flame is) and, in thick air, give it a share in the air below 1 (`air: 0.3`, or it veils the sky over the whole place) ([kit.md](kit.md#lamps-lightsjs)).

Lamp colours used so far, linear RGB: warm white LED `[1.0, 0.84, 0.68]`, high-pressure sodium `[1.0, 0.42, 0.1]`, metal halide `[0.82, 0.9, 1.0]`, a fluorescent tube `[0.75, 0.95, 1.0]`, a tungsten-lit window `[1.0, 0.62, 0.3]`, a red marker `[1.0, 0.04, 0.02]`. Two colours of lamp in one frame is what makes the shadows drift in colour on a real camera; a place lit in one colour looks flatter.

**At most ten lamps light anything.** Choose the ten whose pools the visitor walks through. Every other lamp in view is lit glass (section 4) with no light of its own, which is also how far windows, marker lamps and a town across the water are done.

**Lamps hold still.** Their shadows and the light in the air are baked when the page loads. A failing tube is its glass flickering (`update` changes `material.uniforms.uColor`), and the pool under it holds steady, which no critic has noticed. A flame flickers in strength only (`flicker`). Up to two lamps may move (`move`, headlights driving past; its `gain` dims it to nothing, an engine that burns for a while): those are left out of everything baked, hold a real shadow map redrawn every frame, and their beams in the air are marched as the picture is drawn, without shadow ([kit.md](kit.md#lamps-lightsjs)).

## 2. What each fitting throws

three.js would take a pattern as a `map` on each spot light. That costs a texture unit per lamp, and ten of them push a material past the 16 units an Apple or phone GPU allows ([fast.md](fast.md#2-sixteen-textures-a-shader)). So no spot carries a map. Every material, the rain and the air bake compute the pattern themselves, the same way, which is also why a pool on the ground and a beam in the rain line up.

| `throw` | For | How |
| --- | --- | --- |
| `"cone"` (default) | bulkheads, bollard lights, a bare lamp | the three.js cone and penumbra, nothing more |
| `"pools"` | a pole or mast head carrying several floods, pointing straight down | one shared texture, `PLACE.pattern`. `poolsPattern(aims, options)` adds an elongated pool per flood, each aim an `[azimuth, tilt from straight down]`, with a little spill straight below. The ground gets bright patches with dimmer gaps, as it does under a real head |
| `"beam"` | wall packs, a flood over a door, a canopy light | a rectangle wider across the way it points, in closed form: no texture |

There is one pattern texture, so every `"pools"` head in a scene throws the same pattern. Give heads that differ different lamp entries with a `"beam"` or a `"cone"`.

**`mount`.** A lamp is a point. A point inside a pole's column, or tight against its bracket, sees that part as a wall across half the sky and throws it over the yard: the sample's pole drew a black octagon 1.4 m across round its own foot until this was added. `mount` is how far from the lamp its own fitting and support reach; nothing nearer casts a real shadow. The default is half the height for a `"pools"` head (the column runs the whole way under it) and a tenth of it otherwise.

## 3. Shadows, baked once, and the 2.5D rule

Shadow maps for ten lamps would cost ten more draws of the scene a frame. Nearly every night place is 2.5D, though: the things that cast the big shadows are upright boxes standing on flat ground, and neither they nor the lamps move (the one or two lamps that may are left out of the bake: section 1). So `shadows.js` draws each lamp's shadow of each box once, at load, into small top-down maps (0.25 m cells):

- **A ceiling map** for each lamp: below this height, a box stands between this column of air and the lamp. Each roof edge and the lamp span a plane; drawing those planes from above with a MAX blend gives the whole map in one draw. Walls, steelwork, rain and the air read it.
- **A ground map** for each lamp: how much of the lamp head the ground sees, from fifteen points across the head, so a shadow is sharp at the foot of a box and soft far from it.
- **A height map** of the boxes, for how much sky a point sees (which darkens the indirect light between tall things) and for where splashes land.

Twelve ceilings come back in three texture lookups, four lamps to a texture.

`BLOCKERS` in `scene.js` are those boxes: `{ x0, x1, z0, z1, h }`. Choosing them is the one judgment the kit cannot make for you.

1. **A blocker never sticks out past the surface it stands for.** A wall reads its shadow 0.45 m out along its normal, clear of its own box. If the box is bigger than the thing (a skip with sloped ends, a vehicle with a bonnet lower than its cab), the surface under the overhang reads itself as an obstacle and goes black. Use the largest upright box that fits inside the thing. In the sample, each skip's blocker is the box over its foot, not over its rim.
2. **Only what is roughly a box and matters at a distance.** Buildings, walls, stacked things, parked lorry bodies, hoardings, tanks. Not poles, railings, people-sized furniture, anything on legs or anything round.
3. **Everything else gets real shadows from the three lamps nearest the visitor** (one on the low tier). Those maps redraw only when the nearest three change, so they cost a few draws per walk, not per frame. A vehicle's blocker can be its box body while its cab and wheels are left to the real maps.
4. **A lamp may hang lower than a roof.** Its shadow of that box never comes down to the ground; it grows taller with distance, and everything behind the box is dark. Wall packs, bulkheads and lit windows are this case and are baked correctly.
5. **Two boxes closer than half a metre shadow each other's facing walls**, which is right for a gap that narrow. A wider gap you want lit needs a lamp that can see into it.
6. **A roof you walk under is a blocker with an underside**: `{ x0, x1, z0, z1, y0, h }`, `y0` the height of its underside, for a canopy, a bus shelter, a deck on legs, the roof of an underpass. Its posts or walls are blockers of their own. From a lamp above its top it throws the slab's shadow: on the ground the whole slab thrown down, so the light that slips in under an edge lands where it should; in the ceilings its edges as a box's and its outline at its underside, so everything under it is dark to that lamp. A lamp hung under its top does not see it at all, so downlights in a canopy light the ground under it and the air round them. Under a roof the ground stays dry (no puddles, no rings, no film: the drip line is soft over a quarter of a metre), paint stays dry, the rain streaks stop at its top and its splashes land on it, the sky overhead counts as gone in the fill, and the camera's dome takes no more drops and sheds those it has over a few seconds (main.js). What is not right yet: light at a slant under an edge onto things standing under it (the ceilings hold one height a column, so they come out darker than they are), rain blown in under an edge, and sound (the scene's `openness` is the place to quieten the wind and add drumming on the roof).
7. **Uneven ground hides lamps too** (`WORLD.terrain`, the slopes module). The ground goes into the height map (blue), and for each lamp every column of the shadow maps is walked toward it over that ground in 48 steps: the column's ceiling is where the line to the lamp would just clear the highest point on the way, kept beside the boxes' own (`fieldCeiling` in `engine.js` says the same in plain arithmetic, and the page compares the two as it does for the boxes). A knoll hides the field behind it, a crest the lane beyond it. Blockers stand at heights over sea level; the maps hold 0 to `maxH`, so the lowest ground is kept at or above 0 and `maxH` clears the highest ground and what stands on it.

The rule the maps are drawn from is also written in plain arithmetic (`shadowCeiling` in `engine.js`), tested in Node against stepping along the line to the lamp, and the page compares its baked maps with it at sixty spots on open ground and five well inside each roof, from every lamp (`study().shadowMapError`, a few centimetres; the check allows 10 cm). The map holds one height per cell, so a cell a shadow's edge runs through is held to the span of heights the rule gives inside it: a thin post's wedge, thrown by a lamp lower than the post, can graze any spot.

What three.js does with a lamp that has nothing to give is skipped: a lamp behind the surface, outside its cone or cut off by a box never reaches the surface model. Most lamps are one of those for most of a place, and that test alone was milliseconds on the first scene.

## 4. Lit glass: what a lamp looks like

The lens you see and the light it throws are two separate things. The light is an entry in `LAMPS`. The lens is a piece of geometry in a bucket whose material is `lampMaterial(uniforms, colour, strength)`: flood lenses, lit windows, signs, marker lamps, the glass of a vending machine.

- Model the fitting the way it is built: a head on a pole is a cross arm and four rectangular floods with visors, not a glowing ball. "Lamps are dots or rings" was an early giveaway.
- Keep each piece of glass a separate part (a box that shares no corner with its housing). The kit finds parts by shared corners and treats each as one small light.
- `strength` is how far past white the glass is: thousands for a flood lens you cannot look at, tens for a lit window, hundreds for a marker lamp. Figures that held: a far window 2 to 5, a window walked past 3, a screen or a status light 20 to 60, a strip of light seen bare about 60, a bollard or marker 300 to 400, a street lamp's head 1,800, a flood's lens 5,000 to 9,000.
- **A strip of light is a line, not a lamp.** A strip under a sign given a lamp head's 1,800 burned out into a white rod as thick as a handrail and lit nothing, because it is no lamp. At 60, 3 cm tall under a small hood, it is a line of light. A part long on the picture keeps its own geometry however thin it is (a patch laid out from its middle would run on past its far end and over whatever stands in front), at least two pixels wide and dimmed by as much.
- **Lit glass is a lamp's lens**: flat, one colour, shining one way. The panes of a glazed dome, a flame or a cloud of lit dust are not lit glass (section 5b). Lit glass on something that moves goes with it, and hides when its mesh is hidden.
- **Glass you look in through is not lit glass either.** A glasshouse built as one barrel of lit glass showed from one side of the street and not from the other (a lit part is seen from the side it faces), and glowed like a tube. Build what is inside instead (racks, trays, plants, the lamp bars over them) and keep the lit bucket for the lamp bars. Everything put in a lit bucket becomes a lamp with a spot, a patch and a watch of its own: a house of crops in one made every leaf a light. Surfaces that carry their own light and still hide what is behind them need a material of the scene's own that writes depth (the kit's paint does not emit, and its lit glass is additive). A long strip cut into segments turns into dashes behind anything that hides some of them: keep a long strip one part.
- In a street of lit windows a visitor walks past at arm's length, tens is too much: at the exposure the lanterns set, every pane burnt to a white hole and the glazing bars went with it. The walled capital's windows (candlelight within) sit at 3, and its oil lanterns' flames at 420.
- A big window lit faintly from inside (a church's great window at night, a few vigil lamps behind it) is one sheet of lit glass behind the tracery and the leading, at well under 1 (the capital's is 0.2), so the stone and the lead read dark against it. Several hundred bright specks scattered over the window were tried first and read as sparkle, not glass.
- Glass smaller than a few pixels is drawn as a patch on the picture, with its glow and its streak on the wet ground steady however the camera moves. That is automatic, and it is the only way a far row of lamps holds still ([camera-body.md](camera-body.md#three-things-stay-out-of-the-build-up)).

## 5. Light in the air

How much light reaches each cubic metre of air is fixed for the whole visit, so `air.js` works it out once: every lamp's cone, pattern, falloff and baked shadow, summed into a 3D texture over `WORLD.air` at 1 to 1.5 m a cell (twice that on the low tier), with a second texture for the direction the light arrives from. A half-size pass then walks each pixel's sight line up to 160 m in 16 steps (12 on the low tier), spaced closer near the camera, and at each step multiplies the baked light by how dense the air is there.

**Air shows where light reaches it, and nowhere else.** Under a black sky that is the lamps' cones alone: there is no ambient fog term, a grey veil over the whole frame was the second giveaway the critics named, and removing it was one of the largest single gains.

Under a sky that glows (a town under low cloud, a dust storm over a lit port) the air is lit from all round as well. With none of that light every far thing fades to black between the lamps while the sky behind it is bright, and the air reads as missing. Give `WEATHER.airGlow` the sky's colour at about the sky's brightness, and far things fade toward the sky. It is one light given three times, and the three must agree: `PLACE.sky` (what is seen overhead), `WEATHER.airGlow` (what the air scatters), and `PLACE.ambient` with `WORLD.skyFill: "overcast"` (what surfaces get, [section 8](#8-the-sky-and-the-little-light-from-everywhere)).

What fills the air is `PLACE.medium`, one of `MEDIA` in `air.js` or your own:

- `MEDIA.rain`: sheets blown through the lamps by the wind, curtains streaked along the rain's fall, mist along the ground and spray torn off roofs. Use `WEATHER.air` about 0.0045.
- `MEDIA.haze`: slow banks that thin with height, for a damp still night. Use `WEATHER.air` about 0.0012.
- `MEDIA.dust`: dust or sand in dry air. Gust fronts tens of metres apart with thin air between them, streamers along the wind, sheets going past the camera, sand hopping in ribbons a hand above the ground, and all of it thinning above the roofs. Use `WEATHER.air` about 0.0009 with a wind of 14 m/s, and `WEATHER.ash` about 0.3 for the grains that run past the lens. Where the air is too thin to carry a sound or push a walker (Mars), set `WEATHER.gusts` to `{ sound: 0, shake: 0, drive: 1 }`.
- `withSpindrift(MEDIA.blizzard)`: the blizzard, plus snow riding over and torn off the tops of what stands and the drifts' crests (`PLACE.mounds`). It shows against what is darker than the air (a vehicle's lee face, a red wall), not against white sky; check it with a difference image of the same frame with and without, because by eye it hides.
- Your own: `{ g, halo, glsl, uniforms }` where `glsl` defines `float fv_density(vec3 p, float t)` and `uniforms` (optional) are handed to the march. `g` is how forward the scattering is (0.55 for rain), `halo` the strength of the glow drawn in closed form round each lamp head. Steam from a vent, dust in a shed, smoke, sea fret and snow are each a density function: where it is thick, how it moves. Three optional strings of GLSL are pasted into the march at each step, for a cloud far thicker than the weather (below): `shade` and `tint` are lines that scale the light arriving at the point (`inS`), `lampShade` an expression for what reaches the point from a moving lamp (of `p`, `uMvPos[m]`, `mvD2` and `dens`).

The glow right round a lamp head is too small for sixteen steps to catch at a distance, so it is added in closed form along the sight line. That glow, and the star and the glare the lens adds, are what make a lamp read as a light in wet air and not a white dot.

**More air, more veil.** After any change that thickens the air, look at the place's brightest moment (a flood seen head on, an engine burning): one bright lamp in thicker air lays a veil of its colour over the whole sky. Thin the medium with height, or give that lamp a smaller share (`air`).

**A cloud thick enough to hide a building** (the dust under a landing ship, smoke off a fire, steam let go: 0.1 a metre and up, twenty and more times the weather) is the medium's density raised where the cloud stands, by uniforms the scene moves on the place's own clock. Thin air forgives four things that such a cloud does not, each found by its failure:

- **It takes out what it scatters.** The night march adds `1 - exp(-dens dt)` of the light at a step and passes on the rest, and stops when nothing is left to pass. Keep that form in anything you march yourself: as `dens * dt`, a far step 19 m long scattered twice the light that reached it and a wall of dust glowed past the lamps that lit it.
- **The lamps' light dies on its way in.** The baked light knows only the weather, so every fixed lamp shone at full strength in the middle of the cloud: `medium.shade` cuts it by how thick the cloud is at the point. A lamp that moves inside it (the engines that raise the dust) is cut by `medium.lampShade`; left out, by the air at the point, counted as half the way. Count it as light handed on from grain to grain, not beam by beam: dust gives back nine tenths of what it takes, most of it onward, so the light dies about a third as fast as one straight beam would (`exp(-0.33 * tau)`). Beam by beam, a cloud thick enough to hide a tower was black: a hole in the night. With no shading at all it glowed evenly right through, like fog round a moon, and had no shape.
- **Its colour is its own.** `medium.tint` tints the scattered light by the cloud's share of the air at the point: a ship's dust is tan, a storm's fine dust grey-white.
- **What is laid on the picture afterwards must be told.** Far lamps and lit windows are not in the scene's pixels ([section 4](#4-lit-glass-what-a-lamp-looks-like)): their spots and patches are added afterwards and know only the weather's even haze. Through a wall of dust that hid the towers' walls, every one of their windows still shone, and drew the towers' outlines. `setLitVeil({ glsl, uniforms })` in `materials.js`, called before the scene makes its materials, hands them `float fv_veil(vec3 eye, vec3 at)`: march the cloud a few steps along that line. Any additive volume of the scene's own behind the cloud (a plume, a flame) needs the same.

Then stand where the cloud is thickest, at its thickest moment, and look for anything that still shows through.

**The march's steps are hidden by an ordered tile, and the filter is made for it.** Each pixel starts its march at one of sixteen offsets, laid out in a tile four pixels square and moved on by a golden step every frame; the pass that softens the air takes nine taps that weigh every column and row of any such patch alike, so the sixteen add up to a march sixteen times as fine with nothing left over, and a tap on something much nearer or farther than the pixel's own counts for little (a pole three metres off keeps its edge against the cloud behind it). The two are one design: change one and the other shows. White noise in every pixel under a five-tap filter passed for sensor grain in thin air and, in thick lit air, was a mottle of blobs a dozen screen pixels across, new every frame: "a mosaic".

Weather that is all movement cannot be judged on a still. `lookdev.mjs <slug> --clip 87-90` writes three seconds of the walk as frames and, where ffmpeg is installed, an mp4.

## 5b. Flames, plumes and steam

A body of glowing gas is a volume the scene marches itself (an additive `ShaderMaterial` on a box round it, `depthWrite: false`, marked `userData.moves` and `passable`, with `VR_ADD` for a headset). The kit has no ready one. Three ways it went wrong on the first, an engine's plume:

- **Over the camera's white it is a white rod.** Anything past `BODY.white` at the exposure the place sets has no shape and no colour left. Keep the envelope under white and let only the core of each jet pass it.
- **An even faint glow gets a hard edge.** The tone curve crushes a weak, uniform glow into a tube with a rim, or a searchlight's beam. Let the density fall away to nothing over a wide margin, and never be even.
- **Without lumps that travel it is a light, not a gas.** Carry the noise along the flow at the gas's speed, break the end up, and give a jet its structure (an engine at sea level shows a row of bright knots; a fire licks and sheds).

- **It does not know what stands in it.** A box of glow summed along the sight line draws over the arms and legs of the tower the flame passes between, and the flame reads as going through steel. Write every solid inside the volume into its march (a few boxes and cylinders in the shader: the sight line ends where it meets one), and look at it from every side a visitor can reach.

Take the colour from what burns, in linear light: methane and oxygen burn blue-violet, kerosene orange-white, hydrogen close to invisible. The lamp that stands for the flame follows the rule in section 1.

## 6. Rain that shows only where it is lit

"Rain is an overlay" was the first giveaway on the first scene. The fix is that a raindrop is nearly invisible unless a lamp is behind it.

`rain.js` draws two decks of streaks round the camera: a dense one within 4.5 m and a sparse one out to 17 m. Each streak is a drop in the world; its quad is stretched on screen between where the drop is now and where it was 1/30 s ago, so near drops make long streaks and far ones short. Its light comes from the lamp list through a phase function that is almost all forward scatter (a lobe of g = 0.95, a weaker one of 0.75, a trace of side light): rain glows in cones round the lamps and vanishes against dark walls. Too forward and it disappears altogether; too much side light and it reads as scratches on the film.

Splash crowns are rings of droplets, on the ground and on blocker roofs, within about 9 m. Further out a crown is under a pixel, so the broken reflections carry the impacts. `spouts` from `buildPlace` pour ropes of water off roof corners.

`WEATHER.rain` at 0 builds none of this.

## 7. Wet ground

Water does most of the work on the ground, and it is where the lamps come back into the frame. For a roof leak, terrazzo or metal inlay, see [where water collects](materials.md#put-water-where-it-can-collect). For a lamp visible in the mirror through a wall, check the footprint of the blocker and try `surface.sealReflections`.

- Soaked concrete darkens far more than asphalt. A film of water covers nearly everything, so roughness is low with patchy gloss; puddles in the low spots are almost mirrors.
- Reflections come from a half-size planar mirror, offset by the surface normal, blurred with roughness and stretched downward in ten taps, so each lamp becomes a long broken streak.
- Rain rings, wind ripples and sheet flow move the normals. Splash crowns only move the reflection lookup, so they show as breaks in the reflections, not as white specks.
- What never moves is drawn once at load: where water stands, the film over the rest, oil stains and asphalt patches go into one texture over `WORLD.ground` (about 10 cm a texel), and grain, pitting and wear into a repeating tile.

A place paints its ground through `PLACE.surface`: the dry colours of `concrete`, `asphalt` and `paver`, the `slab` size, the paint colours, and one GLSL function:

```glsl
vec4 fv_markings(vec2 p) {  // p: the spot on the ground, in metres
  // x: yellow paint, y: white paint, z: tyre tracks, w: laid with paving blocks
  return vec4(fv_line(abs(p.x - 4.0), 0.12) * step(abs(p.y), 20.0), 0.0, 0.0, 0.0);
}
```

Bay lines, hatched boxes, a platform's edge line, a zebra crossing, ruts where lorries turn: all of it is a few lines of this, with no texture.

The ground is flat and it is the mirror. A place whose floor is not wet concrete or asphalt (gravel, grass, sand, timber, snow) needs its own ground material: keep `createMirror` and the baked ground shadows (`withHeightShadow(shader, uniforms, { ground: true })`), and replace what `groundMaterial` paints.

## 8. The sky and the little light from everywhere

`sky.js` draws low cloud lit from below by a town's glow (`PLACE.sky`: the glow's colour and which way it lies) and bakes the small environment map that wet paint reflects: the sky, a dark ground, and a bright blob with a lit pool where each lamp hangs.

That map is seen from one point, (0, 3, 0), and knows nothing of walls: every lamp in it is in the open. So a glossy face turned toward where a lamp hangs mirrors that lamp even where a vault or a wall hides it. In the walled capital the gate passage stood on that point, and two murder holes in its vault, their inner faces turned toward the town, showed at night as two bright squares: the vault lantern, mirrored where it could not be seen. For a single leak, fix the model. Turn such faces away from the lamps (the holes' shafts were leaned back toward the field), make them rough, and close what is behind them. When a hole, a doorway or a recess glows with no lamp in sight, think of this first.

**For a building with several closed rooms**, bake just the sky and ground with `bakeEnvironment(renderer, uniforms, [], PLACE.sky)`. Keep the fittings in the direct lighting pass and use their individual visibility masks for bounced light. A shared environment map has no way to tell which room a surface is in.

Check the planar mirror separately. With the torch off, turn slowly towards a wall with a bright fitting behind it, then walk right up to it. Repeat at the smallest mirror size. If a bright texel slips under a partition, extend the solid wall below the floor in the reflection pass only. Leave the openings clear. If a light sprite expands in clip space, update its depth for the oblique mirror plane too. Add `dot(deltaXY, vec2(projectionMatrix[0][2], projectionMatrix[1][2]))` to `clip.z` for the offset applied to `clip.xy`. Finally walk through the doorway and check that the lamp still lights its own room.

`PLACE.ambient` is the hemisphere fill: under a black sky keep `strength` near 0.04. It is there so shadows are not ink; anything more and "everything has an even grey fill" comes back. Between tall things the fill is cut further by how much sky the point sees (at night by the cube of that share).

**A night whose whole sky glows** is the other case, and the kit's defaults are wrong for it. A clear night's sky is of the order of a ten-thousandth where lamp-lit ground is 1 to 10, so at the lamps' exposure it is black, the frame's top third is black, and a place meant to be under a storm reads as a set in a dark hall. Three settings together:

- `PLACE.sky.base` at a few hundredths to a few tenths: a lit ceiling of cloud or dust that is seen at the lamps' exposure.
- `PLACE.ambient.strength` of 2 to 4. It has no unit: raise it until open ground far from any lamp is about as bright as the sky's lower edge.
- `WORLD.skyFill: "overcast"`, so a street gets its share of that sky and not the cube of it.

It also steadies the exposure. The meter averages logarithms, so a frame that is mostly pure black drives the exposure to its limit and every lamp's pool burns, then the next pool drags it back: the pumping is cured in the black, not at the lamps. And it shows what dry ground lacks. Soaked paving ranged 33 to 1 between its pools and its dark, most of that from reflection; matt dusty ground has no such range of its own, so it comes from lamps that pool (a narrow cone, a wide penumbra, dark left between them) and from what lies on the ground (tracks, drifts at the wall feet).

Lightning (`WEATHER.lightning`, seconds between strikes) lights the cloud from inside and flashes the place; thunder follows by distance. It is off for people who asked for reduced motion.

**A place lit by what it is made of** (the glowing mushroom wood, 2026-12-04: no lamps, no moon, ten glowing growths, a roof of faintly glowing caps and a floor that glows):

- **Change a glow's hue, not its brightness.** Hold every colour to one luminance (`asBright(c, y)` in that scene's `scene.js`: scale the colour so 0.2126 r + 0.7152 g + 0.0722 b = y). Then a lux under a cap is as much light to see by in blue as it was in green, and swapping the hue does not send the exposure, the fog or the bloom off somewhere new. A blue as bright to the eye as a green carries far more energy; that shows as its depth.
- **A roof that glows lights what is under it.** Thousands of faintly glowing gills overhead and a floor glowing underfoot give every surface a little light from above and below. Without it a critic saw "a ceiling of glowing caps lighting nothing under it". Add it after the sky share, at the `lights_fragment_maps` include, so the kit's `irradiance *= fvSky³` does not darken it in the hollows: `irradiance += mix(below, above, 0.5 + 0.5 * worldNormal.y)`, about a fiftieth of what a lamp puts under itself. From below keep it smaller: at 0.05 lux it turned every cap's underside overhead a flat mauve and laid a haze of the floor's colour over the frame.
- **A floor's own glow is an emission, and it must be broken.** Smooth patches of it read as projected pools of light, a felt of it as stickers, thin bright lines of one width as neon cable lying on the soil. Break the patches with a grain a hand across, make lines soft from the middle out and bead them with the same grain, and let cords glow in lengths with gaps. Keep it faint (0.02 cd/m² there): a floor glowing everywhere is what an average meter opens up on ([camera-body.md](camera-body.md#tuning-by-symptom)).

## 9. What was tried, and with what weather

Built and judged over rounds, each in a released scene ([scenes.md](scenes.md)): heavy rain in wind at night; a daytime whiteout with snow on everything; a clear, dry night by headlamp and starlight; a still, dry night under a river's glow; a dry night of ash over lava; river fog an hour after rain; fog and falling drops in a wood lit only by what glows; a dust storm at night over a lit port, with the dust a landing ship raises. Built as the kit's sample and looked at over two rounds: steady rain, soaked ground, four lamps of three kinds.

Not tried in a scene: a clear day's sun (a test yard only), snow at night, rain by day. Treat the first frames of any of those as lookdev round one, and expect the ground or the air to want real work.
