// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The start of a walkable line sketch, as `sketch.mjs <slug> --live <dir>`
// exports it: lines.html, a copy of the scene's own page, loads this beside
// the scene's main.js. It puts the page in its build-only mode (?lines=1),
// waits for the place, adds the drawing (draw.js) and starts it live, with
// the labels, the round and what changed since the yes from words.json.
const here = new URL(location.href);
if (here.searchParams.get("lines") !== "1") {
  here.searchParams.set("lines", "1");
  here.searchParams.set("quality", "high");
  location.replace(here);
} else {
  const words = await fetch(new URL("words.json", import.meta.url)).then((r) => r.json());
  while (!window.__SKILLBAY__?.lines) {
    if (document.getElementById("fallback")?.hidden === false) throw new Error("the scene could not be built here (no WebGL)");
    await new Promise((r) => setTimeout(r, 100));
  }
  await import("./draw.js");
  window.__SKETCH__.setup({ labels: words.labels, sees: words.sees, known: words.known, detailOk: !!words.detailOk });
  window.__SKETCH__.live({ round: words.round, status: words.status });
}
