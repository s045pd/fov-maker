<!-- Powered by https://skillbay.dev -->

# The scenes so far

One row in the table and one section a scene, added in the scene's own pull request. Two uses.

**Before choosing a place, read the table.** The camera is the same in every scene of this series, so the place carries all the variety: scenes that all look alike are no use. A new scene must differ from every row here in its kind of place, its kind of light and its weather, and should differ in palette, sound and what the walk passes (each scene's section has those). Two container yards in different rain are one scene.

**After shipping, write it down.** The rounds and what the place needed that the kit did not have are how the next brief gets planned, and how the kit grows.

## Contents

1. [At a glance](#at-a-glance)
2. [The log](#the-log): [typhoon-container-terminal](#typhoon-container-terminal), [whiteout-polar-station](#whiteout-polar-station), [night-vision-mountain-forest](#night-vision-mountain-forest), [green-river-ruined-city](#green-river-ruined-city), [lava-black-fortress](#lava-black-fortress), [foggy-royal-capital](#foggy-royal-capital), [glowing-mushroom-forest](#glowing-mushroom-forest), [mars-colony-city](#mars-colony-city), [after-hours-museum](#after-hours-museum), [clear-day-nuclear-blast](#clear-day-nuclear-blast)
3. [The section to copy](#the-section-to-copy)

## At a glance

| Scene | Place, hour | Weather | Light |
| --- | --- | --- | --- |
| `typhoon-container-terminal` | a container terminal at 01:17, shut down for a storm | a typhoon coming ashore: driving rain, gusts, lightning, soaked concrete | high-mast floods and the crane's own floods |
| `whiteout-polar-station` | the yard of a polar research station at 15:40 | a daytime whiteout: 21 m/s wind, a ground blizzard, snow on everything | no sun: 2,000 lux of overcast, seven lamps still burning |
| `night-vision-mountain-forest` | a trail up a wooded mountainside at 02:00, no moon | clear, still and cold; dry ground, a thin mist over the brook | the walker's headlamp, starlight, a night-vision tube |
| `green-river-ruined-city` | an invented ruined walled river town at 01:40 | still and dry under a low overcast, mist on the water | the river itself, glowing green from within |
| `lava-black-fortress` | an invented basalt fortress inside a crater at 02:10 | dry and still under a lid of fume; ash falling, embers rising | a moat of lava, fire baskets, forges |
| `foggy-royal-capital` | an invented walled royal capital at 03:40 | an hour after rain: river fog in the streets, soaked setts | oil lanterns only |
| `glowing-mushroom-forest` | an invented wood made only of mushrooms at 02:40, no moon | just after rain: fog in the hollows, drops off the caps | nothing but what glows: ten lamps under gills, a glowing roof and floor |
| `mars-colony-city` | an invented port city on Mars at 22:40, at work | a local dust storm, and the dust each landing and launch raises | pooled road lamps, a sky and air lit by the town, a ship's engines |
| `after-hours-museum` | a shuttered natural history museum at 01:00 | drips through the skylight and standing water on terrazzo | a flashlight, two shafts of moonlight and four emergency fittings |
| `clear-day-nuclear-blast` | the flat roof of an apartment block in an invented port city at 11:42 | clear, dry and still, until an airburst over the city centre 6.5 km off | a high summer sun and a blue sky, then the fireball as a second sun |

## The log

### `typhoon-container-terminal`

**Released.** 1.0.0 on 2026-11-27, 1.0.1 on 2026-11-28, 1.1.0 with the kit's VR and an Xbox pad on 2026-11-28

**Place, hour.** A container terminal at 01:17, shut down for a storm: lowered and lashed stacks, a ship-to-shore crane parked with its boom raised, rubber-tyred gantries pinned down, terminal tractors chocked, a reefer row

**Weather.** A typhoon coming ashore: driving rain in sheets, gusts that shove the camera, lightning, a soaked concrete yard

**Light.** High-mast floods in banks on 35 m poles and the crane's own floods; walkway lamps along the crane; far marker lamps. Ten lamps light the place

**What the walk passes.** A lane between stacks, a box's door end at arm's length, the quay under the crane, the reefer row, the open apron

**Sound.** Synthesised in the page: rain, wind, loose metal, thunder, footsteps

**Lookdev.** 23 rounds. Blind critics scored 2 (rounds 4 to 7), 3 (8 to 21), 4 (22 and 23)

**Found only by walking it.** Three faults no critic or check had found: the walker could pass through vehicles, the models failed up close, and it lagged on the target laptop. Then jagged edges. All fixed by 1.0.1

**What it added to the kit.** Everything: this scene is where the kit was cut from. Taking the kit's VR back in 1.1.0 changed only `check-vr.mjs`: it reads the scene's `__tt` as well as `__fv`, counts texture units, and holds the pad for frames, because the CPU draws this scene's headset about a frame a second

**Not tried.** The frame rate on the target screen (hand-timed 14 to 16 ms a frame at 1920 × 1080 on an Apple-silicon laptop), a real phone, Safari, any headset (VR came in 1.1.0 and was checked only in the emulator)

### `whiteout-polar-station`

**Released.** 1.0.0 on 2026-11-30; 1.0.1 the same day with materials; 1.0.2 on 2026-12-01 with what the gale does to snow; 1.0.3 on 2026-12-02: near things keep their colour, fine shade, paint that varies; 1.0.4 the same day: the flags fly cleanly however long the page has been open; 1.0.5 the same day: footsteps that match the walk; 1.0.6 the same day: near things hold while walking (the middle of the picture drawn again, the air's grain no longer flashing); 1.0.7 the same day: the picture built nearer the screen's pixels, and every sign cut as shapes with no texture

**Place, hour.** The yard of an inland polar research station at 15:40: a red station on legs with a stair tower, a tracked tractor parked by the hand line, fuel tank sleds, covered snowmobiles, a flag line to the met hut, a radome and a guyed mast in the white

**Weather.** A daytime whiteout: 21 m/s wind, a ground blizzard below the knee, sheets of snow racing past, about 35 m of visibility and under 20 m in a gust; snow lying on, crusted onto and packed into everything; a few beads of melt on the dome. From 1.0.2 the gale works the snow: hollows scoured on the windward side of everything that stands in it, spindrift torn off the tractor's cab, the station's roof and the drift crests, and a soft crust packed onto the dome's cold windward rim with the beads near it frozen white

**Light.** No sun: an overcast of 2,000 lux from everywhere, shape from how much sky each point sees, air that fades to white. Seven lamps still burn (the tractor's work lights, a fuel flood, the station's corner flood, three door lamps) and only glow

**What the walk passes.** The tractor's cab door, the hand line post by post, the fuel sleds, the signpost and the flag line, the station looming out of the white, the stair door

**Sound.** Synthesised in the page: snow hissing past the hood, the hood's fur buffeting, the wind's body, the generator, a halyard slapping. Footsteps: on the host site twelve recorded steps on snow made with ElevenLabs (site only, 1.0.5); in the package each boot is made in the page (`snowStep`). Two boots for every bounce of the camera and two thin bursts of noise each until 1.0.5 (the same count is still in the first scene)

**Lookdev.** 6 rounds. Blind critics scored 4, 3, 4, 4, 3, 4. The worst fault of round 5 (near things as grey as far ones) was found by switching each part off and measuring. For 1.0.1, a round 7 with six close-ups a metre or two from things added to the six frames: 3 ("snow looks like painted-on decals", "materials read as untextured clay"), which set what the material pass fixed. Round 8 scored 3 again; the covers, which both critics called pillows with camouflage snow, were then rebuilt and checked in close-ups alone (tight corners, straps lying on them, a thin plaster coat on cloth). 1.0.2 ran no critic round: the lens, the hollows and the spindrift were judged on close-ups at the six things the hollows hug, before and after, and on a difference image for the spindrift (white on white). 1.0.3 ran no critic round either: six rounds on frames the target GPU drew at its screen's size, with the weather on and off, and the fault was found by switching the air, the flakes and the lens off one at a time and measuring one patch of paint (red minus blue 102 with no weather, 22 as shipped in 1.0.2, 46 after)

**Found only by walking it.** Not walked yet. The first fault after release was the materials; 1.0.1 answered it. Then the question whether snow piles up on the ground and on the goggles at that point of view, to be looked up before anything was added: 1.0.2 is the answer (in a gale open snow is carved, not filled; dry snow bounces off cold glass). Then the materials again: they looked mushy. 1.0.3 answered with the air more than the paint: a tractor three metres off had kept a quarter of its colour. On 1.0.3 the flags were a mosaic all the time. It was the flags' pace: the clock times a speed that follows the gust, so the cloth jumped further every frame the longer the page stayed open, and no capture, taken in a page's first seconds, could show it. 1.0.4 answered it. On 1.0.4 the footsteps sounded odd. The boots sounded twice for every bounce of the picture, each a thin puff of noise, since 1.0.0: nobody who made the scene could hear it and no check listened. While a better synthesis was being worked out, steps recorded through the ElevenLabs API were the quicker answer. 1.0.5 answered it. On 1.0.5 near things looked mushy and their jagged edges visibly flashed, which gives the place away as not real. Two faults of the live frame that no capture has: half a sample for each pixel in the middle of the picture, and the air's grain dragged into the kept picture, new every frame. 1.0.6 answered it. On 1.0.6 the lettering was still blurred, even close up, and a rule followed: nothing made with fov-maker goes through a texture; all of it is pure code. The lettering was re-made twice before a crop from the target screen showed the picture was the soft thing: 1798 × 1168 stretched 1.68 times. 1.0.7 answered it

**What it added to the kit.** Daylight under an overcast (`config.js` DAY, null in a night scene): `sky.js`, `shadows.js` (the sky-visibility map), `post.js` and `glsl.js` (white air finished per pixel), `air.js` (`MEDIA.blizzard`), `ground.js` (snow ground), `materials.js` (snow on paint), `rain.js` (snow grains), `sound.js`, `vr.js`; `check-scene.mjs` daylight frame tests. The kit's night is byte-identical in its own lookdev frames. 1.0.1 added what each thing is made of: `KIND` and the per-kind detail and bump in `materials.js`, snow patches with crisp edges and damp margins (`fv_patch`), and `drape` (cloth covers) and `strapOver` (the straps that lie on them) in `kit.js`; the kit's night sample picks up the same paint detail, and its galvanised steel and concrete their own kinds. 1.0.2 added what a gale does to snow, all by day in snow and absent at night: `LENS_SNOW` and `WEATHER.lensSnow` in `post.js` (the crust and frozen beads, sized on the frame's short side so a phone held upright is not half crust), `withSpindrift` in `air.js` over a height map of the tops the wind tears from (`buildFlowMap` and `FLOW_GLSL` in `shadows.js`, fed by `PLACE.mounds`), the medium's own `uniforms` reaching the air pass (`main.js`), and scoured hollows darkened in `ground.js` (the hollows themselves are the scene's: `fv_moat` in its snow marks). The kit grew about 12 KB and its size budget went to 384 KiB. 1.0.3: the fine-shade pass in `post.js` (`occl`, by day), `WEATHER.airNear` in `glsl.js` `fv_airAt`, day paint that varies in `materials.js` (`DAY_FINISH`), detail that fades later by day (`fv_res`), sharpening that works against white, and the lookdev switches `?still=1`, `?share=`, `?occ=`, `?airnear=`; the night sample is pixel for pixel as before. 1.0.4: `gusts()` in `engine.js` (a gust and its running sum, for whatever turns faster in one), `paintMaterial({ bent: true })` in `materials.js` (a mesh a shader bends is painted at rest, and cloth is lit from both sides), `movers` from `buildPlace` into `post.js` (what flaps or spins is left out of the fine shade and leans on the frame in hand), the switches `?t0=`, `?movers=0`, `?mkeep=`, `?msig=`, and the `pace` part of `check-scene.mjs`; a place with no movers keeps its shader text, so the sample is pixel for pixel as before. The kit's size budget went to 392 KiB. 1.0.5: `footfalls`, `snowStep`, `SOUND_PACK` and `STEP` in `sound.js`, `scripts/record-sound.mjs`, and `<app>/scripts/showcase/fov-step-sounds.mjs` for recorded steps; the kit's own boots on wet ground are as they were. The kit's size budget went to 400 KiB. 1.0.6: what only a live frame does in `post.js` (`FOVEA`, the middle of the picture drawn a second time, with `MIDDLE`, `middleDrawing` and `narrowed` in `engine.js`; `AIRBOX`, the air's grain kept out of the old picture's range, by day), the governor's top rung in `main.js`, `middleSize` and `airKept` in `study()`, the switches `?fovea=` and `?airbox=`, and the `live` part of `check-scene.mjs`; a captured frame is the same to the last bit, so the sample's lookdev frames are as before. The kit's size budget went to 412 KiB. 1.0.7: no content through a texture: `sign`, `lettering`, `inlay`, `hazard`, `strip` and `rect` in `kit.js` and `materials.js` cut lettering and marks as shapes from the page's own font, in layers on their plate (`aLayer`), fading to their average when too small to draw (`aFar`); the decal sheet and `stamp` are gone, and `sign()` no longer takes a pixel size. The picture nearer the screen's pixels (`PICTURE` in `engine.js`, `fine` and `light` in `main.js` `resize`, `uSharp` and the multisampling switch in `post.js`), the governor's rung for it, `fine` and `marks` in `study()`, `act({ rung })`, the switches `?fine=` and `?fmp=`, and the last section of the `live` part of `check-scene.mjs`. The sample's lettering is drawn by the new code, so its lookdev frames changed. The kit's size budget went to 436 KiB

**Not tried.** A real headset (checked only in the emulator), Safari, a real phone, and the frame rate on the target screen (hand-timed about 10 ms a frame at 1920 × 1080 on an Apple-silicon laptop, 9.0 ms at 1.0.1 and 9.5 ms at 1.0.2 in one sitting; on a large ultrawide the page draws a picture of about 2.1 million pixels); at 1.0.3, timed in turn with 1.0.2 at the 1798 × 1168 a high-DPI laptop's screen gets at its native resolution: 9.7 ms against 9.0 ms. A critic round on 1.0.3, and the fine shade in a headset (a headset has no camera passes). At 1.0.4, in turn with 1.0.3: 10.6 ms against 10.5 ms walking, 8.4 ms against 8.2 ms with the flag line in view. At 1.0.5 nobody had listened: the sound was counted and weighed from an offline render (one boot a bounce, 3 dB over the wind between gusts), and nobody heard it before release. At 1.0.6, in turn with 1.0.5 at 1798 × 1168: 12.8 ms against 9.7 ms in the open, 11.6 against 8.4 mid-yard, 14.3 against 9.8 close to the main building (hand-timed under `seek`); the jump between frames in the middle of a walk 2.3 against 6.5 with the air on. Not tried: a live page watched on the target screen (the pane is hidden), so the governor's new rung ran only as code against a stand-in; the air's range at night; anyone's eye on it live. At 1.0.7, in turn with 1.0.6 on the laptop (120 frames each, mean): 13.3 against 13.1 ms on the walk past the main building at a 2387 × 1550 picture against 1798 × 1168; 12.2 against 11.5 ms at an ultrawide's picture (about 3.7 million pixels against 2.1 million); the rungs by hand on the target GPU 13.3, 11.6 and 9.2 ms down and the same back up, a frame drawn at each. Not tried at 1.0.7: a live page watched on the target screen with the governor running by itself; the finer picture on any other machine or on a phone (a phone's tier has no middle, so it has none); lettering in a headset; anyone's eye on it live

### `night-vision-mountain-forest`

**Released.** 1.0.0 on 2026-12-04, after six rounds of notes on a hardened preview in one day

**Place, hour.** A trail up a wooded mountainside at 02:00 with no moon: 236 m of switchbacks climbing 25 m from a brook and its footbridge, through beech into spruce and fir, across a gravel forestry road, past a timber pile and a hunter's high seat, to a rocky spur over a valley with a village's lights far below. Invented mountain and signs

**Weather.** A clear, still, cold night: starlight, a thin mist low over the brook, a light wind in the crowns. Dry ground

**Light.** None in the place but one hut's porch light across the valley. The walker's headlamp (a hot spot in a wide flood, its own shadows, its light in the air), starlight in lux, and on N a night-vision tube with an infrared lamp of its own

**What the walk passes.** The brook and the footbridge, the beech slope and its litter, a waymark post, the forestry road and its gate, the timber pile, the high seat, spruce on the upper bends, the spur and the view

**Sound.** On the host site recorded with ElevenLabs, three rounds, every take measured offline and run through speech-to-text: crickets and the forest's hum, the canopy in the wind, the brook, a tawny owl and its answer, a stag, a fox, a boar, a twig, something in the litter, two trunks creaking, the tube and the lamp's switches, boots on leaves, earth and gravel. The tube's switch-on is synthesised to a reference recording, on the host site too (ElevenLabs could not hold its pitch). The package plays the synthesis

**Lookdev.** 11 rounds (r0 to r10), six frames each with and without night vision, judged by the builder; no blind critic. All with the headlamp on: the states in which faults were then found (lamp off, tube down, a lamp across the valley, an animal at the beam's edge) had no frame ([lookdev.md](lookdev.md#a-night-lit-only-by-what-the-walker-carries))

**Found only by walking it.** Six rounds of notes on the preview, in one day. 1: the tube's switch-on sound was wrong; the walker's white lamp must flood the tube as a real one does; the trees' and the leaf litter's materials were too coarse; animals that move, flee and make the calls from where they are. 2: the switch-on matched to a reference recording. 3: the hut's lamp, a white cloud through the tube; the machine working flat out with the page open (sixty at most; sixty always chosen over thirty at rest). 4: six-point stars on the lamp, which no real lamp shows; the forest coming up grey with the lamp off, where it should be black; eyes shining outside the beam. 5: then too dark to see anything looking up with the lamp off. 6: 30% brighter than that. Then accepted

**What it added to the kit.** Uneven ground of the scene's own (`WORLD.terrain`), the walker's headlamp (`BODY.headlamp`), metering on the plain mean for a black frame (`BODY.meter`), night vision on N (`BODY.nvg`) with its own meter and a short halo (`tTube`), a starry sky with its own gain (`PLACE.sky.gain`, `.nir`), a ceiling on the camera's gain (`BODY.evMax`), a floor light that can be shaded (`PLACE.ambient.nir`), no aperture stars by default (`BODY.stars: 0`), sixty frames a second at most at an even pace with a governor that tries again, calls that come from animals (`callFrom`, `callAt`), a shadow map of 1024 for a lamp that moves with the walker, and every sound recorded on the host site (`fov-sounds.mjs`, [sound.md](sound.md)), a device's tone made in code to a reference

**Not tried.** The frame rate on the target screen (hand-timed 18 to 24 ms at the top rung and 13 to 15.5 ms on the rungs the page settles on, at the laptop's picture size), a first visit timed outside the hidden pane, a real phone, Safari, any headset (checked only in the emulator), the package's synthesised sound (only the host site's has been heard: the one note on it was the tube's switch-on)

### `green-river-ruined-city`

**Released.** 1.0.0 on 2026-12-04, after a preview, together with `lava-black-fortress` and `foggy-royal-capital`

**Place, hour.** An invented ruined walled river town at 01:40, nothing taken from any game or real place: a north street of roofless terraces along a river 14 m wide in a walled channel, a stone bridge of three arches, a lane up to a square with a dry fountain and a toppled statue, the town gate, and across the river a churchyard and a ruined church with the stump of its tower

**Weather.** Still and dry under a low overcast: a faint haze over the town, a mist lying on the water, the setts damp by the river. No rain

**Light.** The river itself, glowing green from within: its light worked out in closed form in every material, tilted along the channel, cut off by the parapets, so the walls are dark at their foot. Two oil lanterns, at the church door and at the gate. No other lamp

**What the walk passes.** The north street between the river's parapet and the terraces, the bridge's end post at arm's length, the bridge's road over the water, into the churchyard facing the church's west front

**Sound.** On the host site recorded with ElevenLabs, four rounds and twelve sounds: the air in the walls, the river, the water round the piers; an owl, rats, a stone into the river, bubbles breaking, a far dog, a beam creaking, drips; boots on setts and on flags. The air's first brief came back as silence, and one take of rats passed in four rounds. The package plays the synthesis

**Lookdev.** 8 rounds (r0 to r7) of six frames each, from the blockout through fitting the models in, judged by the builder with close-ups; no blind critic

**Found only by walking it.** Not walked by anyone yet. The checks and the frames found: a place to stand inside the north street's row, where two house boxes shared a face (rows now one solid); the church's nave lit green through its west front (the river's shade stepped over it); after ten minutes the water's drifts sheared into fine stripes (everything on the water now rides at one speed); the walk the page plays hurrying at over 2 m/s in its first seconds, its first stretch twice as long as the others (see [kit.md](kit.md#scenejs))

**What it added to the kit.** `river.js`: a channel of water glowing from within, its light in closed form in every material through `shadows.js` and in the air's bake, a mist layer marched on its own in `post.js`, the ground cut round the channel and carried over bridges, the channel's solids. Also `KIND.stone` (coursed ashlar), the ground's `paverSize` and `oil`, and `box()` position defaults

**Not tried.** The frame rate on the target screen (hand-timed 12.7 to 14.0 ms a frame at a picture of 2387 × 1550 on an Apple-silicon laptop), a real phone, Safari, any headset (checked only in the emulator), anyone walking it live, the package's synthesised sound, the rats' take by ear

### `lava-black-fortress`

**Released.** 1.0.0 on 2026-12-04, after a preview

**Place, hour.** An invented black basalt fortress inside a live volcano's crater at 02:10, nothing taken from any game or real place: a foundry yard (two forge sheds, a slag tip, stores along its back) north of a lava moat, a stone bridge with a fire basket on each end post, a gatehouse with its portcullis down, curtain walls, two round towers and a tall keep, and the crater's walls far off on every side

**Weather.** Dry and still under a lid of fume: ash drifting down, embers rising off every fire and the moat. No rain, no wet; the ground is cinders, slag and setts

**Light.** The moat itself (a crust broken into rafts, glowing in its cracks, in black-body colours), two fire baskets at the gate, four on the bridge's posts, two forges, a brazier in the yard, the keep's lit slits and far lava falls on the crater's walls. Ten lamps light the place, the fires flickering (`flicker`)

**What the walk passes.** The west forge, the yard's heaps and stores, the road's setts, the bridge over the moat between its fire baskets, the apron under the gate

**Sound.** On the host site recorded with ElevenLabs, three rounds: the crater's air and the mountain's rumble, the moat, both forges, the baskets, the brazier; a lava burst, a smith at work behind the walls, rockfall, chains, a vent; boots on cinders and on setts. The package plays the synthesis

**Lookdev.** 10 rounds (r0 to r9) judged by the builder; no blind critic. The worst fault of the early rounds (cream lava) was the colour, not the exposure: fixed with black-body colours in linear light

**Found only by walking it.** Not walked yet. The scene check found what no frame showed: two stores' end walls on the edge of the walk counted as standing room (a fault in the kit's `clear()`, now fixed), lumps on six heaps standing outside their solids, a bellows handle at head height

**What it added to the kit.** Lava in `river.js` (`kind: "lava"`: a crust in rafts, hot cracks, black-body tint), the river's light tilted along its channel and hidden behind a bridge's spans, `flicker` and `buildFlames` in `lights.js`, ash and embers in `rain.js` (`buildCinders`), a dry ground's roughness (`rough` in `ground.js`), dry footprints by lava in `materials.js`, `clear()` and `free()` in `player.js` that no longer pass a point a solid pushes past the walk's edge. The kit's size budget went to 568 KiB

**Not tried.** Everything outside the cloud: the frame rate on the target screen, a real phone, Safari, any headset, anyone's eye on it live

### `foggy-royal-capital`

**Released.** 1.0.0 on 2026-12-04, after a preview; the walk the page plays slowed from 4 m/s to a walking pace before release

**Place, hour.** An invented walled royal capital at 03:40, nothing taken from any game or real city: the road in past a suburb's last houses to a toll square with a horse trough and a lantern post, a twin-towered gatehouse with its oak doors open and lanterns in the passage, the main street climbing between tall shuttered townhouses (an inn with its lower windows still lit, hanging signs), a market square with a market cross in front of a cathedral's west front and its great window, and a castle on its rock beyond the roofs, mostly lost in the fog

**Weather.** An hour after rain, still: river fog lying in the streets, soaked setts with puddles in the dips, water running off the roofs, a few beads of fog on the dome. No rain falls

**Light.** Oil lanterns only, about 1900 K and a few tens of candela each, flickering a little: one on a post outside the gate, two on the gate's face, one in the vault, one inside, four on brackets up the street, one on the market cross. Ten lamps light the place. Lit windows (candles within), the cathedral's great window glowing faintly from vigil lamps, the castle's far windows through the fog

**What the walk passes.** The road and the toll square with its trough and lantern post, the gate's face and its open doors, the vaulted passage, the main street's houses and signs, the inn's front at arm's length, the market square, the cross and the cathedral's front

**Sound.** On the host site recorded with ElevenLabs, two rounds and 44 takes: the air round the eaves, water in the gutters, a downpipe and the trough; a far cathedral bell, pigeons in the gate's vault, a horse in a yard, a dog far off, a sign creaking, a shutter; boots on setts. A walk on the square's flagstones never came back clean in seven takes, so the square takes the setts' steps. The package plays the synthesis

**Lookdev.** Rounds r2 to r4 of six frames each, after a blockout looked at in two frames, judged by the builder; no blind critic. The frames found the glowing murder holes and the burnt-out windows; the great window as one faint sheet was judged in r4

**Found only by walking it.** Not walked by anyone yet. The builder found in the frames and the checks: the gate's murder holes glowing as two bright squares (the environment map's lantern, mirrored where the vault hides it: [light-air-water.md](light-air-water.md#8-the-sky-and-the-little-light-from-everywhere)); the walk's one box letting a walker round the houses outside the walls into open fields (closed by yard walls and a toll bar); lit windows burnt to white at 9 (now 3); the great window as a scatter of specks that read as sparkle (now one faint sheet)

**What it added to the kit.** Four synthesised voices in `scape.js`: a downpipe spilling onto setts (`gutter`), a far bell (`bell`), pigeons (`coo`) and a horse (`horse`). Nothing else: a town at night in fog after rain is what the kit already did

**Not tried.** The frame rate on the target screen (hand-timed 14.6 to 18.3 ms a frame at the top rung, a picture of 2387 × 1550 on an Apple-silicon laptop, and about 16.2 ms on the rung below: the scene's 2.3 million triangles, drawn twice with the wet mirror, cost more than its pixels; the governor steps down only past 19.2 ms, so it holds the top rung), a real phone, Safari, any headset (checked only in the emulator), anyone walking it live, the package's synthesised sound

### `glowing-mushroom-forest`

**Released.** 1.0.0 on 2026-12-05, after a preview timed on the target laptop and a change of look

**Place, hour.** An invented wood made only of mushrooms, nothing taken from any game or film, at 02:40 on a late-autumn night with no moon: parasols 6 to 12.5 m tall for a roof, leaning bell clusters, boletes and inkcaps, about 2,600 grown from a seed; a deer trail of 149 m in from the wood's edge, down a slope past a fallen stem, through a ring of glowing mushrooms round a clearing, past a still pool and a snapped stem, to stand under a giant 17 m tall. No trees at all (asked for at the second drawing)

**Weather.** Just after rain, still: drops still falling off the caps, fog lying thickest in the hollows and in thin sheets, soaked soil with puddles on the trail, a few drops on the dome. No rain falls and no rain is heard

**Light.** Nothing but what glows. Ten lamps: under the gills of eight person-tall mushrooms (2.6 to 5.2 lux below, each its own blue), a deep blue cluster up the snapped stem (8 lux at 0.9 m), the giant's gills (6 lux). Stems lit by points on the ring of gills over them; troops on the floor light the soil from a map; the soil glows a faint violet of its own; every surface takes a little of the canopy's blue from above and the floor's violet from below. First green, as foxfire; from round 9 blue glows over a faint violet floor, an enchanted wood and not a frightening one, the brief having changed after round 8

**What the walk passes.** The wood's edge and the first person-tall glow, the slope, the fallen stem with its string of tiny caps at one metre and its cap lying off the trail, the ring and its clearing, the pool mirroring the glows, the deep blue cluster on the snapped stem, the giant's stem and its gills overhead

**Sound.** On the host site recorded with ElevenLabs, five rounds, 8,580 credits: wind under the caps as the bed; drops off the caps, a drop into the pool, a tawny owl and its mate, a piece of cap falling; boots on wet earth and moss. No bed of drops on soft ground would loop (9 takes over three briefs), and no small animal scurrying came back as anything but coins (6 takes). The fox's bark was dropped with the change of look: a vixen screaming in the dark is a horror film. In the package all synthesised, with one new voice

**Lookdev.** Rounds r4 to r14 of six frames each, after a blockout. A blind critic judged r4 to r8 and r10 to r13; the builder judged r9 (a floor of flat magenta, plain at a glance) and r14 (one layer changed, found by rendering one frame with each layer off). Scores held at 2 to 3: from round 6 what the critic named was mostly the agreed shapes (glows standing like street lamps, stems like figures). Ten rounds were agreed; the look was changed after round 8 (blue glows, a faint violet floor, an enchanted wood, not a horror scene), and rounds 11 to 14 went past ten on those words. The critic read every round of the new look as eerie; how it feels is left to a person looking at the target screen

**Found only by walking it.** The drawing in lines was walked and agreed. The builder's checks after it found what the walk would have hit: the walk passing 0.12 m from a fallen cap's rim and through its square solid's corner (the cap rolled 0.7 m off the trail, its solid an octagon), a leaning bell stem nearer the walk at chest height than at its foot (the walk the page plays steps aside, `stepAside`, eased over five metres, keeping 0.85 m), and the knee-high growths and the pool with no solids (a walker could wade in). Each change beyond detail was drawn again and shown for a yes

**What it added to the kit.** `materials.js` works out no rust for paint that has none (`uRust` 0): thirteen of the finish's twenty-six noises, the picture the same to the bit, 1.3 ms a frame on the target laptop. `check-vr.mjs` faces a solid the walk can reach, with room to stand in front of it. Notes on hue changes held to one luminance, a fill for a place lit by its own roof and floor, and a camera that does not make a night place frightening

**Not tried.** The frame rate on the target screen (hand-timed 21 to 23 ms a frame at the top rung, a picture of 2387 × 1550 on an Apple-silicon laptop, 18 to 20 ms on the rung below and 14 to 15.5 ms with no finer middle at 1512 × 982; the governor steps down past 19.2 ms, so it settles a rung or two below the top), a real phone, Safari, any headset (checked only in the emulator), anyone walking the lit wood live, the package's synthesised sound
### `mars-colony-city`

**Released.** 1.0.0 on 2026-12-07. The first scene made from the skill as a stranger gets it, installed from its public repository into an empty project: what the install and the kit lacked is the other half of what it produced

**Place, hour.** Arcadia Port, an invented city on the plains of Mars, at 22:40 and at work: a terminal vault, four market vaults with airlocks onto the street, six shielded habitat towers up to 62 m joined by bridges, a flight operations block, greenhouse vaults with crops in racks under pink lamps, a propellant plant, a glass dome 44 m across at the far end, landing pads with a catch tower, and a pressurised six-wheeled rover driving its round. A walk of 125 m down the boulevard, in a pressure suit under 0.38 g

**Weather.** Inside the lifting front of a local dust storm: gust fronts, streamers and hopping sand in air too thin to push a walker or carry a sound, dust on the dome. On the port's own clock of 240 s a ship comes straight down at 130 m/s, brakes all the way and is caught by the tower's arms, and later one launches; each burn raises a wall of dust tens of metres high that takes the walker in, hides every lamp, window and outline for about twenty seconds, and clears downwind

**Light.** Ten lamps: four road lamps pooled at 80 lux, two banks of pad floods on lattice masts, a work light over the cargo yard, a lamp over the dome's lock, and two that move, the rover's headlights and the ship's engines. The sky is a lit ceiling of dust and the air scatters the same light from all round, so nothing fades to black. Lit windows in the bays between ribs, lamp bars over the crops, a plume and ground blast marched by the scene with the tower's steel written into them

**What the walk passes.** The terminal's lock and sign, the market vaults' airlocks, the rover on its round of the nearest pad, the habitat towers and their bridges, the greenhouse vaults, the propellant plant's tanks, the dome's lock; over the pads to one side the catch tower, and in most visits a landing or a launch and its dust

**Sound.** As a suit lets it in. On the host site recorded with ElevenLabs over seven rounds, 11,264 credits: breath, boots through the legs, the headset keying, and two engine loops the scene drives by the port's clock and the walker's distance (20 to 250 Hz, and 140 to 500 Hz for small speakers). The helmet's fan is made in code on the site too: nine takes over three briefs all came back with a hum. The first soundscape, the port as a microphone on the chest plate would hear it, was called strange and replaced. In the package all synthesised. Nobody has listened to either beyond offline recordings of the mix

**Lookdev.** Fifteen rounds with a blind critic to a build that passed every check, and was then sent back at a glance: a flame like a white rod, light poured over everything, sound that made no sense in a suit, surfaces all new. What made it read as footage came in eight rounds of notes after that, each from someone walking it on the target laptop: wear and the storm; a light bar running out of its wall; a count against the first scene of the series (emptier, evenly lit ground, a black sky, brights all one grey) answered with pooled lamps and a lit sky and air; the rover rebuilt and the port given its own clock; a landing that falls fast and brakes all the way; a flame that stops at steel; a real glasshouse; a far skyline removed; a mosaic in the lit dust; windows with ribs through them; outlines showing through the dust. Twenty rounds of line drawing in all

**Found only by walking it.** Nearly all of the above: the fixed frames were chosen at the moments the engines lit everything, and four of the six hid what a walker saw the rest of the time. A vault built a quarter turn round went nineteen rounds unseen because no frame faced its other side

**What it added to the kit.** In the first pass (2026-12-06): `MEDIA.dust`, `WEATHER.gusts` as three figures, a lamp's `air` share and `glare: false`, `placeGlow`, long lit parts drawn as themselves, wear and wall-foot heaps, the walk's twelve frames in every lookdev round, clips, the install fixes. In this one: the march's ordered tile and its nine-tap filter that reads depth; a night march that keeps its light; `medium.shade`, `lampShade` and `tint`; `setLitVeil`; `WEATHER.airGlow` and `WORLD.skyFill` for a night whose sky glows; `WEATHER.lensDust`; beds a scene drives (`cue: true`, `sound.bed`); voices for far engines and the inside of a suit; and the notes on thick clouds, volumes with solids in them, glass you look in through, structure set out from one list, corners' cost, events on the place's own clock and vehicles that drive

**Not tried.** A real headset (the emulator only), a phone, Safari, anyone listening to the sound live, any machine but one Apple-silicon laptop (hand-timed 9 to 14 ms a frame at 1516 × 1074, 12.5 to 14 in the thick of the dust)

### `after-hours-museum`

**Status.** Browser preview, 2026-12-12.

**Place, hour.** Qichao Natural History Museum at 01:00. A fin whale skeleton hangs over the compass in the central court.

**Weather.** Rainwater collects on the terrazzo beneath the broken skylight. Drops disturb the reflections.

**Light.** A hand-held flashlight, moonlight through two openings, three amber emergency fittings and a red one at the archive door.

**What the walk passes.** The ticket booth, the mineral cases in the west wing, the whale, the east wing's specimen jars and the archive.

**Sound.** The hosted walk loads 38 clips for wind, drips, a creaking frame, the switch and footsteps on wet and dry stone. Web Audio supplies the sounds without those files.

**Lookdev.** Thirteen rounds. The last ten revisited the exhibits and surfaces. A later pass checked the floor while turning with the flashlight off.

**Colour and materials.** In the same 896 × 504 view, the median display luma of a patch of rib and a patch of wall differed by 22 levels out of 255. Warmer ivory and cooler plaster brought that difference to 69. Those numbers describe two patches in this room. Pick fresh samples for another place, hold the lights and view fixed and check the brightest parts of the exhibit for lost detail. Follow mineral stains around curved bone in three dimensions. Confine runoff to the facing side of the wall beneath the fitting.

**Found only by walking it.** The archive lamp appeared on the compass through a wall. At the smallest mirror size a gap under the partition could reveal a single bright texel. Extending the solid walls below the floor in the reflection pass closed that gap. Filtering subpixel ripples and grit reduced shimmer along the waterline.

**What it added to the kit.** The indoor reflection checks in [Light, air and water](light-air-water.md). The geometry and shader changes stay with this scene.

**Not tried.** A physical phone, a headset or a performance run on real hardware.

### `clear-day-nuclear-blast`

**Released.** 1.0.0 on 2026-12-16. The first scene under a clear sun, and the first whose event turns the day's own light: the kit grew hooks for a place that drives the sun, the sky and the exposure, and the second-hand light a clear day lives on.

**Place, hour.** The flat roof of an eight-storey 1980s apartment block in an invented port city, 15 by 46 m and 25 m up, at 11:42 on a summer day: a stair head, a lift motor room, a water tank on its stand, four lines of washing, two solar water heaters, a kitchen garden, a parasol and the tenants' things. Round it a whole city in code: 7,750 terraced houses in four levels of detail, the estate's other blocks, a viaduct, a gasholder, docks with cranes and a freighter, hills, and the centre 6.5 km off. A walk of 43 m north to the parapet that faces the centre, which stands still through the event

**Weather.** Clear, dry and nearly still (2.5 m/s), until an airburst of about 150 kilotons over the centre at 17.5 s: a thermal pulse after Brode's fit, the fireball rising into its cloud, fires and smoke among the houses; the blast wave 16 s later as a gust of 31 m/s for under three seconds that tears the washing loose and raises dust and litter, then a slow wind in toward the cloud's foot

**Light.** A sun of 95,000 lux 64 degrees up and a sky of 16,000, with what a clear day lives on besides: the sky's light under covers, the bounce off a pale roof, the place in its own reflections. Then a second sun, the fireball (2.7 × 10^7 lux at its peak, its shadows soft because it is large), and four small fires on the roof as lamps

**What the walk passes.** The stair head, the tank, the washing, the solar heaters, the parasol, the garden, the parapet; the city all round, and from 17.5 s the burst ahead

**Sound.** On the host site recorded with ElevenLabs (12,044 credits): the town at noon, gulls, sparrows, a horn, wings, linen in the wind, the blast, glass, its rumble, far alarms, and steps on slab and grit. In the package all synthesised. Nobody has listened to it live, only to offline recordings of the mix

**Lookdev.** Ten rounds of the fifteen agreed, each with a blind critic: 3/10 for seven rounds, 4/10 in the eighth, 3/10 in the ninth and tenth. The last list: a cotton-wool cloud, square flames, a flash that reads as noon, a city that does not read as a port, stiff washing, one speckled grey on every surface. It was released at that state when asked to be. A side trial of the same roof under another renderer (WebGPU with screen-space global illumination, reflections and temporal anti-aliasing) moved the shade under raised things to about the numbers this kit already gets and left the materials as far off as before: the gap is in the surfaces, not the renderer

**Found only by walking it.** No walk of the lit scene was reported before release. Timing on the target laptop found it the heaviest scene so far: 40 to 55 ms a frame at 1798 × 1168 (scene 1528 × 993), the GPU nearly all of it, and about 30 ms once the page had stepped its picture down to 1080 × 701; 27 s to the first frame on a first visit (7.8 s of it the roof's bounce, 6.7 s the first frame's shaders), 9 s on a second. Most of it stays when the picture shrinks: 905,000 triangles (the city 552,000) and the far air in every material

**What it added to the kit.** Hooks for a place that turns the day's own lights (`place.update` with the renderer's sun, fill, sky, air and post, `BODY.evMin`, `study().exposure`) and a hint to a place when the visitor asked for less motion; a clear day's second-hand light (the sky under covers, the ground's bounce, reflections of the place); a walk that stops on the way (`PLACE.stops`); each thing drawn on its own (`sketch.mjs --objects`); eight new voices and `record-sound.mjs` playing a place's own clock; and the live check's air test, which now passes a day whose air adds no mottle of its own instead of failing it (`check-scene.mjs`)

**Not tried.** A phone, Safari, a second laptop, a headset (none was wanted), anyone listening to the sound in the page

## The section to copy

```markdown
### `<slug>`

**Released.** <version, date, what it changed>

**Place, hour.** <what it is and what has been done to it for the night>

**Weather.** <and what it does to the ground, the air and the lens>

**Light.** <the kinds of fitting, their colours, how many light the place>

**What the walk passes.** <in order>

**Sound.** <layers; synthesised or recorded, and where recordings play>

**Lookdev.** <rounds; scores>

**Found only by walking it.** <each fault, and the version that fixed it>

**What it added to the kit.** <files and why, or "nothing">

**Not tried.** <plainly>
```

And a row in the table at the top: the place and its hour, the weather, the light, a line each.
