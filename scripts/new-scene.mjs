#!/usr/bin/env node
// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Start a new scene from the kit.
//
//   node <skill>/scripts/new-scene.mjs <slug> [--with animals,floors,slopes,people]
//   node <skill>/scripts/new-scene.mjs --questions      the brief's five questions as JSON
//
// The five questions are asked before anything is built, and the work stops
// until every one is answered: with the agent's own multiple-choice tool
// where it has one (Claude Code's AskUserQuestion takes four questions a
// call: ask twice), else in one message, then end the turn and wait.
// --questions prints them in that tool's shape ({ questions: [{ question,
// header, multiSelect, options: [{ label, description }] }] }), in calls of
// four at most.
//
// Copies kit/ to <app>/public/demos/<slug>/ and writes the scene's check
// script, scripts/showcase/check-<slug>.mjs, and its line sketch's file,
// scripts/showcase/sketch-<slug>.json (the words on the drawing and its
// rounds: references/sketch.md). Nothing is overwritten. The copy
// still holds the kit's test rig: the place is whatever config.js and
// scene.js are rewritten into, and check-scene.mjs refuses a scene whose
// config.js still says `sample: true`. The copy's ASKED is emptied: the five
// questions of the brief (a real machine, a headset, the sound, how many rounds, the plan in 2D first) are asked
// before anything else, and the check fails until they are answered.
// --with names the modules the place needs beyond the kit (modules/:
// animals, floors, slopes, people), each copied in beside it; references/modules.md says how to
// place what they make.
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { APP, KIT, REPO, SKILL, args } from "./lib.mjs";

const { flags, rest } = args();
// the skill folder as the commands printed below are typed from here
const here = path.relative(process.cwd(), SKILL) || ".";
// the brief's five questions, each with its choices (the first is the suggestion)
const QUESTIONS = [
  { key: "device", header: "Real machine", question: "Should the scene be timed on a real machine, and which one?", options: [["Yes, my own laptop", "Timed by hand on that machine before it is called done (say which machine)"], ["No real machine", "Nobody times it on real hardware; the report says so"]] },
  { key: "vr", header: "VR", question: "Does it need a headset and an Xbox pad (VR)?", options: [["Yes, VR and a pad", "A headset button, the pad walks and turns, and the headset check runs"], ["No VR", "No headset button and no headset check"]] },
  { key: "sound", header: "Sound", question: "How should it sound?", options: [["Recorded (ElevenLabs)", "Real recordings made with ElevenLabs: put ELEVENLABS_API_KEY in place now, not later"], ["Made in code", "The kit's synthesis alone, no recordings"], ["Silent", "No sound and no sound button"]] },
  { key: "rounds", header: "Lookdev", question: "How many rounds of lookdev before it is shown to you?", options: [["About 10", "lookdev.mjs stops at ten until you say to go on"], ["5", "Fewer rounds, rougher result"], ["15", "More rounds, more cost"]] },
  { key: "plan", header: "2D plan", question: "Agree the place as a 2D plan first, before any model is built, or go straight to the 3D line sketch?", options: [["2D plan first", "Footprints, heights, lamps, the walk and the six frames, for your yes before anything is modelled"], ["Straight to 3D lines", "The models are built at once and drawn in lines through the camera's lens"]] },
];
if (flags.questions) {
  const calls = [];
  for (let i = 0; i < QUESTIONS.length; i += 4) calls.push({ questions: QUESTIONS.slice(i, i + 4).map((q) => ({ question: q.question, header: q.header, multiSelect: false, options: q.options.map(([label, description]) => ({ label, description })) })) });
  console.log(JSON.stringify(calls, null, 2));
  process.exit(0);
}
const MODULES = path.join(SKILL, "modules");
const withs = typeof flags.with === "string" ? flags.with.split(",").map((m) => m.trim()).filter(Boolean) : [];
for (const m of withs)
  if (!existsSync(path.join(MODULES, `${m}.js`))) {
    console.error(`no module "${m}" (modules/: ${readdirSync(MODULES).filter((n) => n.endsWith(".js")).map((n) => n.slice(0, -3)).join(", ")})`);
    process.exit(2);
  }
const slug = rest[0];
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(slug)) {
  console.error("usage: new-scene.mjs <slug> [--with animals,floors,slopes,people]   (kebab-case, two words or more: fish-quay-before-dawn)");
  process.exit(2);
}
const demo = path.join(APP, "public", "demos", slug);
const check = path.join(APP, "scripts", "showcase", `check-${slug}.mjs`);
const sketch = path.join(APP, "scripts", "showcase", `sketch-${slug}.json`);
if (existsSync(demo)) {
  console.error(`${path.relative(REPO, demo)} exists already; nothing was copied`);
  process.exit(1);
}
cpSync(KIT, demo, { recursive: true });
for (const m of withs) cpSync(path.join(MODULES, `${m}.js`), path.join(demo, `${m}.js`));
// the kit's sample answered for itself; the new scene's answers are asked for
const config = path.join(demo, "config.js");
const unasked = readFileSync(config, "utf8").replace(/export const ASKED = \{[\s\S]*?\n\};/, "export const ASKED = {\n  device: null, // ask: test it on a real machine? which?\n  vr: null, // ask: a headset and an Xbox pad, or not?\n  sound: null, // ask: recorded with ElevenLabs (then the key, now), made in code, or silent?\n  rounds: null, // ask: how many rounds of lookdev? (about ten is the suggestion)\n  plan: null, // ask: the plan in 2D first, for a yes before any model is built, or straight to the 3D line sketch?\n};");
if (!/device: null/.test(unasked)) throw new Error("kit/config.js has no ASKED block to empty");
writeFileSync(config, unasked);
const shared = path.relative(path.dirname(check), path.join(SKILL, "scripts", "check-scene.mjs")).split(path.sep).join("/");
if (!existsSync(check)) {
  writeFileSync(
    check,
    `// Real Chromium evidence for ${slug}, a scene made with fov-maker-v2.
//   node scripts/showcase/check-${slug}.mjs ${slug} [asset root] [output dir] [--quick] [--only capture,walk,phone,calm,fallback,files]
// The same assertions run on the readable assets (public) and on the
// hardened copy. Everything every such scene must pass is in the shared
// check; what only this place can be asked goes in facts().
import { checkScene, options } from "${shared}";

const o = options();
o.slug ??= "${slug}";
if (o.slug !== "${slug}") throw new Error("this check is for ${slug}");
await checkScene({
  ...o,
  // s is study() in a capture: the kit's fields plus whatever scene.js facts() returns
  facts(s, assert) {
    assert.ok(s.solids > 0, "the place has things in it");
  },
});
`,
  );
}
if (!existsSync(sketch)) {
  // the labels and the six sentences the drawing carries are written by hand; sketch.mjs writes the rounds and the yes
  const words = { labels: [{ name: "What the person will want to talk about", at: [0, 2, 0] }], sees: Array(6).fill(""), rounds: [], approved: null, walked: null };
  writeFileSync(sketch, JSON.stringify(words, null, 2) + "\n");
}
const key = process.env.ELEVENLABS_API_KEY ? "ELEVENLABS_API_KEY is set here" : "ELEVENLABS_API_KEY is NOT set here: if they want recorded sound, ask for the key now";
console.log(`STOP. Ask these five first and wait for every answer before writing anything else: with your own
multiple-choice tool if you have one (new-scene.mjs --questions prints them in AskUserQuestion's shape), else in one
message, then end the turn. Do not start on the suggested answers while you wait. Write each answer and their words
in config.js ASKED:
  - test it on a real machine? which one? (no: nobody times it, and the report says so)
  - a headset and an Xbox pad, or not? (no: no VR button and no check-vr)
  - the sound: recorded with ElevenLabs, made in code, or none at all?
    With ElevenLabs, have them put the key in place now, not when the sound is made (${key}).
  - how many rounds of lookdev before it is shown? Suggest about ten; lookdev.mjs stops at that count.
  - the plan in 2D first, for their yes before any model is built, or straight to the 3D line sketch?
    (plan: { first: true, said }: the 3D drawing waits for the plan's yes)

${path.relative(REPO, demo)}: ${readdirSync(demo).length} files from the kit${withs.length ? ` and ${withs.join(", ")} (modules/; how to place them: references/modules.md)` : ""}
${path.relative(REPO, check)}: the scene's check
${path.relative(REPO, sketch)}: the words on the scene's line sketch, and its rounds

Next:
  1. config.js: ASKED (above), the brief, the weather and the extents of the place. Delete "sample: true".
  2. If they want the plan in 2D first: scene.js PLAN (every thing as a footprint and a height), LAMPS, PATH and the six
     SHOTS, with no model yet. Draw it: node ${here}/scripts/sketch.mjs ${slug} --plan
     Show it; change it on their notes and draw again. Their yes: node ${here}/scripts/sketch.mjs ${slug} --approve-plan "their words"
     Then scene.js: every thing in the place at its real size and shape, on its footprint, as seen from a few steps away,
     what stops a walker, where the lamps hang, the walk and the six frames. No light, material, weather or close detail yet.
  3. ${path.relative(REPO, sketch)}: labels at points of the place and a sentence of what each frame sees. Then draw it:
     node ${here}/scripts/sketch.mjs ${slug} --walk
     Show the sheet and the walk to whoever asked for the scene; change the models on their notes and draw again.
     Their yes: node ${here}/scripts/sketch.mjs ${slug} --approve "their words"
     Then the same round as a place to walk in, in lines (harden it before it goes public):
     node ${here}/scripts/sketch.mjs ${slug} --live <dir>
     Their yes after walking it: node ${here}/scripts/sketch.mjs ${slug} --approve-walk "their words"
     If they said to go straight to the scene: --skip "their words" (both steps) or --skip-walk "their words" (the walk only).
  4. Model for one metre: add the detail a hand would find (each piece at most a metre across, or 12 cm thick and 2 m long),
     never moving what was drawn or adding what stops a walker; anything more is a new round to draw and show.
  5. index.html: the title and the description (they are what a search result shows).
  6. node ${here}/scripts/lookdev.mjs ${slug} --brief "<the camera, the place, the hour, the weather>"
     Light first, then materials, air and weather, on the agreed models.
  7. node ${path.relative(REPO, check)} ${slug}
`);
