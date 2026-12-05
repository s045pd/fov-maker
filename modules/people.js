// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// People for a place: passers-by on walks of their own, and people standing
// about (waiting, talking to each other, on a phone whose screen lights their
// face). Each body is an instanced mesh posed in its vertex shader from two
// dozen joint angles a frame: fifteen bones, each leg set by solving its knee
// for where the foot must be. A foot that bears weight stays where it was put
// down (it rolls over its heel, then over its ball, and does not slide), the
// arms swing against the legs, the hips sway over the standing foot and the
// body rises and falls twice a stride. They step aside for the walker, glance
// at the walker who comes near, and the walker cannot walk through them
// (push). Real sizes: a body 1.58 to 1.92 m tall, a stride (two steps) of
// 0.78 of its height at 1.35 m/s.
//
// A pose is a function of the clock and of where the walker stands now, so a
// captured frame comes out the same every time. Up to sixteen people.
//
// A module of fov-maker-v2, copied into a scene that asks for it
// (new-scene.mjs --with people). How to place them: references/modules.md.
import * as THREE from "three";
import { NIR_GLSL, withHeadset } from "./materials.js";
import { withHeightShadow } from "./shadows.js";
import { NOISE } from "./glsl.js";
import { gapTo, toSolid } from "./engine.js";

const { sin, cos, abs, max, min, atan2, acos, floor, imul, hypot, PI } = Math, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => a - TAU * floor((a + PI) / TAU);
const MAXP = 8, STRIDE = 13;

function rnd(o) {
  let t = (o.seed = (o.seed + 0x6d2b79f5) | 0);
  t = imul(t ^ (t >>> 15), 1 | t);
  t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (o, list) => list[floor(rnd(o) * list.length) % list.length];
const lin = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
// a slow wander, about -1..1
const drift = (t, k) => 0.6 * sin(t * 0.37 + k * 1.7) * sin(t * 0.13 + k * 2.9) + 0.4 * sin(t * 0.71 + k * 4.1);

// ---------------------------------------------------------------- the skeleton
// Fifteen bones of a 1.75 m body in its rest pose, standing on y = 0, facing
// +z, x to its left: the point each turns about and its parent. A body of
// another height is this one scaled.
const B = { PELVIS: 0, CHEST: 1, HEAD: 2, ARM_L: 3, FORE_L: 4, ARM_R: 5, FORE_R: 6, THIGH_L: 7, SHIN_L: 8, FOOT_L: 9, THIGH_R: 10, SHIN_R: 11, FOOT_R: 12, TOE_L: 13, TOE_R: 14 };
const HIP = 0.92, KNEE = 0.5, ANKLE = 0.085, THIGH = HIP - KNEE, SHIN = KNEE - ANKLE, HIP_X = 0.092;
const LEG = THIGH + SHIN;
// the ankle from the heel's and from the ball's point on the ground, (z, y);
// the toes bend at the ball
const HEEL = [0.075, ANKLE], BALL = [-0.15, ANKLE], TOES = 0.15;
const PIV = [
  [0, 0.98, 0], [0, 1.06, 0], [0, 1.46, -0.01],
  [0.188, 1.41, -0.015], [0.2, 1.115, -0.02], [-0.188, 1.41, -0.015], [-0.2, 1.115, -0.02],
  [HIP_X, HIP, 0], [HIP_X, KNEE, 0], [HIP_X, ANKLE, 0], [-HIP_X, HIP, 0], [-HIP_X, KNEE, 0], [-HIP_X, ANKLE, 0],
  [HIP_X, 0.02, TOES], [-HIP_X, 0.02, TOES],
];
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 8, 0, 10, 11, 9, 12];
// which of the pose's 28 numbers turn each bone, as [pitch, yaw, roll] (-1: none)
const AX = [[0, 1, 2], [3, 4, 5], [6, 7, -1], [8, -1, 9], [10, 22, -1], [11, -1, 12], [13, 23, -1], [14, -1, 15], [16, -1, -1], [17, -1, -1], [18, -1, 19], [20, -1, -1], [21, -1, -1], [24, -1, -1], [25, -1, -1]];
const P = { PELVIS: 0, CHEST: 3, HEAD: 6, ARM_L: 8, FORE_L: 10, ARM_R: 11, FORE_R: 13, HIP_L: 14, KNEE_L: 16, ANKLE_L: 17, HIP_R: 18, KNEE_R: 20, ANKLE_R: 21, FORE_L_YAW: 22, FORE_R_YAW: 23, TOE_L: 24, TOE_R: 25 };
// what a surface is: skin, the top, the trousers, the shoes, a phone, its screen
const R = { SKIN: 0, TOP: 1, LEGS: 2, SHOES: 3, PHONE: 5, SCREEN: 6 };

// ---------------------------------------------------------------- the body's mesh
class Geo {
  constructor() {
    this.p = [];
    this.c = [];
    this.s = [];
    this.i = [];
  }
  vert(q, ao, sk) {
    this.p.push(q[0], q[1], q[2]);
    this.c.push(ao, ao, ao);
    this.s.push(sk[0], sk[1], sk[2], sk[3]);
    return this.p.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("aSkin", new THREE.Float32BufferAttribute(this.s, 4));
    g.setIndex(this.i);
    g.computeVertexNormals();
    g.instanceCount = 0;
    this.tris = this.i.length / 3;
    return g;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const val = (f, p) => (typeof f === "function" ? f(p) : f);
/** Rings joined into a tube. A ring: { c its centre, X and U its axes (the
 *  tube runs along X x U, so its faces point out), a its half size along X,
 *  b along +U and b2 along -U (default b), n how square (2: an ellipse),
 *  sk [bone, bone, blend, region] or a function of the point, ao likewise }. */
function tube(G, rings, segs, caps = [true, true]) {
  const ids = rings.map((r) => {
    const row = [];
    for (let k = 0; k < segs; k++) {
      const th = (k / segs) * TAU, c = cos(th), s = sin(th), n = r.n ?? 2;
      const u = r.a * Math.sign(c) * abs(c) ** (2 / n), v = (s > 0 ? r.b : r.b2 ?? r.b) * Math.sign(s) * abs(s) ** (2 / n);
      const q = [r.c[0] + r.X[0] * u + r.U[0] * v, r.c[1] + r.X[1] * u + r.U[1] * v, r.c[2] + r.X[2] * u + r.U[2] * v];
      row.push(G.vert(q, val(r.ao ?? 1, q), val(r.sk, q)));
    }
    return row;
  });
  for (let i = 0; i + 1 < ids.length; i++)
    for (let k = 0; k < segs; k++) {
      const a = ids[i][k], b = ids[i][(k + 1) % segs], c = ids[i + 1][k], d = ids[i + 1][(k + 1) % segs];
      G.i.push(a, c, b, b, c, d);
    }
  for (const end of [0, 1]) {
    if (!caps[end]) continue;
    const r = rings[end ? rings.length - 1 : 0], o = rings[end ? rings.length - 2 : 1];
    const t = norm(sub(r.c, o.c)), d = min(r.a, r.b) * 0.35;
    const q = [r.c[0] + t[0] * d, r.c[1] + t[1] * d, r.c[2] + t[2] * d];
    const m = G.vert(q, val(r.ao ?? 1, q), val(r.sk, q));
    const row = ids[end ? ids.length - 1 : 0];
    for (let k = 0; k < segs; k++) G.i.push(m, ...(end ? [row[(k + 1) % segs], row[k]] : [row[k], row[(k + 1) % segs]]));
  }
}
/** A limb from p0 to p1: its half sizes along the way as [t, a, b, b2] keys,
 *  a across toward `side` and b (front) / b2 (back) at right angles to it. */
function limb(G, p0, p1, keys, segs, sk, ao = 1, side = [1, 0, 0], caps = [true, true]) {
  const T = norm(sub(p1, p0)), U = norm(cross(T, side)), X = cross(T, U);
  const rings = keys.map(([t, a, b, b2]) => ({ c: [mix(p0[0], p1[0], t), mix(p0[1], p1[1], t), mix(p0[2], p1[2], t)], X, U, a, b, b2, sk, ao }));
  tube(G, rings, segs, caps);
}
// a point near a joint moves with the bone below it and the bone above it,
// eased over `w` metres of height either side of `at`
const joint = (below, above, region, at, w) => (q) => [below, above, ss(at - w, at + w, q[1]), region];
// where the hair starts on the head: a height over the chin's level for a
// point of the head's rest pose (the same rule in the shader below)
const HAIR_BASE = 1.515;
const hairline = (q) => mix(0.19 + 0.008 * min(1, abs(q[0]) / 0.07), 0.05, ss(0.03, -0.06, q[2]));
const hairDepth = (q) => ss(-0.004, 0.035, q[1] - HAIR_BASE - hairline(q));

function buildBody() {
  const G = new Geo();
  // the legs: trousers from the hip to the ankle, a shoe
  for (const [side, th, sh, ft, toe] of [[1, B.THIGH_L, B.SHIN_L, B.FOOT_L, B.TOE_L], [-1, B.THIGH_R, B.SHIN_R, B.FOOT_R, B.TOE_R]]) {
    const x = side * HIP_X;
    // (the inside of the thigh in shade where the legs meet)
    const inner = (q) => 1 - 0.25 * ss(0.01, -0.04, side * (q[0] - x)) * ss(0.66, 0.86, q[1]);
    const thighSkin = (q) => (q[1] > KNEE + 0.06 ? [th, B.PELVIS, 0.65 * ss(HIP - 0.03, HIP + 0.06, q[1]), R.LEGS] : joint(sh, th, R.LEGS, KNEE + 0.01, 0.045)(q));
    // (the thigh and the shin overlap 6 cm at the knee, each closed, so a bent
    // knee opens no gap)
    limb(G, [x, 0.985, 0.005], [x, KNEE - 0.03, 0.01], [[0, 0.076, 0.09, 0.1], [0.21, 0.078, 0.085, 0.092], [0.66, 0.064, 0.066], [0.94, 0.054, 0.056], [1, 0.05, 0.052]], 12, thighSkin, inner, [1, 0, 0], [false, true]);
    limb(G, [x, KNEE + 0.03, 0.012], [x * 1.02, ANKLE + 0.03, -0.006], [[0, 0.052, 0.054], [0.14, 0.05, 0.056], [0.43, 0.047, 0.052], [0.85, 0.043, 0.045], [1, 0.05, 0.05]], 12, joint(sh, th, R.LEGS, KNEE + 0.01, 0.045), 1, [1, 0, 0], [true, true]);
    // the shoe, heel to toe, its sole on the ground: [z, half width, top]
    const shoe = [[-0.085, 0.028, 0.06], [-0.07, 0.04, 0.095], [-0.02, 0.046, 0.105], [0.04, 0.047, 0.085], [0.1, 0.05, 0.062], [0.16, 0.046, 0.046], [0.2, 0.034, 0.036], [0.215, 0.018, 0.026]];
    tube(G, shoe.map(([z, a, top]) => ({ c: [x * 1.04, top / 2, z], X: [-1, 0, 0], U: [0, 1, 0], a, b: top / 2, n: 3.4, sk: [ft, toe, ss(TOES - 0.035, TOES + 0.025, z), R.SHOES], ao: 1 })), 12);
  }
  // the pelvis in its trousers
  tube(G, [[0.86, 0.12, 0.1], [0.92, 0.155, 0.112], [0.98, 0.162, 0.112], [1.02, 0.158, 0.108]].map(([y, a, b]) => ({ c: [0, y, 0.005], X: [1, 0, 0], U: [0, 0, 1], a, b, n: 2.4, sk: [B.PELVIS, B.PELVIS, 0, R.LEGS], ao: y < 0.9 ? 0.8 : 1 })), 14, [true, false]);
  // the top: a jacket from below the belt to the neck, bending at the waist
  const torso = [[0.95, 0.17, 0.12], [1.02, 0.17, 0.118], [1.1, 0.166, 0.112], [1.2, 0.17, 0.115], [1.3, 0.182, 0.122], [1.37, 0.19, 0.118], [1.42, 0.176, 0.104], [1.455, 0.14, 0.085], [1.485, 0.09, 0.066], [1.505, 0.062, 0.058]];
  const armpit = (q) => 1 - 0.2 * ss(0.12, 0.17, abs(q[0])) * ss(1.38, 1.2, q[1]);
  tube(G, torso.map(([y, a, b]) => ({ c: [0, y, y > 1.25 ? -0.008 : 0.004], X: [1, 0, 0], U: [0, 0, 1], a, b, n: 2.5, sk: joint(B.PELVIS, B.CHEST, R.TOP, 1.06, 0.07), ao: armpit })), 16, [true, false]);
  // the neck, the head, with the hair standing off the scalp
  tube(G, [[1.45, 0.055, 0.058], [1.49, 0.054, 0.056], [1.545, 0.058, 0.062]].map(([y, a, b]) => ({ c: [0, y, 0], X: [1, 0, 0], U: [0, 0, 1], a, b, sk: joint(B.CHEST, B.HEAD, R.SKIN, 1.46, 0.03), ao: 0.85 })), 12, [false, false]);
  const head = [];
  for (let k = 0; k <= 12; k++) {
    // (a round crown and a round jaw: a superellipse from the chin to the top)
    const t = k / 12, y = HAIR_BASE + t * 0.235, e = (1 - abs(2 * t - 1) ** 2.5) ** 0.4;
    // wide at the cheekbones and the crown, the jaw narrowing to the chin
    const a = 0.074 * e * (t < 0.35 ? mix(0.8, 1, ss(0, 0.35, t)) : 1) * (1 - 0.1 * ss(0.7, 1, t));
    const b = 0.098 * e * (t < 0.3 ? mix(0.85, 1, ss(0, 0.3, t)) : 1);
    head.push({ c: [0, y, 0.012 - 0.018 * (1 - t)], X: [1, 0, 0], U: [0, 0, 1], a: max(a, 0.004), b: max(b, 0.004), b2: max(b * 1.04, 0.004), n: 2.1, sk: [B.HEAD, B.HEAD, 0, R.SKIN], ao: 1 });
  }
  const h0 = G.p.length / 3;
  tube(G, head, 20, [false, false]);
  for (let v = h0; v < G.p.length / 3; v++) {
    const q = [G.p[3 * v], G.p[3 * v + 1], G.p[3 * v + 2]], o = norm(sub(q, [0, 1.625, 0])), d = 0.011 * hairDepth(q);
    for (let j = 0; j < 3; j++) G.p[3 * v + j] += o[j] * d;
  }
  // the nose: a wedge from the brow to the tip
  const sk = [B.HEAD, B.HEAD, 0, R.SKIN];
  const n0 = G.vert([0, 1.65, 0.1], 1, sk), n1 = G.vert([0, 1.605, 0.122], 1, sk);
  const n2 = G.vert([0.016, 1.593, 0.094], 0.9, sk), n3 = G.vert([-0.016, 1.593, 0.094], 0.9, sk);
  G.i.push(n0, n1, n2, n0, n3, n1, n1, n3, n2);
  // the ears
  for (const side of [1, -1])
    tube(G, [[1.597, 0.011], [1.625, 0.019], [1.653, 0.013]].map(([y, a]) => ({ c: [side * 0.077, y, -0.004], X: [0, 0, 1], U: [-1, 0, 0], a, b: 0.006, sk, ao: 0.85 })), 6);
  // the arms: sleeves to the wrist, the hands
  for (const [side, arm, fore] of [[1, B.ARM_L, B.FORE_L], [-1, B.ARM_R, B.FORE_R]]) {
    const s0 = [side * 0.188, 1.41, -0.015], el = [side * 0.2, 1.115, -0.02], wr = [side * 0.206, 0.86, 0];
    const upper = (q) => (q[1] > 1.36 ? [arm, B.CHEST, 0.55 * ss(1.36, 1.44, q[1]), R.TOP] : joint(fore, arm, R.TOP, 1.115, 0.035)(q));
    // (overlapping 6 cm at the elbow, each closed)
    const past = (a, b, d) => { const t = norm(sub(b, a)); return [b[0] + t[0] * d, b[1] + t[1] * d, b[2] + t[2] * d]; };
    limb(G, s0, past(s0, el, 0.03), [[0, 0.056, 0.058], [0.11, 0.057, 0.06], [0.55, 0.05, 0.052], [0.91, 0.044, 0.046], [1, 0.04, 0.042]], 10, upper, (q) => 1 - 0.15 * ss(0.03, -0.02, side * (q[0] - side * 0.188)), [0, 0, 1], [true, true]);
    limb(G, past(wr, el, 0.03), wr, [[0, 0.041, 0.043], [0.1, 0.044, 0.046], [0.37, 0.043, 0.045], [0.86, 0.037, 0.038], [0.95, 0.04, 0.041], [1, 0.034, 0.034]], 10, joint(fore, arm, R.TOP, 1.115, 0.035), 1, [0, 0, 1], [true, true]);
    // the hand, its palm to the thigh: [t, half thickness, half width]
    limb(G, [side * 0.207, 0.865, 0], [side * 0.204, 0.705, 0.012], [[0, 0.02, 0.026], [0.2, 0.017, 0.035], [0.5, 0.014, 0.044], [0.8, 0.011, 0.036], [1, 0.008, 0.018]], 8, [fore, fore, 0, R.SKIN], 1, [1, 0, 0]);
  }
  // a phone in the right hand, its screen to the front; folded away into the
  // palm unless held
  {
    const c = [-0.17, 0.725, 0.05], skP = [B.FORE_R, B.FORE_R, 0, R.PHONE];
    tube(G, [-0.074, 0.074].map((dy) => ({ c: [c[0], c[1] + dy, c[2]], X: [1, 0, 0], U: [0, 0, 1], a: 0.036, b: 0.0045, n: 6, sk: skP, ao: 1 })), 8);
    const skS = [B.FORE_R, B.FORE_R, 0, R.SCREEN];
    const f = (dx, dy) => G.vert([c[0] + dx, c[1] + dy, c[2] + 0.0048], 1, skS);
    const a = f(-0.031, -0.066), b = f(0.031, -0.066), d = f(0.031, 0.066), e = f(-0.031, 0.066);
    G.i.push(a, b, d, a, d, e);
  }
  return G;
}

// ---------------------------------------------------------------- the shader
const vec3s = (list) => list.map((q) => `vec3(${q.map((v) => v.toFixed(4)).join(", ")})`).join(", ");
const SKIN_GLSL = /* glsl */ `
uniform vec4 uPp[${MAXP * STRIDE}];
attribute vec4 aSkin;
varying vec3 vPpRest; varying float vPpRegion; varying vec3 vPpCol; varying vec3 vPpHair; varying float vPpScreen;
const vec3 PIV[${PIV.length}] = vec3[${PIV.length}](${vec3s(PIV)});
const int PAR[${PIV.length}] = int[${PIV.length}](${PARENT.join(", ")});
const ivec3 PAX[${PIV.length}] = ivec3[${PIV.length}](${AX.map((a) => `ivec3(${a.join(", ")})`).join(", ")});
float ppP(int i, int s) { if (s < 0) return 0.0; return uPp[i + 6 + s / 4][s - (s / 4) * 4]; }
mat3 ppRot(float p, float y, float r) {
  float cp = cos(p), sp = sin(p), cy = cos(y), sy = sin(y), cr = cos(r), sr = sin(r);
  return mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp) * mat3(cr, sr, 0.0, -sr, cr, 0.0, 0.0, 0.0, 1.0);
}
vec3 ppChain(int b, int i, vec3 p, inout vec3 n) {
  for (int k = 0; k < 5; k++) {
    if (b < 0) break;
    vec3 o = PIV[b]; ivec3 a = PAX[b];
    mat3 R = ppRot(ppP(i, a.x), ppP(i, a.y), ppP(i, a.z));
    p = o + R * (p - o);
    n = R * n;
    b = PAR[b];
  }
  return p;
}
vec3 ppPos; vec3 ppNrm;
void ppSkin() {
  int i = gl_InstanceID * ${STRIDE};
  vec4 I0 = uPp[i], I1 = uPp[i + 1];
  float held = uPp[i + 3].w;
  vec3 p = position;
  // a phone not held is folded into the palm
  if (aSkin.w > 4.5 && held < 0.5) p = vec3(-0.205, 0.78, 0.01);
  vec3 na = normal, nb = normal;
  vec3 pa = ppChain(int(aSkin.x + 0.5), i, p, na);
  vec3 pb = ppChain(int(aSkin.y + 0.5), i, p, nb);
  // (sway and the rise and fall of the stride, in the rest pose's metres)
  vec3 q = mix(pa, pb, aSkin.z) + vec3(I1.z, I1.w, 0.0);
  mat3 Ry = ppRot(0.0, I0.w, 0.0);
  ppPos = I0.xyz + Ry * (q * vec3(I1.x * I1.y, I1.x, I1.x));
  ppNrm = Ry * normalize(mix(na, nb, aSkin.z) * vec3(1.0 / I1.y, 1.0, 1.0));
  vPpRest = p; vPpRegion = aSkin.w;
  int r = int(aSkin.w + 0.5);
  vPpCol = r == 0 ? mix(vec3(0.56, 0.33, 0.24), vec3(0.12, 0.062, 0.042), uPp[i + 2].w) : r == 1 ? uPp[i + 2].rgb : r == 2 ? uPp[i + 3].rgb : r == 3 ? uPp[i + 4].rgb : vec3(0.015);
  vPpHair = uPp[i + 5].rgb;
  vPpScreen = held * uPp[i + 4].w;
}`;
const CLOTH_GLSL = /* glsl */ `
float ppRough = 0.85;
{
  int r = int(vPpRegion + 0.5);
  vec3 q = vPpRest;
  float fp = max(length(dFdx(q)), length(dFdy(q)));
  vec3 c = vPpCol;
  if (r == 0) {
    ppRough = 0.55;
    if (q.y > ${HAIR_BASE.toFixed(3)} - 0.03) {
      // a face: the eyes in their sockets, brows, lips, the jaw's shade
      vec3 h = q - vec3(0.0, 1.615, 0.0);
      if (h.z > 0.0) {
        float eye = exp(-(pow(abs(h.x) - 0.032, 2.0) / 0.00014 + pow(h.y - 0.018, 2.0) / 0.00005));
        float brow = exp(-(pow(abs(h.x) - 0.033, 2.0) / 0.0004 + pow(h.y - 0.036, 2.0) / 0.00002));
        float lips = exp(-(h.x * h.x / 0.0005 + pow(h.y + 0.047, 2.0) / 0.00003));
        c *= (1.0 - 0.65 * eye) * (1.0 - 0.45 * brow);
        c = mix(c, c * vec3(1.05, 0.72, 0.7), 0.6 * lips);
        c *= mix(1.0, 0.86, smoothstep(-0.055, -0.09, h.y));
      }
      // the hair: from the hairline up, strands along the head
      float line = mix(0.19 + 0.008 * min(1.0, abs(q.x) / 0.07), 0.05, smoothstep(0.03, -0.06, q.z));
      float hair = smoothstep(-0.003, 0.004, q.y - ${HAIR_BASE.toFixed(3)} - line);
      float s = fv_noise3(vec3(q.x * 700.0, q.y * 90.0, q.z * 700.0));
      c = mix(c, vPpHair * mix(1.0, 0.75 + 0.5 * s, 1.0 - smoothstep(0.0004, 0.0015, fp)), hair);
      ppRough = mix(0.55, 0.5, hair);
    }
  } else if (r == 1 || r == 2) {
    // cloth: creases, wear, a weave seen only up close
    float crease = fv_noise3(q * vec3(18.0, 55.0, 18.0));
    float weave = fv_noise3(q * 500.0);
    c *= (0.88 + 0.24 * crease) * mix(1.0, 0.9 + 0.2 * weave, 1.0 - smoothstep(0.0005, 0.002, fp));
    ppRough = r == 1 ? 0.8 : 0.88;
  } else if (r == 3) {
    // shoes: a darker sole, scuffed
    c = mix(c, vec3(0.03), smoothstep(0.022, 0.012, q.y)) * (0.9 + 0.2 * fv_noise3(q * 60.0));
    ppRough = 0.6;
  } else {
    ppRough = 0.3;
  }
  diffuseColor.rgb *= c;
}
diffuseColor.rgb = fv_nir(diffuseColor.rgb, vPpCol, 0.45);`;

function peopleMaterial({ env, uniforms }, U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMap: env, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uPp: U.inst, uFvNvg: uniforms.uFvNvg ?? { value: 0 } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${SKIN_GLSL}`)
      .replace("#include <beginnormal_vertex>", "ppSkin();\nvec3 objectNormal = ppNrm;")
      .replace("#include <begin_vertex>", "vec3 transformed = ppPos;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vPpRest; varying float vPpRegion; varying vec3 vPpCol; varying vec3 vPpHair; varying float vPpScreen;\n${NOISE}\n${NIR_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${CLOTH_GLSL}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = ppRough;")
      // cloth gives back little sheen
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n{ float k = vPpRegion > 0.5 && vPpRegion < 2.5 ? 0.45 : 1.0; material.specularColor *= k; material.specularColorBlended *= k; material.specularF90 *= k; }")
      // a lit screen, and the light it throws up on the face over it (a
      // screen of L cd/m2 and 0.008 m2 a third of a metre away puts about
      // L/11 lux on the face)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if (vPpRegion > 5.5) totalEmissiveRadiance += vec3(0.78, 0.86, 1.0) * vPpScreen;
else if (vPpRegion < 0.5 && vPpRest.y > 1.52 && vPpRest.z > 0.0) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.78, 0.86, 1.0) * vPpScreen * 0.03 * smoothstep(0.0, 0.08, vPpRest.z) * smoothstep(1.7, 1.56, vPpRest.y);`,
      );
    withHeightShadow(s, uniforms);
    withHeadset(s, uniforms);
  };
  m.customProgramCacheKey = () => "fv-people";
  return m;
}
function peopleDepth(U) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.uPp = U.inst;
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${SKIN_GLSL}`).replace("#include <begin_vertex>", "ppSkin();\nvec3 transformed = ppPos;");
  };
  m.customProgramCacheKey = () => "fv-people-depth";
  return m;
}
// not drawn by a pass that swaps every material for its own (the canopy map,
// the line drawing): that material knows nothing of the pose
function overrideless(mesh) {
  let n = -1;
  mesh.onBeforeRender = (r, sc, c, geo, mat) => {
    n = mat === mesh.material || mat === mesh.customDepthMaterial ? -1 : geo.instanceCount;
    if (n >= 0) geo.instanceCount = 0;
  };
  mesh.onAfterRender = (r, sc, c, geo) => {
    if (n >= 0) geo.instanceCount = n;
  };
}

// ---------------------------------------------------------------- the legs
/** One leg in the body's own frame (z ahead, y up, metres of the rest pose):
 *  the hip's pitch and the knee's bend that put the ankle at (z, y) from the
 *  hip, and the ankle's pitch that leaves the foot pitched `toe` (up positive).
 *  A point out of reach leaves the leg straight toward it. */
export function legIk(z, y, toe) {
  const reach = min(hypot(z, y), LEG * 0.9995);
  const knee = PI - acos(clamp((THIGH * THIGH + SHIN * SHIN - reach * reach) / (2 * THIGH * SHIN), -1, 1));
  const alpha = acos(clamp((THIGH * THIGH + reach * reach - SHIN * SHIN) / (2 * THIGH * reach), -1, 1));
  const hip = atan2(z, -y) + alpha;
  // a bone turned forward is a negative pitch, a bent knee a positive one
  return { hip: -hip, knee, ankle: -toe + hip - knee };
}
const turn = ([z, y], t) => [z * cos(t) - y * sin(t), z * sin(t) + y * cos(t)];
/** A planted foot whose ankle would be at z (flat): pitched t, it turns over
 *  its heel (t > 0) or its ball (t < 0), which stay where they are. */
function ankleOf(z, t) {
  if (t >= 0) {
    const [a, b] = turn(HEEL, t);
    return [z - HEEL[0] + a, b];
  }
  const [a, b] = turn(BALL, t);
  return [z - BALL[0] + a, b];
}
/** The least pitch that brings a planted foot within reach of a hip `hy`
 *  over the ground: ahead of the hip the heel stays down and the toe lifts,
 *  behind it the heel lifts. */
function reachPitch(z, hy) {
  const far = (t) => {
    const [az, ay] = ankleOf(z, t);
    return hypot(az, hy - ay) > LEG * 0.996;
  };
  if (!far(0)) return 0;
  let lo = 0, hi = z > 0 ? 0.7 : -1.0;
  if (far(hi)) return hi;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    if (far(m)) lo = m;
    else hi = m;
  }
  return hi;
}
// the share of a stride a foot bears weight; how far the stride is ahead
const STANCE = 0.6, AHEAD = 0.22, STRIKE = 0.24;
/** A planted foot at u (0..STANCE) of its stride S, the hip hy over the
 *  ground: { z, y } of its ankle and its pitch. */
function planted(u, S, hy) {
  const z = S * (AHEAD - u);
  let t = reachPitch(z, hy);
  // the heel comes down first and the foot rolls flat over a tenth of the stride
  if (z > 0) t = max(t, STRIKE * ss(0.1, 0, u));
  const [az, ay] = ankleOf(z, t);
  return { z: az, y: ay, t };
}

const LEAN = 0.04;
/** A stride (two steps) in the rest pose's metres, walking at v of them a second. */
export const strideOf = (v) => 0.78 * 1.75 * (v / 1.35) ** 0.45;
const bobAt = (q) => -0.012 - 0.036 * (1 + cos(4 * PI * q)) * 0.5;
/** The walk at phase ph of its stride (0: the left heel comes down): the
 *  body's rise and fall, sway and the hips' roll, and for each leg (left,
 *  right) its ankle's place from the hip's foot on the ground (z, y), the
 *  foot's pitch t, the hip's height and the solve (hip, knee, ankle). */
export function gait(ph, v) {
  const S = strideOf(v);
  const legs = [0, 1].map((leg) => {
    const side = leg ? -1 : 1, u = (ph + leg * 0.5) % 1;
    const hipAt = (q) => HIP + bobAt(q) + side * HIP_X * sin(0.035 * sin(TAU * q));
    let z, y, t, toe;
    if (u < STANCE) {
      ({ z, y, t } = planted(u, S, hipAt(ph)));
      toe = min(0, t);
    } else {
      // the swing: from where the foot left the ground to where it comes down
      const w = (u - STANCE) / (1 - STANCE), e = w * w * (3 - 2 * w);
      const a = planted(STANCE, S, hipAt(ph - (u - STANCE))), b = planted(0, S, hipAt(ph + (1 - u)));
      z = mix(a.z, b.z, e);
      y = mix(a.y, b.y, e) + 0.1 * sin(PI * w) ** 0.8;
      t = mix(a.t, b.t, ss(0, 0.9, w));
      // the toes, bent flat to the ground as the heel rose, straighten in the air
      toe = min(0, a.t) * ss(0.35, 0, w);
    }
    const hip = hipAt(ph);
    return { u, z, y, t, toe, hipY: hip, ...legIk(z, y - hip, t), planted: u < STANCE };
  });
  return { ph, legs, bob: bobAt(ph), sway: 0.02 * sin(TAU * ph), roll: 0.035 * sin(TAU * ph) };
}

// what people wear (sRGB): tops, trousers, shoes, hair
const TOPS = [0x1f2a3a, 0x1a1b1d, 0x3a3c40, 0x4a4c36, 0x7d6a50, 0x5a1f25, 0x6d6f73, 0x34465e, 0x22352b, 0x7a3d22, 0xb8b09c, 0x2b2f38, 0x8a8f96];
const LEGS = [0x2f3d55, 0x1c1c1e, 0x6f6450, 0x45474b, 0x232b3a, 0x3a3c40, 0x283447];
const SHOES = [0xd0d0ca, 0x1a1a1a, 0x4a3426, 0x6a6a6a, 0x252525, 0x8a7a66];
const HAIR = [0x16120f, 0x2e2018, 0x4a3222, 0x8a6a42, 0x7d7b78, 0x4f2617, 0x0e0c0b];

/**
 * People for the place. ctx: what buildPlace is given ({ scene, uniforms, env }).
 *   walkers  [{ path: [[x, z], ...], loop (true: the path closes on itself;
 *              false: they start again at its first point, so both its ends
 *              must be out of sight), count (spaced evenly along it), speed
 *              (m/s, 1.2 to 1.5) }]
 *   standers [{ at: [x, z], face (radians, 0 faces +z), phone (true: one held
 *              up, its screen lit), talk (the index of another stander they
 *              face), screen (the screen's cd/m2, default 120) }]
 *   solids   the place's solids: nobody steps aside into one
 *   heightAt (x, z) => the ground's height (buildPlace's), else flat
 *   seed     builds and clothes grow from it
 *   shadow   cast shadows (default true)
 * Returns { update(frame), push(pos), meshes, where(i), facts() }: hand
 * update to buildPlace's update and push to its push.
 */
export function buildPeople(ctx, { walkers = [], standers = [], solids = [], heightAt = null, seed = 1, shadow = true } = {}) {
  const ground = heightAt ?? (() => 0);
  const S = solids.map(toSolid);
  const o = { seed: seed | 0 };
  const people = [];
  const dress = () => ({
    h: mix(1.58, 1.92, (rnd(o) + rnd(o)) / 2),
    girth: mix(0.93, 1.12, rnd(o)),
    top: lin(pick(o, TOPS)),
    legs: lin(pick(o, LEGS)),
    shoes: lin(pick(o, SHOES)),
    hair: lin(pick(o, HAIR)),
    skin: rnd(o) ** 1.3,
    k: rnd(o) * 100,
  });
  // each walk measured, so a body walks it at an even pace
  for (const w of walkers) {
    const pts = w.loop ? [...w.path, w.path[0]] : w.path;
    const seg = [];
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      seg.push({ a: pts[i], b: pts[i + 1], s: total, l });
      total += l;
    }
    const n = w.count ?? 1;
    for (let k = 0; k < n; k++) people.push({ kind: "walk", seg, total, at: (total * (k + 0.4 * rnd(o))) / n, speed: (w.speed ?? 1.35) * mix(0.93, 1.07, rnd(o)), phone: false, ...dress() });
  }
  const standing = [];
  for (const s of standers) {
    const p = { kind: "stand", x: s.at[0], z: s.at[1], face: s.face ?? 0, phone: !!s.phone, screen: s.screen ?? 120, talk: s.talk ?? null, ...dress() };
    standing.push(p);
    people.push(p);
  }
  if (people.length > MAXP * 2) throw new Error(`at most ${MAXP * 2} people`);

  const G = buildBody();
  const meshes = [], sets = [];
  for (let m = 0; m * MAXP < people.length; m++) {
    const U = { inst: { value: new Float32Array(MAXP * STRIDE * 4) } };
    const geo = G.geometry();
    const mesh = new THREE.Mesh(geo, peopleMaterial(ctx, U));
    mesh.name = `people-${m}`;
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = peopleDepth(U);
    overrideless(mesh);
    // (push keeps the walker out of them; the line drawing leaves out what moves)
    mesh.userData.passable = true;
    mesh.userData.moves = true;
    mesh.matrixAutoUpdate = false;
    ctx.scene.add(mesh);
    geo.instanceCount = min(MAXP, people.length - m * MAXP);
    meshes.push(mesh);
    sets.push(U);
  }

  const along = (p, s) => {
    s = ((s % p.total) + p.total) % p.total;
    let g = p.seg[0];
    for (const q of p.seg) if (s >= q.s) g = q;
    const t = g.l > 0 ? (s - g.s) / g.l : 0;
    return [mix(g.a[0], g.b[0], t), mix(g.a[1], g.b[1], t)];
  };
  const roomAt = (x, z) => (S.length ? gapTo(S, x, z) : 9);
  // Stepping aside: off the line of their walk, away from a walker in front
  // of them, far enough to pass 0.9 m apart; never into a solid.
  const aside = (n, x, z, fx, fz, cx, cz, most = 0.9) => {
    const dx = cx - x, dz = cz - z;
    const ahead = fx * dx + fz * dz, lat = fz * dx - fx * dz;
    const w = ahead > 0 ? ss(3.4, 1.6, ahead) : ss(-1.4, -0.4, ahead);
    const want = max(0, 0.9 - abs(lat)) * w;
    if (want < 0.002) return 0;
    let side = abs(lat) > 0.05 ? -Math.sign(lat) : n % 2 ? 1 : -1;
    for (let k = 0; k < 2; k++, side = -side) {
      const off = side * min(most, want + (k ? abs(lat) * 2 * w : 0));
      if (roomAt(x + fz * off, z - fx * off) > 0.3) return off;
    }
    return 0;
  };
  let lastT = null;
  const state = people.map(() => ({ x: 0, z: 0, yaw: 0, off: 0 }));
  const pose = new Float32Array(28);

  function update(frame) {
    const T = frame.time, cam = frame.camera.position;
    const dt = lastT === null || frame.steady ? 0 : clamp(T - lastT, 0, 0.1);
    lastT = T;
    people.forEach((p, n) => {
      const st = state[n], scale = p.h / 1.75;
      pose.fill(0);
      let x, z, yaw, sway = 0, bob = 0, roll = 0, chestYaw = 0;
      // the ground under a foot, against the ground under the body
      const footDrop = (side, zf) => {
        const lx = side * HIP_X * scale * p.girth, lz = zf * scale;
        const gx = x + cos(yaw) * lx + sin(yaw) * lz, gz = z - sin(yaw) * lx + cos(yaw) * lz;
        return clamp((ground(gx, gz) - ground(x, z)) / scale, -0.2, 0.2);
      };
      if (p.kind === "walk") {
        const s = p.at + p.speed * T;
        const [px, pz] = along(p, s), [ax, az] = along(p, s + 0.9), [bx, bz] = along(p, s - 0.9);
        // heading along the walk, rounded at the corners
        const heading = atan2(ax - bx, az - bz), fx = sin(heading), fz = cos(heading);
        const target = aside(n, px, pz, fx, fz, cam.x, cam.z);
        // (a steady frame stands them where they would be; a live one eases them there)
        st.off = dt === 0 ? target : st.off + clamp(target - st.off, -1.1 * dt, 1.1 * dt);
        x = px + fz * st.off;
        z = pz - fx * st.off;
        yaw = heading + 0.3 * clamp(target - st.off, -1, 1);
        // the stride, and where the body is in it
        const v = p.speed / scale, g = gait((((T * v) / strideOf(v) + p.k) % 1 + 1) % 1, v);
        ({ bob, sway, roll } = g);
        for (const [leg, L] of g.legs.entries()) {
          const side = leg ? -1 : 1;
          const drop = footDrop(side, L.z), k = drop ? legIk(L.z, L.y + drop - L.hipY, L.t) : L;
          const base = leg ? P.HIP_R : P.HIP_L;
          // (the pelvis's lean taken back, so the leg is where the solve put it)
          pose[base] = k.hip - LEAN;
          // (feet a hand's width apart; the hips' roll and sway taken back)
          pose[base + 1] = -side * 0.04 - roll - sway / LEG;
          pose[base + 2] = k.knee;
          pose[base + 3] = k.ankle;
          pose[leg ? P.TOE_R : P.TOE_L] = L.toe;
        }
        const ph = g.ph;
        // a forward lean; the arms swing against the legs, the chest turns with the arms
        const c = cos(TAU * ph), A = 0.3 * (p.speed / 1.35);
        pose[P.PELVIS] = LEAN;
        pose[P.PELVIS + 2] = roll;
        chestYaw = 0.12 * c;
        pose[P.CHEST] = 0.02;
        pose[P.CHEST + 1] = chestYaw;
        pose[P.ARM_L] = A * c;
        pose[P.ARM_L + 1] = 0.035;
        pose[P.FORE_L] = -(0.22 + 0.25 * max(0, -c));
        pose[P.ARM_R] = -A * c;
        pose[P.ARM_R + 1] = -0.035;
        pose[P.FORE_R] = -(0.22 + 0.25 * max(0, c));
        pose[P.HEAD] = -0.06;
        pose[P.HEAD + 1] = -chestYaw;
      } else {
        // standing: the weight shifting from one leg to the other, the head
        // turning now and then
        x = p.x;
        z = p.z;
        const mate = p.talk !== null ? standing[p.talk] : null;
        yaw = mate ? atan2(mate.x - x, mate.z - z) : p.face;
        const fx = sin(yaw), fz = cos(yaw);
        const target = aside(n, x, z, fx, fz, cam.x, cam.z, 0.6);
        st.off = dt === 0 ? target : st.off + clamp(target - st.off, -0.8 * dt, 0.8 * dt);
        x += fz * st.off;
        z -= fx * st.off;
        const w = drift(T * 0.5, p.k);
        sway = 0.025 * w;
        roll = 0.045 * w;
        bob = -0.004 * abs(w);
        for (const leg of [0, 1]) {
          const side = leg ? -1 : 1, load = ss(-0.4, 0.4, side * w);
          const hy = HIP + bob + side * HIP_X * sin(roll);
          // the loose leg a little ahead, its knee bent
          const zf = 0.015 + 0.05 * (1 - load);
          const k = legIk(zf, ANKLE + footDrop(side, zf) - hy, 0);
          const base = leg ? P.HIP_R : P.HIP_L;
          pose[base] = k.hip;
          pose[base + 1] = side * 0.025 - roll - sway / LEG;
          pose[base + 2] = k.knee;
          pose[base + 3] = k.ankle;
        }
        pose[P.PELVIS + 2] = roll;
        pose[P.CHEST + 2] = -roll * 1.3;
        pose[P.CHEST] = 0.02 + 0.008 * sin(T * 1.6 + p.k);
        pose[P.ARM_L + 1] = 0.05;
        pose[P.ARM_R + 1] = -0.05;
        pose[P.FORE_L] = -0.12;
        pose[P.FORE_R] = -0.12;
        if (p.phone) {
          // the phone held up before the chest, the head bowed over it
          pose[P.ARM_R] = -0.3;
          pose[P.ARM_R + 1] = 0.08;
          pose[P.FORE_R] = -1.75;
          pose[P.FORE_R_YAW] = 0.45;
          pose[P.HEAD] = 0.42;
          pose[P.HEAD + 1] = 0.05 * drift(T * 0.3, p.k + 3);
        } else {
          pose[P.HEAD] = 0.04 * drift(T * 0.4, p.k + 5);
          pose[P.HEAD + 1] = 0.5 * drift(T * 0.17, p.k + 7);
          // talking: a hand that comes up now and then
          if (mate) pose[P.FORE_L] = -0.3 - 0.5 * max(0, drift(T * 1.3, p.k + 9));
        }
      }
      // a glance at the walker who comes near in front of them
      const gx = cam.x - x, gz = cam.z - z, gd = hypot(gx, gz);
      const rel = wrap(atan2(gx, gz) - yaw);
      const look = ss(7, 3.5, gd) * ss(1.7, 1.0, abs(rel)) * (p.phone ? 0.3 : 1);
      if (look > 0) {
        pose[P.HEAD + 1] = mix(pose[P.HEAD + 1], clamp(rel - chestYaw, -1.1, 1.1), look);
        pose[P.HEAD] = mix(pose[P.HEAD], -clamp(atan2(cam.y - ground(x, z) - 1.63 * scale, gd), -0.4, 0.4), look);
      }
      st.x = x;
      st.z = z;
      st.yaw = yaw;
      const U = sets[(n / MAXP) | 0].inst.value, b = (n % MAXP) * STRIDE * 4;
      U.set([x, ground(x, z), z, yaw, scale, p.girth, sway, bob], b);
      U.set([...p.top, p.skin, ...p.legs, p.phone ? 1 : 0, ...p.shoes, p.phone ? p.screen : 0, ...p.hair, 0], b + 8);
      U.set(pose, b + 24);
    });
  }
  return {
    update,
    meshes,
    /** Keep the walker's body (radius r) out of everyone. */
    push(pos, dt, r = 0.38) {
      for (const st of state) {
        const dx = pos.x - st.x, dz = pos.z - st.z, d = hypot(dx, dz), need = r + 0.25;
        if (d >= need) continue;
        if (d < 1e-6) pos.x = st.x + need;
        else {
          pos.x = st.x + (dx / d) * need;
          pos.z = st.z + (dz / d) * need;
        }
      }
    },
    where: (i) => ({ ...state[i] }),
    facts: () => ({ people: people.length, walking: people.filter((p) => p.kind === "walk").length, standing: standing.length, phones: standing.filter((p) => p.phone).length, triangles: G.tris, meshes: meshes.length }),
  };
}
