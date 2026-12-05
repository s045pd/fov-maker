// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// The rounds of a line sketch, as plain data: what each drawing of the place
// was (sketch.mjs keeps one for every drawing of a changed place), which of
// them was approved, and every way a build differs from one. Shared by
// sketch.mjs, check-scene.mjs and the kit's test; no browser, no three.js.
//
// A record (draw.js record()) is { place: { hash, parts, pieces, triangles,
// list }, solids: [[cx, cz, hx, hz, ry]], shots: [{ name, pos, look, roll }],
// path: [[x, z]], lamps: [{ pos, aim }] }, every length rounded to the
// millimetre. list holds one number for every piece the scene added (a group
// in a merged part, an instance, or a part that is one piece); in the file it
// is packed (packList), and only the rounds still needed keep it. A sketch file is
// { labels: [{ name, at: [x, y, z] }], sees: [six sentences], rounds: [{ round, on, ...record }],
// approved: null | { round, on, said } (the yes to the drawing), walked: null | { round, on, said }
// (the yes after walking it in lines), skipped: null | { what: "both" | "walk", on, said } }.

export const emptySketch = () => ({ labels: [], sees: [], rounds: [], approved: null });

/** A piece list in the file: its numbers, four bytes each, in base64. */
export const packList = (list) => Buffer.from(Uint32Array.from(list, (h) => parseInt(h, 16) >>> 0).buffer).toString("base64");
export const unpackList = (s) => (Array.isArray(s) ? s : Array.from(new Uint32Array(new Uint8Array(Buffer.from(s, "base64")).buffer), (v) => v.toString(16).padStart(8, "0")));

/** The rounds whose piece lists are kept: the approved and walked ones, and the last two (red is counted from them). */
export function keepLists(sketch) {
  const keep = new Set([sketch.approved?.round, sketch.walked?.round, ...sketch.rounds.slice(-2).map((r) => r.round)]);
  return sketch.rounds.map((r) => (keep.has(r.round) || !r.place.list ? r : { ...r, place: { ...r.place, list: undefined } }));
}

/**
 * Detail: what can be added once the place was agreed in lines without being
 * drawn again: at most a metre across, or a thin thing (12 cm at most) no
 * longer than two metres. A bolt, a plate, a handle, lettering, a cable run
 * along a wall: never a new mass, a wall or a vehicle. `size` is the piece's
 * box in the world, in metres.
 */
export function isDetail(size) {
  const [a, b, c] = [...size].sort((x, y) => x - y);
  return c <= 1.0005 || (b <= 0.1205 && c <= 2.0005);
}

/** How many entries of `a` are not in `b`, counting repeats. */
export function missing(a, b) {
  const left = new Map();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  let n = 0;
  for (const x of a) {
    const k = left.get(x) ?? 0;
    if (k) left.set(x, k - 1);
    else n++;
  }
  return n;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const at = (p) => `(${p.join(", ")})`;
const s = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Every way the build `now` differs from the drawing `was`, in words: [] when they are the same to the millimetre. */
export function differences(was, now) {
  const out = [];
  if (was.place.hash !== now.place.hash) {
    const n = (r) => r.place.pieces ?? r.place.parts, word = was.place.pieces !== undefined ? "piece" : "part";
    const counts = was.place.list && now.place.list ? `${s(missing(now.place.list, was.place.list), word)} new or changed, ${missing(was.place.list, now.place.list)} gone ` : "";
    out.push(`the models: ${counts}(${n(was)} ${word}s and ${was.place.triangles} triangles were drawn; ${n(now)} and ${now.place.triangles} are built)`);
  }
  if (was.solids && !same(was.solids, now.solids)) out.push(solidsWords(was.solids, now.solids));
  if (was.shots.length !== now.shots.length) out.push(`${s(now.shots.length, "frame")} where ${was.shots.length} were drawn`);
  else
    was.shots.forEach((d, i) => {
      const b = now.shots[i];
      if (!same(d.pos, b.pos) || !same(d.look, b.look) || d.roll !== b.roll) out.push(`frame ${i + 1} "${b.name}" is taken from ${at(b.pos)} toward ${at(b.look)}, roll ${b.roll}; it was drawn from ${at(d.pos)} toward ${at(d.look)}, roll ${d.roll}`);
    });
  if (!same(was.path, now.path)) out.push(`the walk: ${now.path.map(at).join(" ")}; it was drawn as ${was.path.map(at).join(" ")}`);
  if (was.lamps.length !== now.lamps.length) out.push(`${s(now.lamps.length, "lamp")} where ${was.lamps.length} were drawn`);
  else
    was.lamps.forEach((d, i) => {
      const b = now.lamps[i];
      if (!same(d.pos, b.pos) || !same(d.aim, b.aim)) out.push(`lamp ${i + 1} hangs at ${at(b.pos)} aimed at ${at(b.aim)}; it was drawn at ${at(d.pos)} aimed at ${at(d.aim)}`);
    });
  return out;
}

function solidsWords(was, now) {
  const key = (b) => b.join(","), fresh = missing(now.map(key), was.map(key)), gone = missing(was.map(key), now.map(key));
  return `what stops a walker: ${s(fresh, "solid")} new or moved, ${gone} gone (${was.length} were drawn and walked; ${now.length} are built)`;
}

/**
 * How a build departs from the round it is held to, once the drawing and the
 * walk were agreed: [] when every piece that was drawn is still there to the
 * millimetre and everything added since is detail (`since`: draw.js since(),
 * the pieces of the build that are not the round's), and the solids, the
 * frames, the walk and the lamps are as drawn.
 */
export function departures(was, now, since) {
  const out = differences({ ...was, place: now.place }, now);
  if (since.gone) out.unshift(`${s(since.gone, "piece")} drawn in round ${was.round ?? ""} ${since.gone === 1 ? "is" : "are"} gone or changed: what was agreed in lines stays exactly as drawn`);
  const big = since.added.filter((a) => !isDetail(a.size));
  if (big.length)
    out.unshift(
      `${s(big.length, "piece")} added since round ${was.round ?? ""} ${big.length === 1 ? "is" : "are"} more than detail (a metre across, or 12 cm thick and two metres long, at most): ${big
        .slice(0, 6)
        .map((a) => `${a.size.join(" x ")} m at (${a.at.join(", ")})`)
        .join("; ")}${big.length > 6 ? "; ..." : ""}. Draw it and show the new round.`,
    );
  return out;
}

/** The round a drawing of `now` is: the last one again when nothing changed, otherwise the next. */
export function roundFor(sketch, now) {
  const last = sketch.rounds.at(-1);
  if (last && !differences(last, now).length) return { round: last.round, fresh: false };
  return { round: (last?.round ?? 0) + 1, fresh: true };
}

/** The round red is counted from in the drawing of `round`: the approved one, else the one before. */
export function baselineFor(sketch, round) {
  const pick = sketch.approved && sketch.approved.round !== round ? sketch.approved.round : round - 1;
  return sketch.rounds.find((r) => r.round === pick) ?? null;
}

/** The round a build is held to: the approved one (the kit, which nobody approves, to its last). */
export function heldTo(sketch) {
  return sketch.approved ? sketch.rounds.find((r) => r.round === sketch.approved.round) ?? null : sketch.rounds.at(-1) ?? null;
}

/** Whether `now` differs from `was` in its lamps alone: every piece, solid, frame and the walk as they were. */
export function lampsOnly(was, now) {
  return !!was && !!now && was.place.hash === now.place.hash && same(was.solids, now.solids) && same(was.shots, now.shots) && same(was.path, now.path) && !same(was.lamps, now.lamps);
}

/**
 * Where a scene stands with its two yeses, the drawing's and the walk's in
 * lines, or the word to skip them: { stage, held }. stage is "skipped" (they
 * said to go straight to the scene: nothing to hold it to), "draw" (no yes to
 * the drawing yet), "walk" (the drawing's yes, not yet the walk's) or "build";
 * held is the round the build is held to. The kit is held to its last round.
 */
export function stage(sketch) {
  if (sketch.skipped?.what === "both") return { stage: "skipped", held: null };
  const held = heldTo(sketch);
  if (sketch.sample) return { stage: "build", held };
  if (!sketch.approved) return { stage: "draw", held: null };
  // a round that only moves lamps needs the drawing's yes alone: the walk in lines did not change
  const walkedAs = sketch.walked && sketch.rounds.find((r) => r.round === sketch.walked.round);
  if (sketch.skipped?.what !== "walk" && sketch.walked?.round !== sketch.approved.round && !lampsOnly(walkedAs, held)) return { stage: "walk", held };
  return { stage: "build", held };
}
