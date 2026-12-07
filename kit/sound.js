// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The place's sound, synthesised in Web Audio so the scene needs no audio
// files: rain hissing on the ground and drumming on roofs, wind with a
// whistle in it when it gusts, loose metal banging, thunder that arrives
// after each flash, blowing snow hissing past the hood and the hood itself
// buffeting in a blizzard, and your own footsteps: one boot for every bounce
// of the camera, landing just before its low point, left and right in turn.
// Every layer scales with the weather it belongs to and is silent without
// it; a scene adds its own layers (a hum, a fan, a distant road) in build()
// the same way. Starts only after a click or tap (browsers require it).
import { createScape } from "./scape.js";

// The scene's recorded sounds, where it has them: a function that imports
// their list module, or null to play the synthesis alone. Two kinds:
//  - { PARTS: { part: () => import(module) } }, each module { SOUNDS, DATA }:
//    the beds, calls, shots and boots of config.js SOUNDSCAPE (scape.js);
//  - { RATE, STEPS: { left: [...], right: [...] } }: boots alone, each one
//    channel of signed 16-bit samples in base64.
// It is brought in when the sound is turned on; until it is in, and for
// whatever it lacks, the synthesis plays. The download package sets it to
// null: the recordings play on the host site only.
const SOUND_PACK = null;
// How loud a boot is, recorded and synthesised: set so that, as the ear
// weighs it, a step is about as loud as the wind between gusts and is
// drowned by a gust (measured on an offline render of the whole mix).
const STEP = { taken: 0.25, made: 0.073 };
/** How far ahead of the camera's low point a boot touches down, in radians
 *  of the walker's step phase: the crunch takes a few hundredths to swell. */
const STEP_LEAD = 0.45;
const TAU = Math.PI * 2;

/**
 * How many boots have landed by the time the walker's step phase reaches
 * `phase`. The camera bounces once for every footfall, on cos(phase), so it is
 * lowest at phase π, 3π, 5π ...; each boot lands a little before that.
 */
export function footfalls(phase) {
  return Math.floor((phase + Math.PI + STEP_LEAD) / TAU);
}

/**
 * One boot coming down on cold wind-packed snow, as samples at `rate`: what
 * plays where there are no recordings. Below about -15 °C the grains cannot
 * melt under the sole, so they break and rub: a crunch of hundreds of small
 * cracks as the heel sinks, a softer one as the weight rolls onto the ball of
 * the foot, a dry creak between them, and a soft thump from the weight.
 */
export function snowStep(rate, rand, { right = false, squeak = 1, crisp = 1, weight = 1 } = {}) {
  const len = 0.4 * (0.93 + rand() * 0.14); // seconds the sole spends loading the snow
  const n = Math.floor(rate * (len + 0.05));
  const out = new Float32Array(n);
  const tone = (right ? 1.04 : 0.97) * (0.97 + rand() * 0.06); // no two feet, and no two steps, alike
  // how fast the snow under the sole is giving way along the step: the heel
  // sinks, the weight rolls onto the ball of the foot, the toe pushes off
  const fore = 0.42 + rand() * 0.2, foreAt = 0.38 + rand() * 0.08;
  const push = 0.08 + rand() * 0.12, pushAt = 0.8 + rand() * 0.06;
  const load = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / (rate * len);
    if (u >= 1) break;
    const heel = u < 0.05 ? u / 0.05 : Math.exp(-(u - 0.05) / 0.17);
    const f = fore * Math.exp(-(((u - foreAt) / 0.14) ** 2));
    const p = push * Math.exp(-(((u - pushAt) / 0.06) ** 2));
    load[i] = (heel + f + p) * Math.min(1, (1 - u) / 0.08);
  }
  // a click that rings at f and dies in a few times tau
  const ring = (t, f, tau, a) => {
    const i0 = Math.floor(t * rate), m = Math.min(n - i0, Math.floor(tau * 5 * rate));
    const d = Math.exp(-1 / (tau * rate)), c = Math.cos((TAU * f) / rate) * d, sn = Math.sin((TAU * f) / rate) * d;
    for (let k = 0, x = a, y = 0; k < m; k++) {
      out[i0 + k] += y;
      const x2 = x * c - y * sn;
      y = x * sn + y * c;
      x = x2;
    }
  };
  // the crunch: hundreds of grains breaking, each a click about a millisecond long
  for (let t = 0; t < len; t += -Math.log(1 - rand()) / 2400) {
    const e = load[Math.floor(t * rate)];
    if (rand() > e) continue;
    // most of them low in the crunch, one in five a splinter of ice far above it
    const f = (rand() < 0.2 ? 4200 * 2 ** rand() : 340 * 2 ** (3.5 * (rand() + rand()) * 0.5)) * tone;
    ring(t, f, (0.0007 + rand() * 0.0014) * (1800 / f) ** 0.35, crisp * (0.12 + rand() ** 3) * (0.5 + 0.5 * e));
  }
  // the creak: grains sticking and slipping a few hundred times a second,
  // ringing in two bands that climb as the snow packs
  const bands = [[980 * tone, 0.0034, 1], [1950 * tone * (0.95 + rand() * 0.1), 0.0022, 0.45]];
  const slips = 190 + rand() * 110;
  for (let t = len * 0.07; t < len * 0.92; ) {
    const u = t / len;
    const q = Math.exp(-(((u - 0.3) / 0.16) ** 2)) + push * 3 * Math.exp(-(((u - pushAt) / 0.07) ** 2));
    const a = squeak * 0.2 * q * (0.5 + rand() * 0.5);
    if (a > 0.004) for (const [f, tau, lv] of bands) ring(t, f * (1 + 0.14 * u), tau, a * lv);
    t += (0.7 + rand() * 0.6) / (slips * (1 + 0.5 * u));
  }
  // the weight: a soft thump under the heel and the crump of the snow giving
  let a1 = 0, a2 = 0, hi = 0;
  const k = 1 - Math.exp((-TAU * 300) / rate), kh = 1 - Math.exp((-TAU * 9000) / rate);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    a1 += k * ((rand() * 2 - 1) * load[i] - a1);
    a2 += k * (a1 - a2);
    const thump = t < 0.2 ? Math.sin(TAU * (88 - 60 * t) * t) * Math.exp(-t / 0.03) * Math.min(1, t / 0.004) : 0;
    hi += kh * (out[i] - hi); // a small microphone in a housing hears little above 9 kHz
    out[i] = (hi + weight * (a2 * 5 + thump * 0.6)) * Math.min(1, (n - i) / (rate * 0.01));
  }
  return out;
}

/** A recorded step's samples from its base64. */
function samplesOf(text) {
  const raw = atob(text);
  const out = new Float32Array(raw.length >> 1);
  for (let i = 0; i < out.length; i++) {
    const v = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
    out[i] = (v >= 32768 ? v - 65536 : v) / 32768;
  }
  return out;
}

function noiseBuffer(ctx, seconds, color, rand) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = rand() * 2 - 1;
      if (color === "pink") {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      } else if (color === "brown") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      } else d[i] = w * 0.5;
    }
  }
  return buf;
}

/** rain, gusts, wet, snow: 0..1 (config.js WEATHER; snow only by day); scape: config.js SOUNDSCAPE, or null. */
export function createSound({ rain: rainFall = 0, gusts = 0, wet = 0, snow = 0, rand, scape: scapeOf = null }) {
  const rainLevel = rainFall > 0 ? 0.4 + rainFall * 0.6 : 0;
  let ctx = null;
  let nodes = null;
  let muted = false;
  let nextBang = 0;
  let lastStep = 0;
  let scape = null;
  let ground = null;
  // the boots: [left, right] lists of buffers, synthesised as they are first
  // needed (made) and recorded (taken, once the pack is in)
  const boots = { made: [[], []], taken: null, last: [-1, -1], sounded: 0, recorded: 0, pack: SOUND_PACK ? "wanted" : "none" };
  const bufferOf = (samples, rate) => {
    const b = ctx.createBuffer(1, samples.length, rate);
    b.copyToChannel(samples, 0);
    return b;
  };
  const thunderAt = new Set();

  const loop = (buf, rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(ctx.currentTime + rand() * 0.05, rand() * buf.duration);
    return s;
  };
  const filter = (type, f, q = 0.7) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  };
  const gain = (v) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = gain(muted ? 0 : 0.9);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    const pink = noiseBuffer(ctx, 6, "pink", rand);
    const brown = noiseBuffer(ctx, 6, "brown", rand);
    const white = noiseBuffer(ctx, 3, "white", rand);
    // rain on concrete: broad hiss
    const rain = gain(0.42 * rainLevel);
    loop(pink).connect(filter("highpass", 380)).connect(filter("lowpass", 8500)).connect(rain).connect(master);
    // rain drumming on sheet roofs: brighter, grainy
    const drum = gain(0.12 * rainFall);
    const drumAm = gain(0.6);
    loop(white, 0.7).connect(filter("bandpass", 2600, 0.9)).connect(drumAm).connect(drum).connect(master);
    // wind body and the whistle it finds in railings and wires
    const wind = gain(0.0);
    const windBand = filter("bandpass", 420, 1.2);
    loop(brown).connect(windBand).connect(wind).connect(master);
    const whistle = gain(0.0);
    const whistleBand = filter("bandpass", 1350, 18);
    loop(pink, 1.1).connect(whistleBand).connect(whistle).connect(master);
    const rumble = gain(0.35 * gusts * (1 + snow * 0.6));
    loop(brown, 0.5).connect(filter("lowpass", 90)).connect(rumble).connect(master);
    // a blizzard: the snow it carries hissing past the hood, and the hood's
    // fur and fabric shaking in it, close to the ear
    const drift = gain(0);
    loop(white, 0.9).connect(filter("highpass", 2600)).connect(filter("lowpass", 9000)).connect(drift).connect(master);
    const buffet = gain(0);
    const buffetAm = gain(0.5);
    loop(brown, 1.7).connect(filter("lowpass", 240)).connect(buffetAm).connect(buffet).connect(master);
    nodes = { master, rain, drum, drumAm, wind, windBand, whistle, whistleBand, drift, buffet, buffetAm, white, brown, pink };
    // the place's own beds, calls, shots and grounds (scape.js)
    if (scapeOf) scape = createScape(ctx, master, scapeOf, rand);
    if (SOUND_PACK)
      SOUND_PACK()
        .then(async (m) => {
          if (m.STEPS) boots.taken = [m.STEPS.left, m.STEPS.right].map((list) => list.map((text) => bufferOf(samplesOf(text), m.RATE)));
          else if (scape) await scape.load(m);
          boots.last = [-1, -1];
          boots.pack = "in";
        })
        .catch(() => (boots.pack = "failed")); // the synthesis goes on playing
  }

  function bang(pan, power) {
    // something loose: a sign, a chain, a door clanging against its keeper
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = nodes.white;
    const env = gain(0);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    const f1 = filter("bandpass", 380 + rand() * 900, 22);
    const f2 = filter("bandpass", 1900 + rand() * 1800, 30);
    src.connect(f1).connect(env);
    src.connect(f2).connect(env);
    env.connect(p).connect(nodes.master);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(power, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0008, t + 0.9 + rand() * 0.8);
    src.start(t, rand());
    src.stop(t + 2);
  }

  function thunder(delay, power) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = nodes.brown;
    const env = gain(0);
    const lp = filter("lowpass", 160 + power * 200, 0.8);
    src.connect(lp).connect(env).connect(nodes.master);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(power * 1.4, t + 0.25);
    env.gain.setTargetAtTime(power * 0.6, t + 0.4, 0.5);
    env.gain.setTargetAtTime(0.0001, t + 1.6, 1.4);
    src.start(t, rand() * 3);
    src.stop(t + 9);
  }

  function step(speed, right) {
    // a boot landing: the scene's recorded steps where it has them; without
    // them, on snow a synthesised crunch, in water a slap and a splash, on
    // dry ground a short scuff
    const t = ctx.currentTime;
    const foot = right ? 1 : 0;
    boots.sounded++;
    // the ground underfoot, where the scene names its grounds
    const g = scape?.boot(ground ?? Object.keys(scapeOf.grounds ?? {})[0], foot);
    if (g) {
      if (g.recorded) boots.recorded++;
      let buf = g.buffer;
      if (g.pool) {
        let k = Math.floor(rand() * g.pool.length);
        if (g.pool.length > 1 && k === boots.last[foot]) k = (k + 1) % g.pool.length;
        boots.last[foot] = k;
        buf = g.pool[k];
      }
      const hurry = speed > 2.4;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = (0.95 + rand() * 0.1) * (hurry ? 1.15 : 1);
      const lv = gain(STEP.taken * g.level * (0.75 + rand() * 0.35) * (hurry ? 1.3 : 1));
      const pan = ctx.createStereoPanner();
      pan.pan.value = right ? 0.15 : -0.15;
      src.connect(lv).connect(pan).connect(nodes.master);
      src.start(t);
      return;
    }
    let pool = boots.taken?.[foot];
    let i = -1;
    if (pool) boots.recorded++;
    else if (snow > 0) {
      pool = boots.made[foot];
      if (pool.length < 4) i = pool.push(bufferOf(snowStep(24000, rand, { right }), 24000)) - 1;
    }
    if (pool?.length) {
      if (i < 0) {
        i = Math.floor(rand() * pool.length);
        if (i === boots.last[foot]) i = (i + 1) % pool.length; // never the same boot twice running
      }
      boots.last[foot] = i;
      const hurry = speed > 2.4;
      const src = ctx.createBufferSource();
      src.buffer = pool[i];
      src.playbackRate.value = (0.95 + rand() * 0.1) * (hurry ? 1.15 : 1);
      const lv = gain((boots.taken ? STEP.taken : STEP.made) * (0.75 + rand() * 0.35) * (hurry ? 1.3 : 1));
      const pan = ctx.createStereoPanner();
      pan.pan.value = right ? 0.15 : -0.15;
      src.connect(lv).connect(pan).connect(nodes.master);
      src.start(t);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = nodes.white;
    const env = gain(0);
    const splash = wet > 0.4;
    src.connect(filter("bandpass", splash ? 1500 + rand() * 900 : 420 + rand() * 260, 1.4)).connect(env).connect(nodes.master);
    const lv = (splash ? 0.16 : 0.09) + Math.min(1, speed / 3) * 0.12;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(lv, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, t + (splash ? 0.22 : 0.09));
    src.start(t, rand() * 2);
    src.stop(t + 0.3);
  }

  return {
    get started() {
      return !!ctx;
    },
    start() {
      if (!ctx) build();
      if (ctx.state === "suspended") ctx.resume();
    },
    setMuted(v) {
      muted = v;
      if (nodes) nodes.master.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.05);
    },
    get muted() {
      return muted;
    },
    /** For checks: boots sounded so far, how many were recordings, and the pack's state. */
    get footsteps() {
      return { sounded: boots.sounded, recorded: boots.recorded, pack: boots.pack, grounds: scape ? { ...scape.state.grounds } : null };
    },
    /** For checks: the calls heard so far ({ name, t, d, recorded }) and the shots. */
    get heard() {
      return scape ? { calls: scape.state.calls.slice(), shots: scape.state.shots.slice() } : null;
    },
    /** One of the place's calls now, by name (for checks and recordings). */
    call(name) {
      if (!ctx || ctx.state !== "running" || !scape) return false;
      return scape.call(name);
    },
    /** One of the place's calls from a point it names ([x, y, z]): an animal's alarm as it runs. */
    callAt(name, at) {
      if (!ctx || ctx.state !== "running" || !scape) return false;
      return scape.callAt(name, at);
    },
    /** How loud a bed the scene plays by hand (config.js SOUNDSCAPE beds, cue: true) is from now on: 0 silent, 1 its level. */
    bed(name, v) {
      if (!ctx || ctx.state !== "running" || !scape) return false;
      return scape.bed(name, v);
    },
    /** One of the wearer's own sounds, by its config.js SOUNDSCAPE name (a switch, a click). */
    shot(name) {
      if (!ctx || ctx.state !== "running" || !scape) return false;
      return scape.shot(name);
    },
    /** gust: 0..1 wind strength now; stepPhase: the walker's stride phase;
     *  strikes: sky.js lightning strikes; openness: 0 sheltered .. 1 in the open;
     *  pos, yaw: where the walker's head is and which way it faces (the place's
     *  calls come from fixed points); ground: scene.js PLACE.groundAt's name;
     *  from: the place's callFrom (where its animals are), or null. */
    update(t, { gust, speed, stepPhase, strikes = [], openness = 1, pos = null, yaw = 0, ground: under = null, from = null }) {
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      ground = under;
      scape?.update(t, { pos, yaw, gust, from });
      const g = Math.max(0, Math.min(1, gust));
      nodes.wind.gain.setTargetAtTime((0.18 + g * 0.55) * Math.min(1, gusts * 1.2) * (0.6 + openness * 0.5) * (1 + snow * 0.35), now, 0.25);
      nodes.windBand.frequency.setTargetAtTime((260 + g * 520) * (1 - snow * 0.25), now, 0.4);
      nodes.drift.gain.setTargetAtTime(snow * (0.04 + g * 0.14) * (0.45 + openness * 0.6), now, 0.2);
      nodes.buffet.gain.setTargetAtTime(snow * (0.08 + g * 0.3) * (0.3 + openness * 0.7), now, 0.15);
      nodes.buffetAm.gain.setTargetAtTime(0.3 + 0.7 * Math.abs(Math.sin(t * 8.7 + Math.sin(t * 2.3) * 3)), now, 0.03);
      nodes.whistle.gain.setTargetAtTime(Math.max(0, g - 0.45) * 0.1 * gusts, now, 0.3);
      nodes.whistleBand.frequency.setTargetAtTime(1150 + g * 500, now, 0.5);
      nodes.rain.gain.setTargetAtTime(0.42 * rainLevel * (0.75 + g * 0.4), now, 0.3);
      nodes.drumAm.gain.setTargetAtTime(0.4 + 0.6 * Math.abs(Math.sin(t * 7.3)) * g, now, 0.05);
      if (gusts > 0.2 && t > nextBang) {
        if (nextBang > 0) bang(rand() * 1.6 - 0.8, (0.08 + rand() * 0.25) * gusts);
        nextBang = t + 2.5 + rand() * 7 * (1.2 - gusts);
      }
      for (const s of strikes) {
        if (thunderAt.has(s.t) || t < s.t || t > s.t + 0.5) continue;
        thunderAt.add(s.t);
        thunder(s.dist * 0.6, Math.min(1, 1.3 / Math.sqrt(s.dist)));
      }
      // one boot for every bounce of the camera; the right one lands while the body sways right
      const fall = footfalls(stepPhase);
      if (speed > 0.3 && fall !== lastStep) step(speed, fall % 2 === 1);
      lastStep = fall;
    },
  };
}
