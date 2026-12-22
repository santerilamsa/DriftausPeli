import * as THREE from 'three';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';

const CONTAINER = [6.06, 2.6, 2.44];
const CONTAINER_COLORS = [0x9c3b2c, 0x2f5f8f, 0x3f7a5a, 0xb5792c, 0x8b9096, 0x7a3550, 0x2f7f86];
const YARD = { left: -300, right: 15, top: -245, bottom: 130 };
const TYRE_STACKS = 760;
const CHUNKS = 16;
const WATER_LEVEL = -1.8;

/** Aaltopellin varjot; väri tulee kontista itsestään. */
function createCorrugation() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = '#d6d6d6';
  context.fillRect(0, 0, 512, 128);
  for (let x = 10; x < 502; x += 15) {
    context.fillStyle = '#8f8f8f';
    context.fillRect(x, 8, 4, 112);
    context.fillStyle = '#f4f4f4';
    context.fillRect(x + 4, 8, 3, 112);
  }
  // Ruostevalumat ja kehys
  const random = createRandom(3);
  for (let i = 0; i < 26; i++) {
    context.fillStyle = `rgb(70 45 30 / ${0.12 + random() * 0.2})`;
    context.fillRect(random() * 512, random() * 60, 2 + random() * 5, 30 + random() * 60);
  }
  context.strokeStyle = '#777777';
  context.lineWidth = 9;
  context.strokeRect(3, 3, 506, 122);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Konttipinot suorina riveinä kaikkialla, missä tie ei kulje. */
function createContainers(samples, random) {
  const [length, height, width] = CONTAINER;
  const items = [];
  const isClear = (x, z) => [-1, 0, 1].every((end) => [-1, 1].every((side) => samples.every(({ position }) =>
    Math.hypot(position.x - x - (end * length) / 2, position.z - z - (side * width) / 2) > EDGE_OFFSET + 1.4)));

  for (let row = 0, z = YARD.top; z < YARD.bottom; row++, z += width + (row % 4 === 3 ? 7 : 0.25)) {
    for (let x = YARD.left; x < YARD.right; x += length + 0.35) {
      if (random() < 0.16 || !isClear(x, z)) continue;
      const stack = 1 + Math.floor(random() * 3);
      for (let level = 0; level < stack; level++) {
        items.push({ x: x + (random() - 0.5) * 0.12, y: (level + 0.5) * height, z });
      }
    }
  }

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(length, height - 0.04, width),
    new THREE.MeshLambertMaterial({ map: createCorrugation() }),
    items.length,
  );
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  items.forEach(({ x, y, z }, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z));
    color.setHex(CONTAINER_COLORS[Math.floor(random() * CONTAINER_COLORS.length)]);
    mesh.setColorAt(i, color.multiplyScalar(0.75 + random() * 0.45));
  });
  return mesh;
}

/** Rengaspinot merkitsevät ajettavan alueen reunan. */
function createTyreStacks(samples) {
  const profile = [];
  for (let tyre = 0; tyre < 3; tyre++) {
    for (const [radius, height] of [[0.4, 0], [0.5, 0.07], [0.5, 0.2], [0.4, 0.27]]) {
      profile.push(new THREE.Vector2(radius, tyre * 0.28 + height));
    }
  }
  profile.push(new THREE.Vector2(0.2, 0.83));
  const geometry = new THREE.LatheGeometry(profile, 10);
  const material = new THREE.MeshLambertMaterial();
  const group = new THREE.Group();
  const matrix = new THREE.Matrix4();
  const colors = [0x2a2b2d, 0x2a2b2d, 0xb8bcc0, 0x2a2b2d, 0x2a2b2d, 0xa33024].map((hex) => new THREE.Color(hex));
  const perChunk = Math.ceil(TYRE_STACKS / CHUNKS);

  for (let first = 0; first < TYRE_STACKS; first += perChunk) {
    const count = Math.min(perChunk, TYRE_STACKS - first);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) {
      const n = first + i;
      const { position, right } = samples[Math.floor((n / TYRE_STACKS) * samples.length)];
      const offset = (n % 2 ? 1 : -1) * (EDGE_OFFSET + 0.5);
      mesh.setMatrixAt(i, matrix.makeTranslation(position.x + right.x * offset, 0, position.z + right.z * offset));
      mesh.setColorAt(i, colors[Math.floor(n / 2) % colors.length]);
    }
    group.add(mesh);
  }
  return group;
}

/** Laatikoista koottu kappale yhdellä piirtokutsulla. parts: [koko, paikka, väri, kallistus]. */
function assemble(parts, material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, parts.length);
  const dummy = new THREE.Object3D();
  parts.forEach(([size, position, color, tilt = 0], i) => {
    dummy.scale.set(...size);
    dummy.position.set(...position);
    dummy.rotation.z = tilt;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(color));
  });
  return mesh;
}

/** Laiturin konttinosturi. Puomi osoittaa merelle (+x). */
function craneParts(z) {
  const paint = 0xb0402a;
  const parts = [];
  for (const side of [-7, 7]) {
    parts.push(
      [[1, 30, 1], [21, 15, z + side], paint],
      [[1, 30, 1], [33, 15, z + side], paint],
      [[12, 1, 0.9], [27, 11, z + side], paint],
      [[16.5, 0.5, 0.5], [27, 20.5, z + side], paint, 0.95],
      [[62, 1.3, 0.9], [36, 30.5, z + side * 0.28], paint],
      [[0.4, 0.4, 14], [21 + (side + 7) * 0.857, 11, z], paint],
    );
  }
  parts.push(
    [[1, 1.2, 15], [21, 29.5, z], paint],
    [[1, 1.2, 15], [33, 29.5, z], paint],
    [[0.9, 14, 0.9], [31, 38, z], paint],
    [[35, 0.3, 0.3], [47, 38, z], 0x55585c, -0.42],
    [[9, 4, 5], [15, 33, z], 0xc9ccd0],
    [[2.6, 2.6, 2.6], [44, 28.4, z], 0xc9ccd0],
  );
  return parts;
}

function shipParts(random, quay) {
  const x = quay + 17;
  const parts = [
    [[26, 11, 150], [x, 3, -60], 0x1c2f4a],
    [[26.2, 1.6, 150.2], [x, -1.2, -60], 0x7a2a20],
    [[24, 22, 12], [x, 19, 4], 0xc4c8cc],
    [[30, 3, 7], [x, 30, 3], 0xc4c8cc],
    [[5, 8, 5], [x, 34, 9], 0x1c2f4a],
  ];
  for (let z = -128; z < -8; z += 12.8) {
    for (let across = -4; across <= 4; across++) {
      const stack = 2 + Math.floor(random() * 4);
      for (let level = 0; level < stack; level++) {
        parts.push([
          [2.4, 2.5, 12.1], [x + across * 2.6, 9.8 + level * 2.6, z],
          CONTAINER_COLORS[Math.floor(random() * CONTAINER_COLORS.length)],
        ]);
      }
    }
  }
  return parts;
}

/** Valopisteet nostureissa ja laivan ikkunoissa. */
function createLightPoints(quay) {
  const parts = [];
  for (const z of [-20, -110]) {
    parts.push([[0.6, 0.6, 0.6], [66, 31.6, z], 0xff3020], [[0.6, 0.6, 0.6], [31, 45.4, z], 0xff3020]);
    for (const x of [16, 27, 40, 52]) parts.push([[1.4, 0.25, 0.5], [x, 29.6, z + 2], 0xfff0d0]);
  }
  for (let floor = 0; floor < 6; floor++) {
    for (let i = 0; i < 8; i++) {
      if ((floor * 5 + i * 3) % 7 > 1) {
        parts.push([[0.1, 0.8, 0.9], [quay + 4.95, 12 + floor * 2.8, -0.8 + i * 1.3], 0xffd9a0]);
        parts.push([[1.2, 0.8, 0.1], [quay + 7 + i * 2.8, 12 + floor * 2.8, -2.05], 0xffd9a0]);
      }
    }
  }
  return assemble(parts, new THREE.MeshBasicMaterial({ fog: false }));
}

/** Konttisatama: varasto, laituri, nosturit, laiva ja meri. */
export function createHarbour({ samples }, surfaces, quay) {
  const random = createRandom(21);
  const group = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial();

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 1200).rotateX(-Math.PI / 2),
    surfaces.apply(new THREE.MeshLambertMaterial({ color: 0x0a0f16 }), { wetness: 1, grain: 0.4 }),
  );
  water.position.set(quay + 300, WATER_LEVEL, -50);

  group.add(
    water,
    createContainers(samples, random),
    createTyreStacks(samples),
    assemble([
      [[1.2, 2.4, 1200], [quay - 0.6, -0.95, -50], 0x8a8a86], // laiturin reuna
      ...craneParts(-20), ...craneParts(-110), ...shipParts(random, quay),
    ], paint),
    createLightPoints(quay),
  );
  return group;
}
