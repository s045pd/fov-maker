#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// One lookdev round: render the scene's six fixed frames the same way every
// time, lay them out on a contact sheet and write the blind critic's prompt.
//
//   node <skill>/scripts/lookdev.mjs <slug | kit> [--brief "<the camera, the place, the hour, the weather>"]
//        [--out <dir>] [--round <n>] [--shots 1,4] [--size 960x540] [--query "air=haze"] [--root <asset root>]
//        [--more "<their words>"]
//
// The brief agreed how many rounds to go (config.js ASKED.rounds, about ten):
// past that count a round is not rendered until whoever wants the scene says
// to go on, and --more records their words in the round.
//
// Writes <out>/rNN/shot-N.png, sheet.jpg, critic-prompt.md and round.json,
// and for a scene with a line sketch, over-N.png and over-sheet.jpg: the
// place's own lines over each frame, the drawing the frames were agreed as.
// <out> defaults to $FOV_OUT/<slug>/lookdev when FOV_OUT is set, otherwise to
// a folder under the system temp folder: lookdev frames are working material
// and never go into the repository. Point FOV_OUT at a folder that outlives
// the session, so every round is kept.
// Frames are captures (?capture=1&shot=N): each is built from eight draws of
// the scene and owes nothing to the frame before it, so a round repeats
// exactly. On a browser that draws on the CPU (the cloud container) a frame
// takes 15 to 20 seconds and a round of six about two minutes.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { args, serve, launch, load, study, seek, sharp, askedOf } from "./lib.mjs";
import { overlay, sketchFile } from "./sketch.mjs";

const { flags, rest } = args();
const slug = rest[0];
if (!slug) {
  console.error('usage: lookdev.mjs <slug | kit> [--brief "..."] [--out dir] [--round n] [--shots 1,4] [--size 960x540] [--query "k=v&k=v"] [--root dir] [--more "their words"]');
  process.exit(2);
}
const [W, H] = String(flags.size ?? "960x540").split("x").map(Number);
const base = flags.out ? path.resolve(flags.out) : process.env.FOV_OUT ? path.join(path.resolve(process.env.FOV_OUT), slug, "lookdev") : path.join(tmpdir(), "fov-maker", slug, "lookdev");
mkdirSync(base, { recursive: true });
const taken = readdirSync(base).map((n) => /^r(\d+)$/.exec(n)?.[1]).filter(Boolean).map(Number);
const round = flags.round !== undefined ? Number(flags.round) : Math.max(0, ...taken) + 1;
const dir = path.join(base, `r${String(round).padStart(2, "0")}`);

const { server, url, dir: sceneDir } = await serve(slug, flags.root);
// the rounds agreed at the brief
const agreed = (await askedOf(sceneDir))?.rounds?.count ?? null;
if (agreed && round > agreed && !flags.more) {
  console.error(`round ${round} is past the ${agreed} agreed at the brief (config.js ASKED.rounds). Show the last round to whoever wants the scene and ask whether to go on; if they say so, run again with --more "their words".`);
  server.close?.();
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
const browser = await launch();
const report = { slug, round, of: agreed, ...(flags.more ? { more: String(flags.more) } : {}), size: [W, H], query: flags.query ?? "", browser: browser.version(), shots: [] };
const problems = [];
try {
  // the shot list comes from the page itself
  const first = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  first.on("pageerror", (e) => problems.push(`page: ${e.message}`));
  first.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 400)}`));
  await load(first, url(`?capture=1&shot=1${flags.query ? "&" + flags.query : ""}`));
  const facts = await study(first);
  await first.close();
  const names = facts.layout.shots.map((s) => s.name);
  const wanted = flags.shots ? String(flags.shots).split(",").map(Number) : names.map((_, i) => i + 1);
  report.gl = facts.gl;
  report.sample = facts.sample;

  const files = [];
  for (const n of wanted) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => problems.push(`shot ${n} page: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`shot ${n} console: ${m.text().slice(0, 400)}`));
    const t0 = Date.now();
    await load(page, url(`?capture=1&shot=${n}${flags.query ? "&" + flags.query : ""}`));
    // two frames a second apart: the exposure has settled by the second
    await seek(page, 1);
    await seek(page, 2);
    const file = path.join(dir, `shot-${n}.png`);
    await page.screenshot({ path: file });
    await page.close();
    const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
    report.shots.push({ n, name: names[n - 1], file, seconds });
    files.push({ n, name: names[n - 1], file });
    console.log(`shot ${n} "${names[n - 1]}" ${seconds} s`);
  }

  // contact sheet: three across, each frame numbered and named
  const cols = Math.min(3, files.length), rows = Math.ceil(files.length / cols);
  const tw = 640, th = Math.round((tw * H) / W), gap = 8;
  const label = (n, name) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="34"><rect width="${tw}" height="34" fill="rgba(0,0,0,0.55)"/><text x="12" y="23" font-family="sans-serif" font-size="18" font-weight="700" fill="#fff">${n} · ${String(name).replace(/[<&>]/g, "")}</text></svg>`);
  const tiles = [];
  for (const [i, f] of files.entries()) {
    const left = gap + (i % cols) * (tw + gap), top = gap + Math.floor(i / cols) * (th + gap);
    tiles.push({ input: await sharp(f.file).resize(tw, th).toBuffer(), left, top }, { input: label(f.n, f.name), left, top });
  }
  const sheet = path.join(dir, "sheet.jpg");
  await sharp({ create: { width: gap + cols * (tw + gap), height: gap + rows * (th + gap), channels: 3, background: "#101010" } }).composite(tiles).jpeg({ quality: 88 }).toFile(sheet);
  report.sheet = sheet;

  const brief = flags.brief ?? "<the camera>, at <the place, the hour, the weather, what stands there>";
  writeFileSync(
    path.join(dir, "critic-prompt.md"),
    `You are a cinematographer and VFX supervisor reviewing frames cold. Look at these ${files.length} frames:
${files.map((f) => `- frame ${f.n}: ${f.file}`).join("\n")}
They are meant to pass as real footage from ${brief}.
Do not guess how they were made and do not be polite. Name the 5 things that most give away that this is
computer generated, ranked worst first. For each: which frame(s), what exactly looks wrong, and what real
footage of this place and moment would show instead (concrete and physical: scale, light behaviour,
materials, camera behaviour, missing objects). Then give one realism score from 1 to 10 where 10 is
indistinguishable from real footage. Keep the whole answer under 350 words.
`,
  );
  // the line drawing over the frames (not over frames from a camera of their own)
  if (existsSync(sketchFile(slug)) && !/(^|&)cam=/.test(flags.query ?? "")) {
    const o = await overlay(slug, dir, browser, flags.root);
    report.overSheet = o.sheet;
    console.log(`the line drawing over the frames: ${o.sheet}`);
  }
  report.problems = problems;
  writeFileSync(path.join(dir, "round.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`round ${round}${agreed ? ` of ${agreed}` : ""}: ${sheet}`);
  if (facts.gl.failed || facts.gl.samplers > 16) console.log(`WARNING ${facts.gl.failed} shader(s) failed to link; the most textures one reads is ${facts.gl.samplers} (16 is all an Apple or phone GPU gives)`);
  for (const p of problems) console.log(`PROBLEM ${p}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(problems.length ? 1 : 0);
