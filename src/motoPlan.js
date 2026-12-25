import { FINISH_SAMPLE } from './race.js';
import { JUMPS, LANE, YARD, clodHeight, motoHeight } from './motoShape.js';
import { distanceToRoad } from './proximity.js';
import { roadside } from './props.js';

/**
 * Motocrossradan ympäristön paikat. Vain laskentaa, jotta testi voi tarkistaa, ettei yksikään esine ole siellä, minne
 * pyörällä pääsee: kaikki on kohdan LANE.hard ulkopuolella.
 */
const TAPE = LANE.hard + 0.75; // merkkipaalut ja nauha
const GUARD = LANE.hard + 1.3; // paalit ja pehmusteet
const FENCE = 12.4; // katsojien aita
const DEEP = 150; // metsän syvyys radalta (m)
export const MAST = { offset: 12.7, height: 16, arm: 1.6, reach: 21 }; // reach: näin kauas masto valaisee kunnolla (m)

/** Katsojien paikat: [alku, loppu, puoli (0 = väljempi)] metreinä lähdöstä. */
const CROWDS = [[36, 104, -1], [214, 262, 0], [352, 392, 0], [404, 446, 0], [545, 580, 0], [688, 716, 0], [846, 900, 0], [1122, 1176, 0], [1268, 1350, 0], [1404, 1452, 1]];
/** Liputtajien korokkeet hyppyjen luona: [matka, puoli]. */
const POSTS = [[208, 1], [350, 0], [545, 0], [690, 0], [858, 0], [946, 0], [1118, 0], [1266, 0], [1404, -1]];
export const TEAMS = [0xb8281f, 0x1f4f94, 0xd9a21b, 0x2f7d46, 0xd0d2d0, 0x26292d, 0xd2611a];

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

export function planMoto({ samples, length }, surfaceAt, random) {
  const spacing = length / samples.length;
  const sampleAt = (along) => samples[((Math.round(along / spacing) % samples.length) + samples.length) % samples.length];
  const away = (x, z, limit) => distanceToRoad(samples, x, z, limit);
  const at = (x, z, extra) => ({ x, z, y: surfaceAt(x, z), ...extra });
  const put = (along, side, offset, extra = {}) => {
    const spot = roadside(sampleAt(along), side, offset);
    return { ...spot, y: surfaceAt(spot.x, spot.z), ...extra };
  };
  /** Kumpi puoli on väljempi, kun esine tarvitsee offset metriä tilaa. */
  const openSide = (along, offset) => {
    const room = (side) => {
      const { x, z } = roadside(sampleAt(along), side, offset);
      return away(x, z, 60) - 0.05 * Math.abs(motoHeight(x, z) - sampleAt(along).position.y);
    };
    return room(1) >= room(-1) ? 1 : -1;
  };
  const pick = (values) => values[Math.floor(random() * values.length)];

  // Lähtöalue: katsomo, porttipuomit ja maalikaari
  const stands = [-13, 3.2, 19.4].map((along) => put(along, -1, 16.4)).map((spot) => ({ ...spot, y: Math.min(...[-7, 0, 7].map((n) => surfaceAt(spot.x + 4, spot.z + n))) - 0.1 }));
  const gate = Array.from({ length: 14 }, (_, n) => {
    const { position, right, tangent } = sampleAt(4.8);
    const across = (n - 6.5) * 1.02;
    return at(position.x + right.x * across, position.z + right.z * across, { turn: Math.atan2(-tangent.x, -tangent.z) });
  });
  const starter = put(4.8, 1, 11.2);

  // Yleisö aitojen takana, aidat ja mainokset niissä
  const [crowds, visitors, barriers, boards] = [[], [], [], []];
  CROWDS.forEach(([from, to, wanted], zone) => {
    const side = wanted || openSide((from + to) / 2, 16);
    const roomy = (along, offset) => {
      const spot = put(along, side, offset);
      return away(spot.x, spot.z, 40) > offset - 1.2 ? spot : null;
    };
    for (let along = from; along <= to; along += 2.35) {
      const spot = roomy(along, FENCE);
      if (spot) barriers.push(spot);
    }
    for (let along = from + 1.2, n = zone; along <= to; along += 4.7, n++) {
      const spot = roomy(along, FENCE - 0.12);
      if (spot) boards.push({ ...spot, y: spot.y + 0.62, turn: spot.turn + Math.PI / 2, width: 4.1, height: 0.68, image: (n * 3 + zone) % 8 });
    }
    for (let along = from + 2; along <= to - 1; along += 5) {
      for (const [row, chance] of [[0, 0.95], [1, 0.8], [2, 0.55]]) {
        const spot = random() < chance ? roomy(along + random() * 1.6, FENCE + 1.15 + row * 1.15 + random() * 0.3) : null;
        if (spot) crowds.push({ ...spot, y: Math.min(...[-1.8, 0, 1.8].map((n) => surfaceAt(spot.x + Math.sin(spot.turn) * n, spot.z + Math.cos(spot.turn) * n))) - 0.06 });
      }
      for (let n = 0; n < 2; n++) {
        const spot = random() < 0.75 ? roomy(along + random() * 4, FENCE + 0.55 + random() * 0.25) : null;
        if (spot) visitors.push({ ...spot, turn: spot.turn + Math.PI / 2 + (random() - 0.5) * 1.1, color: pick([0x7d2822, 0x2d3c55, 0xb9b5aa, 0x3f5a43, 0xb3472a, 0x23262b, 0xc99a2c, 0x5b6168]) });
      }
    }
  });

  const posts = POSTS.map(([along, side]) => put(along, side || -openSide(along, 16), 11));

  // Paalit mutkien ulkoreunoilla ja pehmusteet hyppyjen kulmilla
  const [bales, blocks] = [[], []];
  for (let along = 0; along < length; along += 1.32) {
    const sample = sampleAt(along);
    const bend = Math.abs(sample.bend) * 19;
    if (bend < 0.62 || Math.sin(along * 0.11) < -0.55) continue;
    const spot = put(along, Math.sign(sample.berm), GUARD + 0.12 * Math.sin(along * 2.3));
    bales.push({ ...spot, turn: spot.turn + (random() - 0.5) * 0.22, scale: 0.94 + 0.12 * random() });
    if (random() < 0.42) bales.push({ ...spot, y: spot.y + 0.43, turn: spot.turn + (random() - 0.5) * 0.5, scale: 0.92 + 0.1 * random() });
  }
  JUMPS.filter(({ kind }) => kind !== 'whoops').forEach((jump, n) => {
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) blocks.push(put(jump.at - 1 + k * 1.75, side, GUARD, { color: [[0xe9e6df, 0xc02a20], [0xe9e6df, 0x1f55a0], [0xe9e6df, 0xd9a21b]][n % 3][k % 2] }));
  });

  // Merkkipaalut ja nauha koko radan matkalla molemmin puolin
  const stakes = [];
  const step = length / Math.round(length / 6);
  for (const side of [-1, 1]) for (let n = 0; n * step < length - 0.1; n++) stakes.push(put(n * step + random() * 0.8, side, TAPE + 0.1 * Math.sin(n * 1.7), { side, n, lean: (random() - 0.5) * 0.16 }));

  const pennants = [];
  for (const [along, sides] of [[FINISH_SAMPLE * spacing - 5, [1]], [30, [1]], [212, [-1, 1]], [360, [-1, 1]], [546, [-1, 1]], [860, [-1, 1]], [1120, [-1, 1]], [1406, [-1, 1]], [1432, [-1, 1]]]) {
    for (const side of sides) pennants.push(put(along, side, 10.9, { color: pick(TEAMS.slice(0, 4)) }));
  }

  // Varikko sisäkentällä: pakettiauto, katos ja pyörä tukipukilla joka tiimillä
  const [vans, tents, spares, crew, crates] = [[], [], [], [], []];
  for (let row = 0; row < 4; row++) {
    for (let n = 0; n < 7; n++) {
      const [x, z] = [YARD.x - 39 + n * 12.6 + random() * 1.4, YARD.z - 36 + row * 23 + random() * 1.6];
      if (away(x, z, 40) < 21 || away(x + 5, z + 6, 40) < 19) continue;
      const color = TEAMS[(n * 3 + row * 2) % TEAMS.length];
      const turn = (row % 2 ? Math.PI : 0) + (random() - 0.5) * 0.12;
      const near = (dx, dz, extra) => at(x + Math.cos(turn) * dx + Math.sin(turn) * dz, z - Math.sin(turn) * dx + Math.cos(turn) * dz, extra);
      vans.push(near(0, 0, { turn, color: pick([0xd8d7d1, 0xd8d7d1, 0x2a2d31, color, 0x8f9498]) }));
      if (random() < 0.86) {
        tents.push(near(4.4, 0.6, { turn: turn + Math.PI, color }));
        spares.push(near(4.1, 0.9, { turn: turn + 0.3 + random() * 0.5, color }));
        crates.push(near(5.6, -1.2, { turn: turn + random() }));
      }
      if (random() < 0.7) crew.push(near(3 + random() * 2.6, 2 + random() * 1.4, { turn: random() * 6.28, color }));
    }
  }
  const trucks = [at(YARD.x + 42, YARD.z - 14, { turn: 0.1, color: 0xb8281f }), at(YARD.x + 36, YARD.z - 15, { turn: 0.06, color: 0xd8d7d1 })].filter(({ x, z }) => away(x, z, 40) > 22);
  const kiosks = [at(YARD.x - 44, YARD.z - 6, { turn: Math.PI }), at(YARD.x - 44, YARD.z + 6, { turn: Math.PI })].filter(({ x, z }) => away(x, z, 40) > 15);

  for (const { x, z, turn } of kiosks) for (const [dx, dz] of [[2.2, -1.2], [2.9, -0.7], [2.3, 1.1]]) crew.push(at(x + Math.cos(turn) * dx + Math.sin(turn) * dz, z - Math.sin(turn) * dx + Math.cos(turn) * dz, { turn: turn - Math.PI / 2 + (random() - 0.5) * 0.8, color: pick([0x2d3c55, 0x7d2822, 0xb9b5aa]) }));

  // Valomastot: seuraava masto sinne, missä edellisten valo loppuu
  const masts = [];
  const heads = [];
  for (let along = 6; along < length; along += spacing) {
    const { position } = sampleAt(along);
    if (heads.some((head) => Math.hypot(head.x - position.x, head.z - position.z) < MAST.reach)) continue;
    const spot = [12, 6, 0].flatMap((ahead) => [masts.length % 2 ? 1 : -1, masts.length % 2 ? -1 : 1].map((side) => ({ i: samples.indexOf(sampleAt(along + ahead)), side, ...put(along + ahead, side, MAST.offset) })))
      .find(({ x, z }) => away(x, z, 40) > MAST.offset - 0.6 && stands.every((stand) => Math.hypot(stand.x - x, stand.z - z) > 11));
    if (!spot) continue;
    masts.push({ ...spot, offset: MAST.offset, drop: samples[spot.i].position.y - spot.y });
    heads.push({ x: spot.x + Math.cos(spot.turn) * MAST.arm, z: spot.z - Math.sin(spot.turn) * MAST.arm });
  }

  // Metsä, pensaat, heinä ja kivet
  const solid = [...stands.map((spot) => ({ ...spot, space: 13 })), ...vans.map((spot) => ({ ...spot, space: 8 })), ...tents.map((spot) => ({ ...spot, space: 6 })), ...trucks.map((spot) => ({ ...spot, space: 10 })),
    ...kiosks.map((spot) => ({ ...spot, space: 6 })), ...masts.map((spot) => ({ ...spot, space: 3 })), ...crowds.map((spot) => ({ ...spot, space: 3.4 })), ...posts.map((spot) => ({ ...spot, space: 3 }))];
  const cells = new Map();
  const key = (x, z) => `${Math.floor(x / 14)},${Math.floor(z / 14)}`;
  for (const spot of solid) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const cell = key(spot.x + i * 14, spot.z + j * 14);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(spot);
  }
  const free = (x, z) => (cells.get(key(x, z)) ?? []).every((spot) => Math.hypot(spot.x - x, spot.z - z) > spot.space);
  const wild = (x, z) => motoHeight(x, z) + 0.06 + clodHeight(x, z);

  const [trees, tufts, bushes, stones] = [[], [], [], []];
  const xs = samples.map(({ position }) => position.x);
  const zs = samples.map(({ position }) => position.z);
  const [left, right, top, bottom] = [Math.min(...xs) - DEEP, Math.max(...xs) + DEEP, Math.min(...zs) - DEEP, Math.max(...zs) + DEEP];
  const inside = (x, z) => x > left + DEEP && x < right - DEEP && z > top + DEEP && z < bottom - DEEP;
  for (let gx = left; gx < right; gx += 5.6) {
    for (let gz = top; gz < bottom; gz += 5.6) {
      const [a, b, chance, size, shade] = [random(), random(), random(), random(), random()];
      const [x, z] = [gx + a * 5.6, gz + b * 5.6];
      const grove = 0.5 + 0.5 * Math.sin(x * 0.038 + 1.6 * Math.sin(z * 0.027)) * Math.sin(z * 0.033 + 0.9);
      if (chance > (inside(x, z) ? 0.8 * smooth(grove, 0.74, 0.9) : 0.62)) continue;
      const distance = away(x, z, DEEP);
      if (distance > DEEP - 1 || distance < 19 || !free(x, z)) continue;
      if (Math.hypot((x - YARD.x) / (YARD.wide[0] + 6), (z - YARD.z) / (YARD.wide[1] + 6)) < 1) continue;
      if (chance > (inside(x, z) ? 1 : smooth(distance, 18, 40) * (0.35 + 0.65 * smooth(grove, 0.2, 0.55)) * 0.62)) continue;
      trees.push({ x, z, y: wild(x, z) - 0.1, height: (8 + 9 * size) * (0.65 + 0.35 * smooth(distance, 20, 50)), turn: a * 6.28, shade, wide: 0.85 + 0.4 * b, beyond: distance - 19, distance });
    }
  }
  for (let n = 0; n < 15000 && tufts.length < 5200; n++) {
    const spot = put(random() * length, random() < 0.5 ? -1 : 1, LANE.hard + 0.5 + random() ** 1.5 * 24);
    const distance = away(spot.x, spot.z, 40);
    if (distance < LANE.hard + 0.4 || random() > 0.25 + 0.75 * smooth(distance, 10.3, 13.8) || !free(spot.x, spot.z) && distance > 13.8) continue;
    tufts.push({ ...spot, y: spot.y - 0.05, height: 0.22 + random() ** 2 * 0.62, turn: random() * 6.28, shade: random() });
  }
  for (let n = 0; n < 1600 && bushes.length < 330; n++) {
    const spot = put(random() * length, random() < 0.5 ? -1 : 1, 15 + random() ** 1.3 * 40);
    if (away(spot.x, spot.z, 40) < 14.5 || !free(spot.x, spot.z)) continue;
    bushes.push({ ...spot, y: spot.y - 0.08, height: 0.7 + random() ** 2 * 1.5, turn: random() * 6.28, shade: random() });
  }
  for (let n = 0; n < 2600; n++) {
    const along = random() * length;
    const big = random() < 0.05;
    const size = big ? 0.35 + random() * 0.6 : 0.05 + random() ** 3 * 0.2;
    const spot = put(along, random() < 0.5 ? -1 : 1, LANE.hard + 0.3 + size + random() ** 2 * (big ? 16 : 7));
    if (away(spot.x, spot.z, 30) < LANE.hard + 0.2 + size || (big && !free(spot.x, spot.z))) continue;
    stones.push({ ...spot, y: spot.y + size * 0.12, scale: size, turn: random() * 7, color: pick([0xffffff, 0xe2d6c4, 0xc2b8aa]) });
  }

  return { stands, gate, starter, crowds, visitors, barriers, boards, posts, bales, blocks, stakes, pennants, vans, tents, spares, crew, crates, trucks, kiosks, masts, trees, tufts, bushes, stones };
}
