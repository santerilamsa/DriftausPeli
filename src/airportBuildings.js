import * as THREE from 'three';
import { block, finish, loft, rod, turned } from './airportAircraft.js';
import { CLAD, pressed } from './airportModels.js';
import { FIRE_STATION, HANGAR, TERMINAL, TOWER } from './airportPlan.js';

const { sin, cos, PI, sqrt } = Math;
const range = (count, each) => Array.from({ length: count }, (_, n) => each(n));
const DARK = 0x23262a;
const STEEL = 0x82878c;
const GLASS = 0x0d1318;
const CONCRETE = 0x9d9a92;

/** Lentokonehallin kaarikatto: korkeus sivusiirtymällä x. */
const { width: WIDE, depth: DEEP, eave: EAVE, rise: RISE, door: DOOR, clear: CLEAR } = HANGAR;
const RADIUS = (WIDE ** 2 / 4 + RISE ** 2) / (2 * RISE);
export const roofAt = (x) => EAVE + RISE - RADIUS + sqrt(Math.max(RADIUS ** 2 - x ** 2, 0));
const arch = (z, lift = 0, half = WIDE / 2, steps = 32) => range(steps + 1, (n) => {
  const x = -half + (n / steps) * half * 2;
  return [x, roofAt(Math.min(Math.abs(x), WIDE / 2)) + lift, z];
});

/**
 * Lentokonehalli, jonka ovi on suunnassa +z. open on avoimen oviaukon väli. Avoimesta ovesta näkyy sisätila:
 * lattia, kattoristikot, takaseinä ja loisteputket.
 */
export function hangar({ open: [from, to], tone }, lit) {
  const front = DEEP / 2;
  const [wall, trim] = tone ? [0xa9b2b6, 0x2f5a78] : [0xb8b3a4, 0x5c2f28];
  const face = new THREE.Shape([[-WIDE / 2, 0], ...arch(0).map(([x, y]) => [x, y]), [WIDE / 2, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  face.holes.push(new THREE.Path([[-DOOR / 2, 0], [-DOOR / 2, CLEAR], [DOOR / 2, CLEAR], [DOOR / 2, 0]].map(([x, y]) => new THREE.Vector2(x, y))));
  const gable = (z, shape, options) => finish(new THREE.ShapeGeometry(shape).translate(0, 0, z), options);
  const back = new THREE.Shape([[-WIDE / 2, 0], ...arch(0).map(([x, y]) => [x, y]), [WIDE / 2, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const opened = to > from;
  const leaf = DOOR / 6;
  const leaves = range(6, (n) => -DOOR / 2 + leaf * (n + 0.5));
  const inside = { glow: 0xffe2b4, power: lit * 0.17 };
  const parts = [
    gable(front, face, { color: wall, sheet: CLAD.ribs }), gable(-front, back, { color: wall, sheet: CLAD.ribs }).rotateY(PI),
    // Sivuseinät, betonisokkeli ja katto räystäineen
    ...[-1, 1].flatMap((side) => [
      loft([-front, front].map((z) => [[side * WIDE / 2, 0.9, z], [side * WIDE / 2, EAVE, z]]), { color: wall, close: false, sheet: CLAD.ribs, facing: [side, 0, 0] }),
      block([0.3, 0.9, DEEP], [side * (WIDE / 2 - 0.05), 0.45, 0], CONCRETE, { sheet: CLAD.concrete }), block([0.34, 0.26, DEEP + 0.9], [side * (WIDE / 2 + 0.2), EAVE - 0.06, 0], trim), // räystäskouru
      ...[-front + 1, -4, front - 1].map((z) => rod([side * (WIDE / 2 + 0.16), 0.3, z], [side * (WIDE / 2 + 0.16), EAVE - 0.1, z], 0.07, trim)),
      ...range(7, (n) => block([0.06, 1.1, 3.4], [side * (WIDE / 2 + 0.02), 5.6, -front + 5 + n * 5.6], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (opened ? 0.5 : 0.06) })),
    ]),
    loft([-front - 0.45, front + 0.45].map((z) => arch(z, 0.34, WIDE / 2 + 0.25)), { color: 0xa3a8aa, close: false, sheet: CLAD.roof, facing: [0, 1, 0] }),
    ...[-1, 1].map((way) => loft([0, 1].map((k) => arch(way * (front + 0.45), k ? 0.36 : -0.12, WIDE / 2 + 0.25)), { color: trim, close: false, facing: [0, 0, way] })),
    loft([front + 0.45, front].map((z) => arch(z, -0.12, WIDE / 2 + 0.25)), { color: 0x4c5054, close: false, facing: [0, -1, 0] }),
    ...range(4, (n) => turned([[0, 0.42], [0.55, 0.42], [0.6, 0.62], [0.9, 0.62], [1.05, 0.1]], [0, roofAt(0) + 0.3, -15 + n * 10], 0x8f9497, { axis: 'y', sides: 14 })),
    // Oven kehys ja kiskot
    block([DOOR + 1, 0.5, 0.5], [0, CLEAR + 0.2, front + 0.18], trim), ...[-1, 1].map((side) => block([0.5, CLEAR, 0.5], [side * (DOOR / 2 + 0.2), CLEAR / 2, front + 0.18], trim)), block([DOOR + 8, 0.06, 0.7], [0, 0.03, front + 0.1], DARK),
    ...[-1, 1].flatMap((side) => [block([1.1, 2.2, 0.08], [side * 20.6, 1.12, front + 0.06], 0x5e666b), block([0.4, 0.14, 0.4], [side * 20.6, 2.65, front + 0.24], DARK), block([0.3, 0.05, 0.3], [side * 20.6, 2.56, front + 0.26], 0xe8e4d8, { glow: 0xffd9a0, power: lit * 4 })]),
    ...[-15, -5, 5, 15].flatMap((x) => [rod([x, CLEAR + 0.7, front], [x, CLEAR + 0.95, front + 0.9], 0.04, DARK), block([0.7, 0.16, 0.42], [x, CLEAR + 0.92, front + 1.0], DARK, { rx: 0.5 }), block([0.6, 0.04, 0.34], [x, CLEAR + 0.83, front + 1.03], 0xe8e4d8, { rx: 0.5, glow: 0xfff0d8, power: lit * 5 })]),
  ];
  // Ovilehdet: avoimen kohdan lehdet on työnnetty viereisten taakse.
  let stacked = 0;
  leaves.forEach((x, n) => {
    const gone = x > from && x < to;
    const place = gone ? (x < (from + to) / 2 ? Math.max(from, -DOOR / 2) - leaf / 2 + 0.25 * (stacked++ % 3) : Math.min(to, DOOR / 2) + leaf / 2 - 0.25 * (stacked++ % 3)) : x;
    const z = front + (gone ? -0.5 - 0.2 * (stacked % 3) : n % 2 ? 0.02 : -0.2);
    if (gone && Math.abs(place) > DOOR / 2) return;
    parts.push(
      block([leaf - 0.04, CLEAR, 0.12], [place, CLEAR / 2, z], tone ? 0xc3c9cb : 0xcac5b6, { sheet: CLAD.ribs }), ...[0.35, 3.2, 6.3, CLEAR - 0.2].map((y) => block([leaf - 0.02, 0.2, 0.18], [place, y, z], trim)),
      ...[-1, 1].map((side) => block([0.16, CLEAR, 0.18], [place + side * (leaf / 2 - 0.09), CLEAR / 2, z], trim)), ...range(3, (k) => block([1.35, 0.95, 0.15], [place - 1.65 + k * 1.65, 7.25, z], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (opened ? 0.5 : 0.08) })),
    );
  });
  if (!opened) return parts;
  parts.push(
    finish(new THREE.PlaneGeometry(WIDE - 0.4, DEEP - 0.3).rotateX(-PI / 2).translate(0, 0.045, 0), { color: 0x8a8d8c, sheet: CLAD.concrete, glow: 0xffe2b4, power: lit * 0.13 }),
    gable(-front + 0.4, back, { color: 0xb5b7b2, sheet: CLAD.ribs, ...inside }), loft([-front + 0.3, front - 0.2].map((z) => arch(z, -0.05)), { color: 0x8c9090, close: false, sheet: CLAD.roof, facing: [0, -1, 0], glow: 0xffe2b4, power: lit * 0.07 }),
    ...[-1, 1].map((side) => loft([-front + 0.3, front - 0.2].map((z) => [[side * (WIDE / 2 - 0.2), 0, z], [side * (WIDE / 2 - 0.2), EAVE, z]]), { color: 0xa9aca8, close: false, sheet: CLAD.ribs, facing: [-side, 0, 0], ...inside })),
    // Kattoristikot, loisteputket ja seinustan kaapit
    ...[-15, -6, 3, 12, 19].flatMap((z) => {
      const nodes = range(13, (n) => -21 + n * 3.5);
      return nodes.slice(0, -1).flatMap((x, n) => [rod([x, roofAt(x) - 0.3, z], [x + 3.5, roofAt(x + 3.5) - 0.3, z], 0.07, 0xc9cbc6, 5), rod([x, roofAt(x) - 1.35, z], [x + 3.5, roofAt(x + 3.5) - 1.35, z], 0.07, 0xc9cbc6, 5), rod([x, roofAt(x) - (n % 2 ? 0.3 : 1.35), z], [x + 3.5, roofAt(x + 3.5) - (n % 2 ? 1.35 : 0.3), z], 0.045, 0xc9cbc6, 5)]);
    }),
    ...[-14, -5, 5, 14].flatMap((x) => [-17, -9, 0, 9, 17].map((z) => block([0.4, 0.1, 3.6], [x, roofAt(x) - 1.6, z], 0xeceae2, { glow: 0xfff2da, power: 0.5 + lit * 5 }))),
    ...range(6, (n) => block([1.6, 1.9 + (n % 3) * 0.3, 0.7], [-19 + n * 2.1, 1, -front + 0.9], [0x3b5a74, 0x8c3a2a, 0x59605f][n % 3], inside)), block([5, 0.9, 1], [11, 0.5, -front + 1.2], 0x6e5a42, inside),
  );
  return parts;
}

/** Terminaali: lasijulkisivu +z, sen edessä pilarit ja katos. Lasin takana palavat sisätilan valot (CLAD.facade). */
export function terminal(lit) {
  const { width, depth, height } = TERMINAL;
  const front = depth / 2;
  const bays = Math.round(width / 4);
  const at = (n) => -width / 2 + (n / bays) * width;
  return [
    block([width, height - 1, depth - 1.4], [0, (height - 1) / 2, -0.7], 0xb9b6ac, { sheet: CLAD.concrete }),
    finish(new THREE.PlaneGeometry(width - 1.2, height - 2.1).translate(0, height / 2 + 0.15, front - 0.62), { color: 0x141c22, sheet: CLAD.facade }),
    ...range(bays + 1, (n) => block([0.12, height - 1.4, 0.26], [at(n) * 0.99, height / 2, front - 0.5], 0xd7dadb)), ...[1.1, 4.55, 5.2, 8.1, height - 1].map((y) => block([width - 1, y === 5.2 || y === 4.55 ? 0.3 : 0.12, 0.22], [0, y, front - 0.52], 0xd7dadb)),
    // Katto kohoaa kevyesti kentälle päin, ja räystään alla on puuverhous.
    loft([[-depth / 2 - 0.6, height - 0.9], [front + 4.6, height + 0.9]].map(([z, y]) => [[-width / 2 - 1.4, y, z], [width / 2 + 1.4, y, z], [width / 2 + 1.4, y + 0.55, z], [-width / 2 - 1.4, y + 0.55, z]]), { color: 0xd2d5d6, caps: true }),
    block([width + 2.6, 0.06, 5], [0, height + 0.42, front + 2.1], 0x8a6238, { rx: -0.051 }), ...range(Math.floor(bays / 2) + 1, (n) => rod([at(n * 2) * 0.985, 0, front + 3.2], [at(n * 2) * 0.985, height + 0.5, front + 3.2], 0.16, 0xcfd2d3, 12)),
    ...range(Math.floor(bays / 2), (n) => block([1.1, 0.04, 0.24], [at(n * 2 + 1) * 0.985, height + 0.34, front + 2.4], 0xf0ece0, { glow: 0xffe6c0, power: lit * 4 })),
    // Matala huoltokerros ja sen ovet
    ...range(12, (n) => block([3.0, 3.1, 0.1], [-width / 2 + 9 + n * 11.6, 1.75, front - 0.42], n % 3 ? 0x5d6a72 : 0x8c9294, { sheet: CLAD.ribs })),
    ...range(7, (n) => [block([5.2, 1.9, 3.4], [-54 + n * 18, height + 1.0, -5], 0xa4a9ab, { sheet: CLAD.ribs }), turned([[0, 0.8], [0.4, 0.8], [0.42, 0.1]], [-55.2 + n * 18, height + 1.95, -5], DARK, { axis: 'y', sides: 16 }), turned([[0, 0.8], [0.4, 0.8], [0.42, 0.1]], [-52.8 + n * 18, height + 1.95, -5], DARK, { axis: 'y', sides: 16 })]).flat(),
    ...[-1, 1].flatMap((side) => range(6, (n) => block([0.1, 2.2, 3], [side * (width / 2 + 0.02), 6.4, -11 + n * 4.2], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (n % 2 ? 0.7 : 0.2) }))),
  ];
}

/** Matkustajasilta terminaalista koneen ovelle: pisteet [x, y, z] kentän koordinaateissa. */
export function jetBridge([ax, ay, az], [bx, by, bz], lit) {
  const [dx, dz] = [bx - ax, bz - az];
  const length = Math.hypot(dx, dz);
  const turn = Math.atan2(dx, dz);
  const tunnel = (from, to, half, tall) => {
    const ring = (t) => {
      const y = ay + (by - ay) * t;
      return [[-half, y - 0.1], [half, y - 0.1], [half, y + tall], [half * 0.86, y + tall + 0.14], [-half * 0.86, y + tall + 0.14], [-half, y + tall]].map(([x, up]) => [x, up, t * length]);
    };
    return [loft([ring(from), ring(to)], { color: 0xc8cccd, caps: true, sheet: CLAD.ribs }), ...[-1, 1].map((side) => loft([from + 0.03, to - 0.03].map((t) => {
      const y = ay + (by - ay) * t;
      return [[side * (half + 0.015), y + 1.05, t * length], [side * (half + 0.015), y + 1.85, t * length]];
    }), { color: GLASS, close: false, sheet: CLAD.glass, facing: [side, 0, 0], glow: 0xffe0b0, power: lit * 0.8 }))];
  };
  const parts = [
    ...tunnel(0.06, 0.6, 1.5, 2.5), ...tunnel(0.52, 0.94, 1.34, 2.3),
    turned([[-0.15, 2.1], [2.9, 2.1], [3.05, 1.7]], [0, ay, 0], 0xb9bec0, { axis: 'y', sides: 20, sheet: CLAD.ribs }), turned([[0, 0.55], [ay, 0.5]], [0, 0, 0], CONCRETE, { axis: 'y', sides: 14, sheet: CLAD.concrete }),
    turned([[-0.2, 1.75], [2.45, 1.75], [2.6, 1.3]], [0, by, length - 0.7], 0x5b6166, { axis: 'y', sides: 18 }), block([2.5, 2.4, 0.9], [0, by + 1.1, length + 0.55], 0x24272a),
    // Kantojalat ja ajopyörät
    ...[-1.15, 1.15].map((x) => rod([x, 0.7, length * 0.74], [x, ay + (by - ay) * 0.74, length * 0.74], 0.14, 0xcf9a1a, 10)), block([3, 0.3, 0.5], [0, 0.75, length * 0.74], 0xcf9a1a), ...[-1.3, 1.3].map((x) => turned([[-0.16, 0.44], [-0.1, 0.5], [0.1, 0.5], [0.16, 0.44]], [x, 0.5, length * 0.74], 0x17181a, { axis: 'x', sides: 16, caps: true })),
  ];
  return parts.map((part) => part.rotateY(turn).translate(ax, 0, az));
}

/** Lennonjohtotorni: kapeneva betonivarsi, ulkoneva lasinen lennonjohto ja antennit. */
export function controlTower(lit) {
  const top = TOWER.height;
  const ring = (y, radius, sides = 8, twist = PI / 8) => range(sides, (n) => [sin((n / sides) * PI * 2 + twist) * radius, y, cos((n / sides) * PI * 2 + twist) * radius]);
  // Kulmikkaat pinnat: jokainen sivu on oma osansa, jotta särmät pysyvät terävinä.
  const faceted = (rings, options) => range(rings[0].length, (n) => {
    const next = (n + 1) % rings[0].length;
    const middle = rings[0][n].map((value, k) => value + rings[0][next][k]);
    return loft(rings.map((points) => [points[n], points[next]]), { close: false, facing: [middle[0], 0.001, middle[2]], ...options });
  });
  const cabTop = top + 4.1;
  return [
    ...faceted([ring(0, 3.6), ring(6, 3.1), ring(top - 5, 2.7)], { color: 0xb5b2a9, sheet: CLAD.concrete }), ...faceted([ring(top - 5, 2.7), ring(top - 1.6, 5.0), ring(top, 5.0)], { color: 0xd0d2d1, sheet: CLAD.ribs }),
    ...range(8, (n) => block([0.7, 1.4, 0.1], [0, 5 + n * 3.2, 3.02 - n * 0.045], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (n % 3 ? 0.35 : 1) })),
    // Kävelytaso kaiteineen
    finish(new THREE.CylinderGeometry(6.3, 6.3, 0.3, 8, 1).rotateY(PI / 8).translate(0, top, 0), { color: 0x7b8085 }), ...[0.55, 1.1].flatMap((up) => ring(top + up, 6.2).map((point, n, all) => rod(point, all[(n + 1) % 8], 0.03, STEEL, 5))), ...ring(top, 6.2, 24).map(([x, y, z]) => rod([x * 0.97, y, z * 0.97], [x * 0.97, y + 1.1, z * 0.97], 0.022, STEEL, 5)),
    // Lennonjohdon ulospäin kallistetut ikkunat
    ...faceted([ring(top + 0.15, 4.4), ring(top + 1.1, 4.62)], { color: 0xc8cbcb }), ...faceted([ring(top + 1.1, 4.62), ring(cabTop - 0.5, 5.45)], { color: 0x16242a, sheet: CLAD.glass, glow: 0x6fb0a0, power: lit * 0.2 }), ...ring(top + 1.1, 4.64).map((point, n) => rod(point, ring(cabTop - 0.5, 5.47)[n], 0.09, 0x3a3f44, 6)),
    finish(new THREE.CylinderGeometry(6.1, 5.8, 0.6, 8, 1).rotateY(PI / 8).translate(0, cabTop - 0.2, 0), { color: 0xd8dada }), finish(new THREE.CylinderGeometry(2.6, 3.0, 1.2, 8, 1).rotateY(PI / 8).translate(0, cabTop + 0.7, 0), { color: 0xa9aeb0, sheet: CLAD.ribs }),
    rod([0.8, cabTop + 1, 0], [0.8, cabTop + 6.5, 0], 0.05, 0xd8400e), rod([-0.9, cabTop + 1, 0.6], [-0.9, cabTop + 4.6, 0.6], 0.035, STEEL), rod([-0.2, cabTop + 1, -1], [-0.2, cabTop + 3.6, -1], 0.035, STEEL),
    turned([[0, 0.7], [0.5, 0.75], [0.9, 0.5], [1.05, 0.05]], [-1.4, cabTop + 1.3, -0.6], 0xe6e8e6, { axis: 'y', sides: 16 }), block([3.0, 0.7, 0.14], [1.0, cabTop + 2.2, 1.4], 0xd8dada, { ry: 0.5, rx: -0.2 }), rod([1, cabTop + 1.2, 1.4], [1, cabTop + 2, 1.4], 0.1, STEEL),
    // Matala tornin juuri
    block([15, 4.2, 9], [0, 2.1, -4], 0xb9b6ac, { sheet: CLAD.concrete }), block([15.6, 0.4, 9.6], [0, 4.35, -4], 0x4a4f54), ...range(5, (n) => block([1.9, 1.3, 0.1], [-5.6 + n * 2.8, 2.5, 0.52], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (n % 2 ? 0.9 : 0.2) })),
  ];
}

/** Pelastusasema: neljä nosto-ovea +z-seinällä. */
export function fireStation(lit) {
  const { width, depth, height } = FIRE_STATION;
  const front = depth / 2;
  return [
    block([width, height, depth], [0, height / 2, 0], 0x8a4434, { sheet: CLAD.concrete }), block([width + 0.7, 0.5, depth + 0.7], [0, height + 0.15, 0], 0x3f4448), block([width + 0.1, 0.5, depth + 0.1], [0, 0.25, 0], 0x7f7c74),
    ...range(4, (n) => {
      const x = -width / 2 + 5.4 + n * 6.6;
      return [block([5.0, 4.9, 0.2], [x, 2.45, front], 0xd9dbd8), block([4.6, 4.6, 0.26], [x, 2.3, front], 0xb2261b, { sheet: CLAD.ribs }), ...range(4, (k) => block([0.86, 0.62, 0.3], [x - 1.62 + k * 1.08, 3.0, front], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * (n === 1 ? 1 : 0.15) })), block([0.8, 0.1, 0.4], [x, 5.5, front + 0.3], 0xe8e4d8, { glow: 0xffe0b0, power: lit * 4 })];
    }).flat(),
    ...range(3, (n) => block([1.7, 1.3, 0.12], [width / 2 - 8.4 + n * 2.7, 2.9, front], GLASS, { sheet: CLAD.glass, glow: 0xffd9a0, power: lit * 0.7 })), pressed([[-1.2, height], [-1.2, height + 5.5], [1.2, height + 5.5], [1.2, height]], 2.4, 0x8a4434, { x: width / 2 - 2, waist: 99 }), rod([width / 2 - 2, height + 5.5, 0], [width / 2 - 2, height + 9, 0], 0.05, STEEL),
  ];
}
