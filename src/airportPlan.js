import { APRON, PARALLEL, PAVED, RUNWAY } from './airportRoom.js';
import { roundCorners } from './corners.js';
import { isOffRoad } from './props.js';
import { finderOf } from './proximity.js';
import { createRandom } from './random.js';

/** Keskilinja: mutkittelu kiitoradalla länteen, kääntöpaikka, rullaustie, asematason pujottelu ja rullaustie takaisin kynnykselle. */
export const AIRPORT_POINTS = roundCorners([
  [0, 0], [-44, 0, 74], [-96, -23, 62], [-172, 24, 62], [-252, -24, 64], [-334, 24, 64], [-412, -22, 60], [-486, 20, 60], [-552, -9, 60], // kiitorata
  [-640, -9, 54], [-640, 102, 54], // kääntöpaikka
  [-540, 102, 30], [-540, 172, 27], [-452, 172, 30],
  [-404, 256, 30], [-318, 256, 28], [-318, 160, 27], [-238, 160, 27], [-238, 238, 27], [-150, 274, 34], // hallien ja terminaalin edusta
  [-96, 190, 34], [-10, 190, 30], [34, 262, 30], [92, 226, 30],
  [92, 128, 40], [46, 74, 38], [80, 0, 34],
]);

const { sin, cos, PI, round, floor, hypot } = Math;

/** Lentokoneiden mitat: pituus ja kärkiväli (m). */
export const SPAN = { airliner: [37, 35], commuter: [25, 25.4], jet: [17, 16.8], light: [8.3, 11] };
/** Koneet: nokka osoittaa suuntaan (sin turn, cos turn). livery on lentoyhtiö. */
const PLANES = [
  { kind: 'airliner', x: -278, z: 224, turn: PI, livery: 0 },
  { kind: 'airliner', x: -190, z: 299, turn: 0, livery: 1 }, { kind: 'airliner', x: -148, z: 299, turn: 0, livery: 0 }, { kind: 'airliner', x: -106, z: 299, turn: 0, livery: 2 },
  { kind: 'commuter', x: -199, z: 205, turn: 2.55, livery: 2 }, { kind: 'commuter', x: -140, z: 176, turn: 2.75, livery: 1 }, { kind: 'commuter', x: -366, z: 309, turn: PI, livery: 2 },
  { kind: 'jet', x: -58, z: 224, turn: -2.6, livery: 0 }, { kind: 'jet', x: -34, z: 252, turn: -2.6, livery: 1 }, { kind: 'jet', x: -308, z: 304, turn: PI, livery: 2 },
  ...Array.from({ length: 7 }, (_, n) => ({ kind: 'light', x: -434 + n * 14.4, z: 150 + (n % 2) * 1.2, turn: 0.35 + (n % 3) * 0.04, livery: n % 3 })),
  ...Array.from({ length: 4 }, (_, n) => ({ kind: 'light', x: -392 + n * 14.4, z: 178 + (n % 2), turn: 0.3 + (n % 3) * 0.05, livery: (n + 1) % 3 })),
];
export const HANGAR = { width: 46, depth: 44, eave: 7.4, rise: 6.6, door: 36, clear: 9.6 };
/** Ovi osoittaa pohjoiseen. open: avoimen oviaukon väli hallin keskeltä mitattuna (m). */
const HANGARS = [
  { x: -474, tone: 0, open: [0, 0] }, { x: -420, tone: 1, open: [-6, 12] }, { x: -366, tone: 0, open: [-18, 18] }, { x: -312, tone: 1, open: [-8, 18] },
].map((hangar, n) => ({ ...hangar, z: 288 + HANGAR.depth / 2, turn: PI, number: n + 1 }));
export const TERMINAL = { x: -148, z: 336, turn: PI, width: 144, depth: 30, height: 12 };
export const TOWER = { x: 26, z: 146, turn: 0, height: 34 };
export const FIRE_STATION = { x: -26, z: 146, turn: 0, width: 38, depth: 15, height: 6.6 };

/** Huoltokalusto: [malli, x, z, turn]. */
const VEHICLES = [
  ['fuel', -262, 226, PI], ['tug', -290, 200.5, 1.2], ['cart', -293.4, 199.3, 1.25], ['cart', -296.8, 198.2, 1.2], ['stairs', -270.8, 211.5, -PI / 2],
  ['pushback', -278, 199.5, 0], ['power', -286.5, 208, 0.4], ['loader', -284.6, 231, PI / 2],
  ['fuel', -174, 292, 0.1], ['tug', -126, 294, 2.9], ['cart', -126.9, 297.5, 2.9], ['cart', -127.7, 301, 2.9], ['cart', -128.5, 304.5, 2.9],
  ['loader', -197.2, 306, PI / 2], ['loader', -155.2, 306, PI / 2], ['power', -168, 314, 0], ['bus', -84, 310, 1.1], ['bus', -76, 297, 1.0],
  ['stairs', -207, 192, 2.6], ['fuel', -165, 194, 1.0], ['tug', -121, 170, -0.8], ['cart', -118.4, 167.5, -0.8], ['power', -131, 163, 0.3], ['van', -178, 156, 1.9],
  ['fuel', -72, 252, 0.6], ['van', -14, 226, 2.4], ['pushback', -20, 270, 0.4], ['tug', -46, 274, 1.4], ['cart', -49.5, 274.6, 1.4], ['stairs', -8, 284, 1.2],
  ['fuel', -340, 208, 0.2], ['van', -446, 145, 0.5], ['van', -336, 276, 1.2], ['tug', -394, 281, 1.5], ['cart', -397.6, 280.8, 1.55], ['pushback', -444, 282, 1.4],
  ['fire', -36, 133.5, PI], ['fire', -26, 133.5, PI], ['van', 6, 133, 1.6], ['van', 42, 160, 0.2], ['van', 47.5, 160, 0.2],
];
const SIZE = { fuel: [2.6, 9.4], tug: [1.6, 3.2], cart: [1.7, 3.2], stairs: [2.4, 8.2], pushback: [2.6, 5.6], power: [1.8, 3.2], loader: [2.2, 8], bus: [3, 13.2], van: [2, 4.8], fire: [3, 10.6] };
/** Valonheitinmastot asematason reunoilla. aim on suunta, johon heittimet osoittavat. */
const MASTS = [
  [-447, 279, PI], [-393, 283.5, PI], [-339, 283.5, PI], [-292, 279, PI], [-234, 296, 2.2], [-216, 312, PI], [-169, 318, PI], [-127, 318, PI], [-72, 314, 2.4], [-20, 300, 2.2],
  [-296, 184, PI / 4], [-256, 184, -PI / 4], [-428, 170, 0.9], [-346, 165, 0], [-220, 173, 0.6], [-172, 160, 0], [-112, 150, 0], [-66, 208, PI / 2], [-6, 214, 0.4], [-48, 128, 0], [54, 178, 0.6],
];
/** Rullausteiden opasteet: [x, z, turn, kuvan numero]. */
const SIGNS = [
  [-120, 37, PI / 2, 0], [-540, 38, PI / 2, 1], [118, 38, PI, 2], [58, 38, PI, 0], [-575, 84, PI / 2, 3], [-512, 120, 0, 4], [-496, 156, PI / 2, 5],
  [72, 116, 0, 6], [22, 96 + 20, PI / 2, 3], [-560, 196, 0, 7], [112, 200, PI, 6], [112, 246, PI, 4], [-420, -38, PI / 2, 1], [-230, -38, PI / 2, 0],
];

/** Radan reunan yksiköt: este joka seisoo ajettavan alueen rajalla. Välit on mitattu reunaa pitkin, joten rivissä ei ole aukkoja. */
export const UNIT = { low: 2.4, water: 1.64, tyres: 1.04, block: 2.5 };
function planEdges({ samples, room }) {
  const count = samples.length;
  const units = [];
  for (const side of [-1, 1]) {
    const point = (i) => {
      const { position, right } = samples[((i % count) + count) % count];
      const off = side * (room.edgeAt(side, ((i % count) + count) % count) + 0.28);
      return [position.x + right.x * off, position.z + right.z * off];
    };
    let left = 0; // matka seuraavan yksikön keskikohtaan
    let half = 0;
    let order = 0;
    for (let i = 0; i < count; i++) {
      const [[ax, az], [bx, bz]] = [point(i), point(i + 1)];
      const length = hypot(bx - ax, bz - az);
      while (left < length) {
        const t = left / length;
        const kind = room.kindAt(side, i);
        units.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, turn: Math.atan2(bx - ax, bz - az), kind, side, i, order: order++ });
        half = UNIT[kind] / 2;
        // Seuraavan yksikön laji luetaan sen omasta kohdasta, joten lajien rajalla väli on kummankin puolikkaan summa.
        left += half + UNIT[room.kindAt(side, (i + 1) % count)] / 2;
      }
      left -= length;
    }
  }
  return units;
}

/** Nuolitaulut mutkien ulkoreunassa heti esteiden takana. */
function planChevrons({ samples, room }) {
  const count = samples.length;
  return room.turns.filter(({ angle }) => angle > 0.8).flatMap(({ from, to, way }) => {
    const long = (to - from + count) % count;
    const most = Math.max(round((long * 1.2) / 11), 3);
    return Array.from({ length: most }, (_, n) => {
      const i = (from + round(((n + 0.7) / most) * long)) % count;
      const { position, right, tangent } = samples[i];
      const off = -way * (room.edgeAt(-way, i) + 1.5);
      // Taulu katsoo tulevaa autoa kohti ja hieman radalle.
      const [fx, fz] = [-tangent.x * 0.8 + right.x * way * 0.6, -tangent.z * 0.8 + right.z * way * 0.6];
      return { x: position.x + right.x * off, z: position.z + right.z * off, turn: Math.atan2(fx, fz), way };
    });
  });
}

/** Kentän valot: { x, y, z, color, size, power, pool, blink, body }. pool on valon säde maassa ja body valaisimen malli. */
const AMBER = 0xff9a2c;
const WARM = 0xffb550;
const BLUE = 0x3a68ff;
const GREEN = 0x28ff7a;
const RED = 0xff2a12;
const WHITE = 0xfff1d6;
function planLights({ samples, room }, edges, random) {
  const count = samples.length;
  const lights = [];
  const add = (x, z, light) => lights.push({ x, z, y: 0.36, size: 1.6, power: 1, pool: 0, ...light });
  const locate = finderOf(samples);
  const onTrack = (x, z) => {
    const near = locate(x, z, 60);
    return near !== null && near.distance < room.edgeAt(1, near.index) + 1;
  };
  const { east, west, half, threshold } = RUNWAY;

  // Kiitoradan reunat, keskilinja ja kosketuskohdan juovat
  for (let x = threshold; x > west; x -= 15) {
    const color = x < west + 200 ? AMBER : WARM;
    for (const side of [-1, 1]) if (!onTrack(x, side * (half + 1.2))) add(x, side * (half + 1.2), { color, size: 2.5, power: 1.3, pool: 6.5, body: 'edge' });
  }
  for (let x = threshold - 8; x > west + 4; x -= 11) add(x, 0, { y: 0.09, color: x < west + 150 ? RED : WHITE, size: 1.25, power: 1.1, pool: 2.6, body: 'inset' });
  for (let x = threshold - 24; x > threshold - 420; x -= 15) {
    for (const side of [-1, 1]) for (const z of [10.4, 13.4]) add(x, side * z, { y: 0.09, color: WHITE, size: 1.05, power: 0.95, pool: 2.4, body: 'inset' });
  }
  // Kynnys on lähestyjälle vihreä ja kiitoradan pää punainen.
  for (let z = -half; z <= half; z += 2.5) {
    if (Math.abs(z) > 0.1) add(threshold + 3, z, { y: 0.1, color: GREEN, size: 1.15, pool: 3, body: 'inset' });
    if (!onTrack(west - 2, z)) add(west - 2, z, { color: RED, size: 1.6, power: 1.2, pool: 3, body: 'edge' });
  }
  for (const side of [-1, 1]) for (let n = 0; n < 5; n++) add(threshold + 3, side * (half + 3 + n * 2.4), { color: GREEN, size: 1.6, pool: 3, body: 'edge' });
  // Lähestymisvalot: kentän ulkopuolella telineiden päällä, päällysteellä upotettuina
  for (const [from, way] of [[threshold + 30, 1], [west - 30, -1]]) {
    for (let n = 0; n < 15; n++) {
      const x = from + way * n * 30;
      const raised = x > east + 6 || x < west - 6;
      const y = raised ? 1.5 + 0.02 * Math.abs(x - from) : 0.1;
      if (!raised && onTrack(x, 0)) continue;
      const wide = n === 9 ? 6 : 1;
      for (let k = -2 * wide; k <= 2 * wide; k++) add(x, k * 1.4, { y, color: WHITE, size: raised ? 3 : 1.4, power: raised ? 1.5 : 1, pool: raised ? 0 : 2.4, body: raised ? 'raised' : 'inset' });
      if (raised && n < 9) for (const side of [-1, 1]) for (let k = 0; k < 3; k++) add(x, side * (9 + k * 1.4), { y, color: RED, size: 2, power: 1.1, body: 'raised' });
    }
  }
  // Liukukulmavalot kosketuskohdan vieressä: kaksi valkoista ja kaksi punaista
  for (let n = 0; n < 4; n++) add(threshold - 95, half + 14 + n * 6, { y: 0.8, color: n < 2 ? RED : WHITE, size: 2.6, power: 1.5, pool: 4, body: 'papi' });

  // Radan reuna: kiitoradalla keltainen, muualla sininen valo esteen päällä
  for (const { x, z, side, i, kind, order } of edges) {
    if (order % Math.max(round(4.8 / UNIT[kind]), 1)) continue;
    const { right } = samples[i];
    const yellow = room.zoneAt(i) === 'runway' || room.zoneAt(i) === 'pad';
    add(x + right.x * side * 0.05, z + right.z * side * 0.05, { y: { low: 0.52, water: 0.98, tyres: 0.98, block: 0.94 }[kind], color: yellow ? AMBER : BLUE, size: yellow ? 1.2 : 1.05, power: yellow ? 1 : 1.15, pool: yellow ? 4.2 : 4.6, body: 'marker', inward: [-right.x * side, -right.z * side] });
  }
  // Rullaustien siniset reunavalot ja vihreä keskilinja radan ulkopuolellakin
  for (let x = PARALLEL.west + 60; x < PARALLEL.east; x += 13) {
    for (const side of [-1, 1]) if (!onTrack(x, PARALLEL.z + side * 9.4)) add(x, PARALLEL.z + side * 9.4, { color: BLUE, size: 1.3, power: 1.2, pool: 4.5, body: 'taxi' });
    if (!onTrack(x, PARALLEL.z)) add(x, PARALLEL.z, { y: 0.09, color: GREEN, size: 0.8, power: 0.8, pool: 1.8, body: 'inset' });
  }
  for (let i = 0; i < count; i += 9) {
    const { position, right } = samples[i];
    if (room.zoneAt(i) === 'taxi') add(position.x + right.x * 0.01, position.z, { y: 0.09, color: GREEN, size: 0.75, power: 0.75, pool: 1.8, body: 'inset' });
  }
  for (let x = APRON.left + 8; x < APRON.right; x += 14) if (!onTrack(x, APRON.top - 1.5)) add(x, APRON.top - 1.5, { color: BLUE, size: 1.3, power: 1.2, pool: 4.5, body: 'taxi' });
  // Kaukaiset pihat ja mastot metsän takana
  for (let n = 0; n < 46; n++) {
    const angle = random() * PI * 2;
    const far = 620 + random() * 260;
    const mast = n % 9 === 0;
    add(-300 + cos(angle) * far * 1.15, 60 + sin(angle) * far * 0.8, { y: mast ? 52 : 11 + random() * 9, color: mast ? RED : n % 4 ? 0xffa850 : 0xdfe8ff, size: 3, power: 0.9 + random() * 0.6 });
  }
  return lights;
}

/** Matala metsänreuna kentän ympärillä: { x, z, height, turn, shade }. */
function planTrees(random) {
  const trees = [];
  const [left, right, top, bottom] = [-1240, 560, -250, 520];
  const row = (from, to, place) => {
    for (let at = from; at < to; at += 1.5 + random() * 1.7) {
      const deep = random() ** 1.4 * 46;
      const [x, z] = place(at, deep + 14 * sin(at * 0.013) + 6 * sin(at * 0.047));
      trees.push({ x, z, height: (6 + random() ** 3 * 9) * (0.9 + 0.2 * sin(at * 0.021)), turn: random() * PI, shade: random(), wide: 1.15 + random() * 0.8 });
    }
  };
  row(left, right, (at, deep) => [at, top - deep]);
  row(left, right, (at, deep) => [at, bottom + deep]);
  row(top, bottom, (at, deep) => [left - deep, at]);
  row(top, bottom, (at, deep) => [right + deep, at]);
  return trees;
}

/** Heinätuppaat ja pensaat nurmella lähellä rataa. */
function planTufts({ samples, room }, random) {
  const tufts = [];
  const locate = finderOf(samples);
  const paved = (x, z) => (z < RUNWAY.half + 1.5 && z > -RUNWAY.half - 1.5 && x < RUNWAY.east + 1 && x > RUNWAY.west - 1)
    || (Math.abs(z - PARALLEL.z) < PARALLEL.half + 1.2 && x > PARALLEL.west && x < PARALLEL.east) || (x > APRON.left - 1 && x < APRON.right + 1 && z > APRON.top - 1 && z < APRON.bottom);
  samples.forEach(({ position, right }, i) => {
    for (const side of [-1, 1]) {
      const zone = room.zoneAt(i);
      for (let n = 0; n < (zone === 'taxi' || zone === 'pad' ? 3 : 1); n++) {
        const off = (zone === 'pad' ? PAVED.pad : room.edgeAt(side, i)) + 0.9 + random() ** 1.7 * 26;
        const [x, z] = [position.x + right.x * side * off + random(), position.z + right.z * side * off + random()];
        const near = locate(x, z, 60);
        if (paved(x, z) || (near && near.distance < (room.zoneAt(near.index) === 'pad' ? 17 : room.edgeAt(side, near.index) + 0.8))) continue;
        tufts.push({ x, z, height: 0.22 + random() ** 2 * 0.5, turn: random() * PI, shade: random() });
      }
    }
  });
  return tufts;
}

/** Lentokentän esineiden paikat. */
export function planAirport(track, random = createRandom(63)) {
  const { samples } = track;
  const edges = planEdges(track);
  return {
    planes: PLANES,
    hangars: HANGARS,
    vehicles: VEHICLES.map(([kind, x, z, turn]) => ({ kind, x, z, turn, size: SIZE[kind] })),
    masts: MASTS.map(([x, z, turn]) => ({ x, z, turn })).filter((mast) => isOffRoad(samples, mast, 1.4, 1.4, 11.8)),
    signs: SIGNS.map(([x, z, turn, image]) => ({ x, z, turn, image })).filter((sign) => isOffRoad(samples, sign, 1, 4, 13)),
    socks: [{ x: -70, z: -52, turn: 0.6 }, { x: -520, z: 60, turn: 0.6 }],
    edges,
    chevrons: planChevrons(track),
    lights: planLights(track, edges, random),
    trees: planTrees(random),
    tufts: planTufts(track, random),
  };
}
