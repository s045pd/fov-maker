// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Animals for a place: deer, wild boar, a fox, a cat in the yard, owls on
// their perches, pigeons or gulls roosting, bats over water, a mouse or a rat
// in the litter. Each kind is one instanced mesh, posed in its vertex shader
// from a few numbers a frame (a skeleton of a dozen bones and a gait that
// puts each foot on the ground), with the shine of its eyes in a lamp held at
// the viewer's own eye. They live where the scene puts them, graze or wander,
// look up when the walker comes near (sooner in the beam of a headlamp), run
// off and come back minutes later; a herd follows its leader. Every call the
// soundscape plays can come from one of them (callFrom), and their flight
// makes its own sounds (frame.sound.callAt). Real sizes: a red deer stag
// 1.25 m at the withers, a roe .72, a boar sow .85, a fox .38, a cat .25, an
// owl .38 m long, a herring gull .6.
//
// A module of fov-maker-v2, copied into a scene that asks for it
// (new-scene.mjs --with animals). How to place them: references/modules.md.
import * as THREE from "three";
import { BRIEF, WORLD } from "./config.js";
import { NIR_GLSL, withHeadset } from "./materials.js";
import { withHeightShadow } from "./shadows.js";
import { NOISE, VR_VERT, VR_VERT_END, VR_FRAG, VR_LIGHT, VR_ADD } from "./glsl.js";
import { pathAt } from "./engine.js";

const { sin, cos, abs, max, min, atan2, floor, round, sqrt, sign, exp, acos, ceil, imul, PI } = Math, TAU = PI * 2;
const len = (x, z) => sqrt(x * x + z * z), len3 = (x, y, z) => sqrt(x * x + y * y + z * z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0,1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => a - TAU * floor((a + PI) / TAU);
const H = 1 / 25;
const Q = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const MAXI = 8, STRIDE = 9, MAXE = 34;


function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}
function rnd(o) {
  let t = (o.seed = (o.seed + 0x6d2b79f5) | 0);
  t = imul(t ^ (t >>> 15), 1 | t);
  t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const col = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => {
    const l = len3(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

// A quadruped's pose, 28 numbers: 0 hips, 1 chest, 2-3 neck pitch, yaw, 4-5
// head, 6 jaw, 7-8 ears, 9 tail, 10-21 legs (fore L, R, hind L, R: upper,
// lower, foot), 22 brightness, 23 flare (rump hair, wings open), 24 tail yaw,
// 26 redness. Birds: 1 body, 2 head, 3 tail, 4-6 and 7-9 wings, 10 feet.
const QB = { HIPS: 1, CHEST: 2, NECK: 3, HEAD: 4, JAW: 5, EARL: 6, EARR: 7, TAIL: 8, LEG: [9,12,15,18] };
const Q_PARENT = [0,0,0,2,3,4,4,4,1,2,9,10,2,12,13,1,15,16,1,18,19];
const Q_AX = [[-1,-1,-1],[0,-1,-1],[1,-1,-1],[2,3,-1],[4,5,-1],[6,-1,-1],[7,-1,25],[8,-1,27],[9,24,-1]];
for (let i = 0; i < 12; i++) Q_AX.push([10 + i, -1,-1]);
const B_PARENT = [0,0,1,1,1,4,5,1,7,8,1];
const birdAx = (upright) => {
  const w = (a, b) => (upright ? [-1, a, b] : [-1, b, a]);
  return [[-1,-1,-1],[0,-1,1],[2,3,4],[5,-1,-1], w(6,7), w(8,9), w(10,11), w(12,13), w(14,15), w(16,17), [18,-1,-1]];
};

function rotM(p, y, r, m) {
  const cp = cos(p), sp = sin(p), cy = cos(y), sy = sin(y), cr = cos(r), sr = sin(r);
  const a0 = cr, a1 = cp * sr, a2 = sp * sr, b0 = -sr, b1 = cp * cr, b2 = sp * cr, c0 = 0, c1 = -sp, c2 = cp;
  m[0] = cy * a0 + sy * a2; m[1] = a1; m[2] = -sy * a0 + cy * a2;
  m[3] = cy * b0 + sy * b2; m[4] = b1; m[5] = -sy * b0 + cy * b2;
  m[6] = cy * c0 + sy * c2; m[7] = c1; m[8] = -sy * c0 + cy * c2;
  return m;
}
const M = new Float64Array(9), MI = new Float64Array(9);
function chain(rig, pose, b, p) {
  while (b > 0) {
    const o = rig.piv[b], a = rig.ax[b];
    rotM(a[0] >= 0 ? pose[a[0]] : 0, a[1] >= 0 ? pose[a[1]] : 0, a[2] >= 0 ? pose[a[2]] : 0, M);
    const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2];
    p[0] = o[0] + M[0] * x + M[3] * y + M[6] * z;
    p[1] = o[1] + M[1] * x + M[4] * y + M[7] * z;
    p[2] = o[2] + M[2] * x + M[5] * y + M[8] * z;
    b = rig.parent[b];
  }
  return p;
}

class Geo {
  constructor() {
    (this.p = []), (this.c = []), (this.s = []), (this.f = []), (this.i = []);
  }
  vert(P, c, sk, f) {
    this.p.push(P[0], P[1], P[2]);
    this.c.push(c[0], c[1], c[2]);
    this.s.push(sk[0], sk[1], sk[2], sk[3]);
    this.f.push(f ? f[0] : 0, f ? f[1] : 0, f ? f[2] : 0, f ? f[3] : 0);
    return this.p.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("aSkin", new THREE.Float32BufferAttribute(this.s, 4));
    g.setAttribute("aFur", new THREE.Float32BufferAttribute(this.f, 4));
    g.setIndex(this.i);
    g.computeVertexNormals();
    g.instanceCount = 0;
    this.tris = this.i.length / 3;
    return g;
  }
}
function tube(G, rings, segs, caps = [true, true]) {
  const ids = [];
  for (const r of rings) {
    const row = [];
    for (let k = 0; k < segs; k++) {
      const th = (k / segs) * TAU, c = cos(th), s = sin(th), n = r.n ?? 2.3;
      const sx = sign(c) * abs(c) ** (2 / n), sy = sign(s) * abs(s) ** (2 / n);
      const tp = 1 - (r.kt ?? 0) * max(sy, 0) ** 2 - (r.kb ?? 0) * max(-sy, 0) ** 2;
      const u = r.a * sx * tp, v = (sy > 0 ? r.b : r.b2 ?? r.b) * sy + (r.ridge ?? 0) * max(sy, 0) ** 12 - (r.cup ?? 0) * (1 - sx * sx);
      const P = [r.c[0] + r.X[0] * u + r.U[0] * v, r.c[1] + r.X[1] * u + r.U[1] * v, r.c[2] + r.X[2] * u + r.U[2] * v];
      row.push(G.vert(P, r.paint(P, sx, sy, r), r.sk, r.fur?.(P, sx, sy, r)));
    }
    ids.push(row);
  }
  for (let i = 0; i + 1 < ids.length; i++)
    for (let k = 0; k < segs; k++) {
      const a = ids[i][k], b = ids[i][(k + 1) % segs], c = ids[i + 1][k], d = ids[i + 1][(k + 1) % segs];
      G.i.push(a, b, c, b, d, c);
    }
  for (const end of [0,1]) {
    if (!caps[end]) continue;
    const r = rings[end ? rings.length - 1 : 0], o = rings[end ? rings.length - 2 : 1];
    const t = v3.norm(v3.sub(r.c, o.c)), P = v3.add(r.c, t, min(r.a, r.b) * .35);
    const m = G.vert(P, r.paint(P, 0,0, r), r.sk, r.fur?.(P, 0,0, r));
    const row = ids[end ? ids.length - 1 : 0];
    for (let k = 0; k < segs; k++) end ? G.i.push(m, row[k], row[(k + 1) % segs]) : G.i.push(m, row[(k + 1) % segs], row[k]);
  }
}
function frame(T, Xr) {
  const U = v3.norm(v3.cross(T, Xr));
  return { X: v3.cross(U, T), U };
}
const cr = (a, b, c, d, t) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
const between = (b0, b1, t) => [b0, b1, b0 === b1 ? 0 : ss(0,1, t)];

function body(G, keys, sub, segs, paint, fur, region = 0) {
  const rings = [];
  const n = keys.length;
  for (let k = 0; k < n - 1; k++)
    for (let j = 0; j < (k === n - 2 ? sub + 1 : sub); j++) {
      const t = j / sub, K = (i) => keys[clamp(i, 0, n - 1)];
      const f = (q) => cr(K(k - 1)[q], K(k)[q], K(k + 1)[q], K(k + 2)[q], t);
      const D = [0, f(1), f(0)], V = [0, f(3), f(2)], c = [0, (D[1] + V[1]) / 2, (D[2] + V[2]) / 2];
      const U = v3.norm(v3.sub(D, V));
      const [b0, b1, w] = between(K(k)[7], K(k + 1)[7], t);
      rings.push({ c, X: [1,0,0], U, a: f(4), b: len(D[1] - V[1], D[2] - V[2]) / 2, kt: f(5), kb: f(6), ridge: f(8) || 0, sk: [b0, b1, w, region], u: (k + t) / (n - 1), paint, fur });
    }
  tube(G, rings, segs);
}
function leg(G, L, x, bones, segs, paint) {
  const at = (t) => {
    const j = L.j, i = clamp(floor(t), 0,2), u = t - i;
    if (t < 0) {
      const d = v3.norm([0, j[0][1] - j[1][1], j[0][0] - j[1][0]]);
      // (above the top joint, into the body: by the kind's own size)
      return [x, j[0][1] - d[1] * t * (L.top ?? .3), j[0][0] - d[2] * t * (L.top ?? .3)];
    }
    return [x, mix(j[i][1], j[i + 1][1], u), mix(j[i][0], j[i + 1][0], u)];
  };
  const rings = L.prof.map(([t, w, df, db], k) => {
    const c = at(t), P = L.prof, T = v3.norm(v3.sub(at(P[min(k + 1, P.length - 1)][0]), at(P[max(k - 1,0)][0])));
    const { X, U } = frame(T, [1,0,0]);
    const seg = t < .98 ? 0 : t < 1.02 ? .5 : t < 1.98 ? 1 : t < 2.02 ? 1.5 : 2;
    const sk = seg % 1 ? [bones[floor(seg)], bones[ceil(seg)],.5, t > 2.6 ? 1 : 0] : [bones[seg], bones[seg],0, t > 2.6 ? 1 : 0];
    return { c, X, U, a: w, b: df, b2: db, n: 2.2, sk, t, paint };
  });
  tube(G, rings, segs, [true, true]);
}
function line(G, pts, sub, segs, opt) {
  const rings = [], n = pts.length;
  for (let k = 0; k < n - 1; k++)
    for (let j = 0; j < (k === n - 2 ? sub + 1 : sub); j++) {
      const t = j / sub, K = (i) => pts[clamp(i, 0, n - 1)];
      const f = (q) => cr(K(k - 1)[q], K(k)[q], K(k + 1)[q], K(k + 2)[q], t);
      rings.push({ c: [f(0), f(1), f(2)], r: f(3), u: (k + t) / (n - 1) });
    }
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i], T = v3.norm(v3.sub(rings[min(i + 1, rings.length - 1)].c, rings[max(i - 1,0)].c));
    const { X, U } = frame(T, abs(T[0]) > .8 ? [0,0,1] : opt.xr ?? [1,0,0]);
    Object.assign(r, { X, U, a: r.r * (opt.flat ?? 1), b: r.r, cup: (opt.cup ?? 0) * sin(PI * r.u), sk: opt.sk, paint: opt.paint, fur: opt.fur, n: opt.n ?? 2 });
  }
  tube(G, rings, segs);
}
function ear(G, base, dir, face, len, wid, sk, paint, thick = .006) {
  const A = v3.norm(dir), N = v3.norm(v3.sub(face, v3.add([0,0,0], A, face[0] * A[0] + face[1] * A[1] + face[2] * A[2])));
  const S = v3.norm(v3.cross(N, A));
  const rings = [];
  for (let k = 0; k <= 6; k++) {
    const u = k / 6, w = wid * max(.12, sin(PI * min(1,.25 + u * .9)) ** .8) * (u > .95 ? .3 : 1);
    rings.push({ c: v3.add(base, A, len * u), X: S, U: N, a: w, b: thick, cup: wid * .35 * sin(PI * min(u * 1.1,1)), sk, u, paint, n: 2 });
  }
  tube(G, rings, 8);
}
function eyeBall(G, c, axis, r, sk) {
  const A = v3.norm(axis), rings = [];
  for (let k = 0; k <= 4; k++) {
    const t = -1 + k / 2;
    const { X, U } = frame(A, abs(A[1]) > .9 ? [1,0,0] : [0,1,0]);
    rings.push({ c: v3.add(c, A, r * t * .9), X, U, a: r * max(.25, sqrt(1 - t * t)), b: r * max(.25, sqrt(1 - t * t)), sk, paint: () => [.012,.01,.009], n: 2 });
  }
  tube(G, rings, 8);
}

const R = { FUR: 0, BARE: 1, EYE: 2, ANTLER: 3, MANE: 5, WING: 6 };
const skin = (b, r = R.FUR) => [b, b, 0, r];

const RED = {
  hgt: 1.27,
  piv: { 1: [0,1.05,-.12],2: [0,1.05,-.12],3: [0,1.16,.58],4: [0,1.6,.93],5: [0,1.5,.99],8: [0,1.13,-.81] },
  ear: { at: [.06,1.69,.955], dir: [.62,.62,-.42], face: [.45,.1,.9], len: .19, wid: .06 },
  eye: { at: [.075,1.625,1.07], axis: [.78,.08,.62], r: .019, pupil: .007, kind: 0 },
  fore: { x: .13, j: [[.44,.98],[.42,.37],[.42,.11],[.47,.0]], prof: [[-.3,.07,.08,.08],[0,.075,.09,.1],[.45,.062,.065,.11],[.62,.055,.065,.05],[.88,.04,.04,.034],[1,.04,.045,.04],[1.15,.03,.03,.027],[1.6,.026,.024,.024],[1.95,.034,.03,.042],[2.35,.029,.03,.026],[2.72,.034,.042,.03],[3,.03,.052,.03]] },
  hind: { x: .12, j: [[-.58,.98],[-.76,.45],[-.7,.11],[-.65,.0]], prof: [[-.3,.1,.12,.12],[0,.11,.14,.15],[.3,.095,.12,.16],[.5,.07,.085,.12],[.75,.048,.05,.06],[.94,.04,.035,.06],[1,.038,.035,.07],[1.12,.03,.03,.035],[1.6,.026,.025,.025],[1.95,.034,.03,.042],[2.35,.029,.03,.026],[2.72,.034,.042,.03],[3,.03,.052,.03]] },
  body: [
    [-.83,1.1,-.85,1.0,.06,.2,.2,1,0],
    [-.8,1.16,-.88,.88,.13,.3,.3,1,0],
    [-.69,1.2,-.82,.78,.19,.3,.25,1,0],
    [-.52,1.22,-.63,.73,.225,.3,.2,1,0],
    [-.25,1.18,-.3,.67,.24,.3,.1,1,0],
    [.05,1.19,.03,.64,.255,.35,.1,2,0],
    [.3,1.24,.3,.66,.235,.4,.25,2,0],
    [.46,1.28,.5,.73,.185,.45,.5,2,0],
    [.6,1.32,.64,.86,.14,.4,.45,3,0],
    [.7,1.41,.77,.99,.13,.4,.35,3,.012],
    [.79,1.53,.89,1.19,.11,.4,.3,3,.01],
    [.86,1.65,.97,1.38,.09,.35,.3,3,0],
    [.93,1.71,1.02,1.5,.085,.3,.35,4,0],
    [1.05,1.7,1.09,1.47,.09,.35,.4,4,0],
    [1.18,1.62,1.19,1.43,.072,.3,.35,4,0],
    [1.31,1.535,1.3,1.405,.056,.25,.3,4,0],
    [1.39,1.48,1.38,1.415,.045,.2,.25,4,0],
  ],
  tail: [[0,1.13,-.82,.035],[0,1.08,-.87,.04],[0,1.0,-.89,.03],[0,.95,-.885,.012]],
  paint(P, n, part) {
    const fur = col(0x62503f), dark = col(0x3f332a), legc = col(0x4d3e32), rump = col(0xb8a07c), belly = col(0x544538);
    if (part === "hoof") return col(0x1b1815);
    if (part === "ear") return n < 0 ? col(0xa39079) : fur;
    if (part === "tail") return rump;
    if (part === "leg") return mixc(fur, legc, ss(.75,.45, P[1]));
    let c = fur;
    c = mixc(c, belly, ss(-.2,-.7, n) * ss(1.2,.8, P[1]));
    c = mixc(c, dark, ss(.55,.75, P[2]) * ss(1.85,1.0, P[1]) * ss(1.1,.95, P[2]) * .85);
    c = mixc(c, rump, ss(-.66,-.8, P[2]) * ss(.8,.95, P[1]) * ss(.2,.08, abs(P[0])));
    if (P[2] > 1.1) c = mixc(c, col(0x3b2f27), ss(1.12,1.3, P[2]));
    if (P[2] > 1.3) c = mixc(c, col(0xa59580), ss(1.43,1.405, P[1]) * .8);
    if (P[2] > 1.37) c = mixc(c, col(0x161311), .85);
    return c;
  },
  mane: (P, sx, sy) => (P[2] > .55 && P[2] < .98 ? .07 * ss(.55,.68, P[2]) * ss(.98,.86, P[2]) * (.6 - .45 * sy) : 0),
  antlers: "red",
};
const ROE = {
  hgt: .74,
  piv: { 1: [0,.62,-.1],2: [0,.62,-.1],3: [0,.66,.34],4: [0,.99,.53],5: [0,.94,.56],8: [0,.73,-.49] },
  ear: { at: [.035,1.055,.55], dir: [.55,.75,-.35], face: [.4,.1,.9], len: .13, wid: .045 },
  eye: { at: [.045,1.015,.625], axis: [.78,.1,.6], r: .014, pupil: .006, kind: 0 },
  fore: { x: .075, j: [[.27,.58],[.27,.23],[.27,.07],[.3,.0]], prof: [[-.3,.045,.05,.05],[0,.048,.055,.06],[.42,.038,.04,.065],[.62,.032,.04,.03],[.88,.024,.024,.02],[1,.024,.026,.024],[1.15,.018,.018,.016],[1.6,.015,.014,.014],[1.95,.02,.018,.025],[2.35,.017,.018,.015],[2.72,.02,.026,.018],[3,.018,.032,.018]] },
  hind: { x: .07, j: [[-.34,.6],[-.45,.28],[-.42,.07],[-.39,.0]], prof: [[-.3,.06,.07,.07],[0,.065,.085,.09],[.3,.058,.075,.1],[.5,.042,.05,.075],[.75,.029,.03,.036],[.94,.024,.021,.036],[1,.023,.021,.042],[1.12,.018,.018,.02],[1.6,.015,.015,.015],[1.95,.02,.018,.025],[2.35,.017,.018,.015],[2.72,.02,.026,.018],[3,.018,.032,.018]] },
  body: [
    [-.5,.71,-.51,.63,.04,.2,.2,1,0],
    [-.47,.765,-.5,.53,.1,.3,.3,1,0],
    [-.38,.79,-.43,.46,.135,.3,.25,1,0],
    [-.22,.77,-.25,.43,.145,.3,.15,1,0],
    [.0,.73,.0,.42,.15,.35,.1,2,0],
    [.17,.72,.17,.43,.135,.4,.25,2,0],
    [.28,.745,.31,.47,.11,.45,.5,2,0],
    [.36,.78,.4,.56,.08,.4,.45,3,0],
    [.42,.86,.48,.68,.06,.35,.35,3,0],
    [.46,.95,.53,.82,.05,.35,.3,3,0],
    [.5,1.03,.57,.92,.047,.3,.3,3,0],
    [.53,1.07,.6,.965,.05,.3,.35,4,0],
    [.62,1.06,.64,.95,.055,.35,.4,4,0],
    [.7,1.0,.71,.925,.04,.3,.35,4,0],
    [.76,.95,.76,.905,.03,.25,.3,4,0],
    [.8,.925,.795,.9,.022,.2,.25,4,0],
  ],
  paint(P, n, part) {
    const fur = col(0x5f5144), legc = col(0x54473b), white = col(0xe0dbd0);
    if (part === "hoof") return col(0x1a1714);
    if (part === "ear") return n < 0 ? col(0xb2a593) : mixc(fur, col(0x2a2420), ss(.9,1.0, n));
    if (part === "leg") return mixc(fur, legc, ss(.45,.3, P[1]));
    let c = fur;
    c = mixc(c, white, ss(-.4,-.5, P[2]) * ss(.55,.65, P[1]) * ss(.13,.07, abs(P[0])));
    c = mixc(c, col(0xa09080), ss(.5,.62, P[2]) * ss(.75,.65, P[1]) * ss(-.5,-.9, n) * .6);
    if (P[2] > .7) c = mixc(c, col(0x2a2420), ss(.71,.75, P[2]) * .8);
    if (P[2] > .72) c = mixc(c, white, ss(.915,.905, P[1]) * .9);
    if (P[2] > .785) c = mixc(c, col(0x0f0d0c), .9);
    return c;
  },
  flare: (P, n) => (P[2] < -.38 && P[1] > .55 && abs(P[0]) < .12 ? .03 : 0),
  antlers: "roe",
};
const BOAR = {
  hgt: .86,
  piv: { 1: [0,.62,-.15],2: [0,.62,-.15],3: [0,.68,.32],4: [0,.64,.46],5: [0,.48,.55],8: [0,.72,-.66] },
  ear: { at: [.07,.82,.47], dir: [.45,.85,-.25], face: [.35,.1,.95], len: .11, wid: .045 },
  eye: { at: [.083,.7,.6], axis: [.75,.15,.64], r: .011, pupil: .004, kind: 3 },
  fore: { x: .11, j: [[.22,.6],[.24,.22],[.25,.07],[.29,.0]], prof: [[-.3,.07,.08,.08],[0,.075,.09,.09],[.4,.06,.06,.07],[.8,.035,.035,.032],[1,.034,.036,.034],[1.3,.026,.026,.024],[1.8,.024,.024,.026],[2.0,.026,.025,.03],[2.5,.024,.028,.022],[2.75,.026,.034,.025],[3,.024,.04,.024]] },
  hind: { x: .1, j: [[-.42,.6],[-.51,.27],[-.47,.07],[-.43,.0]], prof: [[-.3,.09,.1,.1],[0,.1,.12,.13],[.35,.08,.1,.12],[.65,.045,.05,.06],[1,.032,.03,.05],[1.15,.026,.026,.026],[1.8,.024,.024,.026],[2.0,.026,.025,.03],[2.5,.024,.028,.022],[2.75,.026,.034,.025],[3,.024,.04,.024]] },
  body: [
    [-.66,.7,-.67,.62,.05,.2,.2,1,0],
    [-.62,.76,-.66,.5,.14,.25,.3,1,0],
    [-.5,.79,-.54,.4,.2,.25,.2,1,.01],
    [-.28,.81,-.3,.35,.22,.3,.1,1,.03],
    [.0,.86,.0,.33,.235,.3,.1,2,.05],
    [.2,.92,.2,.35,.22,.35,.2,2,.07],
    [.36,.9,.38,.38,.2,.3,.3,3,.06],
    [.48,.84,.5,.38,.17,.3,.35,4,.03],
    [.6,.73,.62,.39,.13,.3,.35,4,0],
    [.72,.61,.73,.42,.09,.25,.3,4,0],
    [.83,.52,.83,.44,.06,.15,.2,4,0],
    [.885,.5,.885,.43,.05,.1,.1,4,0],
  ],
  tail: [[0,.72,-.665,.014],[0,.66,-.69,.011],[0,.55,-.69,.009],[0,.49,-.685,.016],[0,.45,-.68,.006]],
  paint(P, n, part) {
    const fur = col(0x3a322b), dark = col(0x201b17);
    if (part === "hoof") return col(0x141210);
    if (part === "ear") return dark;
    if (part === "leg") return mixc(fur, dark, ss(.4,.2, P[1]));
    let c = mixc(fur, dark, ss(.82,.9, P[1]) * ss(-.4,-.1, P[2]) + ss(.6,.38, P[1]) * .4);
    if (P[2] > .86) c = col(0x4a3f3a);
    return c;
  },
};
const FOX = {
  hgt: .4,
  piv: { 1: [0,.34,-.06],2: [0,.34,-.06],3: [0,.38,.22],4: [0,.5,.33],5: [0,.48,.37],8: [0,.4,-.31] },
  ear: { at: [.035,.575,.345], dir: [.3,.92,-.2], face: [.2,.05,1], len: .085, wid: .035 },
  eye: { at: [.033,.535,.405], axis: [.48,.12,.87], r: .0095, pupil: .0045, kind: 1 },
  fore: { x: .05, j: [[.15,.33],[.155,.1],[.16,.035],[.19,.0]], prof: [[-.3,.028,.032,.032],[0,.03,.035,.035],[.4,.024,.026,.032],[.85,.014,.015,.014],[1,.014,.015,.015],[1.6,.012,.012,.012],[2,.014,.016,.013],[2.6,.016,.024,.014],[3,.012,.03,.012]] },
  hind: { x: .05, j: [[-.22,.34],[-.29,.13],[-.255,.035],[-.225,.0]], prof: [[-.3,.035,.04,.04],[0,.04,.05,.05],[.35,.032,.04,.05],[.7,.02,.02,.026],[1,.014,.014,.02],[1.15,.012,.012,.012],[2,.014,.016,.013],[2.6,.016,.024,.014],[3,.012,.03,.012]] },
  body: [
    [-.33,.39,-.33,.33,.03,.2,.2,1,0],
    [-.3,.42,-.31,.27,.065,.3,.3,1,0],
    [-.22,.435,-.24,.235,.085,.3,.2,1,0],
    [-.06,.42,-.06,.225,.08,.3,.15,2,0],
    [.1,.425,.12,.215,.078,.35,.3,2,0],
    [.19,.45,.22,.25,.065,.4,.45,2,0],
    [.25,.5,.3,.33,.05,.35,.3,3,0],
    [.3,.55,.35,.42,.048,.3,.3,3,0],
    [.34,.575,.38,.46,.058,.3,.35,4,0],
    [.39,.57,.41,.465,.06,.35,.4,4,0],
    [.44,.535,.445,.475,.03,.3,.3,4,0],
    [.49,.51,.49,.49,.014,.2,.2,4,0],
  ],
  tail: [[0,.4,-.31,.03],[0,.37,-.42,.06],[0,.31,-.56,.065],[0,.26,-.67,.05],[0,.23,-.73,.01]],
  paint(P, n, part) {
    const red = col(0x97552e), white = col(0xd8d0c4), black = col(0x221c18);
    if (part === "hoof") return black;
    if (part === "ear") return n < 0 ? col(0xc9b8a2) : black;
    if (part === "tail") return P[2] < -.66 ? white : mixc(red, col(0x6e4a30), ss(.28,.22, P[1]) * .6);
    if (part === "leg") return mixc(red, black, ss(.26,.16, P[1]));
    let c = mixc(red, col(0xa2754e), ss(.3,.26, P[1]) * .5);
    c = mixc(c, white, ss(.15,.3, P[2]) * ss(-.2,-.6, n) * ss(.36,.3, P[1]));
    if (P[2] > .38) c = mixc(c, white, ss(.5,.47, P[1]) * ss(.3,.6, abs(n)) * .8);
    if (P[2] > .48) c = mixc(c, black, .9);
    return c;
  },
};
const MOUSE = {
  hgt: .045,
  piv: { 1: [0,.03,-.01],2: [0,.03,-.01],3: [0,.035,.03],4: [0,.035,.045],5: [0,.03,.05],8: [0,.03,-.05] },
  ear: { at: [.009,.048,.048], dir: [.5,.8,-.3], face: [.3,0,1], len: .012, wid: .009 },
  fore: { x: .012, top: .06, j: [[.03,.025],[.032,.01],[.033,.003],[.038,.0]], prof: [[-.3,.005,.005,.005],[0,.005,.005,.005],[1,.003,.003,.003],[3,.003,.005,.003]] },
  hind: { x: .013, top: .06, j: [[-.035,.028],[-.045,.01],[-.035,.003],[-.025,.0]], prof: [[-.3,.007,.007,.007],[0,.007,.008,.008],[1,.003,.003,.004],[3,.003,.006,.003]] },
  body: [
    [-.05,.03,-.05,.02,.008,.2,.2,1,0],
    [-.035,.046,-.04,.008,.022,.25,.2,1,0],
    [0,.05,0,.006,.026,.3,.1,2,0],
    [.03,.045,.03,.008,.021,.3,.2,2,0],
    [.045,.042,.047,.012,.017,.3,.3,4,0],
    [.065,.031,.065,.017,.01,.3,.3,4,0],
    [.076,.024,.076,.02,.004,.2,.2,4,0],
  ],
  tail: [[0,.025,-.05,.0025],[0,.015,-.08,.002],[0,.006,-.12,.0015],[0,.004,-.14,.001]],
  paint(P, n, part) {
    if (part === "ear") return col(0x8a756c);
    if (part === "tail" || part === "leg" || part === "hoof") return col(0x7a6a60);
    return mixc(col(0x6b5444), col(0xb0a292), ss(-.2,-.7, n));
  },
};

// A kind made from another at another size: every length times k, the same
// colours where the same part falls (a rat is a mouse twice as long, with its
// own paint).
function scaled(sp, k, own = {}) {
  const s3 = (v) => v.map((x) => x * k);
  const legOf = (L) => ({ x: L.x * k, top: (L.top ?? .3) * k, j: L.j.map(s3), prof: L.prof.map(([t, w, df, db]) => [t, w * k, df * k, db * k]) });
  const piv = {};
  for (const [b, p] of Object.entries(sp.piv)) piv[b] = s3(p);
  const back = (P) => [P[0] / k, P[1] / k, P[2] / k];
  return {
    ...sp,
    hgt: sp.hgt * k,
    piv,
    ear: sp.ear && { ...sp.ear, at: s3(sp.ear.at), len: sp.ear.len * k, wid: sp.ear.wid * k },
    eye: sp.eye && { ...sp.eye, at: s3(sp.eye.at), r: sp.eye.r * k, pupil: sp.eye.pupil * k },
    fore: legOf(sp.fore),
    hind: legOf(sp.hind),
    body: sp.body.map((r) => [r[0] * k, r[1] * k, r[2] * k, r[3] * k, r[4] * k, r[5], r[6], r[7], r[8] * k]),
    tail: sp.tail && sp.tail.map(s3),
    paint: (P, n, part) => (own.paint ?? sp.paint)(own.paint ? P : back(P), n, part),
    mane: sp.mane && ((P, sx, sy) => sp.mane(back(P), sx, sy) * k),
    flare: sp.flare && ((P, n) => sp.flare(back(P), n) * k),
    ...Object.fromEntries(Object.entries(own).filter(([key]) => key !== "paint")),
  };
}
// A house cat, a brown tabby gone half wild in a yard: .25 m at the
// shoulder, drawn on the fox's frame at .64 of its size with a round head,
// a short muzzle, upright ears, big eyes set forward and a long tail.
const CAT = scaled(
  {
    ...FOX,
    hgt: .39,
    piv: { 1: [0,.34,-.06],2: [0,.34,-.06],3: [0,.37,.2],4: [0,.49,.31],5: [0,.47,.36],8: [0,.4,-.31] },
    ear: { at: [.042,.582,.365], dir: [.36,.92,-.1], face: [.25,.05,1], len: .082, wid: .05 },
    fore: { ...FOX.fore, prof: FOX.fore.prof.map(([t, w, df, db]) => [t, w * 1.3, df * 1.3, db * 1.3]) },
    hind: { ...FOX.hind, prof: FOX.hind.prof.map(([t, w, df, db]) => [t, w * 1.3, df * 1.3, db * 1.3]) },
    eye: { at: [.031,.536,.418], axis: [.36,.08,.93], r: .0155, pupil: .007, kind: 1 },
    body: [
      [-.34,.39,-.34,.33,.032,.2,.2,1,0],
      [-.31,.425,-.32,.27,.07,.3,.3,1,0],
      [-.22,.44,-.24,.235,.088,.3,.2,1,0],
      [-.06,.425,-.06,.225,.082,.3,.15,2,0],
      [.1,.43,.12,.22,.08,.35,.3,2,0],
      [.19,.455,.22,.255,.066,.4,.45,2,0],
      [.24,.49,.29,.32,.056,.35,.3,3,0],
      [.29,.53,.33,.4,.056,.3,.3,3,0],
      [.32,.565,.35,.445,.062,.3,.35,4,0],
      [.37,.58,.39,.45,.068,.35,.4,4,0],
      [.42,.565,.425,.465,.06,.3,.35,4,0],
      [.455,.535,.455,.48,.035,.3,.3,4,0],
      [.47,.52,.47,.49,.015,.2,.2,4,0],
    ],
    tail: [[0,.4,-.31,.026],[0,.41,-.4,.024],[0,.4,-.5,.022],[0,.37,-.6,.02],[0,.33,-.68,.016],[0,.31,-.72,.006]],
    paint(P, n, part) {
      const coat = col(0x6b5f52), dark = col(0x3a332d), pale = col(0xa39888);
      if (part === "hoof") return pale;
      if (part === "ear") return n < 0 ? col(0x9a7f74) : mixc(coat, dark, .35);
      if (part === "tail") return mixc(coat, dark, ss(.55,.95, abs(sin(P[2] * 52))) * .55 + ss(-.66,-.72, P[2]) * .45);
      if (part === "leg") return mixc(coat, dark, ss(.75,.95, abs(sin(P[1] * 60))) * .4);
      // a tabby's stripes down the flanks, a darker back, a pale chest and chin
      let c = mixc(coat, dark, ss(.7,.95, abs(sin(P[2] * 34 + P[1] * 10))) * .5 * ss(.3,.4, P[1]) * ss(.3,.1, P[2]));
      c = mixc(c, dark, ss(.42,.44, P[1]) * ss(.3,.1, P[2]) * .5);
      c = mixc(c, pale, ss(-.2,-.7, n) * ss(.36,.3, P[1]));
      if (P[2] > .38) c = mixc(c, pale, ss(.5,.47, P[1]) * ss(.3,.6, abs(n)) * .7);
      if (P[2] > .462) c = mixc(c, col(0x6e4d48), .8);
      return c;
    },
  },
  .64,
);
// A brown rat along a wall: a mouse twice as long, greyer, with a thick
// scaly tail.
const RAT = scaled(MOUSE, 2.1, {
  paint(P, n, part) {
    if (part === "ear") return col(0x8a706a);
    if (part === "tail" || part === "leg" || part === "hoof") return col(0x6a5c56);
    return mixc(col(0x54473c), col(0x8c8172), ss(-.2,-.7, n));
  },
});

function buildQuad(sp, segs) {
  const G = new Geo();
  const paint = (part) => (P, sx, sy, r) => sp.paint(P, sy, part);
  const fur = (P, sx, sy, r) => [0,0,0, sp.mane ? sp.mane(P, sx, sy) : 0];
  const flare = sp.flare ? (P, sx, sy, r) => {
    const f = sp.flare(P, sy);
    return f ? [0, f * .3,-f, 0] : [0,0,0,0];
  } : null;
  body(G, sp.body, segs > 12 ? 3 : 2, segs, (P, sx, sy, r) => sp.paint(P, sy, "body"), flare ?? fur);
  for (const [i, L] of [sp.fore, sp.fore, sp.hind, sp.hind].entries()) {
    const b = QB.LEG[i];
    leg(G, L, (i % 2 ? 1 : -1) * L.x, [b, b + 1, b + 2], max(6, segs - 10), (P, sx, sy, r) => sp.paint(P, sy, r.t > 2.6 ? "hoof" : "leg"));
  }
  if (sp.ear)
    for (const s of [-1,1]) {
      const E = sp.ear, m = (v) => [v[0] * s, v[1], v[2]];
      ear(G, m(E.at), m(E.dir), m(E.face), E.len, E.wid, skin(s < 0 ? QB.EARL : QB.EARR), (P, sx, sy) => sp.paint(P, sy, "ear"), E.len * .035);
    }
  if (sp.eye) for (const s of [-1,1]) eyeBall(G, [sp.eye.at[0] * s, sp.eye.at[1], sp.eye.at[2]],[sp.eye.axis[0] * s, sp.eye.axis[1], sp.eye.axis[2]], sp.eye.r, skin(QB.HEAD, R.EYE));
  if (sp.tail) line(G, sp.tail, 2,6, { sk: skin(QB.TAIL), paint: (P) => sp.paint(P, 0, "tail") });
  if (sp.antlers === "red") for (const s of [-1,1]) redAntler(G, s);
  if (sp.antlers === "roe") for (const s of [-1,1]) roeAntler(G, s);
  return G;
}
function antlerTine(G, pts, ped) {
  const paint = (P, sx, sy, r) => mixc(col(0x4a3a2b), col(0xd4c9b2), ss(.55,1, r.u));
  line(G, pts, 2,5, { sk: [QB.HEAD, QB.HEAD, 0, R.ANTLER], paint, fur: (P) => [ped[0] - P[0], ped[1] - P[1], ped[2] - P[2],0] });
}
function redAntler(G, s) {
  const m = (p) => [p[0] * s, p[1], p[2], p[3]], ped = [.055 * s, 1.7,.965];
  antlerTine(G, [[.055,1.69,.97,.03],[.09,1.78,.93,.03],[.17,1.98,.84,.025],[.26,2.2,.77,.022],[.32,2.42,.75,.019],[.33,2.58,.79,.017],[.31,2.77,.87,.006]].map(m), ped);
  antlerTine(G, [[.075,1.75,.95,.018],[.1,1.8,1.08,.015],[.12,1.86,1.2,.009],[.13,1.93,1.26,.003]].map(m), ped);
  antlerTine(G, [[.1,1.82,.92,.015],[.13,1.88,1.05,.012],[.15,1.95,1.15,.003]].map(m), ped);
  antlerTine(G, [[.25,2.17,.78,.015],[.28,2.25,.9,.012],[.3,2.34,1.0,.003]].map(m), ped);
  antlerTine(G, [[.33,2.56,.79,.013],[.38,2.68,.73,.009],[.4,2.76,.7,.003]].map(m), ped);
  antlerTine(G, [[.32,2.58,.8,.012],[.26,2.7,.74,.008],[.24,2.74,.71,.003]].map(m), ped);
}
function roeAntler(G, s) {
  const m = (p) => [p[0] * s, p[1], p[2], p[3]], ped = [.025 * s, 1.07,.545];
  antlerTine(G, [[.025,1.065,.545,.014],[.03,1.13,.54,.012],[.035,1.21,.53,.009],[.04,1.28,.52,.004]].map(m), ped);
  antlerTine(G, [[.031,1.15,.54,.008],[.036,1.18,.59,.003]].map(m), ped);
  antlerTine(G, [[.036,1.22,.53,.007],[.038,1.24,.49,.003]].map(m), ped);
}

function wing(G, side, fold, open, chord, nu, paint, region = R.WING, bones) {
  const rows = [];
  for (let k = 0; k <= nu; k++) {
    const u = k / nu, row = [];
    for (let j = 0; j <= 4; j++) {
      const v = j / 4, sk = u < .3 ? [bones[0], bones[0],0, region] : u < .62 ? [bones[0], bones[1], ss(.3,.45, u), region] : [bones[1], bones[2], ss(.62,.75, u), region];
      for (const face of [1,-1]) {
        const F = fold(u, v, face), O = open(u, v, face);
        const P = [F[0] * side, F[1], F[2]], Pc = [O[0] * side, O[1], O[2]];
        row.push(G.vert(P, paint(u, v, face), sk, [Pc[0] - P[0], Pc[1] - P[1], Pc[2] - P[2],0]));
      }
    }
    rows.push(row);
  }
  for (let k = 0; k < nu; k++)
    for (let j = 0; j < 4; j++)
      for (const f of [0,1]) {
        const a = rows[k][j * 2 + f], b = rows[k][(j + 1) * 2 + f], c = rows[k + 1][j * 2 + f], d = rows[k + 1][(j + 1) * 2 + f];
        (f === 0) === (side > 0) ? G.i.push(a, c, b, b, c, d) : G.i.push(a, b, c, b, d, c);
      }
}
function buildOwl() {
  const G = new Geo(), up = [0,1,0];
  const plum = col(0x664b34), pale = col(0x8c7356), face = col(0x988263);
  const rings = [[.03,-.03,.025,.025,.025,1],[.07,-.01,.058,.055,.058,1],[.13,0,.074,.064,.07,1],[.2,.005,.078,.066,.072,1],[.26,0,.07,.062,.062,1],[.3,0,.068,.06,.056,2],[.345,0,.072,.062,.05,2],[.39,0,.07,.06,.044,2],[.43,-.005,.055,.05,.034,2],[.455,-.01,.026,.026,.018,2]];
  tube(G, rings.map(([y, z, a, bb, bf, b], i) => ({ c: [0, y, z], X: [-1,0,0], U: [0,0,1], a, b: bf, b2: bb, n: 2.2, sk: [b === 2 && i === 5 ? 1 : b, b, i === 5 ? .5 : 0, R.FUR], paint: (P, sx, sy) => {
    if (P[1] > .3 && sy > .2) {
      const d = len(P[0] * (abs(P[0]) < .028 ? 1.4 : 1), P[1] - .385);
      return d > .058 ? col(0x3e2c1e) : mixc(face, col(0x8f7556), ss(.02,.06, d));
    }
    return sy > .3 && P[1] < .3 ? mixc(pale, col(0x5a4029), abs(sin(P[1] * 160 + P[0] * 40)) > .85 ? .6 : 0) : plum;
  } })), 12);
  for (const s of [-1,1]) eyeBall(G, [.026 * s, .392,.043],[.25 * s, 0,1],.012,[2,2,0, R.EYE]);
  line(G, [[0,.372,.046,.007],[0,.36,.057,.005],[0,.345,.055,.001]],1,5, { sk: [2,2,0, R.BARE], paint: () => col(0xb8a676) });
  line(G, [[0,.07,-.06,.03],[0,.0,-.1,.045],[0,-.07,-.13,.045]],2,6, { sk: [3,3,0, R.FUR], flat: 1.2, paint: () => plum, xr: [1,0,0], n: 2 });
  for (const s of [-1,1]) line(G, [[.025 * s, .05,.03,.012],[.025 * s, .0,.04,.01],[.025 * s, -.01,.06,.006]],1,5, { sk: [10,10,0, R.FUR], paint: () => pale });
  for (const s of [-1,1])
    wing(G, s, (u, v, f) => [.074 + .006 * f + .01 * sin(PI * v), .29 - .24 * u - .07 * v, -.03 - .05 * u + .02 * v - .015 * sin(PI * u)], (u, v, f) => [.068 + .38 * u, .29 - (.2 - .07 * u * u) * v + .04 * u * (1 - u) + (u > .8 ? -.08 * (u - .8) * v : 0), -.01 + .004 * f - .03 * sin(PI * v) * (1 - u)],.2,6, (u, v, f) => (f > 0 ? mixc(plum, col(0x4d3826), v > .6 ? .4 : 0) : pale), R.WING, s < 0 ? [4,5,6] : [7,8,9]);
  return G;
}
// a feral pigeon, 32 cm from bill to tail, standing 15 cm; a herring gull is
// the same bird at 1.8 times the size (render), white below, grey above,
// black wing tips, a yellow bill and pink legs
const PIGEON = { head: 0x4b505b, neck: 0x50605a, body: 0x6b7079, breast: 0x786c72, back: 0x767c86, bar: 0x2a2b2e, tip: 0x37393d, tail: 0x666b74, tailTip: 0x2c2d30, bill: 0x3b3431, legs: 0x9e4b50 };
const GULL = { head: 0xe8e8e4, neck: 0xe8e8e4, body: 0xe4e4e0, breast: 0xeaeae6, back: 0x98a0a6, bar: null, tip: 0x1b1c1e, tail: 0xe8e8e4, tailTip: null, bill: 0xd6ad38, legs: 0xc99a8c };
function buildPigeon(C = PIGEON) {
  const G = new Geo();
  // the body an egg tipped up at the breast, a short neck, a round head (z forward, the feet at the origin)
  const rings = [[-.09,.1,.018,.014,.012],[-.06,.11,.038,.03,.028],[-.02,.12,.048,.042,.04],[.02,.13,.05,.045,.047],[.055,.14,.042,.04,.042],[.075,.162,.028,.028,.03],[.09,.185,.02,.02,.02],[.105,.2,.021,.02,.019],[.12,.2,.018,.017,.015],[.13,.198,.01,.01,.009]];
  const skin = [[1,1,0],[1,1,0],[1,1,0],[1,1,0],[1,1,0],[1,2,.3],[1,2,.75],[2,2,0],[2,2,0],[2,2,0]];
  const paint = (P, sx, sy) => {
    if (P[2] > .095) return col(C.head);
    if (P[2] > .065) return mixc(col(C.neck), col(C.head), ss(.08,.095, P[2]));
    if (sy < -.15) return mixc(col(C.breast), col(C.body), ss(0,-.06, P[2]));
    return sy > .45 ? col(C.back) : col(C.body);
  };
  tube(G, rings.map(([z, y, a, bu, bd], i) => ({ c: [0, y, z], X: [1,0,0], U: [0,1,0], a, b: bu, b2: bd, n: 2.2, sk: [...skin[i], R.FUR], paint })), 12);
  line(G, [[0,.199,.128,.006],[0,.196,.142,.004],[0,.192,.152,.0015]],1,5, { sk: [2,2,0, R.BARE], paint: () => col(C.bill) });
  // the tail: a fan a centimetre thick
  line(G, [[0,.1,-.075,.008],[0,.093,-.13,.009],[0,.086,-.19,.009]],2,6, { sk: [3,3,0, R.FUR], flat: 4.5, xr: [1,0,0], paint: (P) => (C.tailTip ? mixc(col(C.tail), col(C.tailTip), ss(-.16,-.175, P[2])) : col(C.tail)) });
  // the bird sits 2.5 cm lower than drawn, on legs that show 3 to 4 cm below the feathers
  for (let v = 0; v < G.p.length / 3; v++) G.p[v * 3 + 1] -= .025;
  // legs and toes (the feet bone: tucked back in flight)
  for (const s of [-1,1]) {
    const x = .019 * s;
    line(G, [[x,.068,.015,.006],[x * 1.05,.035,.022,.0045],[x * 1.1,.005,.02,.0035]],1,5, { sk: [10,10,0, R.BARE], paint: () => col(C.legs) });
    line(G, [[x * 1.1,.004,-.008,.0025],[x * 1.1,.004,.02,.003],[x * 1.1,.003,.05,.0022]],1,4, { sk: [10,10,0, R.BARE], paint: () => col(C.legs) });
  }
  // folded, each wing hugs its flank from the shoulder to a tip over the tail; open, it spans 37 cm
  for (const s of [-1,1])
    wing(
      G,
      s,
      (u, v, f) => [(.054 - .03 * u * u) * (.82 + .18 * sin(PI * v)) + .003 * f, .143 - .045 * u - v * (.055 - .015 * u) * (1 - .5 * u), .05 - .235 * u - .02 * v],
      (u, v, f) => [.05 + .32 * u, .105 + .003 * f + .03 * u * (1 - u), .07 - (.13 - .06 * u) * v - .08 * u * u],
      .13,
      6,
      (u, v, f) => (u > .72 ? col(C.tip) : C.bar && f > 0 && ((u > .34 && u < .4) || (u > .48 && u < .54)) ? col(C.bar) : f > 0 ? col(C.back) : col(C.body)),
      R.WING,
      s < 0 ? [4,5,6] : [7,8,9],
    );
  return G;
}
function buildBat() {
  const G = new Geo(), fur = col(0x3a2d24), mem = col(0x271f1a);
  line(G, [[0,0,-.035,.006],[0,0,-.01,.011],[0,.002,.015,.01],[0,.004,.03,.006]],1,6, { sk: [1,1,0, R.FUR], paint: () => fur });
  for (const s of [-1,1]) {
    line(G, [[.004 * s, .006,.026,.003],[.007 * s, .016,.022,.0015]],1,4, { sk: [2,2,0, R.FUR], paint: () => fur });
    wing(G, s, (u, v) => [.01 + .03 * u, .0,.01 - .02 * v], (u, v, f) => [.01 + .12 * u, .0015 * f + .01 * sin(PI * u), .012 - (.05 - .02 * u) * v + .008 * sin(PI * u * 2) * v],.05,4, () => mem, 7, s < 0 ? [4,5,6] : [7,8,9]);
  }
  return G;
}

const SKIN_GLSL = /* glsl */ `
uniform vec4 uInst[${MAXI * STRIDE}];
uniform vec4 uBone[24];
uniform vec4 uBoneAx[24];
attribute vec4 aSkin; attribute vec4 aFur;
varying vec3 vFaRest; varying float vFaRegion; varying vec3 vFaTint;
float faP(int i, float s) { if (s < 0.0) return 0.0; int k = int(s + 0.5); return uInst[i + 2 + k / 4][k - (k / 4) * 4]; }
mat3 faRot(float p, float y, float r) {
  float cp = cos(p), sp = sin(p), cy = cos(y), sy = sin(y), cr = cos(r), sr = sin(r);
  return mat3(cy, 0.0,-sy, 0.0,1.0,0.0, sy, 0.0, cy) * mat3(1.0,0.0,0.0,0.0, cp, sp, 0.0,-sp, cp) * mat3(cr, sr, 0.0,-sr, cr, 0.0,0.0,0.0,1.0);
}
vec3 faChain(int b, int i, vec3 p, inout vec3 n) {
  for (int k = 0; k < 6; k++) {
    if (b <= 0) break;
    vec4 o = uBone[b], a = uBoneAx[b];
    mat3 R = faRot(faP(i, a.x), faP(i, a.y), faP(i, a.z));
    p = o.xyz + R * (p - o.xyz);
    n = R * n;
    b = int(o.w + 0.5);
  }
  return p;
}
vec3 faPos; vec3 faNrm;
void faSkin() {
  int i = gl_InstanceID * ${STRIDE};
  vec4 I0 = uInst[i], I1 = uInst[i + 1];
  float m = abs(aSkin.w - 3.0) < 0.5 ? 1.0 - I1.w : faP(i, 23.0);
  vec3 p = position + aFur.xyz * m + normal * (aFur.w * I1.w);
  vec3 na = normal, nb = normal;
  vec3 pa = faChain(int(aSkin.x + 0.5), i, p, na);
  vec3 pb = faChain(int(aSkin.y + 0.5), i, p, nb);
  mat3 R = faRot(I1.x, I0.w, I1.y);
  faPos = I0.xyz + R * (mix(pa, pb, aSkin.z) * I1.z);
  faNrm = R * normalize(mix(na, nb, aSkin.z));
  vFaRest = position; vFaRegion = aSkin.w;
  vFaTint = faP(i, 22.0) * mix(vec3(1.0), vec3(1.5,0.98,0.62), faP(i, 26.0));
}`;
const FUR_GLSL = /* glsl */ `
float faRough = 0.82;
{
  float fp = max(length(dFdx(vFaRest)), length(dFdy(vFaRest)));
  bool fur = vFaRegion < 0.5 || vFaRegion > 4.5;
  diffuseColor.rgb *= vFaTint;
  if (fur) {
    float k = smoothstep(2.0 * fp, 6.0 * fp, 0.012);
    float hair = fv_noise3(vFaRest * vec3(260.0,60.0,260.0));
    float clump = fv_noise3(vFaRest * 22.0 + 3.0);
    diffuseColor.rgb *= mix(1.0,0.78 + 0.44 * hair, 0.6 * k) * mix(1.0,0.86 + 0.28 * clump, smoothstep(2.0 * fp, 6.0 * fp, 0.06));
    float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0,1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.7 + 0.05,0.45 * pow(1.0 - ndv, 3.0));
  }
  faRough = vFaRegion < 0.5 ? 0.85 : vFaRegion < 1.5 ? 0.42 : vFaRegion < 2.5 ? 0.06 : vFaRegion < 3.5 ? 0.55 : 0.78;
}
diffuseColor.rgb = fv_nir(diffuseColor.rgb, uFaBase, uNir);`;

function animalMaterial({ env, uniforms }, U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, metalness: 0, envMap: env, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uInst: U.inst, uBone: U.bone, uBoneAx: U.ax, uFaBase: U.base, uNir: U.nir, uFvNvg: uniforms.uFvNvg ?? { value: 0 } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${SKIN_GLSL}`)
      .replace("#include <beginnormal_vertex>", "faSkin();\nvec3 objectNormal = faNrm;")
      .replace("#include <begin_vertex>", "vec3 transformed = faPos;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vFaRest; varying float vFaRegion; varying vec3 vFaTint; uniform vec3 uFaBase; uniform float uNir;\n${NOISE}\n${NIR_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FUR_GLSL}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = faRough;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n{ float k = vFaRegion < .5 || vFaRegion > 4.5 ? .35 : 1.0; material.specularColor *= k; material.specularColorBlended *= k; material.specularF90 *= k; }");
    withHeightShadow(s, uniforms);
    withHeadset(s, uniforms);
  };
  m.customProgramCacheKey = () => "fv-animal";
  return m;
}
function animalDepth(U) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uInst: U.inst, uBone: U.bone, uBoneAx: U.ax });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${SKIN_GLSL}`).replace("#include <begin_vertex>", "faSkin();\nvec3 transformed = faPos;");
  };
  m.customProgramCacheKey = () => "fv-animal-depth";
  return m;
}
// Eyeshine: the tapetum sends the lamp (uHl*: the headlamp, or the tube's
// illuminator) back in a narrow cone, seen only while the eye faces both; a
// soft spot at least 0.75 px across that keeps a sub-pixel pupil's energy,
// depth-tested, with the headset's two eyes (VR_*).
function eyeMaterial(uniforms, U) {
  return new THREE.ShaderMaterial({
    uniforms: { uEye: U.eye, uEyeKind: U.kind, uTarget: uniforms.uTarget, uHlPos: uniforms.uHlPos, uHlDir: uniforms.uHlDir, uHlI: uniforms.uHlI, uHlCone: uniforms.uHlCone, uFvNvg: uniforms.uFvNvg ?? { value: 0 }, tFvAir: uniforms.tFvAir, uFvProjInv: uniforms.uFvProjInv },
    vertexShader: /* glsl */ `
uniform vec4 uEye[${MAXE * 2}]; uniform vec4 uEyeKind[4]; uniform vec2 uTarget;
uniform vec3 uHlPos; uniform vec3 uHlDir; uniform vec3 uHlI; uniform vec4 uHlCone; uniform float uFvNvg;
varying vec3 vL; varying vec2 vQ;
${VR_VERT}
void main() {
  vec4 A = uEye[gl_InstanceID * 2], B = uEye[gl_InstanceID * 2 + 1];
  vec3 P = A.xyz, l = uHlPos - P, c = cameraPosition - P;
  float dl = length(l), dc = length(c);
  l /= dl; c /= dc;
  float cb = dot(-l, uHlDir), th = acos(clamp(cb, -1.0,1.0));
  // (the hot spot only: an eye shines when the beam is on it, not in the
  // flood round it)
  float beam = exp(-(th * th) / (uHlCone.z * uHlCone.z)) * smoothstep(1.5, 1.0, th / uHlCone.z);
  vec4 K = uEyeKind[int(B.w + 0.5)];
  float obs = acos(clamp(dot(l, c), -1.0,1.0));
  float looks = smoothstep(0.26,0.8, dot(B.xyz, l)) * smoothstep(0.1,0.6, dot(B.xyz, c));
  vec3 lum = uHlI * (beam / (dl * dl)) * K.rgb * (K.a * exp(-(obs * obs) / 0.002) * looks);
  if (uFvNvg > 0.5) lum = vec3(dot(lum, vec3(0.2126,0.7152,0.0722)));
  vec4 mc = viewMatrix * vec4(P + c * 0.012,1.0);
  float r = A.w * projectionMatrix[1][1] * 0.5 * uTarget.y / max(-mc.z, 0.05);
  float sig = max(0.62 * r, 0.75);
  vL = lum * (r * r * 0.5) / (sig * sig);
  float pk = max(vL.r, max(vL.g, vL.b));
  vL *= pk > 1e-6 ? ${EYE_CAP.toFixed(1)} * (1.0 - exp(-pk / ${EYE_CAP.toFixed(1)})) / pk : 1.0;
  vQ = position.xy * 3.0;
  vec4 clip = projectionMatrix * mc;
  clip.xy += position.xy * 3.0 * sig / (0.5 * uTarget) * clip.w;
  gl_Position = max(vL.r, max(vL.g, vL.b)) < 1e-7 ? vec4(2.0,2.0,2.0,1.0) : clip;
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
varying vec3 vL; varying vec2 vQ;
${VR_FRAG}
void main() {
  gl_FragColor = vec4(vL * exp(-0.5 * dot(vQ, vQ)), 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });
}
const EYE_CAP = 10;
const EYE_KINDS = [[.78,.94,1.0,52000],[.86,1.0,.5,60000],[1.0,.42,.16,600],[1.0,.6,.35,50]];

/** The ground a foot stands on, from a mesh laid as a grid of `cell` over
 *  `bounds` (a scene's own terrain mesh): what the eye sees, not the formula
 *  it was made from, so no hoof sinks into a triangle or floats over one. */
export function meshGround(mesh, bounds) {
  const p = mesh?.geometry?.attributes?.position?.array;
  if (!p) return null;
  const B = bounds, cell = p[3] - p[0], nx = round((B.x1 - B.x0) / cell), nz = round((B.z1 - B.z0) / cell);
  return (x, z) => {
    const fx = clamp((x - B.x0) / cell, 0, nx - 1e-6), fz = clamp((z - B.z0) / cell, 0, nz - 1e-6);
    const i = floor(fx), j = floor(fz), u = fx - i, v = fz - j, a = j * (nx + 1) + i, c = a + nx + 1;
    const ya = p[a * 3 + 1], yb = p[a * 3 + 4], yc = p[c * 3 + 1], yd = p[c * 3 + 4];
    if (abs(ya - yd) < abs(yb - yc)) return u > v ? ya + (yb - ya) * u + (yd - yb) * v : ya + (yc - ya) * v + (yd - yc) * u;
    return u + v < 1 ? ya + (yb - ya) * u + (yc - ya) * v : yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
  };
}
// what they walk round: trunks as circles, solids as turned boxes, in cells of 4 m
function obstacles(trees, solids, B) {
  const cs = 4, nx = ceil((B.x1 - B.x0) / cs), nz = ceil((B.z1 - B.z0) / cs);
  const cells = Array.from({ length: nx * nz }, () => []);
  const add = (o, r) => {
    for (let j = max(0, floor((o.z - r - B.z0) / cs)); j <= min(nz - 1, floor((o.z + r - B.z0) / cs)); j++)
      for (let i = max(0, floor((o.x - r - B.x0) / cs)); i <= min(nx - 1, floor((o.x + r - B.x0) / cs)); i++) cells[j * nx + i].push(o);
  };
  for (const t of trees) add({ box: false, x: t.x, z: t.z, hx: 0, hz: 0, c: 1, s: 0, r: t.r * 1.25 + .06 }, t.r + 2.5);
  for (const s of solids) add({ box: true, x: s.cx, z: s.cz, hx: s.hx, hz: s.hz, c: cos(s.ry || 0), s: sin(s.ry || 0), r: len(s.hx, s.hz) }, len(s.hx, s.hz) + 2.5);
  const none = [];
  return (x, z) => {
    const i = floor((x - B.x0) / cs), j = floor((z - B.z0) / cs);
    return i < 0 || j < 0 || i >= nx || j >= nz ? none : cells[j * nx + i];
  };
}

/** A perch on a real branch of a tree `t` ({ x, z, r }) standing on ground
 *  `gy`, lo to hi metres up: rays down through `meshes` (the bark) in rings
 *  round the trunk; facing `face` ([x, z]) where it can. Without a branch
 *  there, a point against the trunk. Returns { x, y, z, a, branch }. */
export function perchOn(meshes, t, gy, lo = 6, hi = 12, face = null) {
  const tri = [];
  for (const mesh of meshes ?? []) {
    const p = mesh.geometry.attributes.position.array, idx = mesh.geometry.index?.array;
    if (!idx) continue;
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
      const cx = (p[a] + p[b] + p[c]) / 3, cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      if (abs(cx - t.x) < 1.4 && abs(cz - t.z) < 1.4 && cy > gy + lo - 1 && cy < gy + hi + 2) tri.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]);
    }
  }
  let best = null;
  for (let ring = 0; ring < 3; ring++)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + ring * .4, rr = t.r * .8 + .25 + ring * .25, x = t.x + sin(a) * rr, z = t.z + cos(a) * rr;
      const hits = [];
      for (let q = 0; q < tri.length; q += 9) {
        const ax = tri[q], ay = tri[q + 1], az = tri[q + 2], e1x = tri[q + 3] - ax, e1y = tri[q + 4] - ay, e1z = tri[q + 5] - az, e2x = tri[q + 6] - ax, e2y = tri[q + 7] - ay, e2z = tri[q + 8] - az;
        const det = e1x * e2z - e1z * e2x;
        if (abs(det) < 1e-9) continue;
        const px = x - ax, pz = z - az, u = (px * e2z - pz * e2x) / det, v = (e1x * pz - e1z * px) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        hits.push(ay + u * e1y + v * e2y);
      }
      hits.sort((p, q) => q - p);
      for (let h = 0; h < hits.length; h++) {
        const y = hits[h] - gy;
        if (y < lo || y > hi || (h > 0 && hits[h - 1] - hits[h] < .5)) continue;
        const score = -rr + (face ? .6 * (sin(a) * face[0] + cos(a) * face[1]) : 0) + y * .02;
        if (!best || score > best.score) best = { x, y: hits[h], z, a, score, branch: true };
        break;
      }
    }
  if (!best) {
    const a = face ? atan2(face[0], face[1]) : 0;
    best = { x: t.x + sin(a) * (t.r * .85 + .12), y: gy + (lo + hi) / 2, z: t.z + cos(a) * (t.r * .85 + .12), a, branch: false };
  }
  best.tree = t;
  return best;
}

// a pass that draws the scene in one material of its own (vr.js's depth for
// the air) would draw them unposed at the origin: not drawn there at all
function overrideless(mesh) {
  let n = -1;
  mesh.onBeforeRender = (r, sc, c, geo, mat) => {
    n = mat === mesh.material ? -1 : geo.instanceCount;
    if (n >= 0) geo.instanceCount = 0;
  };
  mesh.onAfterRender = (r, sc, c, geo) => {
    if (n >= 0) geo.instanceCount = n;
  };
}


// What each kind is and how it behaves. A herd's members: [role, scale,
// antlers (1) or none, tint, how much redder]. leader: which member leads a
// flight (a red deer hind; the stag follows). flee: the sounds of a flight,
// [seconds after it starts, call, jitter]. calls: the soundscape's calls this
// kind makes, which member makes it (a role, "any", or a member's number) and
// how long it holds its head up to make it (act). beh: when it looks up
// (alert, m), when it runs (flee; beam: sooner in the walker's beam), its
// speeds and its size on the ground.
export const KINDS = {
  red: { sp: RED, segs: 14, nir: .56, base: 0x62503f, beh: { alert: 60, flee: 40, beam: 50, walk: 1.1, run: 10.5, acc: 7, spacing: 3.2, r: .34, len: 1.7 },
    members: [["stag", 1,1,.92,0],["hind", .88,0,1.06,.06],["hind", .86,0,1.02,.08],["hind", .9,0,1.1,.04],["hind", .85,0,1.0,.07],["calf", .67,0,1.08,.1]],
    leader: 1, flee: [[.15,"crash"],[2.3,"crash"]], calls: { stag: { who: "stag", act: 6 } }, flick: true },
  roe: { sp: ROE, segs: 13, nir: .56, base: 0x5f5144, beh: { alert: 55, flee: 36, beam: 48, walk: .9, run: 9.5, acc: 8, spacing: 2.4, r: .22, len: .95 },
    members: [["buck", 1,1,1,0],["doe", .95,0,1.06,.03],["doe", .93,0,1.03,.05]],
    flee: [[.1,"roe-bark",.4],[1.4,"roe-bark",.4],[2.9,"roe-bark",.4],[4.6,"roe-bark",.4]], bound: true, runHead: .1 },
  boar: { sp: BOAR, segs: 13, nir: .42, base: 0x3a322b, beh: { alert: 40, flee: 25, beam: 32, walk: .8, run: 6.5, acc: 8, spacing: 1.6, r: .27, len: 1.2 },
    members: [["sow", 1,0,1,0],["young", .63,0,1.1,.85],["young", .6,0,1.05,.95],["young", .62,0,1.15,.8],["young", .58,0,1.0,.9]],
    flee: [[.1,"boar-flee"]], calls: { boar: { who: "any" } }, roots: true, walkNeck: .1, tail: { run: 1.7 } },
  fox: { sp: FOX, segs: 12, nir: .58, base: 0x97552e, beh: { alert: 35, flee: 20, beam: 30, walk: 2.4, run: 6.2, acc: 9, spacing: 1, r: .13, len: .6 },
    members: [["fox", 1,0,1,0]], calls: { fox: { who: 0, act: 3 } }, roam: [4, 14], gallopAt: 3.4, tail: { run: -.2 }, swing: true, light: true },
  cat: { sp: CAT, segs: 12, nir: .5, base: 0x6b5f52, beh: { alert: 14, flee: 6, beam: 11, walk: .7, run: 5, acc: 10, spacing: .8, r: .085, len: .42 },
    members: [["cat", 1,0,1,0]], calls: { cat: { who: 0, act: 2 } }, roam: [1.5, 6], gallopAt: 2.6, tail: { rest: .15, walk: .95, alert: .55, run: .35 }, light: true },
};
// the small ones that only run across when a call asks (scurry) and the birds
const SMALL = { mouse: { sp: MOUSE, segs: 8, nir: .45, base: 0x6b5444, stride: .35 }, rat: { sp: RAT, segs: 9, nir: .45, base: 0x54473c, stride: .45 } };

/**
 * Build the animals of a place. ctx: buildPlace's ({ scene, uniforms, env }),
 * spec (references/modules.md):
 *   walk     { path, duration }: the page's own walk (scene.js PATH,
 *            PLACE.duration), which a captured frame replays to its clock
 *   bounds   { x0, x1, z0, z1 }: where they may go (default: WORLD.ground)
 *   ground   (x, z) => y under a foot (default 0; meshGround for a terrain mesh)
 *   solids   what they walk round (kit.js solids); trees [{ x, z, r }] too
 *   keepOut  (x, z) => [nx, nz, depth] or null: water, a road: out along n
 *   herds    [{ kind, at: [x, z], r, members?, stand?: { role, at: [x, z] },
 *              keep?: (x, z) => bool, fleeBias?: [x, z] }]
 *   owls     [{ perches: [{ x, y, z, a }], calls: { name: seconds to the hoot } }]
 *   roosts   [{ kind: "pigeon" | "gull", perches: [{ x, y, z, a }], flush?: m, call? }]
 *   bats     [{ at: [x, z], y, rx, rz }]
 *   scurry   { kind: "mouse" | "rat", call, clear?: (x, z) => bool }
 *   steps    a call made under a hoof on the move 12-30 m off (a twig, a can)
 * Returns { update, callFrom, meshes, where, facts }: the scene's update
 * calls update(frame) and hands callFrom to the soundscape (buildPlace's
 * return value: callFrom).
 */
export async function buildAnimals(ctx, spec = {}) {
  const t0 = performance.now();
  const { scene, uniforms } = ctx;
  const g0 = WORLD.ground, B = spec.bounds ?? { x0: g0.x0, x1: g0.x0 + g0.w, z0: g0.z0, z1: g0.z0 + g0.d };
  const trees = spec.trees ?? [];
  const ground = spec.ground ?? (() => 0);
  const keepOut = spec.keepOut ?? null;
  const blocked = obstacles(trees, spec.solids ?? [], B);
  const seed0 = hash(BRIEF.seed + " animals");
  const path = spec.walk?.path ?? null, DUR = spec.walk?.duration ?? 24;

  const kinds = {};
  const groups = [];
  const kind = (name, G, rig, sp, nir, base, shadow, more = {}) => {
    if (kinds[name]) return kinds[name];
    const geo = G.geometry();
    const U = { inst: { value: new Float32Array(MAXI * STRIDE * 4) }, bone: { value: new Float32Array(96) }, ax: { value: new Float32Array(96) }, base: { value: new THREE.Vector3(...col(base)) }, nir: { value: nir } };
    for (let b = 0; b < rig.piv.length; b++) {
      U.bone.value.set([...rig.piv[b], rig.parent[b]], b * 4);
      U.ax.value.set([...rig.ax[b],0], b * 4);
    }
    const mesh = new THREE.Mesh(geo, animalMaterial(ctx, U));
    mesh.name = `animals-${name}`;
    mesh.frustumCulled = false;
    mesh.castShadow = !!shadow;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = animalDepth(U);
    overrideless(mesh);
    // (they walk through nothing and the walker through none of them; the line
    // sketch leaves out what moves on its own)
    mesh.userData.passable = true;
    mesh.userData.moves = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return (kinds[name] = { name, mesh, geo, U, rig, sp, n: 0, tris: G.tris, list: [], ...more });
  };
  const quadRig = (sp) => {
    const piv = [[0,0,0], sp.piv[1], sp.piv[2], sp.piv[3], sp.piv[4], sp.piv[5],[-sp.ear.at[0], sp.ear.at[1], sp.ear.at[2]], sp.ear.at, sp.piv[8]];
    for (const [i, L] of [sp.fore, sp.fore, sp.hind, sp.hind].entries()) {
      const x = (i % 2 ? 1 : -1) * L.x;
      for (let k = 0; k < 3; k++) piv.push([x, L.j[k][1], L.j[k][0]]);
    }
    return { piv, parent: Q_PARENT, ax: Q_AX };
  };
  const quad = (name, D) => kinds[name] ?? kind(name, buildQuad(D.sp, D.segs), quadRig(D.sp), D.sp, D.nir, D.base, D.shadow ?? D.sp.hgt > .2, D);
  const birdRig = (piv, upright) => ({ piv, parent: B_PARENT, ax: birdAx(upright) });
  const owlPiv = [[0,0,0],[0,.1,0],[0,.3,0],[0,.07,-.06],[-.072,.29,-.01],[-.22,.29,-.01],[-.35,.28,-.01],[.072,.29,-.01],[.22,.29,-.01],[.35,.28,-.01],[0,.05,.03]];
  const pigPiv = [[0,0,0],[0,.095,0],[0,.14,.08],[0,.075,-.075],[-.045,.13,.05],[-.16,.115,.04],[-.27,.115,.0],[.045,.13,.05],[.16,.115,.04],[.27,.115,.0],[0,.065,.015]];
  const batPiv = [[0,0,0],[0,0,0],[0,.003,.02],[0,0,-.03],[-.01,0,.01],[-.05,0,.01],[-.09,0,.0],[.01,0,.01],[.05,0,.01],[.09,0,.0],[0,0,0]];
  const BIRD = {
    owl: () => kinds.owl ?? kind("owl", buildOwl(), birdRig(owlPiv, true), null, .5, 0x664b34, false),
    pigeon: () => kinds.pigeon ?? kind("pigeon", buildPigeon(PIGEON), birdRig(pigPiv, false), null, .5, 0x5d6169, false, { size: 1 }),
    gull: () => kinds.gull ?? kind("gull", buildPigeon(GULL), birdRig(pigPiv, false), null, .62, 0xe6e6e1, false, { size: 1.8 }),
    bat: () => kinds.bat ?? kind("bat", buildBat(), birdRig(batPiv, false), null, .3, 0x3a2d24, false),
  };
  const eyeU = { eye: { value: new Float32Array(MAXE * 8) }, kind: { value: new Float32Array(EYE_KINDS.flat().map((v, i) => (i % 4 === 3 ? v * (Number(Q.get("eyegain")) || 1) : v))) } };
  const eyeGeo = new THREE.InstancedBufferGeometry();
  eyeGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  eyeGeo.setIndex([0,1,2,0,2,3]);
  eyeGeo.instanceCount = 0;
  const eyeMesh = new THREE.Mesh(eyeGeo, eyeMaterial(uniforms, eyeU));
  Object.assign(eyeMesh, { name: "animals-eyeshine", frustumCulled: false, matrixAutoUpdate: false, renderOrder: 5 });
  eyeMesh.userData.passable = true;
  eyeMesh.userData.moves = true;
  overrideless(eyeMesh);
  scene.add(eyeMesh);

  // the herds
  const A = [];
  const W = { x: 0, z: 0, y: 0, hx: 0, hz: -1, lamp: true, nvg: false, ok: false };
  const S_ = { X: 0, Z: 1, HD: 2, PH: 3, V: 4, NK: 5, HP: 6, YW: 7, EL: 8, ER: 9, TL: 10, FL: 11, JW: 12, LK: 13 };
  const NS = 14;
  for (const [n, h] of (spec.herds ?? []).entries()) {
    const D = KINDS[h.kind];
    if (!D) throw new Error(`animals: no kind "${h.kind}" (${Object.keys(KINDS).join(", ")})`);
    const K = quad(h.kind, D), name = `${h.kind}-${n}`;
    const g = { name, kind: h.kind, D, K, home: { x: h.at[0], z: h.at[1], r: h.r ?? 8 }, beh: { ...D.beh, ...h.beh }, stand: h.stand ?? null, keep: h.keep ?? null, bias: h.fleeBias ?? null, seed: seed0 ^ hash(name), mode: 0, timer: 0, cool: 0, hold: 0, cx: h.at[0], cz: h.at[1], fx: 0, fz: -1, leader: null, members: [], cues: [], flees: 0, alerts: 0 };
    for (const [role, scale, flag, tint, red] of h.members ?? D.members) {
      const a = { g, K, sp: K.sp, role, scale, flag, tint, red, S: new Float64Array(NS), P: new Float64Array(NS), seed: seed0 ^ hash(name + A.length), gx: 0, gz: 0, gt: 0, look: 0, flick: 0, act: 0, actEnd: -1, ox: 0, oz: 0, vis: false };
      g.members.push(a);
      A.push(a);
      K.n++;
    }
    groups.push(g);
  }
  const leaderOf = (g) => g.members[min(g.D.leader ?? 0, g.members.length - 1)];
  // where the head goes down to graze: the neck and head angles that put the muzzle on the ground
  for (const K of Object.values(kinds)) {
    if (!K.sp || K.sp.graze) continue;
    const pose = new Float64Array(28), sp = K.sp, tip = sp.body[sp.body.length - 1];
    let best = 9;
    for (let a = 0; a <= 1.8; a += .05)
      for (let b = -.2; b <= 1.4; b += .05) {
        (pose[2] = a), (pose[4] = b);
        const p = chain(K.rig, pose, QB.HEAD, [0, tip[3], tip[2]]);
        const e = abs(p[1] - .025) + abs(p[2] - sp.fore.j[3][0] - sp.hgt * .32) * .3 + abs(b - .6) * .05;
        if (e < best) (best = e), (sp.graze = [a, b]);
      }
  }
  const small = spec.scurry ? quad(spec.scurry.kind ?? "mouse", SMALL[spec.scurry.kind ?? "mouse"]) : null;
  for (const sp of [...Object.values(kinds).map((K) => K.sp), small?.sp])
    if (sp?.fore && !sp.fore.l1)
      for (const L of [sp.fore, sp.hind]) {
        const [p, m, f, t] = L.j, ang = (a, b) => atan2(b[0] - a[0],-(b[1] - a[1]));
        Object.assign(L, { l1: len(m[0] - p[0], m[1] - p[1]), l2: len(f[0] - m[0], f[1] - m[1]), l3: len(t[0] - f[0], t[1] - f[1]), a1: ang(p, m), a2: ang(m, f), a3: ang(f, t) });
      }

  // owls on their perches, roosting pigeons or gulls, bats, the small ones
  const owls = (spec.owls ?? []).map((o, i) => {
    const K = BIRD.owl();
    K.n++;
    return { K, i, calls: o.calls ?? {}, perches: o.perches.map((p) => ({ a: 0, ...p })), at: 0, mode: 0, t: 0, fly: null, seed: seed0 ^ hash("owl" + i), hoot: -1, look: 0, lastFlush: -99, S: new Float64Array(8), P: new Float64Array(8) };
  });
  const roosts = (spec.roosts ?? []).map((r, i) => {
    const K = BIRD[r.kind ?? "pigeon"]();
    const ps = r.perches.map((p) => ({ a: 0, ...p }));
    const c = ps.reduce((s, p) => [s[0] + p.x / ps.length, s[1] + p.y / ps.length, s[2] + p.z / ps.length], [0,0,0]);
    return { K, ps, c, flush: r.flush ?? 10, call: r.call ?? r.kind ?? "pigeon", mode: 0, at: -99, seed: seed0 ^ hash("roost" + i) };
  });
  const pigeons = [];
  for (const r of roosts) for (let k = 0; k < r.ps.length; k++) pigeons.push({ r, k, p: r.ps[k], dx: 0, dz: 0, delay: 0 }), r.K.n++;
  const bats = (spec.bats ?? []).map((b, i) => ({ ...b, i }));
  if (bats.length) BIRD.bat().n = bats.length;
  const mice = small ? [{ on: false, t0: 0, x: 0, z: 0, h: 0 }, { on: false, t0: 0, x: 0, z: 0, h: 0 }] : [];
  if (small) small.n = mice.length;
  let mouseNext = 0;

  const S = S_;
  function reset() {
    for (const g of groups) {
      g.seed = seed0 ^ hash(g.name);
      Object.assign(g, { mode: 0, back: 0, timer: 0, cool: 0, hold: 0, cx: g.home.x, cz: g.home.z, cues: [], flees: 0, alerts: 0, fled: -99, awayEnd: 0, fx: 0, fz: -1, leader: leaderOf(g) });
      for (const [k, a] of g.members.entries()) {
        a.seed = seed0 ^ hash(g.name + k);
        const ang = rnd(a) * TAU, d = sqrt(rnd(a)) * g.home.r * .7;
        a.S.fill(0);
        a.S[S.X] = g.home.x + sin(ang) * d;
        a.S[S.Z] = g.home.z + cos(ang) * d;
        a.S[S.HD] = rnd(a) * TAU - PI;
        a.S[S.PH] = rnd(a);
        a.S[S.NK] = a.sp.graze[0];
        a.S[S.HP] = a.sp.graze[1];
        (a.gx = a.sx = a.S[S.X]), (a.gz = a.sz = a.S[S.Z]), (a.gt = rnd(a) * 8), (a.act = 0), (a.actEnd = -1), (a.flick = 0), (a.k = a.want = a.stuck = a.look = 0), (a.side = 1), (a.tx = a.tz = 0);
        settle(a);
        a.P.set(a.S);
      }
    }
    for (const o of owls) {
      o.seed = seed0 ^ hash("owl" + o.i);
      Object.assign(o, { at: 0, mode: 0, t: 70 + rnd(o) * 60, fly: null, hoot: -1, look: 0, lastFlush: -99 });
    }
    for (const r of roosts) Object.assign(r, { mode: 0, at: -99 });
    stats.flushes = stats.pigeonFlushes = 0;
    for (const m of mice) m.on = false;
  }

  function settle(a) {
    const s = a.S, b = a.g.beh, fx = sin(s[S.HD]), fz = cos(s[S.HD]);
    for (let pass = 0; pass < 2; pass++)
      for (let c = -1; c <= 1; c++) {
        const off = c * b.len * .36 * a.scale, r = b.r * a.scale;
        const cx = s[S.X] + fx * off, cz = s[S.Z] + fz * off;
        const os = blocked(cx, cz);
        for (let q = 0; q < os.length; q++) {
          const o = os[q];
          let dx = cx - o.x, dz = cz - o.z;
          if (!o.box) {
            const d = len(dx, dz), m = o.r + r;
            if (d < m && d > 1e-6) (s[S.X] += (dx / d) * (m - d)), (s[S.Z] += (dz / d) * (m - d));
            continue;
          }
          const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c, qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz);
          let ex = lx - qx, ez = lz - qz, d = len(ex, ez);
          if (d >= r) continue;
          if (d < 1e-6) {
            const px = o.hx - abs(lx), pz = o.hz - abs(lz);
            if (px < pz) (ex = sign(lx) || 1), (ez = 0), (d = -px);
            else (ex = 0), (ez = sign(lz) || 1), (d = -pz);
          } else (ex /= d), (ez /= d);
          const push = r - d, wx = ex * o.c + ez * o.s, wz = -ex * o.s + ez * o.c;
          (s[S.X] += wx * push), (s[S.Z] += wz * push);
        }
      }
    // water, a road: out the way the scene says
    const k = keepOut?.(s[S.X], s[S.Z]);
    if (k && k[2] > 0) (s[S.X] += k[0] * k[2]), (s[S.Z] += k[1] * k[2]);
    s[S.X] = clamp(s[S.X], B.x0 + 2, B.x1 - 2);
    s[S.Z] = clamp(s[S.Z], B.z0 + 2, B.z1 - 2);
  }
  function steer(a, tx, tz, vt) {
    const s = a.S, b = a.g.beh;
    const dx = tx - s[S.X], dz = tz - s[S.Z], dist = len(dx, dz);
    let want = dist > .05 ? atan2(dx, dz) : s[S.HD], vd = vt * ss(0, max(.6, vt * .5), dist);
    const fx = sin(s[S.HD]), fz = cos(s[S.HD]), L = (1.2 + s[S.V] * .55) * min(1, a.sp.hgt * a.scale * 2 + .3);
    let turn = 0;
    const os = blocked(s[S.X] + fx * L * .5, s[S.Z] + fz * L * .5);
    for (let q = 0; q < os.length; q++) {
      const o = os[q];
      const ox = o.x - s[S.X], oz = o.z - s[S.Z], along = ox * fx + oz * fz, side = ox * fz - oz * fx, m = o.r + b.r * a.scale + .25;
      if (along > 0 && along < L && abs(side) < m) turn += (side > 0 ? -1 : 1) * (1 - abs(side) / m) * (1 - along / L) * 1.4;
    }
    // turn along water or a road ahead rather than into it
    const k = keepOut?.(s[S.X] + fx * L, s[S.Z] + fz * L);
    if (k && k[2] > -1.5 && k[0] * fx + k[1] * fz < 0) turn += sign(k[0] * fz - k[1] * fx || 1) * .8;
    want += clamp(turn, -1.2,1.2);
    const dh = wrap(want - s[S.HD]), rate = (s[S.V] > 4 ? 1.7 : 2.8) * H;
    s[S.HD] = wrap(s[S.HD] + clamp(dh, -rate, rate));
    if (abs(dh) > 1.3) vd *= .25;
    const acc = (vd > s[S.V] ? b.acc : b.acc * 1.3) * H;
    s[S.V] += clamp(vd - s[S.V],-acc, acc);
    const n = s[S.V] > 5 ? 3 : 1;
    for (let k = 0; k < n; k++) {
      s[S.X] += sin(s[S.HD]) * s[S.V] * (H / n);
      s[S.Z] += cos(s[S.HD]) * s[S.V] * (H / n);
      settle(a);
    }
    s[S.PH] += freq(a, s[S.V]) * H;
    return vd;
  }
  const freq = (a, v) => (v < 3.5 ? .5 + .32 * v : 1.62 + .07 * (v - 3.5)) * sqrt(1.27 / (a.sp.hgt * a.scale)) * ss(.02,.3, v) * (a.K.stride ?? 1);
  const ease = (s, i, v, k) => (s[i] += (v - s[i]) * (1 - exp(-k * H)));


  function dist(a) {
    return len(a.S[S.X] - W.x, a.S[S.Z] - W.z);
  }
  function inBeam(a) {
    if (!W.lamp) return false;
    const dx = a.S[S.X] - W.x, dz = a.S[S.Z] - W.z, d = len(dx, dz);
    return d < 55 && (dx * W.hx + dz * W.hz) / (d * len(W.hx, W.hz) || 1) > cos(.32);
  }
  const cueAt = [0,0,0];
  function cue(name, a, y = 1) {
    if (!live || !frameSound) return;
    stats.cues[name] = (stats.cues[name] ?? 0) + 1;
    const at = cueAt;
    (at[0] = a.S[S.X]), (at[1] = ground(a.S[S.X], a.S[S.Z]) + y * a.scale), (at[2] = a.S[S.Z]);
    frameSound.callAt?.(name, at);
    note("cue " + name, at, W.x, W.y, W.z);
  }

  function flee(g, T, cx, cz) {
    g.mode = 3;
    g.fled = T;
    g.flees++;
    const dx = cx - W.x, dz = cz - W.z, d = len(dx, dz) || 1;
    (g.fx = dx / d + (g.bias?.[0] ?? 0)), (g.fz = dz / d + (g.bias?.[1] ?? 0));
    const n = len(g.fx, g.fz) || 1;
    (g.fx /= n), (g.fz /= n);
    let first = g.members[0];
    for (const q of g.members) if (dist(q) < dist(first)) first = q;
    g.leader = g.D.leader != null ? leaderOf(g) : first;
    for (const [at, name, jitter = 0] of g.D.flee ?? []) g.cues.push(T + at + rnd(g) * jitter, name);
    // (in the order they come)
    const pairs = [];
    for (let k = 0; k < g.cues.length; k += 2) pairs.push([g.cues[k], g.cues[k + 1]]);
    pairs.sort((p, q) => p[0] - q[0]);
    g.cues = pairs.flat();
  }
  function stepGroup(g, T) {
    const b = g.beh, L = g.leader;
    let dmin = 1e9, beam = false, cx = 0, cz = 0;
    for (let na = 0; na < g.members.length; na++) {
      const a = g.members[na];
      const d = dist(a);
      if (d < dmin) dmin = d;
      beam ||= inBeam(a);
      (cx += a.S[S.X]), (cz += a.S[S.Z]);
    }
    (cx /= g.members.length), (cz /= g.members.length);
    const k = calm ? 0 : W.lamp ? 1 : W.nvg ? .8 : .85, kb = beam ? 1.25 : 1;
    g.hold = beam && dmin < b.beam ? g.hold + H : max(0, g.hold - H * .5);
    g.cool = max(0, g.cool - H);
    g.timer -= H;
    if (k > 0 && g.mode !== 3 && (dmin < b.flee * k || (g.hold > 1.4 && dmin < b.beam))) flee(g, T, cx, cz);
    else if (g.mode !== 3 && g.mode !== 2 && k > 0 && g.cool <= 0 && dmin < b.alert * k * kb) {
      g.back = g.mode === 4 ? 5 : g.mode;
      g.mode = 2;
      g.alerts++;
      g.timer = 2.5 + rnd(g) * 3.5;
    } else if (g.mode === 2) {
      if (g.timer <= 0) (g.mode = g.back), (g.cool = 8 + rnd(g) * 8);
    } else if (g.mode === 3) {
      if (T - g.fled > 3 && (dist(L) > b.flee + 25 || T - g.fled > 25)) (g.mode = 4), (g.timer = 4 + rnd(g) * 6), (g.awayEnd = T + 80 + rnd(g) * 70);
    } else if (g.mode === 4) {
      if (g.timer <= 0) (g.mode = 5), (g.cx = cx), (g.cz = cz);
    } else if (g.mode === 5) {
      if (T > g.awayEnd) g.mode = 6;
    } else if (g.mode === 6) {
      if (len(cx - g.home.x, cz - g.home.z) < g.home.r * .6) (g.mode = 0), (g.cx = g.home.x), (g.cz = g.home.z);
    }
    if (g.mode === 0 && g.timer <= 0) {
      const a = rnd(g) * TAU, d = sqrt(rnd(g)) * g.home.r * .6;
      (g.cx = g.home.x + sin(a) * d), (g.cz = g.home.z + cos(a) * d), (g.timer = 25 + rnd(g) * 35);
    }
    while (g.cues.length && g.cues[0] <= T) {
      const name = g.cues[1];
      g.cues.splice(0,2);
      let m = L;
      for (const q of g.members)
        if (q.S[S.V] > 1) {
          m = q;
          break;
        }
      if (g.mode === 3 || g.mode === 4) cue(name, name === "crash" ? L : m, name === "crash" ? .8 : .9);
    }
    for (let i = 0; i < g.members.length; i++) {
      const a = g.members[i], s = a.S, run = g.mode === 3;
      let tx = a.gx, tz = a.gz, vt = 0;
      if (g.mode === 3 || (g.mode === 6 && a === L) || (g.mode === 4 && a === L)) {
        if (a === L) {
          const far = g.mode === 6 ? 0 : 1;
          tx = far ? s[S.X] + g.fx * 40 : g.home.x;
          tz = far ? s[S.Z] + g.fz * 40 : g.home.z;
          if (run) {
            const dx = s[S.X] - W.x, dz = s[S.Z] - W.z, d = len(dx, dz) || 1;
            (g.fx += (dx / d - g.fx) * .05), (g.fz += (dz / d - g.fz) * .05);
            // the land's edge: along it, not into it
            let ex = g.fx, ez = g.fz;
            const edge = min(20, (B.x1 - B.x0) / 5, (B.z1 - B.z0) / 5);
            if ((s[S.X] < B.x0 + edge && ex < 0) || (s[S.X] > B.x1 - edge && ex > 0)) ex = 0;
            if ((s[S.Z] < B.z0 + edge && ez < 0) || (s[S.Z] > B.z1 - edge && ez > 0)) ez = 0;
            if (abs(ex) + abs(ez) < .25) (ex = s[S.X] < (B.x0 + B.x1) / 2 ? 1 : -1), (ez = dz > 0 ? .5 : -.5);
            (tx = s[S.X] + ex * 40), (tz = s[S.Z] + ez * 40);
            const dk = dmin < b.flee + 30 ? 1 : .55;
            vt = (dmin > b.flee + 25 ? mix(b.run, b.run * .45, ss(b.flee + 25, b.flee + 45, dmin)) : b.run) * dk + b.run * .45 * (1 - dk);
          } else vt = g.mode === 4 ? 0 : b.walk;
        }
      }
      if (a !== L && (g.mode === 3 || g.mode === 6 || g.mode === 4)) {
        const ls = L.S, lf = sin(ls[S.HD]), lc = cos(ls[S.HD]), back = b.spacing * (1 + ((i * .7) % 2)), side = ((i % 2) * 2 - 1) * b.spacing * .45 * ((i % 3) + 1) * .5;
        tx = ls[S.X] - lf * back + lc * side;
        tz = ls[S.Z] - lc * back - lf * side;
        const d = len(tx - s[S.X], tz - s[S.Z]);
        vt = g.mode === 4 ? (d > 1.5 ? b.walk : 0) : min(b.run * 1.08, ls[S.V] * (.92 + .25 * ss(1,6, d)) + (d > 2 ? .5 : 0));
      } else if (g.mode === 0 || g.mode === 5 || g.mode === 2) {
        a.gt -= H;
        if (g.mode !== 2 && a.gt <= 0) {
          const near = len(a.gx - s[S.X], a.gz - s[S.Z]) < .5;
          if (near) {
            const R0 = g.D.roam ?? [.8, 3.8];
            let gx = s[S.X], gz = s[S.Z];
            // (a goal the place allows: on the road for a fox that keeps to it)
            for (let tries = 0; tries < 6; tries++) {
              const ang = rnd(a) * TAU, d = R0[0] + rnd(a) * (R0[1] - R0[0]);
              (gx = s[S.X] + sin(ang) * d), (gz = s[S.Z] + cos(ang) * d);
              // (the one who holds a place, a stag at the edge of a clearing, keeps near it)
              const edge = g.stand && a.role === g.stand.role && g.mode === 0, ox = edge ? g.stand.at[0] : g.cx, oz = edge ? g.stand.at[1] : g.cz;
              const pull = edge ? 3.5 : g.D.roam ? g.home.r : 6, ex = gx - ox, ez = gz - oz, ed = len(ex, ez);
              if (ed > pull) (gx = ox + (ex / ed) * pull * .8), (gz = oz + (ez / ed) * pull * .8);
              if (!g.keep || g.keep(gx, gz)) break;
              (gx = s[S.X]), (gz = s[S.Z]);
            }
            (a.gx = gx), (a.gz = gz), (a.gt = .2);
          } else a.gt = g.D.roam ? 1.5 + rnd(a) * 5 : 3 + rnd(a) * 9;
          a.look = rnd(a) < (beam && dmin < 80 ? .75 : .3) ? 1.5 + rnd(a) * 2.5 : 0;
        }
        a.look = max(0, a.look - H);
        tx = a.gx;
        tz = a.gz;
        vt = g.mode === 2 ? 0 : g.D.roam ? b.walk : .45 * min(1, sqrt(a.sp.hgt * a.scale / .8));
      }
      if (a.act > 0 && T < a.actEnd) vt = 0;
      if (a.stuck > 0) (a.stuck -= H), (tx = a.tx), (tz = a.tz), (vt = max(vt, 2));
      a.want += steer(a, tx, tz, vt) * H;
      if (++a.k >= 25) {
        if (a.want > 1 && len(s[S.X] - a.sx, s[S.Z] - a.sz) < .3 * a.want) {
          const h = s[S.HD];
          (a.side = -a.side), (a.stuck = 1.2), (a.tx = s[S.X] + cos(h) * 4 * a.side - sin(h)), (a.tz = s[S.Z] - sin(h) * 4 * a.side - cos(h));
        }
        (a.k = 0), (a.want = 0), (a.sx = s[S.X]), (a.sz = s[S.Z]);
      }
      const sp = a.sp, v = s[S.V];
      let nk = sp.graze[0], hp = sp.graze[1], yw = 0, ear = .3, tail = g.D.tail?.rest ?? 0, fl = 0, jaw = 0;
      const toW = wrap(atan2(W.x - s[S.X], W.z - s[S.Z]) - s[S.HD]);
      if (g.mode === 2 || (g.mode === 4 && v < .5) || a.look > 0 || (a.act > 0 && T < a.actEnd)) {
        (nk = -.25), (hp = -.02), (ear = -.35);
        if (g.mode === 2 || g.mode === 4 || dmin < 80) yw = clamp(toW, -1.5,1.5);
        if (g.mode === 2 || g.mode === 4) (tail = g.D.tail?.alert ?? .6), (fl = 1);
      }
      if (v > .25) (nk = g.D.walkNeck ?? .22 - (v > 4 ? .2 : 0)), (hp = v > 4 ? g.D.runHead ?? -.25 : .12), (tail = g.D.tail?.walk ?? tail);
      if (g.D.roots && g.mode === 0 && v < .25) jaw = .05 * sin(T * 5 + i);
      if (run) (ear = .7), (tail = g.D.tail?.run ?? .5), (fl = 1);
      if (a.act > 0 && T < a.actEnd) {
        const r = ss(0,.6, T - (a.actEnd - a.act)) * ss(a.actEnd, a.actEnd - .8, T);
        (nk = mix(nk, .62, r)), (hp = mix(hp, -1.05, r)), (jaw = .45 * r * (.8 + .2 * sin(T * 7)));
      }
      a.flick -= H;
      if (a.flick < -2 - rnd(a) * 6) a.flick = .25;
      ease(s, S.NK, nk, 2.5), ease(s, S.HP, hp, 3), ease(s, S.YW, yw, 3), ease(s, S.EL, ear + (a.flick > 0 ? .6 : 0), 9), ease(s, S.ER, ear, 9), ease(s, S.TL, tail, 4), ease(s, S.FL, fl, 3), ease(s, S.JW, jaw, 8);
      if (g.mode === 2 && abs(toW) > 1.4 && v < .2) s[S.HD] = wrap(s[S.HD] + sign(toW) * .9 * H);
    }
  }

  function owlAt(o, T, out) {
    if (!o.fly) {
      const p = o.perches[o.at];
      (out[0] = p.x), (out[1] = p.y), (out[2] = p.z);
      return out;
    }
    const f = o.fly, u = clamp((T - f.t0) / f.dur, 0,1);
    for (let k = 0; k < 3; k++) out[k] = (1 - u) ** 3 * f.p[0][k] + 3 * (1 - u) ** 2 * u * f.p[1][k] + 3 * (1 - u) * u * u * f.p[2][k] + u ** 3 * f.p[3][k];
    return out;
  }
  function owlFly(o, to, T) {
    const a = o.perches[o.at], b = o.perches[to], dx = b.x - a.x, dz = b.z - a.z, d = len(dx, dz) || 1;
    o.fly = { t0: T, dur: max(2.5, d / 6.5), to, p: [[a.x, a.y, a.z],[a.x + (dx / d) * 4, a.y - 2.5, a.z + (dz / d) * 4],[b.x - (dx / d) * 5, b.y - 2.2, b.z - (dz / d) * 5],[b.x, b.y, b.z]] };
  }
  const tmp3 = [0,0,0];
  function stepOwl(o, T) {
    o.t -= H;
    const p = owlAt(o, T, tmp3), dh = len(p[0] - W.x, p[2] - W.z);
    if (o.fly) {
      if (T >= o.fly.t0 + o.fly.dur) (o.at = o.fly.to), (o.fly = null), (o.t = 50 + rnd(o) * 90);
      return;
    }
    let to = -1;
    if (!calm && dh < 7 && T - o.lastFlush > 25) {
      o.lastFlush = T;
      let far = 0;
      for (let i = 0; i < o.perches.length; i++) {
        const q = o.perches[i], d = len(q.x - W.x, q.z - W.z);
        if (i !== o.at && d > far) (far = d), (to = i);
      }
      stats.flushes++;
    } else if (o.t <= 0 && T > o.hoot + 4 && dh > 40) {
      const ok = (i) => i !== o.at && len(o.perches[i].x - W.x, o.perches[i].z - W.z) > 12;
      let n = 0;
      for (let i = 0; i < o.perches.length; i++) n += ok(i) ? 1 : 0;
      let pick = floor(rnd(o) * n);
      for (let i = 0; i < o.perches.length && n; i++) if (ok(i) && pick-- === 0) to = i;
      o.t = 40 + rnd(o) * 60;
    }
    if (to >= 0) owlFly(o, to, T);
    const toW = atan2(W.x - p[0], W.z - p[2]);
    o.look = dh < 40 ? toW : o.look + sin(T * .3 + o.i * 3) * .01;
  }

  let simT = 0, live = false, frameSound = null, steps = 0, calm = Q.get("calm") === "1";
  const stats = { cues: {}, calls: {}, log: [], flushes: 0, pigeonFlushes: 0, updateMs: 0, rebuilds: 0 };
  const key = new Float64Array(6).fill(-1), keyNow = new Float64Array(6);
  const note = (name, at, x, y, z) => {
    stats.log.push({ t: +simT.toFixed(1), name, at: at && at.map((v) => +v.toFixed(1)), d: at ? +len3(at[0] - x, at[1] - y, at[2] - z).toFixed(1) : null });
    if (stats.log.length > 16) stats.log.shift();
  };
  const SHIFT = Number(Q.get("t0")) || 0;
  function walkerAt(t) {
    if (!path) return;
    const u = ((((t - SHIFT) % DUR) + DUR) % DUR) / DUR;
    const p = pathAt(path, u), q = pathAt(path, min(1, u + .02));
    (W.x = p[0]), (W.z = p[1]);
    (W.hx = q[0] - W.x), (W.hz = q[1] - W.z);
  }
  function step(T) {
    for (let i = 0; i < A.length; i++) A[i].P.set(A[i].S);
    for (let i = 0; i < owls.length; i++) owls[i].P.set(owls[i].S);
    for (let i = 0; i < groups.length; i++) stepGroup(groups[i], T);
    for (let i = 0; i < owls.length; i++) stepOwl(owls[i], T);
    for (let nr = 0; nr < roosts.length; nr++) {
      const r = roosts[nr];
      const d = len(r.c[0] - W.x, r.c[2] - W.z);
      if (r.mode === 0 && d < r.flush && !calm) {
        (r.mode = 1), (r.at = T);
        stats.pigeonFlushes++;
        if (live && frameSound) (cueAt[0] = r.c[0]), (cueAt[1] = r.c[1]), (cueAt[2] = r.c[2]), (stats.cues[r.call] = (stats.cues[r.call] ?? 0) + 1), frameSound.callAt?.(r.call, cueAt), note("cue " + r.call, cueAt, W.x, W.y, W.z);
        for (const p of pigeons)
          if (p.r === r) {
            const ax = p.p.x - W.x, az = p.p.z - W.z, l = len(ax, az) || 1, sp = (rnd(r) - .5) * 1.4;
            (p.dx = (ax / l) * cos(sp) + (az / l) * sin(sp)), (p.dz = (az / l) * cos(sp) - (ax / l) * sin(sp)), (p.delay = rnd(r) * .6);
          }
      } else if (r.mode === 1 && T - r.at > 150 + (r.seed & 63) && d > 50) r.mode = 0;
    }
    steps++;
  }
  // A known start and fixed steps: a steady (captured) frame replays the
  // page's own walk up to its clock when the camera is on it, else a walker
  // who stood there all night, so it depends only on the clock and the place.
  function advance(T, frame) {
    if (frame.steady) {
      const cam = frame.camera.position, hx = W.hx, hz = W.hz;
      walkerAt(T);
      const walk = !!path && len(W.x - cam.x, W.z - cam.z) < .6, k = keyNow;
      (k[0] = +walk), (k[1] = walk ? 0 : round(cam.x * 100)), (k[2] = walk ? 0 : round(cam.z * 100));
      (k[3] = walk ? 0 : round(hx * 100)), (k[4] = walk ? 0 : round(hz * 100)), (k[5] = +W.lamp + 2 * W.nvg + 4 * calm);
      let same = T >= simT - H - 1e-9;
      for (let i = 0; i < 6; i++) same &&= key[i] === k[i];
      if (!same) {
        key.set(k);
        reset();
        simT = 0;
        stats.rebuilds++;
      }
      live = false;
      while (simT <= T) {
        if (walk) walkerAt(simT);
        else (W.x = cam.x), (W.z = cam.z), (W.hx = hx), (W.hz = hz);
        step(simT);
        simT += H;
      }
      (W.x = cam.x), (W.z = cam.z), (W.hx = hx), (W.hz = hz);
      return;
    }
    if (T < simT - 1 || !(simT > 0)) {
      reset();
      simT = max(0, T - .5);
    }
    if (T - simT > 30) simT = T - 30;
    while (simT <= T) {
      live = T - simT < .6;
      step(simT);
      simT += H;
    }
  }

  const pose = new Float64Array(28), lk = new Float64Array(28), pt = [0,0,0];
  const GAITS = {
    walk: { off: [.25,.75,0,.5], duty: .64, lift: .07 },
    trot: { off: [.5,0,0,.5], duty: .45, lift: .11 },
    gallop: { off: [.48,.6,0,.1], duty: .32, lift: .17 },
  };
  const circ = (a, b, t) => a + wrap((b - a) * TAU) / TAU * t;
  function writeQuad(a, al, out, o, T) {
    const s = a.S, p = a.P, sp = a.sp, sc = a.scale, hgt = sp.hgt * sc;
    const x = mix(p[S.X], s[S.X], al), z = mix(p[S.Z], s[S.Z], al), h = p[S.HD] + wrap(s[S.HD] - p[S.HD]) * al, v = mix(p[S.V], s[S.V], al), ph = mix(p[S.PH], s[S.PH], al);
    for (let k = S.NK; k <= S.JW; k++) lk[k] = mix(p[k], s[k], al);
    const fx = sin(h), fz = cos(h), rx = cos(h), rz = -sin(h);
    const zf = sp.fore.j[3][0] * sc, zh = sp.hind.j[3][0] * sc, xw = sp.fore.x * sc;
    const gF = ground(x + fx * zf, z + fz * zf), gH = ground(x + fx * zh, z + fz * zh), gL = ground(x - rx * xw * 2, z - rz * xw * 2), gR = ground(x + rx * xw * 2, z + rz * xw * 2);
    const run = a.K.gallopAt ?? 4.2, wT = ss(1.4,2.4, v / sqrt(sc)) * (1 - ss(run - .8, run + .6, v)), wG = ss(run - .8, run + .6, v), wW = 1 - wT - wG;
    const G0 = GAITS.walk, G1 = GAITS.trot, G2 = GAITS.gallop, bound = !!a.K.bound;
    const duty = G0.duty * wW + G1.duty * wT + G2.duty * wG, lift = (G0.lift * wW + G1.lift * wT + G2.lift * wG) * hgt * (bound ? 1.3 : 1);
    const f = max(1e-3, freq(a, v)), stance = (v / f) * duty / sc;
    const cyc = ph * TAU;
    const bob = (-.012 * wW - .025 * wT) * hgt * cos(2 * cyc) + wG * (bound ? .09 : .05) * hgt * sin(cyc + 1.2);
    const pitchG = wG * .12 * sin(cyc + 2.4);
    const pitch = -atan2(gF - gH, zf - zh) + pitchG, roll = atan2(gR - gL, xw * 4) * .45;
    const y = (gF + gH) / 2 + bob - (v > .3 ? .01 * hgt : 0);
    pose.fill(0);
    pose[0] = wG * .13 * sin(cyc + .6);
    pose[1] = -wG * .1 * sin(cyc + .6);
    pose[2] = lk[S.NK] + wW * .05 * sin(2 * cyc) * ss(.1,.5, v) - pose[1];
    pose[3] = lk[S.YW] * .6;
    pose[4] = lk[S.HP] - wW * .05 * sin(2 * cyc) * ss(.1,.5, v);
    pose[5] = lk[S.YW] * .45;
    pose[6] = lk[S.JW];
    pose[7] = lk[S.EL];
    pose[8] = lk[S.ER];
    pose[9] = lk[S.TL] + .08 * sin(T * 1.7 + a.seed) * (a.K.flick ? 1 : 0);
    pose[24] = a.K.swing ? .25 * sin(cyc) * ss(.3,1.5, v) : 0;
    pose[22] = a.tint;
    pose[23] = lk[S.FL];
    pose[25] = pose[27] = 0;
    pose[26] = a.red;
    rotM(pitch, h, roll, MI);
    for (let i = 0; i < 4; i++) {
      const L = i < 2 ? sp.fore : sp.hind, side = i % 2 ? 1 : -1, sl = 10 + i * 3;
      const off = circ(circ(G0.off[i], G1.off[i], wT / max(1e-3, wW + wT)), G2.off[i], wG), psi = (((ph + off) % 1) + 1) % 1;
      let zc = L.j[3][0] + (i < 2 ? .04 : -.02) * (wG + wT * .5) * hgt / sc, lifted = 0, flex = 0;
      if (psi < duty) zc += stance * (.5 - psi / duty);
      else {
        const sg = (psi - duty) / (1 - duty);
        zc += stance * (-.5 + sg - sin(TAU * sg) / TAU);
        lifted = sin(PI * sg);
        flex = lifted * (i < 2 ? 1.6 : .9) * (.4 + .6 * ss(.2,1.5, v));
      }
      const lx = side * L.x * sc, wx = x + rx * lx + fx * zc * sc, wz = z + rz * lx + fz * zc * sc;
      const gy = ground(wx, wz) + lifted * lift - y, dxw = wx - x, dzw = wz - z;
      const ly = (MI[3] * dxw + MI[4] * gy + MI[5] * dzw) / sc, lz = (MI[6] * dxw + MI[7] * gy + MI[8] * dzw) / sc;
      const pp = i < 2 ? sp.piv[2] : sp.piv[1], tp = pose[i < 2 ? 1 : 0], cp = cos(tp), sn = sin(tp);
      const qy = L.j[0][1] - pp[1], qz = L.j[0][0] - pp[2], py = pp[1] + cp * qy - sn * qz, pz = pp[2] + sn * qy + cp * qz;
      const at = L.a3 - flex - tp;
      const Fy = ly + cos(at) * L.l3, Fz = lz - sin(at) * L.l3;
      const dy = Fy - py, dz = Fz - pz, d = clamp(len(dy, dz), abs(L.l1 - L.l2) + 1e-3, (L.l1 + L.l2) * .999);
      const phi = atan2(dz, -dy), k = acos(clamp((L.l1 * L.l1 + d * d - L.l2 * L.l2) / (2 * L.l1 * d), -1,1));
      const a1 = phi + (i < 2 ? k : -k), My = py - cos(a1) * L.l1, Mz = pz + sin(a1) * L.l1, a2 = atan2(Fz - Mz, -(Fy - My));
      const tU = L.a1 - tp - a1, tL = L.a2 - tp - tU - a2, tF = L.a3 - tp - tU - tL - at;
      (pose[sl] = tU), (pose[sl + 1] = tL), (pose[sl + 2] = tF);
    }
    writeInst(out, o, x, y, z, h, pitch, roll, sc, a.flag);
  }
  function writeInst(out, o, x, y, z, h, pitch, roll, sc, flag) {
    (out[o] = x), (out[o + 1] = y), (out[o + 2] = z), (out[o + 3] = h);
    (out[o + 4] = pitch), (out[o + 5] = roll), (out[o + 6] = sc), (out[o + 7] = flag);
    for (let k = 0; k < 28; k++) out[o + 8 + k] = pose[k];
  }
  function worldOf(K, inst, o, b, P, out) {
    (out[0] = P[0]), (out[1] = P[1]), (out[2] = P[2]);
    for (let k = 0; k < 28; k++) lk[k] = inst[o + 8 + k];
    chain(K.rig, lk, b, out);
    rotM(inst[o + 4], inst[o + 3], inst[o + 5], M);
    const sc = inst[o + 6], x = out[0] * sc, y = out[1] * sc, z = out[2] * sc;
    out[0] = inst[o] + M[0] * x + M[3] * y + M[6] * z;
    out[1] = inst[o + 1] + M[1] * x + M[4] * y + M[7] * z;
    out[2] = inst[o + 2] + M[2] * x + M[5] * y + M[8] * z;
    return out;
  }


  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere();
  const ep = [0,0,0], eq = [0,0,0], eyeRest = [0,0,0];
  let nEyes = 0;
  const drawn = { calls: 0, tris: 0, visible: 0 }, KL = Object.values(kinds);
  const put = (K) => (K.used < MAXI ? K.used++ * STRIDE * 4 : -1);
  function eyesOf(K, inst, o, kindIx, scale) {
    const E = K.sp?.eye ?? null;
    if (!E || nEyes >= MAXE) return;
    for (let s = -1; s < 2; s += 2) {
      const r = E.r * .95;
      eyeRest[0] = s * (E.at[0] + E.axis[0] * r);
      (eyeRest[1] = E.at[1] + E.axis[1] * r), (eyeRest[2] = E.at[2] + E.axis[2] * r);
      worldOf(K, inst, o, QB.HEAD, eyeRest, ep);
      eyeRest[0] = s * (E.at[0] + E.axis[0] * (r + .1));
      (eyeRest[1] = E.at[1] + E.axis[1] * (r + .1)), (eyeRest[2] = E.at[2] + E.axis[2] * (r + .1));
      worldOf(K, inst, o, QB.HEAD, eyeRest, eq);
      const e = eyeU.eye.value, i = nEyes * 8, l = len3(eq[0] - ep[0], eq[1] - ep[1], eq[2] - ep[2]) || 1;
      (e[i] = ep[0]), (e[i + 1] = ep[1]), (e[i + 2] = ep[2]), (e[i + 3] = E.pupil * scale);
      (e[i + 4] = (eq[0] - ep[0]) / l), (e[i + 5] = (eq[1] - ep[1]) / l), (e[i + 6] = (eq[2] - ep[2]) / l), (e[i + 7] = kindIx);
      nEyes++;
    }
  }
  function inView(cam, x, y, z, r) {
    const d = len(x - cam.x, z - cam.z);
    if (d > (W.nvg ? 115 : 95)) return false;
    sph.center.set(x, y, z);
    sph.radius = r + 1 + d * .08;
    return frustum.intersectsSphere(sph);
  }
  const wingFlap = (t, hz, amp, f) => sin(t * hz * TAU) * amp * f;
  const OWL_EYE = { rig: kinds.owl?.rig, sp: { eye: { at: [.026,.392,.043], axis: [.25,0,1], r: .012, pupil: .008 } } };
  function render(T, cam) {
    const al = clamp(1 - (simT - T) / H, 0,1);
    nEyes = drawn.calls = drawn.tris = drawn.visible = 0;
    for (let i = 0; i < KL.length; i++) KL[i].used = 0;
    for (let na = 0; na < A.length; na++) {
      const a = A[na];
      const s = a.S, K = a.K;
      a.vis = inView(cam, s[S.X], ground(s[S.X], s[S.Z]) + a.sp.hgt * a.scale * .6, s[S.Z], a.sp.hgt * a.scale * 1.6);
      if (!a.vis) continue;
      const o = put(K);
      if (o < 0) continue;
      writeQuad(a, al, K.U.inst.value, o, T);
      eyesOf(K, K.U.inst.value, o, K.sp.eye?.kind ?? 0, a.scale);
    }
    for (let nOw = 0; nOw < owls.length; nOw++) {
      const ow = owls[nOw];
      const p = owlAt(ow, T, pt);
      if (!inView(cam, p[0], p[1], p[2],.6)) continue;
      const KW = ow.K, o = put(KW), inst = KW.U.inst.value;
      pose.fill(0);
      pose[22] = 1;
      let h, pitch = 0;
      if (ow.fly) {
        const f = ow.fly, u = clamp((T - f.t0) / f.dur, 0,1), q = owlAt(ow, min(T + .05, f.t0 + f.dur), tmp3);
        h = atan2(q[0] - p[0], q[2] - p[2]);
        const flap = u < .3 || u > .85 ? 1 : .15;
        pitch = 1.3 - (q[1] - p[1]) * 3;
        pose[23] = ss(0,.08, u) * ss(1,.92, u);
        pose[2] = -1.25;
        const w = wingFlap(T, 3.2,.75, flap) + .1;
        (pose[6] = w), (pose[12] = -w), (pose[8] = w * .5), (pose[14] = -w * .5);
        pose[18] = .9;
      } else {
        const per = ow.perches[ow.at];
        h = per.a + .3 * sin(ow.i * 5);
        pitch = .12;
        pose[3] = clamp(wrap(ow.look - h), -2.0,2.0);
        pose[2] = .08 * sin(T * .7 + ow.i);
        if (T < ow.hoot) (pitch += .28 * ss(ow.hoot - 3.6, ow.hoot - 3.2, T)), (pose[2] -= .25), (pose[5] = -.3);
      }
      writeInst(inst, o, p[0], p[1], p[2], h, pitch, 0,.9,0);
      eyesOf(OWL_EYE, inst, o, 2,.9);
    }
    for (let nPg = 0; nPg < pigeons.length; nPg++) {
      const pg = pigeons[nPg];
      const r = pg.r, KP = r.K, sz = KP.size ?? 1, tf = T - r.at - pg.delay, flying = r.mode === 1;
      if (flying && (tf < 0 ? false : tf > 7)) continue;
      const t = flying ? max(0, tf) : 0, sp = min(11,4 + t * 4) * sqrt(sz);
      const x = pg.p.x + pg.dx * (t * sp * .6), z = pg.p.z + pg.dz * (t * sp * .6), y = pg.p.y + t * 2.2 - max(0,.6 - t) * .6 * t;
      if (!inView(cam, x, y, z, .5 * sz)) continue;
      const o = put(KP);
      if (o < 0) continue;
      pose.fill(0);
      pose[22] = 1;
      if (flying && tf >= 0) {
        pose[23] = 1;
        // (a gull's wing beats slower than a pigeon's)
        const w = wingFlap(T + pg.k * .07,6.5 / sz,.9,1);
        (pose[6] = w), (pose[12] = -w), (pose[8] = w * .4), (pose[14] = -w * .4);
        pose[18] = 1.2;
        writeInst(KP.U.inst.value, o, x, y, z, atan2(pg.dx, pg.dz), -.25,0, sz,0);
      } else {
        (pose[2] = .5), (pose[0] = .02 * sin(T * .8 + pg.k));
        writeInst(KP.U.inst.value, o, x, y, z, pg.p.a + PI + pg.k * 1.3,0,0, sz,0);
      }
    }
    // bats: a figure of eight over the place each was given, low over water or high over a clearing
    for (let i = 0; i < bats.length; i++) {
      const bt = bats[i], KT = kinds.bat;
      const at = (q) => {
        const t = q * (.31 + i * .07) + i * 4, j = sin(q * 2.7 + i) * .6 + sin(q * 5.3) * .3;
        const x = bt.at[0] + (bt.rx ?? 8) * sin(t) + j, z = bt.at[1] + (bt.rz ?? 5) * sin(t * 2) + j * .5;
        return [x, ground(x, z) + (bt.y ?? 3) + (bt.y ?? 3) * .3 * sin(t * 1.3 + i), z];
      };
      const [x, y, z] = at(T), [x2, , z2] = at(T + .05);
      if (len(x - cam.x, z - cam.z) > 35 || !inView(cam, x, y, z, .3)) continue;
      const o = put(KT);
      if (o < 0) continue;
      pose.fill(0);
      (pose[22] = 1), (pose[23] = 1);
      const w = wingFlap(T + i, 11,.8,1);
      (pose[6] = w), (pose[12] = -w), (pose[8] = w * .6), (pose[14] = -w * .6);
      writeInst(KT.U.inst.value, o, x, y, z, atan2(x2 - x, z2 - z), 0, sin(T * 3) * .3,1,0);
    }
    for (let nm = 0; nm < mice.length; nm++) {
      const m = mice[nm];
      if (!m.on) continue;
      const t = T - m.t0;
      if (t > 2.1 || t < 0) {
        m.on = t < 0;
        continue;
      }
      const k = sqrt(small.sp.hgt / .045), d = (ss(.05,.75, t) * 1.1 + ss(1.5,1.95, t) * .9) * k, v = (t > .05 && t < .75) || (t > 1.5 && t < 1.95) ? 1.6 * k : 0;
      const x = m.x + sin(m.h) * d, z = m.z + cos(m.h) * d;
      if (!inView(cam, x, ground(x, z), z, .2)) continue;
      const o = put(small);
      if (o < 0) continue;
      const a = mouseA;
      mouseS.fill(0);
      (mouseS[S.X] = x), (mouseS[S.Z] = z), (mouseS[S.HD] = m.h), (mouseS[S.V] = v), (mouseS[S.PH] = t * 9), (mouseS[S.NK] = .1);
      writeQuad(a, 1, small.U.inst.value, o, T);
    }
    for (let nK = 0; nK < KL.length; nK++) {
      const K = KL[nK];
      K.geo.instanceCount = K.used;
      if (K.used) (drawn.calls++, (drawn.tris += K.used * K.tris), (drawn.visible += K.used));
    }
    eyeGeo.instanceCount = nEyes;
    if (nEyes) drawn.calls++, (drawn.tris += nEyes * 2);
  }
  const mouseS = new Float64Array(NS), mouseA = small && { S: mouseS, P: mouseS, sp: small.sp, scale: 1, K: small, tint: 1, red: 0, seed: 1, flag: 0 };

  let lastHl = null;
  const camDir = new THREE.Vector3();
  let frames = 0;
  function update(frame) {
    const t1 = performance.now();
    const T = frame.time, cam = frame.camera;
    const hl = frame.headlamp ?? lastHl;
    lastHl = hl;
    W.x = cam.position.x;
    W.z = cam.position.z;
    W.y = cam.position.y;
    if (hl?.dir) (W.hx = hl.dir.x), (W.hz = hl.dir.z);
    else cam.getWorldDirection(camDir), (W.hx = camDir.x), (W.hz = camDir.z);
    W.lamp = hl ? !!hl.lamp : true;
    W.nvg = hl ? !!hl.nvg : false;
    frameSound = frame.sound ?? null;
    advance(T, frame);
    W.x = cam.position.x;
    W.z = cam.position.z;
    pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    if (!frame.steady && frames++ < 3) for (const p of frustum.planes) p.constant = 1e6;
    render(T, cam.position);
    stats.updateMs = stats.updateMs * .95 + (performance.now() - t1) * .05;
  }

  const out3 = () => [0,0,0];
  // which call each one makes: a herd's kind (KINDS calls), an owl's own
  const herdCalls = new Set(groups.flatMap((g) => Object.keys(g.D.calls ?? {})));
  const owlCalls = new Set(owls.flatMap((o) => Object.keys(o.calls)));
  /** Where a call the soundscape is about to play comes from ([x, y, z]):
   *  null when the one who makes it can't now (try later), undefined for a
   *  call no animal here makes (the soundscape places it itself). */
  function callFrom(name, here) {
    const hx = here?.x ?? W.x, hz = here?.z ?? W.z, hy = here?.y ?? W.y;
    const T = simT;
    let at;
    const head = (a, lift = 0) => {
      const K = a.K, o = 0, inst = new Float32Array(STRIDE * 4);
      writeQuad(a, 1, inst, o, T);
      const E = a.sp.body[a.sp.body.length - 1];
      return worldOf(K, inst, o, QB.HEAD, [0, (E[1] + E[3]) / 2 + lift, (E[0] + E[2]) / 2 - .05], out3());
    };
    if (herdCalls.has(name)) {
      at = null;
      // the nearest herd that makes it and is not running
      let best = null, bd = 1e9;
      for (const g of groups) {
        if (!g.D.calls?.[name] || g.mode === 3) continue;
        const d = len(g.leader.S[S.X] - hx, g.leader.S[S.Z] - hz);
        if (d < bd) (bd = d), (best = g);
      }
      if (best) {
        const c = best.D.calls[name], ms = best.members;
        const a = typeof c.who === "number" ? ms[min(c.who, ms.length - 1)] : c.who === "any" ? ms[floor(rnd(best) * ms.length)] : ms.find((q) => q.role === c.who) ?? ms[0];
        if (!(a.act > 0 && T < a.actEnd)) {
          if (c.act) (a.act = c.act), (a.actEnd = T + c.act);
          at = head(a);
        }
      }
    } else if (owlCalls.has(name)) {
      at = null;
      const o = owls.find((q) => q.calls[name] != null && !q.fly);
      if (o) {
        const p = owlAt(o, T, out3());
        p[1] += .33;
        o.hoot = T + o.calls[name];
        at = p;
      }
    } else if (spec.steps && name === spec.steps) {
      // under a deer or a boar on the move 12-30 m off, else one shifting its feet as it grazes, to 45 m
      at = null;
      let best = null, bd = 1e9;
      for (const a of A) {
        if (a.g.D.light) continue;
        const d = len(a.S[S.X] - hx, a.S[S.Z] - hz) + (a.S[S.V] < .3 ? 100 : 0);
        if (d >= 12 && (d <= 30 || (d >= 112 && d <= 145)) && d < bd) (bd = d), (best = a);
      }
      if (best) {
        const s = best.S, L = best.sp.hind, x = s[S.X] + sin(s[S.HD]) * L.j[3][0] * best.scale, z = s[S.Z] + cos(s[S.HD]) * L.j[3][0] * best.scale;
        at = [x, ground(x, z) + .03, z];
      }
    } else if (small && name === spec.scurry.call) {
      // a dash across the ground 4-9 m off, somewhere it can be
      at = null;
      const m = mice[mouseNext++ % mice.length], n = (stats.calls[name] ?? 0) + 1;
      for (let k = 0; k < 8 && !at; k++) {
        const ang = ((n * 2.39996 + k * .9) % TAU) - PI, d = 4 + ((n * 3 + k) % 6);
        const x = hx + sin(ang) * d, z = hz + cos(ang) * d;
        if (spec.scurry.clear && !spec.scurry.clear(x, z)) continue;
        if ((keepOut?.(x, z)?.[2] ?? -9) > -1 || blocked(x, z).some((o) => (o.box ? abs((x - o.x) * o.c - (z - o.z) * o.s) < o.hx + .3 && abs((x - o.x) * o.s + (z - o.z) * o.c) < o.hz + .3 : len(x - o.x, z - o.z) < o.r + .3))) continue;
        Object.assign(m, { on: true, t0: T + .03, x, z, h: ang + 1.2 + (k % 2) * 2 });
        at = [x, ground(x, z) + .03, z];
      }
    } else return undefined;
    stats.calls[name] = (stats.calls[name] ?? 0) + (at ? 1 : 0);
    note(name, at, hx, hy, hz);
    return at;
  }

  reset();
  const buildMs = round(performance.now() - t0);
  const MODES = ["graze", "walk", "alert", "flee", "wary", "away", "return"];
  return {
    update,
    callFrom,
    meshes: [...Object.values(kinds).map((K) => K.mesh), eyeMesh],
    where: () => A.map((a) => [a.S[S.X], a.S[S.Z], a.g.name, a.g.beh.r * a.scale, a.S[S.V]]),
    facts: () => ({
      counts: Object.fromEntries(Object.values(kinds).map((K) => [K.name, K.n])),
      visible: drawn.visible,
      alert: groups.reduce((n, g) => n + (g.mode === 2 ? g.members.length : 0), 0),
      fleeing: groups.reduce((n, g) => n + (g.mode === 3 ? g.members.length : 0), 0),
      drawCalls: drawn.calls,
      triangles: drawn.tris,
      trianglesAll: Object.values(kinds).reduce((n, K) => n + K.tris * K.n, 0),
      eyes: nEyes,
      groups: groups.map((g) => ({ name: g.name, kind: g.kind, mode: MODES[g.mode], alerts: g.alerts, flees: g.flees, x: +g.leader.S[S.X].toFixed(1), z: +g.leader.S[S.Z].toFixed(1), d: +dist(g.leader).toFixed(1), v: +g.leader.S[S.V].toFixed(1), at: g.members.map((a) => [+a.S[S.X].toFixed(1), +a.S[S.Z].toFixed(1)]) })),
      owls: owls.map((o) => ({ perch: o.at, flying: !!o.fly, perches: o.perches.map((p) => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), p.branch ? 1 : 0]) })),
      roosts: roosts.map((r) => ({ kind: r.K.name, x: +r.c[0].toFixed(1), z: +r.c[2].toFixed(1), flushed: r.mode === 1 })),
      flushes: stats.flushes,
      pigeonFlushes: stats.pigeonFlushes,
      cues: { ...stats.cues },
      calls: { ...stats.calls },
      log: stats.log.slice(),
      simTime: +simT.toFixed(2),
      steps,
      rebuilds: stats.rebuilds,
      updateMs: +stats.updateMs.toFixed(3),
      buildMs,
    }),
  };
}
