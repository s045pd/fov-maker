// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// What things are made of. Three kinds of surface cover nearly everything:
//   - weathered paint over steel or concrete (paintMaterial): colour,
//     roughness and metalness per bucket, rust, grime and wet sheen from the
//     shader, the lamps' patterns and baked shadows from shadows.js; a bucket
//     can say it is bare metal, rubber, cloth, wood, glass, plastic, snow or
//     concrete instead (KIND), and gets that stuff's own fine detail
//   - marks (decalMaterial): plates, lettering, bands and flat colours, cut
//     as shapes with the paint on their corners (kit.js "decals"); there is
//     no sheet, and no texture carries anything a visitor reads
//   - lit glass (lampMaterial): lenses, signs and windows that glow, which
//     get their own treatment on the picture when they are small (below)
import * as THREE from "three";
import { NOISE, LENS_GLSL, VR_VERT, VR_VERT_END, VR_FRAG, VR_SURFACE, VR_LIGHT, VR_ADD } from "./glsl.js";
import { withHeightShadow, CANOPY_GLSL } from "./shadows.js";
import { DAY, WEATHER, WORLD } from "./config.js";
import { paints, inlay, rect, strip, lettering, banded } from "./kit.js";

// ---- marks: plates, lettering, bands, and solids in any colour ----
/** One flat paint (a CSS colour), for tint(). */
export const swatch = (css) => css;
/** Give a solid one flat paint from a swatch (it then goes in the decal bucket). */
export const tint = (g, p) => paints(g, p);
/** Alternating bands of two colours, n of them, for skin(). */
export const bands = (n, a, b) => ({ n, a, b });
/** Cut a part into bands along its own u: bands along a tube, a bumper's stripes. */
export const skin = (g, p) => banded(g, p.n, p.a, p.b);
/**
 * A lettered plate, w by h metres, in the XY plane facing +z: move it with
 * at() and add it to the "decal" bucket, a few millimetres off the surface
 * it sits on. rows: [text, letter height as a share of the plate, colour].
 * The plate, its border and every letter are shapes (kit.js inlay,
 * lettering), so the lettering has the frame's own edge at any range.
 */
export function sign(w, h, bg, ink, rows, edge = ink) {
  const loops = [[rect(-w / 2, -h / 2, w / 2, h / 2), bg]], taken = [];
  // the room lettering may take: inside the border's line, if there is one
  let room = [-w / 2, -h / 2, w / 2, h / 2];
  if (edge) {
    // a line 3.5% of the plate's height wide, half its width in from the edge
    const lw = 0.035 * h;
    for (const [d, paint] of [[lw / 2, edge], [1.5 * lw, bg]]) loops.push([rect(-w / 2 + d, -h / 2 + d, w / 2 - d, h / 2 - d), paint, [bg, lw]]);
    room = [-w / 2 + 1.5 * lw, -h / 2 + 1.5 * lw, w / 2 - 1.5 * lw, h / 2 - 1.5 * lw];
  }
  let y = (1 - rows.reduce((s, r) => s + r[1] * 1.2, 0)) / 2; // where the first row starts, as a share of the plate
  for (const [text, s, color] of rows) {
    const line = lettering(text, s * h, 0, h / 2 - (y + s * 0.64) * h, color || ink, bg, 0.86 * w);
    y += s * 1.2;
    if (!line.length) continue;
    // the line's strip under it (kit.js strip), where it has clear room for one
    const st = strip(line, bg, 0.05 * s * h), [x0, y0, x1, y1] = st.box, e = 1e-4 * h;
    if (x0 > room[0] + e && y0 > room[1] + e && x1 < room[2] - e && y1 < room[3] - e && taken.every((t) => y1 < t[1] - e || y0 > t[3] + e)) loops.push(st.loop), taken.push(st.box);
    loops.push(...line);
  }
  return inlay(loops);
}

/** The material for a builder's decal bucket: each corner's own paint. */
export function decalMaterial(env, uniforms) {
  // (snow slides off a sign's smooth enamel more than off paint)
  const m = paintMaterial({ env, uniforms, color: 0xffffff, rough: 0.6, metal: 0, snow: 0.6 });
  m.vertexColors = true;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  return m;
}
/** One mesh per bucket of P. Lit lamp glass neither casts nor takes shadow,
 *  and puts its parts into the scene's glow lists (see "lit glass" below). */
export function emit(scene, P, mats) {
  const out = {};
  for (const [name, g] of P.merged()) {
    const mat = mats[name], lit = !!mat.userData.lit;
    const m = (out[name] = new THREE.Mesh(g, mat));
    m.castShadow = m.receiveShadow = !lit;
    scene.add(m);
    if (lit && scene.userData.glow) addGlow(scene.userData.glow, litParts(g), mat.userData, m);
  }
  return out;
}

// Snow on things, in a daylight scene with snow (config.js DAY and
// WEATHER.snow): it lies on faces that point up and see the sky (the canopy
// map says whether anything stands over them), thick in lumps and thin at the
// edges, and wind-packed snow crusts the faces that turn into the wind. Paint
// under it loses its metal and its gloss.
const SNOWED = !!DAY && WEATHER.snow > 0;
const SNOW = DAY ? `vec3(${DAY.albedo.map((v) => v.toFixed(3)).join(", ")})` : "vec3(0.9)";
// Snow does not fade in over a surface: a patch of it ends in a ragged,
// crisp line of grains, and it has a thickness, so its edge catches the
// light. Every mask below is pushed through a narrow threshold with grains
// (gr) at two sizes added, and the snow raises the surface (fv_h) by a few
// millimetres. Grains finer than a few pixels fade into the mask's average.
const SNOW_ON_PAINT = /* glsl */ `
{
  vec3 n = normalize(vNw);
  vec2 pr = abs(n.x) > abs(n.z) ? vWp2.zy : vWp2.xy;
  vec2 pq = n.y > 0.6 ? vWp2.xz : pr;
  // (a narrow threshold through value noise shows the noise's square cells,
  // and a patch of snow comes out in blocks like a camouflage print: every
  // noise that is cut this way is read at a turned place pulled about by two
  // slower noises, which leaves no straight side)
  vec2 wv = (vec2(fv_noise(pq * 9.0 + 2.3), fv_noise(pq * 9.0 + 8.1)) - 0.5) * 0.07 + (vec2(fv_noise(pq * 41.0 + 5.7), fv_noise(pq * 41.0 + 1.9)) - 0.5) * 0.016;
  vec2 pw = mat2(0.8, 0.6, -0.6, 0.8) * pq + wv;
  pr += wv;
  float gr = (fv_noise(pw * 85.0) - 0.5) * 0.3 * fv_res(0.02) + (fv_noise(pw * 19.0 + 3.0) - 0.5) * 0.22 * fv_res(0.08);
  // the loose grains a patch ends in (seen from far, their average)
  float sp = mix(0.3, smoothstep(0.62, 0.7, fv_noise(pw * 130.0) * 0.6 + fv_noise(pw * 33.0 + 5.0) * 0.4), fv_res(0.012));
  // lying snow: up-facing, open to the sky, scoured into lumps; on a curved
  // top it stops in a line where the slope gets too steep to hold it
  float open = 1.0 - smoothstep(0.03, 0.25, fv_canH(vWp2.xz) - vWp2.y);
  float lump = fv_fbm3(vWp2.xz * 2.2 + vWp2.y * 0.7 + wv * 3.0);
  // (the wind carries snow sideways too: within two metres of the ground it
  // reaches ledges, sills and slats under any overhang)
  float carried = 1.0 - smoothstep(1.2, 2.6, vWp2.y);
  vec2 level = fv_patch(n.y, 0.68, gr * 0.4, sp);
  vec2 lie = level * max(open, carried) * fv_patch(lump + 0.12 * n.y, 0.34, gr, sp);
  // wind-packed snow on the faces that turn into the wind, in streaks along
  // the wind, thickest low down where the drift is
  float into = max(dot(normalize(n.xz + 1e-4), -uWindDir), 0.0) * (1.0 - abs(n.y));
  float low = 1.0 - smoothstep(0.0, 1.6, vWp2.y);
  vec2 crust = smoothstep(0.04, 0.2, into) * fv_patch(fv_fbm3(pr * vec2(1.3, 7.0)) + 0.12 * into + 0.18 * low, 0.68, gr, sp);
  // the drift packs snow into everything low down, whichever way it faces
  // (tracks, skids, steps, the feet of legs), deepest on the windward side,
  // up to a ragged line about knee high at most; the dark of the rubber and
  // steel still shows between the lumps
  float lowPack = 1.0 - smoothstep(-0.015, 0.015, vWp2.y + gr * 0.15 - (0.15 + 0.3 * fv_fbm3(vWp2.xz * 1.3 + wv * 2.0) + 0.12 * into));
  vec2 pack = lowPack * fv_patch(fv_fbm3(pr * vec2(4.0, 7.0) + n.y * 3.0) + 0.22 * into, 0.56, gr, sp) * (1.0 - max(-n.y, 0.0));
  // on cloth the wind plasters what turns into it in a thin, uneven coat
  // the cloth's colour shows through, and scours the rest bare (blotches
  // over a dark cover read as camouflage, a solid coat as a white box)
  if (abs(uKind - 3.0) < 0.5) {
    crust = fv_patch(into, 0.45, gr * 0.5, sp);
    crust.x *= 0.55 + 0.35 * smoothstep(0.25, 0.75, fv_fbm3(pr * vec2(1.2, 8.0)));
    pack *= 0.5;
  }
  // the lee: mostly bare, the wind scours it; a little fine snow settles
  // out of the eddy low down, in streaks along the flow
  float lee = max(dot(normalize(n.xz + 1e-4), uWindDir), 0.0) * (1.0 - abs(n.y));
  vec2 dust = smoothstep(0.15, 0.5, lee) * (1.0 - smoothstep(0.2, 1.2, vWp2.y)) * fv_patch(fv_fbm3(pr * vec2(1.6, 11.0) + 5.0), 0.68, gr, sp);
  // where something meets the snow it is banked up against it: the foot of
  // everything is buried a hand deep, more on the windward side
  float bank = 1.0 - smoothstep(0.0, 0.02, vWp2.y + gr * 0.12 - (0.08 + 0.13 * into + 0.08 * lump));
  // and the fine snow the gale drives at everything rimes every face: rime
  // grows into the wind in fine feathers, streaks of grains along the flow
  // whose density rises toward the wind and low down (seen from far, their
  // average)
  // (little of it: dry snow at this cold does not stick to paint, and a
  // coat of it over everything, seen from further off than its grains show,
  // is a grey veil that takes the black out of rubber and the colour out of
  // paint)
  float cover = (0.012 + 0.11 * into + 0.03 * (1.0 - smoothstep(0.0, 2.5, vWp2.y))) * smoothstep(0.25, 0.75, fv_fbm3(pr * vec2(2.0, 3.5) + 9.0)) * (1.0 - max(-n.y, 0.0));
  vec2 pf = n.y > 0.6 ? pw * 150.0 : mat2(0.97, 0.24, -0.24, 0.97) * vec2(pr.x * 55.0, pr.y * 240.0);
  float speck = fv_noise(pf) * 0.6 + fv_noise(pf * 0.27 + 7.0) * 0.4;
  float frost = mix(cover * 0.7, smoothstep(1.0 - cover - 0.05, 1.0 - cover + 0.05, speck), fv_res(0.012));
  vec2 fvAll = max(max(max(lie, crust * 0.92), max(pack * 0.95, dust * 0.7)), vec2(max(bank, frost), bank));
  // a bucket that holds less snow (paintMaterial's snow below 1: rope,
  // glass, a sign's smooth enamel) loses whole patches, not their opacity
  if (uSnowCover < 0.999) fvAll *= step(0.001, uSnowCover) * fv_patch(fv_noise(pq * 2.5 + 17.0), 1.0 - uSnowCover, gr, sp).x;
  fv_snow = clamp(fvAll.x, 0.0, 1.0);
  // the paint just short of a patch is damp and in its lip's shade: that
  // dark margin is most of what makes snow read as lying on it, not
  // painted on
  diffuseColor.rgb *= 1.0 - 0.28 * fvAll.y * (1.0 - fv_snow);
  // and the snow is lighter on its lumps than in its hollows
  float body = mix(0.95, fv_fbm3(pq * 22.0), fv_res(0.05));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW} * mix(0.9, 1.02, lump) * mix(0.86, 1.04, body) * mix(0.95, 1.0, fv_noise(pq * 60.0)), fv_snow);
  fv_r = mix(fv_r, 0.8, fv_snow);
  // its thickness, and its own grains and wind ripples
  float sh = fv_fbm3(pq * 22.0) * 1.2e-3 * fv_res(0.05) + fv_noise(pq * 110.0) * 1.5e-4 * fv_res(0.009);
  fv_h = mix(fv_h, sh, fv_snow) + min(max(max(lie.x, crust.x), max(pack.x, bank)), fv_snow) * (0.004 + 0.004 * lump) * fv_res(0.03);
}`;

// a moat of lava bakes the foot of a wall where water would green it
const LAVA_FOOT = WORLD.river?.kind === "lava";

/** What a bucket is made of, for paintMaterial's `kind`: each kind has its
 *  own fine detail (see FINISH below). */
export const KIND = {
  paint: 0, metal: 1, rubber: 2, cloth: 3, wood: 4, glass: 5, plastic: 6, snow: 7,
  concrete: 8, stone: 9, dressed: 10, plaster: 11, brass: 12, bone: 13, tile: 14,
};

// sRGB base, dry roughness, metal fraction. The new finishes share a second
// program so an existing scene pays nothing for them.
const STOCK = {
  [KIND.plaster]: [0x939b8d, 0.88, 0],
  [KIND.brass]: [0xdba85d, 0.27, 0.96],
  [KIND.bone]: [0xdac8a8, 0.73, 0],
  [KIND.tile]: [0x427770, 0.17, 0],
};

const SURFACE = /* glsl */ `
{
  vec3 a = abs(vNw);
  vec2 p = a.y > 0.68 ? vWp2.xz : vec2(a.x > a.z ? vWp2.z : vWp2.x, vWp2.y);
  vec2 q = mat2(.8,.6,-.6,.8) * p;
  float age = clamp(uRust, 0., 1.);
  float roof = fv_hmUnder(vWp2.xz);
  float wet = uWet * (1. - step(.05, roof) * step(vWp2.y, roof - .02));
  float broad = fv_fbm3(q * 1.47);
  float speck = (fv_noise(q * 61. + broad) - .5) * fv_res(.024);
  float grain = .5 + (fv_noise(q * 14.3 + broad) - .5) * fv_res(.093);
  fv_r = roughness;

  if (uKind < 11.5) {
    // Plaster. Capillary rise stops at a salt line. Damp lime below it
    // darkens, exposed sand in a chip catches less light than its rim.
    float h = vWp2.y - (.12 + .71*broad + .08*grain + .035*speck);
    float rising = (1. - smoothstep(-.22,.15,h)) * (1.-a.y) * age;
    float salt = (1. - smoothstep(.009,.058+fv_fp,abs(h))) * fv_res(.14) * (1.-a.y) * age;
    float grit = fv_fbm3(q*8.4 + broad*.48);
    float crust = .28*broad + .27*grain + .21*fv_fbm3(p*vec2(7.,.87)) + .24*grit + .14*speck;
    float flake = smoothstep(.534,.598,crust + .083*rising) * age;
    float gritBand = (grit-.4375)*fv_res(.108);
    diffuseColor.rgb *= (.44 + .55*broad + .21*grain + .30*grit + .26*speck);
    diffuseColor.rgb *= 1.+.62*gritBand+.39*(grain-.5);
    diffuseColor.rgb *= mix(vec3(1.),vec3(.39,.46,.35),rising);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.11,.077,.049)*(.56+.82*grain),flake);
    diffuseColor.rgb += vec3(.082,.071,.053)*salt*(1.-flake);
    fv_r = mix(fv_r,.96,flake) - .19*rising;
    fv_h = (.003*grain+.003*grit-.004*flake+.001*salt)*fv_res(.1) + .001*speck;
  } else if (uKind < 12.5) {
    // Brass. A scoured edge reflects the room. Tarnish dulls it and an
    // oxidised patch loses its metallic response as well as its gold.
    float scuff = (fv_noise(p*vec2(3.,92.) + broad) - .5) * fv_res(.018);
    float edge = smoothstep(4.,26.,length(fwidth(vNw))/max(fv_fp,.0001)) * fv_res(.06);
    float stain = .68*broad + .32*grain + .09*speck + .085*wet - .3*edge;
    float tarnish = age * smoothstep(.32,.64,stain);
    float oxide = age * smoothstep(.62,.728,stain);
    diffuseColor.rgb *= mix(vec3(1.),vec3(.43,.29,.19),tarnish) * (.97 + .18*scuff);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.035,.121,.091)*(.64+.65*grain),oxide);
    fv_m *= 1. - oxide;
    fv_r = mix(roughness + .18*tarnish + .095*scuff, .83, oxide) - .08*edge;
    fv_h = .00008*scuff + .00049*oxide*fv_res(.072);
  } else if (uKind < 13.5) {
    // Follow a curved rib in three dimensions. Fine pits fade first,
    // leaving an irregular mineral stain the width of a few centimetres.
    vec3 b = vWp2*vec3(4.6,3.7,4.6);
    float oil = fv_noise3(b);
    float trabecula = fv_noise3(b*2.91 + oil*.85);
    float fibre = (fv_noise3(b*vec3(7.,1.45,7.) + trabecula) - .5) * fv_res(.054);
    float pore = smoothstep(.66,.86,fv_noise3(vWp2*93.) + .17*fibre) * fv_res(.015);
    float cavity = smoothstep(.36,.76,.43*oil+.57*trabecula+.21*fibre);
    diffuseColor.rgb *= mix(vec3(.95,.92,.86),vec3(.58,.43,.28),cavity*age) * (.93+.35*fibre-.57*pore);
    fv_r += .11*pore + .074*cavity;
    fv_h = .00072*(fibre - pore) - .0012*cavity*fv_res(.13);
  } else {
    // Glazed tiles. Integrate the bed across a pixel, then blend to its
    // area fraction before the tile itself disappears into the distance.
    vec2 cell = p/uTile;
    vec2 span = max(fwidth(p), vec2(.00001));
    vec2 seam = abs(fract(cell+.5)-.5)*uTile;
    float grout = min(.0024, min(uTile.x,uTile.y)*.065);
    vec2 cover = clamp((grout+.5*span-seam)/span,0.,1.) - clamp((-grout+.5*span-seam)/span,0.,1.);
    vec2 avg = vec2(2.*grout)/uTile;
    vec2 blend = smoothstep(vec2(.12),vec2(.67),span/uTile);
    cover = mix(cover,avg,blend);
    float bed = 1.-(1.-cover.x)*(1.-cover.y);
    float resolve = 1.-max(blend.x,blend.y);
    float tint = (fv_hash12(floor(cell))-.5)*resolve;
    float rim = 1.-smoothstep(grout,grout+.006,min(seam.x,seam.y));
    float chip = smoothstep(.6,.76,.45*grain+.53*broad+.19*rim*resolve+.12*speck)*age;
    float raw = bed+(1.-bed)*chip;
    diffuseColor.rgb *= 1.+.23*tint+.053*speck;
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.11,.104,.08)*(.69+.54*grain),raw);
    fv_r = mix(roughness+.057*tint,.9,raw);
    fv_h = -.0027*rim*fv_res(.024) - .002*chip*fv_res(.07) + .00045*speck*raw;
  }
  float porous = uKind < 11.5 ? .35 : uKind < 12.5 ? .055 : .16;
  diffuseColor.rgb *= 1.-porous*wet;
  fv_r = clamp(fv_r*(1.-.4*wet),.09,1.);
}`;

// Each material carries just its own wall's stains. Face, signed distance
// and height bound a run to its receiving face, even on a thin partition.
const MAX_RUNS = 4;
function runoffUniforms(runs) {
  if (!Array.isArray(runs) || runs.length > MAX_RUNS) throw new RangeError("runoff takes up to four sources per material");
  const from = [], axis = [];
  for (const source of runs) {
    const { at, facing, width = .12, length = 1, strength = 1 } = source ?? {};
    if (!Array.isArray(at) || at.length !== 3 || !Array.isArray(facing) || facing.length !== 2 ||
        ![...at, ...facing, width, length, strength].every(Number.isFinite) || !Math.hypot(...facing) ||
        width <= 0 || length <= 0 || strength < 0 || strength > 1) {
      throw new RangeError("runoff needs at [x,y,z], facing [nx,nz], positive width and length in metres, and strength 0..1");
    }
    const n = Math.hypot(...facing);
    from.push(new THREE.Vector4(...at, width));
    axis.push(new THREE.Vector4(facing[0]/n, facing[1]/n, length, strength));
  }
  while (from.length < MAX_RUNS) {
    from.push(new THREE.Vector4(0, 0, 0, 1));
    axis.push(new THREE.Vector4(0, 0, 1, 0));
  }
  return { uRunFrom: { value: from }, uRunAxis: { value: axis } };
}

const RUNOFF = /* glsl */ `
{
  float stain = 0.;
  for (int i=0; i<${MAX_RUNS}; i++) {
    vec4 origin = uRunFrom[i], axis = uRunAxis[i];
    if (axis.w == 0.) continue;
    vec3 delta = vWp2-origin.xyz;
    float matchFace = smoothstep(.81,.97,dot(vNw.xz,axis.xy));
    float plane = 1.-smoothstep(.012,.035,abs(dot(delta.xz,axis.xy)));
    float down = -delta.y/axis.z;
    float along = dot(delta.xz,vec2(-axis.y,axis.x))/origin.w;
    float feather = min(.44,fv_fp/origin.w);
    float streak = fv_noise(vec2(along*11.,down*3.)+origin.xz);
    float line = 1.-smoothstep(.035,.45+feather,abs(along+.11*(streak-.5)));
    float run = smoothstep(0.,.025,down)*(1.-smoothstep(.26,.97,down+.16*streak));
    stain = max(stain,axis.w*plane*matchFace*run*line*(.48+.52*streak)*fv_res(origin.w*2.));
  }
  diffuseColor.rgb *= mix(vec3(1.),vec3(.61,.218,.084),stain);
  fv_m *= 1.-stain;
  fv_r = mix(fv_r,.87,stain);
  fv_h += .00047*stain*fv_res(.046);
}`;

// The fine detail of each kind, worked out per pixel from the world
// position. fv_h is a height in metres that bends the surface's normal (as a
// bump does: from how it changes between neighbouring pixels, so it costs one
// evaluation); fv_res(wl) fades a detail out before its wavelength wl is
// finer than a few pixels, so nothing shimmers as the camera moves.
const FINISH = /* glsl */ `
{
  vec3 an = abs(vNw);
  vec2 p = an.y > 0.6 ? vWp2.xz : (an.x > an.z ? vWp2.zy : vWp2.xy);
  float sky = clamp(vNw.y, 0.0, 1.0);
  float big = fv_fbm3(p * 0.7);
  if (uKind < 1.5 || uKind > 7.5) {
    // paint over steel, bare galvanised steel and concrete: rust (red under
    // paint, white on zinc) or grime in streaks under edges and in blotches
    // (new paint, uRust 0, has no rust to work out: skipping it saves
    // thirteen of the finish's twenty-six noises and leaves the picture the
    // same to the bit. A wood all of new paint drew 1.3 ms a frame faster
    // on an Apple-silicon laptop.)
    float rust = 0.0;
    if (uRust > 0.0) {
      float streak = smoothstep(0.55, 0.9, fv_fbm(vec2(p.x * 3.0, p.y * 0.25)));
      float blotch = smoothstep(0.6, 0.85, fv_fbm(p * 1.5 + 3.0));
      rust = max(streak * 0.55, blotch * 0.7) * uRust;
      vec3 rustCol = uKind < 0.5 ? mix(vec3(0.09, 0.035, 0.015), vec3(0.3, 0.12, 0.045), fv_fbm3(p * 6.0)) : uKind < 1.5 ? vec3(0.36, 0.36, 0.34) : vec3(0.1, 0.095, 0.085);
      diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rust * 0.7);
    }
    diffuseColor.rgb *= mix(0.75, 1.05, big);
    fv_r = mix(roughness, 0.85, rust * 0.6);
    // the undersides of machines are black with oil and road grime
    diffuseColor.rgb *= mix(1.0, 0.55, smoothstep(0.2, 0.9, -vNw.y) * uRust);
  } else {
    diffuseColor.rgb *= mix(0.86, 1.04, big);
    fv_r = roughness;
  }
  if (uKind < 0.5) {
    // PAINT: orange peel in the coat, the long waves of a pressed panel that
    // bend what it reflects, a dent here and there; the coat chalks and dulls
    // where it faces the sky, and fine scratches show the primer
    fv_h = fv_noise(p * 240.0) * 1.4e-5 * fv_res(0.004)
         + fv_noise(p * 2.3 + 7.0) * 3.0e-4 * fv_res(0.4)
         + smoothstep(0.65, 0.92, fv_noise(p * 0.8 + 31.0)) * fv_noise(p * 6.0) * 9.0e-4 * fv_res(0.16);
    float chalk = sky * smoothstep(0.3, 0.8, fv_fbm3(p * 1.3 + 2.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.1, 0.4 * chalk);
    fv_r = mix(fv_r, min(fv_r + 0.3, 1.0), chalk);
    float scratch = smoothstep(0.93, 1.0, fv_noise(vec2(p.x * 2.5, p.y * 160.0))) * smoothstep(0.4, 0.7, fv_noise(p * 1.7 + 5.0)) * fv_res(0.012);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.33, 0.31), scratch * ${DAY ? "0.28" : "0.55"});
    fv_r = mix(fv_r, 0.7, scratch);
    // the paint is knocked off rounded edges and hoops, down to dark steel
    // (curvature: how fast the normal turns across a pixel, per metre)
    float curv = length(fwidth(vNw)) / max(fv_fp, 1e-5);
    float wear = smoothstep(6.0, 14.0, curv) * smoothstep(${DAY ? "0.5, 0.58" : "0.45, 0.62"}, ${DAY ? "fv_noise(mat2(0.8, 0.6, -0.6, 0.8) * p * 25.0 + fv_noise(p * 9.0) * 2.5) * 0.5 + fv_noise(p * 67.0 + 3.0) * 0.3 + fv_noise(mat2(0.6, 0.8, -0.8, 0.6) * p * 173.0 + 9.0) * 0.2" : "fv_noise(p * 25.0)"}) * fv_res(0.02) * uRust;
    diffuseColor.rgb = mix(diffuseColor.rgb, ${DAY ? "vec3(0.055, 0.05, 0.045)" : "vec3(0.16, 0.16, 0.155)"}, wear * 0.85);
    fv_r = mix(fv_r, ${DAY ? "0.6" : "0.45"}, wear);
  } else if (uKind < 1.5) {
    // METAL (hot-dip galvanised): the zinc's spangle, crystals a couple of
    // centimetres across that each catch the sky differently
    float sp = floor(fv_noise(p * 45.0 + vec2(0.0, vWp2.y * 13.0)) * 5.0) / 4.0;
    float k = fv_res(0.03);
    fv_r = mix(fv_r, fv_r * (0.55 + 0.9 * sp), k);
    diffuseColor.rgb *= mix(1.0, mix(0.88, 1.1, sp), k);
    fv_h = fv_noise(p * 110.0) * 1.2e-5 * fv_res(0.008);
  } else if (uKind < 2.5) {
    // RUBBER: matte, a fine grain from the mould, and the grey bloom that
    // cold and light draw out of it
    fv_h = fv_noise(p * 280.0) * 1.2e-5 * fv_res(0.0035) + fv_noise(p * 16.0) * 1.2e-4 * fv_res(0.06);
    float bloom = smoothstep(0.45, 0.85, fv_fbm3(p * 2.5)) * (0.5 + 0.5 * sky);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.2, 0.205), 0.45 * bloom);
    fv_r = clamp(fv_r + 0.12 * (fv_noise(p * 8.0) - 0.5) + 0.08 * bloom, 0.55, 1.0);
  } else if (uKind < 3.5) {
    // CLOTH (tarps, covers, straps, rope, flags): folds where it is pulled
    // over things, the weave close up, a fuzz that lightens it at a glancing
    // angle, faded where it faces the sky
    float fold = 1.0 - abs(fv_noise(vec2(p.x * 9.0 + p.y * 3.0, p.y * 16.0 - p.x * 1.5)) * 2.0 - 1.0);
    float weave = sin(p.x * 2513.0) * sin(p.y * 2513.0);
    fv_h = fold * fold * 1.5e-3 * fv_res(0.06) + fv_noise(p * 40.0) * 3.0e-4 * fv_res(0.03) + weave * 2.5e-5 * fv_res(0.0025);
    // (the creases' hollows see less of the sky)
    diffuseColor.rgb *= mix(1.0, mix(0.82, 1.0, fold), fv_res(0.06));
    float ndv = dot(vNw, normalize(cameraPosition - vWp2));
    // (cloth seen from both sides has no back: read from behind, a facing
    // that only counts from the front lightens the whole of it)
    #ifdef DOUBLE_SIDED
    ndv = abs(ndv);
    #endif
    ndv = clamp(ndv, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.75 + 0.12, 0.35 * sky + 0.3 * pow(1.0 - ndv, 3.0));
    fv_r = clamp(fv_r + 0.1, 0.0, 1.0);
  } else if (uKind < 4.5) {
    // WOOD: grain along the board, opened into fine cracks, and the silver
    // grey that sun and wind turn bare timber
    float g = fv_fbm3(vec2(p.x * 1.1, p.y * 55.0));
    float crack = smoothstep(0.94, 1.0, fv_noise(vec2(p.x * 1.6, p.y * 190.0))) * fv_res(0.01);
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.94, 0.9) * lum * 1.05, 0.5 + 0.35 * sky);
    diffuseColor.rgb *= mix(0.82, 1.08, g) * (1.0 - 0.55 * crack);
    fv_h = (g - 0.5) * 2.5e-4 * fv_res(0.02) - crack * 4.0e-4;
    fv_r = clamp(0.8 + 0.15 * (g - 0.5), 0.0, 1.0);
  } else if (uKind < 5.5) {
    // GLASS: a film of grime and dried melt in smears
    fv_r = mix(fv_r, 0.3, smoothstep(0.45, 0.9, fv_fbm3(p * 3.0 + 1.0)));
  } else if (uKind < 6.5) {
    // PLASTIC and fibreglass: a fine chalky skin, slow waves in the moulding
    fv_h = fv_noise(p * 160.0) * 1.0e-5 * fv_res(0.006) + fv_noise(p * 2.5) * 2.0e-4 * fv_res(0.4);
    fv_r = clamp(fv_r + 0.15 * sky * fv_fbm3(p * 2.0), 0.0, 1.0);
  } else if (uKind < 7.5) {
    // SNOW lying as a drift: grains, wind-carved ripples and lumps
    fv_h = fv_fbm3(p * 22.0) * 1.6e-3 * fv_res(0.05) + fv_noise(p * 110.0) * 1.6e-4 * fv_res(0.009);
    fv_r = 0.85;
  } else if (uKind > 8.5) {
    // STONE laid in courses: blocks a course high, the joints staggered from
    // course to course and sunk, each block its own tone, its face tooled,
    // worn and pitted, its arrises rounded; damp rising from the foot of a
    // wall greens it, and runs of grime come down from the ledges. (Square
    // to the world's axes; a wall at a slant takes the nearer one.) DRESSED
    // stone is the same without the courses: stones the model cuts one by
    // one (coping, voussoirs, steps, rubble) would show drawn joints running
    // across their real ones, so their tone comes from a slow noise instead.
    float laid = step(uKind, 9.5);
    float ch = 0.34;
    float row = floor(p.y / ch);
    float len = 0.55 + 0.4 * fv_hash12(vec2(row, 3.7));
    float off = fv_hash12(vec2(row, 9.1)) * len;
    float col = floor((p.x + off) / len);
    vec2 lp = vec2(fract((p.x + off) / len) * len, fract(p.y / ch) * ch);
    float jd = min(min(lp.x, len - lp.x), min(lp.y, ch - lp.y));
    float jw = 0.008 + 0.012 * fv_noise(p * 7.0 + col);
    float k = fv_res(0.04);
    float joint = (1.0 - smoothstep(jw, jw + 0.008, jd)) * k * laid;
    float tone = mix(fv_noise(p * 0.8 + 4.0), fv_hash12(vec2(row, col) + 1.3), laid);
    float ag = fv_noise(p * 45.0 + tone * 13.0);
    float pit = smoothstep(0.82, 0.93, fv_noise(p * 18.0 + 5.0 + tone * 3.0)) * fv_res(0.05);
    // (each block's tone fades out at the size of a block, not of a joint: faded
    // with the joints, a wall 15 m off lost its blocks and read as one flat sheet)
    diffuseColor.rgb *= mix(1.0, mix(0.66, 1.18, tone), fv_res(0.3)) * mix(1.0, mix(0.88, 1.08, ag), fv_res(0.02)) * (1.0 - 0.45 * joint) * (1.0 - 0.3 * pit);
    fv_h = (smoothstep(0.0, 0.045, jd) - 1.0) * 0.006 * k * laid - joint * 0.008 + (ag - 0.5) * 5.0e-4 * fv_res(0.02) - pit * 2.0e-3 + fv_fbm3(p * 5.0 + tone * 7.0) * 2.5e-3 * fv_res(0.12);
    float damp = 1.0 - smoothstep(-2.8, 1.6, vWp2.y);
    float run = smoothstep(0.55, 0.85, fv_fbm(vec2(p.x * 2.2, p.y * 0.22)));
    // (over lava nothing grows: the foot of a wall is baked and sooted instead)
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${LAVA_FOOT ? "vec3(0.46, 0.4, 0.37)" : "vec3(0.5, 0.6, 0.48)"}, clamp(damp * 0.85 + run * 0.35, 0.0, 1.0) * uRust);
    // and old stone is never one tone across a wall: soot, wash and lichen in
    // patches a few metres across (under light of one colour, the tone of the
    // stone is all the texture a wall has)
    diffuseColor.rgb *= mix(0.62, 1.12, smoothstep(0.25, 0.75, fv_fbm3(p * 0.32 + 9.0)));
    fv_r = mix(fv_r, 0.97, max(joint, pit));
  } else {
    // CONCRETE: the aggregate showing in the face, and pits the air bubbles
    // left against the formwork
    float ag = fv_noise(p * 90.0);
    float pit = smoothstep(0.86, 0.95, fv_noise(p * 35.0 + 11.0)) * fv_res(0.03);
    diffuseColor.rgb *= mix(1.0, mix(0.85, 1.12, ag), fv_res(0.02)) * (1.0 - 0.35 * pit);
    fv_h = (ag - 0.5) * 1.5e-4 * fv_res(0.02) - pit * 1.5e-3;
    fv_r = clamp(fv_r + 0.05 * (ag - 0.5), 0.0, 1.0);
  }
  // wet, unless a roof keeps the rain off (shadows.js fv_hmUnder)
  float fvUnder = fv_hmUnder(vWp2.xz), fvWet = uWet * (1.0 - step(0.05, fvUnder) * step(vWp2.y, fvUnder - 0.02));
  fv_r = mix(fv_r, fv_r * 0.55, fvWet);
  diffuseColor.rgb *= mix(1.0, 0.8, fvWet);
}`;

// By day under an overcast nothing glints, and a bump on a surface shows
// nothing: what a thing is made of has to be in its colour. On paint,
// concrete and plastic: grime in soft clouds, heavier low down, and in runs
// down a wall; grit; long thin scuffs that show lighter, a few along the way
// things brush past and a few across; and flecks where paint is off (never
// on concrete or stone), rust at the heart of the larger, thickest low down.
// Every noise a threshold cuts is read at a turned place pulled about by a
// slower one (value noise shows its square cells otherwise). `uRust` scales
// all of it, as it scales the rust: 0 is new paint.
const DAY_FINISH = /* glsl */ `
if (uKind < 0.5 || uKind > 5.5 && uKind < 6.5 || uKind > 7.5) {
  vec3 an = abs(vNw);
  vec2 p = an.y > 0.6 ? vWp2.xz : (an.x > an.z ? vWp2.zy : vWp2.xy);
  vec2 wv = (vec2(fv_noise(p * 7.0 + 4.1), fv_noise(p * 7.0 + 9.3)) - 0.5) * 0.09;
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p + wv;
  float up = clamp(vNw.y, 0.0, 1.0);
  float low = 1.0 - smoothstep(0.0, 1.5, vWp2.y);
  float cloud = fv_fbm3(q * 2.6);
  float run = smoothstep(0.52, 0.86, fv_fbm3(vec2(p.x * 9.0 + wv.x * 5.0, p.y * 0.55 + 3.0)));
  float grime = clamp(smoothstep(0.38, 0.8, cloud) * (0.36 + 0.5 * low) + run * 0.5 * (1.0 - up), 0.0, 1.0) * uRust;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.49, 0.45), grime * 0.75);
  float grit = smoothstep(0.7, 0.78, fv_noise(q * 150.0) * 0.55 + fv_noise(q * 47.0) * 0.45) * fv_res(0.012);
  diffuseColor.rgb *= 1.0 - 0.32 * grit * (0.35 + 0.65 * low) * uRust;
  // (scuffs: short, thin, in the patches hands and loads reach, never a print)
  vec2 s1 = mat2(0.985, 0.17, -0.17, 0.985) * p + wv * 0.3;
  float scuff = smoothstep(0.93, 0.985, fv_noise(vec2(s1.x * 7.0, s1.y * 230.0))) * smoothstep(0.5, 0.72, fv_noise(s1 * 1.6 + 2.0)) * fv_res(0.008) * uRust;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + 0.3, scuff * 0.4);
  float fl = fv_noise(q * 30.0) * 0.6 + fv_noise(q * 83.0) * 0.4;
  float chip = smoothstep(0.69, 0.72, fl) * smoothstep(0.4, 0.7, fv_fbm3(q * 1.9 + 11.0)) * (0.45 + 0.55 * low) * fv_res(0.012) * uRust * step(uKind, 7.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.045, 0.04), vec3(0.2, 0.08, 0.03), smoothstep(0.74, 0.8, fl)), chip);
  fv_r = mix(fv_r, 0.8, max(chip, grime * 0.5));
}`;

// The bump: bend the normal by fv_h as it changes across the pixel and its
// neighbours (three.js's perturbNormalArb, with the height worked out above
// instead of read from a map).
const BUMP = /* glsl */ `
{
  vec3 fvSx = dFdx(-vViewPosition), fvSy = dFdy(-vViewPosition);
  vec2 fvDh = vec2(dFdx(fv_h), dFdy(fv_h));
  vec3 fvR1 = cross(fvSy, normal), fvR2 = cross(normal, fvSx);
  float fvDet = dot(fvSx, fvR1) * faceDirection;
  // (a sliver of a triangle, thinner than a pixel, has no screen slope: its
  // normal stays as it was, or the zero vector normalised is a NaN that the
  // picture blows up into a white fleck)
  vec3 fvNb = abs(fvDet) * normal - sign(fvDet) * (fvDh.x * fvR1 + fvDh.y * fvR2);
  if (dot(fvNb, fvNb) > 1e-24) normal = normalize(fvNb);
}`;

// How many pixels' width of a mark's stroke it takes to draw it: at FAR[1]
// pixels of footprint to a stroke the mark is gone into the average, at
// FAR[0] it is all there.
const FAR = [0.55, 1.3];
// How much nearer each layer of marks is drawn than the one it lies on, in
// depth as the card keeps it (-1 to 1): eight steps of a 24-bit buffer, the
// same at any range. Two triangles in one plane come out a step or two
// apart by rounding alone. In metres, with the lens's near plane at 6 cm,
// this is under a millimetre at ten metres and about three at twenty: thin
// enough that a mark never shows through what stands in front of its plate.
const LAYER = 1e-6;

/** Night vision (main.js uFvNvg, config.js BODY.nvg): what a surface hands
 *  back in the near infrared, 0..1, in place of its colour while the tube is
 *  down. Chlorophyll is nearly white there (green leaves 0.45 to 0.6), bark,
 *  soil and dead leaves a middle grey (0.2 to 0.35), rock and concrete about
 *  what they look, water and wet black things dark. Keeps the surface's own
 *  detail: the colour's lightness against its base colour scales it. For a
 *  shader of a scene's own: put NIR_GLSL in its fragment's common part and
 *  call fv_nir(diffuseColor.rgb, base colour, uNir) where its colour is set. */
export const NIR_GLSL = /* glsl */ `
uniform float uFvNvg;
vec3 fv_nir(vec3 col, vec3 base, float nir) {
  if (uFvNvg < 0.5) return col;
  float lb = max(dot(base, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
  return vec3(nir * clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)) / lb, 0.0, 2.5));
}`;
/** What a colour hands back in the near infrared when nothing better is
 *  known: about its lightness, so a scene without night vision is unchanged. */
export const nirOf = (color) => {
  const c = new THREE.Color(color);
  return Math.min(0.9, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * 1.1 + 0.02;
};

/** Weathered paint over steel or concrete, and the other kinds of surface
 *  (KIND): rust and grime streaks from the shader, wet sheen, each kind's
 *  fine detail. `rust` scales the weathering. Tile size and the origins,
 *  widths and lengths of wall runoff are in world metres. */
// bent: the mesh is bent in its own vertex shader every frame (a flag, a
// loose tarp, a windsock). Its finish and its snow are then laid out on it as
// it hangs at rest. Laid out where the bent surface is, they are read at a
// place that moves through them and by a facing that flips with every fold:
// the creases swim across the cloth, the wind-packed snow and the side each
// pattern is projected from jump from one face of the mesh to the next, and
// the cloth is covered in patches the size of its own faces that change
// several times a second.
export function paintMaterial({
  env, uniforms, kind = KIND.paint, rust = 1, snow = 1, bent = false, nir = null,
  color, rough, metal, tileSize = [.15, .15], runoff = [],
}) {
  const stock = STOCK[kind];
  color ??= stock?.[0] ?? 0xffffff;
  rough ??= stock?.[1] ?? 0.55;
  metal ??= stock?.[2] ?? 0.2;
  if (kind === KIND.tile && (!Array.isArray(tileSize) || tileSize.length !== 2 ||
    ![...tileSize].every((n) => Number.isFinite(n) && n > 0))) {
    throw new RangeError("tileSize needs two positive dimensions in metres");
  }
  const runs = Array.isArray(runoff) && !runoff.length ? null : runoffUniforms(runoff);
  const finish = stock ? SURFACE : FINISH + (DAY ? DAY_FINISH : "");
  const extra = (stock ? "uniform vec2 uTile; " : "") + (runs ?
    `uniform vec4 uRunFrom[${MAX_RUNS}], uRunAxis[${MAX_RUNS}];` : "");
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMap: env, vertexColors: false });
  const uRust = { value: rust };
  // what it hands back in the near infrared, for night vision (NIR_GLSL)
  const uNir = { value: nir ?? nirOf(color) };
  const uKind = { value: kind };
  // how much snow this bucket holds where snow would lie (0: none, as on a
  // warm exhaust or the inside of a cab)
  // (?cover=0..1, main.js uSnowCover, scales every bucket's at once to compare)
  const uSnow = { value: snow * (uniforms.uSnowCover?.value ?? 1) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = uniforms.uWet;
    s.uniforms.uRust = uRust;
    s.uniforms.uKind = uKind;
    if (stock) s.uniforms.uTile = { value: new THREE.Vector2(...tileSize) };
    if (runs) Object.assign(s.uniforms, runs);
    s.uniforms.uBias = uniforms.uBias;
    s.uniforms.uNir = uNir;
    s.uniforms.uFvNvg = uniforms.uFvNvg ?? { value: 0 };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp2; varying vec3 vNw;\n#ifdef USE_COLOR\nattribute vec4 aFar; attribute float aLayer; varying vec4 vFar;\n#endif")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\nvWp2 = (modelMatrix * vec4(${bent ? "position" : "transformed"}, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * ${bent ? "normal" : "objectNormal"});\n#ifdef USE_COLOR\nvFar = aFar;\n// a mark lies on its plate, in the plate's own plane, and wins it by a few steps of the depth buffer (kit.js aLayer)\ngl_Position.z -= aLayer * ${LAYER.toExponential(1)} * gl_Position.w;\n#endif`);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uWet; uniform float uBias; uniform float uRust; uniform float uKind; ${extra} float fv_m; varying vec3 vWp2; varying vec3 vNw;\n#ifdef USE_COLOR\nvarying vec4 vFar;\n#endif\n${NOISE}\nfloat fv_r; float fv_h = 0.0; float fv_fp;\nfloat fv_res(float wl) { return smoothstep(${DAY ? "1.2" : "2.0"} * fv_fp, ${DAY ? "3.5" : "6.0"} * fv_fp, wl); }\n// a patch of snow where f passes t: a crisp edge (moved about by the grains gr), then a fringe of loose grains (sp)\n// (and, in y, the margin just short of it, where the paint is damp and in the lip's shade)\nvec2 fv_patch(float f, float t, float gr, float sp) { return vec2(max(smoothstep(t - 0.012, t + 0.012, f + gr), smoothstep(t - 0.12, t - 0.01, f) * sp), smoothstep(t - 0.07, t, f + gr * 0.5)); }\nuniform float uNir;\n${NIR_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
fv_m = metalness;
fv_fp = max(1.e-6, max(length(dFdx(vWp2)), length(dFdy(vWp2))));
#ifdef USE_COLOR
// a mark too small to draw (kit.js aFar): as its stroke nears the size of a
// pixel, the mark and the ground beside it go over to what the two average
// to, which is what a lens makes of lettering across a yard. (Counted finer
// by uBias while the build-up adds frames drawn a part of a pixel apart.)
diffuseColor.rgb = mix(diffuseColor.rgb, vFar.rgb, smoothstep(${FAR[0].toFixed(2)}, ${FAR[1].toFixed(2)}, fv_fp * exp2(uBias) * vFar.a));
#endif
#ifdef TONE_MAPPING
// a headset's lightest levels: the paint as it came, wet (glsl.js uFvLite)
if (uFvLite > 0.5) {
  diffuseColor.rgb *= 0.9 * mix(1.0, 0.8, uWet);
  fv_r = mix(roughness, roughness * 0.55, uWet);
} else
#endif
{
${finish}
${runs ? RUNOFF : ""}
}
${SNOWED ? SNOW_ON_PAINT : ""}
diffuseColor.rgb = fv_nir(diffuseColor.rgb, diffuse, uNir);`,
      )
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${BUMP}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = fv_r;")
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = fv_m${SNOWED ? " * (1.0 - fv_snow)" : ""};`);
    if (SNOWED) {
      s.uniforms.tCanopy = uniforms.tCanopy;
      s.uniforms.uWindDir = uniforms.uWindDir;
      s.uniforms.uSnowCover = uSnow;
      s.fragmentShader = s.fragmentShader.replace("float fv_r;", `float fv_r; float fv_snow = 0.0; uniform vec2 uWindDir; uniform float uSnowCover;\n${CANOPY_GLSL}`);
    }
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms); withHeadset(s, uniforms); }; }
  // Compile by code path only. All colours, tile sizes and sources are uniforms.
  m.customProgramCacheKey = () => (stock ? "fv-surface" : "fv-paint") + (bent ? "-bent" : "") + (runs ? "-runs" : "");
  return m;
}

/** A built-in material's share of the headset (glsl.js, "in a headset"):
 *  call from its onBeforeCompile, after any other change to its shaders. In
 *  a headset the light in the air is laid over it; on the page nothing of
 *  this is in its programs. A scene's own material of three.js's kinds does
 *  the same, or shows in a headset as if there were no air in front of it. */
export function withHeadset(s, uniforms) {
  s.uniforms.tFvAir = uniforms.tFvAir;
  s.uniforms.uFvProjInv = uniforms.uFvProjInv;
  s.uniforms.uFvLite = uniforms.uFvLite;
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VR_VERT}`).replace("#include <project_vertex>", `#include <project_vertex>\n${VR_VERT_END}`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${VR_FRAG}`).replace("#include <tonemapping_fragment>", `${VR_SURFACE}\n#include <tonemapping_fragment>`);
}

// ---------------------------------------------------------------- lit glass
// Flood lenses, obstruction lights, lit signs and windows. Across a scene most of them
// are smaller than a pixel yet hundreds of times brighter than the night
// around them. Drawn as geometry, whether a pixel's sample happens to land on
// one would decide how big the lamp, its glow and its streak on the wet
// ground come out, and all three would flash as the camera moves. Building
// the picture up over shifted frames (post.js) cannot settle it either: a
// sample that lands on a lamp one frame in sixteen swings its pixel between
// white and dark. So a small lit part never goes through the scene's pixels.
//
// - On the picture it is a patch of light drawn after the build-up, beside
//   the rain (coreMaterial): a box with the part's own spread, blurred by
//   what a small wet lens does to a point of light. A lamp far brighter than
//   white blows out a little past its outline with a smooth edge, and a
//   distant one keeps a visible size, the way both do on a sensor. It is
//   placed by formula, not by which pixels it happens to cover, and smeared
//   along the camera's own movement like everything else in the frame.
// - Its glow is one soft spot put straight into the glow's first level
//   (glowMaterial).
// - How much of it shows past whatever stands in front is looked up in the
//   scene's depth once a draw and kept for the last sixteen, a full round of
//   the shake (watchMaterial); both of the above use the average. One draw's
//   depth answers yes or no, and a lens half hidden behind a bracket would
//   come and go as the frames shift. Sixteen draws are also how long the
//   average takes to notice that a lamp has gone behind a wall, so while
//   the camera moves the last four looks cap it, and each look notes as well
//   whether the part is plainly behind something large: three such looks
//   running take its patch and its glow off the picture at once.
//
// Large lit parts (a window seen close) are drawn in the scene and glow from
// their own pixels, and the two fade into each other by size (uLitSplit). So
// are parts long on the picture, however thin (fv_long): a strip of light
// under a sign, a tube along a ceiling.
// The ground's mirror is drawn once and blurred, so it takes every part as
// geometry, stretched to at least uLitMin pixels and dimmed by as much.

// what the shaders share: the part's centre, and its spread (aM: how far
// its corners lie from its centre, as a matrix) carried onto the screen in
// pixels of the target, as a long and a short direction and a width on each
const LIT_PART = /* glsl */ `
attribute vec3 aC; attribute vec3 aM0; attribute vec3 aM1; attribute vec3 aN;
struct FvPart { vec2 v1; vec2 v2; float w1; float w2; };
FvPart fv_part(mat4 mv, vec4 mc, vec2 target) {
  mat3 V = mat3(mv);
  mat3 M = mat3(aM0.x, aM1.x, aM1.y, aM1.x, aM0.y, aM1.z, aM1.y, aM1.z, aM0.z);
  mat3 Mv = V * M * transpose(V);
  float iz = -1.0 / mc.z;
  vec2 f = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * 0.5 * target;
  vec3 j0 = vec3(1.0, 0.0, mc.x * iz) * (f.x * iz), j1 = vec3(0.0, 1.0, mc.y * iz) * (f.y * iz);
  float a = dot(j0, Mv * j0), b = dot(j0, Mv * j1), d = dot(j1, Mv * j1);
  float h = 0.5 * (a + d), q = sqrt(0.25 * (a - d) * (a - d) + b * b);
  FvPart p;
  p.v1 = abs(b) > 1e-6 * (a + d) ? normalize(vec2(h + q - d, b)) : (a >= d ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  p.v2 = vec2(-p.v1.y, p.v1.x);
  p.w1 = 2.0 * sqrt(max(h + q, 0.0));
  p.w2 = 2.0 * sqrt(max(h - q, 0.0));
  return p;
}
// a flat lens lights one way (aN, zero for a part that is lit all round)
float fv_faces(vec3 centre) {
  if (dot(aN, aN) < 0.5) return 1.0;
  return smoothstep(0.0, 0.08, dot(normalize(mat3(modelMatrix) * aN), normalize(cameraPosition - centre)));
}
// How long the part is as the camera sees it, 0 to 1 between about 10 and 17
// degrees. A patch is laid out from the part's middle at the middle's scale,
// with nothing in front of it but what hides the middle: right for a lamp,
// but a strip of light metres long seen on the slant would run on past its
// own far end and over whatever stands before it. A long part stays geometry.
float fv_long(FvPart p, vec2 target) {
  return smoothstep(0.18, 0.3, p.w1 / (projectionMatrix[1][1] * 0.5 * target.y));
}`;
// the part's sixteen slots in the table. x: how much of it shows: their
// average, which is exactly steady while the camera is. Once the camera
// moves (uLitMove), the older looks are of somewhere else, and a lamp that
// has just gone behind a box would hang on in front of it for a quarter of a
// second: then it is no more than the last four looks allow. y: 1 when the
// last three looks all found it plainly behind something (uLitSlot.x is the
// slot filled last).
const LIT_SHOWS = /* glsl */ `
attribute float aId;
uniform sampler2D tLitShows; uniform vec2 uLitShowsRes; uniform vec2 uLitSlot; uniform float uLitMove;
vec2 fv_litShows() {
  vec2 at = vec2(mod(aId, uLitShowsRes.x), floor(aId / uLitShowsRes.x)) + 0.5;
  float rows = uLitShowsRes.y / 16.0, s = 0.0, late = 0.0, gone = 1.0;
  for (int i = 0; i < 16; i++) {
    vec2 v = texture2D(tLitShows, (at + vec2(0.0, float(i) * rows)) / uLitShowsRes).rg;
    float age = mod(uLitSlot.x - float(i) + 16.0, 16.0);
    s += v.x;
    if (age < 3.5) late += v.x;
    if (age < 2.5) gone *= v.y;
  }
  return vec2(min(s / 16.0, mix(1.0, late / 4.0 + 0.25, uLitMove)), gone);
}`;

export function lampMaterial(uniforms, color, strength) {
  const uColor = { value: color.clone().multiplyScalar(strength) };
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uTarget: uniforms.uTarget,
      uLitMin: uniforms.uLitMin,
      uLitGain: uniforms.uLitGain,
      uLitSplit: uniforms.uLitSplit,
      uLitPatches: uniforms.uLitPatches,
      tFvAir: uniforms.tFvAir,
      uFvProjInv: uniforms.uFvProjInv,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${VR_VERT}
uniform vec2 uTarget; uniform float uLitMin; uniform vec2 uLitSplit; uniform float uLitPatches;
varying float vDim;
void main() {
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  vec4 clip = projectionMatrix * (mv * vec4(position, 1.0));
  vDim = 1.0;
  if (mc.z < -0.5 && clip.w > 0.05) {
    FvPart p = fv_part(mv, mc, uTarget);
    // where small parts are patches on the picture (uLitPatches), the
    // geometry gives way to them by size
    float lng = fv_long(p, uTarget);
    float take = uLitPatches * (1.0 - smoothstep(uLitSplit.x, uLitSplit.y, p.w2)) * (1.0 - lng);
    if (take >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float g1 = max(1.0, uLitMin / (p.w1 + 1e-4));
    // (a long part that keeps its geometry is a line never under two pixels
    // wide, dimmed by as much: thinner, it would come and go between them)
    float g2 = max(1.0, max(uLitMin, 2.0 * uLitPatches * lng) / (p.w2 + 1e-4));
    vec4 cc = projectionMatrix * mc;
    vec2 o = (clip.xy / clip.w - cc.xy / cc.w) * 0.5 * uTarget;
    o = p.v1 * dot(o, p.v1) * g1 + p.v2 * dot(o, p.v2) * g2;
    // A mirror uses an oblique near plane. Expanding only xy would
    // let the edge of a distant emitter pass through a nearer wall.
    vec2 expanded = (cc.xy / cc.w + o / (0.5 * uTarget)) * clip.w;
    vec2 shift = (expanded-clip.xy) / vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    clip.z += dot(shift,vec2(projectionMatrix[0][2],projectionMatrix[1][2]));
    clip.xy = expanded;
    vDim = (1.0 - take) / (g1 * g2);
  }
  vDim *= fv_faces((modelMatrix * vec4(aC, 1.0)).xyz);
  gl_Position = clip;
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor; uniform float uLitGain;
varying float vDim;
${VR_FRAG}
void main() {
  gl_FragColor = vec4(uColor * (vDim * uLitGain), 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    // (tone mapped only where three.js tone maps at all: in a headset)
    toneMapped: true,
  });
  m.userData.lit = true;
  m.userData.glow = glowMaterial(uniforms, uColor);
  m.userData.core = coreMaterial(uniforms, uColor);
  m.userData.watch = watchMaterial(uniforms);
  return m;
}
// What a scene's own cloud takes from a small lit part's light on its way to
// the lens, beyond the weather's even haze (uGlow.z). A scene that has such a
// cloud calls this before it makes its materials: glsl holds
// float fv_veil(vec3 eye, vec3 at), 1 where the way is clear, and uniforms
// what that reads. (A far lamp or lit window is not in the scene's pixels:
// its spot and its patch are laid on afterwards, and know only the weather.
// Through a wall of dust they would shine as bright as on a clear night.)
let VEIL = { glsl: "float fv_veil(vec3 eye, vec3 at) { return 1.0; }", uniforms: {} };
export function setLitVeil(v) {
  VEIL = v;
}
// The soft spot a lit part adds to the glow: one quad a part, drawn with no
// shake (the glow is worked out from single frames, so it must not depend on
// which way this frame's scene was shifted).
function glowMaterial(uniforms, uColor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uGlowRes: uniforms.uGlowRes,
      uJit: uniforms.uJit,
      uLitSplit: uniforms.uLitSplit,
      uGlow: uniforms.uGlow,
      uCore: uniforms.uCore,
      tLitShows: uniforms.tLitShows,
      uLitShowsRes: uniforms.uLitShowsRes,
      uLitSlot: uniforms.uLitSlot,
      uLitMove: uniforms.uLitMove,
      ...VEIL.uniforms,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${LIT_SHOWS}
${VEIL.glsl}
uniform vec2 uGlowRes; uniform vec2 uJit; uniform vec2 uLitSplit; uniform vec3 uGlow; uniform vec4 uCore; uniform vec3 uColor;
varying vec2 vQ; varying vec3 vE;
void main() {
  vQ = position.xy * 2.0;
  vE = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  if (mc.z > -0.5) return;
  FvPart p = fv_part(mv, mc, uGlowRes);
  // (the glow's pixels are two of the scene's)
  float take = (1.0 - smoothstep(uLitSplit.x, uLitSplit.y, 2.0 * p.w2)) * (1.0 - fv_long(p, uGlowRes));
  float lit = take * fv_faces((modelMatrix * vec4(aC, 1.0)).xyz);
  if (lit <= 0.0) return;
  vec2 seen = fv_litShows();
  lit *= seen.x * (1.0 - seen.y * uCore.w);
  if (lit <= 0.0) return;
  vec4 cc = projectionMatrix * mc;
  // as wide as the part's own spread, and never under uGlow.y pixels: a
  // narrower spot would be brighter or dimmer by where its centre fell
  // between pixels
  float r1 = sqrt(0.665 * p.w1 * p.w1 + uGlow.y * uGlow.y), r2 = sqrt(0.665 * p.w2 * p.w2 + uGlow.y * uGlow.y);
  // The light as an evenly sampled scene would have handed it to the glow:
  // spread over the scene pixels the part touches (one more than its own
  // width each way, half a pixel here), dimmed by the rain between here and
  // there (the fog pass's own figure is taken at whatever stands behind the
  // lens, which for a distant lamp is the sky), then squeezed the way the
  // glow's first level squeezes every bright pixel.
  float a1 = p.w1 + 0.5, a2 = p.w2 + 0.5;
  vec3 c = uColor * (exp(-uGlow.z * min(-mc.z, 160.0)) * fv_veil(cameraPosition, (modelMatrix * vec4(aC, 1.0)).xyz) * p.w1 * p.w2 / (a1 * a2));
  c /= 1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.002;
  vE = c * (uGlow.x * lit * a1 * a2 / (1.0472 * r1 * r2));
  vec2 o = p.v1 * (vQ.x * r1) + p.v2 * (vQ.y * r2);
  gl_Position = vec4((cc.xy / cc.w - 2.0 * uJit + o / (0.5 * uGlowRes)) * cc.w, cc.z, cc.w);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ; varying vec3 vE;
void main() {
  float k = max(1.0 - dot(vQ, vQ), 0.0);
  gl_FragColor = vec4(vE * k * k, 0.0);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}
// A small lit part on the picture: one quad a part, drawn onto the rain's
// layer through the lens (post.js), with the camera as it stands (no shake).
// uCore: how far the lens spreads a point of light (pixels of the picture;
// an edge falls to a third in that distance), a strength, the light too
// faint to be worth a pixel, and whether a part plainly behind something
// large is dropped at once.
function coreMaterial(uniforms, uColor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uOut: uniforms.uOut,
      uTarget: uniforms.uTarget,
      uLitSplit: uniforms.uLitSplit,
      uGlow: uniforms.uGlow,
      uCore: uniforms.uCore,
      uPrevVP: uniforms.uPrevVP,
      tLitShows: uniforms.tLitShows,
      uLitShowsRes: uniforms.uLitShowsRes,
      uLitSlot: uniforms.uLitSlot,
      uLitMove: uniforms.uLitMove,
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
      ...VEIL.uniforms,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${LIT_SHOWS}
${LENS_GLSL}
${VEIL.glsl}
uniform vec3 uColor; uniform vec2 uOut; uniform vec2 uTarget; uniform vec2 uLitSplit; uniform vec3 uGlow; uniform vec4 uCore;
uniform mat4 uPrevVP;
varying vec2 vU; varying vec3 vBox; varying vec3 vE;
void main() {
  vU = vec2(0.0);
  vBox = vec3(1.0);
  vE = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 wc = modelMatrix * vec4(aC, 1.0);
  vec4 mc = viewMatrix * wc;
  if (mc.z > -0.5) return;
  FvPart p = fv_part(mv, mc, uTarget);
  float lit = (1.0 - smoothstep(uLitSplit.x, uLitSplit.y, p.w2)) * (1.0 - fv_long(p, uTarget)) * fv_faces(wc.xyz);
  if (lit <= 0.0) return;
  vec4 cc = projectionMatrix * mc;
  vec2 su = cc.xy / cc.w * 0.5 + 0.5;
  if (su.x < -0.2 || su.x > 1.2 || su.y < -0.2 || su.y > 1.2) return;
  // (x: how much of it shows. y: plainly behind something large, so gone at
  // once; the average takes sixteen draws to say so, and a lamp would hang
  // over the wall it has just gone behind.)
  vec2 seen = fv_litShows();
  if (seen.x <= 0.0 || seen.y * uCore.w > 0.5) return;
  // Through the lens: where it falls on the picture, and how many times
  // larger the picture is there than the scene, across the radius (mt) and
  // along it (mr).
  vec3 t = fv_undistort(su);
  vec2 A = vec2(uLensA, 1.0);
  vec2 cp = (t.xy - 0.5) * A;
  float q = dot(cp, cp);
  vec2 rh = q > 1e-9 ? cp * inversesqrt(q) : vec2(1.0, 0.0);
  float mt = t.z, mr = fv_lensN() / (1.0 + 3.0 * uLensK * q + 1.25 * uLensK * q * q);
  // The part's two half-widths as arrows on the picture, in its pixels. What
  // is hidden of it comes off its size, not its brightness: half a lens
  // behind a bracket is a smaller lamp, as bright as ever.
  float sc = sqrt(seen.x) * uOut.y / uTarget.y;
  vec2 a1 = p.v1 * (0.5 * p.w1 * sc), a2 = p.v2 * (0.5 * p.w2 * sc);
  float d1 = dot(a1, rh), d2 = dot(a2, rh);
  a1 = (a1 - rh * d1) * mt + rh * (d1 * mr);
  a2 = (a2 - rh * d2) * mt + rh * (d2 * mr);
  float area = abs(a1.x * a2.y - a1.y * a2.x);
  // and half of how far the camera's movement carried it during the
  // exposure (limited like the scene's own motion blur)
  vec2 mo = vec2(0.0);
  vec4 was = uPrevVP * wc;
  if (was.w > 0.05) {
    vec2 d = clamp(su - (was.xy / was.w * 0.5 + 0.5), -0.04, 0.04) * A;
    float dr = dot(d, rh);
    mo = ((d - rh * dr) * mt + rh * (dr * mr)) * (0.5 * uOut.y);
  }
  // The box that has the spread of all three: its two directions and its
  // half-sizes. The light stays what it was, over whatever area that is.
  float sxx = a1.x * a1.x + a2.x * a2.x + mo.x * mo.x, sxy = a1.x * a1.y + a2.x * a2.y + mo.x * mo.y, syy = a1.y * a1.y + a2.y * a2.y + mo.y * mo.y;
  float hm = 0.5 * (sxx + syy), qd = sqrt(0.25 * (sxx - syy) * (sxx - syy) + sxy * sxy);
  vec2 e1 = abs(sxy) > 1e-6 * (sxx + syy) ? normalize(vec2(hm + qd - syy, sxy)) : (sxx >= syy ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec2 e2 = vec2(-e1.y, e1.x);
  float h1 = sqrt(max(hm + qd, 0.0)), h2 = sqrt(max(hm - qd, 0.0));
  // (dimmed by the rain between here and there, as its glow is)
  vE = uColor * (uCore.y * lit * exp(-uGlow.z * min(-mc.z, 160.0)) * fv_veil(cameraPosition, wc.xyz) * area / max(h1 * h2, 1e-5));
  // the quad reaches as far as the blur carries anything worth a pixel
  vec2 ext = vec2(h1, h2) + uCore.x * log(max(dot(vE, vec3(0.2126, 0.7152, 0.0722)) / uCore.z, 2.0)) + 1.0;
  vU = position.xy * 2.0 * ext;
  vBox = vec3(h1, h2, 1.0 / uCore.x);
  gl_Position = vec4(t.xy * 2.0 - 1.0 + (e1 * vU.x + e2 * vU.y) * 2.0 / uOut, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vU; varying vec3 vBox; varying vec3 vE;
// a box of half-size h, blurred by the lens: how much of it reaches u
float fv_reach(float u, float h) {
  return 1.0 / (1.0 + exp(clamp((u - h) * vBox.z, -60.0, 60.0))) - 1.0 / (1.0 + exp(min((u + h) * vBox.z, 60.0)));
}
void main() {
  vec2 u = abs(vU);
  gl_FragColor = vec4(vE * (fv_reach(u.x, vBox.x) * fv_reach(u.y, vBox.y)), 0.0);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}
// How much of each lit part shows: one point a part, drawn into one of that
// part's sixteen pixels of a small table (uLitSlot.x says which; post.js
// goes round them). The scene's depth is looked up at the part's centre and
// a little to each side, in the scene as this draw shifted it; anything
// within reach of the part's own housing does not count (a lens a pixel wide
// shares that pixel with its visor). With it goes whether the part is
// plainly behind something large: nine places, out to eight scene pixels
// across or the part's own size and a margin, all with something nearer. (A
// lamp head's own brackets and the next lamp along are never that large,
// and a truss has gaps.)
const watchers = new WeakMap();
function watchMaterial(uniforms) {
  if (!watchers.has(uniforms)) {
    watchers.set(
      uniforms,
      new THREE.ShaderMaterial({
        uniforms: { uGlowRes: uniforms.uGlowRes, uLitShowsRes: uniforms.uLitShowsRes, uLitSlot: uniforms.uLitSlot, tSceneDepth: uniforms.tSceneDepth },
        vertexShader: /* glsl */ `
${LIT_PART}
attribute float aId;
uniform vec2 uGlowRes; uniform vec2 uLitShowsRes; uniform sampler2D tSceneDepth; uniform vec2 uLitSlot;
varying vec2 vShows;
float fv_shows(vec2 uv, float z) {
  float d = texture2D(tSceneDepth, uv).r;
  float n = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0), f = projectionMatrix[3][2] / (projectionMatrix[2][2] + 1.0);
  return step(z, n * f / (f - d * (f - n)));
}
void main() {
  float rows = uLitShowsRes.y / 16.0;
  gl_Position = vec4((vec2(mod(aId, uLitShowsRes.x), floor(aId / uLitShowsRes.x) + uLitSlot.x * rows) + 0.5) / uLitShowsRes * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  vShows = vec2(1.0, 0.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  vec4 cc = projectionMatrix * mc;
  vec2 uv = cc.xy / cc.w * 0.5 + 0.5;
  if (mc.z > -0.5 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    // off the scene there is nothing to look up: the slot keeps what it
    // had, or on a fresh start (uLitSlot.y) says it shows
    if (uLitSlot.y < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  FvPart p = fv_part(mv, mc, uGlowRes);
  float z = -mc.z - (0.6 + 0.004 * -mc.z);
  vec2 s1 = p.v1 * max(0.25 * p.w1, 0.5) / uGlowRes, s2 = p.v2 * max(0.25 * p.w2, 0.5) / uGlowRes;
  float mid = fv_shows(uv, z);
  vShows.x = (mid * 2.0 + fv_shows(uv + s1, z) + fv_shows(uv - s1, z) + fv_shows(uv + s2, z) + fv_shows(uv - s2, z)) / 6.0;
  // (the glow's pixels are two of the scene's)
  vec2 b1 = p.v1 * max(0.5 * p.w1 + 0.75, 2.0) / uGlowRes, b2 = p.v2 * max(0.5 * p.w2 + 0.75, 2.0) / uGlowRes, d1 = 0.7 * (b1 + b2), d2 = 0.7 * (b1 - b2);
  vShows.y = 1.0 - min(1.0, mid + fv_shows(uv + b1, z) + fv_shows(uv - b1, z) + fv_shows(uv + b2, z) + fv_shows(uv - b2, z)
    + fv_shows(uv + d1, z) + fv_shows(uv - d1, z) + fv_shows(uv + d2, z) + fv_shows(uv - d2, z));
}`,
        fragmentShader: /* glsl */ `
varying vec2 vShows;
void main() {
  gl_FragColor = vec4(vShows, 0.0, 1.0);
}`,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
  }
  return watchers.get(uniforms);
}
/** glow: { spots, cores, watch: scenes; parts: how many so far }. Adds a
 *  bucket's parts to all three: a quad each for its soft spot and for its
 *  patch on the picture, a point each for its watch. */
function addGlow(glow, parts, { glow: spotMaterial, core, watch }, mesh = null) {
  const ids = Float32Array.from({ length: parts.count }, (_, i) => glow.parts + i);
  glow.parts += parts.count;
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  for (const k of ["aC", "aM0", "aM1", "aN"]) g.setAttribute(k, new THREE.InstancedBufferAttribute(parts[k], 3));
  g.setAttribute("aId", new THREE.InstancedBufferAttribute(ids, 1));
  g.instanceCount = parts.count;
  for (const [list, material] of [[glow.spots, spotMaterial], [glow.cores, core]]) {
    const quads = new THREE.Mesh(g, material);
    quads.frustumCulled = false;
    quads.userData.of = mesh;
    list.add(quads);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(parts.aC, 3));
  for (const k of ["aC", "aM0", "aM1", "aN"]) pg.setAttribute(k, new THREE.BufferAttribute(parts[k], 3));
  pg.setAttribute("aId", new THREE.BufferAttribute(ids, 1));
  const points = new THREE.Points(pg, watch);
  points.frustumCulled = false;
  points.userData.of = mesh;
  glow.watch.add(points);
}
/** Every frame, before anything is drawn: each lit bucket's spots, patches
 *  and watch stand where its mesh stands now and show only while it does.
 *  They are drawn in scenes of their own, so a lamp on a vehicle, or on
 *  anything a scene moves, turns or hides, would otherwise leave its light
 *  behind where it was built. */
export function placeGlow(glow) {
  for (const list of [glow.spots, glow.cores, glow.watch]) {
    for (const o of list.children) {
      const m = o.userData.of;
      if (!m) continue;
      m.updateWorldMatrix(true, false);
      let shown = true;
      for (let p = m; p && shown; p = p.parent) shown = p.visible;
      o.visible = shown;
      o.matrixAutoUpdate = false;
      o.matrix.copy(m.matrixWorld);
      o.matrixWorldNeedsUpdate = true;
    }
  }
}
/** The direction a flat part lights: its thin way, pointing down. Null for a
 *  part that is not flat, or stands upright (a window is lit from both sides
 *  as far as this goes: its wall hides the back). m: the six numbers of the
 *  matrix of its spread. */
export function litNormal([xx, yy, zz], [xy, xz, yz]) {
  // the eigenvector of the smallest eigenvalue, by Jacobi rotations
  const A = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], Q = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(A[i][j]) < 1e-15) continue;
      const th = 0.5 * Math.atan2(2 * A[i][j], A[j][j] - A[i][i]), c = Math.cos(th), s = Math.sin(th);
      for (let k = 0; k < 3; k++) {
        const aki = A[k][i], akj = A[k][j];
        A[k][i] = c * aki - s * akj;
        A[k][j] = s * aki + c * akj;
      }
      for (let k = 0; k < 3; k++) {
        const aik = A[i][k], ajk = A[j][k];
        A[i][k] = c * aik - s * ajk;
        A[j][k] = s * aik + c * ajk;
        const qki = Q[k][i], qkj = Q[k][j];
        Q[k][i] = c * qki - s * qkj;
        Q[k][j] = s * qki + c * qkj;
      }
    }
  }
  const order = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]), lo = order[0];
  if (!(A[lo][lo] < 0.04 * A[order[1]][order[1]])) return null;
  const n = [Q[0][lo], Q[1][lo], Q[2][lo]];
  if (Math.abs(n[1]) < 0.2) return null;
  return n[1] > 0 ? n.map((v) => -v) : n;
}
/** Give each separate part of a lit bucket its centre (aC), its spread (aM0,
 *  aM1: the six numbers of the matrix of how its corners lie around the
 *  centre; for a box that is its half-sizes squared, along its own axes) and
 *  the way it lights (aN). Returns the same per part, for the glow. */
export function litParts(g) {
  const pos = g.attributes.position, n = pos.count;
  // corners that share a place are one corner; faces that share a corner are one part
  const ids = new Map(), corner = new Int32Array(n), pts = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = pts.length;
      ids.set(k, id);
      pts.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
    }
    corner[i] = id;
  }
  const up = Int32Array.from(pts, (_, i) => i);
  const root = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) {
    const a = root(corner[ix[t]]);
    up[root(corner[ix[t + 1]])] = a;
    up[root(corner[ix[t + 2]])] = a;
  }
  const parts = new Map();
  pts.forEach((p, i) => {
    const r = root(i);
    if (!parts.has(r)) parts.set(r, []);
    parts.get(r).push(p);
  });
  const facts = new Map();
  for (const [r, list] of parts) {
    const c = [0, 1, 2].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
    const m = (i, j) => list.reduce((s, p) => s + (p[i] - c[i]) * (p[j] - c[j]), 0) / list.length;
    const m0 = [m(0, 0), m(1, 1), m(2, 2)], m1 = [m(0, 1), m(0, 2), m(1, 2)];
    facts.set(r, [c, m0, m1, litNormal(m0, m1) ?? [0, 0, 0]]);
  }
  const names = ["aC", "aM0", "aM1", "aN"];
  const perVertex = names.map(() => new Float32Array(n * 3)), perPart = names.map(() => new Float32Array(parts.size * 3));
  for (let i = 0; i < n; i++) facts.get(root(corner[i])).forEach((v, k) => perVertex[k].set(v, i * 3));
  [...facts.values()].forEach((f, i) => f.forEach((v, k) => perPart[k].set(v, i * 3)));
  const out = { count: parts.size };
  names.forEach((name, k) => {
    g.setAttribute(name, new THREE.BufferAttribute(perVertex[k], 3));
    out[name] = perPart[k];
  });
  return out;
}
