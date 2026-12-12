#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Every recorded sound of a scene, made with the ElevenLabs API: its beds
// (the place's air, wind, water, insects: gapless loops), its calls and
// happenings (an owl, a far animal, a twig, a door: single takes the scene
// places round the visitor), the wearer's own shots (a switch, a click) and
// its footsteps (cut into single boots, a set for each kind of ground).
//
// Nobody who builds a scene can hear, so this script hears with numbers: each
// take is measured (clipping, true peak, loudness, a loop's seam, how even a
// bed is, what sticks out of it and would repeat every loop, a call's own
// level over its background, a hum), it can ask Speech to Text what it hears
// (a second pair of ears), it keeps the takes that pass and says why it
// dropped the others, and it writes the files for a person to listen to.
//
// The scene's sounds are listed in <app>/scripts/showcase/sounds-<slug>.mjs
// (--init writes one to start from; references/sound.md says how to brief
// each kind and what the checks mean). The pack is written as base64 MP3 to
// <app>/public/demos/_shared/<pack>/, outside the scene's own folder; the
// scene's sound.js imports it when a visitor turns the sound on
// (const SOUND_PACK = () => import("../_shared/<pack>/sounds.js");).
//
//   node <skill>/scripts/make-sounds.mjs <slug> --init   write sounds-<slug>.mjs to start from
//   node <skill>/scripts/make-sounds.mjs <slug>          rebuild the pack from the cached takes
//   --generate           ask ElevenLabs for every take that is not cached
//   --hear               also ask Speech to Text what it hears in each take
//   --only <ids>         only these sounds (comma-separated); the pack is not written
//   --listen <dir>       also write every take, every shipped sound (a loop twice
//                        through) and a table and page to listen from
//   --costs              print what the cached takes cost
//
// A take costs credits (about 11 a second of sound effect when this was
// written; the script prints what each one cost), so it asks for one only
// when told to, and keeps each in <app>/.cache/fov-sounds/<slug>/, keyed on
// its request: cutting, measuring and levelling again cost nothing, and
// changing a brief asks for new takes of that sound only. Keep that folder:
// it is what was paid for. A take that fails is never shipped; a sound left
// with fewer passing takes than it needs stops the script, and the fix is a
// better brief or more takes (another round), never a looser check.
//
// Generating needs ELEVENLABS_API_KEY in the environment (it is never
// printed), and everything here needs ffmpeg on the PATH. What may be done
// with the recordings is set by the terms of the ElevenLabs plan they were
// made under: read them before the files are handed on.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The host app (the folder that holds public/demos/): FOV_APP, or as the other scripts find it. */
const appOf = async () => (process.env.FOV_APP ? path.resolve(process.env.FOV_APP) : (await import("./lib.mjs")).APP);

const API = "https://api.elevenlabs.io";
export const SFX_MODEL = "eleven_text_to_sound_v2";
const STT_MODEL = "scribe_v1";
export const SR = 44100;
/** The longest brief the Sound Effects API takes, in characters. */
const BRIEF_LIMIT = 450;
/** A pack module's size limit in bytes (what the other packs hold to). */
export const MODULE_LIMIT = 1_100_000;
/** Seconds of a loop's end before it, and of its start after it, in its file. */
const ROLL = 0.25;
/** Seconds over which a bed's end is crossfaded into its start. */
const BED_FADE = 1.5;

/**
 * A scene's sounds (the default export of sounds-<slug>.mjs): pack, the
 * folder under public/demos/_shared, and sounds, each
 *   id       unique in the scene; the name config.js SOUNDSCAPE asks for (a step's is its ground)
 *   kind     "bed" a stereo loop; "call" a take as it is, from its first
 *            sound to its last, played somewhere round the visitor; "shot" the
 *            same, played at the visitor (a switch, a click); "steps" a take of
 *            footsteps cut into single boots
 *   seconds  of each take; takes: how many are made; use: how many ship
 *   prompt   the brief (BRIEF_LIMIT characters at most)
 *   hear     what Speech to Text should name in it (a regular expression's
 *            text), if anything: a second opinion, never the only one
 *   not      what it must not be heard as (the same): a take it names so fails
 *   hp       a high-pass in Hz that takes the rumble out
 *   lufs     a bed's level, integrated (EBU R128); calls and shots are set by
 *            peak (PEAK) and the scene's sound.js sets every level in the mix
 *   chirps   true for a bed of insects: a take as steady as hiss fails
 *   events   a call's least and most separate sounds ([1, 4] by default)
 *   influence how closely the model keeps to the brief, 0 to 1 (0.5 by default)
 *   kbps     of the shipped MP3
 */
const KINDS = ["bed", "call", "shot", "steps"];
export function sceneOf(slug, scene) {
  const bad = (what) => new Error(`sounds-${slug}.mjs: ${what}`);
  if (!scene || typeof scene !== "object") throw bad("it exports no default object ({ pack, sounds })");
  // the pack's folder is emptied of its modules before it is written: it is never a folder of anything else
  if (typeof scene.pack !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(scene.pack)) throw bad(`pack ${JSON.stringify(scene.pack)} is not a folder name (lower-case letters, digits and hyphens)`);
  if (!Array.isArray(scene.sounds)) throw bad("sounds is not a list");
  const seen = new Set();
  for (const s of scene.sounds) {
    if (typeof s.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s.id)) throw bad(`an entry's id ${JSON.stringify(s.id)} is not a name`);
    if (seen.has(s.id)) throw bad(`${s.id} is listed twice`);
    seen.add(s.id);
    if (!KINDS.includes(s.kind)) throw bad(`${s.id}: kind ${JSON.stringify(s.kind)} is none of ${KINDS.join(", ")}`);
    if (!(s.seconds > 0)) throw bad(`${s.id}: seconds is not a length`);
    if (!(Number.isInteger(s.takes) && s.takes > 0)) throw bad(`${s.id}: takes is not a count`);
    if (typeof s.prompt !== "string" || !s.prompt.trim()) throw bad(`${s.id}: it has no brief`);
    if (s.prompt.length > BRIEF_LIMIT) throw bad(`${s.id}: its brief is ${s.prompt.length} characters; the API takes ${BRIEF_LIMIT}`);
  }
  return scene;
}

// --- ElevenLabs ------------------------------------------------------------------
const key = process.env.ELEVENLABS_API_KEY;
async function api(pathname, init = {}) {
  if (!key) throw new Error("ELEVENLABS_API_KEY is not set in this environment.");
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${API}${pathname}`, { ...init, headers: { "xi-api-key": key, ...init.headers } });
    if (response.ok) return response;
    const body = await response.text();
    // a payment problem is the account holder's to fix: never retry it
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const wait = 5000 * 2 ** attempt;
      console.log(`  ${response.status}, retrying in ${wait / 1000}s`);
      await new Promise((resolve) => setTimeout(resolve, wait));
      continue;
    }
    throw new Error(`ElevenLabs ${response.status} on ${pathname.split("?")[0]}: ${body.slice(0, 400)}`);
  }
}

export const requestOf = (s) => ({ text: s.prompt, duration_seconds: s.seconds, prompt_influence: s.influence ?? 0.5, ...(s.kind === "bed" ? { loop: true } : {}), model_id: SFX_MODEL });

/** Take `n` of a sound: from the cache, or generated (and cached) when missing. */
/** Where take `n` of a sound is kept: named by its request, so a changed brief is another file. */
export function takeFile(cache, s, n) {
  const hash = createHash("sha256").update(JSON.stringify({ ...requestOf(s), take: n })).digest("hex").slice(0, 12);
  return path.join(cache, `${s.id}-${n}-${hash}.mp3`);
}

/**
 * ffmpeg decodes, measures and cuts every take. Asked for once, before a take
 * is read and before one is paid for; a list with nothing made yet is
 * reported without it.
 */
let ffmpegFound = false;
function needFfmpeg() {
  if (ffmpegFound) return;
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) throw new Error("ffmpeg is not on the PATH: every take is decoded, measured and cut with it");
  ffmpegFound = true;
}

async function take(cache, s, n, generate) {
  const request = requestOf(s);
  const file = takeFile(cache, s, n);
  const made = existsSync(file);
  if (!made && !generate) return null;
  needFfmpeg();
  if (made) return file;
  mkdirSync(path.dirname(file), { recursive: true });
  const response = await api("/v1/sound-generation?output_format=mp3_44100_192", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  const credits = Number(response.headers.get("character-cost")) || null;
  writeFileSync(file.replace(/\.mp3$/, ".json"), `${JSON.stringify({ request, credits, at: new Date().toISOString() }, null, 2)}\n`);
  console.log(`  ${s.id} take ${n}: generated (${credits ?? "?"} credits)`);
  return file;
}

/** What Speech to Text hears in a take, sounds included: a second pair of ears. */
async function hear(file, generate) {
  const out = file.replace(/\.mp3$/, ".heard.json");
  if (existsSync(out)) return JSON.parse(readFileSync(out, "utf8")).text;
  if (!generate) return null;
  const form = new FormData();
  form.append("model_id", STT_MODEL);
  form.append("language_code", "en"); // (left to guess, it names a bed's hiss in Hindi or Italian)
  form.append("tag_audio_events", "true");
  form.append("file", new Blob([readFileSync(file)], { type: "audio/mpeg" }), "take.mp3");
  const { text } = await (await api("/v1/speech-to-text", { method: "POST", body: form })).json();
  writeFileSync(out, `${JSON.stringify({ text }, null, 2)}\n`);
  return text;
}

// --- audio -----------------------------------------------------------------------
function run(command, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("close", (code) => (code === 0 ? resolve({ stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString() }) : reject(new Error(`${command} exited ${code}: ${Buffer.concat(err).toString().slice(-400)}`))));
    child.on("error", reject); // it could not be started at all
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
const interleave = (left, right) => {
  const out = new Float32Array(left.length * 2);
  for (let i = 0; i < left.length; i++) (out[2 * i] = left[i]), (out[2 * i + 1] = right[i]);
  return Buffer.from(out.buffer);
};
/** A file's samples at SR, two channels; `filter` is an ffmpeg audio filter. */
export async function decode(file, filter) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, ...(filter ? ["-af", filter] : []), "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"]);
  const pcm = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
  const left = new Float32Array(pcm.length / 2), right = new Float32Array(pcm.length / 2);
  for (let i = 0; i < left.length; i++) (left[i] = pcm[2 * i]), (right[i] = pcm[2 * i + 1]);
  return { left, right };
}
/**
 * Loudness as EBU R128 has it: integrated (LUFS), the loudness range (LU) and
 * the true peak (dBTP, four times oversampled), from ffmpeg's ebur128.
 */
export async function loudness(left, right = left) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", "-", "-af", "ebur128=framelog=quiet:peak=true", "-f", "null", "-"], interleave(left, right));
  const sum = stderr.slice(stderr.lastIndexOf("Summary"));
  const num = (re) => {
    const m = re.exec(sum);
    return m ? Number(m[1]) : NaN;
  };
  return { lufs: num(/I:\s+(-?[\d.]+|-inf) LUFS/), range: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+|-inf) dBFS/) };
}
async function mp3(left, right, kbps, mono) {
  const input = mono ? Buffer.from(left.buffer, left.byteOffset, left.length * 4) : interleave(left, right);
  const args = ["-v", "error", "-f", "f32le", "-ar", String(SR), "-ac", mono ? "1" : "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", `${kbps}k`, "-map_metadata", "-1", "-id3v2_version", "0", "-write_xing", "1", "-f", "mp3", "-"];
  return (await run("ffmpeg", args, input)).stdout;
}
const rms = (x, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / Math.max(1, to - from));
};
const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
const mono = ({ left, right }) => Float32Array.from(left, (v, i) => (v + right[i]) / 2);

/**
 * What every take is held to, whatever it is: clipping (three or more samples
 * in a row held flat near full scale: a crest that was cut off, not one that
 * merely passes 0.98, which every loud low note does), the DC offset, and the
 * peak. Returns the numbers and the faults.
 */
export function basics({ left, right }) {
  let clipped = 0, sum = 0;
  for (const ch of [left, right]) {
    let run = 0;
    for (let i = 1; i < ch.length; i++) {
      sum += ch[i];
      if (Math.abs(ch[i]) >= 0.98 && Math.abs(ch[i] - ch[i - 1]) < 5e-4) {
        if (++run === 2) clipped++;
      } else run = 0;
    }
  }
  const dc = sum / (left.length * 2);
  const peak = Math.max(peakOf(left), peakOf(right));
  const faults = [];
  if (clipped) faults.push(`clipped: ${clipped} crest${clipped > 1 ? "s" : ""} held flat at full scale`);
  if (Math.abs(dc) > 0.005) faults.push(`a DC offset of ${dc.toFixed(4)}`);
  if (peak < 0.0126) faults.push(`too faint: the model's idea of silence (${db(peak).toFixed(0)} dBFS)`);
  return { clipped, dc, peak, faults };
}

// A long-term spectrum (Hann windows of 4096, half overlapping) in dB, to find a
// hum: a narrow peak far above its neighbours is a tone a loop repeats forever.
function spectrum(x) {
  const N = 4096, half = N / 2;
  const acc = new Float64Array(half);
  const re = new Float64Array(N), im = new Float64Array(N);
  let frames = 0;
  for (let at = 0; at + N <= x.length && frames < 400; at += half, frames++) {
    for (let i = 0; i < N; i++) (re[i] = x[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))), (im[i] = 0);
    fft(re, im);
    for (let k = 0; k < half; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
  }
  return Array.from(acc, (v) => 10 * Math.log10(v / Math.max(1, frames) + 1e-20));
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len)
      for (let k = 0, cr = 1, ci = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr, im[i + k] = ui + vi, re[i + k + len / 2] = ur - vr, im[i + k + len / 2] = ui - vi; // prettier-ignore
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
  }
}
/** The strongest narrow peak between 40 Hz and 4 kHz, in dB over the median of the 40 bins round it. */
export function humOf(x) {
  const s = spectrum(x);
  const bin = SR / 4096;
  let worst = { over: 0, hz: 0 };
  for (let k = Math.ceil(40 / bin); k < 4000 / bin; k++) {
    const around = [];
    for (let j = k - 20; j <= k + 20; j++) if (Math.abs(j - k) > 2 && j > 0) around.push(s[j]);
    const over = s[k] - mid(around);
    if (over > worst.over && s[k] >= s[k - 1] && s[k] >= s[k + 1]) worst = { over, hz: k * bin };
  }
  return worst;
}

/** How even a bed is: each half second's level against the median, in dB, and what sticks out. */
export function evenness({ left, right }) {
  const w = Math.round(0.5 * SR);
  const levels = [];
  for (let i = 0; i + w <= left.length; i += w) levels.push(db(Math.hypot(rms(left, i, i + w), rms(right, i, i + w))));
  const m = mid(levels);
  return { low: Math.min(...levels) - m, high: Math.max(...levels) - m, at: (levels.indexOf(Math.max(...levels)) * 0.5).toFixed(1) };
}

/** The loop: the take less the crossfade, its end faded into its start at equal power. */
function bedCut({ left, right }) {
  const x = Math.round(BED_FADE * SR);
  const length = left.length - x - Math.round(0.1 * SR);
  const loop = (ch) => {
    const out = ch.slice(0, length);
    for (let i = 0; i < x; i++) {
      const w = (i / x) * (Math.PI / 2);
      out[i] = ch[i] * Math.sin(w) + ch[length + i] * Math.cos(w);
    }
    return out;
  };
  return { left: loop(left), right: loop(right) };
}
const withRolls = (ch) => {
  const roll = Math.round(ROLL * SR);
  const out = new Float32Array(ch.length + 2 * roll);
  out.set(ch.subarray(ch.length - roll), 0);
  out.set(ch, roll);
  out.set(ch.subarray(0, roll), roll + ch.length);
  return out;
};
const twice = (ch) => {
  const out = new Float32Array(ch.length * 2);
  out.set(ch, 0);
  out.set(ch, ch.length);
  return out;
};
/**
 * A shipped loop's seam, measured in its decoded file: what plays after the
 * loop's end is the file's own start, so the two stretches must be the same
 * sound (their correlation over 50 ms), the step from the loop's last sample
 * to its first must be no larger than steps inside it (a click), and the
 * level must not jump across it (the 0.2 s before against the 0.2 s after).
 */
export async function seamOf(bytes, loop) {
  const scratch = path.join(tmpdir(), `fov-seam-${process.pid}.mp3`);
  writeFileSync(scratch, bytes);
  const { left } = await decode(scratch);
  rmSync(scratch);
  const a = Math.round(ROLL * SR), b = a + Math.round(loop * SR), n = Math.round(0.05 * SR);
  let sab = 0, saa = 0, sbb = 0; // prettier-ignore
  for (let i = 0; i < n; i++) (sab += left[a + i] * left[b + i]), (saa += left[a + i] ** 2), (sbb += left[b + i] ** 2);
  let largest = 0;
  for (let i = a + 1; i < b; i++) largest = Math.max(largest, Math.abs(left[i] - left[i - 1]));
  // the level across the seam, against how much it moves from one half second to the next anywhere else
  const w = Math.round(0.5 * SR);
  const moves = [];
  for (let i = a + w; i + w <= b; i += w) moves.push(Math.abs(db(rms(left, i, i + w)) - db(rms(left, i - w, i))));
  return { match: sab / (Math.sqrt(saa * sbb) || 1), step: Math.abs(left[a] - left[b - 1]) / (largest || 1), jump: db(rms(left, a, a + w)) - db(rms(left, b - w, b)), usual: mid(moves) };
}

/**
 * Whether a bed holds chirps (crickets, bush crickets) and not a hiss: the
 * level of its 3 to 9 kHz band over 10 ms windows, its spread against its
 * mean. A steady hiss of that width spreads about 0.2; chirps, 0.3 and more.
 * (Round 1 of the first forest shipped a "cricket chorus" that was static:
 * Speech to Text called it so, and this is the number that agreed.)
 */
export async function chirpsOf(file) {
  const { left } = await decode(file, "highpass=f=3000,highpass=f=3000,lowpass=f=9000,lowpass=f=9000");
  const w = Math.round(0.01 * SR), env = [];
  for (let i = 0; i + w <= left.length; i += w) env.push(rms(left, i, i + w));
  const mean = env.reduce((x, y) => x + y, 0) / env.length;
  return Math.sqrt(env.reduce((x, y) => x + (y - mean) ** 2, 0) / env.length) / (mean || 1);
}

/** A gentle limiter: below the knee nothing changes. */
const limit = (x, knee) => {
  const a = Math.abs(x);
  return a <= knee ? x : Math.sign(x) * (knee + (1 - knee) * 0.92 * Math.tanh((a - knee) / ((1 - knee) * 0.92)));
};
const scaled = (x, gain, knee = 0.75) => Float32Array.from(x, (v) => limit(v * gain, knee));
/** The peak calls and shots are mastered to (-3 dBFS): the scene sets every level in the mix. */
const PEAK = 0.708;

/** The level of a mono signal, smoothed over about 8 ms. */
function envelope(x) {
  const out = new Float32Array(x.length);
  const k = Math.exp(-1 / (0.008 * SR));
  let e = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    e = a > e ? a : a + (e - a) * k;
    out[i] = e;
  }
  return out;
}
/**
 * The separate sounds of a call, and its background: where the level rises
 * `over` dB above the take's floor (its quietest tenth) and within `below` dB
 * of its loudest, and falls 8 dB under that again, joined across gaps shorter
 * than `gap` seconds (a call's syllables are one sound; a second hoot after a
 * pause is another).
 */
export function eventsOf(x, { over = 18, below = 26, gap = 0.25 } = {}) {
  const env = envelope(x);
  const sorted = Float32Array.from(env).sort();
  const floor = Math.max(sorted[Math.floor(sorted.length * 0.1)], 1e-5);
  const top = sorted[sorted.length - 1];
  // a sound is what rises `over` dB above the floor and to within `below` dB of the loudest
  const on = Math.max(floor * 10 ** (over / 20), top * 10 ** (-below / 20)), off = on / 2.5;
  const found = [];
  let start = -1, quiet = 0;
  for (let i = 0; i < x.length; i++) {
    if (start < 0) {
      if (env[i] > on) (start = i), (quiet = 0);
    } else if (env[i] < off) {
      if (++quiet > gap * SR) {
        found.push([start, i - quiet]);
        start = -1;
      }
    } else quiet = 0;
  }
  if (start >= 0) found.push([start, x.length]);
  return { floor, top, snr: db(top / floor), events: found.map(([a, b]) => ({ a: Math.max(0, a - Math.round(0.006 * SR)), b, peak: peakOf(x.subarray(a, b)) })) };
}
function piece(x, a, b, fadeOut) {
  const out = x.slice(a, b);
  const fi = Math.min(out.length, Math.round(0.003 * SR)), fo = Math.min(out.length, Math.round(fadeOut * SR));
  for (let i = 0; i < fi; i++) out[i] *= i / fi;
  for (let i = 0; i < fo; i++) out[out.length - 1 - i] *= i / fo;
  return out;
}

// --- each kind ---------------------------------------------------------------------
/** A bed: measured as a take, then cut into a loop, levelled, and its seam measured in the shipped file. */
async function makeBed(s, file) {
  const raw = await decode(file, `highpass=f=${s.hp ?? 40}:poles=2`);
  const b = basics(raw);
  const faults = [...b.faults];
  const even = evenness(raw);
  // something that sticks out of a bed is heard again every loop
  if (even.high > 6) faults.push(`something sticks out ${even.high.toFixed(1)} dB at ${even.at} s, and would repeat every loop`);
  if (even.low < -10) faults.push(`it drops out ${(-even.low).toFixed(1)} dB somewhere`);
  const hum = humOf(mono(raw));
  if (hum.over > 18) faults.push(`a hum ${hum.over.toFixed(0)} dB over its neighbours at ${hum.hz.toFixed(0)} Hz`);
  const cut = bedCut(raw);
  const before = await loudness(cut.left, cut.right);
  const gain = 10 ** (((s.lufs ?? -30) - before.lufs) / 20);
  const left = scaled(cut.left, gain), right = scaled(cut.right, gain);
  const loop = left.length / SR;
  const bytes = await mp3(withRolls(left), withRolls(right), s.kbps ?? 96, false);
  const seam = await seamOf(bytes, loop);
  // (a bed of noise never comes back sample for sample out of an MP3: 0.8 is still the same sound)
  if (seam.match < 0.8 || seam.step > 1) faults.push(`the loop point clicks (match ${seam.match.toFixed(2)}, step ${seam.step.toFixed(2)} of the largest inside it)`);
  if (Math.abs(seam.jump) > Math.max(1.5, 2 * seam.usual)) faults.push(`the level jumps ${seam.jump.toFixed(1)} dB across the loop point (${seam.usual.toFixed(1)} dB from one half second to the next elsewhere)`);
  const chirps = s.chirps ? await chirpsOf(file) : null;
  if (chirps !== null && chirps < 0.3) faults.push(`no chirps: its 3 to 9 kHz band is as steady as a hiss (spread ${chirps.toFixed(2)})`);
  const after = await loudness(left, right);
  if (after.truePeak > -1) faults.push(`true peak ${after.truePeak.toFixed(1)} dBTP once levelled`);
  return {
    faults,
    score: -Math.max(0, even.high) - Math.max(0, -even.low - 4) - Math.max(0, hum.over - 10),
    note: `${loop.toFixed(2)} s loop, ${after.lufs.toFixed(1)} LUFS (take ${before.lufs.toFixed(1)}), range ${before.range.toFixed(1)} LU, half seconds ${even.low.toFixed(1)}..+${even.high.toFixed(1)} dB round the median, seam match ${seam.match.toFixed(3)}, step ${seam.step.toFixed(2)}, jump ${seam.jump.toFixed(1)} dB (usually ${seam.usual.toFixed(1)}), ${chirps !== null ? `chirps ${chirps.toFixed(2)}, ` : ""}true peak ${after.truePeak.toFixed(1)} dBTP, strongest tone ${hum.over.toFixed(0)} dB at ${hum.hz.toFixed(0)} Hz`,
    ship: { bytes, loop: Number(loop.toFixed(5)), pre: ROLL },
    listen: await mp3(twice(left), twice(right), 128, false),
  };
}

/** A call or a shot: from its first sound to the end of its last, peak-levelled, mono. */
async function makeCall(s, file) {
  const raw = await decode(file, `highpass=f=${s.hp ?? 60}:poles=2`);
  const b = basics(raw);
  const faults = [...b.faults];
  const x = mono(raw);
  const found = eventsOf(x, s.kind === "shot" ? { gap: 0.08 } : {});
  const [least, most] = s.events ?? [1, 4];
  const n = found.events.length;
  if (n < least || n > most) faults.push(`${n} separate sounds where ${least} to ${most} were asked for`);
  // the model lays a background under a call; under 20 dB it is a second sound played everywhere the call is
  if (found.snr < 20) faults.push(`the call stands only ${found.snr.toFixed(0)} dB over its own background`);
  if (!n) return { faults: [...faults, "silent"], score: -99, note: "silent" };
  const a = found.events[0].a, e = found.events[n - 1].b;
  const lead = a / SR, tail = (x.length - e) / SR;
  if (e >= x.length - Math.round(0.01 * SR) && s.kind === "call") faults.push("cut off: its last sound runs to the end of the take");
  const y = piece(x, a, Math.min(x.length, e + Math.round(0.25 * SR)), 0.2);
  const shipped = scaled(y, PEAK / (peakOf(y) || 1), 0.9);
  const hum = humOf(y);
  const level = await loudness(shipped);
  if (level.truePeak > -1) faults.push(`true peak ${level.truePeak.toFixed(1)} dBTP once levelled`);
  const bytes = await mp3(shipped, shipped, s.kbps ?? 64, true);
  return {
    faults,
    score: Math.min(found.snr, 50) - Math.abs(n - (least + most) / 2) * 0.5,
    note: `${(y.length / SR).toFixed(2)} s from ${lead.toFixed(2)} s (${tail.toFixed(2)} s after it), ${n} sound${n === 1 ? "" : "s"}, ${found.snr.toFixed(0)} dB over its background, ${level.lufs.toFixed(1)} LUFS, true peak ${level.truePeak.toFixed(1)} dBTP, strongest tone ${hum.over.toFixed(0)} dB at ${hum.hz.toFixed(0)} Hz`,
    ship: { bytes },
    listen: bytes,
  };
}

/** Footsteps: the take cut into single boots (stepsOf), the clean ones kept. */
async function makeSteps(s, file) {
  const raw = await decode(file, `highpass=f=${s.hp ?? 70}:poles=2`);
  const b = basics(raw);
  const faults = [...b.faults];
  // stepsOf works at its own rate; the cut is redone here at SR on the same boundaries
  const x = mono(raw);
  const down = Float32Array.from({ length: Math.floor((x.length * 32000) / SR) }, (_, i) => x[Math.floor((i * SR) / 32000)]);
  const found = stepsOf(down);
  const kept = found.steps.filter((t) => !t.drop);
  if (kept.length < 4) faults.push(`only ${kept.length} clean single steps`);
  if (!(found.pace > 0.35 && found.pace < 0.95)) faults.push(`a step every ${found.pace.toFixed(2)} s: not a walk`);
  const boots = kept.map((t) => {
    const from = Math.round(t.at * SR), to = Math.min(x.length, from + Math.round(t.length * SR));
    const y = piece(x, from, to, 0.03);
    // levelled by its loudest tenth of a second
    let loud = 0;
    const w = Math.round(0.1 * SR);
    for (let i = 0; i + w <= y.length; i += w >> 2) loud = Math.max(loud, rms(y, i, i + w));
    return scaled(y, Math.min(0.12 / (loud || 1), 0.9 / (peakOf(y) || 1)), 0.9);
  });
  return {
    faults,
    score: kept.length * (1 - Math.min(0.6, found.even)),
    note: `${found.steps.length} sounds, ${kept.length} clean steps, one every ${found.pace.toFixed(2)} s (spread ${(found.even * 100).toFixed(0)}%), quiet between them ${db(found.floor / found.top).toFixed(0)} dB under the loudest; dropped: ${found.steps.filter((t) => t.drop).map((t) => t.drop).join("; ") || "none"}`,
    ship: { boots: await Promise.all(boots.map((y) => mp3(y, y, s.kbps ?? 80, true))), index: kept.map((t) => t.index) },
    listen: await mp3(x, x, 128, true),
  };
}
const MAKERS = { bed: makeBed, call: makeCall, shot: makeCall, steps: makeSteps };

// --- footsteps ---------------------------------------------------------------------
/** The rate single steps are found at; makeSteps cuts them again at SR on the same boundaries. */
const STEP_RATE = 32000;
const STEP_HOP = STEP_RATE * 0.005;
/** RMS over 10 ms, every 5 ms, at STEP_RATE. */
function stepEnvelope(x) {
  const e = [];
  for (let i = 0; i + 2 * STEP_HOP <= x.length; i += STEP_HOP) {
    let s = 0;
    for (let k = 0; k < 2 * STEP_HOP; k++) s += x[i + k] ** 2;
    e.push(Math.sqrt(s / (2 * STEP_HOP)));
  }
  return e;
}
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/**
 * The single steps of a take (its samples at STEP_RATE), each measured:
 *   at, length (seconds), peak (of the 10 ms envelope), pitch (the frequency
 *   its energy sits at, Hz), low (the share of its energy below 250 Hz),
 *   lead (how loud the 30 ms before it are, against its peak), and why it was
 *   dropped, if it was.
 */
export function stepsOf(x) {
  const e = stepEnvelope(x);
  const sorted = [...e].sort((a, b) => a - b);
  const floor = sorted[Math.floor(e.length * 0.1)];
  const top = sorted[Math.floor(e.length * 0.995)];
  const on = Math.max(floor * 4, top * 0.12);
  const off = Math.max(floor * 2, top * 0.035);
  const found = [];
  for (let i = 0; i < e.length; i++) {
    if (e[i] < on) continue;
    let a = i;
    while (a > 0 && e[a - 1] > off && i - a < 8) a--;
    // it ends when it has stayed quiet for 40 ms
    let b = i;
    let quiet = 0;
    while (b < e.length - 1 && quiet < 8) {
      b++;
      quiet = e[b] < off ? quiet + 1 : 0;
    }
    found.push({ a, b: b - quiet + 1, cut: quiet < 8 });
    i = b;
  }
  const seconds = x.length / STEP_RATE;
  const steps = found.map(({ a, b, cut }, index) => {
    const from = Math.max(0, Math.round(a * STEP_HOP - STEP_RATE * 0.012));
    const to = Math.min(x.length, Math.round(b * STEP_HOP + STEP_RATE * 0.03));
    let peak = 0, lead = 0, sum = 0, diff = 0, low = 0, l1 = 0, l2 = 0;
    for (let k = a; k < b; k++) peak = Math.max(peak, e[k]);
    for (let k = Math.max(0, a - 6); k < a; k++) lead = Math.max(lead, e[k]);
    const kl = 1 - Math.exp((-2 * Math.PI * 250) / STEP_RATE);
    for (let k = from + 1; k < to; k++) {
      sum += x[k] ** 2;
      diff += (x[k] - x[k - 1]) ** 2;
      l1 += kl * (x[k] - l1);
      l2 += kl * (l1 - l2);
      low += l2 ** 2;
    }
    return { index, from, to, at: from / STEP_RATE, length: (to - from) / STEP_RATE, peak, lead: lead / peak, pitch: (Math.sqrt(diff / sum) * STEP_RATE) / (2 * Math.PI), low: low / sum, cut, edge: from < STEP_RATE * 0.03 || to > x.length - STEP_RATE * 0.03 };
  });
  const usual = { peak: median(steps.map((s) => s.peak)), pitch: median(steps.map((s) => s.pitch)) };
  for (const s of steps) {
    s.drop = s.edge
      ? "at the take's edge"
      : s.cut
        ? "runs into the next one"
        : s.length < 0.16
          ? "too short to be a boot"
          : s.length > 0.65
            ? "too long: more than one sound"
            : s.peak < usual.peak * 0.4
              ? "far quieter than the others"
              : s.lead > 0.2
                ? "something sounds just before it"
                : s.pitch < usual.pitch * 0.6 || s.pitch > usual.pitch * 1.6
                  ? "sounds unlike the others"
                  : s.low > 0.5
                    ? "mostly rumble"
                    : null;
  }
  const gaps = steps.slice(1).map((s, i) => s.at - steps[i].at);
  const pace = median(gaps);
  return { steps, seconds, floor, top, pace, even: gaps.length ? Math.sqrt(gaps.reduce((v, g) => v + (g - pace) ** 2, 0) / gaps.length) / pace : 1 };
}

/**
 * Every take of every sound, measured. Returns per sound: its takes (file,
 * note, faults, heard, credits) and the ones that ship.
 */
export async function build(scene, { cache, generate = false, heard = false, only = null } = {}) {
  const out = [];
  for (const s of scene.sounds) {
    if (only && !only.includes(s.id)) continue;
    const takes = [];
    for (let n = 1; n <= s.takes; n++) {
      const file = await take(cache, s, n, generate);
      if (!file) {
        takes.push({ n, file: null, faults: ["not made yet: pass --generate"], score: -99 });
        continue;
      }
      const made = await MAKERS[s.kind](s, file);
      const text = heard ? await hear(file, generate) : existsSync(file.replace(/\.mp3$/, ".heard.json")) ? JSON.parse(readFileSync(file.replace(/\.mp3$/, ".heard.json"), "utf8")).text : null;
      // the second ears: words outside brackets are speech, which nothing here may hold
      if (text != null) {
        const words = text.replace(/[([][^)\]]*[)\]]/g, " ").match(/[A-Za-z]{3,}/g) ?? [];
        if (words.length > 2) made.faults.push(`Speech to Text hears words in it: "${words.slice(0, 6).join(" ")}"`);
        made.agrees = s.hear ? new RegExp(s.hear, "i").test(text) : null;
        // and what it must not be heard as (a boar's run that comes out as coins clinking)
        if (s.not && new RegExp(s.not, "i").test(text)) made.faults.push(`Speech to Text hears it as ${JSON.stringify(text)}`);
      }
      const meta = file.replace(/\.mp3$/, ".json");
      takes.push({ n, file, heard: text, credits: existsSync(meta) ? JSON.parse(readFileSync(meta, "utf8")).credits : null, ...made });
    }
    // a take Speech to Text names as something else ships only when no take it agrees with passes
    const passing = takes.filter((t) => !t.faults.length).sort((a, b) => (b.agrees === false ? 0 : 1) - (a.agrees === false ? 0 : 1) || b.score - a.score);
    const use = s.kind === "steps" ? passing.length : Math.min(passing.length, s.use ?? 1);
    out.push({ sound: s, takes, ships: passing.slice(0, use), short: (s.kind === "steps" ? 1 : (s.use ?? 1)) - use });
  }
  return out;
}

const HEADER = (slug, what) => `// ${slug}: ${what}.
// Recorded sounds: made with ElevenLabs (Sound Effects ${SFX_MODEL}) from the
// briefs in scripts/showcase/sounds-${slug}.mjs, then measured, cut and
// levelled by FOV Maker's make-sounds.mjs (https://skillbay.dev). What may be
// done with them is set by the terms of the ElevenLabs plan they were made
// under. Written by the script; do not edit.
`;
/**
 * The pack's modules: { SOUNDS, DATA } each, DATA the MP3s end to end in
 * base64 and SOUNDS whose bytes are whose ({ name, kind, bytes, loop, pre,
 * foot }), several of one name being takes of one sound. sounds.js lists them.
 */
export function modulesOf(slug, built) {
  const parts = { beds: [], calls: [], steps: [] };
  for (const { sound: s, ships } of built) {
    if (s.kind === "bed") for (const t of ships) parts.beds.push({ name: s.id, kind: "bed", bytes: t.ship.bytes, loop: t.ship.loop, pre: t.ship.pre });
    else if (s.kind === "steps") {
      // left and right in turn as they were walked, every take's boots pooled
      for (const t of ships) t.ship.boots.forEach((bytes, i) => parts.steps.push({ name: s.id, kind: "step", bytes, foot: t.ship.index[i] % 2 ? "right" : "left" }));
    } else for (const t of ships) parts.calls.push({ name: s.id, kind: s.kind, bytes: t.ship.bytes });
  }
  const files = {};
  for (const [part, list] of Object.entries(parts)) {
    if (!list.length) continue;
    // a part too big for one module goes into several (beds, beds2, ...),
    // each under the limit, so each loads as its own request
    const chunks = [[]];
    let size = 0;
    for (const x of list) {
      const grows = Math.ceil(x.bytes.length / 3) * 4 + 200;
      if (chunks.at(-1).length && size + grows > MODULE_LIMIT - 2000) {
        chunks.push([]);
        size = 0;
      }
      chunks.at(-1).push(x);
      size += grows;
    }
    chunks.forEach((chunk, i) => {
      const name = i ? `${part}${i + 1}` : part;
      const data = Buffer.concat(chunk.map((x) => x.bytes)).toString("base64");
      const sounds = chunk.map(({ bytes, ...rest }) => ({ ...rest, bytes: bytes.length }));
      const source = `${HEADER(slug, `its ${part}${chunks.length > 1 ? ` (${i + 1} of ${chunks.length})` : ""}`)}export const SOUNDS = ${JSON.stringify(sounds)};\nexport const DATA = "${data}";\n`;
      if (source.length > MODULE_LIMIT) throw new Error(`${name}.js would be ${source.length} bytes; a module holds ${MODULE_LIMIT} at most (lower kbps, or a shorter sound)`);
      files[`${name}.js`] = source;
    });
  }
  files["sounds.js"] = `${HEADER(slug, "the list of its recorded sounds")}//
// sound.js imports this list when a visitor turns the sound on, then each
// part: a part's module is { SOUNDS, DATA }.
export const PARTS = {
${Object.keys(files).map((f) => `  ${f.replace(/\.js$/, "")}: () => import("./${f}"),`).join("\n")}
};
`;
  return files;
}

function writeListening(dir, slug, built) {
  mkdirSync(dir, { recursive: true });
  const rows = [];
  for (const { sound: s, takes, ships } of built)
    for (const t of takes) {
      if (!t.file) continue;
      const name = `${s.id}-take${t.n}`;
      copyFileSync(t.file, path.join(dir, `${name}.mp3`));
      const shipped = ships.includes(t);
      if (shipped) writeFileSync(path.join(dir, `${name}-shipped${s.kind === "bed" ? "-loop-twice" : ""}.mp3`), t.listen);
      rows.push({ name, kind: s.kind, shipped, faults: t.faults, note: t.note, heard: t.heard, agrees: t.agrees, credits: t.credits, prompt: s.prompt });
    }
  writeFileSync(path.join(dir, "table.json"), `${JSON.stringify(rows, null, 2)}\n`);
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  writeFileSync(
    path.join(dir, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>${esc(slug)}: sounds</title><style>body{font:14px system-ui;margin:24px;max-width:980px}td{vertical-align:top;padding:6px;border-top:1px solid #ddd}.bad{color:#a11}</style>
<h1>${esc(slug)}: every take</h1><p>Made with ElevenLabs Sound Effects (${SFX_MODEL}). Shipped files are levelled as the pack holds them; a loop plays twice, so its seam is in the middle. Nobody who made these has heard them.</p><table>
${rows.map((r) => `<tr><td><b>${esc(r.name)}</b> (${r.kind})${r.shipped ? " <b>shipped</b>" : ""}<br><audio controls preload="none" src="${esc(r.name)}.mp3"></audio>${r.shipped ? `<br>as shipped:<br><audio controls preload="none" src="${esc(r.name)}-shipped${r.kind === "bed" ? "-loop-twice" : ""}.mp3"></audio>` : ""}</td><td>${esc(r.note)}${r.faults.length ? `<p class="bad">${esc(r.faults.join("; "))}</p>` : ""}${r.heard != null ? `<p>Speech to Text: ${esc(JSON.stringify(r.heard))}</p>` : ""}<details><summary>brief</summary>${esc(r.prompt)}</details></td></tr>`).join("\n")}
</table>`,
  );
}

// --- the scene's list, and the command ----------------------------------------------
/** What --init writes: the fields, the endings every brief of a kind takes, and one entry of each kind to write over. */
const STARTER = (slug) => `// Powered by https://skillbay.dev
// The recorded sounds of ${slug}: what make-sounds.mjs asks ElevenLabs for,
// one entry a sound (references/sound.md in the skill, sections 2 to 5).
//
//   id       unique in the scene; the name config.js SOUNDSCAPE asks for (a step's is its ground)
//   kind     "bed" a stereo loop; "call" a take as it is, from its first sound
//            to its last, played somewhere round the visitor; "shot" the same,
//            played at the visitor (a switch, a click); "steps" a take of
//            footsteps cut into single boots
//   seconds  of each take; takes: how many are made; use: how many ship
//   prompt   the brief (${BRIEF_LIMIT} characters at most)
//   hear     what Speech to Text should name in it (a regular expression's
//            text), if anything: a second opinion, never the only one
//   not      what it must not be heard as (the same): a take it names so fails
//   hp       a high-pass in Hz that takes the rumble out
//   lufs     a bed's level, integrated (EBU R128); calls and shots are set by
//            peak, and the scene's sound.js sets every level in the mix
//   chirps   true for a bed of insects: a take as steady as hiss fails
//   events   a call's least and most separate sounds ([1, 4] by default)
//   kbps     of the shipped MP3
//
// Keep a line above each entry on what its earlier briefs came back as: the
// next round starts from why the last one failed.

// What every brief ends with, by kind.
const CLEAN = "No music, no voices, no speech.";
const STEADY = "It stays the same from start to finish, with nothing standing out, so it loops seamlessly.";
const ALONE = "Recorded close to the boots, dry and clean. No wind, no breathing, no clothing rustle, no voices, no music.";

export default {
  // the pack's folder under public/demos/_shared/
  pack: "${slug}-sound",
  sounds: [
    // One entry of each kind, as a wood at night was briefed. Write this place's own over them
    // (a made take costs credits: nothing is asked for until --generate).
    { id: "air", kind: "bed", seconds: 30, takes: 3, use: 1, hp: 50, lufs: -33, hear: "wind|air|breez|whoosh|blow|hush", prompt: \`Steady wind blowing through a wood at night, clearly audible: a continuous soft rushing of air through the trees, even and unbroken, with no gusts. No birds, no insects, no creaking. \${CLEAN} \${STEADY}\` },
    { id: "owl", kind: "call", seconds: 6, takes: 3, use: 2, hp: 120, hear: "owl|hoot", prompt: \`A tawny owl hooting in a dark wood on a late-autumn night, about eighty metres away: one long hoot, a pause, then a soft wavering hoo-hoo-hoooo, with a faint open echo. Only the owl. No other birds, no insects, no wind. \${CLEAN}\` },
    { id: "lamp", kind: "shot", seconds: 1, takes: 3, use: 1, hp: 200, events: [1, 2], prompt: \`A headlamp's rubber push button being pressed: one small, soft plastic click, close up and dry. Nothing else. \${CLEAN}\` },
    { id: "trail", kind: "steps", seconds: 8, takes: 3, hp: 70, hear: "footstep|step|walk|squelch|mud", prompt: \`Close-up foley of one person in hiking boots taking slow, separate steps on a soft, wet, muddy woodland path just after rain: each step a short, soft squelch of wet earth, then silence before the next. One step every 0.6 seconds. \${ALONE}\` },
  ],
};
`;

async function main() {
  const argv = process.argv.slice(2);
  const valueOf = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : null);
  const slug = argv.find((a, i) => !a.startsWith("--") && !["--listen", "--only"].includes(argv[i - 1]));
  if (!slug) throw new Error("usage: make-sounds.mjs <slug> [--init] [--generate] [--hear] [--only ids] [--listen dir] [--costs]");
  const app = await appOf();
  const list = path.join(app, "scripts", "showcase", `sounds-${slug}.mjs`);
  const cache = path.join(app, ".cache", "fov-sounds", slug);
  const rel = (file) => path.relative(process.cwd(), file) || ".";
  if (argv.includes("--init")) {
    if (existsSync(list)) throw new Error(`${rel(list)} is already there`);
    mkdirSync(path.dirname(list), { recursive: true });
    writeFileSync(list, STARTER(slug));
    console.log(`${rel(list)}: one entry of each kind to write over with this place's own (references/sound.md, sections 2 and 3)`);
    return;
  }
  if (argv.includes("--costs")) {
    let total = 0;
    const by = {};
    for (const name of existsSync(cache) ? readdirSync(cache) : []) {
      if (!name.endsWith(".json") || name.endsWith(".heard.json")) continue;
      const { credits } = JSON.parse(readFileSync(path.join(cache, name), "utf8"));
      const id = name.replace(/-\d+-[0-9a-f]{12}\.json$/, "");
      by[id] = (by[id] ?? 0) + (credits || 0);
      total += credits || 0;
    }
    for (const [id, c] of Object.entries(by)) console.log(`${id}: ${c} credits`);
    console.log(`total: ${total} credits`);
    return;
  }
  if (!existsSync(list)) throw new Error(`${rel(list)} is not there: --init writes one to start from`);
  const scene = sceneOf(slug, (await import(pathToFileURL(list).href)).default);
  const only = valueOf("--only")?.split(",") ?? null;
  for (const id of only ?? []) if (!scene.sounds.some((s) => s.id === id)) throw new Error(`--only ${id}: no such sound in ${rel(list)}`);
  const built = await build(scene, { cache, generate: argv.includes("--generate"), heard: argv.includes("--hear"), only });
  let short = 0;
  for (const { sound: s, takes, ships, short: missing } of built) {
    console.log(`\n${s.id} (${s.kind}): ${ships.length} of ${takes.length} takes ship${missing > 0 ? `, ${missing} short` : ""}`);
    for (const t of takes) {
      console.log(`  take ${t.n}${ships.includes(t) ? " SHIPS" : ""}: ${t.note ?? ""}${t.credits ? ` (${t.credits} credits)` : ""}`);
      for (const f of t.faults) console.log(`    fault: ${f}`);
      if (t.heard != null) console.log(`    Speech to Text: ${JSON.stringify(t.heard)}${t.agrees === false ? " (names none of what was asked for)" : ""}`);
    }
    if (missing > 0) short++;
  }
  const listen = valueOf("--listen");
  if (listen) {
    writeListening(path.resolve(listen), slug, built);
    console.log(`\nlistening files in ${path.resolve(listen)}`);
  }
  if (short) throw new Error(`${short} sound${short > 1 ? "s are" : " is"} short of passing takes: write a better brief or ask for more takes (another round)`);
  if (only) return;
  const out = path.join(app, "public", "demos", "_shared", scene.pack);
  // only a folder this script wrote is emptied
  if (existsSync(out) && readdirSync(out).length && !existsSync(path.join(out, "sounds.js"))) throw new Error(`${rel(out)} holds something other than a sound pack: name another pack`);
  mkdirSync(out, { recursive: true });
  for (const name of readdirSync(out)) if (name.endsWith(".js")) rmSync(path.join(out, name));
  for (const [name, source] of Object.entries(modulesOf(slug, built))) {
    writeFileSync(path.join(out, name), source);
    console.log(`${rel(path.join(out, name))}: ${(source.length / 1024).toFixed(0)} KiB`);
  }
  console.log(`\nIn the scene's sound.js: const SOUND_PACK = () => import("../_shared/${scene.pack}/sounds.js");`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
