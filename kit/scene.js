// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The place. This file and config.js are what a new scene rewrites: where
// the lamps hang, what blocks their light, what the ground is painted with,
// the models, what a body can't walk through, the walk the page plays and
// the six frames every lookdev round renders.
//
// THIS ONE IS THE KIT'S TEST RIG, a small wet depot yard that exercises every
// part of the machinery once (a patterned pole head, a beam, a cone, a big
// blocker, small far lamps, a close lit window, decals, markings, spouts).
// It is not a look to keep: a real scene replaces all of it.
import * as THREE from "three";
import { BODY } from "./config.js";
import { candelaFor } from "./engine.js";
import { poolsPattern } from "./lights.js";
import { box, rbox, cyl, rod, beam, tube, extrude, at, flat, bolt, taper, rrect, Parts, solid } from "./kit.js";
import { paintMaterial, decalMaterial, lampMaterial, emit, sign, bands, skin, KIND } from "./materials.js";

const V = (a, b, c) => new THREE.Vector3(a, b, c);
const H = Math.PI / 2;
const EYE = BODY.eye;

// lamp colours, linear RGB
const LED = [1.0, 0.84, 0.68], SODIUM = [1.0, 0.42, 0.1], HALIDE = [0.82, 0.9, 1.0];
const RED = [1.0, 0.04, 0.02], WINDOW = [1.0, 0.62, 0.3], TUBE = [0.75, 0.95, 1.0];

// ---- layout: plain numbers the models, the lamps and the checks all read ----
// With the models below they are what the place's line drawing shows and
// is approved as (scripts/sketch.mjs); check-scene.mjs then holds the scene
// to that drawing to the millimetre.
const POLES = [
  { x: 0, z: 4, color: LED, lens: "led" },
  { x: -28, z: 10, color: SODIUM, lens: "sodium" },
];
const POLE_H = 9;
const SHED = { x0: -8, x1: 8, z0: -22, z1: -12, h: 5.2 };
const CABINS = { x0: -24, x1: -18, z0: -18, z1: -15.5, h: 5.2 };
// two builder's skips, set down where one of the pole's pools falls
const SKIPS = [
  { x0: 12.6, x1: 16.2, z0: -3.9, z1: -2.0, h: 1.55 },
  { x0: 12.9, x1: 16.5, z0: -1.2, z1: 0.7, h: 1.55 },
];
const SKIP_RAKE = 0.55; // how far each sloped end leans out from foot to rim
const WALL = { x0: -44, x1: 44, z0: 26, z1: 26.3, h: 2.4 };

/** The lamps that light the place (at most ten; lights.js lightList). Their
 *  strength comes from what they should put on the ground: a depot yard is
 *  lit to 20 or 30 lux under its poles. */
export const LAMPS = [
  ...POLES.map((p) => ({ pos: [p.x, POLE_H - 0.25, p.z], aim: [p.x, 0, p.z], color: p.color, cd: candelaFor(p.lens === "led" ? 75 : 55, POLE_H), angle: 1.15, penumbra: 0.75, head: 0.45, throw: "pools" })),
  // the wall pack over the shed door: a wide rectangular beam down the apron
  { pos: [0, 4.55, SHED.z1 + 0.35], aim: [0, 0, SHED.z1 + 3.2], color: HALIDE, cd: candelaFor(60, 4.55), angle: 1.1, penumbra: 0.7, head: 0.15, throw: "beam" },
  // a bulkhead lamp by the cabin door: a plain cone
  { pos: [-21, 2.6, CABINS.z1 + 0.25], aim: [-21, 0, CABINS.z1 + 2.2], color: SODIUM, cd: candelaFor(40, 2.6), angle: 1.05, penumbra: 0.8, head: 0.1 },
];

/** Upright boxes standing on the ground: what casts the baked shadows,
 *  shelters the rain and hides the sky (shadows.js). A blocker never sticks
 *  out past the surface it stands for, or that surface lies inside its own
 *  shadow: a skip's ends lean out, so its blocker is the box over its foot.
 *  A roof to walk under gives y0, the height of its underside. */
export const BLOCKERS = [SHED, CABINS, ...SKIPS.map((s) => ({ ...s, x0: s.x0 + SKIP_RAKE, x1: s.x1 - SKIP_RAKE })), WALL];

/** The walk the page plays until someone takes over, as [x, z]. It stays
 *  0.8 m or more from every solid (check-scene.mjs measures it). */
export const PATH = [
  [-34, 8],
  [-22, 6.4],
  [-9, 5.2],
  [2.6, 1.2],
  [8.5, -3],
  [10.5, -8.5],
];

/** Six fixed frames. Every lookdev round renders exactly these, so rounds
 *  compare like for like: wide, close, down the light, across it. A chest
 *  mount cannot tip back far (BODY.pitch), so a lamp head is framed from a
 *  distance, never from underneath. */
export const SHOTS = [
  { name: "down the yard", pos: [-34, EYE, 8], look: [0, 1.6, 3], roll: -0.05 },
  { name: "pole foot at one metre", pos: [1.7, EYE, 5.6], look: [0, 0.75, 4], roll: 0.06 },
  { name: "shed door", pos: [3.2, EYE, -5.4], look: [-0.5, 2.6, -12], roll: -0.04 },
  { name: "skips", pos: [10.4, EYE, 3.6], look: [14.6, 0.8, -1.6], roll: 0.07 },
  { name: "across to the wall", pos: [10, EYE, 12], look: [-22, 2.2, 26], roll: -0.06 },
  { name: "the lamp and its rain", pos: [12, EYE, 9.5], look: [0, 4.6, 4], roll: 0.05 },
];

/** How the place looks where the kit has to know. */
export const PLACE = {
  duration: 35, // seconds of the walk before it loops: about the path's length
  // over BODY.walk (this one is 50 m), or it goes by faster than a walk
  still: 9, // the moment a poster is taken
  // each pole head carries four floods, two each way along x
  pattern: poolsPattern([[0.3, 0.95], [-0.3, 0.95], [Math.PI + 0.3, 0.95], [Math.PI - 0.3, 0.95], [0, 0.55], [Math.PI, 0.55]]),
  sky: { glow: [0.9, 0.48, 0.22], toward: [0.2, 1] },
  ambient: { sky: [0.6, 0.38, 0.24], ground: [0.04, 0.035, 0.03], strength: 0.04 },
  // what is painted on the ground (ground.js): yellow, white, tyre tracks, block paving
  surface: {
    // Dark gravel interrupts the warm concrete. The downpipe empties
    // into a small hollow at the end of the shed.
    concrete: [.225, .211, .18], asphalt: [.058, .073, .072], aggregate: .64,
    leaks: [{ at: [SHED.x1 - .35, SHED.z1 + .38], radius: [1.32, .81] }],
    sealReflections: true,
    markings: /* glsl */ `
vec4 fv_markings(vec2 p) {
  vec2 px = fwidth(p);
  float yel = 0.0, wht = 0.0, track = 0.0, pav = 0.0;
  // three bays in front of the shed, and a hatched keep-clear box at its door
  if (p.y > -11.6 && p.y < -5.6 && abs(p.x) < 9.2) {
    // Take the footprint before folding at each bay boundary.
    wht = max(wht, fv_stroke(mod(p.x, 6.) - 3., .1, px.x));
    wht = max(wht, fv_stroke(p.y + 5.7, .1, px.y));
  }
  vec2 c = p - vec2(0.0, -9.4);
  float inBox = step(abs(c.x), 2.2) * step(abs(c.y), 1.9);
  yel = max(yel, max(fv_line(abs(c.x) - 2.1, 0.12), fv_line(abs(c.y) - 1.8, 0.12)) * inBox);
  yel = max(yel, fv_stroke(mod(c.x + c.y, .9) - .45, .12, fwidth(p.x+p.y)) * step(abs(c.x), 2.0) * step(abs(c.y), 1.7) * 0.9);
  // where the lorries turn in: two ruts sweeping from the gate to the bays
  float sweep = p.y - (5.6 - 0.012 * (p.x + 34.0) * (p.x + 34.0));
  track = max(track, (1.0 - smoothstep(0.35, 1.3, abs(abs(sweep) - 1.05))) * step(p.x, 6.0) * step(-40.0, p.x));
  // a strip of block paving along the cabins
  pav = step(-26.0, p.x) * step(p.x, -16.0) * step(-15.5, p.y) * step(p.y, -12.6);
  return vec4(yel, wht, track, pav);
}`,
  },
};

// ---------------------------------------------------------------- the models
// One thing is modelled for the distance of one metre (the pole's foot, on
// the walk); the rest is honest block-out with paint on it.

function buildPoles(P) {
  const doorTag = sign(0.16, 0.09, "#d9a514", "#111", [["DANGER 230 V", 0.3], ["ISOLATE BEFORE OPENING", 0.14]]);
  const hoop = bands(9, "#d9a514", "#141414");
  POLES.forEach((pole, i) => P.group(pole.x, pole.z, 0, (p) => {
    const R = (y) => 0.11 - (y / POLE_H) * 0.045; // the column tapers
    // foot: plinth with a chamfer, grout pad, flange, four anchor bolts with washers
    p.add("concrete", box(0.7, 0.24, 0.7, 0, 0.12, 0), taper(0.7, 0.62, 0.05, 0, 0.24, 0));
    p.add("galv", flat(cyl(0.2, 0.2, 0.025, 0, 0.29, 0, 8)));
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) * H, bx = Math.sin(a) * 0.15, bz = Math.cos(a) * 0.15;
      p.add("galv", bolt(0.026, 0.006, bx, 0.315, bz, 10), at(bolt(0.019, 0.02), bx, 0.321, bz, a * 3), cyl(0.011, 0.011, 0.035, bx, 0.341, bz, 6));
      p.add("galv", at(extrude([[0, 0], [0.07, 0], [0.07, 0.012], [0, 0.11]], 0.008), Math.sin(a + H / 2) * 0.115, 0.315, Math.cos(a + H / 2) * 0.115, a + H / 2 - H));
    }
    // the column: an octagon in two lengths, the upper sleeved over the lower
    p.add("galv", flat(cyl(R(0.3), R(4.6), 4.3, 0, 0.3, 0, 8)), flat(cyl(R(4.6) + 0.008, R(POLE_H), POLE_H - 4.6, 0, 4.6, 0, 8)));
    // access door facing +z: frame, leaf, two tri-key locks, a warning tag
    const rd = R(0.9) * Math.cos(Math.PI / 8);
    p.add("galv", at(extrude(rrect(0.12, 0.42, 0.025), 0.03, [rrect(0.092, 0.39, 0.016)]), 0, 0.9, rd + 0.004));
    p.add("galv", at(extrude(rrect(0.088, 0.386, 0.014), 0.008), 0, 0.9, rd + 0.012));
    for (const y of [0.76, 1.04]) p.add("dark", at(cyl(0.009, 0.008, 0.006, 0, 0, 0, 8), 0, y, rd + 0.016, 0, H));
    p.add("decal", at(doorTag.clone(), 0, 1.22, rd + 0.004));
    // number plate on a strap, facing the walk
    const id = sign(0.2, 0.09, "#e8e6dc", "#14181c", [[`LC-${String(i + 7).padStart(2, "0")}`, 0.52], ["HARROW LANE", 0.16]]);
    p.add("galv", flat(cyl(R(1.75) + 0.004, R(1.75) + 0.004, 0.02, 0, 1.74, 0, 8)));
    p.add("decal", at(id, 0, 1.75, rd + 0.008));
    // an impact hoop each side of the foot, banded yellow and black
    for (const s of [-1, 1]) {
      const path = [[-0.32, 0.02], [-0.32, 0.5], [-0.26, 0.62], [0, 0.66], [0.26, 0.62], [0.32, 0.5], [0.32, 0.02]];
      p.add("decal", skin(tube(path.map(([x, y]) => [x, y, s * 0.62]), 0.03, 8, 28), hoop));
      for (const x of [-0.32, 0.32]) p.add("galv", box(0.12, 0.01, 0.12, x, 0.005, s * 0.62));
    }
    // head: a cross arm and four floods, two each way along x, tilted down
    p.add("galv", box(1.5, 0.07, 0.07, 0, POLE_H - 0.1, 0), cyl(0.07, 0.07, 0.16, 0, POLE_H - 0.12, 0, 8));
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const T = (g) => at(g, sx * 0.55, POLE_H - 0.28, sz * 0.18, sx * H, -0.95);
        p.add(pole.lens, T(box(0.3, 0.2, 0.012, 0, 0, 0.062)));
        p.add("dark", T(box(0.34, 0.24, 0.1, 0, 0, 0)), T(box(0.36, 0.012, 0.09, 0, 0.126, 0.07)), T(box(0.2, 0.12, 0.05, 0, 0, -0.07)));
      }
  }));
  return POLES.map((p) => solid(p.x, p.z, 0.36, 0.66));
}

function buildShed(P) {
  const { x0, x1, z0, z1, h } = SHED, cx = (x0 + x1) / 2, w = x1 - x0, d = z1 - z0;
  // walls of profiled sheet (the ribs are real: 20 mm proud every 0.25 m on
  // the face the walk passes), a plinth course and a flat roof with a fascia
  P.add("sheet", box(w, h - 0.4, d, cx, 0.4 + (h - 0.4) / 2, (z0 + z1) / 2));
  P.add("skirt", box(w + 0.06, 0.4, d + 0.06, cx, 0.2, (z0 + z1) / 2));
  for (let x = x0 + 0.125; x < x1; x += 0.25) if (Math.abs(x - cx) > 2.05) P.add("sheet", box(0.09, h - 0.62, 0.02, x, 0.4 + (h - 0.62) / 2, z1 + 0.01));
  P.add("trim", box(w + 0.3, 0.22, d + 0.3, cx, h - 0.11, (z0 + z1) / 2), box(w + 0.36, 0.03, d + 0.36, cx, h + 0.015, (z0 + z1) / 2));
  // roller door: frame, slats, bottom rail, a lifted corner of rubber seal
  P.add("trim", box(0.14, 3.5, 0.1, cx - 1.97, 1.75, z1 + 0.03), box(0.14, 3.5, 0.1, cx + 1.97, 1.75, z1 + 0.03), box(4.08, 0.34, 0.24, cx, 3.62, z1 + 0.1));
  for (let y = 0.11; y < 3.42; y += 0.095) P.add("door", box(3.8, 0.082, 0.02, cx, y, z1 + 0.012, 0, 0.16));
  P.add("dark", box(3.8, 0.07, 0.05, cx, 0.035, z1 + 0.02));
  // the wall pack over the door: die-cast body, visor, and its lens
  P.add("dark", box(0.34, 0.2, 0.14, cx, 4.56, z1 + 0.08), box(0.38, 0.014, 0.2, cx, 4.67, z1 + 0.13, 0, -0.2));
  P.add("halide", box(0.28, 0.012, 0.11, cx, 4.455, z1 + 0.1));
  // a fluorescent batten under the fascia, left of the door (it flickers)
  P.add("dark", box(1.3, 0.05, 0.09, cx - 5, 4.86, z1 + 0.09));
  P.add("tube", box(1.2, 0.03, 0.03, cx - 5, 4.82, z1 + 0.09));
  // downpipe with brackets and a shoe, and a yard number board
  P.add("trim", cyl(0.05, 0.05, h - 0.5, x1 - 0.35, 0.25, z1 + 0.07, 10), at(cyl(0.05, 0.05, 0.22, 0, 0, 0, 10), x1 - 0.35, 0.2, z1 + 0.09, 0, 0.9));
  for (const y of [1.2, 2.8, 4.3]) P.add("dark", box(0.16, 0.03, 0.05, x1 - 0.35, y, z1 + 0.035));
  P.add("decal", at(sign(1.5, 0.5, "#1d3b2c", "#e8e6dc", [["BAY 4", 0.56], ["VEHICLES REVERSING", 0.15]]), cx + 5.1, 2.6, z1 + 0.024));
  // four bollards guarding the door posts
  const bollard = bands(6, "#d9a514", "#141414"), out = [];
  for (const [bx, bz] of [[-2.7, 0.9], [2.7, 0.9], [-2.7, 2.6], [2.7, 2.6]]) {
    P.add("decal", skin(cyl(0.07, 0.07, 1.0, cx + bx, 0, z1 + bz, 12, true), bollard));
    P.add("dark", cyl(0.072, 0.03, 0.03, cx + bx, 1.0, z1 + bz, 12), cyl(0.11, 0.11, 0.015, cx + bx, 0, z1 + bz, 12));
    out.push(solid(cx + bx, z1 + bz, 0.09, 0.09));
  }
  return [solid(cx, (z0 + z1) / 2, w / 2 + 0.06, d / 2 + 0.06), solid(x1 - 0.35, z1 + 0.08, 0.07, 0.07), ...out];
}

function buildCabins(P) {
  const { x0, x1, z0, z1, h } = CABINS, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  // two site cabins, one on the other: pressed panels, corner posts, a door,
  // a lit window downstairs with its frame and bars, stairs to the upper door
  for (const y0 of [0.12, 2.72]) {
    P.add("cabin", rbox(w, 2.46, d, 0.03, cx, y0 + 1.23, cz));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add("trim", box(0.1, 2.5, 0.1, cx + sx * (w / 2 - 0.03), y0 + 1.25, cz + sz * (d / 2 - 0.03)));
    P.add("trim", box(w + 0.04, 0.1, d + 0.04, cx, y0 + 2.46, cz));
  }
  P.add("dark", box(w - 0.3, 0.12, d - 0.3, cx, 0.06, cz));
  // ground-floor door and window on the face toward the yard (+z)
  P.add("door", box(0.86, 2.02, 0.04, cx + 1.9, 1.15, z1 + 0.012));
  P.add("brass", box(0.03, 0.12, 0.05, cx + 1.56, 1.15, z1 + 0.05));
  P.add("dark", box(0.96, 0.05, 0.3, cx + 1.9, 0.09, z1 + 0.16));
  P.add("window", box(1.24, 0.84, 0.01, cx - 0.9, 1.56, z1 + 0.006));
  P.add("trim", at(extrude(rrect(1.36, 0.96, 0.03), 0.05, [rrect(1.24, 0.84, 0.02)]), cx - 0.9, 1.56, z1 + 0.02));
  for (let k = -2; k <= 2; k++) P.add("dark", box(0.016, 0.9, 0.016, cx - 0.9 + k * 0.24, 1.56, z1 + 0.055));
  // the bulkhead lamp by the door
  P.add("dark", cyl(0.1, 0.1, 0.07, 0, 0, 0, 12).rotateX(H).translate(cx, 2.6, z1 + 0.03));
  P.add("sodium", cyl(0.075, 0.06, 0.05, 0, 0, 0, 12).rotateX(H).translate(cx, 2.6, z1 + 0.085));
  P.add("decal", at(sign(0.62, 0.2, "#e8e6dc", "#14181c", [["SITE OFFICE", 0.5], ["ALL VISITORS REPORT HERE", 0.17]]), cx + 0.55, 2.16, z1 + 0.018));
  // stairs up the west end to the upper cabin
  const sx0 = x0 - 0.95, out = [];
  for (let k = 0; k < 13; k++) P.add("galv", box(0.8, 0.03, 0.26, sx0 + 0.45, 0.2 + k * 0.2, z1 - 0.2 - k * 0.19));
  P.add("galv", beam(V(sx0 + 0.06, 0.1, z1 - 0.1), V(sx0 + 0.06, 2.7, z0 + 0.05), 0.05, 0.16), beam(V(sx0 + 0.84, 0.1, z1 - 0.1), V(sx0 + 0.84, 2.7, z0 + 0.05), 0.05, 0.16));
  P.add("galv", rod(V(sx0 + 0.06, 1.1, z1 - 0.1), V(sx0 + 0.06, 3.7, z0 + 0.05), 0.02), rod(V(sx0 + 0.06, 0.1, z1 - 0.1), V(sx0 + 0.06, 1.1, z1 - 0.1), 0.02));
  out.push(solid(cx, cz, w / 2 + 0.03, d / 2 + 0.03), solid(sx0 + 0.45, cz, 0.5, d / 2 + 0.05), solid(cx + 1.9, z1 + 0.16, 0.5, 0.17));
  return out;
}

function buildSkips(P) {
  const out = [];
  SKIPS.forEach((s, i) => {
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, w = s.x1 - s.x0, d = s.z1 - s.z0;
    // a builder's skip: sloped ends, a rolled rim, side ribs, lifting lugs
    const side = [[-w / 2 + SKIP_RAKE, 0.08], [w / 2 - SKIP_RAKE, 0.08], [w / 2, s.h], [-w / 2, s.h]];
    P.add(i ? "skipB" : "skipA", at(extrude(side, d), cx, 0, cz));
    P.add("dark", box(w + 0.08, 0.06, d + 0.08, cx, s.h + 0.01, cz));
    for (const sz of [-1, 1]) {
      for (const k of [-0.9, 0, 0.9]) P.add(i ? "skipB" : "skipA", box(0.07, s.h - 0.25, 0.05, cx + k, s.h / 2 + 0.06, cz + sz * (d / 2 + 0.025)));
      for (const k of [-1.25, 1.25]) P.add("dark", at(cyl(0.05, 0.05, 0.1, 0, 0, 0, 10), cx + k, s.h - 0.28, cz + sz * (d / 2 + 0.03), 0, H));
    }
    P.add("decal", at(sign(0.9, 0.26, "#e8e6dc", "#7a1f18", [[`SK ${417 + i * 6}`, 0.6], ["NO HOT ASHES", 0.2]]), cx - 0.2, 1.0, s.z1 + 0.062));
    out.push(solid(cx, cz, w / 2 + 0.05, d / 2 + 0.06));
  });
  return out;
}

function buildWall(P) {
  const { x0, x1, z0, z1, h } = WALL, cz = (z0 + z1) / 2;
  P.add("concrete", box(x1 - x0, h, z1 - z0, 0, h / 2, cz));
  P.add("trim", box(x1 - x0 + 0.1, 0.07, z1 - z0 + 0.14, 0, h + 0.035, cz));
  for (let x = x0 + 4; x < x1; x += 8) {
    P.add("concrete", box(0.5, h + 0.2, 0.5, x, (h + 0.2) / 2, cz));
    // a red marker lamp on every pier: small lit glass, a patch on the picture
    P.add("dark", cyl(0.05, 0.05, 0.06, x, h + 0.2, cz, 8));
    P.add("red", cyl(0.04, 0.032, 0.07, x, h + 0.26, cz, 8));
  }
  // beyond the wall: the gable of a works building with a few lit windows,
  // far too small to be more than points of light
  P.add("far", box(34, 13, 12, -8, 6.5, 64), box(22, 9, 10, 30, 4.5, 58));
  let k = 0;
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 9; col++) {
      k++;
      if ((k * 7 + row * 3) % 5 < 2) P.add("farWindow", box(1.3, 1.0, 0.02, -22 + col * 3.5, 3.4 + row * 3.4, 57.98));
    }
  return [solid(0, cz, (x1 - x0) / 2, (z1 - z0) / 2 + 0.12)];
}

/**
 * Build the place. ctx: { scene, drops, renderer, uniforms, lightU, env,
 * rand, quality, step(text) }. Returns what the rig needs back:
 *   solids   what a body can't walk through (kit.js solid / solidLocal)
 *   spouts   where water pours off roofs in rain, as [x, height, z]
 *   update   optional ({ time, dt, camera, steady }) => void, each frame
 *   push     optional (pos, dt) => void: anything that moves the body
 *   openness optional (pos) => 0..1: how much wind reaches the visitor
 *   facts    optional () => ({...}): what the scene's own checks read
 */
export async function buildPlace({ scene, uniforms, env }) {
  const P = new Parts();
  const solids = [...buildPoles(P), ...buildShed(P), ...buildCabins(P), ...buildSkips(P), ...buildWall(P)];
  // (what each is made of, KIND, gives it its own fine detail: materials.js)
  const paint = (color, rough, metal, rust = 1, kind = KIND.paint) => paintMaterial({ env, uniforms, color, rough, metal, rust, kind });
  const tubeLamp = lampMaterial(uniforms, new THREE.Color(...TUBE), 2600);
  const meshes = emit(scene, P, {
    galv: paint(0xa4a7a8, 0.42, 0.3, 0.5, KIND.metal), // hot-dip galvanised
    dark: paint(0x4c4f51, 0.6, 0.4),
    concrete: paint(0x77746d, 0.9, 0, 0.4, KIND.concrete),
    skirt: paintMaterial({env, uniforms, kind: KIND.tile, tileSize: [.24, .1], color: 0x697d74}),
    brass: paintMaterial({env, uniforms, kind: KIND.brass, rust: .54}),
    sheet: paint(0x4c706a, 0.53, 0.15), // profiled steel, a faded green
    trim: paint(0x2f3a3f, 0.5, 0.3),
    door: paint(0x9a9787, 0.48, 0.23, 0.6),
    // Rust washes off the two lower corners of the steel window frame.
    cabin: paintMaterial({env, uniforms, kind: KIND.paint, color: 0x79978e, rough: .56, metal: .08,
      runoff: [-.63, .63].map(dx => ({
        at: [(CABINS.x0+CABINS.x1)/2 - .9 + dx, 1.08, CABINS.z1], facing: [0, 1],
        width: .17, length: .92,
      })),
    }),
    skipA: paint(0xb99a1c, 0.6, 0.15, 1.4),
    skipB: paint(0x2e5f7a, 0.6, 0.15, 1.4),
    far: paint(0x1b1d20, 0.9, 0, 0),
    decal: decalMaterial(env, uniforms),
    led: lampMaterial(uniforms, new THREE.Color(...LED), 6000),
    sodium: lampMaterial(uniforms, new THREE.Color(...SODIUM), 3500),
    halide: lampMaterial(uniforms, new THREE.Color(...HALIDE), 5000),
    red: lampMaterial(uniforms, new THREE.Color(...RED), 300),
    window: lampMaterial(uniforms, new THREE.Color(...WINDOW), 30),
    farWindow: lampMaterial(uniforms, new THREE.Color(...WINDOW), 22),
    tube: tubeLamp,
  });
  const tubeOn = tubeLamp.uniforms.uColor.value.clone();
  const { x0, x1, z1, h } = SHED;
  return {
    solids,
    spouts: [[x0 + 0.1, h, z1 + 0.15], [x1 - 0.9, h, z1 + 0.15]],
    update({ time }) {
      // the batten's tube is failing: it holds, stutters, and holds again.
      // A function of the time alone, so a captured frame always repeats.
      const beat = Math.sin(time * 37.0) * Math.sin(time * 5.3 + 1.0);
      const on = (time * 0.31) % 1 < 0.8 ? 1 : beat > 0.2 ? 1 : 0.06;
      tubeLamp.uniforms.uColor.value.copy(tubeOn).multiplyScalar(on);
    },
    // under the shed's fascia and between the skips the wind drops
    openness: (pos) => (pos.z < z1 + 2.5 && Math.abs(pos.x) < 9 ? 0.4 : 1),
    facts: () => ({ poles: POLES.length, meshes: Object.keys(meshes).length }),
  };
}
