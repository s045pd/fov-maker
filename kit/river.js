// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// A river that gives its own light (config.js WORLD.river): water in a
// stone channel, sunk below the street, glowing from within. It is the one
// light in the kit that is not a lamp. A strip of water metres wide lights
// what can see it the way an overcast sky does, softly and from below, and
// how much of it a point sees is plain geometry: the channel's walls hide it
// from the street, a bridge deck hides what runs under it, and from a
// facade across the street only the far half of the water shows over the
// near edge. So its light is worked out in closed form, in every surface's
// shader (shadows.js), in the baked light in the air (air.js) and in the
// mist that lies on the water (the fog pass, post.js), instead of being
// faked with a row of point lights, which light the walls in pools and the
// air in blobs.
//
// The river: a centre line of straight runs (path, as [x, z]), its width
// between the walls, the water's height (level, below the street at lip),
// its colour and how bright the water is (radiance, cd/m2: 2 is a dim
// display), the bridges over it (spans: { s0, s1 } metres along the line and
// deck, the height of the deck's underside), and the mist on it ({ top:
// metres above the street the mist reaches, density: per metre at the
// water, self: how much the mist glows of its own, as a share of the water }).
import * as THREE from "three";
import { WORLD } from "./config.js";

export const RIVER = WORLD.river ?? null;

const f = (v) => Number(v).toFixed(4);
const v3 = (c) => `vec3(${c.map(f).join(", ")})`;

// the runs, with the distance along the line at each start
const RUNS = (() => {
  if (!RIVER) return [];
  const out = [];
  let s = 0;
  for (let i = 0; i + 1 < RIVER.path.length; i++) {
    const [ax, az] = RIVER.path[i], [bx, bz] = RIVER.path[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    out.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s0: s });
    s += len;
  }
  return out;
})();
const LENGTH = RUNS.reduce((a, r) => a + r.len, 0);
const HW = RIVER ? RIVER.width / 2 : 0;
const LIP = RIVER?.lip ?? 0;
const SPANS = RIVER?.spans ?? [];
const MIST = { top: 1.2, density: 0.05, self: 0.08, ...(RIVER?.mist ?? {}) };
// a parapet along the channel: its height over the lip, how far back from
// the water's edge its face on the water side stands, and how thick it is.
// Behind it nothing low sees the water: a street wall's foot stays dark and
// the light climbs the walls opposite (left to the height map's steps, a
// parapet 0.42 m thick is stepped over and the light comes through it)
const EDGE = { h: 0, at: 0, t: 0.42, ...(RIVER?.edge ?? {}) };
// lava instead of water (RIVER.kind "lava"): a crust carried on the flow
// that light comes through where it cracks, and no mirror
const LAVA = RIVER?.kind === "lava";
// the colour at a luminance of one, then the water's brightness
export const RIVER_GLOW = RIVER ? (() => { const c = RIVER.glow ?? [0.3, 1, 0.32]; const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v) => v / y); })() : [0, 0, 0];
const GLOW = RIVER_GLOW;

/** Where a point on the ground lies against the river: s metres along the
 *  line (past either end the first and last runs carry on), u metres across
 *  (positive to the left looking downstream) and the run's directions. */
export function riverFrame(x, z) {
  let best = null;
  RUNS.forEach((r, i) => {
    const px = x - r.ax, pz = z - r.az;
    const t = px * r.dx + pz * r.dz;
    const tc = Math.max(i === 0 ? -1e4 : 0, Math.min(i === RUNS.length - 1 ? 1e4 : r.len, t));
    const d2 = (px - r.dx * tc) ** 2 + (pz - r.dz * tc) ** 2;
    if (!best || d2 < best.d2) best = { d2, s: r.s0 + t, u: -px * r.dz + pz * r.dx, along: [r.dx, r.dz], across: [-r.dz, r.dx] };
  });
  return best;
}

/** Is a point of the ground over the water (inside the channel's walls)? */
export const overWater = (x, z, pad = 0) => !!RIVER && Math.abs(riverFrame(x, z).u) < HW + pad;

/** The channel as solids a walker is kept out of (engine.js toSolid's
 *  rotated boxes { cx, cz, hx, hz, ry }), with a gap at every bridge. */
export function riverSolids() {
  const out = [];
  for (const r of RUNS) {
    // the stretches of this run that no bridge crosses
    let cuts = [[r.s0, r.s0 + r.len]];
    for (const b of SPANS) cuts = cuts.flatMap(([a, c]) => (b.s1 <= a || b.s0 >= c ? [[a, c]] : [[a, b.s0], [b.s1, c]].filter(([p, q]) => q - p > 0.05)));
    for (const [a, c] of cuts) {
      const m = (a + c) / 2 - r.s0;
      out.push({ cx: r.ax + r.dx * m, cz: r.az + r.dz * m, hx: (c - a) / 2, hz: HW, ry: -Math.atan2(r.dz, r.dx) });
    }
  }
  return out;
}

/** The ground with the channel cut out of it: a grid of cells over the
 *  rectangle, each kept whole, dropped, or clipped to the street on either
 *  side of the water (exact for a straight run). Over a bridge (RIVER.spans)
 *  the ground carries on across, so the bridge's road is the street's own
 *  setts, wet and mirroring like the rest: the bridge's stone stops just
 *  under it. Returns a BufferGeometry in world coordinates, facing up. */
export function groundWithChannel({ x0, z0, w, d }, cell = 4) {
  const pos = [];
  const nx = Math.ceil(w / cell), nz = Math.ceil(d / cell);
  // the part of a polygon where f(p) >= 0 (f linear)
  const clip = (poly, f) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ka = f(a), kb = f(b);
      if (ka >= 0) out.push(a);
      if ((ka >= 0) !== (kb >= 0)) {
        const t = ka / (ka - kb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out.length >= 3 ? out : null;
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const ax = x0 + i * cell, az = z0 + j * cell, bx = Math.min(x0 + w, ax + cell), bz = Math.min(z0 + d, az + cell);
      const quad = [[ax, az], [bx, az], [bx, bz], [ax, bz]];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, fr = riverFrame(mx, mz);
      // u and s of any point, from this run's frame (both linear)
      const uOf = (p) => fr.u + (p[0] - mx) * fr.across[0] + (p[1] - mz) * fr.across[1];
      const sOf = (p) => fr.s + (p[0] - mx) * fr.along[0] + (p[1] - mz) * fr.along[1];
      // the stretches a bridge crosses are kept whole; the rest loses the channel
      let rest = [quad];
      const keep = [];
      for (const b of SPANS) {
        const next = [];
        for (const q of rest) {
          const inside = clip(clip(q, (p) => sOf(p) - b.s0) ?? [], (p) => b.s1 - sOf(p));
          if (inside) keep.push(inside);
          for (const out of [clip(q, (p) => b.s0 - sOf(p)), clip(q, (p) => sOf(p) - b.s1)]) if (out) next.push(out);
        }
        rest = next;
      }
      for (const q of rest) for (const side of [clip(q, (p) => uOf(p) - HW), clip(q, (p) => -HW - uOf(p))]) if (side) keep.push(side);
      for (const p of keep)
        for (let k = 1; k + 1 < p.length; k++)
          for (const q of [p[0], p[k + 1], p[k]]) pos.push(q[0], 0, q[1]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  return g;
}

// ---- the light, in GLSL ----

const FRAME_GLSL = RUNS.map((r, i) => `  { vec2 A = vec2(${f(r.ax)}, ${f(r.az)}), D = vec2(${f(r.dx)}, ${f(r.dz)});
    float t = dot(p - A, D), tc = clamp(t, ${i === 0 ? "-1e4" : "0.0"}, ${i === RUNS.length - 1 ? "1e4" : f(r.len)});
    vec2 o = p - A - D * tc; float d2 = dot(o, o);
    if (d2 < best) { best = d2; s = ${f(r.s0)} + t; a = vec2(-D.y, D.x); u = dot(p - A, a); } }`).join("\n");

/** What every shader that wants the river's light needs. fv_riverLight(p,
 *  dir, flu): the illuminance a surface square to `dir` gets from the water
 *  (lux, linear colour; `dir` points from p toward the water) and `flu`, the
 *  light arriving from all round at p (for the air). For a surface whose
 *  normal lies across the river this is exact: a strip of radiance L seen
 *  over an angle dphi across gives pi L sin(dphi / 2) along the middle of
 *  that angle, and the water's ends and the bridge decks over it take their
 *  share away by how far along the river they lie. fv_riverMist(p, n): the
 *  soft light of the glowing mist on the street near the edge. */
export const RIVER_GLSL = !RIVER
  ? ""
  : /* glsl */ `
void fv_rFrame(vec2 p, out float s, out float u, out vec2 a) {
  float best = 1e9; s = 0.0; u = 1e4; a = vec2(0.0, 1.0);
${FRAME_GLSL}
}
// the share of a line's light (a strip seen across at distance r) that comes
// from up to z metres along it: for a surface, and for the air
float fv_rG(float z, float r) { return (atan(z, r) + z * r / (r * r + z * z)) * 0.31830989; }
float fv_rGa(float z, float r) { return 0.5 * z * inversesqrt(r * r + z * z); }
// and how much of it comes along the line rather than across it (a line seen
// from one side only, from its foot on: as much along as across)
float fv_rQ(float z, float r) { return -r * inversesqrt(r * r + z * z); }
vec3 fv_riverLight(vec3 p, out vec3 dir, out float flu) {
  dir = vec3(0.0, -1.0, 0.0); flu = 0.0;
  float s, u; vec2 a;
  fv_rFrame(p.xz, s, u, a);
  float h = p.y - ${f(RIVER.level)};
  if (h < 0.005) return vec3(0.0);
  float lo = -${f(HW)}, hi = ${f(HW)};
  // (a few centimetres into a wall's recesses below the lip still sees the water)
  if (abs(u) > ${f(HW + 0.04)} + (p.y < ${f(LIP)} ? 0.26 : 0.0)) {
    // beside the channel: the near edge hides the water under it, and from
    // behind a parapet along it, the parapet's top on the water side
    float eh = abs(u) > ${f(HW + EDGE.at + EDGE.t)} ? ${f(EDGE.h)} : 0.0;
    float above = p.y - ${f(LIP)} - eh;
    if (above <= 0.0) return vec3(0.0);
    float reach = u - h * (u - sign(u) * (${f(HW)} + (eh > 0.0 ? ${f(EDGE.at)} : 0.0))) / above;
    if (u > 0.0) hi = min(hi, reach); else lo = max(lo, reach);
    if (hi <= lo) return vec3(0.0);
  }
  float a1 = atan(-h, lo - u), a2 = atan(-h, hi - u);
  float dphi = a2 - a1, ac = 0.5 * (a1 + a2);
  vec2 cs = vec2(cos(ac), sin(ac));
  dir = vec3(a.x * cs.x, cs.y, a.y * cs.x);
  // along the river: its ends, and the bridges over it
  float r = h / max(-cs.y, 0.02);
  float vis = fv_rG(${f(LENGTH)} - s, r) - fv_rG(-s, r);
  float visA = fv_rGa(${f(LENGTH)} - s, r) - fv_rGa(-s, r);
  float ta = fv_rQ(${f(LENGTH)} - s, r) - fv_rQ(-s, r);
  // a bridge's deck, seen from above it, hides the stretch of water it
  // stands over as projected from p (the nearer p is to the deck, the more);
  // from under its arches it hides nothing
  float kd = h / max(p.y - ${f(LIP)}, 0.02);
${SPANS.map((b) => `  if (p.y > ${f(b.deck)}) {
    float b0 = clamp(s + (${f(b.s0)} - s) * kd, 0.0, ${f(LENGTH)}), b1 = clamp(s + (${f(b.s1)} - s) * kd, 0.0, ${f(LENGTH)});
    vis -= fv_rG(b1 - s, r) - fv_rG(b0 - s, r); visA -= fv_rGa(b1 - s, r) - fv_rGa(b0 - s, r); ta -= fv_rQ(b1 - s, r) - fv_rQ(b0 - s, r);
  } else if (s > ${f(b.s1 - 0.05)} && s < ${f(b.s1 + 0.8)}) {
    // on the bridge's face (or just off it), under its deck: its body hides
    // all of the river behind it
    vis -= fv_rG(${f(b.s1)} - s, r) - fv_rG(-s, r); visA -= fv_rGa(${f(b.s1)} - s, r) - fv_rGa(-s, r); ta -= fv_rQ(${f(b.s1)} - s, r) - fv_rQ(-s, r);
  } else if (s < ${f(b.s0 + 0.05)} && s > ${f(b.s0 - 0.8)}) {
    vis -= fv_rG(${f(LENGTH)} - s, r) - fv_rG(${f(b.s0)} - s, r); visA -= fv_rGa(${f(LENGTH)} - s, r) - fv_rGa(${f(b.s0)} - s, r); ta -= fv_rQ(${f(LENGTH)} - s, r) - fv_rQ(${f(b.s0)} - s, r);
  }`).join("\n")}
  // which way along the river the light comes: water seen on one side only
  // (from a bridge's face, near the river's end, past a deck) tilts it along
  // the river, so a face turned along the river is lit too (exact for a line
  // seen across; near enough for the strip)
  dir = normalize(dir + vec3(a.y, 0.0, -a.x) * clamp(ta / max(2.0 * visA, 1e-3), -3.0, 3.0));
  flu = 2.0 * dphi * max(visA, 0.0) * ${f(RIVER.radiance)};
  return ${v3(GLOW)} * (${f(RIVER.radiance * Math.PI)} * sin(0.5 * dphi) * max(vis, 0.0));
}
vec3 fv_riverMist(vec3 p, vec3 n) {
  float s, u; vec2 a;
  fv_rFrame(p.xz, s, u, a);
  float du = max(abs(u) - ${f(HW)}, 0.0), dy = max(p.y - ${f(LIP + MIST.top)}, 0.0);
  float d = length(vec2(du, dy));
  vec3 toward = normalize(vec3(-a.x * sign(u) * du, -dy, -a.y * sign(u) * du) + vec3(0.0, -1e-3, 0.0));
  float w = d < 0.01 ? 1.0 : 0.55 + 0.45 * dot(n, toward);
  // (over the channel and above the street, a bridge's deck stands between
  // the mist under it and what is on it)
  if (abs(u) < ${f(HW)} && p.y > ${f(LIP)}) w *= 0.25;
  // and the light the lit town gives back: walls and paving the water lights
  // light each other in turn, so a street the parapet hides from the water
  // is not black (about 1/80 of the water's own radiance from all round,
  // falling off over 20 m from the channel)
  float db = max(abs(u) - ${f(HW)}, 0.0);
  return ${v3(GLOW)} * (${f(RIVER.radiance * MIST.self * Math.PI)} * exp(-d / 3.5) * w + ${f(RIVER.radiance * (RIVER.bounce ?? 0.0125) * Math.PI)} * exp(-db / 20.0));
}`;

/** Needs HM_GLSL (shadows.js): how much of the water's light gets past the
 *  blockers on its way. It looks at the height map along the line to the
 *  water up to where that line goes under the lip, in steps no longer than
 *  1.2 m and at most 16 of them, so a wall 1.3 m thick is never stepped over
 *  within 19 m (three looks spread along the line stepped over the 1.4 m
 *  front of the river city's church and lit the inside of its nave green).
 *  p is already out of its own blocker. */
export const RIVER_SHADE_GLSL = !RIVER
  ? ""
  : /* glsl */ `
float fv_riverShade(vec3 p, vec3 dir) {
  float tl = (p.y - ${f(LIP + 0.05)}) / max(-dir.y, 0.05);
  if (tl <= 0.0) return 1.0;
  int n = int(clamp(ceil(tl / 1.2), 1.0, 16.0));
  float st = tl / float(n);
  float sh = 1.0;
  for (int k = 0; k < 16; k++) {
    if (k >= n || sh < 0.02) break;
    vec3 q = p + dir * (st * (float(k) + 0.5));
    sh *= 1.0 - smoothstep(-0.3, 0.3, fv_hmH(q.xz) - q.y);
  }
  return sh;
}`;

/** The lines a material's shadow patch adds to three.js's light loop (shadows.js). */
export const riverDirect = (direct, shaded) =>
  !RIVER
    ? ""
    : `
#if defined( RE_Direct )
{
  vec3 fvRd; float fvRf;
  vec3 fvRe = fv_riverLight(fvWp, fvRd, fvRf);
  ${shaded ? "if (fvRe.g > 0.0) fvRe *= fv_riverShade(fvWp + fvWn * 0.45, fvRd);" : ""}
  if (fvRe.r + fvRe.g + fvRe.b > 0.0) {
    directLight.color = fvRe;
    directLight.direction = normalize((viewMatrix * vec4(fvRd, 0.0)).xyz);
    directLight.visible = true;
    if (dot(geometryNormal, directLight.direction) > 0.0) ${direct}
  }
}
#endif`;

// ---- the mist on the water ----

/** A medium (air.js MEDIA) with the river's mist added after the march: a
 *  layer from the water to MIST.top above the street, densest on the water,
 *  spilling a few metres over each edge and drifting slowly downstream,
 *  lit by the water under it. It is marched on its own, in ten steps between
 *  where the sight line enters the layer and where it leaves it: in the fog
 *  pass's own steps, metres long at any distance, a layer a metre or two
 *  thick is hit or missed and comes out in stripes. */
export function withRiverMist(medium) {
  if (!RIVER) return medium;
  const top = LIP + MIST.top, band = HW + 3;
  return {
    ...medium,
    after: /* glsl */ `
${RIVER_GLSL}
float fv_mistDensity(vec3 p, float s, float u) {
  float y = p.y - ${f(RIVER.level)};
  float over = smoothstep(${f(band)}, ${f(HW)}, abs(u)) * (abs(u) > ${f(HW)} ? smoothstep(${f(top)}, ${f(LIP)}, p.y) : 1.0);
  float prof = exp(-y / 1.1) * smoothstep(${f(top)}, ${f(top - 0.8)}, p.y);
  vec3 q = vec3(s * 0.09 - uTime * 0.05, y * 0.7, u * 0.22);
  float banks = fv_vnoise(q) * 0.62 + fv_vnoise(q * 2.6 + 4.0) * 0.38;
  return ${f(MIST.density)} * over * prof * (0.25 + 1.5 * smoothstep(0.3, 0.8, banks));
}
void fv_after(vec3 ro, vec3 rd, float tMax, float jitter, inout vec3 sum, inout float trans) {
  float t0 = 1e9, t1 = -1e9;
${RUNS.map((r) => `  { vec2 A = vec2(${f(r.ax)}, ${f(r.az)}), C = vec2(${f(-r.dz)}, ${f(r.dx)});
    float u0 = dot(ro.xz - A, C), ru = dot(rd.xz, C);
    if (abs(ru) > 1e-5) { float x1 = (-${f(band)} - u0) / ru, x2 = (${f(band)} - u0) / ru; t0 = min(t0, min(x1, x2)); t1 = max(t1, max(x1, x2)); }
    else if (abs(u0) < ${f(band)}) { t0 = 0.0; t1 = tMax; } }`).join("\n")}
  if (abs(rd.y) > 1e-5) {
    float y1 = (${f(RIVER.level)} - ro.y) / rd.y, y2 = (${f(top)} - ro.y) / rd.y;
    t0 = max(t0, min(y1, y2)); t1 = min(t1, max(y1, y2));
  } else if (ro.y > ${f(top)}) return;
  t0 = max(t0, 0.0); t1 = min(t1, tMax);
  if (t1 <= t0) return;
  vec3 msum = vec3(0.0);
  float mtr = 1.0;
  for (int k = 0; k < 10; k++) {
    float fa = (float(k) + jitter) / 10.0, fb = (float(k) + 1.0) / 10.0;
    float t = t0 + (t1 - t0) * fa * fa, dt = (t1 - t0) * (fb * fb - (float(k) / 10.0) * (float(k) / 10.0));
    vec3 p = ro + rd * t;
    float s, u; vec2 a;
    fv_rFrame(p.xz, s, u, a);
    float dens = fv_mistDensity(p, s, u);
    if (dens < 1e-5) continue;
    vec3 ld; float flu;
    fv_riverLight(p, ld, flu);
    // the mist glows a little of its own (light from the rest of the mist)
    vec3 inS = ${v3(GLOW)} * (flu * fv_hg(dot(rd, ld), 0.35) + ${f(RIVER.radiance * MIST.self)});
    msum += mtr * inS * dens * dt;
    mtr *= exp(-dens * dt);
  }
  sum += msum * trans;
  trans *= mtr;
}`,
  };
}

// ---- the water ----

/**
 * The water itself: a sheet at the river's level, lit from inside. What
 * comes out of it is the glow, less what the surface reflects back in
 * (Fresnel: next to nothing looking down, most of it at a glancing angle, so
 * the water far off goes dark and mirrors the walls); slow streaks along the
 * flow, rafts of dark scum that gather toward the edges, a brighter seam
 * where it meets a wall, and churn behind each bridge pier (RIVER.churn:
 * [s, u] of each pier). Its reflection of the channel's walls is worked out
 * from the same light the walls get (a wall's albedo is RIVER.wall, 0.1 for
 * wet stone with weed on it); higher than the walls, it reflects the sky.
 */
export function buildRiver({ scene, uniforms, env, withHeightShadow, withHeadset }) {
  if (!RIVER) return null;
  const pos = [];
  for (const r of RUNS) {
    const lo = -HW - 0.05, hi = HW + 0.05, cx = -r.dz, cz = r.dx;
    const steps = Math.max(1, Math.ceil(r.len / 4));
    for (let k = 0; k < steps; k++) {
      const a = (r.len * k) / steps - (k === 0 && r === RUNS[0] ? 0 : 0.02), b = (r.len * (k + 1)) / steps;
      const P = (t, u) => [r.ax + r.dx * t + cx * u, RIVER.level, r.az + r.dz * t + cz * u];
      pos.push(...P(a, lo), ...P(a, hi), ...P(b, lo), ...P(b, lo), ...P(a, hi), ...P(b, hi));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // (the normal must face up whichever way the runs wind)
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  // (lava's crust is rough black rock that reflects next to nothing)
  const m = LAVA ? new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.85, metalness: 0, envMap: env, envMapIntensity: 0.2 }) : new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.07, metalness: 0, envMap: env, envMapIntensity: 1 });
  const churn = RIVER.churn ?? [];
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRw;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvRw = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRw; uniform float uTime;\nfloat fvRs, fvRu; vec2 fvRa; float fvGlowK, fvHeat = 0.5;\nfloat rv_h(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }\nfloat rv_n(vec2 p) { vec2 i = floor(p), q = fract(p); vec2 w = q * q * (3.0 - 2.0 * q); return mix(mix(rv_h(i), rv_h(i + vec2(1, 0)), w.x), mix(rv_h(i + vec2(0, 1)), rv_h(i + vec2(1, 1)), w.x), w.y); }\nfloat rv_f(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * rv_n(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }`)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
fv_rFrame(vRw.xz, fvRs, fvRu, fvRa);
{
  // the flow carries everything on the surface downstream, all at one speed:
  // the clock times a speed that changes across the channel shears the
  // pattern a little more every second, and after ten minutes on a page the
  // water's drifts had turned to fine stripes across it
  float sp = ${f(RIVER.flow ?? 0.35)};
  vec2 q = vec2(fvRs - uTime * sp, fvRu);
${LAVA ? `  // LAVA: a stream of molten rock whose skin chills dark in folds drawn out
  // along the flow, carrying rafts of crust over two thirds of it mid-stream
  // (fewer, and the bright rock between them read as a lit sheet with holes
  // in it), jammed into a solid margin along the walls where the flow is
  // slowest.
  // A raft is black, a little red where it is thin, cracked through in a
  // finer net that glows red; molten rock wells up bright round its edge.
  // fvGlowK runs from about 0.01 on a raft to 1.5 on open rock, under half
  // of RIVER.radiance on average, which is what the lava casts: molten rock
  // is so much brighter than anything it lights that a camera exposed for
  // the lit walls blows it to white, and held down it keeps its colour on
  // the picture. fvHeat says how hot, for the colour (dull red to yellow).
  float edge = abs(fvRu) / ${f(HW)};
  // the margin along each wall is jammed still; the rafts ride the stream
  // at one speed past it, and between them the shear tears the crust open
  // in a bright seam. (The rafts are rigid: they never shear.)
  const float JAM = 0.74;
  float jammed = step(JAM, edge);
  q.x = mix(q.x, fvRs + 31.0, jammed);
  // the molten skin between them does shear: slower toward the walls, drawn
  // two ways that take turns over a short cycle (a flow map), so the shear
  // never builds up past one cycle's worth
  float ph = fract(uTime / 24.0), shear = ${f(RIVER.flow ?? 0.35)} * 0.6 * pow(fvRu / ${f(HW)}, 2.0) * 24.0;
  vec2 qa = q + vec2(shear * ph + 17.3 * floor(uTime / 24.0), 0.0) * (1.0 - jammed);
  vec2 qb = q + vec2(shear * fract(ph + 0.5) + 17.3 * floor(uTime / 24.0 + 0.5) + 51.0, 0.0) * (1.0 - jammed);
  float wa = 1.0 - abs(2.0 * ph - 1.0);
  vec2 wq = vec2(rv_n(q * vec2(0.08, 0.4) + 2.0), rv_n(q * vec2(0.08, 0.4) + 7.0)) - 0.5;
  float folds = mix(rv_f(qb * vec2(0.22, 1.6) + wq * vec2(4.0, 1.2)), rv_f(qa * vec2(0.22, 1.6) + wq * vec2(4.0, 1.2)), wa);
  float skin = smoothstep(0.38, 0.72, folds);
  float molten = (1.0 - 0.9 * skin) * (0.75 + 0.5 * rv_n(q * vec2(0.45, 1.8) + 3.0));
  // the rafts: one cell of a net 3.6 m along the flow and 2.4 m across, each
  // there or not by how crowded the surface is where it rides
  vec2 qp = q * vec2(0.28, 0.42) + wq * 1.4;
  vec2 ip = floor(qp), fq = fract(qp);
  float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0), r1 = vec2(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 gc = vec2(float(i), float(j));
      vec2 rr = gc + 0.5 + 0.42 * (vec2(rv_h(ip + gc), rv_h(ip + gc + 19.7)) * 2.0 - 1.0) - fq;
      float d = dot(rr, rr);
      if (d < d1) { d2 = d1; d1 = d; id = ip + gc; r1 = rr; } else if (d < d2) d2 = d;
    }
  float gap = sqrt(d2) - sqrt(d1);
  float cover = mix(0.66, 0.88, smoothstep(0.25, 0.7, edge)) + 0.4 * jammed + (rv_n(q * vec2(0.06, 0.3) + 5.0) - 0.5) * 0.35;
  float present = step(rv_h(id + 11.0), cover);
  // its edge, broken, and the margin of open rock between it and the next
  float margin = (mix(0.04, 0.22, rv_h(id + 4.0)) + (rv_n(q * 3.1) - 0.5) * 0.1 + (rv_n(q * 9.0) - 0.5) * 0.05) * (1.0 - 0.75 * jammed);
  float onPlate = present * smoothstep(margin, margin + 0.025, gap);
  // the raft cracked through: a finer net, the cracks a few centimetres wide,
  // fading to their mean before they are finer than a pixel
  vec2 qc = q * vec2(1.05, 1.45) + wq * 0.9 + id * 3.7 + (vec2(rv_n(q * 2.3 + 4.0), rv_n(q * 2.3 + 9.0)) - 0.5) * 0.3;
  vec2 ic = floor(qc), fc = fract(qc);
  float c1 = 8.0, c2 = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 gc = vec2(float(i), float(j));
      vec2 rr = gc + 0.5 + 0.4 * (vec2(rv_h(ic + gc + 3.3), rv_h(ic + gc + 41.0)) * 2.0 - 1.0) - fc;
      float d = dot(rr, rr);
      if (d < c1) { c2 = c1; c1 = d; } else if (d < c2) c2 = d;
    }
  float fw = length(fwidth(qc));
  // How hot a crack runs: most of the net is barely red, and only here and
  // there a line runs open to the molten rock under it, bright at its core.
  // (Every crack as bright as the open rock read as a lit tile floor.)
  float cd = sqrt(c2) - sqrt(c1);
  float hot = smoothstep(0.45, 0.85, rv_n(qc * 0.31 + id * 1.9 + 13.0));
  float crack = mix((1.0 - smoothstep(0.012, 0.05 + 0.05 * rv_n(q * 0.9 + id), cd)) * mix(0.08, 0.5, hot) + (1.0 - smoothstep(0.0, 0.022, cd)) * hot, 0.05, smoothstep(0.04, 0.25, fw));
  float rim = present * (1.0 - smoothstep(margin, margin + 0.1, gap)) * smoothstep(margin - 0.12, margin, gap);
  float plate = 0.006 + 0.03 * smoothstep(0.55, 1.0, rv_n(q * 1.7 + id)) * (1.0 - jammed);
  float seam = 1.0 - smoothstep(0.0, 0.035, abs(edge - JAM) - 0.004 * rv_n(q * 2.0));
  onPlate *= 1.0 - seam;
  fvGlowK = mix(molten * 1.35, plate + crack * 0.9, onPlate) + rim * 0.9 + seam * 1.1;
  fvHeat = clamp(mix(0.36 + 0.36 * (1.0 - skin), 0.04 + 0.45 * crack, onPlate) + rim * 0.3 + seam * 0.3, 0.0, 1.0);
  // a raft's tilt and its broken edge, and the folds in the skin, as a bent normal
  vec2 tilt = onPlate * ((vec2(rv_h(id + 5.3), rv_h(id + 8.9)) - 0.5) * 0.22 + r1 * smoothstep(margin + 0.2, margin, gap) * 0.6) + (vec2(rv_n(q * 5.0), rv_n(q * 5.0 + 3.0)) - 0.5) * mix(0.15, 0.35, onPlate) + vec2(0.0, (folds - 0.5) * 0.3) * (1.0 - onPlate);
  vec2 along = vec2(fvRa.y, -fvRa.x);
  vec3 nw = normalize(vec3(-(along * tilt.x + fvRa * tilt.y).x, 1.0, -(along * tilt.x + fvRa * tilt.y).y));
  normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
` : `  // gentle swell drawn out along the flow, and fine ripples on it
  float e = 0.05;
  float h0 = rv_f(q * vec2(0.35, 0.9)) * 0.06 + rv_n(q * vec2(2.2, 3.1) + uTime * 0.4) * 0.012;
  float hs = rv_f((q + vec2(e, 0.0)) * vec2(0.35, 0.9)) * 0.06 + rv_n((q + vec2(e, 0.0)) * vec2(2.2, 3.1) + uTime * 0.4) * 0.012;
  float hu = rv_f((q + vec2(0.0, e)) * vec2(0.35, 0.9)) * 0.06 + rv_n((q + vec2(0.0, e)) * vec2(2.2, 3.1) + uTime * 0.4) * 0.012;
  vec2 g = vec2(hs - h0, hu - h0) / e;
  vec2 along = vec2(fvRa.y, -fvRa.x);
  vec3 nw = normalize(vec3(-(along * g.x + fvRa * g.y).x, 1.0, -(along * g.x + fvRa * g.y).y));
  normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
  // what glows: streaks along the flow, dark drifts of scum (more toward the
  // walls), a seam along each wall, churn behind the piers. The scum is
  // drawn out along the flow and bent about by a slower field, the way the
  // current's shear strings floating film into lines: drawn as round blobs
  // with a sharp edge, it read as camouflage paint.
  float edge = abs(fvRu) / ${f(HW)};
  float streak = rv_f(vec2(q.x * 0.04, q.y * 0.75));
  vec2 wq = vec2(rv_f(q * vec2(0.05, 0.35) + 7.0), rv_f(q * vec2(0.05, 0.35) + 11.0)) - 0.5;
  float drift = rv_f(q * vec2(0.07, 0.8) + wq * vec2(5.0, 1.4) + 3.0);
  float scum = smoothstep(0.58, 0.74, drift + 0.16 * smoothstep(0.45, 1.0, edge));
  float flecks = smoothstep(0.62, 0.7, rv_n(q * vec2(1.4, 2.3)));
  float film = rv_n(q * vec2(0.7, 5.0) + wq * 3.0);
  fvGlowK = (0.62 + 0.75 * streak) * mix(1.0, 0.3 + 0.3 * flecks, scum) * (0.86 + 0.28 * film);
  fvGlowK *= mix(1.0, 0.78, smoothstep(0.7, 1.0, edge)) + 0.5 * smoothstep(${f(HW - 0.25)}, ${f(HW - 0.02)}, abs(fvRu));
`}${churn.map(([cs, cu]) => `  { vec2 o = vec2(fvRs - ${f(cs)}, fvRu - ${f(cu)}); float wake = step(0.0, o.x) * exp(-o.x / 6.0) * exp(-o.y * o.y / (0.5 + o.x * 0.25)); fvGlowK += wake * (${LAVA ? "3.0" : "0.9"} + 0.8 * rv_n(q * vec2(1.6, 2.5) + uTime * 0.7));${LAVA ? " fvHeat = max(fvHeat, wake * 0.85);" : ""} }`).join("\n")}
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
${
  LAVA
    ? `  // lava: no surface between the glow and the eye; its colour by how hot
  // (as luminance one: the brightness is in fvGlowK), a black body's from
  // about 1000 K (a crack's dull red) to 1500 K (open rock, orange), in
  // linear light. Those are deep colours (orange is sRGB 255,110,0, which
  // is 1, 0.15, 0 linear): a tint picked by eye in sRGB terms, such as
  // 1, 0.66, 0.3 for yellow heat, is a pale peach on the picture, and the
  // whole lava read as lit beige stone. The yellow and white in footage of
  // lava are the camera's red running out first where it is brightest.
  vec3 tint = mix(vec3(1.0, 0.04, 0.0), vec3(1.0, 0.2, 0.008), fvHeat);
  totalEmissiveRadiance = tint / dot(tint, vec3(0.2126, 0.7152, 0.0722)) * (${f(RIVER.radiance)} * fvGlowK);`
    : `  float c = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - c, 5.0);
  totalEmissiveRadiance = ${v3(GLOW)} * (${f(RIVER.radiance)} * fvGlowK * (1.0 - F));`
}
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        LAVA ? "#include <lights_fragment_end>" : `{
  // the channel's walls, seen in the water: the light the water puts on them
  vec3 V = normalize(cameraPosition - vRw);
  vec3 nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 R = reflect(-V, nw);
  float ru = dot(R.xz, fvRa);
  if (R.y > 0.0 && abs(ru) > 1e-3) {
    float sg = sign(ru), t = (sg * ${f(HW)} - fvRu) / ru;
    vec3 W = vRw + R * t;
    if (t > 0.0 && W.y < ${f(LIP)}) {
      vec3 wn = -sg * vec3(fvRa.x, 0.0, fvRa.y), ld; float flu;
      vec3 E = fv_riverLight(W + wn * 0.05, ld, flu) * max(dot(wn, ld), 0.0);
      radiance = mix(radiance, E * ${f((RIVER.wall ?? 0.1) / Math.PI)}, smoothstep(${f(LIP)}, ${f(LIP - 0.3)}, W.y));
    }
  }
}
#include <lights_fragment_end>`,
      );
    withHeightShadow(s, uniforms);
    withHeadset(s, uniforms);
  };
  m.customProgramCacheKey = () => "fv-river";
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "river";
  scene.add(mesh);
  return { mesh };
}
