// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Shared GLSL: hashes, value noise and fbm. Every texture in the scene is
// computed from these in the shaders, so the demo ships no bitmaps.
import { DAY, WEATHER } from "./config.js";

// The light in the air as the fog pass leaves it (post.js), turned into what
// the air does to a point dist metres along the sight line: rgb, the light
// the air between sends to the eye; a, how much of what lies behind shows
// through. At night the pass marches each sight line to whatever it meets and
// leaves exactly that. In daylight (config.js DAY) the air is most of the
// picture, and a pass drawn at half size cannot say where an edge falls: a
// post against the white would wear a pale rim as wide as the pass's pixels.
// So by day the pass leaves the air's mean light (rgb) and its mean thickness
// per metre (a) along the line, which hardly change across an edge, and each
// pixel works out its own share from its own distance.
//
// The haze stands for flakes too far off to tell apart. The nearest are drawn
// one by one (air.js), so counting them in the haze as well greys everything
// within reach twice: a tractor three metres off came out a pale ghost with
// its paint, rust and rubber all one tone. WEATHER.airNear is the distance
// over which the haze comes in: the air between the lens and a thing d metres
// off counts as d - airNear * (1 - exp(-d / airNear)) metres of haze, next to
// nothing at one metre, d - airNear far away. (lookdev: ?airnear=)
const AIR_NEAR = (() => {
  const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("airnear") : null;
  const n = q !== null && q !== "" ? Number(q) : Number(WEATHER.airNear);
  return Number.isFinite(n) && n > 0 ? n : 0;
})();
export const AIR_AT = DAY
  ? /* glsl */ `
vec4 fv_airAt(vec4 v, float dist) {
  float d = min(dist, 160.0);${AIR_NEAR > 0 ? `
  d -= ${AIR_NEAR.toFixed(3)} * (1.0 - exp(-d / ${AIR_NEAR.toFixed(3)}));` : ""}
  float T = exp(-v.a * d);
  return vec4(v.rgb * (1.0 - T), T);
}`
  : /* glsl */ `
vec4 fv_airAt(vec4 v, float dist) { return v; }`;

export const NOISE = /* glsl */ `
float fv_hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 fv_hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float fv_hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float fv_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fv_hash12(i), fv_hash12(i + vec2(1, 0)), u.x),
             mix(fv_hash12(i + vec2(0, 1)), fv_hash12(i + vec2(1, 1)), u.x), u.y);
}
float fv_noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(fv_hash13(i), fv_hash13(i + vec3(1,0,0)), u.x),
                mix(fv_hash13(i + vec3(0,1,0)), fv_hash13(i + vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(fv_hash13(i + vec3(0,0,1)), fv_hash13(i + vec3(1,0,1)), u.x),
                mix(fv_hash13(i + vec3(0,1,1)), fv_hash13(i + vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fv_fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * fv_noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
float fv_fbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * fv_noise(p); p = p * 2.07 + 11.3; a *= 0.5; }
  return s;
}
`;

// Rain ripples on standing water: rings from drops that land in a jittered
// grid of cells, each with its own phase. Returns a normal offset (xz).
export const RIPPLES = /* glsl */ `
vec2 fv_ripples(vec2 p, float t) {
  vec2 acc = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float sc = layer == 0 ? 1.0 : 1.7;
    vec2 q = p * sc + float(layer) * 7.3;
    vec2 cell = floor(q);
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = fv_hash22(c);
      float phase = fract(t * 1.3 + h.x * 7.0);
      vec2 d = q - (c + h);
      float r = length(d);
      float ring = phase * 1.1;
      float w = exp(-pow((r - ring) * 9.0, 2.0)) * (1.0 - phase) * (1.0 - phase);
      acc += (r > 1e-4 ? d / r : vec2(0.0)) * w * sin((r - ring) * 40.0);
    }
  }
  return acc * 0.5;
}
`;

// The lens, for every shader that has to go between the scene as it is drawn
// (straight lines, a very wide field) and the picture the camera delivers
// (barrel distortion, corners still in the corners). Both are in uv, 0 to 1.
// The same polynomial as lensDistort in engine.js.
export const LENS_GLSL = /* glsl */ `
uniform float uLensK; // strength of the barrel distortion
uniform float uLensA; // the picture's width over its height
float fv_lensN() {
  float cr = 0.25 * (uLensA * uLensA + 1.0);
  return 1.0 + uLensK * cr + 0.25 * uLensK * cr * cr;
}
// picture -> scene
vec2 fv_distort(vec2 p) {
  vec2 a = vec2(uLensA, 1.0);
  vec2 c = (p - 0.5) * a;
  float r2 = dot(c, c);
  return c * ((1.0 + uLensK * r2 + 0.25 * uLensK * r2 * r2) / fv_lensN()) / a + 0.5;
}
// scene -> picture (xy), and how many times larger the picture is there than
// the scene behind it (z). Newton's method from above the root, where the
// curve is convex and a step can never overshoot.
vec3 fv_undistort(vec2 s) {
  vec2 a = vec2(uLensA, 1.0);
  vec2 cd = (s - 0.5) * a;
  float rd = length(cd), N = fv_lensN();
  float t = rd * N;
  float r = min(t, pow(t / (0.25 * uLensK), 0.2));
  for (int i = 0; i < 6; i++) {
    float q = r * r;
    r -= (r * (1.0 + uLensK * q + 0.25 * uLensK * q * q) - t) / (1.0 + 3.0 * uLensK * q + 1.25 * uLensK * q * q);
  }
  float q = r * r;
  return vec3((rd > 1e-6 ? cd * (r / rd) : cd * N) / a + 0.5, N / (1.0 + uLensK * q + 0.25 * uLensK * q * q));
}
`;

// Rain, splashes and roof streams are drawn straight onto the picture, at
// its own sharpness, after the scene has been built up over several frames
// (see post.js). They test themselves against the scene's depth and take the
// fog in front of the scene as the rest of the frame does.
export const DROPS_FRAG = /* glsl */ `
${LENS_GLSL}
uniform sampler2D tSceneDepth; uniform sampler2D tFog;
uniform vec2 uOut; uniform vec2 uJit; uniform vec2 uFogJit;
varying float vZ;
// how much of a drop at this pixel shows: none behind the scene
float fv_dropShows() {
#ifdef TONE_MAPPING
  // in a headset (see below) the eye's own depth hides a drop behind the
  // scene, and a drop is too near for the air in front of it to matter
  return 1.0;
#else
  vec2 s = fv_distort(gl_FragCoord.xy / uOut);
  if (vZ * 0.5 + 0.5 > texture2D(tSceneDepth, s + uJit).x) discard;
  return texture2D(tFog, s + uFogJit).a;
#endif
}
${DAY ? `
// By day (snow): a flake laid over the picture as a speck of coverage a,
// fogged by the air between the eye and it (dist metres). Returns the colour
// to lay over what is behind and a again (drawn with normal blending, which
// also takes a out of what shows behind it in the alpha; post.js), or nothing
// behind the scene.
// (In a headset the eye's own picture has no fog pass: the air comes from
// the eye's air picture, as every surface's does: a flake's material puts
// VR_FRAG ahead of this, which brings fv_airAt for a headset.)
#ifndef TONE_MAPPING
${AIR_AT}
#endif
vec4 fv_flakeOver(vec3 rgb, float a, float dist) {
#ifdef TONE_MAPPING
  vec4 fa = fv_airAt(texture2D(tFvAir, vFvClip.xy / vFvClip.w * 0.5 + 0.5), dist);
#else
  vec2 s = fv_distort(gl_FragCoord.xy / uOut);
  if (vZ * 0.5 + 0.5 > texture2D(tSceneDepth, s + uJit).x) discard;
  vec4 fa = fv_airAt(texture2D(tFog, s + uFogJit), dist);
#endif
  return vec4(rgb * fa.a + fa.rgb, a);
}` : ""}
`;
// Where a drop's vertex goes. On the page it is drawn flat onto the picture
// and tests itself against the scene's depth (fv_dropShows); in a headset
// (uFvEye 1) it keeps its own depth, so the eye's depth test hides it.
export const DROPS_VERT = /* glsl */ `
uniform float uFvEye;
vec4 fv_dropAt(vec2 ndc, float z) { return vec4(ndc, uFvEye > 0.5 ? z : 0.0, 1.0); }
`;

// ---------------------------------------------------------------- in a headset
// In a headset (vr.js) each eye is drawn straight into the headset's own
// picture and nothing comes after it: no camera body, no fog pass. So there
// every material tone maps itself (three.js's own tone mapping, given the
// camera body's curve in vr.js) and lays the light in the air over itself,
// read from a small picture of that air worked out for this eye just before
// it is drawn. Three.js defines TONE_MAPPING only in a program drawn straight
// into a picture someone looks at (the headset's, a canvas), never in one
// drawn into the page's own float targets: everything below is left out of
// every program the page draws its picture with, which stays as it was.
//
// A material that draws a surface ends its vertex shader with VR_VERT_END
// (after gl_Position is set), declares VR_VERT and VR_FRAG, and before its
// tone mapping either lays the air over itself (VR_SURFACE) or, when it adds
// light over what is behind it (glass, a glare), is dimmed by it (VR_LIGHT).
// A material that adds light (additive blending) ends with VR_ADD in place of
// three.js's tone mapping: what it adds takes the curve's gain but not its
// black level, which came off what lies under it already.
// (The position on the eye's picture comes from the vertex, not gl_FragCoord:
// a headset that draws its edges coarser than its middle may hand a fragment
// coordinates of its own.)
// uFvLite (1 at the headset's lightest levels) asks a surface for its
// cheapest shading: paint without its weathering, the wet ground without its
// rain rings and with fewer looks into its mirror.
export const VR_VERT = /* glsl */ `varying vec4 vFvClip;`;
export const VR_VERT_END = /* glsl */ `vFvClip = gl_Position;`;
export const VR_FRAG = /* glsl */ `
#ifdef TONE_MAPPING
uniform sampler2D tFvAir;
uniform float uFvLite;
varying vec4 vFvClip;
// rgb: the light the air between the eye and this point sends to the eye;
// a: how much of what lies behind that air shows through it
vec4 fv_air() { return texture2D(tFvAir, vFvClip.xy / vFvClip.w * 0.5 + 0.5); }
${DAY ? `// by day the air picture holds the air's mean light and thickness, and
// this point's own distance (from where it falls in the eye's frustum, back
// through the eye's projection) says how much of it lies in front
uniform mat4 uFvProjInv;
${AIR_AT}
vec4 fv_airHere() { vec4 v = uFvProjInv * vFvClip; return fv_airAt(fv_air(), length(v.xyz / v.w)); }` : `vec4 fv_airHere() { return fv_air(); }`}
#endif
`;
export const VR_SURFACE = /* glsl */ `
#ifdef TONE_MAPPING
  { vec4 fvA = fv_airHere(); gl_FragColor.rgb = gl_FragColor.rgb * fvA.a + fvA.rgb; }
#endif
`;
export const VR_LIGHT = /* glsl */ `
#ifdef TONE_MAPPING
  gl_FragColor.rgb *= fv_airHere().a;
#endif
`;
// (FvAddTone is defined beside three.js's tone mapping, by vr.js)
export const VR_ADD = /* glsl */ `
#ifdef TONE_MAPPING
  gl_FragColor.rgb = FvAddTone(gl_FragColor.rgb);
#endif
`;
