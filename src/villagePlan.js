import { findRuns } from './mountainPlan.js';
import { SIGNS } from './mountainModels.js';
import { roadside } from './props.js';
import { createRandom } from './random.js';
import { findBends } from './roadsigns.js';
import { findTurns } from './turns.js';
import { STREET, STREET_EDGE, VILLAGE_EDGE, streetShare } from './villageRoom.js';
import { noise, shapeVillage } from './villageShape.js';

export const FACADE = STREET_EDGE + 1.3; // talojen julkisivu keskilinjasta (m)
export const LANTERN = { out: 0.78, y: 2.3 }; // lyhty riippuu lipan alla: etäisyys julkisivusta ja korkeus
const POLE_GAP = 1.9; // sähköpylväälle jätetty rako talojen välissä (m)
const POLE_SPACING = 30; // m

/** Pengerretyt pellot: neljä kulmaa [x, z] kiertojärjestyksessä. */
export const FIELDS = [
  [[138, 16], [160, -20], [204, -22], [190, 16]],
  [[116, 75], [168, 74], [170, 89], [116, 86]],
  [[14, 30], [80, 26], [70, 60], [10, 84]],
  [[-66, 26], [2, 28], [-4, 84], [-78, 78]],
];
/** Maalaistalot peltojen ja tien varrella: [osuus kierroksesta, puoli, etäisyys tiestä, leveys]. */
const FARMS = [[0.872, -1, 17, 10.5], [0.905, 1, 16.5, 9], [0.93, -1, 16, 11], [0.163, 1, 17, 10], [0.176, -1, 17, 8.5], [0.848, 1, 17, 8]];
/** Vuoren katuvalot: [osuus kierroksesta, puoli]. Hiusneulat saavat omansa. */
const LAMPS = [[0.18, -1], [0.232, 1], [0.29, -1], [0.47, -1], [0.525, -1], [0.575, -1], [0.845, 1], [0.885, -1], [0.925, 1]];
/** Matalat kivimuurit kaiteen paikalla: [alku, loppu, puoli]. */
const PARAPETS = [[0.5, 0.575, -1], [0.862, 0.9, -1], [0.151, 0.172, -1]];

const inQuad = (corners, x, z, room = 0) => {
  const middle = [0, 1].map((k) => corners.reduce((sum, corner) => sum + corner[k], 0) / 4);
  return corners.every(([ax, az], n) => {
    const [bx, bz] = corners[(n + 1) % 4];
    const long = Math.hypot(bx - ax, bz - az);
    const way = Math.sign((bx - ax) * (middle[1] - az) - (bz - az) * (middle[0] - ax));
    return (way * ((bx - ax) * (z - az) - (bz - az) * (x - ax))) / long > -room;
  });
};

/** Leikkaavatko kaksi taloa toisiaan? Talo on { x, z, turn, d, w }: d on syvyys (paikallinen x) ja w leveys (z). */
export function housesOverlap(a, b, gap = 0.25) {
  const axes = [a, b].flatMap(({ turn }) => [[Math.cos(turn), -Math.sin(turn)], [Math.sin(turn), Math.cos(turn)]]);
  const half = ({ turn, d, w }, [ax, az]) => (d / 2) * Math.abs(Math.cos(turn) * ax - Math.sin(turn) * az) + (w / 2) * Math.abs(Math.sin(turn) * ax + Math.cos(turn) * az);
  return axes.every((axis) => Math.abs((a.x - b.x) * axis[0] + (a.z - b.z) * axis[1]) < half(a, axis) + half(b, axis) + gap);
}

/** Paikka talon omista koordinaateista maailmaan. Julkisivu on kohdassa u = 0 ja katu suunnassa +u. */
export const fromHouse = ({ x, z, turn, d }, u, v) => {
  const [sin, cos, across] = [Math.sin(turn), Math.cos(turn), u + d / 2];
  return { x: x + across * cos + v * sin, z: z - across * sin + v * cos };
};

/** Kylän suunnitelma: maasto, talot, lyhdyt, pylväät, muurit, kaiteet, pellot ja kasvit. */
export function planVillage(track) {
  const shape = shapeVillage(track);
  const { samples, sides, locate, surfaceAt } = shape;
  const count = samples.length;
  const spacing = track.length / count;
  const random = createRandom(64);
  const index = (place) => ((Math.round(place * count) % count) + count) % count;
  const share = (i) => streetShare((((i % count) + count) % count) / count);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const fields = FIELDS;
  const inField = (x, z, room = 0) => fields.some((corners) => inQuad(corners, x, z, room));

  // ---- Talot kadun varrella ----
  const houses = [];
  const poles = [];
  const items = [];
  const first = index(STREET.from) + 14;
  const last = count + index(STREET.to) - 14;
  /** Etäisyys, jolla talon koko etuseinä pysyy kadun reunan takana myös kaarteessa. */
  const clearOf = (house, room) => [-1, -0.5, 0, 0.5, 1].every((t) => {
    const front = fromHouse(house, 0, (t * house.w) / 2);
    const near = locate(front.x, front.z, 14);
    return !near || near.distance > room;
  });
  let story = 0;
  for (const side of [-1, 1]) {
    let at = first;
    let sincePole = side > 0 ? 6 : POLE_SPACING;
    while (at < last) {
      if (side > 0 && sincePole >= POLE_SPACING) {
        const i = Math.round(at + POLE_GAP / 2 / spacing) % count;
        poles.push({ ...roadside(samples[i], side, STREET_EDGE + 0.42), y: samples[i].position.y, index: i, side, village: true });
        at += POLE_GAP / spacing;
        sincePole = 0;
      }
      const gable = random() < 0.3;
      const kind = random() < 0.12 ? 'kura' : random() < 0.16 ? 'shed' : gable ? 'gable' : random() < 0.32 ? 'inn' : 'machiya';
      const w = { kura: 5.6, shed: 5, gable: 6.4 + random() * 1.6, inn: 9.5 + random() * 3, machiya: 6.8 + random() * 3 }[kind];
      const d = 7.4 + random() * 1.6;
      let placed = null;
      for (let tries = 0; tries < 12 && !placed; tries++, at += 1) {
        const middle = Math.round(at + w / 2 / spacing);
        if (middle + w / 2 / spacing > last) break;
        const sample = samples[middle % count];
        for (let extra = 0; extra < 2.4; extra += 0.3) {
          const spot = roadside(sample, side, FACADE + extra + d / 2);
          const house = { ...spot, y: sample.position.y + 0.2, d, w, kind, index: middle % count, side, seed: ++story };
          if (!clearOf(house, FACADE - 0.12)) continue;
          if (!houses.some((other) => housesOverlap(house, other))) placed = house;
          break;
        }
      }
      if (!placed) {
        at += 2;
        continue;
      }
      houses.push(placed);
      const gap = random() < 0.16 ? 2.6 + random() * 1.6 : 0.45 + random() * 0.6;
      if (gap > 2) items.push({ kind: 'stairs', ...roadside(samples[Math.round(at - 1 + (w + gap / 2) / spacing) % count], side, FACADE + 0.4), index: Math.round(at + w / spacing) % count });
      at += (w + gap) / spacing - 1;
      sincePole += w + gap;
    }
  }
  const front = houses.length;

  // Takarivi rinteessä ja laakson puolella sekä yksittäiset maalaistalot
  for (let n = 0; n < 150 && houses.length < front + 26; n++) {
    const i = Math.round(first + random() * (last - first)) % count;
    const side = random() < 0.6 ? 1 : -1;
    const [w, d] = [7 + random() * 3, 7 + random()];
    const spot = roadside(samples[i], side, 27 + random() * 14 + d / 2);
    const house = { ...spot, turn: spot.turn + (random() - 0.5) * 0.5, d, w, kind: pick(['farm', 'farm', 'shed', 'gable']), index: i, side, seed: ++story, back: true };
    if (locate(house.x, house.z, 23) || inField(house.x, house.z, 7) || houses.some((other) => housesOverlap(house, other, 2.5))) continue;
    const base = [[0, -w / 2], [0, w / 2], [-d, -w / 2], [-d, w / 2]].map(([u, v]) => fromHouse(house, u, v)).map(({ x, z }) => surfaceAt(x, z));
    if (Math.max(...base) - Math.min(...base) > 3.6) continue;
    houses.push({ ...house, y: Math.max(...base) - 0.25 });
  }
  for (const [place, side, offset, w] of FARMS) {
    const i = index(place);
    const d = 7.5;
    const house = { ...roadside(samples[i], side, offset + d / 2), d, w, kind: w < 8.6 ? 'shed' : 'farm', index: i, side, seed: ++story, back: true };
    const base = [[0, -w / 2], [0, w / 2], [-d, -w / 2], [-d, w / 2]].map(([u, v]) => fromHouse(house, u, v)).map(({ x, z }) => surfaceAt(x, z));
    houses.push({ ...house, y: Math.max(...base, samples[i].position.y - 2.5) - 0.3 });
  }

  // ---- Lyhdyt ----
  const lanterns = [];
  houses.slice(0, front).forEach((house) => {
    if (house.kind === 'shed' || (house.kind === 'kura' && house.seed % 2)) return;
    const step = house.kind === 'inn' ? 1.15 : 1.5;
    const n = Math.max(Math.floor((house.w - 1) / step), 2);
    // Osalla taloista lyhtyjä on vain oven edessä.
    const few = house.kind !== 'inn' && house.seed % 5 === 0;
    for (let k = 0; k < n; k++) {
      if (few && k > 1) break;
      const v = few ? (k ? 0.75 : -0.75) : (k - (n - 1) / 2) * step;
      lanterns.push({ ...fromHouse(house, LANTERN.out, v), y: house.y + LANTERN.y - 0.2 + 0.03 * Math.sin(k * 2.1 + house.seed), index: house.index, side: house.side, size: 1, turn: house.turn });
    }
  });
  // Muutama lyhtyköysi kulkee kadun yli.
  const strings = [];
  for (let i = first + 16; i < last - 10; i += 34) {
    const sample = samples[i % count];
    const { x, y, z } = sample.position;
    const line = [];
    for (let k = -6; k <= 6; k++) {
      const offset = (k / 6) * (FACADE + 0.1);
      const spot = { x: x + sample.right.x * offset, z: z + sample.right.z * offset, y: y + 5.1 + 0.75 * (k / 6) ** 2 };
      line.push(spot);
      if (Math.abs(k) < 6 && k % 1 === 0) lanterns.push({ ...spot, y: spot.y - 0.42, index: i % count, side: k < 0 ? -1 : 1, size: 0.9, open: true, turn: 0 });
    }
    strings.push(line);
  }

  // ---- Tavarat kivijalan vieressä ----
  houses.slice(0, front).forEach((house) => {
    const spots = Math.floor(random() * 3);
    for (let n = 0; n < spots; n++) {
      const v = (random() - 0.5) * (house.w - 1.4);
      items.push({ kind: pick(['pots', 'pots', 'barrels', 'crates', 'shrub', 'shrub', 'stones', 'bench']), ...fromHouse(house, 0.5, v), turn: house.turn, y: house.y, index: house.index });
    }
  });
  const vending = [0.985, 0.052, 0.118].map((place, n) => {
    const i = index(place);
    const house = houses.slice(0, front).filter(({ side }) => side === (n % 2 ? 1 : -1)).sort((a, b) => Math.abs(a.index - i) - Math.abs(b.index - i))[0];
    return { ...fromHouse(house, 0.45, house.w / 2 - 0.9), y: house.y, turn: house.turn, index: house.index, color: [0xc8cdd2, 0xb23426, 0xe0ded6][n] };
  });

  // ---- Pylväät vuorelle ja peltojen reunaan ----
  for (const [from, to, side] of [[0.152, 0.215, 1], [0.838, 0.946, 1]]) {
    for (let i = index(from); i < index(to); i += Math.round(34 / spacing)) {
      const spot = roadside(samples[i], side, 10.6);
      poles.push({ ...spot, y: surfaceAt(spot.x, spot.z), index: i, side });
    }
  }
  const order = ({ index: i }) => (i < count * 0.5 ? i + count : i);
  poles.sort((a, b) => order(a) - order(b));

  // ---- Tien reunat vuorella ----
  const hill = (i) => share(i) === 0;
  const parapets = PARAPETS.map(([from, to, side]) => ({ side, first: index(from), length: index(to) - index(from) }));
  const covered = (i, side) => parapets.some((run) => run.side === side && i >= run.first && i <= run.first + run.length);
  const walls = [-1, 1].flatMap((side) => findRuns(count, side, (i) => sides[side][i].wall > 0.3 && hill(i)));
  const rails = [-1, 1].flatMap((side) => findRuns(count, side, (i) => sides[side][i].wall < 0.6 && hill(i) && !covered(i, side)));

  // ---- Merkit, peilit ja paalut ----
  const signs = [];
  const addSign = (i, side, image, height, size) => {
    const spot = roadside(samples[i], side, VILLAGE_EDGE + (sides[side][i].wall > 0.5 ? 0.12 : 0.75));
    const { tangent, position } = samples[i];
    signs.push({ ...spot, ground: position.y - 0.3, y: position.y + height, size, image, turn: Math.atan2(-tangent.x, -tangent.z), index: i });
  };
  let previous = -99;
  for (const { index: i, way } of findBends(samples)) {
    if (i - previous < 8 || share(i) > 0) continue;
    previous = i;
    addSign(i, -way, way < 0 ? SIGNS.left : SIGNS.right, 1.35, 0.8);
  }
  const hairpins = [];
  for (const { from, to, way, angle } of findTurns(track).turns) {
    const before = hairpins.at(-1);
    if (before && before.way === way && from - before.to < 24 && from > before.to) Object.assign(before, { to, angle: before.angle + angle });
    else hairpins.push({ from, to, way, angle });
  }
  const tight = hairpins.filter(({ angle }) => angle > 2.3);
  const mirrors = [];
  for (const { from, to, way } of tight) {
    addSign((from + count - 34) % count, 1, way < 0 ? SIGNS.hairpinLeft : SIGNS.hairpinRight, 2.1, 0.9);
    const i = Math.round((from + to) / 2) % count;
    mirrors.push({ ...roadside(samples[i], -way, VILLAGE_EDGE + 0.55), y: samples[i].position.y, index: i });
  }
  for (const place of [0.158, 0.9]) {
    const i = index(place);
    mirrors.push({ ...roadside(samples[i], 1, VILLAGE_EDGE + 0.55), y: samples[i].position.y, index: i });
  }
  for (const [place, image] of [[0.2, SIGNS.winding], [0.578, SIGNS.steep], [0.86, SIGNS.winding]]) addSign(index(place), 1, image, 2.1, 0.9);

  const lamps = [
    ...LAMPS.map(([place, side]) => ({ i: index(place), side })),
    ...tight.map(({ from, to, way }) => ({ i: Math.round(from + (to - from) * 0.3) % count, side: -way })),
  ].map(({ i, side }) => ({ ...roadside(samples[i], side, VILLAGE_EDGE + 0.65), y: samples[i].position.y, index: i, side }));

  // ---- Metsä ----
  const loose = createRandom(65);
  const homes = houses.map(({ x, z, w, d }) => ({ x, z, room: Math.hypot(w, d) / 2 }));
  const isFree = (x, z, room) => !inField(x, z, 2 + room) && homes.every((home) => Math.abs(home.x - x) > home.room + room || Math.hypot(home.x - x, home.z - z) > home.room + room);
  /** Hiusneulojen väliin jää matalaa kasvillisuutta, jotta alempi tie ja kylän valot näkyvät. */
  const isOpen = (x, z) => (x > 60 && x < 214 && z > 40 && z < 262) || (z < 40 && x > -10 && x < 260) || (z > 86 && z < 180 && x > -128 && x < -10);
  const trees = [];
  const blossoms = [];
  const bushes = [];
  const plant = (x, z, i, beyond) => {
    const y = surfaceAt(x, z);
    // Laakson pohja ja kylän vierus ovat avointa peltoa, metsä alkaa rinteestä.
    const wooded = noise(x * 0.016, z * 0.016, 97) + Math.min(Math.max((y - 13) / 40, -0.25), 0.4) + (z < -230 ? 0.25 : 0);
    if (wooded < 0.42) return;
    const height = 11 + loose() * 10;
    trees.push({ x, y: y - 0.3, z, index: i, beyond, height, width: 0.75 + loose() * 0.35, turn: loose() * 7, shade: loose() });
  };
  for (let n = 0; n < 4200; n++) {
    const i = Math.floor(loose() * count);
    const beyond = loose() ** 1.4 * 70;
    const { x, z } = roadside(samples[i], loose() < 0.5 ? -1 : 1, 12.6 + beyond);
    if (locate(x, z, 12.4) || isOpen(x, z) || !isFree(x, z, 2.5)) continue;
    plant(x, z, i, beyond);
  }
  for (let n = 0; n < 5200; n++) {
    const [x, z] = [-520 + loose() * 1010, -480 + loose() * 960];
    if (!locate(x, z, 58) && !isOpen(x, z) && isFree(x, z, 4)) plant(x, z, -1, 99);
  }

  // Kukkivat puut: kylän raoissa, peltojen reunoilla ja mutkien varrella
  const addBlossom = (x, z, room = 11.6) => {
    if (locate(x, z, room) || !isFree(x, z, 1.4) || blossoms.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 6)) return;
    blossoms.push({ x, y: surfaceAt(x, z) - 0.15, z, height: 5.4 + loose() * 3, turn: loose() * 7, shade: loose(), white: loose() < 0.35, bare: loose() < 0.18 });
  };
  for (let n = 0; n < 900 && blossoms.length < 150; n++) {
    const i = loose() < 0.5 ? index(0.83 + loose() * 0.36) : Math.floor(loose() * count);
    const { x, z } = roadside(samples[i], loose() < 0.5 ? -1 : 1, 12 + loose() ** 1.5 * 34);
    addBlossom(x, z);
  }

  // Pensaat ja heinä
  const tufts = [];
  for (let n = 0; n < 5200; n++) {
    const i = Math.floor(loose() * count);
    const side = loose() < 0.5 ? -1 : 1;
    if (share(i) > 0) continue;
    const { ledge, reach } = sides[side][i];
    const offset = ledge + 0.35 + loose() ** 1.7 * Math.min(reach - ledge, 14);
    const { x, z } = roadside(samples[i], side, offset);
    const near = locate(x, z, offset);
    if ((near && Math.abs(near.index - i) > 6) || !isFree(x, z, 0)) continue;
    if (n % 5 === 0) bushes.push({ x, y: surfaceAt(x, z) - 0.12, z, height: 0.8 + loose() * 1.3, turn: loose() * 7, shade: loose(), red: loose() < 0.2 });
    else tufts.push({ x, y: surfaceAt(x, z) - 0.06, z, index: i, height: 0.4 + loose() * (loose() < 0.3 ? 0.9 : 0.4), turn: loose() * 7, shade: loose() });
  }
  for (let n = 0; n < 2600; n++) {
    const [x, z] = [-220 + loose() * 470, -80 + loose() * 340];
    if (locate(x, z, 14) || !isFree(x, z, 1) || (z < 40 && loose() < 0.72)) continue;
    bushes.push({ x, y: surfaceAt(x, z) - 0.15, z, height: 0.9 + loose() * 1.9, turn: loose() * 7, shade: loose(), red: loose() < 0.1 });
  }

  // Kivet luiskissa ja muurien juuressa
  const stones = [];
  for (let i = 0; i < count; i += 2) {
    for (const side of [-1, 1]) {
      if (share(i) > 0 || Math.sin(i * 0.21 + side * 2) < 0) continue;
      const { ledge, reach } = sides[side][i];
      const offset = ledge + 0.7 + loose() * 7;
      if (offset > reach) continue;
      const { x, z } = roadside(samples[i], side, offset);
      const near = locate(x, z, offset);
      if ((near && Math.abs(near.index - i) > 6) || !isFree(x, z, 0.5)) continue;
      const scale = 0.18 + loose() ** 2.5 * 1.1;
      stones.push({ x, y: surfaceAt(x, z) - scale * 0.45, z, turn: loose() * 7, scale, color: pick([0xffffff, 0xd8d2c6, 0xb4b2ac]) });
    }
  }

  return { shape, houses, front, lanterns, strings, items, vending, poles, walls, rails, parapets, signs, mirrors, hairpins: tight, lamps, fields, inField, trees, blossoms, bushes, tufts, stones };
}
