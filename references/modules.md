<!-- Powered by https://skillbay.dev -->

# Modules: what a place adds beside the kit

The kit is what every scene needs. A module is what only some places need: it lives in `modules/`, outside the kit, and a scene takes it only when its brief asks for it, so a scene without it carries none of its weight.

```
node <skill>/scripts/new-scene.mjs <slug> --with animals,floors,slopes,people
```

copies `modules/animals.js`, `modules/floors.js`, `modules/slopes.js` and `modules/people.js` beside the scene's `scene.js`. A scene started without it copies the file by hand. A module imports from the kit's own files (`config.js`, `materials.js`, `shadows.js`, `glsl.js`, `engine.js`) and nothing from `scene.js`, so the scene hands it what it needs.

## Contents

1. [Animals (`animals.js`)](#animals-animalsjs)
2. [The kinds](#the-kinds)
3. [Placing them](#placing-them)
4. [Their calls](#their-calls)
5. [What they cost, and what they cannot do](#what-they-cost-and-what-they-cannot-do)
6. [Floors (`floors.js`): steps, platforms and ramps](#floors-floorsjs-steps-platforms-and-ramps)
7. [Slopes (`slopes.js`): uneven ground under lamps](#slopes-slopesjs-uneven-ground-under-lamps)
8. [People (`people.js`): passers-by and people standing about](#people-peoplejs-passers-by-and-people-standing-about)

## Animals (`animals.js`)

Deer, wild boar, a fox, a cat, owls, pigeons or gulls, bats, a mouse or a rat. Each kind is one instanced mesh posed in its vertex shader from a few numbers a frame: a skeleton of about twenty bones, a gait that blends walk, trot and gallop by speed and puts each foot on the ground (the ground under each hoof, the body pitched and rolled to it), ears that flick, a tail, a jaw. Their eyes shine back a lamp held at the viewer's own eye (a headlamp, `BODY.headlamp`), in a narrow cone, and only while the eye looks at it.

They behave. A herd grazes round its home, drifts, looks up when the walker comes within `alert` metres (sooner in the beam of a headlamp), runs off at `flee` metres behind its leader, stands off at a distance and comes back minutes later. An owl flies to another perch when the walker passes under it; a roost of pigeons or gulls bursts off when the walker comes within `flush` metres; bats work a figure of eight; a mouse or a rat dashes across the ground when the soundscape plays its rustle. None of them walks through a solid or a tree; none stops the walker.

A captured frame (lookdev, the check) is the same every time: the animals replay the page's own walk to the frame's clock, or, where the camera stands off the walk, a walker who stood there all night. `?calm=1` in the address turns their fear off, for close-ups of animals that would otherwise have run.

## The kinds

| Kind | Size | In a herd by default | Calls it makes | Its flight's sounds |
| --- | --- | --- | --- | --- |
| `red` red deer | stag 1.25 m at the withers | a stag, four hinds, a calf; a hind leads | `stag` (the stag, head up for 6 s) | `crash`, `crash` |
| `roe` roe deer | .72 m | a buck, two does | | four `roe-bark` |
| `boar` wild boar | sow .85 m | a sow and four striped young | `boar` (any of them) | `boar-flee` |
| `fox` red fox | .38 m | one, roaming 4 to 14 m at a time | `fox` (head up 3 s) | |
| `cat` brown tabby | .25 m | one, roaming 1.5 to 6 m, tail up as it walks | `cat` (head up 2 s) | |
| `owl` tawny owl | .38 m long | on its perches | named per owl (`calls: { owl: 3.6 }`: the hoot comes 3.6 s after the bird lifts its head) | |
| `pigeon`, `gull` | .32 m, a herring gull 1.8 times that | a roost of birds on their perches | | the roost's `call` (default: the kind's name) as they burst off |
| `bat` | 12 cm | one per entry | | |
| `mouse`, `rat` | 13 cm, 27 cm | | the `scurry` call: a dash across the ground 4 to 9 m off | |

A herd's members can be given (`members: [[role, scale, antlers 1/0, tint, redness]]`), and so can its own fear (`beh: { alert, flee, beam }`). `KINDS` in the module holds the rest: speeds, size on the ground, which member leads, what each says. A new kind is a new entry there, on the same skeleton: `scaled()` makes one from another at another size with its own paint (the rat is the mouse at 2.1 times; the cat is drawn on the fox's frame at .64 with its own head, ears and tail).

## Placing them

In `scene.js` `buildPlace`, after the place's own solids are made:

```js
import { buildAnimals } from "./animals.js";
// ...
const animals = await buildAnimals({ scene, uniforms, env }, {
  walk: { path: PATH, duration: PLACE.duration ?? 24 }, // what a captured frame replays
  solids,                                               // what they walk round (and trees: [{ x, z, r }])
  ground: (x, z) => heightAt(x, z),                    // omit on flat ground; meshGround(mesh, bounds) reads a terrain mesh
  keepOut: (x, z) => null,                              // water or a road: [nx, nz, how far in] to push out
  herds: [{ kind: "cat", at: [1.5, 6.4], r: 2 }, { kind: "red", at: [-27, 12.5], r: 9, stand: { role: "stag", at: [-30, 14] } }],
  owls: [{ perches: [{ x: -21, y: 5.2, z: -15.4, a: 0 }, { x: 7.6, y: 5.2, z: -12, a: 0 }], calls: { owl: 3.6 } }],
  roosts: [{ kind: "gull", perches: [{ x: 13.4, y: 1.55, z: -2.05, a: 0.3 }], flush: 10 }],
  bats: [{ at: [0, 4], y: 5, rx: 5, rz: 3 }],
  scurry: { kind: "rat", call: "scurry" },
  steps: "twig",
});
return {
  // ...
  update(frame) { animals.update(frame); /* the place's own moving parts */ },
  callFrom: animals.callFrom,
  facts: () => ({ /* ... */ animals: animals.facts() }),
};
```

- **Where they live is part of the brief and of the line drawing's labels.** They move, so they are not in the drawing itself (the sketch leaves out every mesh marked `userData.moves`), and the build's lock does not hold them. Label a herd's home on the drawing by hand.
- **A home in the open, a perch on something real.** A perch is a point the bird stands on (`{ x, y, z, a }`, `a` the way it faces): the top of a wall, a skip's rim, a roof's edge, a branch. In a wood, `perchOn(barkMeshes, tree, groundY, lo, hi, face)` finds a real branch by rays down through the bark.
- **`stand`** keeps one member near one place while the herd grazes (a stag at the edge of a clearing). **`keep(x, z)`** says where a roamer may go (a fox that keeps to a road). **`fleeBias`** turns a flight one way (downhill, away from a fence).
- **A frame of the six with an animal in it** is taken with `?calm=1` and a home small enough (`r` under a metre) that it is where the frame looks at the frame's clock.

## Their calls

The soundscape (`config.js` `SOUNDSCAPE`, `scape.js`) plays its calls now and then from somewhere round the walker; with animals, `callFrom` says where each one comes from: from the animal that makes it, its head up as it calls, or later when none can (it is running, it is flying). A call no animal here makes (`creak` of a tree, a car far off) is left to the soundscape. The sounds of a flight are played where they happen (`sound.callAt`).

Each call needs a voice. Made in code, `scape.js` `VOICES` has `hoot`, `kewick`, `roar` (a stag), `bark` (a fox), `grunt` (a boar), `snap` (a twig), `rustle` (something small in the litter), `roebark`, `crash`, `boarflee`, `wings` (a roost going up), `screech` (a barn owl) and `rats`. A cat and a gull have none made in code: record them (the brief's `ASKED.sound` is `"elevenlabs"`) or leave the call out. `record-sound.mjs` plays every call the scene names, so a call with no voice is found there.

## What they cost, and what they cannot do

- One draw call a kind in view, and one for all the eyes. The test yard's 27 animals of ten kinds are 46,000 triangles in all, about 7,700 of them in a frame that looks at a few; built in 60 ms; their step, a fixed 25 a second whatever the frame rate, took 1.2 ms a frame in the cloud's software WebGL (not yet timed on a laptop).
- At most eight of a kind are drawn at once (the shader's uniforms hold eight), and 34 eyes. Two herds of six red deer in view at once draw eight of them.
- They are lit by the kit's lamps and shadows, and cast shadows; they are not wet in rain, and leave no prints in snow.
- Nothing in the module walks on two legs: people are another module ([below](#people-peoplejs-passers-by-and-people-standing-about)).
- Their shapes hold at ten metres and more in the dark, where these scenes meet them. Under a lamp at two to four metres they read as smooth, a little like toys: a coat of paint and fine noise, no fur standing off the skin. Fur is the next step for any scene that shows them that close.

## Floors (`floors.js`): steps, platforms and ramps

Ground a walker climbs: a flight of steps up to a loading dock or a terrace, a deck above it, a ramp back down. The plan is plain numbers, so `scene.js` makes it at the top and everything reads it: the blockers (one upright box per tread, a ramp in quarter-metre slices as high as each slice's lower end), the solids, where the feet stand, and the geometry.

```js
import { floorPlan, buildFloors } from "./floors.js";

const FLOORS = floorPlan({
  platforms: [{ x0: 22, x1: 30, z0: 2, z1: 10, y: 1.36, ground: "stone" }],
  flights: [{ at: [19.6, 6], dir: "+x", width: 2.4, y1: 1.36 }],   // at: the foot of the first riser, dir: the way it climbs
  ramps: [{ at: [40, 4], dir: "-x", width: 2, length: 10, y1: 1.36 }],
});
export const BLOCKERS = [/* the place's own */ ...FLOORS.blockers];

// in buildPlace, with the place's own solids:
const solids = [/* ... */ ...FLOORS.solids];
buildFloors(P, FLOORS, { body: "concrete", nosing: "nosing", rail: "galv" }); // buckets, each given a material in emit()
return { solids, heightAt: FLOORS.walkAt, /* ... */ };
```

- **A flight is cut to a stride.** Its rise is the height over a whole number of steps nearest `rise` (default 17 cm), each `going` deep (30 cm): two rises and a going make about 64 cm. Its top tread is at `y1`; a platform that starts where the flight ends is walked straight onto. A flight may stand on a platform (`y0` its height).
- **Where the feet stand** (`walkAt`, handed to the kit as the place's `heightAt`): on a platform its top, on a ramp its slope, on a flight its pitch, a straight rise from half a going before the first riser to the top tread, the way a chest rises on stairs (never more than half a rise off the tread underfoot). `surfaceAt` is the top of each tread, for whatever is set on them. The walk the page plays, the visitor, a headset and the checks all stand on `walkAt`; a frame's height is `walkAt` under it plus the eye.
- **Edges.** Every side of every piece is walked in steps of ten centimetres, the feet's height a hair inside against a hair outside. Where they differ by more than `step` (30 cm), a solid 8 cm thick stands on the edge line, so nobody walks off a terrace or up its side; where the upper side drops `railDrop` (50 cm) or more it gets a rail: posts no more than 1.5 m apart, a top rail 95 cm over the feet's line (on a flight, its pitch) and a middle one, the flight's the whole way up its side. `rails: false` on a piece leaves them off (a wall the scene builds there itself). A walker keeps 38 cm from a solid, so a flight the walk climbs is 2 m wide or more (the walk keeps 0.8 m from every solid).
- **What they are made of.** A tread is a solid block from its foot, its front edge eased, with a strip of grip at its nose; a platform a block; a ramp its side profile pushed across its width. They are lit and shadowed as the kit's other blocks are, and the rain splashes on their tops (the height map holds them). The facade of a terrace, a coping, a drain along its foot are the scene's own detail, added round them.
- **`on(x, z)`** names the ground underfoot (a piece's `ground`), for the boots (`PLACE.groundAt`).
- **What they cannot do.** One height per point: nothing is walked over and under at once (a walkway over a path is a roof, and the walker stays on one of the two). Pieces run along x or z, as the baked shadows need. No turn in a flight: two flights and a landing make one. A platform is solid to the ground; a deck on legs that one walks under is not one of these.

## Slopes (`slopes.js`): uneven ground under lamps

A lane climbing a hillside village, a quay that slopes to the water, a mountain road with a lamp at each bend. The ground is the scene's own height function, the one the walker stands on; with `WORLD.terrain: true` in `config.js` the kit leaves out its flat floor and its wet mirror, bakes the ground into the height map (the rain stops on it, the splashes land on it, the sky it sees is cut by the hill) and walks every lamp's shadow over it, so a crest or a knoll hides a lamp as a wall would ([light-air-water.md](light-air-water.md#3-shadows-baked-once-and-the-25d-rule)).

```js
import { slopeGround, onSlope, withPads } from "./slopes.js";

const groundAt = withPads(hillside, [{ x0: -12, x1: -3, z0: -12, z1: -5.5, y: 9.4 }]); // a house's floor cut level into the hill
const HOUSE = onSlope(groundAt, { x0: -12, x1: -3, z0: -12, z1: -5.5 }, 7);      // { x0, x1, z0, z1, h: over sea level, base }
export const BLOCKERS = [{ x0: HOUSE.x0, x1: HOUSE.x1, z0: HOUSE.z0, z1: HOUSE.z1, h: HOUSE.h }];

// in buildPlace
const ground = slopeGround({ heightAt: groundAt, area: { x0: -48, z0: -34, w: 96, d: 68 }, cell: 0.5, material: paint(0x3b3a36, 0.8, 0, 0.2, KIND.concrete) });
scene.add(ground);
return { solids, ground, heightAt: groundAt, /* ... */ };
```

- **Heights are over sea level**, and the maps hold them from 0 to `maxH` in 256 steps: keep the lowest ground at or above 0 and give `WORLD.heights.maxH` and `WORLD.shadows.maxH` room for the highest ground and what stands on it (a hillside of 25 m with houses on it: 32, so a step is 12.5 cm). Start the baked air at the lowest ground (`WORLD.air.y0`) and make it tall enough for the highest lamp. The scene check measures the ground under the height map and says when it leaves that range.
- **A box on a slope** reaches from the lowest ground under it, where its downhill wall shows, to the highest plus its own height (`onSlope`); the blocker's `h` is over sea level.
- **`slopeGround`** is a grid `cell` across (0.5 m: a kerb's step shows), its normals taken from the heights around each vertex. Give it a kit material: the lamps' patterns, the baked shadows and the wet finish come with it. Where a walker stands on something over the ground (a bridge), return the ground alone as `terrainAt` beside `heightAt`: the maps take the ground.
- **What it cannot do.** No mirror: wet ground on a slope shines only where a lamp or the sky catches it, not with the lit things around it reflected. The ground in the maps is a heightfield of 8-bit steps on the height map's grid: a crest narrower than a cell, or a cliff, casts a softened shadow. Overhangs and caves are not ground. By day on a slope (the overcast's canopy map) has not been tried.

## People (`people.js`): passers-by and people standing about

People crossing a square, waiting under a canopy, two talking, one on a phone whose screen lights the face over it. Each body is one instanced mesh posed in its vertex shader from 28 numbers a frame: fifteen bones (the pelvis, the chest, the head, each arm and forearm, each thigh, shin, foot and toes). A leg is solved for where its foot must be: a foot that bears weight stays where it was put down, rolls over its heel as it lands and over its ball as it leaves, and its toes bend flat to the ground; the other swings clear. The body rises and falls twice a stride and sways over the standing foot, the arms swing against the legs and the chest turns with them. A body is 1.58 to 1.92 m tall, a stride (two steps) 0.78 of its height at 1.35 m/s, each in clothes of its own from muted palettes.

```js
import { buildPeople } from "./people.js";

// in buildPlace, once the solids are known
const people = buildPeople({ scene, uniforms, env }, {
  walkers: [
    { path: [[-16, -2], [6, -2], [6, 12], [-16, 12]], loop: true, count: 4 },   // around a block, evenly spaced
    { path: [[-30, 20], [30, 20]], loop: false, count: 2, speed: 1.2 },        // across and gone: both ends out of sight
  ],
  standers: [
    { at: [12, 4.4], face: -1.9, phone: true },   // face: radians, 0 looks along +z
    { at: [-6, 7.6], talk: 2 },                     // talk: the index of the stander they face
    { at: [-5.3, 8.5], talk: 1 },
  ],
  solids, heightAt: groundAt, seed: 7,
});
return {
  solids, heightAt: groundAt,
  push: people.push,                  // the walker cannot walk through them
  update(frame) { people.update(frame); /* the place's own */ },
  facts: () => ({ people: people.facts() }),
};
```

- **They give way.** A walker or a stander with the visitor in front of them steps off their line, far enough to pass 0.9 m apart (a stander at most 0.6 m), and never into a solid (`solids`): if one side is blocked, the other. A live frame eases them aside at a walking pace; a captured frame stands them where they would be, so a frame of the same moment and the same camera is the same every time. They glance at the visitor who comes within about six metres in front of them (one on a phone hardly looks up).
- **Nobody walks through them.** `push` keeps the visitor's body 0.25 m clear of each of them; hand it to `buildPlace`'s return. The page's own walk does not push: keep `PATH` 1.5 m or more from where people stand, and let walkers cross it (they step aside). The scene check's walk-through count leaves them out (`passable`), as it does animals.
- **Where they walk** is the scene's to choose, as the line drawing leaves out what moves: write where people walk and stand on the drawing as labels. A walk's corners are rounded over a metre and a half; `loop: false` starts each walker again at its first point, so its ends belong out of sight (round a corner, through a door).
- **Light.** They are lit by the kit's lamps, shadows and sun and cast shadows. The phone's screen is `screen` cd/m² (default 120) and puts light on the face over it as a screen of that size a third of a metre away does.
- **What they cost.** About 2,500 triangles a body, one draw call for each eight (sixteen at most). Their update, sixteen of them, took 0.1 ms a frame in Node on the cloud machine. In the kit's test yard at night with ten of them the scene check passed, the frame deterministic, 12 texture units, no walk-throughs (not yet timed on a laptop).
- **What they cannot do.** They read as people at a few metres and more, in the dark and the rain where these scenes meet them; at one metre in daylight they are a clothed mannequin: no fingers, a face painted on, short hair only, no hats, bags or umbrellas. They walk and stand; they do not sit, run, climb steps or open doors, and a walk on a slope keeps the body upright over the ground under it (a foot is held to the ground under it within 20 cm). They are not wet in rain and leave no prints.
