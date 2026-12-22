import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { createBirchCrown, createFoliageMaterial } from './forest.js';
import { NEON } from './neon.js';
import { ball, box, buildModel, createPropMaterial, repeatModel, tube, unlit } from './props.js';
import { createPlantTextures } from './textures.js';

const WARM = 0xffd9a0;
const LAMP_RING = 0.5; // osuus aukion säteestä
const TREE_RING = 0.76;

/** Paikat ympyrällä aukion keskipisteen ympäri. Paikallinen +z osoittaa keskelle. */
const ring = ({ x, z }, radius, count, first = 0) => Array.from({ length: count }, (_, i) => {
  const angle = ((i + first) / count) * Math.PI * 2;
  return { x: x + Math.sin(angle) * radius, z: z + Math.cos(angle) * radius, turn: angle + Math.PI };
});

/** Aukion kalusteet. Kaikki mahtuvat säteen radius sisään. */
export function planSquare(square, random) {
  const { radius } = square;
  const trees = ring(square, radius * TREE_RING, 14, 0.5).map((spot) => ({ ...spot, scale: 0.85 + random() * 0.35, turn: random() * 6 }));
  const lamps = ring(square, radius * LAMP_RING, 8);
  const benches = ring(square, radius * 0.38, 8, 0.5).map((spot) => ({ ...spot, turn: spot.turn + Math.PI }));
  const kiosks = ring(square, radius * 0.62, 3, 0.4).map((spot) => ({ ...spot, turn: spot.turn + Math.PI }));
  const walkers = Array.from({ length: 16 }, () => {
    const [angle, away] = [random() * Math.PI * 2, radius * (0.28 + random() * 0.6)];
    return { x: square.x + Math.sin(angle) * away, z: square.z + Math.cos(angle) * away, turn: random() * 6.3, scale: 0.94 + random() * 0.12, color: 0x3a4a5c };
  }).filter(({ x, z }) => [...trees, ...kiosks].every((other) => Math.hypot(other.x - x, other.z - z) > 3));
  return { trees, lamps, benches, kiosks, walkers };
}

const trunkParts = (height) => [
  tube([0.13, 0.2, height], [0, height / 2, 0], 0x3a2e26, { sides: 7 }), box([1.7, 0.4, 1.7], [0, 0.2, 0], 0x77746d),
];

/** Päivällä latvojen lehdet erottuvat. */
function createCrowns(trees, random) {
  const crowns = new THREE.InstancedMesh(createBirchCrown(random, 64), createFoliageMaterial(createPlantTextures(false).leaves, 1.7), trees.length);
  const dummy = new THREE.Object3D();
  trees.forEach(({ x, z, turn, scale }, i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.y = turn;
    dummy.scale.set(1.15 * scale, 7.6 * scale, 1.15 * scale);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, new THREE.Color().setHSL(0.28 + random() * 0.05, 0.35, 0.62 + random() * 0.14));
  });
  return crowns;
}

/** Puu, jonka latvassa on valonauhoja. */
function treeParts(random) {
  // Latva pienistä oksaryppäistä: [x, y, z, säde]
  const crown = Array.from({ length: 26 }, (_, i) => {
    const [turn, rise] = [i * 2.4, 1 - (2 * (i + 0.5)) / 26];
    const flat = Math.sqrt(1 - rise * rise) * 1.75;
    return [Math.sin(turn) * flat, 5.3 + rise * 1.7, Math.cos(turn) * flat, 0.62 + random() * 0.34];
  });
  return [
    ...trunkParts(3.6),
    ball(1.7, [0, 5.3, 0], 0x0b0f09),
    ...crown.map(([x, y, z, size]) => ball(size, [x, y, z], [0x2c3c22, 0x223019, 0x384826][Math.floor(random() * 3)], { glow: 0xffb060, power: 0.012 })),
    ...Array.from({ length: 60 }, () => {
      const [x, y, z, size] = crown[Math.floor(random() * crown.length)];
      const [turn, rise] = [random() * Math.PI * 2, random() * 1.6 - 0.8];
      const flat = Math.sqrt(1 - rise * rise) * size;
      return box([0.09, 0.09, 0.09], [x + Math.sin(turn) * flat, y + rise * size, z + Math.cos(turn) * flat], 0xffffff, { glow: 0xffc070, power: 3.2 });
    }),
  ];
}

const lampParts = () => [
  tube([0.06, 0.1, 4], [0, 2, 0], 0x2b2e33, { sides: 7 }), box([1.5, 0.07, 0.07], [0, 3.9, 0], 0x2b2e33),
  ...[-0.75, 0.75].map((x) => ball(0.24, [x, 4.1, 0], 0xffffff, { glow: WARM, power: 3.4 })),
  ball(0.28, [0, 4.35, 0], 0xffffff, { glow: WARM, power: 3.4 }),
];

const benchParts = () => [
  ...[0.44, 0.44, 0.44].map((y, i) => box([2.1, 0.06, 0.13], [0, y, i * 0.17 - 0.17], 0x7a5a3a)),
  ...[0.68, 0.86].map((y) => box([2.1, 0.12, 0.05], [0, y, -0.28], 0x7a5a3a)),
  ...[-0.85, 0.85].map((x) => box([0.08, 0.9, 0.5], [x, 0.44, -0.08], 0x2b2e33)),
];

/** Kioski: luukku ja valot suuntaan +z. */
const kioskParts = () => [
  box([4.2, 2.7, 2.6], [0, 1.35, 0], 0x2f4a48), box([4.8, 0.2, 3.4], [0, 2.8, 0.2], 0x1d2022),
  box([3.4, 1.15, 0.1], [0, 1.65, 1.3], 0x000000, { glow: 0xffc27a, power: 1.1 }), box([3.6, 0.08, 0.5], [0, 1.05, 1.5], 0x9a8a70),
  ...Array.from({ length: 6 }, (_, i) => box([0.6, 0.05, 1.1], [(i - 2.5) * 0.6, 2.42, 1.85], i % 2 ? 0xc9c3b4 : 0x9c2f2a, { rx: 0.35 })),
  ...[-1.1, -0.2, 0.7].map((x, i) => box([0.5, 0.45, 0.04], [x, 1.5, 1.37], [0x8a3a22, 0x2a5a48, 0x8a7a2a][i])),
];

/** Suihkulähde ja sen keskellä valaistu kellotorni. */
function monumentParts() {
  const stone = 0x8f8a80;
  const jets = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    return tube([0.03, 0.09, 2.1], [Math.sin(angle) * 3.6, 1.5, Math.cos(angle) * 3.6], 0xbfd8e8, { sides: 5, glow: 0x86c8ff, power: 0.7 });
  });
  const side = (i) => [Math.sin((i * Math.PI) / 2), Math.cos((i * Math.PI) / 2), (i * Math.PI) / 2];
  return [
    tube([6.6, 6.8, 0.28], [0, 0.14, 0], 0x6f6b64, { sides: 32 }), tube([5.6, 5.8, 0.75], [0, 0.42, 0], stone, { sides: 32 }),
    tube([5.1, 5.1, 0.04], [0, 0.81, 0], 0x0c2430, { sides: 32, glow: 0x2a8ad0, power: 0.32 }), ...jets,
    tube([1.9, 2.2, 1.5], [0, 0.9, 0], stone, { sides: 8 }), box([1.7, 9.5, 1.7], [0, 6, 0], stone, { glow: 0xffb468, power: 0.1 }),
    box([2.2, 0.35, 2.2], [0, 9.3, 0], stone, { glow: 0xffb468, power: 0.16 }), box([2.1, 2.2, 2.1], [0, 10.6, 0], stone, { glow: 0xffb468, power: 0.2 }),
    box([2.5, 0.3, 2.5], [0, 11.8, 0], stone), tube([0.05, 1.5, 2.4], [0, 13.1, 0], 0x35574e, { sides: 4 }), tube([0.03, 0.05, 1.6], [0, 15, 0], 0xb89a50, { sides: 5 }),
    ...[0, 1, 2, 3].flatMap((i) => {
      const [sin, cos, turn] = side(i);
      const face = (out, x, y) => [sin * out + cos * x, y, cos * out - sin * x];
      return [
        box([1.6, 1.6, 0.05], face(1.07, 0, 10.6), 0xffffff, { ry: turn, glow: 0xfff0d0, power: 1.5 }),
        box([0.09, 0.62, 0.05], face(1.12, 0, 10.88), 0x101010, { ry: turn }), box([0.44, 0.09, 0.05], face(1.12, 0.2, 10.6), 0x101010, { ry: turn }),
      ];
    }),
  ];
}

/** Kivetty aukio kadun kiertäessä sen ympäri. Palauttaa myös kioskien neonkyltit ja lamppujen kajon. */
export function createSquare(square, plan, surfaces, pavement, random, day = false) {
  const object = new THREE.Group();
  const paving = new THREE.CircleGeometry(square.radius, 48).rotateX(-Math.PI / 2);
  const [position, uv] = [paving.getAttribute('position'), paving.getAttribute('uv')];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), position.getZ(i));
  const floor = new THREE.Mesh(paving.translate(square.x, 0.04, square.z), surfaces.apply(
    new THREE.MeshLambertMaterial({ color: pavement }), { wetness: 0.7, grain: 0.7, paving: true },
  ));
  floor.renderOrder = 0.4;
  object.add(floor);

  const plain = createPropMaterial();
  // Kauempaa aukio jää talojen taakse.
  const furniture = [];
  const add = (parts, places) => furniture.push(repeatModel(day ? unlit(buildModel(parts)) : buildModel(parts), plain, places));
  add(monumentParts(), [{ ...square }]);
  add(day ? trunkParts(5.6) : treeParts(random), plan.trees);
  if (day) furniture.push(createCrowns(plan.trees, random));
  add(lampParts(), plan.lamps);
  add(benchParts(), plan.benches);
  add(kioskParts(), plan.kiosks);
  object.add(onlyNear(furniture, 90));

  const dummy = new THREE.Object3D();
  const signs = plan.kiosks.map(({ x, z, turn }, i) => {
    dummy.position.set(x, 3.4, z);
    dummy.rotation.y = turn;
    dummy.translateZ(1.7);
    dummy.scale.set(4, 1, 1);
    dummy.updateMatrix();
    return { matrix: dummy.matrix.clone(), image: [2, 0, 8][i], color: [0xff5a1f, 0xff2a6d, 0x25d5ff][i], brightness: 1.3 };
  });
  signs.push(...plan.lamps.map(({ x, z }) => ({
    matrix: new THREE.Matrix4().makeScale(2.4, 2.4, 1).setPosition(x, 4.1, z), image: NEON.dot, color: WARM, brightness: 0.7,
  })));
  const pools = [{ ...square, color: 0x58b0ff, size: 26 }, ...plan.lamps.map(({ x, z }) => ({ x, z, color: 0xffb060, size: 19 }))]
    .map(({ x, z, color, size }) => ({ position: new THREE.Vector3(x, 0, z), color, size }));
  return { object, signs, pools };
}
