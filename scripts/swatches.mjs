// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// Measure the displayed frame after exposure and tone mapping. Keep these
// numbers separate from the linear colours the lighting equations use.

export function swatchPlan(plan, width, height) {
  const { size, shots } = plan ?? {};
  if (!Array.isArray(size) || size.length !== 2 || ![...size].every(n => Number.isSafeInteger(n) && n > 0) ||
      size[0] !== width || size[1] !== height)
    throw new Error(`swatches need size [${width}, ${height}] matching --size`);
  const entries = value => value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value) : [];
  if (!entries(shots).length) throw new Error("swatches need a shots object");
  for (const [shot, areas] of entries(shots)) {
    if (!/^[1-9]\d*$/.test(shot) || !entries(areas).length) throw new Error(`invalid swatch shot ${shot}`);
    for (const [name, box] of entries(areas)) {
      const [x, y, w, h] = Array.isArray(box) ? box : [];
      if (!name.trim() || !Array.isArray(box) || box.length !== 4 || ![x, y, w, h].every(Number.isSafeInteger) ||
          x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height)
        throw new Error(`shot ${shot}, ${name} needs [left, top, width, height] inside the frame`);
    }
  }
  return shots;
}

// CIELAB, standard D65 white. Delta E 76 measures separation of the
// representative colours, including pairs with nearly identical luma.
function lab(rgb) {
  const [r, g, b] = rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const f = v => v > 216 / 24389 ? Math.cbrt(v) : (24389 / 27 * v + 16) / 116;
  const x = f((.4124564*r + .3575761*g + .1804375*b) / .95047);
  const y = f(.2126729*r + .7151522*g + .0721750*b);
  const z = f((.0193339*r + .1191920*g + .9503041*b) / 1.08883);
  return [116*y - 16, 500*(x-y), 200*(y-z)];
}

// One byte per channel, three channels. Histograms keep the working
// set independent of the size of a patch. Round luma before binning.
function median(hist, count) {
  let sum = 0, lower;
  for (let i = 0; i < hist.length; i++) {
    sum += hist[i];
    if (2*sum >= count && lower === undefined) lower = i;
    if (2*sum > count) return Math.round((lower + i) / 2);
  }
}

export function readSwatches(pixels, width, height, areas) {
  swatchPlan({ size: [width, height], shots: { 1: areas } }, width, height);
  if (!(pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray) || pixels.length !== width * height * 3)
    throw new Error("swatches need 8-bit RGB");
  const samples = Object.entries(areas).map(([name, box]) => {
    const [x, y, w, h] = box;
    const channels = Array.from({ length: 3 }, () => new Uint32Array(256));
    const luma = new Uint32Array(256);
    let clipped = 0;
    for (let j = y; j < y + h; j++) {
      for (let i = (j*width+x)*3, end = i+w*3; i < end; i += 3) {
        const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        channels[0][r]++;
        channels[1][g]++;
        channels[2][b]++;
        luma[Math.round(.2126*r + .7152*g + .0722*b)]++;
        if (Math.max(r,g,b) === 255) clipped++;
      }
    }
    const rgb = channels.map(hist => median(hist, w*h));
    return { name, box, rgb, luma: median(luma, w*h), clipped: clipped/(w*h) };
  });
  const labs = samples.map(sample => lab(sample.rgb));
  const pairs = [];
  for (const [i, a] of samples.entries()) {
    for (let j = i+1; j < samples.length; j++) {
      const b = samples[j];
      const distance = Math.hypot(...labs[i].map((v,k) => v - labs[j][k]));
      pairs.push({ names: [a.name, b.name], lumaGap: Math.abs(a.luma - b.luma), deltaE76: +distance.toFixed(2) });
    }
  }
  return { samples, pairs };
}
