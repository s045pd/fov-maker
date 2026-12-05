// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Uneven ground under lamps: a lane climbing a hillside village, a quay
// that slopes to the water, a mountain road with a lamp at each bend. The
// ground is the scene's own height function, the same one the walker stands
// on (buildPlace returns it as heightAt, or terrainAt when a walker can also
// stand on things over the ground). With config.js WORLD.terrain the kit
// leaves out its flat floor and its wet mirror, bakes the ground into the
// height map (the rain stops on it, the splashes land on it) and walks every
// lamp's shadow over it, so a crest or a hump hides a lamp as a wall would.
//
// What this module adds is the ground's mesh at the size of a step, and
// boxes that stand on a slope: a blocker's height is over sea level, so a
// house on a hillside reaches from the lowest ground under it (its downhill
// wall shows) to the highest plus its own height.
//
// A module of fov-maker-v2, copied into a scene that asks for it
// (new-scene.mjs --with slopes). How to place them: references/modules.md.
import * as THREE from "three";

/** The ground's mesh: a grid `cell` metres across (0.5: a kerb's step
 *  shows, a cobble does not) over `area` { x0, z0, w, d }, every vertex on
 *  heightAt, its normals from the heights around it (so two tiles of it
 *  meet without a crease). Give it a kit material (paintMaterial with
 *  KIND.concrete, stone or dressed): the lamps' patterns and baked shadows
 *  and the wet finish come with it. */
export function slopeGround({ heightAt, area, cell = 0.5, material }) {
  const nx = Math.max(1, Math.round(area.w / cell)), nz = Math.max(1, Math.round(area.d / cell));
  const g = new THREE.PlaneGeometry(area.w, area.d, nx, nz).rotateX(-Math.PI / 2).translate(area.x0 + area.w / 2, 0, area.z0 + area.d / 2);
  const p = g.attributes.position, n = g.attributes.normal, e = cell * 0.5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, heightAt(x, z));
    // the slope from the heights half a cell each way
    const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const k = 1 / Math.hypot(dx, 1, dz);
    n.setXYZ(i, -dx * k, k, -dz * k);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** A box standing on the slope: `box` { x0, x1, z0, z1 } with `tall`, its
 *  own height over the highest ground under it. Returns the blocker for
 *  BLOCKERS ({ x0, x1, z0, z1, h } with h over sea level) and `base`, the
 *  lowest ground under it, where its walls start. */
export function onSlope(heightAt, box, tall) {
  let lo = Infinity, hi = -Infinity;
  const n = 6;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const y = heightAt(box.x0 + ((box.x1 - box.x0) * i) / n, box.z0 + ((box.z1 - box.z0) * j) / n);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  return { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, h: hi + tall, base: lo };
}

/** A height function cut level where things stand: `pads` [{ x0, x1, z0,
 *  z1, y }] are flat (a house's floor, a forecourt, a road's bed across a
 *  slope), eased into the ground round them over `ease` metres. The ground
 *  falls or rises to each pad; build a wall along the cut where it is high. */
export function withPads(heightAt, pads, ease = 1.5) {
  return (x, z) => {
    let y = heightAt(x, z);
    for (const p of pads) {
      const d = Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1, 0);
      if (d >= ease) continue;
      const t = d / ease, w = 1 - t * t * (3 - 2 * t);
      y += (p.y - y) * w;
    }
    return y;
  };
}
