// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Shared by the fov-maker scripts: where the repository is, a headless
// Chromium drawing WebGL on the CPU the way the release tools do, and the
// calls every script makes on a scene's page.
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, symlinkSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = path.resolve(SKILL, "..", "..", "..");
// The host app: the folder whose public/demos/ the scenes live in, with the
// site's shared stage in public/demos/_shared/ and three.js in public/vendor/.
// FOV_APP names it; otherwise it is the repository itself or the first folder
// in it that looks like one.
export const APP = (() => {
  if (process.env.FOV_APP) return path.resolve(process.env.FOV_APP);
  const looks = (d) => existsSync(path.join(d, "public", "demos", "_shared")) && existsSync(path.join(d, "package.json"));
  if (looks(REPO)) return REPO;
  const found = readdirSync(REPO, { withFileTypes: true }).find((e) => e.isDirectory() && looks(path.join(REPO, e.name)));
  if (!found) throw new Error("no host app: set FOV_APP to the folder that holds public/demos/");
  return path.join(REPO, found.name);
})();
export const KIT = path.join(SKILL, "kit");

// the app's own dependencies, so the skill installs nothing
const require = createRequire(path.join(APP, "package.json"));
export const { chromium } = require("playwright");
export const sharp = require("sharp");
export const { startStaticServer } = await import(pathToFileURL(path.join(APP, "scripts/showcase/static-server.mjs")).href);

/** The installed browser. The app pins another Playwright build than the one
 *  the cloud image carries, so fall back to that one. */
export const BROWSER = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
export const SOFTWARE_GL = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--use-angle=swiftshader"];

/** Read `--name value` and `--name=value` flags; the rest are positionals. */
export function args(argv = process.argv.slice(2)) {
  const flags = {}, rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) rest.push(a);
    else if (a.includes("=")) flags[a.slice(2, a.indexOf("="))] = a.slice(a.indexOf("=") + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) flags[a.slice(2)] = argv[++i];
    else flags[a.slice(2)] = true;
  }
  return { flags, rest };
}

/**
 * Serve a scene. slug "kit" serves the starter kit itself from where it
 * lies, under a throwaway root that borrows the app's three.js, fonts and
 * stage; any other slug is served from `root` (default: the app's public
 * folder, or a hardened copy of it).
 */
export async function serve(slug, root) {
  if (slug !== "kit") {
    const server = await startStaticServer(path.resolve(root ?? path.join(APP, "public")));
    return { server, url: (q = "") => `${server.origin}/demos/${slug}/index.html${q}`, dir: path.join(path.resolve(root ?? path.join(APP, "public")), "demos", slug) };
  }
  const tmp = mkdtempSync(path.join(tmpdir(), "fov-kit-"));
  mkdirSync(path.join(tmp, "demos"));
  symlinkSync(path.join(APP, "public", "vendor"), path.join(tmp, "vendor"));
  symlinkSync(path.join(APP, "public", "demos", "_shared"), path.join(tmp, "demos", "_shared"));
  symlinkSync(KIT, path.join(tmp, "demos", "kit"));
  const server = await startStaticServer(tmp);
  return { server, url: (q = "") => `${server.origin}/demos/kit/index.html${q}`, dir: KIT };
}

/** What was asked at the brief (config.js ASKED): null when the scene has none, undefined when its config.js cannot be read here (a hardened copy). */
export async function askedOf(dir) {
  try {
    return (await import(`${pathToFileURL(path.join(dir, "config.js")).href}?t=${Date.now()}`)).ASKED ?? null;
  } catch {
    return undefined;
  }
}

export const launch = (extra = SOFTWARE_GL) => chromium.launch({ executablePath: BROWSER, args: extra });

/** Open a scene's page and wait until it has drawn its first frame. Throws
 *  with the page's own error when it fell back instead. */
export async function load(page, url, timeout = 180000) {
  await page.goto(url, { waitUntil: "load" });
  // `ready` is a promise; `study` appears once the place is built
  await page.waitForFunction(() => window.__SKILLBAY__?.study || document.getElementById("fallback")?.hidden === false, null, { timeout });
  if (await page.evaluate(() => document.getElementById("fallback")?.hidden === false)) throw new Error("the page showed its fallback: no WebGL here, or the build threw (see the console)");
  await page.evaluate(() => window.__SKILLBAY__.ready);
}
export const study = (page) =>
  page.evaluate(() => {
    const s = window.__SKILLBAY__.study();
    delete s.act;
    return s;
  });
export const act = (page, a) => page.evaluate((a) => window.__SKILLBAY__.study().act(a), a);
export const seek = (page, t) => page.evaluate((t) => window.__SKILLBAY__.seek(t), t);
