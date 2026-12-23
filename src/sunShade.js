import * as THREE from 'three';
import { EDGE_OFFSET } from './road.js';

const TEXEL = 0.5; // kartan ruudun leveys (m)
const CELL = 2; // maaston korkeus luetaan näin harvassa ruudukossa (m)
const MARGIN = 60; // kartan reuna radan ulkopuolella (m)
const LONGEST = 62; // pidempi varjo olisi jo hajonnut taivaan valoon (m)
const STEP = 0.4; // varjo piirretään näin tiheinä pisteinä (m)
const EDGE = 16; // varjot häivytetään näin leveältä kartan reunassa (m), sillä kartan ulkopuoli toistaa reunaa
const INDOORS = 24; // näin syvällä tunnelissa päivänvalo on hiipunut (m)

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Varjon puolikas leveys (m) korkeudella t (0…1) ja kuinka tiheä varjo siinä on. Oksien välistä pääsee valoa. */
const SHAPES = {
  spruce: (t, along) => [t < 0.09 ? 0.16 : (1.75 * (1 - t) ** 0.85 + 0.12) * (0.72 + 0.28 * Math.abs(Math.sin(along * 1.9))), t < 0.09 ? 0.6 : 0.9],
  pine: (t, along) => (t < 0.55 ? [0.14, 0.55] : [1.45 * Math.sin(Math.PI * (0.16 + 0.8 * ((t - 0.55) / 0.45))) * (0.75 + 0.25 * Math.sin(along * 2.3)), 0.85]),
  birch: (t, along) => (t < 0.3 ? [0.13, 0.5] : [1.5 * Math.sin(Math.PI * (0.15 + 0.8 * ((t - 0.3) / 0.7))) * (0.7 + 0.3 * Math.sin(along * 1.7)), 0.42]),
  house: (t) => [t < 0.72 ? 4.4 : 4.4 * (1 - (t - 0.72) / 0.34), 1],
};

/**
 * Suoran auringon varjot ylhäältä katsottuna: R = varjo, G = katon alla. Puun varjo venyy auringosta poispäin ja
 * seuraa maaston muotoa, ja rinteet, seinämät ja talot varjostavat takanaan olevaa maata.
 * casters: [{ x, z, height, width, kind }] (SHAPES). roofed on tunnelin väli näytepisteinä.
 */
export function paintSunShade(samples, casters, sun, heightAt, roofed = null) {
  const xs = samples.map(({ position }) => position.x);
  const zs = samples.map(({ position }) => position.z);
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN];
  const [wide, tall] = [Math.max(...xs) + MARGIN - left, Math.max(...zs) + MARGIN - top];
  const cells = Math.ceil(Math.max(wide, tall) / CELL) + 1;
  const width = (cells - 1) * CELL;
  const rows = Math.min(Math.ceil(tall / CELL) + 1, cells); // rata on leveämpi kuin syvä: tyhjää osaa ei lasketa
  const flat = Math.hypot(sun[0], sun[2]);
  const [ux, uz] = [sun[0] / flat, sun[2] / flat]; // suunta aurinkoon
  const fall = sun[1] / flat; // valonsäde laskee näin paljon metriä kohti

  const ground = new Float32Array(cells * cells);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < cells; column++) ground[row * cells + column] = heightAt(left + column * CELL, top + row * CELL);
  }
  const read = (field, x, z) => {
    const u = Math.min(Math.max((x - left) / CELL, 0), cells - 1.001);
    const v = Math.min(Math.max((z - top) / CELL, 0), rows - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fx, fz, at] = [u - i, v - j, j * cells + i];
    return (field[at] * (1 - fx) + field[at + 1] * fx) * (1 - fz) + (field[at + cells] * (1 - fx) + field[at + cells + 1] * fx) * fz;
  };

  // Maaston oma varjo: ruudut käydään läpi auringon puolelta, ja varjon yläraja laskee ruutu kerrallaan.
  const ceiling = Float32Array.from(ground);
  const across = Math.abs(ux) >= Math.abs(uz);
  const [major, minor, count, lines] = across ? [ux, uz, cells, rows] : [uz, ux, rows, cells];
  const drift = minor / Math.abs(major);
  const drop = CELL * Math.hypot(1, drift) * fall;
  const index = (n, m) => (across ? m * cells + n : n * cells + m);
  for (let k = 1; k < count; k++) {
    const n = major > 0 ? count - 1 - k : k;
    const before = n + Math.sign(major);
    for (let m = 0; m < lines; m++) {
      const from = Math.min(Math.max(m + drift, 0), lines - 1);
      const low = Math.min(Math.floor(from), lines - 2);
      const above = ceiling[index(before, low)] * (1 - from + low) + ceiling[index(before, low + 1)] * (from - low) - drop;
      if (above > ceiling[index(n, m)]) ceiling[index(n, m)] = above;
    }
  }
  const depth = ceiling.map((height, i) => smooth(height - ground[i], 0.25, 1.6));

  const size = Math.round(width / TEXEL);
  const data = new Uint8Array(size * size * 2);
  const filled = Math.min(Math.floor(((rows - 1) * CELL) / TEXEL), size);
  for (let j = 0; j < filled; j++) {
    for (let i = 0; i < size; i++) data[(j * size + i) * 2] = 255 * read(depth, left + (i + 0.5) * TEXEL, top + (j + 0.5) * TEXEL);
  }
  const mark = (x, z, amount, channel) => {
    const [i, j] = [Math.floor((x - left) / TEXEL), Math.floor((z - top) / TEXEL)];
    if (i < 0 || j < 0 || i >= size || j >= filled) return;
    const at = (j * size + i) * 2 + channel;
    if (amount * 255 > data[at]) data[at] = amount * 255;
  };

  for (const { x, z, height, width: spread = 1, kind } of casters) {
    const foot = read(ground, x, z);
    const shape = SHAPES[kind];
    for (let along = 0; along < LONGEST; along += STEP) {
      const [px, pz] = [x - ux * along, z - uz * along];
      const t = (read(ground, px, pz) - foot + along * fall) / height;
      if (t >= 1) break;
      if (t < 0) continue;
      const [half, solid] = shape(t, along);
      const blur = 0.3 + along * 0.022; // kauempana varjon reuna pehmenee
      const reach = half * spread + blur;
      const strength = Math.min(solid, (half * spread) / 0.3) * (1 - 0.35 * (along / LONGEST));
      for (let side = -reach; side <= reach; side += STEP) mark(px - uz * side, pz + ux * side, strength * smooth(reach - Math.abs(side), 0, 2 * blur), 0);
    }
  }

  const border = EDGE / TEXEL;
  for (let j = 0; j < filled; j++) {
    for (let i = 0; i < size; i++) {
      const rim = Math.min(i, size - 1 - i, j, filled - 1 - j);
      if (rim < border) data[(j * size + i) * 2] *= smooth(rim, 2, border);
      else if (j >= border && j < filled - border) i = size - 1 - border; // kartan keskiosa jää ennalleen
    }
  }

  if (roofed) {
    const [first, last] = roofed;
    const spacing = samples[0].position.distanceTo(samples[1].position);
    for (let i = first; i <= last; i++) {
      const { position, right, tangent } = samples[i];
      const inside = smooth(Math.min(i - first, last - i) * spacing, -2, INDOORS);
      for (let step = 0; step < spacing; step += STEP) {
        for (let side = -EDGE_OFFSET - 1; side <= EDGE_OFFSET + 1; side += STEP) {
          mark(position.x + right.x * side + tangent.x * step, position.z + right.z * side + tangent.z * step, inside, 1);
        }
      }
    }
  }
  return { data, size, area: new THREE.Vector3(left, top, 1 / width) };
}

/** Varjokartta näytönohjaimelle. at kertoo varjon (0…1) ja katon (0…1) auton kohdalla. */
export function createSunShade(...plan) {
  const { data, size, area } = paintSunShade(...plan);
  const map = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter; // loivassa kulmassa varjot eivät saa väristä
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return {
    map,
    area,
    at({ x, z }) {
      const [i, j] = [x - area.x, z - area.y].map((value) => Math.floor(value * area.z * size));
      if (i < 0 || j < 0 || i >= size || j >= size) return { shade: 0, roof: 0 };
      const at = (j * size + i) * 2;
      return { shade: data[at] / 255, roof: data[at + 1] / 255 };
    },
    dispose: () => map.dispose(),
  };
}
