#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Draw a scene's line sketch: every model the scene builds, drawn in lines
// from its own geometry, before any light, material, weather or sound is
// made. The scene's page with ?lines=1 builds the place and stops
// (kit/main.js); scripts/sketch/draw.js draws it: a plan, the six frames
// through the camera's own lens, the walk, the lamps. Each drawing of a
// changed place is a new round; the yes is recorded against the round it was
// given for, and check-scene.mjs then holds the build to that round to the
// millimetre (references/sketch.md).
//
//   node <skill>/scripts/sketch.mjs <slug> --plan [--out <dir>]       the plan in 2D, before any model (scene.js PLAN)
//   node <skill>/scripts/sketch.mjs <slug> --approve-plan "the words of the yes to the plan"
//   node <skill>/scripts/sketch.mjs <slug | kit> [--out <dir>] [--walk [fps]] [--size 1440x810] [--root <asset root>]
//   node <skill>/scripts/sketch.mjs <slug> --approve "the words of the yes"
//   node <skill>/scripts/sketch.mjs <slug> --approve-walk "the words of the yes, after walking it"
//   node <skill>/scripts/sketch.mjs <slug> --skip "their words" | --skip-walk "their words"
//   node <skill>/scripts/sketch.mjs <slug | kit> --over <lookdev round folder>
//   node <skill>/scripts/sketch.mjs <slug | kit> --live <dir>
//   node <skill>/scripts/sketch.mjs <slug | kit> --objects [name or number,...] [--out <dir>]
//
// The sketch file is <app>/scripts/showcase/sketch-<slug>.json (the kit's
// is scripts/sketch/kit.json): the labels and the six sentences the drawing
// carries, written by hand, and the rounds and the yes, written by this
// script. Writes <out>/rNN/: sheet.png (the plan, the six frames, what each
// sees, a key), plan.png and shot-N.png on their own, round.json, and with
// --walk, walk.mp4, the walk as a line animatic. <out> defaults to
// $FOV_OUT/<slug>/sketch when FOV_OUT is set, otherwise to a folder under the
// system temp folder.
//
// --plan draws the plan in 2D alone, from scene.js PLAN (each thing's
// footprint and height), the lamps, the walk and the frames, with no model:
// where the brief asked for it (config.js ASKED.plan.first) the 3D drawing
// waits for its yes (--approve-plan), so nothing is modelled on a plan that
// is still to change. --approve records the yes for the latest round, and only while the build
// is still exactly what that round drew; --approve-walk the yes after walking
// that same round in lines (--live). --skip records that whoever asked for
// the scene said to go straight to it without either step, --skip-walk
// without the walk; check-scene.mjs then lets the scene through. --over lays the place's lines over a
// lookdev round's frames (over-N.png and over-sheet.jpg in that folder);
// lookdev.mjs does this by itself for a scene with a sketch. --live writes the
// sketch as a place to walk in, the same lines drawn live in the browser:
// <dir>/site, static files for any host (its index.html opens it), and
// <dir>/live-*.png, a look at it running (the tour, frame 3, a few steps).
// --objects draws each of the scene's things on its own (scene.js OBJECTS and
// buildObject), from the front, the back, both sides and above, measured, and
// from three-quarters: <out>/objects/NN-<name>.png and index.png. A way to
// agree each thing's shape and detail one by one; not a round.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP, KIT, SKILL, args, askedOf, launch, serve, sharp, startStaticServer } from "./lib.mjs";
import { baselineFor, differences, emptySketch, heldTo, keepLists, missing, packList, roundFor, stage, unpackList } from "./sketch/rounds.mjs";

/** Where a scene's sketch file lives: beside its check, never in the demo
 *  folder (a demo's files are counted, hardened and shipped). */
export const sketchFile = (slug) => (slug === "kit" ? path.join(SKILL, "scripts", "sketch", "kit.json") : path.join(APP, "scripts", "showcase", `sketch-${slug}.json`));
export function readSketch(slug) {
  if (!existsSync(sketchFile(slug))) return null;
  const sk = JSON.parse(readFileSync(sketchFile(slug), "utf8"));
  for (const r of sk.rounds ?? []) if (r.place?.list) r.place.list = unpackList(r.place.list);
  return sk;
}
// (the piece lists packed, and only those still needed kept)
const packed = (sk) => ({ ...sk, rounds: keepLists(sk).map((r) => (r.place.list ? { ...r, place: { ...r.place, list: packList(r.place.list) } } : r)) });
const writeSketch = (slug, sk) => writeFileSync(sketchFile(slug), JSON.stringify(packed(sk), null, 2).replace(/\[\n\s+(-?[\d.]+),\n\s+(-?[\d.]+)(?:,\n\s+(-?[\d.]+))?\n\s+\]/g, (_, a, b, c) => `[${a}, ${b}${c !== undefined ? `, ${c}` : ""}]`) + "\n");
const today = () => new Date().toISOString().slice(0, 10);
const LINES = "?lines=1&quality=high";

/**
 * Open a scene's page in its build-only mode on `page` and add the drawing to
 * it: window.__SKETCH__ (draw.js) is then there. The drawing's files are
 * handed out under /__sketch/ on the page's own origin.
 */
export async function openLines(page, url, timeout = 180000) {
  await page.route("**/__sketch/*", (route) => {
    const file = path.join(SKILL, "scripts", "sketch", path.basename(new URL(route.request().url()).pathname));
    return existsSync(file) ? route.fulfill({ path: file, contentType: "text/javascript; charset=utf-8" }) : route.fulfill({ status: 404, body: "" });
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__SKILLBAY__?.lines || document.getElementById("fallback")?.hidden === false, null, { timeout });
  if (await page.evaluate(() => document.getElementById("fallback")?.hidden === false)) throw new Error("the page showed its fallback: no WebGL here, or the build threw (see the console)");
  await page.addScriptTag({ type: "module", url: "/__sketch/draw.js" });
  await page.waitForFunction(() => window.__SKETCH__, null, { timeout: 60000 });
}

/** The scene's page, built and ready to draw: { page, problems, record, close }. */
export async function linesPage(slug, browser, { root, viewport = { width: 2400, height: 1600 } } = {}) {
  const { server, url } = await serve(slug, root);
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const problems = [];
  page.on("pageerror", (e) => problems.push(`page: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 400)}`));
  try {
    await openLines(page, url(LINES));
  } catch (e) {
    await page.close();
    await server.close();
    throw new Error(`${slug} did not build for its sketch: ${problems.join(" | ") || e.message}`);
  }
  return {
    page,
    problems,
    record: () => page.evaluate(() => window.__SKETCH__.record()),
    async close() {
      await page.close();
      await server.close();
    },
  };
}

const b64 = (dataUrl) => Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");

/** Lay the place's lines over a lookdev round's frames: over-N.png and over-sheet.jpg. */
export async function overlay(slug, dir, browser, root) {
  const shots = readdirSync(dir).map((n) => /^shot-(\d+)\.png$/.exec(n)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
  if (!shots.length) throw new Error(`no shot-N.png in ${dir}`);
  const own = !browser;
  browser ??= await launch();
  const s = await linesPage(slug, browser, { root });
  const files = [];
  try {
    await s.page.evaluate(() => window.__SKETCH__.setup());
    for (const n of shots) {
      const frame = path.join(dir, `shot-${n}.png`);
      const { width: w, height: h } = await sharp(frame).metadata();
      const r = await s.page.evaluate((v) => window.__SKETCH__.draw(v), { kind: "shot", n, w, h, ss: 2, wobble: 0, paper: false, colour: false, labels: false, ink: "#7df3ff", line: 0.6 });
      const out = path.join(dir, `over-${n}.png`);
      await sharp(frame).composite([{ input: b64(r.png) }]).png().toFile(out);
      files.push({ n, file: out });
    }
    const tw = 640, { width, height } = await sharp(files[0].file).metadata(), th = Math.round((tw * height) / width), gap = 8, cols = Math.min(3, files.length), rows = Math.ceil(files.length / cols);
    const tiles = [];
    for (const [i, f] of files.entries()) tiles.push({ input: await sharp(f.file).resize(tw, th).toBuffer(), left: gap + (i % cols) * (tw + gap), top: gap + Math.floor(i / cols) * (th + gap) });
    const sheet = path.join(dir, "over-sheet.jpg");
    await sharp({ create: { width: gap + cols * (tw + gap), height: gap + rows * (th + gap), channels: 3, background: "#101010" } }).composite(tiles).jpeg({ quality: 88 }).toFile(sheet);
    if (s.problems.length) throw new Error(s.problems.join(" | "));
    return { files, sheet };
  } finally {
    await s.close();
    if (own) await browser.close();
  }
}

const demoDir = (slug) => (slug === "kit" ? KIT : path.join(APP, "public", "demos", slug));
const outDir = (slug, out) => (out ? path.resolve(out) : process.env.FOV_OUT ? path.join(path.resolve(process.env.FOV_OUT), slug, "sketch") : path.join(tmpdir(), "fov-maker", slug, "sketch"));

/** Draw the plan in 2D (scene.js PLAN, the lamps, the walk, the frames), with
 *  no model drawn: a new round of the plan if it changed since the last. */
export async function drawPlan(slug, { out, root, date = today() } = {}) {
  const sk = readSketch(slug) ?? emptySketch();
  const browser = await launch();
  let report;
  try {
    const s = await linesPage(slug, browser, { root, viewport: { width: 2400, height: 1600 } });
    try {
      const now = await s.page.evaluate(() => window.__SKETCH__.planRecord());
      if (!now.things) throw new Error(`scene.js has no PLAN: list every thing in the place with its footprint and height (references/sketch.md, "The plan in 2D")`);
      sk.plans ??= [];
      const last = sk.plans.at(-1), fresh = last?.hash !== now.hash, round = fresh ? (last?.round ?? 0) + 1 : last.round;
      if (fresh) sk.plans.push({ round, on: date, ...now });
      const dir = path.join(outDir(slug, out), `plan-r${String(round).padStart(2, "0")}`);
      mkdirSync(dir, { recursive: true });
      await s.page.evaluate((o) => window.__SKETCH__.planSheet(o), { round, approved: sk.planApproved?.round === round ? sk.planApproved : null, sees: sk.sees ?? [], date });
      const sheet = path.join(dir, "plan.png");
      await s.page.locator("#sheet").screenshot({ path: sheet });
      report = { slug, round, fresh, ...now, approved: sk.planApproved ?? null, sheet, problems: s.problems };
      writeFileSync(path.join(dir, "plan.json"), JSON.stringify(report, null, 2) + "\n");
    } finally {
      await s.close();
    }
  } finally {
    await browser.close();
  }
  if (report.fresh) writeSketch(slug, sk);
  return report;
}

/** Record the yes to the latest round of the plan, if the plan is still what it drew. */
export async function approvePlan(slug, said, { root, date = today() } = {}) {
  const sk = readSketch(slug);
  const last = sk?.plans?.at(-1);
  if (!last) throw new Error(`${slug} has no plan drawn to approve: draw it first (sketch.mjs ${slug} --plan)`);
  const browser = await launch();
  try {
    const s = await linesPage(slug, browser, { root });
    try {
      const now = await s.page.evaluate(() => window.__SKETCH__.planRecord());
      if (now.hash !== last.hash) throw new Error(`the plan is no longer what round ${last.round} drew: draw it again (sketch.mjs ${slug} --plan) and show that round`);
    } finally {
      await s.close();
    }
  } finally {
    await browser.close();
  }
  sk.planApproved = { round: last.round, on: date, said: String(said) };
  writeSketch(slug, sk);
  return sk.planApproved;
}

/** Whether the 3D drawing may start: where the brief asked for the plan in 2D first, only after its yes. */
export async function planGate(slug, sk) {
  const asked = await askedOf(demoDir(slug));
  if (asked?.plan?.first !== true || sk?.skipped) return null;
  if (!sk?.planApproved) return `the brief asked for the plan in 2D first ("${asked.plan.said}"): draw it (sketch.mjs ${slug} --plan), show it, and record the yes (--approve-plan "their words") before any model is built`;
  return null;
}

/** Draw the place as it is built now: a new round if it changed since the last drawing. */
export async function drawSketch(slug, { out, walk = 0, size = [1440, 810], root, date = today() } = {}) {
  const sk = readSketch(slug) ?? emptySketch();
  const gate = await planGate(slug, sk);
  if (gate) throw new Error(gate);
  const browser = await launch();
  const t0 = Date.now();
  let report;
  try {
    const s = await linesPage(slug, browser, { root });
    try {
      const now = await s.record();
      // what the scene check would refuse later, while the place is still lines (draw.js layout)
      const layout = await s.page.evaluate(() => window.__SKETCH__.layout());
      const { round, fresh } = roundFor(sk, now);
      // a drawing the layout check refuses is a draft: drawn so its faults can be seen, but not
      // recorded, so the fixed drawing keeps its number and its red still counts from the round before
      const draft = fresh && layout.problems.length > 0;
      if (fresh && !draft) sk.rounds.push({ round, on: date, ...now });
      // what changed is drawn in red: since the approved round, or else since the last one shown
      const base = baselineFor(sk, round);
      // (once a round was approved, what is added to it that is only detail is drawn in blue, not red)
      const detailOk = !!base && sk.approved?.round === base.round;
      const { changed, detail, lamps: lampsMoved } = await s.page.evaluate((o) => window.__SKETCH__.setup(o), { labels: sk.labels ?? [], sees: sk.sees ?? [], known: base?.place.list ?? null, detailOk, lamps: base?.lamps ?? null });
      const gone = base?.place.list ? missing(base.place.list, now.place.list) : 0;
      const baseDir = outDir(slug, out);
      const dir = path.join(baseDir, `r${String(round).padStart(2, "0")}`);
      mkdirSync(dir, { recursive: true });
      report = { slug, round, fresh, draft, sketch: sketchFile(slug), since: base?.round ?? null, changed, detail, gone, lampsMoved, approved: sk.approved, layout, files: {} };
      await s.page.evaluate((o) => window.__SKETCH__.sheet(o), { round, sample: !!sk.sample, approved: sk.approved, since: base?.round ?? null, gone, lampsMoved, shotW: size[0], shotH: size[1], date });
      const sheet = path.join(dir, "sheet.png");
      await s.page.locator("#sheet").screenshot({ path: sheet });
      report.files.sheet = sheet;
      // each drawing on its own, labels and all, at the size it was drawn
      const singles = async () => {
        for (const view of await s.page.$$eval("#sheet .pic", (els) => els.map((e) => e.dataset.view))) {
          const file = path.join(dir, `${view}.png`);
          await s.page.evaluate((v) => {
            const pic = document.querySelector(`#sheet .pic[data-view="${v}"]`).cloneNode(true);
            pic.id = "single";
            pic.style.cssText = `position:absolute;left:0;top:0;width:${pic.querySelector("img").width}px;border:0`;
            document.body.append(pic);
          }, view);
          await s.page.locator("#single").screenshot({ path: file });
          await s.page.evaluate(() => document.getElementById("single").remove());
          report.files[view] = file;
        }
      };
      await singles();
      // the main things one by one, close, on a sheet of their own (draw.js closeSheet)
      const close = await s.page.evaluate((o) => window.__SKETCH__.closeSheet(o), { round, sample: !!sk.sample, approved: sk.approved, date });
      report.closeups = close.count;
      if (close.count) {
        const file = path.join(dir, "closeups.png");
        await s.page.locator("#sheet").screenshot({ path: file });
        report.files.closeups = file;
        await singles();
      }
      const d = await s.page.evaluate(() => window.__SKETCH__.describe());
      Object.assign(report, { title: d.title, weather: d.weather, walk: d.walk, lamps: d.lamps, parts: d.parts, pieces: d.pieces, triangles: d.triangles, fingerprint: d.fingerprint, shots: d.shots });
      report.drawSeconds = Number(((Date.now() - t0) / 1000).toFixed(1));
      if (walk) {
        const fps = walk === true ? 10 : Number(walk);
        const frames = await s.page.evaluate((f) => window.__SKETCH__.walkFrames(f), fps);
        const tmp = mkdtempSync(path.join(tmpdir(), "fov-walk-"));
        const w0 = Date.now();
        for (let i = 0; i < frames; i++) {
          const png = await s.page.evaluate(([i, f]) => window.__SKETCH__.walkFrame(i, { fps: f }), [i, fps]);
          writeFileSync(path.join(tmp, `${String(i).padStart(5, "0")}.png`), b64(png));
        }
        const mp4 = path.join(dir, "walk.mp4");
        execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(tmp, "%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", "-movflags", "+faststart", mp4]);
        rmSync(tmp, { recursive: true, force: true });
        report.files.walk = mp4;
        report.walkFrames = frames;
        report.walkSeconds = Number(((Date.now() - w0) / 1000).toFixed(1));
      }
      report.problems = s.problems;
      writeFileSync(path.join(dir, "round.json"), JSON.stringify(report, null, 2) + "\n");
      report.dir = dir;
    } finally {
      await s.close();
    }
  } finally {
    await browser.close();
  }
  if (report.fresh && !report.draft) writeSketch(slug, sk);
  return report;
}

/** Record the yes for the latest round (walk: the yes after walking it in
 *  lines), if the build is still exactly what it drew. */
export async function approve(slug, said, { root, date = today(), walk = false } = {}) {
  const sk = readSketch(slug);
  if (!sk?.rounds.length) throw new Error(`${slug} has no drawn round to approve: draw it first (sketch.mjs ${slug})`);
  const last = sk.rounds.at(-1);
  if (walk && sk.approved?.round !== last.round) throw new Error(`round ${last.round} has no yes to its drawing yet: show the sheet and record that first (--approve), then let them walk it (--live)`);
  const browser = await launch();
  try {
    const s = await linesPage(slug, browser, { root });
    try {
      const off = differences(last, await s.record());
      if (off.length) throw new Error(`the build is no longer what round ${last.round} drew; draw it again and show that round:\n  ${off.join("\n  ")}`);
    } finally {
      await s.close();
    }
  } finally {
    await browser.close();
  }
  const yes = { round: last.round, on: date, said: String(said) };
  if (walk) sk.walked = yes;
  else sk.approved = yes;
  if (sk.skipped?.what === "both" || walk) delete sk.skipped;
  writeSketch(slug, sk);
  return yes;
}

/** Record that whoever asked for the scene said to go straight to it: without
 *  the drawing and the walk ("both"), or without the walk alone ("walk"). */
export function skip(slug, said, what = "both", { date = today() } = {}) {
  const sk = readSketch(slug) ?? emptySketch();
  sk.skipped = { what, on: date, said: String(said) };
  writeSketch(slug, sk);
  return sk.skipped;
}

/**
 * The sketch as a place to walk in: <dir>/site, static files to put at the
 * root of any host (index.html opens /demos/<slug>/lines.html, the scene's own
 * page in its build-only mode with the drawing started live), and a look at
 * it running in <dir>/live-*.png. Nothing is baked or lit: the page builds the
 * models and draws their lines many times a second.
 */
export async function exportLive(slug, dir, { root } = {}) {
  dir = path.resolve(dir);
  const sk = readSketch(slug) ?? emptySketch();
  const pub = path.resolve(root ?? path.join(APP, "public"));
  const src = slug === "kit" ? KIT : path.join(pub, "demos", slug);
  const browser = await launch();
  try {
    // which round this build is, and what to draw in red: changed since the yes (or since the round before)
    const s = await linesPage(slug, browser, { root });
    let now;
    try {
      now = await s.record();
      if (s.problems.length) throw new Error(s.problems.join(" | "));
    } finally {
      await s.close();
    }
    const last = sk.rounds.at(-1), drawn = last && !differences(last, now).length ? last : null;
    const base = sk.approved ? heldTo(sk) : drawn ? baselineFor(sk, drawn.round) : (last ?? null);
    const status = sk.sample ? "the kit's own sketch" : !drawn ? "changed since it was last drawn" : sk.walked?.round === drawn.round ? `walked and approved ${sk.walked.on}` : sk.approved?.round === drawn.round ? `drawing approved ${sk.approved.on}, waiting for a yes after walking it` : "waiting for a yes";
    const words = { slug, labels: sk.labels ?? [], sees: sk.sees ?? [], round: drawn?.round ?? null, status, known: base?.place.list ?? null, detailOk: !!base && sk.approved?.round === base.round, fingerprint: now.place.hash };

    // the files: the scene's own, the shared stage it imports, three.js, the fonts, the drawing
    const site = path.join(dir, "site"), demo = path.join(site, "demos", slug);
    rmSync(site, { recursive: true, force: true });
    cpSync(src, demo, { recursive: true, dereference: true });
    const text = readdirSync(demo, { recursive: true }).map(String).filter((n) => /\.(m?js|html|css)$/.test(n)).map((n) => readFileSync(path.join(demo, n), "utf8")).join("\n");
    const shared = path.join(slug === "kit" ? path.join(APP, "public") : pub, "demos", "_shared");
    for (const e of readdirSync(shared, { withFileTypes: true }))
      if (!e.isDirectory() || text.includes(`_shared/${e.name}/`)) cpSync(path.join(shared, e.name), path.join(site, "demos", "_shared", e.name), { recursive: true, dereference: true });
    const vendor = path.join(slug === "kit" ? path.join(APP, "public") : pub, "vendor");
    for (const v of ["three", "fonts"]) cpSync(path.join(vendor, v), path.join(site, "vendor", v), { recursive: true, dereference: true });
    mkdirSync(path.join(site, "sketch"), { recursive: true });
    for (const f of ["draw.js", "live.js"]) cpSync(path.join(SKILL, "scripts", "sketch", f), path.join(site, "sketch", f));
    writeFileSync(path.join(site, "sketch", "words.json"), JSON.stringify(words) + "\n");
    const entry = /<script type="module" src="\.\/main\.js"><\/script>/;
    const index = readFileSync(path.join(demo, "index.html"), "utf8");
    if (!entry.test(index)) throw new Error(`${slug}/index.html has no <script type="module" src="./main.js"></script> to start the drawing beside`);
    writeFileSync(
      path.join(demo, "lines.html"),
      index
        .replace(entry, (m) => `<script type="module" src="/sketch/live.js"></script>\n    ${m}`)
        .replace(/<title>([^<]*)<\/title>/, (_, t) => `<title>Line sketch: ${t}</title>\n    <meta name="robots" content="noindex" />`),
    );
    const to = `/demos/${slug}/lines.html${LINES}`;
    writeFileSync(path.join(site, "index.html"), `<!doctype html>\n<!-- Powered by https://skillbay.dev -->\n<meta charset="utf-8">\n<meta name="robots" content="noindex">\n<title>Line sketch</title>\n<meta http-equiv="refresh" content="0; url=${to}">\n<a href="${to}">The line sketch</a>\n`);

    // a look at it running: the tour, frame 3, and a few steps forward
    const server = await startStaticServer(site);
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const problems = [];
    page.on("pageerror", (e) => problems.push(`page: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 400)}`));
    const look = {};
    try {
      await page.goto(`${server.origin}${to}`, { waitUntil: "load" });
      const after = async (n) => {
        const from = await page.evaluate(() => window.__SKETCH__?.liveStats()?.frames ?? 0);
        await page.waitForFunction((f) => (window.__SKETCH__?.liveStats()?.frames ?? 0) >= f, from + n, { timeout: 300000 });
        return page.evaluate(() => window.__SKETCH__.liveStats());
      };
      look.tour = await after(4);
      await page.screenshot({ path: path.join(dir, "live-tour.png") });
      await page.keyboard.press("Digit3");
      look.frame = await after(3);
      await page.screenshot({ path: path.join(dir, "live-frame-3.png") });
      await page.keyboard.down("KeyW");
      look.walk = await after(12);
      await page.keyboard.up("KeyW");
      look.walk = await after(2);
      await page.screenshot({ path: path.join(dir, "live-walk.png") });
    } finally {
      await page.close();
      await server.close();
    }
    let bytes = 0, files = 0;
    for (const n of readdirSync(site, { recursive: true, withFileTypes: true })) if (n.isFile()) (files++, (bytes += statSync(path.join(n.parentPath ?? n.path, n.name)).size));
    return { slug, site, words: { round: words.round, status, labels: words.labels.length, red: !!words.known }, files, bytes, look, problems, shots: ["live-tour.png", "live-frame-3.png", "live-walk.png"].map((f) => path.join(dir, f)) };
  } finally {
    await browser.close();
  }
}

/**
 * Each of the scene's things on its own (scene.js OBJECTS: { name, note,
 * build, close }), built alone at the origin and drawn from every side,
 * measured (draw.js objectSheet): <out>/objects/NN-<name>.png, one sheet a
 * thing, and index.png, all of them from three-quarters on one page. Drawn
 * for agreeing each thing's shape and detail; not a round, and nothing is
 * recorded. only: names or numbers to draw (all when empty).
 */
export async function drawObjects(slug, { out, root, only = [], date = today() } = {}) {
  const browser = await launch();
  const { server, url } = await serve(slug, root);
  const dir = path.join(outDir(slug, out), "objects");
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now(), done = [], problems = [];
  try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => problems.push(`page: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 400)}`));
    await openLines(page, url(`${LINES}&object=0`)).catch((e) => {
      throw new Error(`${slug} did not build its first thing: ${problems.join(" | ") || e.message}`);
    });
    const list = await page.evaluate(() => window.__SKETCH__.objects());
    if (!list.length) throw new Error(`${slug}'s scene.js has no OBJECTS (and buildObject) to draw one by one`);
    const want = only.length ? list.map((o, i) => i).filter((i) => only.some((w) => String(w) === String(i + 1) || String(w).toLowerCase() === list[i].name.toLowerCase())) : list.map((o, i) => i);
    for (const i of want) {
      if (i > 0 || want[0] !== 0 || done.length) {
        await page.goto(url(`${LINES}&object=${i}`), { waitUntil: "load" });
        await page.waitForFunction(() => window.__SKILLBAY__?.lines || document.getElementById("fallback")?.hidden === false, null, { timeout: 180000 });
        await page.addScriptTag({ type: "module", url: "/__sketch/draw.js" });
        await page.waitForFunction(() => window.__SKETCH__, null, { timeout: 60000 });
      }
      const r = await page.evaluate((o) => window.__SKETCH__.objectSheet(o), { date });
      const name = `${String(i + 1).padStart(2, "0")}-${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
      const file = path.join(dir, `${name}.png`);
      await page.locator("#sheet").screenshot({ path: file });
      const thumb = path.join(dir, `.${name}-thumb.png`);
      writeFileSync(thumb, b64(r.thumb));
      done.push({ n: i + 1, ...r, file, thumb });
    }
    // all of them on one page, from three-quarters, numbered
    const tw = 560, th = 420, cols = 4, gap = 16, cap = 34, rows = Math.ceil(done.length / cols);
    const tiles = [];
    for (const [k, d] of done.entries()) {
      const x = gap + (k % cols) * (tw + gap), y = gap + Math.floor(k / cols) * (th + cap + gap);
      tiles.push({ input: await sharp(d.thumb).resize(tw, th).png().toBuffer(), left: x, top: y });
      const label = `${d.n} · ${d.name} · ${d.size.map((v) => (v * 1000).toFixed(0)).join(" × ")} mm`.replace(/[&<>]/g, "");
      tiles.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${cap}"><text x="4" y="23" font-family="Arial, sans-serif" font-size="18" font-weight="600" fill="#24262b">${label}</text></svg>`), left: x, top: y + th });
      rmSync(d.thumb, { force: true });
    }
    const index = path.join(dir, "index.png");
    await sharp({ create: { width: gap + cols * (tw + gap), height: gap + rows * (th + cap + gap), channels: 3, background: "#f5f2ea" } }).composite(tiles).png().toFile(index);
    await page.close();
    return { dir, index, objects: done.map(({ thumb, ...d }) => d), seconds: Number(((Date.now() - t0) / 1000).toFixed(1)), problems };
  } finally {
    await server.close();
    await browser.close();
  }
}

export { heldTo, differences, stage };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { flags, rest } = args();
  const slug = rest[0];
  if (!slug) {
    console.error('usage: sketch.mjs <slug | kit> [--out dir] [--walk [fps]] [--size 1440x810] [--root dir] | --live <dir> | --approve "their words" | --approve-walk "their words" | --skip "their words" | --skip-walk "their words" | --over <lookdev round folder>');
    process.exit(2);
  }
  if (flags.live) {
    const r = await exportLive(slug, String(flags.live), { root: flags.root });
    console.log(`the walkable sketch of ${slug}: ${r.site} (${r.files} files, ${(r.bytes / 1048576).toFixed(1)} MB), round ${r.words.round ?? "none"}, ${r.words.status}`);
    console.log(`tour: ${r.look.tour.fps} fps at ${r.look.tour.w}x${r.look.tour.h}; frame ${r.look.frame.frame} (${r.look.frame.mode}); a walk forward to (${r.look.walk.at.join(", ")}) (${r.look.walk.mode})`);
    console.log(`looks: ${r.shots.join(" ")}`);
    for (const p of r.problems) console.log(`PROBLEM ${p}`);
    process.exit(r.problems.length || r.look.walk.mode !== "walk" || r.look.frame.mode !== "frame" ? 1 : 0);
  }
  if (flags.objects) {
    const only = flags.objects === true ? [] : String(flags.objects).split(",").map((v) => v.trim()).filter(Boolean);
    const r = await drawObjects(slug, { out: flags.out, root: flags.root, only });
    for (const o of r.objects) console.log(`${String(o.n).padStart(2)} ${o.name}: ${o.size.map((v) => (v * 1000).toFixed(0)).join(" x ")} mm, ${o.pieces} pieces, ${o.triangles} triangles, ${o.views} views: ${o.file}`);
    console.log(`${r.objects.length} things in ${r.seconds} s; all of them: ${r.index}`);
    for (const p of r.problems) console.log(`PROBLEM ${p}`);
    process.exit(r.problems.length ? 1 : 0);
  }
  if (flags.over) {
    const r = await overlay(slug, path.resolve(String(flags.over)), null, flags.root);
    console.log(`the place's lines over ${r.files.length} frames: ${r.sheet}`);
    process.exit(0);
  }
  if (flags.plan) {
    const r = await drawPlan(slug, { out: flags.out, root: flags.root });
    console.log(`plan in 2D, round ${r.round} of ${slug}${r.fresh ? " (new)" : " (unchanged since it was drawn)"}: ${r.things} things, ${r.lamps} lamps, walk ${r.walk} m, ${r.hash}`);
    console.log(`sheet: ${r.sheet}`);
    console.log(r.approved?.round === r.round ? `approved: "${r.approved.said}" (${r.approved.on}). Build the things in 3D on it, then draw the line sketch (sketch.mjs ${slug} --walk).` : `not approved yet: show the sheet; record the yes with --approve-plan "their words", then build the models on it.`);
    for (const p of r.problems) console.log(`PROBLEM ${p}`);
    process.exit(r.problems.length ? 1 : 0);
  }
  if (flags["approve-plan"]) {
    const a = await approvePlan(slug, flags["approve-plan"] === true ? "" : flags["approve-plan"], { root: flags.root });
    console.log(`plan approved: round ${a.round}, ${a.on}: "${a.said}". Now build each thing in 3D on its footprint and height, and draw it in lines (sketch.mjs ${slug} --walk): its plan shows the agreed footprints dashed.`);
    process.exit(0);
  }
  if (flags.skip || flags["skip-walk"]) {
    const what = flags.skip ? "both" : "walk", s = skip(slug, (flags.skip ?? flags["skip-walk"]) === true ? "" : (flags.skip ?? flags["skip-walk"]), what);
    console.log(what === "both" ? `recorded: straight to the scene, no drawing and no walk in lines ("${s.said}"). check-scene.mjs lets ${slug} through without a sketch.` : `recorded: no walk in lines ("${s.said}"). ${readSketch(slug).approved ? "The scene is held to the approved drawing: model for one metre (detail only), then light it." : "The drawing's yes is still needed (--approve)."}`);
    process.exit(0);
  }
  if (flags.approve || flags["approve-walk"]) {
    const walk = !flags.approve, said = walk ? flags["approve-walk"] : flags.approve;
    const a = await approve(slug, said === true ? "" : said, { root: flags.root, walk });
    const st = stage(readSketch(slug));
    console.log(`${walk ? "walked and approved" : "approved"}: round ${a.round}, ${a.on}: "${a.said}". ${st.stage === "walk" ? `Next: let them walk it in lines (sketch.mjs ${slug} --live <dir>) and record that yes (--approve-walk), or --skip-walk if they said so.` : `check-scene.mjs now holds ${slug} to round ${a.round}: light it.`}`);
    process.exit(0);
  }
  const report = await drawSketch(slug, { out: flags.out, walk: flags.walk, root: flags.root, size: String(flags.size ?? "1440x810").split("x").map(Number) });
  console.log(`round ${report.round} of ${slug}${report.draft ? " (a draft: not recorded)" : report.fresh ? " (new)" : " (unchanged since it was drawn)"} in ${report.drawSeconds} s: ${report.parts} parts, ${report.pieces} pieces, ${report.triangles} triangles, fingerprint ${report.fingerprint}`);
  console.log(`sheet: ${report.files.sheet}`);
  console.log(report.files.closeups ? `close-ups: ${report.closeups} things: ${report.files.closeups} (show it with the sheet)` : "close-ups: none (scene.js has no PLAN, CLOSEUPS or blockers to draw close)");
  if (report.files.walk) console.log(`walk: ${report.walkFrames} frames in ${report.walkSeconds} s: ${report.files.walk}`);
  const lay = report.layout;
  console.log(`layout: the walk keeps ${lay.pathClearance ?? "-"} m from ${lay.solids} solids (0.8 needed); frames standing ${lay.shots.filter((x) => x.stands).length} of ${lay.shots.length}; ${lay.walkThroughs ? `${lay.walkThroughs.points} points walked through of ${lay.walkThroughs.tested} tested` : "walk-throughs not checked (an older kit/main.js)"}`);
  for (const p of lay.problems) console.log(`LAYOUT ${p}`);
  if (lay.problems.length) console.log(report.draft ? `fix these and draw again: round ${report.round} is not recorded while the layout check refuses it, so the fixed drawing keeps its number (references/sketch.md)` : "fix these before the drawing is shown: check-scene.mjs refuses each of them (references/sketch.md)");
  if (report.since) console.log(`since round ${report.since}: ${report.changed} pieces new or changed (red), ${report.detail} pieces of detail added (blue), ${report.gone} gone, ${report.lampsMoved} lamps moved or new (red)`);
  const onlyDetail = report.approved && report.since === report.approved.round && !report.changed && !report.gone && !report.lampsMoved;
  const onlyLamps = report.approved && report.since === report.approved.round && !report.changed && !report.gone && !report.detail && report.lampsMoved;
  if (report.draft) process.exit(report.problems.length ? 1 : 0);
  console.log(report.approved ? `approved in round ${report.approved.round}${report.approved.round === report.round ? "" : onlyDetail ? `; round ${report.round} only adds detail to it (blue): nothing to approve again, and check-scene.mjs holds the rest` : onlyLamps ? `; round ${report.round} only moves lamps (red): show the sheet for one yes (--approve); the walk in lines still stands` : `; this is round ${report.round}: show it and record the yes again`}.` : "not approved yet: show the sheet and the close-ups, and record the yes with --approve; then let them walk it (--live) and record that yes with --approve-walk, before lighting anything.");
  for (const p of report.problems) console.log(`PROBLEM ${p}`);
  process.exit(report.problems.length ? 1 : 0);
}
