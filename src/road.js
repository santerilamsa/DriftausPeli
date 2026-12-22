import * as THREE from 'three';

export const ROAD_WIDTH = 12;
export const EDGE_OFFSET = ROAD_WIDTH / 2 + 4.4; // ajettavan alueen reunan etäisyys keskilinjasta
const SAMPLES = 800;

/** Tasavälein otetut pisteet: sijainti, kulkusuunta ja suunta oikealle. */
export function createTrack(points) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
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

/** surfaces.apply lisää materiaaleihin rakeen ja märkyyden. */
export function createRoad({ samples }, surfaces, { asphalt: asphaltColor, verge, wetness, snow }) {
  const group = new THREE.Group();
  const half = ROAD_WIDTH / 2;

  const ground = (color, look) => surfaces.apply(new THREE.MeshLambertMaterial({ color }), look);
  const gravel = ground(verge, { wetness: 0, grain: snow ? 0.4 : 1.4 });
  const asphalt = ground(asphaltColor, { wetness, snow, grain: 0.9 });
  const white = ground(0xb9bdc2, { wetness, snow, grain: 0.7 });
  const yellow = ground(0xb98724, { wetness, snow, grain: 0.7 });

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
  return group;
}

/** Maa tien ympärillä. eastEdge katkaisee maan itäreunasta, esimerkiksi laituriin. */
export function createGround(surfaces, { color, snowy, eastEdge }) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: snowy ? 0.4 : 1.6 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(eastEdge === undefined ? -120 : eastEdge - 600, 0, -50);
  ground.receiveShadow = true;
  return ground;
}
