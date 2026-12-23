import * as THREE from 'three';
import { ball, box, paint, tube } from './props.js';

const WHITE = 0xb9b6ad;
const SLATE = 0x2f3236;
const TIMBER = 0x5c4a39;
const WARM = 0xffa850;

const HOUSES = {
  red: { size: [6.4, 8.6], wall: 3.5, color: 0x7e2219, roof: SLATE },
  white: { size: [6.8, 9.2], wall: 4.3, color: 0xa9a69c, roof: 0x3a3b3d, trim: 0x8d8a82 },
  long: { size: [5.8, 11], wall: 3, color: 0x6d1f18, roof: 0x5b3a30 },
  ochre: { size: [6.6, 8.2], wall: 4.1, color: 0xa0803a, roof: 0x5a3529 },
};

/** Kappale, jonka poikkileikkaus on monikulmio [x, y] ja pituus z-suunnassa. */
function prism(outline, length, [x, y, z], color) {
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v))), { depth: length, bevelEnabled: false });
  return paint(geometry.translate(x, y, z - length / 2), color);
}

/** Ikkuna seinässä, jonka ulkopinta on suunnassa turn: valkoiset puitteet ja illalla lämmin valo. */
function pane([x, y, z], [wide, high], turn, lit, trim) {
  const flat = (w, h, d) => (turn ? [w, h, d] : [d, h, w]);
  return [
    box(flat(wide + 0.26, high + 0.26, 0.08), [x, y, z], trim),
    box(flat(wide, high, 0.13), [x, y, z], lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit }),
    box(flat(0.07, high, 0.17), [x, y, z], trim),
    box(flat(wide, 0.06, 0.17), [x, y + high * 0.12, z], trim),
  ];
}

/** Puutalo: lautaseinät, valkoiset nurkat, harjakatto ja savupiippu. Etuseinä on +x-suunnassa. Taustavalo lit on 0…1. */
function house(kind, lit) {
  const { size: [wide, long], wall, color, roof, trim = WHITE } = HOUSES[kind];
  const [w, l] = [wide / 2, long / 2];
  const pitch = 0.74;
  const rise = w * pitch;
  const slope = Math.atan(pitch);
  const [flat, over] = [(w + 0.45) / Math.cos(slope), long + 0.9];
  const glow = (n) => lit * (n % 3 === 2 ? 0.06 : 0.75 + 0.35 * (n % 2));
  const parts = [
    box([wide + 0.1, 3, long + 0.1], [0, -1.15, 0], 0x5c5a55),
    prism([[-w, 0.3], [w, 0.3], [w, wall], [0, wall + rise], [-w, wall]], long, [0, 0, 0], color),
    ...[-1, 1].map((side) => box([flat, 0.16, over], [side * (w + 0.45) / 2, wall + rise - ((w + 0.45) / 2) * pitch + 0.1, 0], roof, { rz: -side * slope })),
    box([0.3, 0.14, over], [0, wall + rise + 0.13, 0], 0x222428),
    // Räystäslaudat ja nurkat
    ...[-1, 1].flatMap((end) => [-1, 1].flatMap((side) => [
      box([flat, 0.22, 0.07], [side * (w + 0.45) / 2, wall + rise - ((w + 0.45) / 2) * pitch - 0.02, end * (over / 2)], trim, { rz: -side * slope }),
      box([0.2, wall - 0.3, 0.2], [side * w, (wall + 0.3) / 2, end * l], trim),
    ])),
    box([0.62, 1.7, 0.62], [-w * 0.35, wall + rise + 0.15, l * 0.35], 0x6b4337), box([0.76, 0.12, 0.76], [-w * 0.35, wall + rise + 1.02, l * 0.35], 0x3a3532),
    // Ovi, porras ja kuisti
    box([0.1, 2.1, 1], [w + 0.02, 1.4, 0], kind === 'white' ? 0x3d5a55 : 0xd0ccc0), box([1.2, 0.36, 1.9], [w + 0.5, 0.2, 0], 0x6d6a63),
    box([1.35, 0.1, 2.1], [w + 0.6, 2.72, 0], roof, { rz: -0.14 }),
    box([0.14, 0.18, 0.14], [w + 0.1, 2.4, 0.75], 0x000000, { glow: 0xffc070, power: lit * 3.5 }),
  ];
  const rows = wall > 4 ? [1.75, 3.55] : [1.8];
  let n = 0;
  for (const y of rows) {
    for (const z of [-l * 0.62, l * 0.62]) for (const side of [-1, 1]) parts.push(...pane([side * (w + 0.02), y, z], [1.05, 1.15], 0, glow(n++), trim));
  }
  for (const end of [-1, 1]) {
    for (const x of [-w * 0.45, w * 0.45]) parts.push(...pane([x, 1.8, end * (l + 0.02)], [0.95, 1.15], 1, glow(n++), trim));
    parts.push(...pane([0, wall + rise * 0.3, end * (l + 0.02)], [0.85, 0.95], 1, glow(n++), trim));
  }
  return parts;
}

/** Paalujen varassa seisova rantamökki, jonka edessä (+x) on terassi veden yllä. Vertailutaso on lattia. */
function cabin(color, lit) {
  const [w, l, wall, rise] = [2.5, 3.4, 2.7, 1.75];
  const slope = Math.atan2(rise, w);
  const flat = (w + 0.4) / Math.cos(slope);
  return [
    ...[-2.2, 0, 2.2, 4.4].flatMap((x) => [-3, 0, 3].map((z) => tube([0.13, 0.15, 5.2], [x, -2.7, z], 0x4a3d31, { sides: 6 }))),
    ...[-3, 3].map((z) => box([7, 0.16, 0.16], [1.1, -0.9, z], 0x4a3d31, { rz: 0.16 })),
    box([7.6, 0.2, 7.3], [1.2, -0.1, 0], TIMBER),
    prism([[-w, 0], [w, 0], [w, wall], [0, wall + rise], [-w, wall]], l * 2, [0, 0, 0], color),
    ...[-1, 1].flatMap((side) => [
      box([flat, 0.15, l * 2 + 0.8], [side * (w + 0.4) / 2, wall + rise - ((w + 0.4) / 2) * (rise / w) + 0.09, 0], SLATE, { rz: -side * slope }),
      ...[-1, 1].flatMap((end) => [
        box([flat, 0.2, 0.07], [side * (w + 0.4) / 2, wall + rise - ((w + 0.4) / 2) * (rise / w) - 0.03, end * (l + 0.4)], WHITE, { rz: -side * slope }),
        box([0.18, wall, 0.18], [side * w, wall / 2, end * l], WHITE),
      ]),
    ]),
    box([0.5, 1.3, 0.5], [-0.8, wall + rise, 1.4], 0x6b4337),
    box([0.08, 2, 0.95], [w + 0.02, 1, -0.9], WHITE),
    ...pane([w + 0.02, 1.5, 1.5], [1.4, 1.15], 0, lit, WHITE), ...pane([-w - 0.02, 1.5, 0], [1.1, 1.05], 0, lit * 0.8, WHITE),
    ...[-1, 1].flatMap((end) => pane([0, 1.5, end * (l + 0.02)], [1.05, 1.05], 1, lit * (end > 0 ? 1 : 0.1), WHITE)),
    // Terassin kaide ja valo oven vieressä
    ...[-3.5, -1.2, 1.2, 3.5].map((z) => box([0.09, 1, 0.09], [4.9, 0.5, z], WHITE)), box([0.08, 0.08, 7.1], [4.9, 1, 0], WHITE), box([0.05, 0.06, 7.1], [4.9, 0.55, 0], WHITE),
    box([0.14, 0.18, 0.14], [w + 0.1, 2.2, -0.2], 0x000000, { glow: 0xffc070, power: lit * 4 }),
  ];
}

/** Veneen runko: keula on +z-suunnassa. widths ja tops ovat [z, leveys, reunan korkeus] perästä keulaan. */
function hull(sections, keel, color, inside) {
  const [position, index] = [[], []];
  sections.forEach(([z, wide, top], i) => {
    position.push(-wide, top, z, -wide * 0.62, keel, z * 0.94, wide * 0.62, keel, z * 0.94, wide, top, z);
    if (!i) return;
    for (let j = 0; j < 3; j++) index.push((i - 1) * 4 + j, i * 4 + j, (i - 1) * 4 + j + 1, (i - 1) * 4 + j + 1, i * 4 + j, i * 4 + j + 1);
  });
  index.push(0, 1, 2, 0, 2, 3);
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  body.setIndex(index);
  const outside = body.toNonIndexed();
  outside.computeVertexNormals();
  // Kansi tai veneen pohja reunan alapuolella
  const [deck, faces] = [[], []];
  sections.forEach(([z, wide, top], i) => {
    deck.push(-wide * 0.94, top - 0.13, z, wide * 0.94, top - 0.13, z);
    if (i) faces.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  });
  const plate = new THREE.BufferGeometry();
  plate.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
  plate.setIndex(faces);
  const floor = plate.toNonIndexed();
  floor.computeVertexNormals();
  return [paint(outside, color), paint(floor, inside)];
}

/** Rantatien rakennukset ja veneet. Paikallinen +x osoittaa tielle tai merelle. Funktio saa ikkunoiden valon määrän 0…1. */
export const COAST_MODELS = {
  red: (lit) => house('red', lit),
  white: (lit) => house('white', lit),
  long: (lit) => house('long', lit),
  ochre: (lit) => house('ochre', lit),
  cabin: (lit) => cabin(0x861f16, lit),
  cabinWhite: (lit) => cabin(0x9a978d, lit),
  /** Valkoinen puukirkko: laiva, torni ja terävä huippu. */
  church: (lit) => [
    box([9, 3.6, 17], [0, -1, 0], 0x6a6861),
    prism([[-4, 0.7], [4, 0.7], [4, 5.4], [0, 10], [-4, 5.4]], 15, [0, 0, -1], 0xa5a298),
    ...[-1, 1].map((side) => box([6.55, 0.2, 15.8], [side * 2.2, 7.56, -1], SLATE, { rz: -side * 0.855 })),
    box([3.7, 11.6, 3.7], [0, 6.4, 7.4], 0xaeaba1), box([4.1, 0.35, 4.1], [0, 12.3, 7.4], 0x8d8a82),
    box([3, 1.9, 3], [0, 13.3, 7.4], 0xaeaba1), ...[0, 1].map((turn) => box(turn ? [3.1, 1.3, 1.1] : [1.1, 1.3, 3.1], [0, 13.2, 7.4], 0x23262a)),
    paint(new THREE.ConeGeometry(2.6, 7.4, 4).rotateY(Math.PI / 4).translate(0, 17.9, 7.4), 0x34383c),
    box([0.1, 1.5, 0.1], [0, 22.2, 7.4], 0xc09a48), box([0.8, 0.1, 0.1], [0, 22.4, 7.4], 0xc09a48),
    box([1.6, 2.8, 0.14], [0, 2.1, 9.28], 0x4c3a2a), tube([0.6, 0.6, 0.1], [0, 8.6, 9.28], 0x000000, { axis: 'z', sides: 16, glow: 0xffd9a0, power: lit * 0.9 }),
    ...[-6, -3, 0, 3].flatMap((z) => [-1, 1].flatMap((side) => [
      box([0.08, 2.9, 1.3], [side * 4.02, 3.3, z], 0x8d8a82), box([0.13, 2.6, 1], [side * 4.02, 3.3, z], lit ? 0x000000 : 0x2c3740, { glow: 0xffb866, power: lit * 0.7 }),
    ])),
  ],
  /** Majakka: valkoinen torni, punainen vyö ja lyhty. */
  lighthouse: (lit) => [
    tube([3.4, 3.9, 2.4], [0, 0.2, 0], 0x77736b, { sides: 14 }),
    tube([1.55, 2.2, 10.5], [0, 6.4, 0], 0xb0ada4, { sides: 16 }), tube([1.78, 1.93, 2.4], [0, 7.2, 0], 0x8b2a1c, { sides: 16 }),
    tube([2.2, 2.0, 0.35], [0, 11.8, 0], 0x33373b, { sides: 16 }), tube([1.15, 1.15, 1.7], [0, 12.8, 0], 0x000000, { sides: 12, glow: 0xffe2a4, power: 0.25 + lit * 4 }),
    ...Array.from({ length: 6 }, (_, i) => box([0.09, 1.8, 0.09], [1.2 * Math.cos(i * 1.047), 12.8, 1.2 * Math.sin(i * 1.047)], 0x33373b)),
    paint(new THREE.ConeGeometry(1.5, 1.3, 12).translate(0, 14.3, 0), 0x8b2a1c), ball(0.2, [0, 15, 0], 0x33373b),
    ...Array.from({ length: 10 }, (_, i) => box([0.06, 0.9, 0.06], [2.05 * Math.cos(i * 0.628), 12.4, 2.05 * Math.sin(i * 0.628)], 0xb0ada4)),
    ...[2.8, 9.6].map((y) => box([0.5, 0.9, 0.6], [1.75 - y * 0.035, y, 0], 0x23262a)),
    box([4.6, 2.6, 5.6], [-4.4, 1.6, 0.6], 0xaaa79d), box([5, 0.2, 6], [-4.4, 3, 0.6], 0x5a3529),
    box([0.1, 1, 1], [-2.05, 1.8, 0.6], lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit * 0.8 }),
  ],
  /** Laituri, jonka pituus on yksi ruutu (2 m) +x-suunnassa. */
  pier: () => [
    ...Array.from({ length: 5 }, (_, i) => box([0.36, 0.08, 2.2], [-0.8 + i * 0.4, 0.92, 0], i % 2 ? 0x6a5846 : 0x5e4d3d)),
    ...[-1, 1].map((side) => box([2, 0.16, 0.12], [0, 0.8, side * 0.85], 0x4a3d31)), ...[-1, 1].map((side) => tube([0.13, 0.15, 5], [0, -1.1, side * 1], 0x43382e, { sides: 6 })),
  ],
  rowboat: () => [
    ...hull([[-1.9, 0.62, 0.5], [-1, 0.82, 0.48], [0.4, 0.82, 0.52], [1.4, 0.5, 0.62], [2.1, 0.04, 0.78]], -0.2, 0xffffff, 0x6d553c),
    ...[-0.9, 0.3].map((z) => box([1.45, 0.05, 0.28], [0, 0.46, z], 0x8a6d4b)), box([0.4, 0.75, 0.3], [0, 0.55, -2.02], 0x25282c),
  ],
  /** Kalastusvene: ohjaushytti, masto ja puomi. */
  fisher: (lit) => [
    ...hull([[-4.6, 1.3, 1.15], [-3, 1.65, 1.05], [0.5, 1.7, 1.15], [3, 1.15, 1.5], [4.9, 0.06, 2.0]], -0.4, 0xffffff, 0x6d553c),
    ...hull([[-4.62, 1.32, 1.2], [-3, 1.68, 1.1], [0.5, 1.73, 1.2], [3, 1.18, 1.55], [4.95, 0.07, 2.05]], 0.98, 0x8b2a1c, 0x6d553c),
    box([1.9, 2.1, 2.2], [0, 2, -1.7], 0xb0ada4), box([2.2, 0.14, 2.6], [0, 3.1, -1.6], 0x8b2a1c),
    box([1.94, 0.62, 1.9], [0, 2.45, -1.6], lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit * 0.55 }), box([1.5, 0.62, 2.24], [0, 2.45, -1.7], lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit * 0.55 }),
    tube([0.06, 0.09, 5.2], [0, 4, 0.4], 0x8a6d4b, { sides: 6 }), box([0.08, 0.08, 3.6], [0, 4.2, 1.9], 0x8a6d4b, { rx: -0.5 }), box([1.3, 0.6, 1.2], [0, 1.4, 2], 0x54707a),
    ball(0.12, [0, 6.6, 0.4], 0x000000, { glow: 0xfff0c8, power: lit * 5 }),
  ],
};
