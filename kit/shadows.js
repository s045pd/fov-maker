// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Shadows for every lamp, baked once. The kit's world is 2.5D: the things
// that cast the big shadows are upright boxes standing on flat ground (the
// scene's "blockers"), and the lamps hold still (the one or two that move,
// lights.js move, are left out). So the shadow of every
// blocker from every lamp can be drawn once, at load, into a handful of small
// top-down maps, and each pixel then reads all ten lamps' shadows in three
// lookups instead of marching a ray per lamp:
//   - a ground map: how much of each lamp head the ground can see (soft,
//     from fifteen points across the head, so shadows sharpen toward the box)
//   - a ceiling map: below this height, a blocker stands between this column
//     and the lamp (walls, steelwork, rain and the air read it)
// A height map of the blockers stays for sky visibility, spray and splashes.
// Small things and anything that is not a box (a vehicle, a railing) are left
// to three.js's own shadow maps on the few lamps nearest the visitor.
import * as THREE from "three";
import { WORLD, DAY } from "./config.js";
import { headPoints } from "./engine.js";
import { COOKIE_GLSL, MAX_VOL_LIGHTS, MAX_LIGHTS } from "./lights.js";
import { RIVER_GLSL, RIVER_SHADE_GLSL, riverDirect } from "./river.js";

/** The height map: which ground is roofed over, and how high. */
export const HM = WORLD.heights;
/** The ground the baked shadow maps cover: everything a lamp can light. */
export const SM = { ...WORLD.shadows, lights: MAX_VOL_LIGHTS, groundLights: MAX_LIGHTS };
/** A wall reads its ceiling this far out along its normal, clear of its own blocker. */
const WALL_REACH = 0.45;
const GLSL_SM0 = `vec2(${SM.x0.toFixed(2)}, ${SM.z0.toFixed(2)})`;
const GLSL_SMSIZE = `vec2(${SM.w.toFixed(2)}, ${SM.d.toFixed(2)})`;

/** Rasterise the blockers' footprints and heights into a texture: red the
 *  height of the top, green the underside of a roof over open ground (0
 *  where the blocker is solid to the ground). blockers: upright boxes
 *  { x0, x1, z0, z1, h } standing on the ground, and roofs, which also give
 *  y0, the height of their underside: a canopy, a shelter, a deck on legs.
 *  On uneven ground (`ground`, the scene's heightAt) the heights are over
 *  sea level, blue holds the ground itself and red is never below it: the
 *  rain stops on it, the splashes land on it and the lamps' shadows are
 *  marched over it (bakeShadowMaps). It must stay between 0 and maxH. */
export function buildHeightmap(blockers, ground = null) {
  const nx = Math.round(HM.w / HM.cell), nz = Math.round(HM.d / HM.cell), ch = ground ? 4 : 2;
  const data = new Uint8Array(nx * nz * ch), solid = new Uint8Array(nx * nz);
  const level = (h) => Math.min(255, Math.max(0, Math.round((h / HM.maxH) * 255)));
  for (const b of blockers) {
    if (!(b.h > 0)) continue;
    const v = level(b.h), under = b.y0 > 0 ? Math.max(1, level(b.y0)) : 0;
    const ix0 = Math.max(0, Math.floor((b.x0 - HM.x0) / HM.cell));
    const ix1 = Math.min(nx - 1, Math.ceil((b.x1 - HM.x0) / HM.cell) - 1);
    const iz0 = Math.max(0, Math.floor((b.z0 - HM.z0) / HM.cell));
    const iz1 = Math.min(nz - 1, Math.ceil((b.z1 - HM.z0) / HM.cell) - 1);
    for (let z = iz0; z <= iz1; z++)
      for (let x = ix0; x <= ix1; x++) {
        const i = z * nx + x;
        data[i * ch] = Math.max(data[i * ch], v);
        // a solid box anywhere in the cell, or the lowest roof over it
        if (!under) solid[i] = 1;
        else if (!data[i * ch + 1] || under < data[i * ch + 1]) data[i * ch + 1] = under;
      }
  }
  for (let i = 0; i < nx * nz; i++) if (solid[i]) data[i * ch + 1] = 0;
  let range = null;
  if (ground) {
    range = [Infinity, -Infinity];
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const i = z * nx + x, g = ground(HM.x0 + (x + 0.5) * HM.cell, HM.z0 + (z + 0.5) * HM.cell);
        range[0] = Math.min(range[0], g);
        range[1] = Math.max(range[1], g);
        data[i * 4 + 2] = level(g);
        data[i * 4] = Math.max(data[i * 4], data[i * 4 + 2]);
        data[i * 4 + 3] = 255;
      }
  }
  const tex = new THREE.DataTexture(data, nx, nz, ground ? THREE.RGBAFormat : THREE.RGFormat, THREE.UnsignedByteType);
  // (the lowest and highest ground under it, for the checks)
  tex.userData.ground = range;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** What the wind blows over, on the height map's grid and in metres: the
 *  blockers' tops, and the mounds of snow a scene lays down (PLACE.mounds:
 *  { x, z, len, wid, dir, height(u, v) }, u 0..1 along the wind from the
 *  mound's upwind end, v -1..1 across it, as yard.js drift). Read through
 *  FLOW_GLSL by a medium made withSpindrift (air.js). */
export function buildFlowMap(blockers, mounds = []) {
  const nx = Math.round(HM.w / HM.cell), nz = Math.round(HM.d / HM.cell);
  const data = new Uint8Array(nx * nz);
  const put = (ix, iz, h) => {
    const v = Math.min(255, Math.round((h / HM.maxH) * 255));
    if (v > data[iz * nx + ix]) data[iz * nx + ix] = v;
  };
  for (const b of blockers) {
    if (!(b.h > 0)) continue;
    const ix0 = Math.max(0, Math.floor((b.x0 - HM.x0) / HM.cell));
    const ix1 = Math.min(nx - 1, Math.ceil((b.x1 - HM.x0) / HM.cell) - 1);
    const iz0 = Math.max(0, Math.floor((b.z0 - HM.z0) / HM.cell));
    const iz1 = Math.min(nz - 1, Math.ceil((b.z1 - HM.z0) / HM.cell) - 1);
    for (let z = iz0; z <= iz1; z++) for (let x = ix0; x <= ix1; x++) put(x, z, b.h);
  }
  for (const m of mounds) {
    const [dx, dz] = m.dir, reach = Math.hypot(m.len, m.wid) / 2;
    const ix0 = Math.max(0, Math.floor((m.x - reach - HM.x0) / HM.cell)), ix1 = Math.min(nx - 1, Math.ceil((m.x + reach - HM.x0) / HM.cell));
    const iz0 = Math.max(0, Math.floor((m.z - reach - HM.z0) / HM.cell)), iz1 = Math.min(nz - 1, Math.ceil((m.z + reach - HM.z0) / HM.cell));
    for (let z = iz0; z <= iz1; z++)
      for (let x = ix0; x <= ix1; x++) {
        const ox = HM.x0 + (x + 0.5) * HM.cell - m.x, oz = HM.z0 + (z + 0.5) * HM.cell - m.z;
        const u = (ox * dx + oz * dz) / m.len + 0.5, v = (2 * (oz * dx - ox * dz)) / m.wid;
        if (u >= 0 && u <= 1 && Math.abs(v) <= 1) put(x, z, Math.max(0, m.height(u, v)));
      }
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const FLOW_GLSL = /* glsl */ `
uniform sampler2D tFlow;
float fv_flowH(vec2 xz) {
  vec2 uv = (xz - vec2(${HM.x0.toFixed(2)}, ${HM.z0.toFixed(2)})) / vec2(${HM.w.toFixed(2)}, ${HM.d.toFixed(2)});
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tFlow, uv).r * ${HM.maxH.toFixed(2)};
}`;

export const HM_GLSL = /* glsl */ `
uniform sampler2D tHM;
float fv_hmH(vec2 xz) {
  vec2 uv = (xz - vec2(${HM.x0.toFixed(2)}, ${HM.z0.toFixed(2)})) / vec2(${HM.w.toFixed(2)}, ${HM.d.toFixed(2)});
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tHM, uv).r * ${HM.maxH.toFixed(2)};
}
// the ground itself on uneven ground (0 on flat ground)
float fv_hmGround(vec2 xz) {
  vec2 uv = (xz - vec2(${HM.x0.toFixed(2)}, ${HM.z0.toFixed(2)})) / vec2(${HM.w.toFixed(2)}, ${HM.d.toFixed(2)});
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tHM, uv).b * ${HM.maxH.toFixed(2)};
}
// the underside of a roof over open ground here (0: none, or solid to the ground)
float fv_hmUnder(vec2 xz) {
  vec2 uv = (xz - vec2(${HM.x0.toFixed(2)}, ${HM.z0.toFixed(2)})) / vec2(${HM.w.toFixed(2)}, ${HM.d.toFixed(2)});
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tHM, uv).g * ${HM.maxH.toFixed(2)};
}
// how much open sky a point sees past the blockers around it
float fv_hmSky(vec3 p, vec3 n) {
  float occ = 0.0, wsum = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    float w = max(0.0, n.y + dot(dir, n.xz) * 0.9) + 0.02;
    float hz = 0.0;
    hz = max(hz, (fv_hmH(p.xz + dir * 1.6) - p.y) / 1.6);
    hz = max(hz, (fv_hmH(p.xz + dir * 4.5) - p.y) / 4.5);
    hz = max(hz, (fv_hmH(p.xz + dir * 10.0) - p.y) / 10.0);
    occ += w * hz * inversesqrt(1.0 + hz * hz);
    wsum += w;
  }
  // and under a roof, the sky straight overhead is gone
  float under = fv_hmUnder(p.xz);
  return clamp(1.0 - occ / wsum, 0.0, 1.0) * (1.0 - 0.8 * step(0.05, under) * step(p.y, under));
}
`;

// Twelve shadow ceilings in three lookups. Fetch them once for a column with
// fv_ceilings, then ask fv_lit for each lamp.
export const SM_GLSL = /* glsl */ `
uniform sampler2D tCeil0; uniform sampler2D tCeil1; uniform sampler2D tCeil2;
void fv_ceilings(vec2 xz, out vec4 a, out vec4 b, out vec4 c) {
  vec2 uv = (xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
  // past the maps nothing stands in the way
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  a = texture2D(tCeil0, uv) * inside;
  b = texture2D(tCeil1, uv) * inside;
  c = texture2D(tCeil2, uv) * inside;
}
// fraction of lamp i that reaches height y in that column; w is half the
// height of the soft edge (the lamp head is a few metres across)
float fv_lit(int i, vec4 a, vec4 b, vec4 c, float y, float w) {
  float s = (i < 4 ? a[i] : (i < 8 ? b[i - 4] : c[i - 8])) * ${SM.maxH.toFixed(1)};
  if (s < 0.02) return 1.0;
  float l = clamp((y - s) / (2.0 * min(w, s)) + 0.5, 0.0, 1.0);
  return l * l * (3.0 - 2.0 * l);
}
`;

// By day with a sun (config.js DAY.sun): how much of it reaches a point in
// the air, from its ceiling in the twelfth channel (bakeShadowMaps `sun`).
// Only the blockers cut it there, not the ground's own hills.
export const SUN_AIR_GLSL = /* glsl */ `
uniform sampler2D tCeil2;
float fv_sunLit(vec3 p) {
  vec2 uv = (p.xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float s = texture2D(tCeil2, uv).a * ${SM.maxH.toFixed(1)};
  return s < 0.02 ? 1.0 : smoothstep(s - 0.4, s + 0.4, p.y);
}
`;

const GROUND_GLSL = /* glsl */ `
uniform sampler2D tGnd0; uniform sampler2D tGnd1; uniform sampler2D tGnd2;
// 1 where a roof stands over the ground (the rain never reaches it), softened at the drip line
float fv_roofed(vec2 xz) {
  vec2 uv = (xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tGnd2, uv).a;
}
`;

const SPOT_HOOK = "getSpotLightInfo( spotLight, geometryPosition, directLight );";

/**
 * Patch a standard material's shader (call at the end of onBeforeCompile):
 * every lamp gets what its fitting throws and its baked shadow, and the
 * indirect light gets the sky the point can see. `ground: true` is for the
 * flat ground, which reads the soft ground map instead of the ceilings.
 */
export function withHeightShadow(shader, uniforms, { ground = false } = {}) {
  const u = shader.uniforms;
  u.tCookie = uniforms.tCookie;
  u.uCookieTan = uniforms.uCookieTan;
  u.uLKind = uniforms.uLKind;
  u.uFvChan = uniforms.uFvChan;
  if (DAY) {
    if (ground) u.tGroundVis = uniforms.tGroundVis;
    else u.tCanopy = uniforms.tCanopy;
  }
  if (ground) {
    u.tGnd0 = uniforms.tGnd0;
    u.tGnd1 = uniforms.tGnd1;
    u.tGnd2 = uniforms.tGnd2;
  } else {
    u.tHM = uniforms.tHM;
    u.tCeil0 = uniforms.tCeil0;
    u.tCeil1 = uniforms.tCeil1;
    u.tCeil2 = uniforms.tCeil2;
  }
  let chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(SPOT_HOOK)) return shader;
  chunk = chunk.replace(
    "IncidentLight directLight;",
    `IncidentLight directLight;
vec3 fvWp = ((vec4(geometryPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
vec3 fvWn = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
${
  ground
    ? `vec2 fvUv = (fvWp.xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
float fvIn = step(0.0, fvUv.x) * step(fvUv.x, 1.0) * step(0.0, fvUv.y) * step(fvUv.y, 1.0);
// what the maps hold is the share of each lamp head that is hidden
vec4 fvA = 1.0 - texture2D(tGnd0, fvUv) * fvIn;
vec4 fvB = 1.0 - texture2D(tGnd1, fvUv) * fvIn;
vec4 fvC = 1.0 - texture2D(tGnd2, fvUv) * fvIn;
float fvSky = fvC.b;`
    : `vec3 fvWp0 = fvWp + fvWn * ${WALL_REACH.toFixed(2)};
vec4 fvA, fvB, fvC;
fv_ceilings(fvWp0.xz, fvA, fvB, fvC);
float fvSky = ${DAY ? "fv_dayVis(fvWp + fvWn * 0.12, fvWn)" : "fv_hmSky(fvWp + fvWn * 0.3, fvWn)"};`
}${ground && DAY ? "\nfvSky = fv_groundVis(fvWp.xz);" : ""}`,
  );
  chunk = chunk.replace(
    SPOT_HOOK,
    `${SPOT_HOOK}
if (directLight.visible && dot(geometryNormal, directLight.direction) > 0.0) {
  vec3 fvL = ((vec4(spotLight.position, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  int fvCh = uFvChan[ i ];
  // (a light the scene adds of its own, such as a headlamp, carries no lamp: -1)
  if (fvCh >= 0) directLight.color *= fv_cookie(uLKind[fvCh], fvWp - fvL, -(vec4(spotLight.direction, 0.0) * viewMatrix).xyz, spotLight.coneCos)
    * ${ground ? "(fvCh < 4 ? fvA[fvCh] : (fvCh < 8 ? fvB[fvCh - 4] : fvC[fvCh - 8]))" : "fv_lit(fvCh, fvA, fvB, fvC, fvWp0.y, 0.25)"};
}`,
  );
  // A lamp that is behind the surface, outside its cone or cut off by a
  // blocker has no light to give, and most lamps are one of those for most
  // of the place. three.js would still run the whole surface model for each.
  const DIRECT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  if (!chunk.includes(DIRECT)) throw new Error("three.js changed its light loop: update the hook in shadows.js");
  chunk = chunk.split(DIRECT).join(`if ( directLight.color.r + directLight.color.g + directLight.color.b > 0.0 && dot( geometryNormal, directLight.direction ) > 0.0 ) ${DIRECT}`);
  // a river that glows (river.js): one more light, from the water it sees
  chunk += riverDirect(DIRECT, !ground);
  // At night the fill is a little light from a lit sky and falls off hard
  // between tall things; under an overcast sky it is nearly all the light
  // there is, and a point gets the share of the sky it sees. (A night whose
  // whole sky glows, as a dust storm's or low cloud's does over a town, asks
  // for the overcast's share: config.js WORLD.skyFill "overcast".)
  chunk += `
#if defined( RE_IndirectDiffuse )
  irradiance *= ${DAY || WORLD.skyFill === "overcast" ? "fvSky" : "fvSky * fvSky * fvSky"};${RIVER_GLSL ? "\n  irradiance += fv_riverMist(fvWp, fvWn);" : ""}
#endif`;
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", `uniform int uFvChan[${SM.lights}]; uniform float uLKind[${SM.lights}];\n${COOKIE_GLSL}\n${ground ? GROUND_GLSL : HM_GLSL + SM_GLSL}\n${RIVER_GLSL}${ground ? "" : RIVER_SHADE_GLSL}\n${DAY ? (ground ? GROUNDVIS_GLSL : shader.fragmentShader.includes("float fv_canH(") ? "" : CANOPY_GLSL) : ""}\nvoid main() {`)
    .replace("#include <lights_fragment_begin>", chunk)
    // (in sunlight a glint passes what a half-float picture holds, and a
    // pixel over it turns to infinity, which every pass after drops as black)
    .replace("#include <opaque_fragment>", DAY?.sun ? "outgoingLight = min(outgoingLight, vec3(60000.0));\n#include <opaque_fragment>" : "#include <opaque_fragment>")
    .replace(
      "#include <lights_fragment_maps>",
      `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
  radiance *= mix(${DAY ? "0.3" : "0.15"}, 1.0, fvSky);
#endif
#if defined( RE_IndirectDiffuse )
  iblIrradiance *= ${DAY ? "0.0" : "fvSky * fvSky * 0.22"};
#endif`,
    );
  return shader;
}

// ---- the bake ----

const SAMPLES = 15; // 15 x 17 = 255: every point adds a whole step of an 8-bit channel
/** Steps from a column to a lamp over uneven ground (engine.js fieldCeiling takes the same). */
export const FIELD_STEPS = 48;
const FAR = 4096; // metres: how far a shadow that never reaches the ground is followed

/**
 * Draw the shadow maps. Every blocker is a box, so its shadow from a point is
 * exact geometry: each roof edge and the lamp span a plane, the shadow's
 * ceiling, which meets the ground where the lamp throws that edge (a lamp
 * hung lower than the roof throws it nowhere: the ceiling rises away from
 * the box instead, and everything behind it is dark). Drawing those planes
 * top-down with a MAX blend gives a lamp's ceiling map in one draw; drawing
 * their ground outlines for fifteen points across the lamp head, added up,
 * gives the soft ground map.
 * Returns { ceil: [3 textures], ground: [3 textures] }; lamp i is channel
 * i % 4 of texture floor(i / 4), the ground set's eleventh channel is how
 * much sky the ground sees, and with `sun` (a direction) the last ceiling is
 * the sun's.
 */
export function bakeShadowMaps({ renderer, blockers, list, tHM, terrain = false, sun = null }) {
  if (list.length > SM.groundLights) throw new Error(`the ground map holds ${SM.groundLights} lamps`);
  const nx = Math.round(SM.w / SM.cell), nz = Math.round(SM.d / SM.cell);
  const target = (depth) => {
    const t = new THREE.WebGLRenderTarget(nx, nz, { depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const ceil = [target(false), target(false), target(false)];
  const gnd = [target(true), target(true), target(true)];

  // geometry: four roof-edge quads per blocker (two corners in place, two
  // thrown onto the ground by the vertex shader), then the footprints. A
  // roof (y0 > 0) hides what is under it from a lamp above it: in the
  // ceilings its edges are thrown like a box's and its outline lies at its
  // underside, and on the ground its shadow is the slab itself thrown down
  // whole, so the light that slips in under its edge lands there. A lamp
  // hung under a roof's top does not see it at all (aRoof).
  const pos = [], proj = [], roofOf = [], roofIx = [], edgeIx = [], baseIx = [];
  const quad = (list4, into, roof = 0) => {
    const o = pos.length / 3;
    for (const [x, y, z, p] of list4) {
      pos.push(x, y, z);
      proj.push(p);
      roofOf.push(roof);
    }
    into.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const solid = blockers.filter((b) => b.h > 0);
  const edges = (s, into, roof) => {
    const c = [[s.x0, s.z0], [s.x1, s.z0], [s.x1, s.z1], [s.x0, s.z1]];
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4];
      quad([[a[0], s.h, a[1], 0], [b[0], s.h, b[1], 0], [b[0], s.h, b[1], 1], [a[0], s.h, a[1], 1]], into, roof);
    }
  };
  for (const s of solid) {
    if (!(s.y0 > 0)) continue;
    edges(s, roofIx, s.h);
    quad([[s.x0, s.y0, s.z0, 0], [s.x1, s.y0, s.z0, 0], [s.x1, s.y0, s.z1, 0], [s.x0, s.y0, s.z1, 0]], roofIx, s.h);
  }
  for (const s of solid) if (!(s.y0 > 0)) edges(s, edgeIx, 0);
  for (const s of solid) {
    if (!(s.y0 > 0)) {
      quad([[s.x0, 0, s.z0, 0], [s.x1, 0, s.z0, 0], [s.x1, 0, s.z1, 0], [s.x0, 0, s.z1, 0]], baseIx);
      continue;
    }
    // the slab's six faces, every corner thrown to the ground
    const at = (x, y, z) => [x, y, z, 1], { x0, x1, z0, z1, y0, h } = s;
    for (const y of [y0, h]) quad([at(x0, y, z0), at(x1, y, z0), at(x1, y, z1), at(x0, y, z1)], baseIx, h);
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4];
      quad([at(a[0], y0, a[1]), at(b[0], y0, b[1]), at(b[0], h, b[1]), at(a[0], h, a[1])], baseIx, h);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aProj", new THREE.Float32BufferAttribute(proj, 1));
  geo.setAttribute("aRoof", new THREE.Float32BufferAttribute(roofOf, 1));
  // the ceilings draw the roofs' part and the boxes' edges, the ground the
  // boxes' edges and everything thrown flat
  geo.setIndex([...roofIx, ...edgeIx, ...baseIx]);
  const uniforms = { uL: { value: new THREE.Vector3() }, uMask: { value: new THREE.Vector4() }, uFlat: { value: 0 }, uZ: { value: 0 } };
  const common = {
    uniforms,
    vertexShader: /* glsl */ `
attribute float aProj; attribute float aRoof;
uniform vec3 uL;
varying float vH;
void main() {
  // (a roof whose top is not below the lamp: off the map)
  if (aRoof > 0.0 && uL.y <= aRoof) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vH = 0.0;
    return;
  }
  vec2 xz = position.xz;
  float h = position.y;
  if (aProj > 0.5) {
    // The plane through the lamp and this roof edge, followed away from the
    // lamp: at k times the corner's distance it is uL.y + (h - uL.y) * k
    // high. Under a lamp above the roof it comes down to the ground, where
    // the lamp throws the corner. Under a lamp below the roof it never does
    // (the shadow only grows taller), so it is followed off the map.
    float toGround = uL.y > h ? uL.y / max(uL.y - h, 1e-4) : 1e9;
    float k = min(toGround, ${FAR.toFixed(1)} / max(length(xz - uL.xz), 1e-3));
    xz = uL.xz + (xz - uL.xz) * k;
    h = max(uL.y + (h - uL.y) * k, 0.0);
  }
  vH = h;
  gl_Position = vec4((xz - ${GLSL_SM0}) / ${GLSL_SMSIZE} * 2.0 - 1.0, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec4 uMask; uniform float uFlat; uniform float uZ;
varying float vH;
void main() {
  gl_FragColor = uMask * mix(vH / ${SM.maxH.toFixed(1)}, ${(255 / SAMPLES / 255).toFixed(8)}, uFlat);
  gl_FragDepth = uZ;
}`,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  };
  // ceilings: the highest plane wins
  const ceilMat = new THREE.ShaderMaterial({ ...common, blendEquation: THREE.MaxEquation, depthTest: false, depthWrite: false });
  // ground: each point of the lamp head adds one step wherever any blocker
  // hides it. Every draw sits a little nearer than the last and only passes
  // where it is nearer, so overlapping shadows in one draw count once.
  const gndMat = new THREE.ShaderMaterial({ ...common, blendEquation: THREE.AddEquation, depthTest: true, depthWrite: true, depthFunc: THREE.LessDepth });
  const mesh = new THREE.Mesh(geo, ceilMat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const prevTarget = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  for (const t of [...ceil, ...gnd]) {
    renderer.setRenderTarget(t);
    renderer.clear(true, true, false);
  }
  const mask = (i) => uniforms.uMask.value.set(0, 0, 0, 0).setComponent(i % 4, 1);
  // On uneven ground the ground hides lamps too (a crest, the far side of a
  // hump): each column is walked toward the lamp over the ground's heights
  // (the height map's blue) and the shadow's ceiling is wherever the line
  // to the lamp would just clear the highest point on the way
  // (engine.js fieldCeiling says the same in plain arithmetic).
  const march = terrain
    ? new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)),
        new THREE.ShaderMaterial({
          uniforms: { tHM: { value: tHM }, uL: uniforms.uL, uMask: uniforms.uMask },
          vertexShader: /* glsl */ `varying vec2 vXz; void main() { vXz = ${GLSL_SM0} + (position.xy * 0.5 + 0.5) * ${GLSL_SMSIZE}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
          fragmentShader: /* glsl */ `
${HM_GLSL}
uniform vec3 uL; uniform vec4 uMask;
varying vec2 vXz;
void main() {
  float best = 0.0;
  for (int k = 1; k <= ${FIELD_STEPS}; k++) {
    float s = float(k) / ${(FIELD_STEPS + 1).toFixed(1)};
    best = max(best, (fv_hmGround(mix(vXz, uL.xz, s)) - s * uL.y) / (1.0 - s));
  }
  gl_FragColor = uMask * clamp(best / ${SM.maxH.toFixed(1)}, 0.0, 1.0);
}`,
          blending: THREE.CustomBlending,
          blendEquation: THREE.MaxEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneFactor,
          depthTest: false,
          depthWrite: false,
        }),
      )
    : null;
  const marchScene = new THREE.Scene();
  if (march) {
    march.frustumCulled = false;
    marchScene.add(march);
  }
  list.forEach((light, i) => {
    // (a lamp that moves has no baked shadow: its channels stay clear, which reads as lit)
    if (light.move) return;
    mask(i);
    // the ceiling from the middle of the lamp head
    mesh.material = ceilMat;
    geo.setDrawRange(0, roofIx.length + edgeIx.length);
    uniforms.uFlat.value = 0;
    uniforms.uL.value.copy(light.pos);
    renderer.setRenderTarget(ceil[i >> 2]);
    renderer.render(scene, cam);
    if (march) renderer.render(marchScene, cam);
    // the ground from points across it
    mesh.material = gndMat;
    geo.setDrawRange(roofIx.length, edgeIx.length + baseIx.length);
    uniforms.uFlat.value = 1;
    renderer.setRenderTarget(gnd[i >> 2]);
    headPoints(SAMPLES, light.head).forEach(([dx, dz], k) => {
      uniforms.uL.value.set(light.pos.x + dx, light.pos.y, light.pos.z + dz);
      uniforms.uZ.value = 0.95 - ((i % 4) * SAMPLES + k) * 0.012;
      renderer.render(scene, cam);
    });
  });
  // the sun (sky.js SUN, its direction), for the light in the air: a lamp
  // 2 km off along it (the map is a few degrees across from there; further,
  // its shadows would no longer be thrown out to the ground), in the last
  // channel, which no lamp holds
  if (sun) {
    mask(SM.lights - 1);
    mesh.material = ceilMat;
    geo.setDrawRange(0, roofIx.length + edgeIx.length);
    uniforms.uFlat.value = 0;
    uniforms.uL.value.set(SM.x0 + SM.w / 2 + sun[0] * 2000, sun[1] * 2000, SM.z0 + SM.d / 2 + sun[2] * 2000);
    renderer.setRenderTarget(ceil[(SM.lights - 1) >> 2]);
    renderer.render(scene, cam);
  }
  // sky the ground sees, in the channel after the last lamp
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { tHM: { value: tHM } },
    vertexShader: /* glsl */ `varying vec2 vXz; void main() { vXz = ${GLSL_SM0} + (position.xy * 0.5 + 0.5) * ${GLSL_SMSIZE}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
${HM_GLSL}
varying vec2 vXz;
void main() {
  float hidden = 1.0 - fv_hmSky(vec3(vXz.x, fv_hmGround(vXz) + 0.3, vXz.y), vec3(0.0, 1.0, 0.0));
  // and the ground under a roof stays dry
  gl_FragColor = vec4(0.0, 0.0, hidden, step(0.05, fv_hmUnder(vXz)));
}`,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(tri, skyMat);
  skyMesh.frustumCulled = false;
  const skyScene = new THREE.Scene();
  skyScene.add(skyMesh);
  renderer.setRenderTarget(gnd[SM.groundLights >> 2]);
  renderer.render(skyScene, cam);

  renderer.setRenderTarget(prevTarget);
  renderer.autoClear = prevAuto;
  renderer.setClearColor(prevColor, prevAlpha);
  geo.dispose();
  tri.dispose();
  ceilMat.dispose();
  if (march) {
    march.geometry.dispose();
    march.material.dispose();
  }
  gndMat.dispose();
  skyMat.dispose();
  return { ceil: ceil.map((t) => t.texture), ground: gnd.map((t) => t.texture), targets: { ceil, ground: gnd }, size: [nx, nz] };
}

// ---------------------------------------------------------------- daylight
// Under an overcast sky (config.js DAY) the light comes from everywhere, and
// what shades a surface is how much of that sky it sees past everything
// round it: the belly of a tractor, the gap between two drums, the foot of
// a wall, the inside of a doorway. The blockers are far too coarse for that,
// so in daylight the page draws everything solid it has from straight above
// once, at load, keeping the height of the highest surface over each 12.5 cm
// of ground: the canopy map. fv_dayVis asks it how much sky a point sees;
// the ground's own share is worked out from it once (it never changes).

/** The canopy map covers the height map's ground at half its cell. */
export const CANOPY = { x0: HM.x0, z0: HM.z0, w: HM.w, d: HM.d, cell: HM.cell / 2 };
const GLSL_CAN0 = `vec2(${CANOPY.x0.toFixed(2)}, ${CANOPY.z0.toFixed(2)})`;
const GLSL_CANSIZE = `vec2(${CANOPY.w.toFixed(2)}, ${CANOPY.d.toFixed(2)})`;

export const CANOPY_GLSL = /* glsl */ `
uniform sampler2D tCanopy;
// the height of the highest drawn surface over a spot (-1: nothing there)
float fv_canH(vec2 xz) {
  vec2 uv = (xz - ${GLSL_CAN0}) / ${GLSL_CANSIZE};
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -1.0;
  return texture2D(tCanopy, uv).r - 1.0;
}
// How much open sky a point sees past everything drawn round it, weighted
// toward the side its surface faces: for each of eight ways round, the
// highest thing within a step of 0.35, 1, 2.6 and 7 m sets how far up the
// sky starts on that side. Under something (a belly, a deck, an eave) every
// near step stands above the point and the share falls toward nothing.
float fv_dayVis(vec3 p, vec3 n) {
  float occ = 0.0, wsum = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    float w = max(0.0, max(n.y, 0.0) + dot(dir, n.xz) * 0.9) + 0.05;
    float hz = max(fv_canH(p.xz + dir * 0.35) - p.y, 0.0) / 0.35;
    hz = max(hz, (fv_canH(p.xz + dir * 1.0) - p.y) / 1.0);
    hz = max(hz, (fv_canH(p.xz + dir * 2.6) - p.y) / 2.6);
    hz = max(hz, (fv_canH(p.xz + dir * 7.0) - p.y) / 7.0);
    occ += w * hz * inversesqrt(1.0 + hz * hz);
    wsum += w;
  }
  float vis = clamp(1.0 - occ / wsum, 0.0, 1.0);
  // straight overhead: a point with something over it sees no zenith (read
  // a little further out from a wall than the point itself, or the wall's
  // own top, a map cell away, would count as a roof over its face)
  float roof = smoothstep(0.04, 0.5, fv_canH(p.xz + n.xz * 0.16) - p.y);
  return vis * mix(1.0, 0.62, roof);
}
`;

const GROUNDVIS_GLSL = /* glsl */ `
uniform sampler2D tGroundVis;
float fv_groundVis(vec2 xz) {
  vec2 uv = (xz - ${GLSL_CAN0}) / ${GLSL_CANSIZE};
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return texture2D(tGroundVis, uv).r;
}
`;
export { GROUNDVIS_GLSL };

/**
 * Draw the canopy map from `scene`: every mesh that casts a shadow (the
 * place's models; not the ground, the sky, lit glass or snow lying on the
 * ground, which marks itself with material.userData.snow; nor a mesh marked
 * userData.noCanopy: poles, stakes, ropes and wires, which hide almost no sky
 * and on a 12.5 cm grid would only roof their own sides) is drawn top-down,
 * keeping the highest surface. Then the ground's share of sky from it.
 * Returns { canopy, groundVis } (textures), and the targets.
 */
export function bakeCanopy(renderer, scene) {
  const nx = Math.round(CANOPY.w / CANOPY.cell), nz = Math.round(CANOPY.d / CANOPY.cell);
  const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const can = new THREE.WebGLRenderTarget(nx, nz, { ...opts, depthBuffer: true });
  const vis = new THREE.WebGLRenderTarget(nx, nz, { ...opts, type: THREE.UnsignedByteType, depthBuffer: false });
  const top = new THREE.ShaderMaterial({
    // straight down, whatever camera draws it: x across the map, z up it,
    // and the highest surface nearest (the depth test keeps it)
    vertexShader: /* glsl */ `
varying float vY;
void main() {
  vec4 lp = vec4(position, 1.0);
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp;
#endif
  vec4 wp = modelMatrix * lp;
  vY = wp.y;
  vec2 q = (wp.xz - ${GLSL_CAN0}) / ${GLSL_CANSIZE} * 2.0 - 1.0;
  gl_Position = vec4(q, 1.0 - 2.0 * clamp((wp.y + 2.0) / 64.0, 0.0, 1.0), 1.0);
}`,
    fragmentShader: /* glsl */ `varying float vY; void main() { gl_FragColor = vec4(vY + 1.0, 0.0, 0.0, 1.0); }`,
    side: THREE.DoubleSide,
  });
  const hidden = [];
  scene.traverse((o) => {
    if (!o.visible) return;
    const m = [].concat(o.material ?? []);
    const keep = (o.isMesh || o.isInstancedMesh) && o.castShadow && !o.userData.noCanopy && !m.some((x) => x.userData?.lit || x.userData?.snow);
    if (!keep && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) {
      o.visible = false;
      hidden.push(o);
    }
  });
  const before = renderer.getRenderTarget(), auto = renderer.autoClear, col = new THREE.Color(), alpha = renderer.getClearAlpha();
  renderer.getClearColor(col);
  const override = scene.overrideMaterial, bg = scene.background;
  scene.overrideMaterial = top;
  scene.background = null;
  renderer.setRenderTarget(can);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = true;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // three.js still culls against the camera: nothing may be culled here
  const culled = [];
  scene.traverse((o) => o.frustumCulled && (culled.push(o), (o.frustumCulled = false)));
  renderer.render(scene, cam);
  for (const o of culled) o.frustumCulled = true;
  scene.overrideMaterial = override;
  scene.background = bg;
  for (const o of hidden) o.visible = true;
  // the ground's share of sky, from the map, once
  const visMat = new THREE.ShaderMaterial({
    uniforms: { tCanopy: { value: can.texture } },
    vertexShader: /* glsl */ `varying vec2 vXz; void main() { vXz = ${GLSL_CAN0} + (position.xy * 0.5 + 0.5) * ${GLSL_CANSIZE}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
${CANOPY_GLSL}
varying vec2 vXz;
void main() { gl_FragColor = vec4(fv_dayVis(vec3(vXz.x, 0.03, vXz.y), vec3(0.0, 1.0, 0.0)), 0.0, 0.0, 1.0); }`,
    depthTest: false,
    depthWrite: false,
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(tri, visMat);
  quad.frustumCulled = false;
  const s = new THREE.Scene();
  s.add(quad);
  renderer.setRenderTarget(vis);
  renderer.render(s, cam);
  renderer.setRenderTarget(before);
  renderer.autoClear = auto;
  renderer.setClearColor(col, alpha);
  top.dispose();
  visMat.dispose();
  tri.dispose();
  return { canopy: can.texture, groundVis: vis.texture, targets: [can, vis], size: [nx, nz] };
}
