// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The skill's own quick tests: no browser, no network, no host app, a few
// seconds. They hold what a change to these files can break without anyone
// running a scene: the wiring of SKILL.md and its references, the credit and
// the licence on every file, the kit's size, the installer, and the measures
// make-sounds.mjs takes of a recording. A scene itself is checked in a
// project, by scripts/check-scene.mjs.
//
//   npm test        (node --test test/skill.test.mjs)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// what a clone holds beside the skill: its history, what was installed, and the README's pictures
const BESIDE = new Set([".git", ".gitignore", "node_modules", "media"]);
const files = (dir) => readdirSync(dir).flatMap((n) => (BESIDE.has(n) ? [] : statSync(path.join(dir, n)).isDirectory() ? files(path.join(dir, n)) : [path.join(dir, n)]));
const rel = (f) => path.relative(SKILL, f).split(path.sep).join("/");
const read = (name) => readFileSync(path.join(SKILL, name), "utf8");
const node = (args, env = {}) => spawnSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, ...env } });

// ---- the pages ------------------------------------------------------------------
/** A heading's anchor as GitHub makes it: lower case, marks dropped, spaces to hyphens. */
const anchorOf = (heading) =>
  heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\- ]/gu, "")
    .replace(/ /g, "-");
/** A page without its fenced code, so a comment in a shell block is no heading and a call no link. */
const prose = (text) => text.replace(/^```[\s\S]*?^```/gm, "");
function anchorsOf(file) {
  const seen = new Map();
  const out = new Set();
  for (const m of prose(readFileSync(file, "utf8")).matchAll(/^#{1,6} +(.+?) *$/gm)) {
    const a = anchorOf(m[1]);
    const n = seen.get(a) ?? 0;
    seen.set(a, n + 1);
    out.add(n ? `${a}-${n}` : a);
  }
  return out;
}

test("SKILL.md names every reference, and every link in the skill's pages leads somewhere", () => {
  const skill = read("SKILL.md");
  const references = readdirSync(path.join(SKILL, "references")).filter((n) => n.endsWith(".md"));
  assert.deepEqual(references.filter((n) => !skill.includes(`(references/${n}`)), [], "a reference SKILL.md never links to is never read");
  const pictures = existsSync(path.join(SKILL, "media"));
  const broken = [];
  for (const page of ["SKILL.md", "README.md", ...references.map((n) => `references/${n}`)]) {
    const from = path.join(SKILL, page);
    // a link's address has no space in it; code spans are left in, since the pages link to `files`
    for (const m of prose(readFileSync(from, "utf8")).matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) {
      const to = m[1] ?? m[2];
      if (/^[a-z][a-z0-9+.-]*:/i.test(to)) continue; // another site
      const [where, anchor] = to.split("#");
      if (where.startsWith("media/") && !pictures) continue; // the README's pictures live in the clone only
      const file = where ? path.resolve(path.dirname(from), where) : from;
      if (!existsSync(file)) broken.push(`${page}: ${to} (no such file)`);
      else if (anchor && file.endsWith(".md") && !anchorsOf(file).has(anchor)) broken.push(`${page}: ${to} (no such heading)`);
    }
  }
  assert.deepEqual(broken, []);
  // a long reference is read by section: it opens with a list of them
  for (const n of references) if (read(`references/${n}`).split("\n").length > 100) assert.match(read(`references/${n}`), /^## Contents$/m, `${n} has no list of its sections`);
});

// ---- the credit and the licence ---------------------------------------------------
// The demo stage and the headset runtime come from skillbay.dev as they are, under the licence they carry there.
const FROM_THE_SITE = new Set(["host/public/demos/_shared/stage.js", "host/public/demos/_shared/xr.js", "host/public/demos/_shared/xr-runtime.js"]);

test("every file carries the credit, and the licence the package names", () => {
  const all = files(SKILL);
  // the licence is kept word for word, so it alone carries no credit
  const uncredited = all.filter((f) => rel(f) !== "LICENSE" && !readFileSync(f, "utf8").includes(f.endsWith(".json") ? '"poweredBy": "https://skillbay.dev"' : "Powered by https://skillbay.dev")).map(rel);
  assert.deepEqual(uncredited, []);
  const { license } = JSON.parse(read("package.json"));
  assert.equal(license, "AGPL-3.0-only");
  assert.match(read("LICENSE"), /^\s+GNU AFFERO GENERAL PUBLIC LICENSE\n\s+Version 3, 19 November 2007\n/);
  assert.match(read("README.md"), /^## License$/m);
  const head = (f) => readFileSync(f, "utf8").split("\n").slice(0, 3).join("\n");
  const code = all.filter((f) => /\.m?js$/.test(f));
  assert.deepEqual(code.filter((f) => !FROM_THE_SITE.has(rel(f)) && !head(f).includes(`// SPDX-License-Identifier: ${license}`)).map(rel), [], "a file copied into a scene takes its licence with it");
  for (const name of FROM_THE_SITE) assert.match(head(path.join(SKILL, name)), /MIT License\./, `${name} keeps the licence it has on the site`);
});

// ---- the kit and the code ---------------------------------------------------------
test("the kit leaves a scene room under the check's limits, and every file of code parses", () => {
  const limits = /const LIMITS = \{ files: (\d+), total: (\d+) \* 1024,/.exec(read("scripts/check-scene.mjs"));
  assert.ok(limits, "check-scene.mjs states its limits");
  const kit = files(path.join(SKILL, "kit"));
  const bytes = kit.reduce((sum, f) => sum + statSync(f).size, 0);
  assert.ok(kit.length < Number(limits[1]), `the kit is ${kit.length} files of the ${limits[1]} a scene may hold`);
  assert.ok(bytes < Number(limits[2]) * 1024 * 0.75, `the kit is ${bytes} bytes: a scene's own models need a quarter of the ${limits[2]} KiB`);
  const unparsed = files(SKILL)
    .filter((f) => /\.m?js$/.test(f))
    .filter((f) => node(["--check", f]).status !== 0)
    .map(rel);
  assert.deepEqual(unparsed, []);
});

// ---- the installer ----------------------------------------------------------------
test("init starts a project that can be installed from a clone, and the skill it installs is whole", () => {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "fov-test-")), "proj");
  const run = node([path.join(SKILL, "bin", "fov-maker.mjs"), "init", dir]);
  assert.equal(run.status, 0, run.stderr);
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  // from a clone the project depends on that folder, named relative to the project so the two can
  // move together; from an installed package, on the release
  const { version } = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies["fov-maker"], SKILL.split(path.sep).includes("node_modules") ? `^${version}` : `file:${path.relative(dir, SKILL).split(path.sep).join("/")}`);
  assert.ok(existsSync(path.resolve(dir, pkg.devDependencies["fov-maker"].replace(/^file:/, ""), "bin", "fov-maker.mjs")) || !pkg.devDependencies["fov-maker"].startsWith("file:"), "the file: path leads to the skill");
  for (const dep of ["three", "playwright", "sharp"]) assert.ok(pkg.devDependencies[dep], `the project asks for ${dep}`);
  for (const host of ["public/demos/_shared/stage.js", "public/demos/_shared/xr.js", "public/demos/_shared/xr-runtime.js", "scripts/showcase/static-server.mjs", "lib/showcase-policy.mjs"]) assert.ok(existsSync(path.join(dir, host)), `${host} is written`);
  const installed = path.join(dir, ".claude", "skills", "fov-maker-v2");
  for (const part of ["SKILL.md", "LICENSE", "package.json", "kit/scene.js", "modules", "references/sound.md", "scripts/make-sounds.mjs"]) assert.ok(existsSync(path.join(installed, part)), `the installed skill has ${part}`);
});

test("--for puts the skill where Codex and Gemini CLI read it, and a skill installed for every project finds the project it is run in", () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "fov-test-")));
  const home = path.join(root, "home");
  const proj = path.join(root, "proj");
  const run = (args, cwd = root) => spawnSync(process.execPath, args, { encoding: "utf8", cwd, env: { ...process.env, HOME: home, USERPROFILE: home, FOV_APP: "" } });
  const cli = (...args) => run([path.join(SKILL, "bin", "fov-maker.mjs"), ...args], proj);
  assert.equal(run([path.join(SKILL, "bin", "fov-maker.mjs"), "init", proj, "--for", "codex"]).status, 0);
  assert.ok(existsSync(path.join(proj, ".agents", "skills", "fov-maker-v2", "SKILL.md")), "init --for codex puts the skill in .agents/skills/");
  assert.ok(!existsSync(path.join(proj, ".claude")), "and nowhere else");
  const global = cli("install", "--for", "gemini", "--global");
  assert.equal(global.status, 0, global.stderr);
  const skill = path.join(home, ".agents", "skills", "fov-maker-v2");
  assert.ok(existsSync(path.join(skill, "scripts", "lib.mjs")), "--global --for gemini installs into ~/.agents/skills/");
  assert.match(global.stdout, /\/skills list/, "and says how Gemini CLI shows it");
  const wrong = cli("install", "--for", "someone");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /not one of claude, codex, gemini/);
  // lib.mjs takes playwright and sharp from the project; stand-ins are enough to find the host
  for (const dep of ["playwright", "sharp"]) {
    mkdirSync(path.join(proj, "node_modules", dep), { recursive: true });
    writeFileSync(path.join(proj, "node_modules", dep, "package.json"), JSON.stringify({ name: dep, main: "index.js" }));
    writeFileSync(path.join(proj, "node_modules", dep, "index.js"), "module.exports = { chromium: {} };\n");
  }
  const where = (cwd) => run(["--input-type=module", "-e", "const l = await import(process.argv[1]); console.log(JSON.stringify({ app: l.APP, repo: l.REPO }));", pathToFileURL(path.join(skill, "scripts", "lib.mjs")).href], cwd);
  const found = where(path.join(proj, "public"));
  assert.equal(found.status, 0, found.stderr);
  assert.deepEqual(JSON.parse(found.stdout), { app: proj, repo: proj }, "run from inside the project, the skill in the home folder finds it, and writes paths from it");
  const lost = where(root);
  assert.notEqual(lost.status, 0, "run from outside any project, it stops");
  assert.match(lost.stderr, /FOV_APP/, "and says how to name the project");
});

// ---- make-sounds.mjs ----------------------------------------------------------------
const sounds = await import(pathToFileURL(path.join(SKILL, "scripts", "make-sounds.mjs")).href);
/** Noise that is the same every run. */
function noise(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 31 - 1);
}
/** `seconds` of near silence at `rate`, with a burst of noise `long` seconds at each of `at`. */
function bursts(rate, seconds, at, long, level = 0.5) {
  const r = noise(7);
  const x = Float32Array.from({ length: Math.round(rate * seconds) }, () => r() * 0.0005);
  for (const t of at) {
    const from = Math.round(t * rate), n = Math.round(long * rate), fade = Math.round(0.01 * rate);
    for (let i = 0; i < n; i++) x[from + i] += r() * level * Math.min(1, i / fade, (n - i) / fade);
  }
  return x;
}

test("make-sounds: the list --init writes is one it reads, and a list that could empty another folder is refused", async () => {
  const app = mkdtempSync(path.join(tmpdir(), "fov-test-"));
  const script = path.join(SKILL, "scripts", "make-sounds.mjs");
  const run = node([script, "my-place", "--init"], { FOV_APP: app });
  assert.equal(run.status, 0, run.stderr);
  const list = path.join(app, "scripts", "showcase", "sounds-my-place.mjs");
  const scene = sounds.sceneOf("my-place", (await import(pathToFileURL(list).href)).default);
  assert.equal(scene.pack, "my-place-sound");
  assert.deepEqual([...new Set(scene.sounds.map((s) => s.kind))].sort(), ["bed", "call", "shot", "steps"], "one entry of each kind to write over");
  assert.notEqual(node([script, "my-place", "--init"], { FOV_APP: app }).status, 0, "a list that is there is never written over");
  // nothing is asked of the API without --generate: every take is reported as not made, and no pack is written.
  // It needs no ffmpeg for that (a machine that only runs these tests has none): the PATH here is an empty folder.
  const bare = { FOV_APP: app, ELEVENLABS_API_KEY: "", PATH: mkdtempSync(path.join(tmpdir(), "fov-test-")) };
  const dry = node([script, "my-place"], bare);
  assert.notEqual(dry.status, 0);
  assert.match(dry.stdout, /not made yet: pass --generate/);
  assert.ok(!existsSync(path.join(app, "public")), "no pack while a sound is short of takes");
  // without ffmpeg, a take is neither paid for nor read: one line says why, before the API is asked for anything
  const unpaid = node([script, "my-place", "--generate"], bare);
  assert.notEqual(unpaid.status, 0);
  assert.equal(unpaid.stderr.trim(), "ffmpeg is not on the PATH: every take is decoded, measured and cut with it");
  const kept = sounds.takeFile(path.join(app, ".cache", "fov-sounds", "my-place"), scene.sounds[0], 1);
  mkdirSync(path.dirname(kept), { recursive: true });
  writeFileSync(kept, "a take made earlier");
  const unread = node([script, "my-place"], bare);
  assert.notEqual(unread.status, 0);
  assert.equal(unread.stderr.trim(), "ffmpeg is not on the PATH: every take is decoded, measured and cut with it");
  const entry = scene.sounds[0];
  for (const [what, bad] of [
    ["a pack outside the shared folder", { pack: "../demos", sounds: [] }],
    ["the shared folder itself", { pack: ".", sounds: [] }],
    ["a sound listed twice", { pack: "p", sounds: [entry, entry] }],
    ["a kind the page cannot play", { pack: "p", sounds: [{ ...entry, kind: "music" }] }],
    ["a brief the API would cut", { pack: "p", sounds: [{ ...entry, prompt: "x".repeat(451) }] }],
  ])
    assert.throws(() => sounds.sceneOf("my-place", bad), /sounds-my-place\.mjs/, what);
  assert.equal(sounds.requestOf(scene.sounds.find((s) => s.kind === "bed")).loop, true, "a bed is asked for as a loop");
  assert.equal("loop" in sounds.requestOf(scene.sounds.find((s) => s.kind === "call")), false);
});

test("make-sounds: a take of footsteps is cut into single boots, and a call into its separate sounds", () => {
  // a boot every 0.6 s, the first of them cut off by the start of the take
  const walk = sounds.stepsOf(bursts(32000, 6, [0, 0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2, 4.8, 5.4], 0.22));
  assert.equal(walk.steps.length, 10);
  assert.ok(Math.abs(walk.pace - 0.6) < 0.01, `a step every ${walk.pace} s`);
  assert.equal(walk.steps[0].drop, "at the take's edge");
  assert.equal(walk.steps.filter((s) => !s.drop).length, 9);
  // three steps run together are one sound, too long to be a boot
  const shuffle = sounds.stepsOf(bursts(32000, 4.4, [0.5, 1.1, 1.7, 1.95, 2.2, 3.0, 3.6], 0.22));
  assert.ok(shuffle.steps.some((s) => s.drop === "too long: more than one sound"), JSON.stringify(shuffle.steps.map((s) => s.drop)));
  // a hoot, a pause, two more close together: two sounds, well clear of the background
  const call = sounds.eventsOf(bursts(sounds.SR, 5, [0.8, 2.6, 3.0], 0.3));
  assert.equal(call.events.length, 2);
  assert.ok(call.snr > 40, `the call stands ${call.snr} dB over its background`);
});

test("make-sounds: a pack's modules say whose bytes are whose, and a part too big for one module is split", async () => {
  const bytes = (n, v) => Buffer.alloc(n, v);
  const built = [
    { sound: { id: "air", kind: "bed" }, ships: [{ ship: { bytes: bytes(600_000, 1), loop: 28.5, pre: 0.25 } }] },
    { sound: { id: "river", kind: "bed" }, ships: [{ ship: { bytes: bytes(600_000, 2), loop: 27, pre: 0.25 } }] },
    { sound: { id: "owl", kind: "call" }, ships: [{ ship: { bytes: bytes(900, 3) } }, { ship: { bytes: bytes(700, 4) } }] },
    { sound: { id: "lamp", kind: "shot" }, ships: [{ ship: { bytes: bytes(300, 5) } }] },
    { sound: { id: "trail", kind: "steps" }, ships: [{ ship: { boots: [bytes(100, 6), bytes(110, 7), bytes(120, 8)], index: [0, 1, 2] } }] },
  ];
  const made = sounds.modulesOf("my-place", built);
  assert.deepEqual(Object.keys(made).sort(), ["beds.js", "beds2.js", "calls.js", "sounds.js", "steps.js"]);
  const dir = mkdtempSync(path.join(tmpdir(), "fov-test-"));
  for (const [name, source] of Object.entries(made)) {
    assert.ok(source.length <= sounds.MODULE_LIMIT, `${name} is ${source.length} bytes`);
    writeFileSync(path.join(dir, name), source);
  }
  writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }\n');
  const { PARTS } = await import(pathToFileURL(path.join(dir, "sounds.js")).href);
  const parts = Object.fromEntries(await Promise.all(Object.entries(PARTS).map(async ([name, load]) => [name, await load()])));
  for (const [name, part] of Object.entries(parts)) assert.equal(Buffer.from(part.DATA, "base64").length, part.SOUNDS.reduce((sum, s) => sum + s.bytes, 0), `${name}: its sounds account for its bytes`);
  assert.deepEqual(parts.beds.SOUNDS, [{ name: "air", kind: "bed", loop: 28.5, pre: 0.25, bytes: 600_000 }]);
  assert.deepEqual(parts.calls.SOUNDS.map((s) => `${s.name}:${s.kind}`), ["owl:call", "owl:call", "lamp:shot"]);
  assert.deepEqual(parts.steps.SOUNDS.map((s) => s.foot), ["left", "right", "left"], "left and right in turn, as they were walked");
});

// Material review uses the same rectangle on each frame and stores the
// actual samples, so a painted wall can move in colour at constant luma.
test("swatches: two equal-luma paints remain different and clipping is local", async () => {
  const { readSwatches } = await import("../scripts/swatches.mjs");
  const pixels = Uint8Array.of(
    255, 0, 0,  0, 76, 0,  90, 91, 92,
    255, 0, 0,  0, 76, 0,  94, 95, 96,
  );
  const { samples, pairs } = readSwatches(pixels, 3, 2, {
    red: [0, 0, 1, 2], green: [1, 0, 1, 2], stone: [2, 0, 1, 2],
  });
  assert.deepEqual(samples.map(s => s.clipped), [1, 0, 0]);
  assert.deepEqual(samples[2].rgb, [92, 93, 94]);
  assert.equal(pairs.length, 3);
  assert.equal(pairs[0].lumaGap, 0);
  assert.ok(pairs[0].deltaE76 > 80);
  assert.deepEqual(pairs[1].names, ["red", "stone"]);
});

test("swatches: D65 endpoints and median over pixels, independent of RGB medians", async () => {
  const { readSwatches } = await import("../scripts/swatches.mjs");
  const grey = Uint8Array.of(0,0,0, 255,255,255);
  const { pairs } = readSwatches(grey, 2, 1, { black: [0,0,1,1], white: [1,0,1,1], rest: [0,0,1,1] });
  assert.equal(pairs[0].deltaE76, 100);
  assert.equal(pairs[1].deltaE76, 0);
  const colours = Uint8Array.of(255,0,0, 0,255,0, 0,0,255);
  const { samples: [s] } = readSwatches(colours, 3, 1, { wall: [0,0,3,1] });
  assert.deepEqual(s.rgb, [0,0,0]);
  assert.equal(s.luma, 54);
});

test("swatches: reject the wrong frame, empty or out-of-bounds boxes and non-RGB data", async () => {
  const { swatchPlan, readSwatches } = await import("../scripts/swatches.mjs");
  const spec = { size: [8,8], shots: { 2: { base: [0,0,8,8] } } };
  assert.equal(swatchPlan(spec, 8, 8), spec.shots);
  assert.throws(() => swatchPlan(spec, 8, 9), /size/);
  assert.throws(() => swatchPlan({ size: [8,8], shots: {} }, 8, 8), /shots/);
  for (const box of [[], null, [,0,1,1], [-1,0,1,1], [0,0,0,1], [0,0,1,9], [7,0,2,1], [0,.5,1,1]])
    assert.throws(() => swatchPlan({ size: [8,8], shots: { 1: { wall: box } } }, 8, 8), /wall/);
  assert.throws(() => readSwatches(new Uint8Array(4), 1, 1, { test: [0,0,1,1] }), /RGB/);
  assert.throws(() => readSwatches(new Float32Array(3), 1, 1, { test: [0,0,1,1] }), /RGB/);
  assert.throws(() => swatchPlan({ ...spec, size: [8.5, 8] }, 8.5, 8), /size/);
});
