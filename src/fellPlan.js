import { TRAIL, fellHeight, iceAt, lakeAt } from './fellShape.js';
import { distanceToRoad } from './proximity.js';
import { roadside } from './props.js';

/**
 * Tunturiradan maiseman paikat. Vain laskentaa, jotta testi voi tarkistaa, ettei yksikään esine ole siellä, minne
 * kelkalla pääsee: kiinteät esineet ovat kohdan TRAIL.hard ulkopuolella ja vain joustavat heijastinkepit lähempänä.
 */
const TREE_LINE = [19, 36]; // metsä harvenee tällä korkeudella (m)
const CLEAR = 14.6; // puun rungon pienin etäisyys uran keskilinjasta
const DEEP = 150; // metsän syvyys uralta
const NEAR = 62; // tämän ulkopuolella metsä on harvempaa
export const STAKE = 6.7; // joustavien keppien etäisyys keskilinjasta
const CROSS = TRAIL.hard + 0.8;

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};
export const treeCover = (x, z) => (1 - smooth(fellHeight(x, z), ...TREE_LINE)) * (lakeAt(x, z) < 1.07 ? 0 : 1);

export function planFell({ samples, length }, random) {
  const spacing = length / samples.length;
  const sampleAt = (along) => samples[((Math.round(along / spacing) % samples.length) + samples.length) % samples.length];
  const away = (x, z, limit) => distanceToRoad(samples, x, z, limit);
  const put = (along, side, offset, extra = {}) => {
    const spot = roadside(sampleAt(along), side, offset);
    return { ...spot, y: fellHeight(spot.x, spot.z), ...extra };
  };
  /** Kumpi puoli on vapaampi, kun esine tarvitsee offset metriä tilaa. */
  const openSide = (along, offset) => {
    const room = (side) => {
      const { x, z } = put(along, side, offset);
      return away(x, z, 60);
    };
    return room(1) >= room(-1) ? 1 : -1;
  };

  // Lähtöalue: mökit, huoltorakennus ja rivi kelkkoja
  const cabins = [put(16, -1, 23), put(44, -1, 25.5), put(-34, 1, 24)].map((spot, i) => ({ ...spot, y: spot.y + 0.1, scale: [1, 0.92, 0.96][i] }));
  const parked = [0, 1, 2, 3, 4].map((i) => put(3 + i * 2.7, 1, 15.2 + 0.3 * random(), { turn: 0, color: [0x1d5fa8, 0xb6231c, 0x2c2f33, 0xd8a11a, 0x2f7d46][i] }))
    .map((spot, i) => ({ ...spot, turn: roadside(sampleAt(3), 1, 15).turn + Math.PI / 2 + (random() - 0.5) * 0.16 + (i === 3 ? 0.25 : 0) }));
  const people = [put(1, 1, 13.4, { color: 0xb6431c }), put(6.5, 1, 13.1, { color: 0x24507e }), put(19, -1, 15.5, { color: 0x3d4a35 })].map((spot) => ({ ...spot, turn: spot.turn + random() * 2 - 0.4 }));
  const woodpiles = [put(27, -1, 21.5), put(-24, 1, 21)];
  const board = put(-9, 1, 13.4);

  // Laavu nuotioineen metsässä ennen viimeistä hyppyriä
  const shelterAt = 1556;
  const shelterSide = openSide(shelterAt, 21);
  const laavu = put(shelterAt, shelterSide, 21.5);
  const fire = put(shelterAt, shelterSide, 16.6);
  const seats = [put(shelterAt - 2.3, shelterSide, 16.4, { turn: fire.turn + Math.PI / 2 }), put(shelterAt + 2.4, shelterSide, 16.8, { turn: fire.turn + Math.PI / 2 })];
  const campers = [put(shelterAt - 2.6, shelterSide, 15.4, { color: 0x7d2822 }), put(shelterAt + 2.9, shelterSide, 17.6, { color: 0x2d3c55 })].map((spot) => ({ ...spot, turn: Math.atan2(fire.x - spot.x, fire.z - spot.z) }));
  const guests = [put(shelterAt - 9, shelterSide, 16.5, { color: 0xb6231c }), put(shelterAt - 11.6, shelterSide, 17.4, { color: 0x2c2f33 })].map((spot, i) => ({ ...spot, turn: spot.turn + 1.1 + i * 0.2 }));

  // Järven jäällä pilkkijän koppi
  const icy = samples.reduce((best, { position }, i) => (iceAt(position.x, position.z) > iceAt(samples[best].position.x, samples[best].position.z) + 1e-6 ? i : best), 0);
  const hutSide = lakeAt(...Object.values((({ x, z }) => ({ x, z }))(put(icy * spacing, 1, 22)))) < lakeAt(...Object.values((({ x, z }) => ({ x, z }))(put(icy * spacing, -1, 22)))) ? 1 : -1;
  const huts = [put(icy * spacing + 6, hutSide, 21), put(icy * spacing - 12, hutSide, 31)].filter(({ x, z }) => lakeAt(x, z) < 0.98);

  const yard = [...cabins, laavu, fire];
  const isOpen = (x, z) => yard.some((home) => Math.hypot(x - home.x, z - home.z) < 7.5)
    || parked.some((spot) => Math.hypot(x - spot.x, z - spot.z) < 5)
    // Pihoilta näkee uralle
    || yard.some((home) => {
      const toTrail = [Math.cos(home.turn), -Math.sin(home.turn)];
      const along = Math.min(Math.max((x - home.x) * toTrail[0] + (z - home.z) * toTrail[1], 0), 12);
      return Math.hypot(x - home.x - toTrail[0] * along, z - home.z - toTrail[1] * along) < 5.5;
    });

  // Puut: hajautettu ruudukko, joka harvenee puurajalla ja kauempana uralta
  const trees = [];
  const birches = [];
  const xs = samples.map(({ position }) => position.x);
  const zs = samples.map(({ position }) => position.z);
  const [left, right, top, bottom] = [Math.min(...xs) - DEEP, Math.max(...xs) + DEEP, Math.min(...zs) - DEEP, Math.max(...zs) + DEEP];
  const cell = 4.6;
  /** Onko kohta enintään DEEP metrin päässä urasta. Kaukana riittää karkea ruudukko, sillä tarkka haku on hidas. */
  const reached = new Map();
  const isWithin = (x, z) => {
    const [column, row] = [Math.round(x / 30), Math.round(z / 30)];
    const key = column * 1000 + row;
    if (!reached.has(key)) reached.set(key, away(column * 30, row * 30, DEEP) < DEEP);
    return reached.get(key);
  };
  for (let gx = left; gx < right; gx += cell) {
    for (let gz = top; gz < bottom; gz += cell) {
      const [a, b, chance, size, girth] = [random(), random(), random(), random(), random()];
      const [x, z] = [gx + a * cell, gz + b * cell];
      const cover = treeCover(x, z);
      if (chance > Math.max(cover * 0.95, 0) && chance < 0.955) continue;
      if (!isWithin(x, z)) continue;
      const distance = away(x, z, NEAR); // täällä kauempana kaikki on yhtä harvaa
      if (distance < CLEAR) continue;
      const clumps = 0.55 + 0.45 * Math.sin(x * 0.07 + 1.7 * Math.sin(z * 0.045)) * Math.sin(z * 0.06 + 0.8);
      const wanted = cover * (distance < NEAR ? 0.35 + 0.6 * clumps : 0.42);
      if (chance > wanted) {
        // Puurajalla kasvaa matalia tunturikoivuja.
        const h = fellHeight(x, z);
        if (distance < 45 && chance > 0.955 && h > 14 && h < 46 && lakeAt(x, z) > 1.1 && !isOpen(x, z)) birches.push({ x, z, y: h, height: 1.6 + 2.2 * size, turn: a * 6.28 });
        continue;
      }
      if (isOpen(x, z)) continue;
      const stunted = 0.42 + 0.58 * cover; // ylhäällä puut ovat matalia
      trees.push({ x, z, y: fellHeight(x, z), height: (5 + 7.5 * size ** 1.4) * stunted, width: (0.72 + 0.42 * girth) * (0.7 + 0.3 * stunted), turn: a * 6.28, load: Math.min(0.55 + 0.6 * (1 - cover) + 0.3 * b, 1), distance });
    }
  }

  // Reittimerkit: puiset ristit avotunturissa ja joustavat heijastinkepit kaikkialla, tiheämmin mutkissa
  const crosses = [];
  for (let along = 30; along < length; along += 46) {
    const { position } = sampleAt(along);
    const open = fellHeight(position.x, position.z) > 22 || lakeAt(position.x, position.z) < 1.12;
    if (!open && Math.round(along / 46) % 3) continue;
    const side = crosses.length % 2 ? 1 : -1;
    const spot = put(along, side, CROSS);
    if (away(spot.x, spot.z, 30) > CROSS - 0.5) crosses.push(spot);
  }
  const stakes = [];
  for (let along = 12; along < length - 6;) {
    const sample = sampleAt(along);
    const ahead = sampleAt(along + 14);
    const bend = Math.abs(sample.tangent.x * ahead.tangent.z - sample.tangent.z * ahead.tangent.x);
    for (const side of [-1, 1]) {
      const { x, z, turn } = roadside(sample, side, STAKE);
      stakes.push({ x, z, turn, index: samples.indexOf(sample), side });
    }
    along += bend > 0.22 ? 11 : 24;
  }

  // Paljaat kivet tuulisella laella ja lumiaidat rinteen yläpuolella
  const rocks = [];
  for (let i = 0; i < 260; i++) {
    const along = random() * length;
    const side = random() < 0.5 ? -1 : 1;
    const size = 0.35 + random() ** 2.4 * 2.1;
    const offset = CLEAR + size + random() ** 1.6 * 60;
    const spot = put(along, side, offset);
    if (away(spot.x, spot.z, CLEAR + size + 1) < CLEAR + size - 0.2 || spot.y < 24) continue;
    rocks.push({ ...spot, size, turn: random() * 6.28, flat: 0.5 + random() * 0.45 });
  }
  const fences = [];
  for (const [from, to, side] of [[545, 600, 1], [676, 730, -1]]) {
    for (let along = from; along < to; along += 3) {
      const spot = put(along, side, 17.5);
      if (away(spot.x, spot.z, 18) > 16) fences.push(spot);
    }
  }

  const lamp = (along, side, offset) => {
    const sample = sampleAt(along);
    const spot = roadside(sample, side, offset);
    return { i: samples.indexOf(sample), side, offset, drop: sample.position.y - fellHeight(spot.x, spot.z) };
  };
  const lamps = [lamp(8, 1, 13.4), lamp(30, -1, 14.2), lamp(-20, -1, 13.6), lamp(-44, 1, 14)];

  return { cabins, parked, people, woodpiles, board, laavu, fire, seats, campers, guests, huts, trees, birches, crosses, stakes, rocks, fences, lamps };
}
