import * as THREE from 'three';

export const ROAD_WIDTH = 12;
export const RAIL_OFFSET = ROAD_WIDTH / 2 + 1.6; // kaiteen etäisyys keskilinjasta
const SAMPLES = 800;

// Tien keskilinja ylhäältä katsottuna (x, z). Suljettu lenkki.
const CONTROL_POINTS = [
  [0, 0], [0, -70], [-30, -130], [-100, -150], [-150, -205],
  [-230, -200], [-255, -130], [-205, -80], [-215, -10], [-175, 60],
  [-100, 50], [-60, 95], [-10, 75],
];

/** Tasavälein otetut pisteet: sijainti, kulkusuunta ja suunta oikealle. */
export function createTrack() {
  const curve = new THREE.CatmullRomCurve3(
    CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  curve.arcLengthDivisions = 2000;

  const samples = [];
  for (let i = 0; i < SAMPLES; i++) {
    const position = curve.getPointAt(i / SAMPLES);
    const tangent = curve.getTangentAt(i / SAMPLES);
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x);
    samples.push({ position, tangent, right });
  }
  return { samples, length: curve.getLength() };
}

/** Tietä seuraava nauha kahden poikkileikkauspisteen [sivusiirtymä, korkeus] välissä. */
function ribbon(samples, from, to, material) {
  const vertices = [];
  const indices = [];
  const count = samples.length;

  samples.forEach(({ position, right }, i) => {
    for (const [offset, height] of [from, to]) {
      vertices.push(position.x + right.x * offset, height, position.z + right.z * offset);
    }
    const a = i * 2;
    const c = ((i + 1) % count) * 2;
    indices.push(a, a + 1, c, a + 1, c + 1, c);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function createRoad({ samples }) {
  const group = new THREE.Group();
  const half = ROAD_WIDTH / 2;

  const gravel = new THREE.MeshLambertMaterial({ color: 0x3b382f });
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x34373c, roughness: 0.75 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.6 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd09a2c, roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x8b929a, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide,
  });

  const line = (center, width, material) =>
    ribbon(samples, [center - width / 2, 0.06], [center + width / 2, 0.06], material);

  group.add(
    ribbon(samples, [-half - 2.5, 0.02], [half + 2.5, 0.02], gravel),
    ribbon(samples, [-half, 0.04], [half, 0.04], asphalt),
    line(-0.17, 0.14, yellow),
    line(0.17, 0.14, yellow),
    line(-half + 0.45, 0.16, white),
    line(half - 0.45, 0.16, white),
  );

  // Kaiteet ja niiden tolpat
  const posts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.12, 0.75, 0.12), steel, Math.ceil(samples.length / 3) * 2,
  );
  const matrix = new THREE.Matrix4();
  let index = 0;
  for (const side of [-1, 1]) {
    group.add(ribbon(samples, [side * RAIL_OFFSET, 0.42], [side * RAIL_OFFSET, 0.76], steel));
    for (let i = 0; i < samples.length; i += 3) {
      const { position, right } = samples[i];
      const offset = side * (RAIL_OFFSET + 0.1);
      matrix.makeTranslation(position.x + right.x * offset, 0.375, position.z + right.z * offset);
      posts.setMatrixAt(index++, matrix);
    }
  }
  group.add(posts);
  return group;
}
