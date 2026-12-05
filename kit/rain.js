// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The rain, three ways. In the air: wind-driven, motion-blurred streaks that
// live in a box around the camera but stay fixed in the world. On the ground
// and the roofs: thousands of tiny crowns where the drops land. Off the
// roofs: ropes of water shed at the spots the scene names. All three are lit
// only by the lamps they pass through, so rain shows where a lamp sits behind
// it and nowhere else, as it does on camera.
//
// This file is also the worked example of the rule for anything thin and
// fast (sparks, snow, insects round a lamp, dust in a beam): it is drawn on
// the picture, after the lens and after the frame-to-frame build-up, never
// into the scene. The build-up would smear it into ghosts, and the scene's
// pixels are too coarse for a streak a pixel wide.
import * as THREE from "three";
import { LIGHT_GLSL } from "./lights.js";
import { NOISE, LENS_GLSL, DROPS_FRAG, DROPS_VERT, VR_ADD, VR_VERT, VR_VERT_END, VR_FRAG } from "./glsl.js";
import { HM_GLSL, SM_GLSL } from "./shadows.js";
import { BODY, DAY } from "./config.js";
import { DAY_AIR } from "./sky.js";
import { RIVER_GLSL } from "./river.js";

// All three are drawn onto the picture itself, after the lens, so they are as
// sharp as the screen however coarsely the scene behind them was drawn: each
// vertex is carried through the barrel distortion here instead of the whole
// layer being bent afterwards with the scene. What a drop layer's shaders
// need for that, shared with the camera (post.js fills them in). They live in
// a scene of their own, which the camera draws by itself after the rest:
const dropUniforms = (u) => ({ uLensK: u.uLensK, uLensA: u.uLensA, uOut: u.uOut, uJit: u.uJit, uFogJit: u.uFogJit, tSceneDepth: u.tSceneDepth, tFog: u.tFog, uPrevVP: u.uPrevVP, uFvEye: u.uFvEye, uFvNear: u.uFvNear });
// The look was tuned on frames 1080 pixels tall: widths and lengths that set
// a streak's brightness are measured on that scale, whatever is drawn now.
const REF_H = "1080.0";

// ---------------------------------------------------------------- streaks in the air
// Backlit drops glow; drops in the dark do not show at all.
function rainLayer({ scene, uniforms, lightU, rand, count, box, far }) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) rnd[i] = rand();
  geo.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...lightU,
      uTime: uniforms.uTime,
      uWindV: uniforms.uWindV,
      uCam: { value: new THREE.Vector3() },
      uBox: { value: box },
      ...dropUniforms(uniforms),
      uShutter: { value: 1 / 30 },
      uFar: { value: far },
      uFlash: uniforms.uFlash,
      uAmbient: { value: new THREE.Vector3(0.006, 0.004, 0.003) },
      uRain: uniforms.uRain,
      uGain: { value: 2.0 },
      tCeil0: uniforms.tCeil0,
      tCeil1: uniforms.tCeil1,
      tCeil2: uniforms.tCeil2,
      tHM: uniforms.tHM,
    },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${NOISE}
${SM_GLSL}
${HM_GLSL}
${LENS_GLSL}
${DROPS_VERT}
attribute vec4 aRnd;
uniform float uFvNear;
uniform float uTime; uniform vec3 uWindV; uniform vec3 uCam; uniform vec3 uBox; uniform vec2 uOut;
uniform float uShutter; uniform float uFlash; uniform vec3 uAmbient; uniform float uRain; uniform float uGain; uniform float uFar;
uniform mat4 uPrevVP;
varying float vA; varying vec3 vC; varying float vU; varying float vL; varying float vZ;
void main() {
  // drop size sets fall speed and how much it shines
  float size = 0.35 + aRnd.w * 0.65;
  vec3 vel = vec3(0.0, -(6.0 + 3.5 * size), 0.0) + uWindV * (0.85 + aRnd.w * 0.3);
  // gusts: the wind field swirls in space and time, so neighbouring streaks
  // are not parallel
  vec3 cell = floor((aRnd.xyz * uBox) / 6.0);
  float sw = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vel.xz += vec2(sin(uTime * 0.7 + sw * 6.28), cos(uTime * 0.5 + sw * 4.0)) * 2.6;
  vel.y += (sw - 0.5) * 2.0;
  // and each drop wobbles in the turbulence on its own
  vel.xz += (fract(aRnd.yz * vec2(57.3, 91.1)) - 0.5) * 0.8;
  vec3 p = aRnd.xyz * uBox + vel * uTime;
  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  if (uBox.y > 12.0) p.y = mod(p.y, uBox.y) - 1.0; // the far deck runs from the ground up
  vec3 tail = p - vel * uShutter;
  vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(tail, 1.0);
  // light: every lamp that reaches the drop, strongest when the drop sits
  // between the camera and the light
  vec3 view = normalize(p - cameraPosition);
  vec3 lit = uAmbient * 0.15 + vec3(0.6, 0.7, 0.9) * uFlash * 0.4;
  vec4 cA, cB, cC;
  fv_ceilings(p.xz, cA, cB, cC);
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 toL;
    vec3 e = fv_lightAt(i, p, toL);
    // drops in the shadow of a blocker stay dark
    e *= fv_lit(i, cA, cB, cC, p.y, 0.4);
    float cosT = dot(view, toL);
    // a drop is a tiny lens: almost all it sends to the camera is light from
    // a lamp right behind it, so rain glows in a cone around each lamp and
    // a drop lit from the side barely registers
    lit += e * (fv_hg(cosT, 0.95) * 2.0 + fv_hg(cosT, 0.75) * 0.3 + fv_hg(cosT, 0.3) * 0.012);
  }
  float dist = length(p - cameraPosition);
  // head and tail on the picture, through the lens (ta.z: how many times
  // larger the picture is there than the scene behind it)
  vec2 sa = a.xy / max(a.w, 1e-3), sb = b.xy / max(b.w, 1e-3);
  // the camera moved during the exposure as well: the tail is where the
  // drop was seen from where the camera was then, so a turning camera tilts
  // and lengthens the streaks (limited like the scene's own motion blur)
  vec4 was = uPrevVP * vec4(tail, 1.0);
  if (was.w > 0.05) sb += clamp(was.xy / was.w - sb, -0.08, 0.08);
  vec3 ta = fv_undistort(sa * 0.5 + 0.5), tb = fv_undistort(sb * 0.5 + 0.5);
  // a streak too thin to cover a pixel gets wider but fainter, so far rain
  // turns to haze instead of flickering
  float px = max(a.w, 0.1);
  float widthPx = (0.0035 * size) / px * uOut.y * projectionMatrix[1][1] * 0.5 * ta.z;
  // drops right in front of the lens are out of focus: wide and faint
  // (uFvNear: how much of this a headset's eye shows, which is no dome)
  float drawW = max(widthPx, 1.5) + max(0.0, 1.2 - dist) * 34.0 * ta.z * uOut.y / ${REF_H} * uFvNear;
  // a drop passing a hand's breadth from the dome is a big soft smear
  float nearLens = smoothstep(1.2, 0.45, dist);
  vA = max(clamp(widthPx / drawW, 0.0, 1.0), nearLens * 0.1) * smoothstep(0.25, 0.5, dist) * (1.0 - smoothstep(uFar * 0.8, uFar, dist)) * uRain;
  vA *= step(0.0, p.y);
  // nor under a roof, or inside anything else that stands in the rain
  vA *= step(fv_hmH(p.xz), p.y);
  // gusts drive the rain in sheets
  float sheet = fv_noise3(p * 0.16 - uWindV * uTime * 0.1);
  vA *= 0.06 + 2.6 * smoothstep(0.45, 0.8, sheet);
  // a drop catches the light at a glint, or hardly at all
  vC = lit * size * size * 1.6 * uGain * (0.25 + 1.5 * fract(aRnd.w * 91.7 + aRnd.x * 13.3));
  // build the quad on the picture between head and tail
  vec2 pa = ta.xy * 2.0 - 1.0, pb = tb.xy * 2.0 - 1.0;
  vec2 d = (pa - pb) * uOut;
  vec2 dir = dot(d, d) > 1e-6 ? normalize(d) : vec2(0.0, 1.0);
  vec2 nrm = vec2(dir.y, -dir.x); // keeps the quad front-facing
  float side = position.x; // -0.5..0.5
  float along = position.y + 0.5; // 0 tail .. 1 head
  vec2 pos = mix(pb, pa, along) + nrm * side * drawW / uOut * 2.0;
  vU = side * 2.0;
  vL = along;
  vZ = mix(b.z / max(b.w, 1e-3), a.z / max(a.w, 1e-3), along);
  // streak energy spreads over its length on the sensor
  float len = length((sa - sb) * vec2(${REF_H} * uLensA, ${REF_H}));
  vA *= clamp(4.0 / max(len, 1.0), 0.04, 1.0) * 2.0;
  if (a.w < 0.05 || b.w < 0.05) vA = 0.0;
#ifdef FV_RAIN_DEBUG
  vA = 1.0; vC = vec3(5.0, 0.0, 5.0);
  pos = mix(pb, pa, along) + nrm * side * 8.0 / uOut * 2.0;
#endif
  gl_Position = fv_dropAt(pos, vZ);
}`,
    fragmentShader: /* glsl */ `
${DROPS_FRAG}
varying float vA; varying vec3 vC; varying float vU; varying float vL;
void main() {
  // soft sides and soft ends: a smear of light, not a drawn line
  float edge = (1.0 - vU * vU) * smoothstep(0.0, 0.3, vL) * smoothstep(1.0, 0.7, vL);
  gl_FragColor = vec4(vC * vA * edge * fv_dropShows(), 1.0);
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthTest: false, // against the scene's depth, in the shader
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    defines: new URLSearchParams(location.search).has("rdbg") ? { FV_RAIN_DEBUG: 1 } : {},
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return mesh;
}

/** Two decks of rain: a dense one within a few metres of the lens, where
 *  streaks are wide enough to read, and a sparse one out to 17 m. */
export function buildRain({ scene, uniforms, lightU, rand, quality }) {
  const low = quality === "low";
  const near = rainLayer({ scene, uniforms, lightU, rand, count: low ? 7000 : 22000, box: new THREE.Vector3(9, 7, 9), far: 4.5 });
  const wide = rainLayer({ scene, uniforms, lightU, rand, count: low ? 6000 : 20000, box: new THREE.Vector3(34, 24, 34), far: 17 });
  const meshes = [near, wide];
  return {
    meshes,
    setGain(v) {
      for (const m of meshes) m.material.uniforms.uGain.value = v;
    },
    update(camPos) {
      for (const m of meshes) m.material.uniforms.uCam.value.copy(camPos);
    },
  };
}

// ---------------------------------------------------------------- splashes
// Rain hitting the ground and the roofs of the blockers: thousands of tiny
// crowns that flash for a few hundredths of a second where a lamp catches
// them. On camera a heavy downpour makes lit concrete "boil" with these, and
// flat roofs smoke with them; dark ground shows none.
export function buildSplashes({ scene, uniforms, lightU, rand, quality }) {
  const count = quality === "low" ? 4000 : 12000;
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) rnd[i] = rand();
  geo.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...lightU,
      tHM: uniforms.tHM,
      tCeil0: uniforms.tCeil0,
      tCeil1: uniforms.tCeil1,
      tCeil2: uniforms.tCeil2,
      uTime: uniforms.uTime,
      uWindV: uniforms.uWindV,
      uCam: { value: new THREE.Vector3() },
      uRain: uniforms.uRain,
      ...dropUniforms(uniforms),
      uGain: { value: 2 },
      uR: { value: 12 },
    },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${HM_GLSL}
${SM_GLSL}
${LENS_GLSL}
${DROPS_VERT}
attribute vec4 aRnd;
uniform float uTime; uniform vec3 uWindV; uniform vec3 uCam; uniform float uRain; uniform vec2 uOut; uniform float uGain; uniform float uR;
varying vec2 vQ; varying vec3 vC; varying float vA; varying float vZ;
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float period = 0.22 + aRnd.w * 0.25;
  float cyc = uTime / period + aRnd.z * 7.0;
  float k = floor(cyc);
  float ph = fract(cyc);
  // a new spot every cycle, kept still in the world around the visitor
  vec2 o = vec2(h1(k * 12.9898 + aRnd.x * 78.233), h1(k * 39.3468 + aRnd.y * 11.135));
  vec2 xz = mod(o * 2.0 * uR - uCam.xz + uR, 2.0 * uR) - uR + uCam.xz;
  float y = fv_hmH(xz) + 0.01;
  vec3 p = vec3(xz.x, y, xz.y);
  // crown rises and falls in about 60 ms
  float life = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.08, 0.26, ph));
  float size = 0.03 + aRnd.w * 0.05;
  float hgt = size * (1.2 + ph * 5.0);
  vec3 lit = vec3(0.0);
  vec3 view = normalize(p - cameraPosition);
  vec4 cA, cB, cC;
  fv_ceilings(xz, cA, cB, cC);
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 toL;
    vec3 e = fv_lightAt(i, p + vec3(0.0, 0.05, 0.0), toL);
    if (dot(e, e) < 1e-4) continue;
    // (read a step above the surface: a roof sits right at its own ceiling)
    e *= fv_lit(i, cA, cB, cC, y + 0.4, 0.3);
    lit += e * (fv_hg(dot(view, toL), 0.75) * 1.8 + 0.12);
  }
  float dist = length(p - cameraPosition);
  // only the near ones: past about 8 m a crown is under a pixel, and drawing
  // it as a dot piles them into a glittering band on the far ground line
  // (the ground's own mirror breaks up there instead)
  vA = life * uRain * smoothstep(9.5, 5.0, dist) * smoothstep(0.6, 1.4, dist);
  vC = lit * uGain;
  // camera-facing, upright: a little vertical spray
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), view));
  vec3 wp = p + right * position.x * size * 2.4 + vec3(0.0, (position.y + 0.5) * hgt, 0.0);
  wp.xz += uWindV.xz * 0.012 * (position.y + 0.5) * hgt * 10.0;
  vec4 clip = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  // never thinner than a pixel and a half of the picture: small but not
  // shimmering (the lens draws the crown larger where the picture is)
  vec4 foot = projectionMatrix * viewMatrix * vec4(p, 1.0);
  float mag = fv_undistort(foot.xy / max(foot.w, 1e-3) * 0.5 + 0.5).z;
  float px = size * 2.4 / max(clip.w, 0.1) * projectionMatrix[0][0] * uOut.x * 0.5 * mag;
  float grow = max(1.0, 1.5 / max(px, 1e-3));
  clip.x += position.x * (grow - 1.0) * size * 2.4 * projectionMatrix[0][0];
  vA /= grow;
  if (clip.w < 0.05) vA = 0.0;
  vQ = position.xy * 2.0;
  vZ = clip.z / max(clip.w, 1e-3);
  gl_Position = fv_dropAt(fv_undistort(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5).xy * 2.0 - 1.0, vZ);
}`,
    fragmentShader: /* glsl */ `
${DROPS_FRAG}
varying vec2 vQ; varying vec3 vC; varying float vA;
void main() {
  // a crown is a ring of droplets thrown up and out, not a sheet: five
  // bright beads on an arc over a faint ring where the drop landed
  vec2 q = vQ;
  float a = 0.0;
  for (int k = 0; k < 5; k++) {
    float u = (float(k) - 2.0) * 0.5;
    vec2 c = vec2(u * 0.78, -0.6 + 0.62 * (1.0 - u * u));
    vec2 d = q - c;
    a += exp(-dot(d, d) * 55.0);
  }
  a += 0.25 * exp(-(q.y + 0.85) * (q.y + 0.85) * 45.0) * (1.0 - smoothstep(0.5, 0.95, abs(q.x)));
  a *= vA * 1.3;
  gl_FragColor = vec4(vC * a * fv_dropShows(), 1.0);
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);
  return {
    mesh,
    update(camPos) {
      mat.uniforms.uCam.value.copy(camPos);
    },
  };
}

// ---------------------------------------------------------------- streams off the roofs
// Water pouring off a roof: flat roofs catch the rain and shed it at their
// corners and broken gutters in ropes of water that the wind bends sideways
// on the way down. Lit like the rain, so a stream shows only where a lamp
// sits behind it. spots: where they fall from, as [x, height, z].
export function buildStreams({ scene, uniforms, lightU, spots: places, rand }) {
  const spots = places.map(([x, h, z]) => [x, h, z, rand()]);
  const base = new THREE.PlaneGeometry(1, 1, 1, 10);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const a = new Float32Array(spots.length * 4);
  spots.forEach((s, i) => a.set(s, i * 4));
  geo.setAttribute("aSpot", new THREE.InstancedBufferAttribute(a, 4));
  geo.instanceCount = spots.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...lightU, ...dropUniforms(uniforms), tCeil0: uniforms.tCeil0, tCeil1: uniforms.tCeil1, tCeil2: uniforms.tCeil2, uTime: uniforms.uTime, uWindV: uniforms.uWindV, uRain: uniforms.uRain, uGain: { value: 2.2 } },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${SM_GLSL}
${LENS_GLSL}
${DROPS_VERT}
attribute vec4 aSpot;
uniform float uTime; uniform vec3 uWindV; uniform float uRain; uniform float uGain;
varying vec2 vQ; varying vec3 vC; varying float vA; varying float vLen; varying float vZ;
void main() {
  float h = aSpot.y;
  float s = 0.5 - position.y;              // 0 at the roof edge, 1 at the ground
  float y = h * (1.0 - s);
  // free fall from the edge, carried by the wind as it drops
  float tf = sqrt(2.0 * max(h - y, 0.0) / 9.81);
  float gust = 0.75 + 0.25 * sin(uTime * 1.3 + aSpot.w * 20.0);
  vec3 p = vec3(aSpot.x, y, aSpot.z) + uWindV * tf * 0.55 * gust;
  vec3 view = normalize(p - cameraPosition);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), view));
  float width = 0.05 + s * 0.12;           // the rope frays into spray
  p += right * position.x * width;
  vec3 lit = vec3(0.0);
  vec4 cA, cB, cC;
  fv_ceilings(p.xz, cA, cB, cC);
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 toL;
    vec3 e = fv_lightAt(i, p, toL);
    if (dot(e, e) < 1e-4) continue;
    e *= fv_lit(i, cA, cB, cC, p.y, 0.4);
    lit += e * (fv_hg(dot(view, toL), 0.8) * 2.0 + 0.04);
  }
  vC = lit * uGain * uRain;
  float dist = length(p - cameraPosition);
  vA = smoothstep(60.0, 25.0, dist) * smoothstep(0.0, 0.05, s) * (1.0 - 0.5 * s);
  vQ = vec2(position.x * 2.0, s);
  vLen = h;
  vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (clip.w < 0.05) vA = 0.0;
  vZ = clip.z / max(clip.w, 1e-3);
  gl_Position = fv_dropAt(fv_undistort(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5).xy * 2.0 - 1.0, vZ);
}`,
    fragmentShader: /* glsl */ `
${DROPS_FRAG}
uniform float uTime;
varying vec2 vQ; varying vec3 vC; varying float vA; varying float vLen;
float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // blobs of water falling through the rope, smeared by the shutter
  float along = vQ.y * vLen;
  float k = floor(along * 3.0 - uTime * 14.0);
  float blob = 0.35 + 0.65 * h1(vec2(k, 3.1));
  float across = 1.0 - smoothstep(0.2, 1.0, abs(vQ.x));
  gl_FragColor = vec4(vC * vA * across * blob * fv_dropShows(), 1.0);
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);
  return { mesh, count: spots.length };
}

// ---------------------------------------------------------------- blowing snow
// By day (config.js DAY, WEATHER.snow): grains and broken flakes carried
// along the ground by the wind, most of them in the lowest metre or two.
// Unlike rain, snow is not dark until a lamp catches it: under an overcast
// sky a grain is lit from every side, by the sky above and the snow below,
// so it is about as bright as the air it flies through and shows mostly
// against what is darker than the white (a wall, a tank, a person), as a
// faint streak, and as soft blobs where it passes a hand's breadth from the
// dome. A work light's beam lights it up as it does the air. A grain covers
// the pixels it crosses for the share of the exposure it spends on each, so
// at the camera body's shutter (config.js BODY.shutter frames at 30 a
// second: about 1/100 s) a grain at 21 m/s draws a streak some 15 cm long,
// faint in proportion to its length. One grain in ten is a clump.
// Drawn over the picture, not added to it (glsl.js fv_flakeOver).
function snowLayer({ scene, uniforms, lightU, rand, count, box, far, size }) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) rnd[i] = rand();
  geo.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = count;
  const v3 = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...lightU,
      uTime: uniforms.uTime,
      uWindV: uniforms.uWindV,
      uCam: { value: new THREE.Vector3() },
      uBox: { value: box },
      ...dropUniforms(uniforms),
      tFvAir: uniforms.tFvAir,
      uFvLite: uniforms.uFvLite,
      uFvProjInv: uniforms.uFvProjInv,
      // the body's shutter, and how much of a frame's camera movement smears
      // a streak (the body's own motion blur)
      uShutter: { value: BODY.shutter / 30 },
      uCamSmear: { value: BODY.shutter },
      uFar: { value: far },
      uSize: { value: size },
      uSnow: { value: 1 },
      uGain: { value: 1 },
      tCeil0: uniforms.tCeil0,
      tCeil1: uniforms.tCeil1,
      tCeil2: uniforms.tCeil2,
    },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${NOISE}
${SM_GLSL}
${LENS_GLSL}
${DROPS_VERT}
${VR_VERT}
attribute vec4 aRnd;
uniform float uFvNear;
uniform float uTime; uniform vec3 uWindV; uniform vec3 uCam; uniform vec3 uBox; uniform vec2 uOut;
uniform float uShutter; uniform float uCamSmear; uniform float uFar; uniform float uSize; uniform float uSnow; uniform float uGain;
uniform mat4 uPrevVP;
varying float vA; varying vec3 vC; varying float vU; varying float vL; varying float vZ; varying float vD;
void main() {
  // one grain in ten is a clump of broken flakes, twice and a half the size
  float size = (0.35 + aRnd.w * 0.65) * (fract(aRnd.w * 53.7) > 0.9 ? 2.4 : 1.0);
  // grains ride the wind, the small ones a little faster; eddies swirl them
  // and the turbulence near the snow lifts and drops them
  vec3 vel = uWindV * (0.75 + 0.7 * fract(aRnd.w * 17.31) - 0.2 * size);
  vel.y = -(0.25 + 0.8 * size);
  vec3 cell = floor((aRnd.xyz * uBox) / 2.5);
  float sw = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vel.xz += vec2(sin(uTime * 1.3 + sw * 6.28), cos(uTime * 1.1 + sw * 4.0)) * 2.4;
  vel.y += sin(uTime * 2.3 + sw * 9.0) * 1.3;
  vel += (fract(aRnd.yzx * vec3(57.3, 91.1, 33.7)) - 0.5) * vec3(1.8, 1.0, 1.8);
  vec3 p = aRnd.xyz * uBox + vel * uTime;
  p.xz = mod(p.xz - uCam.xz + uBox.xz * 0.5, uBox.xz) - uBox.xz * 0.5 + uCam.xz;
  // heights crowd toward the snow: blowing snow is thickest at the ankles
  float hy = fract(p.y / uBox.y);
  p.y = uBox.y * hy * hy;
  vec3 tail = p - vel * uShutter;
  vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(tail, 1.0);
  // light: the overcast all round, a little more on the side facing up, and
  // every lamp that reaches the grain (ice sends most of it on forward)
  vec3 view = normalize(p - cameraPosition);
  vec3 lit = ${v3(DAY_AIR ?? [0, 0, 0])} * (0.82 + 0.4 * fract(aRnd.w * 91.7 + aRnd.x * 13.3));
  vec4 cA, cB, cC;
  fv_ceilings(p.xz, cA, cB, cC);
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 toL;
    vec3 e = fv_lightAt(i, p, toL);
    e *= fv_lit(i, cA, cB, cC, p.y, 0.4);
    float cosT = dot(view, toL);
    lit += e * (fv_hg(cosT, 0.7) * 0.9 + 0.08);
  }
  float dist = length(p - cameraPosition);
  vec2 sa = a.xy / max(a.w, 1e-3), sb = b.xy / max(b.w, 1e-3);
  // the camera's own movement during the exposure tilts and stretches it
  vec4 was = uPrevVP * vec4(tail, 1.0);
  if (was.w > 0.05) sb += clamp(was.xy / was.w - sb, -0.08, 0.08) * uCamSmear;
  vec3 ta = fv_undistort(sa * 0.5 + 0.5), tb = fv_undistort(sb * 0.5 + 0.5);
  float px = max(a.w, 0.1);
  float widthPx = (uSize * size) / px * uOut.y * projectionMatrix[1][1] * 0.5 * ta.z;
  // a hand's breadth from the dome a grain is far out of focus: wide and faint
  float drawW = max(widthPx, 1.5) + max(0.0, 1.0 - dist) * 30.0 * ta.z * uOut.y / ${REF_H} * uFvNear;
  float nearLens = smoothstep(1.0, 0.4, dist);
  vec2 pa = ta.xy * 2.0 - 1.0, pb = tb.xy * 2.0 - 1.0;
  float len = length((pa - pb) * 0.5 * uOut);
  // how much of a pixel the grain covers: across its width, and for the
  // share of the exposure it spends crossing it
  float cover = clamp(widthPx / drawW, 0.0, 1.0) * clamp(max(widthPx, 1.0) / max(len, 1.0), 0.0, 1.0);
  vA = max(cover, nearLens * 0.04) * smoothstep(0.2, 0.45, dist) * (1.0 - smoothstep(uFar * 0.75, uFar, dist)) * uSnow * uGain;
  vA *= step(0.0, p.y);
  // gusts drive the snow in sheets and ropes along the ground
  float sheet = fv_noise3(p * vec3(0.09, 0.3, 0.09) - uWindV * uTime * 0.09);
  vA *= 0.12 + 1.8 * smoothstep(0.35, 0.8, sheet);
  vA = min(vA, 0.85);
  vC = lit;
  vD = dist;
  vec2 d = (pa - pb) * uOut;
  vec2 dir = dot(d, d) > 1e-6 ? normalize(d) : vec2(0.0, 1.0);
  vec2 nrm = vec2(dir.y, -dir.x);
  float side = position.x;
  float along = position.y + 0.5;
  vec2 pos = mix(pb, pa, along) + nrm * side * drawW / uOut * 2.0 + dir * (along - 0.5) * drawW / uOut * 2.0;
  vU = side * 2.0;
  vL = along;
  vZ = mix(b.z / max(b.w, 1e-3), a.z / max(a.w, 1e-3), along);
  if (a.w < 0.05 || b.w < 0.05) vA = 0.0;
  gl_Position = fv_dropAt(pos, vZ);
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
${VR_FRAG}
${DROPS_FRAG}
varying float vA; varying vec3 vC; varying float vU; varying float vL; varying float vD;
void main() {
  // a soft grain stretched along its path: round ends, soft sides
  float edge = (1.0 - vU * vU) * smoothstep(0.0, 0.35, vL) * smoothstep(1.0, 0.65, vL);
  gl_FragColor = fv_flakeOver(vC, vA * edge, vD);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthTest: false, // against the scene's depth, in the shader
    depthWrite: false,
    // laid over what is behind; in the alpha, what shows between the grains
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);
  return mesh;
}

/** Blowing snow (by day): a dense deck within a few metres of the lens and a
 *  sparse one out to 16 m, beyond which the air itself is the snow (air.js
 *  MEDIA.blizzard). The same shape as buildRain's, so a headset thins it the
 *  same way (vr.js). */
export function buildSnow({ scene, uniforms, lightU, rand, quality }) {
  if (!DAY) throw new Error("buildSnow is the daylight weather (config.js DAY)");
  const low = quality === "low";
  const near = snowLayer({ scene, uniforms, lightU, rand, count: low ? 7000 : 22000, box: new THREE.Vector3(8, 4.5, 8), far: 4.5, size: 0.011 });
  const wide = snowLayer({ scene, uniforms, lightU, rand, count: low ? 5000 : 16000, box: new THREE.Vector3(32, 9, 32), far: 16, size: 0.012 });
  const meshes = [near, wide];
  return {
    meshes,
    setGain(v) {
      for (const m of meshes) m.material.uniforms.uGain.value = v;
    },
    update(camPos) {
      for (const m of meshes) m.material.uniforms.uCam.value.copy(camPos);
    },
  };
}

// ---------------------------------------------------------------- ash and embers
// Near a fire on a big scale (a volcano, a burning town, a foundry): ash
// drifting down through the air, and embers flying up off the fires. Both
// thin and small, so drawn on the picture like the rain. Ash is grey: it
// shows where a lamp or a glowing river lights it, warm from below over the
// lava. An ember is its own light: yellow off the fire, cooling to a dull red
// spark and out.

// a mote's streak on the picture, head p and tail q, w metres wide: sets
// gl_Position and the varyings the shared fragment shader reads; vA comes in
// as the mote's own share of light and leaves scaled by how much of a pixel
// it covers and how far its light is spread along the streak
const MOTE_STREAK = /* glsl */ `
varying float vA; varying vec3 vC; varying float vU; varying float vL; varying float vZ;
void fv_mote(vec3 p, vec3 q, float w, float far) {
  vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(q, 1.0);
  vec2 sa = a.xy / max(a.w, 1e-3), sb = b.xy / max(b.w, 1e-3);
  vec4 was = uPrevVP * vec4(q, 1.0);
  if (was.w > 0.05) sb += clamp(was.xy / was.w - sb, -0.08, 0.08);
  vec3 ta = fv_undistort(sa * 0.5 + 0.5), tb = fv_undistort(sb * 0.5 + 0.5);
  float dist = length(p - cameraPosition);
  float widthPx = w / max(a.w, 0.1) * uOut.y * projectionMatrix[1][1] * 0.5 * ta.z;
  float drawW = max(widthPx, 1.5) + max(0.0, 0.8 - dist) * 20.0 * ta.z * uOut.y / ${REF_H} * uFvNear;
  vA *= clamp(widthPx / drawW, 0.0, 1.0) * smoothstep(0.2, 0.45, dist) * (1.0 - smoothstep(far * 0.8, far, dist));
  vec2 pa = ta.xy * 2.0 - 1.0, pb = tb.xy * 2.0 - 1.0;
  vec2 d = (pa - pb) * uOut;
  vec2 dir = dot(d, d) > 1e-6 ? normalize(d) : vec2(0.0, 1.0);
  vec2 nrm = vec2(dir.y, -dir.x);
  float side = position.x, along = position.y + 0.5;
  vec2 pos = mix(pb, pa, along) + nrm * side * drawW / uOut * 2.0;
  vU = side * 2.0;
  vL = along;
  vZ = mix(b.z / max(b.w, 1e-3), a.z / max(a.w, 1e-3), along);
  float len = length((sa - sb) * vec2(${REF_H} * uLensA, ${REF_H}));
  vA *= clamp(3.0 / max(len, 1.0), 0.04, 1.0) * 1.6;
  if (a.w < 0.05 || b.w < 0.05) vA = 0.0;
  gl_Position = fv_dropAt(pos, vZ);
}`;
const MOTE_FRAG = /* glsl */ `
${DROPS_FRAG}
varying float vA; varying vec3 vC; varying float vU; varying float vL;
void main() {
  float edge = (1.0 - vU * vU) * smoothstep(0.0, 0.35, vL) * smoothstep(1.0, 0.65, vL);
  gl_FragColor = vec4(vC * vA * edge * fv_dropShows(), 1.0);
  ${VR_ADD}
  #include <colorspace_fragment>
}`;
function moteMesh(scene, geo, uniforms, vertexShader) {
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: MOTE_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return mesh;
}
function moteGeometry(count, attrs) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  for (const [name, size, data] of attrs) geo.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  geo.instanceCount = count;
  return geo;
}

// flakes of ash in a box round the camera, fixed in the world as it moves
function ashLayer({ scene, uniforms, lightU, rand, count, box, far, amount }) {
  const rnd = Float32Array.from({ length: count * 4 }, () => rand());
  return moteMesh(scene, moteGeometry(count, [["aRnd", 4, rnd]]), {
    ...lightU,
    uTime: uniforms.uTime,
    uWindV: uniforms.uWindV,
    uCam: { value: new THREE.Vector3() },
    uBox: { value: box },
    ...dropUniforms(uniforms),
    uShutter: { value: 1 / 30 },
    uAmount: { value: amount },
    uGain: { value: 1 },
    tCeil0: uniforms.tCeil0,
    tCeil1: uniforms.tCeil1,
    tCeil2: uniforms.tCeil2,
  }, /* glsl */ `
${LIGHT_GLSL}
${NOISE}
${SM_GLSL}
${LENS_GLSL}
${DROPS_VERT}
${RIVER_GLSL}
attribute vec4 aRnd;
uniform float uFvNear;
uniform float uTime; uniform vec3 uWindV; uniform vec3 uCam; uniform vec3 uBox; uniform vec2 uOut;
uniform float uShutter; uniform float uAmount; uniform float uGain;
uniform mat4 uPrevVP;
${MOTE_STREAK}
void main() {
  // a flake falls about as fast as a leaf, carried on the draught and
  // fluttering as it turns over
  float size = 0.4 + aRnd.w * 0.6;
  float ph = aRnd.x * 37.0 + aRnd.z * 11.0;
  vec3 vel = vec3(0.0, -(0.35 + 0.45 * size), 0.0) + uWindV * 0.9;
  vec3 p = aRnd.xyz * uBox + vel * uTime;
  p += vec3(sin(uTime * 1.3 + ph), 0.4 * sin(uTime * 2.9 + ph * 1.7), cos(uTime * 1.1 + ph * 0.6)) * 0.18;
  vec3 v = vel + vec3(cos(uTime * 1.3 + ph) * 1.3, 0.4 * 2.9 * cos(uTime * 2.9 + ph * 1.7), -sin(uTime * 1.1 + ph * 0.6) * 1.1) * 0.18;
  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  if (uBox.y > 12.0) p.y = mod(p.y, uBox.y) - 1.0;
  // lit: by the lamps that reach it, and from below by a glowing river.
  // Grey ash scatters what falls on it every way (a quarter of it back to
  // the camera's side, on the whole); a flake turning over glints now and then
  vec3 lit = vec3(0.0);
  vec4 cA, cB, cC;
  fv_ceilings(p.xz, cA, cB, cC);
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 toL;
    vec3 e = fv_lightAt(i, p, toL);
    lit += e * fv_lit(i, cA, cB, cC, p.y, 0.4);
  }
${RIVER_GLSL ? "  { vec3 ld; float flu; lit += fv_riverLight(p, ld, flu); }" : ""}
  float turn = 0.5 + 0.5 * sin(uTime * (3.0 + 4.0 * aRnd.y) + ph);
  vC = lit * (0.3 / 3.14159) * (0.6 + 1.4 * turn * turn) * uGain;
  vA = uAmount * step(0.0, p.y);
  fv_mote(p, p - v * uShutter, 0.004 * size, ${far.toFixed(1)});
}`);
}

/**
 * Embers flying up off fires. sources: [{ at: [x, y, z], size: [sx, sy, sz]
 * (half sizes of the box they leave from), count, rise: metres a second off
 * the fire, life: seconds before they go out, hot: how bright, 1 a wood fire }].
 * Each ember leaves from a new spot in its box every time it goes round.
 */
function emberLayer({ scene, uniforms, rand, sources }) {
  const count = sources.reduce((a, s) => a + s.count, 0);
  const o = new Float32Array(count * 3), sz = new Float32Array(count * 3), pr = new Float32Array(count * 4), hot = new Float32Array(count);
  let k = 0;
  for (const s of sources)
    for (let i = 0; i < s.count; i++, k++) {
      o.set(s.at, k * 3);
      sz.set(s.size ?? [0.2, 0.05, 0.2], k * 3);
      const life = (s.life ?? 2.5) * (0.6 + 0.8 * rand());
      pr.set([life, (s.rise ?? 1.6) * (0.6 + 0.8 * rand()), rand(), rand() * 100], k * 4);
      hot[k] = (s.hot ?? 1) * (0.4 + 1.2 * rand() ** 2);
    }
  return moteMesh(scene, moteGeometry(count, [["aO", 3, o], ["aS", 3, sz], ["aP", 4, pr], ["aH", 1, hot]]), {
    uTime: uniforms.uTime,
    uWindV: uniforms.uWindV,
    ...dropUniforms(uniforms),
    uShutter: { value: 1 / 30 },
    uGain: { value: 1 },
  }, /* glsl */ `
${LENS_GLSL}
${DROPS_VERT}
attribute vec3 aO; attribute vec3 aS; attribute vec4 aP; attribute float aH;
uniform float uFvNear;
uniform float uTime; uniform vec3 uWindV; uniform vec2 uOut;
uniform float uShutter; uniform float uGain;
uniform mat4 uPrevVP;
${MOTE_STREAK}
void main() {
  float life = aP.x, rise = aP.y;
  float cyc = uTime / life + aP.z, k = floor(cyc), age = fract(cyc) * life;
  vec3 h = fract(sin(vec3(k, k + 1.7, k + 3.1) * 12.9898 + aP.w * 78.233) * 43758.5453);
  vec3 o = aO + (h * 2.0 - 1.0) * aS;
  // off the fire on the hot air, slowing as it leaves the plume; the draught
  // carries it, and the eddies swing it about
  float tau = 1.1;
  float up = rise * tau * (1.0 - exp(-age / tau));
  float sw = 0.35 + 0.25 * h.z;
  vec3 p = o + vec3(0.0, up, 0.0) + uWindV * 0.45 * age + vec3(sin(age * 2.1 + h.x * 6.28) - sin(h.x * 6.28), 0.0, cos(age * 1.7 + h.y * 6.28) - cos(h.y * 6.28)) * sw;
  vec3 v = vec3(0.0, rise * exp(-age / tau), 0.0) + uWindV * 0.45 + vec3(2.1 * cos(age * 2.1 + h.x * 6.28), 0.0, -1.7 * sin(age * 1.7 + h.y * 6.28)) * sw;
  // hot off the fire, cooling: orange, a dull red, out (black-body colours in
  // linear light: 1, 0.5, 0.14 is a pale peach on the picture)
  float heat = exp(-age / (life * 0.5));
  vec3 col = mix(vec3(1.0, 0.05, 0.0), vec3(1.0, 0.26, 0.02), heat);
  vC = col * heat * aH * 900.0 * uGain;
  vA = smoothstep(0.0, 0.08, age) * smoothstep(life, life * 0.75, age);
  fv_mote(p, p - v * uShutter, 0.0015, 45.0);
}`);
}

/** Ash in the air (WEATHER.ash: 1 is a steady fall, as under a smoking
 *  mountain) and embers off the place's fires (place.embers, emberLayer).
 *  The same shape as buildRain's, so a headset thins it the same way. */
export function buildCinders({ scene, uniforms, lightU, rand, quality, ash = 0, embers = [] }) {
  const low = quality === "low", meshes = [];
  if (ash > 0) {
    meshes.push(ashLayer({ scene, uniforms, lightU, rand, count: low ? 2500 : 7000, box: new THREE.Vector3(9, 7, 9), far: 5, amount: ash }));
    meshes.push(ashLayer({ scene, uniforms, lightU, rand, count: low ? 3000 : 9000, box: new THREE.Vector3(34, 22, 34), far: 17, amount: ash }));
  }
  const ashCount = meshes.length;
  if (embers.length) meshes.push(emberLayer({ scene, uniforms, rand, sources: embers }));
  return {
    meshes,
    setGain(v) {
      for (const m of meshes) m.material.uniforms.uGain.value = v;
    },
    update(camPos) {
      for (let i = 0; i < ashCount; i++) meshes[i].material.uniforms.uCam.value.copy(camPos);
    },
  };
}
