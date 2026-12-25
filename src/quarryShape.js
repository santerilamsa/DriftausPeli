import { mix, noise, smooth } from './coastShape.js';
import { createFinder } from './proximity.js';
import { roundCorners } from './corners.js';

/**
 * Soramontun keskilinja. Monttu on louhittu rinteeseen: pohjoisessa (-z) ja lännessä on korkeat seinämät, etelä on auki.
 * Tie kiertää sorakasoja montun pohjalla kolmessa kaistassa, nousee itäreunan ramppia pohjoisseinämän penkereelle,
 * kulkee sitä länteen metsän ja lohkareiden reunassa ja laskee länsireunaa takaisin pohjalle.
 */
export const QUARRY_POINTS = roundCorners([
  [-296, 141], [-234, 150, 70], [-184, 116, 50], [-122, 146, 56], [-56, 130, 60], [2, 150, 48], [52, 104, 36], // etelän kaista
  [18, 60, 31], [-59, 76, 52], [-117, 47, 48], [-184, 68, 52], [-246, 40, 42], // keskimmäinen kaista takaisin länteen
  [-284, -16, 33], [-236, -54, 32], [-171, -28, 52], [-101, -50, 56], [-31, -16, 52], [44, -25, 44], // seinämän juuri
  [92, -80, 46], [74, -148, 42], [13, -168, 48], // ramppi ylös
  [-52, -139, 52], [-122, -162, 54], [-193, -134, 52], [-263, -166, 54], [-329, -144, 50], // penger
  [-388, -116, 46], [-394, -40, 70], [-376, 31, 70], [-394, 97, 46], [-354, 147, 40], // ramppi alas
]);
/** Taitekohdat [osuus kierroksesta, korkeus montun pohjasta (m)]. */
export const QUARRY_PROFILE = [
  [0, 0.6], [0.1, 0.4], [0.2, 1.2], [0.3, 0.3], [0.42, 1.1], [0.52, 0.5], [0.635, 13.6], [0.7, 15], [0.76, 14], [0.83, 14.6], [0.86, 13.6], [0.958, 0.9], [0.98, 0.6],
];

/** Maavallin korkeus (m) matkalla beyond vallin juuresta poispäin. */
export const BERM = [[-0.3, 0], [0, 0.04], [0.45, 0.3], [0.95, 0.62], [1.5, 0.84], [2.2, 0.86], [3, 0.6], [4, 0.24], [5, 0.05], [5.6, 0]];
export const REACH = 33; // tien vierus lasketaan näin kauas keskilinjasta
export const GRID_CLEARANCE = 25; // tätä lähempänä tietä maaston tekee tien vierus, ei ruudukko
/** Tarkka maasto montun kohdalla ja harva sen ympärillä (m). */
export const INNER = { left: -480, right: 180, top: -270, bottom: 246, cell: 3 };
export const FAR = { left: -1080, right: 960, top: -630, bottom: 1410, cell: 30 };
/** Montun pohjan reunat: seinämien juuret pohjoisessa, lännessä ja idässä sekä matala penger etelässä. */
export const FOOT = { north: -88, west: -345, east: 112, south: 187 };
const INFLUENCE = 80;
const STRIDE = 5;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Louhitun seinämän porras 0…1 matkalla t (m): juurella on valunutta soraa, sitten jyrkkä leikkaus. */
const cut = (t, deep) => 0.16 * smooth(t, -5, 0.5) + 0.84 * smooth(t, 0, deep);

/** Vallin korkeus ilman epätasaisuutta. */
export function bermHeight(beyond) {
  const next = BERM.findIndex(([at]) => at > beyond);
  if (next <= 0) return 0;
  const [[from, a], [to, b]] = [BERM[next - 1], BERM[next]];
  return a + ((b - a) * (beyond - from)) / (to - from);
}

/** Louhos ilman tietä: { height, turf }. turf 0…1 kertoo, kuinka koskematonta ruohoista maata kohta on. */
export function quarryAt(x, z) {
  // Seinämä polveilee: isoja lahdekkeita, sateen uurteita ja pieniä vyörymiä.
  const bay = 15 * (noise(x * 0.021, z * 0.021, 70) - 0.5) + 6 * (noise(x * 0.07, z * 0.07, 71) - 0.5);
  const rill = 3.4 * (noise(x * 0.21, z * 0.21, 72) - 0.5);
  const north = FOOT.north - z + bay + rill;
  const west = FOOT.west - x + bay + rill;
  const east = x - FOOT.east + bay + rill;
  const south = z - FOOT.south + 0.6 * bay;
  // Pohjoisessa on kaksi porrasta penkereelle, ja sen takana metsäinen rinne. Lännessä ja idässä seinämä jatkuu ylemmäs.
  const slope = 25 * smooth(north, 78, 260) + 3 * (noise(x * 0.03, z * 0.03, 73) - 0.5) * smooth(north, 66, 90);
  const wallNorth = 7.4 * cut(north, 3.6) + 7.2 * cut(north - 13, 3.6) + slope;
  const wallWest = 13.5 * cut(west - 70, 5) + 10.5 * cut(west - 87, 4.6) + 9 * cut(west - 101, 4.2) + 8 * smooth(west, 112, 260);
  const wallEast = 10.5 * cut(east, 4.4) + 10 * cut(east - 14, 4.4) + 9 * cut(east - 27, 4.2) + 7 * smooth(east, 40, 200);
  const rolling = 0.5 * (noise(x * 0.05, z * 0.05, 74) - 0.5) + 0.25 * (noise(x * 0.19, z * 0.19, 75) - 0.5);
  let height = Math.max(wallNorth, wallWest, wallEast) + rolling;
  // Etelässä maa laskee loivasti alavalle metsämaalle, ja kaukana on kylä matalan harjun rinteessä.
  const open = smooth(south, 26, 130);
  height *= 1 - 0.75 * smooth(south, 0, 90);
  height += 3.4 * smooth(south, 0, 9) * smooth(south, 26, 14) - 7 * open;
  height += 46 * smooth(z, 560, 1250) * (0.6 + 0.8 * noise(x * 0.0032, z * 0.0032, 76)) + 9 * (noise(x * 0.009, z * 0.009, 77) - 0.4) * open;
  const turf = Math.max(smooth(north, 24, 40) * smooth(x, -345, -315) * smooth(x, 60, 25), smooth(west, 107, 113), smooth(east, 33, 39), smooth(south, 7, 20), smooth(north, 74, 92));
  return { height, turf };
}

/** Soramontun maasto. track on korkeuksineen ja ajettavine tiloineen valmis rata. */
export function shapeQuarry({ samples, room }) {
  const count = samples.length;
  const locate = createFinder(samples);
  const key = (column, row) => column * 65536 + row;
  const roadsNear = new Map();
  const road = Float64Array.from(samples.flatMap(({ position: { x, y, z } }) => [x, y, z]));
  for (let i = 0; i < count; i += STRIDE) {
    const { position: { x, z } } = samples[i];
    const [column, row] = [Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE)];
    for (const dx of [-1, 0, 1]) {
      for (const dz of [-1, 0, 1]) {
        const area = key(column + dx, row + dz);
        if (!roadsNear.has(area)) roadsNear.set(area, []);
        roadsNear.get(area).push(i);
      }
    }
  }
  /** Tien korkeus pisteen ympärillä: teiden välissä se liukuu tieltä toiselle. */
  function levelNear(x, z, fallback) {
    let sum = 0;
    let weights = 0;
    for (const i of roadsNear.get(key(Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE))) ?? []) {
      const d2 = (x - road[i * 3]) ** 2 + (z - road[i * 3 + 2]) ** 2;
      if (d2 >= INFLUENCE ** 2) continue;
      const weight = (1 / (d2 + 1) - 1 / (INFLUENCE ** 2 + 1)) ** 2;
      sum += road[i * 3 + 1] * weight;
      weights += weight;
    }
    return weights > 0 ? sum / weights : fallback;
  }

  const point = (i, side, offset) => {
    const { position, right } = samples[((Math.floor(i) % count) + count) % count];
    return [position.x + right.x * side * offset, position.z + right.z * side * offset];
  };

  /** Maanpinta missä tahansa: { height, turf }. near on lähin tien kohta, jos se jo tiedetään. */
  function surfaceOf(x, z, near = locate(x, z, REACH + 24)) {
    const wild = quarryAt(x, z);
    if (!near) return wild;
    const { index, distance } = near;
    const { position: { x: px, y, z: pz }, right } = samples[index];
    const side = (x - px) * right.x + (z - pz) * right.z < 0 ? -1 : 1;
    const beyond = distance - room.edgeAt(side, index);
    if (beyond <= BERM[0][0]) return { height: y, turf: 0 };
    const level = mix(y, levelNear(x, z, y), smooth(beyond, 4, 10));
    const drop = wild.height - level;
    // Leikkaus on jyrkkä ja pengerrys valunut loivaksi.
    const ragged = 3.2 * noise(x * 0.09, z * 0.09, 78) + 1.6 * noise(x * 0.33, z * 0.33, 79);
    const start = 4.4 + ragged;
    const t = smooth(beyond, start, start + (drop > 0 ? 1.6 + 0.42 * drop : 2.5 - 1.15 * drop));
    const share = room.bankAt(side, index).depth / 2.2; // kovan esteen kohdalla vallia ei ole
    const lumps = 0.72 + 0.5 * noise(x * 0.28, z * 0.28, 80) + 0.34 * (noise(x * 1.1, z * 1.1, 81) - 0.5);
    const loose = 0.18 * (noise(x * 0.5, z * 0.5, 82) - 0.35) * smooth(beyond, 3, 6);
    return { height: mix(level, wild.height, t) + bermHeight(beyond) * lumps * (0.25 + 0.75 * share) + loose, turf: Math.max(wild.turf * smooth(beyond, 1.2, 3.4), 0) };
  }
  const surfaceAt = (x, z) => surfaceOf(x, z).height;

  function createGrid({ left, right, top, bottom, cell }, surface) {
    const [columns, rows] = [Math.round((right - left) / cell) + 1, Math.round((bottom - top) / cell) + 1];
    const [heights, turf] = [new Float32Array(columns * rows), new Float32Array(columns * rows)];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const spot = surface(left + i * cell, top + j * cell);
        heights[j * columns + i] = spot.height;
        turf[j * columns + i] = spot.turf;
      }
    }
    const at = (x, z) => {
      const [u, v] = [clamp((x - left) / cell, 0, columns - 1.001), clamp((z - top) / cell, 0, rows - 1.001)];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [k, fx, fz] = [j * columns + i, u - i, v - j];
      return mix(mix(heights[k], heights[k + 1], fx), mix(heights[k + columns], heights[k + columns + 1], fx), fz);
    };
    return { left, top, cell, columns, rows, heights, turf, at };
  }
  const ground = createGrid(INNER, surfaceOf);
  const farGround = createGrid(FAR, quarryAt);

  /** Kuinka kauas tien vierus ulottuu: mutkan sisäpuolella ja vierekkäisten teiden välissä se loppuu puoliväliin. */
  const reach = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => {
    let offset = REACH;
    for (; offset > room.edgeAt(side, i) + 6; offset -= 0.5) {
      const near = locate(...point(i, side, offset), offset + 1);
      if (near && near.distance > offset - 0.35) break;
    }
    return offset;
  })]));
  return { samples, room, reach, locate, surfaceOf, surfaceAt, ground, farGround, point };
}
