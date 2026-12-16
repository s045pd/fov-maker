<!-- Powered by https://skillbay.dev -->

# Solid and detailed: modelling for a camera one metre away

A chest camera ends up a metre from everything in the place, and every scene is walked at arm's length before it is accepted. The first scene failed on exactly this after blind critics and every automated check had passed it: walking freely, the camera passed straight through parked vehicles, and the models did not hold up close. Nothing solid may be walked through, and anything a visitor can walk up to has to be modelled finely enough to bear it.

A tractor that is a blue box on black cylinders passes from across the yard and fails the moment someone walks round it. And a visitor who passes through a parked chassis stops believing the whole place. Critics looking at six stills find neither. This file is how to model in code so both hold, and how to prove the second one.

Everything is made by code: no image files, no downloaded models. That is a rule for every scene made with this skill. **Nothing a visitor reads or looks at goes through a texture**, whether the picture came from a file or was painted on a 2D canvas at load: lettering, plates, stripes, dials and labels are shapes cut by code, with their paint on their corners ([section 5](#5-lettering-and-stripes)). What is left in textures is the renderer's own working tables, which code fills at load (baked shadows, the light in the air, noise for grain); list them plainly in a report, because "texture" in a profiler does not mean a picture, and never describe anything as "a small picture stuck on": if it is one, change it.

## Contents

1. [Start from real dimensions](#1-start-from-real-dimensions)
2. [What holds up at one metre](#2-what-holds-up-at-one-metre)
3. [Three habits](#3-three-habits)
4. [Buckets, and what they cost](#4-buckets-and-what-they-cost)
5. [Lettering and stripes](#5-lettering-and-stripes)
6. [Nothing may be walked through](#6-nothing-may-be-walked-through)
7. [Look at it in daylight](#7-look-at-it-in-daylight)
8. [The place itself must be accurate](#8-the-place-itself-must-be-accurate)

## 1. Start from real dimensions

Look up the real thing before modelling it and write its dimensions at the top of the module, as named numbers the models, the solids and the checks all read. From the first scene: a terminal tractor 5.1 m long and 2.5 m wide with the cab roof at 3.0 m and a 3.1 m wheelbase on 11R22.5 tyres; a rubber-tyred gantry six boxes wide and one over five high, 6.6 m between bogie pivots, the girder underside at 19.5 m; a quay crane 46 m to the girder on a 30.5 m rail gauge.

Scale is a giveaway the critics name early ("the crane reads as a small gate"), and it is never fixed by detail. A door is 2.0 to 2.1 m, a kerb 0.12 m, a handrail 1.1 m, a platform edge about 0.9 m above the rail, a standard pallet 1.2 by 1.0 m, a street lamp 8 to 12 m, a traffic cone 0.75 m. When the dimension is a standard, use the standard and say which in a comment.

Keep the layout as data (`SHED`, `POLES`, `SKIPS` in the sample's `scene.js`): the lamps hang from it, the blockers are cut from it, the models are built on it and the check's `facts()` can ask about it. A number typed twice will be changed once.

## 2. What holds up at one metre

Model what someone standing beside the thing would look for, and what they would put a hand on.

- **How it is made.** Plate has thickness and a folded edge. A welded box is flat faces with a seam, not a tube. A pressed panel has rounded corners (`rbox`). Sheet is fixed with bolts you can count (`bolt`), and a bracket is cut plate (`extrude`).
- **How it meets the ground.** Posts stand on base plates with four bolts on a concrete foot. Wheels have a contact patch, chocks if parked for weather. Nothing is a prism that simply ends at y = 0.
- **What services it.** Hoses, cables in conduit, a junction box with a gland, a drain pipe with brackets, a padlock on a hasp, a data plate. These are the things nobody notices and everybody misses.
- **What a hand touches.** Grab rails, steps with tread, door handles, a latch. At chest height they fill the frame.
- **Wheels and anything round.** A tyre has shoulders, sidewall bulge and tread grooves (`lathe`), a rim with hand holes and nuts (`wheel`). A sixteen-sided cylinder reads as a cylinder; an eight-sided one reads as a nut unless it is meant to (`flat` for a faceted column).

How much is enough, from the first scene once it had failed up close: a tractor with its chassis about 27,000 triangles, a gantry about 59,000, every piece of yard furniture together about 70,000. Before it, the tractor was a few hundred.

What does **not** need detail: anything the walk cannot get within ten metres of, and anything smaller than a few pixels at 960 × 540 after blur and noise reduction. No critic ever registered either. Far things want the right silhouette and the right lights.

### What each thing is made of

After the second scene shipped, the first thing found wanting in it was the **materials**: what each object looked to be made of. Close-ups a metre from each object showed why: every bucket wore the same rust and grime, so a tarp, a tyre and a fuel tank were the same stuff in different colours, all perfectly smooth; and snow on things faded in over half a metre like camouflage, where real snow ends in a ragged line of grains and stands proud of the surface.

So every `paintMaterial` bucket says what it is (`kind`, from `KIND` in `materials.js`), and the shader gives each kind its own fine detail, worked out per pixel from the world position (no image files):

| Kind | What it adds |
| --- | --- |
| `paint` (the default) | Orange peel in the coat, the long waves of a pressed panel that bend reflections, a rare dent; chalky and duller where it faces the sky; fine scratches to primer; paint knocked off rounded edges and hoops down to dark steel (where the normal turns fast: `fwidth(vNw)` over the pixel's footprint); red rust; oily grime on undersides |
| `metal` (galvanised) | The zinc's spangle, crystals a couple of centimetres across that each catch the sky differently; white rust |
| `rubber` | Mould grain, a grey bloom, roughness that varies |
| `cloth` (tarps, covers, straps, rope, flags) | Folds where it is pulled over things, the weave close up, a fuzz that lightens it at a glancing angle, faded on top |
| `wood` | Grain along the board opened into cracks; silver-grey where weathered |
| `glass` | Smears of grime in the roughness |
| `plastic` (and fibreglass) | A fine chalky skin, slow waves in the moulding |
| `snow` (drifts modelled as meshes) | Grains, wind ripples, lumps |
| `concrete` | Aggregate in the face, pits left by air bubbles, grime instead of rust |
| `plaster` | Limewash, patches of exposed substrate and salts at the foot of the wall |
| `brass` | Warm reflections, dull green oxide and polished wear |
| `bone` | Ivory, porous hollows and fibres on curved surfaces |
| `tile` | Glaze and recessed grout laid out in metres |

See [Colour and surface response](materials.md) for the defaults, how to position runoff at a fitting and how to check a palette in the finished frame.

Each detail is a height in metres (`fv_h`) that bends the normal the way a bump map does: from how it changes between a pixel and its neighbours, so one evaluation a pixel (`BUMP`, after `normal_fragment_maps`). Two rules keep it honest:

- **Real sizes.** Orange peel is about 4 mm across and 15 microns deep; a panel wave 40 cm and a third of a millimetre; a fold in a tarp 10 to 30 cm and a few millimetres. Exaggerate them and the thing looks like clay.
- **Fade before a pixel.** `fv_res(wavelength)` goes to zero once a detail is finer than a few pixels (from the pixel's footprint on the surface, `fv_fp`), so nothing shimmers as the camera moves and far things are not grainy. The same goes for the snow's grains: seen from far, their average.

The headset's lightest level (`uFvLite`) skips the kinds' detail altogether.

Under an overcast a bump shows less than you expect: the sky lights a crease almost as well as its crest. What shows a fold is its hollow seeing less sky, so the cloth darkens in its creases as well as bending its normal. And a cover that is a rounded box stays a cushion whatever the shader does: build it as cloth (`drape` in `kit.js`: a rounded box divided every 5 cm and pushed along its normals into hanging folds that deepen toward the hem, sags on top, the cloth drawn in under each strap with wrinkles running out from it, a flared hem). Keep its corners tight (`r` about 0.12 m on a snowmobile): a big radius is a pillow however many folds it has. Lay the straps on it with `strapOver` (the cloth is pulled flat and drawn in under each one), and give the strap bucket little snow (0.35) so the bands show across the white tops: in a close-up the straps are what says "cover" first. Snow on cloth is not snow on paint: blotches with crisp edges over a dark cover read as camouflage (two blind critics said so), and a solid white coat on the windward side reads as a white box. The wind plasters what turns into it in a thin, uneven coat the cloth's colour shows through, and leaves the rest bare (`SNOW_ON_PAINT`, the cloth branch).

#### In flat daylight

The third pass at the second scene's materials (2026-12-02) found what an overcast does to all of the above. A bump shows by its shading, and there is none: the orange-peel, the panel waves and the mould grain were all there and a tractor's flank was still one flat colour at one metre. Under an overcast a material is **its colour and its small darks**:

- **Colour that varies** (`DAY_FINISH` in `materials.js`, by day on paint, plastic and concrete): grime in soft clouds and in runs under edges, heavier low down; chips through to dark steel with a rust heart, along edges and near the ground; a few short scuffs in the patches hands and loads reach. Each is scaled by the bucket's `rust`, so a new part stays clean. Keep scuffs few, short and faint: long bright ones in two directions read as rain on the paint.
- **Worn edges are dark.** Paint knocked off an edge shows dark steel. Mixed to a mid grey it had the same brightness as the orange round it and showed only as a pale block.
- **Small darks come from the fine-shade pass**, not from the material ([kit.md](kit.md#daylight-an-overcast-and-snow)): a louvre slot, a door gap, the space between wheels. Model those as real recesses and the pass finds them.
- **Thresholds on value noise show its cells.** `fv_noise` is a grid, and a smoothstep across it draws squares: the snow patches and the edge wear were a digital camouflage at one metre. Turn the coordinates off the axes (`mat2(0.8, 0.6, -0.6, 0.8)`), push them about with a second, slower noise, and mix two or three sizes before the threshold.
- **A fine layer seen from too far is a veil.** Frost whose grains are finer than a pixel was drawn as their average, a uniform white film: black rubber came out grey and paint pastel. Keep the average thin (a few per cent) and let the grains carry it close up.
- **Detail may fade later by day.** `fv_res` fades a detail between 2 and 6 pixel footprints at night, where lamps make anything finer sparkle; by day between 1.2 and 3.5, or everything fine is gone by three metres.

**Snow on things ends in a line.** `fv_patch` turns each snow mask into a patch with a crisp edge, moved about by grains at two sizes, and a fringe of loose grains beyond it; on a curved top the snow stops where the slope gets too steep to hold it, not in a fade. Soft-edged masks read as camouflage paint at one metre; hard-edged ones on their own read as peeling paint (the blind critic of the second scene's material round). What makes snow sit *on* a thing is the margin just short of each patch, darker by a quarter where the paint is damp and in the lip's shade (`fv_patch` returns it as `y`), and snow that is lighter on its lumps than in its hollows. Keep the lee faces mostly bare: the wind scours them, and rime grows the other way, into the wind, as streaks of grains along the flow. The snow also stands a few millimetres proud (`fv_h`), so its edge catches the light. A bucket that holds less snow (`paintMaterial({ snow })` below 1: rope, glass, a sign's smooth enamel, which `decalMaterial` sets to 0.6 so the signs stay readable) loses whole patches rather than turning every patch translucent.

#### Under a headlamp, in a forest

On the third scene's preview the first thing found wanting was the materials again: the bark of the trees and the leaves on the ground were too crude. A headlamp shows the floor at one to five metres and the trunks it passes, nothing else, so judge close-ups there under the beam. What answered it (the scene's `forest.js` and `cover.js`; start another forest from them):

- **The first metres are geometry, not a pattern.** Single leaves curled in 3D, in five colours from tan to russet to grey-rotten, some turned over; cones, sticks, roots across the tread, stones with lichen. At five metres they are still separate. The ground's patterns only carry it further off, faded by the geometric mean of the pixel's footprint (the longer side empties a slope seen at a slant).
- **Bark by species, in one shader.** Beech smooth silver-grey with lichen, spruce in flaking scales, fir with resin blisters, ash in a net of ridges, alder in grey plates; which one rides on each corner (`aMat`).
- **Leaves cut in the shader.** A frond, a bilberry stem or a crown's card is a strip of a few dozen triangles whose outline the shader cuts (alpha to coverage). Roughness 0.8 or more, or leaves glint white under a lamp beside the lens.
- **Dull colours.** Dry litter is a fifth of the way to grey and a trail's earth is grey-brown. Under a warm lamp and a camera's white balance anything saturated turns to orange clay.
- **Stand things on the ground as it is drawn.** Read heights off the terrain mesh as its triangles run and sink each thing in a little, or it floats where the mesh and the height function part by a centimetre.
- **A seed per piece from `fract(sin(big))` was the same for every piece** on this renderer: every plank alike. Hash the piece's centre (`fv_hash13`).
- **It is the expensive part.** On an Apple-silicon laptop the floor's patterns were the costliest pass (7 ms a frame at the bridge) and bark the next (3.4 ms): skip detail exactly where it has faded to nothing ([fast.md](fast.md#7-what-a-new-place-can-break)).

#### What years of use look like

A place built yesterday reads as a model before any single thing in it does: large smooth faces, and walls that meet the ground in a clean line. The first working city made on the kit was sent back as "all new". What changed that, judged from the walk at 5 to 30 m:

- **Large features with crisp edges, not fine noise.** A first pass of soft blotches changed nothing on the walk's frames. What reads from a street's width: a band at the foot of every wall where wind-driven sand or splash has taken the finish (higher on the windward side), patches of repair in another batch's tone, a streak under every fitting and joint, one crack every couple of metres with sealant on some, a scuffed band at the height of hands and trolleys.
- **Each make ages its own way.** Paint flakes to primer with bare steel only at the heart of a flake, and chips at edges; a cast or printed wall takes patchwork tone, spalls, cracks and patches; bare metal dulls, streaks and collects dust on what faces up.
- **The ground meets a wall in a heap.** Dust, snow or leaves lie against the foot of what stands, deeper in its lee. A small map made once from the solids (each marks only its own neighbourhood) gives the ground's shader the heaps and their slope. Wheels sweep lanes, the wind lays tongues of dust across the paving, blocks are relaid in patches and along trenches, a few are broken.
- **Paving and dust of one tone hide every mark.** Darken the swept paving under a lighter skin of dust, or no lane, tongue or heap shows. A block's tone varies by a few per cent within a batch (`PLACE.surface.paverTone`): at a quarter either side, blocks half a metre across read as a picture blown up too far.
- **Close-range terms only where they resolve.** Flakes, chips and cracks are computed inside `if (fv_res(size) > 0.0)`, so a far wall pays for none of them: the scene's slowest stretch went from 17.8 to 14.8 ms a frame on a laptop.

The kit's paint knows `rust` and `kind`; the rest is the scene's own GLSL, added after the kit's in the material's `onBeforeCompile` (chain the one already there, and throw when the line it hangs on is no longer in the shader, so a newer kit fails loudly instead of quietly drawing new paint).

## 3. Three habits

These carried most of the realism of the first place, and each is about the place having a history.

1. **Tell what the weather and the hour did.** In a typhoon things are strapped, chocked, sandbagged or already over: a cone on its side with its tip downwind, a bin lid thrown open, a pallet stood against the bins by the wind. A closed depot has a chained gate and a skip sheeted down. A place at 3 am has one lit window. Ask of every object: what did the last person here do with it, and what has the night done since?
2. **Rest everything on the ground properly.** A fallen cone lies on the edge of its base and its tip. A drum on its side rests on its rolling hoops. A leaning thing touches at two points. "Floating props" was one of the critics' giveaways, and contact darkening does not hide a cone hovering 4 cm up.
3. **Repeat by stamping, not by copying code.** Build a cone, a pallet, a barrier once and stamp clones with a pose. Let `rand` (seeded from `BRIEF.seed`) decide which are knocked over or missing, so the place is the same on every visit and a captured frame is repeatable. When a stamped thing has fallen, measure its footprint from the geometry that was built; do not guess it.

**And one about structure: what repeats is set out from one list.** A vault's ribs were spaced by one rule and its windows by another, and nearly every window had a rib through it; the towers' mullions did the same to their panes. Whoever built it would have put the windows in the bays between the ribs. Make the list of what carries (ribs, posts, mullions, floors) first and derive what fills from it (a window at the middle of each bay), in one function both builders call, and test that no opening's span holds a member.

## 4. Buckets, and what they cost

`Parts` collects geometry by material name; `emit` merges each name into one indexed mesh. The first scene's whole fleet (about 268,000 triangles and 385,000 vertices) is 27 draw calls and cost about 1 ms of a 15 ms frame on an Apple-silicon laptop at 1920 × 1080, the ground mirror's second draw of the scene included. Draw calls measured about 3 microseconds each there. So:

- Triangles on things people walk up to are cheap. Spend them.
- Bucket by material. Every `paintMaterial` bucket shares one compiled program, so another colour is free.
- If a scene needs more than that, split big sets by area so the parts off screen are culled, before reducing detail.
- On a phone, measure before trusting any of this ([fast.md](fast.md#6-triangles)).
- **Corners are not free once there are hundreds of thousands.** A small box for every jamb, hood, flange, bolt and seam of six towers added about 170,000 corners and 2 to 3.4 ms to every frame of the walk on the laptop; one piece a window frame with the same outline, and nothing narrower than a pixel from the path, cost a tenth of that. `rbox` is 588 triangles as it comes: for handles, hinges and lamp bases use plain boxes, or one segment.
- **Far and near copies are the scene's to swap.** Racks of crops were modelled leaf by leaf for the walk past them and stood, in the same build, 80 m away through glass: beyond 45 m they are one strip a tier, swapped in `update` by the camera's distance. Keep the far copy out of the drawing's fingerprint (hide it while lines are drawn), or the swap reads as a change to the place.

The page's file budget is tighter than its triangle budget: the check allows 24 files and 900 KiB unless the host names more, and the kit is 22 and about 617 KiB ([kit.md](kit.md#the-files)). Model in functions that take dimensions, not in long lists of literal coordinates.

## 5. Lettering and stripes

Fleet numbers, data plates, tyre sidewalls, warning signs, bin labels, a door's number: every one is **flat geometry, cut along the outlines of what is written on it** and placed 2 to 4 mm off the surface (`sign`, `inlay`, `lettering`, `hazard`, `bands` in [kit.md](kit.md#modelling-calls-kitjs-materialsjs)). The plate is two triangles, every letter is triangles in its own paint lying on it, and the colour rides on the corners: one draw call, no texture, and a letter has the frame's own edge at a hand's width as across the yard.

How it is made, and what it took to make it hold (second scene, 1.0.7):

- **The outlines come from the page's own font.** Each glyph is drawn once, 144 px tall, on a scratch 2D canvas, and the line where it is half covered is traced into polygons (`glyph()` in `kit.js`). That canvas is a ruler: nothing samples it again. `main.js` asks for the face by name (`document.fonts.load`) before the scene is built. An outline keeps within 0.3 mm of the letter's curve and has no more corners than that asks for, so a 4 cm letter has a third of the corners of a 15 cm one.
- **Marks lie on their plate in layers, in the plate's own plane.** `inlay(loops)` takes closed outlines that never cross, finds what lies inside what, and fills each one: the plate, a letter on the plate. An outline in the paint of what its holder lies on is a hole instead (the counter of an O, the inside of a border's line). Each layer is drawn a hair nearer in depth only (`aLayer`, `LAYER` in `materials.js`: eight steps of the depth buffer at any range), so a mark cannot flicker against its plate and does not stand off it. The top layer comes first in the mesh, so a card that shades in the order drawn skips the plate under the letters.
- **Do not cut the plate round the letters.** That was the first version, made so that nothing overlapped: it turns a plate into fans of triangles a pixel wide from its corners to every corner of every letter. A card shades a pixel once for each triangle that touches it, and with two signs in view the lettering cost 0.45 ms of a 15 ms frame on an Apple-silicon laptop. Looking at open snow it cost nothing, with the same 91,000 extra triangles in the scene: it was the shading, not the triangle count. In layers the same two signs cost 0.35 ms (31,000 triangles more than the sheet's two per plate), which is what lettering as shapes costs while it is being read and is paid nowhere else. Time a change where the thing is in view and where it is not before deciding what it costs.
- **Far off, a mark goes over to the average of itself and its ground** (`aFar` on every corner, `FAR` in `materials.js`; `strip()` gives the line a bar of that average under it): where a letter's stroke is thinner than a pixel a triangle is hit or missed whole, and a line of lettering across the yard would sparkle as the camera moves. A texture's smaller copies did this by themselves; geometry has to be told.
- **It was a sheet first, and the sheet was the wrong thing to fix.** Until 1.0.6 lettering was painted on one shared 2048 px canvas, 240 px for a 0.66 m plate. The lettering was reported blurred even close up; the sheet was rebuilt to hold distances, and frames from the screen the report came from showed old and new all but alike, and shapes the same again. The picture itself was the soft thing: 1798 × 1168 stretched 1.68 times to a high-DPI laptop's screen ([fast.md](fast.md#5-pixels)). Shapes were still the right thing to make (nothing a visitor reads goes through a texture, and shapes hold at a hand's width where any sheet runs out), but they were not what the report was about. Look at the complaint on the screen it was made on before building anything.

Lettering is where a place becomes a particular place, so write what would really be there: load limits, a bay number, an inspection date, a no-smoking notice, a phone number that cannot exist. And:

- **Every name is invented.** Makers on data plates, operators, tyre patterns, a depot's initials. Search each name you coin and change it if a real company answers. No real brands, makers, operators or logos, ever. Search them before the line drawing gets its yes, not before shipping: lettering is part of the shape it is cut into, so a name changed after the yes changes a drawn piece and is a new round (the first clear-day scene renamed a radio's maker and a solar heater's at release, and three badges took a round of their own). One letter from a real name is that name: KALLIMOR on a radio reads as Karrimor, TARRASOL on a heater as Terrasol.
- **Codes follow their real format** when one exists (the first scene's container codes carry valid check digits), with made-up company codes.
- **Use the page's fonts.** The outlines are traced from the face the page has loaded; adding a font file costs the file budget and a network round trip.

## 6. Nothing may be walked through

The rule: if a visitor can see it at body height, the visitor cannot pass through it.

**Give every model its solids as you build it.** A solid is an upright box that may be turned: `solid(cx, cz, hx, hz, ry)`, or `solidLocal(x, z, ry, x0, x1, z0, z1)` for a box given in the thing's own frame. Return them all from `buildPlace` as `solids`.

- Round things (a tank, a tower, a dome's ring beam) take `roundSolid(cx, cz, R)`: four bars every 45 degrees that leave no gap out to R and reach at most 8% past it. A straight run on the ground (a pipe, a low wall, a kerb you cannot step over) takes `runSolid([x, z], [x, z], halfWidth)`. Both are in `kit.js`.
- Use several boxes for one thing when its outline is not a box: a tractor is its cab unit and its chassis, a gantry is eight (bogies, sill beams, stair tower, the gear on the deck).
- Turn the box with the thing. An axis-aligned box round a lorry parked at 30 degrees leaves invisible walls off its corners, which is as bad as walking through it.
- Anything lower than 0.3 m is stepped over (a pallet flat on the ground, a kerb, a hose) and needs no solid. Anything whose underside is above 1.75 m is walked under. In between counts as something to walk into, a platform too: a pad or plinth 0.35 m high is a wall to the check unless it is lowered under 0.3 m, given a solid, or stood on with `heightAt` (the floors module).
- A thing that drives about (a rover, a cart) is no solid, because solids stand still: mark its meshes `userData.moves` and `userData.passable` (the check then leaves them out) and hand `buildPlace` a `push(pos)` that shoves the body out of its footprint plus 0.3 m.
- Fences, railings and chains are solids too, thin ones (a half-width of 0.05 m is fine).
- Blockers and solids are different lists for different jobs. A blocker casts the baked shadows and must sit *inside* its object ([light-air-water.md](light-air-water.md#3-shadows-baked-once-and-the-25d-rule)); a solid stops a body and should *cover* its object. A skip's blocker is the box over its foot and its solid is the box round its rim.

`pushOut(p, solids, r)` in `engine.js` moves a body of radius 0.38 m out of every solid and lets it slide along a face. It is pure and tested in Node.

**Then prove it.** `walkThroughs` lays a grid of points 25 cm apart over every drawn triangle between 0.3 m and 1.75 m up and asks of each whether a body could stand there:

```js
const report = window.__SKILLBAY__.study().act({ walkThroughs: true });
// { points: 0, tested: 88517, where: [] }    where: the worst 2 m cells as [x, z, points, piece]
// piece: the first thing found walked through there, { mesh, size: [x, y, z], low, top }
```

The answer must be zero, and `check-scene.mjs` fails the scene when it is not. On the first scene it tested 1.9 million points in a third of a second; with one tractor's solids taken away it reported 143,000 points along that tractor. Run it after every change to the place: when it is not zero, `where` says which spots need a solid.

What the lava fortress taught about reading it:

- **The check's message used to name only the three worst cells**, and fixing those found three more, twice. It now lists all twelve with the piece in each (its size and its height range), and the line drawing reports the same before anyone is shown it ([sketch.md](sketch.md#3-drawing-it)): fix them all in one pass.
- **A building on the edge of `WORLD.walk`.** Up to that scene, `clear()` pushed a point out of the solids and then clamped it to the walk's bounds, and called it free if it ended where it started. A solid reaching past the bound pushed a point on the bound outwards, the clamp put it straight back, and 2,700 points on two stores' end walls passed as standing room. `clear()` and `free()` now refuse a point outside the bounds and compare before the clamp. A scene copied from an older kit still has the old test: take the new `player.js`.
- **Heaps, piles and anything with a ragged edge.** A solid worked out from the shape's formula ("where the slope is 0.3 m high, times 0.82") missed the wobble and the lumps lying on the slope: six heaps showed lumps 0.3 to 0.5 m high outside their solids. Measure instead: sample the slope and every lump as they are made, keep the furthest point 0.3 m or more up, and set the solid 0.3 m inside that (a body is 0.38 m round).
- **Things that hang at head height.** A bellows' pull handle at 1.71 m was the only part of a forge a walker could put their face through. Anything hanging between 0.3 and 1.75 m (a handle, a lamp on a chain, a sign on a bracket) needs a solid on the floor under it.

Two things it cannot see, so check them by walking:

- It looks only at meshes drawn with three's standard materials (everything `paintMaterial` and the decal bucket make). A model you draw with a `ShaderMaterial` of your own is skipped, as rain and lit glass are. Give it a solid by hand.
- It proves you cannot stand *inside* a thing. It does not prove you can get *to* everything: walk the place once in the page and make sure no gap narrower than a body (0.76 m) looks like a way through, and that `WORLD.walk` stops the visitor at the fence and not ten metres short of it.

**`WORLD.walk` is one box, so give each of its edges something to see.** A place shaped like a T (a narrow road in, a wide square at the far end) needs the box as wide as the square, and that leaves the road's sides open: in the walled capital the box let a walker round the last houses outside the walls into open fields, and stop there against nothing. Wherever the box's edge runs through open ground, put a thing there that a real place would have and that reads at once as the end: a yard wall across each gap between houses and down behind them to the town wall, a toll bar across the road just past the box's far end (its posts and pole solid, the pole as wide as the road and a little more). The visitor then stops at a wall or a bar, never in the open. Check it by standing at each corner of the box in the page and looking along its edges.

What the mushroom wood taught (2026-12-04):

- **Two squares make a star.** A round thing given two squares of one size, one turned 45 degrees, is an eight-pointed star whose points stand 41% further out than its sides. Size the squares so the points, not the sides, meet the outline, or a walker is stopped in thin air between the points.
- **Low things that still stop a walker.** Knee-high growths over 0.3 m need a solid each, like any other thing over the step height; and water needs solids too: a pool given none let a walker wade in. Lay strips across it, each as wide as the shore at its outer edge, so the walker stops at the waterline.
- **What leans into the walk.** A stem whose foot is clear of the trail can still lean over it: a bell 15 degrees off upright had its solid at chest height 0.3 m nearer the walk than its foot. Put the solid where the stem is at chest height, not at its foot.

**The walk the page plays by itself** must stay 0.8 m from every solid (`study().pathClearance`; the check asserts it). Where a thing crowds the walk and the trail itself should not move (it was agreed in the drawing), step the walk aside: the mushroom wood's `stepAside()` pushes the walk the page plays sideways by the shortfall, eased in and out over about five metres, and tests the clearance on the curve it actually walks (0.5 m round a fallen cap, 0.17 m by a leaning bell). The first scene's opening walk cut through a tractor's cab until this was measured. `PATH` is a smooth curve through its points, so a corner cuts inside them: put a point either side of a tight turn.

## 7. Look at it in daylight

Night, rain and sensor noise hide modelling mistakes that a visitor walking up to the thing will still find. Look at every new model once in flat daylight on dry paint, through an ordinary lens:

```bash
node <skill>/scripts/lookdev.mjs <slug> --query "dbg=day" --out /tmp/day --shots 2,4
```

`?dbg=day` (add `&fov=50` for a longer lens, and `&shot=N&cam=x,y,z,lx,ly,lz` to stand anywhere) drops the camera body, the lamps and the wet. What to look for: parts that do not meet, faces turned inside out (they draw black, or not at all), a thing sunk into the ground or floating over it, decals inside a surface or z-fighting on it, scale against a door, and anything that still reads as a box.

A daylight sheet is for you. It never goes to a critic and never into a release: the scene is its own light.

**And from every side.** Every review frame is taken from the walk, so what the walk never faces is never looked at. A glasshouse vault was built a quarter turn round, half of it under the ground, and nineteen rounds passed before the person it was for walked to its other side. For each big thing, take four frames in daylight from round it (`?dbg=day&shot=1&cam=…`), once, when it is built.

## 8. The place itself must be accurate

When a scene is a kind of real place (a container port, a goods yard, a ferry deck), get the kind right: what equipment is there, how it is laid out, what the markings mean, what the lamps are. Read about it first and keep the notes with the lookdev rounds. Someone who works in such a place should recognise it.

When a scene is a specific real place, it has to be accurate in full, with no invented buildings. Settle that in the brief before starting, because it changes how the place is researched.

Do not copy another maker's scene, layout or signature shots. The first scene was asked for as a replica of another scene's effect; what was replicated was the method and the camera, and the place was this project's own.
