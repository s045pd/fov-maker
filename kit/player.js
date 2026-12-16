// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The visitor is the camera: a small camera strapped to the chest of someone
// walking the place. Keyboard, mouse, touch and gamepad move the body; the
// camera rides on it with the step bounce, torso sway and the wind shoving
// at it, so it never moves like a floating game camera. A gamepad (an Xbox
// pad, or any the browser maps as standard) needs no mouse: its A button or
// either stick takes over from the walk the page plays by itself. In a
// headset (vr.js) the body is the visitor's own and this file only says where
// a step may go (stepTo, free, clearance).
import * as THREE from "three";
import { BODY, WORLD } from "./config.js";
import { toSolid, pushOut, gapTo, pathAt as along, pathClearance, walkTimeline } from "./engine.js";

export const EYE = BODY.eye;

function smoothNoise(t, seed) {
  // sum of incommensurate sines, cheap and repeatable
  return (
    Math.sin(t * 1.13 + seed) * 0.5 +
    Math.sin(t * 2.71 + seed * 1.7) * 0.3 +
    Math.sin(t * 5.37 + seed * 2.3) * 0.2
  );
}

/**
 * colliders: the scene's solids. path: the walk the page plays until someone
 * takes over, as [[x, z], ...] (also what a capture records). shots: the six
 * fixed lookdev frames, each { name, pos: [x, y, z], look: [x, y, z], roll }.
 * gusts: 0..1, how hard the wind shoves the camera. push: optional
 * (pos, dt) => void for anything else that moves the body (wind in the open,
 * a slope, a conveyor). onEngage: called when a gamepad takes over.
 * heightAt: (x, z) => metres, where feet stand on uneven ground (config.js
 * WORLD.terrain; flat ground at 0 without it). stops: where the page's own
 * walk stands still (PLACE.stops: [{ at, for, look }], `at` a point of the
 * path, `for` seconds, `look` [x, y, z] the thing the walker turns to while
 * standing there); with any, the walk goes at BODY.walk and stands at its
 * last point for what is left of the stage (engine.js walkTimeline), and
 * rest: { look } says what is looked at from there.
 */
export function createPlayer({ camera, canvas, colliders, path, shots = [], gusts = 0, calm = false, bounds = WORLD.walk, push = null, onEngage = null, heightAt = null, stops = null, rest = null }) {
  const floorAt = heightAt ?? (() => 0);
  // the feet's height, eased so a step down a lump does not jolt the camera
  let feet = null;
  const PATH = path, SHOTS = shots, storm = gusts;
  const pos = new THREE.Vector3(PATH[0][0], 0, PATH[0][1]);
  // facing down the first leg of the walk
  let yaw = Math.atan2(-(PATH[1][0] - PATH[0][0]), -(PATH[1][1] - PATH[0][1])), pitch = -0.03;
  let yawS = yaw, pitchS = pitch;
  let speed = 0, phase = 0;
  let engaged = false;
  let shot = null;
  const keys = new Set();
  const move = new THREE.Vector2();
  const look = new THREE.Vector2();
  const touch = { move: null, look: null };

  // ---- input ----
  addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  canvas.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement === canvas || (e.buttons & 1 && engaged)) {
      look.x += e.movementX;
      look.y += e.movementY;
    }
  });
  const tp = (t) => ({ x: t.clientX, y: t.clientY, id: t.identifier });
  canvas.addEventListener(
    "touchstart",
    (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && !touch.move) touch.move = { ...tp(t), ox: t.clientX, oy: t.clientY };
        else if (!touch.look) touch.look = tp(t);
      }
    },
    { passive: true },
  );
  canvas.addEventListener(
    "touchmove",
    (e) => {
      for (const t of e.changedTouches) {
        if (touch.move && t.identifier === touch.move.id) {
          touch.move.x = t.clientX;
          touch.move.y = t.clientY;
        } else if (touch.look && t.identifier === touch.look.id) {
          look.x += (t.clientX - touch.look.x) * 2.2;
          look.y += (t.clientY - touch.look.y) * 2.2;
          touch.look.x = t.clientX;
          touch.look.y = t.clientY;
        }
      }
    },
    { passive: true },
  );
  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (touch.move && t.identifier === touch.move.id) touch.move = null;
      if (touch.look && t.identifier === touch.look.id) touch.look = null;
    }
  };
  canvas.addEventListener("touchend", endTouch);
  canvas.addEventListener("touchcancel", endTouch);

  let solids = colliders.map(toSolid);
  const collide = (p, r = 0.38) => {
    pushOut(p, solids, r);
    p.z = Math.max(bounds.z0, Math.min(bounds.z1, p.z));
    p.x = Math.max(bounds.x0, Math.min(bounds.x1, p.x));
  };
  // A body may stand at p when p is inside the walk's bounds and no solid
  // pushes it. (Not collide() and compare: a solid reaching past the bounds
  // pushes a point on the bound outwards, the clamp puts it straight back,
  // and a point inside a building at the edge of the walk passes for free.)
  const stands = (p) => {
    if (p.x < bounds.x0 || p.x > bounds.x1 || p.z < bounds.z0 || p.z > bounds.z1) return false;
    const x = p.x, z = p.z;
    pushOut(p, solids, 0.38);
    return Math.hypot(p.x - x, p.z - z) < 1e-6;
  };
  const clearance = (x, z) => gapTo(solids, x, z);
  const probe = new THREE.Vector3();
  // a gamepad's say: a stick off its rest, or A pressed
  const padSays = (pad) => pad.axes.some((v) => Math.abs(v) > 0.3) || !!pad.buttons[0]?.pressed;

  const pathAt = (u) => along(PATH, u);
  // the walk with its stops, laid out once for the stage's length
  const STOPS = stops?.length ? stops : null;
  let laid = null, walkYaw = null, walkT = 0;
  const walkOf = (duration) => (laid && laid.duration === duration ? laid : (laid = Object.assign(walkTimeline(PATH, { speed: BODY.walk, stops: STOPS, duration }), { duration })));
  // an angle's short way round: a walk that heads up +z has its heading at
  // the seam of atan2, and a turn taken the long way is a spin on the spot
  const short = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  const ease = (x) => x * x * (3 - 2 * x);

  const tmpQ = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, "YXZ");
  let gustNow = 0;
  return {
    get gust() {
      return gustNow;
    },
    get speed() {
      return speed;
    },
    get stepPhase() {
      return phase;
    },
    get engaged() {
      return engaged;
    },
    /** Whether a key, a thumb or a gamepad stick is moving the body now. */
    get active() {
      if (keys.size > 0 || touch.move || touch.look) return true;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) if (pad && pad.axes.some((v) => Math.abs(v) > 0.15)) return true;
      return false;
    },
    get position() {
      return pos;
    },
    get yaw() {
      return yaw;
    },
    /** Where feet stand at (x, z): the scene's ground (0 on flat ground). */
    groundAt: (x, z) => floorAt(x, z),
    /** What stops a walker has changed: the solids as they now are. */
    resolid(list) {
      solids = list.map(toSolid);
    },
    engage() {
      engaged = true;
      shot = null;
    },
    /** Turn the body to face a heading (radians, 0 looks down -z). */
    face(y) {
      yaw = yawS = y;
    },
    /** Stand the body at (x, z), pushed clear of anything there. */
    place(x, z) {
      pos.set(x, 0, z);
      collide(pos);
    },
    /** For a headset: how far a step from (x0, z0) toward (x1, z1) gets,
     *  taken in pieces of 10 cm, each pushed clear of every solid and kept
     *  inside the walk (so a step along a wall slides on it). Written into
     *  `out` ([x, z]); nothing is made. */
    stepTo(x0, z0, x1, z1, out) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
      probe.set(x0, 0, z0);
      for (let i = 0; i < n; i++) {
        probe.x += (x1 - x0) / n;
        probe.z += (z1 - z0) / n;
        collide(probe);
      }
      out[0] = probe.x;
      out[1] = probe.z;
      return out;
    },
    /** clear(), making nothing (for a headset's every frame). */
    free(x, z) {
      return stands(probe.set(x, 0, z));
    },
    /** Would a body standing at (x, z) be pushed out of anything? */
    clear(x, z) {
      return stands(new THREE.Vector3(x, 0, z));
    },
    /** How far the walk the page plays by itself stays from every solid:
     *  the smallest gap in metres over n samples of the path. */
    pathClearance(n = 240) {
      return pathClearance(PATH, solids, n);
    },
    /** Gap from (x, z) to the nearest solid, negative inside one. */
    clearance,
    /** How hard the wind gusts at time t, 0..1 (for a headset, whose body
     *  update() does not move). */
    gustAt: (t) => Math.max(0, smoothNoise(t * 0.33, 11)) * storm,
    /** A fixed lookdev shot: an index into SHOTS, or { pos, look, roll }. */
    setShot(i) {
      shot = typeof i === "object" ? i : SHOTS[i] ?? null;
    },
    /** Advance the body and place the camera. t is stage time. */
    update(dt, t, duration) {
      if (shot) {
        camera.position.set(...shot.pos);
        camera.up.set(0, 1, 0);
        camera.lookAt(...shot.look);
        // a chest mount never sits level, and the wind still leans on it
        camera.rotateZ(shot.roll || 0);
        const g = storm * 0.004;
        camera.rotateZ(smoothNoise(t * 1.6, 3) * g);
        camera.rotateX(smoothNoise(t * 1.9, 7) * g * 0.6);
        return;
      }
      let mx = 0, mz = 0, run = false;
      if (!engaged && navigator.getGamepads) {
        for (const pad of navigator.getGamepads()) {
          if (!pad || !padSays(pad)) continue;
          engaged = true;
          shot = null;
          onEngage?.();
          break;
        }
      }
      if (engaged) {
        if (keys.has("KeyW") || keys.has("ArrowUp")) mz += 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) mz -= 1;
        if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
        if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
        run = keys.has("ShiftLeft") || keys.has("ShiftRight");
        if (touch.move) {
          const dx = (touch.move.x - touch.move.ox) / 60, dy = (touch.move.y - touch.move.oy) / 60;
          mx += Math.max(-1, Math.min(1, dx));
          mz -= Math.max(-1, Math.min(1, dy));
          run = Math.hypot(dx, dy) > 1.4;
        }
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const pad of pads) {
          if (!pad) continue;
          const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
          mx += dz(pad.axes[0]);
          mz -= dz(pad.axes[1]);
          look.x += dz(pad.axes[2]) * 900 * dt;
          look.y += dz(pad.axes[3]) * 600 * dt;
          if (pad.buttons[10]?.pressed || pad.buttons[6]?.value > 0.5) run = true;
        }
        yaw -= look.x * 0.0022;
        pitch -= look.y * 0.0022;
        // a chest mount turns with the torso: it can dip a long way, but it
        // only tips back as far as someone leaning back to look up
        pitch = Math.max(BODY.pitch[0], Math.min(BODY.pitch[1], pitch));
        look.set(0, 0);
        const len = Math.hypot(mx, mz);
        if (len > 1) (mx /= len), (mz /= len);
        move.set(mx, mz);
        const target = (run ? BODY.run : BODY.walk) * Math.min(1, len);
        speed += (target - speed) * (1 - Math.exp(-dt / 0.35));
        if (len > 0.01) {
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          const vx = (fx * mz + rx * mx) / Math.max(len, 1e-3), vz = (fz * mz + rz * mx) / Math.max(len, 1e-3);
          pos.x += vx * speed * dt;
          pos.z += vz * speed * dt;
        }
        if (push) push(pos, dt);
        collide(pos);
      } else if (STOPS) {
        // the walk the page plays by itself, standing where the place says
        const w = walkOf(duration).at(t % duration);
        pos.set(w.x, 0, w.z);
        collide(pos);
        const [x0, z0] = pathAt(Math.max(0, w.u - 0.01)), [x2, z2] = pathAt(Math.min(1, w.u + 0.02));
        const heading = Math.atan2(-(x2 - x0), -(z2 - z0));
        // walking, the chest wanders with the walker's interest; standing, it
        // turns to what the stop is for and holds there
        const k = ease(w.stand), seen = (w.stop >= 0 ? (STOPS[w.stop] ?? rest) : null)?.look;
        yaw = heading + smoothNoise(t * 0.25, 1) * (0.35 - 0.3 * k);
        pitch = -0.04 + smoothNoise(t * 0.21, 5) * (0.08 - 0.06 * k);
        if (heightAt) pitch += Math.atan((floorAt(x2, z2) - floorAt(w.x, w.z)) / Math.max(0.3, Math.hypot(x2 - w.x, z2 - w.z))) * 0.55 * (1 - k);
        if (seen) {
          const dx = seen[0] - w.x, dz = seen[2] - w.z;
          yaw += short(Math.atan2(-dx, -dz) - heading) * k;
          pitch += (Math.max(BODY.pitch[0], Math.min(BODY.pitch[1], Math.atan2(seen[1] - (floorAt(w.x, w.z) + EYE), Math.hypot(dx, dz)))) + 0.04) * k;
        }
        // a body turns at a body's rate (125 degrees a second at most), and
        // where the stage jumps (the walk beginning again, a capture's seek)
        // the body is simply there, facing its way
        const jump = walkYaw === null || t < walkT || t - walkT > 0.5;
        walkYaw = jump ? yaw : walkYaw + Math.max(-2.2 * dt, Math.min(2.2 * dt, short(yaw - walkYaw)));
        walkT = t;
        if (jump) (yawS = walkYaw), (pitchS = pitch);
        yaw = yawS + short(walkYaw - yawS);
        speed = w.speed;
      } else {
        // the walk the page plays by itself
        const u = (t % duration) / duration;
        const [x, z] = pathAt(u);
        const [x2, z2] = pathAt(Math.min(1, u + 0.02));
        pos.set(x, 0, z);
        collide(pos);
        const heading = Math.atan2(-(x2 - x), -(z2 - z));
        yaw = heading + smoothNoise(t * 0.25, 1) * 0.35;
        pitch = -0.04 + smoothNoise(t * 0.21, 5) * 0.08 + (u > 0.8 ? 0.04 : 0);
        // on a slope the walker looks a little up it (or down it)
        if (heightAt) pitch += Math.atan((floorAt(x2, z2) - floorAt(x, z)) / Math.max(0.3, Math.hypot(x2 - x, z2 - z))) * 0.55;
        speed = BODY.walk;
      }
      // step cycle: a chest cam bounces twice per stride and sways once.
      // BODY.gait is the walker's: steps a second (cadence, runCadence), the
      // bounce and the sway in metres; a person in boots on Earth by default
      const G = BODY.gait ?? {};
      const freq = speed > 2.4 ? G.runCadence ?? 2.6 : G.cadence ?? 1.85;
      phase += dt * freq * Math.PI * 2 * Math.min(1, speed / 1.2);
      // calm (reduced motion): no step bounce, sway or buffeting
      const amp = calm ? 0 : Math.min(1, speed / BODY.walk) * (speed > 2.4 ? 1.7 : 1);
      // a body that stands is not a tripod: the chest rises with each breath
      // and the weight shifts from foot to foot (G.breath: metres of rise, 0
      // for none), whether the page's own walk has stopped or a visitor has
      const idle = calm ? 0 : (1 - Math.min(1, speed / BODY.walk)) * ((G.breath ?? 0.004) / 0.004);
      const breath = Math.sin(t * 1.7) * idle;
      const bob = Math.cos(phase) * (G.bob ?? 0.018) * amp + breath * 0.004;
      const sway = Math.sin(phase * 0.5) * (G.sway ?? 0.014) * amp + smoothNoise(t * 0.45, 21) * 0.007 * idle;
      // body weight: the torso turns after the input, not with it
      const k = 1 - Math.exp(-dt / BODY.lag);
      yawS += short(yaw - yawS) * k;
      pitchS += (pitch - pitchS) * k;
      // wind: slow lean plus gust-driven buffeting
      const gust = Math.max(0, smoothNoise(t * 0.33, 11)) * storm;
      gustNow = gust;
      const buffet = calm ? 0 : (smoothNoise(t * 9.7, 2) * 0.6 + smoothNoise(t * 15.3, 4) * 0.4) * gust * 0.004;
      const lean = calm ? 0 : smoothNoise(t * 0.7, 9) * storm * 0.006;
      const right = new THREE.Vector3(Math.cos(yawS), 0, -Math.sin(yawS));
      // on uneven ground the body rides the slope: the feet follow it a
      // little behind, the way knees take up a lump
      const ground = floorAt(pos.x, pos.z);
      feet = feet === null || dt > 0.5 ? ground : feet + (ground - feet) * (1 - Math.exp(-dt / 0.12));
      camera.position.set(pos.x, feet + EYE + bob, pos.z).addScaledVector(right, sway);
      eul.set(
        pitchS + Math.sin(phase) * 0.004 * amp + buffet * 0.7 + Math.sin(t * 1.7 + 0.6) * 0.004 * idle,
        yawS + Math.sin(phase * 0.5) * 0.012 * amp + buffet + smoothNoise(t * 0.3, 25) * 0.006 * idle,
        Math.sin(phase * 0.5) * 0.012 * amp + lean + buffet * 1.3 + smoothNoise(t * 0.36, 27) * 0.004 * idle,
      );
      tmpQ.setFromEuler(eul);
      camera.quaternion.copy(tmpQ);
    },
  };
}

// ---------------------------------------------------------------- nothing may be walked through
// The rule of the walk: nothing a walker can see at body height may be walked
// through. This is the check for it, for anyone who adds to a scene. It
// lays a grid of points over every drawn surface between shin and head
// height and counts the points where a body could still stand. The answer
// must be none; when it is not, `where` says which spots need a solid.
/**
 * @param scene   the scene
 * @param clear   (x, z) => true when a body may stand there (player.clear)
 * @param low     anything lower is stepped over (metres)
 * @param high    anything higher is walked under
 * @param grain   spacing of the points on a surface
 * @returns {{ points: number, tested: number, where: Array<[number, number, number, object]> }}
 *   points a body could stand on, points tested, and the worst 2 m cells as
 *   [x, z, points, piece]: piece is the first thing found walked through there,
 *   { mesh, size: [x, y, z], low, top } in metres (the box round that one
 *   piece: a 0.35 m step a body is meant to climb reads as size y 0.35)
 */
export function walkThroughs({ scene, clear, low = 0.3, high = 1.75, grain = 0.25, groundAt = null }) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const world = new THREE.Matrix4(), box = new THREE.Box3();
  const seen = new Map(), cells = new Map();
  let points = 0, tested = 0, curO = null, curI = 0, curK = 0;
  const probe = (x, y, z) => {
    // (heights above the ground where it stands: a scene's uneven ground, or 0)
    if (groundAt) y -= groundAt(x, z);
    if (y < low || y > high) return;
    tested++;
    // surfaces are mostly upright, so the same spot on the ground comes up again and again
    const key = Math.round(x * 25) * 100003 + Math.round(z * 25);
    let free = seen.get(key);
    if (free === undefined) seen.set(key, (free = clear(x, z)));
    if (!free) return;
    points++;
    const cell = `${Math.round(x / 2) * 2},${Math.round(z / 2) * 2}`;
    const had = cells.get(cell);
    if (had) had.n++;
    else cells.set(cell, { n: 1, at: { o: curO, i: curI, k: curK } });
  };
  // the piece a triangle belongs to: its group in a merged part (kit.js Parts), else the whole mesh
  const pieceOf = ({ o, i, k }) => {
    const g = o.geometry, pos = g.attributes.position, index = g.index, m = new THREE.Matrix4();
    if (o.isInstancedMesh) (o.getMatrixAt(k, m), m.premultiply(o.matrixWorld));
    else m.copy(o.matrixWorld);
    const grp = g.groups.find((q) => i >= q.start && i < q.start + q.count) ?? { start: 0, count: index ? index.count : pos.count };
    const bb = new THREE.Box3(), v = new THREE.Vector3();
    for (let j = grp.start; j < grp.start + grp.count; j++) bb.expandByPoint(v.fromBufferAttribute(pos, index ? index.getX(j) : j).applyMatrix4(m));
    const r = (x) => Math.round(x * 100) / 100;
    return { mesh: o.name || o.parent?.name || o.material.name || o.type, size: bb.getSize(v).toArray().map(r), low: r(bb.min.y), top: r(bb.max.y) };
  };
  scene.updateMatrixWorld();
  scene.traverse((o) => {
    // rain, spray, glare and sky are drawn by shader, not standing in the place;
    // ferns, grass and other plants a walker pushes through say so (userData.passable)
    if (!o.isMesh || !o.visible || !o.material.visible || o.material.isShaderMaterial || o.userData.passable) return;
    const g = o.geometry, pos = g.attributes.position, index = g.index;
    if (!pos) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const n = index ? index.count : pos.count;
    for (let k = 0, copies = o.isInstancedMesh ? o.count : 1; k < copies; k++) {
      if (o.isInstancedMesh) (o.getMatrixAt(k, world), world.premultiply(o.matrixWorld));
      else world.copy(o.matrixWorld);
      box.copy(g.boundingBox).applyMatrix4(world);
      // (on uneven ground heights count from the ground under each corner)
      if (!groundAt && (box.min.y > high || box.max.y < low)) continue;
      for (let i = 0; i < n; i += 3) {
        a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(world);
        b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(world);
        c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(world);
        let lo = 0, hi = 0;
        if (groundAt) {
          const ga = groundAt(a.x, a.z), gb = groundAt(b.x, b.z), gc = groundAt(c.x, c.z);
          lo = Math.min(ga, gb, gc) - 0.1;
          hi = Math.max(ga, gb, gc) + 0.1;
        }
        if (Math.max(a.y, b.y, c.y) - lo < low || Math.min(a.y, b.y, c.y) - hi > high) continue;
        (curO = o), (curI = i), (curK = k);
        const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        const div = Math.min(40, Math.max(1, Math.ceil(edge / grain)));
        for (let u = 0; u <= div; u++)
          for (let v = 0; v <= div - u; v++) {
            const fu = u / div, fv = v / div, fw = 1 - fu - fv;
            probe(a.x * fu + b.x * fv + c.x * fw, a.y * fu + b.y * fv + c.y * fw, a.z * fu + b.z * fv + c.z * fw);
          }
      }
    }
  });
  const where = [...cells].sort((p, q) => q[1].n - p[1].n).slice(0, 12).map(([cell, { n, at }]) => [...cell.split(",").map(Number), n, pieceOf(at)]);
  return { points, tested, where };
}
