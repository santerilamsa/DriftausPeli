import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './coastShape.js';
import { box, paint, tube } from './props.js';
import { createRandom } from './random.js';
import { createCanvas, toTexture } from './textures.js';

const RUST = 0x7a4526;
const STEEL = 0x8a7f72;
const PLASTER = 0xcfc3ad;
const CREAM = 0xd8ccb2;
const RED = 0x9a3326;
const GLASS = 0x1b2328;
const RUBBER = 0x1a1918;
const TEAL = 0x7d9c92; // avolava-auton haalistunut maali
const CHROME = 0xa29c90;
const WOOD = 0x6b5442;

/** Kuvio [pituus z, korkeus y] pursotettuna leveydeksi width ja pyöristettynä reunoista. */
function body(outline, width, x, color, bevel = 0.05) {
  const shape = new THREE.Shape(outline.map(([along, height]) => new THREE.Vector2(along, height)));
  return paint(new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 })
    .translate(0, 0, bevel - width / 2).rotateY(-Math.PI / 2).translate(x, 0, 0), color);
}

const arc = (z, y, radius, from, to, steps = 9) => Array.from({ length: steps + 1 }, (_, k) => {
  const angle = from + ((to - from) * k) / steps;
  return [z + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
});

/** Vanha avolava-auto, keula suuntaan +z. Rengas on tyhjä ja maali haalistunut. */
export function oldPickup() {
  const wheel = (x, z, flat = 0) => [
    tube([0.37, 0.37, 0.2], [x, 0.36 - flat, z], RUBBER, { axis: 'x', sides: 18 }),
    tube([0.21, 0.21, 0.22], [x, 0.36 - flat, z], STEEL, { axis: 'x', sides: 14 }),
    tube([0.1, 0.12, 0.25], [x, 0.36 - flat, z], RUST, { axis: 'x', sides: 10 }),
  ];
  const fender = (side, z, long) => body([[z - 0.62 - long, 0.5], [z - 0.47, 0.5], ...arc(z, 0.42, 0.47, Math.PI, 0), [z + 0.62, 0.48], ...arc(z, 0.46, 0.62, 0.05, Math.PI - 0.25), [z - 0.62 - long, 0.86]], 0.34, side * 0.8, TEAL, 0.07);
  return [
    body([[0.75, 0.55], [2.3, 0.55], [2.42, 0.72], [2.38, 1.1], [2.2, 1.2], [0.75, 1.3]], 1.24, 0, TEAL, 0.12), // konepelti
    body([[-0.55, 0.45], [0.95, 0.45], [0.95, 1.26], [0.55, 1.33], [-0.55, 1.33]], 1.62, 0, TEAL, 0.06), // ohjaamon alaosa
    body([[-0.5, 1.3], [0.62, 1.3], [0.28, 1.84], [-0.42, 1.86]], 1.46, 0, GLASS, 0.04),
    body([[-0.55, 1.78], [0.3, 1.78], [0.16, 1.93], [-0.1, 1.98], [-0.42, 1.96]], 1.5, 0, TEAL, 0.05), // katto
    ...[-1, 1].flatMap((side) => [
      box([0.07, 0.62, 0.09], [side * 0.735, 1.57, -0.5], TEAL), box([0.07, 0.66, 0.08], [side * 0.735, 1.57, 0.47], TEAL, { rx: -0.52 }), box([0.07, 0.56, 0.05], [side * 0.735, 1.57, -0.02], TEAL),
      box([0.03, 0.04, 0.16], [side * 0.84, 1.12, -0.28], CHROME), box([0.012, 0.76, 0.014], [side * 0.815, 0.88, -0.44], 0x2a2521), box([0.012, 0.76, 0.014], [side * 0.815, 0.88, 0.62], 0x2a2521),
      fender(side, 1.55, 0.05), fender(side, -1.62, 0.28),
      tube([0.13, 0.15, 0.12], [side * 0.72, 0.98, 2.3], CHROME, { axis: 'z', sides: 16 }), tube([0.11, 0.11, 0.13], [side * 0.72, 0.98, 2.32], 0xb9b6a6, { axis: 'z', sides: 16 }),
      box([0.06, 0.52, 1.95], [side * 0.62, 0.98, -1.6], TEAL), box([0.1, 0.05, 1.95], [side * 0.62, 1.25, -1.6], TEAL),
      ...wheel(side * 0.8, 1.55, side > 0 ? 0.07 : 0.02), ...wheel(side * 0.8, -1.62, 0.02),
    ]),
    box([1.2, 0.05, 1.95], [0, 0.72, -1.6], WOOD), box([1.24, 0.5, 0.06], [0, 0.98, -2.58], RUST), box([1.24, 0.5, 0.05], [0, 0.98, -0.62], TEAL),
    ...[0.68, 0.78, 0.88, 0.98].map((y) => box([1.0, 0.035, 0.05], [0, y, 2.44], CHROME)),
    box([1.72, 0.13, 0.09], [0, 0.5, 2.56], CHROME), box([1.6, 0.12, 0.08], [0, 0.5, -2.68], RUST), box([1.1, 0.2, 4.6], [0, 0.42, -0.1], 0x2b2520),
    // Lavalla on vanha rengas ja tynnyri.
    paint(new THREE.TorusGeometry(0.27, 0.1, 8, 18).rotateX(Math.PI / 2).translate(-0.2, 0.86, -2.05), RUBBER), tube([0.27, 0.27, 0.82], [0.2, 1.14, -1.1], RUST, { sides: 16 }),
  ];
}

/** Bensapumppu: pyöristetty yläosa, lasin takana mittaritaulu ja sivulla letku. */
const pump = (x, z, color) => [
  box([0.78, 1.18, 0.5], [x, 0.78, z], color), box([0.8, 0.07, 0.52], [x, 1.37, z], CHROME), box([0.76, 0.52, 0.48], [x, 1.65, z], CREAM),
  tube([0.38, 0.38, 0.48], [x, 1.9, z], CREAM, { axis: 'z', sides: 20 }), box([0.86, 0.2, 0.58], [x, 0.24, z], 0x4b4640),
  ...[-1, 1].flatMap((way) => [
    box([0.54, 0.34, 0.03], [x, 1.68, z + way * 0.25], 0x26241f), box([0.44, 0.09, 0.03], [x, 1.75, z + way * 0.262], 0xb8b09a), box([0.44, 0.07, 0.03], [x, 1.61, z + way * 0.262], 0xb8b09a),
    box([0.5, 0.42, 0.02], [x, 0.98, z + way * 0.255], CREAM), box([0.5, 0.05, 0.025], [x, 1.02, z + way * 0.258], RED),
  ]),
  paint(new THREE.TorusGeometry(0.3, 0.026, 6, 16, Math.PI * 1.15).rotateZ(Math.PI * 0.92).translate(x + 0.43, 0.86, z + 0.05), 0x141414), box([0.09, 0.3, 0.07], [x + 0.45, 1.2, z + 0.08], 0x2a2826),
];

/** Huoltoasema: katos (x -7…7), sen alla neljä pumppua ja takana (-z) matala rakennus. Mallin etupuoli osoittaa suuntaan +z. lit sytyttää katoksen ainoan lampun. */
export function gasStation(lit) {
  const window = (x, z, wide, tall = 1.5) => [
    box([wide + 0.16, tall + 0.16, 0.08], [x, 1.75, z], 0x8d8270), box([wide, tall, 0.1], [x, 1.75, z + 0.01], GLASS),
    ...Array.from({ length: Math.round(wide / 0.95) - 1 }, (_, n) => box([0.06, tall, 0.13], [x - wide / 2 + (n + 1) * 0.95, 1.75, z], 0x8d8270)), box([wide + 0.3, 0.08, 0.2], [x, 0.95, z + 0.04], 0x9a8f7c),
  ];
  const front = -4.9;
  return [
    // Pihan betonilaatta ja pumppujen koroke
    box([19, 0.3, 8.6], [0, -0.04, 1.4], 0x9c9080), box([12.4, 0.2, 1.3], [0, 0.18, 1.2], 0xa89d8c), ...[-6.2, 6.2].map((x) => tube([0.65, 0.65, 0.2], [x, 0.18, 1.2], 0xa89d8c, { sides: 18 })),
    ...[-4.4, -1.5, 1.5, 4.4].flatMap((x, n) => pump(x, 1.2, n % 2 ? 0xb9a98c : RED)),
    // Katos on hieman kallellaan, ja sen reunalista on ruostunut.
    ...[[-6, 0.6], [6, 0.6], [-6, 1.9], [6, 1.9]].map(([x, z]) => tube([0.09, 0.09, 4.5], [x, 2.25, z], STEEL, { sides: 12 })),
    ...[-6, 6].map((x) => box([0.5, 0.14, 2.2], [x, 4.42, 1.25], STEEL)),
    box([15.4, 0.12, 8.2], [0, 4.74, 1.2], 0x8f8676, { rz: 0.012 }), box([15.2, 0.05, 8], [0, 4.54, 1.2], 0xb5aa96, { rz: 0.012 }),
    ...[-1, 1].flatMap((way) => [
      box([15.5, 0.62, 0.1], [0, 4.66, 1.2 + way * 4.1], CREAM, { rz: 0.012 }), box([15.52, 0.15, 0.11], [0, 4.55, 1.2 + way * 4.1], RED, { rz: 0.012 }), box([15.54, 0.05, 0.13], [0, 4.34, 1.2 + way * 4.1], RUST, { rz: 0.012 }),
      box([0.1, 0.62, 8.2], [way * 7.72, 4.66 + way * 0.092, 1.2], CREAM), box([0.11, 0.15, 8.22], [way * 7.72, 4.55 + way * 0.092, 1.2], RED),
    ]),
    // Rakennus: rapattu seinä, isot ikkunat, ovi ja korjaamon ovi
    box([15.6, 3.7, 6.4], [2.6, 1.7, -8.2], PLASTER), box([16, 0.34, 6.8], [2.6, 3.72, -8.2], 0xa3947c), box([15.4, 0.2, 6.2], [2.6, 3.8, -8.2], 0x6f6354),
    box([15.7, 0.55, 6.5], [2.6, 0.2, -8.2], 0x84735f), box([9.4, 0.12, 1.5], [-0.4, 3.05, front - 0.1], 0x8f8676, { rx: 0.1 }),
    ...window(-2.6, front - 0.1, 3.8), ...window(2.9, front - 0.1, 2.9), box([1.02, 2.25, 0.1], [0.45, 1.22, front - 0.09], 0x57483a), box([0.72, 1.05, 0.12], [0.45, 1.66, front - 0.08], GLASS),
    // Toinen ikkuna on laudoitettu umpeen.
    ...[[0.35, 0.05], [0, -0.06], [-0.42, 0.03]].map(([y, rz], n) => box([3.1, 0.26, 0.05], [2.9 + n * 0.05, 1.75 + y, front - 0.01], [0x8a7258, 0x75604a, 0x937b60][n], { rz })),
    box([3.7, 2.75, 0.1], [7.6, 1.4, front - 0.09], 0x9b9080), ...[0.35, 0.9, 1.45, 2.0, 2.55].map((y) => box([3.7, 0.05, 0.14], [7.6, y, front - 0.08], 0x7a6f60)), box([3.9, 0.14, 0.14], [7.6, 2.82, front - 0.08], RUST),
    // Katolla ilmastointikone, putkia ja antenni; seinällä sähkökaappi
    box([1.5, 0.9, 1.2], [5.2, 4.3, -8.6], 0x9d9484), box([1.3, 0.06, 1.0], [5.2, 4.78, -8.6], RUST), tube([0.16, 0.16, 1.1], [0.2, 4.3, -9.6], RUST, { sides: 10 }), tube([0.02, 0.03, 3.2], [-4, 5.3, -10], STEEL, { sides: 6 }), box([1.1, 0.03, 0.03], [-4, 6.6, -10], STEEL), box([0.7, 0.03, 0.03], [-4, 6.3, -10], STEEL),
    box([0.5, 0.8, 0.2], [-5.25, 1.7, -6.2], 0x7d7466), box([0.16, 2.2, 0.16], [-5.28, 2.7, -7.2], RUST),
    // Jäälaatikko, tynnyrit, renkaita ja lava
    box([1.7, 1.05, 0.75], [-5.6, 0.6, front + 0.3], 0xb9b4a6), box([1.74, 0.08, 0.8], [-5.6, 1.15, front + 0.3], 0x5c6a70), box([1.2, 0.3, 0.02], [-5.6, 0.7, front + 0.69], RED),
    ...[[4.95, -4.2, 0x8c3a28], [5.45, -4.55, 0x4c5f63], [9.9, -4.3, RUST]].flatMap(([x, z, color]) => [tube([0.29, 0.29, 0.88], [x, 0.5, z], color, { sides: 18 }), ...[0.25, 0.72].map((y) => tube([0.305, 0.305, 0.04], [x, y, z], color, { sides: 18 }))]),
    ...[[10.9, 0.16, -6], [10.95, 0.38, -6.05], [10.85, 0.6, -5.95], [11.7, 0.16, -5.4]].map(([x, y, z]) => paint(new THREE.TorusGeometry(0.27, 0.115, 8, 20).rotateX(Math.PI / 2).translate(x, y, z), RUBBER)),
    // Himmeä lamppu katoksen alla
    tube([0.05, 0.19, 0.16], [0, 4.42, 0.9], 0x5d554a, { sides: 14 }), tube([0.13, 0.13, 0.05], [0, 4.33, 0.9], 0xd8cdb4, { sides: 14, glow: 0xffb060, power: lit ? 5 : 0 }),
    ...(lit ? [box([4.4, 0.012, 3.4], [0, 4.505, 1], 0xb5aa96, { glow: 0xff9a48, power: 0.05, rz: 0.012 })] : []),
  ];
}

/** Korkea kyltti: kaksi pylvästä ja niiden välissä ruosteinen kehikko. Taulut tulevat erikseen (createSignBoards). */
export const signFrame = () => [
  ...[-0.95, 0.95].flatMap((x) => [tube([0.11, 0.13, 9.4], [x, 4.6, 0], RUST, { sides: 12 }), box([0.7, 0.4, 0.7], [x, 0.1, 0], 0x8f8474)]),
  ...[3.4, 6.05].map((y) => box([1.9, 0.09, 0.09], [0, y, 0], RUST)), box([2.6, 0.62, 0.16], [0, 5.35, 0], 0x4a3324), box([0.05, 2.7, 0.05], [0, 4.7, 0], RUST, { rz: 0.6 }),
];

/** Kyltin taulujen kuva: vaakuna (vasen puoli) ja alempi tekstilista. Nimi on keksitty. */
function drawSignBoards() {
  const random = createRandom(163);
  const { canvas, context: c } = createCanvas(1024, 512);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const shield = (inset) => {
    c.beginPath();
    c.moveTo(60 + inset, 150);
    c.lineTo(130 + inset * 0.6, 60 + inset);
    c.quadraticCurveTo(256, 4 + inset, 382 - inset * 0.6, 60 + inset);
    c.lineTo(452 - inset, 150);
    c.lineTo(424 - inset, 330);
    c.quadraticCurveTo(256, 400 - inset, 88 + inset, 330);
    c.closePath();
  };
  shield(0);
  c.fillStyle = '#5c3320';
  c.fill();
  shield(14);
  c.fillStyle = '#cdbb98';
  c.fill();
  shield(28);
  c.fillStyle = '#9c3a26';
  c.fill();
  c.fillStyle = '#e2d3ae';
  c.font = 'bold 74px Georgia, serif';
  c.fillText('PUNA-', 256, 140);
  c.fillText('HARJU', 256, 212);
  c.font = 'bold 42px Georgia, serif';
  c.fillText('HUOLTO', 256, 288);
  c.fillStyle = '#5c3320';
  c.fillRect(540, 60, 440, 108);
  c.fillStyle = '#d5c6a2';
  c.fillRect(550, 70, 420, 88);
  c.fillStyle = '#7a2c1e';
  c.font = 'bold 60px Georgia, serif';
  c.fillText('BENSA · KAHVI', 760, 116, 400);
  // Ruoste valuu reunoista ja maali on lohkeillut.
  c.globalCompositeOperation = 'source-atop';
  for (let n = 0; n < 260; n++) {
    const [x, y, size] = [random() * 1024, random() * 400, 2 + random() ** 3 * 22];
    c.fillStyle = `rgba(${84 + random() * 40},${44 + random() * 22},${24 + random() * 12},${0.12 + random() * 0.4})`;
    c.beginPath();
    c.ellipse(x, y, size * 0.6, size, 0, 0, Math.PI * 2);
    c.fill();
    if (random() < 0.4) c.fillRect(x - 1.5, y, 2 + random() * 3, 30 + random() * 80);
  }
  c.globalCompositeOperation = 'source-over';
  return canvas;
}

/** Kyltin taulut mallin koordinaateissa: vaakuna ylhäällä ja lista sen alla, molemmilla puolilla. */
export function createSignBoards() {
  const [position, uv, normal, index] = [[], [], [], []];
  const board = (cx, cy, wide, tall, [u0, v0, u1, v1]) => {
    for (const way of [1, -1]) {
      const base = position.length / 3;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        position.push(cx + (i - 0.5) * wide * way, cy + (j - 0.5) * tall, way * 0.11);
        normal.push(0, 0, way);
        uv.push(u0 + (u1 - u0) * i, 1 - (v1 + (v0 - v1) * j));
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  };
  board(0, 8, 4.4, 3.44, [0, 0, 0.5, 400 / 512]);
  board(0, 5.35, 3.5, 0.9, [540 / 1024, 58 / 512, 980 / 1024, 170 / 512]);
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['uv', uv, 2], ['normal', normal, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geometry.setIndex(index);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: toTexture(drawSignBoards()), alphaTest: 0.5 }));
}

/** Puinen sähköpylväs, jonka orsi on x-suunnassa. */
export const powerPole = () => [
  tube([0.12, 0.19, 9.6], [0, 4.7, 0], WOOD, { sides: 10 }), box([2.5, 0.14, 0.13], [0, 8.7, 0.13], WOOD), box([1.7, 0.12, 0.12], [0, 7.75, 0.12], WOOD),
  box([0.05, 0.9, 0.05], [0.42, 8.32, 0.16], STEEL, { rz: 0.85 }), box([0.05, 0.9, 0.05], [-0.42, 8.32, 0.16], STEEL, { rz: -0.85 }),
  ...[-1.1, -0.45, 0.45, 1.1].map((x) => tube([0.045, 0.07, 0.17], [x, 8.86, 0.13], 0x6f8a86, { sides: 8 })), ...[-0.7, 0.7].map((x) => tube([0.045, 0.07, 0.17], [x, 7.9, 0.12], 0x6f8a86, { sides: 8 })),
];
/** Johtojen kiinnityskohdat [x, y] pylvään mallissa. */
export const WIRES = [[-1.1, 8.95], [-0.45, 8.95], [0.45, 8.95], [1.1, 8.95], [-0.7, 7.99], [0.7, 7.99]];

/** Reunapaalu: harmaantunut puu ja sen yläosassa valkoinen maali. */
export const markerPost = () => [tube([0.055, 0.065, 1.25], [0, 0.5, 0], 0x8b7a66, { sides: 8 }), tube([0.06, 0.06, 0.34], [0, 1.0, 0], 0xcfc6b2, { sides: 8 })];

/** Tuulen ja hiekan pyöristämä lohkare, jonka säde on noin 1. detail on pinnan tarkkuus. */
export function createBoulder(seed, detail) {
  const sphere = new THREE.IcosahedronGeometry(1, detail);
  sphere.deleteAttribute('uv');
  sphere.deleteAttribute('normal');
  const geometry = mergeVertices(sphere, 0.0005);
  const random = createRandom(170 + seed);
  const cuts = Array.from({ length: 11 }, () => [new THREE.Vector3(random() - 0.5, (random() - 0.4) * 0.8, random() - 0.5).normalize(), 0.52 + random() * 0.26]);
  const position = geometry.getAttribute('position');
  const at = new THREE.Vector3();
  const wide = 1.05 + random() * 0.3;
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i);
    const [x, y, z] = at.toArray();
    for (const [way, depth] of cuts) {
      const over = at.dot(way) - depth;
      if (over > 0) at.addScaledVector(way, -over * 0.86);
    }
    // Kovat kerrokset jäävät koholle, ja pinta on epätasainen joka mittakaavassa.
    const lump = 0.22 * (noise(x * 1.7 + seed * 5, z * 1.7 + y * 1.3, 140) - 0.5) + 0.09 * (noise(x * 4.6 + y * 2, z * 4.6 - y * 3 + seed, 141) - 0.5);
    const shelf = 0.022 * Math.sin(y * 13 + 3 * noise(x * 1.5, z * 1.5 + seed, 142));
    at.multiplyScalar(1 + lump);
    at.x *= (1 + shelf) * wide;
    at.z *= 1 + shelf;
    position.setXYZ(i, at.x, at.y * (0.72 + 0.1 * seed), at.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Aavikon pensaat ja ruoho: neljä kuvaa vierekkäin (kolme pensasta ja kuivunut) sekä kaksi ruohotupasta omassa kuvassaan. */
function drawSage() {
  const random = createRandom(164);
  const { canvas, context: c } = createCanvas(1024, 256);
  c.lineCap = 'round';
  for (let sprite = 0; sprite < 4; sprite++) {
    c.save();
    c.beginPath();
    c.rect(sprite * 256 + 2, 0, 252, 256);
    c.clip();
    c.translate(sprite * 256 + 128, 256);
    const dry = sprite === 3;
    const hue = [78, 92, 66, 36][sprite];
    const twig = (x, y, angle, length, width, depth) => {
      const [ex, ey] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
      c.strokeStyle = `hsl(${26 + random() * 12} ${16 + random() * 10}% ${dry ? 32 + random() * 22 : 20 + random() * 16}%)`;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, ey);
      c.stroke();
      if (depth < 3) for (let n = 0; n < (dry ? 4 : 3); n++) twig(x + (ex - x) * (0.45 + random() * 0.55), y + (ey - y) * (0.45 + random() * 0.55), angle + (random() - 0.5) * 1.5, length * (0.5 + random() * 0.25), Math.max(width * 0.62, 1.3), depth + 1);
      if (dry || depth < 1) return;
      for (let n = 0; n < (depth === 3 ? 5 : 2); n++) {
        const t = 0.15 + 0.95 * random();
        const [lx, ly] = [x + (ex - x) * t + (random() - 0.5) * 13, y + (ey - y) * t + (random() - 0.5) * 13];
        const high = Math.min(-ly / 200, 1);
        c.fillStyle = `hsl(${hue + (random() - 0.5) * 22} ${9 + random() * 13}% ${17 + 30 * high + random() * 22}%)`;
        c.beginPath();
        c.ellipse(lx, ly, 2.8 + random() * 2.2, 1.3 + random(), -Math.PI / 2 + (random() - 0.5) * 2, 0, Math.PI * 2);
        c.fill();
      }
    };
    for (let n = 0; n < 12; n++) {
      const lean = ((n + random()) / 12 - 0.5) * 2;
      twig(lean * 34, 0, -Math.PI / 2 + lean * 1.05 + (random() - 0.5) * 0.3, (50 + random() * 22) * (1 - 0.2 * lean * lean), 3.2, 0);
    }
    c.restore();
  }
  return canvas;
}

function drawDryGrass() {
  const random = createRandom(165);
  const { canvas, context: c } = createCanvas(512, 256);
  c.lineCap = 'round';
  for (let sprite = 0; sprite < 2; sprite++) {
    c.save();
    c.beginPath();
    c.rect(sprite * 256 + 2, 0, 252, 256);
    c.clip();
    c.translate(sprite * 256 + 128, 256);
    for (let n = 0; n < 105; n++) {
      const lean = (random() - 0.5) * 2;
      const height = (90 + random() * 135) * (1 - 0.45 * lean * lean) * (n < 34 ? 0.5 : 1);
      const x = lean * 40 * random();
      const end = x + lean * (70 + random() * 34);
      c.strokeStyle = `hsl(${32 + random() * 11} ${24 + random() * 20}% ${(n < 34 ? 22 : 36) + random() * 32}%)`;
      c.lineWidth = 1.6 + random() * 1.6;
      c.beginPath();
      c.moveTo(x, 0);
      c.quadraticCurveTo(x + (end - x) * 0.3, -height * 0.75, end, -height);
      c.stroke();
    }
    c.restore();
  }
  return canvas;
}
export const createDesertPlants = () => ({ sage: toTexture(drawSage()), grass: toTexture(drawDryGrass()) });

/** Pensaan tai tuppaan malli: vinoon kallistettuja kuvapintoja eri suuntiin, joten se näyttää täydeltä myös ylhäältä. Korkeus on 1. */
export function createTuft(cards, half, lean, dark) {
  const [position, normal, uv, color, index] = [[], [], [], [], []];
  for (let n = 0; n < cards; n++) {
    const angle = (n / cards) * Math.PI * 2 + 0.3 * Math.sin(n * 5);
    const [ox, oz] = [Math.cos(angle), Math.sin(angle)];
    const tilt = lean * (0.6 + 0.8 * ((n * 0.618) % 1));
    const size = half * (0.86 + 0.28 * ((n * 0.414) % 1));
    const base = position.length / 3;
    for (const [i, j] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
      const out = tilt * j - 0.08;
      position.push(ox * out - oz * i * size, j * (1 - 0.25 * tilt), oz * out + ox * i * size);
      const high = 0.35 + 0.75 * j;
      const length = Math.hypot(0.8 * ox - 0.3 * oz * i, high, 0.8 * oz + 0.3 * ox * i);
      normal.push((0.8 * ox - 0.3 * oz * i) / length, high / length, (0.8 * oz + 0.3 * ox * i) / length);
      uv.push((i + 1) / 2, j);
      const shade = j ? 1 : dark;
      color.push(shade, shade, shade);
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geometry.setIndex(index);
  return geometry;
}
