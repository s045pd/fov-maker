// Powered by https://skillbay.dev
// The VR entry from skillbay.dev, version 1. MIT License.
//
// The small part of the VR support every demo loads. It asks the browser
// whether it can show an immersive VR session and, only when it can (a
// headset browser such as Safari on Apple Vision Pro or the Meta Quest
// browser, or a desktop browser with a PC headset), puts a VR button in the
// scene's own toolbar and fetches the runtime (xr-runtime.js). Everywhere
// else nothing is added and nothing more is downloaded.
//
// The runtime draws the demo's own desktop frame once per eye: the same
// renderer, scene, lights, materials and post effects, so the headset shows
// exactly the look the page shows. See xr-runtime.js for the adapter a demo
// hands it.

import { captureMode } from "./stage.js";

const ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-1.6-.8l-1.6-2.13a1 1 0 0 0-1.6 0L9.6 17.2A2 2 0 0 1 8 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></svg>';
export const XR_PURPLE = "#6a4cff";

let runtime = null;
const loadRuntime = () => (runtime ??= import("./xr-runtime.js"));

const UA = navigator.userAgent;
/** A headset's own browser: Quest, Pico, Wolvic, or Safari on Apple Vision Pro (Mac Safari has no WebXR). */
export const headsetBrowser = () => /OculusBrowser|Quest|Pico|Wolvic/.test(UA) || (/Macintosh/.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA) && "xr" in navigator);
// a phone that would show VR as a split screen for a cardboard viewer: no button there
/** Safari's engine (Vision Pro), not a Chromium headset browser. */
const webkit = () => /AppleWebKit/.test(UA) && !/Chrome|Chromium|Edg|OculusBrowser|Quest|Pico|Wolvic/.test(UA);

const phone = () => /Mobile|iPhone|iPad/.test(UA) && !headsetBrowser() && !/\bVR\b/.test(UA);

/** True when this browser can show an immersive VR session. */
export async function vrSupported() {
  if (captureMode || !("xr" in navigator) || !window.isSecureContext || phone()) return false;
  // a frame without xr-spatial-tracking: asking anyway logs a policy violation in Chrome
  const policy = document.permissionsPolicy ?? document.featurePolicy;
  if (policy && !policy.allowsFeature("xr-spatial-tracking")) return false;
  try {
    return await navigator.xr.isSessionSupported("immersive-vr");
  } catch {
    return false; // a frame without xr-spatial-tracking permission throws
  }
}

/**
 * Add the VR entry to a scene.
 *
 * options:
 *   mount     element the button goes into (the scene's main toolbar)
 *   before    child of `mount` to insert before (default: its first child)
 *   className classes copied from the toolbar's own buttons
 *   sep       class of the toolbar's separator, to put one after the button
 *   adapter   () => the runtime adapter (see xr-runtime.js); called on each entry
 *   card      { title, text } for the one-time card shown on a headset, or null
 *   onError   (message) => void, when the session could not start
 *
 * Returns { ready: Promise<boolean>, button: HTMLButtonElement | null }.
 */
export function addVrEntry(options) {
  const entry = { button: null, ready: null, active: false };
  entry.ready = vrSupported().then((ok) => {
    if (!ok) return false;
    loadRuntime()
      .then((mod) => (entry.runtime ??= mod))
      .catch(() => {});
    const button = document.createElement("button");
    button.type = "button";
    button.className = `${options.className ?? ""} sb-vr`.trim();
    button.setAttribute("aria-label", "Enter VR");
    button.title = "Enter VR";
    button.innerHTML = `${ICON}<span>VR</span>`;
    const before = options.before ?? options.mount.firstChild;
    options.mount.insertBefore(button, before);
    if (options.sep) {
      const sep = document.createElement("span");
      sep.className = options.sep;
      sep.setAttribute("aria-hidden", "true");
      button.after(sep);
    }
    addStyle();
    button.addEventListener("click", () => start(entry, options));
    entry.button = button;
    const asked = new URLSearchParams(location.search).get("vr") === "enter";
    if (options.card && (asked || headsetBrowser())) showCard(entry, options, asked);
    // on a skill page that frames the demo: tell the page this frame starts VR itself, so it
    // drops its "Open in VR" link (left out of a skill's download package, like the hooks below)
    if (globalThis.SKILLBAY_XR_HOOKS !== false && window.parent !== window)
      try {
        window.parent.postMessage({ source: "fov-xr", type: "entry" }, "*");
      } catch {
        /* no parent to tell */
      }
    return true;
  });
  // test hooks, left out of a skill's download package (see xr-runtime.js)
  if (globalThis.SKILLBAY_XR_HOOKS !== false)
    window.__SKILLBAY_XR__ = {
      entry,
      /** Test hook: start a session as the button would. */
      enter: () => start(entry, options),
      state: () => (entry.runtime?.state?.() ?? { active: false }),
      control: () => entry.runtime?.control?.() ?? null,
    };
  return entry;
}

function start(entry, options) {
  if (entry.active) return Promise.resolve(false);
  // framed on a skill page, in a sandbox of its own origin ("null"), Safari refuses an immersive
  // session and a refused start can make the next one fail too: ask the page for the demo's own page first
  if (globalThis.SKILLBAY_XR_HOOKS !== false && window.parent !== window && window.origin === "null" && webkit()) {
    try {
      window.parent.postMessage({ source: "fov-xr", type: "open" }, "*");
      return Promise.resolve(false);
    } catch {
      /* no page to ask: try here */
    }
  }
  const begin = (mod) => {
    entry.active = true;
    entry.runtime = mod;
    document.getElementById("sb-vr-card")?.remove();
    // requestSession runs inside the click: the module is already loaded, so nothing awaits first
    return mod
      .enter(options.adapter(), (summary) => {
        entry.active = false;
        const said = [];
        if (summary?.reason) said.push(`VR closed: ${summary.reason}`);
        if (globalThis.SKILLBAY_XR_HOOKS !== false && summary?.bench) said.push(`Bench: ${summary.bench.join(" · ")}`);
        if (globalThis.SKILLBAY_XR_HOOKS !== false && summary?.log) said.push(`Log of this visit sent (${summary.log} part${summary.log > 1 ? "s" : ""})`);
        if (globalThis.SKILLBAY_XR_HOOKS !== false && summary?.stats) said.push(`Left VR · ${summary.fps} fps over ${Math.round(summary.seconds)} s · scenery ${Math.round(summary.detail * 100)} % · ${summary.eye.join("×")} per eye${summary.fovea < 1 ? ` ×2, middle ${Math.round(summary.fovea * 100)} %` : ""} · layer ${summary.framebuffer.join("×")} · native ${Math.round(summary.native * 100) / 100}`);
        if (said.length) toast(said.join(" · "), 15000);
      })
      .then(() => true)
      .catch((error) => {
        entry.active = false;
        const message = error?.message || String(error);
        console.warn("VR could not start:", message);
        // framed on a skill page, where Safari on Vision Pro refuses an immersive session
        // ("The operation is not supported"): the page opens the demo on its own, ready to enter
        if (globalThis.SKILLBAY_XR_HOOKS !== false && window.parent !== window) {
          try {
            window.parent.postMessage({ source: "fov-xr", type: "open" }, "*");
            return false;
          } catch {
            /* no page to ask: say why below */
          }
        }
        options.onError?.(message);
        toast(`VR could not start: ${message}`);
        return false;
      });
  };
  if (entry.runtime) return begin(entry.runtime);
  return loadRuntime().then(begin);
}

// The VR purple on whatever button style the toolbar has, and the card and notice
function addStyle() {
  if (document.getElementById("sb-vr-style")) return;
  const style = document.createElement("style");
  style.id = "sb-vr-style";
  const box = "position:fixed;left:50%;z-index:2147483000;box-sizing:border-box;max-width:calc(100vw - 32px);color:#fff;font:15px/1.5 system-ui,-apple-system,sans-serif";
  style.textContent = `.sb-vr{display:inline-flex!important;align-items:center;gap:6px;background:${XR_PURPLE}!important;color:#fff!important;border-color:${XR_PURPLE}!important;font-weight:560}.sb-vr:hover{background:#7b61ff!important}.sb-vr svg{flex:none}
#sb-vr-card{${box};top:50%;transform:translate(-50%,-50%);width:440px;padding:26px 28px;border-radius:22px;background:rgb(16 18 30/80%);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);text-align:center;box-shadow:0 18px 60px rgb(0 0 0/45%)}
#sb-vr-card small{display:block;font-weight:600;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#c9bfff;margin-bottom:10px}
#sb-vr-card h2{font-weight:600;font-size:24px;line-height:1.25;margin:0 0 8px}#sb-vr-card p{color:#d9dcef;margin:0 0 18px}
#sb-vr-card button{font:600 16px system-ui,-apple-system,sans-serif;padding:12px 22px;margin:0 5px;border-radius:999px;border:0;background:${XR_PURPLE};color:#fff;display:inline-flex;align-items:center;gap:8px;cursor:pointer}
#sb-vr-card [data-stay]{font-weight:500;border:1px solid rgb(255 255 255/35%);background:none}
.sb-vr-note{${box};bottom:24px;transform:translateX(-50%);padding:10px 16px;border-radius:12px;background:rgb(16 18 30/88%);font-size:14px;line-height:1.4}`;
  document.head.append(style);
}

function showCard(entry, options, asked = false) {
  try {
    if (sessionStorage.getItem("sb-vr-card") === "1" && !asked) return;
    sessionStorage.setItem("sb-vr-card", "1");
  } catch {
    /* storage off: the card shows on every visit */
  }
  const { title, text } = options.card;
  const card = document.createElement("div");
  card.id = "sb-vr-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", title);
  card.innerHTML = `<small>Headset detected</small><h2></h2><p></p><button type="button" data-go>${ICON}Enter VR</button><button type="button" data-stay>Stay in the window</button>`;
  card.querySelector("h2").textContent = title;
  // a tap must reach requestSession inside the click: until the runtime has loaded, the button waits
  const go = card.querySelector("[data-go]");
  if (!entry.runtime) {
    go.disabled = true;
    go.style.opacity = "0.55";
    loadRuntime().then(
      () => {
        go.disabled = false;
        go.style.opacity = "";
      },
      () => {},
    );
  }
  card.querySelector("p").textContent = text;
  card.querySelector("[data-go]").addEventListener("click", () => start(entry, options));
  card.querySelector("[data-stay]").addEventListener("click", () => card.remove());
  document.body.append(card);
}

function toast(message, ms = 6000) {
  addStyle();
  const t = document.createElement("div");
  t.className = "sb-vr-note";
  t.setAttribute("role", "status");
  t.textContent = message;
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
