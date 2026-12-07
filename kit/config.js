// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The brief. A new scene starts by rewriting this file and scene.js; the
// rest of the kit is the camera and the world's machinery, and stays.
// Everything named here is fictional.

export const BRIEF = {
  // The sample's mark. check-scene.mjs fails while a scene still carries it:
  // the sample is a test rig for the kit, never a look to ship.
  sample: true,
  seed: "harrow lane depot", // every random choice in the scene grows from this
  kicker: "Harrow Lane Depot · Bay 4",
  title: "Wash-down, 02:40",
  lede: "Walk a wet service yard at night with a small action cam strapped to your chest.",
  go: "Walk the yard",
  note: "Sample output · fictional depot",
  loader: ["Bay 4", "Unlocking the gate"],
  canvasLabel: "A wet service yard at night seen from chest height: a floodlit pole, a shed, parked skips and rain in the light",
};

// What was asked before anything was built (SKILL.md step 1), each answer in
// the words it was given in. Asked then, so nothing stops half way for it:
//   device: { test: true, which: "an Apple-silicon laptop at its own screen's size", said }
//           or { test: false, said }: nobody times it on a real machine, and the report says so
//   vr:     { want: true | false, said }: false is a page with no headset button and no check-vr
//   sound:  { by: "elevenlabs" | "code" | "none", said }: recordings made with ElevenLabs
//           (the host site plays them; the key, ELEVENLABS_API_KEY, was asked for at the same
//           time), the synthesis alone, or a silent page
//   rounds: { count: 10, said }: how many lookdev rounds to go before it is shown (about ten
//           is the suggestion); lookdev.mjs stops at the count until they say to go on
//   plan:   { first: true | false, said }: true draws the plan in 2D first (scene.js PLAN) for a
//           yes before any model is built (sketch.mjs --plan); false goes straight to 3D lines
// check-scene.mjs fails a scene while any answer is missing. The kit's sample answers for itself.
export const ASKED = {
  device: { test: false, said: "the kit's sample: each scene made from it is timed for itself" },
  vr: { want: true, said: "the kit's sample: it carries the headset for every scene that wants one" },
  sound: { by: "code", said: "the kit's sample: the weather's synthesis" },
  rounds: { count: 10, said: "the kit's sample: about ten rounds of lookdev" },
  plan: { first: false, said: "the kit's sample: drawn in 3D lines at once" },
};

// The camera body: the device the visitor wears. This is the series'
// signature, so change it only for what a different device would change
// (references/camera-body.md lists what each number does on screen).
export const BODY = {
  fov: 104, // degrees, top to bottom, of the scene behind the lens
  lens: 0.85, // barrel distortion (0: a rectilinear lens)
  eye: 1.42, // metres: a chest strap on a 1.80 m person
  pitch: [-1.0, 0.55], // how far it tips down and back, radians
  lag: 0.09, // seconds the torso takes to follow a turn
  walk: 1.45, // metres a second
  run: 3.4,
  key: 0.03, // the grey the meter pulls a frame's average to: 0.03 is a dark night
  meter: 0, // how the meter averages: 0 the log of each pixel (lamps in a town), 1 the plain average (a headlamp in the dark, post.js MEAN)
  adapt: [1.6, 0.55], // seconds to open up into the dark, and to stop down for a lamp
  evMax: 5.5, // the most the camera opens up, in stops (post.js EV_MAX): a lit place never gets there; with the walker's lamp off it decides what shows (the forest: 4.88, with its floor shaded by the canopy)
  white: 5.5, // where the tone curve clips
  lift: 1.6, // gain ahead of the tone curve
  bloom: 0.06, // the share of the picture that is its own glow
  stars: 0, // six-point stars from an aperture's blades: none. A chest camera has no iris to draw them, and six rays round a porch lamp read at once as fake
  fringe: 0.0025, // colour fringing toward the corners
  grain: 1, // sensor noise (1: a small sensor at night)
  sharpen: 0.8, // in-camera sharpening
  shadows: [0.9, 1.03, 1.05], // what the white balance does to the shadows
  saturation: 1.1,
  black: 0.011, // the sensor's black level
  corners: 0.45, // how much light the corners keep
  shutter: 1, // motion blur, in frames of travel
  rolling: 0.8, // rolling-shutter skew (0: a global shutter)
};

// The weather and the air.
export const WEATHER = {
  rain: 0.75, // 0: none falls. 1: a downpour
  wet: 0.9, // how wet the ground is (it can be soaked with no rain falling)
  wind: [0.34, 0.94], // which way the wind blows, as (x, z)
  windSpeed: 9, // metres a second at chest height
  gusts: 0.35, // 0..1: how hard the wind gusts: its sound, how it shoves the camera about, and how it drives the rain and the ground's ripples. Or one each, { sound, shake, drive }: in air a hundredth as dense as ours a storm is seen and neither heard nor felt ({ sound: 0, shake: 0, drive: 1 })
  lightning: 0, // seconds between strikes on average (0: none)
  lensWater: 0.8, // water on the lens dome (0: dry)
  lensSnow: 1, // by day in snow: snow packed onto the dome's cold windward rim, beads frozen white near it (0: none)
  lensDust: 0, // 0..1: dust on the dome in a dry place. A skin of it lifts the dark round every lamp, and its grains and wipe marks show as soft discs where a lamp is near them (a dust storm: 0.5)
  air: 0.0045, // how much the air scatters, per metre (0.0045: heavy rain; 0.0012: a damp night)
  airGlow: [0, 0, 0], // at night: what the air scatters from all round, where no lamp lights it. Black, the sample's: clean air under a dark sky shows only in the lamps' cones. Under a sky that glows (a town under low cloud, a dust storm) give it the sky's colour at about the sky's brightness, and far things fade toward the sky and not to black (a dust storm over a lit port: [0.25, 0.18, 0.13] with PLACE.sky.base to match and WORLD.skyFill "overcast")
  snow: 0, // blowing snow, by day only (DAY below): 1 is a full blizzard at chest height
  airNear: 0, // by day: metres over which the air's haze comes in. The flakes nearer than that are drawn one by one, and counted in the haze too they grey everything within reach (a whiteout: 6)
  ash: 0, // on a dry night by a great fire: ash drifting down through the air, seen where a lamp or a glowing river lights it (1: a steady fall under a smoking mountain). Embers off the fires are the scene's (buildPlace returns embers). In a strong wind the same grains run past nearly level: sand in a dust storm (about 0.3, with MEDIA.dust as the place's medium)
};

// Daylight: null for a night place, the kit's sample. For a place under an
// overcast (no sun, no shadows: fog, a storm, a whiteout) set it, and the
// sky, the fill light, the air and the camera's limits switch to daylight
// (references/kit.md, "Daylight"). With WEATHER.snow above 0 the ground is
// snow and the rain becomes blowing snow. The whiteout scene's values:
//   { lux: 2000, sky: [0.91, 0.96, 1.08], albedo: [0.87, 0.89, 0.92] }
// lux: light from the sky on open level ground; sky: its colour; albedo: how
// much of it the ground hands back.
// A clear day adds a sun: sun: { azimuth, elevation, lux, color }, where it
// stands in degrees (azimuth turning from -z, 0, toward +x, 90; elevation
// over the horizon), the light it gives ground square to it, and its colour.
// lux and sky are then the blue sky's alone, and the sky is drawn clear
// (sky.js). A sunny afternoon over dry paving:
//   { lux: 15000, sky: [0.7, 0.87, 1.3], albedo: [0.2, 0.19, 0.17],
//     sun: { azimuth: 215, elevation: 38, lux: 80000, color: [1.0, 0.94, 0.85] } }
export const DAY = null;

// The place's own sounds beyond the weather (scape.js): beds that loop under
// everything, calls from round about now and then, the wearer's own shots,
// and a boot for each ground. null: the weather's synthesis alone, the
// kit's sample. Each name has a voice synthesised in scape.js VOICES (what
// the download package plays) and, on the host site, recordings in the
// scene's pack (references/sound.md). The night forest's, in part:
//   { beds: [{ name: "night", voice: "crickets", level: 0.9 },
//            { name: "stream", voice: "brook", level: 0.8, at: [40, -12, 90], near: 18 }],
//     calls: [{ name: "owl", voice: "hoot", level: 0.22, every: [35, 80], dist: [60, 140], high: [8, 20] }],
//     shots: { "nvg-on": { voice: "whine", level: 0.5 } },
//     grounds: { litter: { voice: "leaves" }, trail: { voice: "earth" } } }
// A bed with cue: true is silent until the scene says how loud it is, moment
// by moment, from its update: sound.bed(name, v), 0 silent, 1 its level (an
// engine's roar that follows the engine's own clock and the walker's
// distance from it).
export const SOUNDSCAPE = null;

// The rectangles the baked maps cover, in metres. x runs across, z away.
// The shaders carry these as constants, so they are read when a module loads.
export const WORLD = {
  // the ground plane and its baked fields
  ground: { x0: -70, z0: -50, w: 140, d: 100 },
  // the height map: what shelters rain, blocks the sky and catches splashes
  heights: { x0: -48, z0: -34, w: 96, d: 68, cell: 0.25, maxH: 16 },
  // the lamps' baked shadows (covers everything a lamp can light)
  shadows: { x0: -56, z0: -40, w: 112, d: 80, cell: 0.25, maxH: 16 },
  // the box of air whose light is baked, up to just above the highest lamp
  air: { x0: -64, z0: -48, w: 128, d: 96, h: 18, cell: 1 },
  // where a body may walk
  walk: { x0: -46, x1: 46, z0: -32, z1: 32 },
  // a river that glows from within, in a walled channel below the street
  // (river.js): null, the sample's. A walled city river by night:
  //   { path: [[-90, 0], [90, 0]], width: 14, level: -2.4, lip: 0,
  //     glow: [0.3, 1, 0.32], radiance: 2, flow: 0.35, wall: 0.1, bounce: 0.0125,
  //     spans: [{ s0: 84, s1: 96, deck: -0.9 }], churn: [[96, -3], [96, 3]],
  //     mist: { top: 1.2, density: 0.05, self: 0.08 } }
  // (bounce: the light the lit town gives back, as a share of the water's
  // radiance from all round; it falls off over 20 m from the channel.
  // edge: { h: 0.96, at: 0, t: 0.42 }, a parapet along the channel, its
  // height over the lip, its water face back from the edge, its thickness)
  river: null,
  // how the night's fill light (PLACE.ambient) falls off between tall
  // things: null, steeply (the cube of the share of sky a point sees: right
  // under a black sky, where the fill is a little light from far off).
  // "overcast": by that share itself, as by day: for a night whose whole sky
  // glows, which lights a street from above nearly as well as an open yard.
  skyFill: null,
};
