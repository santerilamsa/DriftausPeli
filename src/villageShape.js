import { mix, noise, smooth } from './coastShape.js';
import { createFinder } from './proximity.js';
import { roundCorners } from './corners.js';
import { VILLAGE_EDGE, streetShare } from './villageRoom.js';

export { noise };

/**
 * Japanilaisen kylän keskilinja. Laakso on pohjoisessa (-z) ja vuori etelässä (+z). Lähtö on kylän kadulla, joka kulkee
 * länteen. Tie nousee metsään, kääntyy kahdesti hiusneulassa ja saavuttaa ylätien. Siitä neljä hiusneulaa laskee
 * päällekkäin rinnettä alas, ja S-mutkat vievät peltojen ohi takaisin kylään.
 */
export const VILLAGE_POINTS = roundCorners([
  [40, 0], [-46, 0, 30], [-88, -46, 28], [-156, -50, 32], [-200, 4, 32], // kylän katu
  [-204, 62, 40], [-250, 104, 30], [-236, 162, 30], [-176, 160, 30], [-128, 102, 34], [-30, 110, 20], [-22, 154, 20], [-116, 150, 20], [-128, 196, 21], [-52, 204, 36], [-6, 246, 40], [70, 226, 50], // nousu
  [186, 244, 20], [194, 199, 20], [98, 190, 20], [91, 146, 20], [182, 150, 20], [192, 106, 20], [98, 98, 20], [90, 54, 20], // hiusneulat
  [158, 62, 34], [212, 22, 34], [230, -40, 34], [168, -54, 34], [112, 0, 36], // pellot
]);
/** Taitekohdat [osuus kierroksesta, korkeus (m)]. */
export const VILLAGE_PROFILE = [
  [0, 4], [0.135, 4], [0.19, 7], [0.5, 59.5], [0.545, 62], [0.585, 62], [0.635, 58], [0.89, 10.5], [0.935, 5], [0.955, 4],
];

export const REACH = 34; // tien vierus lasketaan näin kauas keskilinjasta
export const GRID_CLEARANCE = 26; // tätä lähempänä tietä maaston tekee tien vierus, ei ruudukko
/** Tarkka maasto radan ympärillä ja harva kauempana (m). */
export const INNER = { left: -430, right: 400, top: -200, bottom: 400, cell: 5 };
export const FAR = { left: -1210, right: 1190, top: -1070, bottom: 910, cell: 30 };
export const FOOT = VILLAGE_EDGE + 0.3; // rinne tai kivimuuri alkaa tästä
const YARD = 15; // kylän talot seisovat näin leveällä tasaisella maalla kadun kummallakin puolella (m)
const TALLEST = 3.2; // korkein tukimuuri (m)
const INFLUENCE = 80;
const STRIDE = 4;

/** Laakson poikkileikkaus pohjoisesta etelään: [z, korkeus]. */
const SECTION = [
  [-1100, 250], [-900, 205], [-720, 130], [-590, 66], [-470, 20], [-380, 3], [-250, 0], [-150, 1.4], [-70, 2.8], [0, 4.4], [45, 10.5], [95, 25], [150, 42.5],
  [200, 55], [250, 68], [330, 100], [450, 156], [640, 235], [920, 275],
];

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Luonnonmaa ilman tietä. */
export function wildAt(x, z) {
  const bent = z + 34 * (noise(x * 0.008, z * 0.008, 90) - 0.5) * smooth(Math.abs(z + 200), 60, 220);
  const next = clamp(SECTION.findIndex(([at]) => at > bent), 1, SECTION.length - 1);
  const [a, b] = [SECTION[next - 1], SECTION[next]];
  let height = mix(a[1], b[1], clamp((bent - a[0]) / (b[0] - a[0]), 0, 1));
  // Laakson päissä vuoret kiertyvät lähemmäs.
  const side = smooth(Math.abs(x + 10), 330, 900);
  height += side * (z > -120 ? 70 : 118) * (0.7 + 0.6 * noise(x * 0.006, z * 0.006, 91));
  // Harjanteet ja kurut laskevat huipuilta laaksoon.
  const steep = smooth(height, 14, 90);
  const fold = Math.abs(noise(x * 0.0115 + 3 * noise(z * 0.006, x * 0.004, 92), z * 0.0042, 93) - 0.5) * 2;
  height += steep * (30 * (fold - 0.42) * smooth(height, 60, 190) + 15 * (noise(x * 0.021, z * 0.021, 94) - 0.5));
  return height;
}

/** Kylän maasto ja tien vieruksen muoto. track on korkeuksineen valmis rata. */
export function shapeVillage({ samples }) {
  const count = samples.length;
  const locate = createFinder(samples);
  const at = (i) => ((i % count) + count) % count;
  const point = (i, side, offset) => {
    const { position, right } = samples[i];
    return [position.x + right.x * side * offset, position.z + right.z * side * offset];
  };

  // Jokaiseen ruutuun kerätään valmiiksi sen ja naapuriruutujen tie.
  const key = (column, row) => column * 65536 + row;
  const roadsNear = new Map();
  for (let i = 0; i < count; i += STRIDE) {
    const { position } = samples[i];
    const [column, row] = [Math.floor(position.x / INFLUENCE), Math.floor(position.z / INFLUENCE)];
    for (const dx of [-1, 0, 1]) {
      for (const dz of [-1, 0, 1]) {
        const area = key(column + dx, row + dz);
        if (!roadsNear.has(area)) roadsNear.set(area, []);
        roadsNear.get(area).push(position);
      }
    }
  }

  /** Rinne tien ympärillä: teiden välissä korkeus liukuu tieltä toiselle. */
  function slopeAt(x, z) {
    let [sum, weights] = [0, 0];
    for (const { x: px, y, z: pz } of roadsNear.get(key(Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE))) ?? []) {
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      if (d2 >= INFLUENCE ** 2) continue;
      const weight = (1 / (d2 + 1) - 1 / (INFLUENCE ** 2 + 1)) ** 2;
      sum += y * weight;
      weights += weight;
    }
    const free = 3.4e-5;
    return (sum + wildAt(x, z) * free) / (weights + free);
  }
  /** Maan pienet kumpareet. */
  const roll = (x, z) => 1.3 * (noise(x * 0.07, z * 0.07, 95) - 0.5) + 0.4 * (noise(x * 0.31, z * 0.31, 96) - 0.5);

  function shapeSide(side) {
    const reach = samples.map((_, i) => {
      let offset = REACH;
      // Mutkan sisäpuolella ja vierekkäisten teiden välissä vierus loppuu puoliväliin.
      for (; offset > VILLAGE_EDGE + 2.5; offset -= 0.5) {
        const near = locate(...point(i, side, offset), offset + 1);
        if (near && near.distance > offset - 0.35) break;
      }
      return offset;
    });
    const rims = reach.map((offset, i) => slopeAt(...point(i, side, offset)));
    const street = samples.map((_, i) => streetShare(i / count));
    const raw = rims.map((rim, i) => clamp((rim - samples[i].position.y - 0.7) * 0.5, 0, TALLEST) * (1 - street[i]));
    return samples.map((_, i) => {
      let [wall, lane] = [0, 0];
      for (let j = -7; j <= 7; j++) {
        wall += raw[at(i + j)] / 15;
        lane += street[at(i + j)] / 15;
      }
      const ledge = FOOT + 0.3 + 0.1 * wall;
      return { reach: reach[i], rim: rims[i], wall, ledge, yard: clamp(reach[i] - ledge - 2.5, 0, YARD) * smooth(lane, 0, 1) };
    });
  }
  const sides = { '-1': shapeSide(-1), 1: shapeSide(1) };

  /** Pinnan korkeus näytepisteen i kohdalla etäisyydellä offset keskilinjasta. */
  function profile(i, side, offset) {
    const { y } = samples[i].position;
    const { reach, rim, wall, ledge, yard } = sides[side][i];
    if (offset <= FOOT) return y - 0.02;
    const top = y - 0.02 + wall;
    if (offset < ledge) return mix(y - 0.02, top, (offset - FOOT) / (ledge - FOOT));
    const start = ledge + yard;
    const t = clamp((offset - start) / Math.max(reach - start, 0.1), 0, 1);
    const solid = Math.min(wall, 1);
    const [x, z] = point(i, side, offset);
    return mix(top, rim, mix(t * (1.6 - 0.6 * t), t, solid)) + roll(x, z) * smooth(offset, start, start + 5);
  }

  /** Näkyvän maanpinnan korkeus missä tahansa. */
  function surfaceAt(x, z) {
    const near = locate(x, z, REACH + 1);
    if (near) {
      const { position, right } = samples[near.index];
      const side = (x - position.x) * right.x + (z - position.z) * right.z < 0 ? -1 : 1;
      if (near.distance < sides[side][near.index].reach) return profile(near.index, side, near.distance);
    }
    return slopeAt(x, z) + roll(x, z);
  }

  /** Maasto ruudukkona: korkeudet riveittäin ja tasainen lukeminen niiden väliltä. */
  function createGrid({ left, right, top, bottom, cell }, heightOf) {
    const [columns, rows] = [Math.round((right - left) / cell) + 1, Math.round((bottom - top) / cell) + 1];
    const heights = new Float32Array(columns * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) heights[j * columns + i] = heightOf(left + i * cell, top + j * cell);
    const read = (x, z) => {
      const [u, v] = [clamp((x - left) / cell, 0, columns - 1.001), clamp((z - top) / cell, 0, rows - 1.001)];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [k, fx, fz] = [j * columns + i, u - i, v - j];
      return mix(mix(heights[k], heights[k + 1], fx), mix(heights[k + columns], heights[k + columns + 1], fx), fz);
    };
    return { left, top, cell, columns, rows, heights, at: read };
  }

  return { samples, sides, locate, slopeAt, surfaceAt, profile, point, ground: createGrid(INNER, surfaceAt), farGround: createGrid(FAR, wildAt) };
}
