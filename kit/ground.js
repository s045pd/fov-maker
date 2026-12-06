// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The ground: a flat floor at y = 0. Concrete slabs with sawn joints and
// asphalt patches, the scene's own paint and wear, standing water with rain
// rings, and a planar mirror of the scene so lights smear down the wet
// surface the way they do in footage. What is painted on it comes from the
// scene (surface.markings); how wet it is from config.js (WEATHER).
import * as THREE from "three";
import { NOISE, RIPPLES } from "./glsl.js";
import { WORLD, WEATHER, DAY } from "./config.js";
import { withHeightShadow } from "./shadows.js";
import { withHeadset } from "./materials.js";
import { RIVER, groundWithChannel } from "./river.js";

/** The ground in metres: x across, z away. */
export const GROUND = WORLD.ground;

// The ground used to work its whole surface out in the shader, forty-odd
// rounds of noise for every pixel of every frame, and on a laptop that was
// the dearest thing in the picture. None of it moves, so it is drawn once
// when the scene loads, into two textures the shader then reads.
function drawInto(renderer, target, fragmentShader) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(tri, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(before);
  tri.dispose();
  mat.dispose();
  return target.texture;
}
function bakeTarget(w, h, { wrap, anisotropy }) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: wrap,
    wrapT: wrap,
    anisotropy,
  });
}

// How the fields are stored in eight bits: the two that end in a hard edge
// (standing water, asphalt patches) keep only the range around their
// threshold, stretched, so the edge stays as fine as the texture allows.
const LOW_MID = 0.47, LOW_GAIN = 3.5, ASPH_MID = 0.5525, ASPH_GAIN = 20;

/**
 * Where things are: the low spots that hold water, the film of water over
 * the rest, oil stains and asphalt patches, laid over the whole ground at
 * about 10 cm a texel at most (the map is 4096 texels across, 2048 on the
 * low tier). Each is the same function of
 * position the shader used to evaluate, so the puddles stay where they were.
 * Channels: r = low spots, g = film, b = oil, a = asphalt.
 */
export function bakeGroundFields(renderer, quality) {
  const w = quality === "low" ? 2048 : 4096;
  const h = Math.round((w * GROUND.d) / GROUND.w);
  const target = bakeTarget(w, h, { wrap: THREE.ClampToEdgeWrapping, anisotropy: Math.min(16, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
varying vec2 vUv;
// the first four octaves of fv_fbm. The fifth of the finer field is smaller
// than a texel here; its mean stands in for it and the surface grain, which
// the shader adds, gives the water's edge its fine detail.
float fv_fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * fv_noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s + 0.015625;
}
void main() {
  vec2 p = vec2(${GROUND.x0.toFixed(1)} + vUv.x * ${GROUND.w.toFixed(1)}, ${GROUND.z0.toFixed(1)} + vUv.y * ${GROUND.d.toFixed(1)});
  float low = fv_fbm(p * 0.11 + 5.0) * 0.6 + fv_fbm4(p * 0.43 + 2.0) * 0.4;
  float film = fv_fbm(p * 0.45 + 11.0);
  float oil = fv_fbm(p * 0.25 + 9.0);
  float asph = fv_noise(p * 0.035 + 3.0);
  gl_FragColor = vec4(
    clamp((low - ${LOW_MID}) * ${LOW_GAIN.toFixed(1)} + 0.5, 0.0, 1.0),
    film,
    oil,
    clamp((asph - ${ASPH_MID}) * ${ASPH_GAIN.toFixed(1)} + 0.5, 0.0, 1.0));
}`,
  );
}

/**
 * What the surface is made of: grain, pitting, wear and the small relief
 * that breaks up reflections. Where exactly a speck falls does not matter,
 * so this is one tile that repeats (far too large to see repeating under
 * the slabs, paint and puddles). Channels: r and a = two fractal noises,
 * 64 cells across at their coarsest; g and b = two plain value noises, 256
 * cells across. Mip-mapped, so far ground settles to an even tone instead
 * of sparkling.
 */
export function bakeGrain(renderer) {
  const target = bakeTarget(1024, 1024, { wrap: THREE.RepeatWrapping, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
varying vec2 vUv;
// value noise whose lattice repeats every 'period' cells
float fv_tile(vec2 p, float period, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(mix(fv_hash12(a + seed), fv_hash12(vec2(b.x, a.y) + seed), u.x),
             mix(fv_hash12(vec2(a.x, b.y) + seed), fv_hash12(b + seed), u.x), u.y);
}
float fv_tileFbm(vec2 uv, float seed) {
  float s = 0.0, a = 0.5, n = 64.0;
  for (int k = 0; k < 5; k++) { s += a * fv_tile(uv * n, n, seed + float(k) * 19.7); n *= 2.0; a *= 0.5; }
  return s;
}
void main() {
  gl_FragColor = vec4(fv_tileFbm(vUv, 3.0), fv_tile(vUv * 256.0, 256.0, 57.0), fv_tile(vUv * 256.0, 256.0, 211.0), fv_tileFbm(vUv, 131.0));
}`,
  );
}

/** Mirror render target for the ground plane (y = 0). */
export function createMirror(renderer, scale) {
  const rt = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  const cam = new THREE.PerspectiveCamera();
  const texMatrix = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const vPos = new THREE.Vector3(), target = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), ORIGIN = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  return {
    rt,
    texMatrix,
    setSize(w, h) {
      rt.setSize(Math.max(16, Math.round(w * scale)), Math.max(16, Math.round(h * scale)));
    },
    render(scene, camera, hide) {
      camera.updateMatrixWorld();
      vPos.setFromMatrixPosition(camera.matrixWorld);
      look.set(0, 0, -1).transformDirection(camera.matrixWorld);
      target.copy(vPos).add(look);
      vPos.y = -vPos.y;
      target.y = -target.y;
      cam.position.copy(vPos);
      // (nothing is made here: in a headset this runs every frame)
      up.copy(UP).transformDirection(camera.matrixWorld);
      up.y = -up.y;
      cam.up.copy(up);
      cam.lookAt(target);
      cam.far = camera.far;
      cam.near = camera.near;
      cam.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix);
      texMatrix.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // oblique near plane: clip everything below the water line
      plane.setFromNormalAndCoplanarPoint(UP, ORIGIN);
      plane.applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = cam.projectionMatrix.elements;
      q.x = (Math.sign(clip.x) + e[8]) / e[0];
      q.y = (Math.sign(clip.y) + e[9]) / e[5];
      q.z = -1;
      q.w = (1 + e[10]) / e[14];
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1 - 0.003;
      e[14] = clip.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      for (const o of hide) o.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      for (const o of hide) o.visible = true;
    },
  };
}

// What the scene paints on the ground. A scene gives its own fv_markings as
// surface.markings; this one paints nothing.
//   x  yellow paint          y  white paint
//   z  tyre tracks: blackened, polished, and they hold water
//   w  areas laid with small paving blocks instead of slabs
// fv_line(d, w) is there to draw with: a line w metres wide, d metres away.
const NO_MARKINGS = /* glsl */ `
vec4 fv_markings(vec2 p) { return vec4(0.0); }
`;
const LINE = /* glsl */ `
float fv_line(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.012, w * 0.5 + 0.012, abs(d)); }
`;
const v3 = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;
const v2 = (c) => `vec2(${c.map((v) => v.toFixed(4)).join(", ")})`;

/**
 * surface: { markings (GLSL defining vec4 fv_markings(vec2 p)), concrete,
 * asphalt, paver (linear RGB of each when dry), slab (metres across),
 * yellow, white (the paints) }.
 */
export function groundMaterial({ env, mirror, uniforms, fields, grain, surface = {} }) {
  const look = {
    markings: NO_MARKINGS,
    concrete: [0.28, 0.272, 0.256],
    asphalt: [0.085, 0.085, 0.09],
    paver: [0.25, 0.245, 0.232],
    paverSize: [0.2, 0.1], // metres along a row, and across it (setts: [0.16, 0.12])
    paverTone: 0.23, // how far a block's tone lies either side of the mean (small setts from many batches: 0.23; blocks half a metre across from one kiln: 0.05, or they read as a picture blown up too far)
    oil: 1, // how much oil has dripped on it (0: none, an old street no engine has stood in)
    gloss: 0.35, // how much of the mirror a dry ground keeps (0.35: swept concrete and asphalt; 0.05: loose cinders, which give back no streaks)
    rough: [0.86, 0.6], // the dry roughness of the concrete and of the asphalt (loose cinders: [0.96, 0.94]; at 0.6 a lamp low over the ground still draws a long streak on it)
    yellow: [0.62, 0.44, 0.06],
    white: [0.64, 0.64, 0.6],
    slab: 6,
    ...surface,
  };
  const SLAB = look.slab.toFixed(2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, envMap: env, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tMirror = { value: mirror.rt.texture };
    s.uniforms.tFields = { value: fields };
    s.uniforms.tGrain = { value: grain };
    s.uniforms.uTexMatrix = { value: mirror.texMatrix };
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWet = uniforms.uWet;
    s.uniforms.uRain = uniforms.uRain;
    s.uniforms.uWind = uniforms.uWind;
    s.uniforms.uMirrorRes = uniforms.uMirrorRes;
    s.uniforms.uFoot = uniforms.uFoot;
    s.uniforms.uBias = uniforms.uBias;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec4 vMirror; uniform mat4 uTexMatrix;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vMirror = uTexMatrix * vec4(vWp, 1.0);",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D tMirror; uniform float uTime; uniform float uWet; uniform float uRain; uniform vec2 uWind; uniform vec2 uMirrorRes;
uniform sampler2D tFields; uniform sampler2D tGrain; uniform float uFoot; uniform float uBias;
varying vec3 vWp; varying vec4 vMirror;
// the repeating tile (bakeGrain): fractal noise 64 cells across in r and a,
// plain noise 256 cells across in g and b
#define FV_F(q) texture2D(tGrain, (q) / 64.0, uBias)
#define FV_N(q) texture2D(tGrain, (q) / 256.0, uBias)
${NOISE}
${RIPPLES}
${LINE}
${look.markings}
float fv_rough; vec3 fv_nofs; float fv_puddle; vec2 fv_hit;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vWp.xz;
  // (under a roof the rain never reaches the ground: shadows.js fv_roofed)
  float fvOpen = 1.0 - fv_roofed(p);
  // concrete slabs with sawn joints, some replaced with asphalt
  vec2 slab = floor(p / ${SLAB});
  vec2 sf = fract(p / ${SLAB}) * ${SLAB};
  float joint = (1.0 - smoothstep(0.0, 0.035, min(min(sf.x, ${SLAB} - sf.x), min(sf.y, ${SLAB} - sf.y)))) * clamp(1.5 - max(fwidth(p.x), fwidth(p.y)) * uFoot * 30.0, 0.0, 1.0);
  float slabTone = fv_hash12(slab);
  // where things are, baked over the whole ground (bakeGroundFields)
  vec4 fld = texture2D(tFields, (p - vec2(${GROUND.x0.toFixed(1)}, ${GROUND.z0.toFixed(1)})) / vec2(${GROUND.w.toFixed(1)}, ${GROUND.d.toFixed(1)}));
  float asphalt = smoothstep(0.545, 0.56, (fld.a - 0.5) / ${ASPH_GAIN.toFixed(1)} + ${ASPH_MID});
  float grain = FV_F(p * 1.7).r;
  float fine = FV_N(p * 7.0).g;
  vec3 concrete = ${v3(look.concrete)} * mix(0.75, 1.1, slabTone) * mix(0.8, 1.15, grain);
  vec3 asph = ${v3(look.asphalt)} * mix(0.75, 1.25, grain) * mix(0.9, 1.1, fine);
  vec3 col = mix(concrete, asph, asphalt);
  col *= 1.0 - joint * 0.55 * (1.0 - asphalt);
  // what the scene painted: paint, tyre tracks, block paving
  vec4 mk = fv_markings(p);
  float track = mk.z, pav = mk.w;
  // block paving (200 x 100 mm, laid in running bond): each block a slightly
  // different grey, sand in the joints, the pattern fading into an even tone
  // with distance
  vec2 pq = p / ${v2(look.paverSize)};
  pq.x += mod(floor(pq.y), 2.0) * 0.5;
  vec2 pc = floor(pq), pf = fract(pq);
  float pj = min(min(pf.x, 1.0 - pf.x) * ${look.paverSize[0].toFixed(3)}, min(pf.y, 1.0 - pf.y) * ${look.paverSize[1].toFixed(3)});
  // a joint is 8% of a row: fade the pattern before it gets thinner than a
  // pixel, or the rows alias into stripes at the far ground line
  vec2 pfw = fwidth(pq) * uFoot;
  float pfade = clamp((0.12 - max(pfw.x, pfw.y)) / 0.07, 0.0, 1.0);
  float pjoint = (1.0 - smoothstep(0.003, 0.008, pj)) * pfade;
  float ptone = mix(1.0, mix(${(0.95 - look.paverTone).toFixed(3)}, ${(0.95 + look.paverTone).toFixed(3)}, fv_hash12(pc)), pfade);
  vec3 paver = ${v3(look.paver)} * ptone * mix(0.8, 1.12, grain);
  paver *= 1.0 - pjoint * 0.45;
  col = mix(col, paver, pav);
  // oil stains and tyre-blackened tracks
  float oil = smoothstep(0.62, 0.78, fld.b);
  col *= 1.0 - oil * ${(0.5 * look.oil).toFixed(3)};
  col *= 1.0 - track * 0.3 * (0.6 + 0.4 * grain);
  // paint, worn by tyres
  float wear = smoothstep(0.45, 0.8, FV_F(p * 0.9 + 1.0).a) * 0.6 + smoothstep(0.6, 0.9, FV_F(p * 4.0 + 7.0).a) * 0.2 + track * 0.4;
  float yel = mk.x * (1.0 - wear * 0.8), wht = mk.y * (1.0 - wear * 0.8);
  col = mix(col, ${v3(look.yellow)}, yel * 0.9);
  col = mix(col, ${v3(look.white)}, wht * 0.85);
  // standing water: low spots, along joints and in the tyre ruts
  // big shallow basins between the drains plus smaller dips, each with an
  // edge you can see
  float low = (fld.r - 0.5) / ${LOW_GAIN.toFixed(1)} + ${LOW_MID} + track * 0.12 + joint * 0.05 - grain * 0.05;
  fv_puddle = smoothstep(0.515, 0.545, low) * uWet * fvOpen;
  float damp = uWet * fvOpen;
  // soaked: water fills the pores and darkens concrete far more than asphalt
  col *= mix(1.0, mix(0.36, 0.7, asphalt * (1.0 - pav)), damp);
  // in a downpour a film of water runs over everything: glossy, but its
  // thickness varies, so the gloss comes in patches
  float film = smoothstep(0.15, 0.55, fld.g);
  // under standing water the ground loses most of its diffuse light
  col *= mix(1.0, 0.45, fv_puddle);
  diffuseColor.rgb = col;
  float r = mix(${look.rough[0].toFixed(3)}, ${look.rough[1].toFixed(3)}, asphalt) - fine * 0.08;
  r = mix(r, mix(0.36, 0.09, film), damp);
  // water stands in the sanded joints, so they are as glossy as the faces
  // and only darker; the blocks rock and settle a little, each tilted its
  // own way, which breaks the reflections into a loose mosaic
  r = mix(r, r * 0.8, pjoint * pav);
  r = mix(r, 0.035, fv_puddle);
  r = mix(r, 0.5, (yel + wht) * 0.5 * (1.0 - fv_puddle));
  fv_rough = r;
  // micro-relief everywhere, rain rings in the water, wind ripples
#ifdef TONE_MAPPING
  // (a headset's lightest levels leave the rain rings out: glsl.js uFvLite)
  vec2 rip = uFvLite > 0.5 ? vec2(0.0) : (fv_ripples(p * 5.5, uTime) + fv_ripples(p * 8.0 + 3.0, uTime * 1.13)) * 0.6 * uRain * fvOpen;
#else
  vec2 rip = (fv_ripples(p * 5.5, uTime) + fv_ripples(p * 8.0 + 3.0, uTime * 1.13)) * 0.6 * uRain * fvOpen;
#endif
  vec2 wind = vec2(FV_N(p * vec2(2.0, 6.0) - uWind * uTime * 1.2).g, FV_N(p * vec2(6.0, 2.0) - uWind.yx * uTime * 1.2 + 4.0).b) - 0.5;
  vec2 bump = FV_N(p * 9.0).gb - 0.5;
  // sheet flow: the film runs toward the drains in wandering threads, and
  // the drops still ring it
  vec2 flowP = vec2(p.x * 1.3 + FV_N(p * 0.7).g * 2.0, p.y * 3.5 - uTime * 1.4);
  vec2 flow = FV_N(flowP).gb - 0.5;
  vec2 n2 = mix(bump * 0.12 + (rip * 0.3 + flow * 0.18) * film * damp, rip * 1.2 + wind * 0.06, fv_puddle);
  // impacts: a 3 cm patch throws up a crown of droplets for a frame now and
  // then, which glints wherever a lamp catches it; faded out where the
  // patches get smaller than a pixel
  vec2 cellF = floor(p / 0.022);
  float frm = floor(uTime * 30.0);
  float hit = step(0.955, fv_hash13(vec3(cellF, frm)));
  vec2 tilt = (fv_hash22(cellF + frm * 0.37) - 0.5) * 1.5;
  float near = clamp(1.6 - fwidth(p.x / 0.022) * 1.2, 0.0, 1.0);
  // only the reflections show them: a crown breaks the mirror for a frame
  fv_hit = tilt * hit * near * damp * uRain;
  // ripples and rings smaller than a few pixels only alias into glitter
  // where the ground meets the distance: fade them and let the gloss widen
  float gfw = max(fwidth(p.x), fwidth(p.y));
  float nfade = clamp((0.14 - gfw) / 0.08, 0.0, 1.0);
  n2 *= mix(0.2, 1.0, nfade);
  fv_rough = min(1.0, fv_rough + (1.0 - nfade) * 0.08);
  n2 += (fv_hash22(pc) - 0.5) * 0.07 * pav * pfade;
  fv_nofs = vec3(n2.x, 0.0, n2.y);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = fv_rough;")
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(fv_nofs, 0.0)).xyz);",
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
{
  // the mirror: offset by the surface normal, blurred and stretched
  // vertically as roughness rises, like lights on wet tarmac
  vec2 uv = vMirror.xy / vMirror.w;
  uv += fv_nofs.xz * vec2(0.05, 0.16) + fv_hit * vec2(0.01, 0.025);
  // rain hammering a puddle never leaves a clean mirror: over a 1/30 s
  // exposure the rings average into the same vertical smear as wet concrete
  float rr = max(fv_rough, fv_puddle * uRain * 0.2);
  float lod = clamp(log2(1.0 + rr * 10.0), 0.0, 5.0);
  vec3 refl = vec3(0.0);
  // wet tarmac smears each light into a long vertical streak, broken up by
  // the surface texture
  float stretch = 0.05 + rr * 0.5;
  float brk = 0.6 + 0.8 * FV_N(vWp.xz * vec2(3.0, 0.8)).g;
#ifdef TONE_MAPPING
  // (four looks at a headset's lightest levels: glsl.js uFvLite)
  int fvTaps = uFvLite > 0.5 ? 4 : 10;
  for (int i = 0; i < 10; i++) {
    if (i >= fvTaps) break;
    float o = (float(i) / float(fvTaps - 1) - 0.35) * stretch * brk;
    refl += textureLod(tMirror, uv + vec2(0.0, o), lod).rgb;
  }
  refl /= float(fvTaps);
#else
  for (int i = 0; i < 10; i++) {
    float o = (float(i) / 9.0 - 0.35) * stretch * brk;
    refl += textureLod(tMirror, uv + vec2(0.0, o), lod).rgb;
  }
  refl /= 10.0;
#endif
  // wind ripples cut each streak into short bright dashes that crawl
  refl *= 0.35 + 1.3 * smoothstep(0.3, 0.75, FV_N(vWp.xz * vec2(1.6, 7.0) + vec2(0.0, uTime * 1.7)).b);
  refl = max(refl, vec3(0.0));
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  radiance = mix(radiance, refl, inside * mix(${look.gloss.toFixed(3)}, 1.0, uWet * (1.0 - fv_roofed(vWp.xz))));
}`,
      );
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms, { ground: true }); withHeadset(s, uniforms); }; }
  m.customProgramCacheKey = () => "fv-ground";
  return m;
}

export function buildGround({ scene, env, mirror, uniforms, renderer, quality, surface }) {
  // (with a river, the ground stops at the channel's edges: river.js)
  const geo = RIVER ? groundWithChannel(GROUND) : new THREE.PlaneGeometry(GROUND.w, GROUND.d, 1, 1);
  if (!RIVER) {
    geo.rotateX(-Math.PI / 2);
    geo.translate(GROUND.x0 + GROUND.w / 2, 0, GROUND.z0 + GROUND.d / 2);
  }
  const fields = bakeGroundFields(renderer, quality);
  const grain = bakeGrain(renderer);
  const mesh = new THREE.Mesh(geo, groundMaterial({ env, mirror, uniforms, fields, grain, surface }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- snow
// In daylight with snow on the ground (config.js DAY and WEATHER.snow) the
// ground is snow: no water and no mirror (a whiteout hands nothing back as a
// streak; the mirror's draw of the scene is saved). The overcast light
// comes from everywhere, so the relief of the snow hardly shows: what does
// is where something stands over it (the canopy map's share of sky, the
// ground's darkest part), what the place did to it, and the snow the wind
// drives along it. What the place did comes from the scene as one GLSL
// function, drawn once at load over the whole ground:
//   vec4 fv_snowMarks(vec2 p)   p: the spot on the ground, in metres
//     x  relief pressed in, 0..1: tread cleats of a tracked vehicle, boot prints
//     y  trodden: snow packed and greyed by feet along a path
//     z  stained: fuel, exhaust soot, oil, as a share of a grey-brown
//     w  scoured: wind-glazed hard snow, bluer and glossier
// The sastrugi (the wind's ridges, lying along it) are a repeating tile.
const NO_SNOW_MARKS = /* glsl */ `vec4 fv_snowMarks(vec2 p) { return vec4(0.0); }`;

/** The marks over the whole ground at about 4 cm a texel (2 on the low tier
 *  is 9 cm), drawn by the scene's fv_snowMarks. */
export function bakeSnowFields(renderer, quality, marks = NO_SNOW_MARKS) {
  const w = quality === "low" ? 2048 : 4096;
  const h = Math.round((w * GROUND.d) / GROUND.w);
  const target = bakeTarget(w, h, { wrap: THREE.ClampToEdgeWrapping, anisotropy: Math.min(16, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
${LINE}
varying vec2 vUv;
${marks}
void main() {
  vec2 p = vec2(${GROUND.x0.toFixed(1)} + vUv.x * ${GROUND.w.toFixed(1)}, ${GROUND.z0.toFixed(1)} + vUv.y * ${GROUND.d.toFixed(1)});
  gl_FragColor = clamp(fv_snowMarks(p), 0.0, 1.0);
}`,
  );
}

/** The wind's relief, as a tile that repeats: r and g the slope of the
 *  ridges (along and across the wind, 0.5 is flat), b a field the drifting
 *  snow follows, a fine grain. One tile is 8 m of snow at the coarse scale
 *  the shader reads it at. */
export function bakeSastrugi(renderer) {
  const target = bakeTarget(1024, 1024, { wrap: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
varying vec2 vUv;
float fv_tile(vec2 p, vec2 period, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(mix(fv_hash12(a + seed), fv_hash12(vec2(b.x, a.y) + seed), u.x),
             mix(fv_hash12(vec2(a.x, b.y) + seed), fv_hash12(b + seed), u.x), u.y);
}
// ridges that lie along the wind (u): long along it, short across it, with
// a steep face on the lee side, as the wind carves them
float ridge(vec2 uv) {
  float s = 0.0, a = 0.5;
  vec2 n = vec2(6.0, 22.0);
  for (int k = 0; k < 4; k++) {
    float v = fv_tile(uv * n, n, 7.0 + float(k) * 13.1);
    s += a * (1.0 - abs(v * 2.0 - 1.0));
    n *= 2.0; a *= 0.5;
  }
  return s;
}
void main() {
  float e = 1.0 / 1024.0;
  float h0 = ridge(vUv), hx = ridge(vUv + vec2(e, 0.0)), hy = ridge(vUv + vec2(0.0, e));
  // the slope, in metres per metre for a tile 8 m across with ridges a few cm high
  vec2 slope = vec2(hx - h0, hy - h0) / e * (0.05 / 8.0);
  float drift = fv_tile(vUv * vec2(4.0, 24.0), vec2(4.0, 24.0), 91.0) * 0.6 + fv_tile(vUv * vec2(8.0, 48.0), vec2(8.0, 48.0), 37.0) * 0.4;
  float grain = fv_tile(vUv * 512.0, vec2(512.0), 211.0);
  gl_FragColor = vec4(clamp(slope * 2.5 + 0.5, 0.0, 1.0), drift, grain);
}`,
  );
}

/**
 * Snow, for the ground and for drifts lying on it (a drift mesh is a snow
 * surface too: give it this material). fields and tile are bakeSnowFields
 * and bakeSastrugi. Its meshes are not part of the canopy map (they are the
 * ground), which material.userData.snow says.
 */
export function snowMaterial({ env, uniforms, fields, tile }) {
  const alb = DAY?.albedo ?? [0.88, 0.9, 0.92];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, envMap: env, envMapIntensity: 1 });
  m.userData.snow = true;
  const wd = new THREE.Vector2(WEATHER.wind[0], WEATHER.wind[1]).normalize();
  m.onBeforeCompile = (s) => {
    s.uniforms.tSnowF = { value: fields };
    s.uniforms.tSnowT = { value: tile };
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uBias = uniforms.uBias;
    s.uniforms.uDrive = { value: WEATHER.windSpeed * (WEATHER.snow ?? 0) };
    s.uniforms.uSnowTexel = { value: new THREE.Vector2(1 / (fields.image?.width || 4096), 1 / (fields.image?.height || 4096)) };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec3 vNw;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * objectNormal);");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D tSnowF; uniform sampler2D tSnowT; uniform float uTime; uniform float uBias; uniform float uDrive; uniform vec2 uSnowTexel;
varying vec3 vWp; varying vec3 vNw;
// world (x, z) into the wind's frame: u along the wind, v across it
vec2 fv_wf(vec2 p) { return vec2(dot(p, vec2(${wd.x.toFixed(4)}, ${wd.y.toFixed(4)})), dot(p, vec2(${(-wd.y).toFixed(4)}, ${wd.x.toFixed(4)}))); }
vec2 fv_fw(vec2 q) { return vec2(${wd.x.toFixed(4)}, ${wd.y.toFixed(4)}) * q.x + vec2(${(-wd.y).toFixed(4)}, ${wd.x.toFixed(4)}) * q.y; }
vec2 fv_snowUv(vec2 p) { return (p - vec2(${GROUND.x0.toFixed(1)}, ${GROUND.z0.toFixed(1)})) / vec2(${GROUND.w.toFixed(1)}, ${GROUND.d.toFixed(1)}); }
vec3 fv_snowN; float fv_snowR;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vWp.xz, q = fv_wf(p);
  vec2 uv = fv_snowUv(p);
  vec4 mk = texture2D(tSnowF, uv);
  // the relief the place pressed in, as a slope (two more looks a texel apart)
  vec2 du = uSnowTexel;
  float rx = texture2D(tSnowF, uv + vec2(du.x, 0.0)).x - mk.x, rz = texture2D(tSnowF, uv + vec2(0.0, du.y)).x - mk.x;
  vec2 press = -vec2(rx, rz) * 0.6;
  // the wind's ridges at two sizes, fading toward an even tone far off
  vec4 t1 = texture2D(tSnowT, q / vec2(8.0, 8.0), uBias);
  vec4 t2 = texture2D(tSnowT, q / vec2(2.2, 2.2) + 0.37, uBias);
  vec2 sl = fv_fw((t1.rg - 0.5) * 0.9 + (t2.rg - 0.5) * 0.45) * (1.0 - mk.y * 0.8) * (1.0 - mk.w * 0.6);
  fv_snowN = normalize(vNw + vec3(sl.x + press.x, 0.0, sl.y + press.y) * 1.6);
  // packed and greyed along the paths, a grey-brown where fuel and soot lie,
  // bluer where the wind has glazed it
  vec3 col = vec3(${alb.map((v) => v.toFixed(3)).join(", ")});
  // (light that reaches the bottom of a hollow or a steep face has gone
  // through snow and comes out bluer: prints, cleat marks, the faces of ridges)
  float hollow = clamp(mk.x + length(sl) * 0.4, 0.0, 1.0);
  col *= mix(0.97, 1.02, t2.a);
  col = mix(col, col * vec3(0.74, 0.82, 0.95), hollow * 0.55);
  col = mix(col, col * vec3(0.84, 0.84, 0.86), mk.y * 0.7);
  col = mix(col, vec3(0.36, 0.33, 0.29), mk.z * 0.55);
  col = mix(col, col * vec3(0.9, 0.95, 1.0), mk.w);
  // a hollow the wind dug (pressed in and scoured: the moat in front of
  // whatever stands in it) is cut down to older, denser snow and sees less
  // of the sky than the open: darker and bluer
  col *= mix(vec3(1.0), vec3(0.74, 0.8, 0.88), mk.x * mk.w);
  // snow driven along the surface: whiter streaks streaming downwind
  float run = texture2D(tSnowT, (q - vec2(uTime * uDrive * 0.9, 0.0)) / vec2(14.0, 2.6) + 0.21).b;
  run *= texture2D(tSnowT, (q - vec2(uTime * uDrive * 1.25, 0.0)) / vec2(5.0, 1.1) + 0.6).b;
  col = mix(col, vec3(${alb.map((v) => Math.min(1, v * 1.04).toFixed(3)).join(", ")}), smoothstep(0.25, 0.5, run) * 0.6 * step(0.5, uDrive));
  diffuseColor.rgb = col;
  fv_snowR = mix(0.86, 0.5, mk.w);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = fv_snowR;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(fv_snowN, 0.0)).xyz);");
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms, { ground: true }); withHeadset(s, uniforms); }; }
  m.customProgramCacheKey = () => "fv-snow";
  return m;
}

/** The snow ground. Returns { mesh, material } (drifts take the material). */
export function buildSnowGround({ scene, env, uniforms, renderer, quality, surface = {} }) {
  const geo = new THREE.PlaneGeometry(GROUND.w, GROUND.d, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(GROUND.x0 + GROUND.w / 2, 0, GROUND.z0 + GROUND.d / 2);
  const fields = bakeSnowFields(renderer, quality, surface.snow);
  const tile = bakeSastrugi(renderer);
  const material = snowMaterial({ env, uniforms, fields, tile });
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, material, fields, tile };
}
