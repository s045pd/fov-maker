// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Ground a walker climbs: flights of steps, platforms (a loading dock, a
// terrace, a quay's upper level) and ramps. The plan is plain numbers, read
// by everything that needs them: the blockers that cast and catch the baked
// shadows (one upright box per tread), the solids along every edge with a
// drop the feet cannot step (so nobody walks off a terrace, or up its side),
// where the feet stand (walkAt: the walker climbs a flight along its pitch,
// a straight rise from the first step to the last, the way a chest rises on
// stairs) and the top of each surface (surfaceAt), and the geometry itself:
// solid steps with a nosing strip, platforms, ramps and their rails.
//
// Heights are one per (x, z): nothing here is walked over and under at once
// (a bridge over a path is a roof over the path, and the walker stays on one
// of the two). Pieces run along x or z, so their shadows fall the way the
// kit bakes them (shadows.js: upright boxes on the ground).
//
// A module of fov-maker-v2, copied into a scene that asks for it
// (new-scene.mjs --with floors). How to place them: references/modules.md.
import * as THREE from "three";
import { box, rbox, rod, extrude, at, solid } from "./kit.js";

const { max, min, abs, round, ceil, floor, hypot, atan2 } = Math;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DIRS = { "+x": [1, 0], "-x": [-1, 0], "+z": [0, 1], "-z": [0, -1] };
const NONE = -Infinity;

/** The rise and going a flight is cut to unless it says otherwise: 2 rises
 *  and a going make a stride (17 + 17 + 30 = 64 cm). */
export const STAIR = { rise: 0.17, going: 0.3 };

function frame(at, dir) {
  const d = DIRS[dir];
  if (!d) throw new Error(`a flight or ramp runs along x or z: dir "${dir}" is not one of ${Object.keys(DIRS).join(", ")}`);
  const [X, Z] = at, [ax, az] = d;
  return {
    ax, az, ry: atan2(-az, ax),
    // along (s) and across (u) the piece, from the world, and back
    local: (x, z) => [(x - X) * ax + (z - Z) * az, -(x - X) * az + (z - Z) * ax],
    world: (s, u) => [X + s * ax - u * az, Z + s * az + u * ax],
  };
}
// the world box over a local rectangle s0..s1, u0..u1
function boxOf(f, s0, s1, u0, u1) {
  const a = f.world(s0, u0), b = f.world(s1, u1);
  return { x0: min(a[0], b[0]), x1: max(a[0], b[0]), z0: min(a[1], b[1]), z1: max(a[1], b[1]) };
}

function flight(spec, i) {
  const { at: p, dir, width, y0 = 0, y1, rise = STAIR.rise, going = STAIR.going, foot = y0 } = spec;
  if (!(y1 > y0)) throw new Error(`flight ${i + 1}: y1 (${y1}) is not above y0 (${y0}); a flight is given from its foot, dir the way it climbs`);
  const f = frame(p, dir), n = max(1, round((y1 - y0) / rise)), r = (y1 - y0) / n, g = going, L = n * g, w2 = width / 2;
  return {
    kind: "flight", i, spec, f, n, r, g, L, w2, y0, y1, foot,
    ...boxOf(f, 0, L, -w2, w2),
    // where the feet stand: along the pitch, from half a going before the
    // first riser (the foot lifts before it lands) to the top tread
    walk(x, z) {
      const [s, u] = f.local(x, z);
      if (abs(u) > w2 || s < -g / 2 || s > L) return NONE;
      return min(y1, y0 + r * (s / g + 0.5));
    },
    surf(x, z) {
      const [s, u] = f.local(x, z);
      if (abs(u) > w2 || s < 0 || s > L) return NONE;
      return y0 + min(n, floor(s / g) + 1) * r;
    },
    blockers: () => Array.from({ length: n }, (_, k) => ({ ...boxOf(f, k * g, (k + 1) * g, -w2, w2), h: y0 + (k + 1) * r })),
  };
}

function platform(spec, i) {
  const { x0, x1, z0, z1, y, foot = 0 } = spec;
  if (!(x1 > x0 && z1 > z0)) throw new Error(`platform ${i + 1}: x0 < x1 and z0 < z1`);
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  return {
    kind: "platform", i, spec, x0, x1, z0, z1, y, foot,
    walk: (x, z) => (inside(x, z) ? y : NONE),
    surf: (x, z) => (inside(x, z) ? y : NONE),
    blockers: () => [{ x0, x1, z0, z1, h: y }],
  };
}

function ramp(spec, i) {
  const { at: p, dir, width, length, y0 = 0, y1, foot = min(y0, y1) } = spec;
  const f = frame(p, dir), w2 = width / 2, L = length;
  const h = (s) => y0 + ((y1 - y0) * s) / L;
  const on = (x, z) => {
    const [s, u] = f.local(x, z);
    return abs(u) > w2 || s < 0 || s > L ? NONE : h(s);
  };
  return {
    kind: "ramp", i, spec, f, L, w2, y0, y1, foot, h,
    ...boxOf(f, 0, L, -w2, w2),
    walk: on,
    surf: on,
    // slices a quarter of a metre long (the height map's cell), each as high
    // as its lower end, so the slope never lies inside its own shadow
    blockers: () => Array.from({ length: ceil(L / 0.25) }, (_, k) => {
      const s0 = k * 0.25, s1 = min(L, s0 + 0.25);
      return { ...boxOf(f, s0, s1, -w2, w2), h: min(h(s0), h(s1)) };
    }).filter((b) => b.h > 0),
  };
}

/**
 * The plan, from plain numbers. scene.js makes it at the top, so its
 * BLOCKERS can take the treads (export const BLOCKERS = [..., ...FLOORS.blockers]).
 *
 * flights:   [{ at: [x, z] the foot of the first riser, centred; dir "+x" | "-x" | "+z" | "-z", the way it climbs;
 *               width, y0 (default 0), y1, rise (STAIR.rise), going (STAIR.going), rails (default true), ground (a name for the boots) }]
 * platforms: [{ x0, x1, z0, z1, y, rails, ground }]
 * ramps:     [{ at, dir, width, length, y0, y1, rails, ground }]
 * ground:    (x, z) => the ground's own height (a scene on uneven ground); 0 by default
 * step:      the highest edge a foot steps up or down without a flight (default 0.3 m)
 * railDrop:  an edge that drops this far or more gets a rail (default 0.5 m)
 */
export function floorPlan({ flights = [], platforms = [], ramps = [], ground = () => 0, step = 0.3, railDrop = 0.5 } = {}) {
  const pieces = [...platforms.map(platform), ...flights.map(flight), ...ramps.map(ramp)];
  const near = (p, x, z, pad = 0) => x >= p.x0 - pad && x <= p.x1 + pad && z >= p.z0 - pad && z <= p.z1 + pad;
  const top = (key) => (x, z) => {
    let y = ground(x, z);
    for (const p of pieces) if (near(p, x, z, 0.2)) y = max(y, p[key](x, z));
    return y;
  };
  const walkAt = top("walk"), surfaceAt = top("surf");

  // the edges: every side of every piece is walked in steps of 10 cm, the
  // feet's height a hair inside against a hair outside; where the two differ
  // by more than a step, a thin solid stands on the edge line
  const edges = [], seen = new Set();
  for (const p of pieces) {
    const sides = [
      [[p.x0, p.z0], [p.x1, p.z0], [0, -1]],
      [[p.x1, p.z0], [p.x1, p.z1], [1, 0]],
      [[p.x1, p.z1], [p.x0, p.z1], [0, 1]],
      [[p.x0, p.z1], [p.x0, p.z0], [-1, 0]],
    ];
    for (const [a, b, [nx, nz]] of sides) {
      const len = hypot(b[0] - a[0], b[1] - a[1]), k = max(1, ceil(len / 0.1));
      let run = null;
      const close = () => {
        if (run) edges.push(run);
        run = null;
      };
      for (let j = 0; j < k; j++) {
        const t = (j + 0.5) / k, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        const hin = walkAt(x - nx * 0.05, z - nz * 0.05), hout = walkAt(x + nx * 0.05, z + nz * 0.05), d = hin - hout;
        if (abs(d) > step) {
          if (!run || Math.sign(d) !== Math.sign(run.drop)) (close(), (run = { piece: p, a: [x, z], b: [x, z], n: [nx, nz], t0: j / k, t1: (j + 1) / k, drop: d, side: [a, b] }));
          run.b = [x, z];
          run.t1 = (j + 1) / k;
          if (abs(d) > abs(run.drop)) run.drop = d;
        } else close();
      }
      close();
    }
  }
  // a drop of railDrop or more has a rail on its upper side, unless the piece
  // says not; a flight with a rail has it the whole way up its side, and so
  // does its solid
  for (const e of edges) {
    const p = e.piece;
    e.rail = e.drop >= railDrop && p.spec.rails !== false;
    if (p.kind === "flight" && e.rail && e.n[0] * p.f.az - e.n[1] * p.f.ax !== 0) (e.t0 = 0), (e.t1 = 1);
  }
  const solids = [];
  for (const e of edges) {
    const [a, b] = e.side, A = [a[0] + (b[0] - a[0]) * e.t0, a[1] + (b[1] - a[1]) * e.t0], B = [a[0] + (b[0] - a[0]) * e.t1, a[1] + (b[1] - a[1]) * e.t1];
    e.from = A;
    e.to = B;
    const cx = (A[0] + B[0]) / 2, cz = (A[1] + B[1]) / 2, half = hypot(B[0] - A[0], B[1] - A[1]) / 2;
    const s = e.n[0] !== 0 ? solid(cx, cz, 0.04, half) : solid(cx, cz, half, 0.04);
    const key = [s.cx, s.cz, s.hx, s.hz].map((v) => round(v * 100)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    solids.push(s);
  }
  return {
    pieces, edges, solids, walkAt, surfaceAt, step, railDrop,
    blockers: pieces.flatMap((p) => p.blockers()),
    /** The name of the ground underfoot (the piece's `ground`), or null off them. */
    on(x, z) {
      let best = null, y = NONE;
      for (const p of pieces) {
        if (!near(p, x, z)) continue;
        const h = p.walk(x, z);
        if (h > y && p.spec.ground) (y = h), (best = p.spec.ground);
      }
      return best;
    },
    facts: () => ({ flights: flights.length, platforms: platforms.length, ramps: ramps.length, steps: pieces.reduce((n, p) => n + (p.n ?? 0), 0), edges: solids.length, rails: edges.filter((e) => e.rail).length }),
  };
}

/**
 * The geometry, into the scene's Parts (kit.js) by bucket: what the steps,
 * platforms and ramps are made of (body), the strip at each step's nose
 * (nosing; null for none) and the rails (rail; null for none). The scene
 * gives each bucket its material in emit().
 */
export function buildFloors(P, plan, { body = "concrete", nosing = "nosing", rail = "rail" } = {}) {
  for (const p of plan.pieces) {
    if (p.kind === "platform") {
      const h = p.y - p.foot;
      P.add(body, rbox(p.x1 - p.x0, h, p.z1 - p.z0, 0.015, (p.x0 + p.x1) / 2, p.foot + h / 2, (p.z0 + p.z1) / 2, 0, 0, 0, 2));
    } else if (p.kind === "flight") {
      // each tread a block from the foot, its front edge eased; the nosing a
      // strip of grip a few centimetres in from the edge and the sides
      for (let k = 1; k <= p.n; k++) {
        const top = p.y0 + k * p.r, h = top - p.foot, s = (k - 0.5) * p.g;
        P.add(body, at(rbox(p.g, h, p.w2 * 2, 0.012, 0, 0, 0, 0, 0, 0, 2), ...xyz(p.f, s, p.foot + h / 2, 0), p.f.ry));
        if (nosing) P.add(nosing, at(box(0.05, 0.004, p.w2 * 2 - 0.08), ...xyz(p.f, (k - 1) * p.g + 0.035, top + 0.002, 0), p.f.ry));
      }
    } else {
      // a ramp: its side profile pushed across its width
      const side = [[0, p.foot], [p.L, p.foot], [p.L, p.y1], [0, p.y0]].filter(([s, y], k, all) => k === 0 || abs(s - all[k - 1][0]) + abs(y - all[k - 1][1]) > 1e-4);
      if (abs(side.at(-1)[0] - side[0][0]) + abs(side.at(-1)[1] - side[0][1]) < 1e-4) side.pop();
      const g = extrude(side, p.w2 * 2);
      P.add(body, at(g, ...xyz(p.f, 0, 0, 0), p.f.ry));
    }
  }
  if (!rail) return;
  // the rails: posts no more than 1.5 m apart, a top rail 0.95 m over the
  // feet's line (on a flight, its pitch) and a middle one at half that
  for (const e of plan.edges) {
    if (!e.rail) continue;
    const [A, B] = [e.from, e.to], len = hypot(B[0] - A[0], B[1] - A[1]), k = max(1, ceil(len / 1.5));
    const inset = 0.05, nx = e.n[0], nz = e.n[1];
    const posts = Array.from({ length: k + 1 }, (_, j) => {
      const t = inset / len + ((1 - (2 * inset) / len) * j) / k, x = A[0] + (B[0] - A[0]) * t - nx * 0.06, z = A[1] + (B[1] - A[1]) * t - nz * 0.06;
      return [x, plan.surfaceAt(x - nx * 0.02, z - nz * 0.02), plan.walkAt(x, z), z];
    });
    for (const [x, ys, yw, z] of posts) P.add(rail, rod(V(x, ys, z), V(x, yw + 0.95, z), 0.024, 8));
    for (let j = 0; j < k; j++) {
      const [x, , y, z] = posts[j], [x2, , y2, z2] = posts[j + 1];
      P.add(rail, rod(V(x, y + 0.95, z), V(x2, y2 + 0.95, z2), 0.021, 8), rod(V(x, y + 0.48, z), V(x2, y2 + 0.48, z2), 0.016, 6));
    }
  }
}

// a point in a piece's own frame (along s, up y, across u) in the world
function xyz(f, s, y, u) {
  const [x, z] = f.world(s, u);
  return [x, y, z];
}
