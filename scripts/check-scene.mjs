#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The checks every fov-maker scene passes before anyone is shown it, in real
// Chromium. They hold what was learned the hard way on the first scene:
// things that looked fine in every cloud render and failed on a real
// laptop or in a visitor's hands.
//
//   node <skill>/scripts/check-scene.mjs <slug | kit> [asset root] [output dir] [--quick] [--only asked,capture,sketch,pace,live,walk,phone,calm,fallback,files]
//
// The same assertions run on the readable assets (<app>/public) and on a
// hardened copy. `kit` checks the starter kit's own sample where it lies.
// --quick leaves out the second page that proves a capture repeats.
//
// A scene with facts of its own adds them in a few lines (new-scene.mjs
// writes this file as <app>/scripts/showcase/check-<slug>.mjs):
//   import { checkScene, options } from "<the path from this file to the skill>/scripts/check-scene.mjs";
//   await checkScene({ ...options(), facts(s, assert) { assert.equal(s.pumps, 6); } });
//
// The browser draws WebGL on the CPU here, so this proves the logic and the
// picture, never the frame rate: see references/fast.md for that.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { APP, args, askedOf, serve, launch, load, study, act, seek, sharp, chromium, BROWSER } from "./lib.mjs";
import { openLines, readSketch } from "./sketch.mjs";
import { departures, differences, stage } from "./sketch/rounds.mjs";

const BODY_RADIUS = 0.38;
// what a showcase demo may hold (the host's scripts/showcase/validate.mjs)
const LIMITS = { files: 24, total: 900 * 1024, each: 256 * 1024, types: new Set([".html", ".js", ".mjs", ".css", ".json", ".svg"]) };

export async function checkScene({ slug, root, output, quick = false, only = null, facts = null, frame = {} }) {
  const kit = slug === "kit";
  const { server, url, dir } = await serve(slug, root);
  output = path.resolve(output ?? (kit ? path.join(tmpdir(), "fov-maker", "kit-check") : path.join(APP, "public/evidence/visual", slug)));
  mkdirSync(output, { recursive: true });
  const browser = await launch();
  const report = { slug, assetRoot: path.relative(process.cwd(), path.dirname(path.dirname(dir))) || ".", browser: browser.version(), checks: [] };
  const started = Date.now();
  const wants = (name) => !only || only.includes(name);
  const pass = (name, detail = {}) => {
    report.checks.push({ name, ...detail });
    console.log(`PASS ${slug} ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`);
  };

  async function open(viewport, options = {}) {
    const phone = viewport.width < 600;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone, ...options });
    const page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(180000);
    page.on("pageerror", (e) => errors.push("page: " + e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    page.on("requestfailed", (r) => errors.push("request: " + r.url()));
    page.on("response", (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
    page.on("request", (r) => {
      if (!r.url().startsWith(server.origin) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) errors.push("external: " + r.url());
    });
    await page.addInitScript(() => {
      window.__CSP_ERRORS__ = [];
      document.addEventListener("securitypolicyviolation", (e) => window.__CSP_ERRORS__.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    return { context, page, errors };
  }
  async function finish(run) {
    assert.deepEqual(run.errors, [], "console, page, request and external errors");
    assert.deepEqual(await run.page.evaluate(() => window.__CSP_ERRORS__), [], "CSP violations");
    await run.context.close();
  }
  async function frameStats(png) {
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    const values = Array.from(data).sort((a, b) => a - b);
    const at = (q) => values[Math.min(values.length - 1, Math.floor(q * values.length))];
    return { width: info.width, height: info.height, p5: at(0.05), p50: at(0.5), p99: at(0.99), max: values[values.length - 1] };
  }
  const hash = (png) => createHash("sha256").update(png).digest("hex").slice(0, 16);
  const layoutOf = (p) =>
    p.evaluate(() => {
      const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden]");
      const w = innerWidth, h = innerHeight;
      const grid = new Uint8Array(w * h);
      for (const e of document.querySelectorAll("#ui > *")) {
        if (!visible(e)) continue;
        const r = e.getBoundingClientRect();
        const x0 = Math.max(0, Math.floor(r.x)), x1 = Math.min(w, Math.ceil(r.right)), y0 = Math.max(0, Math.floor(r.y)), y1 = Math.min(h, Math.ceil(r.bottom));
        for (let y = y0; y < y1; y++) grid.fill(1, y * w + x0, y * w + x1);
      }
      let covered = 0;
      for (let i = 0; i < grid.length; i++) covered += grid[i];
      const c = document.querySelector("canvas").getBoundingClientRect();
      const small = [...document.querySelectorAll("button")].filter(visible).map((b) => b.getBoundingClientRect()).filter((r) => r.width < 28 || r.height < 28).length;
      return { scroll: [document.documentElement.scrollWidth - w, document.documentElement.scrollHeight - h], canvas: [Math.round(c.width), Math.round(c.height), w, h], share: covered / (w * h), small };
    });
  // how far a point lies outside a solid (negative: inside it)
  const outside = (b, [x, z]) => {
    const c = Math.cos(b.ry), s = Math.sin(b.ry), wx = x - b.cx, wz = z - b.cz;
    return Math.max(Math.abs(wx * c - wz * s) - b.hx, Math.abs(wx * s + wz * c) - b.hz);
  };
  const yawToward = (dx, dz) => Math.atan2(-dx, -dz);
  // hold W until the walker has stopped for 20 frames (or 400 have gone by)
  async function walkUntilStopped(p) {
    await p.keyboard.down("KeyW");
    await p.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const s = () => window.__SKILLBAY__.study();
          let last = s().position, still = 0, f0 = s().frame, seen = f0, idle = 0;
          const tick = () => {
            const now = s();
            if (now.frame !== seen) {
              seen = now.frame;
              idle = 0;
              still = Math.hypot(now.position[0] - last[0], now.position[1] - last[1]) < 0.004 ? still + 1 : 0;
              last = now.position;
            } else idle++;
            // (a frame that throws is never counted: without this the wait
            // went on for an hour, the night forest's sound throwing every frame)
            if (idle > 300) reject(new Error("no frame was drawn for 300 animation frames: the page stopped drawing"));
            else if (still >= 20 || seen - f0 > 400) resolve();
            else requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    await p.keyboard.up("KeyW");
  }

  // What was asked at the brief (config.js ASKED, SKILL.md step 1): whether a
  // real machine times it, whether it has a headset, and how it sounds. Asked
  // then so that nothing stops half way for it.
  function askedCheck(asked) {
    if (kit) return pass("asked", { kit: "the sample answers for itself", ...asked });
    const ask = "ask whoever wants the scene, before anything is built (SKILL.md step 1), and write their answer and their words in config.js ASKED";
    assert.ok(asked, `config.js has no ASKED: ${ask}`);
    for (const k of ["device", "vr", "sound", "rounds"]) assert.ok(asked[k] && typeof asked[k].said === "string" && asked[k].said.trim(), `ASKED.${k} is not answered: ${ask}`);
    assert.equal(typeof asked.device.test, "boolean", "ASKED.device.test: true or false");
    if (asked.device.test) assert.ok(String(asked.device.which ?? "").trim(), "ASKED.device.which: the machine it is timed on");
    assert.equal(typeof asked.vr.want, "boolean", "ASKED.vr.want: true or false");
    assert.ok(["elevenlabs", "code", "none"].includes(asked.sound.by), 'ASKED.sound.by: "elevenlabs", "code" or "none"');
    assert.ok(Number.isInteger(asked.rounds.count) && asked.rounds.count >= 1, "ASKED.rounds.count: how many lookdev rounds (about ten is the suggestion)");
    // the fifth, asked since the plan in 2D came in (a scene made before it has no key, and passes)
    if ("plan" in asked) {
      assert.ok(asked.plan && typeof asked.plan.said === "string" && asked.plan.said.trim(), `ASKED.plan is not answered: ${ask}`);
      assert.equal(typeof asked.plan.first, "boolean", "ASKED.plan.first: true for the plan in 2D first, for a yes before any model; false for straight to the 3D line sketch");
    }
    pass("asked", { device: asked.device.test ? asked.device.which : "no real machine", vr: asked.vr.want, sound: asked.sound.by, rounds: asked.rounds.count, ...(asked.plan ? { plan2d: asked.plan.first } : {}) });
  }

  // The line sketch the place was built to (references/sketch.md): the scene
  // drawn in lines from its own models, approved before light, materials,
  // weather or sound were made, and the build still exactly that drawing:
  // every piece that was drawn to the millimetre, what stops a walker, the six
  // frames, the walk and the lamps. Once it was agreed in lines and walked,
  // what modelling adds is detail only (rounds.mjs isDetail).
  async function sketchCheck() {
    const sk = readSketch(slug);
    assert.ok(sk, `${slug} has no line sketch: draw it (sketch.mjs ${slug}), show it to whoever asked for the scene and record their yes (--approve "..."), or record that they said to go straight to the scene (--skip "...")`);
    const st = stage(sk);
    if (st.stage === "skipped") return pass("sketch", { skipped: `straight to the scene, as asked: "${sk.skipped.said ?? ""}" (${sk.skipped.on ?? ""})` });
    // the plan in 2D, where the brief asked for it first
    const planFirst = !kit && (await askedOf(dir))?.plan?.first === true;
    if (planFirst) assert.ok(sk.planApproved, `the brief asked for the plan in 2D first and it has no yes: draw it (sketch.mjs ${slug} --plan), show it, and record the yes (--approve-plan "...")`);
    if (!kit) {
      assert.notEqual(st.stage, "draw", `the line sketch was never approved: draw it (sketch.mjs ${slug}), show it to whoever asked for the scene, and record their yes (sketch.mjs ${slug} --approve "...") before building on it, or record that they said to skip both steps (--skip "...")`);
      assert.notEqual(st.stage, "walk", `round ${sk.approved?.round} of the line sketch was approved but not walked: export it (sketch.mjs ${slug} --live <dir>), let whoever asked for the scene walk it, and record their yes (sketch.mjs ${slug} --approve-walk "..."), or record that they said to skip the walk (--skip-walk "...")`);
    }
    const was = st.held;
    assert.ok(was, `the line sketch has no round ${sk.approved?.round ?? ""}: draw it again (sketch.mjs ${slug})`);
    const run = await open({ width: 960, height: 540 });
    await openLines(run.page, url("?lines=1&quality=high"));
    const now = await run.page.evaluate(() => window.__SKETCH__.record());
    // agreed and walked: what was drawn stays to the millimetre, and modelling may add detail to it
    const agreed = !kit && st.stage === "build" && !!was.place.list;
    const since = agreed ? await run.page.evaluate((k) => window.__SKETCH__.since(k), was.place.list) : null;
    await finish(run);
    const off = agreed ? departures(was, now, since) : differences(was, now);
    assert.equal(off.length, 0, `the scene is not the line sketch ${sk.approved ? "approved" : "drawn"} in round ${was.round}:\n  ${off.join("\n  ")}\nDraw it again (sketch.mjs ${slug}) and show the new round${kit ? "" : "; build on it only after the yes is recorded"}.`);
    pass("sketch", { ...(planFirst ? { plan2d: sk.planApproved.round } : {}), round: was.round, approved: sk.approved?.round ?? null, walked: sk.skipped?.what === "walk" ? "skipped" : (sk.walked?.round ?? null), fingerprint: now.place.hash, pieces: now.place.pieces, detailAdded: since?.added.length ?? 0, solids: now.solids.length, triangles: now.place.triangles });
  }

  try {
    // 0. What the folder holds: code only, within the showcase limits
    if (wants("files") && readdirSync(dir).includes("scene.js")) {
      const names = readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isFile());
      const sizes = names.map((n) => statSync(path.join(dir, n)).size);
      const total = sizes.reduce((a, b) => a + b, 0);
      // (a scene the showcase policy grants more room keeps to that: lib/showcase-policy.mjs DEMO_LIMITS)
      const { DEMO_LIMITS } = await import(pathToFileURL(path.join(APP, "lib", "showcase-policy.mjs")).href);
      const cap = { files: DEMO_LIMITS[slug]?.files ?? LIMITS.files, total: DEMO_LIMITS[slug]?.bytes ?? LIMITS.total };
      assert.ok(names.length <= cap.files, `${names.length} files; a demo holds at most ${cap.files}`);
      assert.ok(total <= cap.total, `${total} bytes; a demo holds at most ${cap.total}`);
      for (const [i, n] of names.entries()) {
        assert.ok(LIMITS.types.has(path.extname(n)), `${n}: only code and SVG ship; pictures, models and sound are made by code at load`);
        assert.ok(sizes[i] <= LIMITS.each, `${n} is ${sizes[i]} bytes; a file holds at most ${LIMITS.each}`);
      }
      pass("files", { count: names.length, bytes: total });
    }

    // 0b. What was asked at the brief: config.js holds nothing but plain answers
    //     (a hardened copy's is read on the readable copy instead)
    const asked = await askedOf(dir);
    if (wants("asked")) {
      if (asked === undefined) pass("asked", { read: "on the readable copy (this one's config.js cannot be read here)" });
      else askedCheck(asked);
    }

    // 1. Capture: what the place is, what the graphics card was asked for,
    //    nothing to walk through, a night (or daylight) frame, and the same frame twice
    let lay = null;
    if (wants("capture")) {
      const run = await open({ width: 1280, height: 720 });
      const t0 = Date.now();
      await load(run.page, url("?capture=1"));
      const readyMs = Date.now() - t0;
      const s = await study(run.page);
      lay = s.layout;
      assert.equal(s.quality, "high", "a capture draws the full look");
      if (!kit) assert.equal(s.sample, false, "config.js still says sample: true, so this is the kit's test rig, not a scene");
      // Apple's graphics cards give a fragment shader 16 texture units and will
      // not link one that asks for more: the material is then simply not drawn
      assert.equal(s.gl.failed, 0, "every shader links");
      assert.ok(s.gl.samplers <= 16, `one shader reads ${s.gl.samplers} textures; an Apple or phone GPU gives 16`);
      // a captured frame owes nothing to the frames before it
      assert.ok(s.sub >= 4, `a captured frame is built from ${s.sub} draws of the scene`);
      assert.deepEqual(s.sceneSize, s.size, "a capture draws the scene at the picture's size");
      // (the worst spot names its lamp: one standing inside a blocker sees nothing but the box's inside)
      const mw = s.shadowMapWorst;
      // (the map holds each ceiling in 8 bits, so it is only as exact as half
      // a step: past 51 m of maxH, which a tower that needs one forces, its own
      // rounding is more than 0.1 m. A Mars city with a 69 m ship failed here
      // on rounding alone, 0.132 m against a half step of 0.141)
      const mapTol = Math.max(0.1, lay.world.shadows.maxH / 510 + 0.005);
      assert.ok(s.shadowMapError <= mapTol, `the baked shadows are ${s.shadowMapError.toFixed(3)} m off the rule they are drawn from (${mapTol.toFixed(3)} allowed)${mw ? `, worst for ${mw.lamp === "sun" ? "the sun" : `lamp ${mw.lamp} (LAMPS[${mw.lamp}])`} at ${mw.at.join(", ")}: is that lamp inside one of the BLOCKERS?` : ""}`);
      // the lamps and the maps they are baked into
      assert.ok(s.lights >= 1 && s.lights <= 10, `${s.lights} lamps; the light list holds one to ten`);
      const { world } = lay;
      const within = (box, x, z) => x >= box.x0 && x <= box.x0 + box.w && z >= box.z0 && z <= box.z0 + box.d;
      for (const [i, l] of lay.lamps.entries()) {
        assert.ok(l.cd > 0 && Number.isFinite(l.cd), `lamp ${i} has no strength`);
        // (a lamp that moves has no baked shadow and its beam is marched as
        // the picture is drawn, so it may drive in from anywhere)
        if (l.moves) continue;
        assert.ok(within(world.shadows, l.pos[0], l.pos[2]), `lamp ${i} stands outside WORLD.shadows: its shadows are not baked`);
        assert.ok(within(world.air, l.pos[0], l.pos[2]) && l.pos[1] >= (world.air.y0 ?? 0) && l.pos[1] <= (world.air.y0 ?? 0) + world.air.h, `lamp ${i} stands outside WORLD.air: its beam will not show in the air`);
      }
      // on uneven ground the maps hold heights from 0 to maxH: the ground and
      // what stands on it must fit (and the air start no higher than the ground)
      if (s.groundRange) {
        const [lo, hi] = s.groundRange, top = Math.min(world.shadows.maxH, world.heights.maxH);
        assert.ok(lo >= 0, `the ground goes ${lo.toFixed(2)} m below 0 under the height map: raise the whole place`);
        assert.ok(hi < top, `the ground reaches ${hi.toFixed(2)} m; the maps stop at ${top} (raise maxH in config.js WORLD)`);
        assert.ok((world.air.y0 ?? 0) <= lo + 0.5, `the baked air starts at ${world.air.y0} m, over the lowest ground (${lo.toFixed(2)} m)`);
      }
      // a clear day's sun (config.js DAY.sun) stands over the horizon
      const sun = s.daylight?.sun;
      if (sun) {
        assert.ok(sun.elevation >= 2 && sun.elevation <= 90, `the sun stands ${sun.elevation} degrees up: 2 to 90 (lower, its shadows run off the maps)`);
        assert.ok(sun.lux > 0 && Number.isFinite(sun.lux), "the sun has no strength");
      }
      for (const [i, b] of lay.blockers.entries()) {
        assert.ok(b.h <= world.shadows.maxH && b.h <= world.heights.maxH, `blocker ${i} is ${b.h} m high; the maps stop at ${Math.min(world.shadows.maxH, world.heights.maxH)} (raise maxH in config.js WORLD)`);
        assert.ok(within(world.heights, b.x0, b.z0) && within(world.heights, b.x1, b.z1), `blocker ${i} reaches outside WORLD.heights`);
      }
      // six fixed frames from chest height, none tipped further than a torso tips
      assert.equal(lay.shots.length, 6, "six fixed lookdev frames");
      for (const sh of lay.shots) {
        // (heights over the ground where each stands: a mountainside is not flat)
        assert.ok(Math.abs(sh.pos[1] - (sh.ground ?? 0) - (s.eye - (s.groundHere ?? 0))) < 0.12, `frame "${sh.name}" is taken from ${(sh.pos[1] - (sh.ground ?? 0)).toFixed(2)} m over the ground, not chest height`);
        const pitch = Math.atan2(sh.look[1] - sh.pos[1], Math.hypot(sh.look[0] - sh.pos[0], sh.look[2] - sh.pos[2]));
        assert.ok(pitch >= lay.pitch[0] - 0.02 && pitch <= lay.pitch[1] + 0.02, `frame "${sh.name}" tips ${pitch.toFixed(2)} rad; a chest mount keeps within ${lay.pitch}`);
        assert.equal(await act(run.page, { clear: [sh.pos[0], sh.pos[2]] }), true, `frame "${sh.name}" is taken from inside something`);
      }
      // the walk the page plays by itself
      for (const [x, z] of lay.path) assert.ok(x >= world.walk.x0 && x <= world.walk.x1 && z >= world.walk.z0 && z <= world.walk.z1, `the walk leaves WORLD.walk at ${x}, ${z}`);
      assert.ok(s.pathClearance >= 0.8, `the walk passes ${s.pathClearance.toFixed(2)} m from a solid; keep 0.8`);
      // nothing at body height may be walked through
      const solid = await act(run.page, { walkThroughs: true });
      assert.ok(solid.tested > 2000, `the solid check looked at only ${solid.tested} points`);
      // (each cell with the piece found there, so one run names every fault, not the first three)
      const piece = ([x, z, n, p]) => `${n} points near ${x}, ${z} on ${p.mesh} ${p.size.join(" x ")} m, ${p.low} to ${p.top} m up${p.top < 0.6 ? " (a step: keep its top under 0.3 m, or stand on it with heightAt)" : ""}`;
      assert.equal(solid.points, 0, `a walker can pass through something: ${solid.where.map(piece).join("; ")}`);
      facts?.(s, assert);
      const poster = await run.page.evaluate(() => window.__SKILLBAY__.still);
      const a0 = Date.now();
      await seek(run.page, poster);
      const frameMs = Date.now() - a0;
      const first = await run.page.screenshot();
      await sharp(first).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(output, "capture-poster.jpg"));
      const stats = await frameStats(first);
      // a night frame: mostly dark, real blacks, lamps that clip. A daylight
      // frame (config.js DAY): a bright median that is not clipped flat, some
      // darker things in it, and a white that reaches well up. (A whiteout is
      // flat: sky and snow are one white, so the top sits close to the median.
      // whiteout-polar-station metered at key 0.6 topped out at 169 of 255, a
      // grey fog; at 1.2, at 209, it reads as snow.)
      const want = s.daylight ? { p50: [120, 236], p5: 205, bright: [200, 240], ...frame } : { p50: [8, 90], p5: 20, bright: [120, 230], ...frame };
      assert.ok(stats.p50 >= want.p50[0] && stats.p50 <= want.p50[1], `median ${stats.p50}`);
      assert.ok(stats.p5 <= want.p5, `blacks ${stats.p5}`);
      assert.ok(stats.p99 >= want.bright[0] || stats.max >= want.bright[1], `highlights ${stats.p99}/${stats.max}`);
      await finish(run);
      let deterministic = "not run (--quick)";
      if (!quick) {
        // exposure and blur carry state from frame to frame, so the contract
        // is a fresh page and rising seek times: a second fresh page seeking
        // the same time must draw the same pixels
        const twin = await open({ width: 1280, height: 720 });
        await load(twin.page, url("?capture=1"));
        await seek(twin.page, poster);
        assert.equal(hash(await twin.page.screenshot()), hash(first), "the same time draws the same frame");
        await finish(twin);
        deterministic = true;
      }
      pass("capture", { readyMs, frameMs, frame: stats, deterministic, gl: s.gl, lamps: s.lights, solids: s.solids, litParts: s.litParts, shadowMapError: Number(s.shadowMapError.toFixed(4)), pathClearance: Number(s.pathClearance.toFixed(2)), surfacePointsChecked: solid.tested, walkThroughs: solid.points, load: s.load });
    }

    // 1b. Pace: what moves on its own (study().layout.movers: a flag, cups on
    //     a mast, a swinging sign) still moves smoothly an hour after the page
    //     opened. The fault this finds: a wave or a spin drawn from the clock
    //     times a speed that changes (time * (base + gust)). That reads the
    //     same for a few seconds, then jumps by (the page's age) x (the
    //     speed's change) every frame; a minute in, the thing is another shape
    //     in each frame and the picture shows it as a patchwork of blocks. No
    //     capture and no lookdev frame is ever taken that late, so nothing else
    //     here sees it. The test asks only for continuity, which holds for any
    //     honest motion: a hundredth of a frame's time must change the thing
    //     far less than a whole frame's does (measured on this scene's flags
    //     and cups: 0.002 to 0.05 of it; with the old pace, 0.42). From a
    //     fixed camera above the thing, where a wave, a spin and a swing all
    //     show whichever way the wind blows; weather and grain off; the page's
    //     clock set an hour on (?t0=). Two draws of one moment are not quite
    //     alike where thin things cross the frame, so that much is taken off.
    // (a hardened copy has no scene.js to draw in lines: its sketch is held on the readable copy)
    if (wants("sketch")) {
      if (!kit && !existsSync(path.join(dir, "scene.js"))) pass("sketch", { read: "on the readable copy (this one has no scene.js to draw in lines)" });
      else await sketchCheck();
    }

    if (wants("pace")) {
      if (!lay) {
        const run = await open({ width: 640, height: 360 });
        await load(run.page, url("?capture=1"));
        lay = (await study(run.page)).layout;
        await finish(run);
      }
      const movers = lay.movers ?? [];
      // at most four, spread over the list (things of a kind are listed together)
      const picks = [...new Set([0, Math.floor(movers.length / 3), Math.floor((2 * movers.length) / 3), movers.length - 1])].filter((i) => i >= 0 && i < movers.length);
      const seen = [];
      for (const i of picks) {
        const [mx, my, mz, reach] = movers[i];
        // three reaches off in plan (1.5 m at least) on the side of the walk, clear of every blocker, and nearly as far above
        const near = lay.path.reduce((a, b) => (Math.hypot(b[0] - mx, b[1] - mz) < Math.hypot(a[0] - mx, a[1] - mz) ? b : a));
        const toward = Math.atan2(near[1] - mz, near[0] - mx);
        const dist = Math.max(1.5, 3 * reach);
        let from = null;
        for (let k = 0; k < 8 && !from; k++) {
          const a = toward + ((k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI) / 4;
          const x = mx + Math.cos(a) * dist, z = mz + Math.sin(a) * dist;
          if (!lay.blockers.some((b) => x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5)) from = [x, z];
        }
        assert.ok(from, `no clear place to stand ${dist} m from mover ${i} at ${mx}, ${mz}`);
        const cam = [from[0], my + dist * 0.8, from[1], mx, my, mz].map((v) => v.toFixed(3)).join(",");
        const run = await open({ width: 640, height: 360 });
        await load(run.page, url(`?capture=1&shot=1&cam=${cam}&still=1&grain=0&weather=air:0,snow:0,lensSnow:0,lensWater:0,lensDust:0,rain:0&t0=3600`));
        // the middle of the picture, where the camera is aimed
        const grab = async () => (await sharp(await run.page.screenshot()).extract({ left: 220, top: 80, width: 200, height: 200 }).raw().toBuffer({ resolveWithObject: true })).data;
        const changed = (a, b) => {
          let n = 0;
          for (let j = 0; j < a.length; j++) if (Math.abs(a[j] - b[j]) > 6) n += Math.abs(a[j] - b[j]);
          return n / a.length;
        };
        let worst = 0, most = 0;
        // three moments, so that one where the speed happens to be steady does not hide it
        for (const t of [2, 13.3, 21.7]) {
          await seek(run.page, t);
          const f0 = await grab();
          await seek(run.page, t);
          const floor = changed(f0, await grab());
          await seek(run.page, t + 1 / 6000);
          const hundredth = Math.max(0, changed(f0, await grab()) - floor);
          await seek(run.page, t + 1 / 60);
          const whole = changed(f0, await grab()) - floor;
          most = Math.max(most, whole);
          if (whole > 0.02) worst = Math.max(worst, hundredth / whole);
        }
        await run.page.screenshot({ path: path.join(output, `pace-${i}.png`) });
        await finish(run);
        assert.ok(most > 0.02, `mover ${i} at ${mx}, ${my}, ${mz} was not seen to move from ${from.map((v) => v.toFixed(1))}: is it listed where it is?`);
        assert.ok(worst < 0.2, `mover ${i} at ${mx}, ${my}, ${mz} changes ${worst.toFixed(2)} as much in a hundredth of a frame as in a whole one, an hour after the page opened: its pace must come from how far it has got (engine.js gusts().sum), never from the clock times its speed`);
        seen.push({ mover: i, from: from.map((v) => Number(v.toFixed(2))), frameChange: Number(most.toFixed(3)), hundredthOverWhole: Number(worst.toFixed(3)) });
      }
      pass("pace", { movers: movers.length, seen });
    }

    // 1c. Live: the frame a visitor gets, which no capture draws. A captured
    //     frame makes several whole draws of its own; a live frame makes one,
    //     adds it to the frames before, and has two things of its own that
    //     were found missing only by walking the place on a real screen
    //     (mushy up close, and the jagged edges flashing): the
    //     middle of the picture drawn a second time (post.js FOVEA) and, by
    //     day, the air's mottle kept out of the old picture's range (AIRBOX).
    //     Their shaders are not built in a capture, so this is also the only
    //     place they are linked. `?capture=1&taa=1&quality=high` runs the live
    //     frame under seek(), at the poster's moment of the walk, the camera
    //     moving; grain, flakes, rain and the dome's water off.
    //     - every live shader links, within sixteen textures;
    //     - the second drawing is there and no larger than the picture;
    //     - with the air out of the way, the edges in the middle are stronger
    //       than without the second drawing (?fovea=0) and the two frames are
    //       still the same view, while the picture's border, which the second
    //       drawing does not reach, is the same picture;
    //     - by day, with the air back, the middle jumps less from frame to
    //       frame than with ?airbox=0, wherever the air adds a jump of its
    //       own (a clear day's dry air may add none: nothing to average).
    //     Measured at 640 x 416 in software WebGL. whiteout-polar-station (by
    //     day): edges 1.079 times as strong, the frames 2.12 of 255 apart, a
    //     border identical to the last bit, 0.62 times the jump. The kit's
    //     night sample: 1.026 and 0.56. Each line was shown to fail on a copy
    //     of the scene with the fault put in: the second drawing made but not
    //     used (1.000), looked up 2% away from where it was drawn (7.13
    //     apart), the air's range worked out but not added (1.00). Five pages
    //     by day and two by night, about a minute each.
    if (wants("live")) {
      const W = 640, H = 416, RUN = 14, APART = 4;
      const mid = { left: Math.round(W * 0.3), top: Math.round(H * 0.3), width: Math.round(W * 0.4), height: Math.round(H * 0.4) };
      const grey = async (page, box) => Float32Array.from(await sharp(await page.screenshot()).greyscale().extract(box).raw().toBuffer());
      // the live frame at the poster's moment after a run-up, then `more` frames on
      const walkTo = async (q, more, box) => {
        const run = await open({ width: W, height: H });
        await load(run.page, url(`?capture=1&taa=1&quality=high&grain=0&sng=0&${q}`));
        const te = await run.page.evaluate(() => window.__SKILLBAY__.still);
        await seek(run.page, Math.max(0, te - RUN / 60 - 1));
        for (let i = 0; i <= RUN; i++) await seek(run.page, te - (RUN - i) / 60);
        const frames = [await grey(run.page, box)];
        for (let i = 1; i <= more; i++) {
          await seek(run.page, te + i / 60);
          frames.push(await grey(run.page, box));
        }
        const s = await study(run.page);
        const border = await grey(run.page, { left: 0, top: 0, width: W, height: Math.round(H * 0.05) });
        await finish(run);
        return { frames, s, border };
      };
      const still = "weather=air:0,snow:0,lensSnow:0,lensWater:0,lensDust:0,rain:0", airy = "weather=snow:0,lensSnow:0,lensWater:0,lensDust:0,rain:0";
      const a = await walkTo(still, 0, mid);
      assert.equal(a.s.sub, 1, "?taa=1 draws the scene once a frame, as a visitor's page does");
      assert.equal(a.s.gl.failed, 0, "every live shader links");
      assert.ok(a.s.gl.samplers <= 16, `a live shader reads ${a.s.gl.samplers} textures; an Apple or phone GPU gives 16`);
      assert.ok(a.s.middleSize, "a live frame on the high tier draws the middle of the picture a second time (post.js FOVEA)");
      const [iw, ih] = a.s.middleSize;
      assert.ok(iw * ih <= W * H && iw * ih > 0.3 * W * H, `the middle's second drawing is ${iw} x ${ih} for a picture ${W} x ${H}`);
      const b = await walkTo(`${still}&fovea=0`, 0, mid);
      assert.equal(b.s.middleSize, null, "?fovea=0 leaves the second drawing out");
      // how much edge one frame has for the other's, where either has any to
      // speak of (the strongest tenth of the pixels: a night frame's middle
      // is mostly dark air), and how far apart the two frames are
      const w = mid.width, A = a.frames[0], B = b.frames[0], ga = new Float32Array(A.length), gb = new Float32Array(A.length), both = [];
      for (let i = w; i < A.length - w; i++) {
        if (!(i % w && (i + 1) % w)) continue;
        ga[i] = Math.abs(A[i + 1] - A[i - 1]) + Math.abs(A[i + w] - A[i - w]);
        gb[i] = Math.abs(B[i + 1] - B[i - 1]) + Math.abs(B[i + w] - B[i - w]);
        both.push(ga[i] + gb[i]);
      }
      both.sort((x, y) => x - y);
      const cut = both[Math.floor(both.length * 0.9)];
      let ea = 0, eb = 0, apart = 0;
      for (let i = 0; i < A.length; i++) {
        if (ga[i] + gb[i] >= cut) (ea += ga[i]), (eb += gb[i]);
        apart += Math.abs(A[i] - B[i]);
      }
      const sharper = ea / eb;
      apart /= A.length;
      assert.ok(sharper >= 1.015, `the edges in the middle of a walking frame are ${sharper.toFixed(3)} times as strong with its second drawing as without: they should be clearly stronger (is post.js FOVEA's drawing used?)`);
      assert.ok(apart <= APART, `the middle of a walking frame is ${apart.toFixed(2)} of 255 away from the same frame without its second drawing: the two are not the same view (does the build-up look the second drawing up where it was drawn?)`);
      let off = 0;
      for (let i = 0; i < a.border.length; i++) off += Math.abs(a.border[i] - b.border[i]);
      off /= a.border.length;
      assert.ok(off < 0.6, `the picture's top border differs by ${off.toFixed(2)} of 255 with and without the middle's second drawing, which does not reach it`);
      let air = "not by day";
      if (a.s.daylight) {
        const jump = (f) => {
          let sum = 0;
          for (let k = 1; k < f.length - 1; k++) for (let i = 0; i < f[k].length; i++) sum += Math.abs(f[k - 1][i] - 2 * f[k][i] + f[k + 1][i]);
          return sum / ((f.length - 2) * f[0].length);
        };
        const c = await walkTo(airy, 4, mid);
        assert.equal(c.s.airKept, true, "by day a live frame keeps the air's mottle out of the old picture's range (post.js AIRBOX)");
        const d = await walkTo(`${airy}&airbox=0`, 4, mid);
        // What the air's mottle adds to the jump, against the same frames with
        // the air out of the way: a clear sun's dry air may add none, and then
        // there is nothing for the box to average (clear-day-nuclear-blast,
        // air 0.00016 a metre: 1.507 without air, 1.496 with it and with
        // ?airbox=0 alike, and still 1.517 and 1.524 at twenty times the air).
        // A tenth of the jump without air is the line: an overcast day's air
        // adds well over half (whiteout-polar-station: 0.62 times the jump
        // with the box), so a broken box there still reads 1.00 and fails.
        const q = await walkTo(still, 4, mid);
        const quiet = jump(q.frames), own = jump(d.frames) - quiet;
        if (own > 0.1 * quiet) {
          const calmer = jump(c.frames) / jump(d.frames);
          assert.ok(calmer <= 0.8, `with the air on, the middle of a walking frame jumps ${calmer.toFixed(2)} times as much from frame to frame as with ?airbox=0: the air's mottle is not being averaged away`);
          air = { jump: Number(jump(c.frames).toFixed(2)), without: Number(jump(d.frames).toFixed(2)), noAir: Number(quiet.toFixed(2)) };
        } else air = { mottle: "none to average: the air adds no jump of its own", noAir: Number(quiet.toFixed(2)), withAir: Number(jump(d.frames).toFixed(2)) };
      }
      // A screen with more pixels than the picture (a laptop's): the picture is
      // built nearer the screen's own (engine.js PICTURE), a machine that falls
      // behind steps down from it and back (main.js govern), and a frame is
      // drawn at every rung: each step makes the scene's targets anew.
      const hi = await open({ width: W, height: H }, { deviceScaleFactor: 2 });
      await load(hi.page, url(`?capture=1&taa=1&quality=high&grain=0&sng=0&${still}`));
      const at = await hi.page.evaluate(() => window.__SKILLBAY__.still);
      const rung = async (n) => {
        const size = await act(hi.page, { rung: n });
        await seek(hi.page, Math.max(0, at - RUN / 60 - 1));
        for (let i = 0; i <= RUN; i++) await seek(hi.page, at - (RUN - i) / 60);
        const px = Float32Array.from(await sharp(await hi.page.screenshot()).resize(W, H, { fit: "fill", kernel: "linear" }).greyscale().raw().toBuffer());
        return { size, px, s: await study(hi.page) };
      };
      const far = (p, q) => { let d = 0; for (let i = 0; i < p.length; i++) d += Math.abs(p[i] - q[i]); return d / p.length; };
      const top = await rung(2);
      assert.ok(top.s.fine >= 1.2 && top.size[0] >= 1.2 * W && top.s.middleSize, `on a screen of twice the pixels the picture is ${top.size.join(" x ")} (${top.s.fine} times the usual ${W} x ${H}): it should be built finer (main.js resize, engine.js PICTURE)`);
      assert.ok(top.s.middleSize[0] < iw, `under the finer picture the middle's drawing is ${top.s.middleSize.join(" x ")}, no lighter than the usual ${iw} x ${ih} (engine.js PICTURE.density)`);
      let lo = 255, hi8 = 0;
      for (const v of top.px) (lo = Math.min(lo, v)), (hi8 = Math.max(hi8, v));
      assert.ok(hi8 - lo > 24, `the finer picture is flat (${lo} to ${hi8} of 255): nothing was drawn into it`);
      const one = await rung(1), none = await rung(0), back = await rung(2);
      assert.deepEqual(one.size, [W, H], "a machine that falls behind gets the picture of the usual size back first");
      assert.ok(Math.abs(one.s.middleSize[0] - top.s.middleSize[0]) <= 2 && Math.abs(one.s.middleSize[1] - top.s.middleSize[1]) <= 2, `a rung down the middle's drawing is ${one.s.middleSize.join(" x ")}, not the lighter ${top.s.middleSize.join(" x ")} it was under the finer picture: the step should be a cheaper frame, not only a smaller picture`);
      assert.equal(none.s.middleSize, null, "only then does it give up the middle's own drawing");
      assert.deepEqual([back.size, back.s.middleSize], [top.size, top.s.middleSize], "the finer picture comes back as it was");
      // (the walker's sway and the meter carry over from one pass to the next, so two passes of one
      // rung are already about 5 of 255 apart; a rung that drew nothing is tens or hundreds away)
      const steps = { middleOnly: Number(far(one.px, top.px).toFixed(2)), neither: Number(far(none.px, top.px).toFixed(2)), back: Number(far(back.px, top.px).toFixed(2)) };
      for (const [k, v] of Object.entries(steps)) assert.ok(v <= 3 * APART, `the frame at rung "${k}" is ${v} of 255 from the finer picture of the same view: that rung was not drawn`);
      assert.equal(back.s.gl.failed, 0);
      await finish(hi);
      pass("live", { middle: a.s.middleSize, sharper: Number(sharper.toFixed(3)), apart: Number(apart.toFixed(2)), borderDiffers: Number(off.toFixed(2)), air, finer: { picture: top.size, times: top.s.fine, middle: top.s.middleSize, steps }, gl: a.s.gl });
    }

    // 2. Desktop: the overlay, a real key walk, a solid that holds, pause and sound
    if (wants("walk")) {
      const run = await open({ width: 1440, height: 900 });
      await load(run.page, url());
      const p = run.page;
      const before = await study(p);
      lay ??= before.layout;
      assert.equal(before.engaged, false);
      const ui = await layoutOf(p);
      assert.deepEqual(ui.scroll, [0, 0], "no scroll");
      assert.equal(ui.canvas[0], ui.canvas[2], "the canvas fills the width");
      assert.equal(ui.small, 0, "buttons at least 28 px");
      await p.screenshot({ path: path.join(output, "desktop-start.png") });
      await p.click("#go");
      await p.waitForFunction(() => window.__SKILLBAY__.study().engaged);
      assert.equal(await p.locator("#card").isHidden(), true, "the card leaves");
      // the walk button starts the sound: a sound that throws stops every frame from drawing
      await p.waitForTimeout(1500);
      assert.deepEqual(run.errors, [], "errors once the walk and its sound have started");
      const heard0 = (await study(p)).sound?.footsteps;
      // walk the first leg of the route
      const [a0, a1] = lay.path;
      await act(p, { place: a0, face: yawToward(a1[0] - a0[0], a1[1] - a0[1]) });
      await p.keyboard.down("KeyW");
      await p.waitForFunction((a) => Math.hypot(window.__SKILLBAY__.study().position[0] - a[0], window.__SKILLBAY__.study().position[1] - a[1]) > 1.0, a0, { timeout: 120000 });
      await p.keyboard.up("KeyW");
      const walked = await study(p);
      assert.ok(walked.clearHere, "walking keeps the body out of everything");
      // then walk straight into the largest solid that can be reached square on
      const solids = (await act(p, { solids: true })).sort((a, b) => b.hx * b.hz - a.hx * a.hz);
      let pushed = null;
      search: for (const b of solids) {
        if (Math.min(b.hx, b.hz) < 0.3) continue;
        const c = Math.cos(b.ry), s = Math.sin(b.ry);
        // the four faces, as (outward normal, half-depth) in the world
        for (const [nx, nz, half] of [[c, -s, b.hx], [-c, s, b.hx], [s, c, b.hz], [-s, -c, b.hz]]) {
          const from = [b.cx + nx * (half + 1.8), b.cz + nz * (half + 1.8)];
          let free = true;
          for (const d of [1.8, 1.3, 0.8]) free &&= await act(p, { clear: [b.cx + nx * (half + d), b.cz + nz * (half + d)] });
          if (!free) continue;
          await act(p, { place: from, face: yawToward(-nx, -nz) });
          await walkUntilStopped(p);
          const end = await study(p);
          const gap = outside(b, end.position);
          assert.ok(end.clearHere, "the solid stops the walker");
          assert.ok(gap >= BODY_RADIUS - 0.08 && gap < 1.2, `walking into a solid ended ${gap.toFixed(2)} m from its face (a body is ${BODY_RADIUS} m)`);
          assert.equal(await act(p, { clear: [b.cx, b.cz] }), false, "the middle of a solid is not walkable");
          pushed = { solid: [b.cx, b.cz, b.hx, b.hz].map((v) => Number(v.toFixed(2))), stoppedAt: end.position.map((v) => Number(v.toFixed(2))), gap: Number(gap.toFixed(2)) };
          break search;
        }
      }
      assert.ok(pushed, "no solid could be walked into square on: is the place empty?");
      // pause and sound are real toggles; the walk locked the mouse to the
      // canvas, so release it first, as Esc does for a person
      await p.evaluate(() => document.exitPointerLock?.());
      await p.waitForFunction(() => !document.pointerLockElement);
      const pause = p.locator("#pause");
      await pause.click();
      assert.equal(await pause.getAttribute("aria-pressed"), "true");
      await pause.click();
      assert.equal(await pause.getAttribute("aria-pressed"), "false");
      // a headset and a sound only where they were asked for (config.js ASKED)
      const said = before.asked ?? {};
      if (said.vr?.want === false) assert.equal(before.vr, false, "no headset was asked for, and the page has a VR button");
      else if (said.vr?.want === true) assert.equal(before.vr, true, "a headset was asked for, and the page has no VR button");
      let heard = null;
      if (said.sound?.by === "none") {
        assert.equal(await p.locator("#sound").count(), 0, "a silent page was asked for, and it has a sound button");
        heard = "silent, as asked";
      } else {
        const sound = p.locator("#sound");
        assert.equal(await sound.getAttribute("aria-pressed"), "true", "the walk button starts the sound");
        // one boot for every bounce of the camera (a stop can swallow one), and
        // recorded steps, where the scene names a pack, arrive
        if (heard0?.sounded !== undefined) {
          await p.waitForFunction(() => window.__SKILLBAY__.study().sound.footsteps.pack !== "wanted", null, { timeout: 60000 });
          const heard1 = (await study(p)).sound.footsteps;
          const boots = heard1.sounded - heard0.sounded, bounces = heard1.bounces - heard0.bounces;
          assert.ok(bounces > 2, `the walk was ${bounces.toFixed(1)} bounces of the camera: too short to count boots against`);
          assert.ok(Math.abs(boots - bounces) <= 1 + bounces * 0.25, `${boots} boots in ${bounces.toFixed(1)} bounces of the camera: one boot a bounce is the rule (sound.js footfalls)`);
          assert.notEqual(heard1.pack, "failed", "the scene's recorded steps did not load");
          heard = { boots, bounces: Number(bounces.toFixed(1)), pack: heard1.pack, recorded: heard1.recorded - heard0.recorded };
        }
        await sound.click();
        assert.equal(await sound.getAttribute("aria-pressed"), "false");
      }
      const live = await study(p);
      await p.screenshot({ path: path.join(output, "desktop-walk.png") });
      await finish(run);
      pass("desktop walk", { walkedFrom: a0, walkedTo: walked.position.map((v) => Number(v.toFixed(2))), pushed, heard, quality: before.quality, frame: { calls: live.calls, triangles: live.triangles } });
    }

    // 3. Phone: fits, the overlay stays small, a thumb walks
    if (wants("phone")) {
      const run = await open({ width: 390, height: 844 });
      await load(run.page, url());
      const p = run.page;
      const ui = await layoutOf(p);
      assert.deepEqual(ui.scroll, [0, 0], "no scroll on a phone");
      assert.ok(ui.share <= 0.4, `the phone overlay covers ${ui.share.toFixed(2)} of the screen`);
      await p.screenshot({ path: path.join(output, "phone-start.png") });
      await p.tap("#go");
      await p.waitForFunction(() => window.__SKILLBAY__.study().engaged);
      const a = await study(p);
      // a left-thumb drag up walks forward
      const cdp = await run.context.newCDPSession(p);
      const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 90, y, id: 1 }] });
      await touch("touchStart", 700);
      await touch("touchMove", 620);
      await p.waitForFunction((a) => Math.hypot(window.__SKILLBAY__.study().position[0] - a[0], window.__SKILLBAY__.study().position[1] - a[1]) > 0.6, a.position, { timeout: 120000 });
      await touch("touchEnd", 620);
      const after = await layoutOf(p);
      assert.ok(after.share <= 0.4, `the phone overlay covers ${after.share.toFixed(2)} while walking`);
      await p.screenshot({ path: path.join(output, "phone-walk.png") });
      await finish(run);
      pass("phone", { overlayShare: Number(ui.share.toFixed(3)), walkingShare: Number(after.share.toFixed(3)) });
    }

    // 4. Reduced motion: a still, no flashes, and walking still works on input
    if (wants("calm")) {
      const run = await open({ width: 1280, height: 720 }, { reducedMotion: "reduce" });
      await load(run.page, url());
      const p = run.page;
      const s0 = await study(p);
      lay ??= s0.layout;
      await p.waitForTimeout(1500);
      assert.equal((await study(p)).frame, s0.frame, "no frames drawn without input");
      await p.click("#go");
      const [a0, a1] = lay.path;
      await act(p, { place: a0, face: yawToward(a1[0] - a0[0], a1[1] - a0[1]) });
      await p.keyboard.down("KeyW");
      await p.waitForFunction((a) => Math.hypot(window.__SKILLBAY__.study().position[0] - a[0], window.__SKILLBAY__.study().position[1] - a[1]) > 0.5, a0, { timeout: 120000 });
      await p.keyboard.up("KeyW");
      const s = await study(p);
      assert.equal(s.flash, 0, "no lightning for people who asked for reduced motion");
      await p.waitForTimeout(1500);
      const f1 = (await study(p)).frame;
      await p.waitForTimeout(1500);
      assert.equal((await study(p)).frame, f1, "drawing stops when input stops");
      await finish(run);
      pass("reduced motion", { walkedTo: s.position.map((v) => Number(v.toFixed(2))) });
    }

    // 5. No WebGL: the page says what it needs
    if (wants("fallback")) {
      const noGl = await chromium.launch({ executablePath: BROWSER, args: ["--disable-webgl", "--disable-gpu"] });
      const page = await noGl.newPage();
      await page.goto(url());
      await page.waitForSelector("#fallback:not([hidden])", { timeout: 30000 });
      await noGl.close();
      pass("fallback");
    }

    report.seconds = Number(((Date.now() - started) / 1000).toFixed(1));
    report.interactions = "showcase file limits and no bitmap files, every shader linked within 16 texture units, baked shadow maps against the rule, lamps and blockers inside their maps, six chest-height frames within the mount's tilt, the place exactly as its approved line sketch drew it (every part to the millimetre, the frames, the walk, the lamps), the walk's clearance, no surface at body height that can be walked through, capture poster and seek determinism, desktop key walk into the largest reachable solid, pause and sound toggles, phone thumb walk and overlay share, reduced-motion still and input-driven walk, no-WebGL fallback";
    writeFileSync(path.join(output, "self-check.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(`PASS ${slug} all (${report.seconds} s) -> ${output}`);
    return report;
  } finally {
    await browser.close();
    await server.close();
  }
}

/** The command line every scene check takes, for a scene's own check script:
 *  <slug> [asset root] [output dir] [--quick] [--only part,part]. */
export function options(argv = process.argv.slice(2)) {
  const { flags, rest } = args(argv);
  return { slug: rest[0], root: rest[1] || undefined, output: rest[2] || undefined, quick: !!flags.quick, only: flags.only ? String(flags.only).split(",") : null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = options();
  if (!o.slug) {
    console.error("usage: check-scene.mjs <slug | kit> [asset root] [output dir] [--quick] [--only asked,capture,sketch,pace,live,walk,phone,calm,fallback,files]");
    process.exit(2);
  }
  await checkScene(o);
}
