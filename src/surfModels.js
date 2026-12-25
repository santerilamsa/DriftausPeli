import * as THREE from 'three';
import { ball, box, paint, tube } from './props.js';

/** Surffikentän esineet. Etupuoli on +x-suunnassa eli merelle päin. Funktio saa valojen määrän 0…1, kun esineessä on valoja. */
const [BAMBOO, PLANK, DARK, THATCH, WHITE] = [0xb08f58, 0x8c6f4e, 0x5a4632, 0xa08552, 0xe8e4da];
const WARM = 0xffb566;
const each = (values, make) => values.flatMap(make);
const lump = ([w, h, d], [x, y, z], color, round = 8) => paint(new THREE.SphereGeometry(1, round, Math.max(round - 2, 4)).scale(w, h, d).translate(x, y, z), color);

function rod(a, b, radius, color, sides = 5) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const way = to.clone().sub(from);
  const spin = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  return paint(new THREE.CylinderGeometry(radius, radius, way.length(), sides).applyQuaternion(spin).translate(...from.add(to).multiplyScalar(0.5).toArray()), color);
}

/** Olkikatto: päällekkäiset, reunastaan rispaantuneet kerrokset. */
function thatch([w, d], [x, y, z], rise) {
  return each([0, 1, 2, 3], (n) => {
    const [low, high] = [1 - n * 0.23, 1 - (n + 1.35) * 0.23];
    const roof = new THREE.CylinderGeometry(Math.max(high, 0.02) * Math.SQRT1_2, low * Math.SQRT1_2, rise * 0.31, 44, 1, true).rotateY(Math.PI / 4);
    const position = roof.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      // Ympyrästä pyöreäkulmaiseksi suorakulmioksi, alareuna rispaantuu
      const [px, pz] = [position.getX(i), position.getZ(i)];
      const square = Math.SQRT2 / Math.max((Math.abs(px) ** 5 + Math.abs(pz) ** 5) ** 0.2 / Math.hypot(px, pz), 0.71) / 1.41;
      const loose = position.getY(i) < 0 ? 0.09 * Math.sin(i * 12.9) : 0;
      position.setXYZ(i, px * square * w * (1 + loose * 0.3), position.getY(i) + loose + rise * (0.15 + n * 0.23), pz * square * d * (1 + loose * 0.3));
    }
    roof.computeVertexNormals();
    return paint(roof.translate(x, y, z), [0x8a7044, 0x9c8150, 0xa88c58, 0x927748][n]);
  });
}
const pane = (at, size, lit, power = 0.8) => box([0.05, ...size], at, lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit * power });
/** Lautalankut pystyyn hiekkaan. */
const board = (x, z, color, stripe, lean = 0.1) => [
  paint(new THREE.SphereGeometry(1, 10, 10).scale(0.045, 1.02, 0.27).rotateZ(lean).translate(x, 0.92, z), color),
  paint(new THREE.SphereGeometry(1, 8, 8).scale(0.05, 0.9, 0.035).rotateZ(lean).translate(x, 0.92, z), stripe),
];

/** Rannalla seisova ihminen: shortsit tai uimapuku. pose nostaa kädet: 0 alhaalla, 1 toinen ylhäällä, 2 kuvaa puhelimella. */
export const beachgoer = (shirt, shorts, skin, hair, pose = 0) => {
  const arm = (side) => {
    const shoulder = [0, 1.36, side * 0.2];
    const [elbow, hand] = pose === 1 && side > 0 ? [[0.06, 1.62, 0.32], [0.05, 1.92, 0.24]] : pose === 2 ? [[0.12, 1.16, side * 0.24], [0.32, 1.42, side * 0.06]] : [[-0.02, 1.1, side * 0.27], [0.08, 0.86, side * 0.27]];
    return [rod(shoulder, elbow, 0.045, shirt), rod(elbow, hand, 0.035, skin), lump([0.045, 0.05, 0.045], hand, skin, 5)];
  };
  return [
    ...each([-0.09, 0.09], (z) => [rod([0, 0.84, z], [0.02, 0.45, z * 1.15], 0.075, shorts, 6), rod([0.02, 0.5, z * 1.15], [0, 0.05, z * 1.2], 0.048, skin), lump([0.12, 0.035, 0.05], [0.05, 0.035, z * 1.2], skin, 5)]),
    lump([0.12, 0.14, 0.165], [0, 0.88, 0], shorts), lump([0.115, 0.27, 0.165], [0, 1.14, 0], shirt), lump([0.105, 0.1, 0.2], [0, 1.33, 0], shirt),
    ...arm(-1), ...arm(1), rod([0, 1.38, 0], [0.01, 1.52, 0], 0.05, skin), lump([0.095, 0.115, 0.08], [0.015, 1.6, 0], skin), lump([0.1, 0.1, 0.092], [-0.018, 1.645, 0], hair),
  ];
};
/** Istuva ihminen, esimerkiksi pyyhkeellä. */
const sitter = (shirt, shorts, skin, hair) => [
  ...each([-0.09, 0.09], (z) => [rod([0, 0.12, z], [0.38, 0.36, z * 1.4], 0.07, shorts, 6), rod([0.38, 0.36, z * 1.4], [0.62, 0.05, z * 1.4], 0.047, skin)]),
  lump([0.13, 0.12, 0.17], [-0.02, 0.13, 0], shorts), lump([0.115, 0.27, 0.165], [-0.06, 0.42, 0], shirt), lump([0.1, 0.09, 0.195], [-0.07, 0.61, 0], shirt),
  ...each([-1, 1], (side) => [rod([-0.07, 0.62, side * 0.19], [-0.24, 0.34, side * 0.27], 0.043, shirt), rod([-0.24, 0.34, side * 0.27], [-0.32, 0.04, side * 0.27], 0.034, skin)]),
  rod([-0.07, 0.66, 0], [-0.05, 0.8, 0], 0.05, skin), lump([0.095, 0.115, 0.08], [-0.03, 0.88, 0], skin), lump([0.1, 0.1, 0.092], [-0.065, 0.92, 0], hair),
];
const [SKINS, HAIR] = [[0xc68f6c, 0x8a5a3c, 0xe0ac88, 0x6d452e], [0x2a1c14, 0xb58a4c, 0x4a2f1c, 0x15110f]];
const TOPS = [[0xd8462e, 0x20405e], [0xf0ece2, 0x2f7f86], [0xe9b23a, 0x3a3f46], [0x3f8fb0, 0xd9cfb8], [0xc77d9a, 0x26303c], [0x2f7a56, 0xe4ddca], [0x23282f, 0xc9502c], [0xe07a3c, 0x354a6a]];
export const PEOPLE = TOPS.map(([shirt, shorts], n) => () => beachgoer(shirt, shorts, SKINS[n % 4], HAIR[(n * 3 + 1) % 4], n % 3));
export const SITTERS = TOPS.slice(0, 4).map(([shirt, shorts], n) => () => sitter(shirt, shorts, SKINS[(n + 2) % 4], HAIR[n]));

export const SURF_MODELS = {
  /** Rantamaja paaluilla: terassi, portaat, liukuovi ja olkikatto. */
  hut: (lit) => [
    ...each([-2.2, 0, 2.2], (x) => each([-2.4, 2.4], (z) => tube([0.13, 0.15, 2.6], [x, -0.2, z], DARK, { sides: 7 }))),
    box([6.6, 0.14, 5.6], [0.6, 1.02, 0], PLANK), ...Array.from({ length: 9 }, (_, n) => box([0.03, 0.02, 5.6], [-2.4 + n * 0.75, 1.1, 0], 0x6f573c)),
    box([3.9, 2.4, 4.7], [-0.6, 2.28, 0], BAMBOO), ...Array.from({ length: 16 }, (_, n) => tube([0.05, 0.05, 2.4], [1.37, 2.28, -2.3 + n * 0.306], n % 2 ? 0xa1814d : 0xbb9a62, { sides: 5 })),
    box([0.1, 2.1, 2.1], [1.4, 2.12, 0.4], DARK), pane([1.46, 2.14, -0.1], [1.9, 0.94], lit, 0.7), pane([1.46, 2.14, 0.92], [1.9, 0.94], lit, 0.7), pane([1.46, 2.35, -1.6], [0.9, 0.8], lit, 0.5),
    ...each([-2.5, 2.5], (z) => [tube([0.09, 0.1, 2.5], [3.4, 2.3, z], DARK, { sides: 7 }), rod([3.5, 1.95, z], [1.4, 1.95, z], 0.035, DARK), rod([3.5, 1.5, z], [1.4, 1.5, z], 0.025, DARK)]),
    rod([3.5, 1.95, -2.5], [3.5, 1.95, -0.8], 0.035, DARK), rod([3.5, 1.95, 0.8], [3.5, 1.95, 2.5], 0.035, DARK),
    ...[0, 1, 2, 3].map((n) => box([0.32, 0.07, 1.4], [4.06 + n * 0.3, 0.82 - n * 0.26, 0], PLANK)),
    ...thatch([4.9, 4.2], [0.5, 3.15, 0], 2.9), lump([0.09, 0.12, 0.09], [2.6, 3, 1.5], lit ? 0x000000 : WHITE, 6), box([0.1, 0.12, 0.1], [2.6, 3, 1.5], 0x000000, { glow: WARM, power: lit * 3 }),
    ...each([-1, 1], (side) => rod([3.1, 2.7, side * 1.9], [2.2, 1.7, side * 0.9], 0.014, 0xd8cfb8)), lump([0.75, 0.16, 0.24], [2.65, 1.85, 1.4], 0xc9502c),
  ],
  /** Rantabaari: tiski, jakkarat, hyllyt ja lautakyltti. */
  bar: (lit) => [
    ...each([-2.4, 2.4], (x) => each([-3.4, 3.4], (z) => tube([0.11, 0.13, 2.9], [x, 1.45, z], DARK, { sides: 7 }))),
    box([0.5, 1.05, 6.4], [1.9, 0.52, 0], BAMBOO), box([0.8, 0.08, 6.8], [2, 1.1, 0], PLANK), box([0.4, 2.2, 6.2], [-1.9, 1.1, 0], 0x6f573c),
    ...each([1.1, 1.6], (y) => Array.from({ length: 13 }, (_, n) => tube([0.04, 0.05, 0.3], [-1.62, y + 0.18, -2.8 + n * 0.46], [0x2f6b46, 0xb8742c, 0xd9d6c8, 0x7f2d24][(n + (y > 1.2 ? 1 : 0)) % 4], { sides: 5 }))),
    ...Array.from({ length: 6 }, (_, n) => tube([0.17, 0.17, 0.06], [2.95, 0.74, -2.8 + n * 1.12], 0xc9502c, { sides: 9 })), ...Array.from({ length: 6 }, (_, n) => tube([0.03, 0.05, 0.72], [2.95, 0.36, -2.8 + n * 1.12], DARK, { sides: 5 })),
    ...thatch([5, 6.4], [0, 2.75, 0], 2.6),
    ...Array.from({ length: 9 }, (_, n) => ball(0.055, [2.9, 2.62 - 0.12 * Math.sin((n % 4) * 0.785), -3.4 + n * 0.85], lit ? 0x000000 : WHITE, { glow: 0xffc88a, power: lit * 5 })),
    box([0.3, 0.1, 6], [1.4, 2.6, 0], 0x000000, { glow: WARM, power: lit * 0.6 }),
  ],
  /** Pelastustorni: koppi jaloilla, luiska, pelastusrengas ja lippu. */
  tower: (lit) => [
    ...each([-1.3, 1.3], (x) => each([-1.3, 1.3], (z) => rod([x * 1.18, -0.8, z * 1.18], [x, 2.3, z], 0.08, WHITE, 6))),
    ...each([-1, 1], (side) => [rod([-1.5, 0.2, side * 1.5], [1.35, 2, side * 1.35], 0.04, WHITE), rod([1.5, 0.2, side * 1.5], [-1.35, 2, side * 1.35], 0.04, WHITE)]),
    box([4, 0.12, 3.6], [0.3, 2.36, 0], PLANK), box([2.3, 2, 2.6], [-0.4, 3.42, 0], 0xd9a62e), box([2.34, 0.5, 2.64], [-0.4, 2.7, 0], 0xc23a22),
    pane([0.78, 3.75, 0], [0.85, 2.2], lit * 0.6, 0.5), ...each([-1, 1], (side) => box([1.7, 0.85, 0.05], [-0.4, 3.75, side * 1.31], 0x2c3740)),
    box([3.6, 0.1, 3.4], [0.1, 4.55, 0], WHITE, { rz: -0.07 }), ...each([-1.7, 1.7], (z) => [rod([2.2, 2.4, z], [2.2, 3.35, z], 0.035, WHITE), rod([2.2, 3.35, z], [0.75, 3.35, z], 0.03, WHITE)]), rod([2.2, 3.35, -1.7], [2.2, 3.35, 0.4], 0.03, WHITE),
    box([4.4, 0.08, 1.1], [-3.6, 1.15, 0], PLANK, { rz: 0.52 }), paint(new THREE.TorusGeometry(0.3, 0.08, 6, 14).rotateY(Math.PI / 2).translate(0.84, 2.95, 1), 0xe4582c),
    rod([-1.3, 4.5, 1.2], [-1.3, 7, 1.2], 0.03, WHITE), box([0.02, 0.55, 0.95], [-1.3, 6.65, 1.7], 0xd8321e), box([0.022, 0.27, 0.95], [-1.3, 6.38, 1.7], 0xe8c02c),
  ],
  /** Tuomaritorni: kaksikerroksinen teline, katos ja tuomarit pöydän ääressä. */
  judges: (lit) => [
    ...each([-1.7, 1.7], (x) => each([-2.8, 0, 2.8], (z) => tube([0.05, 0.05, 7], [x, 2.7, z], 0xa9adb0, { sides: 6 }))),
    ...each([-1, 1], (side) => [rod([side * 1.7, -0.5, -2.8], [side * 1.7, 2.7, 0], 0.03, 0xa9adb0), rod([side * 1.7, 2.7, 0], [side * 1.7, -0.5, 2.8], 0.03, 0xa9adb0)]),
    box([3.8, 0.1, 6], [0, 2.8, 0], PLANK), box([0.7, 0.06, 5.2], [1.2, 3.66, 0], WHITE), box([0.05, 0.95, 5.8], [1.78, 3.2, 0], 0x1d5f73),
    paint(new THREE.CylinderGeometry(0.4, 4.6, 1.3, 4, 1).rotateY(Math.PI / 4).scale(0.66, 1, 1).translate(0, 6.8, 0), 0xf0ede4), box([4.3, 0.34, 6.5], [0, 6.08, 0], 0x1d5f73),
    ...each([-1.9, -0.6, 0.7, 2], (z, n) => beachgoer(TOPS[n][0], 0x2a3038, SKINS[n], HAIR[n]).map((part) => part.translate(0.55, 2.85, z))),
    ...each([-2.2, 2.2], (z) => box([0.5, 0.7, 0.45], [1.5, 5.4, z], 0x1c1e21)), box([0.2, 0.08, 5], [0.6, 5.86, 0], lit ? 0x000000 : WHITE, { glow: 0xfff0d2, power: lit * 1.6 }),
  ],
  parasol: () => [
    rod([0, -0.3, 0], [0.16, 2.2, 0], 0.025, WHITE), ...each([0, 1], (n) => Array.from({ length: 4 }, (_, i) => paint(new THREE.ConeGeometry(1.35, 0.5, 2, 1, true, ((i * 2 + n) * Math.PI) / 4, Math.PI / 4).translate(0.15, 2.05, 0), n ? 0xf2eee4 : 0xffffff))),
  ],
  towel: () => [box([1.9, 0.03, 0.85], [0, 0.03, 0], 0xffffff), box([0.16, 0.034, 0.86], [0.7, 0.031, 0], WHITE), box([0.16, 0.034, 0.86], [-0.7, 0.031, 0], WHITE)],
  /** Lautateline: kuusi lautaa pystyssä puomia vasten. */
  rack: () => [
    ...each([-1.9, 1.9], (z) => rod([-0.25, -0.2, z], [-0.25, 1.15, z], 0.05, DARK)), rod([-0.25, 1.1, -2], [-0.25, 1.1, 2], 0.04, DARK),
    ...board(0, -1.6, 0xf0ebdd, 0xc9502c), ...board(0, -0.95, 0x2f7f86, 0xf0ebdd), ...board(0, -0.3, 0xf0ebdd, 0x23405e), ...board(0, 0.35, 0xe9b23a, 0xf0ebdd), ...board(0, 1, 0xf0ebdd, 0x2f7a56), ...board(0, 1.6, 0xd8462e, 0xf0ebdd),
  ],
  /** Soihtu rannalla. */
  torch: () => [rod([0, -0.4, 0], [0, 1.75, 0], 0.028, BAMBOO), tube([0.085, 0.05, 0.26], [0, 1.84, 0], DARK, { sides: 7 })],
  /** Nuotio: kivikehä ja halot. */
  fire: (lit) => [
    ...Array.from({ length: 10 }, (_, n) => lump([0.17, 0.12, 0.14], [Math.cos(n * 0.628) * 0.75, 0.05, Math.sin(n * 0.628) * 0.75], n % 2 ? 0x5b554e : 0x6b645b, 6)),
    ...Array.from({ length: 6 }, (_, n) => rod([Math.cos(n * 1.047) * 0.55, 0.05, Math.sin(n * 1.047) * 0.55], [-Math.cos(n * 1.047) * 0.07, 0.62, -Math.sin(n * 1.047) * 0.07], 0.055, 0x2e2119)), lump([0.36, 0.09, 0.36], [0, 0.07, 0], 0x120a06, 8), lump([0.3, 0.1, 0.3], [0, 0.08, 0], 0x000000), box([0.4, 0.06, 0.4], [0, 0.14, 0], 0x1a100a, { glow: 0xff5a1a, power: lit * 2.2 }),
    ...each([0.6, 2.6, 4.4], (a) => rod([Math.cos(a) * 1.9 - Math.sin(a) * 0.9, 0.16, Math.sin(a) * 1.9 + Math.cos(a) * 0.9], [Math.cos(a) * 1.9 + Math.sin(a) * 0.9, 0.16, Math.sin(a) * 1.9 - Math.cos(a) * 0.9], 0.17, 0x6d543a, 7)),
  ],
  /** Mainostaulun puinen jalusta (taulun leveys z-suunnassa 5 m). */
  frame: () => [...each([-2.3, 0, 2.3], (z) => [rod([-0.08, -0.4, z], [-0.08, 1.2, z], 0.05, DARK), rod([-0.08, 0.95, z], [-0.8, -0.1, z], 0.035, DARK)]), box([0.04, 0.95, 5.05], [-0.03, 0.72, 0], 0x3a3f46)],
  /** Laiturin pään katos penkkeineen. */
  gazebo: (lit) => [
    box([5.4, 0.12, 5.4], [0, 0.94, 0], PLANK), ...each([-2.3, 2.3], (x) => each([-2.3, 2.3], (z) => [tube([0.1, 0.1, 2.6], [x, 2.2, z], DARK, { sides: 7 }), tube([0.15, 0.17, 5], [x, -1.4, z], DARK, { sides: 7 })])),
    ...thatch([4.4, 4.4], [0, 3.35, 0], 2.4), ...each([-2.3, 2.3], (z) => [rod([-2.3, 1.85, z], [2.3, 1.85, z], 0.04, DARK), box([3.6, 0.06, 0.45], [0, 1.4, z * 0.85], PLANK)]), rod([2.3, 1.85, -2.3], [2.3, 1.85, 2.3], 0.04, DARK),
    ball(0.12, [0, 3.2, 0], lit ? 0x000000 : WHITE, { glow: 0xffc88a, power: lit * 5 }),
  ],
  /** Poiju: kartiomainen runko, kohoaa vedestä. */
  buoy: (lit) => [
    tube([0.62, 0.5, 0.7], [0, 0.05, 0], 0xe2571f, { sides: 14 }), tube([0.12, 0.5, 1.2], [0, 1, 0], 0xe2571f, { sides: 14 }), tube([0.29, 0.35, 0.22], [0, 1.02, 0], WHITE, { sides: 14 }),
    tube([0.04, 0.04, 0.4], [0, 1.78, 0], DARK, { sides: 6 }), ball(0.09, [0, 2, 0], lit ? 0x000000 : 0xd8d3c4, { glow: 0xff7a3a, power: lit * 5 }),
  ],
  /** Purjevene ankkurissa, purje kääritty. */
  yacht: (lit) => [
    paint(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5).scale(1.75, 1.5, 5.6).translate(0, 1.15, 0), 0xf2f0ea), box([3.1, 0.06, 0.1], [0, 1.14, 0], WHITE),
    paint(new THREE.CylinderGeometry(1, 1, 0.08, 24).scale(1.74, 1, 5.58).translate(0, 1.15, 0), 0xb08d62), paint(new THREE.SphereGeometry(1, 14, 8).scale(1.05, 0.62, 2.5).translate(0, 1.25, 0.5), 0xefece4),
    ...each([-1, 1], (side) => box([0.05, 0.2, 2.4], [side * 0.98, 1.45, 0.5], lit ? 0x000000 : 0x2c3740, { glow: WARM, power: lit * 1.2 })),
    rod([0, 1, 0.9], [0, 13, 0.9], 0.07, 0xc9ccce, 6), rod([0, 2.4, 0.8], [0, 2.5, -3.6], 0.06, 0xc9ccce, 6), rod([0, 2.62, 0.6], [0, 2.7, -3.5], 0.16, 0x24507e, 7),
    ...[[0, 1.4, 5.5], [0, 1.3, -5.3], [1.6, 1.2, 0.6], [-1.6, 1.2, 0.6]].map((to) => rod([0, 12.8, 0.9], to, 0.012, 0x9a9da0, 3)), ball(0.12, [0, 13.1, 0.9], lit ? 0x000000 : WHITE, { glow: 0xfff0d2, power: lit * 5 }),
  ],
  /** Lautansa päällä istuva surffaaja, joka odottaa aaltoa (keula +z). */
  waiting: (n) => [
    paint(new THREE.SphereGeometry(1, 14, 8).scale(0.28, 0.06, 1.05).rotateX(-0.2).translate(0, 0.05, 0.25), [0xf0ebdd, 0xe9b23a, 0x9fd0d0][n % 3]),
    lump([0.17, 0.13, 0.13], [0, 0.18, 0], 0x1c2126), lump([0.17, 0.28, 0.12], [0, 0.46, -0.02], [0x1c2126, 0x23405e, 0x8f2f22][n % 3]), lump([0.2, 0.1, 0.11], [0, 0.64, -0.02], [0x1c2126, 0x23405e, 0x8f2f22][n % 3]),
    ...each([-1, 1], (side) => [rod([side * 0.1, 0.16, 0], [side * 0.3, 0.12, 0.34], 0.07, 0x1c2126), rod([side * 0.3, 0.12, 0.34], [side * 0.34, -0.3, 0.3], 0.05, SKINS[n % 4]), rod([side * 0.2, 0.64, 0], [side * 0.27, 0.36, 0.1], 0.045, 0x1c2126), rod([side * 0.27, 0.36, 0.1], [side * 0.16, 0.18, 0.34], 0.036, SKINS[n % 4])]),
    rod([0, 0.68, 0], [0, 0.82, 0], 0.05, SKINS[n % 4]), lump([0.08, 0.115, 0.095], [0, 0.9, 0.02], SKINS[n % 4]), lump([0.092, 0.1, 0.1], [0, 0.945, -0.02], HAIR[n % 4]),
  ],
};
