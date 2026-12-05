#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The scene in a headset, without a headset: the host site's shared runtime
// (public/demos/_shared/xr-runtime.js) driving the scene's adapter (vr.js) in
// headless Chromium, with Meta's WebXR emulator (IWER, a Quest 3 profile) and
// an Xbox pad in the standard mapping that this script holds the sticks of.
//
//   node <skill>/scripts/check-vr.mjs <slug | kit> [asset root] [output dir] [--only quest,visionpro] [--iwer <iwer.min.js>]
//
// Two visits, one after the other (on four CPUs, two and a half minutes for
// the kit, eight for typhoon-container-terminal):
//   quest      Chromium's path (a level swaps the headset's layer), in real
//              time: the VR button, entry, both eyes drawn and lit, nothing
//              but draws between the eyes, the page idle meanwhile; the pad's
//              left stick walks, never into a solid, and stops at one; the
//              levels (on the CPU the runtime drops to the lightest by
//              itself); leaving puts the page back as it was, where the head
//              was; a second entry.
//   visionpro  Safari on Apple Vision Pro's path (the layer is kept; the
//              emulator still runs Chromium, under Safari's agent), with every
//              frame on time so that a level picked holds: each level's own
//              settings, and leaving.
// It writes vr-check.json and one picture of the eyes beside the scene's
// other evidence (kit: a scratch folder), and exits 1 on any failure.
//
// What it needs of the page, with ?dbg=1: window.__fv (the kit's scenes) or
// window.__tt (typhoon-container-terminal) holding { renderer, uniforms,
// world }, window.__FV_VR__ (the adapter's test hook), and study() with
// frame, position, engaged, gl, and act({ solids: true }).
//
// What it cannot tell: the frame rate, what a shader costs on a headset's
// GPU, anything Safari's compositor does. Those come from the headset itself
// (references/vr.md, "On the headset").
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP, args, askedOf, serve, launch, sharp } from "./lib.mjs";

const IWER_VERSION = "2.8.0";
const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"; // Safari on Apple Vision Pro calls itself a Mac
const LEVELS = [["3 · Light", 0], ["2 · Medium", 0.75], ["1 · Full", 1]];

/** The emulator's build: --iwer, $IWER, or installed once into a scratch folder. */
function iwer(given) {
  if (given) return path.resolve(given);
  const dir = path.join(tmpdir(), "fov-maker-iwer");
  const file = path.join(dir, "node_modules", "iwer", "build", "iwer.min.js");
  if (!existsSync(file)) {
    console.log(`installing the WebXR emulator (iwer@${IWER_VERSION}) into ${dir}`);
    mkdirSync(dir, { recursive: true });
    execFileSync("npm", ["install", "--no-save", "--no-audit", "--no-fund", "--prefix", dir, `iwer@${IWER_VERSION}`], { stdio: "inherit" });
  }
  return file;
}

// Runs in the page before its own scripts: the emulated headset, the pad, and
// a framebuffer of the layer's own (the emulator's layer is the canvas; a
// headset's is not, and what is bound and uploaded between the eyes only
// means something against one).
function headset({ agent }) {
  const dev = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true, fovy: Math.PI / 2, ipd: 0.063 });
  dev.installRuntime({ forceInstall: true });
  // the emulator names its own headset in navigator.userAgent: the agent asked for goes over it
  if (agent) Object.defineProperty(navigator, "userAgent", { value: agent, configurable: true, enumerable: true });
  const pad = { id: "Xbox Wireless Controller (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  window.__pad = pad;
  window.__padOn = false;
  navigator.getGamepads = () => (window.__padOn ? [pad, null, null, null] : [null, null, null, null]);
  const made = new WeakMap();
  Object.defineProperty(XRWebGLLayer.prototype, "framebuffer", {
    configurable: true,
    get() {
      const gl = this.context;
      let f = made.get(this);
      if (!f) {
        const [w, h] = [this.framebufferWidth, this.framebufferHeight];
        const kept = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        for (const [format, point] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT]]) {
          const rb = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, kept);
        made.set(this, (f = { fb, w, h, gl }));
        (window.__layers ??= []).push(f);
      }
      return f.fb;
    },
  });
  // after each frame the layer's picture goes to the canvas, so a screenshot shows the eyes
  const raf = XRSession.prototype.requestAnimationFrame;
  XRSession.prototype.requestAnimationFrame = function (cb) {
    return raf.call(this, (t, frame) => {
      cb(t, frame);
      const f = window.__layers?.at(-1);
      if (!f) return;
      const { gl, fb, w, h } = f;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.disable(gl.SCISSOR_TEST);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    });
  };
}

// Every frame on time (1/72 s): on the CPU every frame is late, and the
// runtime would lower the level by itself.
function onTime() {
  const raf = window.requestAnimationFrame.bind(window);
  let t = 1000, seen = -1;
  performance.now = () => t;
  window.requestAnimationFrame = (cb) =>
    raf((real) => {
      if (real !== seen) [seen, t] = [real, t + 1000 / 72];
      cb(t);
    });
}

export async function checkVr({ slug, root, output, only = null, iwerFile }) {
  const kit = slug === "kit";
  output = path.resolve(output ?? (kit ? path.join(tmpdir(), "fov-maker", "kit-vr") : path.join(APP, "public/evidence/visual", slug)));
  mkdirSync(output, { recursive: true });
  const { server, url, dir } = await serve(slug, root);
  // a scene whose brief asked for no headset has none to check (config.js ASKED)
  if ((await askedOf(dir))?.vr?.want === false) {
    await server.close();
    console.log(`SKIP ${slug}: no headset was asked for at the brief (config.js ASKED.vr), so the page has none`);
    return { slug, skipped: "no headset asked for", failed: 0 };
  }
  const browser = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]);
  const report = { slug, browser: browser.version(), iwer: IWER_VERSION, visits: {} };
  let failed = 0;

  async function visit(name, { agent = null, fake = false }) {
    const results = [];
    const errors = [];
    const log = (...a) => console.log(new Date().toISOString().slice(11, 19), name, ...a);
    const check = (what, ok, detail = "") => {
      results.push({ check: what, ok: !!ok, detail });
      if (!ok) failed++;
      log(`${ok ? "PASS" : "FAIL"} ${what}${detail === "" ? "" : ` ${JSON.stringify(detail)}`}`);
    };
    const context = await browser.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(240000);
    page.on("pageerror", (e) => errors.push(`page: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => {
      const t = m.text();
      if (m.type() === "error" || /VR frame failed|VR could not start|VR prime failed|three\.js changed/.test(t)) errors.push(`console: ${t.slice(0, 300)}`);
      else if (/GL_INVALID|GL_OUT_OF|Feedback loop|WebGL: INVALID|too many errors/i.test(t)) errors.push(`gl: ${t.slice(0, 240)}`);
    });
    if (fake) await page.addInitScript(onTime);
    await page.addInitScript({ path: iwerFile });
    await page.addInitScript(headset, { agent });

    const st = () => page.evaluate(() => window.__SKILLBAY_XR__.control()?.stats?.() ?? window.__SKILLBAY_XR__.state());
    const until = (fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 250 });
    const frames = async (n) => {
      const f0 = (await st()).frames ?? 0;
      await until(([f0, n]) => (window.__SKILLBAY_XR__.control()?.stats?.().frames ?? 0) >= f0 + n, [f0, n]);
    };
    const enter = async () => {
      await page.$eval(".sb-vr", (b) => b.click());
      await until(() => window.__SKILLBAY_XR__.state().active === true);
      await until(() => window.__SKILLBAY_XR__.control()?.stats?.().open === true);
      await frames(2);
    };
    const exit = async () => {
      await page.evaluate(() => window.__SKILLBAY_XR__.control()?.end());
      await until(() => window.__SKILLBAY_XR__.state().active === false && !window.__SKILLBAY_XR__.entry.active);
      // the emulator puts the canvas back last in <body>, over the page's UI: a real browser never moves it
      await page.evaluate(() => document.body.prepend(document.getElementById("scene")));
    };
    const kitState = () =>
      page.evaluate(() => ({
        ...window.__FV_VR__.sizes(),
        exposure: window.__FV_VR__.exposure(),
        air: window.__FV_VR__.state.air,
        toneMapping: (window.__fv ?? window.__tt).renderer.toneMapping,
        lite: (window.__fv ?? window.__tt).uniforms.uFvLite.value,
        steps: (window.__fv ?? window.__tt).world.post.vol.uniforms.uSteps.value,
      }));
    // where the head is, and how far it is from the nearest solid (negative: inside one)
    const headGap = () =>
      page.evaluate(() => {
        const s = window.__SKILLBAY_XR__.control().stats();
        return { head: s.head, gap: (window.__fv ?? window.__tt).world.player.clearance(s.head[0], s.head[2]) };
      });
    // holds the sticks for `ms` of the scene's own time: the runtime steps at
    // most a tenth of a second a frame, and a heavy scene on the CPU draws a
    // headset frame a second (typhoon-container-terminal does), so the hold
    // lasts for frames as well as for milliseconds
    const walk = async (ms, axes) => {
      const f0 = (await st()).frames ?? 0;
      await page.evaluate((axes) => ((window.__pad.axes = axes), (window.__padOn = true)), axes);
      const seen = [];
      for (const t0 = Date.now(); Date.now() - t0 < ms || ((await st()).frames ?? 0) - f0 < ms / 100; await page.waitForTimeout(150)) seen.push(await headGap());
      await page.evaluate(() => (window.__pad.axes = [0, 0, 0, 0]));
      seen.push(await headGap());
      return seen;
    };
    // the headset's picture as the last frame left it
    const layerPicture = () =>
      page.evaluate(() => {
        const { gl, fb, w, h } = window.__layers.at(-1);
        const d = new Uint8Array(w * h * 4);
        const kept = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, kept);
        const half = (x0, x1) => {
          let sum = 0, bright = 0, white = 0, n = 0;
          for (let y = 0; y < h; y++)
            for (let x = x0; x < x1; x++) {
              const i = (y * w + x) * 4, l = (d[i] + d[i + 1] + d[i + 2]) / 3;
              sum += l;
              n++;
              if (l > 40) bright++;
              if (l > 250) white++;
            }
          return { mean: +(sum / n).toFixed(2), bright: +(bright / n).toFixed(4), white: +(white / n).toFixed(4) };
        };
        return { size: [w, h], left: half(0, w >> 1), right: half(w >> 1, w) };
      });

    try {
      await page.goto(url("?vr-stats&dbg=1"), { waitUntil: "load", timeout: 120000 });
      await until(() => window.__SKILLBAY__?.study && window.__SKILLBAY_XR__?.entry?.button, null, 240000);
      const bar = await page.evaluate(() => {
        const first = document.querySelector(".tools")?.firstElementChild;
        return { className: first?.className ?? null, text: first?.textContent ?? null };
      });
      check("the VR button is first in the toolbar", /\bsb-vr\b/.test(bar.className ?? ""), bar);

      await enter();
      await page.evaluate(() => window.__SKILLBAY_XR__.control().quiet());
      await frames(4);
      const s1 = await st();
      const k1 = await kitState();
      log("in", JSON.stringify({ eye: s1.eye, framebuffer: s1.framebuffer, detail: s1.detail, ...k1 }));
      check("the session opens and draws", s1.open === true && s1.frames > 3, { frames: s1.frames });
      check("the camera body's tone curve, at a metered exposure", k1.toneMapping === 5 && Number.isFinite(k1.exposure) && k1.exposure > 0, { toneMapping: k1.toneMapping, exposure: k1.exposure });
      check("nothing but draws between the eyes", Object.keys(s1.strays ?? {}).length === 0, s1.strays ?? {});
      // Apple's graphics cards give a fragment shader 16 texture units, and a
      // headset's programs each read one more (the air) than the page's
      const gl = await page.evaluate(() => window.__SKILLBAY__.study().gl ?? null);
      check("every program, the headset's too, links within 16 texture units", gl === null || (gl.failed === 0 && gl.samplers <= 16), gl);
      const pageFrame = await page.evaluate(() => window.__SKILLBAY__.study().frame);
      await page.waitForTimeout(1500);
      check("the page draws nothing while the headset does", (await page.evaluate(() => window.__SKILLBAY__.study().frame)) === pageFrame);
      const pic = await layerPicture();
      // by night mostly dark with some light in it; by day (config.js DAY) a
      // bright white that is still not clipped flat
      const day = await page.evaluate(() => !!window.__SKILLBAY__.study().daylight);
      const fine = (e) => (day ? e.mean > 90 && e.mean < 240 : e.mean > 2 && e.mean < 160) && e.bright > 0.002 && e.white < 0.02;
      check("both eyes show the place, neither black nor blown out", fine(pic.left) && fine(pic.right) && Math.abs(pic.left.mean - pic.right.mean) < Math.max(6, pic.left.mean * 0.25), pic);
      if (name === "quest") await sharp(await page.screenshot()).webp({ quality: 80 }).toFile(path.join(output, "vr-eyes.webp"));

      if (!fake) {
        // an Xbox pad's left stick walks where the head faces
        const p0 = await headGap();
        const walked = await walk(3500, [0, -1, 0, 0]);
        const p1 = walked.at(-1);
        const moved = Math.hypot(p1.head[0] - p0.head[0], p1.head[2] - p0.head[2]);
        check("the pad's left stick walks", moved > 0.8, { moved: +moved.toFixed(2) });
        check("walking never goes into a solid", walked.every((p) => p.gap >= -0.01), { least: +Math.min(...walked.map((p) => p.gap)).toFixed(3) });
        // and straight at a solid, it stops at its face
        const target = await page.evaluate(() => {
          const p = (window.__fv ?? window.__tt).world.player;
          for (const b of window.__SKILLBAY__.study().act({ solids: true })) {
            if (b.hx < 0.3 || b.hz < 0.3 || b.hx > 6 || b.hz > 6 || Math.abs(b.ry) > 0.01) continue;
            const x = b.cx, z = b.cz + b.hz + 2.2; // 2.2 m in front of its +z face, facing it
            // (and a body can stand just short of the face: a solid at the walk's
            // edge, or with another in front of it, stops the walker somewhere else)
            if (p.clear(x, z) && p.clear(x, b.cz + b.hz + 0.5) && p.clear(x, b.cz + b.hz + 1.3)) return { x, z, face: b.cz + b.hz };
          }
          return null;
        });
        if (!target) check("walking into a solid stops at its face", false, "no upright solid with open ground in front of it");
        else {
          await page.evaluate(({ x, z }) => window.__SKILLBAY_XR__.control().jump(x, z, 0), target);
          await frames(8);
          const pushed = await walk(5000, [0, -1, 0, 0]); // 2.2 m takes 1.6 s at a walk: the rest pushes on the face
          const end = pushed.at(-1).head[2];
          check("walking into a solid stops at its face", pushed.every((p) => p.gap >= -0.01) && end > target.face && end - target.face < 0.6, { face: +target.face.toFixed(2), stopped: +end.toFixed(2) });
        }
      }

      // the levels
      for (const [label, k] of LEVELS) {
        const pressed = await page.evaluate((label) => window.__SKILLBAY_XR__.control().press(label), label);
        await frames(6);
        const s = await st();
        const ks = await kitState();
        log(label, JSON.stringify({ pressed, detail: s.detail, eye: s.eye, lite: ks.lite, air: ks.air, steps: ks.steps }));
        if (k === 0) check("Light: the cheapest shading and no air", pressed && ks.lite === 1 && ks.air === false, { lite: ks.lite, air: ks.air });
        if (fake && k > 0) check(`${label} holds, with the air and the full shading`, pressed && s.detail === k && ks.air === true && ks.lite === 0 && ks.steps === Math.round(8 + 8 * k), { detail: s.detail, lite: ks.lite, air: ks.air, steps: ks.steps });
        if (fake) check(`${label}: the eye keeps its resolution`, s.eye?.[0] === s1.eye?.[0] && s.eye?.[1] === s1.eye?.[1], { eye: s.eye, first: s1.eye });
      }
      check("nothing but draws between the eyes after walking and the levels", Object.keys((await st()).strays ?? {}).length === 0, (await st()).strays ?? {});

      // leaving: the page as it was, where the head was
      const head = (await st()).head;
      await exit();
      await page.waitForTimeout(1000);
      const f0 = await page.evaluate(() => window.__SKILLBAY__.study().frame);
      await page.waitForTimeout(2500);
      const back = await page.evaluate(() => {
        const s = window.__SKILLBAY__.study(), u = (window.__fv ?? window.__tt).uniforms;
        return { frame: s.frame, position: s.position, engaged: s.engaged, toneMapping: (window.__fv ?? window.__tt).renderer.toneMapping, lensK: u.uLensK.value, eye: u.uFvEye.value, lite: u.uFvLite.value, near: u.uFvNear.value };
      });
      check("after leaving, the page draws again", back.frame > f0, { before: f0, after: back.frame });
      check("after leaving, the page's own settings are back", back.toneMapping === 0 && back.lensK > 0.01 && back.eye === 0 && back.lite === 0 && back.near === 1, back);
      if (!fake) check("after leaving, the page stands where the head was", back.engaged && Math.hypot(back.position[0] - head[0], back.position[1] - head[2]) < 0.6, { head, page: back.position });

      if (!fake) {
        await enter();
        await frames(4);
        const s3 = await st();
        check("a second entry opens and draws", s3.open === true && s3.frames > 3 && Object.keys(s3.strays ?? {}).length === 0, { frames: s3.frames, strays: s3.strays ?? {} });
        await exit();
      }
    } catch (e) {
      check("the visit ran to the end", false, String(e).slice(0, 500));
      await page.screenshot({ path: path.join(output, `vr-${name}-failure.png`) }).catch(() => {});
    }
    check("no page errors", errors.length === 0, errors);
    report.visits[name] = { agent: agent ? "Safari on Apple Vision Pro" : "Quest 3 (Chromium)", everyFrameOnTime: fake, results, errors };
    await context.close();
  }

  try {
    if (!only || only.includes("quest")) await visit("quest", {});
    if (!only || only.includes("visionpro")) await visit("visionpro", { agent: SAFARI, fake: true });
  } finally {
    await browser.close();
    await server.close();
  }
  report.failed = failed;
  writeFileSync(path.join(output, "vr-check.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`${failed ? "FAIL" : "PASS"} ${slug} vr: ${failed} failed; report in ${path.relative(process.cwd(), path.join(output, "vr-check.json"))}`);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { flags, rest } = args();
  const [slug, root, output] = rest;
  if (!slug) {
    console.error("usage: check-vr.mjs <slug | kit> [asset root] [output dir] [--only quest,visionpro] [--iwer <iwer.min.js>]");
    process.exit(2);
  }
  const report = await checkVr({ slug, root, output, only: typeof flags.only === "string" ? flags.only.split(",") : null, iwerFile: iwer(flags.iwer ?? process.env.IWER) });
  process.exit(report.failed ? 1 : 0);
}
