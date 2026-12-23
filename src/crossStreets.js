import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { onlyNear } from './detail.js';
import { NEON } from './neon.js';
import { distanceToRoad } from './proximity.js';
import { box, buildModel, byArea, createPropMaterial, isOffRoad, repeatModel, unlit } from './props.js';
import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';

export const LANE_HALF = 4.5; // poikkikadun ajoradan puolikas
export const CROSS_FRONT = 8.2; // poikkikadun talojen julkisivu kadun keskeltä
const PAVEMENT_END = EDGE_OFFSET + 3.5; // radan jalkakäytävän ulkoreuna
const STEP = 1.2;
const LONGEST = 74;
const SHORTEST = 36;
const ROOM = 34; // näin kaukana muista kaduista poikkikatu päättyy
const FENCE = EDGE_OFFSET + 1.2; // sulkuaita kulman suulla
const BOARD_SIZE = [5.4, 1]; // nuolitaulu ulkokaarteessa

/** Pisteen paikka kadun suhteen: matka alusta ja sivusiirtymä. */
const placeOn = ({ x, z, along }, px, pz) => ({
  ahead: (px - x) * along.x + (pz - z) * along.z,
  across: Math.abs((px - x) * along.z - (pz - z) * along.x),
});

/**
 * Kadunkulmista jatkuvat poikkikadut, jotka on suljettu aidoilla: { x, z, along, length, line }.
 * line on kadun keskilinja samassa muodossa kuin radan näytepisteet.
 */
export function planCrossStreets(samples, turns, square) {
  const count = samples.length;
  const at = (i) => samples[(i + count) % count];
  const streets = [];
  for (const { from, to, angle } of turns) {
    if (Math.abs(angle - Math.PI / 2) > 0.2) continue;
    const [entry, exit] = [at(from - 6), at(to + 6)];
    // Kulmapiste, jossa tulo- ja lähtösuora leikkaavat
    const [dx, dz] = [exit.position.x - entry.position.x, exit.position.z - entry.position.z];
    const cross = entry.tangent.x * exit.tangent.z - entry.tangent.z * exit.tangent.x;
    const reach = (dx * exit.tangent.z - dz * exit.tangent.x) / cross;
    const corner = entry.position.clone().addScaledVector(entry.tangent, reach);
    for (const along of [entry.tangent.clone(), exit.tangent.clone().negate()]) {
      const street = { x: corner.x, z: corner.z, along, straight: along.dot(entry.tangent) > 0.99 };
      let length = 0;
      while (length < LONGEST) {
        const [x, z] = [corner.x + along.x * (length + 8), corner.z + along.z * (length + 8)];
        if (distanceToRoad(samples, x, z, ROOM) < Math.min(length + 4, ROOM)) break;
        if (square && Math.hypot(x - square.x, z - square.z) < square.radius + CROSS_FRONT) break;
        if (streets.some((other) => {
          const { ahead, across } = placeOn(other, x, z);
          return other.x !== street.x && ahead > -12 && ahead < other.length + 24 && across < 28;
        })) break;
        length += STEP;
      }
      if (length < SHORTEST) continue;
      const right = new THREE.Vector3(-along.z, 0, along.x);
      const line = Array.from({ length: Math.floor(length / STEP) }, (_, i) => ({
        position: corner.clone().addScaledVector(along, i * STEP), tangent: along, right,
      }));
      streets.push({ ...street, length, line });
    }
  }
  return streets;
}

/** Onko piste poikkikadulla tai sen jalkakäytävällä? */
export const onCrossStreet = (streets, x, z, half = CROSS_FRONT - 0.6) => streets.some((street) => {
  const { ahead, across } = placeOn(street, x, z);
  return ahead > -14 && ahead < street.length && across < half;
});

/** Sulkuaidat kulmien suilla ja valaistut nuolitaulut mutkien ulkokaarteissa. */
export function planClosures(samples, turns, streets, isHidden) {
  const count = samples.length;
  const fences = [];
  const boards = [];
  for (const { from, to, way, angle } of turns) {
    for (let i = from - 12; i <= to + 12; i++) {
      const { position, right } = samples[(i + count) % count];
      const [x, z] = [position.x - right.x * way * FENCE, position.z - right.z * way * FENCE];
      if (!onCrossStreet(streets, x, z, LANE_HALF + 0.6)) continue;
      if (fences.some((other) => Math.hypot(other.x - x, other.z - z) < 2.5)) continue;
      fences.push({ x, z, turn: Math.atan2(right.x, right.z) });
    }
    if (angle < 0.8 || isHidden(from) || isHidden(to)) continue;
    // Taulu on siinä, mihin tulosuora osuisi ilman mutkaa.
    const { position, tangent } = samples[(from - 6 + count) % count];
    const spot = position.clone();
    const turn = Math.atan2(-tangent.x, -tangent.z);
    while (!isOffRoad(samples, { x: spot.x, z: spot.z, turn }, ...BOARD_SIZE, EDGE_OFFSET + 0.8)) spot.addScaledVector(tangent, 0.4);
    boards.push({ x: spot.x, z: spot.z, turn, way });
  }
  return { fences, boards };
}

/** Nauha kadun suuntaan. Alkupää seuraa radan reunaa: pinta alkaa vasta etäisyydellä clear radasta. */
function strip(samples, streets, street, [left, rightEdge], height, clear, slices) {
  const { x, z, along, length } = street;
  const vertices = [];
  const uvs = [];
  const indices = [];
  const sibling = streets.find((other) => other !== street && other.x === x && other.z === z && !street.straight);
  for (let slice = 0; slice <= slices; slice++) {
    const across = left + ((rightEdge - left) * slice) / slices;
    let start = -14;
    const isFree = (ahead) => distanceToRoad(samples, x + along.x * ahead - along.z * across, z + along.z * ahead + along.x * across, clear) >= clear;
    while (start < length && !isFree(start)) start += 0.1;
    // Saman kulman toinen katu peittää risteyksen.
    if (sibling) start = Math.max(start, LANE_HALF);
    for (const ahead of [start, length]) {
      vertices.push(x + along.x * ahead - along.z * across, height, z + along.z * ahead + along.x * across);
      uvs.push((across / LANE_HALF) * (ROAD_WIDTH / 2), ahead);
    }
    if (slice === slices) break;
    const a = slice * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const FENCE_MODEL = () => [
  ...[-1, 1].flatMap((side) => [
    box([0.07, 1.05, 0.07], [side * 0.95, 0.52, 0], 0x8a8c8e), box([0.12, 0.1, 0.7], [side * 0.95, 0.05, 0], 0x55585c),
  ]),
  ...[0.95, 0.5].flatMap((y) => Array.from({ length: 6 }, (_, i) => (
    box([0.38, 0.24, 0.05], [(i - 2.5) * 0.38, y, 0], i % 2 ? 0xd8d6d0 : 0xb0201a, { glow: i % 2 ? 0xffffff : 0xff2a18, power: 0.05 })
  ))),
  box([0.16, 0.2, 0.12], [0.95, 1.18, 0], 0x553300, { glow: 0xff9a10, power: 2.6 }),
];
const BOARD_MODEL = () => [
  box([5.2, 1.6, 0.14], [0, 1.75, -0.12], 0x14161a), box([5.4, 0.08, 0.2], [0, 2.58, -0.12], 0x5a5d62), box([5.4, 0.08, 0.2], [0, 0.92, -0.12], 0x5a5d62),
  ...[-2, 2].flatMap((x) => [box([0.12, 1.7, 0.12], [x, 0.85, -0.2], 0x5a5d62), box([0.7, 0.36, 1.0], [x, 0.18, -0.3], 0x77766f)]),
];

/** Katujen pinnat, aidat ja taulut. Palauttaa myös taulujen neonnuolet. */
export function createCrossStreets(samples, streets, { fences, boards }, surfaces, { asphalt, pavement, wetness, coarse }, day = false) {
  const object = new THREE.Group();
  const add = (geometries, material) => {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.renderOrder = 0.3;
    object.add(mesh);
  };
  const ground = (color, look) => surfaces.apply(new THREE.MeshLambertMaterial({ color }), look);
  if (streets.length) {
    add(streets.map((street) => strip(samples, streets, street, [-LANE_HALF, LANE_HALF], 0.066, ROAD_WIDTH / 2, 14)),
      ground(asphalt, { wetness, grain: 0.3, asphalt: true, edge: 'gutter', coarse }));
    const sides = (from, to, height) => streets.flatMap((street) => [[-to, -from], [from, to]].map((edges) => strip(samples, streets, street, edges, height, PAVEMENT_END, 4)));
    add(sides(LANE_HALF, CROSS_FRONT + 0.3, 0.05), ground(pavement, { wetness: 0.55, grain: 0.7, paving: true }));
    add(sides(LANE_HALF - 0.02, LANE_HALF + 0.24, 0.074), ground(0x8d8d92, { wetness: 0, grain: 0.7 }));
  }
  const plain = createPropMaterial();
  for (const [model, places, reach] of [[FENCE_MODEL, fences, 130], [BOARD_MODEL, boards, 170]]) {
    const geometry = day ? unlit(buildModel(model())) : buildModel(model());
    for (const area of byArea(places)) object.add(onlyNear([repeatModel(geometry, plain, area)], reach));
  }
  const dummy = new THREE.Object3D();
  const signs = boards.map(({ x, z, turn, way }) => {
    dummy.position.set(x, 1.75, z);
    dummy.rotation.set(0, turn, way > 0 ? 0 : Math.PI, 'YXZ');
    dummy.scale.set(5, 1.45, 1);
    dummy.updateMatrix();
    return { matrix: dummy.matrix.clone(), image: NEON.arrow, color: 0xffa21a, brightness: 1.5 };
  });
  return { object, signs };
}
