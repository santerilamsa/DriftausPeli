import * as THREE from 'three';
import { block, finish, loft, rod, turned, tyre } from './airportAircraft.js';
import { UNIT } from './airportPlan.js';
import { MODELS } from './props.js';

const { sin, cos, PI } = Math;
/** Pinnan laji: tavallinen, pystyura-pelti, valaistu lasijulkisivu, betoni, katon pelti ja auton lasi. */
export const CLAD = { plain: 0, ribs: 1, facade: 2, concrete: 3, roof: 4, glass: 5 };
const GLASS = 0x0d1318;
const DARK = 0x1c1e21;
const STEEL = 0x82878c;
const YELLOW = 0xc98a12;
const range = (count, each) => Array.from({ length: count }, (_, n) => each(n));

/** Sivuprofiili [z, y] pursotettuna leveydeksi, reunat pyöristettyinä. narrow kaventaa yläosaa. */
export function pressed(outline, width, color, { x = 0, bevel = 0.06, narrow = 0, waist = 1, ...rest } = {}) {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, steps: 1 })
    .translate(0, 0, bevel - width / 2).rotateY(PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - narrow * Math.max(position.getY(i) - waist, 0)) + x);
  geometry.computeVertexNormals();
  geometry.deleteAttribute('uv');
  return finish(geometry, { color, ...rest });
}

const wheels = (places, radius, x, width = 0.26) => places.flatMap((z) => [-1, 1].flatMap((side) => tyre(side * x, radius, z, radius, width, 0x9a9da0)));
const glass = (size, place, options = {}) => block(size, place, GLASS, { sheet: CLAD.glass, ...options });
/** Ajovalot, takavalot ja katon varoitusvilkku. */
const lamps = (front, back, x, y, lit) => [-1, 1].flatMap((side) => [
  block([0.3, 0.16, 0.06], [side * x, y, front], 0xd5d8d8, { glow: 0xffe8c0, power: lit * 1.2 }),
  block([0.2, 0.18, 0.05], [side * x, y + 0.05, back], 0x5a0c08, { glow: 0xff1a0c, power: lit * 0.8 }),
]);
const beacon = (place, lit) => [turned([[0, 0.1], [0.12, 0.1], [0.2, 0.05]], place, 0xd87a10, { axis: 'y', sides: 10, glow: 0xff9010, power: lit * 2.5 }), block([0.3, 0.05, 0.3], [place[0], place[1] - 0.02, place[2]], DARK)];

/** Kuorma-auton ohjaamo: nokka +z. */
const cab = (z, y, width, color) => [
  pressed([[z - 0.9, y], [z - 0.9, y + 1.9], [z + 0.35, y + 1.95], [z + 0.78, y + 1.02], [z + 0.92, y + 0.85], [z + 0.95, y]], width, color, { bevel: 0.09, narrow: 0.05, waist: y + 1 }),
  glass([width - 0.22, 0.92, 0.05], [0, y + 1.43, z + 0.585], { rx: -0.43 }), ...[-1, 1].flatMap((side) => [
    glass([0.03, 0.66, 0.86], [side * (width / 2 - 0.018), y + 1.36, z - 0.16], { rz: side * 0.05 }),
    block([0.02, 1.7, 0.02], [side * (width / 2 + 0.002), y + 0.95, z - 0.64], DARK), block([0.1, 0.36, 0.2], [side * (width / 2 + 0.17), y + 1.35, z + 0.42], DARK),
    block([0.05, 0.05, 0.16], [side * (width / 2 + 0.01), y + 0.92, z - 0.46], DARK),
  ]),
  block([width - 0.5, 0.3, 0.05], [0, y + 0.52, z + 0.96], DARK), block([width, 0.28, 0.2], [0, y - 0.05, z + 0.93], 0x34373b),
];

export const VEHICLES = {
  /** Polttoaineauto. */
  fuel: (lit) => [
    ...cab(3.6, 0.72, 2.4, 0xffffff), block([0.9, 0.22, 8.8], [0, 0.72, -0.1], DARK),
    loft(range(15, (n) => {
      const t = n / 14;
      const r = Math.min(sin(t * PI) * 5, 1) ** 0.5;
      return range(26, (k) => [sin((k / 26) * PI * 2) * 1.18 * r, 1.86 + cos((k / 26) * PI * 2) * 0.86 * r, -4.5 + t * 6.9]);
    }), { color: 0xe6e8e8 }),
    ...[-3.4, -1.1, 1.2].map((z) => turned([[-0.04, 0.88], [0.04, 0.88]], [0, 1.86, z], 0xb9bdbf, { sides: 24 }).scale(1.35, 1, 1).translate(0, 0, 0)),
    block([0.7, 0.05, 5.6], [0, 2.74, -1.1], STEEL), ...[-1, 1].flatMap((side) => [rod([side * 0.36, 3.1, -3.8], [side * 0.36, 3.1, 1.6], 0.022, STEEL), block([0.2, 0.7, 2.2], [side * 1.1, 0.95, -2.6], 0xb9281c), block([0.06, 0.2, 6.2], [side * 1.2, 1.86, -1.1], 0xb9281c)]),
    ...[-3.8, -1.1, 1.6].flatMap((z) => [-1, 1].map((side) => rod([side * 0.36, 2.7, z], [side * 0.36, 3.1, z], 0.018, STEEL))),
    turned([[-0.12, 0.34], [0.12, 0.34]], [0.9, 1.1, -4.4], DARK, { axis: 'x', sides: 16, caps: true }), ...wheels([3.45, -2.1, -3.2], 0.48, 1.03), ...lamps(4.6, -4.62, 0.86, 0.95, lit), ...beacon([0, 2.72, 3.3], lit),
  ],
  /** Matkatavaravetäjä. */
  tug: (lit) => [
    pressed([[-1.5, 0.34], [-1.5, 0.92], [-0.2, 0.95], [0.1, 0.86], [1.35, 0.8], [1.5, 0.62], [1.5, 0.34]], 1.35, YELLOW),
    block([0.9, 0.12, 0.5], [0, 0.98, -0.45], DARK), block([0.9, 0.55, 0.1], [0, 1.25, -0.74], DARK, { rx: -0.12 }), rod([0.28, 0.9, 0.35], [0.28, 1.28, 0.02], 0.025, DARK), turned([[-0.02, 0.17], [0.02, 0.17]], [0.28, 1.29, 0.0], DARK, { sides: 14 }),
    ...[-1, 1].flatMap((side) => [rod([side * 0.6, 0.9, -1.0], [side * 0.58, 1.95, -0.95], 0.03, DARK), rod([side * 0.6, 0.85, 0.5], [side * 0.58, 1.95, 0.25], 0.03, DARK)]), block([1.3, 0.05, 1.45], [0, 1.97, -0.35], 0xd8d8d2),
    ...wheels([-1.0, 1.0], 0.3, 0.6, 0.2), ...lamps(1.52, -1.52, 0.5, 0.62, lit), ...beacon([0, 2.02, -0.4], lit),
  ],
  /** Matkatavarakärry, katettu ja lastattu. */
  cart: () => [
    block([1.55, 0.1, 2.7], [0, 0.55, 0], 0x5b6066), block([1.5, 0.05, 2.65], [0, 1.95, 0], 0x35506c), rod([0, 0.45, 1.35], [0, 0.4, 1.85], 0.03, DARK),
    ...[-1, 1].flatMap((x) => [-1, 0, 1].map((z) => rod([x * 0.72, 0.6, z * 1.28], [x * 0.72, 1.95, z * 1.28], 0.025, STEEL))),
    ...[[-0.36, 0.8, -0.8, 0.62, 0.42, 0.8, 0x2a2d3a], [0.34, 0.78, -0.86, 0.6, 0.38, 0.7, 0x6a2a26], [-0.3, 0.82, 0.12, 0.7, 0.46, 0.8, 0x27313a], [0.4, 0.8, 0.06, 0.5, 0.42, 0.72, 0x3d4a35], [0, 0.8, 0.88, 0.9, 0.42, 0.56, 0x20242c], [-0.2, 1.2, -0.7, 0.72, 0.34, 0.6, 0x46525c], [0.22, 1.2, 0.2, 0.76, 0.32, 0.64, 0x54301f]]
      .map(([x, y, z, w, h, d, color], n) => pressed([[-d / 2, -h / 2], [-d / 2, h / 2], [d / 2, h / 2], [d / 2, -h / 2]], w, color, { bevel: 0.05, waist: 9 }).rotateY(n * 0.09 - 0.2).translate(x, y, z)),
    ...wheels([-0.9, 0.9], 0.2, 0.62, 0.14),
  ],
  /** Matkustajaportaat kuorma-auton alustalla: portaat nousevat taaksepäin. */
  stairs: (lit) => [
    ...cab(3.0, 0.62, 2.1, 0xffffff), block([1.2, 0.22, 7.2], [0, 0.66, -0.4], DARK),
    ...range(15, (n) => block([1.5, 0.05, 0.36], [0, 0.95 + n * 0.19, 2.0 - n * 0.33 - 0.2], STEEL)), ...[-1, 1].flatMap((side) => [
      loft([[2.15, 0.7], [-2.95, 3.55], [-4.05, 3.55]].map(([z, y]) => [[side * 0.8, y, z], [side * 0.86, y, z], [side * 0.86, y + 1.0, z], [side * 0.8, y + 1.0, z]]), { color: 0xe9ebec, caps: true }),
      rod([side * 0.83, 1.85, 2.15], [side * 0.83, 4.72, -2.95], 0.03, STEEL), rod([side * 0.83, 4.72, -2.95], [side * 0.83, 4.72, -4.05], 0.03, STEEL), rod([side * 0.7, 0.8, -3.4], [side * 0.7, 3.5, -3.4], 0.06, STEEL), rod([side * 0.7, 0.8, -1.2], [side * 0.7, 3.45, -3.3], 0.05, STEEL),
    ]),
    block([1.7, 0.08, 1.2], [0, 3.58, -3.5], STEEL), ...wheels([2.8, -2.4], 0.42, 0.92, 0.24), ...lamps(4.0, -4.02, 0.78, 0.85, lit),
  ],
  /** Lentokoneen työntöveturi: matala ja raskas. */
  pushback: (lit) => [
    pressed([[-2.7, 0.35], [-2.75, 1.0], [-2.5, 1.2], [2.3, 1.2], [2.7, 0.98], [2.7, 0.35]], 2.5, 0xffffff, { bevel: 0.08 }),
    pressed([[0.5, 1.18], [0.62, 1.98], [1.75, 1.98], [2.05, 1.18]], 1.7, 0xffffff, { x: -0.3 }), glass([1.5, 0.6, 0.04], [-0.3, 1.62, 1.95], { rx: -0.36 }), glass([1.72, 0.5, 0.9], [-0.3, 1.62, 1.16]), glass([1.45, 0.52, 0.05], [-0.3, 1.62, 0.55]),
    block([2.52, 0.14, 5.3], [0, 0.6, 0], DARK), ...range(6, (n) => block([1.6, 0.03, 0.1], [0, 1.21, -2.2 + n * 0.28], DARK)), ...wheels([-1.7, 1.7], 0.46, 1.08, 0.32), ...lamps(2.72, -2.76, 0.95, 0.85, lit), ...beacon([-0.3, 2.02, 1.1], lit),
    rod([0, 0.5, -2.7], [0, 0.4, -4.6], 0.05, 0xb9281c),
  ],
  /** Maavirtayksikkö. */
  power: () => [
    pressed([[-1.4, 0.45], [-1.4, 1.55], [1.3, 1.55], [1.4, 1.35], [1.4, 0.45]], 1.6, 0xffffff), ...range(8, (n) => block([1.62, 0.035, 0.7], [0, 0.75 + n * 0.08, -0.6], DARK)),
    block([0.7, 0.4, 0.03], [0, 1.15, 1.42], DARK), rod([0, 0.4, 1.4], [0, 0.35, 2.1], 0.03, DARK), rod([0.5, 1.55, -1.0], [0.5, 1.85, -1.0], 0.05, DARK), ...wheels([-0.9, 0.9], 0.26, 0.7, 0.18),
  ],
  /** Hihnakuljetin. */
  loader: (lit) => [
    pressed([[-3.2, 0.4], [-3.2, 0.78], [2.9, 0.78], [3.2, 0.66], [3.2, 0.4]], 1.5, YELLOW), block([0.55, 0.6, 0.5], [-0.5, 1.05, -1.7], DARK), rod([-0.5, 1.0, -1.2], [-0.5, 1.4, -1.4], 0.025, DARK),
    loft([[-3.9, 0.75], [3.9, 2.5]].map(([z, y]) => [[0.0, y, z], [0.72, y, z], [0.72, y + 0.24, z], [0.0, y + 0.24, z]]), { color: 0xd9dbda, caps: true }), loft([[-3.92, 0.96], [3.92, 2.71]].map(([z, y]) => [[0.06, y, z], [0.66, y, z], [0.66, y + 0.05, z], [0.06, y + 0.05, z]]), { color: DARK, caps: true }),
    rod([0.05, 0.8, 0.6], [0.05, 1.9, 2.2], 0.05, STEEL), rod([0.68, 0.8, 0.6], [0.68, 1.9, 2.2], 0.05, STEEL), ...wheels([-2.1, 2.1], 0.33, 0.68, 0.2), ...lamps(3.22, -3.22, 0.55, 0.62, lit),
  ],
  /** Matala kentän bussi. */
  bus: (lit) => [
    pressed([[-6.5, 0.34], [-6.55, 2.7], [-6.3, 2.92], [6.1, 2.92], [6.45, 2.6], [6.6, 1.3], [6.55, 0.34]], 2.9, 0xffffff, { bevel: 0.12 }),
    ...[-1, 1].flatMap((side) => [
      ...[[-5.1, 2.2], [-2.35, 1.7], [0.0, 1.7], [2.35, 1.7], [5.0, 1.9]].map(([z, d]) => glass([0.03, 1.15, d], [side * 1.452, 1.98, z], { glow: 0xffe2b0, power: lit * 0.55 })),
      ...[-3.65, -1.15, 1.18, 3.65].map((z) => block([0.03, 2.1, 0.96], [side * 1.455, 1.5, z], 0x20262b, { sheet: CLAD.glass })), block([0.02, 0.24, 12.6], [side * 1.456, 0.72, 0], 0x1d5f86),
    ]),
    glass([2.5, 1.45, 0.05], [0, 1.9, 6.53], { rx: -0.1 }), glass([2.3, 0.9, 0.04], [0, 2.1, -6.56]), block([1.7, 0.24, 0.05], [0, 2.72, 6.42], DARK, { glow: 0xffa020, power: lit * 1.1 }), ...wheels([-4.4, 4.6], 0.46, 1.28, 0.28), ...lamps(6.6, -6.58, 1.1, 0.75, lit),
  ],
  /** Kentän pelastusauto. */
  fire: (lit) => [
    pressed([[-5.1, 0.95], [-5.1, 3.1], [2.6, 3.1], [2.6, 0.95]], 2.8, 0xb81f16, { bevel: 0.08 }), pressed([[2.5, 0.85], [2.5, 3.2], [4.4, 3.2], [5.1, 2.0], [5.15, 0.85]], 2.85, 0xb81f16, { bevel: 0.12 }),
    glass([2.6, 1.3, 0.05], [0, 2.5, 4.83], { rx: -0.5 }), ...[-1, 1].flatMap((side) => [
      glass([0.04, 1.0, 1.4], [side * 1.42, 2.45, 3.6]), block([0.03, 0.34, 9.6], [side * 1.435, 1.5, -0.2], 0xe2e5e0), block([0.035, 0.1, 9.6], [side * 1.436, 1.22, -0.2], 0xd6c21a),
      ...range(4, (n) => block([0.04, 1.15, 1.3], [side * 1.405, 2.3, -4.3 + n * 1.5], 0x9ea3a6, { sheet: CLAD.ribs })), block([0.5, 0.14, 0.3], [side * 0.9, 3.32, 3.2], 0x1c4fc8, { glow: 0x2a6cff, power: lit * 1.6 }),
    ]),
    block([2.2, 0.12, 6.8], [0, 3.16, -1.5], STEEL), turned([[0, 0.16], [0.35, 0.14], [0.4, 0.1]], [0, 3.2, 4.0], DARK, { axis: 'y', sides: 12 }), rod([0, 3.55, 4.0], [0, 3.8, 5.3], 0.08, 0xc9ccce), block([2.9, 0.36, 0.3], [0, 0.85, 5.1], DARK),
    ...wheels([3.4, -2.3, -3.8], 0.66, 1.16, 0.46), ...lamps(5.26, -5.12, 1.1, 1.05, lit),
  ],
  van: (lit) => [...MODELS.van().map((part) => {
    // props.js:n malli saa samat attribuutit kuin muut osat.
    const { count } = part.getAttribute('position');
    part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    part.setAttribute('paintwork', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    return part;
  }), ...beacon([0, 2.12, 0.6], lit), block([1.9, 0.16, 3.6], [0, 0.95, -0.2], 0xd08a10)],
};

/** Radan reunan esteet. Pituus kulkee z-suunnassa. */
export const BARRIERS = {
  /** Matala kentän sulkupuomi: oranssi ja valkoinen muovikotelo, jossa on viistot kyljet. */
  low: () => {
    const half = UNIT.low / 2;
    const bands = [[-half + 0.02, -half + 0.6, 0xe2540e], [-half + 0.6, -0.02, 0xe8e6de], [0.02, half - 0.6, 0xe2540e], [half - 0.6, half - 0.02, 0xe8e6de]];
    const ring = (z) => [[-0.27, 0.02], [-0.24, 0.12], [-0.13, 0.4], [-0.09, 0.44], [0.09, 0.44], [0.13, 0.4], [0.24, 0.12], [0.27, 0.02]].map(([x, y]) => [x, y, z]);
    return [...bands.map(([from, to, color]) => loft([ring(from), ring(to)], { color, caps: true })), ...[-0.62, 0.62].map((z) => block([0.62, 0.05, 0.16], [0, 0.03, z], DARK))];
  },
  /** Vedellä täytetty muovieste, jonka väri tulee kopiolta. */
  water: () => {
    const half = UNIT.water / 2;
    const ring = (z, k = 1) => [[-0.3, 0.02], [-0.3, 0.22], [-0.17, 0.46], [-0.13, 0.84], [-0.08, 0.9], [0.08, 0.9], [0.13, 0.84], [0.17, 0.46], [0.3, 0.22], [0.3, 0.02]].map(([x, y]) => [x * k, y, z]);
    return [
      loft([ring(-half + 0.01, 0.9), ring(-half + 0.06), ring(-0.34), ring(-0.27, 0.8), ring(0.27, 0.8), ring(0.34), ring(half - 0.06), ring(half - 0.01, 0.9)], { color: 0xffffff, caps: true }),
      ...[-1, 1].map((side) => block([0.02, 0.13, UNIT.water - 0.24], [side * 0.147, 0.68, 0], 0xf3f1ea, { rz: side * 0.1 })), turned([[0, 0.06], [0.03, 0.05]], [0, 0.89, 0.55], DARK, { axis: 'y', sides: 8 }),
    ];
  },
  /** Betonieste, jossa on heijastinraidat. */
  block: () => {
    const half = UNIT.block / 2;
    const ring = (z) => [[-0.3, 0], [-0.3, 0.09], [-0.17, 0.3], [-0.1, 0.8], [-0.07, 0.83], [0.07, 0.83], [0.1, 0.8], [0.17, 0.3], [0.3, 0.09], [0.3, 0]].map(([x, y]) => [x, y, z]);
    return [loft([ring(-half + 0.015), ring(half - 0.015)], { color: 0x9b978d, caps: true, sheet: CLAD.concrete }), ...[-1, 1].flatMap((side) => [-0.8, 0, 0.8].map((z, n) => block([0.02, 0.2, 0.42], [side * 0.142, 0.56, z], n % 2 ? 0xe8e6de : 0xd8400e, { rz: side * 0.14 })))];
  },
  /** Kolmen renkaan pino. */
  tyres: () => range(3, (n) => turned([[0.01, 0.4], [0.08, 0.5], [0.2, 0.5], [0.27, 0.4]], [0, n * 0.285, 0], 0xffffff, { axis: 'y', sides: 12 })).concat(turned([[0.83, 0.3], [0.78, 0.02]], [0, 0, 0], 0x0c0c0d, { axis: 'y', sides: 12, facing: [0, 1, 0] })),
};

/** Samat esteet kaukaa katsottuna: samat värit ja ääriviivat murto-osalla kolmioista. */
const slope = (from, to, [foot, top, height], color) => loft([from, to].map((z) => [[-foot, 0, z], [-top, height, z], [top, height, z], [foot, 0, z]]), { color, close: false, facing: [0, 1, 0] });
const ends = (half, shape, color) => [-1, 1].map((way) => loft([[[-shape[0], 0, way * half], [shape[0], 0, way * half]], [[-shape[1], shape[2], way * half], [shape[1], shape[2], way * half]]], { color, close: false, facing: [0, 0, way] }));
export const FAR_BARRIERS = {
  low: () => [[-1.18, -0.6, 0xe2540e], [-0.6, 0, 0xe8e6de], [0, 0.6, 0xe2540e], [0.6, 1.18, 0xe8e6de]].map(([from, to, color]) => slope(from, to, [0.26, 0.1, 0.44], color)).concat(ends(1.18, [0.26, 0.1, 0.44], 0xe2540e)),
  water: () => [slope(-0.8, 0.8, [0.3, 0.1, 0.9], 0xffffff), ...ends(0.8, [0.3, 0.1, 0.9], 0xffffff)],
  block: () => [slope(-1.235, 1.235, [0.28, 0.08, 0.83], 0x9b978d), ...ends(1.235, [0.28, 0.08, 0.83], 0x9b978d), ...[-1, 1].flatMap((side) => [-0.8, 0, 0.8].map((z, n) => finish(new THREE.PlaneGeometry(0.42, 0.2).rotateY(side * PI / 2).translate(side * 0.2, 0.56, z), { color: n % 2 ? 0xe8e6de : 0xd8400e })))],
  tyres: () => [turned([[0, 0.42], [0.14, 0.5], [0.27, 0.42], [0.43, 0.5], [0.56, 0.42], [0.71, 0.5], [0.85, 0.34]], [0, 0, 0], 0xffffff, { axis: 'y', sides: 7 }), turned([[0.84, 0.34], [0.8, 0.02]], [0, 0, 0], 0x0c0c0d, { axis: 'y', sides: 7, facing: [0, 1, 0] })],
};

/** Nuolitaulu mutkan ulkoreunassa: etupuoli +z ja nuoli osoittaa suuntaan +x. */
export const chevron = () => {
  const arrow = (x) => {
    const shape = new THREE.Shape([[-0.2, 0.36], [0.02, 0.36], [0.22, 0], [0.02, -0.36], [-0.2, -0.36], [0.0, 0]].map(([u, v]) => new THREE.Vector2(u, v)));
    return finish(new THREE.ShapeGeometry(shape).translate(x, 1.3, 0.036), { color: 0xf4f1e6 });
  };
  return [block([1.1, 0.86, 0.05], [0, 1.3, 0], 0xd8480c), block([1.02, 0.78, 0.055], [0, 1.3, 0.003], 0xe04c0c), arrow(-0.22), arrow(0.26), ...[-0.36, 0.36].map((x) => rod([x, 0, -0.05], [x, 1.66, -0.05], 0.028, STEEL)), block([1.0, 0.1, 0.5], [0, 0.05, -0.08], DARK)];
};

/** Valaisimet. Upotetut ovat lähes maan tasassa. */
export const FIXTURES = {
  edge: () => [turned([[0, 0.17], [0.03, 0.17], [0.05, 0.07]], [0, 0, 0], 0x55575a, { axis: 'y', sides: 12 }), turned([[0.04, 0.05], [0.2, 0.05], [0.21, 0.1], [0.27, 0.115]], [0, 0, 0], 0xd9930f, { axis: 'y', sides: 12 }), turned([[0.27, 0.095], [0.34, 0.095], [0.385, 0.06], [0.4, 0.005]], [0, 0, 0], 0xdfe6e2, { axis: 'y', sides: 12, sheet: CLAD.glass })],
  taxi: () => [turned([[0, 0.14], [0.03, 0.14], [0.05, 0.05], [0.24, 0.05], [0.26, 0.085]], [0, 0, 0], 0xc98a12, { axis: 'y', sides: 10 }), turned([[0.26, 0.075], [0.35, 0.07], [0.38, 0.005]], [0, 0, 0], 0x2348c8, { axis: 'y', sides: 10, sheet: CLAD.glass })],
  inset: () => [turned([[0.05, 0.15], [0.075, 0.12], [0.08, 0.005]], [0, 0, 0], 0x6a6d70, { axis: 'y', sides: 12 }), block([0.07, 0.02, 0.05], [0.07, 0.08, 0], 0xdfe6e2), block([0.07, 0.02, 0.05], [-0.07, 0.08, 0], 0xdfe6e2)],
  papi: () => [pressed([[-0.5, 0.45], [-0.5, 0.85], [0.6, 0.85], [0.6, 0.45]], 1.0, 0xc9771a), ...[-0.35, 0, 0.35].map((x) => block([0.2, 0.2, 0.03], [x, 0.65, 0.61], GLASS, { sheet: CLAD.glass })), ...[-0.4, 0.4].flatMap((x) => [-0.35, 0.45].map((z) => rod([x, 0, z], [x, 0.5, z], 0.03, STEEL)))],
};

/** Lähestymisvalojen teline: poikkipuomi pystytolppien varassa. */
export const lightRack = (height, width) => {
  const [half, top] = [width / 2, height - 0.12];
  const posts = Math.max(Math.round(width / 3), 2);
  const at = (n) => -half + (n / (posts - 1)) * width;
  return [
    block([0.12, 0.12, width + 0.5], [0, top, 0], 0xc8501a), block([0.08, 0.08, width + 0.3], [0, top - 0.42, 0], 0xc8501a),
    ...range(posts, (n) => rod([0, 0, at(n)], [0, top, at(n)], 0.05, 0xc8501a)), ...range(posts - 1, (n) => rod([0, 0.15, at(n)], [0, top - 0.42, at(n + 1)], 0.022, 0xb0b2b2, 5)),
    ...range(Math.round(width / 1.4) + 1, (n) => turned([[-0.12, 0.12], [0.1, 0.13], [0.12, 0.02]], [0, top + 0.18, -half + n * 1.4], 0x3a3d40, { axis: 'x', sides: 10 })),
  ];
};
/** Suuntasäteilijä kiitoradan päässä: oranssi antennirivi. */
export const localizer = () => [
  ...range(13, (n) => [block([0.1, 2.1, 0.7], [0, 2.3, -18 + n * 3], 0xc8501a), block([1.5, 0.1, 0.08], [-0.7, 2.7, -18 + n * 3], 0xe4e2da), block([1.2, 0.1, 0.08], [-0.6, 2.1, -18 + n * 3], 0xe4e2da), rod([0, 0, -18 + n * 3], [0, 1.4, -18 + n * 3], 0.06, 0xc8501a)]).flat(),
  block([0.14, 0.14, 37], [0.1, 1.45, 0], 0xc8501a), block([2.6, 2.4, 3.4], [6, 1.2, 14], 0xc8501a), block([2.8, 0.16, 3.6], [6, 2.45, 14], 0xe4e2da),
];
/** Tuulipussi: tuuli puhaltaa suuntaan +z. */
export const windsock = () => {
  const rings = range(11, (n) => {
    const t = n / 10;
    return range(16, (k) => [sin((k / 16) * PI * 2) * (0.46 - 0.24 * t), 6 - 0.9 * t * t + 0.05 * sin(t * 9) + cos((k / 16) * PI * 2) * (0.46 - 0.24 * t), 0.25 + t * 3.5]);
  });
  return [
    ...range(5, (n) => loft(rings.slice(n * 2, n * 2 + 3), { color: n % 2 ? 0xece8dd : 0xe2540e })), ...range(5, (n) => loft(rings.slice(n * 2, n * 2 + 3).map((ring) => ring.map(([x, y, z]) => [x * 0.985, y, z])), { color: 0x9a4a1c, facing: 'in' })),
    rod([0, 0, 0], [0, 6.6, 0], 0.06, 0xe2dfd6, 10), turned([[-0.03, 0.47], [0.03, 0.47]], [0, 6, 0.25], STEEL, { sides: 16 }), rod([0, 6.42, 0], [0, 6.42, 0.3], 0.02, STEEL), rod([0, 5.58, 0], [0, 5.58, 0.3], 0.02, STEEL), block([0.8, 0.12, 0.8], [0, 0.06, 0], 0x8f8c84),
  ];
};
/** Asematason valonheitinmasto: heittimet osoittavat suuntaan +z. */
export const floodMast = (lit, height) => [
  turned([[0, 0.3], [0.05, 0.24], [height, 0.11]], [0, 0, 0], 0x9fa4a8, { axis: 'y', sides: 12 }), turned([[0, 0.55], [0.5, 0.5], [0.55, 0.3]], [0, 0, 0], 0x8f8c84, { axis: 'y', sides: 14, sheet: CLAD.concrete }),
  block([3.4, 0.12, 0.12], [0, height - 0.1, 0.15], 0x6d7276), block([2.8, 0.12, 0.12], [0, height + 0.55, 0.05], 0x6d7276), ...[[0, 4, 3.0], [0.65, 3, 2.3]].flatMap(([rise, most, width]) => range(most, (n) => [
    block([0.62, 0.5, 0.2], [-width / 2 + (n / (most - 1)) * width, height - 0.05 + rise, 0.36], 0x44484c, { rx: 0.75 }),
    block([0.54, 0.42, 0.04], [-width / 2 + (n / (most - 1)) * width, height - 0.13 + rise, 0.44], 0xdfe3e4, { rx: 0.75, glow: 0xf6f3e8, power: lit * 6 }),
  ]).flat()),
];
/** Opastekotelon runko: kilpi tulee erikseen (SIGN_SIZE). */
export const signCase = () => [block([3.1, 0.92, 0.26], [0, 0.78, 0], 0x202226), ...[-1.1, 0, 1.1].map((x) => rod([x, 0, 0], [x, 0.4, 0], 0.04, STEEL)), block([3.3, 0.06, 0.8], [0, 0.03, 0], 0x8f8c84)];
