// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The rig: wires the place (scene.js) to the kit's machinery (the lamps, the
// baked shadows and air, the weather, the camera body, the walker) and runs
// them on the host site's shared stage clock. A new scene should not need to
// change this file; what it does need is listed in references/kit.md.
import * as THREE from "three";
import { marks } from "./kit.js";
import { createStage, captureMode, reducedMotion, seeded, hashSeed, fontsReady } from "../_shared/stage.js";
import { BRIEF, BODY, WEATHER, WORLD, DAY, SOUNDSCAPE, ASKED } from "./config.js";
import { LAMPS, BLOCKERS, PLACE, PATH, SHOTS, buildPlace } from "./scene.js";
import * as SCENE from "./scene.js";
import { createMirror, buildGround, buildSnowGround } from "./ground.js";
import { lightList, buildLights, lightUniforms, buildGlare, buildFlames, MAX_VOL_LIGHTS } from "./lights.js";
import { bakeAirLight, MEDIA } from "./air.js";
import { buildSky, bakeEnvironment, reflectPlace, createLightning, buildSun, DAY_AIR, DAY_SNOW, SUN } from "./sky.js";
import { buildRain, buildCinders, buildSplashes, buildStreams, buildSnow } from "./rain.js";
import { createSound } from "./sound.js";
import { createPost } from "./post.js";
import { createPlayer, walkThroughs } from "./player.js";
import { detectQuality, drawsInSoftware, drawsOnCpu, renderScale, pixelBudget, linksFasterTwice } from "./quality.js";
import { buildHeightmap, buildFlowMap, bakeShadowMaps, bakeCanopy, bakeBounce, SM, HM, FIELD_STEPS, withHeightShadow } from "./shadows.js";
import { shadowCeiling, fieldCeiling, lensFill, PICTURE } from "./engine.js";
import { attachVr } from "./vr.js";
import { RIVER, buildRiver, riverSolids, withRiverMist } from "./river.js";
import { placeGlow, withHeadset } from "./materials.js";

const params = new URLSearchParams(location.search);
// lookdev only: ?dbg=raw skips the camera body; ?dbg=day also swaps the night
// for flat daylight on dry paint, to look at the models themselves (night,
// rain and noise hide what a visitor at one metre will still find);
// ?dbg=time logs each step of the load; any value exposes window.__fv
const DEBUG = params.get("dbg");
const BARE = DEBUG === "raw" || DEBUG === "day";
// the line sketch only: ?lines=1 builds the place and stops there, with no
// bake, light, weather or frame, and hands it to scripts/sketch.mjs, which
// draws it in lines and fingerprints it, or lets it be walked in lines (references/sketch.md)
const LINES = params.get("lines") === "1";
// (?lines=1&object=N: the scene's thing N alone at the origin, scene.js
// OBJECTS and buildObject, for its drawing from every side: sketch.mjs --objects)
const OBJECT = LINES && params.has("object") && SCENE.OBJECTS?.length && SCENE.buildObject ? Math.max(0, Math.min(SCENE.OBJECTS.length - 1, Number(params.get("object")) | 0)) : null;
// what was asked at the brief (config.js ASKED): no headset, or no sound at all
const NO_VR = ASKED?.vr?.want === false;
const SILENT = ASKED?.sound?.by === "none";
const shotParam = params.has("shot") ? Math.max(1, Math.min(SHOTS.length, Number(params.get("shot")) || 1)) - 1 : null;
const stillShot = params.get("still") === "1";
const clockShift = params.has("t0") ? Number(params.get("t0")) || 0 : null;
// lookdev only: ?weather=rain:0,wet:0.3,air:0.0012,lensWater:0 tries another
// night on the same place without editing config.js
for (const pair of (params.get("weather") ?? "").split(",")) {
  const [k, v] = pair.split(":");
  if (typeof WEATHER[k] === "number" && v !== undefined && Number.isFinite(Number(v))) WEATHER[k] = Number(v);
}
const canvas = document.getElementById("scene");
const ui = document.getElementById("ui");
const loader = document.getElementById("loader");
canvas.setAttribute("aria-label", BRIEF.canvasLabel);
document.getElementById("loader-mark").textContent = BRIEF.loader[0];

function fail() {
  loader.hidden = true;
  document.getElementById("fallback").hidden = false;
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // the scene target multisamples instead
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: captureMode,
  });
} catch {
  fail();
  throw new Error("WebGL unavailable");
}
const gl = renderer.getContext();
// lookdev only: ?cold=<anything> makes every shader's text new to the
// browser, so nothing comes out of its shader cache: how a first visit runs
if (params.has("cold")) {
  const source = gl.shaderSource.bind(gl);
  gl.shaderSource = (shader, text) => source(shader, `${text}\n// ${params.get("cold").replace(/[^\w.-]/g, "")}`);
}
// How long each step of the load took (milliseconds since the page opened),
// for study().load. A browser hands drawing to another process and returns at
// once, so by default these are the script's own time. With ?dbg=time every
// mark first reads one pixel back, which waits for the graphics card to
// finish (gl.finish() does not, in Chromium), and is logged: the way to find
// what a slow load is spending its time on.
const loadMarks = [];
let markTarget = null;
const mark = (label) => {
  if (DEBUG === "time") {
    markTarget ??= new THREE.WebGLRenderTarget(1, 1);
    renderer.readRenderTargetPixels(markTarget, 0, 0, 1, 1, new Uint8Array(4));
  }
  loadMarks.push([label, Math.round(performance.now())]);
  if (DEBUG === "time") console.log(`[fv] ${label} ${loadMarks.at(-1)[1]} ms`);
};
const software = drawsInSoftware(gl);
const onCpu = drawsOnCpu(gl); // true in a capture as well, which is otherwise drawn as on a graphics card
const quality = detectQuality(gl);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
// counted over a whole frame (render() resets it), for study()
renderer.info.autoReset = false;
const drawn = { calls: 0, triangles: 0 };

const rand = seeded(hashSeed(BRIEF.seed));
// in a headset (vr.js), the light in the air in front of an eye; on the page
// nothing is in front: everything shows through. By day the air is held as
// its mean light and thickness (glsl.js AIR_AT), and a headset too light to
// march it still stands in the white: an even air of the blizzard's
// thickness at chest height, lit by the overcast.
const SNOWY = !!DAY && WEATHER.snow > 0;
// a place on uneven ground (config.js WORLD.terrain): the scene builds its own
// ground (buildPlace returns it as `ground`, with `heightAt`), so the kit's
// flat floor and its wet mirror are left out
const TERRAIN = !!WORLD.terrain;
// roofs over open ground (blockers with y0, their underside): under one the
// dome takes no more rain and sheds what it has
const ROOFS = BLOCKERS.filter((b) => b.y0 > 0 && b.h > 0);
let lensWet = WEATHER.lensWater;
const NO_AIR = DAY ? new THREE.DataTexture(new Float32Array([...DAY_AIR, WEATHER.air * 0.9]), 1, 1, THREE.RGBAFormat, THREE.FloatType) : new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NO_AIR.needsUpdate = true;
const windDir = new THREE.Vector2(WEATHER.wind[0], WEATHER.wind[1]).normalize();
// what the wind's gusts do: one figure for all three, or one each (in air a
// hundredth as dense as ours a storm is seen, not heard, and pushes nobody)
const GUSTS = typeof WEATHER.gusts === "object" ? { sound: 0, shake: 0, drive: 0, ...WEATHER.gusts } : { sound: WEATHER.gusts, shake: WEATHER.gusts, drive: WEATHER.gusts };
const uniforms = {
  uTime: { value: 0 },
  uWet: { value: WEATHER.wet },
  uRain: { value: WEATHER.rain },
  uWind: { value: windDir.clone().multiplyScalar(0.6 + GUSTS.drive) },
  uWindV: { value: new THREE.Vector3(windDir.x, 0, windDir.y).multiplyScalar(WEATHER.windSpeed * 0.75) },
  uFlash: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() },
  // a clear day's sky as the place changes it (sky.js): its light scaled, and
  // a veil over it (smoke, dust: its radiance, and how much of the sky it hides)
  uSkyGain: { value: new THREE.Vector3(1, 1, 1) },
  uSkyVeil: { value: new THREE.Vector4(0, 0, 0, 0) },
  uRes: { value: new THREE.Vector2(1, 1) },
  uMirrorRes: { value: new THREE.Vector2(1, 1) },
  // the blockers' height map and the baked shadow maps of every lamp
  tHM: { value: null },
  tCeil0: { value: null },
  tCeil1: { value: null },
  tCeil2: { value: null },
  tGnd0: { value: null },
  tGnd1: { value: null },
  tGnd2: { value: null },
  // what the fittings throw: the shared pattern, each lamp's kind and, per
  // three.js light slot, the lamp it carries (lights.js fills these in)
  tCookie: { value: null },
  uCookieTan: { value: 1 },
  uLKind: { value: new Float32Array(MAX_VOL_LIGHTS) },
  uFvChan: { value: new Int32Array(SM.lights) },
  // the camera's side (post.js fills these in): the picture's size, the
  // lens, where this frame's scene was shifted to, and the scene's depth and
  // fog for the rain, which is drawn on the picture itself
  uOut: { value: new THREE.Vector2(1, 1) },
  uLensK: { value: 0 },
  uLensA: { value: 16 / 9 },
  uJit: { value: new THREE.Vector2() },
  uFogJit: { value: new THREE.Vector2() },
  tSceneDepth: { value: null },
  tFog: { value: null },
  // where the camera was a frame ago (its view and projection in one)
  uPrevVP: { value: new THREE.Matrix4() },
  // lit glass (materials.js): the size in pixels of what is being drawn; the
  // least width a part is stretched to there and how much of its light is
  // drawn (both for the ground's mirror); whether small parts are left to
  // their patches on the picture, and the sizes (the part's short side, in
  // scene pixels) between which a patch gives way to the part's own pixels
  uTarget: { value: new THREE.Vector2(1, 1) },
  uLitMin: { value: 0 },
  uLitGain: { value: 1 },
  uLitPatches: { value: 0 },
  uLitSplit: { value: new THREE.Vector2(4, 9) },
  // the glow's first level: its size, and for the soft spots their strength,
  // their least radius there and how fast the air dims them with distance
  uGlowRes: { value: new THREE.Vector2(8, 8) },
  uGlow: { value: new THREE.Vector3(params.has("glow") ? Number(params.get("glow")) : 1, Number(params.get("glowmin")) || 1.75, WEATHER.air * 1.15) },
  // a small lamp's patch on the picture: how far the lens spreads a point of
  // light (picture pixels, set with the picture's size by post.js), its
  // strength, the light too faint to be worth a pixel, and whether a lamp
  // plainly behind something large is dropped at once (lookdev: ?lithide=0)
  uCore: { value: new THREE.Vector4(0.5, params.has("corek") ? Number(params.get("corek")) : 1, 0.004, params.get("lithide") === "0" ? 0 : 1) },
  // how much of each lit part shows: a table, sixteen pixels a part, and
  // which of the sixteen this draw fills (post.js keeps both)
  tLitShows: { value: null },
  uLitShowsRes: { value: new THREE.Vector2(64, 16) },
  uLitSlot: { value: new THREE.Vector2(0, 1) },
  uLitMove: { value: 0 },
  // how much of a scene pixel one sample of a pattern stands for (1 is all
  // of it), and the same as mip levels: under the build-up, patterns are
  // worked out finer than a scene pixel and the frames average them
  uFoot: { value: 1 },
  uBias: { value: 0 },
  // a headset's (vr.js, glsl.js "in a headset"; on the page these stay as
  // set here and no program the page draws its picture with reads them): the
  // light in the air in front of the eye being drawn, whether a drop keeps
  // its own depth, how much of the dome's blur drops passing close get, and
  // whether the surfaces shade as cheaply as they can
  tFvAir: { value: NO_AIR },
  // (by day: the eye's projection, undone, which says how far a point is)
  uFvProjInv: { value: new THREE.Matrix4() },
  uFvEye: { value: 0 },
  uFvNear: { value: 1 },
  uFvLite: { value: 0 },
  // night vision (config.js BODY.nvg): 1 while the tube is down. Every
  // material then shows what it hands back in the near infrared (materials.js
  // NIR_GLSL) instead of its colour: leaves bright, bark and soil grey.
  uFvNvg: { value: 0 },
  // the walker's headlamp for the light in the air (post.js): where it is,
  // where it points, its colour times its strength (zero while off), and its
  // beam (cos of the edge, cos where the edge's fade ends, the hot spot's
  // width in radians, the flood's share)
  uHlPos: { value: new THREE.Vector3() },
  uHlDir: { value: new THREE.Vector3(0, 0, -1) },
  uHlI: { value: new THREE.Vector3() },
  uHlCone: { value: new THREE.Vector4(0.8, 0.9, 0.16, 0.1) },
  // the lamps that move (lights.js move), for the light in the air (post.js):
  // how many, where each is and points, its colour times its strength, its
  // cone (cos of the edge, cos where the fade ends)
  uMvN: { value: 0 },
  uMvPos: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uMvDir: { value: [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0)] },
  uMvI: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uMvCone: { value: [new THREE.Vector2(0.5, 0.6), new THREE.Vector2(0.5, 0.6)] },
  // daylight (config.js DAY; shadows.js): the top-down map of everything
  // drawn, which says how much of the overcast reaches a point, and the
  // ground's share of it, baked from that; which way the wind blows, and how
  // much snow lies on what faces up (materials.js)
  tCanopy: { value: null },
  tGroundVis: { value: null },
  // a clear sun on level ground (shadows.js bakeBounce): the light the ground
  // throws back up, how the sun stands now beside when that was drawn (times
  // pi), and what a place adds of its own (rig.bounce, lux)
  tBounce: { value: null },
  uBounce: { value: new THREE.Vector3(Math.PI, Math.PI, Math.PI) },
  uBounceAdd: { value: new THREE.Vector3() },
  uWindDir: { value: windDir.clone() },
  uSnowCover: { value: params.has("cover") ? Number(params.get("cover")) : 1 },
};
// how much of a lamp's own glass the wet ground mirrors (1 is all of its
// light; a little under it keeps the streak's core from clipping white)
const LIT_MIRROR = params.has("litmirror") ? Number(params.get("litmirror")) : 0.8;
// the least width lit glass is drawn at in the mirror, which is drawn once
// and never built up
const LIT_MIN_MIRROR = 2;
// (lookdev: ?foot= holds the pattern footprint; 1 is a whole scene pixel)
const heldFoot = params.has("foot") ? Math.max(0.2, Math.min(1, Number(params.get("foot")) || 1)) : null;

const scene = new THREE.Scene();
const drops = new THREE.Scene(); // rain and anything else thin and fast: drawn after the lens, on the picture
// for every small lit part: a soft spot, drawn into the glow; a patch of light, drawn on the picture; and a point that watches how much of it shows
const glow = (scene.userData.glow = { spots: new THREE.Scene(), cores: new THREE.Scene(), watch: new THREE.Scene(), parts: 0 });
const camera = new THREE.PerspectiveCamera(BODY.fov, 16 / 9, 0.06, 1500); // the lens, before its distortion

// The renderer and the checks drive the page from outside: a tool opens it,
// waits for it to load, then looks for window.__SKILLBAY__, often with a time
// limit of a few seconds. They run where the browser draws on the CPU, and
// there that look cannot get in once the bakes and the first frame are under
// way: it waits behind every pixel of them, a quarter of a minute or more.
// So on such a browser the page finishes loading and leaves half a second
// for the first look before any of that work starts. (A page drawn on a
// graphics card starts at once.)
const firstLook = () =>
  new Promise((resolve) => {
    const go = () => setTimeout(resolve, 500);
    if (document.readyState === "complete") go();
    else addEventListener("load", go, { once: true });
    setTimeout(resolve, 5000);
  });

async function build() {
  setStep(BRIEF.loader[1]);
  if (onCpu) await firstLook();
  await fontsReady();
  // (lettering is cut from this face's own outlines, kit.js "decals": asked
  // for by name, whatever the page's own text happens to use)
  await Promise.race([document.fonts?.load?.('800 32px "Archivo Variable"') ?? null, new Promise((done) => setTimeout(done, 4000))]).catch(() => {});
  mark("fonts");
  const env = bakeEnvironment(renderer, uniforms, LAMPS, PLACE.sky, !!PLACE.reflect);
  mark("environment");
  scene.background = null;
  const sky = LINES ? null : buildSky({ scene, uniforms, sky: PLACE.sky });
  // the lamps first: everything else is lit by this one list
  const list = lightList(LAMPS);
  const lightU = lightUniforms(list, uniforms, PLACE.pattern);
  // the place itself: its models, and what a body can't walk through
  const ctx = { scene, drops, renderer, uniforms, lightU, env, rand, quality, step: setStep };
  const place = OBJECT !== null ? await SCENE.buildObject({ ...ctx, item: SCENE.OBJECTS[OBJECT] }) : await buildPlace(ctx);
  // a river that glows (config.js WORLD.river): its water, and its channel kept clear of walkers
  if (RIVER && OBJECT === null) {
    buildRiver({ scene, uniforms, env, withHeightShadow, withHeadset });
    place.solids.push(...riverSolids());
  }
  mark("place");
  if (LINES) return { place, lines: true };
  // (on uneven ground the ground goes in too: the scene's terrainAt, the
  // ground alone where a walker can stand on things over it, else heightAt)
  uniforms.tHM.value = buildHeightmap(BLOCKERS, TERRAIN ? (place.terrainAt ?? place.heightAt) : null);
  // (snow hands nothing back as a mirror: by day the mirror is never drawn,
  // and kept the least size there is)
  const footings = !SNOWY && !TERRAIN && PLACE.surface?.sealReflections ? BLOCKERS : [];
  const mirror = createMirror(renderer, SNOWY || TERRAIN ? 0.01 : quality === "low" ? 0.33 : 0.5, scene, footings);
  const snowGround = SNOWY && !TERRAIN ? buildSnowGround({ scene, env, uniforms, renderer, quality, surface: PLACE.surface }) : null;
  const ground = TERRAIN ? place.ground : snowGround ? snowGround.mesh : buildGround({ scene, env, mirror, uniforms, renderer, quality, surface: PLACE.surface });
  mark("ground");
  let canopy = null;
  if (DAY) {
    // how much of the overcast every point sees, from a map of everything drawn
    setStep("Reading the sky");
    canopy = bakeCanopy(renderer, scene);
    uniforms.tCanopy.value = canopy.canopy;
    uniforms.tGroundVis.value = canopy.groundVis;
    mark("canopy");
  }
  setStep("Casting the shadows");
  const shadowMaps = bakeShadowMaps({ renderer, blockers: BLOCKERS, list, tHM: uniforms.tHM.value, terrain: TERRAIN, sun: SUN?.dir ?? null });
  shadowMaps.ceil.forEach((t, i) => (uniforms["tCeil" + i].value = t));
  shadowMaps.ground.forEach((t, i) => (uniforms["tGnd" + i].value = t));
  mark("shadows");
  // by day the light from everywhere is the sky's: DAY.lux on open level
  // ground from above, and the ground's share of it (and of the sun's) from below
  const ambient = DAY ? { sky: DAY.sky, ground: DAY_SNOW.map((v) => (v * Math.PI) / DAY.lux), strength: DAY.lux } : PLACE.ambient;
  const lights = buildLights({ scene, list, quality, channels: uniforms.uFvChan.value, ambient });
  // a clear day's sun (config.js DAY.sun), its shadows drawn again every frame
  // only when something in the place moves
  let moving = false;
  if (SUN) scene.traverse((o) => (moving ||= !!o.userData.moves && !!o.castShadow));
  const sun = SUN ? buildSun({ scene, quality, top: Math.max(SM.maxH, HM.maxH), moving }) : null;
  const headlamp = BODY.headlamp ? buildHeadlamp(lights) : null;
  // the light the lit ground throws back up, and the sun as it stood for it
  let bounce = null;
  if (sun && !TERRAIN) {
    uniforms.tBounce.value = bakeBounce(renderer, scene, canopy, [sky.mesh], 0.2126 * DAY_SNOW[0] + 0.7152 * DAY_SNOW[1] + 0.0722 * DAY_SNOW[2]).texture;
    bounce = sun.color.clone().multiplyScalar(sun.intensity / Math.PI);
    mark("bounce");
  }
  // the reflections, from inside the place as it now stands lit
  const reflect = PLACE.reflect ? reflectPlace(renderer, scene, env, PLACE.reflect) : null;
  if (reflect) {
    reflect();
    mark("reflections");
  }
  if (DEBUG === "day") {
    for (const l of lights.lights) l.visible = false;
    lights.hemi.visible = sky.mesh.visible = false;
    scene.background = new THREE.Color(0.62, 0.7, 0.78);
    scene.add(new THREE.HemisphereLight(new THREE.Color(0.9, 0.95, 1.0), new THREE.Color(0.42, 0.4, 0.38), 2.2));
    const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.96, 0.88), 2.6);
    sun.position.set(-40, 80, 55);
    scene.add(sun, sun.target);
    uniforms.uWet.value = 0;
    // an ordinary lens: the body's wide one is drawn undistorted here, and
    // stretches everything off-centre (?fov= sets another)
    camera.fov = Number(params.get("fov")) || 70;
    camera.updateProjectionMatrix();
  }
  // the light baked into the air holds still: a lamp that moves is left out
  // of it (its beam is marched as the picture is drawn) by holding it dark
  // (every lamp is baked at its share in the air, lights.js `air`)
  const movers = list.map((l, i) => (l.move ? i : -1)).filter((i) => i >= 0);
  const lit = list.map((l, i) => lightU.uLCol.value[i]?.clone());
  list.forEach((l, i) => lightU.uLCol.value[i]?.multiplyScalar(l.move ? 0 : l.air));
  const air = bakeAirLight({ renderer, lightU, uniforms, quality });
  list.forEach((l, i) => lit[i] && lightU.uLCol.value[i].copy(lit[i]));
  uniforms.uMvN.value = movers.length;
  movers.forEach((i, k) => {
    const l = list[i];
    uniforms.uMvI.value[k].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.cd * l.air);
    uniforms.uMvCone.value[k].set(Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra)));
  });
  buildGlare({ scene, lightU, list, tFvAir: uniforms.tFvAir, uFvProjInv: uniforms.uFvProjInv });
  // open fires: the flames over each (lights.js buildFlames; their light is the lamps')
  if (place.fires?.length) buildFlames({ scene, uniforms, fires: place.fires, radiance: PLACE.flames ?? 420 });
  mark("air");
  // the weather: all of it drawn on the picture, after the lens
  let rain = null, splash = null, streams = null;
  if (SNOWY) {
    // (the blowing snow takes the rain's place: vr.js thins it the same way)
    setStep("Turning on the wind");
    rain = buildSnow({ scene: drops, uniforms, lightU, rand, quality });
    if (params.has("sng")) rain.setGain(Number(params.get("sng")));
  } else if (WEATHER.rain > 0) {
    setStep("Turning on the rain");
    rain = buildRain({ scene: drops, uniforms, lightU, rand, quality });
    if (params.has("rg")) rain.setGain(Number(params.get("rg")));
    splash = buildSplashes({ scene: drops, uniforms, lightU, rand, quality });
    if (params.has("sg")) splash.mesh.material.uniforms.uGain.value = Number(params.get("sg"));
    if (place.spouts?.length) streams = buildStreams({ scene: drops, uniforms, lightU, spots: place.spouts, rand });
  } else if (WEATHER.ash > 0 || place.embers?.length) {
    // a dry night by a great fire: ash coming down, embers going up off the
    // fires (rain.js buildCinders; a wet one has rain instead)
    setStep("Stoking the fires");
    rain = buildCinders({ scene: drops, uniforms, lightU, rand, quality, ash: WEATHER.ash ?? 0, embers: place.embers ?? [] });
    if (params.has("cg")) rain.setGain(Number(params.get("cg")));
  }
  // (lookdev: ?air=haze or ?air=rain swaps what fills the air)
  let medium = MEDIA[params.get("air")] ?? PLACE.medium ?? (SNOWY ? MEDIA.blizzard : WEATHER.rain > 0 ? MEDIA.rain : MEDIA.haze);
  // (and the mist on a glowing river, marched on its own)
  if (RIVER && !params.has("nomist")) medium = withRiverMist(medium);
  // a medium that tears spindrift off the tops reads what the wind blows over
  if (medium.uniforms?.tFlow) medium.uniforms.tFlow.value = buildFlowMap(BLOCKERS, PLACE.mounds ?? []);
  const post = createPost({ renderer, quality, uniforms, lightU, air, glow, medium, movers: place.movers });
  mark("weather and camera");
  const player = createPlayer({ camera, canvas, colliders: place.solids, path: PATH, shots: SHOTS, gusts: GUSTS.shake, calm: reducedMotion && !captureMode, push: place.push, onEngage: padEngaged, heightAt: place.heightAt, stops: PLACE.stops, rest: PLACE.rest });
  if (shotParam !== null) player.setShot(shotParam);
  // lookdev only: ?shot=1&cam=x,y,z,lx,ly,lz frames any spot
  if (shotParam !== null && params.has("cam")) {
    const c = params.get("cam").split(",").map(Number);
    if (c.length === 6 && c.every(Number.isFinite)) player.setShot({ pos: c.slice(0, 3), look: c.slice(3), roll: 0 });
  }
  const lightning = createLightning({ rand, every: WEATHER.lightning, duration: 600 });
  const sound = createSound({ rain: WEATHER.rain, gusts: GUSTS.sound, wet: WEATHER.wet, snow: SNOWY ? WEATHER.snow : 0, rand: seeded(hashSeed(BRIEF.seed + " sound")), scape: SOUNDSCAPE });
  // a silent page, as asked: nothing ever starts it
  if (SILENT) sound.start = () => {};
  // the day's lights as a place may turn them (place.update's rig): the sun
  // and the fill from the sky as three.js lights (intensity in lux, color),
  // the sky's own two uniforms, what the air scatters from all round and from
  // the sun, the camera's exposure, and redraw() after something that casts
  // a shadow has moved or gone
  const rig = {
    // (the renderer: for a picture a place draws of its own, which hands the render target back as it found it)
    renderer,
    sun,
    fill: lights.hemi,
    sky: { gain: uniforms.uSkyGain.value, veil: uniforms.uSkyVeil.value },
    air: post.vol.uniforms,
    post,
    // (the lamps as lights.js holds them, in LAMPS' order: a place that lights a fire part way through sets that lamp's `gain`, 0 to 1)
    lamps: list,
    redraw(sunToo = true) {
      renderer.shadowMap.needsUpdate = true;
      if (sun && sunToo) sun.shadow.needsUpdate = true;
    },
    // (light from elsewhere that the ground throws back up, in lux on a face turned down: a Vector3 to set; and the reflections taken again, PLACE.reflect)
    bounce: uniforms.uBounceAdd.value,
    reflect,
  };
  return { place, mirror, ground, snowGround, list, movers, lightU, shadowMaps, lights, headlamp, sun, bounce, rain, splash, streams, post, player, lightning, sound, rig };
}

// ---- the walker's own lights (config.js BODY.headlamp, BODY.nvg)
//
// A headlamp on the forehead: a spot that follows where the walker looks, a
// little down, with a real-time shadow map (it moves with every step, so
// nothing about it can be baked). Its beam is a tight hot spot inside a wide
// flood with a faint ring from the reflector, drawn as the light's own
// pattern (a small texture made here from that profile). With night vision
// on, the same light becomes the monocular's infrared illuminator: a smoother,
// narrower beam the eye cannot see. The headlamp can still be switched on
// under the tube (L): its white light is hundreds of times the illuminator's,
// so the tube's automatic brightness clamps down hard within a few frames
// (post.js, BODY.nvg.abc), what the beam lands on burns out pale and haloed,
// and everything outside it drops into black, as through a real tube.
// (lookdev: ?ir= tries another strength for the illuminator)
const IR_CD = params.has("ir") ? Number(params.get("ir")) || 0 : BODY.nvg?.ir ?? 0;
const LAMP_PROFILE = (th, H) => (H.flood ?? 0.1) + (1 - (H.flood ?? 0.1)) * Math.exp(-((th / H.spot) ** 2)) + 0.05 * Math.exp(-(((th - H.spot * 1.7) / (H.spot * 0.35)) ** 2));
const IR_PROFILE = (th, N) => (N.flood ?? 0.25) + (1 - (N.flood ?? 0.25)) * Math.exp(-((th / (N.irAngle * 0.5)) ** 2));
function beamTexture(angle, profile) {
  const n = 128, data = new Uint8Array(n * n * 4), t = Math.tan(angle);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const r = Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2;
      const v = Math.round(255 * Math.min(1, profile(Math.atan(r * t))));
      data.set([v, v, v, 255], (j * n + i) * 4);
    }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
function buildHeadlamp(lights) {
  const H = BODY.headlamp, N = BODY.nvg;
  const light = new THREE.SpotLight(new THREE.Color(...H.color), H.cd, H.reach ?? 0, H.angle, H.penumbra, 2);
  light.castShadow = true;
  // (1024 is plenty: over the beam's cone that is a centimetre at 5 m, and the
  // lamp sits beside the lens, so its shadows show only as thin rims. Drawn
  // every frame, 2048 cost 2.7 ms on a high-DPI laptop for nothing seen)
  const mapSize = quality === "low" ? 512 : 1024;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.camera.near = 0.2;
  light.shadow.camera.far = H.reach ?? 50;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.025;
  light.shadow.radius = 1.5;
  light.shadow.autoUpdate = true; // every frame: it moves with every step
  const lampMap = beamTexture(H.angle, (th) => LAMP_PROFILE(th, H));
  const irMap = N ? beamTexture(N.irAngle, (th) => IR_PROFILE(th, N)) : null;
  light.map = lampMap;
  scene.add(light, light.target);
  // the lamps' own shadows are drawn only when the pool changes
  for (const l of lights.lights) l.shadow.autoUpdate = false;
  const dir = new THREE.Vector3(0, 0, -1);
  const tube = !!N && params.get("nvg") === "1";
  return {
    light,
    // (the lamp is off under the tube unless asked for: ?nvg=1&lamp=1)
    lamp: params.has("lamp") ? params.get("lamp") !== "0" : !tube,
    nvg: tube,
    // the lamp as it was when the tube came down, to put back when it goes up
    lampBefore: !tube,
    // when night vision last came on, for the tube's warm-up
    since: -10,
    dir,
    lampMap,
    irMap,
  };
}
// the headlamp follows the head: where the camera looks, a little down,
// turning a beat behind the chest
const hlFwd = new THREE.Vector3(), hlUp = new THREE.Vector3(0, 1, 0), hlRight = new THREE.Vector3();
function aimHeadlamp(hl, dt, T, steady) {
  const H = BODY.headlamp, N = BODY.nvg;
  camera.getWorldDirection(hlFwd);
  hlRight.crossVectors(hlFwd, hlUp).normalize();
  hlFwd.applyAxisAngle(hlRight, -H.tilt);
  const k = steady || dt > 0.5 ? 1 : 1 - Math.exp(-dt / 0.08);
  hl.dir.lerp(hlFwd, k).normalize();
  const flat = Math.hypot(hlFwd.x, hlFwd.z) || 1;
  hl.light.position.set(camera.position.x + (hlFwd.x / flat) * H.mount[1], camera.position.y + H.mount[0], camera.position.z + (hlFwd.z / flat) * H.mount[1]);
  hl.light.target.position.copy(hl.light.position).addScaledVector(hl.dir, 10);
  hl.light.target.updateMatrixWorld();
  const tube = hl.nvg && N;
  // night vision: the illuminator instead of the lamp, and the tube's warm-up
  // (a second or so to come up, with a flicker as the power supply settles)
  const warm = tube ? Math.min(1, Math.max(0, (T - hl.since) / 0.9)) : 0;
  // (under the tube with the lamp on as well, the lamp's beam is what counts:
  // its white light in the tube's units, N.white, plus the illuminator)
  const ir = tube && !hl.lamp;
  hl.light.map = ir ? hl.irMap : hl.lampMap;
  hl.light.angle = ir ? N.irAngle : H.angle;
  hl.light.intensity = ir ? IR_CD : tube ? H.cd * (N.white ?? 0.5) + IR_CD : hl.lamp ? H.cd : 0;
  uniforms.uFvNvg.value = tube ? 1 : 0;
  world.post.setNvg?.(tube ? 1 : 0, tube ? warm * (0.85 + 0.15 * Math.sin(T * 63) * (1 - warm)) : 0);
  // the light in the air needs it too
  const cd = hl.light.intensity, ang = hl.light.angle;
  uniforms.uHlPos.value.copy(hl.light.position);
  uniforms.uHlDir.value.copy(hl.dir);
  uniforms.uHlI.value.set(hl.light.color.r * cd, hl.light.color.g * cd, hl.light.color.b * cd);
  uniforms.uHlCone.value.set(Math.cos(ang), Math.cos(ang * (1 - hl.light.penumbra)), ir ? N.irAngle * 0.5 : H.spot, ir ? N.flood ?? 0.25 : H.flood ?? 0.1);
  // starlight and the night sky's glow are several times brighter in the near infrared
  // (PLACE.ambient.nir: how many times brighter, 5 unless a place says)
  world.lights.hemi.intensity = (PLACE.ambient?.strength ?? 0.04) * (tube ? PLACE.ambient?.nir ?? 5 : 1);
}
// Bringing the tube down puts the white lamp out, as anyone wearing one does
// (L lights it again under the tube, and the tube floods); taking it off
// puts the lamp back as it was.
function toggleNvg(hl, T) {
  if (!BODY.nvg) return;
  hl.nvg = !hl.nvg;
  if (hl.nvg) (hl.since = T), (hl.lampBefore = hl.lamp), (hl.lamp = false);
  else hl.lamp ||= hl.lampBefore;
  world.sound.shot(hl.nvg ? "nvg-on" : "nvg-off");
}
function toggleLamp(hl) {
  hl.lamp = !hl.lamp;
  world.sound.shot("lamp");
}
const padHeld = { nvg: false, lamp: false };
let lastT = 0;
addEventListener("keydown", (e) => {
  if (!world?.headlamp || e.repeat || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
  if (e.code === "KeyN") toggleNvg(world.headlamp, lastT);
  if (e.code === "KeyL") toggleLamp(world.headlamp);
});
// a gamepad's Y switches the night vision, X the headlamp
function readPadButtons(hl, T) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let y = false, x = false;
  for (const pad of pads) if (pad) (y ||= !!pad.buttons[3]?.pressed), (x ||= !!pad.buttons[2]?.pressed);
  if (y && !padHeld.nvg) toggleNvg(hl, T);
  if (x && !padHeld.lamp) toggleLamp(hl);
  padHeld.nvg = y;
  padHeld.lamp = x;
}

// Build every shader program twice (see linksFasterTwice in quality.js):
// draw a frame so each is linked and used, let them all go, and draw again,
// when the browser hands back the copies it stored a moment ago. About a
// quarter of a second on the laptop it was measured on, once, behind the
// loader. For the first frame nothing is culled, so a program is never
// first built (the slow way, and with a hitch) halfway through the walk.
function relinkShaders() {
  const materials = new Set(world.post.materials);
  const culled = [];
  for (const s of [scene, drops, glow.spots, glow.cores, glow.watch]) {
    s.traverse((o) => {
      for (const m of [].concat(o.material ?? [])) materials.add(m);
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
  }
  render(stage.time, 0);
  for (const m of materials) m.dispose(); // frees the programs; textures stay
  render(stage.time, 0);
  for (const o of culled) o.frustumCulled = true;
}

function setStep(text) {
  const el = document.getElementById("loader-step");
  if (el) el.textContent = text;
}

let world;
let vr = null; // the headset (vr.js), once the page has its toolbar
let frame = 0;
const shotCam = new THREE.PerspectiveCamera();
const fwd = new THREE.Vector3();
const skew = new THREE.Vector2();
let lastYaw = 0, lastPitch = 0;
let size = { w: 0, h: 0, sw: 0, sh: 0 };
// How many pixels to draw. There are two sizes: the picture (the canvas,
// where the camera pass and the frame-to-frame build-up run) and the scene
// behind the lens, which is most of the cost. A budget caps the picture
// first: a 4K or ultrawide window would otherwise cost four times a
// laptop's. Then dynamic resolution, on the scene only, holds sixty frames a
// second: it starts a step below the picture's size, steps up after a calm
// spell (unless the middle has a drawing of its own: govern, below), and
// after a spell of late frames draws fewer pixels, by as much as
// the lateness calls for (the cost follows the pixel count, the square of
// the scale). The picture keeps its size while the scene is no smaller than
// SCENE_SHARE of it, and the build-up fills in what a smaller scene leaves
// out; lower than that, the picture shrinks along. If going all the way
// down bought nothing, pixels are not what is slow (a hidden tab, a busy
// CPU, a 50 Hz screen), so it goes back up and stops trying for half a
// minute, then tries again: a page that had one slow spell (its first
// seconds, while sounds and shaders are still being made) was otherwise left
// at the top rung for good, half as fast again as the machine could draw it
// and the graphics card flat out ("the CPU spins", night-vision-mountain-forest,
// where the top rung is 28 ms a frame on a high-DPI laptop). Captures and
// lookdev frames always draw the scene at the picture's size.
const fixedSize = captureMode || shotParam !== null;
const budget = params.has("mp") ? Number(params.get("mp")) * 1e6 : pixelBudget(quality);
const FLOOR = 0.5, STEP = 0.85, LATE = 1 / 52, CALM = 1 / 57.5, TARGET = 1 / 60;
// The scene is never under this share of the picture's size. The build-up has
// sixteen places to put a frame, and at the picture's centre the lens already
// shows each scene pixel twice as large: below about a third of the picture's
// sharpness there, a walk outruns it and the frames show as a grid of dots.
// When the scene has to go lower than this, the picture shrinks with it.
const SCENE_SHARE = Number(params.get("share")) || 0.7; // (lookdev: ?share=)
// (lookdev: ?scale= holds the scene at that share of the picture's size)
const heldScale = params.has("scale") ? Math.max(0.25, Math.min(2, Number(params.get("scale")) || 1)) : null;
// The picture itself is made as fine as the screen shows it. Everything
// above counts pixels the scene has to be drawn at, and a high-DPI laptop's
// screen of about 3000 by 2000 got a picture of 1798 by 1168 for it, which the browser then
// stretched 1.68 times: every edge in it came out three or four screen pixels
// wide, and lettering read as out of focus however it was drawn. Where the middle is
// drawn twice (post.js FOVEA: a live frame on the high tier) the build-up
// has enough samples under it to fill a finer picture over a few frames, the
// way it fills the lens's enlargement: so the picture, and only the picture,
// is built nearer the screen's own pixels (engine.js PICTURE: how many, and
// what the two drawings give up for it), from the same two drawings of the
// scene. It is the top rung of the governor's ladder: a machine that falls
// behind gets the picture of the usual size back first, over the same
// lighter drawings (so the step buys back what the finer picture cost, 2 ms
// of 13 on the laptop it was measured on), and only then loses the middle.
// (lookdev: ?fine= holds the ratio, ?fmp= the most megapixels)
const heldFine = params.has("fine") ? Math.max(1, Math.min(3, Number(params.get("fine")) || 1)) : null;
const FINE_MOST = Number(params.get("fmp")) * 1e6 || PICTURE.most;
// how many times finer the picture could be here (set by resize)
let fineFits = 1;
const gov = { scale: heldScale ?? (fixedSize ? 1 : STEP), n: 0, sum: 0, skip: 1, calm: 0, wait: 3, sinceUp: 99, downs: 0, firstMean: 0, firstScale: 1, firstMiddle: false, firstFine: true, stuck: 0, fine: true };
function govern(dt) {
  if (fixedSize || heldScale !== null || !(dt > 0) || dt >= 0.25) return;
  gov.n++;
  gov.sum += dt;
  if (gov.n < 40 && gov.sum < 1.2) return;
  const mean = gov.sum / gov.n;
  gov.n = gov.sum = 0;
  if (gov.skip > 0) {
    gov.skip--; // the targets were just rebuilt: let a window pass
    return;
  }
  gov.sinceUp++;
  // The picture at the screen's pixels (PICTURE) and the middle drawn a
  // second time (post.js FOVEA) are the top two rungs of the same ladder:
  // the first things a machine that falls behind gives up, in that order,
  // before any of the scene's size, and the last it gets back. On the laptop
  // they were measured on the middle is a third of a frame; a machine that
  // cannot afford them draws as it did before there were any.
  const post = world.post;
  if (mean > LATE) {
    gov.calm = 0;
    // (stuck: how many more late spells to sit out before trying again)
    if (gov.stuck > 0) {
      gov.stuck--;
      return;
    }
    if (gov.downs === 0) {
      gov.firstMean = mean;
      gov.firstScale = gov.scale;
      gov.firstMiddle = !!post.middle;
      gov.firstFine = gov.fine;
    } else if (gov.scale <= FLOOR && mean > gov.firstMean * 0.9) {
      gov.stuck = 24;
      gov.downs = 0;
      gov.scale = gov.firstScale;
      post.setMiddle(gov.firstMiddle);
      gov.fine = gov.firstFine;
      gov.skip = 1;
      return;
    }
    // late again right after stepping up: wait longer before the next try
    if (gov.sinceUp <= 2 && (post.middle || gov.scale > FLOOR)) gov.wait = Math.min(gov.wait * 2, 96);
    if (post.middle && gov.fine && fineFits > 1) {
      gov.fine = false;
      gov.downs++;
      gov.skip = 1;
    } else if (post.middle) {
      post.setMiddle(false);
      gov.downs++;
      gov.skip = 1;
    } else if (gov.scale > FLOOR) {
      gov.scale = Math.max(FLOOR, gov.scale * Math.min(STEP, Math.max(0.6, Math.sqrt(TARGET / mean))));
      gov.downs++;
      gov.skip = 1;
    }
  } else {
    gov.downs = 0;
    if (!(mean < CALM) || ++gov.calm < gov.wait) return;
    // (with its middle drawn again the wide drawing stays a step under the
    // picture's size: the last step only sharpens the picture's edges, where
    // the lens squeezes the scene anyway, and costs 1.7 ms on that laptop,
    // which close to a building left a frame 1.2 ms to spare. So the rung
    // under the top one is the scene at the picture's size with no middle.)
    if (post.middle ? gov.scale < STEP : gov.scale < 1) gov.scale = Math.min(post.middle ? STEP : 1, gov.scale / STEP);
    else if (post.middleFits && !post.middle) {
      post.setMiddle(true);
      gov.scale = STEP;
    } else if (post.middle && !gov.fine && fineFits > 1) gov.fine = true;
    else return;
    gov.calm = 0;
    gov.sinceUp = 0;
    gov.skip = 1;
  }
}
function resize() {
  const dpr = captureMode ? 1 : Math.min(devicePixelRatio || 1, quality === "low" ? 1.25 : 1.5);
  const rect = canvas.getBoundingClientRect();
  const full = rect.width * dpr * rect.height * dpr;
  const cap = captureMode || !(full > budget) ? 1 : Math.sqrt(budget / full);
  const scale = renderScale(quality, software) * cap;
  const pic = scale * Math.min(1, gov.scale / SCENE_SHARE), sc = scale * gov.scale;
  const bw = rect.width * dpr * pic, bh = rect.height * dpr * pic;
  const could = heldFine ?? Math.min((rect.width * (devicePixelRatio || 1)) / bw, Math.sqrt(FINE_MOST / (bw * bh)));
  fineFits = heldFine ?? (could >= PICTURE.least ? could : 1);
  const fine = world.post.middle && gov.fine ? fineFits : 1;
  // (the lighter drawings stay while the middle does, whatever the picture's size: giving the
  // finer picture up then buys back all it costs, and the middle is the last thing to go.
  // And once the middle has gone the machine is behind, so its one drawing is multisampled
  // as lightly: four samples there were 2.7 ms of 23 at the forest's heaviest spot on a
  // high-DPI laptop, two 1.3, and the build-up smooths the edges either way.)
  const light = world.post.middle ? fineFits > 1 : true;
  const w = Math.max(16, Math.round(bw * fine));
  const h = Math.max(16, Math.round(bh * fine));
  const sw = Math.max(16, Math.round(rect.width * dpr * sc)), sh = Math.max(16, Math.round(rect.height * dpr * sc));
  if (w === size.w && h === size.h && sw === size.sw && sh === size.sh && fine === size.fine && light === size.light) return;
  if (w !== size.w || h !== size.h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uniforms.uOut.value.set(w, h);
  }
  size = { w, h, sw, sh, fine, light };
  uniforms.uRes.value.set(sw, sh);
  world.mirror.setSize(sw, sh);
  world.post.setSize(w, h, sw, sh, fine, light);
}

// What the graphics card was asked for, for the checks: every shader must
// link and stay within sixteen texture units, the least WebGL 2 promises and
// all that Apple and most phone GPUs give.
let glSeen = null;
function glReport() {
  if (glSeen && glSeen.programs === renderer.info.programs.length) return glSeen;
  const SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_CUBE_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW]);
  let failed = 0, most = 0;
  for (const p of renderer.info.programs) {
    if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) {
      failed++;
      continue;
    }
    let n = 0;
    for (let i = gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(p.program, i);
      if (u && SAMPLERS.has(u.type)) n += u.size;
    }
    most = Math.max(most, n);
  }
  return (glSeen = { units: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), programs: renderer.info.programs.length, failed, samplers: most });
}
// The baked ceiling map against the same rule worked out in plain maths, at
// a spread of spots on open ground: the worst difference in metres.
// (mapWorst: which lamp it was and where, for the check's message)
let mapError = null, mapWorst = null;
function shadowMapError(w) {
  if (mapError !== null) return mapError;
  const boxes = BLOCKERS.filter((b) => b.h > 0);
  if (!boxes.length && !TERRAIN) return (mapError = 0);
  const [nx, nz] = w.shadowMaps.size;
  const px = new Uint8Array(4);
  // on uneven ground, the ground's heights as the bake reads them (the
  // height map's blue, filtered as the graphics card filters it)
  const hm = uniforms.tHM.value.image, gx = hm.width, gz = hm.height;
  const texel = (x, z) => hm.data[(Math.min(gz - 1, Math.max(0, z)) * gx + Math.min(gx - 1, Math.max(0, x))) * 4 + 2];
  const groundAt = (x, z) => {
    const u = (x - HM.x0) / HM.w, v = (z - HM.z0) / HM.d;
    if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
    const tx = u * gx - 0.5, tz = v * gz - 0.5, x0 = Math.floor(tx), z0 = Math.floor(tz), fx = tx - x0, fz = tz - z0;
    const a = texel(x0, z0) + (texel(x0 + 1, z0) - texel(x0, z0)) * fx, b = texel(x0, z0 + 1) + (texel(x0 + 1, z0 + 1) - texel(x0, z0 + 1)) * fx;
    return ((a + (b - a) * fz) / 255) * HM.maxH;
  };
  // (the sun's ceiling is the boxes' alone: shadows.js SUN_AIR_GLSL)
  const sunLamp = SUN ? new THREE.Vector3(SM.x0 + SM.w / 2 + SUN.dir[0] * 2000, SUN.dir[1] * 2000, SM.z0 + SM.d / 2 + SUN.dir[2] * 2000) : null;
  const rule = (lamp, x, z, field = TERRAIN) => Math.max(shadowCeiling(boxes, lamp, x, z), field ? fieldCeiling(groundAt, lamp, x, z, FIELD_STEPS) : 0);
  // The map holds one height per cell. Where a shadow's edge crosses the cell
  // (a thin post's wedge can graze any spot), any height the rule gives
  // inside the cell is right: how far the map is outside that span.
  const off = (i, ix, iz, lamp, field = TERRAIN) => {
    renderer.readRenderTargetPixels(w.shadowMaps.targets.ceil[i >> 2], ix, iz, 1, 1, px);
    const got = (px[i % 4] / 255) * SM.maxH;
    let lo = Infinity, hi = -Infinity;
    for (const [fx, fz] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]]) {
      const c = Math.min(SM.maxH, rule(lamp, SM.x0 + (ix + fx) * SM.cell, SM.z0 + (iz + fz) * SM.cell, field));
      lo = Math.min(lo, c);
      hi = Math.max(hi, c);
    }
    return Math.max(0, got - hi, lo - got);
  };
  let worst = 0, read = 0;
  const note = (e, lamp, x, z) => e > worst && ((worst = e), (mapWorst = { lamp, at: [x, z].map((v) => Math.round(v * 10) / 10) }));
  for (let k = 0; k < 400 && read < 60; k++) {
    // a fixed scatter over the map, half a cell off the grid lines
    const ix = Math.floor(((k * 0.6180339887) % 1) * nx), iz = Math.floor(((k * 0.7548776662) % 1) * nz);
    const x = SM.x0 + (ix + 0.5) * SM.cell, z = SM.z0 + (iz + 0.5) * SM.cell;
    // open ground only, a metre clear of any box: the map is exact there
    if (boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue;
    const i = read++ % w.list.length;
    // (and the sun's, in the last channel, at every fourth point)
    if (SUN && k % 4 === 3) note(off(SM.lights - 1, ix, iz, sunLamp, false), "sun", x, z);
    if (w.list[i].move) continue;
    note(off(i, ix, iz, w.list[i].pos), i, x, z);
  }
  // and well inside each roof's outline, from every lamp, clear of the rest
  for (const r of ROOFS)
    for (const [fx, fz] of [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) {
      const ix = Math.floor((r.x0 + (r.x1 - r.x0) * fx - SM.x0) / SM.cell), iz = Math.floor((r.z0 + (r.z1 - r.z0) * fz - SM.z0) / SM.cell);
      const x = SM.x0 + (ix + 0.5) * SM.cell, z = SM.z0 + (iz + 0.5) * SM.cell;
      if (boxes.some((b) => b !== r && x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue;
      w.list.forEach((l, i) => {
        if (!l.move) note(off(i, ix, iz, l.pos), i, x, z);
      });
    }
  return (mapError = worst);
}

const DURATION = PLACE.duration ?? 24;
// About sixty frames a second, at an even pace. A laptop's screen can
// refresh 120 times a second (ProMotion) and the browser's frames follow it,
// so a place that drew in under 8 ms was drawn twice as often as anyone sees,
// with the graphics card and the browser's GPU process flat out for it ("the
// CPU spins as soon as the page is open", night-vision-mountain-forest). The
// stage still ticks at the screen's rate, and the page draws on every n-th
// tick: n is how many of the screen's frames fit in a sixtieth of a second,
// rounded down unless it is three quarters of the way to the next (120 Hz
// draws every second tick, 240 every fourth, 144 every second, at 72; 60, 75,
// 90 and 100 every tick). An even n keeps the pace even: dropping one tick in
// five on a 75 Hz screen would be a stutter in every pan. The frame that is
// drawn gets the whole time since the last, so the walk, the governor and the
// build-up see the time that passed. Seeks, captures and stills (dt 0) always
// draw; a headset draws at its own rate (vr.js).
//   Not fewer frames at rest: thirty a second while the walker stood still
// took the forest's card from 0.77 to 0.47 s busy a second on a high-DPI
// laptop; sixty always was chosen, the picture first.
const PACE = 1 / 60;
// (tick: the time between the screen's frames, an average that forgets in about half a second)
let tick = PACE, every = 1, count = 0, since = 0;
function paced(t, dt) {
  if (dt > 0) {
    tick += (Math.min(dt, 0.05) - tick) * 0.05;
    every = Math.max(1, Math.floor(PACE / tick + 0.25));
    since += dt;
    if (++count < every) return;
    count = 0;
    dt = since;
    since = 0;
  }
  render(t, dt);
}
const stage = createStage({ duration: DURATION, loop: true, still: PLACE.still ?? 9, onFrame: paced });

// draws: how many times a captured frame draws the scene (all of them, unless
// the caller only needs something on the canvas)
function render(t, dt, draws) {
  // (in a headset the runtime draws each eye itself: vr.js)
  if (!world || vr?.presenting) return;
  renderer.info.reset();
  govern(dt);
  resize();
  // each lookdev frame is taken at its own moment so the lens water and the
  // weather differ between them, as they would in real footage
  const time = shotParam !== null ? 6.0 + shotParam * 7.3 : t;
  // (lookdev: ?t0=N, the place's clock as it reads N seconds after the page
  // opened, and running in a lookdev frame, so what moves by the clock can be
  // watched from a fixed camera at any age of the page)
  const T = (captureMode || shotParam !== null ? time : performance.now() / 1000) + (clockShift === null ? 0 : clockShift + (shotParam !== null ? t : 0));
  uniforms.uTime.value = T;
  world.player.update(dt, time, DURATION);
  camera.updateMatrixWorld();
  if (world.lights.update(camera.position)) {
    renderer.shadowMap.needsUpdate = true;
    for (const l of world.lights.lights) l.shadow.needsUpdate = true;
  }
  if (world.lights.flicker(T, world.lightU)) renderer.shadowMap.needsUpdate = true;
  // (the sun's shadows follow what moves in the place)
  if (world.sun?.shadow.autoUpdate) renderer.shadowMap.needsUpdate = true;
  world.movers.forEach((i, k) => {
    const l = world.list[i];
    uniforms.uMvPos.value[k].copy(l.pos);
    uniforms.uMvDir.value[k].subVectors(l.aim, l.pos).normalize();
    uniforms.uMvI.value[k].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.cd * (l.gain ?? 1) * l.air);
  });
  if (world.headlamp) {
    lastT = T;
    readPadButtons(world.headlamp, T);
    aimHeadlamp(world.headlamp, dt, T, fixedSize);
    // its shadow map follows it every frame (the lamps' only when they change)
    renderer.shadowMap.needsUpdate = true;
  }
  // the place's own moving parts (steady: a capture or a lookdev frame,
  // where nothing may depend on the frames before)
  // (headlamp: the walker's lights, for animals that see them; sound: to
  // play a call from where something is, sound.callAt)
  // (stage: the second of the page's own walk, 0 to duration, for a place
  // whose walk stands still for what happens; shot: which lookdev frame is
  // held, from 0, or null; rig: the day's own lights,
  // for a place that changes them: an eclipse, a fire's smoke over the sun,
  // a flash that outshines it; calm: the visitor asked for reduced motion,
  // so a place that throws the camera about must leave it be. The camera is
  // the body's as it stands this frame, and the place may move it further;
  // resolid(list): what stops a walker now)
  world.place.update?.({ time: T, stage: time, duration: DURATION, shot: shotParam, dt, camera, steady: fixedSize, calm: reducedMotion && !captureMode, headlamp: world.headlamp ?? null, sound: world.sound, rig: world.rig, resolid: world.player.resolid });
  // (a lamp on something that moves: its spot, its patch and its watch go with it)
  placeGlow(glow);
  // (the ground's bounce follows the sun as the place has turned it)
  if (world.bounce) uniforms.uBounce.value.set(world.sun.color.r / world.bounce.r, world.sun.color.g / world.bounce.g, world.sun.color.b / world.bounce.b).multiplyScalar(world.sun.intensity);
  // no flashes for people who asked for reduced motion
  const fl = world.lightning.at(T);
  if (reducedMotion && !captureMode) fl.v = 0;
  uniforms.uFlash.value = fl.v;
  uniforms.uFlashDir.value.copy(fl.dir);
  world.lights.flash.intensity = fl.v * 1.4;
  world.rain?.update(camera.position);
  world.splash?.update(camera.position);
  if (ROOFS.length) {
    const c = camera.position, under = ROOFS.some((b) => c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1 && c.y < b.y0);
    // (a lookdev frame or a capture takes the dome as it would be after a while there)
    lensWet += ((under ? 0.12 : 1) * WEATHER.lensWater - lensWet) * (captureMode || shotParam !== null ? 1 : 1 - Math.exp(-dt / 5));
    world.post.final.uniforms.uWetLens.value = lensWet;
  }
  if (world.sound.started) {
    // how much of the wind reaches the visitor here (1: open ground)
    const openness = world.place.openness?.(camera.position) ?? 1;
    world.sound.update(T, {
      gust: world.player.gust,
      speed: world.player.speed,
      stepPhase: world.player.stepPhase,
      strikes: world.lightning.strikes,
      openness,
      pos: camera.position,
      yaw: world.player.yaw,
      // the ground underfoot, for the boots (config.js SOUNDSCAPE grounds)
      ground: world.place.groundAt?.(camera.position) ?? null,
      // where the place's animals are, for the calls they make (scene.js callFrom)
      from: world.place.callFrom ?? null,
    });
  }
  // the ground's mirror first, unshifted: what the ground shows of it is
  // blurred far beyond a pixel, so a shift would only add noise (none on snow,
  // none on a scene's own uneven ground)
  if (!SNOWY && !TERRAIN) {
    uniforms.uTarget.value.set(world.mirror.rt.width, world.mirror.rt.height);
    uniforms.uLitGain.value = LIT_MIRROR;
    uniforms.uLitMin.value = LIT_MIN_MIRROR;
    uniforms.uLitPatches.value = 0;
    uniforms.uFoot.value = 1;
    uniforms.uBias.value = 0;
    world.mirror.render(scene, camera, [world.ground]);
  }
  uniforms.uTarget.value.set(size.sw, size.sh);
  uniforms.uLitGain.value = 1;
  uniforms.uLitMin.value = 0;
  // (the raw view has no picture to put the patches on)
  uniforms.uLitPatches.value = BARE ? 0 : 1;
  // the picture's centre shows each scene pixel lensFill times larger, and
  // the build-up fills that in from frames drawn a part of a pixel apart:
  // patterns are computed that much finer, so the frames have something
  // finer than a scene pixel to add up
  const foot = heldFoot ?? (world.post.builds ? Math.max(0.4, Math.min(1, size.sh / (size.h * lensFill(camera.aspect)))) : 1);
  uniforms.uFoot.value = foot;
  uniforms.uBias.value = Math.log2(foot);
  if (BARE) {
    renderer.setRenderTarget(null);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Number(params.get("exp") || (DEBUG === "day" ? 1 : 0.5));
    renderer.render(scene, camera);
    return;
  }
  // camera motion for blur and rolling shutter. A lookdev frame has no
  // previous frame, so it borrows the motion of a walking chest mount.
  let prevVP = null;
  if (shotParam !== null) {
    shotCam.copy(camera);
    // a chest camera never holds still: about 25 degrees a second of sway
    // (lookdev: ?still=1 is the walker stopped in front of a thing, which is
    // when anyone looks at what it is made of)
    if (!stillShot) {
      shotCam.rotateY(0.009);
      shotCam.rotateX(-0.006);
      shotCam.position.y -= 0.012;
    }
    shotCam.updateMatrixWorld();
    prevVP = new THREE.Matrix4().multiplyMatrices(shotCam.projectionMatrix, shotCam.matrixWorldInverse);
  }
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const yawNow = Math.atan2(fwd.x, fwd.z), pitchNow = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
  let dYaw = shotParam !== null ? (stillShot ? 0 : 0.009) : yawNow - lastYaw, dPitch = shotParam !== null ? (stillShot ? 0 : 0.006) : pitchNow - lastPitch;
  if (dYaw > Math.PI) dYaw -= Math.PI * 2;
  if (dYaw < -Math.PI) dYaw += Math.PI * 2;
  lastYaw = yawNow;
  lastPitch = pitchNow;
  const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  const per = dt > 0 ? (1 / 30) / dt : 1; // per-frame motion at 30 fps readout
  skew.set(Math.max(-0.03, Math.min(0.03, -dYaw * per * BODY.rolling / hfov)), Math.max(-0.03, Math.min(0.03, dPitch * per * BODY.rolling / THREE.MathUtils.degToRad(camera.fov))));
  world.post.render(scene, drops, camera, Math.max(dt, 1 / 60), frame++, frame === 1, prevVP, skew, draws);
  drawn.calls = renderer.info.render.calls;
  drawn.triangles = renderer.info.render.triangles;
}

build()
  .then((w) => {
    if (w.lines) {
      window.__SKILLBAY__.lines = { scene, place: w.place, LAMPS, BLOCKERS, PATH, SHOTS, PLACE, BRIEF, BODY, WEATHER, WORLD, DAY, createPlayer, walkThroughs, objects: SCENE.OBJECTS ?? [], object: OBJECT, PLAN: SCENE.PLAN ?? [], CLOSEUPS: SCENE.CLOSEUPS ?? null };
      loader.hidden = true;
      return stage.markReady();
    }
    world = w;
    if (DEBUG) window.__fv = { world, camera, scene, drops, renderer, uniforms };
    // what the automated checks read: the walker, the place and the camera body
    window.__SKILLBAY__.study = () => ({
      sample: BRIEF.sample === true,
      // what was asked at the brief: a real machine, a headset, the sound
      asked: ASKED ?? null,
      vr: !!vr,
      quality,
      software,
      engaged: w.player.engaged,
      position: [w.player.position.x, w.player.position.z],
      yaw: w.player.yaw,
      eye: camera.position.y,
      // the ground under the walker (a place on uneven ground gives heightAt; flat ground is 0)
      groundHere: w.place.heightAt?.(w.player.position.x, w.player.position.z) ?? 0,
      // on uneven ground, its lowest and highest under the height map (the
      // maps hold 0 to maxH)
      groundRange: uniforms.tHM.value?.userData.ground ?? null,
      clearHere: w.player.clear(w.player.position.x, w.player.position.z),
      // the walk the page plays by itself never comes closer to a solid than this (metres)
      pathClearance: w.player.pathClearance(),
      solids: w.place.solids.length,
      blockers: BLOCKERS.length,
      lights: w.lights.lights.length,
      shadowPool: w.lights.shadowCount,
      litParts: glow.parts,
      // the last frame as a whole: every pass, the ground's mirror, and in a
      // capture each of its draws of the scene
      triangles: drawn.triangles,
      calls: drawn.calls,
      // the meter's reading (log2 of the picture's luminance) and the exposure it gives, in stops
      exposure: w.post.reading?.() ?? null,
      // what the place is laid out as, for the checks
      layout: {
        world: WORLD,
        lamps: w.list.map((l) => ({ pos: l.pos.toArray(), aim: l.aim.toArray(), cd: l.cd, throw: l.throw, head: l.head, moves: !!l.move })),
        blockers: BLOCKERS,
        // what moves on its own, as [x, y, z, reach]: the check looks at each
        // long after the page opened and asks that it still moves smoothly
        movers: w.place.movers ?? [],
        path: PATH,
        shots: SHOTS.map((sh) => ({ name: sh.name, pos: sh.pos, look: sh.look, ground: w.place.heightAt?.(sh.pos[0], sh.pos[2]) ?? 0 })),
        pitch: BODY.pitch,
        duration: DURATION,
      },
      // whatever the scene wants its own checks to read
      ...(w.place.facts?.() ?? {}),
      flash: uniforms.uFlash.value,
      // the walker's own lights: the headlamp, and whether the night vision is down
      headlamp: w.headlamp ? { lamp: w.headlamp.lamp, nvg: w.headlamp.nvg, cd: w.headlamp.light.intensity, pos: w.headlamp.light.position.toArray(), dir: w.headlamp.dir.toArray() } : null,
      // boots sounded, how many of them were recordings, and the bounces of the camera they are counted against
      sound: { started: w.sound.started, muted: w.sound.muted, footsteps: { ...w.sound.footsteps, bounces: w.player.stepPhase / (Math.PI * 2) }, heard: w.sound.heard },
      size: [size.w, size.h],
      // the scene behind the lens, and how many times a frame draws it
      sceneSize: [size.sw, size.sh],
      // a live frame's two own things (post.js): the middle of the picture drawn
      // a second time, finer (FOVEA: its size, or null), and the air's mottle
      // kept out of the old picture's range (AIRBOX)
      middleSize: w.post.middle,
      // how many times finer the picture is than the size the scene's drawings are counted from (FINE)
      fine: size.fine,
      airKept: w.post.airKept,
      sub: w.post.sub,
      scale: gov.scale,
      // how the page is paced: the screen's rate, and every how many of its frames one is drawn
      pace: { hz: Math.round(1 / tick), every },
      frame,
      load: loadMarks,
      gl: glReport(),
      // lettering and marks, all shapes: glyphs traced, letters set, outlines and corners cut
      marks: { ...marks },
      shadowMapError: shadowMapError(w),
      shadowMapWorst: mapWorst,
      // daylight: the overcast's strength, the light the air scatters, and the
      // canopy map's size (null at night)
      daylight: DAY ? { lux: DAY.lux, air: DAY_AIR, canopy: [uniforms.tCanopy.value?.image?.width ?? 0, uniforms.tCanopy.value?.image?.height ?? 0], snow: SNOWY, sun: w.sun ? { ...DAY.sun, dir: SUN.dir, map: w.sun.shadow.mapSize.x, everyFrame: w.sun.shadow.autoUpdate } : null } : null,
      act(a) {
        if (a?.place) w.player.place(a.place[0], a.place[1]);
        if (a?.face !== undefined) w.player.face(a.face);
        if (a?.engage) w.player.engage();
        if (w.headlamp && a?.nvg !== undefined && !!a.nvg !== w.headlamp.nvg) toggleNvg(w.headlamp, lastT);
        if (w.headlamp && a?.lamp !== undefined && !!a.lamp !== w.headlamp.lamp) toggleLamp(w.headlamp);
        if (a?.clear) return w.player.clear(a.clear[0], a.clear[1]);
        // every solid as { cx, cz, hx, hz, ry }: the checks walk into one
        if (a?.solids) return w.place.solids.map((b) => ({ cx: b.cx ?? (b.x0 + b.x1) / 2, cz: b.cz ?? (b.z0 + b.z1) / 2, hx: b.hx ?? (b.x1 - b.x0) / 2, hz: b.hz ?? (b.z1 - b.z0) / 2, ry: b.ry || 0 }));
        // surface points at body height a walker could pass through: must be none (takes seconds)
        if (a?.walkThroughs) return walkThroughs({ scene, clear: (x, z) => w.player.clear(x, z), groundAt: w.place.heightAt ? w.player.groundAt : null });
        // the governor's top rungs as a machine that falls behind takes them: 2 the picture at
        // the screen's pixels over the middle's own drawing, 1 the usual picture over it, 0 no middle
        // (the checks: a frame must draw at each, on the way down and back)
        if (a?.rung !== undefined) {
          gov.fine = a.rung > 1;
          w.post.setMiddle(a.rung > 0);
          resize();
          return [size.w, size.h];
        }
        return true;
      },
    });
    renderer.shadowMap.needsUpdate = true;
    resize();
    // The first frame builds the programs and puts something on the canvas.
    // Where the browser draws on the CPU a captured frame takes most of a
    // minute (eight draws of the scene), and whatever drives a capture seeks
    // before it looks, so there one draw is enough.
    if (linksFasterTwice(gl)) relinkShaders();
    else render(stage.time, 0, onCpu ? 1 : undefined);
    mark("first frame");
    loader.hidden = true;
    setupUI();
    stage.markReady();
    stage.play();
    settle();
  })
  .catch((err) => {
    console.error(err);
    fail();
  });

addEventListener("resize", () => {
  if (!world) return;
  stage.render();
  settle();
});

// A picture that is going to be held (reduced motion, a paused page that was
// resized) would be built from a single frame's samples. A few more frames
// drawn on the spot make a still as clean as the moving picture. Not where
// the browser draws on the CPU: a frame takes seconds there.
function settle() {
  if (stage.playing || fixedSize || software || !world.post.builds) return;
  for (let i = 0; i < 12; i++) render(stage.time, 0);
}

// Reduced motion: the page holds a still and draws only while the visitor is
// walking or looking, then stops again.
let calmRaf = 0, calmLast = 0, calmUntil = 0;
function calmFrame(now) {
  const dt = Math.min(0.1, (now - calmLast) / 1000);
  calmLast = now;
  render(stage.time, dt);
  if (world.player.active) calmUntil = now + 400;
  calmRaf = now < calmUntil ? requestAnimationFrame(calmFrame) : 0;
}
function kickCalm(event) {
  if (!reducedMotion || captureMode || !world?.player.engaged) return;
  // Some pointer-lock backends send a mousemove after each redraw even
  // when the pointer is still. Only wake for a delta the player can use.
  if (event?.type === "mousemove" && (!(event.movementX || event.movementY) ||
      (document.pointerLockElement !== canvas && !(event.buttons & 1)))) return;
  calmUntil = performance.now() + 400;
  if (!calmRaf) {
    calmLast = performance.now();
    calmRaf = requestAnimationFrame(calmFrame);
  }
}
for (const type of ["keydown", "mousemove", "touchstart", "touchmove", "gamepadconnected"]) addEventListener(type, kickCalm, { passive: true });
// A gamepad sends no events while it is held: under reduced motion, which
// draws only while someone moves, the page looks at it a few times a second.
if (reducedMotion && !captureMode && shotParam === null)
  setInterval(() => {
    if (!world || vr?.presenting || calmRaf || !navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      if (!pad || !(pad.axes.some((v) => Math.abs(v) > 0.15) || pad.buttons[0]?.pressed)) continue;
      calmUntil = calmLast = performance.now();
      calmUntil += 400;
      calmRaf = requestAnimationFrame(calmFrame);
      return;
    }
  }, 200);

// A gamepad took over from the walk the page plays by itself (player.js):
// it needs no mouse, so the card goes. (Sound still waits for a click: a
// gamepad's press does not count as one to a browser.)
function padEngaged() {
  const card = document.getElementById("card");
  if (card) card.hidden = true;
  kickCalm();
}

function setupUI() {
  if (captureMode || shotParam !== null) {
    ui.hidden = true;
    return;
  }
  // the corner link to skillbay.dev (index.html), with the page's own controls
  const powered = document.getElementById("powered");
  if (powered) powered.hidden = false;
  ui.innerHTML = `
    <div class="card" id="card">
      <p class="kicker">${BRIEF.kicker}</p>
      <h1>${BRIEF.title}</h1>
      <p class="lede">${BRIEF.lede}</p>
      <button class="go" id="go" type="button">${BRIEF.go}</button>
      <p class="keys"><span>WASD or arrows</span> move · <span>mouse</span> look · <span>Shift</span> run · <span>Esc</span> stop</p>
      <p class="keys"><span>Gamepad</span> left stick walks · right stick looks · <span>LT</span> runs</p>
      <p class="keys touch">Left thumb walks, right thumb looks</p>
    </div>
    <div class="tools">
      ${SILENT ? "" : `<button class="pause" id="sound" type="button" aria-pressed="false">Sound on</button>`}
      <button class="pause" id="pause" type="button" aria-pressed="false">Pause</button>
    </div>
    <p class="note">${BRIEF.note}</p>
  `;
  const card = document.getElementById("card");
  const pause = document.getElementById("pause");
  const soundBtn = document.getElementById("sound");
  // a gamepad that took over before the card was there
  if (world.player.engaged) card.hidden = true;
  const syncSound = () => {
    if (!soundBtn) return;
    const on = world.sound.started && !world.sound.muted;
    soundBtn.textContent = on ? "Sound off" : "Sound on";
    soundBtn.setAttribute("aria-pressed", String(on));
  };
  soundBtn?.addEventListener("click", () => {
    if (!world.sound.started) world.sound.start();
    else world.sound.setMuted(!world.sound.muted);
    syncSound();
  });
  document.getElementById("go").addEventListener("click", () => {
    // the lock first: a click lets the page take the mouse for a few seconds
    // only, and starting the sound can take longer on a slow or busy machine
    if (matchMedia("(pointer: fine)").matches) canvas.requestPointerLock?.()?.catch?.(() => {});
    world.sound.start();
    syncSound();
    world.player.engage();
    kickCalm();
    card.hidden = true;
    if (!stage.playing) stage.play();
  });
  canvas.addEventListener("click", () => {
    if (world.player.engaged && document.pointerLockElement !== canvas && matchMedia("(pointer: fine)").matches) canvas.requestPointerLock?.();
  });
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas && world.player.engaged) card.hidden = true;
  });
  // the headset: its button goes first in the toolbar (vr.js), unless none was asked for
  if (!NO_VR) vr = attachVr({
    renderer,
    scene,
    drops,
    camera,
    uniforms,
    world,
    mount: ui.querySelector(".tools"),
    litMirror: [LIT_MIRROR, LIT_MIN_MIRROR],
    enter() {
      if (document.pointerLockElement) document.exitPointerLock();
      card.hidden = true;
      world.player.engage();
      syncSound();
    },
    // back on the page where the head was: the targets are sized again, the
    // shadows drawn again and the picture starts afresh, as after a cut
    leave(x, z, yaw) {
      world.player.place(x, z);
      world.player.face(yaw);
      size = { w: 0, h: 0, sw: 0, sh: 0 };
      frame = 0;
      renderer.shadowMap.needsUpdate = true;
      if (!stage.playing) stage.render();
      kickCalm();
    },
  });
  pause.addEventListener("click", () => {
    if (stage.playing) {
      stage.pause();
      pause.textContent = "Play";
      pause.setAttribute("aria-pressed", "true");
    } else {
      stage.play();
      pause.textContent = "Pause";
      pause.setAttribute("aria-pressed", "false");
    }
  });
}
