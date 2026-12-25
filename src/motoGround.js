import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { PRINT_TILE } from './dirtTextures.js';
import { LANE, YARD, clodHeight, earthHeight, motoHeight, rutAt } from './motoShape.js';
import { distanceToRoad, finderOf } from './proximity.js';
import { stationAt } from './elevation.js';
import { createTerrainGrid, piece } from './rideTerrain.js';

/** Radan poikkileikkaus (m). Lähellä urat ovat oikeaa geometriaa, joten pisteitä on tiheässä. */
const OUTER = [6.6, 7.1, 7.7, 8.4, 9.2, 10.1, 11, 11.9, 12.9, 13.8, 15.4, 17.2, 19.4, 21.6];
const INNER = 6.24;
const DENSE = 0.26; // m
const mirror = (columns) => [...columns.slice(1).reverse().map((u) => -u), ...columns];
const NEAR_PROFILE = mirror([...Array.from({ length: Math.round(INNER / DENSE) + 1 }, (_, i) => i * DENSE), ...OUTER]);
const FAR_PROFILE = mirror([0, 0.9, 1.8, 2.7, 3.6, 4.5, 5.4, ...OUTER]);
const ROWS = 2; // tarkan pinnan riviä näytepistettä kohti
const PIECE = 24; // näytepistettä yhdessä piirtokutsussa
const NEAR = 32; // m; kauempana urat näkyvät vain sävyinä
const HIDDEN = 15; // näin lähellä rataa karkea maasto painetaan pinnan alle (m)
const RUT = 0.085; // uran syvyys, jossa sen pohja on täysin tumma (m)

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};
/** Nurmen määrä radan ulkopuolella (0…1). Radan vieressä maa on myllätty paljaaksi. */
const turfAt = (x, z, away) => smooth(away, LANE.half + 1.6, LANE.half + 5.4) * (0.82 + 0.18 * Math.sin(x * 0.045 + 1.3 * Math.sin(z * 0.031)))
  * (0.36 + 0.64 * smooth(Math.hypot((x - YARD.x) / YARD.wide[0], (z - YARD.z) / YARD.wide[1]), 0.8, 1.15));

/**
 * Radan pinta: profile on poikkileikkaus ja rows rivejä näytepistettä kohti. coarse on valmis harva pinta, jonka
 * ulkoreunat kelpaavat sellaisinaan tarkkaankin.
 */
function createStrip({ samples, length }, profile, rows, coarse = null) {
  const [count, wide] = [samples.length, profile.length];
  const lines = count * rows;
  const stretch = (Math.round(length / PRINT_TILE.length) * PRINT_TILE.length) / lines;
  const size = (lines + 1) * wide;
  const [position, trail, way, soil] = [3, 2, 2, 4].map((n) => new Float32Array(size * n));
  for (let line = 0; line <= lines; line++) {
    const i = Math.floor(line / rows) % count;
    const part = (line % rows) / rows;
    const [a, b] = [samples[i], samples[(i + 1) % count]];
    const mix = (from, to) => from + (to - from) * part;
    const [cx, cz, rx, rz] = [mix(a.position.x, b.position.x), mix(a.position.z, b.position.z), mix(a.right.x, b.right.x), mix(a.right.z, b.right.z)];
    const spot = { along: (i + part) * (length / count), berm: mix(a.berm, b.berm) };
    const base = mix(a.base ?? a.position.y, b.base ?? b.position.y);
    const [sand, wet, worn] = ['sand', 'wet', 'worn'].map((name) => mix(a[name], b[name]));
    for (let j = 0; j < wide; j++) {
      const u = profile[j];
      const v = line * wide + j;
      const [x, z, away] = [cx + rx * u, cz + rz * u, Math.abs(u)];
      if (coarse && away > INNER + 0.01) {
        // Sama sarake harvassa pinnassa, reunasta laskettuna
        const from = (i * coarse.wide + (u < 0 ? j : coarse.wide - (wide - j)));
        const y = mix(coarse.position[from * 3 + 1], coarse.position[(from + coarse.wide) * 3 + 1]);
        position.set([x, y, z], v * 3);
        trail.set([u, line * stretch], v * 2);
        way.set([rx, rz], v * 2);
        for (let n = 0; n < 4; n++) soil[v * 4 + n] = mix(coarse.soil[from * 4 + n], coarse.soil[(from + coarse.wide) * 4 + n]);
        continue;
      }
      let y = earthHeight(x, z, 0, base, u, spot);
      const dig = rutAt(u, spot, { worn, sand });
      if (coarse) y += dig;
      // Reuna laskeutuu maaston alle, ja toisen radan osan kohdalla väistetään kokonaan.
      if (away > 20) y -= 0.9;
      if (away > LANE.hard && distanceToRoad(samples, x, z, away + 1) < away - 1.2) y -= 4;
      position.set([x, y, z], v * 3);
      trail.set([u, line * stretch], v * 2);
      way.set([rx, rz], v * 2);
      soil.set([sand * (1 - smooth(away, 8, 12)), wet * (1 - smooth(away, 6, 9)), Math.max(Math.min(-dig / RUT, 1), -1), turfAt(x, z, away)], v * 4);
    }
  }
  const quads = (from, to) => {
    const corners = new Uint32Array((to - from) * (wide - 1) * 6);
    let n = 0;
    for (let line = from; line < to; line++) {
      for (let j = 0; j < wide - 1; j++) {
        const a = line * wide + j;
        const b = a + wide;
        corners[n++] = a;
        corners[n++] = a + 1;
        corners[n++] = b;
        corners[n++] = a + 1;
        corners[n++] = b + 1;
        corners[n++] = b;
      }
    }
    return new THREE.BufferAttribute(corners, 1);
  };
  const whole = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', position, 3], ['trail', trail, 2], ['way', way, 2], ['soil', soil, 4]]) whole.setAttribute(name, new THREE.BufferAttribute(data, n));
  whole.setIndex(quads(0, lines));
  whole.computeVertexNormals();
  // Ensimmäisellä ja viimeisellä rivillä on sama normaali.
  const normal = whole.getAttribute('normal');
  for (let j = 0; j < wide; j++) {
    const last = lines * wide + j;
    const [x, y, z] = [0, 1, 2].map((axis) => normal.getComponent(j, axis) + normal.getComponent(last, axis));
    const long = Math.hypot(x, y, z);
    for (const v of [j, last]) normal.setXYZ(v, x / long, y / long, z / long);
  }
  const pieces = [];
  for (let from = 0; from < count; from += PIECE) {
    const [first, last] = [from * rows, Math.min(from + PIECE, count) * rows];
    const corners = [];
    for (let line = first; line <= last; line++) for (let j = 0; j < wide; j += 2) corners.push(line * wide + j);
    pieces.push(piece(whole, quads(first, last), corners));
  }
  return { pieces, position, soil, wide };
}

/** Pinnan korkeus missä tahansa: radalla hyppyreineen ja vallineen, muualla rinne. */
export function motoSurfaceHeight({ samples, length }) {
  const [find, count] = [finderOf(samples), samples.length];
  return (x, z) => {
    const found = find(x, z, 30);
    if (!found) return motoHeight(x, z) + 0.06 + clodHeight(x, z);
    const { index, part } = stationAt(samples, x, z, found.index);
    const [a, b] = [samples[index], samples[(index + 1) % count]];
    const mix = (from, to) => from + (to - from) * part;
    const u = (x - mix(a.position.x, b.position.x)) * mix(a.right.x, b.right.x) + (z - mix(a.position.z, b.position.z)) * mix(a.right.z, b.right.z);
    return earthHeight(x, z, 0, mix(a.base, b.base), u, { along: (index + part) * (length / count), berm: mix(a.berm, b.berm) });
  };
}

/** Motocrossradan maa: uurteinen pinta lähellä, kevyempi kaukana ja harva maasto ympärillä. */
export function createMotoGround(track, material) {
  const group = new THREE.Group();
  const far = createStrip(track, FAR_PROFILE, 1);
  const near = createStrip(track, NEAR_PROFILE, ROWS, far);
  const mesh = (geometry, order) => {
    const made = new THREE.Mesh(geometry, material);
    made.receiveShadow = true;
    made.renderOrder = order;
    return made;
  };
  near.pieces.forEach((geometry, i) => group.add(onlyNear([mesh(geometry, 0.3)], NEAR, mesh(far.pieces[i], 0.4))));
  const terrain = createTerrainGrid(track.samples, HIDDEN, {
    trail: [2, () => [60, 0]], way: [2, () => [1, 0]], soil: [4, (x, z) => [0, 0, 0, turfAt(x, z, 60)]],
  }, (x, z, away) => motoHeight(x, z) + 0.05 + clodHeight(x, z) - (away < HIDDEN ? 3.2 : 0));
  for (const geometry of terrain) group.add(mesh(geometry, 0.6));
  return group;
}
