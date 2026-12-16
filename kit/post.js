// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The camera: everything between the scene and the screen. A small-sensor
// waterproof action cam strapped to a chest, at night: light scattered by
// the air in the lamps' cones, bloom and veiling glare from water on the
// lens, auto-exposure that lags behind, wide-angle barrel distortion,
// droplets on the dome, sharpening halos, noise that rises with gain and
// noise reduction smearing the shadows. What the device is like is set in
// config.js (BODY); this file is how it is drawn.
//
// The lens draws the middle of the picture about twice the size of the scene
// behind it, so a scene drawn once per frame is soft and stepped exactly
// where people look. Instead each frame's scene is drawn shifted by part of
// a pixel, and the picture is built up from the last several frames on the
// lens's own side (the "resolve" pass below): edges come out smooth, and the
// middle gains the detail the shifted frames hold between them.
import * as THREE from "three";
import { NOISE, LENS_GLSL, AIR_AT } from "./glsl.js";
import { LENS_K, shakeOffsets, MIDDLE, PICTURE, middleDrawing, narrowed } from "./engine.js";
import { captureMode } from "../_shared/stage.js";
import { BODY, WEATHER, DAY } from "./config.js";
import { LIGHT_GLSL } from "./lights.js";
import { HM_GLSL, SUN_AIR_GLSL } from "./shadows.js";
import { AIR_GLSL, airLodBias, MEDIA } from "./air.js";
import { DAY_AIR, DAY_SNOW, SUN } from "./sky.js";

const f = (v) => Number(v).toFixed(4);
// the grey the meter pulls a frame toward, the tone curve's lift and white,
// as GLSL constants
const KEY = `log2(${f(BODY.key)})`, LIFT = f(BODY.lift), WHITE = f(BODY.white);
// the most the camera stops down: a floodlit night needs eight stops under
// the meter's grey, an overcast day on snow nearer fourteen, a sunny one
// sixteen (sunlit paving is some 5,000 cd/m2)
// (BODY.evMin: a camera that cannot stop down that far. A small fixed-aperture
// camera runs out of shutter two or three stops under a sunlit street, and
// whatever is brighter than that burns out for as long as it lasts)
const EV_MIN = BODY.evMin ?? (SUN ? -17 : DAY ? -14 : -8), EVMIN = f(EV_MIN);
// the most it opens up (BODY.evMax, in stops: the picture is the scene's
// cd/m2 times 2^ev): where a small camera runs out of gain. A
// lit place never gets there. With nothing lit but starlight it decides what
// is seen: the forest's headlamp switched off opened the gain eight stops
// over two seconds until the dark trees showed, which no real camera does
// (with the lamp off, a starlit forest floor must stay black)
// (lookdev: ?evmax= tries another)
const EV_ASK = typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("evmax") ?? "";
const EV_MAX = EV_ASK !== "" && Number.isFinite(Number(EV_ASK)) ? Number(EV_ASK) : BODY.evMax ?? 5.5, EVMAX = f(EV_MAX);
// How the meter averages (BODY.meter, 0 to 1). 0: the log of each pixel,
// averaged, which holds a town's lamps and their dark gaps both in view. 1:
// the plain average, as a small camera's own meter does, which a frame that
// is mostly black (a headlamp on a moonless night) needs: a log average
// counts every black pixel as a long way down and opens the gain until the
// one lit patch burns out.
const MEAN = f(BODY.meter ?? 0);
// the night-vision monocular, where the body has one (main.js switches it)
const NVG = BODY.nvg ?? null;
// The glow's first level weighs down what is far over white (a lamp's glass,
// a glint), so one such pixel cannot swamp the levels below it: a pixel at
// 1/KARIS counts for half. At night that is a lamp; by day an overcast
// snowfield is already a few hundred, and the same weight would dim the whole
// glow, which then shows as dark beads on the dome. So by day it starts well
// above the white.
const KARIS = SUN ? "0.000002" : DAY ? "0.00003125" : "0.002"; // (by day 64 times further up; in sunlight, where sunlit paint is 20,000, a thousand)

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const SAFE = /* glsl */ `
vec3 fv_safe(vec3 c) {
  // NaN and Inf never get past a pass (a single bad pixel blooms into a
  // black or white screen otherwise)
  c = (any(isnan(c)) || any(isinf(c))) ? vec3(0.0) : c;
  return clamp(c, 0.0, 60000.0);
}`;

// The dome by day in snow. Returns refraction offset (xy), coverage of
// liquid beads (z) and of what is frozen on the dome (w). Snow that hits the
// middle of the dome melts (the camera warms it) into the same soft beads as
// at night; toward the windward rim, which the wind keeps colder, half the
// beads frost over white a few seconds after they land, and dry snow packs
// into a crust along the rim, thickest in the lower corner where the dome
// meets the housing. A stretch of crust builds for a minute or so and then
// a gust takes it. Dry snow that hits the open middle at this wind bounces
// off, so the middle stays clear of it. All of it is a centimetre from the
// lens, so soft.
const LENS_SNOW = /* glsl */ `
${NOISE}
uniform float uAspect; uniform float uTime; uniform float uWetLens; uniform float uSnowLens;
varying vec2 vUv;
vec4 fv_lensWater(vec2 uv, float t) {
  vec2 aspect = vec2(uAspect, 1.0);
  vec4 acc = vec4(0.0);
  float frost = 0.0;
  // the wind comes from the left of the walk: the left of the dome is its
  // windward, colder side
  float cold = 1.0 - smoothstep(0.05, 0.7, uv.x);
  for (int layer = 0; layer < 2; layer++) {
    float sc = layer == 0 ? 3.2 : 6.5;
    vec2 p = uv * aspect * sc;
    vec2 cell = floor(p);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = fv_hash22(c + float(layer) * 31.0);
      float rate = 0.08 + h.y * 0.12;
      float gen = floor(t * rate + h.x);
      float life = fract(t * rate + h.x);
      vec2 h2 = fv_hash22(c * 1.37 + gen * 7.1);
      vec2 h3 = fv_hash22(c * 2.31 + gen * 3.7 + float(layer) * 5.0);
      // the wind throws snow at the top and the windward side of the dome
      float present = step(mix(0.86, 0.55, max(uv.y, cold * 0.8)), h2.x);
      // near the cold rim a bead freezes a few seconds after it lands
      float frozen = step(h3.x, mix(0.05, 0.6, cold)) * smoothstep(0.2, 0.45, life);
      float r = (0.06 + h2.y * h2.y * h2.y * h2.y * 0.16) * (layer == 0 ? 1.0 : 0.6) * smoothstep(0.0, 0.2, life) * (1.0 + 0.4 * step(h3.x, mix(0.05, 0.6, cold)));
      vec2 center = c + 0.15 + h2 * 0.7;
      vec2 d = p - center;
      // a frozen bead is a crust of ice crystals: its edge is ragged
      float rag = 1.0 + frozen * 0.35 * (fv_noise(d / max(r, 1e-3) * 2.5 + h3 * 9.0) - 0.5);
      float rr = length(d) / max(r * rag, 1e-3);
      float m = (1.0 - smoothstep(0.05, 1.0, rr)) * present * (1.0 - smoothstep(0.85, 1.0, life));
      frost = max(frost, m * frozen * 0.85);
      float wet = m * (1.0 - frozen);
      // a bead is a tiny fisheye: it shows the world around it upside down
      if (wet > acc.z) acc.xyz = vec3(-d / sc / aspect * 1.4, wet);
    }
  }
  acc.xyz *= uWetLens;
  // (frozen beads show in full from lensWater 0.3: frost scatters, water only bends)
  frost *= min(1.0, uWetLens * 3.5);
  // the crust along the windward rim, in picture heights from the left edge
  // distances on the dome in units of the picture's short side, so a
  // phone held upright sees the same rim as a landscape frame, not one
  // twice as thick across its narrow width
  float sh = 1.0 / min(uAspect, 1.0);
  float hx = uv.x * uAspect * sh;
  float lump = fv_noise(vec2(uv.y * 6.0, 1.7)) * 0.6 + fv_noise(vec2(uv.y * 17.0, 4.3)) * 0.4;
  // each stretch grows for about a minute, then a gust takes it: the phase
  // drifts along the rim, so it goes a piece at a time
  float grow = fract(t / 61.0 + 1.7 * fv_noise(vec2(uv.y * 2.6, 7.0)));
  float th = (0.06 + 0.11 * (1.0 - smoothstep(0.0, 0.75, uv.y))) * (0.5 + 1.0 * lump) * (0.4 + 0.6 * smoothstep(0.0, 0.85, grow));
  // its edge is lumpy both ways, not a ruled line
  float hxl = hx * (0.75 + 0.55 * fv_noise(uv * aspect * 7.0 + 3.1));
  float crust = 1.0 - smoothstep(th * 0.35, th, hxl);
  // the lower corner, where the dome meets the housing, holds the most
  float cr = length(vec2(hxl, uv.y * sh * 1.1));
  crust = max(crust, 1.0 - smoothstep(0.14 + 0.07 * lump, 0.3 + 0.08 * lump, cr));
  // packed grains: where it is thick it lets less light through (the
  // camera pass reads coverage over 0.9 as thickness and greys it)
  float root = max(smoothstep(0.3, 0.9, 1.0 - hxl / max(th, 1e-3)), 1.0 - smoothstep(0.05, 0.2, cr));
  crust = min(crust, 0.9 + 0.1 * root * (0.6 + 0.4 * fv_noise(uv * aspect * 40.0)));
  // loose grains caught just past its edge
  // (round and soft: the dome is far out of focus)
  vec2 gp = uv * aspect * 40.0;
  vec2 gh = fv_hash22(floor(gp) + floor(t * 0.25));
  float grain = step(0.88, gh.x) * (1.0 - smoothstep(0.12, 0.32, length(fract(gp) - 0.3 - gh * 0.4))) * (1.0 - smoothstep(th, th * 2.0, hxl)) * 0.6;
  frost = max(frost, max(crust, grain) * uSnowLens);
  return vec4(acc.xyz, clamp(frost, 0.0, 1.0));
}
void main() {
  gl_FragColor = fv_lensWater(vUv, uTime);
  #include <colorspace_fragment>
}`;

function pass(fragmentShader, uniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  return m;
}

// The fog reads its noise from a texture. Hashing eight lattice corners in
// the shader for every sample of every pixel was most of what the fog pass
// cost; one filtered lookup of the same lattice is nearly free. The lattice
// repeats every 64 cells, which at the scales used here is 140 m or more.
const NOISE_CELLS = 64;
function noiseVolume() {
  const data = new Uint8Array(NOISE_CELLS ** 3);
  let a = 0x7f4a7c15;
  for (let i = 0; i < data.length; i++) {
    // mulberry32
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    data[i] = ((t ^ (t >>> 14)) >>> 0) >>> 24;
  }
  const tex = new THREE.Data3DTexture(data, NOISE_CELLS, NOISE_CELLS, NOISE_CELLS);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
// Value noise from that texture: the smooth step is applied to the position
// inside the cell, and the sampler's own filtering does the rest.
const VNOISE = /* glsl */ `
uniform highp sampler3D tNoise3;
float fv_vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(tNoise3, (i + f + 0.5) / ${NOISE_CELLS}.0, 0.0).r;
}`;

function rt(w, h, opts = {}) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    ...opts,
  });
}

/**
 * medium: what fills the air (air.js MEDIA.rain, MEDIA.haze, or a scene's
 * own { glsl, g, halo, uniforms }): glsl defines float fv_density(vec3 p,
 * float t); uniforms, if any, go to the march (withSpindrift's tFlow).
 */
export function createPost({ renderer, quality, uniforms, lightU, air, glow, medium = MEDIA.rain, movers = [] }) {
  const high = quality !== "low";
  const params = new URLSearchParams(location.search);
  // ---- what moves on its own ----
  // The build-up finds where a spot was a frame ago from the depth and the
  // camera's own movement. A thing that moves by itself (a flag, a loose
  // tarp, a swinging sign, cups spinning on a mast) is not where that says:
  // the old picture there is of another part of it, or of what was behind
  // it. The neighbours' range throws most of that away, and then this
  // frame's samples are all there is: one a scene pixel, which the lens
  // shows two picture pixels apart at the centre, each weighed as if the
  // frames to come would fill the gaps between them. They never do, and the
  // thing is drawn in blocks two pixels wide whose edges crawl as it moves.
  // So the place says where such things are (movers: [x, y, z, reach in
  // metres] each, at most twelve), and within reach of one this frame's
  // samples are spread as wide as they stand apart, which draws it smooth
  // and a little soft, as a thing in motion is; the old picture counts for a
  // third of what it would; and the fine shade is left off (a thin sheet has
  // no hollows, only its own folds, which the taps see as noise that nothing
  // then averages). A captured frame is built from its own draws alone and
  // keeps every sample as it is.
  // (lookdev: ?movers=0 none; ?mkeep= the old picture's share; ?msig= the
  // spread, in scene pixels)
  const MOVERS = params.get("movers") === "0" ? [] : movers.slice(0, 12);
  const MOVER_GLSL = MOVERS.length
    ? /* glsl */ `uniform vec4 uMovers[${MOVERS.length}];
float fv_mover(vec3 p) {
  float m = 0.0;
  for (int i = 0; i < ${MOVERS.length}; i++) {
    vec3 d = p - uMovers[i].xyz;
    m = max(m, 1.0 - smoothstep(0.5625, 1.0, dot(d, d) * uMovers[i].w));
  }
  return m;
}`
    : "";
  // (w: one over the reach squared; all of the effect within three quarters of the reach)
  const uMovers = { value: MOVERS.map((m) => new THREE.Vector4(m[0], m[1], m[2], 1 / (m[3] * m[3]))) };
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;
  scene.add(quad);
  const draw = (mat, target) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
  };

  // The shake. A live frame draws the scene once, at the next of sixteen
  // offsets, and adds it to what the frames before left. A captured frame
  // must not depend on the frames before it, so it draws the scene SUB
  // times at a fixed pattern of offsets and builds its picture from those
  // alone: the same time always gives the same frame.
  // Lookdev: ?taa=N sets the draws per frame (?taa=0: none of this, each
  // frame alone and unshifted), ?keep= how much of the old picture stays.
  const asked = params.has("taa") ? Math.max(0, Math.min(32, Number(params.get("taa")) || 0)) : null;
  const SUB = asked !== null ? Math.max(1, asked) : captureMode ? 8 : 1;
  const SHAKE = asked === 0 ? [[0, 0]] : shakeOffsets(SUB > 1 ? SUB : 16);
  const KEEP = asked === 0 || SUB > 1 ? 0 : Number(params.get("keep")) || 0.9;
  // ---- two things a live frame does that a captured one has no need of ----
  // (A captured frame has several whole draws of its own, at the picture's
  // size, and nothing to carry over.)
  //
  // The air's mottle. The air in front of the scene is marched with a
  // different jitter in every pixel and frame (vol, below), and what its
  // five-tap average leaves of that is a mottle the build-up is there to
  // average away over frames. But the build-up pulls the old picture inside
  // the range of this frame's nine samples, and all nine carry this frame's
  // air: the range moved with the mottle, and the old picture, which held the
  // average, was pulled to it every frame. On a laptop that was soft blobs
  // four picture pixels across at the centre (the air is half the scene's
  // size and the lens doubles it again), new every frame, over everything
  // more than a few metres off: "mushy, and it flickers" (1.0.6). AIRBOX: by
  // day the range is widened by how much the air a few of its own pixels
  // away would have changed this pixel, so the old picture's air is kept and
  // the mottle averages out. Measured on an Apple-silicon laptop on a walk toward a
  // wall, the frame-to-frame jump of the picture's middle fell by 65%.
  // (Not at night yet: a lamp's cone in fog has a real edge there, and
  // nothing has been tried against it. lookdev: ?airbox=0 off, ?airbox=2
  // twice the room.)
  const AIRBOX = SUB === 1 && KEEP > 0 && DAY && params.get("airbox") !== "0" ? Number(params.get("airbox")) || 1 : 0;
  // The middle of the picture, drawn a second time. The lens draws the
  // middle of the picture lensFill times the size of the scene behind it:
  // 1.87 times on a laptop's screen, three times on an ultrawide. The middle
  // is where a visitor looks, and it is the part with the fewest scene pixels
  // under it: about half a scene pixel across for every picture pixel, a
  // quarter by area. The build-up fills that in from sixteen frames while the
  // camera holds still, and a chest camera never does: on a walk the old
  // picture is of a spot a few pixels off, the neighbours' range trims it,
  // and what is left is this frame's one sample for every four pixels. Fine
  // lettering went soft and thin edges stepped and crawled as they moved.
  // (The corners are the other way about: the same lens squeezes two scene
  // pixels into one there.)
  // So a live frame draws the middle again through a narrower view, the same
  // camera with its sides pulled in, at nearly a scene pixel for each picture
  // pixel at the centre (engine.js MIDDLE), and the build-up reads its
  // samples from that drawing wherever it reaches. Toward its rim the two
  // drawings are mixed, so the picture's sharpness falls away from the middle
  // the way a lens's does and there is no seam to see. Everything that is not
  // the picture's pixels (the light in the air, the glow, the meter, the
  // small lamps' table, the snow's depth test) still reads the wide drawing.
  // On an Apple-silicon laptop a walk's middle kept 91% of the edge strength of a
  // frame made of sixteen draws at twice the size, against 85% without (air
  // and flakes off). It is the dearest thing in a live frame: 3 ms of one
  // in the open and 4.5 ms close to a building, where every pixel of it is
  // paint.
  // (lookdev: ?fovea=0 none; ?fovea=reach up,reach across,density,rim,samples:
  // the reaches in picture heights from the centre, the density in scene
  // pixels for a picture pixel at the centre, the rim where the mixing starts
  // as a share of the reach, the drawing's multisampling)
  const FOVEA =
    SUB === 1 && KEEP > 0 && high && params.get("fovea") !== "0"
      ? (() => {
          const v = (params.get("fovea") ?? "").split(",").map(Number);
          const or = (x, d) => (Number.isFinite(x) && x > 0 ? x : d);
          return { up: or(v[0], MIDDLE.up), across: or(v[1], MIDDLE.across), density: or(v[2], 0), rim: or(v[3], MIDDLE.rim), samples: Number.isFinite(v[4]) ? v[4] : null };
        })()
      : null;
  const depthTexture = new THREE.DepthTexture(16, 16);
  depthTexture.type = THREE.UnsignedIntType;
  const msaa = params.get("msaa");
  const sceneRT = rt(16, 16, { depthBuffer: true, depthTexture, samples: msaa !== null ? Number(msaa) : high ? 4 : 0 });
  // the middle drawn again (FOVEA), with its own depth
  const innerDepth = FOVEA ? new THREE.DepthTexture(16, 16) : null;
  if (innerDepth) innerDepth.type = THREE.UnsignedIntType;
  const innerRT = FOVEA ? rt(16, 16, { depthBuffer: true, depthTexture: innerDepth, samples: FOVEA.samples ?? sceneRT.samples }) : null;
  // the picture built up over frames (two, read one and write the other)
  // and the rain drawn onto it; both the size of the canvas
  const hist = [rt(16, 16), rt(16, 16)];
  let histIx = 0;
  const dropsRT = rt(16, 16);
  const volRT = rt(16, 16);
  const volSoftRT = rt(16, 16);
  const starRT = rt(16, 16);
  const streakRT = rt(16, 16);
  const lensRT = rt(16, 16);
  const bloom = [];
  const LEVELS = 6;
  for (let i = 0; i < LEVELS; i++) bloom.push({ down: rt(16, 16), up: rt(16, 16) });
  // how much of each small lit part shows: sixteen pixels a part, one for
  // each of its last sixteen looks (materials.js)
  const showsRT = glow ? rt(64, 16 * Math.max(1, Math.ceil(glow.parts / 64)), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
  if (glow) {
    uniforms.tLitShows.value = showsRT.texture;
    uniforms.uLitShowsRes.value.set(showsRT.width, showsRT.height);
  }
  const lumRT = rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const adapt = [rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
  let adaptIx = 0;
  let primed = false;

  // ---- the light in the air ----
  const vol = pass(
    /* glsl */ `
${LIGHT_GLSL}
${VNOISE}
${HM_GLSL}
${AIR_GLSL}
${SUN ? SUN_AIR_GLSL + "uniform vec3 uSunDir; uniform vec3 uSunE;" : ""}
uniform sampler2D tDepth; uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
uniform float uTime; uniform vec3 uWindV; uniform float uDensity; uniform float uFlash; uniform float uSteps; uniform float uFrame; uniform vec3 uAmbFog; uniform vec3 uRainV; uniform vec3 uRainDir; uniform float uRain;
uniform float uAirBias;
uniform vec3 uHlPos; uniform vec3 uHlDir; uniform vec3 uHlI; uniform vec4 uHlCone;
uniform int uMvN; uniform vec3 uMvPos[2]; uniform vec3 uMvDir[2]; uniform vec3 uMvI[2]; uniform vec2 uMvCone[2];
varying vec2 vUv;
${SAFE}
// what fills the air: float fv_density(vec3 p, float t), per metre
${medium.glsl}
${medium.after ?? ""}
float fv_bayer2(vec2 a) { return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float fv_bayer4(vec2 a) { return fv_bayer2(floor(0.5 * a)) * 0.25 + fv_bayer2(a); }
void main() {
  if (uDensity <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, ${DAY ? "0.0" : "1.0"}); return; }
  float depth = texture2D(tDepth, vUv).x;
  vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uProjInv * ndc; vp /= vp.w;
  vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
  vec3 ro = uCamPos;
  vec3 rd = wp - ro;
  float tMax = min(length(rd), 160.0);
  rd = normalize(rd);
  // An ordered tile of sixteen offsets, four pixels square, moved on by a
  // golden step every frame. Any four by four patch of pixels then holds all
  // sixteen sixteenths of a step, and volSoft's nine taps, which weigh every
  // column and every row of such a patch alike, add them up into a march
  // sixteen times as fine with nothing left over. (White noise in every pixel
  // read as sensor grain in thin air; in thick air what the filter left of
  // it was a mottle, blobs a dozen screen pixels across and new every frame:
  // a mosaic over every lit cloud. Interleaved gradient noise lined up into
  // stripes where long rays end in the dense spray at the far ground line.)
  float jitter = fract(fv_bayer4(floor(gl_FragCoord.xy)) + 0.03125 + uFrame * 0.61803399);
  int steps = int(uSteps);
  float acc = 0.0;
  vec3 sum = vec3(0.0);
  float trans = 1.0;
  float tau = 0.0;
  // steps grow with distance: fine near the camera, coarse far away
  float tPrev = 0.0;
  for (int s = 0; s < 48; s++) {
    if (s >= steps) break;
    float f = (float(s) + jitter) / float(steps);
    float t = tMax * f * f;
    float dt = t - tPrev; tPrev = t;
    vec3 p = ro + rd * t;
    float dens = fv_density(p, t);
    // the lamps, their patterns and the blockers' shadows, all read from
    // the baked light in the air (air.js); a sample that stands for a long
    // stretch of the sight line reads a coarser level of it
    vec3 inS = fv_airLight(p, rd, ${f(medium.g ?? 0.55)}, clamp(log2(dt) - uAirBias, 0.0, 3.0));
    inS += vec3(0.6, 0.7, 0.95) * uFlash * 0.12 + uAmbFog;
    // what a cloud far thicker than the weather takes from the fixed lamps'
    // light and the all-round light on their way in to this point (the baked
    // light knows only the weather): the medium's own lines, which scale inS
    ${medium.shade ?? ""}
    // the walker's own headlamp (main.js): it moves with every step, so its
    // light in the air is worked out here instead of baked. Its beam starts a
    // hand above the lens, and the first metre of it is out of the picture.
    if (uHlI.r + uHlI.g + uHlI.b > 0.0) {
      vec3 hlL = uHlPos - p;
      float hlD2 = max(dot(hlL, hlL), 0.6);
      vec3 hlN = normalize(hlL);
      float hlCa = dot(-hlN, uHlDir);
      float hlTh = acos(clamp(hlCa, -1.0, 1.0));
      float hlProf = uHlCone.w + (1.0 - uHlCone.w) * exp(-hlTh * hlTh / (uHlCone.z * uHlCone.z));
      inS += uHlI * (smoothstep(uHlCone.x, uHlCone.y, hlCa) * hlProf / hlD2 * smoothstep(0.3, 1.5, t)) * fv_hg(dot(rd, hlN), ${f(medium.g ?? 0.55)});
    }
    // the lamps that move (lights.js move): left out of the baked air, so
    // their beams are worked out here, with no shadow of their own in it
    for (int m = 0; m < 2; m++) {
      if (m >= uMvN) break;
      vec3 mvL = uMvPos[m] - p;
      float mvD2 = max(dot(mvL, mvL), 0.6);
      vec3 mvN = mvL * inversesqrt(mvD2);
      // air far thicker than the weather's takes a moving lamp's light out
      // on its way, counted as if half the way from the lamp were as thick as
      // here, or as the medium says (lampShade: an expression of p, uMvPos[m],
      // mvD2 and dens). Without it a cloud lit from inside glows evenly right
      // through, like fog round a moon, and has no shape.
      float mvShade = ${medium.lampShade ?? "exp(-max(dens - uDensity * 2.5, 0.0) * sqrt(mvD2) * 0.5)"};
      inS += uMvI[m] * (smoothstep(uMvCone[m].x, uMvCone[m].y, dot(-mvN, uMvDir[m])) / mvD2) * mvShade * fv_hg(dot(rd, mvN), ${f(medium.g ?? 0.55)});
    }
    // the cloud's own colour: the medium's lines, which tint inS
    ${medium.tint ?? ""}
    ${SUN ? `// the sun (sky.js SUN), where the blockers leave it: shafts in a haze
    inS += uSunE * fv_hg(dot(rd, uSunDir), ${f(medium.g ?? 0.55)}) * fv_sunLit(p);` : ""}
${
  DAY
    ? `    // (by day a far step stands for metres of thick air: what it scatters
    // is limited to what it takes out, or the white would glow past itself)
    float a = 1.0 - exp(-dens * dt);
    sum += trans * inS * a;
    trans *= 1.0 - a;
    tau += dens * dt;`
    : `    // a step takes out of the light what it scatters. (As dens * dt, a far
    // step 19 m long through air of 0.1 a metre scattered twice the light
    // that reached it, and a wall of dust glowed past the lamps that lit
    // it. In thin air the two are the same.)
    float a = 1.0 - exp(-dens * dt);
    sum += trans * inS * a;
    trans *= 1.0 - a;
    if (trans < 0.002) { trans = 0.0; break; }`
}
  }
  // the air right around each lamp head glows whichever way the lamp aims.
  // Integrated in closed form along the ray: the march is too coarse far
  // away to catch a halo a few metres across.
  for (int i = 0; i < FV_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 L = uLPos[i] - ro;
    float t0 = dot(L, rd);
    float h = sqrt(max(dot(L, L) - t0 * t0, 9.0));
    float I = (atan((tMax - t0) / h) - atan(-t0 / h)) / h;
    sum += uLCol[i] * (${f(medium.halo ?? 0.0015)} * uDensity) * I * trans;
  }
  // what a medium adds after the march, on its own steps (river.js: the mist on the water)
  ${medium.after && !DAY ? "fv_after(ro, rd, tMax, jitter, sum, trans);" : ""}
${
  DAY
    ? `  // by day: the air's mean light and mean thickness along the line (glsl.js AIR_AT)
  gl_FragColor = vec4(fv_safe(sum / max(1.0 - trans, 1e-4)), tau / max(tPrev, 1e-3));`
    : `  gl_FragColor = vec4(fv_safe(sum), trans);`
}
  #include <colorspace_fragment>
}`,
    {
      ...lightU,
      tAirE: { value: air.tE },
      tAirD: { value: air.tD },
      uAirBias: { value: params.has("airlod") ? Number(params.get("airlod")) : air.mips ? airLodBias(air.cell) : 99 },
      uHlPos: uniforms.uHlPos ?? { value: new THREE.Vector3() },
      uHlDir: uniforms.uHlDir ?? { value: new THREE.Vector3(0, 0, -1) },
      uHlI: uniforms.uHlI ?? { value: new THREE.Vector3() },
      uHlCone: uniforms.uHlCone ?? { value: new THREE.Vector4(0.8, 0.9, 0.16, 0.1) },
      uMvN: uniforms.uMvN ?? { value: 0 },
      uMvPos: uniforms.uMvPos ?? { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uMvDir: uniforms.uMvDir ?? { value: [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0)] },
      uMvI: uniforms.uMvI ?? { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uMvCone: uniforms.uMvCone ?? { value: [new THREE.Vector2(0.5, 0.6), new THREE.Vector2(0.5, 0.6)] },
      tDepth: { value: depthTexture },
      uProjInv: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uRain: uniforms.uRain,
      uRainV: { value: new THREE.Vector3().copy(uniforms.uWindV.value).setY(-9) },
      uRainDir: { value: new THREE.Vector3().copy(uniforms.uWindV.value).setY(-9).normalize() },
      uTime: uniforms.uTime,
      uWindV: uniforms.uWindV,
      uDensity: { value: WEATHER.air },
      uFlash: uniforms.uFlash,
      // sixteen samples a sight line (twelve on the low tier): each pixel's
      // are jittered and five neighbours are averaged afterwards, so a patch
      // of fog is built from eighty
      uSteps: { value: Number(params.get("vsteps")) || (high ? 16 : 12) },
      tNoise3: { value: noiseVolume() },
      // the light every bit of air gets whatever the lamps do: none at night,
      // by day the overcast sky's and the snow's (sky.js DAY_AIR)
      // (at night that is config.js WEATHER.airGlow: a storm's dust or a
      // town's haze is lit from all round, and shows between the lamps too)
      uAmbFog: { value: DAY ? new THREE.Vector3(...DAY_AIR) : new THREE.Vector3(...(WEATHER.airGlow ?? [0, 0, 0])) },
      ...(SUN ? { uSunDir: { value: new THREE.Vector3(...SUN.dir) }, uSunE: { value: new THREE.Vector3(...SUN.color).multiplyScalar(SUN.lux) }, tCeil2: uniforms.tCeil2 } : {}),
      tHM: uniforms.tHM,
      uFrame: { value: 0 },
      // what the medium brings of its own (air.js withSpindrift: tFlow)
      ...(medium.uniforms ?? {}),
    },
  );

  // ---- bloom: 13-tap downsample with a firefly-safe first level ----
  const down = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tVol; uniform vec2 uTexel; uniform float uFirst;
${DAY ? "uniform sampler2D tDepth; uniform mat4 uProjInv;" : ""}
varying vec2 vUv;
${SAFE}
${AIR_AT}
vec3 S(vec2 o) {
  vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb;
  if (uFirst > 0.5) {
    // (small lit glass is not in the scene's pixels: its glow is put in
    // afterwards as soft spots, materials.js)
    vec2 q = vUv + o * uTexel;
    vec4 v = texture2D(tVol, q);
${
  DAY
    ? `    vec4 vp = uProjInv * vec4(q * 2.0 - 1.0, texture2D(tDepth, q).x * 2.0 - 1.0, 1.0);
    v = fv_airAt(v, length(vp.xyz / vp.w));`
    : ""
}
    c = fv_safe(c) * v.a + v.rgb;
    c /= 1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * ${KARIS}; // Karis-style weight
  }
  return c;
}
void main() {
  vec3 a = S(vec2(-2, 2)), b = S(vec2(0, 2)), c = S(vec2(2, 2));
  vec3 d = S(vec2(-2, 0)), e = S(vec2(0, 0)), f = S(vec2(2, 0));
  vec3 g = S(vec2(-2, -2)), h = S(vec2(0, -2)), i = S(vec2(2, -2));
  vec3 j = S(vec2(-1, 1)), k = S(vec2(1, 1)), l = S(vec2(-1, -1)), m = S(vec2(1, -1));
  vec3 o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(fv_safe(o), 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tVol: { value: volRT.texture }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, tDepth: { value: depthTexture }, uProjInv: vol.uniforms.uProjInv },
  );
  const up = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tLow; uniform vec2 uTexel; uniform float uMix;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  s += texture2D(tLow, vUv + vec2(-1, -1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(0, -1) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(1, -1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(-1, 0) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv).rgb * 4.0;
  s += texture2D(tLow, vUv + vec2(1, 0) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(-1, 1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(0, 1) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(1, 1) * uTexel).rgb;
  vec3 c = mix(texture2D(tSrc, vUv).rgb, s / 16.0, uMix);
  gl_FragColor = vec4(fv_safe(c), 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tLow: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 0.6 } },
  );

  // ---- three small passes that save the camera pass most of its lookups ----
  // The fog is marched at half size with a different jitter in every pixel.
  // Five taps average that jitter away; done once here, instead of at every
  // place the camera pass reads the fog.
  const volSoft = pass(
    /* glsl */ `
uniform sampler2D tVol; uniform sampler2D tDepth; uniform vec2 uTexel; uniform mat4 uProjInv;
varying vec2 vUv;
// how far off the thing behind a pixel stands, counted no farther than the march goes
float fv_far(vec2 uv) {
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  return min(length(v.xyz / v.w), 160.0);
}
void main() {
  // Nine taps set a pixel and a third apart (uTexel is half an air pixel),
  // weighing 1.5, 1, 1.5 each way: with the sampler's own mixing that is
  // 0.5, 1, 1, 1, 0.5 over five pixels, so each of any four neighbouring
  // columns, and rows, counts for the same, and the march's tile of sixteen
  // offsets adds up exactly. A tap on something much nearer or farther than
  // this pixel's own counts for little: the air in front of a pole three
  // metres off is not the air in front of the cloud behind it, and mixed,
  // the cloud's glow eats into the pole's edges.
  vec2 t = uTexel * 2.66667;
  float z0 = fv_far(vUv), k = 1.0 / (0.25 * z0 + 0.5), ws = 1.0;
  vec4 sum = texture2D(tVol, vUv);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    vec2 q = vUv + vec2(float(i), float(j)) * t;
    float dz = (fv_far(q) - z0) * k;
    float w = (i == 0 ? 1.0 : 1.5) * (j == 0 ? 1.0 : 1.5) / (1.0 + dz * dz * dz * dz);
    sum += texture2D(tVol, q) * w;
    ws += w;
  }
  gl_FragColor = sum / ws;
  #include <colorspace_fragment>
}`,
    { tVol: { value: volRT.texture }, tDepth: { value: depthTexture }, uTexel: { value: new THREE.Vector2() }, uProjInv: vol.uniforms.uProjInv },
  );
  // The six-point stars the small aperture draws on the lamps: 36 lookups
  // for a glow that is soft and only there around a lamp, so a quarter of
  // the width and height is plenty.
  const star = pass(
    /* glsl */ `
uniform sampler2D tBloom; uniform float uAspect;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float a = float(k) * 1.0472 + 0.26;
    vec2 dir = vec2(cos(a) / uAspect, sin(a));
    for (int j = 1; j <= 6; j++) {
      float o = float(j) * 0.011;
      s += (max(texture2D(tBloom, vUv + dir * o).rgb - 6.0, 0.0) + max(texture2D(tBloom, vUv - dir * o).rgb - 6.0, 0.0)) / float(j);
    }
  }
  gl_FragColor = vec4(fv_safe(s), 1.0);
  #include <colorspace_fragment>
}`,
    { tBloom: { value: null }, uAspect: { value: 1 } },
  );
  // The water on the dome is soft blobs and thin runs, but working out which
  // bead covers a pixel means looking at eighteen of them. At a quarter of
  // the width and height that is a sixteenth of the work and looks the same.
  // By day in snow (config.js DAY, WEATHER.snow) the dome also freezes:
  // what lands near its cold windward rim stays as snow, and beads that melt
  // there freeze white. Then the fourth channel is that frost, not runs
  // (water does not run down a dome at twenty below).
  const snowDome = !!(DAY && WEATHER.snow > 0);
  const lens = pass(
    snowDome ? LENS_SNOW : /* glsl */ `
${NOISE}
uniform float uAspect; uniform float uTime; uniform float uWetLens;
varying vec2 vUv;
// Water on the lens dome. The dome sits a centimetre from the lens, so the
// water is far out of focus: soft blobs that blur and bend what is behind
// them, runs that streak downward, and a thin film that warps the picture.
// Returns refraction offset (xy), coverage (z) and run coverage (w).
vec4 fv_lensWater(vec2 uv, float t) {
  vec2 aspect = vec2(uAspect, 1.0);
  vec4 acc = vec4(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float sc = layer == 0 ? 3.2 : 6.5;
    vec2 p = uv * aspect * sc;
    vec2 cell = floor(p);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = fv_hash22(c + float(layer) * 31.0);
      float rate = 0.08 + h.y * 0.12;
      float gen = floor(t * rate + h.x);
      float life = fract(t * rate + h.x);
      vec2 h2 = fv_hash22(c * 1.37 + gen * 7.1);
      // the wind throws water at the top of the dome: more beads up there
      float present = step(mix(0.86, 0.55, uv.y), h2.x);
      float r = (0.06 + h2.y * h2.y * h2.y * h2.y * 0.16) * (layer == 0 ? 1.0 : 0.6) * smoothstep(0.0, 0.2, life);
      vec2 center = c + 0.15 + h2 * 0.7;
      float runs = step(0.6, h2.y);
      center.y -= runs * life * life * 3.0; // heavy beads run down and away
      vec2 d = p - center;
      d.y *= mix(1.0, 0.6, runs * smoothstep(0.2, 0.6, life)); // elongate as they run
      float rr = length(d) / max(r, 1e-3);
      float m = (1.0 - smoothstep(0.05, 1.0, rr)) * present * (1.0 - smoothstep(0.8, 1.0, life));
      // a bead is a tiny fisheye: it shows the world around it upside down
      if (m > acc.z) acc.xyz = vec3(-d / sc / aspect * 1.4, m);
    }
  }
  // runs: thin wandering trails left by beads that slid down
  float lane = floor(uv.x * 9.0);
  float lh = fv_hash12(vec2(lane, floor(t * 0.07 + fv_hash12(vec2(lane, 3.0)))));
  float xr = (lane + 0.5 + (lh - 0.5) * 0.6) / 9.0 + sin(uv.y * 14.0 + lh * 20.0) * 0.004;
  float run = (1.0 - smoothstep(0.0, 0.006, abs(uv.x - xr))) * step(0.72, lh) * smoothstep(1.0, 0.3, uv.y + lh * 0.5);
  acc.w = run;
  acc.xyz *= uWetLens;
  acc.w *= uWetLens;
  return acc;
}
void main() {
  gl_FragColor = fv_lensWater(vUv, uTime);
  #include <colorspace_fragment>
}`,
    { uAspect: { value: 1 }, uTime: uniforms.uTime, uWetLens: { value: WEATHER.lensWater }, ...(snowDome ? { uSnowLens: { value: WEATHER.lensSnow ?? 0 } } : {}) },
  );
  // Veiling glare from the water film, which streaks lights downward.
  const streak = pass(
    /* glsl */ `
uniform sampler2D tBloomMid;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  for (int i = 1; i <= 5; i++) {
    float o = float(i) * 0.03;
    s += texture2D(tBloomMid, vUv + vec2(0.0, o)).rgb + texture2D(tBloomMid, vUv - vec2(0.0, o * 0.6)).rgb;
  }
  gl_FragColor = vec4(fv_safe(s), 1.0);
  #include <colorspace_fragment>
}`,
    { tBloomMid: { value: null } },
  );

  // ---- metering: centre-weighted average log luminance ----
  // (green: a night-vision tube's own reading. Its automatic brightness
  // answers to all the light on its photocathode, so it reads the glow's
  // smallest level, where every pixel of the frame is counted and a lamp's
  // glass is in its spot, not 64 taps of a larger one, which a small bright
  // lamp falls between. With the meter's taps alone a porch light in view
  // left the tube at full gain and the wall round it burnt into a white
  // cloud: night-vision-mountain-forest, 2026-12-03.)
  const meter = pass(
    /* glsl */ `
uniform sampler2D tSrc;${NVG ? " uniform sampler2D tAll;" : ""}
varying vec2 vUv;
void main() {
  float s = 0.0, w = 0.0, m = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / 8.0;
    float l = dot(texture2D(tSrc, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    s += log2(max(l, 1e-4)) * cw; w += cw; m += l * cw;
  }
  float r = mix(s / w, log2(max(m / w, 1e-4)), ${MEAN}), g = r;
${
  NVG
    ? `  float a = 0.0, aw = 0.0;
  for (int y = 0; y < 12; y++) for (int x = 0; x < 16; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / vec2(16.0, 12.0);
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    a += dot(texture2D(tAll, uv).rgb, vec3(0.2126, 0.7152, 0.0722)) * cw; aw += cw;
  }
  g = log2(max(a / aw, 1e-4));`
    : ""
}
  gl_FragColor = vec4(r, g, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tAll: { value: null } },
  );
  // A headset's metering (vr.js): its own small picture of the scene and the
  // air in front of it, read as the page reads its glow's small level (the
  // picture is drawn with a mip chain, read two levels down)
  const meterAir = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tVol;
${DAY ? "uniform sampler2D tDepth; uniform mat4 uProjInv;" : ""}
varying vec2 vUv;
${AIR_AT}
void main() {
  float s = 0.0, w = 0.0, m = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / 8.0;
    vec4 v = texture2D(tVol, uv);
${
  DAY
    ? `    vec4 vp = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
    v = fv_airAt(v, length(vp.xyz / vp.w));`
    : ""
}
    float l = dot(textureLod(tSrc, uv, 2.0).rgb * v.a + v.rgb, vec3(0.2126, 0.7152, 0.0722));
    // (the page's glow takes its lamps' glass out of its pixels and weighs
    // down what is far over white: a headset's lamps are in them)
    l /= 1.0 + l * ${KARIS};
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    s += log2(max(l, 1e-4)) * cw; w += cw; m += l * cw;
  }
  float r = mix(s / w, log2(max(m / w, 1e-4)), ${MEAN});
  // (a headset's lamps are in its taps already: the tube reads the same)
  gl_FragColor = vec4(r, r, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tVol: { value: null }, tDepth: { value: null }, uProjInv: vol.uniforms.uProjInv },
  );
  const adaptMat = pass(
    /* glsl */ `
uniform sampler2D tPrev; uniform sampler2D tLum; uniform float uDt; uniform float uPrime; uniform vec2 uTau;
varying vec2 vUv;
void main() {
  // (red the camera's meter, green the tube's: the meter, above)
  vec2 prev = texture2D(tPrev, vec2(0.5)).rg;
  vec2 target = texture2D(tLum, vec2(0.5)).rg;
  if (uPrime > 0.5 || prev.x != prev.x || prev.y != prev.y) prev = target;
  // opening up into the dark is slow, stopping down for a lamp is quicker
  // (uTau: BODY.adapt, or a night-vision tube's own, BODY.nvg.abc). Up to
  // 2026-12-03 the two were swapped here: a brighter frame took the slow one
  float tau = target.x > prev.x ? uTau.y : uTau.x;
  float v = prev.x + (target.x - prev.x) * (1.0 - exp(-uDt / tau));
  float tauG = target.y > prev.y ? uTau.y : uTau.x;
  float vg = prev.y + (target.y - prev.y) * (1.0 - exp(-uDt / tauG));
  gl_FragColor = vec4(v, vg, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tPrev: { value: null }, tLum: { value: lumRT.texture }, uDt: { value: 0 }, uPrime: { value: 1 }, uTau: { value: new THREE.Vector2(BODY.adapt[0], BODY.adapt[1]) } },
  );

  // ---- daylight: the shade the sky leaves, and the rime on edges ----
  // Under an overcast sky nothing casts a shadow: what gives a thing its
  // form is how much of the sky each part of it sees. The canopy map
  // (shadows.js) knows that from above, to a hand's width; what it cannot
  // hold is finer than that or tucked under something: a louvre's slot, a
  // door in its frame, the gap between a wheel and its track, the foot of a
  // bolt. This pass reads those off the depth of the scene just drawn. For
  // every scene pixel: how much of what lies within OCC[1] metres stands
  // above the surface there (that much of the sky's light is taken off, less
  // on a light surface, which its own neighbours light back), and whether
  // the surface falls away within OCC[2] metres on some side, which is a
  // corner or a rim: rime grows on those and paint wears off them, so they
  // are lightened toward lit snow, in clumps fixed to the world, more where
  // they face up or into the wind. The taps turn every frame and the
  // build-up averages them. Its output takes the scene's place in the
  // build-up; the glow and the meter still read the scene as drawn.
  // (lookdev: ?occ=strength,radius,edge radius,edge strength; ?occ=0 none)
  const OCC = DAY
    ? [1.4, 0.5, 0.022, 0.14].map((d, i) => {
        const v = (params.get("occ") ?? "").split(",")[i];
        return v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d;
      })
    : null;
  const occRT = OCC && OCC[0] + OCC[3] > 0 ? rt(16, 16) : null;
  const occInRT = occRT && FOVEA ? rt(16, 16) : null; // (and the middle's, FOVEA)
  const occl = occRT
    ? pass(
        /* glsl */ `
${NOISE}
uniform sampler2D tScene; uniform sampler2D tDepth;
uniform vec4 uProj; uniform vec2 uProjZ; uniform vec2 uTexel; uniform float uSpin; uniform mat4 uCamWorld; uniform vec4 uOcc; uniform vec2 uWindDir; uniform vec3 uSnowLight;
varying vec2 vUv;
${SAFE}
${MOVER_GLSL}
// where a scene pixel is, in the camera's own space (metres)
vec3 at(vec2 uv) {
  float dist = uProjZ.y / (texture2D(tDepth, uv).x * 2.0 - 1.0 + uProjZ.x);
  return vec3((uv * 2.0 - 1.0 + uProj.zw) / uProj.xy * dist, -dist);
}
void main() {
  vec3 col = fv_safe(texture2D(tScene, vUv).rgb);
  gl_FragColor = vec4(col, 1.0);
  if (texture2D(tDepth, vUv).x > 0.9999) return;
  vec3 P = at(vUv);
  float dist = -P.z;
${
  MOVERS.length
    ? `  // (what moves on its own gets none of this: MOVERS)
  vec3 col0 = col;
  float mv = fv_mover((uCamWorld * vec4(P, 1.0)).xyz);
  if (mv >= 1.0) return;`
    : ""
}
  // the surface's facing, from the nearer neighbour each way (so an edge
  // against something far behind does not tilt it)
  vec3 l = at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0));
  vec3 b = at(vUv - vec2(0.0, uTexel.y)), t = at(vUv + vec2(0.0, uTexel.y));
  vec3 dx = abs(l.z - P.z) < abs(r.z - P.z) ? P - l : r - P;
  vec3 dy = abs(b.z - P.z) < abs(t.z - P.z) ? P - b : t - P;
  vec3 N = normalize(cross(dx, dy));
  // a metre here, in the picture's own units, and a scene pixel in metres
  vec2 perM = uProj.xy * 0.5 / dist;
  float px = uTexel.y / perM.y;
  float spin = fv_hash12(gl_FragCoord.xy) * 6.2832 + uSpin;
  // the shade: what stands above the surface within reach (never a reach of
  // more than 96 pixels, and none once it is under two)
  float R = min(uOcc.y, 96.0 * px);
  float shade = 0.0;
  for (int i = 0; i < OCC_TAPS; i++) {
    float a = spin + float(i) * 2.39996;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / float(OCC_TAPS)) * R * perM) - P;
    float vv = dot(v, v);
    shade += max(dot(v, N) - 0.004 - 1.5 * px, 0.0) * inversesqrt(vv + 1e-6) * max(1.0 - vv / (R * R), 0.0);
  }
  float ao = clamp(1.0 - uOcc.x * 2.6 * shade / float(OCC_TAPS), 0.0, 1.0);
  ao = mix(1.0, ao, smoothstep(2.0, 5.0, uOcc.y / px));
  // a light surface is lit back by what stands round it (Jimenez's fit)
  float alb = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)) / dot(uSnowLight, vec3(0.2126, 0.7152, 0.0722)) * 0.89, 0.0, 1.0);
  float aom = max(ao, ((ao * (2.0404 * alb - 0.3324) + (-4.7951 * alb + 0.6417)) * ao + (2.7552 * alb + 0.6903)) * ao);
  col *= aom;
  // the edge: the surface falls away on some side within a few centimetres
  // (a neighbour far behind is another thing's business: a pole's outline is
  // not a corner)
  float Re = max(uOcc.z, 1.5 * px);
  float fall = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = spin + float(i) * 1.5708;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * Re * perM) - P;
    float vn = dot(v, N);
    fall += clamp((-vn - 0.12 * Re) / Re, 0.0, 1.0) * step(dot(v, v), 25.0 * Re * Re);
  }
  float edge = smoothstep(0.1, 0.4, fall * 0.25) * smoothstep(5.0, 2.0, Re / uOcc.z);
  if (edge > 0.0) {
    vec3 wp = (uCamWorld * vec4(P, 1.0)).xyz;
    vec3 nw = mat3(uCamWorld) * N;
    float clump = smoothstep(0.4, 0.72, fv_noise3(wp * 6.0) * 0.6 + fv_noise3(wp * 27.0 + 7.0) * 0.4);
    float faces = 0.12 + 0.88 * clamp(max(nw.y, -dot(nw.xz, uWindDir)) + 0.15, 0.0, 1.0);
    col = mix(col, uSnowLight * (0.5 + 0.4 * ao), edge * clump * faces * ao * uOcc.w);
  }
${MOVERS.length ? "  col = mix(col, col0, mv);" : ""}
  gl_FragColor = vec4(col, 1.0);
}`,
        {
          tScene: { value: sceneRT.texture },
          tDepth: { value: depthTexture },
          uProj: { value: new THREE.Vector4() },
          uProjZ: { value: new THREE.Vector2() },
          uTexel: { value: new THREE.Vector2() },
          uSpin: { value: 0 },
          uCamWorld: { value: new THREE.Matrix4() },
          uOcc: { value: new THREE.Vector4(...OCC) },
          ...(MOVERS.length ? { uMovers } : {}),
          uWindDir: { value: new THREE.Vector2(WEATHER.wind[0], WEATHER.wind[1]).normalize() },
          uSnowLight: { value: new THREE.Vector3(...DAY_SNOW) },
        },
      )
    : null;
  if (occl) occl.defines = { OCC_TAPS: high ? 9 : 6 };

  // ---- the picture, built up over frames ----
  // Runs at the canvas's size, on the picture side of the lens. For each
  // pixel: where it looks in the scene, the scene sample that fell nearest
  // this frame and how near (the scene is shifted by a different part of a
  // pixel every frame, so over a few frames samples land all around it), and
  // the same spot in the picture built so far, found through the depth and
  // last frame's camera. A sample counts for more the nearer it fell. The
  // old picture is first pulled inside the range of this frame's neighbours,
  // which is what stops a moved or uncovered surface leaving a ghost, and
  // the averaging is done on compressed values so one very bright sample (a
  // lamp, a glint on the water) cannot push an edge a whole pixel out.
  // The fog in front of the scene is laid on here too, so its edges get the
  // same treatment and every later lookup reads scene and fog together.
  // Alpha keeps the weight gathered so far.
  // how fast a sample's weight falls with its distance from a pixel, in
  // picture pixels (lookdev: ?sig= the spread)
  const SHARP = 1 / (2 * (Number(params.get("sig")) || 0.5) ** 2);
  // nine samples round a spot from one drawing of the scene. S: its lookup,
  // x: the spot among its pixels, k: the nearest sample, far: how to turn a
  // step among its pixels into scene heights, into: which sums they go to,
  // sharp: how fast a sample's weight falls with its distance in picture pixels
  const TAPS = (S, x, k, far, into, sharp) => /* glsl */ `  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec3 s = squeeze(${S}(${k} + o) * fog.a + add, kap);
      vec2 d = (${x} - ${k} - o) ${far};
      float dr = dot(d, rh);
      vec2 dp = ((d - rh * dr) / Dt + rh * dr / Dr) * uRes.y;
      float w = exp(-dot(dp, dp) * ${sharp});
${MOVERS.length ? `      if (mv > 0.0) { vec2 ds = ${x} - ${k} - o; w = mix(w, exp(-dot(ds, ds) * uMove.z), mv); }` : ""}
      sum${into} += s * w;
      W${into} += w;
      lo${into} = min(lo${into}, s);
      hi${into} = max(hi${into}, s);
    }
  }`;
  const resolve = pass(
    /* glsl */ `
${NOISE}
${LENS_GLSL}
uniform sampler2D tScene; uniform sampler2D tDepth; uniform sampler2D tVol; uniform sampler2D tHist; uniform sampler2D tAdapt;
uniform vec2 uRes; uniform vec2 uSRes; uniform vec2 uJit; uniform vec2 uFogJit;
uniform mat4 uInvViewProj; uniform mat4 uViewProj; uniform mat4 uHistViewProj; uniform vec3 uCamPosF;
uniform float uKeep; uniform vec2 uSharp; uniform float uTime; uniform float uEV; uniform float uKnee; uniform float uBox; uniform float uWet;
varying vec2 vUv;
${SAFE}
${AIR_AT}
${MOVERS.length ? `${MOVER_GLSL}\nuniform vec3 uMove;` : ""}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 S(vec2 texel) { return fv_safe(texture2D(tScene, texel / uSRes).rgb); }
float D(vec2 texel) { return texture2D(tDepth, texel / uSRes).x; }
#if FV_FOVEA == 1
// the middle drawn again (FOVEA): its pixels and depth, its size, this
// frame's shift, how many times narrower its view is each way, one of its
// pixels in scene heights, and where its rim starts and ends
uniform sampler2D tSceneIn; uniform sampler2D tDepthIn;
uniform vec2 uInRes; uniform vec2 uInJit; uniform vec2 uInZoom; uniform vec2 uInPix; uniform vec2 uInRim; uniform float uIn;
vec3 SI(vec2 texel) { return fv_safe(texture2D(tSceneIn, texel / uInRes).rgb); }
float DI(vec2 texel) { return texture2D(tDepthIn, texel / uInRes).x; }
#endif
vec3 squeeze(vec3 c, float k) { return c / (1.0 + k * luma(c)); }
// The picture so far at a spot between its pixels, squeezed, with its weight
// in alpha. When the camera moves, the old picture is re-read between its
// pixels every frame, and the card's own blend of the four nearest would
// blur it a little more each time. So it is read by Catmull-Rom's rule, as
// five reads that stand for its sixteen (the corners left out), and the rule
// is applied to squeezed values, where a lamp cannot make it ring.
vec4 H(vec2 uv, float k) {
#if FV_HCR == 1
  vec2 p = uv * uRes, q = floor(p - 0.5) + 0.5, f = p - q;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (1.5 * f - 2.5);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (0.5 * f - 0.5);
  vec2 w12 = w1 + w2;
  vec2 t0 = (q - 1.0) / uRes, t3 = (q + 2.0) / uRes, t12 = (q + w2 / w12) / uRes;
  vec4 hu = texture2D(tHist, vec2(t12.x, t0.y)), hl = texture2D(tHist, vec2(t0.x, t12.y)), hm = texture2D(tHist, t12);
  vec4 hr = texture2D(tHist, vec2(t3.x, t12.y)), hd = texture2D(tHist, vec2(t12.x, t3.y));
  float wu = w12.x * w0.y, wl = w0.x * w12.y, wm = w12.x * w12.y, wr = w3.x * w12.y, wd = w12.x * w3.y;
  vec3 rgb = squeeze(fv_safe(hu.rgb), k) * wu + squeeze(fv_safe(hl.rgb), k) * wl + squeeze(fv_safe(hm.rgb), k) * wm + squeeze(fv_safe(hr.rgb), k) * wr + squeeze(fv_safe(hd.rgb), k) * wd;
  float al = hu.a * wu + hl.a * wl + hm.a * wm + hr.a * wr + hd.a * wd;
  float ws = wu + wl + wm + wr + wd;
  al = (isnan(al) || isinf(al)) ? 0.0 : al;
  return vec4(max(rgb / ws, 0.0), max(al / ws, 0.0));
#else
  vec4 h = texture2D(tHist, uv);
  float al = (isnan(h.a) || isinf(h.a)) ? 0.0 : h.a;
  return vec4(squeeze(fv_safe(h.rgb), k), max(al, 0.0));
#endif
}
void main() {
  // through the lens: this pixel's place in the scene
  vec2 aspect = vec2(uLensA, 1.0);
  vec2 c = (vUv - 0.5) * aspect;
  float r2 = dot(c, c), N = fv_lensN();
  float g = 1.0 + uLensK * r2 + 0.25 * uLensK * r2 * r2;
  vec2 base = c * (g / N) / aspect + 0.5;
  // this pixel's place among the samples of this frame's shifted scene, and
  // the nearest of them
  vec2 xb = (base + uJit) * uSRes;
  vec2 kc = floor(xb) + 0.5;
  // (a step in the scene is 1/Dt as long on the picture across the radius
  // and 1/Dr along it)
  float Dt = g / N, Dr = (1.0 + 3.0 * uLensK * r2 + 1.25 * uLensK * r2 * r2) / N;
  vec2 rh = r2 > 1e-9 ? c * inversesqrt(r2) : vec2(1.0, 0.0);
#if FV_FOVEA == 1
  // the middle drawn again: this pixel's place among its samples, and how
  // much of the pixel is taken from them: all inside the rim, none at the
  // drawing's edge (the reach is a box with rounded corners)
  vec2 qi = (base - 0.5) * uInZoom + 0.5;
  vec2 qe = (qi - 0.5) * 2.0;
  qe *= qe;
  float mi = uIn * (1.0 - smoothstep(uInRim.x, uInRim.y, sqrt(sqrt(dot(qe, qe)))));
  vec2 xi = (qi + uInJit) * uInRes;
  vec2 ki = floor(xi) + 0.5;
  // (depths come from the finer drawing wherever any of it is used)
  #define DN(o) (mi > 0.0 ? DI(ki + (o)) : D(kc + (o)))
#else
  #define DN(o) D(kc + (o))
#endif
  float d0 = DN(vec2(0.0));
  float dz = min(d0, 0.9995);
  vec4 wp = uInvViewProj * vec4(base * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0);
  wp /= wp.w;
  // the fog in front (read once: it is far too soft to differ between
  // neighbours; by day each pixel's own distance sets its share, glsl.js AIR_AT)
  vec4 fog = fv_airAt(texture2D(tVol, base + uFogJit), d0 > 0.9999 ? 160.0 : length(wp.xyz - uCamPosF));
  vec3 add = fog.rgb;
  // the wet ground also mirrors the glowing air, which the planar mirror
  // never sees (it is drawn after it): look up the fog along the
  // mirrored view direction, smeared downward like every reflection here
  // Ground pixels: where the view ray meets y = 0 at the depth we read. A
  // relative test, so depth precision far away can't flicker it row by row.
  vec3 dv = normalize(wp.xyz - uCamPosF);
  float tg = dv.y < -0.001 ? uCamPosF.y / -dv.y : 1e9;
  // (tolerant: depth is coarse 60 m out, and a tight test flips row by row)
  float gw = (1.0 - smoothstep(0.07, 0.16, abs(length(wp.xyz - uCamPosF) - tg) / tg)) * step(dz, 0.9994);
  // and not right at the horizon, where the mirrored ray skims the half-size
  // fog buffer's edge row by row and draws stripes
  gw *= smoothstep(0.015, 0.07, -dv.y) * uWet;
  if (gw > 0.0) {
    vec4 rc = uViewProj * vec4(uCamPosF + vec3(dv.x, -dv.y, dv.z) * 60.0, 1.0);
    vec2 ruv = rc.xy / max(rc.w, 1e-3) * 0.5 + 0.5;
    if (rc.w > 0.0 && ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
      ruv += uFogJit;
      vec3 fogR = (texture2D(tVol, ruv).rgb + texture2D(tVol, ruv + vec2(0.0, 0.03)).rgb + texture2D(tVol, ruv + vec2(0.0, 0.07)).rgb) / 3.0;
      float fres = 0.02 + 0.98 * pow(1.0 - clamp(-dv.y, 0.0, 1.0), 5.0);
      float sheen = 0.5 + 0.5 * fv_noise(wp.xz * vec2(0.9, 2.4) + uTime * vec2(0.0, 0.6));
      add += fogR * fres * sheen * 0.8 * gw;
    }
  }
  // The nine samples around it, squeezed. Each counts by how near this pixel
  // it fell, measured on the picture; together they also say what range of
  // colours is believable here. (The knee of the squeeze follows the
  // exposure and sits eight times above the sensor's white: a lamp still
  // blows out past its own outline, as it does on a real sensor, but
  // smoothly.)
  float kap = exp2(clamp(-texture2D(tAdapt, vec2(0.5)).r + ${KEY}, ${EVMIN}, ${EVMAX}) + uEV) * uKnee;
  vec3 lo = vec3(1e9), hi = vec3(-1e9), sum = vec3(0.0);
  float W = 0.0;
${
  MOVERS.length
    ? `  // within reach of something that moves on its own (MOVERS): by the
  // nearest of the five depths, which is also where the old picture is
  // looked up below (read once, here), so the strip the thing has just left
  // is counted with it
  float mv = 0.0;
  vec4 wq = vec4(0.0, 0.0, 0.0, 1.0);
  if (uKeep > 0.0) {
    float dc = min(min(min(d0, DN(vec2(1.0, 0.0))), min(DN(vec2(-1.0, 0.0)), DN(vec2(0.0, 1.0)))), min(DN(vec2(0.0, -1.0)), 0.9995));
    wq = uInvViewProj * vec4(base * 2.0 - 1.0, dc * 2.0 - 1.0, 1.0);
    if (uMove.x > 0.0) mv = fv_mover(wq.xyz / wq.w);
  }`
    : ""
}
#if FV_FOVEA == 1
  // (past the rim of the middle's own drawing, or outside it, the wide one's samples)
  if (mi < 1.0) {
#endif
${TAPS("S", "xb", "kc", "/ uSRes.y", "", "uSharp.y")}
#if FV_FOVEA == 1
  }
  if (mi > 0.0) {
    vec3 loI = vec3(1e9), hiI = vec3(-1e9), sumI = vec3(0.0);
    float WI = 0.0;
${TAPS("SI", "xi", "ki", "* uInPix", "I", "uSharp.x")}
    sum = mix(sum, sumI, mi);
    W = mix(W, WI, mi);
    lo = min(lo, loI);
    hi = max(hi, hiI);
  }
#endif
${
  AIRBOX
    ? `  // (AIRBOX: the nearest sample under the air four ways off, three of the
  // air's own pixels away, where its five-tap average shares nothing with
  // this pixel's)
  if (uKeep > 0.0) {
#if FV_FOVEA == 1
    vec3 s0 = mi > 0.5 ? SI(ki) : S(kc);
#else
    vec3 s0 = S(kc);
#endif
    float distA = d0 > 0.9999 ? 160.0 : length(wp.xyz - uCamPosF);
    vec2 fo = 6.0 / uSRes;
    vec3 c0 = squeeze(s0 * fog.a + add, kap), cl = c0, ch = c0;
    for (int k = 0; k < 4; k++) {
      vec2 o = k == 0 ? vec2(fo.x, 0.0) : k == 1 ? vec2(-fo.x, 0.0) : k == 2 ? vec2(0.0, fo.y) : vec2(0.0, -fo.y);
      vec4 fk = fv_airAt(texture2D(tVol, base + uFogJit + o), distA);
      vec3 ck = squeeze(s0 * fk.a + fk.rgb + (add - fog.rgb), kap);
      cl = min(cl, ck);
      ch = max(ch, ck);
    }
    lo -= (c0 - cl) * ${AIRBOX.toFixed(2)};
    hi += (ch - c0) * ${AIRBOX.toFixed(2)};
  }
`
    : ""
}  // the picture so far, where this spot was a frame ago (the nearest of the
  // five depths: an edge travels with the surface in front)
  float A0 = 0.0;
  vec3 hc = vec3(0.0);
  if (uKeep > 0.0) {
${
  MOVERS.length
    ? ""
    : `    float dc = min(min(min(d0, DN(vec2(1.0, 0.0))), min(DN(vec2(-1.0, 0.0)), DN(vec2(0.0, 1.0)))), min(DN(vec2(0.0, -1.0)), 0.9995));
    vec4 wq = uInvViewProj * vec4(base * 2.0 - 1.0, dc * 2.0 - 1.0, 1.0);`
}
    vec4 pp = uHistViewProj * (wq / wq.w);
    vec2 was = fv_undistort(pp.xy / max(pp.w, 1e-4) * 0.5 + 0.5).xy;
    if (pp.w > 0.0 && was.x > 0.0 && was.x < 1.0 && was.y > 0.0 && was.y < 1.0) {
      vec4 h = H(was, kap);
      A0 = h.a * uKeep${MOVERS.length ? " * mix(1.0, uMove.y, mv)" : ""};
      vec3 slack = (hi - lo) * uBox;
      hc = clamp(h.rgb, lo - slack, hi + slack);
    }
  }
  float A1 = A0 + W;
  vec3 est = (hc * A0 + sum) / max(A1, 1e-6);
  gl_FragColor = vec4(fv_safe(est / max(1.0 - kap * luma(est), 1e-4)), A1);
  #include <colorspace_fragment>
}`,
    {
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
      tScene: { value: (occRT ?? sceneRT).texture },
      tDepth: { value: depthTexture },
      tVol: { value: volSoftRT.texture },
      tHist: { value: null },
      tAdapt: { value: null },
      uRes: uniforms.uOut,
      uSRes: uniforms.uRes,
      uJit: uniforms.uJit,
      uFogJit: uniforms.uFogJit,
      uInvViewProj: { value: new THREE.Matrix4() },
      uViewProj: { value: new THREE.Matrix4() },
      uHistViewProj: { value: new THREE.Matrix4() },
      uCamPosF: { value: new THREE.Vector3() },
      uKeep: { value: 0 },
      // a sample half a picture pixel away counts for 0.6 of one dead on
      // (x: the middle's own drawing, y: the wide one. They differ only on a
      // picture finer than the scene's drawings are counted for, setSize)
      uSharp: { value: new THREE.Vector2(SHARP, SHARP) },
      uTime: uniforms.uTime,
      uWet: uniforms.uWet,
      uEV: { value: 0 },
      // eight times above the sensor's white: lift / (8 * white)
      uKnee: { value: Number(params.get("knee")) || BODY.lift / (8 * BODY.white) },
      // the old picture may stray a quarter of the neighbours' range past
      // it: a tighter hold wears fine detail down while the camera moves, a
      // looser one lets a swaying sign leave a ghost
      // (lookdev: ?box= sets it; ?hcr=0 reads the old picture with the
      // card's own blend)
      uBox: { value: params.has("box") ? Number(params.get("box")) || 0 : 0.25 },
      // what moves on its own: (on in a live frame, the old picture's share
      // there, 1 / (2 sigma^2) of the spread in scene pixels)
      ...(MOVERS.length
        ? { uMovers, uMove: { value: new THREE.Vector3(0, params.has("mkeep") ? Number(params.get("mkeep")) || 0 : 0.35, 1 / (2 * (Number(params.get("msig")) || 0.5) ** 2)) } }
        : {}),
      // the middle drawn again (FOVEA; sized in setSize)
      ...(FOVEA
        ? {
            tSceneIn: { value: (occInRT ?? innerRT).texture },
            tDepthIn: { value: innerDepth },
            uInRes: { value: new THREE.Vector2(16, 16) },
            uInJit: { value: new THREE.Vector2() },
            uInZoom: { value: new THREE.Vector2(1, 1) },
            uInPix: { value: new THREE.Vector2(1, 1) },
            uInRim: { value: new THREE.Vector2(Math.min(FOVEA.rim, 0.9), 0.96) },
            uIn: { value: 1 },
          }
        : {}),
    },
  );
  resolve.defines = { FV_HCR: params.get("hcr") === "0" ? 0 : 1, FV_FOVEA: FOVEA ? 1 : 0 };

  // ---- the camera body: lens, sensor, processing ----
  const final = pass(
    /* glsl */ `
${NOISE}
${LENS_GLSL}
uniform sampler2D tHist; uniform sampler2D tDrops; uniform sampler2D tDepth;
uniform sampler2D tBloom; uniform sampler2D tBloomMid; uniform sampler2D tBloomWide; uniform sampler2D tAdapt;
uniform sampler2D tStar; uniform sampler2D tStreak; uniform sampler2D tLens;
uniform vec2 uRes; uniform vec2 uJit; uniform float uTime; uniform float uFrame; uniform float uWetLens;
uniform float uEV; uniform float uBloom; uniform float uFlash; uniform float uLensDust;
uniform mat4 uInvViewProj; uniform mat4 uPrevViewProj; uniform vec2 uSkew; uniform float uBlur; uniform float uGrain; uniform vec2 uSharpen;
uniform float uNvg; uniform float uNvgWarm;${NVG ? " uniform sampler2D tTube;" : ""}
varying vec2 vUv;
${SAFE}

// Dust on the dome (config.js WEATHER.lensDust). The grains sit a
// centimetre from the lens, far out of focus: each is a soft flat blot, a
// little brighter at its rim, and a wipe across the dome leaves a smear. One
// to a cell, kept inside it, in three sizes. No two alike: a grain of grit
// draws a lopsided blot, a dried drop a ring with a pale middle, a streak of
// grime a long one. They stay where they are on the picture and show only
// where a lamp lights them.
float fv_dustGrains(vec2 p, float n, float seed, float keep) {
  vec2 q = p * n + seed;
  vec2 id = floor(q), fq = fract(q);
  float r = mix(0.14, 0.36, fv_hash12(id + 11.7));
  vec2 ctr = r + (1.0 - 2.0 * r) * vec2(fv_hash12(id + 5.3), fv_hash12(id + 8.9));
  float h = fv_hash12(id + 6.1), turn = 6.2832 * fv_hash12(id + 7.7), ct = cos(turn), st = sin(turn);
  vec2 dq = fq - ctr;
  dq = vec2(ct * dq.x + st * dq.y, -st * dq.x + ct * dq.y) * vec2(1.0, 1.0 + 1.1 * h * h);
  float d = length(dq) / r + (fv_noise(fq * 7.0 + id * 3.7) - 0.5) * 0.45;
  float ring = step(0.72, fv_hash12(id + 9.4));
  float disc = (1.0 - smoothstep(0.78, 1.0, d)) * mix(0.62 + 0.38 * smoothstep(0.3, 0.9, d), 0.25 + 0.75 * smoothstep(0.55, 0.92, d), ring);
  return disc * step(keep, fv_hash12(id + 3.1)) * (0.2 + 0.8 * fv_hash12(id + 2.2));
}
float fv_lensDust(vec2 uv, float aspect) {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float m = fv_dustGrains(p, 7.0, 0.0, 0.5) + 0.6 * fv_dustGrains(p, 17.0, 31.7, 0.35) + 0.35 * fv_dustGrains(p, 41.0, 77.1, 0.3);
  float wipe = fv_noise(vec2(dot(p, vec2(0.8, 0.6)) * 1.6, dot(p, vec2(-0.6, 0.8)) * 11.0));
  return m + 0.45 * smoothstep(0.5, 0.9, wipe) * (0.4 + 0.6 * fv_noise(p * 2.3 + 4.0));
}

vec3 fv_tonemap(vec3 x) {
  // filmic shoulder with a gentle toe (Hable)
  const float A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3;
  vec3 y = ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
  float W = ${WHITE};
  float wy = ((W * (A * W + C * B) + D * E) / (W * (A * W + B) + D * F)) - E / F;
  return y / wy;
}

// the picture built up by the resolve pass: scene and fog, through the lens
vec3 sceneAt(vec2 p) { return fv_safe(texture2D(tHist, p).rgb); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uLensA, 1.0);
  // rolling shutter: rows are read top to bottom, so a turning camera skews
  uv.x += (0.5 - uv.y) * uSkew.x;
  uv.y += (0.5 - uv.y) * uSkew.y;
  // wide action-cam lens: strong barrel distortion, normalised to fill
  vec2 c = (uv - 0.5) * aspect;
  float r2 = dot(c, c);
  float k = uLensK, N = fv_lensN();
  float g = 1.0 + k * r2 + 0.25 * k * r2 * r2;
  vec2 cd = c * g / N;
  vec2 base = cd / aspect + 0.5; // where this pixel looks in the scene
  // Offsets below are worked out in the scene, as the lens sees them, and
  // carried onto the picture, which is what is read: a step in the scene is
  // 1/Dt as long on the picture across the radius and 1/Dr along it.
  float Dt = g / N, Dr = (1.0 + 3.0 * k * r2 + 1.25 * k * r2 * r2) / N;
  vec2 rh = r2 > 1e-9 ? c * inversesqrt(r2) : vec2(1.0, 0.0);
  #define ON_PICTURE(v, s) { vec2 e_ = (s) * aspect; float r_ = dot(e_, rh); v = ((e_ - rh * r_) / Dt + rh * r_ / Dr) / aspect; }
  // water on the dome
  // (refraction offset, coverage and run coverage, from the lens pass)
  vec4 w = texture2D(tLens, vUv);
  float film = uWetLens * smoothstep(0.45, 0.8, fv_noise(vUv * vec2(3.0, 2.0) + vec2(0.0, uTime * 0.05)));
  // the bend only shows where the blur already hides the detail, so a bead
  // never draws a sharp warped copy of what's behind it
  vec2 bend = w.xy * w.z * w.z + (vec2(fv_noise(vUv * 5.0 + uTime * 0.3), fv_noise(vUv * 5.0 + 5.0 - uTime * 0.3)) - 0.5) * 0.0018 * film;
${snowDome ? '' : '  bend.x += sin(vUv.y * 80.0 + uTime) * 0.0015 * w.w;\n'}  base += bend;
  vec2 at;
  ON_PICTURE(at, bend)
  at += uv;
  // lateral chromatic aberration toward the edges
  vec2 ca;
  ON_PICTURE(ca, (cd / aspect) * ${f(BODY.fringe)} * r2)
  vec3 col;
  col.r = sceneAt(at + ca).r;
  col.g = sceneAt(at).g;
  col.b = sceneAt(at - ca).b;
  // camera motion blur over a 1/30 s shutter
  // the sky sits on the far plane, where unprojecting blows up: treat it as
  // far scenery, which only moves with the camera's turn
  float dz = min(texture2D(tDepth, base + uJit).x, 0.9995);
  vec4 wp = uInvViewProj * vec4(base * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0);
  wp /= wp.w;
  vec4 pp = uPrevViewProj * wp;
  vec2 prevUv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 vel;
  ON_PICTURE(vel, clamp(base - prevUv, -0.04, 0.04) * uBlur)
  if (dot(vel, vel) > 1e-7) {
    // jittered taps: an even smear, never a row of ghost copies
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.31);
    vec3 mb = col;
    for (int i = 0; i < 8; i++) {
      float f = (float(i) + jit) / 8.0 - 0.5;
      mb += sceneAt(at + vel * f);
    }
    col = mb / 9.0;
  }
${
  DAY
    ? `  // the blowing snow, laid over the picture (its alpha: how much of the
  // picture shows between the flakes), and the small lamps, added
  vec4 fvDr = texture2D(tDrops, at);
  col = col * clamp(fvDr.a, 0.0, 1.0) + fv_safe(fvDr.rgb);`
    : `  // the rain, the splashes and the roof streams, drawn on the picture
  col += fv_safe(texture2D(tDrops, at).rgb);`
}
  vec3 soft = texture2D(tBloom, base).rgb;
  vec3 softer = texture2D(tBloomMid, base).rgb;
  // inside beads the picture is a soft, bent blur; runs smear it sideways
  // the dome is a centimetre from the lens: beads are far out of focus
  // inside a bead the picture is a soft, bent blur, with no hard rim
  col = mix(col, softer * 1.05, sqrt(w.z) * 0.9);
${
  snowDome
    ? `  col = mix(col, soft, film * 0.12);
  // snow and ice on the dome glow with the light that comes through them,
  // most of it from the overcast over the dome, so a touch brighter than the
  // white air; nothing behind them shows. Where the crust is thick (coverage
  // over 0.9) it lets less through and greys.
  vec3 fvFrost = mix((softer + texture2D(tBloomWide, base).rgb) * 0.5, vec3(${DAY ? DAY_AIR.map(f).join(", ") : "0.0"}) * 1.1, 0.65) * vec3(0.98, 1.0, 1.03);
  fvFrost *= mix(1.0, 0.84, smoothstep(0.93, 1.0, w.w));
  col = mix(col, fvFrost, w.w);
`
    : `  col = mix(col, soft, w.w * 0.6 + film * 0.12);
`
}  // bloom, plus veiling glare from the water film that streaks lights down
  vec3 glare = texture2D(tBloomWide, base).rgb;
  vec3 streak = texture2D(tStreak, base).rgb;
  col = mix(col, soft, uBloom) + glare * uBloom * (0.25 + uWetLens * 0.4) + streak * 0.004 * uWetLens * (0.4 + film);
${
  BODY.stars
    ? `  // the small aperture behind the dome draws six-point stars on the lamps
  // (config.js BODY.stars; none by default: a chest camera has no iris)${
    NVG
      ? `
  // (not through the tube: what it films then is the eyepiece, never
  // brighter than its phosphor, and the tube would amplify them into rays)`
      : ""
  }
  col += texture2D(tStar, base).rgb * ${f(BODY.stars)}${NVG ? " * (1.0 - uNvg)" : ""};
`
    : ""
}  // each bead gathers a little light from the lamps around it
  col += glare * w.z * w.z * 0.25;
  // exposure: metered average pulled toward a dark night grey
  float avgLog = texture2D(tAdapt, vec2(0.5)).r;
  float ev = clamp(-avgLog + ${KEY}, ${EVMIN}, ${EVMAX}) + uEV;
${
  NVG
    ? `  // Night vision (config.js BODY.nvg): what the camera films is the
  // monocular's eyepiece. The tube amplifies the faint light (and the near
  // infrared the illuminator throws) thousands of times and holds its own
  // brightness (its automatic brightness control, far slower to give up
  // than to clamp down); it is softer than the camera, rings every bright
  // point with a halo, sparkles with the noise of single photons the
  // harder it works, and shows it all in the green of its phosphor, in a
  // circle with black around it.
  if (uNvg > 0.5) {
    // (the automatic brightness can take the gain down only so far, NVG.floor
    // stops: a white lamp switched on under the tube is more than it can
    // give back, so what the beam lands on burns out and the tube's halo
    // swells round it; over: how far past that floor, 0..1)
    float nWant = -texture2D(tAdapt, vec2(0.5)).g + log2(${f(NVG.key)});
    float nEv = clamp(nWant, ${f(NVG.floor ?? EV_MIN)}, ${f(NVG.gain)}) + uEV;
    float over = clamp((${f(NVG.floor ?? EV_MIN)} - nWant) / 3.0, 0.0, 1.0);
    float nGain = exp2(nEv) * uNvgWarm;
    float nWork = clamp((nEv - 4.0) / ${f(NVG.gain - 4)}, 0.0, 1.0);
    // the tube's softness and its halos round bright points (a pool of the
    // illuminator's light is no point: only a little of the glow, or a lit
    // patch of ground swells into a cloud). The glows are the camera's, made
    // for a lens: their long faint tails, a few stops under a lamp, are
    // nothing to a camera, but the tube can be amplifying eighty times, and
    // a porch lamp's tails became a white cloud a tenth of the picture
    // across, burning further out the closer one came. A tube spreads light
    // only a short way (its halo is a disc a few percent of the eyepiece
    // across): so the glows are kept only as far as the light close round
    // the pixel goes (tTube, a level that is a small blur with no tails).
    // Over even ground the two agree and nothing changes.
    float nWide = luma(softer) * 0.12 + luma(soft) * (0.08 + 0.2 * over) + luma(glare) * (0.3 + 0.9 * over);
    float L = (luma(col) * 0.88 + min(nWide, luma(texture2D(tTube, base).rgb) * (0.8 + 1.2 * over))) * nGain;
    vec2 nfc = gl_FragCoord.xy;
    float nfr = fract(uFrame * 0.618);
    // photon noise, and scintillation: bright single sparks, more of them the harder it works
    float nn = fv_hash12(nfc + nfr * 517.0) - 0.5;
    float nn2 = fv_hash12(floor(nfc / 1.5) + nfr * 233.0) - 0.5;
    L += (nn * 0.8 + nn2 * 0.6) * (0.05 + 0.35 * nWork) * sqrt(max(L, 0.0) + 0.02);
    float spark = step(1.0 - (0.0006 + 0.004 * nWork), fv_hash12(nfc * 0.731 + nfr * 911.0));
    L += spark * (0.6 + 0.8 * fv_hash12(nfc + 3.0));
    // the tube saturates gently
    L = max(L, 0.0);
    float T = 1.0 - exp(-L * 1.35);
    // the fibre-optic plate's faint honeycomb, a few pixels across
    vec2 hx = nfc / 3.2;
    vec2 hr = vec2(hx.x + hx.y * 0.57735, hx.y * 1.1547);
    float comb = length(fract(hr) - 0.5);
    T *= 0.97 + 0.03 * smoothstep(0.2, 0.5, comb);
    // the eyepiece: a circle a little taller than the picture, darker toward its rim
    vec2 ec = (vUv - 0.5) * vec2(uLensA, 1.0);
    float er = length(ec) / (0.5 * ${f(NVG.circle)});
    T *= mix(0.62, 1.0, 1.0 - smoothstep(0.55, 1.0, er));
    float inside = 1.0 - smoothstep(0.975, 1.0, er);
    vec3 phos = vec3(${NVG.phosphor.map(f).join(", ")});
    vec3 nc = mix(vec3(0.0, 0.006, 0.002), phos, T) + vec3(0.35, 0.3, 0.35) * T * T * T;
    nc *= inside;
    nc += (fv_hash12(nfc + 0.5) - 0.5) / 255.0;
    gl_FragColor = vec4(clamp(nc, 0.0, 1.0), 1.0);
    #include <colorspace_fragment>
    return;
  }
`
    : ""
}  float gain = exp2(ev);
  col *= gain;
  // dust on the dome: the skin of it throws a little of every lamp over the
  // picture round it, and the grains and smears light up where a lamp is near
  // enough to be bright after the exposure (far from one they do not show)
  if (uLensDust > 0.0) {
    vec3 fvNear = glare * gain;
    col += fvNear * (0.05 * uLensDust) + max(fvNear - 0.12, 0.0) * (fv_lensDust(vUv, uLensA) * uLensDust * 0.9);
  }
  float gainN = clamp((ev + 1.0) / 6.5, 0.0, 1.0);
  // sensor noise: luminance grain plus blotchy chroma noise, both rising
  // with gain; the encoder smears what it can
  vec2 fc = gl_FragCoord.xy;
  float fr = fract(uFrame * 0.618);
  float n1 = fv_hash12(fc + fr * 431.0) - 0.5;
  vec2 cc = floor(fc / 2.0);
  float n2 = fv_hash12(cc * 1.37 + fr * 211.0) - 0.5;
  float n3 = fv_hash12(cc * 0.71 + fr * 97.0) - 0.5;
  float lum = luma(col);
  float sigma = (0.03 + 0.16 * gainN) * sqrt(max(lum, 0.0) + 0.015) * uGrain;
  col += vec3(n1) * sigma * 1.4 + vec3(n2, n3 * 0.6, -n2 - n3) * sigma * 1.3;
  float darkMask = 1.0 - smoothstep(0.02, 0.18, lum);
  col = mix(col, soft * gain, darkMask * 0.4 * gainN);
  col = max(col, 0.0);
  vec3 tm = fv_tonemap(col * ${LIFT});
  // in-camera sharpening from the 4 neighbours, luminance only and limited,
  // so bright lamps do not dig black rings. The neighbours sit as far apart
  // as the lens stretches the scene: about two pixels at the picture's
  // centre, one at its corners, which is the halo this camera has always had.
  vec2 px = uSharpen.x / (Dt * uRes);
  float e0 = luma(fv_tonemap(sceneAt(at + vec2(px.x, 0.0)) * gain * ${LIFT}));
  float e1 = luma(fv_tonemap(sceneAt(at - vec2(px.x, 0.0)) * gain * ${LIFT}));
  float e2 = luma(fv_tonemap(sceneAt(at + vec2(0.0, px.y)) * gain * ${LIFT}));
  float e3 = luma(fv_tonemap(sceneAt(at - vec2(0.0, px.y)) * gain * ${LIFT}));
  float lt = luma(tm);
  float sharp = clamp((lt - (e0 + e1 + e2 + e3) * 0.25) * uSharpen.y, -0.05, 0.05);
  // (beside a blown-out neighbour there is no detail to bring out, only a
  // dark ring to dig round the lamp)
  // (by day the white air and the snow are bright but not blown out, and they
  // are most of what any edge stands against: held off at a night's level,
  // nothing in a whiteout was ever sharpened)
  tm += sharp * (1.0 - smoothstep(${DAY ? "0.95, 1.0" : "0.6, 0.95"}, max(max(e0, e1), max(e2, e3))));
  // white balance under mixed lamps: the shadows drift (teal-green here)
  float l2 = luma(tm);
  tm = mix(tm, tm * vec3(${BODY.shadows.map(f).join(", ")}), 1.0 - smoothstep(0.0, 0.35, l2));
  tm = mix(vec3(l2), tm, ${f(BODY.saturation)});
  // the sensor's black level: deep shadows crush to black instead of
  // sitting on a grey veil
  tm = max(tm - ${f(BODY.black)}, 0.0) / (1.0 - ${f(BODY.black)});
  // vignette from the small lens behind the dome
  float vig = 1.0 - smoothstep(0.3, 1.3, length(c) * 1.05);
  tm *= mix(${f(BODY.corners)}, 1.0, vig);
  tm = clamp(tm, 0.0, 1.0);
  tm += (fv_hash12(fc + 0.5) - 0.5) / 255.0;
  gl_FragColor = vec4(tm, 1.0);
  #include <colorspace_fragment>
}`,
    {
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
      tHist: { value: null },
      tDrops: { value: dropsRT.texture },
      uJit: uniforms.uJit,
      tStar: { value: starRT.texture },
      tStreak: { value: streakRT.texture },
      tLens: { value: lensRT.texture },
      tDepth: { value: depthTexture },
      tBloom: { value: null },
      tBloomMid: { value: null },
      tBloomWide: { value: null },
      tAdapt: { value: null },
      uRes: uniforms.uOut,
      uTime: uniforms.uTime,
      uFrame: { value: 0 },
      uWetLens: { value: WEATHER.lensWater },
      uEV: { value: 0 },
      uBloom: { value: BODY.bloom },
      uLensDust: { value: WEATHER.lensDust ?? 0 },
      uFlash: uniforms.uFlash,
      uInvViewProj: { value: new THREE.Matrix4() },
      uPrevViewProj: uniforms.uPrevVP,
      uSkew: { value: new THREE.Vector2() },
      uBlur: { value: BODY.shutter },
      uGrain: { value: params.has("grain") ? Number(params.get("grain")) : BODY.grain }, // (lookdev: ?grain=0, a clean sensor)
      // in-camera sharpening: how far apart its taps are (picture pixels) and how hard it pushes
      uSharpen: { value: new THREE.Vector2(Number(params.get("shr")) || 1, params.has("shk") ? Number(params.get("shk")) : BODY.sharpen) },
      // night vision: whether the tube is down, and how far it has warmed up (0..1)
      uNvg: { value: 0 },
      uNvgWarm: { value: 0 },
      // (the tube's own short spread: a glow level with no long tails)
      ...(NVG ? { tTube: { value: null } } : {}),
    },
  );
  const viewProj = new THREE.Matrix4();
  const histViewProj = new THREE.Matrix4();
  const proj0 = new THREE.Matrix4();
  const lastPos = new THREE.Vector3(), lastDir = new THREE.Vector3(), pos = new THREE.Vector3(), dir = new THREE.Vector3();
  let havePrev = false;
  let haveHist = false;

  let shakeIx = 0;
  const jit = uniforms.uJit.value, fogJit = uniforms.uFogJit.value;
  let shaken = false;
  function shake(camera, i) {
    const [jx, jy] = SHAKE[i % SHAKE.length];
    jit.set(jx / SW, jy / SH);
    if (!shaken) proj0.copy(camera.projectionMatrix);
    // the picture moves by +jit in the buffer when the projection's centre
    // moves the other way
    const e = camera.projectionMatrix.copy(proj0).elements;
    e[8] -= 2 * jit.x;
    e[9] -= 2 * jit.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shaken = true;
  }
  function steady(camera) {
    if (!shaken) return;
    camera.projectionMatrix.copy(proj0);
    camera.projectionMatrixInverse.copy(proj0).invert();
    shaken = false;
  }
  uniforms.uLensK.value = LENS_K;
  uniforms.tSceneDepth.value = depthTexture;
  uniforms.tFog.value = volSoftRT.texture;

  let W = 16, H = 16, SW = 16, SH = 16;
  // (FINE: how many times finer the picture is than the size everything else
  // is counted from, main.js; the rain, the snow, the small lamps and the
  // water on the dome are soft things and stay at that size, DW by DH)
  let FINE = 1, LIGHT = false, DW = 16, DH = 16;
  // The middle's own drawing: its size, and the footprint its patterns are
  // computed at (main.js uFoot). Its reach is given on the picture and
  // carried through the lens to the scene (engine.js middleDrawing): square
  // pixels, FOVEA.density of them for a picture pixel at the centre whatever
  // size dynamic resolution has the wide drawing at (below SCENE_SHARE the
  // picture shrinks, and this with it), and never more than the picture has.
  let IW = 16, IH = 16, innerFoot = 1, middleOn = !!FOVEA;
  function sizeInner() {
    const m = middleDrawing(W, H, { ...FOVEA, density: (FOVEA.density || (LIGHT ? PICTURE.density : MIDDLE.density)) / FINE });
    [IW, IH] = m.size;
    innerFoot = m.foot;
    innerRT.setSize(IW, IH);
    occInRT?.setSize(IW, IH);
    const u = resolve.uniforms;
    u.uInRes.value.set(IW, IH);
    u.uInZoom.value.set(m.zoom[0], m.zoom[1]);
    u.uInPix.value.set((2 * m.covers[0]) / IW, (2 * m.covers[1]) / IH);
  }
  // Draw it: the same camera with its sides pulled in and its own shift, the
  // scene, and by day the fine shade from its own depth.
  function drawInner(scenery, camera, frame) {
    const u = resolve.uniforms, z = u.uInZoom.value, j = u.uInJit.value;
    const [jx, jy] = SHAKE[(shakeIx + 5) % SHAKE.length];
    j.set(jx / IW, jy / IH);
    const e = narrowed(camera.projectionMatrix.copy(proj0).elements, [z.x, z.y], j.x, j.y);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shaken = true;
    const T = uniforms.uTarget.value, tw = T.x, th = T.y, foot = uniforms.uFoot.value, bias = uniforms.uBias.value;
    T.set(IW, IH);
    uniforms.uFoot.value = innerFoot;
    uniforms.uBias.value = Math.log2(innerFoot);
    renderer.setRenderTarget(innerRT);
    renderer.clear();
    renderer.render(scenery, camera);
    T.set(tw, th);
    uniforms.uFoot.value = foot;
    uniforms.uBias.value = bias;
    if (occl) {
      const o = occl.uniforms;
      o.tScene.value = innerRT.texture;
      o.tDepth.value = innerDepth;
      o.uTexel.value.set(1 / IW, 1 / IH);
      o.uProj.value.set(e[0], e[5], e[8], e[9]);
      o.uProjZ.value.set(e[10], e[14]);
      o.uCamWorld.value.copy(camera.matrixWorld);
      o.uSpin.value = ((frame + 29) % 64) * 2.39996;
      draw(occl, occInRT);
      o.tScene.value = sceneRT.texture;
      o.tDepth.value = depthTexture;
      o.uTexel.value.set(1 / SW, 1 / SH);
    }
  }
  // How much of each small lit part shows: each draw's look at the scene's
  // depth goes into one of the part's sixteen slots, round and round, so
  // their average covers a full round of the shake. A cut fills every slot
  // with the one look there is. So does a captured frame's first draw, and
  // its later draws share the slots out between them: the frame owes nothing
  // to the one before it.
  let slot = 0;
  function watch(camera, k, cut) {
    if (!glow) return;
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(showsRT);
    const look = (s, fresh) => {
      uniforms.uLitSlot.value.set(s, fresh ? 1 : 0);
      renderer.render(glow.watch, camera);
    };
    if (SUB > 1 ? k === 0 : cut) {
      for (let s = 0; s < 16; s++) look(s, true);
      slot = 0;
    } else if (SUB > 1) {
      const m = Math.min(SUB, 16);
      for (let s = 0; s < 16; s++) if (s % m === k % m) look(s, true);
    } else look((slot = (slot + 1) % 16), false);
    renderer.autoClear = clears;
  }
  // The glow's levels from the scene just drawn, with the soft spots of the
  // small lit parts added to the first.
  function glowLevels(camera) {
    let src = sceneRT.texture, sw = SW, sh = SH;
    bloom.forEach((b, i) => {
      down.uniforms.tSrc.value = src;
      down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      down.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      draw(down, b.down);
      if (i === 0 && glow) {
        const clears = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(glow.spots, camera);
        renderer.autoClear = clears;
      }
      src = b.down.texture;
      sw = b.down.width;
      sh = b.down.height;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      const low = i === LEVELS - 2 ? bloom[LEVELS - 1].down : bloom[i + 1].up;
      up.uniforms.tSrc.value = bloom[i].down.texture;
      up.uniforms.tLow.value = low.texture;
      up.uniforms.uTexel.value.set(1 / low.width, 1 / low.height);
      up.uniforms.uMix.value = 0.62;
      draw(up, bloom[i].up);
    }
  }
  // The metering from one of the glow's small levels and the lagged
  // exposure. Returns the exposure's target.
  function expose(dt, prime) {
    meter.uniforms.tSrc.value = bloom[3].down.texture;
    meter.uniforms.tAll.value = bloom[LEVELS - 1].down.texture;
    draw(meter, lumRT);
    const prev = adapt[adaptIx], next = adapt[1 - adaptIx];
    adaptMat.uniforms.tPrev.value = prev.texture;
    adaptMat.uniforms.uDt.value = dt;
    adaptMat.uniforms.uPrime.value = prime || !primed ? 1 : 0;
    draw(adaptMat, next);
    primed = true;
    adaptIx = 1 - adaptIx;
    return next;
  }
  const api = {
    sceneRT,
    showsRT,
    final,
    vol,
    /** scene draws per frame (1 live, more in a capture) */
    sub: SUB,
    /** the size of the middle's second drawing, [width, height] (null where a frame has none: FOVEA) */
    get middle() {
      return FOVEA && middleOn ? [IW, IH] : null;
    },
    /** whether a frame here can have a middle of its own at all (a live frame on the high tier) */
    middleFits: !!FOVEA,
    /** main.js govern: the first thing a machine that falls behind gives up, and gets back */
    /** Night vision (config.js BODY.nvg): down (1) or not, and the tube's warm-up, 0..1. */
    setNvg(on, warm) {
      final.uniforms.uNvg.value = on;
      final.uniforms.uNvgWarm.value = warm;
      // the tube's automatic brightness clamps down within a few frames of a
      // bright light and gives it back over most of a second
      const tau = on && NVG?.abc ? NVG.abc : BODY.adapt;
      adaptMat.uniforms.uTau.value.set(tau[0], tau[1]);
    },
    setMiddle(on) {
      if (!FOVEA) return;
      middleOn = !!on;
      resolve.uniforms.uIn.value = middleOn ? 1 : 0;
    },
    /** a live frame by day keeps the air's mottle out of the old picture's range (AIRBOX) */
    airKept: AIRBOX > 0,
    builds: SUB > 1 || KEEP > 0,
    /** every pass's material (main.js builds their programs twice on a Mac) */
    materials: [vol, down, up, volSoft, star, lens, streak, meter, meterAir, adaptMat, resolve, final, ...(occl ? [occl] : [])],
    /** For a headset (vr.js), which draws its eyes without this chain: the
     *  light in the air as `camera` sees it, marched from `depth` (the depth
     *  of what that camera sees, drawn at the size of `raw`) into `raw`, then
     *  softened into `out` as the page softens its own. */
    airFor(camera, depth, raw, out, frame) {
      vol.uniforms.tDepth.value = depth;
      vol.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
      vol.uniforms.uCamWorld.value.copy(camera.matrixWorld);
      vol.uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      vol.uniforms.uFrame.value = frame;
      draw(vol, raw);
      volSoft.uniforms.tVol.value = raw.texture;
      volSoft.uniforms.tDepth.value = depth;
      // the page's taps, counted in the air's own pixels (its air is half the scene's size)
      volSoft.uniforms.uTexel.value.set(0.5 / raw.width, 0.5 / raw.height);
      draw(volSoft, out);
      vol.uniforms.tDepth.value = depthTexture;
      volSoft.uniforms.tDepth.value = depthTexture;
      volSoft.uniforms.tVol.value = volRT.texture;
      volSoft.uniforms.uTexel.value.set(1 / SW, 1 / SH);
    },
    /** For a headset: meter `src` (a small picture of what the eyes see, with
     *  a mip chain) under `air` (the air in front of it), step the lagged
     *  exposure on by dt as the page does, and return the target that holds
     *  it (its red: the metered log2 luminance). */
    meterFor(src, air, dt) {
      meterAir.uniforms.tSrc.value = src.texture;
      meterAir.uniforms.tVol.value = air.texture;
      meterAir.uniforms.tDepth.value = src.depthTexture ?? null;
      draw(meterAir, lumRT);
      const prev = adapt[adaptIx], next = adapt[1 - adaptIx];
      adaptMat.uniforms.tPrev.value = prev.texture;
      adaptMat.uniforms.uDt.value = dt;
      adaptMat.uniforms.uPrime.value = primed ? 0 : 1;
      draw(adaptMat, next);
      primed = true;
      adaptIx = 1 - adaptIx;
      return next;
    },
    /** The gain the camera body puts on a metered log2 luminance (the final
     *  pass's exposure, with its lookdev offset). */
    gainFor(avgLog) {
      return 2 ** (Math.min(EV_MAX, Math.max(EV_MIN, -avgLog + Math.log2(BODY.key))) + final.uniforms.uEV.value);
    },
    /** Exposure compensation in stops (the meter runs on underneath). */
    compensate(stops) {
      final.uniforms.uEV.value = stops;
    },
    /** Dust on the dome, 0..1. */
    lensDust(v) {
      final.uniforms.uLensDust.value = v;
    },
    /** The target the page's own exposure was last stepped into. */
    get exposure() {
      return adapt[adaptIx];
    },
    /** What the meter holds and the exposure it gives, in stops: read back
     *  from the card, so for a check or a look, never every frame. */
    reading() {
      const px = new Uint16Array(4);
      renderer.readRenderTargetPixels(adapt[adaptIx], 0, 0, 1, 1, px);
      const metered = THREE.DataUtils.fromHalfFloat(px[0]);
      return { metered, ev: Math.min(EV_MAX, Math.max(EV_MIN, -metered + Math.log2(BODY.key))) + final.uniforms.uEV.value, min: EV_MIN, max: EV_MAX };
    },
    /** Draw a full-target pass (a ShaderMaterial on VERT's triangle). */
    draw,
    /** w, h: the canvas (the picture). sw, sh: the scene behind the lens,
     *  which may be drawn smaller. */
    setSize(w, h, sw = w, sh = h, fine = 1, light = fine > 1) {
      if (w !== W || h !== H || fine !== FINE || light !== LIGHT) {
        W = w;
        H = h;
        FINE = fine;
        LIGHT = light;
        DW = Math.max(1, Math.round(w / fine));
        DH = Math.max(1, Math.round(h / fine));
        for (const t of hist) t.setSize(w, h);
        // On a finer picture the wide drawing's samples lie FINE times as
        // far apart in its pixels, and a weight that falls off within one
        // of them would leave each sample a dot with soft picture between
        // (seen on an Apple-silicon laptop as a fine screen of dots outside the
        // middle). Its samples keep the reach they have on a picture of the
        // usual size; the middle's own drawing, FOVEA.density of whose
        // samples fall on every pixel whatever the size, keeps the tight one.
        resolve.uniforms.uSharp.value.y = SHARP / (fine * fine);
        // and both drawings are multisampled less where the picture can be
        // finer (engine.js PICTURE; `light`, which main.js keeps on while
        // the middle is drawn): a target is made anew for it
        const want = msaa !== null ? Number(msaa) : high ? (light ? PICTURE.samples : 4) : 0;
        for (const [t, n] of [[sceneRT, want], [innerRT, FOVEA?.samples ?? want]]) {
          if (!t || t.samples === n) continue;
          t.samples = n;
          t.dispose();
        }
        dropsRT.setSize(DW, DH);
        // a small lamp's patch: the lens spreads a point of light by the
        // same share of the picture whatever its size, but never so little
        // that the patch falls between pixels (lookdev: ?core= scales it)
        uniforms.uCore.value.x = (Number(params.get("core")) || 1) * Math.max(0.45, DH / 1900);
        const qw = Math.max(1, Math.round(DW / 4)), qh = Math.max(1, Math.round(DH / 4));
        lensRT.setSize(qw, qh);
        lens.uniforms.uAspect.value = w / h;
        uniforms.uLensA.value = w / h;
        haveHist = false;
      }
      if (sw === SW && sh === SH) {
        if (FOVEA) sizeInner();
        return;
      }
      SW = sw;
      SH = sh;
      sceneRT.setSize(sw, sh);
      if (occRT) {
        occRT.setSize(sw, sh);
        occl.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      }
      volRT.setSize(Math.max(1, Math.round(sw / 2)), Math.max(1, Math.round(sh / 2)));
      volSoftRT.setSize(volRT.width, volRT.height);
      volSoft.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      const qw = Math.max(1, Math.round(sw / 4)), qh = Math.max(1, Math.round(sh / 4));
      starRT.setSize(qw, qh);
      streakRT.setSize(qw, qh);
      star.uniforms.uAspect.value = sw / sh;
      let bw = Math.max(1, Math.round(sw / 2)), bh = Math.max(1, Math.round(sh / 2));
      uniforms.uGlowRes.value.set(bw, bh);
      for (const b of bloom) {
        b.down.setSize(bw, bh);
        b.up.setSize(bw, bh);
        bw = Math.max(1, Math.round(bw / 2));
        bh = Math.max(1, Math.round(bh / 2));
      }
      if (FOVEA) sizeInner();
    },
    /** Render the scene through the camera into the canvas. drops: the scene
     *  holding the rain and anything else thin and fast, drawn onto the picture.
     *  prevViewProj: the camera's view-projection one frame earlier (for
     *  motion blur); skew: rolling-shutter skew in screen units; draws: how
     *  many of a captured frame's scene draws to make (a frame that only has
     *  to build the programs makes one). */
    render(scenery, drops, camera, dt, frame, prime = false, prevViewProj = null, skew = null, draws = SUB) {
      const n = Math.max(1, Math.min(SUB, draws));
      if (!shaken) shake(camera, SUB > 1 ? 0 : shakeIx++);
      camera.updateMatrixWorld();
      viewProj.multiplyMatrices(proj0, camera.matrixWorldInverse);
      // a cut (the walk looping round, a new lookdev frame, a resized
      // window) starts the picture again
      pos.setFromMatrixPosition(camera.matrixWorld);
      dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
      const cut = !haveHist || pos.distanceTo(lastPos) > 1.5 || dir.dot(lastDir) < 0.94;
      // has the camera moved since the last frame? (a centimetre, or about a
      // scene pixel's turn: the small lamps' table reads this. A captured
      // frame takes all its looks itself, so none of them is old.)
      uniforms.uLitMove.value = SUB > 1 || !haveHist ? 0 : Math.min(1, Math.max(pos.distanceTo(lastPos) / 0.01, Math.acos(Math.min(1, dir.dot(lastDir))) / 0.001));
      lastPos.copy(pos);
      lastDir.copy(dir);
      resolve.uniforms.uInvViewProj.value.copy(viewProj).invert();
      resolve.uniforms.uViewProj.value.copy(viewProj);
      resolve.uniforms.uCamPosF.value.copy(pos);
      resolve.uniforms.uEV.value = final.uniforms.uEV.value;
      let next = null;
      for (let k = 0; k < n; k++) {
        if (k > 0) shake(camera, k);
        renderer.setRenderTarget(sceneRT);
        renderer.clear();
        renderer.render(scenery, camera);
        watch(camera, k, cut);
        if (occl) {
          const e = camera.projectionMatrix.elements;
          occl.uniforms.uProj.value.set(e[0], e[5], e[8], e[9]);
          occl.uniforms.uProjZ.value.set(e[10], e[14]);
          occl.uniforms.uCamWorld.value.copy(camera.matrixWorld);
          occl.uniforms.uSpin.value = ((frame * SUB + k) % 64) * 2.39996;
          draw(occl, occRT);
        }
        if (k === 0) {
          // volumetrics at half resolution, from the first draw's depth
          vol.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
          vol.uniforms.uCamWorld.value.copy(camera.matrixWorld);
          vol.uniforms.uCamPos.value.copy(pos);
          vol.uniforms.uFrame.value = frame;
          fogJit.copy(jit);
          draw(vol, volRT);
          draw(volSoft, volSoftRT);
          // bloom, metering and exposure come from the first draw as well,
          // and before the build-up: its highlight knee follows this frame's
          // exposure, so no frame leans on the one before it
          glowLevels(camera);
          next = expose(dt, prime);
          resolve.uniforms.tAdapt.value = next.texture;
        } else if (k === n - 1) {
          // a captured frame's glow, again, now that each of its draws has
          // had its look at what shows
          glowLevels(camera);
        }
        if (FOVEA && middleOn) drawInner(scenery, camera, frame);
        steady(camera);
        resolve.uniforms.tHist.value = hist[histIx].texture;
        resolve.uniforms.uKeep.value = k > 0 ? 1 : SUB > 1 || cut ? 0 : KEEP;
        if (resolve.uniforms.uMove) resolve.uniforms.uMove.value.x = SUB > 1 ? 0 : 1;
        resolve.uniforms.uHistViewProj.value.copy(k > 0 ? viewProj : histViewProj);
        draw(resolve, hist[1 - histIx]);
        histIx = 1 - histIx;
      }
      histViewProj.copy(viewProj);
      haveHist = true;
      // where the camera was a frame ago, for the rain's streaks and the
      // motion blur (across a cut there is no frame ago: nothing smears)
      if (prevViewProj) final.uniforms.uPrevViewProj.value.copy(prevViewProj);
      else if (!havePrev || cut) final.uniforms.uPrevViewProj.value.copy(viewProj);
      // the rain, on the picture (at its own size: what draws into it counts
      // its pixels by uOut)
      const out = uniforms.uOut.value, ow = out.x, oh = out.y;
      out.set(DW, DH);
      renderer.setRenderTarget(dropsRT);
      if (DAY) {
        // (the snow lays itself over the picture: all of it shows to start with)
        const was = renderer.getClearAlpha();
        renderer.setClearAlpha(1);
        renderer.clear();
        renderer.setClearAlpha(was);
      } else renderer.clear();
      renderer.render(drops, camera);
      if (glow) {
        // and the small lamps, each a patch of light of its own (materials.js)
        const clears = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(glow.cores, camera);
        renderer.autoClear = clears;
      }
      out.set(ow, oh);
      // (only when a scene asks for them: config.js BODY.stars)
      if (BODY.stars) {
        star.uniforms.tBloom.value = bloom[0].up.texture;
        draw(star, starRT);
      }
      streak.uniforms.tBloomMid.value = bloom[1].up.texture;
      draw(streak, streakRT);
      lens.uniforms.uWetLens.value = final.uniforms.uWetLens.value;
      draw(lens, lensRT);
      // the camera body
      final.uniforms.tBloom.value = bloom[0].up.texture;
      final.uniforms.tBloomMid.value = bloom[1].up.texture;
      final.uniforms.tBloomWide.value = bloom[3].up.texture;
      if (NVG) final.uniforms.tTube.value = bloom[1].down.texture;
      final.uniforms.tHist.value = hist[histIx].texture;
      final.uniforms.uInvViewProj.value.copy(viewProj).invert();
      if (skew) final.uniforms.uSkew.value.copy(skew);
      final.uniforms.tAdapt.value = next.texture;
      final.uniforms.uFrame.value = frame;
      draw(final, null);
      if (!prevViewProj) final.uniforms.uPrevViewProj.value.copy(viewProj);
      havePrev = true;
    },
  };
  return api;
}
