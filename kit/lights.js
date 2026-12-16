// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Every lamp that lights the place, in physical units (candela at the peak of
// its beam). The one list feeds three.js, the rain streaks, the light in the
// air and the baked shadows, so rain only shows where a lamp actually shines
// and a shadow on a wall lines up with the shaft in the air beside it.
import * as THREE from "three";
import { WORLD } from "./config.js";
import { NOISE, VR_VERT, VR_VERT_END, VR_FRAG, VR_LIGHT, VR_ADD } from "./glsl.js";

/** The custom shaders loop over this many lamps. */
export const MAX_VOL_LIGHTS = 12;
/** The baked ground map holds this many (shadows.js): the list's limit. */
export const MAX_LIGHTS = 10;

// What a fitting throws: a plain cone, a pattern of pools from a head that
// points straight down (one texture shared by every such head), or a
// rectangular beam that is wider across the way it points.
const THROW = { cone: 0, pools: 1, beam: 2 };

const v3 = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]));
const rgb = (c) => (c.isColor ? c.clone() : new THREE.Color(c[0], c[1], c[2]));

/**
 * Describe the lamps. Each one of `lamps`:
 *   pos, aim   [x, y, z] in metres
 *   color      linear RGB, as [r, g, b] or a THREE.Color
 *   cd         candela at the beam's peak (engine.js candelaFor says what a
 *              height and a lux figure need)
 *   angle      half angle of its cone in radians, penumbra 0..1 as three.js has it
 *   head       radius of the lit head in metres: how soft its shadows are
 *   throw      "cone" (default), "pools" or "beam"
 *   flicker    0..1: a flame, not a lamp. Its light swells and gutters by up
 *              to this share of cd, its own way for each lamp, a function of
 *              the clock alone so a captured frame always repeats (0.2: a
 *              fire basket; 0.1: a forge's bed of coals under a blast). The
 *              light baked into the air keeps the mean: a flicker shows on
 *              what it lights and in its glare
 *   air        0..1: what its light counts for in the air (default 1). A
 *              lamp that stands for a fire or an engine lights its own gas
 *              and what stands near; in thick air its full strength would
 *              veil the whole sky over the place
 *   glare      false: no glow drawn at its head. For a lamp that stands for
 *              something with a shape of its own (a flame, a plume, a screen)
 *   mount      how far from the lamp its own fitting and support reach, in
 *              metres: nothing nearer casts a real shadow. The lamp is a
 *              point, and a point inside a pole's column or tight against a
 *              bracket throws that part over half the yard. Default: half the
 *              height for a head that points straight down (the column runs
 *              the whole way under it), else a tenth of it; never under 0.3.
 *   move       (t) => { pos, aim, gain }: a lamp that moves (headlights sweeping
 *              past, a lantern swinging, a beacon turning, an engine that
 *              burns for a while: gain 0 is off, 1 full, default 1), where it is at
 *              clock time t, a function of the clock alone so a captured
 *              frame repeats. pos and aim are where it is at t = 0. It has
 *              no baked shadow and is not in the light baked into the air:
 *              it always holds a real shadow map, redrawn every frame, and
 *              its beam in the air is worked out as the picture is drawn
 *              (post.js, at most MOVERS of them). A "cone" or a "beam".
 * The list is kept in the order given; at most MAX_LIGHTS.
 */
export function lightList(lamps) {
  if (lamps.length > MAX_LIGHTS) throw new Error(`the light list holds ${MAX_LIGHTS} lamps: make the rest lit glass with no light of its own (materials.js lampMaterial)`);
  return lamps.map((l) => {
    const throwKind = l.throw ?? "cone";
    if (!(throwKind in THROW)) throw new Error(`unknown throw "${throwKind}"`);
    const pos = v3(l.pos), aim = v3(l.aim);
    if (throwKind === "pools" && Math.hypot(aim.x - pos.x, aim.z - pos.z) > 0.02 * Math.abs(aim.y - pos.y)) throw new Error('a "pools" head points straight down');
    const mount = Math.max(0.3, l.mount ?? pos.y * (throwKind === "pools" ? 0.5 : 0.1));
    if (l.move && throwKind === "pools") throw new Error('a lamp that moves is a "cone" or a "beam"');
    return { pos, aim, color: rgb(l.color), cd: l.cd, angle: l.angle ?? 1.0, penumbra: l.penumbra ?? 0.6, head: l.head ?? 0.5, throw: throwKind, mount, flicker: Math.max(0, Math.min(1, l.flicker ?? 0)), move: typeof l.move === "function" ? l.move : null, air: Math.max(0, Math.min(1, l.air ?? 1)), glare: l.glare !== false };
  }).map((info, i, all) => {
    if (info.move && all.slice(0, i).filter((o) => o.move).length >= MOVERS) throw new Error(`at most ${MOVERS} lamps move`);
    return info;
  });
}

/** How many lamps may move (their beams in the air are marched as the picture is drawn). */
export const MOVERS = 2;

// The pattern of a "pools" head, drawn once into a texture every shader reads
// the same way (the standard materials, the rain, the air), so the pools line
// up. A light map per three.js spot would cost a texture unit each, and ten
// of them take a shader past the sixteen units Apple and most phone GPUs
// allow. Texel (i, j) of a straight-down head maps to world direction (-u, v).
const cookieCache = new Map();
function cookie(tanHalf, pattern) {
  const key = tanHalf.toFixed(4);
  if (cookieCache.has(key)) return cookieCache.get(key);
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const qx = ((i + 0.5) / N) * 2 - 1, qy = ((j + 0.5) / N) * 2 - 1;
      const th = Math.atan(Math.hypot(qx, qy) * tanHalf);
      const az = Math.atan2(qy, -qx);
      const b = Math.round(Math.max(0, Math.min(1, pattern(th, az))) * 255);
      const o = (j * N + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = b;
      data[o + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  // the pattern is smooth (pools metres across), so it needs no mip chain
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cookieCache.set(key, tex);
  return tex;
}

/**
 * A ready-made pattern for a head that carries several floods: `aims` is
 * where each points, as [azimuth (world x toward z), angle from straight
 * down]. Every flood throws its own elongated pool, so the ground gets bright
 * patches with dimmer gaps between them, as it does under real high masts and
 * multi-head poles. Returns pattern(th, az) for lightUniforms.
 */
export function poolsPattern(aims, { spill = 0.32, pool = 0.62, across = 0.13, along = 0.11, floor = 0.045 } = {}) {
  return (th, az) => {
    let v = spill * Math.exp(-Math.pow(th / 0.3, 2)); // spill straight down from the head
    for (const [a, t] of aims) {
      let da = az - a;
      da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
      // a flood beam is narrower across than along: the pool stretches away
      const dx = (da * Math.sin(Math.max(th, 0.2))) / across, dy = (th - t) / along;
      v += pool * Math.exp(-(dx * dx + dy * dy));
    }
    return Math.min(1, floor + v);
  };
}

/**
 * Create the three.js lights: a fixed pool of shadow-casting spot lights
 * that follow the visitor (always the lamps that matter most where they
 * stand) and plain spot lights for the rest, so the shader never recompiles
 * when the pool moves. `channels` is filled with the lamp each light slot
 * carries, which is how the shaders find that lamp's baked shadow.
 * ambient: the little light that comes from everywhere (a lit sky, a city).
 */
/** How bright a flame is at time t against its mean (lamp i's own beat):
 *  a slow swell, a quicker waver and a flutter, never past 1 +- a. */
export function flameAt(t, i, a) {
  const k = i * 1.618;
  const w = 0.42 * Math.sin(t * 2.3 + k) * Math.sin(t * 0.71 + k * 2.1) + 0.3 * Math.sin(t * 7.9 + k * 3.3) + 0.18 * Math.sin(t * 13.7 + k * 0.6) + 0.1 * Math.sin(t * 23.3 + k * 5.1);
  return 1 + a * w;
}

export function buildLights({ scene, list, quality, channels, ambient = {} }) {
  // a light slot past the lamps is a light the scene adds of its own (a
  // headlamp): it carries no lamp, so no pattern and no baked shadow
  if (channels) channels.fill(-1, list.length);
  const shadowCount = Math.min(list.length, quality === "low" ? 1 : 3);
  const mapSize = quality === "low" ? 1024 : 2048;
  const reach = Math.hypot(WORLD.shadows.w, WORLD.shadows.d);
  const lights = list.map((info, i) => {
    // no light map on the spots: the materials draw the patterns themselves
    // from one shared texture (shadows.js)
    const l = new THREE.SpotLight(0xffffff, 1, 0, 1, 0.5, 2);
    l.shadow.focus = 1;
    l.castShadow = i < shadowCount;
    if (l.castShadow) {
      l.shadow.mapSize.set(mapSize, mapSize);
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.04;
      l.shadow.radius = 2.5;
    }
    scene.add(l, l.target);
    return l;
  });
  const hemi = new THREE.HemisphereLight(rgb(ambient.sky ?? [0.6, 0.38, 0.24]), rgb(ambient.ground ?? [0.04, 0.035, 0.03]), ambient.strength ?? 0.04);
  scene.add(hemi);
  const flash = new THREE.DirectionalLight(new THREE.Color(0.75, 0.82, 1.0), 0);
  flash.position.set(-60, 120, -140);
  scene.add(flash, flash.target);

  const flames = list.some((l) => l.flicker > 0), moving = list.some((l) => l.move);
  // the ranking's working space, made once: in a headset the lamps are
  // ranked every frame, and a frame makes nothing
  let assigned = [];
  const next = list.map((_, i) => i), weight = new Float64Array(list.length);
  // a stretch of `next` put in the list's order (an insertion sort: ten lamps at most)
  const ascend = (from, to) => {
    for (let i = from + 1; i < to; i++) {
      const v = next[i];
      let j = i - 1;
      for (; j >= from && next[j] > v; j--) next[j + 1] = next[j];
      next[j + 1] = v;
    }
  };
  const apply = (light, info) => {
    light.position.copy(info.pos);
    light.target.position.copy(info.aim);
    light.target.updateMatrixWorld();
    light.color.copy(info.color);
    light.intensity = info.cd * (info.gain ?? 1);
    light.angle = info.angle;
    light.penumbra = info.penumbra;
    light.shadow.camera.near = info.mount;
    light.shadow.camera.far = reach;
  };
  return {
    lights,
    hemi,
    flash,
    /** Re-rank the lamps by how much they matter at the visitor's position.
     *  Returns true when the shadow pool changed (shadow maps then redraw). */
    update(camPos) {
      // the lamps by how much they matter here, most first (ties keep the
      // list's order); then the ones that cast shadows, and the rest, each
      // in the list's order
      for (let i = 0; i < list.length; i++) {
        const info = list[i];
        // (a lamp that moves always holds a shadow map: it has no baked one)
        weight[i] = info.move ? Infinity : info.cd / (info.pos.distanceToSquared(camPos) + info.pos.y * info.pos.y * 0.33);
        next[i] = i;
      }
      for (let i = 1; i < next.length; i++) {
        const v = next[i];
        let j = i - 1;
        for (; j >= 0 && weight[next[j]] < weight[v]; j--) next[j + 1] = next[j];
        next[j + 1] = v;
      }
      ascend(0, shadowCount);
      ascend(shadowCount, next.length);
      let changed = assigned.length !== next.length;
      for (let k = 0; k < next.length && !changed; k++) changed = next[k] !== assigned[k];
      if (changed) {
        next.forEach((ix, k) => {
          apply(lights[k], list[ix]);
          if (channels) channels[k] = ix;
        });
        assigned = next.slice();
      }
      return changed;
    },
    shadowCount,
    /** What the clock does to the lamps at time t: the flames' flicker (the
     *  lights carrying a lamp that flickers, and that lamp's colour in the
     *  custom shaders' uniforms, lightU from lightUniforms, so its glare goes
     *  with it), and the lamps that move, everywhere they are read. Returns
     *  true when a shadow map has to be drawn again. */
    flicker(t, lightU) {
      let redraw = false;
      if (moving) {
        for (let i = 0; i < list.length; i++) {
          const info = list[i];
          if (!info.move) continue;
          const at = info.move(t);
          info.pos.set(at.pos[0], at.pos[1], at.pos[2]);
          info.aim.set(at.aim[0], at.aim[1], at.aim[2]);
          info.gain = Math.max(0, at.gain ?? 1);
          if (lightU && i < lightU.uLPos.value.length) {
            lightU.uLPos.value[i].copy(info.pos);
            lightU.uLDir.value[i].subVectors(info.aim, info.pos).normalize();
            lightU.uLCol.value[i].set(info.color.r, info.color.g, info.color.b).multiplyScalar(info.cd * info.gain);
          }
          const k = assigned.indexOf(i);
          if (k >= 0) {
            apply(lights[k], info);
            if (k < shadowCount) lights[k].shadow.needsUpdate = redraw = true;
          }
        }
      }
      if (!flames) return redraw;
      // (a flame the place has not lit yet, or is letting die: its `gain`, 0 to 1, set by the place in update through rig.lamps)
      for (let k = 0; k < assigned.length; k++) {
        const ix = assigned[k], info = list[ix];
        if (info.flicker > 0) lights[k].intensity = info.cd * (info.gain ?? 1) * flameAt(t, ix, info.flicker);
      }
      const col = lightU?.uLCol.value;
      if (col) for (let i = 0; i < Math.min(list.length, col.length); i++) if (list[i].flicker > 0) col[i].set(list[i].color.r, list[i].color.g, list[i].color.b).multiplyScalar(list[i].cd * (list[i].gain ?? 1) * flameAt(t, i, list[i].flicker));
      return redraw;
    },
  };
}

/**
 * Uniform arrays for the custom shaders. `shared` is the rig's uniform set:
 * the pattern texture and each lamp's throw go into it too, for the standard
 * materials (shadows.js). pattern(th, az): what a "pools" head throws toward
 * angle th from straight down and azimuth az (see poolsPattern).
 */
export function lightUniforms(list, shared, pattern = poolsPattern([])) {
  const n = Math.min(MAX_VOL_LIGHTS, list.length);
  const pos = [], dir = [], col = [], cone = [], kind = shared.uLKind.value;
  for (let i = 0; i < MAX_VOL_LIGHTS; i++) {
    const l = list[Math.min(i, list.length - 1)];
    pos.push(l.pos.clone());
    dir.push(new THREE.Vector3().subVectors(l.aim, l.pos).normalize());
    col.push(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(i < n ? l.cd : 0));
    const outer = Math.cos(l.angle), inner = Math.cos(l.angle * (1 - l.penumbra));
    cone.push(new THREE.Vector2(outer, inner));
    kind[i] = THROW[l.throw];
  }
  const pools = list.find((l) => l.throw === "pools");
  const tan = Math.tan(pools ? pools.angle : 1);
  shared.tCookie.value = cookie(tan, pattern);
  shared.uCookieTan.value = tan;
  return {
    tCookie: shared.tCookie,
    uCookieTan: shared.uCookieTan,
    uLKind: shared.uLKind,
    uLCount: { value: n },
    uLPos: { value: pos },
    uLDir: { value: dir },
    uLCol: { value: col },
    uLCone: { value: cone },
  };
}

/** What a fitting throws, for any shader (needs uLKind from its own block). */
export const COOKIE_GLSL = /* glsl */ `
uniform sampler2D tCookie; uniform float uCookieTan;
// The share of its peak a fitting sends along v (from the lamp to the
// surface). f is the way the lamp points, coneCos the cosine of its cone.
float fv_cookie(float kind, vec3 v, vec3 f, float coneCos) {
  if (kind < 0.5) return 1.0;
  if (kind < 1.5) {
    // a head pointing straight down: its pattern, from the shared texture
    // (texel (u, v) lies toward world (-x, z))
    vec2 q = vec2(-v.x, v.z) / max(-v.y, 0.05) / uCookieTan;
    return textureLod(tCookie, q * 0.5 + 0.5, 0.0).r;
  }
  // a rectangular beam, wider across the way it points than up and down it
  // (for one that points straight down: wider along x)
  vec3 r = abs(f.y) > 0.999 ? vec3(1.0, 0.0, 0.0) : normalize(cross(f, vec3(0.0, 1.0, 0.0)));
  vec3 u = cross(r, f);
  float tanA = sqrt(max(1.0 - coneCos * coneCos, 0.0)) / max(coneCos, 1e-3);
  vec2 q = vec2(dot(v, r), dot(v, u)) / max(dot(v, f), 1e-3) / tanA;
  return 0.15 + 0.85 * exp(-(q.x * q.x * 1.6 + q.y * q.y * 3.2));
}
`;

export const LIGHT_GLSL = /* glsl */ `
#define FV_MAXL ${MAX_VOL_LIGHTS}
uniform int uLCount;
uniform vec3 uLPos[FV_MAXL];
uniform vec3 uLDir[FV_MAXL];
uniform vec3 uLCol[FV_MAXL];
uniform vec2 uLCone[FV_MAXL];
uniform float uLKind[FV_MAXL];
${COOKIE_GLSL}
// irradiance-like term from lamp i at point p, and the direction to it
vec3 fv_lightAt(int i, vec3 p, out vec3 toL) {
  vec3 d = uLPos[i] - p;
  float d2 = max(dot(d, d), 1.0);
  toL = d * inversesqrt(d2);
  float c = dot(-toL, uLDir[i]);
  float spot = smoothstep(uLCone[i].x, uLCone[i].y, c);
  // the same pattern the standard materials draw, looked up the same way
  if (spot > 0.0 && uLKind[i] > 0.5) spot *= fv_cookie(uLKind[i], -toL, uLDir[i], uLCone[i].x);
  return uLCol[i] * spot / d2;
}
float fv_hg(float cosT, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-4), 1.5));
}
`;

// ---------------------------------------------------------------- glare
// The glare of each lamp head as the camera sees it. A flood is blinding
// from inside its beam and only a dull lens from outside it, so each head
// gets a soft camera-facing glow whose strength is the lamp's own pattern
// (cone and throw) toward the camera. Standing in a pool, the head above
// blazes and smears into bloom and stars; walking out of it, it dims. In the
// ground mirror the same rule gives the right brightness to each reflection.
export function buildGlare({ scene, lightU, list, tFvAir, uFvProjInv = { value: new THREE.Matrix4() } }) {
  const count = Math.min(list.length, MAX_VOL_LIGHTS);
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const ix = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    ix[i * 2] = i;
    ix[i * 2 + 1] = list[i].glare === false ? -1 : list[i].head * 1.6; // the glow's size, from the head's (under 0: none)
  }
  geo.setAttribute("aLight", new THREE.InstancedBufferAttribute(ix, 2));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...lightU, uGain: { value: 0.16 }, tFvAir, uFvProjInv },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${VR_VERT}
attribute vec2 aLight;
uniform float uGain;
varying vec2 vQ; varying vec3 vC;
void main() {
  int i = int(aLight.x + 0.5);
  vQ = vec2(0.0);
  vC = vec3(0.0);
  if (aLight.y < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 c = uLPos[i];
  vec3 d = c - cameraPosition;
  // never smaller than a few pixels: a glow under a pixel wide would flash
  // as the frames shift (its light is the same, spread over the larger disc)
  float size = max(aLight.y, length(d) * 0.012);
  // intensity toward the camera, without the distance falloff (the sprite's
  // size in the image already shrinks with distance)
  vec3 toL;
  vec3 e = fv_lightAt(i, cameraPosition, toL);
  vC = e * max(dot(d, d), 1.0) * uGain / (size * size);
  // pulled a little toward the camera so the head's own housing never hides it
  vec3 p = c - normalize(d) * size * 0.4;
  vec3 view = normalize(p - cameraPosition);
  vec3 right = normalize(cross(view, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, view);
  p += (right * position.x + up * position.y) * size;
  vQ = position.xy * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ; varying vec3 vC;
${VR_FRAG}
void main() {
  float r2 = dot(vQ, vQ);
  float g = exp(-r2 * 9.0) + 0.06 * exp(-r2 * 2.2);
  g *= 1.0 - smoothstep(0.8, 1.0, r2);
  // (alpha stays as it was: the scene's alpha counts lit glass, see post.js)
  gl_FragColor = vec4(vC * g, 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return { mesh };
}

/**
 * Open fires (a fire basket, a brazier, a forge's coals): the flames over
 * each, marched through a box over the fire in the fragment shader, all in
 * one draw. fires: [{ x, y, z (the top of the bed), r (its radius), h (how
 * tall the flames stand) }]. A flame is light and nothing else: it adds to
 * what is behind it. Its body rises in tongues off the bed, licked up by the
 * turbulence (noise carried upward faster than the flame climbs), leans a
 * little with the wind, and cools from a yellow-white root through orange to
 * a dull red where its tips tear off. Its brightness (PLACE.flames) is set
 * apart from its lamp's: a few hundred cd/m2 already blows its root to white
 * on a camera exposed for the stone it lights, while the lamp of a basket of
 * burning logs is a few hundred candela (at tens, a candle's worth, a yard of
 * them was a black hole under walls a lava moat lit).
 */
export function buildFlames({ scene, uniforms, fires, radiance = 420 }) {
  if (!fires?.length) return null;
  const parts = fires.map((f, i) => {
    const w = f.r * 2.6, hh = f.h * 1.35;
    const g = new THREE.BoxGeometry(w, hh, w);
    g.translate(f.x, f.y + hh / 2 - 0.02, f.z);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      a.set([f.x, f.y, f.z, f.r], k * 4);
      b.set([f.h, i * 7.31 + 1.7, w / 2, hh], k * 4);
    }
    g.setAttribute("aFire", new THREE.BufferAttribute(a, 4));
    g.setAttribute("aFire2", new THREE.BufferAttribute(b, 4));
    return g;
  });
  const geo = mergeBoxes(parts);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uWind: uniforms.uWind, uRad: { value: radiance }, tFvAir: uniforms.tFvAir, uFvProjInv: uniforms.uFvProjInv },
    vertexShader: /* glsl */ `
${VR_VERT}
attribute vec4 aFire; attribute vec4 aFire2;
varying vec3 vWp; varying vec4 vF; varying vec4 vF2;
void main() {
  vF = aFire; vF2 = aFire2;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWp = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
${NOISE}
${VR_FRAG}
uniform float uTime; uniform vec2 uWind; uniform float uRad;
varying vec3 vWp; varying vec4 vF; varying vec4 vF2;
float fl_n(vec3 p) { return fv_noise3(p) * 0.65 + fv_noise3(p * 2.1 + 7.3) * 0.35; }
void main() {
  vec3 base = vF.xyz; float r = vF.w, h = vF2.x, seed = vF2.y, hw = vF2.z, hh = vF2.w;
  vec3 ro = cameraPosition, rd = normalize(vWp - cameraPosition);
  // where the sight line runs through this fire's box
  vec3 bmin = base + vec3(-hw, -0.02, -hw), bmax = base + vec3(hw, hh - 0.02, hw);
  vec3 inv = 1.0 / rd, ta = (bmin - ro) * inv, tb = (bmax - ro) * inv;
  vec3 t0v = min(ta, tb), t1v = max(ta, tb);
  float t0 = max(max(max(t0v.x, t0v.y), t0v.z), 0.0), t1 = min(min(t1v.x, t1v.y), t1v.z);
  if (t1 <= t0) discard;
  const int N = 14;
  float dt = (t1 - t0) / float(N);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.31);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < N; k++) {
    vec3 p = ro + rd * (t0 + (float(k) + j) * dt) - base;
    float y = p.y / h;
    if (y < -0.02 || y > 1.3) continue;
    // the wind leans it, the turbulence licks it up in tongues
    p.xz -= uWind * 0.12 * y * y * h;
    vec3 q = vec3(p.x / r * 1.6, p.y / h * 2.2 - uTime * 2.6, p.z / r * 1.6) + seed;
    float n = fl_n(q);
    float m = fv_noise3(vec3(p.x / r * 3.0, p.y / h * 4.0 - uTime * 4.1, p.z / r * 3.0) + seed * 1.7);
    p.xz += (vec2(fv_noise3(q * 0.7 + 3.1), fv_noise3(q * 0.7 + 9.4)) - 0.5) * r * 0.9 * y;
    float d = length(p.xz) / r;
    float w = pow(max(1.0 - y, 0.0), 0.55) * (0.95 - 0.1 * sin(y * 9.0 + seed));
    float body = w - d + (n - 0.5) * 0.9 * (0.25 + y) + (m - 0.5) * 0.25;
    float dens = smoothstep(0.0, 0.18, body) * smoothstep(-0.02, 0.06, y);
    // hottest low and in the middle; the tips torn off and cooling
    float T = clamp((1.0 - y * 0.9) * (0.55 + 0.6 * smoothstep(0.0, 0.5, body)) * (0.7 + 0.5 * n), 0.0, 1.0);
    vec3 col = mix(vec3(0.9, 0.12, 0.015), vec3(1.0, 0.42, 0.08), smoothstep(0.15, 0.5, T));
    col = mix(col, vec3(1.0, 0.78, 0.42), smoothstep(0.55, 0.95, T));
    sum += col * dens * (0.25 + 1.6 * T * T) * dt / max(r, 0.05);
  }
  gl_FragColor = vec4(sum * uRad, 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = "flames";
  scene.add(mesh);
  return { mesh };
}

// boxes with the same attributes, as one geometry
function mergeBoxes(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "aFire", "aFire2"]) {
    const size = list[0].attributes[name].itemSize, n = list.reduce((a, g) => a + g.attributes[name].count, 0);
    const arr = new Float32Array(n * size);
    let at = 0;
    for (const g of list) (arr.set(g.attributes[name].array, at), (at += g.attributes[name].array.length));
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const idx = [];
  let base = 0;
  for (const g of list) {
    for (const i of g.index.array) idx.push(i + base);
    base += g.attributes.position.count;
  }
  out.setIndex(idx);
  return out;
}
