<!-- Powered by https://skillbay.dev -->

# Colour and surface response

Keep the approved view, time, lights and camera body fixed. Compare a subject, the wall behind it and a small accent under the same light. Look again with the torch off and with it raking across the surface. A surface has to read in the dark as well as in the centre of the beam.

## Choose a palette

Give each large plane a role. In a coastal night interior, try a low-chroma green-grey wall, warm ivory for the specimen, a dark green plinth and a little oxidised brass. The large quiet areas make a small patch of bare brick count. For the next place choose its own materials and colours.

```js
import { paintMaterial, KIND } from "./materials.js";

function finishes({ env, uniforms }) {
  const make = (kind, options = {}) => paintMaterial({ env, uniforms, kind, ...options });
  return {
    bone: make(KIND.bone, { color: 0xd2c2a5, rust: .53 }),
    hook: make(KIND.brass, { rust: .62 }),
    dado: make(KIND.tile, { color: 0x37655b, tileSize: [.2, .1] }),
    wall: make(KIND.plaster, {
      color: 0x718780,
      runoff: [-.21, .21].map(dx => ({
        at: [dx, 2.95, -4], facing: [0, 1], width: .14, length: 1.35, strength: .86,
      })),
    }),
  };
}
```

Pass the result to `emit` with matching `Parts` keys. Hex colours here are sRGB. Lamps and ground colour arrays use **linear RGB**. A swatch from a finished frame includes exposure, reflected light, weather and tone mapping. Feeding it straight back as the paint colour applies those effects twice.

| Kind | Default sRGB | Dry roughness | Metal | What to inspect |
| --- | --- | --- | --- | --- |
| `plaster` | `#939b8d` | .88 | 0 | Sandy chips, a salt lip at the damp base and broad unbroken limewash |
| `brass` | `#dba85d` | .27 | .96 | Polished edges reflect the room. Oxide interrupts the reflection and turns green |
| `bone` | `#dac8a8` | .73 | 0 | Pits and fibres wrap around curved bones. Mineral stains survive when the pores disappear |
| `tile` | `#427770` | .17 | 0 | Glaze, rough recessed grout, chipped edges and slight changes between tiles |

Override `color`, `rough`, `metal` or the weathering amount `rust` (0 to 1) on an individual bucket. The four kinds share a program. Original `KIND` values keep their own path. No bitmap or extra texture unit is needed. At the lightest headset setting the kit keeps the base colour and skips the detail, as it does for the original kinds.

## Place the wear

- Use `runoff` on a static wall, with up to four sources per material. Each `at` is the wall contact in world metres. `facing` is the wall's outward horizontal normal [x,z]. Give the **receiving face**, clear of any projecting bracket. The stain is confined to that plane and side. Width and length are in metres. Strength is 0 to 1. Omit the array on untouched surfaces.
- Position the source from the same dimensions that place the fixture. Break a few areas of plaster and leave intact fields between them. A repeating sawtooth in the silhouette needs different geometry.
- Tile size is [across, up] in metres, [x,z] on a horizontal plane. The default is 15 cm square. The pattern runs across wall sections in world coordinates. Put an actual trim or reveal at a change of plane.
- Walk sideways and back. Narrow glints must broaden or disappear cleanly. Keep a rough patch rough in the colour, height and specular terms together.

## Put water where it can collect

For a level floor, extend [PLACE.surface](light-air-water.md#7-wet-ground). These are independent options.

```js
PLACE.surface = {
  ...PLACE.surface,
  aggregate: .68,
  leaks: [{ at: [-1.1, 2.4], radius: [1.05, .48] }],
  sealReflections: true,
  inlay: `float fv_inlay(vec2 p) {
    return fv_line(length(p - vec2(-1.1, 2.4)) - 0.85, 0.055);
  }`,
};
```

`aggregate` is 0 to 1. The optional `fv_inlay` returns coverage of metal in [0,1]. Keep the paint masks in `fv_markings` for actual paint. For repeating features use `fv_stroke(distance, width, footprint)` with the footprint taken **before** folding the coordinate with `mod` or `fract`. The kit's bay lines show how.

`leaks` takes up to eight ellipses [x,z] with semi-axes in metres, at least 1 cm each. They allow a puddle under a roof. Keep each wet footprint and its damp fringe inside the room. `WEATHER.wet` controls the water left on the floor. Zero dries it. `WEATHER.rain` controls impacts and sheet flow. Test both rain falling and rain stopped.

`sealReflections` adds one instanced draw to the flat mirror for ground-level rectangular blockers. An arch whose lintel has positive `y0` remains open. Check the footprint of each wall first. Stand beside it, switch the coloured light beyond it on and off, and sway near the door. Inspect the reflected floor separately from direct light. The seal only affects the mirror.

## Measure a fixed shot

Choose named rectangles on an existing shot. The file below is for a 960 × 540 frame. Replace the coordinates with [left, top, width, height] in pixels on that frame. Keep each patch inside a single material.

```json
{"size":[960,540],"shots":{"3":{"wall":[322,238,24,18],"door":[474,266,22,10]}}}
```

```sh
node <skill>/scripts/lookdev.mjs <slug> --shots 3 --size 960x540 --swatches regions.json
```

Use the same file on the next agreed round. Each measured shot in `round.json` contains `swatches.samples` and `swatches.pairs`. The original PNG stays clean. No extra render is needed.

- `rgb` holds channel medians. `luma` is the median of per-pixel 8-bit display luma (0.2126 R + 0.7152 G + 0.0722 B, rounded per pixel). `clipped` is the fraction with any channel at 255.
- `lumaGap` is the absolute difference of two luma medians. `deltaE76` measures the distance between their median colours in CIELAB under D65. A pair can have equal luma and distinct hues.
- Compare these numbers only for matching shots, positions, time, lighting and output size. Inspect the full frame and moving highlights. There is no pass threshold for colour distance. Retain a dark background where the scene needs it.
