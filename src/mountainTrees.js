import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { createCrossedCards, createFoliageMaterial } from './forest.js';
import { createRandom } from './random.js';
import { createPlantTextures } from './textures.js';

const CHUNK = 40; // näytepisteitä yhdessä lohkossa
const AREA = 110; // kaukaisen metsän ruutu (m)
const DETAILED = 11; // näin lähellä tietä kasvavilla puilla on oikeat oksat
const VIEW = 80; // kauempaa katsottuna nekin ovat kuvapintoja (m)
const MODEL_HEIGHT = 14;

/** Setri: suora runko ja kapea, tiheä latvus, jonka oksien kärjet kaartuvat ylöspäin. Korkeus on 1. */
function createCedar(random) {
  const [position, normal, uv, color, index] = [[], [], [], [], []];
  const layers = 15;
  for (let layer = 0; layer < layers; layer++) {
    const t = layer / (layers - 1);
    const reach = 1.75 * (1 - t) ** 0.62 * (layer === 0 ? 0.7 : 1) + 0.22;
    const y = 0.2 + 0.77 * t;
    const count = t > 0.75 ? 4 : 5;
    for (let i = 0; i < count; i++) {
      const angle = ((i + layer * 0.38 + random() * 0.4) / count) * Math.PI * 2;
      const length = reach * (0.8 + random() * 0.4);
      const half = length * 0.5 + 0.12;
      const rise = (0.1 + 0.55 * t + random() * 0.25) * length;
      const tilt = (i % 2 ? 1 : -1) * (0.35 + random() * 0.4);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const base = position.length / 3;
      for (const [along, side] of [[0, -1], [1, -1], [0, 1], [1, 1]]) {
        const across = side * half * Math.cos(tilt);
        position.push(cos * length * along - sin * across, y + (rise * along + side * half * Math.sin(tilt) - 0.25 * length) / MODEL_HEIGHT, sin * length * along + cos * across);
        const out = 0.4 + 0.6 * along;
        const size = Math.hypot(out, 0.5);
        normal.push((cos * out) / size, 0.5 / size, (sin * out) / size);
        uv.push(along, (side + 1) / 2);
        const shade = (0.5 + 0.5 * t) * (along ? 1 : 0.3);
        color.push(shade, shade, shade);
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  geometry.setIndex(index);
  return geometry;
}

/** Kasvien kirkkaus yöllä ja auringonpaisteessa. */
const LIGHT = { night: { needles: 3.3, grass: 2.1 }, day: { needles: 3.2, grass: 1.7 } };

/** Puun leveys mallin leveyteen verrattuna. Matalat puut ovat nuoria ja kapeampia. */
export const spreadOf = ({ height, width = 1 }) => width * Math.min(height / 11, 1.1);

/** Setrimetsä rinteillä ja heinää tien varrella. */
export function createMountainForest({ trees, tufts }, day = false) {
  const light = day ? LIGHT.day : LIGHT.night;
  const random = createRandom(47);
  const textures = createPlantTextures(false);
  const kinds = {
    trunk: { geometry: new THREE.CylinderGeometry(0.05, 0.21, 0.95, 7, 1, true).translate(0, 0.475, 0), material: new THREE.MeshLambertMaterial({ color: 0x5d4334 }) },
    cedar: { geometry: createCedar(random), material: createFoliageMaterial(textures.bough, light.needles) },
    distant: { geometry: createCrossedCards(2, 2.1, 0.4), material: createFoliageMaterial(textures.distant, light.needles, [0, 3, 4]) },
    grass: { geometry: createCrossedCards(2, 0.75, 0.35), material: createFoliageMaterial(textures.grass, light.grass) },
  };
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);
  const build = (kind, items) => {
    const mesh = new THREE.InstancedMesh(kinds[kind].geometry, kinds[kind].material, items.length);
    items.forEach(({ x, y, z, height, width, turn, shade }, i) => {
      const spread = kind === 'grass' ? 0.6 + height * 0.5 : spreadOf({ height, width });
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(up, turn), size.set(spread, height, spread)));
      if (kind === 'grass') tint.setHSL(0.1 + shade * 0.05, 0.22, 0.5 + shade * 0.35);
      else tint.setHSL(0.26 + shade * 0.09, 0.16, 0.5 + shade * 0.3);
      if (kind !== 'trunk') mesh.setColorAt(i, tint);
    });
    return mesh;
  };

  const group = new THREE.Group();
  const near = [];
  const far = new Map();
  const nearChunk = (index) => (near[Math.floor(index / CHUNK)] ??= { trees: [], tufts: [] });
  for (const tree of trees) {
    if (tree.beyond < DETAILED) nearChunk(tree.index).trees.push(tree);
    else {
      const key = `${Math.floor(tree.x / AREA)},${Math.floor(tree.z / AREA)}`;
      if (!far.has(key)) far.set(key, []);
      far.get(key).push(tree);
    }
  }
  for (const tuft of tufts) nearChunk(tuft.index).tufts.push(tuft);
  for (const items of far.values()) group.add(build('distant', items));
  for (const chunk of near) {
    if (!chunk) continue;
    const parts = [];
    if (chunk.trees.length) parts.push(build('trunk', chunk.trees), build('cedar', chunk.trees));
    if (chunk.tufts.length) parts.push(build('grass', chunk.tufts));
    if (parts.length) group.add(onlyNear(parts, VIEW, chunk.trees.length ? build('distant', chunk.trees) : null));
  }
  return group;
}
