#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// fov-maker: puts the fov-maker-v2 skill where a coding agent finds it, and
// sets up a project its scenes run in.
//
//   npx fov-maker init [folder]           a project that runs scenes: the host, the skill, package.json
//   npx fov-maker vendor [folder]         copy three.js and the fonts from node_modules into public/vendor/
//   npx fov-maker serve [folder]          walk the project's scenes in a browser (--port 5180)
//   npx fov-maker install                 only the skill, into ./.claude/skills/fov-maker-v2
//   npx fov-maker install --global        into ~/.claude/skills/fov-maker-v2
//   npx fov-maker install --for codex     into ./.agents/skills/fov-maker-v2 (Codex, Gemini CLI)
//   npx fov-maker install --dir <folder>  into <folder>/fov-maker-v2
//   npx fov-maker where                   the folder this package holds the skill in
//   npx fov-maker --version | --help
//
// --force replaces what is there already; --name <name> picks another
// folder name for the skill; --for claude|codex|gemini picks the agent whose
// folder init and install write to. Nothing runs at install time but `vendor`,
// which a project made by init runs after `npm install`.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PARTS = ["SKILL.md", "LICENSE", "package.json", "kit", "modules", "references", "scripts"];
const { version } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));

// What a project's own package.json needs: the skill's scripts run a
// browser (playwright) and make pictures (sharp); the scenes load three.js
// r186 and four fonts from public/vendor/, copied there from these.
// Run from a clone (before a release on npm, or to work on the skill), a new
// project depends on that folder itself; run from an installed package, on
// the release.
const FROM_PACKAGE = ROOT.split(path.sep).includes("node_modules");
const DEPS = {
  "fov-maker": FROM_PACKAGE ? `^${version}` : "file:", // the clone's path, relative to the project (init)
  three: "0.186.0",
  playwright: "1.58.2",
  sharp: "^0.35.5",
  "@fontsource-variable/inter": "^5.3.0",
  "@fontsource-variable/archivo": "^5.3.0",
  "@fontsource-variable/caveat": "^5.3.0",
  "@fontsource/instrument-serif": "^5.3.0",
};
// [package, file in it, where it goes under public/vendor/]
const VENDOR = [
  ["three", "build/three.module.js", "three/three.module.js"],
  ["three", "build/three.core.js", "three/three.core.js"],
  ["three", "LICENSE", "three/LICENSE.txt"],
  ["three", "examples/jsm/geometries/RoundedBoxGeometry.js", "three/addons/geometries/RoundedBoxGeometry.js"],
  ["three", "examples/jsm/utils/BufferGeometryUtils.js", "three/addons/utils/BufferGeometryUtils.js"],
  ["@fontsource-variable/inter", "files/inter-latin-wght-normal.woff2", "fonts/inter-latin-wght-normal.woff2"],
  ["@fontsource-variable/inter", "files/inter-latin-wght-italic.woff2", "fonts/inter-latin-wght-italic.woff2"],
  ["@fontsource-variable/inter", "LICENSE", "fonts/inter.LICENSE.txt"],
  ["@fontsource-variable/archivo", "files/archivo-latin-wdth-normal.woff2", "fonts/archivo-latin-wdth-normal.woff2"],
  ["@fontsource-variable/archivo", "files/archivo-latin-wdth-italic.woff2", "fonts/archivo-latin-wdth-italic.woff2"],
  ["@fontsource-variable/archivo", "LICENSE", "fonts/archivo.LICENSE.txt"],
  ["@fontsource-variable/caveat", "files/caveat-latin-wght-normal.woff2", "fonts/caveat-latin-wght-normal.woff2"],
  ["@fontsource-variable/caveat", "LICENSE", "fonts/caveat.LICENSE.txt"],
  ["@fontsource/instrument-serif", "files/instrument-serif-latin-400-normal.woff2", "fonts/instrument-serif-latin-400-normal.woff2"],
  ["@fontsource/instrument-serif", "files/instrument-serif-latin-400-italic.woff2", "fonts/instrument-serif-latin-400-italic.woff2"],
  ["@fontsource/instrument-serif", "LICENSE", "fonts/instrument-serif.LICENSE.txt"],
];
const face = (family, style, file, weight, extra = "") =>
  `@font-face{font-family:"${family}";font-style:${style};font-display:swap;font-weight:${weight};${extra}src:url("./${file}") format("woff2-variations"),url("./${file}") format("woff2");}`;
const FONTS_CSS = [
  "/* Powered by https://skillbay.dev: the fonts a scene's page and its line sketch use (written by `fov-maker vendor`) */",
  face("Inter Variable", "normal", "inter-latin-wght-normal.woff2", "100 900"),
  face("Inter Variable", "italic", "inter-latin-wght-italic.woff2", "100 900"),
  face("Archivo Variable", "normal", "archivo-latin-wdth-normal.woff2", "100 900", "font-stretch:62% 125%;"),
  face("Archivo Variable", "italic", "archivo-latin-wdth-italic.woff2", "100 900", "font-stretch:62% 125%;"),
  face("Caveat Variable", "normal", "caveat-latin-wght-normal.woff2", "400 700"),
  face("Instrument Serif", "normal", "instrument-serif-latin-400-normal.woff2", "400"),
  face("Instrument Serif", "italic", "instrument-serif-latin-400-italic.woff2", "400"),
].join("\n");

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const given = new Set([value("dir"), value("name"), value("port"), value("for")].filter(Boolean));

// Where each agent looks for a skill, in a project and in the home folder (their
// own pages, read 2026-12-08): Claude Code in .claude/skills/; Codex and Gemini
// CLI both in .agents/skills/, so one copy serves the two.
const AGENTS = {
  claude: { folder: ".claude", name: "Claude Code", check: "it shows in /skills (run /reload-skills if it does not)" },
  codex: { folder: ".agents", name: "Codex", check: "it shows in /skills, or type $ to mention it (restart Codex if it does not)" },
  gemini: { folder: ".agents", name: "Gemini CLI", check: "it shows in /skills list (run /skills reload in a session that was already open)" },
};
/** The agent --for names (Claude Code when none is named). */
function agent() {
  const name = (value("for") ?? "claude").toLowerCase();
  if (AGENTS[name]) return AGENTS[name];
  console.error(`--for ${name}: not one of ${Object.keys(AGENTS).join(", ")} (--dir <folder> installs anywhere else)`);
  process.exit(1);
}
const [command, target] = argv.filter((a) => !a.startsWith("-") && !given.has(a));

const HELP = `fov-maker ${version}: walkable first-person scenes that look filmed

  npx fov-maker init [folder]           a project its scenes run in: the host files,
                                        the skill in .claude/skills/, package.json
  npx fov-maker vendor [folder]         three.js and the fonts into public/vendor/
                                        (a project made by init runs it after npm install)
  npx fov-maker serve [folder]          walk the scenes in a browser (--port 5180)
  npx fov-maker install                 only the skill, into ./.claude/skills/fov-maker-v2
  npx fov-maker install --global        into ~/.claude/skills/fov-maker-v2
  npx fov-maker install --dir <folder>  into <folder>/fov-maker-v2
  npx fov-maker where                   where this package keeps the skill

  --for <agent>    claude (the default): .claude/skills/; codex or gemini:
                   .agents/skills/, which Codex and Gemini CLI both read
  --force          replace what is there already
  --name <name>    another folder name for the skill (it calls itself fov-maker-v2)

Then ask your agent for a first-person scene: "a chest-cam walk through a
harbour at 3 a.m. in the rain". Powered by https://skillbay.dev`;

/** Copy the skill into `into`. */
function installSkill(into, force) {
  if (existsSync(into)) {
    if (!force) return false;
    rmSync(into, { recursive: true, force: true });
  }
  for (const part of PARTS) cpSync(path.join(ROOT, part), path.join(into, part), { recursive: true });
  return true;
}

/** Every file under dir, as paths relative to it. */
const walk = (dir, base = dir) => readdirSync(dir).flatMap((n) => {
  const f = path.join(dir, n);
  return statSync(f).isDirectory() ? walk(f, base) : [path.relative(base, f)];
});

function init(dir) {
  mkdirSync(dir, { recursive: true });
  const made = [], kept = [];
  // the host: the demo stage and VR runtime every scene loads, the page
  // icon, the static server and page policy the scripts read
  for (const rel of walk(path.join(ROOT, "host"))) {
    const to = path.join(dir, rel);
    if (existsSync(to) && !flag("force")) {
      kept.push(rel);
      continue;
    }
    mkdirSync(path.dirname(to), { recursive: true });
    cpSync(path.join(ROOT, "host", rel), to);
    made.push(rel);
  }
  mkdirSync(path.join(dir, "public", "vendor"), { recursive: true });
  // package.json: a new one, or what is missing added to the one there
  const pj = path.join(dir, "package.json");
  const pkg = existsSync(pj) ? JSON.parse(readFileSync(pj, "utf8")) : { name: path.basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "fov-scenes", private: true, type: "module" };
  const added = [];
  pkg.devDependencies ??= {};
  for (const [name, range] of Object.entries(DEPS)) {
    if (pkg.dependencies?.[name] || pkg.devDependencies[name]) continue;
    // a clone is named relative to the project, so the two can move together
    pkg.devDependencies[name] = range === "file:" ? `file:${path.relative(dir, ROOT).split(path.sep).join("/") || "."}` : range;
    added.push(name);
  }
  pkg.scripts ??= {};
  for (const [name, cmd] of Object.entries({ postinstall: "fov-maker vendor", serve: "fov-maker serve" })) {
    if (pkg.scripts[name]) continue;
    pkg.scripts[name] = cmd;
    added.push(`scripts.${name}`);
  }
  writeFileSync(pj, `${JSON.stringify(pkg, null, 2)}\n`);
  // the skill, where a coding agent finds it
  const skill = path.join(dir, agent().folder, "skills", value("name") || "fov-maker-v2");
  const fresh = installSkill(skill, flag("force"));
  const rel = (p) => path.relative(process.cwd(), p) || ".";
  console.log(`A project for fov-maker-v2 ${version} in ${rel(dir)}

  ${made.length} host files written${kept.length ? `, ${kept.length} already there kept (--force replaces them)` : ""}
  package.json: ${added.length ? `added ${added.join(", ")}` : "had everything"}
  the skill: ${fresh ? "installed in" : "already in"} ${rel(skill)}

Next:
  cd ${rel(dir)}
  npm install                        three.js, the fonts, playwright and sharp (then vendor copies them into public/vendor/)
  npx playwright install chromium    the browser the scripts draw and check with
  node ${path.relative(dir, skill)}/scripts/new-scene.mjs my-scene
  npx fov-maker serve                and open the address it prints

ffmpeg on the PATH makes the walk's line animatic and the sound checks.
Start with ${path.relative(dir, path.join(skill, "SKILL.md"))}. Powered by https://skillbay.dev`);
}

// Where a package was installed, found the way node finds it: up the folders
// from the project, in each node_modules. (require.resolve of a package's
// package.json fails for three, whose exports map does not list it.)
function packageDir(dir, pkg) {
  for (let at = dir; ; at = path.dirname(at)) {
    const here = path.join(at, "node_modules", pkg);
    if (existsSync(path.join(here, "package.json"))) return here;
    if (path.dirname(at) === at) return null;
  }
}

function vendor(dir) {
  const missing = [];
  let copied = 0;
  for (const [pkg, file, to] of VENDOR) {
    const home = packageDir(dir, pkg);
    const from = home && path.join(home, file);
    if (!from || !existsSync(from)) {
      missing.push(pkg);
      continue;
    }
    const dest = path.join(dir, "public", "vendor", to);
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(from, dest);
    copied++;
  }
  writeFileSync(path.join(dir, "public", "vendor", "fonts", "fonts.css"), `${FONTS_CSS}\n`);
  const gone = [...new Set(missing)];
  if (gone.length) {
    console.error(`fov-maker vendor: not installed: ${gone.join(", ")} (npm install them, then run this again)`);
    process.exit(1);
  }
  console.log(`fov-maker vendor: ${copied} files into ${path.relative(process.cwd(), path.join(dir, "public", "vendor")) || "public/vendor"}`);
}

async function serve(dir) {
  const server = path.join(dir, "scripts", "showcase", "static-server.mjs");
  if (!existsSync(server)) {
    console.error(`${server} is not there: run npx fov-maker init first`);
    process.exit(1);
  }
  const { startStaticServer } = await import(pathToFileURL(server).href);
  const s = await startStaticServer(path.join(dir, "public"), Number(value("port")) || 5180);
  const demos = path.join(dir, "public", "demos");
  const scenes = existsSync(demos) ? readdirSync(demos).filter((n) => !n.startsWith("_") && existsSync(path.join(demos, n, "index.html"))) : [];
  console.log(`Serving ${path.relative(process.cwd(), path.join(dir, "public")) || "public"} at ${s.origin} (Ctrl-C stops it)`);
  for (const n of scenes) console.log(`  ${s.origin}/demos/${n}/`);
  const skill = [".claude", ".agents", ".gemini"].map((f) => `${f}/skills/fov-maker-v2`).find((f) => existsSync(path.join(dir, f))) ?? "<skill>";
  if (!scenes.length) console.log(`  no scenes yet: node ${skill}/scripts/new-scene.mjs my-scene`);
}

if (flag("version") || flag("v")) {
  console.log(version);
} else if (!command || flag("help") || flag("h") || command === "help") {
  console.log(HELP);
} else if (command === "where") {
  console.log(ROOT);
} else if (command === "init") {
  init(path.resolve(target ?? "."));
} else if (command === "vendor") {
  vendor(path.resolve(target ?? "."));
} else if (command === "serve") {
  await serve(path.resolve(target ?? "."));
} else if (command === "install") {
  const who = agent();
  const base = value("dir") ? path.resolve(value("dir")) : path.join(flag("global") ? os.homedir() : process.cwd(), who.folder, "skills");
  const into = path.join(base, value("name") || "fov-maker-v2");
  if (!installSkill(into, flag("force"))) {
    console.error(`${into} is there already: run again with --force to replace it`);
    process.exit(1);
  }
  console.log(`fov-maker-v2 ${version} installed in ${into}
${value("dir") && !value("for") ? "" : `\nIn ${who.name}, ${who.check}.\n`}
Its scripts run inside a project that serves its scenes: the folder whose
public/demos/ they live in, with three.js in public/vendor/ and the demo
stage and headset runtime in public/demos/_shared/. npx fov-maker init makes
one. Run the scripts from that folder, or name it with FOV_APP=<folder>.
Start with ${path.join(into, "SKILL.md")}.`);
} else {
  console.error(`unknown command: ${command}\n\n${HELP}`);
  process.exit(1);
}
