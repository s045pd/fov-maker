// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Optional integration test. Run with a host and its vendored dependencies:
// FOV_APP=/path/to/project node --test test/surfaces.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { launch, load, serve } from "../scripts/lib.mjs";

test("surface finishes share shaders, keep distinct uniforms and confine a stain to its wall", async (t) => {
  const { server, url } = await serve("kit");
  t.after(() => server.close());
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await load(page, url("?capture=1&dbg=test"));
  const result = await page.evaluate(async () => {
    const THREE = await import("three");
    const { KIND, paintMaterial } = await import("./materials.js");
    const { groundMaterial } = await import("./ground.js");
    const { uniforms, renderer } = window.__fv;
    const paint = (kind, options = {}) => paintMaterial({ env: null, uniforms, kind, ...options });
    const kinds = ["plaster", "brass", "bone", "tile"];
    const panels = kinds.map(k => paint(KIND[k]));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 4);
    camera.position.set(0, 2, 2);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), panels[0]);
    face.position.y = 2;
    scene.add(face, new THREE.AmbientLight(0xffffff, Math.PI));
    const size = 128, target = new THREE.WebGLRenderTarget(size, size);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    const draw = m => {
      face.material = m;
      renderer.render(scene, camera);
      const rgb = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, rgb);
      return rgb;
    };
    const source = { at: [0, 2, 0], facing: [0, 1], width: .4 };
    const stained = options => paint(KIND.plaster, { runoff: [{ ...source, ...options }] });
    const plain = draw(panels[0]);
    const delta = (m, upper = false) => {
      const buf = draw(m);
      let changed = 0;
      // readPixels starts at the lower left. Ignore the derivative at the seam.
      for (let i = upper ? buf.length / 2 + size * 4 : 0; i < buf.length; i += 4)
        if (Math.abs(buf[i+1] - plain[i+1]) > 2) changed++;
      return changed;
    };
    const mark = stained({});
    const counts = {
      front: delta(mark), above: delta(mark, true), back: delta(stained({ facing: [0, -1] })),
      adjacent: delta(stained({ at: [0, 2, .1] })), off: delta(stained({ strength: 0 })),
    };
    const tiles = draw(panels[3]), wider = draw(paint(KIND.tile, { tileSize: [.30, .15] }));
    const painted = panels.map(m => draw(m).some((v, i) => i % 4 !== 3 && v > 0));
    renderer.setRenderTarget(prev);
    target.dispose();
    const rejected = [
      () => paint(KIND.tile, { tileSize: [0, .1] }),
      () => paint(KIND.tile, { tileSize: [, .1] }),
      () => stained({ facing: [0, 0] }),
      () => paint(KIND.paint, { runoff: Array(5).fill(source) }),
      () => paint(KIND.plaster, { runoff: Array(1) }),
      () => groundMaterial({ surface: { leaks: [{ at: [0, 0], radius: [.1, 0] }] } }),
      () => groundMaterial({ surface: { leaks: [{ at: [, 0], radius: [.1, .1] }] } }),
      () => groundMaterial({ surface: { leaks: [{ at: [0, 0], radius: [, .1] }] } }),
      () => groundMaterial({ surface: { leaks: Array(1) } }),
      () => groundMaterial({ surface: { aggregate: 2 } }),
    ].map(fn => {
      try { fn(); return false; } catch (e) { return e instanceof RangeError; }
    });
    return {
      counts, rejected, painted,
      tileSizeChangesImage: tiles.some((v, i) => v !== wider[i]),
      finishes: panels.map(m => [m.color.getHex(), m.roughness, m.metalness]),
      keys: [...panels, mark, paint(KIND.paint)].map(m => m.customProgramCacheKey()),
    };
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(result.finishes, [
    [0x939b8d, .88, 0], [0xdba85d, .27, .96], [0xdac8a8, .73, 0], [0x427770, .17, 0],
  ]);
  assert.equal(new Set(result.keys.slice(0, 4)).size, 1);
  assert.equal(new Set(result.keys).size, 3);
  assert.ok(result.painted.every(Boolean));
  assert.ok(result.tileSizeChangesImage);
  assert.ok(result.rejected.every(Boolean));
  const { front, ...outside } = result.counts;
  assert.ok(front > 20, "a stain is visible below the source");
  assert.deepEqual(outside, { above: 0, back: 0, adjacent: 0, off: 0 });
});
