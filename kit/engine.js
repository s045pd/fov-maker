// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Pure maths for the kit, with no page or three.js access, so it runs in Node
// tests: what a body can't walk through, the baked shadows' rule, light in
// physical units, the walk's path, the lens and the sub-pixel shake.
import { BODY } from "./config.js";

// Every solid is an upright box that may be turned about the vertical:
// { cx, cz, hx, hz, ry } (ry as in THREE's makeRotationY). A plain
// { x0, x1, z0, z1 } box is accepted too.

/** Normalise a collision box and precompute what the tests need. */
export function toSolid(b) {
  const o = b.cx === undefined ? { cx: (b.x0 + b.x1) / 2, cz: (b.z0 + b.z1) / 2, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, ry: 0 } : b;
  const ry = o.ry || 0;
  return { cx: o.cx, cz: o.cz, hx: o.hx, hz: o.hz, ry, c: Math.cos(ry), s: Math.sin(ry), reach: Math.hypot(o.hx, o.hz) };
}

/** Move a body of radius r at p = { x, z } out of every solid it overlaps.
 *  Returns true when it had to move. */
export function pushOut(p, solids, r = 0.38) {
  let moved = false;
  // twice, so a body squeezed into the corner between two solids clears both
  for (let pass = 0; pass < 2; pass++) {
    let hit = false;
    for (const b of solids) {
      const wx = p.x - b.cx, wz = p.z - b.cz;
      if (Math.abs(wx) > b.reach + r || Math.abs(wz) > b.reach + r) continue;
      // into the box's own frame (the inverse of makeRotationY)
      let lx = wx * b.c - wz * b.s, lz = wx * b.s + wz * b.c;
      const qx = Math.max(-b.hx, Math.min(lx, b.hx)), qz = Math.max(-b.hz, Math.min(lz, b.hz));
      const dx = lx - qx, dz = lz - qz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = moved = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        lx = qx + (dx / d) * r;
        lz = qz + (dz / d) * r;
      } else {
        // inside: out through the nearest face
        const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
        if (ex < ez) lx = (lx < 0 ? -1 : 1) * (b.hx + r);
        else lz = (lz < 0 ? -1 : 1) * (b.hz + r);
      }
      p.x = b.cx + lx * b.c + lz * b.s;
      p.z = b.cz - lx * b.s + lz * b.c;
    }
    if (!hit) break;
  }
  return moved;
}

/** Gap in metres from (x, z) to the nearest solid's surface, negative inside one. */
export function gapTo(solids, x, z) {
  let best = Infinity;
  for (const b of solids) {
    const wx = x - b.cx, wz = z - b.cz;
    const lx = Math.abs(wx * b.c - wz * b.s) - b.hx, lz = Math.abs(wx * b.s + wz * b.c) - b.hz;
    const d = lx > 0 || lz > 0 ? Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) : Math.max(lx, lz);
    if (d < best) best = d;
  }
  return best;
}

// ---- baked shadows: the rules the page draws into its shadow maps ----

/** Points across a lamp head: a sunflower pattern on a level disc of the
 *  given radius, as [dx, dz] offsets from its centre. */
export function headPoints(count, radius) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const r = radius * Math.sqrt((k + 0.5) / count), a = k * 2.399963;
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
}

/**
 * Height below which the column at (x, z) lies in a box's shadow from a lamp
 * at { x, y, z }; 0 when nothing stands in the way. boxes: { x0, x1, z0, z1, h }
 * standing on the ground, or roofs over open ground (y0, their underside). Walking from the column toward the lamp, a roof of
 * height h met a share s of the way hides everything under
 * (h - s * lamp.y) / (1 - s). Under a lamp above the roof the first roof edge
 * met is the one that counts; under a lamp hung below it, the last.
 */
export function shadowCeiling(boxes, lamp, x, z) {
  const dx = lamp.x - x, dz = lamp.z - z;
  let best = 0;
  for (const b of boxes) {
    // a roof (y0, its underside) hides nothing from a lamp under its top
    const roof = b.y0 > 0;
    if (roof && lamp.y <= b.h) continue;
    let s0 = 0, s1 = 1;
    for (const [o, d, lo, hi] of [[x, dx, b.x0, b.x1], [z, dz, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) s1 = -1;
        continue;
      }
      const a = (lo - o) / d, c = (hi - o) / d;
      s0 = Math.max(s0, Math.min(a, c));
      s1 = Math.min(s1, Math.max(a, c));
    }
    if (s0 >= s1 || s0 >= 1) continue;
    // under a roof's outline: dark below its underside, and below the plane
    // through the lamp and the edge it is seen past
    if (roof && s0 <= 0) {
      best = Math.max(best, b.y0, s1 >= 1 ? 0 : (b.h - s1 * lamp.y) / (1 - s1));
      continue;
    }
    // The line from a point y high to the lamp rises toward a lamp above the
    // roof, so it is lowest where it enters the box (s0); toward a lamp below
    // the roof it falls, and is lowest where it leaves (s1). A lamp inside
    // the box's outline and under its roof lights nothing beyond it.
    const s = lamp.y > b.h ? s0 : s1;
    best = Math.max(best, s >= 1 ? Infinity : (b.h - s * lamp.y) / (1 - s));
  }
  return Math.max(0, best);
}

/**
 * The same over uneven ground: below what height the ground itself hides the
 * lamp from the column at (x, z). `height(x, z)` is the ground's height;
 * the line to the lamp is tried at `steps` points between the column and
 * the lamp, not at either end (shadows.js FIELD_STEPS for the baked maps).
 */
export function fieldCeiling(height, lamp, x, z, steps = 48) {
  let best = 0;
  for (let k = 1; k <= steps; k++) {
    const s = k / (steps + 1);
    best = Math.max(best, (height(x + (lamp.x - x) * s, z + (lamp.z - z) * s) - s * lamp.y) / (1 - s));
  }
  return best;
}

// ---- light in physical units ----
// Lamps are given in candela (the peak of the beam). These two say what that
// puts on the ground, which is how a lamp's strength is chosen: a lit car
// park is 10 to 30 lux, a loading bay 50, a shop window's spill 100 or more.

/** Lux straight below a lamp of `cd` candela hung `h` metres up. */
export function luxBelow(cd, h) {
  return cd / (h * h);
}

/** Candela a lamp needs to put `lux` on the ground from `h` metres up. */
export function candelaFor(lux, h) {
  return lux * h * h;
}

// ---- the walk the page plays by itself ----

/** A point u (0..1) along a path [[x, z], ...], by Catmull-Rom's rule. */
export function pathAt(path, u) {
  const n = path.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f), t = f - i;
  const p0 = path[Math.max(0, i - 1)], p1 = path[i], p2 = path[i + 1], p3 = path[Math.min(n, i + 2)];
  const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}

/** How far that walk stays from every solid: the smallest gap in metres over
 *  n samples (negative when it runs through one). solids: toSolid()'s. */
export function pathClearance(path, solids, n = 240) {
  let least = Infinity;
  for (let i = 0; i <= n; i++) {
    const [x, z] = pathAt(path, i / n);
    least = Math.min(least, gapTo(solids, x, z));
  }
  return least;
}

/** The walk the page plays by itself when the walker stands still on the way
 *  (PLACE.stops: [{ at, for, look }], `at` a point of the path, `for` so many
 *  seconds). Without stops the walk is spread evenly over the stage's
 *  duration; with them it is a person's: BODY.walk by distance, slowing into
 *  each stop over `ease` seconds and setting off again as slowly, and
 *  whatever is left of the duration is spent standing at the last point.
 *  When the duration is too short for that the walking is hurried to fit
 *  (`hurried`, and `speed` says how fast it became).
 *
 *  Returns { total, speed, hurried, arrive, end, at }: metres of path, the
 *  walking speed, the second each stop is reached (in the order given), the
 *  second the last point is reached, and at(t) -> { u, x, z, speed, stop,
 *  stand }: where the walker is at second t, how fast, the stop being stood
 *  at, come to or left (its index in `stops`, -1 for none, stops.length for
 *  the end of the walk), and how far the body has come to rest there (0
 *  walking, 1 standing). */
export function walkTimeline(path, { speed = 1.4, stops = [], duration = 24, ease = 0.9 } = {}) {
  const n = path.length - 1, per = 48, N = n * per;
  const len = new Float64Array(N + 1);
  let p = pathAt(path, 0);
  for (let i = 1; i <= N; i++) {
    const q = pathAt(path, i / N);
    len[i] = len[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]);
    p = q;
  }
  const total = len[N];
  // how far along (0..1) a distance is
  const uOf = (d) => {
    if (d <= 0) return 0;
    if (d >= total) return 1;
    let a = 0, b = N;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (len[m] <= d) a = m;
      else b = m;
    }
    return (a + (d - len[a]) / Math.max(1e-9, len[b] - len[a])) / N;
  };
  // the stops in the order they are met; one at the first point is a wait
  // before setting off, one at the last adds to the standing there
  const met = stops
    .map((st, i) => ({ i, at: Math.round(st.at), wait: Math.max(0, st.for ?? 0) }))
    .filter((st) => st.at >= 0 && st.at <= n)
    .sort((a, b) => a.at - b.at);
  const held = met.reduce((s, st) => s + st.wait, 0);
  // the legs between standing points: from d0 to d1 metres along, eased at
  // the start (in) when it sets off from standing, at the end (out) always
  const legs = [];
  let from = 0, standing = false;
  for (const st of met) {
    const d = len[st.at * per];
    if (d > from + 1e-6 || !legs.length) legs.push({ d0: from, d1: d, in: standing, out: d > from + 1e-6, stop: st, wait: st.wait, all: [st] });
    else {
      // a second stop at the same point adds to the wait there
      const leg = legs[legs.length - 1];
      leg.wait += st.wait;
      leg.all.push(st);
    }
    from = d;
    standing = true;
  }
  if (total > from + 1e-6) legs.push({ d0: from, d1: total, in: standing, out: true, stop: null, wait: 0, all: [] });
  const lay = (v) => {
    let t = 0;
    for (const leg of legs) {
      const D = leg.d1 - leg.d0;
      // a leg too short to reach walking pace is eased over what it has
      const want = ((leg.in ? ease : 0) + (leg.out ? ease : 0)) / 2;
      const k = D <= 0 ? 0 : Math.min(1, D / Math.max(1e-9, v * want));
      leg.a0 = leg.in ? ease * k : 0;
      leg.a1 = leg.out ? ease * k : 0;
      leg.v = v;
      leg.t0 = t;
      leg.T = D <= 0 ? 0 : D / v + (leg.a0 + leg.a1) / 2;
      t += leg.T;
      leg.hold0 = t;
      t += leg.wait;
      leg.hold1 = t;
    }
    return t;
  };
  let v = speed, end = lay(v), hurried = false;
  if (end > duration && total > 0) {
    // too long for the stage: walk faster, by the time the walking has
    hurried = true;
    for (let i = 0; i < 6 && Math.abs(end - duration) > 1e-3; i++) {
      const walking = legs.reduce((s, leg) => s + leg.T, 0), room = Math.max(0.5, duration - held);
      v *= walking / room;
      end = lay(v);
    }
  }
  const arrive = new Array(stops.length).fill(null);
  for (const leg of legs) for (const st of leg.all) arrive[st.i] = leg.hold0;
  const last = legs[legs.length - 1], reached = last ? last.hold0 : 0;
  const here = (d, sp, stop, stand) => {
    const u = uOf(d), [x, z] = pathAt(path, u);
    return { u, x, z, speed: sp, stop, stand };
  };
  const at = (time) => {
    const t = Math.max(0, time);
    for (let j = 0; j < legs.length; j++) {
      const leg = legs[j], endStop = leg.stop ? leg.stop.i : stops.length;
      if (t < leg.t0 + leg.T) {
        const s = t - leg.t0, back = leg.T - s;
        if (s < leg.a0) return here(leg.d0 + (leg.v * s * s) / (2 * leg.a0), (leg.v * s) / leg.a0, legs[j - 1]?.stop?.i ?? -1, 1 - s / leg.a0);
        if (back < leg.a1) return here(leg.d1 - (leg.v * back * back) / (2 * leg.a1), (leg.v * back) / leg.a1, endStop, 1 - back / leg.a1);
        return here(leg.d0 + (leg.v * leg.a0) / 2 + leg.v * (s - leg.a0), leg.v, -1, 0);
      }
      if (t < leg.hold1 || j === legs.length - 1) return here(leg.d1, 0, endStop, 1);
    }
    return here(0, 0, -1, 0);
  };
  return { total, speed: v, hurried, arrive, end: reached, at };
}

// ---- the lens, and the shake that builds a sharp picture over a few frames ----
/** The lens's barrel distortion: how hard the polynomial bends (config.js). */
export const LENS_K = BODY.lens;

/** What the distortion is divided by so the picture's corners stay in the
 *  corners. It is also how many times larger the picture's centre is drawn
 *  than the scene behind it: 2.11 at 16:9. */
export function lensFill(aspect, k = LENS_K) {
  const corner = (aspect * aspect + 1) / 4;
  return 1 + k * corner + 0.25 * k * corner * corner;
}

/** Picture to scene. Both are measured from the centre in picture heights. */
export function lensDistort(x, y, aspect, k = LENS_K) {
  const r2 = x * x + y * y;
  const f = (1 + k * r2 + 0.25 * k * r2 * r2) / lensFill(aspect, k);
  return [x * f, y * f];
}

/** Scene to picture: the inverse, by Newton's method. It starts above the
 *  root, where the curve is convex, so no step overshoots. */
export function lensUndistort(x, y, aspect, k = LENS_K) {
  const rd = Math.hypot(x, y);
  if (rd < 1e-12) return [x * lensFill(aspect, k), y * lensFill(aspect, k)];
  const t = rd * lensFill(aspect, k);
  let r = Math.min(t, (t / (0.25 * k)) ** 0.2);
  for (let i = 0; i < 6; i++) {
    const q = r * r;
    r -= (r * (1 + k * q + 0.25 * k * q * q) - t) / (1 + 3 * k * q + 1.25 * k * q * q);
  }
  return [(x * r) / rd, (y * r) / rd];
}

/** The middle of the picture, drawn a second time (post.js FOVEA): how far it
 *  reaches on the picture from the centre, up and across, in picture heights;
 *  how many of its pixels a picture pixel at the centre gets; and where,
 *  as a share of the reach, it starts to give way to the wide drawing.
 *  (On a high-DPI laptop that is 0.98 million pixels for a picture of 2.1
 *  million and 4.5 ms of a frame close to a building. A whole pixel for a
 *  pixel, density 1, cost 5.9 ms for 2% more edge.) */
export const MIDDLE = { up: 0.38, across: 0.48, density: 0.85, rim: 0.72 };

/** The picture at the screen's own pixels (main.js resize, post.js setSize).
 *  Where a frame has its middle drawn twice, the picture alone is built
 *  finer than the size the scene's drawings are counted from: up to the
 *  screen's pixels, and at most `most` of them. What that costs is the two
 *  passes that run once for every picture pixel (on a high-DPI laptop 0.8
 *  ms a million for the build-up and 0.4 for the last pass), and it is paid
 *  for out of the two drawings under it, which a finer picture leans on
 *  less: `density` of the middle's pixels for a pixel of the usual picture
 *  instead of MIDDLE.density, and `samples` of multisampling in both
 *  drawings instead of four. Under `least` times finer it is not worth the
 *  exchange and the frame is drawn as it was. The lighter drawings stay for
 *  as long as the middle is drawn, so when the governor takes the finer
 *  picture away the frame gets cheaper by all the picture cost.
 *  (On that laptop: a 2.1 million pixel picture stretched 1.68 times to the
 *  screen became one of 3.7 million stretched 1.27 times, for the same frame
 *  time within a third of a millisecond. The whole screen, 5.9 million, was
 *  4.5 ms more: a walk past the main building at 19 ms a frame.) */
export const PICTURE = { most: 3.7e6, least: 1.12, density: 0.72, samples: 2 };

/** What that drawing covers and how large it is, for a picture w by h.
 *  Through the lens its reach is `covers` [across, up] of the scene, in scene
 *  heights from the centre. Its pixels are square, and never more of them
 *  than the picture has. `zoom`: how many times narrower than the whole view
 *  it is each way. `foot`: how many of its pixels a picture pixel at the
 *  centre gets, at most 1 (the footprint its patterns are computed at,
 *  main.js uFoot). */
export function middleDrawing(w, h, { up = MIDDLE.up, across = MIDDLE.across, density = MIDDLE.density } = {}, k = LENS_K) {
  const a = w / h, N = lensFill(a, k);
  const bv = Math.min(0.5, lensDistort(0, up, a, k)[1]), bh = Math.min(0.5 * a, lensDistort(across, 0, a, k)[0]);
  let ih = density * N * 2 * bv * h, iw = (ih * bh) / bv;
  const over = Math.sqrt((iw * ih) / (w * h));
  if (over > 1) {
    iw /= over;
    ih /= over;
  }
  iw = Math.max(16, Math.round(iw));
  ih = Math.max(16, Math.round(ih));
  return { size: [iw, ih], covers: [bh, bv], zoom: [(0.5 * a) / bh, 0.5 / bv], foot: Math.max(0.4, Math.min(1, ih / (2 * bv * N * h))) };
}

/** A projection matrix's sixteen numbers, narrowed to the middle `zoom`
 *  times each way and shifted by (jx, jy) of the narrowed drawing's width and
 *  height (the shake: the picture moves by +j in the buffer when the
 *  projection's centre moves the other way). In place; returns e. */
export function narrowed(e, zoom, jx = 0, jy = 0) {
  e[0] *= zoom[0];
  e[5] *= zoom[1];
  e[8] = e[8] * zoom[0] - 2 * jx;
  e[9] = e[9] * zoom[1] - 2 * jy;
  return e;
}

/** Halton point i (from 1) in base b: 1/2, 1/4, 3/4, 1/8 ... in base 2. */
export function halton(i, b) {
  let f = 1, v = 0;
  for (; i > 0; i = Math.floor(i / b)) {
    f /= b;
    v += f * (i % b);
  }
  return v;
}

/** Where inside its pixel each frame's scene is drawn, as n offsets between
 *  -0.5 and 0.5. Four is the rotated grid a graphics card's own 4x pattern
 *  uses; any other count walks the Halton (2, 3) sequence, which fills a
 *  pixel evenly however many frames have gone by. One means no shake. */
export function shakeOffsets(n) {
  if (n <= 1) return [[0, 0]];
  if (n === 4) return [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]];
  return Array.from({ length: n }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
}


// ---- what turns faster in a gust ----
/** Gusts: two slow sines multiplied, between 0 and 1, and how far they have
 *  carried something whose speed follows them.
 *
 *  A flag's wave, an anemometer's cups, a swinging sign: each goes faster as
 *  the wind rises. What such a thing is drawn from is where it has got to,
 *  which is the SUM of its speed since the start: base × t + extra × sum(t).
 *  It is never the clock times the speed of the moment. That reads the same
 *  for a second or two, then jumps by (the page's age) × (how fast the speed
 *  is changing) on every frame: half a turn a frame once the page has been
 *  open a minute. The thing is then drawn somewhere else each frame, nothing
 *  can be built up over frames, and its edges show as steps that crawl.
 *
 *  sum() is exact, not a running total kept by the frame loop, so any moment
 *  can be drawn on its own and a captured frame repeats. */
export function gusts(a = 0.37, b = 0.91, c = 1.3) {
  const d = a - b, s = a + b;
  return {
    /** how hard it blows at t seconds, 0..1 */
    at: (t) => 0.5 + 0.5 * Math.sin(a * t) * Math.sin(b * t + c),
    /** the seconds' worth of full gust blown by t: the integral of at() */
    sum: (t) => 0.5 * t + 0.25 * (Math.sin(d * t - c) / d - Math.sin(s * t + c) / s),
  };
}
