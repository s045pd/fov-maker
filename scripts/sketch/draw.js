// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The line sketch's drawing. scripts/sketch.mjs opens a scene's own page
// with ?lines=1, where kit/main.js builds the place and stops (no bake, no
// light, no weather, no frame), and adds this module to it. Every model the
// scene builds is drawn as it stands, in lines: a plan from above and the six
// frames through the camera body's own lens (BODY.fov, BODY.lens, the same
// polynomial as post.js), with the walk, the lamps and a 5 m grid in colour.
// record() fingerprints the place piece by piece, its solids, the frames, the
// walk and the lamps, so a build can be held to the drawing that was
// approved, to the millimetre.
//
// How a line is found: every model is drawn once into a picture of its
// facing (two numbers), its own number and its distance; a line goes
// wherever the number changes (one part meets another, or the sky), the
// facing turns by more than about 25 degrees, or the distance bends (its
// inverse is flat across any plane, so only a crease or an edge shows). What
// the scene paints on a flat ground (PLACE.surface.markings) is drawn the same
// way, each kind of paint a number of its own. The coloured lines are hidden
// behind the models; the picture is bent by the lens, with a slight wobble of
// the hand. Pieces that are not in a given list (the round that was approved)
// are drawn in red, or, if they are only detail (rounds.mjs isDetail), in blue.
//
// live() draws the same lines many times a second instead, full window, for
// someone to walk the place in before anything is lit: the scene's own walker
// (player.js, its collisions and its bounds), the same lens, a plan in the
// corner, the six frames on keys 1 to 6 and the walk as a tour.
import * as THREE from "three";

const L = window.__SKILLBAY__.lines;
const { scene: place, PLACE = {}, LAMPS = [], PATH = [], SHOTS = [], BLOCKERS = [], BODY, BRIEF = {}, WEATHER = {}, WORLD = {}, DAY = null } = L;
// where feet stand (a scene's uneven ground, its steps and platforms), and
// whether the ground itself rises and falls (config.js WORLD.terrain), which
// alone gives it contours and leaves out the flat plane
const heightAt = L.place.heightAt ?? null;
const ground = heightAt ?? (() => 0);
const EYE = BODY.eye;

const COLORS = {
  ink: new THREE.Color(0x24262b),
  paper: new THREE.Color(0xf5f2ea),
  grid: new THREE.Color(0x8b97a6),
  lamp: new THREE.Color(0xe39b00),
  walk: new THREE.Color(0xd12f2f),
  shot: new THREE.Color(0x2b5fb3),
  contour: new THREE.Color(0x9a7650),
  changed: new THREE.Color(0xd4231f),
  detail: new THREE.Color(0x3f78b5),
  paint: new THREE.Color(0x9c8a6e),
};

// ------------------------------------------------------------------ the fingerprint
// A piece is one thing the scene added: kit.js Parts keeps each as a group of
// its own inside a merged part, every instance of an instanced part is one,
// and a part with no groups is one. Its number covers its vertices in the
// world, to the millimetre, and its triangles. The place is the sorted list
// of them, so pieces built in another order, or put in another part, are the
// same place; a piece added later can be told from the ones that were drawn.
const FNV = 0x811c9dc5;
const mix = (h, v) => Math.imul(h ^ v, 0x01000193);
const mm = (x) => Math.round(x * 1000) | 0;
const hex = (h) => (h >>> 0).toString(16).padStart(8, "0");
const r3 = (a) => a.map((v) => Math.round(v * 1000) / 1000);
/** The same rule as rounds.mjs isDetail: at most a metre across, or at most 12 cm thick and two metres long. */
const isDetail = (size) => {
  const [a, b, c] = [...size].sort((x, y) => x - y);
  return c <= 1.0005 || (b <= 0.1205 && c <= 2.0005);
};
const pieceCache = new Map(); // part -> [{ h, lo, hi, size, at }]
function piecesOf(o) {
  if (pieceCache.has(o)) return pieceCache.get(o);
  const g = o.geometry, p = g.attributes.position, idx = g.index?.array ?? null, e = o.matrixWorld.elements, out = [];
  const range = (lo, hi, i0, i1) => {
    // one run of vertices and the triangles over it: its number and its box in the world
    let h = mix(mix(FNV, hi - lo + 1), i1 - i0);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let k = lo; k <= hi; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const w = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
      for (let a = 0; a < 3; a++) {
        h = mix(h, mm(w[a]));
        if (w[a] < mn[a]) mn[a] = w[a];
        if (w[a] > mx[a]) mx[a] = w[a];
      }
    }
    if (idx) for (let i = i0; i < i1; i++) h = mix(h, idx[i] - lo);
    return { h: hex(h), lo, hi, size: r3(mx.map((v, a) => v - mn[a])), at: r3(mx.map((v, a) => (v + mn[a]) / 2)) };
  };
  if (o.isInstancedMesh) {
    // the shape once, then each instance where it stands
    let local = mix(FNV, p.count);
    for (let k = 0; k < p.count; k++) local = mix(mix(mix(local, mm(p.getX(k))), mm(p.getY(k))), mm(p.getZ(k)));
    if (idx) for (const v of idx) local = mix(local, v);
    g.computeBoundingBox();
    const m = new THREE.Matrix4(), box = new THREE.Box3();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.premultiply(o.matrixWorld);
      let h = local;
      m.elements.forEach((v, k) => (h = mix(h, k % 4 === 3 ? 0 : k >= 12 ? mm(v) : Math.round(v * 1000) | 0)));
      box.copy(g.boundingBox).applyMatrix4(m);
      const size = box.getSize(new THREE.Vector3()), at = box.getCenter(new THREE.Vector3());
      out.push({ h: hex(h), instance: i, size: r3(size.toArray()), at: r3(at.toArray()) });
    }
  } else if (idx && g.groups.length) {
    for (const gr of g.groups) {
      let lo = Infinity, hi = -1;
      for (let i = gr.start; i < gr.start + gr.count; i++) {
        if (idx[i] < lo) lo = idx[i];
        if (idx[i] > hi) hi = idx[i];
      }
      if (hi >= lo) out.push(range(lo, hi, gr.start, gr.start + gr.count));
    }
  } else {
    const i0 = g.drawRange.start, n = idx ? idx.length : p.count, i1 = Number.isFinite(g.drawRange.count) ? Math.min(n, i0 + g.drawRange.count) : n;
    out.push(idx ? range(0, p.count - 1, i0, i1) : range(i0, i1 - 1, i0, i0));
  }
  pieceCache.set(o, out);
  return out;
}
const triangles = (o) => (((o.geometry.index ?? o.geometry.attributes.position).count / 3) | 0) * (o.isInstancedMesh ? o.count : 1);
// (what moves on its own, animals and people, userData.moves, is not part of the place's shape)
const parts = () => {
  const list = [];
  place.traverse((o) => o.isMesh && !o.userData.moves && o.geometry?.attributes.position && list.push(o));
  return list;
};
const solidsNow = () =>
  (L.place.solids ?? [])
    .map((b) => [b.cx, b.cz, b.hx, b.hz, b.ry ?? 0].map((v) => Math.round(v * 1000) / 1000))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]);
/** What a build is held to: the place piece by piece, its solids, the six frames, the walk and the lamps. */
function record() {
  place.updateMatrixWorld(true);
  const list = [];
  let tris = 0, n = 0;
  for (const o of parts()) {
    for (const pc of piecesOf(o)) list.push(pc.h);
    tris += triangles(o);
    n++;
  }
  list.sort();
  let h = FNV;
  for (const x of list) h = mix(h, parseInt(x, 16) | 0);
  return {
    place: { hash: hex(h), parts: n, pieces: list.length, triangles: tris, list },
    solids: solidsNow(),
    shots: SHOTS.map((s) => ({ name: s.name, pos: r3(s.pos), look: r3(s.look), roll: Math.round((s.roll || 0) * 1000) / 1000 })),
    path: PATH.map((p) => (Array.isArray(p) ? r3(p) : p)),
    lamps: lampRecord(),
  };
}
const lampRecord = () => LAMPS.map((l) => ({ pos: r3(l.pos), aim: r3(l.aim ?? [l.pos[0], 0, l.pos[2]]) }));
/** Against a drawn round's pieces (`known`): every piece of the build that is not one of them, with its size and
 *  where it stands, and how many of them are gone. */
function since(known) {
  place.updateMatrixWorld(true);
  const left = new Map();
  for (const x of known ?? []) left.set(x, (left.get(x) ?? 0) + 1);
  const added = [];
  for (const o of parts())
    for (const pc of piecesOf(o)) {
      const k = left.get(pc.h) ?? 0;
      if (k) left.set(pc.h, k - 1);
      else added.push({ size: pc.size, at: pc.at, detail: isDetail(pc.size) });
    }
  let gone = 0;
  for (const k of left.values()) gone += k;
  return { added, gone };
}

// ------------------------------------------------------------------ the drawing's own renderer
THREE.ColorManagement.enabled = false; // colours as written, straight onto the paper
const canvas = document.createElement("canvas");
canvas.style.cssText = "position:fixed;left:-99999px;top:0";
document.body.append(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
let shaderFailed = false;
renderer.debug.onShaderError = () => (shaderFailed = true);

const GEO_VERT = /* glsl */ `
uniform float uId;
attribute float aMark;
varying vec3 vN;
varying float vD;
varying float vId;
varying vec3 vW;
varying float vMark;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  vId = uId;
  // 0 drawn before, 1 new or changed, 2 new detail (each instance's in instanceColor.r)
  vMark = aMark;
#ifdef USE_INSTANCING_COLOR
  vMark = max(vMark, instanceColor.r);
#endif
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
  vId = uId + sign(uId) * float(gl_InstanceID);
#endif
  vec4 w = modelMatrix * p;
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vN = normalize(mat3(viewMatrix) * normalize(mat3(modelMatrix) * n));
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const GEO_FRAG = /* glsl */ `
varying vec3 vN;
varying float vD;
varying float vId;
varying vec3 vW;
varying float vMark;
#ifdef GROUND
float fv_line(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.012, w * 0.5 + 0.012, abs(d)); }
MARKINGS
#endif
void main() {
  vec3 n = normalize(gl_FrontFacing ? vN : -vN);
  float id = floor(abs(vId) + 0.5) * sign(vId);
  // a new piece's number is negative (red); new detail keeps its sign and carries a quarter (blue)
  if (vMark > 1.5) id += sign(id) * 0.25;
  else if (vMark > 0.5) id = -abs(id);
#ifdef GROUND
  // the ground is 1, and each kind of paint on it adds its own bit
  vec4 mk = fv_markings(vW.xz);
  id = 1.0 + step(0.5, mk.x) + 2.0 * step(0.5, mk.y) + 4.0 * step(0.5, mk.z) + 8.0 * step(0.5, mk.w);
#endif
  gl_FragColor = vec4(n.xy, id, vD);
}`;
// (a part's number: 0 is where nothing was drawn, 1 to 16 the ground and its paint, then the parts;
// its sign and its quarter say whether a piece of it is new)
const geoMaterial = (id, from) =>
  new THREE.ShaderMaterial({
    uniforms: { uId: { value: id } },
    vertexShader: GEO_VERT,
    fragmentShader: GEO_FRAG,
    side: from?.side ?? THREE.DoubleSide,
    polygonOffset: !!from?.polygonOffset,
    polygonOffsetFactor: from?.polygonOffsetFactor ?? 0,
    polygonOffsetUnits: from?.polygonOffsetUnits ?? 0,
  });
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });

/** Light, not a thing: glows, beams, the air. Kept out of the drawing (not out of the fingerprint).
 *  Lit glass (materials.js lampMaterial, userData.lit) is a thing, though it is drawn additively
 *  without writing depth: a sign's face, the letters on it, a lit window, a screen. Left out, a
 *  street of signs was drawn as their bare cases and none of their words. */
const seeThrough = (m) => !m || m.visible === false || m.colorWrite === false || (m.depthWrite === false && !m.userData?.lit);
let changed = 0, detail = 0;
let dressed = false;
/** Put every part in its drawing clothes: its own number, and each piece that
 *  is not in `known` marked new (red) or, when `detailOk`, new detail (blue). */
function dress(known = null, detailOk = false) {
  place.updateMatrixWorld(true);
  const left = new Map();
  for (const x of known ?? []) left.set(x, (left.get(x) ?? 0) + 1);
  const mark = (pc) => {
    if (!known) return 0;
    const k = left.get(pc.h) ?? 0;
    if (k) {
      left.set(pc.h, k - 1);
      return 0;
    }
    if (detailOk && isDetail(pc.size)) {
      detail++;
      return 2;
    }
    changed++;
    return 1;
  };
  let next = 17;
  changed = detail = 0;
  // (what moves on its own is not drawn: a lamp that moves shows its route)
  place.traverse((o) => o.isMesh && o.userData.moves && (o.visible = false));
  for (const o of parts()) {
    if (!dressed) o.userData.sketchFrom = Array.isArray(o.material) ? o.material : [o.material];
    const from = o.userData.sketchFrom;
    const pcs = piecesOf(o);
    if (from.every(seeThrough)) {
      o.visible = false;
      continue;
    }
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    const g = o.geometry, n = g.attributes.position.count;
    if (o.isInstancedMesh) {
      // (the instance's own colour, if it had one, is not for the drawing)
      const c = new Float32Array(o.count * 3);
      pcs.forEach((pc) => (c[pc.instance * 3] = mark(pc)));
      o.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
      if (!g.attributes.aMark) g.setAttribute("aMark", new THREE.BufferAttribute(new Float32Array(n), 1));
    } else {
      const a = new Float32Array(n);
      for (const pc of pcs) a.fill(mark(pc), pc.lo, pc.hi + 1);
      g.setAttribute("aMark", new THREE.BufferAttribute(a, 1));
    }
    const id = next;
    next += o.isInstancedMesh ? Math.max(1, o.count) : 1;
    const geo = from.map((m) => geoMaterial(id, m));
    o.material = from.length > 1 ? geo : geo[0];
    // (whatever the scene does to its own materials before a draw is not for these)
    o.onBeforeRender = o.onAfterRender = () => {};
  }
  dressed = true;
}

// the ground: the scene's own on uneven ground (it is one of the parts), otherwise a plane with the paint on it
const G = WORLD.ground ?? { x0: -150, z0: -150, w: 300, d: 300 };
const groundScene = new THREE.Scene();
if (!WORLD.terrain) {
  const g = new THREE.PlaneGeometry(G.w, G.d).rotateX(-Math.PI / 2).translate(G.x0 + G.w / 2, 0, G.z0 + G.d / 2);
  g.setAttribute("aMark", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  const paint = PLACE.surface?.markings;
  const mat = geoMaterial(1);
  if (paint) {
    mat.defines = { GROUND: "" };
    mat.fragmentShader = GEO_FRAG.replace("MARKINGS", paint);
  }
  const mesh = new THREE.Mesh(g, mat);
  groundScene.add(mesh);
  if (paint) {
    // a scene's paint that calls on more than fv_line is drawn as plain ground
    renderer.compile(groundScene, new THREE.PerspectiveCamera());
    if (shaderFailed) {
      mesh.material = geoMaterial(1);
      shaderFailed = false;
    }
  }
}

// ------------------------------------------------------------------ the lines in colour
const LINE_VERT = /* glsl */ `
attribute float along;
varying float vAlong;
varying float vD;
void main() {
  vAlong = along;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const LINE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform vec2 uDash; // metres on, metres off (0: a solid line)
uniform vec2 uFade; // distances over which it fades out in a frame (0: never)
uniform float uFar; // 1 in a frame, 0 in the plan
uniform float uTest; // 1: hidden behind the models in tGeo (live), 0: by the depth already drawn
uniform sampler2D tGeo;
uniform vec2 uRes;
varying float vAlong;
varying float vD;
void main() {
  float a = uAlpha;
  if (uTest > 0.5) {
    float g = texture2D(tGeo, gl_FragCoord.xy / uRes).w;
    if (g > 0.0 && vD > g * 1.002 + 0.04) discard;
  }
  if (uDash.x > 0.0 && mod(vAlong, uDash.x + uDash.y) > uDash.x) discard;
  if (uFade.y > 0.0) a *= 1.0 - uFar * smoothstep(uFade.x, uFade.y, vD);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}`;
const ovScene = new THREE.Scene();
const lineSets = [];
/** Lines through points ([x, z] on the ground, or [x, y, z]): runs of points,
 *  each run one continuous line. kind: which of the views draws it ("both", "plan", "shot"). */
function lines(runs, { color, alpha = 1, dash = [0, 0], fade = [0, 0], kind = "both", lift = 0.04 }) {
  const pos = [], along = [];
  for (const run of runs) {
    let s = 0;
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i];
      const A = a.length === 2 ? [a[0], ground(a[0], a[1]) + lift, a[1]] : a, B = b.length === 2 ? [b[0], ground(b[0], b[1]) + lift, b[1]] : b;
      const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      pos.push(...A, ...B);
      along.push(s, s + len);
      s += len;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uAlpha: { value: alpha }, uDash: { value: new THREE.Vector2(...dash) }, uFade: { value: new THREE.Vector2(...fade) }, uFar: { value: 1 }, uTest: { value: 0 }, tGeo: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const obj = new THREE.LineSegments(g, mat);
  obj.userData.kind = kind;
  ovScene.add(obj);
  lineSets.push(obj);
  return obj;
}
/** A ground run broken into short lengths, so it follows the heights. */
const dense = (pts, step = 1) =>
  pts.flatMap((p, i) => {
    if (!i) return [p];
    const [ax, az] = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - ax, p[1] - az) / step));
    return Array.from({ length: n }, (_, k) => [ax + ((p[0] - ax) * (k + 1)) / n, az + ((p[1] - az) * (k + 1)) / n]);
  });
const circle = (x, z, r, n = 64) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos((i / n) * Math.PI * 2), z + r * Math.sin((i / n) * Math.PI * 2)]);

// the grid: every 5 m, fading out with distance in a frame; every 10 m darker
{
  const minor = [], major = [], step = WORLD.terrain ? 1 : 400;
  for (let x = Math.ceil(G.x0 / 5) * 5; x <= G.x0 + G.w; x += 5) (x % 10 ? minor : major).push(dense([[x, G.z0], [x, G.z0 + G.d]], step));
  for (let z = Math.ceil(G.z0 / 5) * 5; z <= G.z0 + G.d; z += 5) (z % 10 ? minor : major).push(dense([[G.x0, z], [G.x0 + G.w, z]], step));
  lines(minor, { color: COLORS.grid, alpha: 0.2, fade: [12, 38], lift: 0.01 });
  lines(major, { color: COLORS.grid, alpha: 0.36, fade: [12, 38], lift: 0.01 });
}
// contours, where the ground has heights of its own
if (WORLD.terrain && heightAt) {
  const every = PLACE.contour ?? 2, cell = 1, runs = [];
  const nx = Math.round(G.w / cell), nz = Math.round(G.d / cell), h = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h.push(ground(G.x0 + i * cell, G.z0 + j * cell));
  const H = (i, j) => h[j * (nx + 1) + i];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const c = [H(i, j), H(i + 1, j), H(i + 1, j + 1), H(i, j + 1)], lo = Math.min(...c), hi = Math.max(...c);
      for (let lv = Math.ceil(lo / every) * every; lv <= hi; lv += every) {
        const P = [[0, 0], [1, 0], [1, 1], [0, 1]], hits = [];
        for (let e = 0; e < 4; e++) {
          const a = c[e], b = c[(e + 1) % 4];
          if (a < lv !== b < lv) {
            const t = (lv - a) / (b - a), [ax, az] = P[e], [bx, bz] = P[(e + 1) % 4];
            hits.push([G.x0 + (i + ax + (bx - ax) * t) * cell, lv + 0.03, G.z0 + (j + az + (bz - az) * t) * cell]);
          }
        }
        if (hits.length >= 2) runs.push([hits[0], hits[1]]);
        if (hits.length === 4) runs.push([hits[2], hits[3]]);
      }
    }
  lines(runs, { color: COLORS.contour, alpha: 0.5, fade: [20, 70] });
}
// the lamps, which are placed in the drawing with everything else: a ring
// under each on the plan, a cross at its head and a short line the way it
// points in a frame, and where its light lands on the ground: the outlines of
// 10 and 2 lux from it alone (or, for a lamp with no strength yet, the full
// beam and the edge of its cone). A lamp moved since the round red is counted
// from is drawn red (setup). A lamp that moves is drawn where it starts, with
// its route dashed on the plan.
// (the outlines where a lamp puts this many lux on the ground, and how strongly each is drawn)
const LUX_RINGS = [[10, 0.8], [2, 0.42]];
const lampLines = LAMPS.map((l) => {
  const aim = l.aim ?? [l.pos[0], 0, l.pos[2]], [x, y, z] = l.pos;
  const own = [lines([circle(x, z, 0.6, 24)], { color: COLORS.lamp, alpha: 1, kind: "plan", lift: 0.06 })];
  // a lamp that moves (lights.js move): where it goes over two minutes,
  // dashed on the ground, broken where it jumps back to its start
  if (typeof l.move === "function") {
    const runs = [];
    let run = [], last = null;
    for (let t = 0; t <= 120; t += 0.25) {
      const p = l.move(t).pos;
      if (last && Math.hypot(p[0] - last[0], p[2] - last[2]) > 4) {
        if (run.length > 1) runs.push(run);
        run = [];
      }
      run.push([p[0], p[2]]);
      last = p;
    }
    if (run.length > 1) runs.push(run);
    if (runs.length) own.push(lines(runs, { color: COLORS.lamp, alpha: 0.7, dash: [2, 1.5], kind: "plan", lift: 0.06 }));
  }
  const len = Math.hypot(aim[0] - x, aim[1] - y, aim[2] - z) || 1, f = Math.min(1, 1.2 / len), c = 0.18;
  own.push(lines([[[x, y, z], [x + (aim[0] - x) * f, y + (aim[1] - y) * f, z + (aim[2] - z) * f]], [[x - c, y, z], [x + c, y, z]], [[x, y - c, z], [x, y + c, z]], [[x, y, z - c], [x, y, z + c]]], { color: COLORS.lamp, alpha: 0.95, fade: [30, 90], kind: "shot" }));
  if (l.cd)
    for (const [lux, alpha] of LUX_RINGS) {
      const runs = luxContour(l, aim, lux);
      if (runs.length) own.push(lines(runs, { color: COLORS.lamp, alpha, fade: [25, 80], lift: 0.05 }));
    }
  else
    for (const [share, dash, alpha] of [[1 - (l.penumbra ?? 0.6), [0, 0], 0.75], [1, [0.6, 0.45], 0.6]]) {
      const ring = throwOnGround(l.pos, aim, (l.angle ?? 1.0) * share);
      if (ring.length > 1) own.push(lines([ring], { color: COLORS.lamp, alpha, dash, fade: [25, 80], lift: 0.05 }));
    }
  return own;
});
// ------------------------------------------------------------------ the plan in 2D, before any model
// Where the brief asked for it (config.js ASKED.plan.first), the place is
// agreed first as a plan alone, before a model is built: scene.js PLAN lists
// every thing in it as a footprint and a height, and that is drawn with the
// lamps, the walk and the six frames (planSheet, sketch.mjs --plan). Once the
// models are built, each 3D round draws the agreed footprints dashed under
// them on its plan. A thing is { name, h, and one of: box: [x0, z0, x1, z1],
// rect: [x, z, w, d, ry], round: [x, z, r], pts: [[x, z], ...] }, and y0 for
// one held off the ground (a bridge: its close-up frames it, not the air under it).
// The page hands both over (kit/main.js): on a site whose modules were
// bundled into one, as a hardened copy to walk in is, there is no scene.js
// left to ask. A scene whose main.js is older than that is asked itself.
let PLAN = L.PLAN ?? [], CLOSEUPS = L.CLOSEUPS ?? null;
if (!("PLAN" in L)) {
  try {
    const own = await import(new URL("scene.js", location.href).href);
    PLAN = own.PLAN ?? [];
    CLOSEUPS = own.CLOSEUPS ?? null;
  } catch {
    PLAN = [];
  }
}
function footprint(p) {
  if (p.round) return circle(p.round[0], p.round[1], p.round[2], 48);
  if (p.pts) return [...p.pts, p.pts[0]];
  if (p.rect) {
    const [x, z, w, d, ry = 0] = p.rect, c = Math.cos(ry), sn = Math.sin(ry);
    const q = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c + b * sn, z - a * sn + b * c]);
    return [...q, q[0]];
  }
  const [x0, z0, x1, z1] = p.box;
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
}
const middleOf = (run) => {
  const q = run.slice(0, -1);
  return [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length];
};
// how big a thing is, in words: "24 x 12 m" or "16 m across"
const sizeOf = (p) => {
  const m = (v) => `${Math.round(v * 10) / 10}`;
  if (p.round) return `${m(p.round[2] * 2)} m across`;
  if (p.rect) return `${m(p.rect[2])} x ${m(p.rect[3])} m`;
  if (p.box) return `${m(p.box[2] - p.box[0])} x ${m(p.box[3] - p.box[1])} m`;
  const xs = p.pts.map((q) => q[0]), zs = p.pts.map((q) => q[1]);
  return `${m(Math.max(...xs) - Math.min(...xs))} x ${m(Math.max(...zs) - Math.min(...zs))} m`;
};
const planRuns = PLAN.map((p) => dense(footprint(p), 1));
// in the 2D plan the things themselves; in a 3D round, dashed, what was agreed
if (PLAN.length) {
  lines(planRuns, { color: COLORS.ink, alpha: 0.95, kind: "plan2d", lift: 0.08 });
  lines(planRuns, { color: COLORS.shot, alpha: 0.6, dash: [1.2, 0.9], kind: "planDash", lift: 0.08 });
}
// What lies beyond the plan and matters on it: the sun on a clear day
// (config.js DAY.sun), which says where every shadow falls, and whatever the
// scene names (PLACE.bearings: [{ name, azimuth }], the azimuth turning from
// -z, 0, toward +x, 90, as the sun's does): a far light, a town, the sea.
// Each is an arrow at the plan's edge pointing the way it lies.
const BEARINGS = [...(DAY?.sun ? [{ name: `Sun, ${Math.round(DAY.sun.elevation)}° up`, azimuth: DAY.sun.azimuth }] : []), ...(PLACE.bearings ?? [])];
const bearingMarks = [];
if (BEARINGS.length) {
  const b = planBounds(), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, runs = [];
  for (const g of BEARINGS) {
    const a = (g.azimuth * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a);
    // out to the plan's edge, less a metre
    const reach = Math.min(Math.abs(dx) > 1e-6 ? ((b.x1 - b.x0) / 2 - 1) / Math.abs(dx) : Infinity, Math.abs(dz) > 1e-6 ? ((b.z1 - b.z0) / 2 - 1) / Math.abs(dz) : Infinity);
    const tip = [cx + dx * reach, cz + dz * reach], tail = [cx + dx * (reach - 2.6), cz + dz * (reach - 2.6)];
    const wing = (s) => [tip[0] - dx * 0.8 + s * dz * 0.4, tip[1] - dz * 0.8 - s * dx * 0.4];
    runs.push([tail, tip], [wing(1), tip, wing(-1)]);
    bearingMarks.push({ name: g.name, at: [cx + dx * (reach - 1.3) + dz * 1.1, cz + dz * (reach - 1.3) - dx * 1.1] });
  }
  lines(runs, { color: COLORS.lamp, alpha: 1, kind: "plan", lift: 0.06 });
}
let planOnly = false;
const r2 = (v) => Math.round(v * 100) / 100;
/** The plan as it stands: its things, lamps, walk and frames, and a number for all of it. */
function planRecord() {
  const things = PLAN.map((p) => ({ name: p.name, h: r2(p.h ?? 0), at: footprint(p).slice(0, -1).map(([x, z]) => [r2(x), r2(z)]) }));
  // (a clear day's sun is placed with the lamps: where it stands is part of what is agreed)
  const rest = { lamps: lampRecord(), path: PATH.map((q) => q.map(r2)), shots: SHOTS.map((q) => ({ pos: q.pos.map(r2), look: q.look.map(r2) })), ...(DAY?.sun ? { sun: [r2(DAY.sun.azimuth), r2(DAY.sun.elevation)] } : {}), ...(PLACE.stops?.length ? { stops: PLACE.stops.map((st) => [st.at, r2(st.for)]) } : {}) };
  let h = FNV;
  for (const ch of JSON.stringify({ things, ...rest })) h = mix(h, ch.charCodeAt(0));
  return { hash: hex(h), things: things.length, lamps: LAMPS.length, walk: Math.round(PATH.length > 1 ? walkPlan(10).total : 0) };
}

// ------------------------------------------------------------------ close-ups
// A plan and six frames show where things stand, not what each one looks
// like: every round also draws the main things one by one, close, so their
// shapes are agreed with the layout (closeSheet). scene.js CLOSEUPS picks
// them: a name in PLAN, or { name, pos, look } for a view of your own.
// Without it the biggest things in PLAN are taken (a series, "Tower A" to
// "Tower F", once), up to twelve; without PLAN, the biggest blockers.
const r1 = (v) => Math.round((v ?? 0) * 10) / 10;
const seriesOf = (name) => String(name).replace(/,?\s+\d+(\.\d+)?\s*m up$/, "").replace(/[\s,]+(\d+|[A-Z])$/, "");
function boxOfPlan(p) {
  const run = footprint(p), xs = run.map((q) => q[0]), zs = run.map((q) => q[1]);
  // (y0: where a thing held up starts, a bridge or a roof; its h is still its top over the ground)
  const g = Math.min(...run.map(([x, z]) => ground(x, z))), y0 = g + (p.y0 ?? 0);
  return [Math.min(...xs), y0, Math.min(...zs), Math.max(...xs), Math.max(y0 + 0.5, g + (p.h ?? 1)), Math.max(...zs)];
}
const volumeOf = (b) => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
function closeTargets(max = 12) {
  if (Array.isArray(CLOSEUPS))
    return CLOSEUPS.map((c) => {
      if (typeof c !== "string") return { name: c.name, size: c.size ?? "", pos: c.pos, look: c.look };
      const p = PLAN.find((q) => q.name === c);
      if (!p) throw new Error(`scene.js CLOSEUPS names "${c}", which is not a thing in PLAN`);
      return { name: c, size: `${sizeOf(p)} · ${r1(p.h)} m high`, box: boxOfPlan(p) };
    });
  const seen = new Set(), out = [];
  if (PLAN.length) {
    for (const p of PLAN.filter((q) => (q.h ?? 0) >= 2).map((q) => ({ p: q, b: boxOfPlan(q) })).sort((a, b) => volumeOf(b.b) - volumeOf(a.b))) {
      const s = seriesOf(p.p.name);
      if (seen.has(s) || out.length >= max) continue;
      seen.add(s);
      out.push({ name: p.p.name, size: `${sizeOf(p.p)} · ${r1(p.p.h)} m high`, box: p.b });
    }
    return out;
  }
  return BLOCKERS.map((b, i) => ({ name: `Blocker ${i + 1}`, size: `${r1(b.x1 - b.x0)} x ${r1(b.z1 - b.z0)} m · ${r1(b.h)} m high`, box: [b.x0, b.y0 ?? 0, b.z0, b.x1, b.h, b.z1] }))
    .sort((a, b) => volumeOf(b.box) - volumeOf(a.box))
    .slice(0, max);
}
/**
 * A close-up's camera: a plain lens (no bend), a three-quarter view from the
 * side the walk sees, raised a little, the thing filling the frame. What
 * stands between it and the camera is cut away by the near plane, so the
 * thing is seen whole; what stands behind it stays, for scale.
 */
function closeCamera(c, aspect) {
  const fov = 32;
  if (c.pos) {
    const cam = new THREE.PerspectiveCamera(fov, aspect, 0.06, 1500);
    cam.position.set(...c.pos);
    cam.lookAt(...c.look);
    cam.updateMatrixWorld();
    return cam;
  }
  const [x0, y0, z0, x1, y1, z1] = c.box;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const R = 0.5 * Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  // the side the walk sees: toward its nearest point (or its start, if it runs over the thing)
  let best = null;
  for (const [px, pz] of PATH.length > 1 ? dense(PATH, 1) : []) {
    const d = Math.hypot(px - cx, pz - cz);
    if (!best || d < best.d) best = { d, px, pz };
  }
  let dx = 0, dz = -1;
  if (best && best.d > 0.5) [dx, dz] = [(best.px - cx) / best.d, (best.pz - cz) / best.d];
  else if (PATH.length) {
    const l = Math.hypot(PATH[0][0] - cx, PATH[0][1] - cz) || 1;
    [dx, dz] = [(PATH[0][0] - cx) / l, (PATH[0][1] - cz) / l];
  }
  // a three-quarter view: turned 35 degrees off that, raised 16
  const turn = 0.61, el = 0.28;
  const ux = dx * Math.cos(turn) - dz * Math.sin(turn), uz = dx * Math.sin(turn) + dz * Math.cos(turn);
  const half = (Math.min(fov, (2 * Math.atan(Math.tan(((fov * Math.PI) / 180) / 2) * aspect) * 180) / Math.PI) * Math.PI) / 360;
  const dist = (R / Math.sin(half)) * 1.04;
  const y = Math.max(cy + dist * Math.sin(el), ground(cx + ux * dist, cz + uz * dist) + 1.2);
  const cam = new THREE.PerspectiveCamera(fov, aspect, Math.max(0.1, dist - R * 1.05), dist + R * 3);
  cam.position.set(cx + ux * dist * Math.cos(el), y, cz + uz * dist * Math.cos(el));
  cam.lookAt(cx, cy, cz);
  cam.updateMatrixWorld();
  return cam;
}

/** The lux a lamp puts on the ground at (x, z), worked out as the kit's shaders light it (lights.js, shadows.js):
 *  candela, its cone and soft edge, what its fitting throws, and the angle the light lands at. No shadows. */
function luxAt(l, aim, x, z) {
  const [px, py, pz] = l.pos, g = ground(x, z), vx = x - px, vy = g - py, vz = z - pz, d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2);
  if (vy >= 0 || d < 1e-3) return 0;
  let fx = aim[0] - px, fy = aim[1] - py, fz = aim[2] - pz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  (fx /= fl), (fy /= fl), (fz /= fl);
  const c = (vx * fx + vy * fy + vz * fz) / d, angle = l.angle ?? 1.0, outer = Math.cos(angle), inner = Math.cos(angle * (1 - (l.penumbra ?? 0.6)));
  const t = Math.min(1, Math.max(0, (c - outer) / Math.max(inner - outer, 1e-4))), spot = t * t * (3 - 2 * t);
  if (!spot) return 0;
  let throwOf = 1;
  if (l.throw === "pools") throwOf = PLACE.pattern ? PLACE.pattern(Math.acos(-vy / d), Math.atan2(vz, vx)) : 1;
  else if (l.throw === "beam") {
    const r = Math.abs(fy) > 0.999 ? [1, 0, 0] : (() => { const k = Math.hypot(fz, fx); return [-fz / k, 0, fx / k]; })();
    const u = [r[1] * fz - r[2] * fy, r[2] * fx - r[0] * fz, r[0] * fy - r[1] * fx], along = vx * fx + vy * fy + vz * fz, tanA = Math.tan(angle);
    const qx = (vx * r[0] + vy * r[1] + vz * r[2]) / along / tanA, qy = (vx * u[0] + vy * u[1] + vz * u[2]) / along / tanA;
    throwOf = 0.15 + 0.85 * Math.exp(-(qx * qx * 1.6 + qy * qy * 3.2));
  }
  return (l.cd * spot * throwOf * (-vy / d)) / d2;
}
/** Where lamp l puts `lux` or more on the ground: the outline, as short runs (marching squares on a half-metre grid within 40 m). */
function luxContour(l, aim, lux) {
  const cell = 0.5, R = 40, cx = l.pos[0], cz = l.pos[2], n = Math.round((2 * R) / cell), E = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) E[j * (n + 1) + i] = luxAt(l, aim, cx - R + i * cell, cz - R + j * cell);
  const runs = [], at = (i, j) => E[j * (n + 1) + i];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], P = [[0, 0], [1, 0], [1, 1], [0, 1]], hits = [];
      for (let e = 0; e < 4; e++) {
        const a = c[e], b = c[(e + 1) % 4];
        if (a < lux !== b < lux) {
          const f = (lux - a) / (b - a), [ax, az] = P[e], [bx, bz] = P[(e + 1) % 4];
          hits.push([cx - R + (i + ax + (bx - ax) * f) * cell, cz - R + (j + az + (bz - az) * f) * cell]);
        }
      }
      if (hits.length >= 2) runs.push([hits[0], hits[1]]);
      if (hits.length === 4) runs.push([hits[2], hits[3]]);
    }
  return runs;
}
/** Where a cone from `pos` toward `aim`, `half` radians wide, meets the ground: a run of [x, z] (cut at 40 m). */
function throwOnGround(pos, aim, half) {
  const d = new THREE.Vector3(aim[0] - pos[0], aim[1] - pos[1], aim[2] - pos[2]).normalize();
  const side = new THREE.Vector3(Math.abs(d.y) > 0.99 ? 1 : 0, Math.abs(d.y) > 0.99 ? 0 : 1, 0).cross(d).normalize(), up = new THREE.Vector3().crossVectors(d, side);
  const out = [], v = new THREE.Vector3();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    v.copy(d).multiplyScalar(Math.cos(half)).addScaledVector(side, Math.sin(half) * Math.cos(a)).addScaledVector(up, Math.sin(half) * Math.sin(a));
    let t = v.y < -1e-3 ? (pos[1] - ground(pos[0], pos[2])) / -v.y : Infinity;
    t = Math.min(t, 40 / Math.max(Math.hypot(v.x, v.z), 1e-3));
    out.push([pos[0] + v.x * t, pos[2] + v.z * t]);
  }
  return dense(out, 0.8);
}
// the walk: a dashed line on the ground, an arrow at its end
if (PATH.length > 1) {
  lines([dense(PATH, 0.5)], { color: COLORS.walk, alpha: 0.95, dash: [0.9, 0.5], fade: [35, 110], lift: 0.06 });
  const [a, b] = PATH.slice(-2), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  lines([[[b[0] - ux * 1.6 + uz * 0.8, b[1] - uz * 1.6 - ux * 0.8], b, [b[0] - ux * 1.6 - uz * 0.8, b[1] - uz * 1.6 + ux * 0.8]]], { color: COLORS.walk, alpha: 1, lift: 0.07 });
  lines([circle(PATH[0][0], PATH[0][1], 0.7, 20)], { color: COLORS.walk, alpha: 1, lift: 0.07, kind: "plan" });
}
// the six frames, on the plan: where each stands and what its lens takes in across
const HFOV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BODY.fov / 2)) * (16 / 9));
for (const sh of SHOTS) {
  const [x, , z] = sh.pos, yaw = Math.atan2(sh.look[0] - x, sh.look[2] - z), R = 9;
  const ray = (a) => [x + Math.sin(a) * R, z + Math.cos(a) * R];
  const arc = Array.from({ length: 17 }, (_, i) => ray(yaw - HFOV / 2 + (HFOV * i) / 16));
  lines([[ray(yaw - HFOV / 2), [x, z], ray(yaw + HFOV / 2)], arc], { color: COLORS.shot, alpha: 0.75, kind: "plan", lift: 0.08 });
  lines([[[x, z], [x + Math.sin(yaw) * 3, z + Math.cos(yaw) * 3]]], { color: COLORS.shot, alpha: 1, kind: "plan", lift: 0.09 });
}

// ------------------------------------------------------------------ the finishing pass
const LENS = /* glsl */ `
uniform float uLensK, uLensA;
float lensN() { float cr = 0.25 * (uLensA * uLensA + 1.0); return 1.0 + uLensK * cr + 0.25 * uLensK * cr * cr; }
vec2 distort(vec2 p) {
  vec2 a = vec2(uLensA, 1.0), c = (p - 0.5) * a;
  float r2 = dot(c, c);
  return c * ((1.0 + uLensK * r2 + 0.25 * uLensK * r2 * r2) / lensN()) / a + 0.5;
}`;
// (live: one look per pixel and a smaller ring, many times a second)
const finishMaterial = (live) => new THREE.ShaderMaterial({
  defines: live ? { LIVE: "" } : {},
  uniforms: {
    tGeo: { value: null }, tOv: { value: null }, uScene: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() },
    uLensK: { value: 0 }, uLensA: { value: 16 / 9 }, uOrtho: { value: 0 }, uLine: { value: 0.8 }, uWobble: { value: 1 },
    uInk: { value: COLORS.ink }, uRed: { value: COLORS.changed }, uDetail: { value: COLORS.detail }, uPaint: { value: COLORS.paint }, uPaper: { value: COLORS.paper }, uPaperA: { value: 1 }, uColour: { value: 1 }, uSeed: { value: 0 },
  },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D tGeo, tOv;
uniform vec2 uScene, uOut;
uniform float uOrtho, uLine, uWobble, uPaperA, uColour, uSeed;
uniform vec3 uInk, uRed, uDetail, uPaint, uPaper;
varying vec2 vUv;
${LENS}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float depthOf(vec4 g) { return uOrtho > 0.5 ? g.w : 1.0 / max(g.w, 1e-3); }
float ground(float id) { return step(0.5, id) * step(id, 16.5); }
// how much of a line there is here, how much of it belongs to a new piece,
// how much is only the edge of paint on the ground, and how much belongs to
// new detail
float isDetail(float id) { return step(0.1, fract(abs(id))); }
vec4 edgeAt(vec2 s, vec2 o) {
  // on texel centres, a whole number of texels apart: a plane's inverse
  // distance is then exactly flat, even where it falls steeply toward the horizon
  s = (floor(s * uScene) + 0.5) / uScene;
  vec4 c = texture2D(tGeo, s);
  vec4 n[4];
  n[0] = texture2D(tGeo, s - vec2(o.x, 0.0)); n[1] = texture2D(tGeo, s + vec2(o.x, 0.0));
  n[2] = texture2D(tGeo, s - vec2(0.0, o.y)); n[3] = texture2D(tGeo, s + vec2(0.0, o.y));
  float e = 0.0, red = step(c.z, -0.5), det = isDetail(c.z), same = 1.0, paint = 1.0;
  for (int i = 0; i < 4; i++) {
    float diff = step(0.5, abs(n[i].z - c.z));
    e = max(e, diff);
    same *= 1.0 - diff;
    red = max(red, step(n[i].z, -0.5));
    det = max(det, isDetail(n[i].z) * diff);
    paint *= 1.0 - diff * (1.0 - ground(c.z) * ground(n[i].z));
  }
  if (c.w <= 0.0) return vec4(e, red * e, 0.0, det * e);
  // the distance bends at a crease or an edge (its inverse is flat across a plane)
  float dc = depthOf(c);
  float lap = max(abs(depthOf(n[0]) + depthOf(n[1]) - 2.0 * dc), abs(depthOf(n[2]) + depthOf(n[3]) - 2.0 * dc));
  e = max(e, smoothstep(0.012, 0.03, lap / max(abs(dc), 1e-4)) * same);
  // the facing turns
  vec3 nc = vec3(c.xy, sqrt(max(0.0, 1.0 - dot(c.xy, c.xy))));
  for (int i = 0; i < 4; i++) {
    vec3 ni = vec3(n[i].xy, sqrt(max(0.0, 1.0 - dot(n[i].xy, n[i].xy))));
    e = max(e, (1.0 - smoothstep(0.86, 0.92, dot(nc, ni))) * step(1e-6, n[i].w));
  }
  // (paint: the number changes here, and only from one kind of ground to another)
  paint *= 1.0 - same;
  return vec4(e, red * e, paint * e, det * e);
}
// a cheaper look for a line: another part, or a turn, a step away
float lineLite(vec2 s, vec2 o) {
  vec4 c = texture2D(tGeo, s), r = texture2D(tGeo, s + vec2(o.x, 0.0)), u = texture2D(tGeo, s + vec2(0.0, o.y));
  if (c.w <= 0.0) return 0.0;
  vec3 nc = vec3(c.xy, sqrt(max(0.0, 1.0 - dot(c.xy, c.xy))));
  vec3 nr = vec3(r.xy, sqrt(max(0.0, 1.0 - dot(r.xy, r.xy)))), nu = vec3(u.xy, sqrt(max(0.0, 1.0 - dot(u.xy, u.xy))));
  return max(max(step(0.5, abs(r.z - c.z)), step(0.5, abs(u.z - c.z))), max(step(dot(nc, nr), 0.92), step(dot(nc, nu), 0.92)));
}
vec2 toScene(vec2 p) {
  // the hand's wobble: a slow drift of a pixel or so
  vec2 w = vec2(vnoise(p * uOut / 150.0), vnoise(p * uOut / 150.0 + 17.3)) - 0.5;
  p += uWobble * w * 2.2 / uOut;
  return uOrtho > 0.5 ? p : distort(p);
}
void main() {
  vec2 px = 1.0 / uOut;
  vec2 s = toScene(vUv);
  // scene texels to a picture pixel here (the lens enlarges the middle)
  float k = max(length((toScene(vUv + vec2(px.x, 0.0)) - s) * uScene), 0.25);
  vec2 o = vec2(max(1.0, floor(uLine * k + 0.5))) / uScene;
#ifdef LIVE
  vec4 e = edgeAt(s, o);
  const int RING = 4;
#else
  vec4 e = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 sub = vec2(i == 1 || i == 3 ? 0.25 : -0.25, i >= 2 ? 0.25 : -0.25) * px;
    e += edgeAt(toScene(vUv + sub), o);
  }
  e *= 0.25;
  const int RING = 8;
#endif
  // fine repeats further off than the hand can draw them (the ribs of a
  // sheet a street away) go grey instead of beating against the pixels:
  // how many points on a ring around here are on a line themselves
  float busy = 0.0;
  for (int i = 0; i < RING; i++) {
    float a = float(i) * 6.2832 / float(RING) + 0.39;
    busy += lineLite(s + vec2(cos(a), sin(a)) * o * 3.0, o);
  }
  e.x *= mix(1.0, 0.3, smoothstep(3.5, 6.5, busy * 8.0 / float(RING)));
  // the coloured lines, thickened to match the ink
  vec4 ov = texture2D(tOv, s);
  ov = max(ov, max(texture2D(tOv, s + vec2(o.x, 0.0)), texture2D(tOv, s - vec2(o.x, 0.0))));
  ov = max(ov, max(texture2D(tOv, s + vec2(0.0, o.y)), texture2D(tOv, s - vec2(0.0, o.y))));
  ov *= uColour;
  vec3 ink = mix(uInk, uPaint, e.x > 0.0 ? uColour * e.z / e.x : 0.0);
  ink = mix(ink, uDetail, e.x > 0.0 ? uColour * e.w / e.x : 0.0);
  ink = mix(ink, uRed, e.x > 0.0 ? e.y / e.x : 0.0);
  vec3 col = uPaper * (0.985 + 0.03 * hash(floor(vUv * uOut)));
  col = col * (1.0 - ov.a) + ov.rgb;
  col = mix(col, ink, e.x * 0.92);
  gl_FragColor = vec4(uPaperA > 0.5 ? col : ink, uPaperA > 0.5 ? 1.0 : e.x);
}`,
  depthTest: false,
  depthWrite: false,
});
const FINISH = finishMaterial(false);
let FINISH_LIVE = null;
const quadScene = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), FINISH);
quadScene.add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

let targets = null;
function targetsFor(w, h) {
  if (targets && targets.w === w && targets.h === h) return targets;
  targets?.geo.dispose();
  targets?.ov.dispose();
  targets?.small.dispose();
  const geo = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const ov = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const small = new THREE.WebGLRenderTarget(768, Math.max(1, Math.round((768 * h) / w)), { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  return (targets = { w, h, geo, ov, small });
}

// ------------------------------------------------------------------ cameras
/** A frame's camera, placed as player.js places it for a lookdev frame. */
function shotCamera(sh, aspect) {
  const cam = new THREE.PerspectiveCamera(BODY.fov, aspect, 0.06, 1500);
  cam.position.set(...sh.pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(...sh.look);
  cam.rotateZ(sh.roll || 0);
  cam.updateMatrixWorld();
  return cam;
}
/** The plan's extent: the walk area, the blockers, the walk, the frames and the lamps, with a margin. */
function planBounds() {
  // PLACE.planFrame: the scene names the plan's extent itself, where what
  // stands far off (a street's far blocks, an avenue into the haze) would
  // shrink the walk to a strip too thin to read
  const f = PLACE.planFrame;
  if (f) return { x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 };
  const xs = [], zs = [];
  const add = (x, z) => (xs.push(x), zs.push(z));
  const w = WORLD.walk;
  if (w) add(w.x0, w.z0), add(w.x1, w.z1);
  for (const b of BLOCKERS) if (b.x0 !== undefined) add(b.x0, b.z0), add(b.x1, b.z1);
  for (const [x, z] of PATH) add(x, z);
  for (const sh of SHOTS) add(sh.pos[0], sh.pos[2]);
  for (const l of LAMPS) add(l.pos[0], l.pos[2]);
  for (const run of planRuns) for (const [x, z] of run) add(x, z);
  const pad = 4;
  return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, z0: Math.min(...zs) - pad, z1: Math.max(...zs) + pad };
}
function planCamera(b, aspect) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  let hw = (b.x1 - b.x0) / 2, hh = (b.z1 - b.z0) / 2;
  if (hw / hh > aspect) hh = hw / aspect;
  else hw = hh * aspect;
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0.1, 2000);
  // (PLACE.planTop: the plan is cut at this height, so a wood's crowns or a
  // roof over the walk do not hide what stands under them; trunks show cut)
  cam.position.set(cx, PLACE.planTop ?? 900, cz);
  // turned so the walk runs up the page, as a map is held walking: the
  // walker's left is then the page's left (a turn, never a mirror)
  cam.up.set(0, 0, PATH.length > 1 && PATH.at(-1)[1] > PATH[0][1] ? 1 : -1);
  cam.lookAt(cx, 0, cz);
  cam.updateMatrixWorld();
  return { cam, metres: hw * 2 };
}

// ------------------------------------------------------------------ the lens in JavaScript, for the labels
const lensN = (k, A) => {
  const cr = 0.25 * (A * A + 1);
  return 1 + k * cr + 0.25 * k * cr * cr;
};
/** Scene uv to picture uv: the inverse of distort(), by Newton's method from above. */
function undistort([u, v], k, A) {
  if (!k) return [u, v];
  const cx = (u - 0.5) * A, cy = v - 0.5, rd = Math.hypot(cx, cy), N = lensN(k, A), t = rd * N;
  let r = Math.min(t, Math.pow(t / (0.25 * k), 0.2));
  for (let i = 0; i < 8; i++) {
    const q = r * r;
    r -= (r * (1 + k * q + 0.25 * k * q * q) - t) / (1 + 3 * k * q + 1.25 * k * q * q);
  }
  const s = rd > 1e-6 ? r / rd : N;
  return [(cx * s) / A + 0.5, cy * s + 0.5];
}

let words = { labels: [], sees: [] };
/** Where each label shows: at its point, in a frame only when nothing stands well in front of it. */
function labelsFor(cam, small, k, A, plan) {
  const out = [];
  if (!words.labels.length) return out;
  let buf = null;
  if (!plan) {
    renderer.setRenderTarget(small);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(place, cam);
    renderer.render(groundScene, cam);
    buf = new Float32Array(small.width * small.height * 4);
    renderer.readRenderTargetPixels(small, 0, 0, small.width, small.height, buf);
  }
  for (const l of words.labels) {
    const p = new THREE.Vector3(...l.at);
    const d = -p.clone().applyMatrix4(cam.matrixWorldInverse).z;
    if (!plan && d < 0.3) continue;
    const ndc = p.clone().project(cam);
    let [u, v] = [(ndc.x + 1) / 2, (ndc.y + 1) / 2];
    if (!plan) {
      const x = Math.floor(u * small.width), y = Math.floor(v * small.height);
      if (x < 0 || y < 0 || x >= small.width || y >= small.height) continue;
      const seen = buf[(y * small.width + x) * 4 + 3];
      if (seen > 0 && seen < d - Math.max(1.5, 0.12 * d)) continue;
      [u, v] = undistort([u, v], k, A);
      if (u < 0.02 || u > 0.98 || v < 0.03 || v > 0.97) continue;
    }
    out.push({ text: l.name, u, v: 1 - v });
  }
  return out;
}

/**
 * Draw one view and hand it back as a PNG. view: { kind: "plan" | "shot", n
 * (or shot: { pos, look, roll }), w, h, ss (scene pixels per picture pixel),
 * wobble, paper: false for ink alone on clear, colour: false for the models'
 * lines alone, ink: "#rrggbb", labels: false }.
 */
function draw(view) {
  if (!dressed) dress();
  const W = view.w, H = view.h, ss = view.ss ?? 2.5;
  const T = targetsFor(Math.round(W * ss), Math.round(H * ss));
  renderer.setSize(W, H, false);
  const plan = view.kind === "plan";
  let cam, k = 0, scale = null;
  if (plan) {
    const p = planCamera(planBounds(), W / H);
    cam = p.cam;
    scale = p.metres / W;
  } else if (view.kind === "close") {
    cam = closeCamera(view.close, W / H);
  } else {
    cam = shotCamera(view.shot ?? SHOTS[view.n - 1], W / H);
    k = BODY.lens;
  }
  paint(cam, plan, T, W, H, k, view, FINISH);
  const png = canvas.toDataURL("image/png");
  const labels = view.labels === false ? [] : labelsFor(cam, T.small, k, W / H, plan);
  // the plan also marks the frames and the walk's start where they stand
  const marks = [];
  if (plan) {
    const at = (x, z) => {
      const v = new THREE.Vector3(x, 0, z).project(cam);
      return { u: (v.x + 1) / 2, v: (1 - v.y) / 2 };
    };
    SHOTS.forEach((sh, i) => marks.push({ kind: "shot", text: String(i + 1), ...at(sh.pos[0], sh.pos[2]) }));
    if (PATH.length) marks.push({ kind: "start", text: "start", ...at(PATH[0][0], PATH[0][1]) });
    // where the walker stands still (PLACE.stops: [{ at, for, name }], at a point of PATH, for so many seconds)
    for (const st of PLACE.stops ?? []) {
      const q = PATH[st.at];
      if (q) marks.push({ kind: "stop", text: `stops ${st.for} s${st.name ? ` · ${st.name}` : ""}`, ...at(q[0], q[1]) });
    }
    LAMPS.forEach((l, i) => {
      // (its height over the ground under it: on a slope the lamps stand at heights over sea level)
      const [x, , z] = l.pos, o = 1.6, hy = Math.max(0.1, l.pos[1] - ground(x, z));
      marks.push({ kind: "lamp", text: `L${i + 1} · ${hy.toFixed(1)} m${typeof l.move === "function" ? " · moves" : l.cd ? ` · ${Math.round(l.cd / (hy * hy))} lx below` : ""}`, ...at(x, z + o), alts: [at(x, z - o), at(x + o * 4, z), at(x - o * 4, z)] });
    });
    for (const g of bearingMarks) marks.push({ kind: "lamp", text: g.name, ...at(g.at[0], g.at[1]) });
  }
  return { png, w: W, h: H, labels, marks, metresPerPx: scale };
}

/** One drawing onto the canvas: the models into T.geo, the coloured lines into T.ov, then the finish. */
function paint(cam, plan, T, W, H, k, view, finish) {
  const live = finish !== FINISH;
  for (const l of lineSets) {
    l.visible = l.userData.kind === "both" || l.userData.kind === (plan ? "plan" : "shot") || (plan && l.userData.kind === (planOnly ? "plan2d" : "planDash"));
    const u = l.material.uniforms;
    u.uFar.value = plan ? 0 : 1;
    u.uTest.value = live ? 1 : 0;
    u.tGeo.value = live ? T.geo.texture : null;
    u.uRes.value.set(T.w, T.h);
  }
  // the models: facing, number, distance
  renderer.setRenderTarget(T.geo);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(place, cam);
  if (!view.alone) renderer.render(groundScene, cam);
  // the lines in colour, hidden behind the models (live: by T.geo's distances,
  // which saves drawing every model a second time)
  renderer.setRenderTarget(T.ov);
  renderer.clear();
  if (!live) {
    place.overrideMaterial = groundScene.overrideMaterial = depthOnly;
    renderer.render(place, cam);
    if (!view.alone) renderer.render(groundScene, cam);
    place.overrideMaterial = groundScene.overrideMaterial = null;
  }
  renderer.render(ovScene, cam);
  // the finish, onto the canvas
  quad.material = finish;
  const U = finish.uniforms;
  U.tGeo.value = T.geo.texture;
  U.tOv.value = T.ov.texture;
  U.uScene.value.set(T.w, T.h);
  U.uOut.value.set(W, H);
  U.uLensK.value = k;
  U.uLensA.value = W / H;
  U.uOrtho.value = plan ? 1 : 0;
  U.uLine.value = view.line ?? (plan ? 0.6 : 0.8);
  U.uWobble.value = view.wobble ?? 1;
  U.uPaperA.value = view.paper === false ? 0 : 1;
  U.uColour.value = view.colour === false ? 0 : 1;
  U.uInk.value = view.ink ? new THREE.Color(view.ink) : COLORS.ink;
  U.uRed.value = view.ink ? U.uInk.value : COLORS.changed;
  U.uSeed.value = plan ? 0.5 : view.n ?? 0;
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(quadScene, quadCam);
}

// ------------------------------------------------------------------ the walk, as an animatic
function walkPlan(fps) {
  const p = PATH, seg = [];
  let total = 0;
  for (let i = 1; i < p.length; i++) {
    const len = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    seg.push([total, len, p[i - 1], p[i]]);
    total += len;
  }
  const at = (s) => {
    if (s <= 0) return p[0];
    for (const [s0, len, a, b] of seg) if (s <= s0 + len) return [a[0] + ((b[0] - a[0]) * (s - s0)) / len, a[1] + ((b[1] - a[1]) * (s - s0)) / len];
    const [, , a, b] = seg[seg.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [b[0] + ((b[0] - a[0]) * (s - total)) / len, b[1] + ((b[1] - a[1]) * (s - total)) / len];
  };
  const step = BODY.walk / fps;
  return { total, frames: Math.max(1, Math.floor(total / step) + 1), at, step };
}
function walkFrame(i, { fps = 10, w = 960, h = 540 } = {}) {
  const wp = walkPlan(fps), s = i * wp.step;
  const [x, z] = wp.at(s), [lx, lz] = wp.at(s + 7);
  // a chest strap bobs once a stride and leans a little
  const bob = 0.025 * Math.sin((s / 0.78) * Math.PI * 2), y = ground(x, z) + EYE + bob;
  const shot = { pos: [x, y, z], look: [lx, ground(lx, lz) + EYE - 0.3, lz], roll: 0.025 * Math.sin((s / 1.56) * Math.PI * 2) };
  return draw({ kind: "shot", shot, n: 7, w, h, ss: 2, labels: false, wobble: 0.6 }).png;
}

// ------------------------------------------------------------------ what the sheet says
function describe() {
  const wp = PATH.length > 1 ? walkPlan(10) : { total: 0 };
  const weather = [];
  weather.push(DAY?.sun ? `Clear day, the sun ${Math.round(DAY.sun.elevation)}° up, ${DAY.sun.lux} lux square to it and ${DAY.lux} lux from the sky` : DAY ? `Overcast day, ${DAY.lux} lux` : "Night");
  if (WEATHER.snow > 0) weather.push(`blowing snow ${WEATHER.snow}`);
  else if (WEATHER.rain > 0) weather.push(`rain ${WEATHER.rain}`);
  if (WEATHER.windSpeed) weather.push(`wind ${WEATHER.windSpeed} m/s`);
  if (WEATHER.lightning) weather.push("lightning");
  if (WEATHER.ash) weather.push("ash");
  if (WORLD.river) weather.push("a glowing channel");
  const r = record();
  return {
    kicker: BRIEF.kicker ?? "",
    title: BRIEF.title ?? "",
    lede: BRIEF.lede ?? "",
    weather: weather.join(" · "),
    walk: { metres: Math.round(wp.total), seconds: Math.round(wp.total / BODY.walk + (PLACE.stops ?? []).reduce((n, st) => n + st.for, 0)) },
    lamps: LAMPS.length,
    parts: r.place.parts,
    pieces: r.place.pieces,
    triangles: r.place.triangles,
    fingerprint: r.place.hash,
    changed,
    detail,
    shots: SHOTS.map((s, i) => ({ n: i + 1, name: s.name, sees: words.sees?.[i] ?? s.sees ?? "" })),
    camera: { fov: BODY.fov, lens: BODY.lens, eye: BODY.eye },
  };
}

// ------------------------------------------------------------------ the sheet
const STYLE = `
:root { --ink: #24262b; --paper: #f5f2ea; --lamp: #e39b00; --walk: #d12f2f; --shot: #2b5fb3; --grid: #8b97a6; --changed: #d4231f; --detail: #3f78b5; }
html, body { margin: 0 !important; height: auto !important; overflow: visible !important; background: #e7e3d9 !important; }
body > :not(#sheet):not(#single):not(#sk-live) { display: none !important; }
#sheet, #single { color: var(--ink); font: 17px/1.45 "Inter Variable", "Helvetica Neue", Arial, sans-serif; }
#sheet * { box-sizing: border-box; }
#sheet { width: 2400px; padding: 44px 48px 36px; background: var(--paper); }
#sheet header { display: flex; justify-content: space-between; align-items: flex-end; gap: 40px; border-bottom: 2px solid var(--ink); padding-bottom: 18px; margin-bottom: 26px; }
#sheet .sk-kicker { margin: 0; text-transform: uppercase; letter-spacing: 0.14em; font-size: 15px; opacity: 0.7; }
#sheet h1 { margin: 2px 0 4px; font: 600 46px/1.1 "Instrument Serif", Georgia, serif; }
#sheet .sk-lede { margin: 0; font-size: 19px; max-width: 1300px; }
#sheet .meta { text-align: right; font-size: 17px; white-space: nowrap; }
#sheet .meta span { opacity: 0.75; }
#sheet .meta .changed { color: var(--changed); opacity: 1; font-weight: 600; }
#sheet .meta .detail { color: var(--detail); opacity: 1; font-weight: 600; }
#sheet .top { display: grid; grid-template-columns: 1500px 1fr; gap: 40px; margin-bottom: 34px; }
#sheet figure { margin: 0; }
#sheet figcaption { margin-top: 8px; font-size: 16px; }
#sheet .bar { display: inline-block; height: 6px; border: 2px solid var(--ink); border-top: 0; vertical-align: middle; }
#sheet aside h2 { margin: 0 0 6px; font-size: 15px; text-transform: uppercase; letter-spacing: 0.12em; }
#sheet .plan2d { grid-template-columns: 1560px 1fr; }
#sheet .plan2d aside { min-width: 0; }
#sheet .things { border-collapse: collapse; width: 100%; font-size: 15px; margin-bottom: 18px; }
#sheet .things th, #sheet .things td { text-align: left; padding: 3px 8px 3px 0; border-bottom: 1px solid #d8d2c4; }
#sheet .things td:nth-child(n+2), #sheet .things th:nth-child(n+2) { white-space: nowrap; }
#sheet .frames { margin: 0; padding-left: 18px; font-size: 15px; }
#sheet .closes { display: grid; gap: 30px 32px; margin-bottom: 30px; }
#sheet .pic.close { border: 1px solid #d8d2c4; }
#sheet .pic .over { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
#sheet .over .dim, #sheet .over .ext, #sheet .over .bar line { stroke: #2b5fb3; stroke-width: 1.2; }
#sheet .over .ext { stroke-width: 0.8; }
#sheet .over text { fill: #2b5fb3; font: 600 15px/1 "Inter Variable", Arial, sans-serif; text-anchor: middle; dominant-baseline: middle; paint-order: stroke; stroke: #f5f2ea; stroke-width: 4px; }
#sheet .over .bar text { text-anchor: start; }
#sheet aside h2:not(:first-child) { margin-top: 22px; }
#sheet aside p, #sheet aside ul { margin: 0; font-size: 17px; }
#sheet aside ul { padding-left: 0; list-style: none; }
#sheet aside li { margin: 3px 0; }
#sheet aside li span { opacity: 0.7; }
#sheet .k { display: inline-block; width: 34px; height: 0; margin-right: 10px; vertical-align: middle; border-top: 3px solid; }
#sheet .k.ink { border-color: var(--ink); }
#sheet .k.changed { border-color: var(--changed); }
#sheet .k.detail { border-color: var(--detail); }
#sheet .k.lamp { border-color: var(--lamp); }
#sheet .k.walk { border-top-style: dashed; border-color: var(--walk); }
#sheet .k.shot { border-color: var(--shot); }
#sheet .k.grid { border-color: var(--grid); border-top-width: 1px; }
#sheet .shots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px 26px; }
#sheet .shots figcaption { min-height: 52px; }
#sheet footer { margin-top: 30px; padding-top: 14px; border-top: 1px solid rgba(36, 38, 43, 0.35); font-size: 16px; opacity: 0.8; }
.pic { position: relative; line-height: 0; border: 1px solid rgba(36, 38, 43, 0.4); background: var(--paper); }
.pic img { width: 100%; height: auto; display: block; }
.pic .label, .pic .mark { position: absolute; transform: translate(-50%, -50%); white-space: nowrap; line-height: 1; pointer-events: none; }
.pic .label { font: 600 24px/1 "Caveat Variable", "Comic Sans MS", cursive; color: var(--ink); text-shadow: 0 0 3px var(--paper), 0 0 3px var(--paper), 0 0 6px var(--paper); }
.pic.shot .label { font-size: 22px; }
.pic .mark.shot { width: 30px; height: 30px; border-radius: 50%; background: var(--shot); color: #fff; font: 700 17px/30px "Inter Variable", Arial, sans-serif; text-align: center; }
.pic .mark.lamp { transform: translate(-50%, -50%); font: 600 15px/1 "Inter Variable", Arial, sans-serif; color: #9a5f00; text-shadow: 0 0 3px var(--paper), 0 0 3px var(--paper), 0 0 3px var(--paper); }
.pic .mark.stop { font: 600 19px/1 "Caveat Variable", cursive; color: var(--walk); text-shadow: 0 0 3px var(--paper), 0 0 3px var(--paper); }
.pic .mark.start { transform: translate(-50%, -150%); font: 600 19px/1 "Caveat Variable", cursive; color: var(--walk); text-shadow: 0 0 3px var(--paper), 0 0 3px var(--paper); }
html.sk-live-on, html.sk-live-on body { overflow: hidden !important; height: 100% !important; background: #f5f2ea !important; }
#sk-live { position: fixed; inset: 0; color: var(--ink); font: 15px/1.4 "Inter Variable", "Helvetica Neue", Arial, sans-serif; user-select: none; -webkit-user-select: none; }
#sk-live canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: crosshair; }
#sk-live .sk-top { position: absolute; left: 14px; top: 14px; max-width: min(560px, 60vw); padding: 8px 12px 9px; border-radius: 6px; background: rgba(245, 242, 234, 0.9); pointer-events: none; }
#sk-live .sk-kicker { margin: 0; text-transform: uppercase; letter-spacing: 0.14em; font-size: 12px; opacity: 0.7; }
#sk-live h1 { margin: 0 0 2px; font: 600 28px/1.1 "Instrument Serif", Georgia, serif; }
#sk-live .sk-round { margin: 0; font-size: 13px; opacity: 0.8; }
#sk-live .sk-map { position: absolute; right: 14px; top: 14px; width: min(300px, 30vw); line-height: 0; border: 1px solid rgba(36, 38, 43, 0.45); background: var(--paper); box-shadow: 0 2px 10px rgba(36, 38, 43, 0.15); pointer-events: none; }
#sk-live .sk-map img { width: 100%; height: auto; display: block; }
#sk-live .sk-me { position: absolute; width: 54px; height: 54px; border-radius: 50%; background: conic-gradient(transparent 0 58deg, rgba(209, 47, 47, 0.38) 58deg 122deg, transparent 122deg); }
#sk-live .sk-me::after { content: ""; position: absolute; left: 50%; top: 50%; width: 9px; height: 9px; margin: -4.5px; border-radius: 50%; background: var(--walk); box-shadow: 0 0 0 2px var(--paper); }
#sk-live .sk-tags { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
#sk-live .sk-tag { position: absolute; left: 0; top: 0; white-space: nowrap; font: 600 22px/1 "Caveat Variable", "Comic Sans MS", cursive; text-shadow: 0 0 3px var(--paper), 0 0 3px var(--paper), 0 0 6px var(--paper); transition: opacity 0.25s; will-change: transform; }
#sk-live .sk-help { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); max-width: calc(100vw - 32px); padding: 9px 16px; border: 1px solid rgba(36, 38, 43, 0.35); border-radius: 6px; background: rgba(245, 242, 234, 0.92); font-size: 14px; text-align: center; pointer-events: none; }
#sk-live .sk-help b { font-weight: 650; }
#sk-live .sk-mode { display: block; margin-bottom: 2px; color: var(--walk); font-weight: 600; }
#sk-live .sk-stat { position: absolute; left: 18px; bottom: 14px; font-size: 12px; opacity: 0.6; pointer-events: none; font-variant-numeric: tabular-nums; }
#sk-live.sk-nomap .sk-map, #sk-live.sk-nolabels .sk-tags, #sk-live.sk-nohelp .sk-help { display: none; }
@media (max-width: 700px) { #sk-live h1 { font-size: 21px; } #sk-live .sk-help { font-size: 12px; } #sk-live .sk-map { width: 34vw; } }
`;
{
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  const sheetEl = document.createElement("div");
  sheetEl.id = "sheet";
  document.body.append(sheetEl);
}
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** A drawing with its labels laid over it, as one figure. */
function figure(view, r, cls) {
  // text that would sit on another is left out: the frames' numbers first, then the walk's start, then the labels
  const placed = [], tags = [];
  const put = (kind, text, u0, v0, force = false, dx = 0, dy = 0) => {
    const u = Math.min(0.94, Math.max(0.06, u0)), v = Math.min(0.96, Math.max(0.04, v0)), x = u * r.w + dx, y = v * r.h + dy, half = 5 + String(text).length * 4.8;
    if (!force && placed.some((p) => Math.abs(p.x - x) < p.half + half && Math.abs(p.y - y) < 26)) return false;
    placed.push({ x, y, half });
    tags.push(`<span class="${kind === "label" ? "label" : `mark ${kind}`}" style="left:calc(${(u * 100).toFixed(2)}% + ${Math.round(dx)}px);top:calc(${(v * 100).toFixed(2)}% + ${Math.round(dy)}px)">${esc(text)}</span>`);
    return true;
  };
  for (const m of r.marks.filter((m) => m.kind === "shot")) put("shot", m.text, m.u, m.v, true);
  // (where the walk stops: beside its point, right of it or left, wherever nothing is written yet)
  for (const m of r.marks.filter((m) => m.kind === "stop")) {
    const off = 24 + 5 + String(m.text).length * 4.8;
    put("stop", m.text, m.u, m.v, false, off) || put("stop", m.text, m.u, m.v, false, -off) || put("stop", m.text, m.u, m.v, true, off, -30);
  }
  // (a lamp's number tries below its ring, then above, right and left)
  for (const m of r.marks.filter((m) => m.kind !== "shot" && m.kind !== "stop")) [m, ...(m.alts ?? [])].some((a) => put(m.kind, m.text, a.u, a.v));
  // (on a plan a name that would sit on another moves a line or two up or down before it is left out)
  for (const l of r.labels) (cls === "plan" ? [0, -27, 27, -54, 54] : [0]).some((dy) => put("label", l.text, l.u, l.v, false, 0, dy));
  return `<div class="pic ${cls}" data-view="${view}"><img src="${r.png}" width="${r.w}" height="${r.h}" alt="">${tags.join("")}</div>`;
}
/**
 * Lay the plan and the six frames out on one sheet. o: { round, sample,
 * approved ({ round, on }), since (the round red is counted from), gone
 * (pieces of that round no longer built), date, shotW, shotH, planW }.
 */
function sheet(o = {}) {
  const { shotW = 1440, shotH = 810, planW = 1500, date = "" } = o;
  const d = describe();
  const b = planBounds(), planH = Math.round(Math.min(1100, Math.max(620, (planW * (b.z1 - b.z0)) / (b.x1 - b.x0))));
  const plan = draw({ kind: "plan", w: planW, h: planH, ss: 2 });
  const shots = d.shots.map((s) => ({ s, r: draw({ kind: "shot", n: s.n, w: shotW, h: shotH }) }));
  const status = o.sample ? "The kit's own sketch" : o.approved ? `Approved in round ${esc(o.approved.round)}${o.approved.on ? `, ${esc(o.approved.on)}` : ""}` : "Waiting for a yes";
  const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const diff =
    o.since && (d.changed || d.detail || o.gone || o.lampsMoved)
      ? `<br>Since round ${esc(o.since)}: ${[d.changed ? `<span class="changed">${pl(d.changed, "piece")} new or changed (red)</span>` : "", d.detail ? `<span class="detail">${pl(d.detail, "piece")} of detail added (blue)</span>` : "", o.gone ? `<span class="changed">${o.gone} gone</span>` : "", o.lampsMoved ? `<span class="changed">${pl(o.lampsMoved, "lamp")} moved or new (red)</span>` : ""].filter(Boolean).join(", ")}`
      : "";
  const tenM = plan.metresPerPx ? 10 / plan.metresPerPx : 0;
  document.getElementById("sheet").innerHTML = `
<header>
  <div><p class="sk-kicker">${esc(d.kicker)}</p><h1>${esc(d.title)}</h1><p class="sk-lede">${esc(d.lede)}</p></div>
  <div class="meta"><b>Line sketch · round ${esc(o.round ?? 1)}</b>${date ? ` · ${esc(date)}` : ""}<br>${status}${diff}<br><span>${esc(d.weather)}</span></div>
</header>
<section class="top">
  <figure class="plan-fig">${figure("plan", plan, "plan")}<figcaption>Plan from above · grid 5 m · <i class="bar" style="width:${((tenM * 100) / planW).toFixed(2)}%"></i> 10 m</figcaption></figure>
  <aside>
    <h2>What this is</h2>
    <p>Every model the scene will draw, drawn in lines from its own geometry before any light, material, weather or sound is made: a plan from above and the six frames every look round renders, each through the chest camera's own lens (${d.camera.fov}° bent wide, ${d.camera.eye} m up). Once it is approved, the scene is held to it: the same parts to the millimetre, the same six frames, walk and lamps.</p>
    <h2>Key</h2>
    <ul class="key">
      <li><i class="k ink"></i>what is built there, every part</li>
      ${o.since ? '<li><i class="k changed"></i>new or changed since the round named above</li>' : ""}
      ${o.since && d.detail ? '<li><i class="k detail"></i>detail added since then: a metre across at most, nothing drawn before moved</li>' : ""}
      <li><i class="k lamp"></i>a lamp: where it hangs, the way it points, and where its light lands (the outlines of 10 and 2 lux on the ground from it alone, before any shadow)</li>
      <li><i class="k walk"></i>the walk, from <em>start</em> to the arrow</li>
      <li><i class="k shot"></i>a frame: where it stands and what it takes in</li>
      <li><i class="k grid"></i>the ground, every 5 m</li>
    </ul>
    <h2>Numbers</h2>
    <ul class="facts"><li>Walk ${d.walk.metres} m, about ${d.walk.seconds} s at walking pace</li><li>${d.lamps} lamps · ${d.parts} parts, ${d.pieces.toLocaleString("en")} pieces · ${d.triangles.toLocaleString("en")} triangles</li><li><span>fingerprint ${esc(d.fingerprint)}</span></li></ul>
  </aside>
</section>
<section class="shots">
  ${shots.map(({ s, r }) => `<figure>${figure(`shot-${s.n}`, r, "shot")}<figcaption><b>${s.n} · ${esc(s.name)}</b> ${esc(s.sees)}</figcaption></figure>`).join("")}
</section>
<footer>The scene as it will be built, in lines. Light, materials, weather and sound come after the yes, on these exact models; any change to a part, a frame, the walk or a lamp is drawn and shown again as a new round.</footer>`;
  return Promise.all([...document.querySelectorAll("#sheet img")].map((i) => i.decode())).then(() => ({ planW, planH, shotW, shotH }));
}

/**
 * The plan in 2D on its own sheet, before any model: every thing in scene.js
 * PLAN as its footprint with its name and height, the lamps and where their
 * light lands, the walk and where the six frames stand, and a list of it all.
 * Models already built are not drawn. o: { round, approved ({ round, on }),
 * date, planW }.
 */
function planSheet(o = {}) {
  const { planW = 1560, date = "" } = o;
  planOnly = true;
  place.visible = false;
  const d = describe();
  const sees = words.sees;
  words = {
    labels: PLAN.map((p) => {
      const [x, z] = middleOf(footprint(p));
      return { name: `${p.name} · ${Math.round((p.h ?? 0) * 10) / 10} m`, at: [x, 0, z] };
    }),
    sees,
  };
  // (a long narrow place, a roof or a lane, gets a tall narrow plan: drawn to
  // the wide frame's height it would be a strip with its names on each other)
  const b = planBounds(), ratio = (b.z1 - b.z0) / (b.x1 - b.x0), narrow = planW * ratio > 1500;
  const planH = narrow ? Math.round(Math.min(2300, planW * ratio)) : Math.round(Math.max(700, planW * ratio));
  const figW = narrow ? Math.max(760, Math.round(planH / ratio)) : planW;
  const plan = draw({ kind: "plan", w: figW, h: planH, ss: 2 });
  const tenM = plan.metresPerPx ? 10 / plan.metresPerPx : 0;
  const status = o.approved ? `Approved in round ${esc(o.approved.round)}${o.approved.on ? `, ${esc(o.approved.on)}` : ""}` : "Waiting for a yes";
  const rows = PLAN.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(sizeOf(p))}</td><td>${Math.round((p.h ?? 0) * 10) / 10} m</td></tr>`).join("");
  const frames = d.shots.map((x) => `<li><b>${x.n} · ${esc(x.name)}</b> ${esc(x.sees)}</li>`).join("");
  document.getElementById("sheet").innerHTML = `
<header>
  <div><p class="sk-kicker">${esc(d.kicker)}</p><h1>${esc(d.title)}</h1><p class="sk-lede">${esc(d.lede)}</p></div>
  <div class="meta"><b>Plan in 2D · round ${esc(o.round ?? 1)}</b>${date ? ` · ${esc(date)}` : ""}<br>${status}<br><span>${esc(d.weather)}</span></div>
</header>
<section class="top plan2d" style="grid-template-columns: ${figW}px 1fr">
  <figure class="plan-fig">${figure("plan", plan, "plan")}<figcaption>Plan from above · grid 5 m · <i class="bar" style="width:${((tenM * 100) / figW).toFixed(2)}%"></i> 10 m</figcaption></figure>
  <aside>
    <h2>What this is</h2>
    <p>The place as a plan, before any model is built: where each thing stands, how much ground it covers and how tall it is, where every lamp hangs and where its light lands, the walk, and where each of the six frames stands and looks. Once it is agreed, the things are built in 3D on these footprints and drawn again in lines, through the camera's own lens, for a second look.</p>
    <h2>Key</h2>
    <ul class="key">
      <li><i class="k ink"></i>a thing in the place: its footprint, its name and its height</li>
      <li><i class="k lamp"></i>a lamp: where it hangs, and the outlines of 10 and 2 lux it puts on the ground</li>
      <li><i class="k walk"></i>the walk, from <em>start</em> to the arrow (${d.walk.metres} m, about ${d.walk.seconds} s)</li>
      <li><i class="k shot"></i>a frame: where it stands and what it takes in</li>
      <li><i class="k grid"></i>the ground, every 5 m</li>
    </ul>
    <h2>The things (${PLAN.length})</h2>
    <table class="things"><tr><th>Thing</th><th>Footprint</th><th>Height</th></tr>${rows}</table>
    <h2>The six frames</h2>
    <ul class="frames">${frames}</ul>
  </aside>
</section>
<footer>A plan only: nothing is modelled yet. After the yes the things are built in 3D on these footprints and heights; a change to a footprint, a height, a lamp, the walk or a frame is drawn and shown again as a new round of the plan.</footer>`;
  return Promise.all([...document.querySelectorAll("#sheet img")].map((i) => i.decode())).then(() => ({ planW: figW, planH }));
}

/**
 * The main things one by one, close (closeTargets, closeCamera), on a sheet
 * of their own beside the plan and the six frames. o: { round, approved,
 * date, w, h (each drawing), cols }.
 */
function closeSheet(o = {}) {
  const { w = 740, h = 555, cols = 3, date = "" } = o;
  const d = describe();
  const list = closeTargets();
  const status = o.sample ? "The kit's own sketch" : o.approved ? `Approved in round ${esc(o.approved.round)}${o.approved.on ? `, ${esc(o.approved.on)}` : ""}` : "Waiting for a yes";
  const figs = list.map((c, i) => {
    const r = draw({ kind: "close", close: c, w, h, ss: 2.5, labels: false, n: i + 1 });
    return `<figure>${figure(`close-${i + 1}`, r, "close")}<figcaption><b>${i + 1} · ${esc(c.name)}</b> ${esc(c.size)}</figcaption></figure>`;
  });
  document.getElementById("sheet").innerHTML = `
<header>
  <div><p class="sk-kicker">${esc(d.kicker)}</p><h1>${esc(d.title)}</h1><p class="sk-lede">Close up: the main things one by one, so their shapes are agreed with the layout.</p></div>
  <div class="meta"><b>Line sketch · round ${esc(o.round ?? 1)} · close-ups</b>${date ? ` · ${esc(date)}` : ""}<br>${status}<br><span>${list.length} things · a plain lens, three-quarters from the side the walk sees</span></div>
</header>
<section class="closes" style="grid-template-columns: repeat(${cols}, ${w}px)">${figs.join("") || "<p>Nothing to draw close: give scene.js a PLAN or CLOSEUPS.</p>"}</section>
<footer>The same models as the plan and the frames, in the same lines: red is new or changed since the round named on the main sheet. What stands in front of a thing is cut away so it is seen whole.</footer>`;
  return Promise.all([...document.querySelectorAll("#sheet img")].map((i) => i.decode())).then(() => ({ count: list.length, w, h }));
}

// ------------------------------------------------------------------ one thing on its own
// A scene's things one at a time (scene.js OBJECTS), each built alone at the
// origin (kit/main.js ?object=N), drawn as a maker draws a part: square on
// from the front, the back, both sides and above, at one scale and measured,
// and from three-quarters above at the front and at the back for how it
// stands; then any close views the scene names for it. Its front faces +z.
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const metres = (v) => (v < 10 ? `${Math.round(v * 1000)} mm` : `${v.toFixed(2)} m`);
/** A camera square on to `b` from `dir` (toward the camera), every view at `mpp` metres a pixel (or fitted when 0). */
function squareOn(b, dir, up, W, H, mpp = 0, pad = 1.16) {
  const c = b.getCenter(V3()), f = dir.clone().negate();
  const right = V3().crossVectors(f, up).normalize(), u = V3().crossVectors(right, f).normalize();
  let hw = 0.01, hh = 0.01;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const v = V3(x - c.x, y - c.y, z - c.z);
    hw = Math.max(hw, Math.abs(v.dot(right)));
    hh = Math.max(hh, Math.abs(v.dot(u)));
  }
  if (mpp) (hw = (mpp * W) / 2), (hh = (mpp * H) / 2);
  else {
    (hw *= pad), (hh *= pad);
    if (hw / hh > W / H) hh = (hw * H) / W;
    else hw = (hh * W) / H;
  }
  const R = b.getSize(V3()).length() + 1;
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0.01, R * 4);
  cam.position.copy(c).addScaledVector(dir, R * 2);
  cam.up.copy(up);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  return { cam, mpp: (2 * hw) / W };
}
/** A camera from three-quarters above along `dir`, the box filling the frame. */
function threeQuarter(b, dir, W, H, fov = 26) {
  const c = b.getCenter(V3()), R = Math.max(0.05, b.getSize(V3()).length() / 2);
  const half = (Math.min(fov, (2 * Math.atan(Math.tan(((fov * Math.PI) / 180) / 2) * (W / H)) * 180) / Math.PI) * Math.PI) / 360;
  const dist = (R / Math.sin(half)) * 1.02;
  const cam = new THREE.PerspectiveCamera(fov, W / H, Math.max(0.01, dist - R * 1.2), dist + R * 2);
  cam.position.copy(c).addScaledVector(dir.clone().normalize(), dist);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  return cam;
}
/** Where a box falls on a drawing, in pixels: [x0, y0, x1, y1]. */
function onPicture(cam, W, H, b) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const q = V3(x, y, z).project(cam), px = ((q.x + 1) / 2) * W, py = ((1 - q.y) / 2) * H;
    (x0 = Math.min(x0, px)), (x1 = Math.max(x1, px)), (y0 = Math.min(y0, py)), (y1 = Math.max(y1, py));
  }
  return [x0, y0, x1, y1];
}
/** A measure laid over a drawing, in SVG: across from x0 to x1 at y, or (up) from y0 to y1 at x. */
function measure(up, a0, a1, at, text) {
  const f = (v) => v.toFixed(1);
  const L = (x1, y1, x2, y2, c) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" class="${c}"/>`;
  if (!up) return `${L(a0, at - 16, a0, at + 6, "ext")}${L(a1, at - 16, a1, at + 6, "ext")}${L(a0, at, a1, at, "dim")}${L(a0 - 5, at + 5, a0 + 5, at - 5, "dim")}${L(a1 - 5, at + 5, a1 + 5, at - 5, "dim")}<text x="${f((a0 + a1) / 2)}" y="${f(at + 15)}">${esc(text)}</text>`;
  const m = (a0 + a1) / 2;
  return `${L(at - 16, a0, at + 6, a0, "ext")}${L(at - 16, a1, at + 6, a1, "ext")}${L(at, a0, at, a1, "dim")}${L(at - 5, a0 + 5, at + 5, a0 - 5, "dim")}${L(at - 5, a1 + 5, at + 5, a1 - 5, "dim")}<text x="${f(at + 15)}" y="${f(m)}" transform="rotate(-90 ${f(at + 15)} ${f(m)})">${esc(text)}</text>`;
}
/** A bar of a round length, bottom left, for the scale of a square-on view. */
function scaleBar(mpp, W, H) {
  const want = mpp * W * 0.18, nice = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20].findLast((v) => v <= want) ?? 0.01, px = nice / mpp;
  return `<g class="bar"><line x1="24" y1="${H - 26}" x2="${(24 + px).toFixed(1)}" y2="${H - 26}"/><line x1="24" y1="${H - 32}" x2="24" y2="${H - 20}"/><line x1="${(24 + px).toFixed(1)}" y1="${H - 32}" x2="${(24 + px).toFixed(1)}" y2="${H - 20}"/><text x="${(30 + px).toFixed(1)}" y="${H - 21}">${metres(nice)}</text></g>`;
}
function objectSheet(o = {}) {
  const { w = 748, h = 560, date = "" } = o;
  if (!dressed) dress();
  const it = (L.objects ?? [])[L.object] ?? { name: "", note: "" };
  place.updateMatrixWorld(true);
  const b = new THREE.Box3();
  for (const p of parts()) if (p.visible) b.expandByObject(p);
  if (b.isEmpty()) throw new Error(`${it.name || "this thing"} built nothing to draw`);
  const size = b.getSize(V3()), { min: n, max: x } = b;
  const ss = o.ss ?? 3, T = targetsFor(Math.round(w * ss), Math.round(h * ss));
  renderer.setSize(w, h, false);
  const look = { alone: true, colour: false, wobble: 0, line: 0.7, labels: false };
  // one scale for every square-on view, the largest that fits them all
  const sides = [
    { key: "front", title: "Front", dir: V3(0, 0, 1), up: V3(0, 1, 0), dims: [["x", "w"], ["y", "h"]] },
    { key: "right", title: "Right side", dir: V3(1, 0, 0), up: V3(0, 1, 0), dims: [["z", "d"], ["y", "h"]] },
    { key: "back", title: "Back", dir: V3(0, 0, -1), up: V3(0, 1, 0), dims: [["x", "w"], ["y", "h"]] },
    { key: "left", title: "Left side", dir: V3(-1, 0, 0), up: V3(0, 1, 0), dims: [["z", "d"], ["y", "h"]] },
    { key: "top", title: "From above (front at the bottom)", dir: V3(0, 1, 0), up: V3(0, 0, -1), dims: [["x", "w"], ["z", "d"]] },
  ];
  const mpp = Math.max(...sides.map((s) => squareOn(b, s.dir, s.up, w, h, 0, 1.24).mpp));
  const figs = [];
  const pic = (key, cam, ortho, extra = "") => {
    paint(cam, ortho, T, w, h, 0, look, FINISH);
    const png = canvas.toDataURL("image/png");
    return { key, png, svg: extra ? `<svg class="over" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${extra}</svg>` : "" };
  };
  for (const s of sides) {
    const { cam } = squareOn(b, s.dir, s.up, w, h, mpp);
    // across, under the thing; up, to its right
    const [x0, y0, x1, y1] = onPicture(cam, w, h, b), [[across], [upward]] = s.dims;
    let svg = measure(false, x0, x1, Math.min(h - 40, y1 + 22), metres(size[across]));
    svg += measure(true, y0, y1, Math.min(w - 40, x1 + 22), metres(size[upward]));
    svg += scaleBar(mpp, w, h);
    figs.push({ ...pic(s.key, cam, true, svg), title: s.title });
  }
  figs.push({ ...pic("three-quarter", threeQuarter(b, V3(1.1, 0.75, 1.5), w, h), false), title: "Three-quarters, front right, from above" });
  figs.push({ ...pic("three-quarter-back", threeQuarter(b, V3(-1.2, 0.6, -1.4), w, h), false), title: "Three-quarters, back left, from above" });
  for (const [i, c] of (it.close ?? []).entries()) {
    const cb = new THREE.Box3(V3(c.box[0], c.box[1], c.box[2]), V3(c.box[3], c.box[4], c.box[5]));
    figs.push({ ...pic(`close-${i + 1}`, threeQuarter(cb, c.from ? V3(...c.from) : V3(1, 0.5, 1.4), w, h, 22), false), title: `Close: ${c.name}` });
  }
  const d = record();
  document.getElementById("sheet").innerHTML = `
<header>
  <div><p class="sk-kicker">${esc(BRIEF.title ?? "")} · one thing on its own</p><h1>${esc(it.name)}</h1><p class="sk-lede">${esc(it.note ?? "")}</p></div>
  <div class="meta"><b>${metres(size.x)} wide · ${metres(size.z)} deep · ${metres(size.y)} tall</b>${date ? ` · ${esc(date)}` : ""}<br><span>${d.place.pieces.toLocaleString("en")} pieces · ${d.place.triangles.toLocaleString("en")} triangles</span><br><span>Square-on views at one scale; the front faces you in the first</span></div>
</header>
<section class="closes objects" style="grid-template-columns: repeat(3, ${w}px)">${figs.map((f) => `<figure><div class="pic close" data-view="${f.key}"><img src="${f.png}" width="${w}" height="${h}" alt="">${f.svg ?? ""}</div><figcaption><b>${esc(f.title)}</b></figcaption></figure>`).join("")}</section>
<footer>Drawn from the scene's own model of it, built alone: the same geometry that stands in the place, to the millimetre. Measures are its box; a bar gives the scale of the square-on views.</footer>`;
  return Promise.all([...document.querySelectorAll("#sheet img")].map((i) => i.decode())).then(() => ({ name: it.name, size: size.toArray().map((v) => +v.toFixed(3)), pieces: d.place.pieces, triangles: d.place.triangles, views: figs.length, thumb: figs.find((f) => f.key === "three-quarter").png }));
}

// ------------------------------------------------------------------ walking it, live
let walking = null;
/**
 * Draw the place many times a second, full window, and let it be walked
 * before anything is lit: the scene's own walker (player.js: its collisions,
 * its bounds, its step and its wind), the same lens, the same lines. A plan
 * in the corner shows where the walker stands; keys 1 to 6 stand in the six
 * frames, T walks the path as a tour. o: { round, status, budget (scene
 * pixels a frame, 4.2 million unless given), line }.
 */
function live(o = {}) {
  if (walking) return walking.stats;
  if (!L.createPlayer) throw new Error("this scene's main.js does not hand its walker to the drawing: give window.__SKILLBAY__.lines its createPlayer (kit/main.js)");
  if (!dressed) dress();
  const d = describe();
  // the plan in the corner, drawn once
  const b = planBounds(), mapW = 640, mapH = Math.round(Math.min(640, Math.max(300, (mapW * (b.z1 - b.z0)) / (b.x1 - b.x0))));
  const map = draw({ kind: "plan", w: mapW, h: mapH, ss: 2, labels: false });
  const mapCam = planCamera(b, mapW / mapH).cam;
  FINISH_LIVE ??= finishMaterial(true);

  document.documentElement.classList.add("sk-live-on");
  const root = document.createElement("div");
  root.id = "sk-live";
  root.innerHTML = `
<div class="sk-top"><p class="sk-kicker">${esc(d.kicker)}</p><h1>${esc(d.title)}</h1><p class="sk-round">Line sketch${o.round ? ` · round ${esc(o.round)}` : ""}${o.status ? ` · ${esc(o.status)}` : ""} · ${d.parts} parts · ${d.triangles.toLocaleString("en")} triangles</p></div>
<div class="sk-tags"></div>
<div class="sk-map"><img alt="" src="${map.png}" width="${mapW}" height="${mapH}"><i class="sk-me"></i></div>
<div class="sk-help"><span class="sk-mode"></span><span class="sk-keys"></span></div>
<div class="sk-stat"></div>`;
  canvas.style.cssText = "";
  root.prepend(canvas);
  document.body.append(root);
  const modeEl = root.querySelector(".sk-mode"), keysEl = root.querySelector(".sk-keys"), statEl = root.querySelector(".sk-stat"), meEl = root.querySelector(".sk-me"), tagsEl = root.querySelector(".sk-tags");

  // the camera rides the scene's own walker
  const cam = new THREE.PerspectiveCamera(BODY.fov, 16 / 9, 0.06, 1500);
  const player = L.createPlayer({ camera: cam, canvas, colliders: L.place.solids ?? [], path: PATH, shots: SHOTS, gusts: WEATHER.gusts ?? 0, push: L.place.push ?? null, heightAt, onEngage: () => walkFromHere(false) });
  const budget = o.budget ?? 4.2e6;
  let W = 2, H = 2, T = null;
  const size = () => {
    const cw = Math.max(1, innerWidth), ch = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, Math.sqrt(budget / (cw * ch)));
    W = Math.max(2, Math.round(cw * dpr));
    H = Math.max(2, Math.round(ch * dpr));
    renderer.setSize(W, H, false);
    T = targetsFor(W, H);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
  };
  size();
  addEventListener("resize", size);

  // tour (the walk, as the animatic walks it), frame (one of the six) or walk (the visitor's own)
  let mode = "tour", frameN = 0, tourS = 0, t = 0;
  const wp = PATH.length > 1 ? walkPlan(60) : null;
  const tourShot = (s) => {
    const [x, z] = wp.at(s), [lx, lz] = wp.at(s + 7), bob = 0.025 * Math.sin((s / 0.78) * Math.PI * 2);
    return { pos: [x, ground(x, z) + EYE + bob, z], look: [lx, ground(lx, lz) + EYE - 0.3, lz], roll: 0.025 * Math.sin((s / 1.56) * Math.PI * 2) };
  };
  const ahead = new THREE.Vector3();
  function walkFromHere(lock) {
    if (mode !== "walk") {
      cam.getWorldDirection(ahead);
      player.place(cam.position.x, cam.position.z);
      player.face(Math.atan2(-ahead.x, -ahead.z));
      player.engage();
      mode = "walk";
    }
    if (lock && matchMedia("(pointer: fine)").matches && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
  }
  const frame = (n) => {
    const sh = SHOTS[n - 1];
    player.setShot(sh);
    player.place(sh.pos[0], sh.pos[2]);
    player.face(Math.atan2(-(sh.look[0] - sh.pos[0]), -(sh.look[2] - sh.pos[2])));
    mode = "frame";
    frameN = n;
    document.exitPointerLock?.();
  };
  const tourFromHere = () => {
    if (!wp) return;
    let best = 0, bd = Infinity;
    for (let s = 0; s < wp.total; s += 0.5) {
      const [x, z] = wp.at(s), dd = (x - cam.position.x) ** 2 + (z - cam.position.z) ** 2;
      if (dd < bd) (bd = dd), (best = s);
    }
    tourS = best;
    mode = "tour";
    document.exitPointerLock?.();
  };
  if (!wp) frame(1);
  canvas.addEventListener("click", () => walkFromHere(true));
  canvas.addEventListener("touchstart", () => walkFromHere(false), { passive: true });
  addEventListener("keydown", (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const c = e.code;
    if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(c)) walkFromHere(false), e.preventDefault();
    else if (/^Digit[1-9]$/.test(c) && SHOTS[Number(c.slice(5)) - 1]) frame(Number(c.slice(5)));
    else if (c === "KeyT") tourFromHere();
    else if (c === "KeyM") root.classList.toggle("sk-nomap");
    else if (c === "KeyL") root.classList.toggle("sk-nolabels");
    else if (c === "KeyH") root.classList.toggle("sk-nohelp");
  });
  const padMoves = () => {
    for (const p of navigator.getGamepads?.() ?? []) if (p && (p.axes.some((v) => Math.abs(v) > 0.3) || p.buttons[0]?.pressed)) return true;
    return false;
  };

  // the labels, at their points, hidden behind what stands in front of them
  // (read back from the drawing's own distances a few times a second, without waiting on it)
  const v = new THREE.Vector3();
  const tags = words.labels.map((l) => {
    const e = document.createElement("span");
    e.className = "sk-tag";
    e.textContent = l.name;
    e.style.opacity = "0";
    tagsEl.append(e);
    return { e, p: new THREE.Vector3(...l.at), seen: false, shown: false };
  });
  // (each label shows once a read has found nothing in front of it)
  let reading = false, sinceRead = 8;
  const px = new Float32Array(4);
  const placeTags = () => {
    const read = !reading && ++sinceRead >= 8 && renderer.readRenderTargetPixelsAsync;
    const asks = [];
    for (const tg of tags) {
      const dist = -v.copy(tg.p).applyMatrix4(cam.matrixWorldInverse).z;
      let show = dist > 0.5 && dist < 180;
      if (show) {
        v.copy(tg.p).project(cam);
        const su = (v.x + 1) / 2, sv = (v.y + 1) / 2;
        if (read && su > 0 && su < 1 && sv > 0 && sv < 1) asks.push({ tg, x: Math.floor(su * T.w), y: Math.floor(sv * T.h), dist });
        const [u, w] = undistort([su, sv], BODY.lens, W / H);
        show = tg.seen && u > 0.02 && u < 0.98 && w > 0.03 && w < 0.97;
        if (show) tg.e.style.transform = `translate(${(u * innerWidth).toFixed(1)}px, ${((1 - w) * innerHeight).toFixed(1)}px) translate(-50%, -50%)`;
      }
      if (show !== tg.shown) (tg.e.style.opacity = show ? "1" : "0"), (tg.shown = show);
    }
    if (read && asks.length) {
      reading = true;
      sinceRead = 0;
      const geo = T.geo;
      (async () => {
        for (const a of asks) {
          await renderer.readRenderTargetPixelsAsync(geo, a.x, a.y, 1, 1, px);
          a.tg.seen = !(px[3] > 0 && px[3] < a.dist - Math.max(1.5, 0.12 * a.dist));
        }
      })()
        .catch(() => {})
        .finally(() => (reading = false));
    }
  };
  // where the walker stands on the plan, and which way the chest points
  const placeMe = () => {
    const a = v.set(cam.position.x, 0, cam.position.z).project(mapCam), ax = a.x, ay = a.y;
    cam.getWorldDirection(ahead);
    const f = v.set(cam.position.x + ahead.x * 5, 0, cam.position.z + ahead.z * 5).project(mapCam);
    const ang = Math.atan2(-(f.y - ay) * mapH, (f.x - ax) * mapW);
    meEl.style.cssText = `left:${((ax + 1) * 50).toFixed(2)}%;top:${((1 - ay) * 50).toFixed(2)}%;transform:translate(-50%,-50%) rotate(${ang.toFixed(3)}rad)`;
  };

  const stats = { mode, fps: 0, ms: 0, w: W, h: H, frames: 0, at: [0, 0] };
  let last = performance.now(), acc = 0, count = 0, cpu = 0, shown = "";
  const loop = (now) => {
    requestAnimationFrame(loop);
    const real = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, real);
    last = now;
    t += dt;
    if (mode !== "walk" && padMoves()) walkFromHere(false);
    if (mode === "tour") {
      tourS = (tourS + dt * BODY.walk) % wp.total;
      player.setShot(tourShot(tourS));
    }
    player.update(dt, t, 1);
    const c0 = performance.now();
    paint(cam, false, T, W, H, BODY.lens, { wobble: 0, line: o.line ?? 0.8 }, FINISH_LIVE);
    cpu += performance.now() - c0;
    placeTags();
    placeMe();
    acc += real;
    count++;
    stats.frames++;
    if (acc >= 0.5) {
      stats.fps = Math.round(count / acc);
      stats.ms = Number(((acc / count) * 1000).toFixed(1));
      stats.cpu = Number((cpu / count).toFixed(2));
      acc = cpu = count = 0;
      statEl.textContent = `${stats.fps} fps · ${W} × ${H}`;
    }
    Object.assign(stats, { mode, frame: frameN, w: W, h: H, at: [Number(cam.position.x.toFixed(2)), Number(cam.position.z.toFixed(2))] });
    const say = mode === "walk" ? "Walking" : mode === "frame" ? `Frame ${frameN} · ${SHOTS[frameN - 1].name}` : `Tour · the walk, ${Math.round(tourS)} of ${Math.round(wp.total)} m`;
    if (say !== shown) {
      modeEl.textContent = shown = say;
      const touch = matchMedia("(pointer: coarse)").matches, n = Math.min(9, SHOTS.length);
      keysEl.innerHTML = touch
        ? mode === "walk" ? "Left thumb walks · right thumb looks" : "<b>Tap to walk in</b> · then the left thumb walks, the right thumb looks"
        : mode === "walk"
          ? `W A S D or arrows walk · the mouse looks · Shift runs · Esc lets the mouse go · T tour · 1 to ${n} frames · H hides this`
          : `<b>Click to walk in</b> · W A S D or arrows walk · the mouse looks · Shift runs · T tour · 1 to ${n} the frames · M plan · L labels · H hides this`;
    }
  };
  requestAnimationFrame(loop);
  // the time a frame takes on this machine: n frames along the walk, each waited
  // for (a pixel read back), so a background tab's throttled clock does not count
  const bench = (n = 90) => {
    const gl = renderer.getContext(), one = new Uint8Array(4), times = [];
    for (let i = 0; i <= n; i++) {
      if (wp) player.setShot(tourShot((i / n) * wp.total));
      player.update(1 / 60, t, 1);
      const a = performance.now();
      paint(cam, false, T, W, H, BODY.lens, { wobble: 0, line: o.line ?? 0.8 }, FINISH_LIVE);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      if (i) times.push(performance.now() - a);
    }
    if (mode === "walk") player.engage();
    else if (mode === "frame") player.setShot(SHOTS[frameN - 1]);
    times.sort((x, y) => x - y);
    const at = (q) => Number(times[Math.min(times.length - 1, Math.floor(q * times.length))].toFixed(1));
    return { w: W, h: H, frames: n, median: at(0.5), p90: at(0.9), max: at(1), gpu: gl.getParameter(gl.RENDERER) };
  };
  walking = { stats, player, cam, bench };
  return stats;
}

// ------------------------------------------------------------------ the layout, checked as it is drawn
// What check-scene.mjs would refuse later, found while the place is still
// lines and cheap to move: the walk's distance from every solid (0.8 m), each
// frame's camera standing where a body may stand, and anything at body height
// a walker could pass through (player.js walkThroughs). Run before the
// drawing dresses the place in its own materials, which the test skips.
function layout() {
  const solids = L.place.solids ?? [];
  const cam = new THREE.PerspectiveCamera(BODY.fov, 16 / 9, 0.06, 1500);
  const player = L.createPlayer({ camera: cam, canvas: document.createElement("canvas"), colliders: solids, path: PATH, shots: SHOTS, gusts: 0, push: null, heightAt });
  const r = (x) => Math.round(x * 100) / 100;
  const out = { solids: solids.length, pathClearance: PATH.length > 1 ? r(player.pathClearance()) : null, shots: [], walkThroughs: null, problems: [] };
  SHOTS.forEach((s, i) => {
    const ok = player.clear(s.pos[0], s.pos[2]);
    out.shots.push({ shot: i + 1, at: [s.pos[0], s.pos[2]], stands: ok, gap: r(player.clearance(s.pos[0], s.pos[2])) });
    if (!ok) out.problems.push(`frame ${i + 1} (${s.name ?? "unnamed"}) stands where a body cannot, at ${s.pos[0]}, ${s.pos[2]}`);
  });
  if (out.pathClearance !== null && out.pathClearance < 0.8) out.problems.push(`the walk passes ${out.pathClearance} m from a solid; keep 0.8`);
  if (L.walkThroughs) {
    const t0 = performance.now();
    const w = L.walkThroughs({ scene: place, clear: (x, z) => player.clear(x, z), groundAt: heightAt ? player.groundAt : null });
    out.walkThroughs = { points: w.points, tested: w.tested, where: w.where, ms: Math.round(performance.now() - t0) };
    for (const [x, z, n, p] of w.where) out.problems.push(`a walker can pass through ${p.mesh} ${p.size.join(" x ")} m (${p.low} to ${p.top} m up) near ${x}, ${z}: ${n} points${p.top < 0.6 ? "; a step: keep its top under 0.3 m, or stand on it with heightAt" : ""}`);
  }
  return out;
}

window.__SKETCH__ = {
  record,
  layout,
  planRecord,
  /** The plan in 2D on its own sheet (planSheet): words: { sees }, the six sentences from the sketch file. */
  planSheet(o = {}) {
    words = { labels: [], sees: o.sees ?? [] };
    return planSheet(o);
  },
  /** The words on the drawing (labels: [{ name, at: [x, y, z] }], sees: six sentences), and the pieces that
   *  are not in `known` (a drawn round's list): red, or blue for detail when `detailOk` (known is the approved round). */
  setup({ labels = [], sees = [], known = null, detailOk = false, lamps = null } = {}) {
    words = { labels, sees };
    dress(known, detailOk);
    // lamps placed elsewhere than in that round, or new: red
    let moved = 0;
    const nowLamps = lampRecord();
    LAMPS.forEach((l, i) => {
      const was = lamps?.[i], now = nowLamps[i];
      const red = !!lamps && (!was || JSON.stringify(was) !== JSON.stringify(now));
      moved += red ? 1 : 0;
      for (const o of lampLines[i]) o.material.uniforms.uColor.value = red ? COLORS.changed : COLORS.lamp;
    });
    return { changed, detail, lamps: moved };
  },
  since,
  draw,
  walkFrame,
  walkFrames: (fps = 10) => walkPlan(fps).frames,
  describe,
  sheet,
  /** The main things one by one, close, on a sheet of their own (closeSheet). */
  closeSheet,
  /** The scene's things one at a time (scene.js OBJECTS), each alone: { name, note } in order. */
  objects: () => (L.objects ?? []).map(({ name, note }) => ({ name, note })),
  /** The thing built alone on this page (?object=N), from every side, measured (objectSheet). */
  objectSheet,
  live,
  /** How the live drawing is doing: { mode, frame, fps, ms, cpu, w, h, frames, at }. */
  liveStats: () => (walking ? { ...walking.stats } : null),
  /** Milliseconds a live frame takes here, each one waited for: { w, h, frames, median, p90, max }. */
  liveBench: (n) => walking?.bench(n) ?? null,
};
