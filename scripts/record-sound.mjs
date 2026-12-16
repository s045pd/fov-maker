#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Hear a scene without ears: record its sound as the page would play it,
// count the boots against the camera's bounces, weigh the boots against the
// wind, and write the recordings for someone to listen to.
//
//   node <skill>/scripts/record-sound.mjs <slug | kit> [--out <dir>] [--seconds 16, or 48 with a soundscape]
//        [--speed <m/s>] [--no-pack] [--root <asset root>]
//
// With a soundscape (config.js SOUNDSCAPE, kit/scape.js) it also walks
// across each ground in turn, records every call and shot once in a fourth
// recording (calls.wav), and measures each recording as a broadcaster would
// (EBU R128 loudness, true peak, clipped samples) with ffmpeg: a clipped
// sample or a true peak above -1 dBTP is a fault. Where the place's sound
// follows the place's own clock (a scene with a cues.js: something happens
// at a set second and what is heard changes with it), a fifth recording,
// event.wav, is that clock played through once from the page's own walk.
//
// Nobody who builds these scenes can hear them, and nothing in a capture or a
// lookdev frame has sound in it. Whiteout Polar Station played two boots for
// every bounce of the camera for five versions, each a thin puff of noise,
// until someone walked it with the sound on. This script is
// the check that would have said so.
//
// It drives the scene's own sound.js, alone, sixty times a second with the
// walker's step phase exactly as player.js advances it, into an offline audio
// context (no speakers, and faster than real time). Three
// recordings: standing still (the wind and weather alone), the boots alone,
// and the walk as it is heard. It prints
//   - boots a second against bounces of the camera a second (they must match),
//   - where in the bounce a boot lands (just before the low point),
//   - how loud a boot is beside the wind between gusts and in a gust, weighed
//     as the ear weighs it (A-weighting, the loudest tenth of a second),
// writes walk.wav, boots.wav and still.wav, and exits 1 when the count or the
// landing is off (how loud is only noted: that is for a listener's ear).
// --no-pack records the synthesis where a scene has recorded steps (what the
// download package plays). Send walk.wav with the report: a number
// says whether a boot is on time and how loud, never whether it sounds right.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { args, askedOf, serve, launch } from "./lib.mjs";

const { flags, rest } = args();
const slug = rest[0];
if (!slug) {
  console.error("usage: record-sound.mjs <slug | kit> [--out dir] [--seconds 16, or 48 with a soundscape] [--speed m/s] [--no-pack] [--root dir]");
  process.exit(2);
}
const seconds0 = flags.seconds ? Number(flags.seconds) : null;
const out = path.resolve(flags.out ?? path.join(tmpdir(), "fov-maker", slug, "sound"));
mkdirSync(out, { recursive: true });

const { server, url, dir } = await serve(slug, flags.root);
// a silent page, as asked at the brief (config.js ASKED.sound), has nothing to record
if ((await askedOf(dir))?.sound?.by === "none") {
  await server.close();
  console.log(`SKIP ${slug}: a silent page was asked for at the brief (config.js ASKED.sound)`);
  process.exit(0);
}
// the walker's step, read from the scene's own player.js so this cannot drift from it
const player = readFileSync(path.join(dir, "player.js"), "utf8");
// (the steps a second are config.js BODY.gait's, else the numbers written after ??)
const pace = /const freq = speed > ([\d.]+) \? (?:G\.runCadence \?\? )?([\d.]+) : (?:G\.cadence \?\? )?([\d.]+);\s*\n\s*phase \+= dt \* freq \* Math\.PI \* 2 \* Math\.min\(1, speed \/ ([\d.]+)\);/.exec(player);
if (!pace || !/const bob = Math\.cos\(phase\) \* /.test(player)) {
  console.error("player.js no longer advances its step phase the way this script expects (freq from BODY.gait, phase += dt * freq * 2π, bob = cos(phase)); a scene made before BODY.gait: copy the kit's player.js step cycle over, or bring record-sound.mjs up to date with it first");
  process.exit(2);
}
const [runAbove, runFreq, walkFreq, full] = pace.slice(1).map(Number);
const gaitRead = /G\.cadence \?\?/.test(player);

const browser = await launch([]);
let report;
try {
  const page = await browser.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const origin = new URL(url()).origin;
  await page.route(`${origin}/__record`, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>record</title>" }));
  if (flags["no-pack"]) await page.route(`**/demos/${slug}/sound.js`, (route) => route.fulfill({ contentType: "text/javascript; charset=utf-8", body: readFileSync(path.join(dir, "sound.js"), "utf8").replace(/^const SOUND_PACK = .*$/m, "const SOUND_PACK = null;") }));
  await page.goto(`${origin}/__record`);
  report = await page.evaluate(
    async ({ slug, seconds0, speed, runAbove, runFreq, walkFreq, full, gaitRead }) => {
      const RATE = 48000;
      const { WEATHER, BODY, DAY, SOUNDSCAPE } = await import(`/demos/${slug}/config.js`);
      const scape = SOUNDSCAPE ?? null;
      // a soundscape's calls come tens of seconds apart: a minute's walk hears some
      const seconds = seconds0 ?? (scape ? 48 : 16);
      const grounds = Object.keys(scape?.grounds ?? {});
      const { createSound } = await import(`/demos/${slug}/sound.js`);
      const walk = speed ?? BODY.walk;
      const snow = DAY && WEATHER.snow > 0 ? WEATHER.snow : 0;
      const seeded = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      // a place whose sound follows its own clock keeps that in cues.js (references/sound.md, section 6)
      const cuesOf = scape ? (await import(`/demos/${slug}/cues.js`).catch(() => null))?.soundCues ?? null : null;
      async function record(kind) {
        // (a cue is played by the place, on its own clock: calls.wav leaves it to event.wav where there is one)
        const calls = kind === "calls" ? [...(scape?.calls ?? []).map((c) => ["call", c.name]), ...Object.keys(scape?.shots ?? {}).map((n) => ["shot", n])] : [];
        const cues = kind === "event" ? cuesOf() : null;
        const span = kind === "calls" ? 1 + calls.length * 6.5 : cues ? cues.seconds : seconds;
        const off = new OfflineAudioContext(2, Math.ceil(span * RATE), RATE);
        // sound.js asks its context whether it is running; an offline one only says so while it renders
        const ctx = new Proxy(off, { get: (t, k) => (k === "state" ? "running" : typeof t[k] === "function" ? t[k].bind(t) : t[k]) });
        const Real = window.AudioContext;
        window.AudioContext = function () {
          return ctx;
        };
        const weather = kind === "boots" ? { rain: 0, gusts: 0, wet: WEATHER.wet, snow: snow > 0 ? 1e-9 : 0 } : { rain: WEATHER.rainSound ?? WEATHER.rain, gusts: WEATHER.gusts, wet: WEATHER.wet, snow };
        // the boots alone: the soundscape's grounds and nothing else of it
        const sound = createSound({ ...weather, rand: seeded(20261202), scape: scape && (kind === "boots" ? { grounds: scape.grounds } : kind === "calls" ? { calls: (scape.calls ?? []).map((c) => ({ ...c, first: [1e9, 1e9] })), shots: scape.shots } : scape) });
        sound.start();
        window.AudioContext = Real;
        for (let k = 0; k < 400 && sound.footsteps?.pack === "wanted"; k++) await new Promise((r) => setTimeout(r, 25));
        const sp0 = kind === "still" || kind === "calls" ? 0 : walk;
        const G = gaitRead ? BODY.gait ?? {} : {};
        const freq = sp0 > runAbove ? G.runCadence ?? runFreq : G.cadence ?? walkFreq;
        const falls = [];
        let phase = 0, i = 0, seen = 0;
        // a throw inside a step leaves the render suspended for ever, with
        // nothing printed: catch it, stop rendering and report it
        let broke = null;
        const tick = () => {
          try {
            step();
          } catch (e) {
            broke = e;
          }
          if (!broke && ++i / 60 < span - 0.02) off.suspend(i / 60).then(tick);
          off.resume();
        };
        const step = () => {
          const T = i / 60;
          // the place's own clock, where it has one: the page's own walk, standing where it stands, and its cues
          const here = cues?.where ? cues.where(T) : null, next = cues?.where ? cues.where(T + 1 / 60) : null;
          const sp = here ? Math.min(walk, Math.hypot(next[0] - here[0], next[1] - here[1]) * 60) : sp0;
          if (cues) cues.play(T, sound, [here?.[0] ?? 0, BODY.eye, here?.[1] ?? 0]);
          phase += (1 / 60) * freq * Math.PI * 2 * Math.min(1, sp / full);
          // the wind comes and goes at the walker's pace (a stand-in for player.js's noise)
          const gust = Math.max(0, Math.sin(T * 0.99) * 0.5 + Math.sin(T * 2.28 + 1.7) * 0.3 + Math.sin(T * 4.06 + 0.4) * 0.2) * WEATHER.gusts;
          // walking straight on, across each of the soundscape's grounds in turn
          const ground = cues?.ground ? cues.ground() : grounds.length ? grounds[Math.min(grounds.length - 1, Math.floor((T / span) * grounds.length))] : null;
          sound.update(T, { gust, speed: sp, stepPhase: phase, strikes: [], openness: 1, pos: here ? { x: here[0], y: BODY.eye, z: here[1] } : { x: 0, y: BODY.eye, z: -sp * T }, yaw: here ? Math.atan2(-(next[0] - here[0]), -(next[1] - here[1])) || Math.PI : 0, ground, from: cues?.from ?? null });
          // each call and shot once, in turn (and the calls' own clock held off)
          const due = calls[Math.round((T - 1) / 6.5)];
          if (due && Math.abs(T - 1 - Math.round((T - 1) / 6.5) * 6.5) < 0.5 / 60) (due[0] === "call" ? sound.call(due[1]) : sound.shot(due[1]));
          const n = sound.footsteps?.sounded ?? 0;
          if (n !== seen) falls.push(...Array(n - seen).fill([T, phase]));
          seen = n;
        };
        off.suspend(0).then(tick);
        const buf = await off.startRendering();
        if (broke) throw new Error(`${kind}: ${broke?.stack ?? broke}`);
        return { left: buf.getChannelData(0), right: buf.getChannelData(1), falls, bounces: phase / (Math.PI * 2), steps: sound.footsteps ?? null, heard: sound.heard ?? null, order: calls };
      }
      // A-weighting at 48 kHz (IEC 61672), then the level of every tenth of a second
      const B = [0.234301792299513, -0.468603584599026, -0.234301792299513, 0.937207169198054, -0.234301792299515, -0.468603584599025, 0.234301792299513];
      const A = [1, -4.113043408775871, 6.553121752655047, -4.990849294163381, 1.785737302937573, -0.246190595319487, 0.011224250033231];
      const tenths = ({ left, right }) => {
        const x = new Float64Array(7), y = new Float64Array(7), levels = [];
        let sum = 0;
        for (let i = 0; i < left.length; i++) {
          for (let k = 6; k > 0; k--) (x[k] = x[k - 1]), (y[k] = y[k - 1]);
          x[0] = (left[i] + right[i]) / 2;
          let v = B[0] * x[0];
          for (let k = 1; k < 7; k++) v += B[k] * x[k] - A[k] * y[k];
          y[0] = v;
          sum += v * v;
          if ((i + 1) % 4800 === 0) (levels.push(10 * Math.log10(sum / 4800 + 1e-12)), (sum = 0));
        }
        return levels.slice(5).sort((a, b) => a - b); // the first half second is the layers fading in
      };
      const at = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
      const wav = ({ left, right }) => {
        const bytes = new Uint8Array(44 + left.length * 4), v = new DataView(bytes.buffer);
        const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        text(0, "RIFF"), v.setUint32(4, 36 + left.length * 4, true), text(8, "WAVEfmt "), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 2, true);
        v.setUint32(24, RATE, true), v.setUint32(28, RATE * 4, true), v.setUint16(32, 4, true), v.setUint16(34, 16, true), text(36, "data"), v.setUint32(40, left.length * 4, true);
        for (let i = 0; i < left.length; i++) {
          v.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), true);
          v.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), true);
        }
        let s = "";
        for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
        return btoa(s);
      };
      const still = await record("still"), boots = await record("boots"), heard = await record("walk");
      const calls = scape ? await record("calls") : null;
      const event = cuesOf ? await record("event") : null;
      const wind = tenths(still), step = tenths(boots);
      const lead = heard.falls.map(([, phase]) => Math.PI - (phase % (Math.PI * 2)));
      return {
        speed: walk,
        seconds,
        heard: heard.heard,
        calls: calls && { order: calls.order, heard: calls.heard },
        event: event && { seconds: cuesOf().seconds, heard: event.heard, boots: event.falls.length, steps: event.steps },
        boots: heard.falls.length,
        bounces: heard.bounces,
        bootsASecond: heard.falls.length / seconds,
        bouncesASecond: heard.bounces / seconds,
        lead: lead.length ? [Math.min(...lead), Math.max(...lead)] : null,
        steps: heard.steps,
        loud: { windBetweenGusts: at(wind, 0.5), windInAGust: at(wind, 0.95), boot: at(step, 0.99) },
        files: { "walk.wav": wav(heard), "boots.wav": wav(boots), "still.wav": wav(still), ...(calls ? { "calls.wav": wav(calls) } : {}), ...(event ? { "event.wav": wav(event) } : {}) },
      };
    },
    { slug, seconds0, speed: flags.speed ? Number(flags.speed) : null, runAbove, runFreq, walkFreq, full, gaitRead },
  );
  if (problems.length) throw new Error(problems.join("\n"));
} finally {
  await browser.close();
  await server.close();
}

// each recording measured as a broadcaster would: ffmpeg's EBU R128 meter
// (integrated loudness, loudness range, true peak) and the samples at full scale
const measured = {};
for (const [name, data] of Object.entries(report.files)) {
  const bytes = Buffer.from(data, "base64");
  writeFileSync(path.join(out, name), bytes);
  let clipped = 0;
  for (let i = 44; i + 1 < bytes.length; i += 2) if (Math.abs(bytes.readInt16LE(i)) >= 32766) clipped++;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", path.join(out, name), "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  const tail = (r.stderr ?? "").slice((r.stderr ?? "").lastIndexOf("Summary:"));
  const num = (re) => (re.exec(tail) ? Number(re.exec(tail)[1]) : null);
  measured[name] = { lufs: num(/I:\s+(-?[\d.]+) LUFS/), range: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+|-inf) dBFS/), clipped };
}
report.measured = measured;
delete report.files;
writeFileSync(path.join(out, "sound.json"), `${JSON.stringify(report, null, 2)}\n`);
const { loud } = report;
const seconds = report.seconds;
console.log(`${slug}: walking at ${report.speed} m/s for ${seconds} s${flags["no-pack"] ? ", synthesis only" : ""}`);
console.log(`  boots ${report.bootsASecond.toFixed(2)} a second, bounces of the camera ${report.bouncesASecond.toFixed(2)} a second (${report.boots} boots in ${report.bounces.toFixed(1)} bounces)`);
if (report.lead) console.log(`  a boot lands ${report.lead[0].toFixed(2)} to ${report.lead[1].toFixed(2)} rad before the camera's low point (a bounce is 6.28)`);
if (report.steps) console.log(`  ${report.steps.recorded} of ${report.steps.sounded} boots were recordings (pack: ${report.steps.pack})`);
console.log(`  as the ear weighs it: a boot ${loud.boot.toFixed(1)} dB, the wind between gusts ${loud.windBetweenGusts.toFixed(1)} dB, in a gust ${loud.windInAGust.toFixed(1)} dB`);
if (report.steps?.grounds) console.log(`  boots by ground: ${Object.entries(report.steps.grounds).map(([g, n]) => `${g} ${n}`).join(", ")}`);
if (report.heard) console.log(`  calls on the walk: ${report.heard.calls.map((c) => `${c.name} at ${c.t.toFixed(0)} s from ${c.d} m${c.recorded ? "" : " (synthesised)"}`).join(", ") || "none"}`);
if (report.event) console.log(`  event.wav, the place's own clock for ${report.event.seconds} s (cues.js): ${report.event.heard.calls.map((c) => `${c.name} at ${c.t.toFixed(1)} s${c.recorded ? "" : " (synthesised)"}`).join(", ") || "no calls"}; ${report.event.boots} boots${report.event.steps?.grounds ? ` (${Object.entries(report.event.steps.grounds).map(([g, n]) => `${g} ${n}`).join(", ")})` : ""}`);
if (report.calls) console.log(`  calls.wav, every call and shot in turn: ${[...report.calls.heard.calls, ...report.calls.heard.shots].map((c) => `${c.name}${c.recorded ? "" : " (synthesised)"}`).join(", ")}`);
for (const [name, m] of Object.entries(report.measured)) if (m.lufs != null) console.log(`  ${name}: ${m.lufs} LUFS, range ${m.range} LU, true peak ${m.truePeak} dBTP, ${m.clipped} samples at full scale`);
console.log(`  ${out}: walk.wav (as it is heard), boots.wav, still.wav${report.calls ? ", calls.wav" : ""}${report.event ? ", event.wav" : ""}, sound.json`);
const faults = [];
for (const [name, m] of Object.entries(report.measured)) {
  if (m.clipped > 0) faults.push(`${name}: ${m.clipped} samples at full scale (the mix clips)`);
  if (m.truePeak != null && m.truePeak > -1) faults.push(`${name}: true peak ${m.truePeak} dBTP, above -1`);
}
if (report.calls) for (const [kind, name] of report.calls.order) if (![...report.calls.heard.calls, ...report.calls.heard.shots].some((c) => c.name === name)) faults.push(`${kind} ${name} did not play`);
if (Math.abs(report.boots - report.bounces) > 1.5) faults.push(`${report.boots} boots in ${report.bounces.toFixed(1)} bounces of the camera: one boot a bounce is the rule`);
if (report.lead && (report.lead[0] < 0 || report.lead[1] > 1)) faults.push("a boot lands away from the camera's low point");
// how loud is for a listener to judge by ear; these only point at the far ends
if (report.boots && loud.boot > loud.windInAGust + 6) console.log("  note: a boot is far louder than a gust");
if (report.boots && loud.boot < loud.windBetweenGusts - 12) console.log("  note: a boot is more than 12 dB under the weather even between gusts: it will hardly be heard");
for (const f of faults) console.error(`FAULT ${f}`);
process.exit(faults.length ? 1 : 0);
