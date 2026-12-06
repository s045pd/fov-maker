// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The light in the air. The lamps hold still and so do the blockers (a lamp
// that moves is left out: post.js marches its beam on its own), so
// how much light reaches each cubic metre of air is fixed for the whole
// visit. It is worked out once, when the scene loads, into a 3D texture, and
// the fog pass reads it back with one lookup for every sample along a sight
// line instead of asking ten lamps about their cones, patterns and shadows
// each time. On a laptop GPU that loop was most of the frame.
//
// Rain, mist and dust scatter light forward: air between you and a lamp is
// far brighter than air lit from the side. So a second texture keeps, for every cell,
// which way the light arrives on average (weighted by brightness). Where one
// lamp dominates, which is nearly everywhere, that is exactly its direction.
// Where two meet, the average is shorter than one, and the fog pass makes
// the forward lobe that much wider: a single lobe with the same mean
// direction as the true mixture.
//
// What the lookups cost is memory, not arithmetic: a fog pass reads these
// textures some twenty million times a frame, at points that jump metres
// from one pixel to the next, and a laptop GPU spends the time fetching
// cache lines. So the light is stored four bytes to the cell (packed floats)
// instead of eight, the directions at half the resolution (they change
// slowly), and the light has a mip chain: a far sample, which stands for
// metres of the sight line, reads a coarser level.
import * as THREE from "three";
import { WORLD } from "./config.js";
import { LIGHT_GLSL } from "./lights.js";
import { SM_GLSL, FLOW_GLSL, HM_GLSL } from "./shadows.js";
import { RIVER, RIVER_GLSL, RIVER_SHADE_GLSL, RIVER_GLOW } from "./river.js";

/** The box of air that is baked, in metres: past everything a lamp lights,
 *  and from y0 (0 on flat ground; the lowest ground on a slope) up to just
 *  above the highest lamp. */
export const AIR = { y0: 0, ...WORLD.air };

const f = (v) => v.toFixed(2);

/** The lookup, for any shader that wants the lamps' light at a point in the
 *  air: returns what is scattered toward the eye along `rd`, for a medium
 *  whose forward scattering is `g`. `lod` picks the mip level of the light
 *  (0 = one cell; see airLod). Needs fv_hg (lights.js). */
export const AIR_GLSL = /* glsl */ `
uniform highp sampler3D tAirE; uniform highp sampler3D tAirD;
vec3 fv_airLight(vec3 p, vec3 rd, float g, float lod) {
  // texture axes are (x, z, y): the layers are heights
  vec3 q = vec3((p.x - ${f(AIR.x0)}) / ${f(AIR.w)}, (p.z - ${f(AIR.z0)}) / ${f(AIR.d)}, (p.y - ${f(AIR.y0)}) / ${f(AIR.h)});
  vec3 edge = min(q, 1.0 - q);
  // fades out toward the sides and the top, so the box has no visible wall
  float inside = smoothstep(0.0, 0.04, min(edge.x, edge.y)) * smoothstep(0.0, 0.06, 1.0 - q.z);
  if (inside <= 0.0) return vec3(0.0);
  vec3 e = textureLod(tAirE, q, lod).rgb;
  vec3 d = textureLod(tAirD, q, 0.0).xyz * 2.0 - 1.0;
  float m = min(length(d), 1.0);
  return e * inside * fv_hg(dot(rd, d / max(m, 1e-3)), g * m);
}`;

/**
 * Bake the two textures. `lightU` is lights.js lightUniforms(), `uniforms`
 * the shared set that holds the lamps' baked shadow ceilings (shadows.js),
 * which must be drawn first. Cells are WORLD.air.cell across (1 to 1.5 m;
 * twice that on the low tier), finer than the fog pass's own steps a few
 * metres from the camera.
 * Returns { tE, tD, size: [nx, ny, nz], cell, mips }.
 */
export function bakeAirLight({ renderer, lightU, uniforms, quality }) {
  const cell = (AIR.cell ?? 1.5) * (quality === "low" ? 2 : 1);
  const nx = Math.round(AIR.w / cell), nz = Math.round(AIR.d / cell), ny = Math.round(AIR.h / cell);
  const gl = renderer.getContext();
  // packed floats (11, 11 and 10 bits) need the full float-target extension;
  // where a GPU only draws to half floats, use those
  const packed = renderer.extensions.has("EXT_color_buffer_float");
  const target = (w, h, d, type, format, mips) => {
    const t = new THREE.WebGL3DRenderTarget(w, h, d, { type, format, depthBuffer: false });
    t.texture.type = type;
    t.texture.format = format;
    t.texture.magFilter = THREE.LinearFilter;
    t.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.ClampToEdgeWrapping;
    // the mip chain is made once, by hand, after the last layer is drawn
    t.texture.generateMipmaps = false;
    return t;
  };
  const rtE = packed
    ? target(nx, nz, ny, THREE.UnsignedInt101111Type, THREE.RGBFormat, true)
    : target(nx, nz, ny, THREE.HalfFloatType, THREE.RGBAFormat, true);
  const dx = Math.max(1, nx >> 1), dz = Math.max(1, nz >> 1), dy = Math.max(1, ny >> 1);
  const rtD = target(dx, dz, dy, THREE.UnsignedByteType, THREE.RGBAFormat, false);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...lightU,
      tCeil0: uniforms.tCeil0,
      tCeil1: uniforms.tCeil1,
      tCeil2: uniforms.tCeil2,
      tHM: uniforms.tHM,
      uY: { value: 0 },
      uCell: { value: new THREE.Vector3() },
      uWhich: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
${LIGHT_GLSL}
${SM_GLSL}
${RIVER ? HM_GLSL + RIVER_GLSL + RIVER_SHADE_GLSL : ""}
uniform float uY; uniform vec3 uCell; uniform float uWhich;
varying vec2 vUv;
void main() {
  vec3 c = vec3(${f(AIR.x0)} + vUv.x * ${f(AIR.w)}, uY, ${f(AIR.z0)} + vUv.y * ${f(AIR.d)});
  vec3 sum = vec3(0.0), dir = vec3(0.0);
  float lum = 0.0;
  // two points across the cell, so a beam's edge lands as a half tone
  for (int k = 0; k < 2; k++) {
    vec3 p = c + (k == 0 ? vec3(-0.25, -0.25, 0.25) : vec3(0.25, 0.25, -0.25)) * uCell;
    vec4 cA, cB, cC;
    fv_ceilings(p.xz, cA, cB, cC);
    for (int i = 0; i < FV_MAXL; i++) {
      if (i >= uLCount) break;
      vec3 toL;
      vec3 e = fv_lightAt(i, p, toL);
      if (dot(e, e) <= 0.0) continue;
      // the blockers cut the beams: shafts and dark canyons
      e *= fv_lit(i, cA, cB, cC, p.y, 0.6);
      float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
      sum += e; dir += toL * l; lum += l;
    }
${
  RIVER
    ? `    // the river's light (river.js): from a strip, not a point, so its
    // direction counts for less, and the forward lobe through it is wider
    {
      vec3 rDir; float flu;
      fv_riverLight(p, rDir, flu);
      if (flu > 0.0) {
        vec3 e = vec3(${RIVER_GLOW.map((v) => v.toFixed(4)).join(", ")}) * flu * fv_riverShade(p, rDir);
        float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
        sum += e; dir += rDir * l * 0.6; lum += l;
      }
    }`
    : ""
}
  }
  gl_FragColor = uWhich < 0.5 ? vec4(min(sum * 0.5, vec3(60000.0)), 1.0) : vec4(dir / max(lum, 1e-12) * 0.5 + 0.5, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(tri, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const before = renderer.getRenderTarget();
  for (const [which, rt, layers] of [[0, rtE, ny], [1, rtD, dy]]) {
    mat.uniforms.uWhich.value = which;
    mat.uniforms.uCell.value.set(AIR.w / rt.width, AIR.h / layers, AIR.d / rt.height);
    for (let k = 0; k < layers; k++) {
      mat.uniforms.uY.value = AIR.y0 + ((k + 0.5) / layers) * AIR.h;
      renderer.setRenderTarget(rt, k);
      renderer.render(scene, cam);
    }
  }
  renderer.setRenderTarget(before);
  // the light's mip chain. If a driver refuses (it would leave the texture
  // unreadable and the fog black), fall back to the one level.
  let mips = true;
  const glTex = renderer.properties.get(rtE.texture).__webglTexture;
  while (gl.getError() !== gl.NO_ERROR); // clear anything older
  renderer.state.bindTexture(gl.TEXTURE_3D, glTex);
  gl.generateMipmap(gl.TEXTURE_3D);
  if (gl.getError() !== gl.NO_ERROR) {
    mips = false;
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    rtE.texture.minFilter = THREE.LinearFilter;
  }
  renderer.state.unbindTexture();
  tri.dispose();
  mat.dispose();
  return { tE: rtE.texture, tD: rtD.texture, targets: [rtE, rtD], size: [nx, ny, nz], cell, mips, packed };
}

/** Which mip level a fog sample that stands for `dt` metres of a sight line
 *  should read, as the constant to subtract from log2(dt): half the step is
 *  the cell it reads, so shafts a few metres across stay sharp. */
export function airLodBias(cell) {
  return Math.log2(cell) + 1;
}

// ---- what fills the air ----
// The fog pass (post.js) marches each sight line and asks, at every step, how
// much the air scatters there: float fv_density(vec3 p, float t), per metre,
// where t is the distance from the camera. A medium is that function plus how
// forward its scattering is (g: 0 scatters evenly, toward 1 only glows
// looking at a lamp) and how hard the air right at a lamp head glows (halo).
// It may use: uDensity (config.js WEATHER.air), uTime, uWindV (metres a
// second), uRain (0..1), uRainV and uRainDir (the rain's fall, with the
// wind), fv_vnoise(vec3) (value noise, 0..1) and fv_hmH(vec2) (the height of
// whatever stands at a spot on the ground).
// An even grey fog is the thing to avoid: air shows on camera as shafts and
// drifting banks inside a lamp's cone and as nothing at all outside it.
export const MEDIA = {
  /** Heavy rain in wind: sheets, slanted curtains, mist along the ground and
   *  spray torn off roofs. */
  rain: {
    g: 0.55,
    halo: 0.0015,
    glsl: /* glsl */ `
float fv_density(vec3 p, float t) {
  // rain sheets: density blown through the lights by the wind
  vec3 q = p * vec3(0.06, 0.1, 0.06) - uWindV * uTime * 0.06;
  float sheets = fv_vnoise(q) * 0.65 + fv_vnoise(q * 2.7 + 3.0) * 0.35;
  float dens = uDensity * (0.35 + 1.4 * smoothstep(0.35, 0.8, sheets)) * (1.0 - smoothstep(40.0, 70.0, p.y));
  // curtains: the rain itself, streaked along its slanted fall and moving
  // with it, so a lit beam shows streams of rain instead of an even glow
  vec3 qq = p - uRainV * uTime;
  float al = dot(qq, uRainDir);
  float cur = fv_vnoise((qq - uRainDir * al) * 0.3 + uRainDir * al * 0.05);
  dens *= 0.15 + 1.9 * smoothstep(0.35, 0.75, cur);
  // spray and splash mist blown along the ground (near the camera only: far
  // away the steps are metres long and a layer this thin is hit or missed
  // row by row, which draws stripes on the far ground line). Both layers
  // below are a metre or so thick, so most samples are nowhere near them:
  // only those that are pay for the noise.
  float mist = exp(-max(p.y, 0.0) / 0.7) * smoothstep(40.0, 18.0, t);
  if (mist > 0.003) dens += uDensity * 0.7 * mist * smoothstep(0.3, 0.75, fv_vnoise(p * vec3(0.35, 0.9, 0.35) - uWindV * uTime * 0.12));
  // spray torn off the roofs by the gusts
  if (p.y < ${(WORLD.heights.maxH + 5.5).toFixed(1)}) {
    float hh = fv_hmH(p.xz);
    float spray = step(0.5, hh) * step(hh - 0.3, p.y) * exp(-max(p.y - hh, 0.0) / 0.9);
    if (spray > 0.003) dens += uDensity * 1.6 * spray * smoothstep(0.4, 0.8, fv_vnoise(p * vec3(0.45, 1.1, 0.45) - uWindV * uTime * 0.16));
  }
  return dens;
}`,
  },
  /** Blowing snow in a strong wind, by day or night: the air is snow,
   *  densest in the lowest metre and thinning with height, arriving in gust
   *  banks tens of metres long that race past at the wind's speed (the
   *  station shows and vanishes between them), streamers drawn out along
   *  the wind, and ground drift running in ribbons over the snow. Use a
   *  WEATHER.air around 0.075 for a whiteout (about 40 m visibility between
   *  gusts, under 15 m in one), 0.02 for drifting snow on a clear day. */
  blizzard: {
    g: 0.6,
    halo: 0.0028,
    glsl: /* glsl */ `
float fv_density(vec3 p, float t) {
  float y = max(p.y, 0.0);
  // the wind's frame: a along it, c across it (uWindV is three quarters of the wind)
  vec2 wd = normalize(uWindV.xz + vec2(1e-4, 0.0));
  float ws = length(uWindV) / 0.75;
  float a = dot(p.xz, wd) - ws * uTime, c = dot(p.xz, vec2(-wd.y, wd.x));
  // thinning with height, 1 at chest height
  float prof = (0.5 + 0.85 * exp(-y / 1.7) + 0.35 * exp(-y / 0.22)) / 0.94;
  // gust banks, racing downwind a little faster than the mean
  vec3 q = vec3(a - ws * uTime * 0.25, y * 1.8, c) * vec3(0.024, 0.035, 0.03);
  float banks = fv_vnoise(q) * 0.62 + fv_vnoise(q * 2.4 + 7.0) * 0.38;
  float dens = uDensity * prof * (0.55 + 1.2 * smoothstep(0.32, 0.78, banks));
  // streamers drawn out along the wind, near the camera only (far away a
  // step of the march is metres long and would only add noise)
  if (t < 45.0) {
    float st = fv_vnoise(vec3(a * 0.07, y * 0.45, c * 0.42));
    dens *= 0.7 + 0.75 * smoothstep(0.38, 0.8, st) * (1.0 - smoothstep(30.0, 45.0, t));
  }
  // and within a few metres, sheets of snow a few metres long and a hand to
  // half a metre thick racing past: what makes 21 m/s visible in a still
  // (within a metre or two the snow is seen as grains, drawn by rain.js
  // buildSnow, not as a veil: the extra here fades in from 1 m to 4 m)
  float near = smoothstep(1.0, 4.0, t);
  if (t < 14.0) {
    float sh = fv_vnoise(vec3(a * 0.33, y * 1.7, c * 1.5)) * 0.65 + fv_vnoise(vec3(a * 0.8, y * 4.0, c * 3.1) + 3.0) * 0.35;
    dens *= mix(1.0, 0.4 + 1.7 * smoothstep(0.42, 0.82, sh), (1.0 - smoothstep(8.0, 14.0, t)) * near);
  }
  // the ground blizzard: most of the snow the wind carries travels within
  // half a metre of the surface, tens of times denser at the shin than at the
  // chest, in ribbons streaming along the wind. It veils the feet of
  // everything and takes the ground away first
  float low = exp(-y / 0.26);
  if (low > 0.01 && t < 45.0) {
    float rib = smoothstep(0.3, 0.8, fv_vnoise(vec3(a * 0.2, y * 2.2, c * 1.25)));
    dens += uDensity * (1.5 + 8.0 * rib) * low * (1.0 - smoothstep(30.0, 45.0, t)) * near;
  }
  // the snow within a few metres of the lens is the deck of flakes rain.js
  // draws one by one: counted again here as a veil it greyed the door at
  // 1.5 m more than the building at 8 m. Only the dust too fine to draw
  // stays a veil that close
  return dens * mix(0.25, 1.0, smoothstep(0.5, 4.5, t));
}`,
  },
  /** Dust or sand blown through dry air (a dust storm on a plain, in a
   *  desert town, on Mars): gust fronts tens of metres apart racing downwind
   *  with thin air between them, so the far end of a street comes and goes;
   *  streamers drawn out along the wind; sheets a few metres long going past
   *  the camera; and the sand itself hopping in ribbons within a hand or two
   *  of the ground. It thins above the roofs: left thick up there, every
   *  bright lamp veils the whole sky. At night all of it is seen only in the
   *  lamps' cones and against their pools. Use a WEATHER.air around 0.0009
   *  with a wind of 14 m/s, and WEATHER.ash about 0.3 for the grains that go
   *  past the lens. */
  dust: {
    g: 0.72,
    halo: 0.0009,
    glsl: /* glsl */ `
float fv_density(vec3 p, float t) {
  float y = max(p.y, 0.0);
  // the wind's frame: a along it, c across it (uWindV is three quarters of the wind)
  vec2 wd = normalize(uWindV.xz + vec2(1e-4, 0.0));
  float ws = length(uWindV) / 0.75;
  float a = dot(p.xz, wd) - ws * uTime, c = dot(p.xz, vec2(-wd.y, wd.x));
  // most of what the wind lifts stays below the roofs
  float prof = 0.3 + 0.7 * exp(-y / 7.0);
  // gust fronts, racing downwind a little faster than the mean
  vec3 q = vec3(a - ws * uTime * 0.25, y * 1.6, c) * vec3(0.022, 0.03, 0.028);
  float banks = fv_vnoise(q) * 0.62 + fv_vnoise(q * 2.4 + 7.0) * 0.38;
  float dens = uDensity * prof * (0.25 + 2.1 * smoothstep(0.36, 0.8, banks));
  // streamers along the wind, near the camera only (see the blizzard)
  if (t < 45.0) {
    float st = fv_vnoise(vec3(a * 0.07, y * 0.45, c * 0.42));
    dens *= 0.55 + 1.05 * smoothstep(0.38, 0.8, st) * (1.0 - smoothstep(30.0, 45.0, t));
  }
  // within a few metres, sheets going past
  float near = smoothstep(1.0, 4.0, t);
  if (t < 14.0) {
    float sh = fv_vnoise(vec3(a * 0.33, y * 1.7, c * 1.5)) * 0.65 + fv_vnoise(vec3(a * 0.8, y * 4.0, c * 3.1) + 3.0) * 0.35;
    dens *= mix(1.0, 0.3 + 2.0 * smoothstep(0.42, 0.82, sh), (1.0 - smoothstep(8.0, 14.0, t)) * near);
  }
  // the sand that hops, in ribbons along the wind
  float low = exp(-y / 0.2);
  if (low > 0.01 && t < 45.0) {
    float rib = smoothstep(0.3, 0.8, fv_vnoise(vec3(a * 0.2, y * 2.2, c * 1.25)));
    dens += uDensity * (0.8 + 7.0 * rib) * low * (1.0 - smoothstep(30.0, 45.0, t)) * near;
  }
  return dens * mix(0.3, 1.0, smoothstep(0.5, 4.5, t));
}`,
  },
  /** A damp, still night or dusty indoor air: slow banks that thin with
   *  height. Use a WEATHER.air around 0.0012. */
  haze: {
    g: 0.62,
    halo: 0.0022,
    glsl: /* glsl */ `
float fv_density(vec3 p, float t) {
  vec3 q = p * vec3(0.05, 0.12, 0.05) - uWindV * uTime * 0.02;
  float banks = fv_vnoise(q) * 0.6 + fv_vnoise(q * 2.3 + 5.0) * 0.4;
  return uDensity * (0.5 + 1.0 * smoothstep(0.3, 0.8, banks)) * exp(-max(p.y, 0.0) / 14.0);
}`,
  },
};

/**
 * The same medium with spindrift: in a gale the snow does not settle on the
 * top of anything standing in the wind. The ground blizzard rides up over a
 * drift or a roof as it does over the ground, and is torn off the lee edge
 * in a plume that sinks and spreads a few metres downwind; that, more than
 * the snow falling, is what a whiteout looks like round a vehicle or a
 * drift's crest. It reads what the wind blows over from a flow map
 * (shadows.js buildFlowMap of the blockers and PLACE.mounds), which main.js
 * builds into uniforms.tFlow when the medium has one. Costs four looks at
 * the flow map and, only where there is spindrift, one noise, per step of
 * the march within 30 m.
 */
export function withSpindrift(medium) {
  return {
    ...medium,
    uniforms: { tFlow: { value: null } },
    glsl: `${FLOW_GLSL}
${medium.glsl.replace("float fv_density(", "float fv_densityUnder(")}
float fv_density(vec3 p, float t) {
  float dens = fv_densityUnder(p, t);
  if (t > 30.0 || p.y > 12.0) return dens;
  vec2 wd = normalize(uWindV.xz + vec2(1e-4, 0.0));
  float h0 = fv_flowH(p.xz);
  // riding over the top of a drift or a roof, a hand thick (from above
  // only: under a raised building the air is open)
  float s = h0 > 0.12 && p.y > h0 - 0.1 ? exp(-max(p.y - h0, 0.0) / 0.22) : 0.0;
  // torn off the lee edge: sinking and spreading downwind of it
  for (int k = 1; k <= 3; k++) {
    float d = float(k) * 1.0 - 0.2;
    float h = fv_flowH(p.xz - wd * d);
    float yc = h + 0.05 - 0.25 * d, th = 0.12 + 0.2 * d;
    s = max(s, smoothstep(0.15, 0.5, h - h0) * exp(-d / 2.4) * exp(-abs(p.y - yc) / th));
  }
  if (s < 0.01) return dens;
  // in ribbons along the wind, racing a little faster than the ground drift
  float ws = length(uWindV) / 0.75;
  float a = dot(p.xz, wd) - ws * uTime * 1.1, c = dot(p.xz, vec2(-wd.y, wd.x));
  float rib = smoothstep(0.3, 0.8, fv_vnoise(vec3(a * 0.3, p.y * 2.4, c * 1.4) + 5.0));
  return dens + uDensity * (1.5 + 14.0 * rib) * s * (1.0 - smoothstep(20.0, 30.0, t)) * smoothstep(1.0, 4.0, t);
}`,
  };
}
