import { mix, noise, smooth } from './coastShape.js';
import { createFinder } from './proximity.js';
import { roundCorners } from './corners.js';

/**
 * Aavikkotien keskilinja. Laaksossa ajetaan länteen huoltoaseman ohi, sitten noustaan punaisten kallioiden välistä
 * pohjoiseen. Pitkä kaarre kääntyy ylätasangolla itään, kaksi hiusneulaa ja mutkainen lasku palaavat laaksoon.
 */
export const DESERT_POINTS = roundCorners([
  [80, 51], [-52, 64, 66], [-142, 126, 62], [-244, 66, 62], [-340, 116, 60], [-438, 62, 50], // laakso
  [-440, -38, 48], [-500, -104, 42], [-450, -180, 46], [-486, -262, 46], // kallioiden väli
  [-424, -356, 84], [-250, -352, 88], [-140, -304, 80], // pitkä loiva kaarre
  [-14, -322, 22], [-14, -274, 22], [-140, -270, 22], [-140, -222, 22], // hiusneulat
  [-22, -224, 46], [56, -164, 42], [30, -84, 40], [108, -30, 38], [172, 44, 36], // lasku
]);
/** Taitekohdat [osuus kierroksesta, korkeus (m)]. */
export const DESERT_PROFILE = [[0, 3], [0.255, 3], [0.51, 40], [0.63, 42], [0.93, 3.5], [0.97, 3]];

/**
 * Pöytävuoret: jyrkänteen juuren ääriviiva ja yläreunan korkeus. Tien vieressä juuri siirtyy irti tiestä.
 * Ensimmäiset ovat radan ympärillä, FAR_MESAS kaukana tasangolla: [x, z, säde, korkeus, litteys].
 */
export const MESAS = [
  { top: 80, line: [[-464, -4], [-516, -62], [-534, -112], [-484, -178], [-520, -262], [-500, -338], [-560, -410], [-680, -370], [-706, -210], [-650, -70], [-560, 6]] },
  { top: 72, line: [[-414, 8], [-404, -44], [-458, -106], [-418, -182], [-450, -258], [-398, -318], [-262, -322], [-206, -292], [-186, -240], [-206, -150], [-184, -64], [-236, -4], [-330, 22]] },
  { top: 100, line: [[-462, -412], [-392, -388], [-250, -388], [-196, -366], [-122, -346], [-104, -420], [-180, -510], [-350, -530], [-474, -486]] },
  { top: 86, line: [[34, -350], [40, -292], [92, -236], [128, -186], [214, -204], [240, -330], [140, -410], [36, -410]] },
  { top: 50, line: [[92, -96], [152, -66], [226, 4], [304, -16], [306, -124], [212, -168], [130, -146]] },
  { top: 54, line: [[-336, 186], [-262, 176], [-216, 214], [-246, 268], [-330, 262]] },
  { top: 40, line: [[30, 138], [112, 128], [176, 176], [112, 244], [26, 214]] },
];
export const FAR_MESAS = [
  [-1050, -260, 170, 175, 0.7], [-820, 420, 90, 110, 0.8], [-1010, 720, 200, 150, 0.6], [-420, 620, 120, 120, 0.9], [-560, 700, 34, 130, 1], [60, 700, 210, 135, 0.5],
  [470, 420, 130, 105, 0.7], [820, 120, 190, 170, 0.6], [640, -190, 42, 150, 1], [760, -330, 150, 165, 0.7], [430, -640, 230, 210, 0.6], [-190, -900, 260, 230, 0.5],
  [-760, -820, 220, 220, 0.6], [-1400, -560, 260, 210, 0.5], [1350, 560, 260, 190, 0.5], [1500, -300, 280, 230, 0.5], [900, 1050, 260, 170, 0.5], [-300, 1400, 300, 190, 0.4],
  [-1500, 1150, 280, 180, 0.5], [900, -1100, 300, 260, 0.5], [350, 1500, 180, 170, 0.6], [-1180, 240, 26, 120, 1], [-1700, -40, 150, 120, 0.7],
];
/** Tumma vuori kuun edessä: [x, z, säde, korkeus]. */
const MOUNTAIN = [[-1660, 500, 560, 300], [-1720, 230, 430, 120], [-1600, 800, 420, 150], [-1500, 380, 260, 120]];

/** Huoltoaseman tasainen piha: keskipiste, korkeus ja puolikkaat mitat. */
export const STATION = { x: -140, z: 79, y: 3.05, wide: 25, deep: 15 };

export const REACH = 33; // tien vierus lasketaan näin kauas keskilinjasta
export const GRID_CLEARANCE = 25; // tätä lähempänä tietä maaston tekee tien vierus, ei ruudukko
export const INNER = { left: -730, right: 350, top: -550, bottom: 330, cell: 5 };
export const FAR = { left: -2770, right: 2390, top: -2350, bottom: 2370, cell: 40 };
const STRIDE = 5;

/** Maaston ohjauspisteet radan ulkopuolella: [x, z, korkeus]. */
const ANCHORS = [
  ...[-700, -560, -420, -280, -140, 0, 140, 280].flatMap((x) => [[x, 330, -1], [x, 215, 1.5]]),
  [-740, 100, 0], [-740, -60, 2], [-740, -230, 14], [-740, -420, 28], [-600, 60, 1], [-620, -130, 8],
  [-560, -560, 36], [-360, -570, 38], [-160, -570, 38], [40, -560, 36], [240, -520, 32], [360, -360, 24], [360, -180, 12], [360, 0, 2], [260, 110, 1],
  [-300, -30, 6], [-180, -20, 5], [-90, -20, 5], [-20, 0, 3.5], [-90, -90, 9], [-20, -90, 8], [-100, -160, 14.5], [-30, -160, 14],
];

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Hiekkavallin korkeus (m) matkalla beyond vallin juuresta poispäin. */
export const BANK_SHAPE = [[-1.2, 0], [0, 0.07], [0.5, 0.26], [1, 0.46], [1.6, 0.58], [2.3, 0.54], [3.2, 0.34], [4.4, 0.12], [5.6, 0]];
export function bankHeight(beyond) {
  const next = BANK_SHAPE.findIndex(([at]) => at > beyond);
  if (next <= 0) return 0;
  const [[from, a], [to, b]] = [BANK_SHAPE[next - 1], BANK_SHAPE[next]];
  return a + ((b - a) * (beyond - from)) / (to - from);
}

/** Kaukainen tasanko: loivia kumpuja, vuori kuun suunnassa ja matalat harjut taivaanrannassa. */
export function plainAt(x, z) {
  const rolling = 10 * (noise(x * 0.0041, z * 0.0041, 101) - 0.5) + 3 * (noise(x * 0.016, z * 0.016, 102) - 0.5);
  let height = -3 + rolling + 34 * smooth(-z, 260, 620) * smooth(Math.abs(x + 150), 1500, 500);
  for (const [px, pz, radius, tall] of MOUNTAIN) {
    // Rinteessä on harjanteita ja niiden välisiä kuruja.
    const around = Math.atan2(z - pz, x - px);
    const ridge = 0.8 + 0.42 * noise(Math.cos(around) * 2.6 + 9, Math.sin(around) * 2.6 + 9, 103) + 0.16 * (noise(Math.cos(around) * 8 + 20, Math.sin(around) * 8 + 20, 104) - 0.5);
    const away = Math.hypot(x - px, z - pz) / (radius * ridge);
    if (away < 1) height = Math.max(height, tall * (0.5 * (1 - away) ** 1.7 + 0.5 * smooth(1 - away, 0, 0.95)) * (0.86 + 0.28 * noise(x * 0.011, z * 0.011, 105)) + 0.4 * rolling - 3);
  }
  const far = Math.hypot(x + 150, z + 100);
  return height + 105 * smooth(far, 1850, 2350) * noise(x * 0.0029, z * 0.0029, 104) ** 1.5;
}

/** Aavikkotien maasto. track on korkeuksineen ja ajettavine tiloineen valmis rata. */
export function shapeDesert({ samples, room }) {
  const count = samples.length;
  const locate = createFinder(samples);
  const known = [];
  for (let i = 0; i < count; i += STRIDE) known.push(samples[i].position.x, samples[i].position.y, samples[i].position.z, 1);
  for (const [x, z, y] of ANCHORS) known.push(x, y, z, 45);
  const table = Float64Array.from(known);

  const point = (i, side, offset) => {
    const { position, right } = samples[((Math.floor(i) % count) + count) % count];
    return [position.x + right.x * side * offset, position.z + right.z * side * offset];
  };

  /** Loiva maa teiden välissä: korkeus liukuu tieltä toiselle ja ohjauspisteille. */
  function levelAt(x, z) {
    let [sum, weights] = [0, 0];
    for (let k = 0; k < table.length; k += 4) {
      const weight = table[k + 3] / ((x - table[k]) ** 2 + (z - table[k + 2]) ** 2 + 30) ** 2;
      sum += table[k + 1] * weight;
      weights += weight;
    }
    return sum / weights;
  }

  /** Huoltoaseman piha on tasainen: 1 pihalla, 0 sen ulkopuolella. */
  const yard = (x, z) => smooth(Math.max(Math.abs(x - STATION.x) - STATION.wide, Math.abs(z - STATION.z) - STATION.deep), 9, 0);

  /** Maa ilman tietä. away on etäisyys tiestä. */
  function wildAt(x, z, away) {
    const rim = Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
    const loose = smooth(away, 11, 34) * (1 - yard(x, z));
    const dunes = 3.4 * (noise(x * 0.021, z * 0.021, 105) - 0.5) + 1.5 * (noise(x * 0.06, z * 0.06, 106) - 0.5) + 0.4 * (noise(x * 0.24, z * 0.24, 107) - 0.5);
    // Kuivuneet purot ovat uurtaneet rinnettä.
    const wash = Math.abs(noise(x * 0.017, z * 0.011, 108) - 0.5);
    const height = levelAt(x, z) + loose * (dunes - 1.6 * smooth(wash, 0.05, 0));
    return mix(rim > 90 ? height : mix(plainAt(x, z), height, smooth(rim, 0, 90)), STATION.y, yard(x, z));
  }

  /** Maanpinta missä tahansa. near on lähin tien kohta, jos se jo tiedetään. */
  function surfaceAt(x, z, near = locate(x, z, REACH + 24)) {
    const away = near?.distance ?? REACH + 24;
    const wild = wildAt(x, z, away);
    if (!near) return wild;
    const { position: { x: px, y, z: pz }, right } = samples[near.index];
    const side = (x - px) * right.x + (z - pz) * right.z < 0 ? -1 : 1;
    const beyond = away - room.edgeAt(side, near.index);
    if (beyond <= BANK_SHAPE[0][0]) return y;
    const share = room.bankAt(side, near.index).depth / 2.1; // muurin kohdalla vallia ei ole
    const yarded = yard(x, z);
    const lumps = 0.45 + 0.95 * noise(x * 0.13, z * 0.13, 109) + 0.3 * (noise(x * 0.7, z * 0.7, 110) - 0.5);
    // Tukimuurin takana maa on heti alempana.
    const drop = (1 - share) * (2.6 * smooth(beyond, 0.55, 1.5) * smooth(beyond, 17, 5));
    const ground = mix(y, wild, smooth(beyond, 1.4, 9));
    return ground + bankHeight(beyond) * lumps * share * (1 - 0.7 * yarded) - drop;
  }

  function createGrid({ left, right, top, bottom, cell }, heightOf) {
    const [columns, rows] = [Math.round((right - left) / cell) + 1, Math.round((bottom - top) / cell) + 1];
    const heights = new Float32Array(columns * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) heights[j * columns + i] = heightOf(left + i * cell, top + j * cell);
    const at = (x, z) => {
      const [u, v] = [clamp((x - left) / cell, 0, columns - 1.001), clamp((z - top) / cell, 0, rows - 1.001)];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [k, fx, fz] = [j * columns + i, u - i, v - j];
      return mix(mix(heights[k], heights[k + 1], fx), mix(heights[k + columns], heights[k + columns + 1], fx), fz);
    };
    return { left, top, cell, columns, rows, heights, at };
  }
  const ground = createGrid(INNER, (x, z) => surfaceAt(x, z));
  const farGround = createGrid(FAR, plainAt);

  /** Kuinka kauas tien vierus ulottuu: mutkan sisäpuolella ja vierekkäisten teiden välissä se loppuu puoliväliin. */
  const reach = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => {
    let offset = REACH;
    for (; offset > room.edgeAt(side, i) + 2.6; offset -= 0.5) {
      const near = locate(...point(i, side, offset), offset + 1);
      if (near && near.distance > offset - 0.35) break;
    }
    return offset;
  })]));
  return { samples, room, reach, locate, surfaceAt, ground, farGround, point, yard };
}
