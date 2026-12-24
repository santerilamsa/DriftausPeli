import * as THREE from 'three';
import { TRAIL, driftHeight, fellHeight, iceAt, snowHeight } from './fellShape.js';
import { distanceToRoad } from './proximity.js';
import { createTerrainGrid, piece } from './rideTerrain.js';

/** Uran poikkileikkaus (m): tiheä siellä, missä ajetaan, ja reunat sukeltavat maaston alle. */
const COLUMNS = [0, 0.9, 1.8, 2.7, 3.6, 4.4, 4.9, 5.3, 5.7, 6.1, 6.6, 7.2, 7.9, 8.7, 9.6, 10.6, 11.7, 12.9, 14.2, 15.6, 17.2, 19.2, 21.4, 23.6];
const PROFILE = [...COLUMNS.slice(1).reverse().map((u) => -u), ...COLUMNS];
const PIECE = 40; // näytepistettä yhdessä piirtokutsussa
const HIDDEN = 16; // näin lähellä uraa karkea maasto painetaan uran pinnan alle (m)

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

function build(position, trail, way, index) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('trail', new THREE.BufferAttribute(trail, 3));
  geometry.setAttribute('way', new THREE.BufferAttribute(way, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Ura, hyppyrit ja kinokset sen vieressä. tile on uran kuvan pituus, jotta se jatkuu saumatta lähtöviivan yli. */
function createTrail({ samples, length }, tile) {
  const [count, wide] = [samples.length, PROFILE.length];
  const stretch = (Math.round(length / tile) * tile) / count;
  const [position, trail, way] = [new Float32Array((count + 1) * wide * 3), new Float32Array((count + 1) * wide * 3), new Float32Array((count + 1) * wide * 2)];
  for (let i = 0; i <= count; i++) {
    const { position: centre, right, base = centre.y } = samples[i % count];
    PROFILE.forEach((u, j) => {
      const v = i * wide + j;
      const [x, z] = [centre.x + right.x * u, centre.z + right.z * u];
      let y = snowHeight(x, z, centre.y, base, u);
      // Reuna laskeutuu maaston alle, ja toisen uran osan kohdalla väistetään kokonaan.
      if (Math.abs(u) > 22) y -= 0.9;
      if (Math.abs(u) > TRAIL.hard && distanceToRoad(samples, x, z, Math.abs(u) + 1) < Math.abs(u) - 1.2) y -= 4;
      position.set([x, y, z], v * 3);
      trail.set([u, i * stretch, iceAt(x, z)], v * 3);
      way.set([right.x, right.z], v * 2);
    });
  }
  const quads = (from, to) => {
    const corners = [];
    for (let i = from; i < to; i++) {
      for (let j = 0; j < wide - 1; j++) {
        const [a, b] = [i * wide + j, (i + 1) * wide + j];
        corners.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return corners;
  };
  const whole = build(position, trail, way, quads(0, count));
  // Ensimmäisellä ja viimeisellä rivillä on sama normaali.
  const normal = whole.getAttribute('normal');
  for (let j = 0; j < wide; j++) {
    const last = count * wide + j;
    const [x, y, z] = [0, 1, 2].map((axis) => normal.getComponent(j, axis) + normal.getComponent(last, axis));
    const size = Math.hypot(x, y, z);
    for (const v of [j, last]) normal.setXYZ(v, x / size, y / size, z / size);
  }
  const pieces = [];
  for (let from = 0; from < count; from += PIECE) pieces.push(piece(whole, quads(from, Math.min(from + PIECE, count))));
  return pieces;
}

/** Tunturin lumipinta: tarkka ura ja karkeampi maasto samalla materiaalilla. */
export function createFellGround(track, material, tile) {
  const group = new THREE.Group();
  for (const geometry of createTrail(track, tile)) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0.3;
    group.add(mesh);
  }
  const terrain = createTerrainGrid(track.samples, HIDDEN, {
    trail: [3, (x, z) => [60, 0, iceAt(x, z)]], way: [2, () => [1, 0]],
  }, (x, z, away) => fellHeight(x, z) + 0.05 + driftHeight(x, z) - (away < HIDDEN ? 3.2 : 0));
  for (const geometry of terrain) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 0.6;
    group.add(mesh);
  }
  return group;
}

/** Maan korkeus varjokarttaa varten: uralla radan ja muualla tunturin korkeus. */
export function shadeHeight(samples, find) {
  return (x, z) => {
    const near = find(x, z, TRAIL.terrain);
    if (!near) return fellHeight(x, z) + 0.1;
    const { position } = samples[near.index];
    return position.y + (fellHeight(x, z) + 0.1 - position.y) * smooth(near.distance, TRAIL.half + 2, TRAIL.terrain);
  };
}
