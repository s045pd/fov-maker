// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The night sky: low cloud drifting on the wind, lit from below by the glow
// of whatever town lies behind the place, with lightning inside the cloud
// when the weather calls for it; or, for a place far from towns, a clear sky
// of stars (sky.clear). Also bakes the environment map that wet
// paint and steel reflect.
import * as THREE from "three";
import { NOISE, VR_VERT, VR_VERT_END, VR_FRAG, VR_SURFACE } from "./glsl.js";
import { DAY, WORLD } from "./config.js";

// Daylight (config.js DAY): an overcast sky, one grey-white source a little
// brighter overhead than at the horizon, L(up) = L0 (1 + 0.6 up), which puts
// DAY.lux on open level ground; and the snow under it at its albedo. In a
// whiteout the horizon sky and the snow are nearly the same brightness, so
// the horizon is gone. Radiances, in the lamps' units (candela per m2).
//
// A clear day (DAY.sun): the sun, a light from one direction, and a blue sky
// shaped as the CIE's standard clear sky (brighter toward the horizon, much
// brighter round the sun), paler low down and white round the sun (so that,
// with the whole sky held to DAY.sky's colour, the sky a quarter turn from
// the sun is the deep blue it is in a photograph, not a grey-blue: 3.0 times
// as much blue as red there, from 2.3), warmer round a low sun, and scaled
// so that open level ground gets exactly DAY.lux of DAY.sky's colour from it.
// The ground under it is lit by both.
export const SUN = DAY?.sun
  ? (() => {
      const a = (DAY.sun.azimuth * Math.PI) / 180, e = (DAY.sun.elevation * Math.PI) / 180;
      return { dir: [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], lux: DAY.sun.lux, color: DAY.sun.color ?? [1, 0.95, 0.88] };
    })()
  : null;
const ZEN = [0.38, 0.64, 1.38], HOR = [1.0, 1.02, 1.05], WARM = [1.3, 1.0, 0.65];
const LOW = SUN ? 1 - Math.min(1, Math.max(0, (SUN.dir[1] - 0.05) / 0.55)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (SUN.dir[1] - 0.05) / 0.55))) : 0;
/** The clear sky's shape toward (x, y, z), before it is scaled (the GLSL in daySkyFrag is the same). */
function clearShape(x, y, z) {
  const up = Math.max(y, 0.01), cg = Math.min(1, Math.max(-1, x * SUN.dir[0] + y * SUN.dir[1] + z * SUN.dir[2])), g = Math.acos(cg);
  const L = (1 - Math.exp(-0.32 / up)) * (1 + 10 * (Math.exp(-3 * g) - 0.009) + 0.45 * cg * cg);
  const h = Math.max(Math.exp(-up * 5), 0.7 * Math.exp(-g * 1.6)), w = Math.exp(-g * 2.5) * LOW;
  return ZEN.map((zc, i) => L * (zc + (HOR[i] - zc) * h) * (1 + (WARM[i] - 1) * w));
}
// the scale that puts DAY.lux on level ground, and the sky's mean radiance
const CLEAR = SUN
  ? (() => {
      const E = [0, 0, 0], M = [0, 0, 0], ne = 90, na = 180, de = Math.PI / 2 / ne, da = (2 * Math.PI) / na;
      for (let j = 0; j < ne; j++) {
        const el = (j + 0.5) * de, ce = Math.cos(el), se = Math.sin(el);
        for (let k = 0; k < na; k++) {
          const az = (k + 0.5) * da, v = clearShape(Math.cos(az) * ce, se, Math.sin(az) * ce);
          for (let i = 0; i < 3; i++) {
            E[i] += v[i] * se * ce * de * da;
            M[i] += (v[i] * ce * de * da) / (2 * Math.PI);
          }
        }
      }
      const K = DAY.sky.map((c, i) => (c * DAY.lux) / E[i]);
      return { K, mean: M.map((m, i) => m * K[i]) };
    })()
  : null;
/** What the clear sky sends from (x, y, z) above the horizon, in cd/m2 (the disc left out). */
export const clearSky = (x, y, z) => clearShape(x, y, z).map((v, i) => v * CLEAR.K[i]);
export const DAY_SKY = DAY ? DAY.sky.map((c) => (c * DAY.lux) / (1.4 * Math.PI)) : null;
/** The open ground's radiance: what it hands back of the sky (and the sun). */
export const DAY_SNOW = DAY ? DAY.sky.map((c, i) => ((c * DAY.lux + (SUN ? SUN.color[i] * SUN.lux * SUN.dir[1] : 0)) * DAY.albedo[i]) / Math.PI) : null;
/** What the air between here and anything far scatters toward the eye in
 *  daylight from all round: the mean of the sky above and the ground below
 *  (the sun's own share depends on which way one looks: post.js). */
export const DAY_AIR = DAY ? DAY.sky.map((c, i) => ((CLEAR ? CLEAR.mean[i] : (c * DAY.lux * 1.3) / (1.4 * Math.PI)) + DAY_SNOW[i]) * 0.5) : null;

// The sky's colours, linear RGB. A scene passes its own as `sky`.
const SKY = {
  glow: [0.9, 0.48, 0.22], // light pollution on the cloud's underside (sodium here)
  toward: [0, 1], // (x, z) of the side the town's glow comes from
  base: [0.004, 0.005, 0.008], // the cloud with no light on it
  below: [0.012, 0.009, 0.007], // haze under the horizon
};
const v3 = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;

function daySkyFrag() {
  if (SUN) return clearDayFrag();
  return /* glsl */ `
uniform float uTime; uniform vec2 uWind; uniform float uStatic;
varying vec3 vDir;
${NOISE}
${VR_FRAG}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  // the cloud base is close and even; a little texture drifting on the wind
  vec2 p = d.xz / max(d.y + 0.1, 0.03) * 0.4;
  float c = fv_fbm(p * 0.8 - uWind * uTime * 0.02 * (1.0 - uStatic));
  vec3 col = ${v3(DAY_SKY ?? [0, 0, 0])} * (1.0 + 0.6 * up) * (0.94 + 0.12 * c);
  // below the horizon: the snow plain running off into the white
  if (d.y < 0.0) col = mix(col, ${v3(DAY_SNOW ?? [0, 0, 0])}, smoothstep(0.0, -0.08, d.y));
  gl_FragColor = vec4(col, 1.0);
  ${VR_SURFACE}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

// The clear sky (DAY.sun): clearShape above, times its scale; the sun's disc
// half a degree across at the most a half-float picture holds (the real one is
// some twenty thousand times brighter: looking into it glares less than a real
// lens would). The disc is left out of the reflections' bake (uStatic): the
// sun's own light draws its glints.
function clearDayFrag() {
  const [sx, sy, sz] = SUN.dir, peak = Math.max(...SUN.color);
  return /* glsl */ `
uniform float uStatic; uniform vec3 uSkyGain; uniform vec4 uSkyVeil;
varying vec3 vDir;
${VR_FRAG}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.01);
  float cg = clamp(dot(d, vec3(${sx.toFixed(5)}, ${sy.toFixed(5)}, ${sz.toFixed(5)})), -1.0, 1.0), g = acos(cg);
  float L = (1.0 - exp(-0.32 / up)) * (1.0 + 10.0 * (exp(-3.0 * g) - 0.009) + 0.45 * cg * cg);
  vec3 col = ${v3(CLEAR.K)} * L * mix(${v3(ZEN)}, ${v3(HOR)}, max(exp(-up * 5.0), 0.7 * exp(-g * 1.6))) * mix(vec3(1.0), ${v3(WARM)}, exp(-g * 2.5) * ${LOW.toFixed(4)});
  col += ${v3(SUN.color.map((c) => (c / peak) * 50000))} * smoothstep(${Math.cos(0.0052).toFixed(8)}, ${Math.cos(0.0042).toFixed(8)}, cg) * (1.0 - uStatic);
  // below the horizon: the open ground, lit by the sky and the sun
  if (d.y < 0.0) col = mix(col, ${v3(DAY_SNOW)}, smoothstep(0.0, -0.08, d.y));
  // what the place has done to the day (main.js uSkyGain, uSkyVeil): its light
  // scaled, and a veil thickest along the horizon (not in the reflections' bake).
  // The veil is dust or smoke, which scatters the sun forward: brighter toward
  // the sun, duller away from it (a lobe of 0.6 and a share left even; 1 square to it)
  float fvVeil = uSkyVeil.a * (0.55 + 0.45 * exp(-up * 4.0)) * (1.0 - uStatic);
  float fvLobe = 0.55 + 0.45 * (0.64 / pow(1.36 - 1.2 * cg, 1.5)) / 0.4035;
  col = mix(col * mix(uSkyGain, vec3(1.0), uStatic), uSkyVeil.rgb * fvLobe, fvVeil);
  gl_FragColor = vec4(min(col, vec3(60000.0)), 1.0);
  ${VR_SURFACE}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

// A clear night with no moon (sky.clear, the night forest's): the natural
// sky's own faint glow, brighter toward the horizon (airglow and the far
// towns' light scattered in the air), a band of Milky Way, and stars as
// points that keep their size whatever the picture's resolution, flickering a
// little. In the lamps' units: a dark country sky is about 2e-4 cd/m2, far
// under anything a small camera shows unless something amplifies it ten
// thousand times (config.js BODY.nvg), and in the near infrared the airglow
// is several times brighter again (uFvNvg).
function clearSkyFrag(look) {
  const t = Math.hypot(look.toward[0], look.toward[1]) || 1;
  return /* glsl */ `
uniform float uTime; uniform float uStatic; uniform float uFvNvg;
varying vec3 vDir;
${NOISE}
${VR_FRAG}
float fv_h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// stars in cells of the sphere at one scale: each cell may hold one, placed
// at random inside it; drawn as a spot no smaller than a pixel (fp: the
// pixel's angle), so a star never falls between pixels
vec3 fv_stars(vec3 d, float n, float fp, float rate) {
  vec3 q = d * n, c = floor(q);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 cc = c + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)) - 0.5;
    float h = fv_h13(cc);
    if (h > rate) continue;
    vec3 sp = normalize(cc + vec3(fv_h13(cc + 7.1), fv_h13(cc + 3.3), fv_h13(cc + 5.7)));
    float a = acos(clamp(dot(d, sp), -1.0, 1.0));
    float w = max(fp * 0.5, 1e-4);
    // brightness: many faint, few bright (h is uniform below rate). The
    // spread is wide, as the sky's is (a first-magnitude star is a thousand
    // times a ninth): a narrow one gives a night-vision tube hundreds of
    // equal stars, each swollen by its halo, and the sky goes to mottle
    float mag = pow(h / rate, 6.0);
    float tw = 1.0 + 0.25 * sin(uTime * (3.0 + 9.0 * fv_h13(cc + 1.9)) * (1.0 - uStatic) + h * 40.0);
    vec3 tint = mix(vec3(0.75, 0.85, 1.15), vec3(1.15, 0.95, 0.75), fv_h13(cc + 9.4));
    // what it puts on the lens (lux: a first-magnitude star about 1e-6, dimmed
    // here to what a small camera's short exposure catches of it), spread
    // over the spot so the sum stays the same at any resolution
    sum += tint * 6e-8 * (0.004 + mag) * tw * exp(-a * a / (w * w)) / (3.1416 * w * w);
  }
  return sum;
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float fp = length(fwidth(d));
  // the sky's own glow: dark overhead, two or three times brighter low down,
  // and the far towns' light low on one side
  float horizon = exp(-up * 3.5);
  float side = smoothstep(-0.6, 0.9, dot(normalize(d.xz + 1e-4), vec2(${(look.toward[0] / t).toFixed(4)}, ${(look.toward[1] / t).toFixed(4)})));
  vec3 col = ${v3(look.night ?? [1.4e-4, 1.7e-4, 2.4e-4])} * (1.0 + 1.8 * horizon) + ${v3(look.glow)} * 1.2e-4 * horizon * horizon * side;
  // the Milky Way: a soft, patchy band across the sky
  vec3 pole = normalize(vec3(0.42, 0.55, -0.72));
  float band = exp(-pow(dot(d, pole) / 0.22, 2.0));
  float dust = fv_fbm(vec2(atan(d.z, d.x) * 3.0, d.y * 6.0)) ;
  col += vec3(1.0, 0.95, 0.9) * 1.1e-4 * band * (0.5 + dust) * smoothstep(-0.02, 0.15, d.y);
  // stars, at two scales; dimmed and reddened low down where the air is thick
  vec3 st = fv_stars(d, 70.0, fp, 0.55) + fv_stars(d, 190.0, fp, 0.35) * 0.4;
  col += st * smoothstep(-0.02, 0.25, d.y) * mix(vec3(1.0, 0.8, 0.6), vec3(1.0), smoothstep(0.0, 0.4, d.y));
  // a place's own sky (sky.gain: a darker or brighter night than the one
  // above), and in the near infrared the airglow is several times brighter
  // (sky.nir, 5 unless a place says)
  col *= ${(look.gain ?? 1).toFixed(4)} * (1.0 + ${((look.nir ?? 5) - 1).toFixed(4)} * uFvNvg);
  if (d.y < 0.0) col = mix(col, ${v3(look.below)}, smoothstep(0.0, -0.05, d.y));
  gl_FragColor = vec4(col, 1.0);
  ${VR_SURFACE}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

function skyFrag(look) {
  if (DAY) return daySkyFrag();
  if (look.clear) return clearSkyFrag(look);
  const t = Math.hypot(look.toward[0], look.toward[1]) || 1;
  return /* glsl */ `
uniform float uTime; uniform vec2 uWind; uniform float uFlash; uniform vec3 uFlashDir; uniform float uStatic;
varying vec3 vDir;
${NOISE}
${VR_FRAG}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  // project onto a cloud deck 600 m up
  vec2 p = d.xz / max(d.y + 0.08, 0.02) * 0.6;
  vec2 drift = uWind * uTime * 0.012 * (1.0 - uStatic);
  float c1 = fv_fbm(p * 0.9 - drift);
  float c2 = fv_fbm(p * 2.6 - drift * 2.2 + 4.0);
  float cloud = smoothstep(0.25, 0.85, c1 * 0.7 + c2 * 0.45);
  // light pollution, strongest near the horizon on the town's side; denser
  // cloud catches more of it
  float horizon = exp(-up * 2.6);
  float side = mix(0.3, 1.0, smoothstep(-0.7, 0.5, dot(d.xz, vec2(${(look.toward[0] / t).toFixed(4)}, ${(look.toward[1] / t).toFixed(4)}))));
  vec3 glow = ${v3(look.glow)} * (0.045 + 0.07 * horizon * side) * (0.35 + cloud * 0.9);
  vec3 base = ${v3(look.base)} * (0.4 + cloud);
  // lightning lights the cloud from inside: soft blob around the strike
  float f = max(dot(d, normalize(uFlashDir)), 0.0);
  vec3 flash = vec3(0.7, 0.78, 1.0) * uFlash * (pow(f, 6.0) * 2.5 + 0.25) * (0.3 + cloud * c2 * 1.6);
  vec3 col = base + glow + flash;
  // below the horizon: haze
  if (d.y < 0.0) col = mix(col, ${v3(look.below)}, smoothstep(0.0, -0.05, d.y));
  gl_FragColor = vec4(col, 1.0);
  ${VR_SURFACE}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

export function skyMaterial(uniforms, isStatic = false, sky = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uWind: uniforms.uWind,
      uFlash: uniforms.uFlash,
      uFlashDir: uniforms.uFlashDir,
      uSkyGain: uniforms.uSkyGain ?? { value: new THREE.Vector3(1, 1, 1) },
      uSkyVeil: uniforms.uSkyVeil ?? { value: new THREE.Vector4(0, 0, 0, 0) },
      uStatic: { value: isStatic ? 1 : 0 },
      tFvAir: uniforms.tFvAir,
      uFvProjInv: uniforms.uFvProjInv,
      uFvNvg: uniforms.uFvNvg ?? { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; ${VR_VERT} void main(){ vDir = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; ${VR_VERT_END} }`,
    fragmentShader: skyFrag({ ...SKY, ...sky }),
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function buildSky({ scene, uniforms, sky }) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMaterial(uniforms, false, sky));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);
  return { mesh };
}

/** The sun as a light (DAY.sun): one directional light, in lux, whose
 *  shadow map takes in all of WORLD.shadows from the ground to `top` metres,
 *  every mesh that casts a shadow in it (4096 across: 3 cm a texel on the
 *  kit's 112 by 80 m; 2048 on the low tier). Drawn once at load; with
 *  `moving` (something in the place moves: animals, people, a van) again
 *  every frame, which costs a pass over the whole place's geometry. */
export function buildSun({ scene, quality, top, moving = false }) {
  const S = WORLD.shadows, d = new THREE.Vector3(...SUN.dir);
  const c = new THREE.Vector3(S.x0 + S.w / 2, 0, S.z0 + S.d / 2);
  const light = new THREE.DirectionalLight(new THREE.Color(...SUN.color), SUN.lux);
  light.position.copy(c).addScaledVector(d, 400);
  light.target.position.copy(c);
  scene.add(light, light.target);
  light.castShadow = true;
  const cam = light.shadow.camera;
  // (looking straight down, "up" on the map is -z)
  if (d.y > 0.95) cam.up.set(0, 0, -1);
  cam.position.copy(light.position);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  const box = new THREE.Box3(), p = new THREE.Vector3();
  for (const x of [S.x0, S.x0 + S.w]) for (const z of [S.z0, S.z0 + S.d]) for (const y of [0, top]) box.expandByPoint(p.set(x, y, z).applyMatrix4(cam.matrixWorldInverse));
  Object.assign(cam, { left: box.min.x - 1, right: box.max.x + 1, bottom: box.min.y - 1, top: box.max.y + 1, near: Math.max(0.1, -box.max.z - 2), far: -box.min.z + 2 });
  cam.updateProjectionMatrix();
  const n = quality === "low" ? 2048 : 4096;
  light.shadow.mapSize.set(n, n);
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.04;
  light.shadow.radius = 1.5;
  light.shadow.autoUpdate = moving;
  light.shadow.needsUpdate = true;
  return light;
}

/** A small stand-in scene for the reflection probe: the sky, a dark ground
 *  and a bright blob with a lit pool under it where each lamp hangs.
 *  lamps: [{ pos: [x, y, z], color: [r, g, b], cd }] (the scene's lamp list).
 *  `keep`: the filter is kept for reflectPlace. */
export function bakeEnvironment(renderer, uniforms, lamps = [], sky = {}, keep = false) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial(uniforms, true, sky)));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(480, 32), new THREE.MeshBasicMaterial({ color: DAY ? new THREE.Color(...DAY_SNOW) : new THREE.Color(0.006, 0.005, 0.004) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.4;
  s.add(ground);
  for (const l of lamps) {
    const [x, y, z] = l.pos, c = new THREE.Color(...l.color);
    const head = Math.max(0.3, Math.min(1.4, y * 0.04));
    const b = new THREE.Mesh(new THREE.SphereGeometry(head, 12, 8), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(25) }));
    b.position.set(x, y, z);
    s.add(b);
    // the lit pool under it
    const pool = new THREE.Mesh(new THREE.CircleGeometry(Math.max(3, y * 0.85), 24), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.05) }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, -1.3, z);
    s.add(pool);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02, 0.1, 1000, { position: new THREE.Vector3(0, 3, 0) });
  if (keep) rt.texture.userData.pmrem = pmrem;
  else pmrem.dispose();
  return rt.texture;
}

/** The reflections taken from inside the place itself (config.js PLACE.reflect:
 *  [x, y, z], an open spot at about eye height): what stands round that spot,
 *  lit as it is now, drawn into a cube and filtered into `env`, the texture
 *  every material already holds. A tank's side then holds the paving and the
 *  parapet, not only sky. Returns the function that takes them again (a place
 *  whose look changes calls it through rig.reflect: about the cost of one
 *  frame and the filter, so on a cut or under a flash, not every frame). */
export function reflectPlace(renderer, scene, env, at) {
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cam = new THREE.CubeCamera(0.1, 20000, cube);
  cam.position.set(...at);
  return () => {
    const auto = renderer.autoClear;
    renderer.autoClear = true;
    cam.update(renderer, scene);
    renderer.autoClear = auto;
    env.userData.pmrem.fromCubemap(cube.texture, env.renderTarget);
  };
}

/** Lightning: seeded strike times, a flicker of 2 to 4 return strokes, and
 *  each strike's distance in kilometres (sound.js delays the thunder by it).
 *  every: seconds between strikes on average; 0 gives none.
 *  Returns flash brightness at time t. */
export function createLightning({ rand, every, duration }) {
  const strikes = [];
  let t = 2.5 + rand() * 3;
  while (every > 0 && t < duration + 60) {
    const dir = new THREE.Vector3(Math.cos(rand() * 6.28) * 0.8, 0.35 + rand() * 0.4, -0.6 - rand() * 0.5).normalize();
    // at most three strokes a strike, well under three flashes a second
    const strokes = 2 + Math.floor(rand() * 2);
    const pattern = [];
    let s = 0;
    for (let k = 0; k < strokes; k++) {
      pattern.push({ at: s, power: (k === 0 ? 1 : 0.5 + rand() * 0.6) * (0.5 + rand() * 0.8) });
      s += 0.34 + rand() * 0.12;
    }
    strikes.push({ t, dir, pattern, dist: 2 + rand() * 9 });
    t += every * (0.7 + rand() * 0.8);
  }
  const calm = new THREE.Vector3(0, 0.5, -1).normalize();
  // the strikes come round again after the last: a visit can outlast them
  const span = duration + 60;
  return {
    strikes,
    /** The flash at `time`: { v, dir }, written into `out` when given (a
     *  headset's frame makes nothing). */
    at(time, out = {}) {
      let v = 0, dir = calm;
      time %= span;
      for (const st of strikes) {
        const dt = time - st.t;
        if (dt < -0.1 || dt > 1.2) continue;
        for (const p of st.pattern) {
          const u = dt - p.at;
          if (u >= 0) v = Math.max(v, p.power * Math.exp(-u * 22));
        }
        dir = st.dir;
      }
      out.v = v;
      out.dir = dir;
      return out;
    },
  };
}
