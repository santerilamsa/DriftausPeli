import * as THREE from 'three';
import { TRAIL, driftHeight, fellHeight, iceAt, snowHeight } from './fellShape.js';
import { distanceToRoad } from './proximity.js';

/** Uran poikkileikkaus (m): tiheä siellä, missä ajetaan, ja reunat sukeltavat maaston alle. */
const COLUMNS = [0, 0.9, 1.8, 2.7, 3.6, 4.4, 4.9, 5.3, 5.7, 6.1, 6.6, 7.2, 7.9, 8.7, 9.6, 10.6, 11.7, 12.9, 14.2, 15.6, 17.2, 19.2, 21.4, 23.6];
const PROFILE = [...COLUMNS.slice(1).reverse().map((u) => -u), ...COLUMNS];
const PIECE = 40; // näytepistettä yhdessä piirtokutsussa
const HIDDEN = 16; // näin lähellä uraa karkea maasto painetaan uran pinnan alle (m)
const CELL = 5.5;
const TILE = 26;
const FAR = 620; // maaston reuna radan ulkopuolella (m)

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

/** Osat käyttävät samoja pisteitä, joten saumoja ei synny, ja jokainen piirretään vain, kun se näkyy. */
function piece(whole, corners) {
  const part = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'trail', 'way']) part.setAttribute(name, whole.getAttribute(name));
  part.setIndex(corners);
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const corner of corners) box.expandByPoint(point.fromBufferAttribute(whole.getAttribute('position'), corner));
  part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  part.boundingBox = box;
  return part;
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

/** Ruudukon viivat yhdellä akselilla: tiheä radan ympärillä ja kauempana harveneva. */
function lines(low, high) {
  const middle = [];
  for (let at = low - 70; at <= high + 70; at += CELL) middle.push(at);
  const out = [];
  for (let [at, step] = [0, CELL]; at < FAR; step *= 1.17) out.push(at += step);
  return [...out.map((far) => middle[0] - far).reverse(), ...middle, ...out.map((far) => middle.at(-1) + far)];
}

function createTerrain({ samples }) {
  const range = (axis) => [Math.min(...samples.map(({ position }) => position[axis])), Math.max(...samples.map(({ position }) => position[axis]))];
  const [xs, zs] = [lines(...range('x')), lines(...range('z'))];
  const wide = xs.length;
  const [position, trail, way] = [new Float32Array(wide * zs.length * 3), new Float32Array(wide * zs.length * 3), new Float32Array(wide * zs.length * 2)];
  const hidden = new Uint8Array(wide * zs.length);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const v = j * wide + i;
    const away = distanceToRoad(samples, x, z, 30);
    hidden[v] = away < HIDDEN - 7 ? 1 : 0;
    position.set([x, fellHeight(x, z) + 0.05 + driftHeight(x, z) - (away < HIDDEN ? 3.2 : 0), z], v * 3);
    trail.set([60, 0, iceAt(x, z)], v * 3);
    way[v * 2] = 1;
  }));
  const cells = (i, j) => {
    const [a, b] = [j * wide + i, (j + 1) * wide + i];
    return hidden[a] && hidden[a + 1] && hidden[b] && hidden[b + 1] ? [] : [a, b, a + 1, a + 1, b, b + 1];
  };
  const collect = (left, right, top, bottom) => {
    const corners = [];
    for (let j = top; j < bottom; j++) for (let i = left; i < right; i++) corners.push(...cells(i, j));
    return corners;
  };
  const whole = build(position, trail, way, collect(0, wide - 1, 0, zs.length - 1));
  const tiles = [];
  for (let j = 0; j < zs.length - 1; j += TILE) {
    for (let i = 0; i < wide - 1; i += TILE) {
      const corners = collect(i, Math.min(i + TILE, wide - 1), j, Math.min(j + TILE, zs.length - 1));
      if (corners.length) tiles.push(piece(whole, corners));
    }
  }
  return tiles;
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
  for (const geometry of createTerrain(track)) {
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
