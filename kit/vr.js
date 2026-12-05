// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The headset. The purple VR button in the toolbar's first slot (shown only
// by a browser that can open an immersive session: Safari on Apple Vision
// Pro, the Quest browser, a desktop browser with a PC headset) and the
// adapter that hands this place to the host site's shared runtime
// (../_shared/xr-runtime.js). The runtime walks it as it walks every
// scene: the head looks; an Xbox pad's left stick walks where the head faces
// and the right stick turns in steps; with no pad, a pinch held and pointed
// walks slowly. A step never goes through a solid (player.js stepTo).
//
// In a headset the eyes are the camera, so none of the camera body is drawn
// there: no bent lens, no grain, no water on the dome, no glow, no frames
// built up over time. The place and its light are the page's own (one way of
// drawing for both): the same materials, lamps, baked and live shadows, the
// same light in the air and the same rain, under the camera body's tone curve
// and its lagged exposure.
//   - Each eye draws straight into the headset's picture: an eye of Apple
//     Vision Pro is 4493 by 3604 pixels, drawn coarser toward its edges, and
//     no target of the page's own could be that large. Every material tone
//     maps itself there with the camera body's curve (HABLE, below, and
//     glsl.js "in a headset").
//   - The light in the air: before the eyes, each eye's depth is drawn small
//     and the page's own march runs from it (post.js airFor); every surface
//     lays it over itself.
//   - The exposure: a small picture of what the head faces and its air,
//     metered and lagged as the page's is (post.js meterFor), read back a
//     few times a second without waiting for it.
//   - Once a frame for both eyes: the ground's mirror (none on snow), and
//     with it the shadows of the lamps nearest the head when that set changes. The rain
//     falls round the head; each eye's own depth hides what is behind the
//     scene.
// The runtime's rules for a headset's frame hold (references/vr.md):
// everything that is not the headset's picture is drawn in update(), an eye
// only draws, and nothing is made in a frame.
import * as THREE from "three";
import { addVrEntry } from "../_shared/xr.js";
import { reducedMotion } from "../_shared/stage.js";
import { BODY, BRIEF, DAY, WEATHER, WORLD } from "./config.js";
import { SHOTS } from "./scene.js";

const f = (v) => Number(v).toFixed(4);
// three.js's custom tone mapping, made the camera body's (post.js, the final
// pass): the metered gain and the lift ahead of the curve come in as
// toneMappingExposure; then Hable's filmic curve to BODY.white, the drift of
// the shadows, the saturation and the black level, and the page's dither
// against banding in the dark. FvAddTone is the same curve for light added
// over what is already there (glsl.js VR_ADD): its gain without the black
// level or the drift, which came off what lies under it. (Set as this file
// loads: only a program compiled with tone mapping reads either, and on this
// page those are a headset's.)
const HOOK = "vec3 CustomToneMapping( vec3 color ) { return color; }";
// Night vision in a headset (BODY.nvg, main.js): the materials already hand
// back the near infrared; the tube's gain arrives as a negative exposure (the
// one number every program here reads), and the curve becomes the tube's
// green phosphor. The page's grain, eyepiece and halos stay on the page.
const NVG = BODY.nvg ?? null;
const TUBE = NVG
  ? /* glsl */ `
vec3 FvTube( vec3 color, bool add ) {
  float l = dot(max(color, 0.0) * -toneMappingExposure, vec3(0.2126, 0.7152, 0.0722));
  float T = 1.0 - exp(-l * 1.35);
  vec3 phos = vec3(${NVG.phosphor.map(f).join(", ")});
  return add ? phos * T : mix(vec3(0.0, 0.006, 0.002), phos, T) + vec3(0.35, 0.3, 0.35) * T * T * T;
}`
  : "";
const HABLE = /* glsl */ `
${TUBE}
vec3 FvHable( vec3 color ) {
  vec3 x = max(color * abs(toneMappingExposure), 0.0);
  const float A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3, W = ${f(BODY.white)};
  vec3 y = (x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F) - E / F;
  float wy = (W * (A * W + C * B) + D * E) / (W * (A * W + B) + D * F) - E / F;
  return y / wy;
}
vec3 FvAddTone( vec3 color ) {
${NVG ? "  if (toneMappingExposure < 0.0) return FvTube(color, true);" : ""}
  vec3 tm = FvHable(color);
  float l = dot(tm, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(l), tm, ${f(BODY.saturation)}), 0.0) / (1.0 - ${f(BODY.black)});
}
vec3 CustomToneMapping( vec3 color ) {
${NVG ? "  if (toneMappingExposure < 0.0) return clamp(FvTube(color, false) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0, 1.0);" : ""}
  vec3 tm = FvHable(color);
  float l = dot(tm, vec3(0.2126, 0.7152, 0.0722));
  tm = mix(tm, tm * vec3(${BODY.shadows.map(f).join(", ")}), 1.0 - smoothstep(0.0, 0.35, l));
  tm = mix(vec3(l), tm, ${f(BODY.saturation)});
  tm = max(tm - ${f(BODY.black)}, 0.0) / (1.0 - ${f(BODY.black)});
  return clamp(tm + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0, 1.0);
}`;
const PARS = THREE.ShaderChunk.tonemapping_pars_fragment;
if (PARS.includes(HOOK)) THREE.ShaderChunk.tonemapping_pars_fragment = PARS.replace(HOOK, HABLE);
else if (!PARS.includes("vec3 FvAddTone(")) console.warn("three.js changed its custom tone mapping: the headset's colours are off (vr.js)");

const NEAR = 0.05; // m, a headset's near plane
const AIR_MOST = 640; // pixels across an eye's air is worked out at: a quarter of an eye, at most this
const MIRROR_MOST = 512; // pixels high the ground's mirror is drawn at in a headset, at most
const METER = [128, 80]; // the small picture the exposure is metered from
const METER_EVERY = 4;
// snow hands nothing back as a mirror (main.js): by day on snow it is never drawn
const NO_MIRROR = (!!DAY && WEATHER.snow > 0) || !!WORLD.terrain; // (nor on a scene's own uneven ground) // frames between meterings (the exposure lags by seconds anyway)
const PASS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** A camera that sees as `src` does (the runtime's eyes and its `both`). */
function lens(dst, src, near, far) {
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.scale.set(1, 1, 1);
  dst.projectionMatrix.copy(src.projectionMatrix);
  dst.projectionMatrixInverse.copy(src.projectionMatrix).invert();
  dst.near = near;
  dst.far = far;
  dst.updateMatrixWorld(true);
}

// what draws no depth (glass, glare, the sky, anything blended or see-through):
// left out of an eye's small depth, which the air is marched to
const drawsDepth = (m) => m && !m.transparent && m.depthWrite !== false && m.blending === THREE.NormalBlending && m.visible !== false;

/**
 * ctx: { renderer, scene, drops, camera, uniforms, world (main.js build()),
 * mount (the toolbar), litMirror: [gain, least width] (main.js), enter(),
 * leave(x, z, yaw) }. Returns { presenting }.
 */
export function attachVr(ctx) {
  const { renderer, scene, drops, camera, uniforms, world } = ctx;
  const { post, player, mirror, lights } = world;
  const state = { presenting: false, air: false };
  const FAR = camera.far;

  // ---- made once: nothing below is made in a frame
  const eyeCam = new THREE.PerspectiveCamera();
  const bothCam = new THREE.PerspectiveCamera();
  const tiny = new THREE.WebGLRenderTarget(1, 1);
  const NO_AIR = uniforms.tFvAir.value; // the page's: nothing in front, everything shows through
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const half = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const withDepth = (w, h, opts = {}) => {
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h), ...opts });
    t.depthTexture.type = THREE.UnsignedIntType;
    return t;
  };
  // an eye's depth and air, sized by the headset (sizeAir)
  let depthRT = null, airRaw = null;
  const air = [null, null];
  let aw = 0, ah = 0;
  // the exposure's own small picture of what the head faces, its depth and its air
  const meterRT = withDepth(METER[0], METER[1], { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const meterRaw = half(METER[0], METER[1]), meterAir = half(METER[0], METER[1]);
  // the lagged exposure, packed into two bytes so that any browser reads it back
  const packRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const pack = new THREE.ShaderMaterial({
    uniforms: { tAdapt: { value: null } },
    vertexShader: PASS_VERT,
    fragmentShader: /* glsl */ `
uniform sampler2D tAdapt;
varying vec2 vUv;
void main() {
  float v = floor(clamp((texture2D(tAdapt, vec2(0.5)).r + 24.0) / 48.0, 0.0, 1.0) * 65535.0 + 0.5);
  float hi = floor(v / 256.0);
  gl_FragColor = vec4(hi / 255.0, (v - hi * 256.0) / 255.0, 0.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
  const packed = new Uint8Array(4);
  const exposure = () => {
    const avg = ((packed[0] * 256 + packed[1]) / 65535) * 48 - 24;
    // (the tube's own automatic brightness, as the page's final pass works it out)
    // (and its floor: a white lamp under the tube is more than it can give back)
    if (NVG && uniforms.uFvNvg?.value > 0.5) return -(2 ** Math.min(NVG.gain, Math.max(NVG.floor ?? -8, -avg + Math.log2(NVG.key))));
    return post.gainFor(avg) * BODY.lift;
  };
  let reading = false;
  const readBack = () => {
    if (reading || !renderer.readRenderTargetPixelsAsync) return;
    reading = true;
    renderer
      .readRenderTargetPixelsAsync(packRT, 0, 0, 1, 1, packed)
      .then(() => state.presenting && (renderer.toneMappingExposure = exposure()))
      .catch(() => {})
      .finally(() => (reading = false));
  };

  // ---- what a session changes, and what it keeps
  const hidden = []; // made at start: what draws no depth
  const wasVisible = [];
  const dropMats = [];
  const groundOnly = [world.ground];
  const saved = {};
  const flash = { v: 0, dir: null };
  const sound = { gust: 0, speed: 0, stepPhase: 0, strikes: world.lightning.strikes, openness: 1 };
  const placeArgs = { time: 0, dt: 0, camera, steady: false };
  const stepOut = [0, 0];
  let frame = 0, metered = 0, since = 0;
  let lastX = 0, lastZ = 0, speed = 0, stride = 0;
  let level = 1, shadowsDue = true;
  const lever = { air: false, mirror: false };
  const rainFull = (world.rain?.meshes ?? []).map((m) => m.geometry.instanceCount);
  const splashFull = world.splash ? world.splash.mesh.geometry.instanceCount : 0;
  const [litMirrorGain, litMirrorMin] = ctx.litMirror;

  const sizeAir = (w, h) => {
    const nw = Math.max(64, Math.min(AIR_MOST, Math.round(w / 4))), nh = Math.max(36, Math.round((nw * h) / w));
    if (nw === aw && nh === ah) return;
    aw = nw;
    ah = nh;
    if (!depthRT) {
      depthRT = withDepth(aw, ah);
      airRaw = half(aw, ah);
      air[0] = half(aw, ah);
      air[1] = half(aw, ah);
    } else for (const t of [depthRT, airRaw, air[0], air[1]]) t.setSize(aw, ah);
  };
  const sizeMirror = (eyeH) => {
    const e = bothCam.projectionMatrix.elements;
    const mh = Math.max(64, Math.min(MIRROR_MOST, Math.round(eyeH / 4)));
    const mw = Math.round(mh * (e[5] / e[0]));
    if (mirror.rt.width !== mw || mirror.rt.height !== mh) mirror.rt.setSize(mw, mh);
  };
  // the ground's mirror for both eyes; three.js draws the lamps' shadow maps
  // first when they are due, before anything is drawn into the headset's picture
  const drawMirror = () => {
    uniforms.uTarget.value.set(mirror.rt.width, mirror.rt.height);
    uniforms.uLitGain.value = litMirrorGain;
    uniforms.uLitMin.value = litMirrorMin;
    uniforms.uLitPatches.value = 0;
    uniforms.uFoot.value = 1;
    uniforms.uBias.value = 0;
    mirror.render(scene, bothCam, groundOnly);
  };
  // the shadow maps alone (the bench's "no mirror"): a draw of one pixel
  const drawShadows = () => {
    renderer.setRenderTarget(tiny);
    renderer.render(scene, camera);
  };
  // an eye's depth at the air's size: what draws depth, and nothing else
  const drawDepth = (cam) => {
    for (let i = 0; i < hidden.length; i++) {
      wasVisible[i] = hidden[i].visible;
      hidden[i].visible = false;
    }
    scene.overrideMaterial = depthOnly;
    renderer.setRenderTarget(depthRT);
    renderer.clear();
    renderer.render(scene, cam);
    scene.overrideMaterial = null;
    for (let i = 0; i < hidden.length; i++) hidden[i].visible = wasVisible[i];
  };
  // the exposure, from a small picture of what the head faces and its air
  const meter = () => {
    uniforms.uTarget.value.set(METER[0], METER[1]);
    renderer.setRenderTarget(meterRT);
    renderer.clear();
    renderer.render(scene, bothCam);
    post.airFor(bothCam, meterRT.depthTexture, meterRaw, meterAir, frame);
    pack.uniforms.tAdapt.value = post.meterFor(meterRT, meterAir, since).texture;
    since = 0;
    post.draw(pack, packRT);
  };
  // what the page's camera body sets for its own picture, as an eye needs it
  const forEyes = (w, h) => {
    uniforms.uTarget.value.set(w, h);
    uniforms.uOut.value.set(w, h);
    uniforms.uLensA.value = w / h;
    uniforms.uLitGain.value = 1;
    uniforms.uLitMin.value = 0;
    uniforms.uLitPatches.value = 0;
    uniforms.uFoot.value = 1;
    uniforms.uBias.value = 0;
    uniforms.uJit.value.set(0, 0);
    uniforms.uFogJit.value.set(0, 0);
  };
  // the menu's places (the pad's X): the lookdev shots, where a body may stand
  const places = SHOTS.filter((sh) => player.clear(sh.pos[0], sh.pos[2])).map((sh) => ({
    label: sh.name,
    x: sh.pos[0],
    z: sh.pos[2],
    yaw: Math.atan2(-(sh.look[0] - sh.pos[0]), -(sh.look[2] - sh.pos[2])),
  }));

  const adapter = () => {
    // the button's click: the sound may start now, and plays in the headset
    if (!world.sound.started) world.sound.start();
    return {
      renderer,
      title: BRIEF.title,
      near: NEAR,
      far: FAR,
      // Full draws all of it. Lower: fewer steps through the air, less rain;
      // from half way down the cheapest shading (glsl.js uFvLite); at the
      // lightest level no air and no far rain. No level compiles anything.
      detail: (k) => {
        level = k;
        uniforms.uFvLite.value = k < 0.5 ? 1 : 0;
        (world.rain?.meshes ?? []).forEach((m, i) => (m.geometry.instanceCount = Math.round(rainFull[i] * (i === 0 ? 0.4 + 0.6 * k : k))));
        if (world.splash) world.splash.mesh.geometry.instanceCount = Math.round(splashFull * (0.3 + 0.7 * k));
      },
      detail0: 1,
      levers: {
        "no air": (on) => (lever.air = on),
        "no rain": (on) => {
          for (const m of world.rain?.meshes ?? []) m.visible = !on;
        },
        "no mirror": (on) => (lever.mirror = on),
        "cheap shading": (on) => on && (uniforms.uFvLite.value = 1),
      },
      places,
      body: () => ({ x: player.position.x, z: player.position.z, yaw: player.yaw, floor: player.groundAt(player.position.x, player.position.z) }),
      move: (x0, z0, x1, z1) => player.stepTo(x0, z0, x1, z1, stepOut),
      canStand: (x, z, from) => {
        if (!player.free(x, z)) return false;
        // and the way there passes through nothing
        const [hx, hz] = from ?? [x, z];
        const n = Math.ceil(Math.hypot(x - hx, z - hz) / 0.2);
        for (let i = 1; i < n; i++) if (player.clearance(hx + ((x - hx) * i) / n, hz + ((z - hz) * i) / n) < 0) return false;
        return true;
      },
      inWall: (x, z) => player.clearance(x, z) < 0,
      start: () => {
        state.presenting = true;
        ctx.enter();
        saved.toneMapping = renderer.toneMapping;
        saved.exposure = renderer.toneMappingExposure;
        saved.lensK = uniforms.uLensK.value;
        saved.lensA = uniforms.uLensA.value;
        saved.steps = post.vol.uniforms.uSteps.value;
        saved.mirror = [mirror.rt.width, mirror.rt.height];
        renderer.toneMapping = THREE.CustomToneMapping;
        // up now, not at its first use in an eye (the lightest level has no air)
        renderer.initTexture(NO_AIR);
        // the page's exposure as it stands: the headset opens with it
        pack.uniforms.tAdapt.value = post.exposure.texture;
        post.draw(pack, packRT);
        try {
          renderer.readRenderTargetPixels(packRT, 0, 0, 1, 1, packed);
          renderer.toneMappingExposure = exposure();
        } catch {
          renderer.toneMappingExposure = BODY.lift;
        }
        // what draws no depth, as it stands now
        hidden.length = wasVisible.length = 0;
        scene.traverse((o) => {
          if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
          if (o.isMesh && [].concat(o.material).every(drawsDepth)) return;
          hidden.push(o);
          wasVisible.push(o.visible);
        });
        // the rain keeps its depth (glsl.js DROPS_VERT): each eye's depth hides it
        dropMats.length = 0;
        drops.traverse((o) => o.material && dropMats.push(o.material));
        for (const m of dropMats) m.depthTest = true;
        uniforms.uFvEye.value = 1;
        // no lens: what goes through its formula comes out as it went in
        uniforms.uLensK.value = 1e-6;
        uniforms.uPrevVP.value.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        shadowsDue = true;
        frame = metered = since = 0;
      },
      warm: (target) => {
        renderer.toneMapping = THREE.CustomToneMapping;
        renderer.setRenderTarget(target);
        return Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(drops, camera)]);
      },
      // behind the first frame, into one pixel of the headset's picture:
      // everything off it once (the eyes' depth and air, the mirror with the
      // shadows, the metering), then the place with nothing left out by its
      // view, then the rain
      prime: (i, target, kit, view) => {
        if (i === 0) {
          lens(bothCam, view.both, NEAR, FAR);
          sizeAir(...view.size);
          sizeMirror(view.size[1]);
          renderer.shadowMap.needsUpdate = true;
          if (NO_MIRROR) drawShadows();
          else drawMirror();
          forEyes(...view.size);
          meter();
          for (let e = 0; e < 2; e++) {
            lens(eyeCam, view.eyes[e] ?? view.camera, NEAR, FAR);
            drawDepth(eyeCam);
            post.airFor(eyeCam, depthRT.depthTexture, airRaw, air[e], 0);
          }
          shadowsDue = false;
          renderer.setRenderTarget(target);
          return true;
        }
        lens(eyeCam, view.eyes[0] ?? view.camera, NEAR, FAR);
        if (i === 1) {
          const culled = [];
          scene.traverse((o) => o.frustumCulled && (culled.push(o), (o.frustumCulled = false)));
          uniforms.tFvAir.value = air[0].texture;
          uniforms.uFvProjInv.value.copy(eyeCam.projectionMatrixInverse);
          renderer.render(scene, eyeCam);
          for (const o of culled) o.frustumCulled = true;
          return true;
        }
        renderer.render(drops, eyeCam);
        return false;
      },
      update: (dt, view) => {
        frame++;
        since += dt;
        const h = view.head;
        // the page's camera stands where the head is: the lamps' ranking, the
        // place's moving parts and the sound go by it
        camera.position.copy(h);
        camera.quaternion.copy(view.quaternion);
        camera.updateMatrixWorld();
        const T = performance.now() / 1000;
        uniforms.uTime.value = T;
        // how fast the visitor goes, for the footsteps
        const moved = Math.hypot(h.x - lastX, h.z - lastZ);
        lastX = h.x;
        lastZ = h.z;
        if (dt > 0 && frame > 1) speed += (Math.min(6, moved / dt) - speed) * (1 - Math.exp(-dt / 0.35));
        stride += dt * (BODY.gait?.cadence ?? 1.85) * Math.PI * 2 * Math.min(1, speed / 1.2);
        if (lights.update(h)) shadowsDue = true;
        // (a lamp that moves redraws its shadow map every frame, and its
        // beam in the air goes with it)
        if (lights.flicker(T, world.lightU)) shadowsDue = true;
        if (world.sun?.shadow.autoUpdate) shadowsDue = true;
        world.movers.forEach((i, k) => {
          const l = world.list[i];
          uniforms.uMvPos.value[k].copy(l.pos);
          uniforms.uMvDir.value[k].subVectors(l.aim, l.pos).normalize();
          uniforms.uMvI.value[k].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.cd * (l.gain ?? 1));
        });
        placeArgs.time = T;
        placeArgs.dt = dt;
        world.place.update?.(placeArgs);
        // lightning, softer than on a screen: it fills all of a headset's
        // view (and none for those who asked for reduced motion)
        world.lightning.at(T, flash);
        const fl = reducedMotion ? 0 : flash.v * 0.6;
        uniforms.uFlash.value = fl;
        uniforms.uFlashDir.value.copy(flash.dir);
        lights.flash.intensity = fl * 1.4;
        world.rain?.update(h);
        world.splash?.update(h);
        if (world.sound.started) {
          sound.gust = player.gustAt(T);
          sound.speed = speed;
          sound.stepPhase = stride;
          sound.openness = world.place.openness?.(h) ?? 1;
          world.sound.update(T, sound);
        }
        // once for both eyes: the ground's mirror, and the shadows when due
        lens(bothCam, view.both, NEAR, FAR);
        const [w, hh] = view.size;
        sizeMirror(hh);
        renderer.shadowMap.needsUpdate = shadowsDue;
        if (!lever.mirror && !NO_MIRROR) drawMirror();
        else if (shadowsDue) drawShadows();
        shadowsDue = false;
        forEyes(w, hh);
        post.vol.uniforms.uSteps.value = Math.round(8 + 8 * level);
        sizeAir(w, hh);
        if (frame - metered >= METER_EVERY || frame === 1) {
          metered = frame;
          meter();
          readBack();
          uniforms.uTarget.value.set(w, hh);
        }
        // the air in front of each eye (none at the lightest level)
        state.air = level > 0.2 && !lever.air;
        if (state.air)
          for (let i = 0; i < 2 && i < view.eyes.length; i++) {
            lens(eyeCam, view.eyes[i], NEAR, FAR);
            drawDepth(eyeCam);
            post.airFor(eyeCam, depthRT.depthTexture, airRaw, air[i], frame);
          }
        // the dome's blur on drops passing close is the camera's: a little of it
        uniforms.uFvNear.value = 0.3 * level;
      },
      // an eye only draws: its target and viewport are set; nothing is
      // cleared, set or uploaded here
      drawEye: (cam, _, i) => {
        uniforms.tFvAir.value = state.air && air[i] ? air[i].texture : NO_AIR;
        lens(eyeCam, cam, NEAR, FAR);
        uniforms.uFvProjInv.value.copy(eyeCam.projectionMatrixInverse);
        renderer.render(scene, eyeCam);
        renderer.render(drops, eyeCam);
      },
      end: (view) => {
        state.presenting = false;
        renderer.toneMapping = saved.toneMapping;
        renderer.toneMappingExposure = saved.exposure;
        uniforms.uLensK.value = saved.lensK;
        uniforms.uLensA.value = saved.lensA;
        uniforms.uFvEye.value = 0;
        uniforms.uFvNear.value = 1;
        uniforms.uFvLite.value = 0;
        uniforms.tFvAir.value = NO_AIR;
        post.vol.uniforms.uSteps.value = saved.steps;
        for (const m of dropMats) m.depthTest = false;
        for (const m of world.rain?.meshes ?? []) m.visible = true;
        mirror.rt.setSize(...saved.mirror);
        const head = view?.head ?? camera.position;
        ctx.leave(head.x, head.z, view?.yaw ?? player.yaw);
      },
    };
  };

  const entry = addVrEntry({
    mount: ctx.mount,
    className: "pause",
    adapter,
    card: BRIEF.vr ?? {
      title: "Walk it in VR",
      text: "Look around with your head. Walk with a gamepad's left stick and turn with the right, or pinch, hold and point where to walk.",
    },
  });
  // test hook (left out of a download package): the adapter's state and sizes, to walk it without a headset
  if (globalThis.SKILLBAY_XR_HOOKS !== false) window.__FV_VR__ = { entry, state, sizes: () => ({ air: [aw, ah], mirror: [mirror.rt.width, mirror.rt.height], hidden: hidden.length }), exposure: () => renderer.toneMappingExposure };
  return state;
}
