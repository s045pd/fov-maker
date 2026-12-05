// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Quality tiers. "high" is the full look; "low" keeps the look but trims the
// costs (fewer rain streaks, one shadow, no multisampling, a smaller mirror)
// for phones and for browsers that draw WebGL on the CPU.
import { captureMode } from "../_shared/stage.js";

const asked = () => {
  const q = new URLSearchParams(location.search).get("quality");
  return q === "low" || q === "high" ? q : null;
};

/** The graphics card as the browser names it ("" when it will not say). */
export function rendererName(gl) {
  try {
    let name = String(gl.getParameter(gl.RENDERER) ?? "");
    if (/^webkit webgl$/i.test(name)) {
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      if (debug) name = String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? "");
    }
    return name;
  } catch {
    return "";
  }
}

/** Whether the browser draws WebGL on the CPU (SwiftShader, llvmpipe and the like). */
export function drawsOnCpu(gl) {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(rendererName(gl));
}

/**
 * Whether to trim the page for a browser that draws on the CPU. Not in a
 * capture, nor when a tier was asked for: those are drawn in full wherever
 * they run.
 */
export function drawsInSoftware(gl) {
  if (captureMode || asked()) return false;
  return drawsOnCpu(gl);
}

/**
 * Whether this browser runs a shader faster the second time it is built.
 * Chromium on a Mac draws through ANGLE on Metal, and there a program linked
 * from source runs several times slower than the same program handed back
 * from the browser's program cache (measured on an Apple-silicon laptop: the fog pass
 * 5 ms against 1.2 ms, the whole frame 24 ms against 16). main.js builds
 * every program twice on such a browser, so a first visit is as fast as a
 * second. ?relink=0 or 1 overrides, for measuring.
 */
export function linksFasterTwice(gl) {
  const q = new URLSearchParams(location.search).get("relink");
  if (q !== null) return q !== "0";
  return /ANGLE.*Metal/i.test(rendererName(gl));
}

export function detectQuality(gl) {
  const a = asked();
  if (a) return a;
  if (captureMode) return "high";
  if (drawsInSoftware(gl)) return "low";
  const coarse = matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const cores = navigator.hardwareConcurrency || 4;
  return (coarse && small) || cores <= 2 ? "low" : "high";
}

/** Render scale per tier: the share of device pixels the scene is drawn at. */
export function renderScale(quality, software) {
  if (software) return 0.45;
  return quality === "low" ? 0.7 : 1;
}

/** The most pixels a frame is drawn at, whatever the window and screen. */
export function pixelBudget(quality) {
  return quality === "low" ? 1.1e6 : 2.1e6;
}
