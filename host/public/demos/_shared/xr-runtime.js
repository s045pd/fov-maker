// Powered by https://skillbay.dev
// The VR runtime from skillbay.dev, version 1. MIT License.
//
// Loaded by xr.js only on browsers that can show immersive VR. One rule:
// the headset shows the page's own scene. Each eye draws the demo's own
// scene (same renderer, scene, lights, materials, shadows, reflections and
// tone mapping) with that eye's camera straight into the headset's layer,
// at the layer's own resolution (multisampled by the layer above the
// lightest quality level). Nothing is drawn into a picture first and
// copied: a browser that foveates (Safari on Apple Vision Pro) then keeps
// the middle of each view at full density and draws the edges coarser by
// itself, as it does for every native app, and the cost of a frame is the
// panel's pixels, not a desktop-sized picture twice. Screen-space post
// effects of the page (bloom, FXAA, depth of field) are not drawn in the
// headset. When frames run late (a headset's GPU draws
// two views at 90 Hz) the demo's scenery detail steps down instead
// (detail(), below), at once, and climbs back while frames keep time. The
// first moment is a plain frame with the scene's name, so the headset shows
// something while the scene's programs compile.
//
// Moving: a gamepad (Xbox or any standard pad paired with the headset, or
// the headset's own controllers) walks with the left stick, either where the
// head looks or straight ahead of the body whatever the head does (the menu,
// or the D-pad's down), and snap-turns 30 degrees with the right. An Xbox
// pad brings up a guide low ahead (D-pad up hides it): what each stick and
// button does, with the sticks' tilt and the buttons pressed as they happen.
// The eyes stay at the visitor's own height, seated or standing. Without a
// gamepad, pinch (or pull a trigger), hold and point: you walk slowly the
// way it points, easing in, and stop when you let go (no jumping by
// default; the menu can switch to the old pinch-the-floor jump). No rings
// on the floor to jump to: walking is wanted;
// the menu's rooms and the pad's X still go to a room when asked. The waist
// menu (turn left or right, seated height, exit) works with a pinch too.
//
// The adapter a demo hands enter():
//   renderer        the page's THREE.WebGLRenderer
//   gl              instead of renderer, for a page that draws with WebGL2 of its
//                   own: an XR-compatible WebGL2 context. The runtime wraps it
//                   (its menu and pointer are three.js); update() and drawEye()
//                   then draw with raw GL, drawEye into the bound layer with
//                   the eye's viewport and scissor set, and three's state is
//                   reset after each
//   near, far       the main camera's clip planes
//   detail(k)       optional: the scene at level k (1 = as on the page; late
//                   frames lower it to minDetail, default 0.35; the menu's
//                   lightest level is 0); `detail0` is the level to start at
//                   (default 1). The one place a level is applied: called at
//                   the start, on every change, and with 1 when the session
//                   ends, so the page has its own look back. At the lightest
//                   level the layer is a plain one (no multisampling). Give
//                   every level below 1 the scene's cheapest shading too: two
//                   eyes are several million pixels each, and a soft shadow's
//                   taps (16 on a page) are most of what a pixel costs
//   title           the scene's name for the menu
//   scene, camera   optional: a scene the page draws in one render call with
//                   that camera. Without drawEye and warm, each eye renders
//                   `scene` and its programs compile behind the first frame
//   scale           optional: the visitor's size (default 1, a person; 20
//                   stands over a world as over a model on a table)
//   body()          { x, z, yaw, floor }: where the visitor stands at entry
//   table           optional, { center: [x, y, z], size, yaw, back }: a world
//                   seen as a model on a table. The visitor is grown so `size`
//                   units span 0.9 m (scale), and stands `back` m (default
//                   0.8) from `center` (facing it along yaw, default 0: looking down
//                   -z), its middle at table height (0.85 m): body() and
//                   scale need not be given, and near defaults to 2 cm
//   stand           optional, { x, z, yaw, floor }: body() for a visitor who
//                   starts at one spot
//   loop            optional, "page": the page's own frame loop runs in the
//                   headset's frames (a simple scene with no update or
//                   drawEye of its own; see pageFrames)
//   floorAt(x, z)   optional: the ground's height there (stairs, banks, a
//                   rampart): the eyes follow it, easing over a step, and a
//                   jump lands on it. Without it the floor stays body()'s
//   ride()          optional: { x, y, z, yaw } where the page's eye is this
//                   frame (a boat, skis, a glider): the visitor rides along,
//                   seated where the eye is, facing yaw at entry, the horizon
//                   kept level (the vehicle's pitch and roll are left out).
//                   The page's frame runs before the eyes are placed, so a
//                   cockpit or the hands keep still in front of the eyes.
//                   The sticks do not walk; the right one still snap-turns
//   pad             optional, a game that plays with the gamepad: the runtime
//                   does not walk with it (the right stick, unless `rstick`
//                   takes it, still snap-turns), its View button opens the
//                   menu (held, leaves VR), and the sticks and buttons of the
//                   headset's controllers and of a standard pad become the
//                   page's own keys: { stick: "wasd" | "arrows" | [up, down,
//                   left, right], rstick, a, b, x, y, lb, rb, lt, rt, menu,
//                   up, down, left, right: KeyboardEvent codes, target: the
//                   element whose key listeners hear them (default the
//                   focused element, bubbling to document and window),
//                   direct: true when the page reads a standard pad itself
//                   (its keys then come from the headset's controllers only) }
//   pick(x, z)      optional: a short pinch (or trigger pull) pointed at the
//                   ground there, where a held one walks (feed the fish there)
//   hint            optional: the line shown a moment after entry in place of
//                   how to walk (a seat that does not move, say)
//   note            optional: a line shown first after entry (a content note)
//   move(x0, z0, x1, z1) -> [x, z]: how far a step from (x0, z0) gets
//   canStand(x, z)  a teleport may land here
//   inWall(x, z)    the head is inside something solid (the view dims)
//   places          [{ label, x, z, yaw }] the menu's rooms (and the pad's X)
//   menu            [{ label, options: [{ id, label }], value(), set(id) }]
//   start(kit)      leave the desktop camera modes (tour, photo, orbit)
//   warm(target)    optional: compile the scene's programs for `target` (a
//                   promise); the plain first frame stays up until it settles
//   prime(i, target, kit, view) optional, after warm: step i of drawing
//                   everything the scene has once into `target` (set, one
//                   pixel of the layer), every room and level, whatever the
//                   visitor can see: a program's first draw, a buffer's and
//                   a texture's first use each stall a frame, and here they
//                   are behind the plain first frame. Return true while
//                   steps remain. The steps run again the first time
//                   the other kind of layer is drawn into (where a
//                   session can change its layer, a level may swap a
//                   plain one for a multisampled one): a GPU's pipelines
//                   are made for a target's formats and sample count.
//   update(dt, view) once a frame before the eyes:
//                   view = { head, quaternion, yaw, camera, both, eyes, size,
//                   focal } in world space; `both` sees what either eye sees
//                   (for work done once for both, such as reflections),
//                   `eyes` are the cameras drawEye will get, `size` is an
//                   eye's [width, height] in the layer's pixels and `focal`
//                   the pixels a metre spans one metre away in the middle of
//                   the view (a thing h tall at d metres covers h / d * focal:
//                   what to size a texture or pick a level of detail by).
//                   Everything that is not the layer is drawn here (far
//                   scenery, reflections, shadow maps, textures that change):
//                   see drawEye
//   drawEye(camera, target, index, kit, size) one eye: render the scene into
//                   `target` (set, its viewport the eye's). Draws and
//                   nothing else: do not clear it, set no other target and
//                   upload nothing. A headset's GPU draws in tiles, and
//                   leaving the layer half drawn for another target, a
//                   texture upload or a readback ends the layer's pass:
//                   every sample of the layer is stored, then loaded again.
//                   A texture that changed goes up in update()
//                   (renderer.initTexture), and as a new texture
//                   (texture.dispose() first): one that a frame in flight
//                   still reads cannot be written without waiting for it
//   levers          optional, { name: (on) => {} }: switches the bench
//                   (?vr-bench) times one at a time (the page's shadow
//                   filter, screens that play), to tell what a frame's time
//                   goes on. Each is set after the step's level, so one may
//                   undo a part of what the level does; all are switched off
//                   again when the session ends
//   end(view)       back on the page, from where the head was
// view.jump(x, z, yaw) moves the visitor as a place in the menu does (the view
// dims): through a door into another room, say.
//
// What keeps a frame short, here and in an adapter: nothing is made in a
// frame's own path (vectors, arrays and closures are reused), no canvas is
// drawn or uploaded unless what it shows changed, never more than one a
// frame, and never while the layer is being drawn into. ?vr-stats counts
// what a frame asks of the GPU in that time besides drawing (state().strays,
// and each step of ?vr-bench): a steady frame has none. The one exception:
// what an eye itself draws first (far scenery at level 1) sends its moved
// instance buffers as that eye begins, before anything is drawn.

import {
  Box3,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CubeCamera,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  Line,
  LineBasicMaterial,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Quaternion,
  Ray,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";

// A surface turned away from a light takes nothing from it, and nothing takes anything from a light that is
// switched to black: such a light is passed over, its shadow lookups with it. The picture is the same, and
// about half of what a room shows (all of it at night) skips the sun's shadow taps. Only in the programs
// three.js compiles with TONE_MAPPING (for a headset's layer, or straight to a canvas): a page that draws
// into a target of its own compiles what it always did. And only where every part of a material's share of a
// light is weighed by the angle to it (Lambert, Phong, standard without a clear coat: toon lights by its
// gradient, a clear coat by a normal of its own). A spot light is left as it is: it may shine through a
// picture, which is read by the slope from pixel to pixel and so not inside a condition. This file is loaded
// as VR starts, before the layer's programs are made.
const LIT = "defined( TONE_MAPPING ) && ( defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD ) ) && ! defined( USE_CLEARCOAT )";
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(/(get(?:Point|Sun|Directional)LightInfo\( [^;\n]*directLight \);\n)([^}]*?RE_Direct\( directLight,[^;\n]*\);\n)/g, `$1#if ${LIT}\nif ( dot( geometryNormal, directLight.direction ) > 0.0 && directLight.color != vec3( 0.0 ) ) {\n#endif\n$2#if ${LIT}\n}\n#endif\n`);

const WALK = 1.4; // m/s, a steady walking pace, no acceleration
const RUN = 2.5;
const GLIDE = 1.0; // m/s, a pinch held and pointed: an unhurried walk
const HOLD = 0.2; // s a pinch is held before it walks (a quick pinch picks)
const TURN = Math.PI / 6;
const DEAD = 0.2;
const MIN_DETAIL = 0.35;
// the menu's quality levels (a demo's detail(k)): 1 as on the page, 2 lighter, 3 lightest (k = 0)
const LEVELS = [
  ["1 · Full", 1],
  ["2 · Medium", 0.75],
  ["3 · Light", 0],
];
const LOADING = 1; // s of the plain first frame
const font = (weight, size) => `${weight} ${size}px system-ui, -apple-system, sans-serif`;
// The runtime's canvases (menu, labels, guide, strip) that were redrawn since the last frame. Each goes
// up as a new texture before the layer is drawn into (draw(), below): writing a texture that a frame
// still in flight reads makes the browser wait for that frame, and an upload while the layer is half
// drawn ends its pass (see drawEye, above).
const redrawn = new Set();
const renew = (texture) => {
  texture.dispose();
  texture.needsUpdate = true;
  redrawn.add(texture);
};
const PURPLE = "#6a4cff";
// A flat thing of the overlay (a panel, a disc, a ring), over everything and seen from both sides, in one
// pass: three.js draws a see-through two-sided material twice, and asks for its program again each time.
const FLAT = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide, forceSinglePass: true };
// ?vr-stats: frame rate, the script's milliseconds a frame and the scenery level on the menu and the hip
// strip, and a summary on the page after leaving VR.
// ?vr-bench: under three minutes on the headset itself that time the scene one change at a time
// (an empty frame, the demo's own levers, nothing updated, the far scenery held, drawn faster or by each
// eye, each quality level and what lightens it, each place seen four ways round, the three views that ran
// latest again with one thing taken away at a time, a turn and a walk), so the numbers say what a frame's
// time goes on and what would bring a late view back in time. A frame that misses the display's refresh
// is shown a refresh late: `late` is the share of frames that did. The results show in the headset, on
// the page after leaving, and on a preview deployment are posted to it (/__vr-bench), with each step's tape.
// ?vr-log: no steps: the tape of a visit as the visitor walks it, posted every 30 seconds and on leaving.
// The tape is a character a frame in each of four rows: the gap to the frame before and the script's time
// (ms: 0-9, then a for 10 to z for 35 or more), what the far scenery did (- nothing, . out of sight, 0-5
// the face drawn, + more than one) and how many uploads, compiles and readbacks the frame asked for.
// They and the test hooks are left out of a skill's download package, to fit the package limit
// (scripts/showcase/lib.mjs defines globalThis.SKILLBAY_XR_HOOKS as false there).
// A headset's lens for one eye, as its view gives it (the bench's and the log's reports carry it): how far it
// reaches left, right, up and down of its own axis, how far that axis is turned to the right of and above the
// head's (degrees: eyes that do not look parallel are turned, and a lens made for both eyes has to allow for
// it), and where the eye sits from the head's middle in the head's own frame (mm: right, up, back).
const lensOf = (view, head) => {
  const m = view.projectionMatrix;
  const back = new Quaternion().copy(head.orientation).invert();
  const axis = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().copy(view.transform.orientation)).applyQuaternion(back);
  const at = new Vector3().copy(view.transform.position).sub(head.position).applyQuaternion(back);
  const deg = (rad) => Math.round((rad * 1800) / Math.PI) / 10;
  const reach = [(m[8] - 1) / m[0], (m[8] + 1) / m[0], (m[9] + 1) / m[5], (m[9] - 1) / m[5]].map((tan) => deg(Math.atan(tan)));
  return [...reach, deg(Math.atan2(axis.x, -axis.z)), deg(Math.asin(Math.max(-1, Math.min(1, axis.y)))), Math.round(at.x * 1000), Math.round(at.y * 1000), Math.round(at.z * 1000)];
};
const param = (name) => {
  try {
    return new URLSearchParams(location.search).get(name);
  } catch {
    return null;
  }
};
const BENCH = globalThis.SKILLBAY_XR_HOOKS !== false && param("vr-bench") !== null;
const LOG = globalThis.SKILLBAY_XR_HOOKS !== false && !BENCH && param("vr-log") !== null;
const STATS = globalThis.SKILLBAY_XR_HOOKS !== false && (BENCH || LOG || param("vr-stats") !== null);
const BENCH_STEP = [2200, 600]; // ms a step, and how many of them pass before its frames count
const BENCH_VIEW = [1100, 400]; // a place seen one way
const BENCH_LESS = [1400, 400]; // a slow view again, with one thing taken away
const BENCH_MOVE = [3900, 300]; // a turn all the way round in twelve steps; a walk forth and back
const CODE = "0123456789abcdefghijklmnopqrstuvwxyz";
const code = (v) => CODE[Math.max(0, Math.min(35, Math.round(v)))];
/**
 * The bench's steps for a demo: [name, { empty, level, eyes, shrink, flat, shadow, solid, texels, lever, far,
 * frozen, split, place, turn, spin, walk, slowest, antialias, ms }].
 * `flat`: every scene with one unlit material, or ("lit") with one plain lit one. `shadow`: false has no
 * mesh take a shadow (the lookups of a shadow map in every lit pixel are skipped). `solid`: nothing
 * see-through is drawn. `mirror`: false has no material reflect its surroundings (an environment map is
 * read twice for every pixel of one that does). `relief`: false reads no bump or normal map (a bump map
 * is read three times a pixel).
 * `far`: false holds the far scenery as it is, "none" shows nothing of it either (what the cube costs an eye
 * as its background), "eyes" has each eye draw it whatever the level (is a cube of it worth making on this
 * headset?), "cube" a cube of it even at the full level, a number that many faces of the cube a frame. `texels`: "plain" reads every texture without anisotropic filtering, "coarse" from its
 * smallest mip level alone. `split` flushes three times while the layer is half drawn: what one
 * interruption of its pass costs here. `place` and `turn`: at that place, facing the middle of them all and
 * so many quarter turns on. `home`: where the bench began, a view like a place's. `slowest` is replaced,
 * when the views are measured, by three of those that ran late (the latest at the lightest level, the
 * latest at a level above it, then the next of each), each again as it is, with one eye,
 * without the far scenery's drawing, with nothing updated at all, with no shadow taken, with nothing
 * see-through, nothing reflected and no relief, with flat and with plain lit materials, with cheap
 * textures and with a smaller picture
 * (BENCH_WITHOUT): a view that keeps time has nothing to
 * take away, so none of this is asked of it. `smooth`: the layer the session began with is multisampled.
 * The steps on the other kind of layer come last: what was measured before them is sent first. Where a
 * session keeps its layer (`swaps` false) they are left out: the other kind is measured by a second run
 * that begins with it (?vr-edges=smooth or fast beside ?vr-bench).
 */
const benchSteps = (a, smooth, swaps) => {
  const low = a.detail ? { level: LEVELS.at(-1)[1] } : {};
  const mid = { level: LEVELS[1][1] };
  const tag = a.detail ? "level 3" : "scene";
  const other = { antialias: !smooth };
  const kind = smooth ? "no multisampling" : "multisampled";
  return [
    ["empty frame", { empty: true }],
    [tag, { ...low, home: true }],
    ...Object.keys(a.levers ?? {}).map((name) => [`${tag}, ${name}`, { ...low, lever: name }]),
    [`${tag}, nothing updated`, { ...low, frozen: true }],
    [`${tag}, far scenery held`, { ...low, far: false }],
    [`${tag}, far scenery a face a frame`, { ...low, far: 1 }],
    [`${tag}, far scenery by each eye`, { ...low, far: "eyes" }],
    [`${tag}, layer pass split 3 times`, { ...low, split: true }],
    ...(a.detail
      ? [
          ["level 2", { ...mid, home: true }],
          ["level 2, far scenery held", { ...mid, far: false }],
          ["level 2, far scenery every other frame", { ...mid, far: 0.5 }],
          ["level 2, flat materials", { ...mid, flat: true }],
          ["level 2, picture 0.8", { ...mid, shrink: 0.8 }],
          ["level 1", { level: 1, home: true }],
          ["level 1, far scenery as a cube", { level: 1, far: "cube" }],
          ["level 1, flat materials", { level: 1, flat: true }],
        ]
      : []),
    ...(a.places ?? []).flatMap((p, i) => [0, 1, 2, 3].map((turn) => [`at ${p.label}${turn ? `, turned ${turn}` : ""}`, { ...low, place: i, turn, ms: BENCH_VIEW }])),
    ["the slowest views", { ...low, slowest: true }],
    [`${tag}, turning`, { ...low, spin: true, ms: BENCH_MOVE }],
    [`${tag}, walking`, { ...low, walk: true, ms: BENCH_MOVE }],
    [`${tag} again`, low],
    ...(swaps
      ? [
          [`empty frame, ${kind}`, { ...other, empty: true }],
          [`${tag}, ${kind}`, { ...low, ...other }],
          [`${tag}, ${kind}, flat`, { ...low, ...other, flat: true }],
          ...(a.detail ? [[`level 2, ${kind}`, { level: LEVELS[1][1], ...other }], [`level 1, ${kind}`, { level: 1, ...other }]] : []),
          [`${tag}, as it began`, low],
        ]
      : []),
  ];
};
/**
 * A slow view again, one thing taken away at a time: [what, the step's change]. "nothing updated" comes
 * after a step that updated this view: what the demo draws off the layer (reflections, the far scenery,
 * screens) stays as that step left it, and the layer alone is timed.
 */
const BENCH_WITHOUT = [
  ["as it is", {}],
  ["one eye", { eyes: 1 }],
  ["far scenery held", { far: false }],
  ["no far scenery at all", { far: "none" }],
  ["nothing updated", { frozen: true }],
  ["no shadow taken", { shadow: false }],
  ["nothing see-through", { solid: true }],
  ["nothing reflected", { mirror: false }],
  ["no relief", { relief: false }],
  ["flat materials", { flat: true }],
  ["plain lit materials", { flat: "lit" }],
  ["textures at their coarsest", { texels: "coarse" }],
  ["no anisotropic filtering", { texels: "plain" }],
  ["picture 0.85", { shrink: 0.85 }],
  ["picture 0.7", { shrink: 0.7 }],
];

let current = null;

/** What the running session is doing (for tests and the diagnostics page). */
export const state = () => current?.stats?.() ?? { active: Boolean(current) };
/** Test hooks of the running session (press a menu entry, jump, end), or null. */
export const control = () => current;

/**
 * Start an immersive VR session for a demo. Call from a click: the session
 * is requested before anything else happens.
 */
export function enter(adapter, onDone) {
  if (!navigator.xr) return Promise.reject(new Error("this browser has no WebXR"));
  if (current) return Promise.reject(new Error("a VR session is already running"));
  // Safari on Apple Vision Pro asks the visitor about hand tracking when a page requests it; looking and
  // pinching works without it, so it is asked for only where hands are the controllers (Quest, Pico)
  const features = visionOS() ? ["local-floor"] : ["local-floor", "hand-tracking"];
  const request = navigator.xr.requestSession("immersive-vr", { optionalFeatures: features });
  return request.then((session) => begin(session, adapter, onDone));
}

/** Safari on Apple Vision Pro: a Mac Safari user agent on a browser that has WebXR (Mac Safari does not). */
export const visionOS = () => /Macintosh/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent) && "xr" in navigator;

/**
 * Whether a running session can be given another layer here. Chromium hands each frame's buffers to the
 * layer that is the session's base layer in that frame, so it can (the WebXR samples change a layer's
 * scale this way). WebKit (Safari on Apple Vision Pro) sets a layer up from what its compositor sends as
 * the session starts, and tells the compositor nothing of a layer made later: that layer is never set up
 * (WebXROpaqueFramebuffer::startFrame; applyPendingRenderState leaves the change of layer as a FIXME),
 * stays one pixel large and shows nothing. Other browsers are not known. So only Chromium changes its
 * layer in mid-session; anywhere else the kind of layer is chosen when VR starts.
 */
export const swapsLayers = () => /Chrom(e|ium)\/\d/.test(navigator.userAgent);
// the edges asked for in the menu where the layer cannot change in mid-session: for the next VR session on this page
let edgesNext = null;

/**
 * A simple scene's own frame loop in the headset's frames (adapter `loop: "page"`). A window gives no frames
 * while an immersive session shows (Quest, Vision Pro), so each requestAnimationFrame callback the page asks
 * for is also kept here: one the window has not run by the headset's next frame (two frames, if it was asked
 * for outside the page's loop) is called before the eyes, with drawing switched off. Its clock, animation and
 * physics run, and the eyes draw the scene it leaves. Where the window keeps its frames (a PC's headset, the
 * emulator, whose own frames come from the window) the window runs them as before. The shadow maps the
 * page's draw would have refreshed are drawn here instead, into one pixel from a camera that sees nothing,
 * so no eye draws them. stop() leaves the callbacks still waiting with the window.
 */
function pageFrames(renderer, scene) {
  const win = window;
  const raf = win.requestAnimationFrame;
  const caf = win.cancelAnimationFrame;
  const { render, clear } = renderer; // own properties of a WebGLRenderer, put back after each step
  const off = () => {};
  const pending = []; // { callback, frame, id }: asked for and not run yet
  let frame = 0;
  let stepping = false;
  const take = (entry) => {
    const i = pending.indexOf(entry);
    if (i >= 0) pending.splice(i, 1);
    return i >= 0;
  };
  win.requestAnimationFrame = (callback) => {
    // a callback the page asks for in its own frame (below) may run in the next; one asked for elsewhere is
    // the window's for a whole frame first (the emulator's frames themselves are such callbacks). Each runs
    // once, here or by the window, and after stop() the window runs those still waiting (the page's loop
    // goes on when the visitor leaves VR)
    const entry = { callback, frame: stepping ? frame : frame - 1, id: 0, done: false };
    const run = (now) => {
      if (entry.done) return;
      entry.done = true;
      take(entry);
      callback(now);
    };
    run.asked = callback; // what was asked for (a test harness tells the emulator's own frames by it)
    entry.id = raf.call(win, run);
    pending.push(entry);
    return entry.id;
  };
  win.cancelAnimationFrame = (id) => {
    caf.call(win, id);
    const i = pending.findIndex((entry) => entry.id === id);
    if (i >= 0) pending.splice(i, 1)[0].done = true;
  };
  const running = [];
  const shadows = renderer.shadowMap;
  const auto = shadows.autoUpdate;
  shadows.autoUpdate = false;
  const pixel = new WebGLRenderTarget(1, 1);
  pixel.isXRRenderTarget = true; // drawn as the layer is (tone mapped, sRGB): the eyes' own programs
  pixel.texture.colorSpace = SRGBColorSpace;
  const blind = new PerspectiveCamera(1, 1, 1, 2);
  blind.position.set(0, -1e5, 0);
  blind.updateMatrixWorld();
  return {
    step(now) {
      frame++;
      for (let i = 0; i < pending.length; i++) if (pending[i].frame < frame - 1) running.push(pending[i]);
      if (running.length) {
        stepping = true;
        renderer.render = renderer.clear = off;
        try {
          for (let i = 0; i < running.length; i++)
            if (take(running[i])) {
              running[i].done = true;
              running[i].callback(now);
            }
        } catch (error) {
          console.warn("VR: the page's frame failed:", error);
        } finally {
          renderer.render = render;
          renderer.clear = clear;
          stepping = false;
          running.length = 0;
        }
      }
      // the page asked for its shadows to be drawn (or lets three.js draw them each frame)
      if (scene && shadows.enabled && (shadows.needsUpdate ||= auto)) {
        renderer.setRenderTarget(pixel);
        renderer.render(scene, blind);
      }
    },
    stop() {
      win.requestAnimationFrame = raf;
      win.cancelAnimationFrame = caf;
      shadows.autoUpdate = auto;
      pending.length = 0; // the window runs what is still asked for (each entry's own run, not done yet)
      pixel.dispose();
    },
  };
}

/** A page that draws with WebGL2 of its own: three.js on the same context, for the runtime's own drawing. */
const wrapped = new WeakMap();
function wrapRaw(a) {
  const raw = a.gl;
  let three = wrapped.get(raw);
  if (!three) wrapped.set(raw, (three = new WebGLRenderer({ canvas: raw.canvas, context: raw })));
  three.resetState();
  a.renderer = three;
  const update = a.update, eye = a.drawEye;
  if (update)
    a.update = (dt, view) => {
      update(dt, view);
      three.resetState();
    };
  a.drawEye = (camera, target, i, kit, size) => {
    const v = target.viewport;
    raw.viewport(v.x, v.y, v.z, v.w);
    raw.scissor(v.x, v.y, v.z, v.w);
    raw.enable(raw.SCISSOR_TEST);
    eye(camera, target, i, kit, size);
    raw.disable(raw.SCISSOR_TEST);
    three.resetState();
  };
}

async function begin(session, a, onDone) {
  if (a.gl && !a.renderer) wrapRaw(a);
  const renderer = a.renderer;
  const gl = renderer.getContext();
  if (a.table) {
    const { center, size, yaw = 0, back = 0.8 } = a.table;
    const s = (a.scale ??= size / 0.9);
    a.near ??= 0.02 * s;
    a.body ??= () => ({ x: center[0] + Math.sin(yaw) * back * s, z: center[2] + Math.cos(yaw) * back * s, yaw, floor: center[1] - 0.85 * s });
  }
  if (a.stand) a.body ??= () => a.stand;
  if (a.ride) {
    a.body ??= () => {
      const p = a.ride();
      return { x: p.x, z: p.z, yaw: p.yaw, floor: p.y - 1.2 };
    };
  }
  const pageLoop = a.loop === "page" ? pageFrames(renderer, a.scene) : null;
  const pageClear = a.scene && !a.drawEye; // the plain draw: the layer clears to the page's own opaque clear colour
  if (a.scene) {
    // a scene whose background is a colour clears its target in every render: held to the eye's own part
    // of the layer, so the second eye does not wipe the first
    a.drawEye ??= (cam, target) => {
      target.scissor.copy(target.viewport);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.render(a.scene, cam);
      target.scissorTest = false;
    };
    a.warm ??= (target) => (renderer.setRenderTarget(target), renderer.compileAsync(a.scene, a.camera));
  }
  try {
    await gl.makeXRCompatible?.();
  } catch {
    /* already compatible */
  }
  let space;
  let floorKnown = true;
  try {
    space = await session.requestReferenceSpace("local-floor");
  } catch {
    space = await session.requestReferenceSpace("local");
    floorKnown = false;
  }
  const native = globalThis.XRWebGLLayer?.getNativeFramebufferScaleFactor?.(session) || 1;
  const layerScale = Math.min(2, Math.max(1, native));
  const minDetail = a.minDetail ?? MIN_DETAIL;
  // The settings three.js's own WebXR manager uses, which every headset browser draws (Safari on Apple
  // Vision Pro showed nothing with depth and alpha off); the eyes are drawn straight into the layer, and
  // foveation is left to the browser. A level above the lightest multisamples the layer (smooth edges). The
  // lightest is for the frame rate before all else and draws into a plain one: four samples a pixel are
  // four to store, and a pixel that an edge crosses is shaded once for each triangle in it.
  // The session begins with its first level's kind of layer, or the kind asked for (the menu's Edges entry
  // in an earlier session on this page, else ?vr-edges=smooth or fast). Where a session can change its
  // layer (swapsLayers) a level picked later brings its own kind; elsewhere the layer stays as VR began.
  const smoothAt = (k) => k > LEVELS.at(-1)[1];
  const swaps = swapsLayers();
  const edges = param("vr-edges");
  const options = { seated: !floorKnown, glide: true, comfort: true, steer: "head", guide: false, smooth: edgesNext ?? (edges === "smooth" ? true : edges === "fast" ? false : smoothAt(a.detail ? (a.detail0 ?? 1) : 1)) };
  let layerOptions = { antialias: options.smooth, scale: layerScale };
  // one layer for each setting asked for, kept: a headset's layer holds hundreds of megabytes
  const layers = new Map();
  const layerFor = (o) => {
    const key = `${o.antialias}|${o.scale}`;
    if (!layers.has(key)) {
      const made = new XRWebGLLayer(session, gl, { antialias: o.antialias, depth: true, stencil: false, alpha: true, framebufferScaleFactor: o.scale });
      // where the browser leaves foveation to the page (Quest): the middle of each view sharp, the edges coarser, as three.js sets it
      try {
        if (typeof made.fixedFoveation === "number") made.fixedFoveation = 1;
      } catch {
        /* the browser decides */
      }
      layers.set(key, made);
    }
    return layers.get(key);
  };
  let layer = layerFor(layerOptions);
  const foveation = layer.fixedFoveation ?? null;
  session.updateRenderState({ baseLayer: layer, depthNear: a.near ?? 0.05, depthFar: a.far ?? 1000 });
  // another layer (multisampled or not): the session draws into it from its next frame
  const setLayer = (o) => {
    if (o.antialias === layerOptions.antialias && o.scale === layerOptions.scale) return true;
    if (!swaps) return false; // a layer made now would never be set up (swapsLayers)
    try {
      session.updateRenderState({ baseLayer: layerFor(o) });
    } catch (error) {
      note(`layer refused: ${error?.message ?? error}`);
      return false;
    }
    layerOptions = { ...o };
    note(`layer ${o.antialias ? "multisampled" : "plain"}`);
    return true;
  };

  // -------------------- the layer as a three.js target
  // tone mapped and sRGB-encoded by the materials' own shaders, as on the canvas
  const out = new WebGLRenderTarget(layer.framebufferWidth, layer.framebufferHeight, { depthBuffer: false });
  out.isXRRenderTarget = true;
  out.texture.colorSpace = SRGBColorSpace;
  const size = [1, 1];
  const bench = globalThis.SKILLBAY_XR_HOOKS !== false && BENCH && { steps: benchSteps(a, options.smooth, swaps), step: -1, until: 0, from: 0, settle: 0, gaps: [], script: [], work: [0, 0], results: [], series: [], marks: [], cfg: {}, facts: null, said: "", panel: null, home: null, texels: null, leg: 0, turned: 0, moved: 0, measuring: false };
  const log = globalThis.SKILLBAY_XR_HOOKS !== false && LOG && { id: Date.now().toString(36), n: 0, frame: 0, next: 30, pose: [], notes: [] };
  // the tape (?vr-bench, ?vr-log, see above); `faces`: the far scenery's count of faces at the last frame
  const tape = globalThis.SKILLBAY_XR_HOOKS !== false && (BENCH || LOG) && { gap: "", script: "", far: "", gl: "", faces: 0, on: false };
  let scriptMs = 0; // the script's share of a frame, smoothed (?vr-stats)
  // ?vr-stats, ?vr-bench: what a frame asks of the GPU while the layer is half drawn, besides drawing into
  // it. Each of these there (an upload, a readback, another framebuffer) can end the layer's pass and
  // start it again, with every sample of the layer stored and loaded: a steady frame has none.
  const strays = {};
  let inLayer = false;
  let asked = 0; // and, anywhere in the frame, its uploads, compiles and readbacks (the tape's last row)
  const WATCHED = globalThis.SKILLBAY_XR_HOOKS !== false && STATS ? ["bindFramebuffer", "blitFramebuffer", "readPixels", "texImage2D", "texSubImage2D", "texStorage2D", "compressedTexImage2D", "compressedTexSubImage2D", "copyTexImage2D", "copyTexSubImage2D", "generateMipmap", "bufferData", "bufferSubData", "compileShader", "linkProgram", "flush", "finish", "getError"] : [];
  const unwatched = {};
  for (const name of WATCHED) {
    const call = gl[name];
    if (typeof call !== "function") continue;
    unwatched[name] = Object.hasOwn(gl, name) ? call : null;
    const heavy = /^(read|tex|compressed|copy|generate|bufferData|compile|link)/.test(name); // not a buffer's update (bufferSubData): what moves sends one every frame
    gl[name] = function () {
      if (inLayer) strays[name] = (strays[name] || 0) + 1;
      if (heavy) asked++;
      return call.apply(this, arguments);
    };
  }
  let detail = a.detail ? (a.detail0 ?? 1) : 1; // the scenery's level; lowered when frames run late
  let ceiling = detail; // the level picked (detail0, or in the menu): late frames go below it, never above
  a.detail?.(detail);
  let fps = 0;
  // the comfort vignette and the dimming of a jump, over each eye
  const veil = new ShaderMaterial({
    uniforms: { vignette: { value: 0 }, fade: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader:
      "uniform float vignette; uniform float fade; varying vec2 vUv;\n" +
      "void main() { float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - (1.0 - vignette * smoothstep(0.42, 1.05, r)) * (1.0 - fade)); }",
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const tri = new BufferGeometry();
  tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const veilMesh = new Mesh(tri, veil);
  veilMesh.frustumCulled = false;
  const veilScene = new Scene();
  veilScene.add(veilMesh);
  const flatCam = new OrthographicCamera();
  let warming = null;

  // -------------------- the visitor
  const rig = { x: 0, z: 0, yaw: 0, floor: 0, lift: floorKnown ? 0 : 1.6, scale: a.scale ?? 1 };
  const rigM = new Matrix4();
  const tmpM = new Matrix4();
  const headLocal = new Vector3();
  const headQuatLocal = new Quaternion();
  const head = new Vector3();
  const headQuat = new Quaternion();
  const cams = [new PerspectiveCamera(), new PerspectiveCamera()];
  const center = new PerspectiveCamera();
  const both = new PerspectiveCamera();
  let placed = false;
  // steer: the stick's forward is where the head looks ("head") or the body's front ("body", `front` in the rig's frame)
  let front = 0;
  // nothing in a frame's own path makes objects: these are reused
  const [v1, v2, q1] = [new Vector3(), new Vector3(), new Quaternion()];
  const UP = new Vector3(0, 1, 0);
  const ONE = new Vector3(1, 1, 1);
  const AHEAD = new Vector3(0, 0, -1);
  const yawOf = (q) => {
    const f = v1.set(0, 0, -1).applyQuaternion(q);
    return Math.atan2(-f.x, -f.z);
  };
  const composeRig = () => rigM.compose(v1.set(rig.x, rig.floor + rig.lift, rig.z), q1.setFromAxisAngle(UP, rig.yaw), v2.set(rig.scale, rig.scale, rig.scale));
  const updateHead = () => {
    composeRig();
    head.copy(headLocal).applyMatrix4(rigM);
    headQuat.setFromAxisAngle(UP, rig.yaw).multiply(headQuatLocal);
  };
  const placeAt = (x, z, yaw) => {
    // the head (not the play area's centre) lands on x, z facing yaw, on the ground there
    rig.yaw += yaw - yawOf(headQuat);
    updateHead();
    rig.x += x - head.x;
    rig.z += z - head.z;
    rig.floor = a.floorAt?.(x, z) ?? rig.floor;
    updateHead();
  };
  const turn = (delta) => {
    if (a.ride) {
      rideTurn += delta;
      turnedAt = clock;
      note(`turn ${delta > 0 ? "left" : "right"}`);
      return;
    }
    const [bx, bz] = [head.x, head.z];
    rig.yaw += delta;
    updateHead();
    rig.x += bx - head.x;
    rig.z += bz - head.z;
    updateHead();
    turnedAt = clock;
    note(`turn ${delta > 0 ? "left" : "right"}`);
  };
  let fade = 0;
  let fadeTo = 0;
  let pendingJump = null;
  const jump = (x, z, yaw = null) => {
    if (pendingJump) return;
    pendingJump = { x, z, yaw, t: 0 };
    note(`teleport ${x.toFixed(2)},${z.toFixed(2)}`);
  };
  // a ride: the head where it was at entry (the seat) goes where the page's eye is, facing its yaw plus the
  // visitor's own turns; only yaw, so the horizon stays level whatever the vehicle does
  const seatLocal = new Vector3();
  const rideNow = { x: 0, y: 0, z: 0, yaw: 0, set: false, speed: 0 };
  let rideYaw = 0; // the head's yaw at entry, in the play area's frame
  let rideTurn = 0; // the visitor's own snap turns
  const ridePlace = (dt) => {
    const p = a.ride();
    if (!p) return;
    if (!rideNow.set) {
      seatLocal.copy(headLocal);
      rideYaw = yawOf(headQuatLocal);
    } else if (dt > 0) rideNow.speed = Math.hypot(p.x - rideNow.x, p.z - rideNow.z) / dt;
    rideNow.x = p.x;
    rideNow.y = p.y;
    rideNow.z = p.z;
    rideNow.set = true;
    rig.yaw = p.yaw + rideTurn - rideYaw;
    v2.copy(seatLocal).multiplyScalar(rig.scale).applyAxisAngle(UP, rig.yaw);
    rig.x = p.x - v2.x;
    rig.z = p.z - v2.z;
    rig.floor = p.y - v2.y - rig.lift;
    updateHead();
  };
  const seat = (on) => {
    options.seated = on;
    rig.lift = on ? Math.max(0, 1.6 - headLocal.y) : floorKnown ? 0 : 1.6;
    updateHead();
    redrawMenu();
  };

  // -------------------- overlay: rings, laser, menu
  const overlay = new Scene();
  const world = new Group();
  const attached = new Group(); // in the rig's frame: moves with the visitor
  attached.matrixAutoUpdate = false;
  overlay.add(world, attached);
  const flat = (geometry, color, opacity = 1) => {
    const m = new Mesh(geometry, new MeshBasicMaterial({ ...FLAT, color, opacity }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 10;
    m.frustumCulled = false;
    return m;
  };
  const target = new Group();
  const targetRing = flat(new RingGeometry(0.17, 0.23, 48), "#ffffff", 0.95);
  const targetDot = flat(new CircleGeometry(0.05, 24), PURPLE, 0.95);
  target.add(targetRing, targetDot);
  target.visible = false;
  world.add(target);
  const places = a.places ?? [];
  const intro = { label: makeLabel(1024, 34, 1.3), until: 7, since: null };
  intro.label.sprite.scale.multiplyScalar(rig.scale);
  world.add(intro.label.sprite);
  const laserGeo = new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]);
  const lasers = new Map();
  const laserFor = (src) => {
    if (!lasers.has(src)) {
      const line = new Line(laserGeo, new LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.6, depthTest: false, toneMapped: false }));
      line.renderOrder = 11;
      line.frustumCulled = false;
      world.add(line);
      lasers.set(src, line);
    }
    return lasers.get(src);
  };
  const menu = makeMenu(a, options, () => (globalThis.SKILLBAY_XR_HOOKS !== false && STATS ? `${fps || "–"} fps · script ${scriptMs.toFixed(1)} ms · ${size.join("×")}` : ""), {
    turnLeft: () => turn(TURN),
    turnRight: () => turn(-TURN),
    seated: () => seat(!options.seated),
    glide: () => {
      options.glide = !options.glide;
      redrawMenu();
    },
    comfort: () => {
      options.comfort = !options.comfort;
      redrawMenu();
    },
    steer: () => {
      options.steer = options.steer === "head" ? "body" : "head";
      front = yawOf(headQuatLocal); // straight ahead: where the head faces now
      flash(options.steer === "head" ? "The stick walks where you look" : "The stick walks straight ahead · look around freely");
      redrawMenu();
    },
    guide: () => {
      options.guide = !options.guide;
      redrawMenu();
    },
    // the layer's own multisampling: smooth edges, or none for the frame rate
    smooth: () => {
      if (!swaps) {
        // this session keeps its layer: the choice is for the next time VR starts on this page
        edgesNext = !(edgesNext ?? options.smooth);
        const kind = edgesNext ? "smooth" : "fast";
        flash(edgesNext === options.smooth ? `Edges stay ${kind}` : `Edges: ${kind} once you leave VR and enter again`, 6);
        return redrawMenu();
      }
      if (!setLayer({ ...layerOptions, antialias: !options.smooth })) return flash("This headset keeps its edges as they are");
      options.smooth = !options.smooth;
      flash(options.smooth ? "Edges: smooth" : "Edges: fast (not smoothed)");
      redrawMenu();
    },
    place: (p) => jump(p.x, p.z, p.yaw ?? null),
    exit: () => session.end(),
    // a level picked in the menu: frames that run late may go below it (to minDetail), never above
    level: (k) => {
      if (k === undefined) return ceiling;
      detail = ceiling = k;
      raisedFrom = calm = 0;
      a.detail(k);
      // with the level's own kind of layer where the session can change it; elsewhere the layer stays as
      // VR began, without a word (no text floating up as the level changes)
      if (options.smooth !== smoothAt(k) && setLayer({ ...layerOptions, antialias: smoothAt(k) })) options.smooth = smoothAt(k);
      note(`level ${k}`);
      redrawMenu();
      menu.drawStrip();
    },
  });
  const guide = makeGuide({ cycle: a.menu?.[0]?.label, next: Boolean(a.places?.length) });
  attached.add(menu.mesh, menu.handle, menu.strip, guide.mesh);
  let flashed = { text: "", until: 0 };
  const flash = (text, seconds = 2.5) => (flashed = { text, until: clock + seconds });
  const redrawMenu = () => menu.draw();
  const openMenu = (open, by = "pinch") => {
    menu.open = open;
    menu.by = by;
    if (open) {
      // half a metre ahead of the head at chest height, facing it, in the rig's frame
      const yaw = yawOf(headQuatLocal);
      const d = 0.62; // the rig's own frame is the visitor's real metres, whatever the world's scale
      menu.mesh.position.set(headLocal.x - Math.sin(yaw) * d, headLocal.y - 0.3, headLocal.z - Math.cos(yaw) * d);
      menu.mesh.rotation.set(-0.45, yaw, 0, "YXZ"); // turned up to the eyes, about 40 degrees across
      menu.focus = Math.max(0, menu.focus);
      menu.draw();
    }
    menu.mesh.visible = open;
    note(open ? "menu open" : "menu closed");
  };
  menu.mesh.visible = false;

  // -------------------- input
  const aims = new Map(); // input source -> { hit }
  const onStart = (e) => aims.set(e.inputSource, { hit: null, held: 0 });
  const onEnd = (e) => {
    const aim = aims.get(e.inputSource);
    aims.delete(e.inputSource);
    if (!aim?.hit) return;
    const h = aim.hit;
    if (h.kind === "menu") menu.press(h.index);
    else if (h.kind === "handle") openMenu(!menu.open);
    else if (h.kind === "level") menu.act.level(h.k);
    else if (h.kind === "floor" && h.ok && !options.glide) jump(h.x, h.z);
    else if (h.kind === "floor" && options.glide && a.pick && aim.held < HOLD) a.pick(h.x, h.z); // a short pinch
  };
  session.addEventListener("selectstart", onStart);
  session.addEventListener("selectend", onEnd);
  let turnArmed = true;
  let viewHeld = 0;
  let moving = 0;
  let turnedAt = -10;
  const ray = new Ray();
  const plane = new Plane();
  const hitPoint = new Vector3();
  const pressed = (gp, i, edge = 0.5) => Boolean(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > edge));
  const NAMES = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs", "up", "down", "left", "right"];
  let down = new Set(); // the buttons held this frame, and the frame before
  let was = new Set();
  const edge = (name) => down.has(name) && !was.has(name);
  const sticks = [0, 0, 0, 0]; // left x, y, right x, y
  const padCount = [0, 0]; // the headset's own controllers with sticks, and standard pads (Xbox)
  // a game (adapter `pad`): the sticks and buttons become the page's keys, sent as they change
  const keyMap = a.pad || null;
  const ownSticks = [0, 0, 0, 0]; // the headset's controllers alone (for a page that reads a standard pad itself)
  const ownDown = new Set();
  const keysHeld = new Set();
  const keysWant = new Set();
  const DIRS = { wasd: ["KeyW", "KeyS", "KeyA", "KeyD"], arrows: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] };
  // the `key` a keyboard sends with a code (pages read either): Shift for ShiftLeft, " " for Space
  const KEY_OF = { Space: " ", Comma: ",", Period: ".", Slash: "/", Minus: "-", Equal: "=", Backquote: "`", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ControlLeft: "Control", ControlRight: "Control", MetaLeft: "Meta", MetaRight: "Meta" };
  const sendKey = (type, code) => {
    const key = code.startsWith("Key") ? code.slice(3).toLowerCase() : code.startsWith("Digit") ? code.slice(5) : (KEY_OF[code] ?? code.replace(/(Left|Right)$/, ""));
    const to = keyMap.target || document.activeElement || document.body;
    to.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
  };
  const wantStick = (scheme, x, y) => {
    const d = typeof scheme === "string" ? DIRS[scheme] : scheme;
    if (!d) return;
    if (y < -0.4 && d[0]) keysWant.add(d[0]); // a null direction sends nothing (a game that only steers)
    if (y > 0.4 && d[1]) keysWant.add(d[1]);
    if (x < -0.4 && d[2]) keysWant.add(d[2]);
    if (x > 0.4 && d[3]) keysWant.add(d[3]);
  };
  const playKeys = (off) => {
    keysWant.clear();
    if (!off) {
      const st = keyMap.direct ? ownSticks : sticks;
      const pressedNow = keyMap.direct ? ownDown : down;
      wantStick(keyMap.stick, st[0], st[1]);
      wantStick(keyMap.rstick, st[2], st[3]);
      for (let k = 0; k < NAMES.length; k++) if (keyMap[NAMES[k]] && pressedNow.has(NAMES[k])) keysWant.add(keyMap[NAMES[k]]);
    }
    for (const code of keysHeld) if (!keysWant.has(code)) {
      keysHeld.delete(code);
      sendKey("keyup", code);
    }
    for (const code of keysWant) if (!keysHeld.has(code)) {
      keysHeld.add(code);
      sendKey("keydown", code);
    }
  };
  const input = (dt) => {
    const held = was;
    was = down;
    down = held;
    down.clear();
    let [mx, my, tx, ty] = [0, 0, 0, 0];
    padCount[0] = padCount[1] = 0;
    ownDown.clear();
    for (const src of session.inputSources) {
      const gp = src.gamepad;
      if (!gp) continue;
      padCount[0]++;
      const ax = gp.axes;
      if (src.handedness === "left") {
        mx += ax[2] || 0;
        my += ax[3] || 0;
        if (pressed(gp, 3)) down.add("ls");
        if (pressed(gp, 4)) down.add("x");
        if (pressed(gp, 5)) down.add("menu");
        if (keyMap && pressed(gp, 0)) down.add("lt"); // the trigger is a game's button only (elsewhere it points)
      } else {
        tx = Math.abs(ax[2] || 0) > Math.abs(tx) ? ax[2] || 0 : tx;
        if (keyMap) ty = Math.abs(ax[3] || 0) > Math.abs(ty) ? ax[3] || 0 : ty;
        if (pressed(gp, 4)) down.add("a");
        if (pressed(gp, 5)) down.add("b");
        if (pressed(gp, 3)) down.add("rs");
        if (keyMap && pressed(gp, 0)) down.add("rt");
      }
    }
    ownSticks[0] = mx;
    ownSticks[1] = my;
    ownSticks[2] = tx;
    ownSticks[3] = ty;
    for (const name of down) ownDown.add(name);
    let list = null;
    try {
      list = navigator.getGamepads ? navigator.getGamepads() : null;
    } catch {
      list = null;
    }
    for (let i = 0; list && i < list.length; i++) {
      const gp = list[i];
      if (!gp || gp.connected === false || gp.mapping !== "standard") continue;
      padCount[1]++;
      const ax = gp.axes;
      mx += ax[0] || 0;
      my += ax[1] || 0;
      tx = Math.abs(ax[2] || 0) > Math.abs(tx) ? ax[2] || 0 : tx;
      ty = Math.abs(ax[3] || 0) > Math.abs(ty) ? ax[3] || 0 : ty;
      for (let k = 0; k < NAMES.length; k++) if (pressed(gp, k)) down.add(NAMES[k]);
    }
    const xbox = padCount[1] > 0;
    if (xbox && !padSeen) options.guide = padSeen = true; // the first time an Xbox pad is there: its guide
    sticks[0] = mx;
    sticks[1] = my;
    sticks[2] = tx;
    sticks[3] = ty;
    guide.update(xbox && options.guide && !keyMap, down, sticks, options.steer, a.detail ? LEVELS.findIndex(([, k]) => k === ceiling) + 1 : 0);

    // a game keeps Start and Y: its menu is a tap of View (View held leaves VR, as everywhere)
    const viewWas = viewHeld;
    if (keyMap ? viewWas > 0 && !down.has("view") : edge("menu") || edge("y")) openMenu(!menu.open, "pad");
    viewHeld = down.has("view") ? viewHeld + dt : 0;
    if (viewHeld > 1) {
      viewHeld = -Infinity;
      session.end();
    }
    if (keyMap) {
      // the menu, when the pad opened it, takes the pad; otherwise the game does
      const toMenu = menu.open && menu.by === "pad";
      playKeys(toMenu || pendingJump);
      if (toMenu) {
        if (edge("up")) menu.step(0, -1);
        if (edge("down")) menu.step(0, 1);
        if (edge("left")) menu.step(-1, 0);
        if (edge("right")) menu.step(1, 0);
        if (edge("a")) menu.press(menu.focus);
        if (edge("b")) openMenu(false);
      } else if (!keyMap.rstick) {
        // a right stick the game does not take turns the visitor, as everywhere (a page that reads the
        // standard pad itself keeps that pad's; the headset's own controllers turn)
        const rx = keyMap.direct ? ownSticks[2] : tx;
        if (Math.abs(rx) > 0.65 && turnArmed) {
          turnArmed = false;
          turn(rx > 0 ? -TURN : TURN);
        } else if (Math.abs(rx) < 0.35) turnArmed = true;
      }
      moving = 0;
      return;
    }
    if (menu.open && menu.by === "pad") {
      if (edge("up")) menu.step(0, -1);
      if (edge("down")) menu.step(0, 1);
      if (edge("left")) menu.step(-1, 0);
      if (edge("right")) menu.step(1, 0);
      if (edge("a")) menu.press(menu.focus);
      if (edge("b")) openMenu(false);
    } else {
      if (edge("b") && menu.open) openMenu(false);
      if (edge("x") && places.length) {
        nextPlace = (nextPlace + 1) % places.length;
        const p = places[nextPlace];
        jump(p.x, p.z, p.yaw ?? null);
      }
      if ((edge("lb") || edge("rb")) && a.menu?.length) {
        const g = a.menu[0];
        const i = g.options.findIndex((o) => o.id === g.value());
        const n = g.options.length;
        g.set(g.options[(i + (edge("rb") ? 1 : -1) + n) % n].id);
        note(`option ${g.value()}`);
        redrawMenu();
      }
      if (edge("rs")) turn(Math.PI);
      if (edge("a")) a.action?.("a");
      if (edge("up")) menu.act.guide();
      if (edge("down")) menu.act.steer();
      // the D-pad's left and right step through the quality levels (the strip by the hip shows which)
      if (a.detail && (edge("left") || edge("right"))) {
        const i = LEVELS.findIndex(([, k]) => k === ceiling);
        menu.act.level(LEVELS[Math.max(0, Math.min(LEVELS.length - 1, i + (edge("right") ? 1 : -1)))][1]);
      }
    }

    // walk along the head's heading or the body's front; a deadzone, then the stick's tilt is the pace
    const len = Math.hypot(mx, my);
    moving = 0;
    if (len > DEAD && !pendingJump && !a.ride) {
      const k = (Math.min(1, len) - DEAD) / (1 - DEAD) / len;
      const run = down.has("ls") || down.has("rt");
      const speed = (run ? RUN : WALK) * k * dt * rig.scale;
      const yaw = options.steer === "body" ? rig.yaw + front : yawOf(headQuat);
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const dx = (rx * mx - fx * my) * speed;
      const dz = (rz * mx - fz * my) * speed;
      step(dx, dz);
      moving = 1;
    }
    if (Math.abs(tx) > 0.65 && turnArmed) {
      turnArmed = false;
      turn(tx > 0 ? -TURN : TURN);
    } else if (Math.abs(tx) < 0.35) turnArmed = true;
  };
  const step = (dx, dz) => {
    const [x, z] = a.move ? a.move(head.x, head.z, head.x + dx, head.z + dz) : [head.x + dx, head.z + dz];
    rig.x += x - head.x;
    rig.z += z - head.z;
    updateHead();
  };
  let nextPlace = -1;
  let padSeen = false;

  const aimAll = (frame, dt) => {
    let shown = null;
    for (const src of session.inputSources) {
      const aim = aims.get(src);
      const tracked = src.targetRayMode === "tracked-pointer";
      if (!aim && !tracked) continue;
      const rp = frame.getPose(src.targetRaySpace, space);
      if (!rp) continue;
      tmpM.fromArray(rp.transform.matrix).premultiply(rigM);
      ray.origin.setFromMatrixPosition(tmpM);
      ray.direction.set(0, 0, -1).transformDirection(tmpM);
      let hit = null;
      let dist = 1.2 * rig.scale; // a short, faint beam unless it points at something
      // the menu and its handle first
      const m = menu.hit(ray);
      if (m) {
        hit = m;
        dist = m.distance;
      }
      if (!hit && aim) {
        plane.set(UP, -rig.floor);
        if (ray.direction.y < -0.05 && ray.intersectPlane(plane, hitPoint) && hitPoint.distanceTo(ray.origin) < 25 * rig.scale) {
          dist = hitPoint.distanceTo(ray.origin);
          hit = { kind: "floor", x: hitPoint.x, z: hitPoint.z, ok: a.canStand ? a.canStand(hitPoint.x, hitPoint.z, [head.x, head.z]) : true };
        }
      }
      if (aim) {
        aim.hit = hit;
        aim.held += dt;
        if (hit?.kind === "floor") shown = hit;
        // a pinch held a moment walks the way it points (level), easing in; not while it is on the menu
        const h = Math.hypot(ray.direction.x, ray.direction.z);
        if (options.glide && aim.held > HOLD && !menu.open && (!hit || hit.kind === "floor") && h > 0.2 && !pendingJump) {
          const v = GLIDE * Math.min(1, (aim.held - HOLD) / 0.4) * dt * rig.scale;
          step((ray.direction.x / h) * v, (ray.direction.z / h) * v);
          moving = 1;
          aim.walked = true;
        }
      }
      if (tracked) {
        const line = laserFor(src);
        line.visible = true;
        line.position.copy(ray.origin);
        line.quaternion.setFromUnitVectors(AHEAD, ray.direction);
        line.scale.setScalar(dist);
        line.material.opacity = hit ? 0.75 : 0.3;
      }
      menu.hover(hit?.kind === "menu" ? hit.index : -1);
      menu.hoverStrip(hit?.kind === "level" ? hit.k : null);
    }
    for (const [src, line] of lasers) {
      let there = false;
      for (const s of session.inputSources) there ||= s === src;
      if (!there) line.visible = false;
    }
    // where the pinch points: a ring (walking toward it) or a ring and dot (the spot a jump lands on)
    target.visible = Boolean(shown && shown.kind === "floor");
    if (target.visible) {
      target.position.set(shown.x, rig.floor + 0.01, shown.z);
      targetRing.material.color.set(shown.ok || options.glide ? "#ffffff" : "#ff5a5a");
      targetDot.visible = shown.ok && !options.glide;
    }
  };

  // -------------------- frame
  let last = 0;
  let clock = 0;
  let frames = 0;
  const intervals = [];
  let windowStart = 0;
  let slowShare = 0;
  let lastAction = "";
  let startedAt = 0;
  const note = (s) => {
    lastAction = s;
    if (globalThis.SKILLBAY_XR_HOOKS !== false && log) log.notes.push([log.frame + tape.gap.length, s]);
  };
  const keptColor = new Color();
  const eyes = []; // this frame's eye cameras (their lens and place), as drawEye gets them
  const view = { head, quaternion: headQuat, yaw: 0, camera: center, both, eyes, size, focal: 900, lens: kit.lens, jump };
  // the display's frame interval: its rate when the browser says, else the quickest steady interval seen (at most 1/72 s)
  let expected = session.frameRate ? 1000 / session.frameRate : 1000 / 72;
  let raisedFrom = 0;
  let calm = 0;
  const pace = (time) => {
    if (last) intervals.push(time - last);
    if (!windowStart) windowStart = time;
    if (time - windowStart < 500 || !intervals.length) return;
    if (!session.frameRate && intervals.length > 19) expected = Math.min(expected, [...intervals].sort((x, y) => x - y)[intervals.length >> 2]);
    const mean = intervals.reduce((p, q) => p + q, 0) / intervals.length;
    slowShare = intervals.filter((d) => d > expected * 1.5).length / intervals.length;
    fps = Math.round(1000 / mean);
    const was = detail;
    if (!a.detail || loadingNow || (globalThis.SKILLBAY_XR_HOOKS !== false && bench && !bench.panel)) {
      /* nothing to trade: frames run as they run (and priming behind the loading frame is slow by design) */
    } else if (slowShare > 0.25) {
      // late: back to the last level that kept time, or as far down as the frame time says
      if (raisedFrom) ceiling = detail = raisedFrom;
      else if (detail > minDetail) detail = Math.max(minDetail, detail * Math.min(0.9, Math.max(0.5, Math.sqrt(expected / mean))));
      calm = 0;
    } else if ((calm = slowShare < 0.05 ? calm + 1 : 0) > 3 && detail < ceiling) {
      detail = Math.min(ceiling, detail + 0.05); // two seconds on time: a step back up
      calm = 0;
    }
    detail = Math.round(detail * 100) / 100;
    raisedFrom = detail > was ? was : 0;
    if (detail !== was) {
      a.detail(detail);
      note(`detail ${detail}`);
    }
    if (globalThis.SKILLBAY_XR_HOOKS !== false && STATS && menu.open) menu.draw();
    menu.drawStrip();
    intervals.length = 0;
    windowStart = time;
  };
  // -------------------- the bench (?vr-bench) and the log (?vr-log)
  const flatMaterial = globalThis.SKILLBAY_XR_HOOKS !== false && BENCH && new MeshBasicMaterial({ color: 0x8c8c8c });
  const litMaterial = globalThis.SKILLBAY_XR_HOOKS !== false && BENCH && new MeshLambertMaterial({ color: 0x8c8c8c });
  const share = (list, k) => list[Math.min(list.length - 1, Math.floor(list.length * k))];
  const r1 = (v) => Math.round(v * 10) / 10;
  // a preview deployment keeps the numbers (its own address, with the link's token; no other site is sent
  // anything); `keepalive` lets what is sent on leaving arrive, and holds 64 KiB for all that is in flight
  const post = (body) => {
    if (!/\.workers\.dev$|^localhost$|^127\./.test(location.hostname)) return;
    const text = JSON.stringify(body);
    fetch(`/__vr-bench?vr-bench=${encodeURIComponent(param("vr-bench") ?? param("vr-log") ?? "")}`, { method: "POST", headers: { "content-type": "application/json" }, body: text, keepalive: text.length < 30000 }).catch(() => {});
  };
  let lenses = null; // each eye's lens (lensOf), from the first frame that has them
  // which build a report is of: the runtime's file as this page loaded it (a deployment names it by its bytes)
  const built = globalThis.SKILLBAY_XR_HOOKS !== false && (BENCH || LOG) && (performance.getEntriesByType?.("resource").map((e) => e.name.split("/").pop().split("?")[0]).find((name) => /^xr-runtime/.test(name)) ?? "");
  const sender = () => ({ at: new Date().toISOString(), page: location.pathname + location.search, build: built, agent: navigator.userAgent, expected: r1(expected), eye: [...size], lens: lenses, edges: options.smooth ? "smooth" : "fast" });
  const benchDone = () => {
    const step = bench.steps[bench.step];
    if (!step || bench.gaps.length < 2) return;
    const gaps = [...bench.gaps].sort((x, y) => x - y);
    const script = [...bench.script].sort((x, y) => x - y);
    const mean = (list) => list.reduce((p, q) => p + q, 0) / (list.length || 1);
    const facts = JSON.stringify(bench.facts);
    bench.results.push({
      name: step[0],
      fps: r1(1000 / mean(gaps)),
      late: r1((100 * gaps.filter((d) => d > expected * 1.5).length) / gaps.length), // % of frames shown a refresh late or more
      gap: [r1(share(gaps, 0.5)), r1(share(gaps, 0.95)), r1(gaps.at(-1))], // ms between frames: median, 95th, longest
      script: [r1(mean(script)), r1(share(script, 0.95) ?? 0), r1(script.at(-1) ?? 0)], // ms of script a frame: mean, 95th, longest
      frames: gaps.length,
      calls: Math.round(bench.work[0] / gaps.length), // draw calls and triangles a frame, where the demo counts a whole frame
      triangles: Math.round(bench.work[1] / gaps.length),
      strays: Object.fromEntries(Object.entries(strays).filter(([, n]) => n).map(([name, n]) => [name, r1(n / gaps.length)])), // a frame, while the layer was half drawn
      far: [tape.far.replace(/[^0-5+]/g, "").length, tape.far.split(".").length - 1], // frames a face of the far scenery was drawn in, and frames it was out of sight
      head: [Math.round(bench.turned), Math.round(bench.moved * 100)], // how far the visitor's own head turned (degrees) and moved (cm) from where the bench began: both small, or the view was not the step's
      ...(step[1].place !== undefined && { place: step[1].place, turn: step[1].turn }),
      ...(step[1].again ? { again: true } : (step[1].place !== undefined || step[1].home) && { view: true, level: step[1].level }), // a view the bench may look into again, or one it did
      ...(facts !== bench.said && bench.facts), // the layer, when it is not the step before's
    });
    bench.said = facts;
    bench.series.push([step[0], tape.gap, tape.script, tape.far, tape.gl, ...(bench.marks.length ? [bench.marks.join(" ")] : [])]);
  };
  // every texture of the demo's scenes, as the GPU reads it: "plain" without anisotropic filtering, "coarse"
  // from its smallest mip level alone (a flat colour: what all the scene's texture reads cost), null as made.
  // Sampler state only: no texture is uploaded again, and three.js knows the binding it is left with
  const scenes = new Set();
  const benchTextures = (mode) => {
    if (mode === bench.texels) return;
    bench.texels = mode;
    const filter = gl.getExtension("EXT_texture_filter_anisotropic");
    const most = renderer.capabilities.getMaxAnisotropy();
    const done = new Set();
    const each = (t) => {
      const made = t?.isTexture && !done.has(t) && !t.isCubeTexture && !t.isData3DTexture && !t.isDataArrayTexture && !t.isCompressedArrayTexture && !t.isRenderTargetTexture && !t.isDepthTexture && renderer.properties.get(t).__webglTexture;
      if (!made) return;
      done.add(t);
      renderer.state.bindTexture(gl.TEXTURE_2D, made);
      const mipped = t.generateMipmaps && t.minFilter !== LinearFilter && t.minFilter !== NearestFilter;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, mode === "coarse" && mipped ? Math.floor(Math.log2(Math.max(t.image?.width || 1, t.image?.height || 1))) : 0);
      if (filter) gl.texParameterf(gl.TEXTURE_2D, filter.TEXTURE_MAX_ANISOTROPY_EXT, mode ? 1 : Math.max(1, Math.min(t.anisotropy, most)));
    };
    for (const scene of scenes)
      scene.traverse((o) => {
        for (const m of [o.material].flat()) {
          for (const key in m) each(m[key]);
          for (const key in m?.uniforms) each(m.uniforms[key]?.value);
        }
      });
  };
  // what a step takes from the demo's scenes, put back before the next. `shadow` false: no mesh takes a
  // shadow (three.js hands a mesh's receiveShadow to its program as a uniform, so the lookups are skipped
  // and nothing is compiled). `solid`: nothing see-through is drawn (what blending over the picture costs).
  // `mirror` false: no material has an environment map, its own or the scene's; `relief` false: none a bump
  // or a normal map. A material that loses a map is another program, compiled in the frames the step leaves
  // out and kept for the next view (the tape's last row shows them)
  const taken = [];
  const benchTake = (cfg) => {
    for (const [o, key, was] of taken) o[key] = was;
    taken.length = 0;
    const take = (o, key, to) => {
      taken.push([o, key, o[key]]);
      o[key] = to;
    };
    const maps = [...(cfg.mirror === false ? ["envMap"] : []), ...(cfg.relief === false ? ["bumpMap", "normalMap"] : [])];
    if (cfg.shadow === false || cfg.solid || maps.length)
      for (const scene of scenes) {
        if (cfg.mirror === false && scene.environment) take(scene, "environment", null);
        scene.traverse((o) => {
          const materials = [o.material].flat().filter(Boolean);
          if (cfg.shadow === false && o.receiveShadow) take(o, "receiveShadow", false);
          if (cfg.solid && materials.some((m) => m.transparent)) take(o.layers, "mask", 0);
          for (const m of materials)
            for (const key of maps) {
              if (!m[key]) continue;
              take(m, key, null);
              m.version++; // another program now (as a material's needsUpdate does), and again when the map is put back
              taken.push([m, "needsUpdate", true]);
            }
        });
      }
  };
  const benchApply = (cfg) => {
    bench.cfg = cfg;
    setLayer({ ...layerOptions, antialias: cfg.antialias ?? options.smooth });
    const far = kit.scenery;
    if (far) [far.held, far.direct, far.cubed, far.rate, far.blank] = [cfg.far === false || cfg.far === "none", cfg.far === "eyes", cfg.far === "cube", typeof cfg.far === "number" ? cfg.far : 0, cfg.far === "none"];
    if (a.detail && cfg.level !== undefined) a.detail((detail = cfg.level));
    for (const name in a.levers) a.levers[name](cfg.lever === name); // after the level: a lever may undo a part of it
    benchTextures(cfg.texels ?? null);
    benchTake(cfg);
    // a place: stand at it facing the middle of them all, `turn` quarter turns on; any other step: back where the bench began
    const p = a.places?.[cfg.place];
    if (p) placeAt(p.x, p.z, Math.atan2(p.x - bench.mid[0], p.z - bench.mid[1]) + ((cfg.turn ?? 0) * Math.PI) / 2);
    else placeAt(...bench.home);
  };
  const benchSend = (partial) => {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const report = {
      id: bench.id,
      partial,
      ...sender(),
      gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      frameRate: session.frameRate ?? null,
      frameRates: session.supportedFrameRates ? [...session.supportedFrameRates] : null,
      native,
      foveation,
      floorKnown,
      swaps,
      seconds: Math.round(clock),
      can: { samples: gl.getParameter(gl.MAX_SAMPLES), anisotropy: renderer.capabilities.getMaxAnisotropy(), units: [gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS), gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS)], highp: gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? null, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length ?? null, features: session.enabledFeatures ? [...session.enabledFeatures] : null, extensions: (gl.getSupportedExtensions() ?? []).join(" ") },
      steps: bench.results,
    };
    console.info("VR bench", JSON.stringify(report));
    post(report);
    post({ id: bench.id, tag: partial ? "tape-partial" : "tape", rows: "name, gap ms, script ms, far scenery, uploads, frames a turn was made in", series: bench.series });
  };
  // a step's clock from now: its first frames settle, the rest count
  const benchArm = (time) => {
    const ms = bench.steps[bench.step]?.[1].ms ?? BENCH_STEP;
    tape.gap = tape.script = tape.far = tape.gl = "";
    bench.gaps.length = bench.script.length = bench.marks.length = bench.work[0] = bench.work[1] = bench.turned = bench.moved = bench.leg = 0;
    bench.facts = null;
    bench.from = time;
    bench.settle = ms[1];
    bench.until = time + ms[0];
    bench.again = false;
  };
  // the next step, or after the last one the results ahead of the visitor
  const benchNext = (time) => {
    if (bench.step < 0) {
      bench.id = Date.now().toString(36);
      bench.home = [head.x, head.z, yawOf(headQuat)];
      bench.own = [headLocal.clone(), headQuatLocal.clone()];
      const places = a.places ?? [];
      bench.mid = [places.reduce((p, q) => p + q.x, 0) / (places.length || 1), places.reduce((p, q) => p + q.z, 0) / (places.length || 1)];
    }
    benchDone();
    bench.step++;
    if (bench.steps[bench.step]?.[1].slowest) {
      // three of the views that ran late (3% of their frames or more), each again with one thing taken away at
      // a time: the latest at the lightest level, the latest at a level above it, then the next of each. A
      // headset that keeps time at the lightest level still says what the fuller ones spend theirs on
      const low = { ...bench.steps[bench.step][1], slowest: false };
      const late = bench.results.filter((r) => r.view && r.late >= 3).sort((x, y) => y.late - x.late);
      const [light, full] = [late.filter((r) => r.level === low.level), late.filter((r) => r.level !== low.level)];
      const views = [light[0], full[0], light[1], full[1], light[2]].filter(Boolean).slice(0, 3);
      bench.steps.splice(bench.step, 1, ...views.flatMap((v) => BENCH_WITHOUT.map(([what, change]) => [`${v.name}: ${what}`, { ...low, level: v.level, place: v.place, turn: v.turn, again: true, ...change, ms: BENCH_LESS }])));
    }
    while (bench.steps[bench.step]?.[1].far !== undefined && !kit.scenery) bench.step++; // no far scenery here: nothing of it to measure
    benchArm(time);
    const cfg = bench.steps[bench.step]?.[1];
    if (cfg) {
      // what the visitor reads meanwhile (the slowest views count as three, until they are known)
      const left = bench.steps.slice(bench.step).reduce((p, q) => p + (q[1].slowest ? 3 * BENCH_WITHOUT.length * BENCH_LESS[0] : (q[1].ms ?? BENCH_STEP)[0]), 0);
      bench.say = `Measuring ${bench.step + 1} of ${bench.steps.length}, ${Math.ceil(left / 1000)} s to go: ${bench.steps[bench.step][0]} · hold still`;
      if (cfg.antialias !== undefined && cfg.antialias !== layerOptions.antialias) benchSend(true); // before another layer is asked for
      benchApply(cfg);
    } else {
      benchApply({ level: ceiling });
      bench.panel = benchPanel();
      benchSend(false);
    }
  };
  // the results in two columns: a place's four views share a row (frames a second each way round, and the latest of them)
  const benchPanel = () => {
    const rows = [];
    for (const r of bench.results) {
      const view = r.view && r.place !== undefined;
      const views = view && rows.find((row) => row.place === r.place);
      if (views) {
        views.fps += ` · ${Math.round(r.fps)}`;
        views.late = Math.max(views.late, r.late);
      } else rows.push({ name: r.name, fps: view ? `${Math.round(r.fps)}` : `${r.fps}`, late: r.late, place: view ? r.place : undefined });
    }
    const [W, LINE, COLUMN] = [1536, 28, 768];
    const tall = Math.ceil(rows.length / 2);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = 136 + tall * LINE;
    const g = canvas.getContext("2d");
    g.fillStyle = "rgba(16,18,30,0.94)";
    roundRect(g, 0, 0, W, canvas.height, 32);
    g.fill();
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    g.font = font(600, 30);
    g.fillText("Measured and saved. You can leave VR now.", 32, 44);
    g.fillStyle = "#c9bfff";
    g.font = font(600, 20);
    for (const x of [0, COLUMN]) {
      g.fillText("STEP", x + 32, 96);
      g.fillText("FRAMES / S", x + 470, 96);
      g.fillText("LATE", x + 670, 96);
    }
    rows.forEach((r, i) => {
      const x = i < tall ? 0 : COLUMN;
      const y = 136 + (i < tall ? i : i - tall) * LINE;
      g.fillStyle = "#fff";
      g.font = font(500, 20);
      g.fillText(r.name, x + 32, y, 420);
      g.font = font(700, 20);
      g.fillText(r.fps, x + 470, y, 190);
      g.font = font(500, 19);
      g.fillStyle = r.late >= 3 ? "#ffb4a8" : "rgba(255,255,255,0.75)";
      g.fillText(`${r.late}%`, x + 670, y);
    });
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    redrawn.add(texture);
    const mesh = new Mesh(new PlaneGeometry(2.1, (2.1 * canvas.height) / W), new MeshBasicMaterial({ ...FLAT, map: texture }));
    mesh.renderOrder = 30;
    mesh.frustumCulled = false;
    const yaw = yawOf(headQuat);
    mesh.position.set(head.x - Math.sin(yaw) * 1.8, head.y, head.z - Math.cos(yaw) * 1.8);
    mesh.rotation.set(0, yaw, 0);
    world.add(mesh);
    return mesh;
  };
  // the log: the tape so far and where the head was, sent as one more record of this visit
  const logSend = (last) => {
    if (!tape.gap) return;
    post({ id: log.id, tag: `log${log.n++}${last ? "end" : ""}`, ...sender(), detail, frame: log.frame, rows: "gap ms, script ms, far scenery, uploads; pose: frame, x, z, heading and pitch in degrees, level; notes: frame, what", gap: tape.gap, script: tape.script, far: tape.far, gl: tape.gl, pose: log.pose.join(";"), notes: [...log.notes] });
    log.frame += tape.gap.length;
    tape.gap = tape.script = tape.far = tape.gl = "";
    log.pose.length = log.notes.length = 0;
  };

  // everything of the overlay once, hidden parts too: the menu, the guide and the labels then open without a stall
  const primeOverlay = () => {
    const shown = guide.mesh.visible;
    guide.update(true, down, sticks, options.steer, a.detail ? LEVELS.findIndex(([, k]) => k === ceiling) + 1 : 0); // its picture, drawn now
    guide.mesh.visible = shown;
    const hidden = [];
    overlay.traverse((o) => {
      if (!o.visible) hidden.push(o);
      o.visible = true;
    });
    renderer.render(overlay, cams[0]);
    renderer.render(veilScene, flatCam);
    for (const o of hidden) o.visible = false;
  };

  let tint = 0x0c0d14;
  let primed = 0; // prime steps drawn so far (the overlay's own, then the adapter's); -1: done
  let primedFor; // the kind of layer those steps are drawn into: multisampled (true) or plain
  const primedKinds = new Set(); // each kind that everything has been drawn into once
  let loadingNow = false; // the last frame was a loading frame (opening, or priming a kind of layer)
  let frameGap = 0; // ms from the frame before to this one (the tape's first row)
  const draw = (time, frame) => {
    const pose = frame.getViewerPose(space);
    if (!pose) return;
    layer = session.renderState.baseLayer ?? layer; // a layer just asked for is drawn into from the session's next frame
    renderer.setRenderTargetFramebuffer(out, layer.framebuffer); // the layer's framebuffer for this frame
    const multisampled = layer.antialias === true; // as the browser made the layer, whatever was asked for
    if (multisampled !== primedFor) {
      // A kind of layer's first frame. A GPU makes its pipelines for a target's formats and sample count, so
      // what was primed for a plain layer would be made again, mid-frame, at its first use in a multisampled
      // one (a stall of seconds for a whole scene): prime again behind the loading frame, once for each kind.
      primedFor = multisampled;
      primed = primedKinds.has(multisampled) ? -1 : 0;
      if (globalThis.SKILLBAY_XR_HOOKS !== false && bench) bench.again = primed === 0 && bench.step >= 0;
    }
    if (!startedAt) startedAt = performance.now();
    const dt = last ? Math.min(0.1, (time - last) / 1000) : 1 / 72;
    const gap = (frameGap = last ? time - last : 0);
    pace(time);
    last = time;
    clock += dt;
    renderer.info.reset?.();
    const p = pose.transform.position;
    const o = pose.transform.orientation;
    headLocal.set(p.x, p.y, p.z);
    headQuatLocal.set(o.x, o.y, o.z, o.w);
    if (!placed) {
      placed = true;
      const b = a.body();
      rig.floor = b.floor ?? 0;
      if (options.seated) rig.lift = Math.max(0, 1.6 - headLocal.y);
      updateHead();
      placeAt(b.x, b.z, b.yaw);
      menu.handleYaw = front = yawOf(headQuatLocal);
    }
    updateHead();
    input(dt);
    const ground = a.floorAt?.(head.x, head.z);
    if (ground != null && ground !== rig.floor) {
      const gap = ground - rig.floor;
      rig.floor += Math.abs(gap) < 0.005 * rig.scale ? gap : gap * Math.min(1, dt * 10);
      updateHead();
    }
    aimAll(frame, dt);
    if (ended) return; // the input ended the session (some browsers end it at once)
    // a jump: the view dims, the visitor moves, the view comes back
    if (pendingJump) {
      pendingJump.t += dt;
      fadeTo = 1;
      if (pendingJump.t > 0.12) {
        placeAt(pendingJump.x, pendingJump.z, pendingJump.yaw ?? yawOf(headQuat));
        pendingJump = null;
      }
    } else fadeTo = a.inWall?.(head.x, head.z) ? 0.85 : 0;
    fade += (fadeTo - fade) * Math.min(1, dt * (fadeTo > fade ? 14 : 8));
    const comfort = options.comfort && (moving || rideNow.speed > 3 * rig.scale || clock - turnedAt < 0.25) ? 0.55 : 0;
    veil.uniforms.vignette.value += (comfort - veil.uniforms.vignette.value) * Math.min(1, dt * 10);
    veil.uniforms.fade.value = fade;
    menu.follow(headLocal, yawOf(headQuatLocal), dt);
    guide.place(headLocal, menu.handleYaw);
    // behind the plain first frame (at most six seconds) the scene's programs compile for the layer, then
    // everything is drawn once (prime), so that nothing is compiled or uploaded while the visitor walks
    if (!warming) warming = Promise.race([Promise.resolve(a.warm?.(out)), new Promise((r) => setTimeout(r, 6000))]).catch(() => {}).then(() => (warming = true));
    const priming = warming === true && primed >= 0;
    const loading = clock < LOADING || warming !== true || priming;
    // the scene is up: the note (if any), then how to move, for a few seconds from now
    if (loadingNow && !loading && intro.since === null && intro.until > 0) [intro.since, intro.until] = [clock, clock + (a.note ? 11 : 7)];
    if (loadingNow && !loading) intervals.length = windowStart = calm = 0; // frames behind the loading frame say nothing of the scene's
    loadingNow = loading;
    let cfg = null;
    if (globalThis.SKILLBAY_XR_HOOKS !== false && bench && !loading && !bench.panel) {
      // the bench: a few seconds a step, the first of them to settle, then every frame's gap and script time
      if (bench.again) benchArm(time); // a layer was primed in the middle of the step
      if (bench.step < 0 || time >= bench.until) benchNext(time);
      if (!bench.panel) cfg = bench.cfg;
      bench.measuring = Boolean(cfg && bench.facts);
      if (bench.measuring) {
        bench.gaps.push(gap);
        bench.turned = Math.max(bench.turned, (headQuatLocal.angleTo(bench.own[1]) * 180) / Math.PI);
        bench.moved = Math.max(bench.moved, headLocal.distanceTo(bench.own[0]));
      }
      if (cfg?.spin && Math.floor((time - bench.from) / 300) > bench.leg) {
        // a turn all the way round, a twelfth every 300 ms: what comes into view with each
        bench.leg++;
        if (bench.measuring) bench.marks.push(bench.gaps.length - 1);
        turn(TURN);
      } else if (cfg?.walk) {
        // forth and back along where the bench began to face, a second each way, with the walk's own vignette
        const way = (Math.floor((time - bench.from) / 1000) % 2 ? 1 : -1) * WALK * dt;
        step(Math.sin(bench.home[2]) * way, Math.cos(bench.home[2]) * way);
        turnedAt = clock;
      }
    }
    const plain = loading || cfg?.empty;
    // a ride: the page's frame first (the vehicle moves), then the seat goes where its eye went, so the eyes
    // are placed from this frame's vehicle and a cockpit or the hands keep still in front of them
    let rode = false;
    if (a.ride) {
      if (!plain && !cfg?.frozen) {
        pageLoop?.step(performance.now());
        rode = true;
      }
      ridePlace(dt);
    }
    // the first seconds: how to move and where the menu is, a little below the eyes ahead
    if (intro.until > clock || flashed.until > clock || cfg || loading) {
      const yaw = yawOf(headQuat);
      const text = flashed.until > clock && !loading
        ? flashed.text
        : loading
        ? primedKinds.size ? "One moment: making this quality level ready…" : `Opening ${a.title ?? "the scene"}…`
        : cfg
          ? bench.say
        : a.note && clock < intro.since + 4
          ? a.note
        : a.hint
          ? a.hint
        : keyMap
          ? `The gamepad plays the game as on the page${keyMap.rstick ? "" : " · the right stick turns you"} · tap View for the menu, hold it to leave`
        : a.ride
          ? "You ride along: look around · the right stick turns you · Y for the menu"
        : padCount[1]
        ? "Left stick walks · right stick turns · look down for the gamepad guide"
        : padCount[0]
          ? "Left stick walks · right stick turns · hold the trigger and point to walk · Y for the menu"
          : `Pinch, hold and point to walk · the purple dot by your hip is the menu${a.detail ? ", 1 2 3 beside it quality" : ""}`;
      intro.label.show(text, head.x - Math.sin(yaw) * 1.6 * rig.scale, head.y - 0.25 * rig.scale, head.z - Math.cos(yaw) * 1.6 * rig.scale);
    } else intro.label.show("");
    attached.matrix.copy(rigM);
    attached.matrixWorldNeedsUpdate = true;

    // the centre camera: the head with the left eye's lens, for culling and picking in update();
    // `both`: the head with a lens that holds both eyes' views and a margin for the eyes' offset
    const views = pose.views;
    center.matrix.compose(headLocal, headQuatLocal, ONE).premultiply(rigM);
    center.matrix.decompose(center.position, center.quaternion, center.scale);
    center.updateMatrixWorld(true);
    setLens(center, views[0].projectionMatrix);
    let [l, r, t, b] = [9, -9, -9, 9];
    eyes.length = 0;
    for (let i = 0; i < views.length; i++) {
      const m = views[i].projectionMatrix;
      l = Math.min(l, (m[8] - 1) / m[0]);
      r = Math.max(r, (m[8] + 1) / m[0]);
      t = Math.max(t, (m[9] + 1) / m[5]);
      b = Math.min(b, (m[9] - 1) / m[5]);
      // each eye's camera, made before update(): what an eye needs drawn off the layer (a mirror's view) is drawn there
      const vp = layer.getViewport(views[i]);
      const cam = cams[i] ?? (cams[i] = new PerspectiveCamera());
      tmpM.fromArray(views[i].transform.matrix);
      cam.matrix.multiplyMatrices(rigM, tmpM);
      cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
      cam.updateMatrixWorld(true);
      setLens(cam, m, vp?.width ? vp.width / vp.height : 1);
      cam.userData.viewport = vp;
      if (vp?.width && !(cfg?.eyes <= eyes.length)) eyes.push(cam);
    }
    if (globalThis.SKILLBAY_XR_HOOKS !== false && (bench || log) && !lenses) lenses = views.map((v) => lensOf(v, pose.transform)); // once: a headset's lenses stay
    both.position.copy(center.position);
    both.quaternion.copy(center.quaternion);
    both.updateMatrixWorld(true);
    const n = center.near;
    both.projectionMatrix.makePerspective((l - 0.1) * n, (r + 0.1) * n, (t + 0.06) * n, (b - 0.06) * n, n, center.far);
    both.projectionMatrixInverse.copy(both.projectionMatrix).invert();
    // the symmetric lens that holds the same view, for code that reads a camera's fov, aspect, near and far (a
    // mirror's camera made from it); the matrix above stays the one drawn with
    both.fov = (2 * Math.atan(Math.max(t + 0.06, 0.06 - b)) * 180) / Math.PI;
    both.aspect = Math.max(r + 0.1, 0.1 - l) / Math.max(t + 0.06, 0.06 - b);
    both.near = n;
    both.far = center.far;
    // an eye's size in the layer's pixels (a foveated view is larger than the pixels that hold it), in its shape
    const vp0 = cams[0].userData.viewport;
    if (vp0?.width) {
      const area = Math.min(vp0.width * vp0.height, (layer.framebufferWidth * layer.framebufferHeight) / views.length);
      const aspect = vp0.width / vp0.height;
      size[0] = Math.round(Math.sqrt(area * aspect));
      size[1] = Math.round(Math.sqrt(area / aspect));
      view.focal = (vp0.height / 2) * views[0].projectionMatrix[5];
    }
    view.yaw = yawOf(headQuat);
    let unflat = null;
    if (globalThis.SKILLBAY_XR_HOOKS !== false && cfg) {
      // the bench: the demo's scenes are noted as they are drawn (their textures: benchTextures), and a step
      // can draw every one of them with one unlit material (its triangles and draw calls without their
      // shading) or one plain lit one (the scene's lights and shadows on a surface with nothing else to it)
      const kept = renderer.render;
      renderer.render = function (scene, camera) {
        if (scene === overlay || scene === veilScene || !scene.isScene) return kept.call(renderer, scene, camera);
        scenes.add(scene);
        if (!cfg.flat) return kept.call(renderer, scene, camera);
        const material = scene.overrideMaterial;
        scene.overrideMaterial = cfg.flat === "lit" ? litMaterial : flatMaterial;
        try {
          kept.call(renderer, scene, camera);
        } finally {
          scene.overrideMaterial = material;
        }
      };
      unflat = () => (renderer.render = kept);
    }
    const auto = renderer.autoClear;
    try {
      // the runtime's own canvases that changed, then everything of the demo's that is not the layer
      // (update()): all before the layer is touched (see drawEye, above)
      if (redrawn.size) {
        for (const texture of redrawn) renderer.initTexture(texture);
        redrawn.clear();
      }
      if (kit.narrowed) kit.narrowed.asked = false; // what open() goes by is asked in this frame's update(), or not at all
      if (!plain && !cfg?.frozen) {
        if (!rode) pageLoop?.step(performance.now());
        a.update?.(dt, view);
      }

      out.viewport.set(0, 0, layer.framebufferWidth, layer.framebufferHeight);
      renderer.setRenderTarget(out);
      renderer.getClearColor(keptColor);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(pageClear && alpha === 1 && !plain ? keptColor : tint, 1);
      renderer.clear();
      renderer.setClearColor(keptColor, alpha);
      renderer.autoClear = false; // a clear inside one eye would wipe the other
      if (globalThis.SKILLBAY_XR_HOOKS !== false && cfg && !bench.facts && time - bench.from > bench.settle) {
        for (const name in strays) strays[name] = 0;
        bench.facts = { layer: [layer.framebufferWidth, layer.framebufferHeight], viewport: vp0 ? [vp0.width, vp0.height] : null, samples: gl.getParameter(gl.SAMPLES), antialias: layer.antialias ?? null };
      }
      if (priming) {
        // a step a frame into one pixel of the layer itself: its formats and sample count, so what is made
        // here is what the eyes use. A step that fails ends priming: the scene still opens
        out.viewport.set(0, 0, 1, 1);
        renderer.setRenderTarget(out);
        try {
          if (!primed) primeOverlay();
          primed = primed ? (a.prime(primed - 1, out, kit, view) ? primed + 1 : -1) : a.prime ? 1 : -1;
        } catch (error) {
          console.warn("VR prime failed:", error);
          primed = -1;
        }
        if (primed < 0) primedKinds.add(primedFor);
      }
      const veiled = veil.uniforms.vignette.value + veil.uniforms.fade.value > 0.01;
      const k = (globalThis.SKILLBAY_XR_HOOKS !== false && cfg?.shrink) || 1;
      const split = globalThis.SKILLBAY_XR_HOOKS !== false && cfg?.split;
      inLayer = !loading;
      for (let i = 0; i < cams.length && i < views.length; i++) {
        const cam = cams[i];
        const vp = cam.userData.viewport;
        if (!vp?.width) continue;
        out.viewport.set(vp.x + (vp.width * (1 - k)) / 2, vp.y + (vp.height * (1 - k)) / 2, vp.width * k, vp.height * k);
        renderer.setRenderTarget(out);
        if (!plain && eyes.includes(cam)) {
          a.drawEye(cam, out, i, kit, size);
          renderer.setRenderTarget(out);
          if (split) gl.flush();
        }
        renderer.render(overlay, cam);
        if (veiled) renderer.render(veilScene, flatCam);
        if (split && !i) gl.flush();
      }
    } finally {
      inLayer = false;
      renderer.autoClear = auto;
      unflat?.();
    }
    renderer.setRenderTarget(null);
    if (globalThis.SKILLBAY_XR_HOOKS !== false && bench?.measuring) {
      bench.work[0] += renderer.info.render.calls;
      bench.work[1] += renderer.info.render.triangles;
    }
    frames++;
  };
  let failures = 0;
  let reason = "";
  const quit = (why) => {
    reason ||= why;
    session.end().catch(() => {});
  };
  const onFrame = (time, frame) => {
    if (ended) return;
    session.requestAnimationFrame(onFrame);
    try {
      const t0 = globalThis.SKILLBAY_XR_HOOKS !== false && STATS ? performance.now() : 0;
      asked = 0;
      draw(time, frame);
      failures = 0;
      if (globalThis.SKILLBAY_XR_HOOKS !== false && STATS) {
        const ms = performance.now() - t0;
        scriptMs += (ms - scriptMs) * 0.1;
        if (bench?.measuring) bench.script.push(ms);
        if (tape) {
          // a character in each row of the tape for this frame (the bench: while a step's frames count; the log: once the scene shows)
          const far = kit.scenery;
          const faces = far ? far.drawn - tape.faces : 0;
          tape.faces = far?.drawn ?? 0;
          if (bench ? bench.measuring : !loadingNow) {
            tape.gap += code(frameGap);
            tape.script += code(ms);
            tape.far += faces > 1 ? "+" : faces ? far.face : far?.unseen ? "." : "-";
            tape.gl += code(asked);
            if (log) {
              if (!((log.frame + tape.gap.length) % 10)) {
                const ahead = v1.set(0, 0, -1).applyQuaternion(headQuat);
                log.pose.push(`${log.frame + tape.gap.length},${head.x.toFixed(1)},${head.z.toFixed(1)},${Math.round((Math.atan2(-ahead.x, -ahead.z) * 180) / Math.PI)},${Math.round((Math.asin(Math.max(-1, Math.min(1, ahead.y))) * 180) / Math.PI)},${detail}`);
              }
              if (clock > log.next) {
                log.next = clock + 30;
                logSend(false);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error("VR frame failed:", error);
      note(`error ${error?.message ?? error}`);
      // a frame that keeps failing shows nothing: leave, and say why on the page
      if (++failures === 10) quit(`a frame failed (${error?.message ?? error})`);
    }
  };
  // the GPU gave up (out of memory): the session cannot draw again
  const lost = () => quit("the headset's graphics memory ran out");
  renderer.domElement.addEventListener("webglcontextlost", lost);

  // -------------------- begin and end
  let ended = false;
  const stop = () => {
    if (ended) return;
    ended = true;
    session.removeEventListener("selectstart", onStart);
    session.removeEventListener("selectend", onEnd);
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    renderer.setRenderTarget(null);
    veil.dispose();
    tri.dispose();
    menu.dispose();
    guide.dispose();
    intro.label.dispose();
    redrawn.clear();
    for (const name in unwatched) {
      if (unwatched[name]) gl[name] = unwatched[name];
      else delete gl[name];
    }
    overlay.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    current = null;
    if (globalThis.SKILLBAY_XR_HOOKS !== false && bench) {
      if (!bench.panel && bench.step >= 0) {
        // left before the last step: what was measured is still sent
        benchDone();
        benchSend(true);
      }
      benchTextures(null); // the page's textures, shadows and see-through things as they were made
      benchTake({});
      flatMaterial.dispose();
      litMaterial.dispose();
    }
    if (globalThis.SKILLBAY_XR_HOOKS !== false && log) logSend(true);
    const seconds = startedAt ? (performance.now() - startedAt) / 1000 : 0;
    const summary = { frames, seconds, fps: seconds ? Math.round(frames / seconds) : 0, detail, eye: [...size], framebuffer: [layer.framebufferWidth, layer.framebufferHeight], native, frameRate: session.frameRate, reason, stats: STATS, ...(globalThis.SKILLBAY_XR_HOOKS !== false && bench && { bench: bench.results.map((r) => `${r.name} ${r.fps} fps (longest ${r.gap[2]} ms, script ${r.script[0]} ms)`) }), ...(globalThis.SKILLBAY_XR_HOOKS !== false && log && { log: log.n }) };
    console.info("VR session", summary);
    try {
      pageLoop?.stop(); // the window's frames run the page again
      if (keyMap) playKeys(true); // no key stays down on the page
      for (const name in a.levers) a.levers[name](false);
      a.detail?.(1); // the page draws at the full level
      view.yaw = yawOf(headQuat);
      a.end?.(view);
    } finally {
      onDone?.(summary);
    }
  };
  session.addEventListener("end", stop);
  current = {
    end: () => session.end(),
    ...(globalThis.SKILLBAY_XR_HOOKS !== false && {
      stats: () => ({
        active: !ended,
        open: warming === true && primed < 0 && clock >= LOADING, // past the loading frames: the scene shows
        primed,
        primedKinds: primedKinds.size,
        scenery: kit.scenery && { drawn: kit.scenery.drawn, face: kit.scenery.face, unseen: kit.scenery.unseen },
        strays: { ...strays },
        floorKnown,
        native,
        foveation,
        layerScale,
        smooth: layerOptions.antialias,
        swaps,
        edgesNext,
        flash: flashed.until > clock ? flashed.text : "",
        detail,
        eye: [...size],
        framebuffer: [layer.framebufferWidth, layer.framebufferHeight],
        expectedMs: expected,
        slowShare,
        frames,
        rig: { ...rig },
        head: head.toArray(),
        quaternion: headQuat.toArray(),
        yaw: yawOf(headQuat),
        seated: options.seated,
        glide: options.glide,
        comfort: options.comfort,
        steer: options.steer,
        front,
        guide: guide.mesh.visible,
        menuOpen: menu.open,
        menuItems: menu.items.map((b) => b.label),
        pads: [...[...session.inputSources].filter((s) => s.gamepad).map((s) => `xr-${s.handedness}`), ...[...(navigator.getGamepads?.() ?? [])].filter((g) => g && g.connected !== false && g.mapping === "standard").map((g) => `pad-${g.index}`)],
        inputs: [...session.inputSources].map((s) => `${s.handedness}:${s.targetRayMode}${s.gamepad ? ":gamepad" : ""}`),
        lastAction,
        fade,
        vignette: veil.uniforms.vignette.value,
      }),
      /** Test hooks: press a menu entry by label, or jump to a point. */
      press: (text) => {
        const i = menu.items.findIndex((b) => b.label === text);
        if (i >= 0) menu.press(i);
        return i >= 0;
      },
      jump: (x, z, yaw) => jump(x, z, yaw ?? null),
      /** Test hook: take the first seconds' hint away now. */
      quiet: () => (intro.until = 0),
    }),
  };
  kit.narrowed = null;
  a.start?.(kit);
  a.detail?.(detail); // again, now that the demo has made what its level applies to
  session.requestAnimationFrame(onFrame);
  return current;
}

/**
 * Helpers handed to the adapter. lens(dst, src, near, far): `dst` takes `src`'s
 * place, turn and lens (with its own clip planes when given).
 * far(renderer, scene, near, far, size): far scenery (a city, hills, sky).
 * At `.detail` 1 each eye draws it itself: `.draw(camera)` renders it into the
 * eye (before the near scene) and clears the depth. Below 1 it is drawn into a
 * cube around the head (linear HDR, 4× MSAA; its faces `size` across at 0.75
 * and above and at 0, a quarter less for each quarter below) that the eyes use
 * as the scene's background (`.texture`, tone mapped like the rest), and only
 * the cube's faces the eyes can see are drawn: one a frame (at `.detail` 0 one
 * every other frame), the most seen and the longest unseen first, so what
 * moves out there (traffic) keeps moving where the eyes are and nothing is
 * drawn behind the head. A cube that is new, of another size or out of date
 * (the level was 1) is drawn a face a frame, never six in one, and until all
 * six are in, `.texture` is null and `.draw()` goes on drawing: an eye sets
 * the one and calls the other whatever the level. `.step(camera, focal)` once
 * a frame with the head's camera in the scenery's space (a lens that holds
 * both eyes; a bare position counts every face as seen) and the view's
 * `focal`: 0 when the scenery is not drawn this frame (what moves in it need
 * not be worked out), else the pixels a metre spans one metre away in what
 * draws it (a cube face, or the eyes): what to size its small moving things
 * by. Where the demo narrows its rooms by sight lines (narrow(), below) and
 * none inside the lens reaches the open air (open()), the scenery cannot be
 * seen: no eye draws it, and of the cube a face is drawn only when the head
 * has gone about a metre from where that face was drawn, so the first window
 * to come into view shows scenery that is near enough right and is drawn
 * anew in that frame. The cube stays the background meanwhile: should a
 * sight line be missed, the window shows the scenery as it last was.
 * `.prime(position)` as a prime() step (all it can draw,
 * once); `.dispose()` on leaving.
 * rooms(renderer, scene, groups, i): a prime() step for a scene kept in
 * groups that are shown and hidden (rooms): group `i` alone, drawn from above
 * with everything of it in view and the far scenery's cube behind it; after
 * the last, each group as it was shown before, and false.
 * narrow(gates, id, x, z, list): `list` (the rooms a scene would draw from
 * room `id`) cut down to the ones sight() reaches from (x, z): the same array
 * until the head has moved 2 cm or `list` is another, so a frame makes nothing.
 * open(camera): after narrow() in the same frame, whether a sight line inside
 * `camera`'s lens (the head's, holding both eyes) reaches the room "out", the
 * open air: the gates must lead to it wherever the far scenery can be seen
 * (outer glass; a room under the open air, such as a balcony, by a gate
 * without ends). True when narrow() was not asked this frame, and when the
 * lens looks so steeply up or down that it holds every way round. far() asks
 * it: a demo only has to call narrow().
 * sight(gates, id, x, z, out, wedge): for a plan of rooms joined by openings,
 * the rooms a sight line from (x, z) in room `id` reaches, as a Set (`out`,
 * reused when given): rooms it does not hold cannot be seen and need not be
 * drawn. `wedge` ([x, z, x, z], two directions, the second to the right of
 * the first by less than half a turn): only sight lines between them count.
 * A gate is [[x, z], [x, z], room, room, brings, walked]: an opening's two
 * ends in plan and the rooms either side of it (glass counts: it is seen
 * through). Each is taken 0.1 m wider at both ends, for the two eyes and for
 * casings. `walked`: within half a metre of it the room beyond counts as
 * stood in (a doorway is crossed). `brings`: the gate is not an opening but a
 * thing standing in `room` that another room draws (an open door's leaf):
 * seen, that room is drawn too. A gate without ends ([0, 0, room, room,
 * brings]) is seen from anywhere in `room`: a plan has no opening for the sky
 * over a terrace or for a facade seen from outside, so a room under the open
 * air brings "out" this way. Rooms are convex; one that is not (the open air)
 * only makes the answer larger, never smaller, and so does a walk cut short
 * (nine gates deep): it counts the open air as reached.
 */
const kit = {
  lens(dst, src, near, far) {
    dst.position.copy(src.position);
    dst.quaternion.copy(src.quaternion);
    dst.scale.set(1, 1, 1);
    dst.projectionMatrix.copy(src.projectionMatrix);
    if (near !== undefined) {
      const e = dst.projectionMatrix.elements;
      e[10] = -(far + near) / (far - near);
      e[14] = (-2 * far * near) / (far - near);
    }
    dst.projectionMatrixInverse.copy(dst.projectionMatrix).invert();
    if ("fov" in dst) dst.fov = src.fov;
    dst.updateMatrixWorld(true);
  },
  rooms(renderer, scene, groups, i) {
    if (!i) kit.shown = groups.map((g) => g.visible);
    groups.forEach((g, k) => (g.visible = i < groups.length ? k === i : kit.shown[k]));
    if (i >= groups.length) return false;
    const box = new Box3().setFromObject(groups[i]);
    if (box.isEmpty()) return true;
    const c = box.getCenter(new Vector3());
    const r = box.getSize(new Vector3()).length() / 2 + 1;
    const above = new OrthographicCamera(-r, r, r, -r, 0.1, 2 * r + 2);
    above.position.set(c.x, c.y + r + 1, c.z);
    above.rotation.x = -Math.PI / 2;
    above.updateMatrixWorld(true);
    const behind = scene.background;
    scene.background = kit.scenery?.cubeTexture ?? behind; // with the far scenery's cube behind it, as an eye draws it below level 1
    renderer.render(scene, above);
    scene.background = behind;
    return true;
  },
  narrow(gates, id, x, z, list) {
    const n = (kit.narrowed ??= { set: new Set(), lens: new Set(), wedge: [0, 0, 0, 0], was: [NaN, 0, 0, 0, 0], open: true });
    if (n.gates !== gates || n.list !== list || n.id !== id || Math.abs(x - n.x) + Math.abs(z - n.z) >= 0.02) {
      kit.sight((n.gates = gates), (n.id = id), (n.x = x), (n.z = z), n.set);
      n.out = (n.list = list).filter((room) => n.set.has(room));
      n.was[0] = NaN; // open() works its answer out again
    }
    n.asked = true;
    return n.out;
  },
  open(camera) {
    const n = kit.narrowed;
    if (!n?.asked) return true; // narrow() was not asked this frame: nothing is known
    if (!n.set.has("out")) return false; // no sight line reaches it, whichever way the head turns
    // the lens's four corner rays flattened onto the plan: the wedge they span, a little wider
    const m = camera.projectionMatrix.elements;
    const e = camera.matrixWorld.elements;
    let [fx, fz] = [-e[8], -e[10]];
    const flat = Math.hypot(fx, fz);
    let [lo, hi] = [0, 0];
    let wide = flat < 0.3; // looking steeply up or down: the lens holds every way round
    for (let i = 0; i < 4 && !wide; i++) {
      const tx = (m[8] + (i & 1 ? 1 : -1)) / m[0];
      const ty = (m[9] + (i & 2 ? 1 : -1)) / m[5];
      const dx = e[0] * tx + e[4] * ty - e[8];
      const dz = e[2] * tx + e[6] * ty - e[10];
      const along = dx * fx + dz * fz;
      if (along <= 0) wide = true; // a corner ray points behind the head
      const angle = Math.atan2(fx * dz - fz * dx, along);
      lo = Math.min(lo, angle);
      hi = Math.max(hi, angle);
    }
    if (wide || hi - lo > 2.7) return (n.was[0] = NaN), (n.open = true); // no wedge to speak of: the open air is in sight (the set has it)
    // the same answer until the wedge has turned or changed by more than its own margin allows for
    const yaw = Math.atan2(fx, fz);
    const turned = Math.abs(Math.atan2(Math.sin(yaw - n.was[0]), Math.cos(yaw - n.was[0])));
    if (turned < 0.02 && Math.abs(lo - n.was[1]) < 0.02 && Math.abs(hi - n.was[2]) < 0.02 && n.was[3] === n.x && n.was[4] === n.z) return n.open;
    [n.was[0], n.was[1], n.was[2], n.was[3], n.was[4]] = [yaw, lo, hi, n.x, n.z];
    fx /= flat;
    fz /= flat;
    const MARGIN = 0.1; // radians either side: the turn and change let pass above, and the eyes' own offset
    const [c0, s0, c1, s1] = [Math.cos(lo - MARGIN), Math.sin(lo - MARGIN), Math.cos(hi + MARGIN), Math.sin(hi + MARGIN)];
    [n.wedge[0], n.wedge[1], n.wedge[2], n.wedge[3]] = [fx * c0 - fz * s0, fz * c0 + fx * s0, fx * c1 - fz * s1, fz * c1 + fx * s1];
    return (n.open = kit.sight(n.gates, n.id, n.x, n.z, n.lens, n.wedge).has("out"));
  },
  sight(gates, id, x, z, out = new Set(), wedge = null) {
    out.clear();
    const go = (room, w, from, depth) => {
      out.add(room);
      if (depth > 8) {
        out.add("out"); // cut short: what lies beyond is not known to be out of sight
        return;
      }
      for (const g of gates) {
        if (g === from || (g[2] !== room && g[3] !== room)) continue;
        const next = g[4] ?? (g[2] === room ? g[3] : g[2]);
        if (!g[0]) {
          out.add(next); // without ends: seen from anywhere in the room, whichever way
          continue;
        }
        const dx = g[1][0] - g[0][0];
        const dz = g[1][1] - g[0][1];
        const len = Math.hypot(dx, dz);
        const ax = g[0][0] - (dx / len) * 0.1 - x;
        const az = g[0][1] - (dz / len) * 0.1 - z;
        const bx = g[1][0] + (dx / len) * 0.1 - x;
        const bz = g[1][1] + (dz / len) * 0.1 - z;
        if (!depth && g[5]) {
          // in a doorway (half a metre either side): the room beyond counts as stood in
          const t = ((x - g[0][0]) * dx + (z - g[0][1]) * dz) / len;
          if (Math.abs((x - g[0][0]) * dz - (z - g[0][1]) * dx) / len < 0.5 && t > -0.5 && t < len + 0.5) {
            go(next, w, g, 1);
            continue;
          }
        }
        // the part of the gate inside the wedge so far: the wedge's two edges cut the segment a..b
        let t0 = 0;
        let t1 = 1;
        if (w)
          for (let k = 0; k < 2; k++) {
            const c0 = k ? ax * w[3] - az * w[2] : w[0] * az - w[1] * ax;
            const c1 = k ? bx * w[3] - bz * w[2] : w[0] * bz - w[1] * bx;
            if (c0 < 0 && c1 < 0) t1 = -1;
            else if (c0 < 0) t0 = Math.max(t0, c0 / (c0 - c1));
            else if (c1 < 0) t1 = Math.min(t1, c0 / (c0 - c1));
          }
        if (t1 - t0 < 1e-6) continue;
        if (g[4]) {
          out.add(next);
          continue;
        }
        const p = [ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1];
        const turn = p[0] * p[3] - p[1] * p[2];
        if (turn < 0) [p[0], p[1], p[2], p[3]] = [p[2], p[3], p[0], p[1]];
        if (Math.abs(turn) > 1e-9) go(next, p, g, depth + 1);
      }
    };
    go(id, wedge, null, 0);
    return out;
  },
  far(renderer, scenery, near, far, size = 1280) {
    const options = { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
    let cube = null;
    // a face is drawn here, multisampled, and copied into the cube; nothing reads its depth, so that is not resolved
    const face = new WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples: 4, resolveDepthBuffer: false, storeMultisampledDepthBuffer: false });
    const eyes = new CubeCamera(near, far, null);
    eyes.coordinateSystem = renderer.coordinateSystem;
    eyes.updateCoordinateSystem();
    eyes.updateMatrixWorld(true);
    const axes = eyes.children.map((c) => c.getWorldDirection(new Vector3()));
    const copy = new ShaderMaterial({
      uniforms: { map: { value: face.texture } },
      vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }",
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), copy);
    quad.frustumCulled = false;
    const quadCam = new OrthographicCamera();
    const GRID = 7; // rays across the lens, edges included: the faces they land on are the faces seen
    const seen = new Float32Array(6);
    const was = new Uint8Array(6);
    const owed = new Float32Array(6); // how far behind a face is: its share of the view, each frame since it was drawn
    const have = new Uint8Array(6); // the faces drawn since the cube was made or went out of date,
    let ready = 0; // and how many: with all six in the cube shows; until then the eyes draw the scenery themselves
    const from = new Float32Array(18); // where the head was when each face was drawn
    const ray = new Vector3();
    let due = 0;
    const stale = () => {
      ready = 0;
      have.fill(0);
    };
    const drawFace = (f) => {
      const auto = renderer.autoClear;
      renderer.autoClear = true; // each pass starts from a clear: nothing of the last one is loaded
      renderer.setRenderTarget(face);
      renderer.render(scenery, eyes.children[f]);
      renderer.setRenderTarget(cube, f);
      renderer.render(quad, quadCam);
      renderer.autoClear = auto;
      owed[f] = 0;
      if (!have[f]) ready++;
      have[f] = 1;
      eyes.position.toArray(from, f * 3);
      self.drawn++;
      self.face = f;
    };
    const self = {
      get texture() {
        return (self.detail < 1 || self.cubed) && !self.direct && !self.blank && ready > 5 ? cube.texture : null;
      },
      /** The cube whatever the level, for priming what draws it (rooms(), above). */
      get cubeTexture() {
        return cube?.texture ?? null;
      },
      detail: 1,
      drawn: 0, // faces drawn so far, and the last of them (the tape of ?vr-bench and ?vr-log: what a frame did)
      face: -1,
      unseen: false, // the last step() found none of it in sight
      // the bench's switches: no step() draws, each eye draws it at any level, a cube at the full level too, so
      // many faces a frame, nothing of it shows at all
      held: false,
      direct: false,
      cubed: false,
      rate: 0,
      blank: false,
      /** In the eye's target, before the near scene: the scenery with the eye's camera, when the cube is not what shows. */
      draw(camera) {
        if (self.texture || self.unseen || self.blank) return;
        renderer.render(scenery, camera);
        renderer.clearDepth();
      },
      step(view, focal = size / 2) {
        if (self.held) return (self.unseen = false), 0; // the bench: what the scenery's own drawing costs
        const camera = view?.isCamera ? view : null;
        // None of it in sight (kit.open: the demo narrows its rooms by sight lines, and none inside the lens
        // reaches the open air): no eye draws it, and of the cube a face is drawn only to keep up with the
        // head (below)
        const hidden = self.unseen;
        self.unseen = Boolean(camera) && !kit.open(camera);
        if ((self.detail >= 1 && !self.cubed) || self.direct) {
          stale(); // when the level comes back down the cube is drawn anew before it shows
          return self.unseen ? 0 : focal; // (`direct`, the bench: each eye draws the scenery at any level)
        }
        const s = Math.round((size * Math.min(4, Math.floor((self.detail || 1) * 4) + 1)) / 4);
        if (cube?.width !== s) {
          cube?.dispose();
          cube = new WebGLCubeRenderTarget(s, options);
          face.setSize(s, s);
          stale();
        }
        eyes.position.copy(camera ? camera.position : view);
        eyes.updateMatrixWorld(true);
        const pace = self.rate || (self.detail > 0 ? 1 : 0.5); // faces a frame
        if (self.unseen && ready > 5) {
          // out of sight a face is drawn once the head is about a metre from where it was drawn (each face
          // its own distance, so they come due one after another and not all in one stride): the scenery is
          // near enough right when a window comes into view, and its first face in view is drawn that frame
          let f = -1;
          let most = 1;
          for (let k = 0; k < 6; k++) {
            const reach = 0.7 + 0.1 * k;
            const d = ((from[k * 3] - eyes.position.x) ** 2 + (from[k * 3 + 1] - eyes.position.y) ** 2 + (from[k * 3 + 2] - eyes.position.z) ** 2) / (reach * reach);
            if (d >= most) {
              most = d;
              f = k;
            }
          }
          was.fill(0); // back in sight, each face in view counts as just come into it
          if (f < 0 || (due = Math.min(1.5, due + pace)) < 1) return 0;
          due--;
          const kept = renderer.getRenderTarget();
          drawFace(f);
          renderer.setRenderTarget(kept);
          return s / 2;
        }
        if (hidden && !self.unseen) due = 1;
        seen.fill(camera ? 0 : 1 / 6);
        if (camera) {
          camera.updateMatrixWorld(true);
          for (let i = 0; i < GRID; i++)
            for (let j = 0; j < GRID; j++) {
              ray.set((2 * i) / (GRID - 1) - 1, (2 * j) / (GRID - 1) - 1, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
              let best = 0;
              for (let f = 1; f < 6; f++) if (ray.dot(axes[f]) > ray.dot(axes[best])) best = f;
              seen[best] += 1 / (GRID * GRID);
            }
        }
        for (let f = 0; f < 6; f++) {
          if (seen[f]) owed[f] += seen[f] + (was[f] ? 0 : 1); // just come into view: out of date the most
          was[f] = seen[f] ? 1 : 0;
        }
        const target = renderer.getRenderTarget();
        let drawn = ready < 6;
        if (drawn) {
          // not showing yet (new, another size, or out of date): a face a frame, those in view first, never six at once
          let f = -1;
          for (let k = 0; k < 6; k++) if (!have[k] && (f < 0 || seen[k] > seen[f])) f = k;
          drawFace(f);
          due = 0;
        } else {
          due = Math.min(Math.max(1.5, pace), due + pace);
          for (; due >= 1; due--) {
            let f = -1;
            for (let k = 0; k < 6; k++) if (seen[k] && (f < 0 || owed[k] > owed[f])) f = k;
            drawFace(f);
            drawn = true;
          }
        }
        renderer.setRenderTarget(target);
        return drawn ? (ready < 6 ? Math.min(focal, s / 2) : s / 2) : 0;
      },
      /** A prime() step: all the scenery can ask for, now: the cube's six faces whatever the level, and the scenery as an eye draws it itself, four ways round. */
      prime(position) {
        const kept = self.detail;
        self.detail = Math.min(kept, 0.99);
        while (ready < 6 && self.step(position));
        self.unseen = false; // primed whichever way the head last looked
        const cam = new PerspectiveCamera(110, 1, near, far);
        cam.position.copy(position);
        self.detail = 1;
        for (let q = 0; q < 4; q++) {
          cam.rotation.set(0, (q * Math.PI) / 2, 0);
          cam.updateMatrixWorld(true);
          self.draw(cam);
        }
        self.detail = kept;
      },
      dispose() {
        cube?.dispose();
        face.dispose();
        copy.dispose();
        quad.geometry.dispose();
        kit.scenery = null;
      },
    };
    kit.scenery = self;
    return self;
  },
};

/** A camera that uses an XR view's projection (and its far/near, fov and aspect for anything that reads them). */
function setLens(cam, projection, aspect) {
  cam.projectionMatrix.fromArray(projection);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const e = cam.projectionMatrix.elements;
  cam.near = e[14] / (e[10] - 1);
  cam.far = e[14] / (e[10] + 1);
  cam.fov = (2 * Math.atan(1 / e[5]) * 180) / Math.PI;
  if (aspect) cam.aspect = aspect;
}

/** A floating label (a canvas sprite) above a place ring. */
function makeLabel(W = 512, size = 40, metres = 0.8) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = 96;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, transparent: true, toneMapped: false }));
  sprite.scale.set(metres, (metres * 96) / W, 1);
  sprite.renderOrder = 12;
  sprite.frustumCulled = false;
  sprite.visible = false;
  let text = "";
  return {
    sprite,
    show(next, x, y, z) {
      sprite.visible = Boolean(next);
      if (!next) return;
      sprite.position.set(x, y, z);
      if (next === text) return;
      text = next;
      const g = canvas.getContext("2d");
      g.clearRect(0, 0, W, 96);
      g.font = font(600, size);
      const w = Math.min(W - 12, g.measureText(text).width + 48);
      g.fillStyle = "rgba(16,18,30,0.82)";
      roundRect(g, (W - w) / 2, 12, w, 72, 36);
      g.fill();
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, W / 2, 49, W - 40);
      renew(texture);
    },
    dispose() {
      texture.dispose();
      sprite.material.dispose();
    },
  };
}

/**
 * The gamepad guide, low ahead of the visitor (where hands hold a pad): what each stick and button does
 * on an Xbox-style pad, the sticks' tilt as two dots and the buttons held lit, as they happen. The
 * picture is a canvas drawn when the walk mode or the level changes; what is held is lit by small
 * meshes over it, so a button costs no canvas and no upload.
 */
function makeGuide({ cycle = "", next = false } = {}) {
  const W = 1024;
  const H = 576;
  const M = 0.46; // metres across
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const overlayMaterial = (color) => new MeshBasicMaterial({ ...FLAT, color });
  const mesh = new Mesh(new PlaneGeometry(M, (M * H) / W), overlayMaterial("#ffffff"));
  mesh.material.map = texture;
  mesh.renderOrder = 18;
  mesh.frustumCulled = false;
  mesh.visible = false;
  const at = (u, v) => [(u / W - 0.5) * M, (0.5 - v / H) * ((M * H) / W)];
  const LS = [392, 292];
  const RS = [592, 384];
  const DP = [452, 384];
  const FACE = [652, 292];
  const STICK = 40;
  const dots = [LS, RS].map(([u, v]) => {
    const dot = new Mesh(new CircleGeometry((16 / W) * M, 24), overlayMaterial("#ffffff"));
    dot.renderOrder = 19;
    dot.frustumCulled = false;
    mesh.add(dot);
    return { dot, home: at(u, v) };
  });
  const reach = ((STICK - 14) / W) * M;
  // a purple shape over each button, shown while it is held
  const glow = overlayMaterial(PURPLE);
  glow.opacity = 0.62;
  const m = (px) => (px / W) * M;
  const shapes = { bumper: new PlaneGeometry(m(120), m(32)), trigger: new PlaneGeometry(m(80), m(38)), stick: new RingGeometry(m(STICK - 12), m(STICK), 32), pad: new PlaneGeometry(m(26), m(26)), face: new CircleGeometry(m(19), 24), small: new CircleGeometry(m(14), 20) };
  const lights = [
    ["lb", "bumper", 382, 192], ["rb", "bumper", 642, 192], ["lt", "trigger", 382, 147], ["rt", "trigger", 642, 147], ["ls", "stick", ...LS], ["rs", "stick", ...RS],
    ["up", "pad", DP[0], DP[1] - 26], ["down", "pad", DP[0], DP[1] + 26], ["left", "pad", DP[0] - 26, DP[1]], ["right", "pad", DP[0] + 26, DP[1]],
    ["y", "face", FACE[0], FACE[1] - 38], ["x", "face", FACE[0] - 38, FACE[1]], ["b", "face", FACE[0] + 38, FACE[1]], ["a", "face", FACE[0], FACE[1] + 38], ["view", "small", 484, 292], ["menu", "small", 540, 292],
  ].map(([name, shape, u, v]) => {
    const light = new Mesh(shapes[shape], glow);
    light.position.set(...at(u, v), 0.0005);
    light.renderOrder = 19;
    light.frustumCulled = false;
    light.visible = false;
    mesh.add(light);
    return [name, light];
  });
  let painted = "";
  let paintedLevel = -1;
  const paint = (steer, level) => {
    const g = canvas.getContext("2d");
    const lit = () => "rgba(255,255,255,0.16)";
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(16,18,30,0.9)";
    roundRect(g, 0, 0, W, H, 40);
    g.fill();
    g.textBaseline = "middle";
    g.fillStyle = "#c9bfff";
    g.font = font(600, 22);
    g.fillText("GAMEPAD", 36, 44);
    g.fillStyle = "#fff";
    g.font = font(600, 28);
    g.textAlign = "right";
    g.fillText(steer === "body" ? "Walking straight ahead" : "Walking where you look", W - 36, 44);
    g.textAlign = "left";
    // the pad: a body and two grips, one shape
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.beginPath();
    const [x, y, w, h, r] = [312, 214, 400, 168, 80];
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    for (const cx of [382, 642]) {
      g.moveTo(cx + 88, 404);
      g.arc(cx, 404, 88, 0, Math.PI * 2);
    }
    g.fill();
    const disc = (cx, cy, radius, fill) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(cx, cy, radius, 0, Math.PI * 2);
      g.fill();
    };
    const tag = (text, cx, cy, size = 22) => {
      g.fillStyle = "#fff";
      g.font = font(700, size);
      g.textAlign = "center";
      g.fillText(text, cx, cy + 1);
      g.textAlign = "left";
    };
    // shoulders: bumpers, then triggers above them
    for (const [name, cx] of [["lb", 382], ["rb", 642]]) {
      g.fillStyle = lit(name);
      roundRect(g, cx - 60, 176, 120, 32, 16);
      g.fill();
      tag(name.toUpperCase(), cx, 192, 20);
    }
    for (const [name, cx] of [["lt", 382], ["rt", 642]]) {
      g.fillStyle = lit(name);
      roundRect(g, cx - 40, 128, 80, 38, 14);
      g.fill();
      tag(name.toUpperCase(), cx, 147, 20);
    }
    // sticks (rings; the dots on them are their own meshes), D-pad, face buttons, View and Menu
    for (const [name, [cx, cy]] of [["ls", LS], ["rs", RS]]) {
      disc(cx, cy, STICK, lit(name));
      disc(cx, cy, STICK - 12, "rgba(16,18,30,0.55)");
    }
    for (const [name, dx, dy] of [["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0]]) {
      g.fillStyle = lit(name);
      roundRect(g, DP[0] + dx * 26 - 13, DP[1] + dy * 26 - 13, 26, 26, 5);
      g.fill();
    }
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(DP[0] - 13, DP[1] - 13, 26, 26);
    const FACES = [["y", 0, -1, "#d9a92e"], ["x", -1, 0, "#3a77d6"], ["b", 1, 0, "#cf4141"], ["a", 0, 1, "#3c9e57"]];
    for (const [name, dx, dy, color] of FACES) {
      disc(FACE[0] + dx * 38, FACE[1] + dy * 38, 19, color);
      tag(name.toUpperCase(), FACE[0] + dx * 38, FACE[1] + dy * 38, 20);
    }
    // View (two windows) and Menu (three lines), drawn as on the pad
    const icon = (name, cx, cy) => {
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 2;
      if (name === "view") {
        g.strokeRect(cx - 6, cy - 5, 9, 7);
        g.strokeRect(cx - 2, cy - 2, 9, 7);
      } else for (const dy of [-4, 0, 4]) {
        g.beginPath();
        g.moveTo(cx - 6, cy + dy);
        g.lineTo(cx + 6, cy + dy);
        g.stroke();
      }
    };
    for (const [name, cx, cy] of [["view", 484, 292], ["menu", 540, 292], ["view", 330, 530], ["menu", 600, 530]]) {
      if (cy < 500) disc(cx, cy, 14, lit(name));
      icon(name, cx, cy);
    }
    // what they do: left column for the left hand, right for the right
    const note = (text, tx, ty, ax, ay, side) => {
      g.strokeStyle = "rgba(255,255,255,0.3)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(tx + (side < 0 ? 10 : -10), ty);
      g.lineTo(ax, ay);
      g.stroke();
      g.fillStyle = "#fff";
      g.font = font(500, 24);
      g.textAlign = side < 0 ? "right" : "left";
      g.fillText(text, tx, ty, 250);
      g.textAlign = "left";
    };
    if (cycle) note(cycle, 280, 192, 322, 192, -1);
    note("Walk · press to run", 280, 262, LS[0] - STICK, LS[1], -1);
    if (level) note(`◀ ▶ quality (${level})`, 280, 384, DP[0] - 42, DP[1], -1);
    note("▲ this guide", 280, 340, DP[0] - 16, DP[1] - 26, -1);
    note("▼ walk mode", 280, 428, DP[0] - 16, DP[1] + 26, -1);
    note("Run", 744, 147, 682, 147, 1);
    if (cycle) note(cycle, 744, 192, 702, 192, 1);
    note("Y menu · B back", 744, 244, FACE[0] + 20, FACE[1] - 38, 1);
    note(next ? "X next place · A pick" : "A pick", 744, 296, FACE[0] + 58, FACE[1], 1);
    note("Turn · press: turn around", 744, 384, RS[0] + STICK, RS[1], 1);
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.font = font(500, 22);
    g.fillText("hold 1 s to leave VR", 348, 531);
    g.fillText("menu", 618, 531);
    renew(texture);
  };
  return {
    mesh,
    /** Each frame: shown or not, the buttons held, the sticks [lx, ly, rx, ry], the walk mode and quality level. */
    update(shown, down, sticks, steer, level) {
      mesh.visible = shown;
      if (!shown) return;
      for (let i = 0; i < 2; i++) {
        const l = Math.max(1, Math.hypot(sticks[i * 2], sticks[i * 2 + 1]));
        dots[i].dot.position.set(dots[i].home[0] + (sticks[i * 2] / l) * reach, dots[i].home[1] - (sticks[i * 2 + 1] / l) * reach, 0.001);
      }
      for (let i = 0; i < lights.length; i++) lights[i][1].visible = down.has(lights[i][0]);
      if (steer !== painted || level !== paintedLevel) {
        painted = steer;
        paintedLevel = level;
        paint(steer, level);
      }
    },
    /** Low ahead of the body (yaw), tilted up to the eyes. */
    place(headLocal, yaw) {
      mesh.position.set(headLocal.x - Math.sin(yaw) * 0.5, headLocal.y - 0.46, headLocal.z - Math.cos(yaw) * 0.5);
      mesh.rotation.set(-0.74, yaw, 0, "YXZ");
    },
    dispose() {
      texture.dispose();
    },
  };
}

/** The waist handle and the menu panel: the scene's options, places, turning, height, comfort and exit. */
function makeMenu(a, options, statsLine, act) {
  const swaps = swapsLayers();
  const W = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const material = new MeshBasicMaterial({ ...FLAT, map: texture });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = 20;
  mesh.frustumCulled = false;
  const WIDTH_M = 0.46;
  // the handle: a small purple disc at the left hip, always there, opens the menu with a pinch
  const hc = document.createElement("canvas");
  hc.width = hc.height = 128;
  const hg = hc.getContext("2d");
  hg.fillStyle = PURPLE;
  hg.beginPath();
  hg.arc(64, 64, 60, 0, Math.PI * 2);
  hg.fill();
  hg.fillStyle = "#fff";
  for (const y of [44, 62, 80]) hg.fillRect(36, y, 56, 7);
  const handleTexture = new CanvasTexture(hc);
  handleTexture.colorSpace = SRGBColorSpace;
  const handle = new Mesh(new CircleGeometry(0.035, 32), new MeshBasicMaterial({ ...FLAT, map: handleTexture }));
  handle.renderOrder = 19;
  handle.frustumCulled = false;
  // the quality strip: always beside the handle when the demo has levels, 1 2 3 and (with ?vr-stats) the frame rate
  const SW = 512;
  const SH = 128;
  const STRIP_M = 0.2;
  const sc = document.createElement("canvas");
  sc.width = SW;
  sc.height = SH;
  const stripTexture = new CanvasTexture(sc);
  stripTexture.colorSpace = SRGBColorSpace;
  const strip = new Mesh(new PlaneGeometry(STRIP_M, (STRIP_M * SH) / SW), new MeshBasicMaterial({ ...FLAT, map: stripTexture }));
  strip.renderOrder = 19;
  strip.frustumCulled = false;
  strip.visible = Boolean(a.detail);
  const CHIP = 96;
  const chipX = (i) => 16 + i * (CHIP + 12);
  const TESTS = [["menu", mesh], ["handle", handle], ["level", strip]];
  let stripHover = null;
  let stripShows = "";
  // reused by hit()
  const [inverse, local, onPlane, facing] = [new Matrix4(), new Ray(), new Vector3(), new Plane(new Vector3(0, 0, 1), 0)];
  const self = {
    mesh,
    handle,
    strip,
    act,
    open: false,
    by: "pinch",
    focus: 0,
    hovered: -1,
    items: [],
    handleYaw: 0,
    draw() {
      const g = canvas.getContext("2d");
      const PAD = 28;
      const CH = 60;
      const GAP = 12;
      const items = [];
      let y = PAD;
      const rows = [];
      const row = (title, chips) => rows.push({ title, chips });
      for (const group of a.menu ?? []) row(group.label, group.options.map((o) => ({ label: o.label, active: group.value() === o.id, run: () => group.set(o.id) })));
      // the levels, and the layer's own edge smoothing: off, a headset has a quarter of the samples to fill
      row("Quality", [...(a.detail ? LEVELS.map(([label, k]) => ({ label, active: act.level() === k, run: () => act.level(k) })) : []), { label: `Edges: ${(edgesNext ?? options.smooth) ? "smooth" : "fast"}${swaps || (edgesNext ?? options.smooth) === options.smooth ? "" : " on re-entry"}`, active: swaps ? options.smooth : (edgesNext ?? options.smooth), run: act.smooth }]);
      if (a.places?.length) row("Go to", a.places.map((p) => ({ label: p.label, run: () => act.place(p) })));
      row("You", [
        { label: "Turn left", run: act.turnLeft },
        { label: "Turn right", run: act.turnRight },
        { label: options.seated ? "Seated height" : "Standing height", active: options.seated, run: act.seated },
      ]);
      row("Moving", [
        { label: options.steer === "head" ? "Stick: where you look" : "Stick: straight ahead", active: options.steer === "body", run: act.steer },
        { label: options.guide ? "Gamepad guide on" : "Gamepad guide off", active: options.guide, run: act.guide },
        { label: options.glide ? "Pinch: hold to walk" : "Pinch: jump there", active: options.glide, run: act.glide },
        { label: options.comfort ? "Comfort view on" : "Comfort view off", active: options.comfort, run: act.comfort },
        { label: "Exit VR", run: act.exit, exit: true },
      ]);
      // measure: chips wrap inside the panel
      g.font = font(500, 26);
      const layout = [];
      y = PAD + 52;
      for (const r of rows) {
        y += 36;
        let x = PAD;
        let rowIndex = 0;
        for (const c of r.chips) {
          const w = Math.ceil(g.measureText(c.label).width) + 44;
          if (x + w > W - PAD) {
            x = PAD;
            y += CH + GAP;
            rowIndex++;
          }
          layout.push({ ...c, x, y, w, h: CH, line: `${r.title}:${rowIndex}` });
          x += w + GAP;
        }
        y += CH + GAP + 8;
      }
      const H = y + PAD - 8;
      if (canvas.height !== H) {
        canvas.height = H;
        texture.dispose();
      }
      g.clearRect(0, 0, W, H);
      g.fillStyle = "rgba(16,18,30,0.9)";
      roundRect(g, 0, 0, W, H, 36);
      g.fill();
      g.fillStyle = "#c9bfff";
      g.font = font(600, 22);
      g.textBaseline = "middle";
      g.fillText("SKILLBAY.DEV VR", PAD, PAD + 14);
      g.fillStyle = "#fff";
      g.font = font(600, 30);
      g.fillText(a.title ?? "", PAD + 180, PAD + 14, W - PAD * 2 - 180 - (statsLine() ? 330 : 0));
      if (statsLine()) {
        g.fillStyle = "#fff";
        g.font = font(700, 28);
        g.textAlign = "right";
        g.fillText(statsLine(), W - PAD, PAD + 14);
        g.textAlign = "left";
      }
      let ry = PAD + 52;
      for (const r of rows) {
        g.fillStyle = "rgba(255,255,255,0.6)";
        g.font = font(600, 20);
        g.fillText(r.title.toUpperCase(), PAD, ry + 18);
        const chips = layout.filter((c) => c.line.startsWith(`${r.title}:`));
        for (const c of chips) {
          const i = items.length;
          const focus = (self.by === "pad" && self.focus === i) || self.hovered === i;
          g.fillStyle = c.exit ? "#b4233a" : c.active ? PURPLE : focus ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.12)";
          roundRect(g, c.x, c.y, c.w, c.h, c.h / 2);
          g.fill();
          if (focus) {
            g.strokeStyle = "#fff";
            g.lineWidth = 4;
            g.stroke();
          }
          g.fillStyle = "#fff";
          g.font = font(500, 26);
          g.textAlign = "center";
          g.fillText(c.label, c.x + c.w / 2, c.y + c.h / 2 + 1);
          g.textAlign = "left";
          items.push(c);
        }
        ry = (chips.at(-1)?.y ?? ry) + CH + GAP + 8;
      }
      self.items = items;
      renew(texture);
      mesh.scale.set(WIDTH_M, (WIDTH_M * H) / W, 1);
    },
    press(i) {
      const item = self.items[i];
      if (!item) return;
      item.run();
      if (!item.exit) self.draw();
    },
    hover(i) {
      if (i === self.hovered) return;
      self.hovered = i;
      if (self.open) self.draw();
    },
    step(dx, dy) {
      const items = self.items;
      if (!items.length) return;
      const cur = items[self.focus] ?? items[0];
      if (dx) self.focus = Math.max(0, Math.min(items.length - 1, self.focus + dx));
      else {
        // the nearest chip on the next line up or down
        const lines = [...new Set(items.map((c) => c.y))].sort((p, q) => p - q);
        const li = lines.indexOf(cur.y) + dy;
        if (li >= 0 && li < lines.length) {
          const cx = cur.x + cur.w / 2;
          let best = self.focus;
          let bd = Infinity;
          items.forEach((c, i) => {
            if (c.y !== lines[li]) return;
            const d = Math.abs(c.x + c.w / 2 - cx);
            if (d < bd) [bd, best] = [d, i];
          });
          self.focus = best;
        }
      }
      self.draw();
    },
    drawStrip() {
      if (!strip.visible) return;
      const shows = `${act.level()}|${stripHover}|${statsLine().split(" · ")[0]}`;
      if (shows === stripShows) return; // a canvas uploaded is a frame's time: only when it differs
      stripShows = shows;
      const g = sc.getContext("2d");
      g.clearRect(0, 0, SW, SH);
      g.fillStyle = "rgba(16,18,30,0.88)";
      roundRect(g, 0, 0, SW, SH, 28);
      g.fill();
      g.textAlign = "center";
      g.textBaseline = "middle";
      LEVELS.forEach(([, k], i) => {
        const on = act.level() === k;
        g.fillStyle = on ? PURPLE : stripHover === k ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.12)";
        roundRect(g, chipX(i), 16, CHIP, CHIP, 22);
        g.fill();
        g.fillStyle = "#fff";
        g.font = font(700, 52);
        g.fillText(String(i + 1), chipX(i) + CHIP / 2, 16 + CHIP / 2 + 2);
      });
      const line = statsLine();
      g.textAlign = "left";
      g.fillStyle = "#fff";
      g.font = font(700, 40);
      g.fillText(line ? line.split(" · ")[0] : "Quality", chipX(3) + 4, SH / 2 + 2, SW - chipX(3) - 16);
      renew(stripTexture);
    },
    hoverStrip(k) {
      if (k === stripHover) return;
      stripHover = k;
      self.drawStrip();
    },
    hit(ray) {
      for (const [kind, m] of TESTS) {
        if (!(kind === "menu" ? self.open : kind === "level" ? strip.visible : true)) continue;
        m.updateMatrixWorld(true);
        const p = onPlane;
        if (!local.copy(ray).applyMatrix4(inverse.copy(m.matrixWorld).invert()).intersectPlane(facing, p)) continue;
        const px = p.x;
        const py = p.y;
        const distance = p.applyMatrix4(m.matrixWorld).distanceTo(ray.origin);
        p.set(px, py, 0);
        if (kind === "handle") {
          if (Math.hypot(p.x, p.y) < 0.05) return { kind, distance };
          continue;
        }
        if (kind === "level") {
          const u = (p.x / STRIP_M + 0.5) * SW;
          const i = LEVELS.findIndex((_, j) => u >= chipX(j) - 6 && u <= chipX(j) + CHIP + 6);
          if (i >= 0 && Math.abs(p.y) < (STRIP_M * SH) / SW / 2 + 0.01) return { kind, k: LEVELS[i][1], distance };
          continue;
        }
        if (Math.abs(p.x) > 0.5 || Math.abs(p.y) > 0.5) continue;
        const u = (p.x + 0.5) * W;
        const v = (0.5 - p.y) * canvas.height;
        const index = self.items.findIndex((c) => u >= c.x && u <= c.x + c.w && v >= c.y && v <= c.y + c.h);
        return { kind: "menu", index, distance };
      }
      return null;
    },
    follow(headLocal, yaw, dt) {
      // the handle sits at the left hip and turns with the body when the head has looked away for a while
      let d = yaw - self.handleYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 0.7) self.handleYaw += d * Math.min(1, dt * 3);
      const s = 1;
      const hy = self.handleYaw;
      const fx = -Math.sin(hy);
      const fz = -Math.cos(hy);
      const rx = Math.cos(hy);
      const rz = -Math.sin(hy);
      handle.position.set(headLocal.x + (fx * 0.32 - rx * 0.22) * s, headLocal.y - 0.62 * s, headLocal.z + (fz * 0.32 - rz * 0.22) * s);
      handle.rotation.set(-1.05, hy, 0, "YXZ");
      strip.position.set(headLocal.x + (fx * 0.32 - rx * 0.06) * s, headLocal.y - 0.62 * s, headLocal.z + (fz * 0.32 - rz * 0.06) * s);
      strip.rotation.copy(handle.rotation);
    },
    dispose() {
      texture.dispose();
      handleTexture.dispose();
      stripTexture.dispose();
    },
  };
  self.draw();
  self.drawStrip();
  return self;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
