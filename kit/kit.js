// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// A small modelling kit. Everything in a scene is built in code from these
// primitives into named buckets, one bucket per material, and each bucket is
// merged into a single mesh, so a machine detailed down to its bolts costs no
// more draw calls than a box.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (a, b, c) => new THREE.Vector3(a, b, c);
const euler = (rx, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));

/** A box centred on (x, y, z), turned ry about the vertical, then rx, rz. */
export function box(w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
/** A box with rounded edges of radius r (pressed panels, cabs, tanks). */
export function rbox(w, h, d, r, x, y, z, ry = 0, rx = 0, rz = 0, seg = 3) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
// A smooth value noise for shaping geometry (0..1), repeatable per seed.
export function vnoise(x, y, seed) {
  const h = (i, j) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(h(i, j), h(i + 1, j), u), THREE.MathUtils.lerp(h(i, j + 1), h(i + 1, j + 1), u), v);
}

/** A cover pulled down over a machine: a rounded box divided every 5 cm and
 *  pushed in and out along its normals. Folds hang down the sides and grow
 *  toward the hem; the top sags a little between what holds it up; the cloth
 *  is drawn in under each strap (`straps`, local z) and wrinkles out from it;
 *  the hem flares and waves. Under a strap the cloth is pulled flat, 1.6 cm
 *  in, so a strap from strapOver() with the same w, h, r sits on it. A smooth box reads as a cushion;
 *  these folds are what make it cloth, and the driven snow plasters their
 *  windward faces (materials.js). Keep r small: a big one is a pillow.
 *  Centred on (x, y, z) like rbox. */
export function drape(w, h, d, r, x, y, z, { straps = [], seed = 0, hem = true } = {}) {
  let g = new THREE.BoxGeometry(w, h, d, Math.ceil(w / 0.05), Math.ceil(h / 0.05), Math.ceil(d / 0.05));
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
  const cl = THREE.MathUtils.clamp;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(cl(v.x, -ix, ix), cl(v.y, -iy, iy), cl(v.z, -iz, iz));
    n.subVectors(v, c).normalize();
    v.copy(c).addScaledVector(n, r);
    const t = (v.y + h / 2) / h; // 0 at the hem, 1 on top
    // along the face: z on the sides, x on the ends, both on top
    const u = Math.abs(n.x) > Math.abs(n.z) ? v.z : v.x + 7;
    const side = 1 - Math.abs(n.y);
    // under a strap the cloth is pulled flat: no folds, sag or flare there
    let flat = 1;
    for (const sz of straps) flat *= 1 - Math.exp(-(((v.z - sz) / 0.06) ** 2));
    // hanging folds: ridged, a fold every 12 to 25 cm, up to 4 cm deep at the hem
    const f = 1 - Math.abs(2 * vnoise(u * 6.5, t * 1.2, seed) - 1);
    let dsp = side * (f * f - 0.4) * (0.006 + 0.034 * Math.pow(1 - t, 1.2));
    // the top sags between its supports, in shallow dents
    dsp -= Math.max(n.y, 0) * vnoise(v.x * 3.0, v.z * 2.2, seed + 3) * 0.025;
    for (const sz of straps) {
      // wrinkles running out from the strap, fading within a hand's width
      const near = Math.exp(-Math.abs(v.z - sz) / 0.22);
      dsp += near * 0.007 * Math.sin((v.y + Math.abs(v.z - sz) * 0.8) * 34 + seed + sz * 9);
    }
    // the hem flares out and waves
    if (hem && t < 0.14) dsp += side * (1 - t / 0.14) * (0.008 + 0.016 * vnoise(u * 9, 0.5, seed + 7));
    dsp *= flat;
    for (const sz of straps) dsp -= 0.016 * Math.exp(-(((v.z - sz) / 0.07) ** 2));
    v.addScaledVector(n, dsp);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g.translate(x, y, z);
}

/** A strap 5 cm wide over a drape() of w by h with corners r, centred at
 *  (x, y) and crossing it at z: a band 4 mm proud of the cloth it draws in. */
export function strapOver(w, h, r, x, y, z) {
  const W = w / 2 - 0.012, H = h / 2 - 0.012, R = r - 0.012, pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 0.5], [-1, -1, 1], [1, -1, 1.5]])
    for (let i = 0; i <= 6; i++) {
      const a = (a0 + i / 12) * Math.PI;
      pts.push([sx * (W - R) + Math.cos(a) * R, sy * (H - R) + Math.sin(a) * R]);
    }
  return at(extrude(pts, 0.05), x, y, z);
}

/** An upright cylinder or cone standing on y: radius r0 at the foot, r1 on top. */
export function cyl(r0, r1, h, x, y, z, seg = 16, open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  return g.translate(x, y + h / 2, z);
}
/** A round bar from a to b (Vector3). */
export function rod(a, b, r, seg = 8, r1 = r) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r, len, seg, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, V(1, 1, 1)));
}
/** A rectangular beam from a to b, w across and d deep. */
export function beam(a, b, w, d = w) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, V(1, 1, 1)));
}
/** A hose, cable or bent pipe through points [[x, y, z], ...]. */
export function tube(points, r, seg = 6, steps = 0, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => V(p[0], p[1], p[2])), closed, "centripetal");
  return new THREE.TubeGeometry(curve, steps || Math.max(8, points.length * 6), r, seg, closed);
}
/** A turned part: profile [[radius, y], ...] spun about the vertical axis. */
export function lathe(profile, seg = 24) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}
/** A flat outline [[x, y], ...] pushed `depth` along z, centred on z = 0. */
export function extrude(outline, depth, holes = []) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  return g.translate(0, 0, -depth / 2);
}
/** Move a geometry: turn it (rx, ry, rz in YXZ order), then put it at (x, y, z). */
export function at(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
/** Both faces of an open surface (a dish, a guard, a flap), for one-sided materials. */
export function twoSided(g) {
  const src = g.index ? g.toNonIndexed() : g;
  const back = src.clone();
  const p = back.attributes.position, n = back.attributes.normal;
  for (let i = 0; i < p.count; i += 3) {
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, bx, by, bz);
    if (n) {
      const nx = n.getX(i + 1), ny = n.getY(i + 1), nz = n.getZ(i + 1);
      n.setXYZ(i + 1, n.getX(i + 2), n.getY(i + 2), n.getZ(i + 2));
      n.setXYZ(i + 2, nx, ny, nz);
    }
  }
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  for (const k of Object.keys(src.attributes)) if (k !== "position" && k !== "normal") (src.deleteAttribute(k), back.deleteAttribute(k));
  return mergeGeometries([src, back], false);
}
const H = Math.PI / 2;
/** Flat facets: folded or welded plate, not a smooth pipe. */
export const flat = (g) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
};
/** A hex bolt head or nut (or a round boss with more sides) standing on y,
 *  without its hidden underside. */
export function bolt(r, h, x = 0, y = 0, z = 0, seg = 6) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  g.setIndex([...g.index.array].slice(0, seg * 9));
  return g.translate(x, y + h / 2, z);
}
/** A square section that tapers from w0 at the bottom to w1 at the top. */
export function taper(w0, w1, h, x, y, z) {
  const g = new THREE.CylinderGeometry(w1 / Math.SQRT2, w0 / Math.SQRT2, h, 4, 1);
  return flat(g.rotateY(Math.PI / 4).translate(x, y + h / 2, z));
}
/** Rounded rectangle outline, w by h about the origin, corner radius r. */
export function rrect(w, h, r, n = 3) {
  const pts = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n) * H;
      pts.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]);
    }
  });
  return pts;
}

/** A tyre on its rim, axle along z, centred on the origin, outer face toward
 *  +z: grooved tread, rounded shoulders, a dished steel rim with hand holes,
 *  hub and wheel nuts. Returns { rubber, rim, dark } (lists of geometry). */
export function wheel(R, width, { rimR = R * 0.56, nuts = 10, dish = width * 0.28, holes = 5 } = {}) {
  const w2 = width / 2, sh = Math.min(R * 0.12, w2 * 0.45), gd = R * 0.022;
  // tread with three grooves, shoulders, sidewalls down to the bead
  const prof = [[rimR, -w2 * 0.8], [R - sh * 1.8, -w2], [R - sh * 0.4, -w2 * 0.93], [R, -w2 * 0.68]];
  for (const g of [-0.38, 0, 0.38]) {
    const c = g * w2;
    prof.push([R, c - w2 * 0.09], [R - gd, c - w2 * 0.055], [R - gd, c + w2 * 0.055], [R, c + w2 * 0.09]);
  }
  prof.push([R, w2 * 0.68], [R - sh * 0.4, w2 * 0.93], [R - sh * 1.8, w2], [rimR, w2 * 0.8]);
  const tyre = twoSided(lathe(prof, 32)).rotateX(Math.PI / 2);
  const zOut = w2 * 0.8, zDisc = zOut - dish;
  const zc = (g, z) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  const rim = [];
  // rim lip, the dish running in from it, and the wheel disc
  rim.push(new THREE.TorusGeometry(rimR * 0.985, width * 0.03, 6, 28).translate(0, 0, zOut));
  rim.push(twoSided(new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.9, dish, 28, 1, true)).rotateX(Math.PI / 2).translate(0, 0, zOut - dish / 2));
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.91, rimR * 0.91, width * 0.05, 28), zDisc - width * 0.025));
  // inner side closed with a plain disc
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, width * 0.04, 20), -zOut));
  // hub with its cap, and the ring of wheel nuts
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.3, rimR * 0.36, dish * 0.75, 16), zDisc + dish * 0.375));
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.17, rimR * 0.22, dish * 0.3, 12), zDisc + dish * 0.9));
  for (let k = 0; k < nuts; k++) {
    const a = (k / nuts) * Math.PI * 2;
    rim.push(zc(new THREE.CylinderGeometry(rimR * 0.045, rimR * 0.045, width * 0.07, 6), zDisc + width * 0.035).translate(Math.cos(a) * rimR * 0.5, Math.sin(a) * rimR * 0.5, 0));
  }
  // hand holes read as dark ovals in the disc
  const dark = [];
  for (let k = 0; k < holes; k++) {
    const a = ((k + 0.5) / holes) * Math.PI * 2;
    const h = zc(new THREE.CylinderGeometry(rimR * 0.11, rimR * 0.11, 0.004, 12), zDisc + 0.003);
    h.scale(1.5, 1, 1).rotateZ(a + Math.PI / 2).translate(Math.cos(a) * rimR * 0.73, Math.sin(a) * rimR * 0.73, 0);
    dark.push(h);
  }
  return { rubber: [tyre], rim, dark };
}

/** Named buckets of geometry, one per material. */
export class Parts {
  constructor() {
    this.buckets = new Map();
  }
  /** Add geometries (or arrays of them) to a bucket. */
  add(name, ...items) {
    let list = this.buckets.get(name);
    if (!list) this.buckets.set(name, (list = []));
    for (const it of items.flat(Infinity)) if (it) list.push(it);
    return this;
  }
  /** Everything added inside fn is turned by ry and moved to (x, z). */
  group(x, z, ry, fn) {
    const sub = new Parts();
    fn(sub);
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
    for (const [name, list] of sub.buckets) this.add(name, list.map((g) => g.applyMatrix4(m)));
    return this;
  }
  triangles() {
    let n = 0;
    for (const list of this.buckets.values()) for (const g of list) n += (g.index ? g.index.count : g.attributes.position.count) / 3;
    return Math.round(n);
  }
  /** One merged geometry per bucket (position, normal and, for decals, the
   *  paint on each corner, what it turns to far off and its layer).
   *  Indexed: a part keeps the vertices its faces share, which is about half
   *  the vertex work of handing the card three corners per triangle. Each
   *  thing added stays a group of its own in the merged part, so the line
   *  sketch can tell one piece from another (a group costs nothing to draw:
   *  a part with one material is drawn whole). */
  merged() {
    const out = new Map();
    for (const [name, list] of this.buckets) {
      if (!list.length) continue;
      const decals = name === "decal";
      for (const g of list) {
        if (decals) {
          // (a part put in the decal bucket as it came is white paint; one
          // that is no mark stays as it is at any range, and lies in no layer)
          if (!g.attributes.color) paints(g, "#ffffff");
          for (const [k, n] of [["aFar", 4], ["aLayer", 1]]) if (!g.attributes[k]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * n), n));
        }
        for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && !(decals && (k === "color" || k === "aFar" || k === "aLayer"))) g.deleteAttribute(k);
        if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
      }
      out.set(name, mergeGeometries(list, true));
    }
    return out;
  }
}

// ---- decals: plates, lettering, stripes and stencils, as shapes ----
// Nothing here is a picture. A plate is flat geometry, and what is written on
// it is more flat geometry lying on it: every letter is triangles in its own
// paint, cut along the letter's outline, and the colour rides on the corners.
// So a line of lettering has the frame's own edge at any range, a hand's
// width away as across the yard, and there is no sheet whose pixels could
// show. (It was a 2D canvas painted at load and stuck on as a texture, 240
// pixels for a 0.66 m plate: a metre away each of them covered four pixels
// of a laptop's screen. The rule since: no content goes through a
// texture.)
//
// The outlines of letters come from the page's own font: each glyph is drawn
// once, large, on a scratch 2D canvas, and the line where it is half covered
// is traced into polygons (glyph()). That canvas is a ruler, not a texture:
// nothing ever samples it again.
//
// Marks lie on their plate in layers: the plate, what is painted on it, what
// is painted on that. They share one plane, and each layer is drawn a hair
// nearer in depth only (aLayer, materials.js), by the same few steps of the
// depth buffer at any range, so a mark never flickers against what it lies
// on and never stands off it either. (First the plate was cut round every
// letter instead, so that nothing overlapped. That made it fans of triangles
// a pixel wide from its corners to each corner of each letter, and a card
// shades a pixel once for every triangle that touches it: with two signs in
// view the lettering cost 0.45 ms of a 15 ms frame on an Apple-silicon laptop. In
// layers it is 0.35, and nothing at all while no lettering is in view.)
//
// A texture did one thing geometry does not: far off, where a letter's
// stroke is thinner than a pixel, it handed over the average of the letters
// and the plate. Triangles that thin are hit or missed whole, and a line of
// lettering across the yard would sparkle as the camera moves. So every
// corner also carries what its mark turns to when it is too small to draw
// (aFar: that paint, and one over the mark's stroke in metres), and the
// material goes over to it as the stroke nears a pixel (materials.js).
/** What was made of marks so far (study().marks). */
export const marks = { glyphs: 0, letters: 0, outlines: 0, corners: 0 };
const linear = (css) => {
  const c = new THREE.Color(css);
  return [c.r, c.g, c.b];
};
/** Give every corner of a part one paint (a CSS colour). */
export function paints(g, css) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3), v = linear(css);
  for (let i = 0; i < n; i++) c.set(v, 3 * i);
  g.deleteAttribute("uv");
  return g.setAttribute("color", new THREE.BufferAttribute(c, 3));
}
const area = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
};
const inside = (p, [x, y]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};
/**
 * Flat art from closed outlines that never cross: loops is a list of
 * [points, paint, far], points as [x, y] in metres. An outline is filled
 * with its paint and lies on whatever outline holds it: the plate first,
 * then a letter on the plate. An outline in the paint of what its holder
 * lies on is a hole in its holder instead (the counter of an O in the
 * plate's paint, the inside of a border's line): the plate shows through.
 * `far`, if given, is [paint, stroke]: what the outline's corners turn to
 * once a mark `stroke` metres thick is too small to draw. Returns one
 * geometry in the XY plane facing +z, with the layer of every corner
 * (aLayer), the top layer first so that a card which shades in the order
 * drawn skips what is covered.
 */
export function inlay(loops) {
  const L = loops.map(([pts, paint, far]) => ({ pts: area(pts) < 0 ? pts.slice().reverse() : pts, paint, far, a: Math.abs(area(pts)), up: null, under: null, kids: [] }));
  // each outline's holder is the smallest one that holds it
  L.forEach((l, i) => {
    L.forEach((m, j) => {
      if (i !== j && m.a > l.a && (!l.up || m.a < l.up.a) && inside(m.pts, l.pts[0])) l.up = m;
    });
  });
  // from the largest in: a hole in its holder, or a layer on what it lies on
  // (floor: the filled outline seen inside this one, itself unless it is a
  // hole; under: the filled outline it lies on)
  for (const l of L.slice().sort((p, q) => q.a - p.a)) {
    const h = l.up, below = h && !h.hole ? h.under : null;
    l.hole = !!below && l.paint === below.paint;
    if (l.hole) (l.floor = below), h.kids.push(l);
    else (l.floor = l), (l.under = h ? h.floor : null), (l.layer = l.under ? l.under.layer + 1 : 0);
  }
  const pos = [], col = [], far = [], lay = [], index = [];
  const v2 = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
  for (const l of L.filter((m) => !m.hole).sort((p, q) => q.layer - p.layer)) {
    const base = pos.length / 3, paint = linear(l.paint), all = [l, ...l.kids];
    const f = l.far ? [...(typeof l.far[0] === "string" ? linear(l.far[0]) : l.far[0]), 1 / l.far[1]] : [0, 0, 0, 0];
    const P = all.flatMap((m) => m.pts);
    for (const [x, y] of P) pos.push(x, y, 0), col.push(...paint), far.push(...f), lay.push(l.layer);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2(l.pts), l.kids.map((k) => v2(k.pts)))) {
      // (every face turned toward +z, whichever way the cutter handed it over)
      const turn = (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
      if (turn > 0) index.push(base + a, base + b, base + c);
      else if (turn < 0) index.push(base + a, base + c, base + b);
    }
  }
  marks.outlines += L.length;
  marks.corners += pos.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aFar", new THREE.Float32BufferAttribute(far, 4));
  g.setAttribute("aLayer", new THREE.Float32BufferAttribute(lay, 1));
  g.setIndex(index);
  return g;
}
/** A rectangle's outline: x0, y0, x1, y1. */
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/**
 * The strip a line of lettering stands in, as an outline for inlay(): the
 * plate's own paint, `pad` of room round the line, turning with the line to
 * what the two average to once the letters are too small to draw (so a far
 * line is a bar of the right grey, not letters gone pale). Returns
 * [outline, ground, far] and the strip's box as [x0, y0, x1, y1].
 */
export function strip(loops, ground, pad) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [pts] of loops) for (const [x, y] of pts) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  return { loop: [rect(...box), ground, loops[0][2]], box };
}

// Trace the half-covered line of a coverage grid (w by h values, 0..1) into
// closed outlines, each corner placed between two grid points where the
// coverage crosses a half; then drop every corner that lies within `tol` of
// the line through its neighbours.
function trace(a, w, h, tol) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]);
  // an edge of the grid is named by its lower corner and its direction
  const key = (x, y, d) => (y * (w + 2) + x) * 2 + d;
  const cross = (x0, y0, x1, y1) => {
    const v0 = at(x0, y0), v1 = at(x1, y1), t = (0.5 - v0) / (v1 - v0);
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  const next = new Map(), where = new Map();
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const tl = at(x, y) >= 0.5, tr = at(x + 1, y) >= 0.5, br = at(x + 1, y + 1) >= 0.5, bl = at(x, y + 1) >= 0.5;
      const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = key(x + 1, y + 1, 0), R = key(x + 2, y + 1, 1), B = key(x + 1, y + 2, 0), Lf = key(x + 1, y + 1, 1);
      if (!where.has(T) && tl !== tr) where.set(T, cross(x, y, x + 1, y));
      if (!where.has(R) && tr !== br) where.set(R, cross(x + 1, y, x + 1, y + 1));
      if (!where.has(B) && bl !== br) where.set(B, cross(x, y + 1, x + 1, y + 1));
      if (!where.has(Lf) && tl !== bl) where.set(Lf, cross(x, y, x, y + 1));
      // segments run with the covered side on their left (the grid's y points down)
      const seg = (p, q) => next.set(p, q);
      switch (code) {
        case 1: seg(B, Lf); break;
        case 2: seg(R, B); break;
        case 3: seg(R, Lf); break;
        case 4: seg(T, R); break;
        case 5: seg(T, Lf), seg(B, R); break;
        case 6: seg(T, B); break;
        case 7: seg(T, Lf); break;
        case 8: seg(Lf, T); break;
        case 9: seg(B, T); break;
        case 10: seg(Lf, B), seg(R, T); break;
        case 11: seg(R, T); break;
        case 12: seg(Lf, R); break;
        case 13: seg(B, R); break;
        case 14: seg(Lf, B); break;
      }
    }
  }
  const out = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    for (let k = start; next.has(k); ) {
      loop.push(where.get(k));
      const n = next.get(k);
      next.delete(k);
      k = n;
    }
    // thin it: keep the corner farthest from the chord while it is over tol
    const keep = new Uint8Array(loop.length);
    let far = 0, fd = 0;
    loop.forEach((p, i) => {
      const d = Math.hypot(p[0] - loop[0][0], p[1] - loop[0][1]);
      if (d > fd) (fd = d), (far = i);
    });
    keep[0] = keep[far] = 1;
    const thin = (i0, i1) => {
      const n = loop.length, [ax, ay] = loop[i0 % n], [bx, by] = loop[i1 % n], len = Math.hypot(bx - ax, by - ay) || 1;
      let worst = -1, wd = tol;
      for (let i = i0 + 1; i < i1; i++) {
        const [px, py] = loop[i % n], d = Math.abs((px - ax) * (by - ay) - (py - ay) * (bx - ax)) / len;
        if (d > wd) (wd = d), (worst = i);
      }
      if (worst < 0) return;
      keep[worst % n] = 1;
      thin(i0, worst), thin(worst, i1);
    };
    thin(0, far), thin(far, loop.length);
    // (and no corner twice: a crossing can fall on a grid point from two sides)
    const pts = loop.filter((p, i) => keep[i]).filter((p, i, a) => Math.hypot(p[0] - a[(i + 1) % a.length][0], p[1] - a[(i + 1) % a.length][1]) > 1e-3);
    if (pts.length >= 3) out.push(pts);
  }
  return out;
}
// One glyph's outlines at a size of 1 (y up, the baseline at 0, x from the
// pen), traced once from the page's font and kept.
const GLYPH = 144, FONT = '800 1px "Archivo Variable"', glyphs = new Map(), types = new Map();
// how far an outline may stray from the letter (metres: a third of a pixel
// with the camera a forearm from the plate), and the steps its tracing is
// thinned in (pixels of the ruler)
const TRUE = 0.0003, TOLS = [0.3, 0.45, 0.65, 0.95, 1.4];
let ruler = null;
function rule(font) {
  if (!ruler) {
    const canvas = document.createElement("canvas");
    canvas.width = GLYPH * 2;
    canvas.height = Math.round(GLYPH * 1.6);
    ruler = canvas.getContext("2d", { willReadFrequently: true });
  }
  ruler.font = font.replace("1px", `${GLYPH}px`);
  ruler.textAlign = "left";
  ruler.textBaseline = "alphabetic";
  return ruler;
}
function glyph(ch, font, tol) {
  const id = tol + font + ch;
  if (glyphs.has(id)) return glyphs.get(id);
  const c = rule(font), w = c.canvas.width, h = c.canvas.height, ox = Math.round(GLYPH * 0.5), oy = Math.round(GLYPH * 1.15);
  c.clearRect(0, 0, w, h);
  c.fillText(ch, ox, oy);
  const img = c.getImageData(0, 0, w, h).data, a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = img[4 * i + 3] / 255;
  const loops = trace(a, w, h, tol).map((l) => l.map(([x, y]) => [(x - ox) / GLYPH, (oy - y) / GLYPH]));
  glyphs.set(id, loops);
  marks.glyphs++;
  return loops;
}
// A font's own measures at a size of 1: how far the middle of its body lies
// above the line the letters stand on, and how tall its capitals are.
function type(font) {
  if (types.has(font)) return types.get(font);
  const c = rule(font), cap = c.measureText("H").actualBoundingBoxAscent / GLYPH;
  c.textBaseline = "middle";
  const t = { cap, mid: cap - c.measureText("H").actualBoundingBoxAscent / GLYPH };
  types.set(font, t);
  return t;
}
/**
 * A line of lettering as outlines for inlay(): `size` is the font's size in
 * metres, (x, y) the middle of the line (y: the middle of the type's body,
 * which is the middle of its capitals to a hair), `fit` the most room it
 * may take across (it is squeezed sideways to fit, as a sign writer would).
 * Every outline comes with the paint of what is inside it, `ink` for a
 * letter and `ground` for a counter, and with what the line turns to when
 * it is too far off to draw: the two paints mixed by how much of the line
 * is ink.
 */
export function lettering(text, size, x, y, ink, ground, fit = Infinity, font = FONT) {
  const { cap, mid } = type(font), c = rule(font);
  const wide = c.measureText(text).width / GLYPH;
  const sx = Math.min(1, fit / (wide * size)) * size, x0 = x - (wide * sx) / 2, y0 = y - mid * size, out = [];
  // An outline keeps within TRUE metres of the letter's own curve, and no
  // corner more than that asks for: a 4 cm letter is a third of the corners
  // of a 15 cm one. Every corner is a triangle the card shades wherever it
  // touches a pixel, in every drawing of the scene, so corners are paid for
  // only while the lettering is in view (see the note on cost above).
  const want = (TRUE * GLYPH) / Math.min(sx, size), tol = TOLS.findLast((t) => t <= want) ?? TOLS[0];
  let inked = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === " ") continue;
    // (the pen's place before this letter, kerning and all)
    rule(font);
    const pen = (c.measureText(text.slice(0, i + 1)).width - c.measureText(ch).width) / GLYPH;
    for (const l of glyph(ch, font, tol)) {
      const pts = l.map(([gx, gy]) => [x0 + (pen + gx) * sx, y0 + gy * size]), a = area(pts);
      inked += a;
      out.push([pts, a > 0 ? ink : ground]);
    }
    marks.letters++;
  }
  const share = Math.max(0, Math.min(1, inked / (wide * sx * cap * size || 1))), a = linear(ink), b = linear(ground);
  const far = [b.map((v, i) => v + (a[i] - v) * share), 0.16 * Math.min(sx, size)];
  for (const l of out) l.push(far);
  return out;
}
/** Diagonal hazard stripes over a w x h plate, two paints, as loops for inlay(). */
export function hazard(w, h, a = "#d9a514", b = "#161616", pitch = h) {
  const out = [[rect(-w / 2, -h / 2, w / 2, h / 2), a]];
  for (let x = -w / 2 - h; x < w / 2; x += pitch) {
    // a slanted bar, cut to the plate
    let p = [[x, -h / 2], [x + pitch / 2, -h / 2], [x + pitch / 2 + h, h / 2], [x + h, h / 2]];
    for (const [nx, lim] of [[1, w / 2 - 1e-4 * w], [-1, w / 2 - 1e-4 * w]]) {
      const q = [];
      for (let i = 0; i < p.length; i++) {
        const u = p[i], v = p[(i + 1) % p.length], du = nx * u[0] - lim, dv = nx * v[0] - lim;
        if (du <= 0) q.push(u);
        if (du < 0 !== dv < 0 && du !== 0 && dv !== 0) q.push([u[0] + ((v[0] - u[0]) * du) / (du - dv), u[1] + ((v[1] - u[1]) * du) / (du - dv)]);
      }
      p = q;
    }
    // (inset a hair, so that a bar never shares an edge with the plate's own outline)
    if (p.length >= 3 && Math.abs(area(p)) > 1e-8) out.push([p.map(([px, py]) => [px, py * (1 - 1e-4)]), b]);
  }
  return out;
}
/**
 * Cut a part into n bands along its own u (0..1) and paint them a, b, a, ...
 * (bands round a bollard, along a bumper). Every triangle is cut where a
 * band ends, so the bands have geometry's edge.
 */
export function banded(g, n, a, b) {
  const src = g.index ? g.toNonIndexed() : g, P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
  const pos = [], nor = [], col = [], ca = linear(a), cb = linear(b);
  for (let t = 0; t < P.count; t += 3) {
    const tri = [0, 1, 2].map((k) => ({ p: [P.getX(t + k), P.getY(t + k), P.getZ(t + k)], n: [N.getX(t + k), N.getY(t + k), N.getZ(t + k)], u: U.getX(t + k) * n }));
    const lo = Math.max(0, Math.min(n - 1, Math.floor(Math.min(tri[0].u, tri[1].u, tri[2].u) + 1e-6))), hi = Math.max(lo, Math.min(n - 1, Math.ceil(Math.max(tri[0].u, tri[1].u, tri[2].u) - 1e-6) - 1));
    for (let k = lo; k <= hi; k++) {
      let poly = tri;
      for (const [s, lim] of [[1, k + 1], [-1, -k]]) {
        const q = [];
        for (let i = 0; i < poly.length; i++) {
          const u = poly[i], v = poly[(i + 1) % poly.length], du = s * u.u - lim, dv = s * v.u - lim;
          if (du <= 0) q.push(u);
          if (du < 0 !== dv < 0 && du !== 0 && dv !== 0) {
            const f = du / (du - dv), mix = (x, y) => x.map((e, m) => e + (y[m] - e) * f);
            q.push({ p: mix(u.p, v.p), n: mix(u.n, v.n), u: u.u + (v.u - u.u) * f });
          }
        }
        poly = q;
      }
      for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) pos.push(...v.p), nor.push(...v.n), col.push(...(k % 2 ? cb : ca));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** An upright box a walking body can't enter: centre, half sizes along its own
 *  x and z, and its turn about the vertical. */
export function solid(cx, cz, hx, hz, ry = 0) {
  return { cx, cz, hx, hz, ry };
}
/** The same thing from a local box [x0, x1] x [z0, z1] of something placed at
 *  (x, z) and turned ry with makeRotationY. */
export function solidLocal(x, z, ry, x0, x1, z0, z1) {
  const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2;
  const c = Math.cos(ry), s = Math.sin(ry);
  return { cx: x + lx * c + lz * s, cz: z - lx * s + lz * c, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, ry };
}
/** What stops a walker round something round, radius R (a tank, a tower, a
 *  dome's ring): four bars reaching R out each way, 0.84 R wide, every 45
 *  degrees, which leave no gap out to R and reach at most 8% past it. */
export const roundSolid = (cx, cz, R, ry = 0) => [0, 1, 2, 3].map((k) => solid(cx, cz, R, R * 0.42, ry + (k * Math.PI) / 4));
/** A solid along a straight run on the ground from a to b ([x, z]): a pipe, a wall, a kerb; hw either side and past each end. */
export function runSolid(a, b, hw) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return solidLocal((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), -hw, hw, -len / 2 - hw, len / 2 + hw);
}
