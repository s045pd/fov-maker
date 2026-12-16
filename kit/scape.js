// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The place's own sounds, beyond the weather sound.js makes: beds that loop
// under everything (insects, a brook, wind in the crowns), calls that come now
// and then from somewhere round the walker (an owl, a fox, a twig breaking),
// shots the wearer makes (the click of a switch), and the boots, by the ground
// underfoot. Each plays a recording from the scene's pack where it has one and
// a voice synthesised here where it has none.
//
// Recordings are briefed, generated in several takes, measured offline
// (loudness, loop seam, clipping, how many sounds, how far over its
// background) and heard by a speech-to-text model, round after round until
// each passes. Where a scene's recordings may not be handed on, its package
// names no pack (sound.js SOUND_PACK = null) and plays these voices. So every
// name a scene uses needs a voice here too.
//
// config.js SOUNDSCAPE says what plays (plain data, so record-sound.mjs can
// read it without the rest of the scene):
//   beds:    [{ name, voice, level, at?: [x, y, z], near?: metres, gust?: 0..1 }]
//            a loop; `at` places it (a brook): full level within `near`,
//            falling with distance beyond; `gust` lets the wind swell it
//   calls:   [{ name, voice, level, every: [s, s], first?: [s, s], dist: [m, m], high?: [m, m], cue? }]
//            one take now and then, from a point `dist` away in any direction
//            (and `high` above the ground), fixed in the world as you turn.
//            Where the place has animals, it says where each call comes from
//            instead (scene.js callFrom, passed to sound.js update as `from`):
//            a point, or null when nothing that makes it can call now (the
//            call waits). A `cue` is never timed: the place plays it itself
//            (sound.callAt), an alarm bark as a deer runs off
//   shots:   { name: { voice, level } }     played when the scene asks: sound.shot(name)
//   grounds: { name: { voice, level? } }    a boot on that ground
// and scene.js PLACE.groundAt(position) names the ground underfoot (main.js
// passes it to sound.js each frame; with none, a boot plays the first ground).
// The pack's names are the scene's names: make-sounds.mjs makes one sound per
// name (several takes of most).

const TAU = Math.PI * 2;

// ---- small tools for making samples

/** RBJ biquad over x in place: "low", "high" or "band" at f Hz. */
function biquad(x, type, f, q, rate) {
  const w = (TAU * Math.min(f, rate * 0.45)) / rate, c = Math.cos(w), a = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === "low") (b0 = (1 - c) / 2), (b1 = 1 - c), (b2 = (1 - c) / 2);
  else if (type === "high") (b0 = (1 + c) / 2), (b1 = -(1 + c)), (b2 = (1 + c) / 2);
  else (b0 = a), (b1 = 0), (b2 = -a);
  const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = y);
    x[i] = y;
  }
  return x;
}
const noise = (n, rand) => Float32Array.from({ length: n }, () => rand() * 2 - 1);
/** A loop from x: its last `f` samples faded into its first, equal power, so it runs round without a seam. */
function looped(x, f) {
  const n = x.length - f, y = x.slice(0, n);
  for (let i = 0; i < f; i++) y[i] = x[i] * Math.sqrt(i / f) + x[n + i] * Math.sqrt(1 - i / f);
  return y;
}
/** Echoes off trees and the far slope: [delay s, gain] taps, darker each time. */
function echo(x, rate, taps, tail = 0) {
  const y = new Float32Array(x.length + Math.floor((Math.max(...taps.map((t) => t[0])) + tail) * rate));
  y.set(x);
  for (const [d, g] of taps) {
    const dark = biquad(x.slice(), "low", 2600 / (1 + d * 2), 0.7, rate);
    const o = Math.floor(d * rate);
    for (let i = 0; i < dark.length; i++) y[o + i] += dark[i] * g;
  }
  return y;
}
const peakTo = (x, p) => {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= p / m;
  return x;
};
const rmsTo = (x, r) => {
  let s = 0;
  for (const v of x) s += v * v;
  const now = Math.sqrt(s / x.length);
  if (now > 0) for (let i = 0; i < x.length; i++) x[i] *= r / now;
  return x;
};
/** A boot as loud as the recorded ones: its loudest tenth of a second at RMS 0.12 (make-sounds.mjs). */
function bootTo(x, rate) {
  const w = Math.floor(rate * 0.1);
  let best = 0;
  for (let i = 0; i + w <= x.length; i += w >> 2) {
    let s = 0;
    for (let k = 0; k < w; k++) s += x[i + k] * x[i + k];
    best = Math.max(best, Math.sqrt(s / w));
  }
  if (best > 0) for (let i = 0; i < x.length; i++) x[i] *= 0.12 / best;
  return x;
}
/** A tone through its harmonics: f(t) in Hz, amp(t), the first `k` harmonics falling as 1/h^tilt. */
function tone(rate, seconds, f, amp, k = 1, tilt = 1, rand) {
  const n = Math.floor(rate * seconds), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    ph += (TAU * f(t)) / rate;
    let v = 0;
    for (let h = 1; h <= k; h++) v += Math.sin(ph * h) / h ** tilt;
    out[i] = v * amp(t) + (rand ? (rand() * 2 - 1) * amp(t) * 0.04 : 0);
  }
  return out;
}
const bell = (t, a, b) => (t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 2);
/** Grains: `perSecond` clicks of band-passed noise a few ms long, as dense as density(t) says. */
function grains(rate, seconds, perSecond, density, lo, hi, rand) {
  const n = Math.floor(rate * seconds), out = new Float32Array(n);
  for (let t = 0; t < seconds; t += -Math.log(1 - rand()) / perSecond) {
    const d = density(t);
    if (rand() > d) continue;
    const f = lo * (hi / lo) ** rand(), len = Math.floor(rate * (0.0008 + rand() * 0.003)), i0 = Math.floor(t * rate);
    const amp = (0.2 + rand() ** 2) * d;
    let ph = rand() * TAU;
    for (let k = 0; k < len && i0 + k < n; k++) {
      ph += (TAU * f) / rate;
      out[i0 + k] += Math.sin(ph) * amp * Math.exp((-4 * k) / len) * (0.6 + rand() * 0.4);
    }
  }
  return out;
}
// (each part's own offset counts toward the length: up to 2026-12-03 it did
// not, and a voice of parts laid one after another, the fox's barks, kept
// only its first)
function mix(...parts) {
  const n = Math.max(...parts.map(([x, , at = 0]) => x.length + at)), out = new Float32Array(n);
  for (const [x, g = 1, at = 0] of parts) for (let i = 0; i < x.length && i + at < n; i++) out[i + at] += x[i] * g;
  return out;
}

// ---- the voices: samples at `rate`, made once when first needed. A bed's is
// a loop; a call's or a shot's one take; a ground's one boot (made again for
// each of the first few boots, so no two in a row are alike).
export const VOICES = {
  // a few crickets in the undergrowth, each its own slow chirp, and a faint chorus far off
  crickets(rate, rand) {
    const L = 8, n = rate * L, out = new Float32Array(n);
    for (let c = 0; c < 5; c++) {
      const f = 3700 + rand() * 1500, period = 0.5 + rand() * 0.7, pulses = 2 + Math.floor(rand() * 3), amp = (0.35 + rand() * 0.65) * (c < 3 ? 1 : 0.25);
      const beats = Math.max(1, Math.round(L / period)), step = L / beats; // a whole number of chirps a loop
      for (let b = 0; b < beats; b++)
        for (let p = 0; p < pulses; p++) {
          const t0 = b * step + p * 0.03 + c * 0.137;
          for (let k = 0, len = Math.floor(rate * 0.016); k < len; k++) {
            const i = (Math.floor(t0 * rate) + k) % n;
            out[i] += Math.sin((TAU * f * k) / rate) * Math.sin((Math.PI * k) / len) ** 2 * amp;
          }
        }
    }
    const chorus = looped(biquad(biquad(noise(n + rate, rand), "band", 4400, 6, rate), "band", 4400, 6, rate), rate);
    for (let i = 0; i < n; i++) out[i] += chorus[i] * 0.5 * (0.6 + 0.4 * Math.sin((TAU * 31 * i) / rate));
    return rmsTo(biquad(out, "low", 9000, 0.7, rate), 0.03);
  },
  // wind through the crowns: a soft rush rising and falling over a few seconds
  wind(rate, rand) {
    const L = 10, n = rate * L;
    const x = looped(biquad(biquad(noise(n + rate, rand), "low", 1100, 0.6, rate), "high", 140, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      x[i] *= 0.55 + 0.25 * Math.sin((TAU * t) / L + 1) + 0.2 * Math.sin((TAU * 3 * t) / L + 2.3);
    }
    return rmsTo(x, 0.03);
  },
  // a brook over stones some way off: a babble of small bubbles over a soft rush
  brook(rate, rand) {
    const L = 8, n = rate * L, out = looped(biquad(noise(n + rate, rand), "band", 700, 0.5, rate), rate);
    for (let i = 0; i < n; i++) out[i] *= 0.25;
    for (let b = 0; b < L * 30; b++) {
      const t0 = rand() * L, f0 = 350 + rand() * 1300, len = 0.015 + rand() * 0.05, amp = 0.2 + rand() * 0.8;
      let ph = 0;
      for (let k = 0, m = Math.floor(len * rate); k < m; k++) {
        ph += (TAU * f0 * (1 + (0.6 * k) / m)) / rate;
        out[(Math.floor(t0 * rate) + k) % n] += Math.sin(ph) * amp * Math.exp((-5 * k) / m);
      }
    }
    return rmsTo(biquad(out, "low", 3500, 0.7, rate), 0.03);
  },
  // a tawny owl: one long hoot, a breath, then a soft wavering hoo-hoo-hooo
  hoot(rate, rand) {
    const f0 = 380 + rand() * 60;
    const amp = (t) => 0.9 * bell(t, 0, 0.75) + 0.5 * bell(t, 1.75, 1.92) + 0.55 * bell(t, 2.05, 2.2) + 0.8 * bell(t, 2.3, 3.2);
    const f = (t) => f0 * (t < 1 ? 1 - 0.04 * t : 0.97 * (1 + 0.025 * Math.sin(TAU * 26 * t)));
    return peakTo(echo(tone(rate, 3.4, f, amp, 3, 2.2, rand), rate, [[0.13, 0.22], [0.31, 0.12], [0.6, 0.06]]), 0.708);
  },
  // the female's sharp ke-wick, twice
  kewick(rate, rand) {
    const amp = (t) => bell(t, 0, 0.07) * 0.6 + bell(t, 0.09, 0.36) + bell(t, 0.9, 0.97) * 0.6 + bell(t, 0.99, 1.26);
    const f = (t) => {
      const u = t % 0.9;
      return u < 0.08 ? 1500 : 1100 + 900 * Math.sin(Math.PI * Math.min(1, (u - 0.09) / 0.27));
    };
    return peakTo(echo(tone(rate, 1.4, f, amp, 5, 0.9, rand), rate, [[0.12, 0.2], [0.34, 0.1]]), 0.708);
  },
  // a red deer stag in the rut, far across the valley: one long roar, two short
  roar(rate, rand) {
    const amp = (t) => bell(t, 0, 2.3) + 0.7 * bell(t, 2.9, 3.4) + 0.6 * bell(t, 3.7, 4.15);
    const f = (t) => (t < 2.4 ? 150 - 55 * (t / 2.4) : 105 - 25 * ((t % 0.6) / 0.6));
    const x = tone(rate, 4.4, f, amp, 14, 0.8, rand);
    const body = mix([biquad(x.slice(), "band", 420, 2, rate), 1], [biquad(x.slice(), "band", 1150, 3, rate), 0.6]);
    return peakTo(biquad(echo(body, rate, [[0.35, 0.3], [0.8, 0.18], [1.4, 0.1]]), "low", 2400, 0.7, rate), 0.708);
  },
  // a fox's hoarse barks with pauses
  bark(rate, rand) {
    const parts = [];
    for (let b = 0, t = 0; b < 4; b++, t += 0.7 + rand() * 0.5) {
      const x = tone(rate, 0.22, (s) => 780 - 300 * s, (s) => bell(s, 0, 0.2), 8, 0.9, rand);
      const hoarse = biquad(noise(x.length, rand), "band", 1600, 1.5, rate);
      parts.push([mix([biquad(x, "band", 1400, 1.2, rate), 1], [hoarse.map((v, i) => v * bell(i / rate, 0, 0.2)), 0.35]), 1, Math.floor(t * rate)]);
    }
    return peakTo(echo(mix(...parts), rate, [[0.18, 0.25], [0.45, 0.12]]), 0.708);
  },
  // a boar snuffling and grunting as it roots in the leaves
  grunt(rate, rand) {
    const n = rate * 4.5, parts = [[biquad(grains(rate, 4.5, 500, (t) => 0.3 + 0.3 * Math.sin(t * 2.1), 900, 5000, rand), "high", 700, 0.7, rate), 0.6]];
    for (let g = 0, t = 0.2; g < 7 && t < 4; g++, t += 0.35 + rand() * 0.6) {
      const len = 0.12 + rand() * 0.2;
      const x = biquad(noise(Math.floor(rate * len), rand), "low", 380, 1.5, rate).map((v, i) => v * (0.6 + 0.4 * Math.sin((TAU * 38 * i) / rate)) * bell(i / rate, 0, len));
      parts.push([x, 3, Math.floor(t * rate)]);
    }
    return peakTo(mix(...parts, [new Float32Array(n), 0]), 0.708);
  },
  // a dry twig breaking under something unseen, and a brief rustle after
  snap(rate, rand) {
    const crack = new Float32Array(Math.floor(rate * 0.05));
    for (let c = 0; c < 3; c++) {
      const i0 = Math.floor(rate * (c * 0.007 + rand() * 0.004)), amp = c ? 0.5 : 1;
      const burst = biquad(noise(Math.floor(rate * 0.012), rand), "band", 2400 + rand() * 2000, 1.2, rate);
      for (let k = 0; k < burst.length && i0 + k < crack.length; k++) crack[i0 + k] += burst[k] * amp * Math.exp(-k / (rate * 0.003));
    }
    const rustle = biquad(grains(rate, 0.5, 900, (t) => Math.exp(-t / 0.15), 1500, 7000, rand), "high", 900, 0.7, rate);
    return peakTo(echo(mix([crack, 1], [rustle, 0.4, Math.floor(rate * 0.03)]), rate, [[0.09, 0.15]]), 0.708);
  },
  // something small dashing through dry leaves, a pause, and again
  rustle(rate, rand) {
    const d = (t) => bell(t, 0.05, 0.75) + 0.7 * bell(t, 1.5, 1.95);
    return peakTo(biquad(grains(rate, 2.2, 2200, d, 1400, 8000, rand), "high", 800, 0.7, rate), 0.708);
  },
  // a roe deer's alarm: harsh single barks a second or so apart, deeper and
  // rougher than a fox's, each a little further off as it bounds away
  roebark(rate, rand) {
    const parts = [];
    for (let b = 0, t = 0; b < 4; b++, t += 0.9 + rand() * 0.6) {
      const len = 0.28 + rand() * 0.06;
      const x = tone(rate, len, (s) => 520 - 260 * (s / len), (s) => bell(s, 0, len), 10, 0.8, rand);
      const rough = biquad(noise(x.length, rand), "band", 900, 1.1, rate).map((v, i) => v * bell(i / rate, 0, len));
      parts.push([mix([biquad(x, "band", 800, 1.0, rate), 1], [rough, 0.6]), 0.75 ** b, Math.floor(t * rate)]);
    }
    return peakTo(echo(mix(...parts), rate, [[0.16, 0.22], [0.42, 0.1]]), 0.708);
  },
  // something big crashing off through the undergrowth: hooves in a gallop's
  // fours, branches cracking, leaves thrashing, fading as it goes
  crash(rate, rand) {
    const L = 3.6, parts = [[biquad(grains(rate, L, 1600, (t) => Math.exp(-t / 1.4), 700, 6500, rand), "high", 500, 0.7, rate), 0.7]];
    for (let t = 0.05, k = 0; t < L - 0.3; k++, t += k % 4 === 3 ? 0.2 : 0.06) {
      const thud = tone(rate, 0.09, (s) => 70 - 150 * s, (s) => Math.exp(-s / 0.02) * Math.min(1, s / 0.002));
      parts.push([thud, 1.4 * Math.exp(-t / 1.3), Math.floor(t * rate)]);
    }
    for (let c = 0; c < 3; c++) parts.push([VOICES.snap(rate, rand), 0.5 * Math.exp(-c * 0.6), Math.floor((0.2 + c * 0.7 + rand() * 0.3) * rate)]);
    return peakTo(mix(...parts), 0.708);
  },
  // boar startled: a sharp snort, then several running off through dry leaves, a grunt or two
  boarflee(rate, rand) {
    const L = 4, snort = biquad(noise(Math.floor(rate * 0.25), rand), "band", 650, 1.4, rate).map((v, i) => v * Math.exp(-i / (rate * 0.06)) * Math.min(1, i / (rate * 0.005)));
    const parts = [[snort, 1.6], [biquad(grains(rate, L, 1300, (t) => (t < 0.2 ? 0 : Math.exp(-(t - 0.2) / 1.3)), 800, 6000, rand), "high", 600, 0.7, rate), 0.8]];
    for (let t = 0.25, k = 0; t < L - 0.3; k++, t += k % 4 === 3 ? 0.17 : 0.055) parts.push([tone(rate, 0.07, (s) => 90 - 200 * s, (s) => Math.exp(-s / 0.015)), 0.8 * Math.exp(-t / 1.2), Math.floor(t * rate)]);
    for (let g = 0, t = 0.5; g < 3; g++, t += 0.5 + rand() * 0.5) {
      const len = 0.15 + rand() * 0.1;
      parts.push([biquad(noise(Math.floor(rate * len), rand), "low", 380, 1.5, rate).map((v, i) => v * (0.6 + 0.4 * Math.sin((TAU * 38 * i) / rate)) * bell(i / rate, 0, len)), 2 * Math.exp(-t / 1.2), Math.floor(t * rate)]);
    }
    return peakTo(mix(...parts), 0.708);
  },
  // a pigeon bursting out of a tree: a clatter of wing claps, then the
  // whistle of its wings as it flies off
  wings(rate, rand) {
    const L = 2.4, parts = [];
    for (let k = 0, t = 0.02; t < 1.0; k++, t += 0.085 + 0.02 * k / 10) {
      const clap = biquad(noise(Math.floor(rate * 0.03), rand), "band", 1300 + rand() * 900, 0.9, rate).map((v, i) => v * Math.exp(-i / (rate * 0.008)));
      parts.push([clap, (k < 4 ? 1 : 0.8 ** (k - 3)) * (0.7 + rand() * 0.3), Math.floor(t * rate)]);
    }
    const whistle = biquad(noise(Math.floor(rate * L), rand), "band", 2600, 2.5, rate).map((v, i) => v * bell(i / rate, 0.4, L) * (0.6 + 0.4 * Math.sin((TAU * 9 * i) / rate)));
    parts.push([whistle, 0.25]);
    return peakTo(echo(mix(...parts), rate, [[0.07, 0.15]]), 0.708);
  },
  // a trunk groaning as it sways: the bark sticking and slipping
  creak(rate, rand) {
    const L = 2.6, out = new Float32Array(Math.floor(rate * L));
    for (let t = 0.1; t < L - 0.2; ) {
      const u = t / L, amp = bell(t, 0.1, L - 0.2);
      const i0 = Math.floor(t * rate);
      for (const [f, tau, g] of [[340 + 80 * u, 0.006, 1], [880 + 150 * u, 0.003, 0.4]])
        for (let k = 0, m = Math.floor(tau * 6 * rate); k < m && i0 + k < out.length; k++) out[i0 + k] += Math.sin((TAU * f * k) / rate) * Math.exp(-k / (tau * rate)) * amp * g;
      t += 1 / (55 + 70 * Math.sin(Math.PI * u)) * (0.85 + rand() * 0.3);
    }
    return peakTo(out, 0.708);
  },
  // a small plastic switch, close to the ear
  click(rate, rand) {
    const out = new Float32Array(Math.floor(rate * 0.12));
    for (const [at, g] of [[0.004, 1], [0.034, 0.55]]) {
      const b = biquad(noise(Math.floor(rate * 0.01), rand), "band", 3200, 1.5, rate);
      const i0 = Math.floor(at * rate);
      for (let k = 0; k < b.length; k++) out[i0 + k] += (b[k] + 0.5 * Math.sin((TAU * 1900 * k) / rate)) * g * Math.exp(-k / (rate * 0.0025));
    }
    return peakTo(out, 0.708);
  },
  // the click, then the tube's power supply coming up: a whine sweeping from
  // a few hundred hertz to near the top of hearing in about a second, then a
  // thin high hum that dies away. (The sweep is what a listener expects of
  // night vision; a faint whine that only climbed a little at the top, as
  // this was first, was heard at once as a squeak.)
  // the tube's power supply charging (matched to a reference recording):
  // one clean tone whose second harmonic is the loudest: a bright blip as it
  // strikes (a fifth of a tone higher for 50 ms), then rising from 1.6 kHz to
  // about 2.5 kHz as it charges, swelling twice and dying away in 1.65 s. Not
  // a sweep up to a squeal: that was the first version, and it was wrong
  whine(rate) {
    const f = (t) => 1600 + 640 * t - 60 * t * t + 340 * (t < 0.05 ? 1 : Math.exp(-(t - 0.05) / 0.012));
    const E = [[0, -60], [0.008, -34], [0.02, -20], [0.036, -8], [0.05, -17], [0.07, -20], [0.1, -26], [0.22, -19], [0.35, -26], [0.6, -13], [0.82, -25], [1, -30], [1.3, -32], [1.45, -38], [1.65, -60]];
    const db = (t) => {
      for (let i = 1; i < E.length; i++) if (t <= E[i][0]) return E[i - 1][1] + ((E[i][1] - E[i - 1][1]) * (t - E[i - 1][0])) / (E[i][0] - E[i - 1][0]);
      return -60;
    };
    const n = Math.floor(rate * 1.66), out = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      ph += (TAU * f(t)) / rate;
      out[i] = (0.28 * Math.sin(ph) + Math.sin(2 * ph) + 0.02 * (Math.sin(3 * ph) + Math.sin(4 * ph) + Math.sin(5 * ph))) * 10 ** (db(t) / 20);
    }
    return peakTo(out, 0.708);
  },
  // ---- a town of stone by a slow river at night (green-river-ruined-city)
  // deep water moving slowly in a walled channel: a low hush that swells and
  // ebbs, and small wet slaps of ripples against the stone
  lap(rate, rand) {
    const L = 10, n = rate * L;
    const out = looped(biquad(biquad(noise(n + rate, rand), "low", 700, 0.6, rate), "high", 90, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[i] *= 0.45 + 0.3 * Math.sin((TAU * 2 * t) / L + 0.7) + 0.25 * Math.sin((TAU * 5 * t) / L + 2.1);
    }
    for (let k = 0; k < L * 3; k++) {
      const i0 = Math.floor(rand() * n), m = Math.floor(rate * (0.04 + rand() * 0.06)), f0 = 220 + rand() * 380, g = 0.5 + rand();
      const slap = biquad(noise(m, rand), "band", f0 * 2, 1.4, rate);
      for (let j = 0; j < m; j++) out[(i0 + j) % n] += (slap[j] * 0.8 + Math.sin((TAU * f0 * j) / rate) * 0.3) * g * Math.exp(-j / (m * 0.3));
    }
    return rmsTo(biquad(out, "low", 2400, 0.7, rate), 0.03);
  },
  // water swirling and gurgling round a bridge's piers
  churn(rate, rand) {
    const L = 8, n = rate * L, out = looped(biquad(noise(n + rate, rand), "band", 420, 0.6, rate), rate);
    for (let i = 0; i < n; i++) out[i] *= 0.35 * (0.75 + 0.25 * Math.sin((TAU * 3 * i) / n));
    for (let b = 0; b < L * 14; b++) {
      const t0 = rand() * L, f0 = 160 + rand() * 520, len = 0.03 + rand() * 0.09, amp = 0.2 + rand() * 0.8;
      let ph = 0;
      for (let k = 0, m = Math.floor(len * rate); k < m; k++) {
        ph += (TAU * f0 * (1 + (0.9 * k) / m)) / rate;
        out[(Math.floor(t0 * rate) + k) % n] += Math.sin(ph) * amp * Math.exp((-4 * k) / m);
      }
    }
    return rmsTo(biquad(out, "low", 2200, 0.7, rate), 0.03);
  },
  // a barn owl's screech from a high ledge: a long harsh hiss that rises and
  // breaks, and its echo off the walls
  screech(rate, rand) {
    const L = 1.9, n = Math.floor(rate * L);
    const hiss = biquad(biquad(noise(n, rand), "band", 3200, 1.1, rate), "band", 3600, 0.9, rate);
    const rough = tone(rate, L, (t) => 1500 + 500 * Math.sin(Math.PI * Math.min(1, t / 1.4)), () => 1, 6, 1.2, rand);
    const env = (t) => bell(t, 0.05, 1.75) * (0.75 + 0.25 * Math.sin(TAU * 31 * t));
    const out = hiss.map((v, i) => (v * 1.0 + rough[i] * 0.18) * env(i / rate));
    return peakTo(echo(out, rate, [[0.11, 0.25], [0.27, 0.14], [0.5, 0.07]]), 0.708);
  },
  // rats in the rubble: thin squeaks, and a scrabble of claws on stone
  rats(rate, rand) {
    const L = 2.4, parts = [];
    for (let k = 0; k < 3 + Math.floor(rand() * 3); k++) {
      const f0 = 4200 + rand() * 2600, len = 0.05 + rand() * 0.08;
      parts.push([tone(rate, len, (t) => f0 * (1 + 0.25 * Math.sin((TAU * t) / len)), (t) => bell(t, 0, len), 2, 1.5), 0.6, Math.floor(rate * (0.2 + rand() * 1.7))]);
    }
    const claws = biquad(grains(rate, L, 1800, (t) => bell(t, 0.1, 0.9) + 0.6 * bell(t, 1.3, 2.0), 2000, 9000, rand), "high", 1500, 0.7, rate);
    parts.push([claws, 0.5]);
    return peakTo(mix(...parts), 0.708);
  },
  // a loose stone dropping from a wall into deep water: a knock off the wall, a plop, rings of small drops
  plop(rate, rand) {
    const knock = biquad(noise(Math.floor(rate * 0.03), rand), "band", 1400, 1.5, rate).map((v, i) => v * Math.exp(-i / (rate * 0.006)));
    const p = tone(rate, 0.09, (t) => 260 + 9000 * t, (t) => Math.exp(-t / 0.03) * Math.min(1, t / 0.002));
    const splash = biquad(noise(Math.floor(rate * 0.35), rand), "band", 2500, 0.8, rate).map((v, i) => v * Math.exp(-i / (rate * 0.06)));
    const drops = biquad(grains(rate, 0.6, 120, (t) => Math.exp(-t / 0.25), 900, 3000, rand), "band", 1600, 1, rate);
    return peakTo(echo(mix([knock, 0.4], [p, 1, Math.floor(rate * 0.32)], [splash, 0.35, Math.floor(rate * 0.32)], [drops, 0.5, Math.floor(rate * 0.38)]), rate, [[0.12, 0.2], [0.3, 0.1]]), 0.708);
  },
  // a slow fat bubble breaking on the surface, and two small ones after it
  gloop(rate, rand) {
    const big = tone(rate, 0.22, (t) => 110 + 700 * t, (t) => Math.exp(-t / 0.07) * Math.min(1, t / 0.01), 3, 1.6);
    const parts = [[big, 1]];
    for (let k = 0; k < 2; k++) parts.push([tone(rate, 0.08, (t) => 300 + rand() * 200 + 3000 * t, (t) => Math.exp(-t / 0.025)), 0.45, Math.floor(rate * (0.3 + k * 0.25 + rand() * 0.1))]);
    return peakTo(echo(mix(...parts), rate, [[0.1, 0.18]]), 0.708);
  },
  // a dog howling somewhere beyond the walls, far off: a long rising and
  // falling note, and its echo
  howl(rate, rand) {
    const L = 3.6, f0 = 480 + rand() * 90;
    const f = (t) => f0 * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, t / 2.6)) - 0.15 * Math.max(0, t - 2.6)) * (1 + 0.012 * Math.sin(TAU * 5.5 * t));
    const out = tone(rate, L, f, (t) => bell(t, 0.05, 3.4) ** 0.7, 4, 1.8, rand);
    return peakTo(echo(biquad(out, "low", 1800, 0.7, rate), rate, [[0.35, 0.3], [0.8, 0.16], [1.3, 0.08]]), 0.708);
  },
  // water dripping into a puddle inside a ruin: one drop and its echo
  drip(rate, rand) {
    const f0 = 900 + rand() * 900;
    const d = tone(rate, 0.06, (t) => f0 + 14000 * t, (t) => Math.exp(-t / 0.015) * Math.min(1, t / 0.001));
    return peakTo(echo(d, rate, [[0.07, 0.35], [0.16, 0.2], [0.3, 0.1]], 0.2), 0.708);
  },
  // boots on stone: setts (a hard heel knock with a little grit) and flagstones (lower, hollower)
  setts(rate, rand) {
    const heel = biquad(noise(Math.floor(rate * 0.025), rand), "band", 1900 + rand() * 500, 1.1, rate).map((v, i) => v * Math.exp(-i / (rate * 0.005)));
    const grit = biquad(grains(rate, 0.16, 2500, (t) => bell(t, 0, 0.14), 2500, 8000, rand), "high", 1800, 0.7, rate);
    const thump = tone(rate, 0.1, (t) => 110 - 200 * t, (t) => Math.exp(-t / 0.018) * Math.min(1, t / 0.002));
    return bootTo(mix([heel, 1], [grit, 0.25, Math.floor(rate * 0.01)], [thump, 0.6], [heel.map((v) => v * 0.5), 0.5, Math.floor(rate * 0.075)]), rate);
  },
  flags(rate, rand) {
    const heel = biquad(noise(Math.floor(rate * 0.03), rand), "band", 1200 + rand() * 300, 1.3, rate).map((v, i) => v * Math.exp(-i / (rate * 0.007)));
    const body = tone(rate, 0.14, (t) => 180 - 150 * t, (t) => Math.exp(-t / 0.03) * Math.min(1, t / 0.002), 2, 1);
    return bootTo(echo(mix([heel, 1], [body, 0.7], [heel.map((v) => v * 0.45), 0.6, Math.floor(rate * 0.07)]), rate, [[0.06, 0.12]]), rate);
  },
  // ---- a fortress in a volcano's crater, by a moat of lava (lava-black-fortress)
  // molten rock moving in its gorge: a low seething roar that swells and
  // ebbs, the crust's plates grinding, and sharp ticks where they crack
  lava(rate, rand) {
    const L = 10, n = rate * L;
    const out = looped(biquad(biquad(noise(n + rate, rand), "low", 320, 0.7, rate), "high", 35, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[i] *= 0.8 + 0.25 * Math.sin((TAU * 2 * t) / L + 0.4) + 0.15 * Math.sin((TAU * 7 * t) / L + 1.9);
    }
    const grind = looped(biquad(grains(rate, L + 1, 900, (t) => 0.5 + 0.5 * Math.sin((TAU * 3 * t) / L) ** 2, 300, 2200, rand), "band", 900, 0.8, rate), rate);
    for (let i = 0; i < n; i++) out[i] += grind[i] * 0.5;
    for (let k = 0; k < L * 4; k++) {
      const i0 = Math.floor(rand() * n), m = Math.floor(rate * (0.004 + rand() * 0.01)), g = 0.6 + rand() * 1.6;
      const tick = biquad(noise(m, rand), "band", 2500 + rand() * 3500, 1.6, rate);
      for (let j = 0; j < m; j++) out[(i0 + j) % n] += tick[j] * g * Math.exp(-j / (m * 0.25));
    }
    return rmsTo(biquad(out, "low", 6000, 0.7, rate), 0.03);
  },
  // great engines a long way off, through the ground as much as the air: a
  // deep roar that heaves, a rough body over it that swells and breaks many
  // times a second, and no top at all
  engines(rate, rand) {
    const L = 10, n = rate * L;
    const deep = looped(biquad(biquad(noise(n + rate, rand), "low", 70, 0.9, rate), "high", 24, 0.7, rate), rate);
    const body = looped(biquad(biquad(noise(n + rate, rand), "low", 230, 0.7, rate), "high", 55, 0.7, rate), rate);
    const am = looped(biquad(noise(n + rate, rand), "low", 11, 0.7, rate), rate);
    let top = 1e-9;
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(am[i]));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = deep[i] * (0.85 + 0.15 * Math.sin((TAU * 3 * i) / n)) + body[i] * 2.2 * (0.4 + 0.6 * (Math.abs(am[i]) / top));
    return rmsTo(out, 0.095); // (10 dB over the other beds' voices: level its recording 10 dB over theirs too)
  },
  // the rough middle of that roar, the part a small speaker can play (a
  // laptop's plays nothing under 250 Hz): the exhaust tearing, 150 to 600 Hz,
  // breaking up many times a second
  exhaust(rate, rand) {
    const L = 9, n = rate * L;
    const body = looped(biquad(biquad(biquad(noise(n + rate, rand), "low", 520, 0.7, rate), "low", 900, 0.7, rate), "high", 150, 0.7, rate), rate);
    const am = looped(biquad(noise(n + rate, rand), "low", 17, 0.7, rate), rate);
    let top = 1e-9;
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(am[i]));
    for (let i = 0; i < n; i++) body[i] *= 0.3 + 0.7 * (Math.abs(am[i]) / top);
    return rmsTo(body, 0.06); // (6 dB over the other beds' voices)
  },
  // the mountain under everything: a deep slow rumble, felt more than heard
  rumble(rate, rand) {
    const L = 12, n = rate * L;
    const out = looped(biquad(biquad(noise(n + rate, rand), "low", 90, 0.8, rate), "high", 22, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[i] *= 0.6 + 0.3 * Math.sin((TAU * t) / L + 2.2) + 0.25 * Math.sin((TAU * 3 * t) / L + 0.6) ** 2;
    }
    return rmsTo(out, 0.03);
  },
  // a forge's bed of coals under a blast: the rush of the fire, swelling each
  // time the bellows breathe, and a crackle of coals
  forge(rate, rand) {
    const L = 9, n = rate * L, breaths = 3;
    const out = looped(biquad(biquad(noise(n + rate, rand), "band", 520, 0.5, rate), "low", 1800, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const u = ((i / rate) * breaths) / L % 1;
      out[i] *= 0.5 + 0.5 * bell(u, 0.05, 0.75);
    }
    const coals = looped(biquad(grains(rate, L + 1, 220, () => 1, 1200, 6000, rand), "high", 900, 0.7, rate), rate);
    for (let i = 0; i < n; i++) out[i] += coals[i] * 0.9;
    return rmsTo(out, 0.03);
  },
  // a wood fire in an iron basket: a soft flutter of flame, crackles and the odd pop
  crackle(rate, rand) {
    const L = 8, n = rate * L;
    const out = looped(biquad(biquad(noise(n + rate, rand), "low", 600, 0.7, rate), "high", 60, 0.7, rate), rate);
    for (let i = 0; i < n; i++) out[i] *= 0.35 * (0.8 + 0.2 * Math.sin((TAU * 11 * i) / n) * Math.sin((TAU * 4 * i) / n));
    const crack = looped(biquad(grains(rate, L + 1, 140, (t) => 0.4 + 0.6 * Math.sin((TAU * 5 * t) / L) ** 2, 1500, 7500, rand), "high", 1000, 0.7, rate), rate);
    for (let i = 0; i < n; i++) out[i] += crack[i] * 1.4;
    for (let k = 0; k < L * 0.6; k++) {
      const i0 = Math.floor(rand() * n), m = Math.floor(rate * 0.012), g = 1.5 + rand() * 2;
      const pop = biquad(noise(m, rand), "band", 1600 + rand() * 1500, 1.2, rate);
      for (let j = 0; j < m; j++) out[(i0 + j) % n] += pop[j] * g * Math.exp(-j / (m * 0.2));
    }
    return rmsTo(out, 0.03);
  },
  // a smith at work somewhere inside the walls: a run of hammer blows on an
  // anvil, ringing, and their echo off the stone
  anvil(rate, rand) {
    const parts = [], beats = [0, 0.42, 0.84, 1.26, 1.5, 1.92, 2.34, 2.58];
    for (const [k, t] of beats.entries()) {
      const hard = k % 4 === 3 ? 0.45 : 1, f0 = 1180 + rand() * 40;
      const ring = mix(...[[1, 1], [2.43, 0.6], [3.51, 0.45], [5.2, 0.25]].map(([r, g]) => [tone(rate, 0.7, () => f0 * r, (s) => Math.exp(-s / (0.18 / r ** 0.5)) * Math.min(1, s / 0.0005)), g]));
      const hit = biquad(noise(Math.floor(rate * 0.01), rand), "band", 3000, 0.9, rate).map((v, i) => v * Math.exp(-i / (rate * 0.002)));
      parts.push([mix([ring, 1], [hit, 0.6]), hard, Math.floor(t * rate)]);
    }
    return peakTo(biquad(echo(mix(...parts), rate, [[0.16, 0.3], [0.38, 0.18], [0.7, 0.09]], 0.4), "low", 4200, 0.7, rate), 0.708);
  },
  // a hanging chain stirred by the draught: links knocking, a slide and a settle
  chains(rate, rand) {
    const L = 2.2, parts = [];
    for (let t = 0.02; t < L - 0.3; t += 0.03 + rand() * 0.16) {
      const f0 = 2200 + rand() * 2600;
      const clink = mix([tone(rate, 0.12, () => f0, (s) => Math.exp(-s / 0.025)), 1], [tone(rate, 0.12, () => f0 * 2.76, (s) => Math.exp(-s / 0.012)), 0.4]);
      parts.push([clink, (0.3 + rand() * 0.7) * bell(t, 0, L), Math.floor(t * rate)]);
    }
    return peakTo(echo(mix(...parts), rate, [[0.09, 0.2], [0.22, 0.1]]), 0.708);
  },
  // rocks breaking off the crater's wall far away: knocks down the face, a
  // slide, and the long echo round the crater
  rockfall(rate, rand) {
    const L = 4.5, parts = [[biquad(grains(rate, L, 900, (t) => bell(t, 0.3, 3.6) ** 0.6, 150, 1800, rand), "low", 1500, 0.7, rate), 0.8]];
    for (let t = 0.1, k = 0; t < 3.4; k++, t += 0.12 + rand() * 0.45) {
      const knock = tone(rate, 0.16, (s) => 90 + rand() * 60 - 200 * s, (s) => Math.exp(-s / 0.035) * Math.min(1, s / 0.003));
      parts.push([knock, 1.1 * (0.5 + rand() * 0.5), Math.floor(t * rate)]);
    }
    return peakTo(biquad(echo(mix(...parts), rate, [[0.6, 0.35], [1.3, 0.2], [2.1, 0.1]], 0.6), "low", 1200, 0.7, rate), 0.708);
  },
  // gas bursting through the lava's crust: a deep blurt, a spatter, a hiss
  burst(rate, rand) {
    const blurt = tone(rate, 0.35, (t) => 55 + 180 * t, (t) => Math.exp(-t / 0.09) * Math.min(1, t / 0.01), 4, 1.3, rand);
    const spatter = biquad(grains(rate, 0.6, 600, (t) => Math.exp(-t / 0.15), 700, 4000, rand), "high", 500, 0.7, rate);
    const hiss = biquad(noise(Math.floor(rate * 1.2), rand), "band", 4200, 0.7, rate).map((v, i) => v * bell(i / rate, 0, 1.2) ** 1.5);
    return peakTo(mix([blurt, 1], [spatter, 0.5, Math.floor(rate * 0.05)], [hiss, 0.25, Math.floor(rate * 0.1)]), 0.708);
  },
  // a vent in the rock letting off steam and fume: a rising and falling hiss
  hiss(rate, rand) {
    const L = 2.6, n = Math.floor(rate * L);
    const out = biquad(biquad(noise(n, rand), "high", 1800, 0.7, rate), "band", 5200, 0.6, rate);
    return peakTo(out.map((v, i) => v * bell(i / rate, 0, L) ** 0.8 * (0.85 + 0.15 * Math.sin(TAU * 7 * (i / rate)))), 0.708);
  },
  // boots on cinders: a brittle glassy crunch, lighter than gravel
  cinder(rate, rand) {
    const d = (t) => bell(t, 0, 0.1) + 0.6 * bell(t, 0.08, 0.24);
    const crunch = biquad(grains(rate, 0.28, 5200, d, 1400, 9000, rand), "high", 900, 0.7, rate);
    const thump = tone(rate, 0.1, (t) => 85 - 120 * t, (t) => Math.exp(-t / 0.018) * Math.min(1, t / 0.003));
    return bootTo(mix([crunch, 1], [thump, 0.45]), rate);
  },
  // boots: dry leaves (a crisp crunch), a path of earth and needles (a soft
  // scuff), and gravel (stones grinding)
  leaves(rate, rand) {
    const d = (t) => bell(t, 0, 0.16) + 0.6 * bell(t, 0.12, 0.3);
    const crunch = biquad(grains(rate, 0.34, 6000, d, 1200, 7500, rand), "high", 700, 0.7, rate);
    const thump = tone(rate, 0.12, (t) => 85 - 120 * t, (t) => Math.exp(-t / 0.025) * Math.min(1, t / 0.003));
    return bootTo(mix([crunch, 1], [thump, 0.5]), rate);
  },
  earth(rate, rand) {
    const scuff = biquad(noise(Math.floor(rate * 0.22), rand), "low", 1500, 0.7, rate).map((v, i) => v * bell(i / rate, 0, 0.2));
    const needles = biquad(grains(rate, 0.22, 1500, (t) => bell(t, 0.02, 0.18), 1800, 6000, rand), "high", 1200, 0.7, rate);
    const thump = tone(rate, 0.14, (t) => 75 - 100 * t, (t) => Math.exp(-t / 0.03) * Math.min(1, t / 0.004));
    return bootTo(mix([scuff, 0.5], [needles, 0.6], [thump, 1]), rate);
  },
  gravel(rate, rand) {
    const d = (t) => bell(t, 0, 0.12) + 0.7 * bell(t, 0.1, 0.26);
    const stones = biquad(grains(rate, 0.3, 3500, d, 600, 4500, rand), "high", 300, 0.7, rate);
    const thump = tone(rate, 0.12, (t) => 80 - 110 * t, (t) => Math.exp(-t / 0.02) * Math.min(1, t / 0.003));
    return bootTo(mix([stones, 1], [thump, 0.4]), rate);
  },
  // ---- a walled city at night in fog (foggy-royal-capital)
  // rainwater still running off a roof: a downpipe spilling onto the setts, a trickle and its drops
  gutter(rate, rand) {
    const L = 6, n = rate * L;
    const out = looped(biquad(biquad(noise(n + rate, rand), "band", 1700, 0.8, rate), "high", 350, 0.7, rate), rate);
    for (let k = 0; k < 48; k++) {
      const i0 = Math.floor(rand() * n), f0 = 1300 + rand() * 2400, g = 3 + rand() * 4;
      const d = tone(rate, 0.04, (t) => f0 + 9000 * t, (t) => Math.exp(-t / 0.008) * Math.min(1, t / 0.0008));
      for (let i = 0; i < d.length; i++) out[(i0 + i) % n] += d[i] * g * 0.02;
    }
    for (let i = 0; i < n; i++) out[i] *= 0.85 + 0.15 * Math.sin((TAU * 3 * i) / n);
    return rmsTo(out, 0.03);
  },
  // a cathedral's bell striking far off through the fog: four slow strokes, each a hum and its partials dying away
  bell(rate, rand) {
    const parts = [], f0 = 196 + rand() * 12;
    for (let k = 0; k < 4; k++) {
      const strike = mix(...[[0.5, 0.5, 5], [1, 1, 3.2], [1.19, 0.45, 2.4], [1.5, 0.35, 2], [2, 0.4, 1.6], [2.66, 0.2, 1.1]].map(([r, g, tau]) => [tone(rate, 5, () => f0 * r, (t) => Math.exp(-t / tau) * Math.min(1, t / 0.004)), g]));
      parts.push([strike, 1, Math.floor(k * 2.4 * rate)]);
    }
    return peakTo(biquad(echo(mix(...parts), rate, [[0.3, 0.25], [0.7, 0.12]], 0.5), "low", 2400, 0.7, rate), 0.708);
  },
  // pigeons roosting in a vault: a soft throaty coo, rising and falling, two or three times
  coo(rate, rand) {
    const parts = [], n = 2 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) {
      const f0 = 300 + rand() * 40;
      const c = tone(rate, 0.9, (t) => f0 * (1 + 0.25 * Math.sin(Math.PI * Math.min(1, t / 0.5)) - 0.15 * Math.max(0, t - 0.5)), (t) => bell(t, 0.02, 0.85) * (0.7 + 0.3 * Math.sin(TAU * 18 * t)), 3, 1.6, rand);
      parts.push([c, 1, Math.floor(k * 1.1 * rate)]);
    }
    return peakTo(echo(biquad(mix(...parts), "low", 1400, 0.7, rate), rate, [[0.05, 0.3], [0.11, 0.15]]), 0.708);
  },
  // a horse in a stable off the street: a stamp of a hoof on boards and a low snort
  horse(rate, rand) {
    const stamp = mix([tone(rate, 0.2, (t) => 90 - 120 * t, (t) => Math.exp(-t / 0.03) * Math.min(1, t / 0.002)), 1], [biquad(noise(Math.floor(rate * 0.05), rand), "band", 900, 1, rate).map((v, i) => v * Math.exp(-i / (rate * 0.012))), 0.5]);
    const snort = biquad(noise(Math.floor(rate * 0.7), rand), "band", 600, 0.6, rate).map((v, i) => v * bell(i / rate, 0, 0.7) * 0.8);
    return peakTo(echo(mix([stamp, 1], [stamp, 0.7, Math.floor(rate * 0.35)], [snort, 0.9, Math.floor(rate * 0.9)]), rate, [[0.08, 0.2]]), 0.708);
  },
  // ---- inside a pressure suit or a sealed helmet: the suit is all a walker
  // hears. Keep the helmet's air a voice made here: asked for as a recording,
  // a steady fan comes back with a hum in it, take after take.
  // Air through the outlets round the neck ring: a smooth rush, most of it
  // under a kilohertz, no tone in it, wavering by a twentieth.
  fan(rate, rand) {
    const L = 9, n = rate * L;
    const x = looped(biquad(biquad(biquad(noise(n + rate, rand), "low", 900, 0.6, rate), "low", 2400, 0.7, rate), "high", 120, 0.7, rate), rate);
    for (let i = 0; i < n; i++) x[i] *= 0.95 + 0.05 * Math.sin((2 * TAU * i) / n);
    return rmsTo(x, 0.03);
  },
  // two calm breaths: in through the nose (thinner, 1.3 s), out through the mouth (fuller, 1.8 s)
  breath(rate, rand) {
    const n = Math.round(rate * 7.2);
    const inn = biquad(biquad(noise(n, rand), "low", 2600, 0.7, rate), "high", 800, 0.7, rate);
    const out = biquad(biquad(noise(n, rand), "low", 1100, 0.6, rate), "high", 260, 0.7, rate);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      x[i] = inn[i] * 0.55 * (bell(t, 0.1, 1.4) + bell(t, 3.7, 5.0)) + out[i] * (bell(t, 1.75, 3.5) + bell(t, 5.35, 7.1));
    }
    return peakTo(x, 0.5);
  },
  // the headset keying with nobody on the channel: half a second of static, then the tone that ends a transmission
  radio(rate, rand) {
    const n = Math.round(rate * 0.95);
    const hiss = biquad(biquad(noise(n, rand), "low", 3200, 0.7, rate), "high", 700, 0.7, rate);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const gate = t < 0.5 ? Math.min(1, t / 0.008, (0.5 - t) / 0.01) : 0;
      const beep = t > 0.58 && t < 0.83 ? Math.min(1, (t - 0.58) / 0.006, (0.83 - t) / 0.006) : 0;
      x[i] = hiss[i] * 0.5 * gate + Math.sin(TAU * 2475 * t) * 0.35 * beep;
    }
    return peakTo(x, 0.5);
  },
  // ---- a town by day, and a great blast kilometres off reaching it
  // a town from a roof on a calm day: the far traffic of many streets as one soft wash, swelling as something heavy goes by
  town(rate, rand) {
    const L = 14, n = rate * L;
    const x = looped(biquad(biquad(noise(n + rate, rand), "low", 520, 0.6, rate), "high", 70, 0.7, rate), rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      x[i] *= 0.7 + 0.18 * Math.sin((TAU * t) / L + 0.4) + 0.12 * Math.sin((TAU * 2 * t) / L + 2.1) ** 2;
    }
    return rmsTo(x, 0.03);
  },
  // washing on a line in a light wind: soft flaps of cloth, now one, now two together, and quiet between
  linen(rate, rand) {
    const L = 9, x = new Float32Array(rate * (L + 1));
    for (let t = 0.2; t < L + 0.6; t += 0.35 + rand() * 1.3) {
      const len = Math.floor(rate * (0.12 + rand() * 0.2)), flap = biquad(noise(len, rand), "band", 500 + rand() * 500, 0.8, rate), g = 0.4 + rand() * 0.6, i0 = Math.floor(t * rate);
      for (let i = 0; i < len && i0 + i < x.length; i++) x[i0 + i] += flap[i] * g * bell(i / len, 0, 1);
    }
    return rmsTo(looped(x, rate), 0.03);
  },
  // one sheet on its line lifting in a gust, as a call: a soft heavy flap, then a flutter as it settles
  flap(rate, rand) {
    const n = Math.floor(rate * 1.3), f = 6 + rand() * 5, x = biquad(biquad(noise(n, rand), "band", 350 + rand() * 350, 0.6, rate), "high", 110, 0.7, rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      x[i] *= Math.min(1, t / 0.015) * Math.exp(-t / 0.07) + 0.4 * Math.min(1, t / 0.15) * Math.exp(-t / 0.35) * Math.sin(Math.PI * f * t) ** 2;
    }
    return peakTo(x, 0.708);
  },
  // the thunder that rolls on after a great boom, as a call: swells that come and go, dying away
  roll(rate, rand) {
    const n = Math.floor(rate * 16), x = biquad(biquad(noise(n, rand), "low", 300, 0.7, rate), "high", 40, 0.7, rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      x[i] *= Math.min(1, t / 0.8) * Math.exp(-t / 4.5) * (0.5 + 0.5 * Math.sin(TAU * 0.3 * t + 2 * Math.sin(TAU * 0.11 * t)) ** 2);
    }
    return peakTo(x, 0.708);
  },
  // a gull overhead: a run of cries, each falling, the run falling away
  gull(rate, rand) {
    const parts = [], n = 4 + Math.floor(rand() * 3), f0 = 1250 + rand() * 250;
    for (let k = 0, t = 0; k < n; k++) {
      const d = k < 2 ? 0.42 : 0.26;
      parts.push([tone(rate, d, (s) => f0 * (1.18 - 0.3 * (s / d) ** 2) * (1 - 0.03 * k), (s) => bell(s, 0, d) ** 0.6 * (0.8 + 0.2 * Math.sin(TAU * 55 * s)), 4, 1.1, rand), 0.9 ** k, Math.floor(t * rate)]);
      t += d + 0.07;
    }
    return peakTo(echo(biquad(mix(...parts), "high", 700, 0.7, rate), rate, [[0.12, 0.12]], 0.2), 0.708);
  },
  // sparrows in a hedge or a trellis: a burst of dry cheeps
  cheep(rate, rand) {
    const parts = [];
    for (let t = 0; t < 1.7; t += 0.09 + rand() * 0.22) {
      const f0 = 3200 + rand() * 1500;
      parts.push([tone(rate, 0.07, (s) => f0 * (1 + 4 * s - 60 * s * s), (s) => bell(s, 0, 0.07), 2, 1.5), 0.5 + rand() * 0.5, Math.floor(t * rate)]);
    }
    return peakTo(mix(...parts), 0.708);
  },
  // a ship's horn across a harbour: one long low blast and its echo off the town
  horn(rate, rand) {
    const f0 = 104 + rand() * 8;
    const x = tone(rate, 3.2, () => f0, (t) => Math.min(1, t / 0.25) * Math.min(1, (3.2 - t) / 0.5), 9, 1.15, rand);
    return peakTo(echo(biquad(x, "low", 900, 0.7, rate), rate, [[0.9, 0.3], [1.7, 0.15]], 0.8), 0.708);
  },
  // the shock of a great blast reaching the listener: a crack, the boom under
  // it, its wind, and a thunder that rolls away (the middle of it, 150 to
  // 700 Hz, is what a small speaker plays)
  boom(rate, rand) {
    const n = Math.floor(rate * 9), at = (v, i, up, down) => v * Math.min(1, i / (rate * up)) * Math.exp(-i / (rate * down));
    const crack = biquad(noise(Math.floor(rate * 0.25), rand), "low", 2400, 0.7, rate).map((v, i) => at(v, i, 0.0005, 0.03));
    const thud = tone(rate, 1.6, (t) => 62 - 22 * t, (t) => Math.exp(-t / 0.4) * Math.min(1, t / 0.004), 3, 1.2);
    const rush = biquad(biquad(noise(n, rand), "low", 700, 0.6, rate), "high", 90, 0.7, rate).map((v, i) => at(v, i, 0.05, 1.5));
    const roll = biquad(noise(n, rand), "low", 160, 0.8, rate).map((v, i) => at(v, i, 0.3, 3) * (0.7 + 0.3 * Math.sin((TAU * 1.3 * i) / rate)));
    return peakTo(mix([crack, 1], [thud, 1.2], [rush, 1.4], [roll, 2.2]), 0.708);
  },
  // a street's windows going at once: one wash of breaking glass, then shards falling for a while
  glass(rate, rand) {
    const wash = biquad(noise(Math.floor(rate * 0.5), rand), "high", 2500, 0.7, rate).map((v, i) => v * Math.exp(-i / (rate * 0.12)));
    const shards = grains(rate, 3.6, 500, (t) => Math.exp(-t / 0.9), 2800, 9000, rand);
    return peakTo(echo(mix([wash, 0.8], [shards, 1]), rate, [[0.18, 0.25], [0.45, 0.12]], 0.3), 0.708);
  },
  // car alarms going in the streets below, far off and out of time with one another: some two-tone, some sweeping
  alarm(rate, rand) {
    const L = 12, x = new Float32Array(rate * (L + 1));
    for (let k = 0; k < 7; k++) {
      const f0 = 900 + rand() * 1700, per = 0.35 + rand() * 0.7, g = 0.3 + rand() * 0.7, t0 = rand() * per, sweep = rand() < 0.5;
      for (let i = 0, ph = 0; i < x.length; i++) {
        const u = ((i / rate + t0) % per) / per;
        ph += (TAU * f0 * (sweep ? 0.8 + 0.5 * u : u < 0.5 ? 1 : 1.26)) / rate;
        x[i] += Math.sin(ph) * g * (sweep || u < 0.45 || (u > 0.5 && u < 0.95) ? 1 : 0);
      }
    }
    return rmsTo(looped(biquad(biquad(x, "low", 2600, 0.7, rate), "high", 500, 0.7, rate), rate), 0.03);
  },
};

/**
 * The pack's files as { name, kind, foot?, loop?, pre?, data: ArrayBuffer }:
 * a list module { PARTS: { part: () => import(module) } }, each module
 * { SOUNDS, DATA }, DATA its MP3s end to end in base64 and SOUNDS whose bytes
 * are whose.
 */
async function packFiles(list) {
  const mods = await Promise.all(Object.values(list.PARTS ?? {}).map((f) => f()));
  const out = [];
  for (const m of mods) {
    const raw = atob(m.DATA);
    let at = 0;
    for (const s of m.SOUNDS) {
      const b = new Uint8Array(s.bytes);
      for (let i = 0; i < b.length; i++) b[i] = raw.charCodeAt(at + i);
      at += s.bytes;
      out.push({ ...s, data: b.buffer });
    }
  }
  return out;
}

/**
 * The soundscape on `ctx`, played into `out`: the voices at once, and
 * load(list) brings in the recordings of a pack's list module. Returns
 * { load, update(t, { pos, yaw, gust }), shot(name),
 *   boot(ground, foot) -> { pool | buffer, level, recorded } | null, state }.
 */
export function createScape(ctx, out, scape, rand) {
  const RATE = Math.min(ctx.sampleRate, 32000);
  const made = {};
  const voice = (v, again) => {
    // a ground's voice is made afresh for each of its first four boots
    const list = (made[v] ||= []);
    if (again && list.length < 4) list.push(null);
    const i = again ? (list.length < 4 ? list.length - 1 : Math.floor(rand() * list.length)) : 0;
    if (!list[i]) {
      const x = VOICES[v](RATE, rand);
      const b = ctx.createBuffer(1, x.length, RATE);
      b.copyToChannel(x, 0);
      list[i] = b;
    }
    return list[i];
  };
  const taken = { beds: {}, takes: {}, steps: {} };
  const state = { calls: [], shots: [], grounds: {}, recorded: 0, made: 0 };
  const gain = (v) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const panner = () => {
    const p = ctx.createPanner();
    p.panningModel = "HRTF";
    p.distanceModel = "inverse";
    p.rolloffFactor = 0; // how loud is set by hand, from how far; the panner gives the direction
    return p;
  };
  const place = (p, [x, y, z]) => {
    if (p.positionX) (p.positionX.value = x), (p.positionY.value = y), (p.positionZ.value = z);
    else p.setPosition(x, y, z);
  };
  const L = ctx.listener;
  const here = { x: 0, y: 1.6, z: 0 };

  // beds: a voice at once, the recording faded in over it when the pack is in.
  // The voices come out louder than the recordings make-sounds.mjs levels (the
  // night forest's crickets, canopy and brook by 6.0, 4.8 and 5.2 dB): this
  // brings them down to the recordings, so the package sounds like the site
  // and its boots are not under the wind
  const SYNTH_BEDS = 0.53;
  const play = (buffer, into, loop, pre) => {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    if (loop) (s.loopStart = pre), (s.loopEnd = pre + loop);
    const fade = gain(0);
    s.connect(fade).connect(into);
    s.start(ctx.currentTime + 0.01, (pre ?? 0) + rand() * (loop ?? buffer.duration));
    return { s, fade };
  };
  const beds = (scape.beds ?? []).map((b) => {
    const level = gain(0);
    if (b.at) {
      // from where it is, and a little of it everywhere: a brook in a gully fills the gully
      const p = panner();
      place(p, b.at);
      level.connect(p).connect(out);
      level.connect(gain(0.35)).connect(out);
    } else level.connect(out);
    const synth = play(voice(b.voice), level);
    synth.fade.gain.value = SYNTH_BEDS;
    // (base: the level asked for; level is the bed's own gain from here on)
    // (drive: a bed the scene plays by hand, cue: true, is silent until the scene says how loud: bed(name, v))
    return { ...b, base: b.level, level, synth, rec: null, drive: b.cue ? 0 : 1 };
  });
  const bedLevel = (b, gust) => {
    let v = b.base * b.drive * (1 + (b.gust ?? 0) * (gust - 0.3));
    if (b.at) {
      const d = Math.hypot(here.x - b.at[0], here.y - b.at[1], here.z - b.at[2]);
      v *= Math.max(0.12, Math.min(1, (b.near ?? 10) / Math.max(d, 1)));
    }
    return Math.max(0, v);
  };

  // calls: when each comes next, and nothing over another
  const calls = (scape.calls ?? []).map((c) => ({ ...c, next: -1 }));
  let quietTill = 0;
  // (from: where the place says the call comes from, or none for anywhere `dist` away)
  function playCall(c, t, from) {
    const takes = taken.takes[c.name];
    const recorded = !!takes?.length;
    const buffer = recorded ? takes[Math.floor(rand() * takes.length)] : voice(c.voice);
    let d, at;
    if (from) (at = from), (d = Math.max(1, Math.hypot(at[0] - here.x, at[1] - here.y, at[2] - here.z)));
    else {
      d = c.dist[0] + rand() * (c.dist[1] - c.dist[0]);
      const a = rand() * TAU, h = c.high ? c.high[0] + rand() * (c.high[1] - c.high[0]) : 0;
      at = [here.x + Math.sin(a) * d, here.y + h, here.z + Math.cos(a) * d];
    }
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = 0.96 + rand() * 0.08;
    // nearer than the far end is louder (as 1 / distance), and the air takes the top off far ones
    const g = gain(c.level * Math.min(2, c.dist[1] / Math.max(d, 1)) * (0.8 + rand() * 0.3));
    const air = ctx.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = Math.max(2200, 16000 * Math.exp(-d / 220));
    const p = panner();
    place(p, at);
    s.connect(air).connect(g).connect(p).connect(out);
    s.start(ctx.currentTime + 0.02);
    state.calls.push({ name: c.name, t, d: Math.round(d), recorded, placed: !!from });
    if (!c.cue) quietTill = t + buffer.duration + 1.5;
  }

  return {
    state,
    /** Bring a pack's recordings in ({ PARTS }): they take over each name once decoded. */
    load(list) {
      return packFiles(list)
        .then((files) =>
          Promise.all(
            files.map((f) =>
              ctx.decodeAudioData(f.data.slice(0)).then(
                (buffer) => ({ ...f, buffer }),
                () => null, // one that will not decode is left to its voice
              ),
            ),
          ),
        )
        .then((files) => {
          for (const f of files) {
            if (!f) continue;
            if (f.kind === "bed") taken.beds[f.name] ||= f;
            else if (f.kind === "step") ((taken.steps[f.name] ||= [[], []])[f.foot === "right" ? 1 : 0]).push(f.buffer);
            else (taken.takes[f.name] ||= []).push(f.buffer);
          }
          const now = ctx.currentTime;
          for (const b of beds) {
            const f = taken.beds[b.name];
            if (!f) continue;
            b.rec = play(f.buffer, b.level, f.loop, f.pre);
            b.rec.fade.gain.setTargetAtTime(1, now, 0.4);
            b.synth.fade.gain.setTargetAtTime(0, now, 0.4);
            b.synth.s.stop(now + 3);
          }
        });
    },
    update(t, { pos, yaw = 0, gust = 0, from = null }) {
      if (pos) (here.x = pos.x), (here.y = pos.y), (here.z = pos.z);
      const now = ctx.currentTime;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if (L.positionX) {
        L.positionX.setTargetAtTime(here.x, now, 0.05), L.positionY.setTargetAtTime(here.y, now, 0.05), L.positionZ.setTargetAtTime(here.z, now, 0.05);
        L.forwardX.setTargetAtTime(fx, now, 0.05), L.forwardY.setTargetAtTime(0, now, 0.05), L.forwardZ.setTargetAtTime(fz, now, 0.05);
        L.upX.value = 0, L.upY.value = 1, L.upZ.value = 0;
      } else {
        L.setPosition(here.x, here.y, here.z);
        L.setOrientation(fx, 0, fz, 0, 1, 0);
      }
      for (const b of beds) b.level.gain.setTargetAtTime(bedLevel(b, gust), now, b.cue ? 0.12 : 0.3);
      for (const c of calls) {
        if (c.cue) continue;
        if (c.next < 0) {
          const [a, z] = c.first ?? c.every;
          c.next = t + a + rand() * (z - a);
        }
        if (t < c.next) continue;
        if (t < quietTill) {
          c.next = quietTill + rand() * 2;
          continue;
        }
        // the place's animals: from the one that makes it, or later when none can
        const at = from ? from(c.name, here) : undefined;
        if (at === null) {
          c.next = t + 2 + rand() * 4;
          continue;
        }
        playCall(c, t, at);
        c.next = t + c.every[0] + rand() * (c.every[1] - c.every[0]);
      }
    },
    /** How loud a bed the scene plays by hand is now (0: silent; 1: its level in config.js); false for a name the scene lacks. */
    bed(name, v) {
      const b = beds.find((x) => x.name === name && x.cue);
      if (!b) return false;
      b.drive = Math.max(0, v);
      return true;
    },
    /** For checks: each bed's name and how loud the scene has it. */
    get beds() {
      return beds.map((b) => ({ name: b.name, drive: b.drive, recorded: !!b.rec }));
    },
    /** A call from a point the place names ([x, y, z]): a cue as an animal runs off; false for a name the scene lacks. */
    callAt(name, at, t = ctx.currentTime) {
      const c = calls.find((x) => x.name === name);
      if (!c) return false;
      playCall(c, t, at);
      return true;
    },
    /** A call now, by name, wherever it falls (record-sound.mjs plays each in turn); false for a name the scene lacks. */
    call(name, t = ctx.currentTime) {
      const c = calls.find((x) => x.name === name);
      if (!c) return false;
      playCall(c, t);
      return true;
    },
    /** One of the wearer's own sounds (a switch); false when the scene has no such shot. */
    shot(name) {
      const s = scape.shots?.[name];
      if (!s) return false;
      const takes = taken.takes[name];
      const src = ctx.createBufferSource();
      src.buffer = takes?.length ? takes[Math.floor(rand() * takes.length)] : voice(s.voice);
      src.connect(gain(s.level)).connect(out);
      src.start(ctx.currentTime + 0.005);
      state.shots.push({ name, recorded: !!takes?.length });
      return true;
    },
    /** A boot on `ground`: its recordings where there are some, its voice where not; null for a ground the scene does not name. */
    boot(ground, foot) {
      const g = scape.grounds?.[ground];
      if (!g) return null;
      state.grounds[ground] = (state.grounds[ground] ?? 0) + 1;
      const pool = taken.steps[ground]?.[foot];
      if (pool?.length) {
        state.recorded++;
        return { pool, level: g.level ?? 1, recorded: true };
      }
      state.made++;
      return { buffer: voice(g.voice, true), level: g.level ?? 1, recorded: false };
    },
  };
}
