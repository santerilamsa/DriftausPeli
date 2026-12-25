import { roundCorners } from './corners.js';
import { LAMP_ARM } from './lamps.js';
import { SIGNS } from './mountainModels.js';
import { roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { findBends } from './roadsigns.js';
import { findTurns } from './turns.js';

/** Vuoriston keskilinja. Laakso on pohjoisessa (-z) ja vuori etelässä (+z). */
export const MOUNTAIN_POINTS = roundCorners([
  [0, -28], [-70, -6, 60], [-130, -36, 45], [-205, -16, 45],
  [-266, -40, 19], [-274, 9, 19], [-205, 30, 45],
  [-143, 12, 18], [-134, 61, 18], [-200, 77, 45],
  [-264, 56, 19], [-276, 106, 19], [-212, 122, 40],
  [-160, 102, 40], [-95, 140, 55], [-22, 124, 85], [62, 156, 90], [140, 138, 80],
  [226, 162, 21], [238, 104, 21], [165, 84, 40], [104, 106, 40],
  [40, 94, 18], [38, 40, 18], [98, 20, 40], [160, 36, 40],
  [240, 18, 19], [234, -32, 19], [156, -18, 50], [86, -50, 50],
]);

/** Taitekohdat [osuus kierroksesta, korkeus laakson pohjasta (m)]. Mutkissa tie on loivempi. */
export const MOUNTAIN_PROFILE = [
  [0.03, 44], [0.128, 52.5], [0.172, 54.5], [0.218, 61], [0.256, 63], [0.305, 70], [0.345, 72.5], [0.4, 80],
  [0.47, 86], [0.53, 83.5], [0.59, 82.5], [0.634, 80.5], [0.722, 67.5], [0.76, 65.5], [0.848, 52.5], [0.886, 50.5], [0.975, 44],
];

const FOOT = EDGE_OFFSET + 0.55; // rinne alkaa heti ajettavan alueen takaa
const REACH = 24; // tien vierus lasketaan näin kauas keskilinjasta, sen takana on luonnonrinne
const TALLEST_WALL = 7.5;
const STRIDE = 4; // rinteen korkeuteen vaikuttaa joka neljäs näytepiste
const INFLUENCE = 80; // ja enintään näin kaukaa (m)

export const WALL = FOOT; // seinämän etupinta
export const GRID_CLEARANCE = 17; // tätä lähempänä tietä rinteen tekee tien vierus, ei maastoruudukko
/** Tunneli, levähdyspaikka ja näköalat osuuksina kierroksesta. */
export const TUNNEL = [0.516, 0.552];
export const LAYBY = { range: [0.437, 0.47], side: -1, depth: 8.6 };

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Kohdan etäisyys välistä [first, last] näytepisteinä. */
const outside = (i, [first, last]) => Math.max(first - i, i - last, 0);

/** Hakee pistettä lähimmän radan näytepisteen: { index, distance } tai null, jos rata on kauempana kuin limit. */
function createLocator(samples) {
  const cell = 12;
  const key = (column, row) => column * 65536 + row;
  const grid = new Map();
  const xs = Float64Array.from(samples, ({ position }) => position.x);
  const zs = Float64Array.from(samples, ({ position }) => position.z);
  samples.forEach(({ position: { x, z } }, i) => {
    const at = key(Math.floor(x / cell), Math.floor(z / cell));
    if (!grid.has(at)) grid.set(at, []);
    grid.get(at).push(i);
  });
  return (x, z, limit) => {
    let index = -1;
    let best = limit * limit;
    const lastColumn = Math.floor((x + limit) / cell);
    const lastRow = Math.floor((z + limit) / cell);
    for (let column = Math.floor((x - limit) / cell); column <= lastColumn; column++) {
      for (let row = Math.floor((z - limit) / cell); row <= lastRow; row++) {
        const near = grid.get(key(column, row));
        if (!near) continue;
        for (let n = 0; n < near.length; n++) {
          const distance = (xs[near[n]] - x) ** 2 + (zs[near[n]] - z) ** 2;
          if (distance >= best) continue;
          index = near[n];
          best = distance;
        }
      }
    }
    return index < 0 ? null : { index, distance: Math.sqrt(best) };
  };
}

// Vuoren poikkileikkaus laaksosta huipulle: [etäisyys pohjoisesta etelään, korkeus]
const SECTION = [[-900, 26], [-560, 4], [-300, 0], [-215, 4], [-130, 14], [-75, 30], [-25, 47], [25, 58], [105, 74], [150, 85], [185, 106], [250, 146], [360, 205], [520, 250], [900, 270]];

/** Luonnonrinne ilman tietä. */
function wildSlope(x, z) {
  const across = z + 20 * Math.sin(x * 0.0105 + 0.6) + 9 * Math.sin(x * 0.029 + 2);
  const next = clamp(SECTION.findIndex(([at]) => at > across), 1, SECTION.length - 1);
  const [a, b] = [SECTION[next - 1], SECTION[next]];
  const height = mix(a[1], b[1], clamp((across - a[0]) / (b[0] - a[0]), 0, 1));
  // Purouomat ja harjanteet: laaksossa maa on lähes tasaista.
  const rough = smooth(height, 6, 60) * (1 + smooth(height, 110, 200));
  const folds = 1 - Math.abs(Math.sin(x * 0.026 + 0.9 * Math.sin(z * 0.019)));
  return height + rough * (7 * (folds - 0.35) + 2.6 * Math.sin(x * 0.071 + 1) * Math.sin(z * 0.063));
}

/** Vuoriston maasto ja tien vieruksen muoto. track on korkeuksineen valmis rata. */
export function shapeMountain({ samples }) {
  const count = samples.length;
  const locate = createLocator(samples);
  const at = (i) => ((i % count) + count) % count;
  const tunnel = TUNNEL.map((place) => Math.round(place * count));
  const layby = LAYBY.range.map((place) => Math.round(place * count));
  const spur = samples[Math.round((tunnel[0] + tunnel[1]) / 2)];

  // Jokaiseen ruutuun kerätään valmiiksi sen ja naapuriruutujen tie.
  const areaKey = (column, row) => column * 65536 + row;
  const roadsNear = new Map();
  for (let i = 0; i < count; i += STRIDE) {
    const { position } = samples[i];
    const [column, row] = [Math.floor(position.x / INFLUENCE), Math.floor(position.z / INFLUENCE)];
    for (const dx of [-1, 0, 1]) {
      for (const dz of [-1, 0, 1]) {
        const area = areaKey(column + dx, row + dz);
        if (!roadsNear.has(area)) roadsNear.set(area, []);
        roadsNear.get(area).push(position);
      }
    }
  }

  /** Rinne tien ympärillä: teiden välissä korkeus liukuu tasaisesti tieltä toiselle. */
  function slopeAt(x, z) {
    let [sum, weights] = [0, 0];
    for (const { x: px, y, z: pz } of roadsNear.get(areaKey(Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE))) ?? []) {
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      if (d2 >= INFLUENCE ** 2) continue;
      const weight = (1 / (d2 + 1) - 1 / (INFLUENCE ** 2 + 1)) ** 2;
      sum += y * weight;
      weights += weight;
    }
    const wild = 3.4e-5;
    let height = (sum + wildSlope(x, z) * wild) / (weights + wild);
    // Harjanne, jonka läpi tunneli kulkee
    const [dx, dz] = [x - spur.position.x, z - spur.position.z];
    const along = dx * spur.tangent.x + dz * spur.tangent.z;
    const across = dx * spur.right.x + dz * spur.right.z;
    height += 15 * Math.exp(-((along / 33) ** 2)) * smooth(across, -46, -10) * (1 - smooth(across, 60, 190));
    return height;
  }

  const point = (i, side, offset) => {
    const { position, right } = samples[i];
    return [position.x + right.x * side * offset, position.z + right.z * side * offset];
  };

  /** Tien vieruksen mitat näytepisteittäin kummallakin puolella. */
  function shapeSide(side) {
    const reach = samples.map((_, i) => {
      let offset = REACH;
      // Mutkan sisäpuolella ja vierekkäisten teiden välissä vierus loppuu puoliväliin.
      for (; offset > 13; offset -= 0.5) {
        const near = locate(...point(i, side, offset), offset + 1);
        if (near && near.distance > offset - 0.35) break;
      }
      return offset;
    });
    const rims = reach.map((offset, i) => slopeAt(...point(i, side, offset)));
    const raw = rims.map((rim, i) => {
      if (side === LAYBY.side && outside(i, layby) < 16) return 0;
      return clamp((rim - samples[i].position.y - 0.6) * 0.72, 0, TALLEST_WALL);
    });
    return samples.map((_, i) => {
      let wall = 0;
      for (let j = -5; j <= 5; j++) wall += raw[at(i + j)] / 11;
      const solid = Math.min(wall, 1);
      const pocket = side === LAYBY.side ? LAYBY.depth * (1 - smooth(outside(i, layby), 0, 16)) : 0;
      const foot = FOOT + pocket;
      return {
        reach: reach[i], wall, foot, rim: rims[i],
        ledge: foot + mix(0.75, 0.2 + 0.1 * wall, solid), // seinämän yläreuna tai pientareen reuna
        lift: wall - 0.12 * (1 - solid),
        solid,
      };
    });
  }
  const sides = { '-1': shapeSide(-1), 1: shapeSide(1) };
  const inTunnel = (i) => i >= tunnel[0] && i <= tunnel[1];

  /** Pinnan korkeus näytepisteen i kohdalla, side on 1 oikealla ja offset etäisyys keskilinjasta. */
  function profile(i, side, offset, covered = inTunnel(i)) {
    const { y } = samples[i].position;
    const shape = sides[side][i];
    if (covered) {
      const roof = y + 9.4 + 1.4 * Math.cos(offset * 0.16);
      return mix(roof, shape.rim, smooth(offset, 11, shape.reach));
    }
    if (offset <= shape.foot) return y;
    if (offset < shape.ledge) return y + (shape.lift * (offset - shape.foot)) / (shape.ledge - shape.foot);
    const t = clamp((offset - shape.ledge) / Math.max(shape.reach - shape.ledge, 0.1), 0, 1);
    return mix(y + shape.lift, shape.rim, mix(t * (1.7 - 0.7 * t), t, shape.solid));
  }

  /** Näkyvän maanpinnan korkeus missä tahansa. */
  function surfaceAt(x, z) {
    const near = locate(x, z, REACH + 1);
    if (!near) return slopeAt(x, z);
    const { position, right } = samples[near.index];
    const side = (x - position.x) * right.x + (z - position.z) * right.z < 0 ? -1 : 1;
    return near.distance < sides[side][near.index].reach ? profile(near.index, side, near.distance) : slopeAt(x, z);
  }

  /** Maastoruudukon korkeus: tien kohdalla se painuu piiloon tien ja sen vieruksen alle. */
  function gridAt(x, z) {
    const near = locate(x, z, GRID_CLEARANCE);
    return near ? Math.min(samples[near.index].position.y, surfaceAt(x, z)) - 2.5 : slopeAt(x, z);
  }

  return { samples, sides, tunnel, layby, locate, slopeAt, surfaceAt, gridAt, profile, inTunnel, at, point };
}

const VALLEY = -1; // laakso on pitkällä harjanneosuudella vasemmalla
/** Matalat kivimuurit kaiteen paikalla: [alku, loppu, korkeus]. */
const PARAPET = [0.396, 0.509, 0.62];
const KERB = [0.441, 0.466, 0.2]; // levähdyspaikan reunakivi ajoradan puolella
/** Katuvaloja on harvassa: [osuus kierroksesta, puoli]. */
const LAMPS = [
  [0.006, 1], [0.052, 1], [0.1, -1], [0.15, 1], [0.196, -1], [0.236, -1], [0.28, 1], [0.323, 1], [0.37, -1], [0.413, 1],
  [0.4535, 1], [0.503, 1], [0.562, -1], [0.611, -1], [0.662, 1], [0.7, -1], [0.737, 1], [0.785, 1], [0.826, 1], [0.866, -1], [0.915, 1], [0.962, 1],
];
const TREES = 3400;
const FAR_TREES = 2300;
const TUFTS = 3000;

/** Yhtenäiset osuudet, joilla ehto täyttyy: { side, first, length }. Osuus voi jatkua lähtöpaikan yli. */
export function findRuns(count, side, holds) {
  const start = Array.from({ length: count }, (_, i) => i).find((i) => holds(i) && !holds((i + count - 1) % count));
  if (start === undefined) return holds(0) ? [{ side, first: 0, length: count }] : [];
  const runs = [];
  let first = null;
  for (let n = 0; n <= count; n++) {
    const i = (start + n) % count;
    if (n < count && holds(i)) first ??= start + n;
    else if (first !== null) {
      if (start + n - first > 4) runs.push({ side, first: first % count, length: start + n - first - 1 });
      first = null;
    }
  }
  return runs;
}

/** Vuoriston suunnitelma: maaston muoto sekä seinämien, kaiteiden, esineiden, valojen ja puiden paikat. */
export function planMountain(track) {
  const shape = shapeMountain(track);
  const { samples, sides, layby, locate, slopeAt, surfaceAt, inTunnel } = shape;
  const count = samples.length;
  const random = createRandom(46);
  const index = (place) => Math.round(place * count) % count;
  const within = (i, [from, to]) => i >= from * count && i <= to * count;

  const walls = [-1, 1].flatMap((side) => findRuns(count, side, (i) => sides[side][i].wall > 0.25))
    .map((run, i) => ({ ...run, lattice: i % 3 === 1 }));
  const rails = [-1, 1].flatMap((side) => findRuns(count, side, (i) =>
    sides[side][i].wall < 0.7 && !inTunnel(i) && !(side === VALLEY && within(i, PARAPET))));
  const parapets = [PARAPET, KERB].map(([from, to, height]) => ({ side: VALLEY, first: index(from), length: index(to) - index(from), height }));
  // Pitkä muuri kiertää levähdyspaikan ulkoreunaa.
  parapets[0].around = true;

  /** Paikka tien vieressä. Seinämän puolella esine on aivan kallion juuressa. */
  const beside = (i, side, offset) => {
    const at = sides[side][i].wall > 0.6 ? Math.min(offset, EDGE_OFFSET + 0.1) : offset;
    return { ...roadside(samples[i], side, at), y: samples[i].position.y };
  };

  const signs = [];
  const addSign = (i, side, image, height, size) => {
    const spot = beside(i, side, EDGE_OFFSET + 0.62);
    const { tangent } = samples[i];
    signs.push({ ...spot, ground: spot.y - 0.3, y: spot.y + height, size, image, turn: Math.atan2(-tangent.x, -tangent.z) });
  };
  let previous = -99;
  for (const { index: i, way } of findBends(samples)) {
    if (i - previous < 7 || inTunnel(i)) continue;
    previous = i;
    addSign(i, -way, way < 0 ? SIGNS.left : SIGNS.right, 1.35, 0.85);
  }
  // Hiusneulat ovat kahden jyrkän mutkan pareja, jotka kääntyvät samaan suuntaan.
  const tight = findTurns(track).turns.filter(({ angle }) => angle > 1.15);
  const hairpins = tight.filter(({ to, way }, i) => tight[i + 1]?.way === way && tight[i + 1].from - to < 20)
    .map(({ from, to, way }) => ({ enter: from, apex: to + 3, way }));
  const mirror = [];
  for (const { enter, apex, way } of hairpins) {
    addSign((enter + count - 38) % count, 1, way < 0 ? SIGNS.hairpinLeft : SIGNS.hairpinRight, 2.1, 0.95);
    mirror.push(beside(apex, -way, EDGE_OFFSET + 0.7));
  }
  for (const [place, image] of [[0.03, SIGNS.winding], [0.185, SIGNS.steep], [0.262, SIGNS.rocks], [0.35, SIGNS.winding], [0.51, SIGNS.rocks], [0.64, SIGNS.steep], [0.822, SIGNS.rocks]]) {
    addSign(index(place), 1, image, 2.1, 0.95);
  }

  // Levähdyspaikka: automaatit, katos ja pysäköidyt autot katsovat laaksoon.
  const rest = (place, offset, turn = 0) => {
    const spot = roadside(samples[index(place)], VALLEY, offset);
    return { ...spot, y: samples[index(place)].position.y, turn: spot.turn + turn };
  };
  addSign(index(0.4405), VALLEY, SIGNS.pass, 2.0, 1.7);
  const props = {
    mirror,
    vending: [{ ...rest(0.4487, 18.6), color: 0xc8cdd2 }, { ...rest(0.4494, 18.6), color: 0xb23426 }, { ...rest(0.4501, 18.6), color: 0x2f66a8 }],
    bench: [rest(0.4523, 18.4), rest(0.4624, 18.4)],
    shelter: [rest(0.458, 16.9)],
    sedan: [{ ...rest(0.4442, 15.4, -Math.PI / 2 - 0.12), color: 0xb9bdc2 }],
    van: [{ ...rest(0.4463, 15.6, -Math.PI / 2 + 0.06), color: 0x5d6f63 }],
    windsock: [rest(0.4655, 19)],
    tower: [[-352, 214]].map(([x, z]) => ({ x, z, y: slopeAt(x, z) - 0.3 })),
  };

  const lamps = LAMPS.map(([place, side]) => ({ i: index(place), side, inside: false }));
  // Tunnelissa valot ovat keskellä kattoa, jotta valo jatkuu seinissä lampusta toiseen ilman rajaa.
  for (let i = shape.tunnel[0] + 5; i < shape.tunnel[1]; i += 11) lamps.push({ i, side: 1, offset: LAMP_ARM, inside: true, drop: 1.6 });

  /** Näköalapaikoissa puiden latvat jäävät tien tason alle, muualla osa kasvaa tien reunan yli. */
  const isOpen = (i) => within(i, [0.38, 0.51]) || Math.sin(i * 0.021) + 0.6 * Math.sin(i * 0.047 + 1) < 0.85;
  const views = samples.filter((_, i) => i % 4 === 0 && isOpen(i)).map(({ position }) => position);
  function tallestAt(x, z, ground) {
    let limit = Infinity;
    for (const position of views) {
      if (position.y < ground - 0.5 || position.y - 0.4 > limit || Math.abs(position.x - x) > 62) continue;
      const distance = Math.hypot(position.x - x, position.z - z);
      if (distance < 62) limit = Math.min(limit, position.y + 0.7 - (distance > 30 ? 0 : 0.8));
    }
    return limit - ground;
  }
  const isFree = (x, z, room) => {
    const near = locate(x, z, 24);
    if (!near) return true;
    const { position, right } = samples[near.index];
    const side = (x - position.x) * right.x + (z - position.z) * right.z < 0 ? -1 : 1;
    if (inTunnel(near.index)) return Math.abs(near.index - shape.tunnel[0]) > 3 && Math.abs(near.index - shape.tunnel[1]) > 3;
    return near.distance > sides[side][near.index].ledge + room;
  };

  const trees = [];
  const plant = (x, z, i, beyond) => {
    const y = surfaceAt(x, z);
    const height = Math.min(9 + random() * 9, tallestAt(x, z, y));
    if (height > 3.2) trees.push({ x, y: y - 0.25, z, index: i, beyond, height, width: 0.8 + random() * 0.4, turn: random() * 7, shade: random() });
  };
  for (let n = 0; n < TREES; n++) {
    const i = Math.floor(random() * count);
    const beyond = random() ** 1.5 * 62;
    const { x, z } = roadside(samples[i], random() < 0.5 ? -1 : 1, 12.4 + beyond);
    if (isFree(x, z, 1.3)) plant(x, z, i, beyond);
  }
  // Metsä jatkuu rinteillä kauemmas.
  for (let n = 0; n < FAR_TREES; n++) {
    const [x, z] = [-440 + random() * 850, -250 + random() * 590];
    if (!locate(x, z, 60)) plant(x, z, -1, 99);
  }

  // Heinää ja röyhyjä pientareen takana ja seinämien päällä
  const tufts = [];
  for (let n = 0; n < TUFTS; n++) {
    const i = Math.floor(random() * count);
    const side = random() < 0.5 ? -1 : 1;
    if (inTunnel(i)) continue;
    const { ledge, reach } = sides[side][i];
    const offset = ledge + 0.1 + random() ** 1.6 * Math.min(reach - ledge, 7);
    const { x, z } = roadside(samples[i], side, offset);
    const near = locate(x, z, offset);
    if (near && Math.abs(near.index - i) > 6) continue;
    tufts.push({ x, y: surfaceAt(x, z) - 0.06, z, index: i, height: 0.45 + random() * (random() < 0.3 ? 1.1 : 0.5), turn: random() * 7, shade: random() });
  }

  // Kalliosta on lohjennut kiviä seinämän juureen, ja luiskissa näkyy maakiviä. Omat satunnaisluvut pitävät muun ennallaan.
  const loose = createRandom(48);
  const stones = [];
  const addStone = (i, side, offset, size, sink) => {
    const { x, z } = roadside(samples[i], side, offset);
    stones.push({ x, y: (offset > sides[side][i].ledge ? surfaceAt(x, z) : samples[i].position.y) - size * sink, z, index: i, offset, turn: loose() * 7, scale: size, color: [0xffffff, 0xd8d2c6, 0xb4b2ac][Math.floor(loose() * 3)] });
  };
  for (const { side, first, length, lattice } of walls) {
    for (let n = 2; n < length - 2; n++) {
      const i = (first + n) % count;
      if (inTunnel(i) || lattice || sides[side][i].wall < 1.2 || Math.sin(i * 0.33) + Math.sin(i * 0.13 + 2) < 0.35) continue;
      for (let k = 0; k < 4; k++) {
        const size = 0.05 + loose() ** 3 * 0.24;
        addStone(i, side, Math.max(sides[side][i].foot - size * 0.5 - loose() ** 2 * 0.5, EDGE_OFFSET + size), size, 0.25);
      }
    }
  }
  for (let i = 0; i < count; i += 3) {
    for (const side of [-1, 1]) {
      const { ledge, reach } = sides[side][i];
      const offset = ledge + 0.5 + loose() * 4;
      const size = 0.2 + loose() ** 2.5 * 0.9;
      if (inTunnel(i) || offset > reach || Math.sin(i * 0.19 + side) < 0.1) continue;
      const { x, z } = roadside(samples[i], side, offset);
      const near = locate(x, z, offset);
      if (near && Math.abs(near.index - i) > 6) continue;
      addStone(i, side, offset, size, 0.45);
    }
  }

  return { shape, walls, rails, parapets, signs, props, lamps, trees, tufts, stones };
}
