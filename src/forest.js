import * as THREE from 'three';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createPlantTextures } from './textures.js';

const TREE_COUNT = 2100;
const GRASS_COUNT = 2600;
const CHUNKS = 20; // lohkoista piirretään vain ne, jotka kamera näkee
const ROCK_COUNT = 1300;
const CLEARANCE = 12; // puun rungon pienin etäisyys tien keskilinjasta
const DETAILED_REACH = 15; // näin lähellä tietä kasvavilla puilla on oikeat oksat
const MODEL_HEIGHT = 13; // korkeus, jolle oksien kulmat on suunniteltu

/** Kerää nelikulmioita yhdeksi geometriaksi. */
class QuadBuilder {
  position = [];
  normal = [];
  uv = [];
  color = [];
  index = [];

  /** corners: neljä pistettä järjestyksessä vasen ala, oikea ala, vasen ylä, oikea ylä. */
  add(corners, normals, shades, uvs = [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const v = this.position.length / 3;
    corners.forEach((corner, i) => {
      this.position.push(...corner);
      this.normal.push(...normals[i]);
      this.uv.push(...uvs[i]);
      this.color.push(shades[i], shades[i], shades[i]);
    });
    this.index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    }
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** Kuusi, jonka oksat ovat yksittäisiä kuvioituja pintoja runkoa kiertävissä kerroksissa. Korkeus on 1. */
function createDetailedSpruce(random) {
  const quads = new QuadBuilder();
  const LAYERS = 15;
  for (let layer = 0; layer < LAYERS; layer++) {
    const t = layer / (LAYERS - 1);
    const y = MODEL_HEIGHT * (0.1 + 0.86 * t);
    const length = 2.35 * (1 - t) ** 0.85 + 0.35;
    const count = t > 0.85 ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const angle = ((i + (layer % 2) / 2 + (random() - 0.5) * 0.35) / count) * Math.PI * 2;
      const droop = 0.5 - t * 1.1 + (random() - 0.5) * 0.2;
      const roll = (i % 2 ? 1 : -1) * (0.35 + random() * 0.35);
      const reach = length * (0.85 + random() * 0.3);
      const half = reach * 0.36;

      const along = new THREE.Vector3(
        Math.cos(angle) * Math.cos(droop), -Math.sin(droop), Math.sin(angle) * Math.cos(droop),
      );
      const flat = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      const up = new THREE.Vector3().crossVectors(flat, along).normalize();
      if (up.y < 0) up.negate();
      const across = flat.multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));

      const point = (distance, side) => {
        const p = along.clone().multiplyScalar(distance).addScaledVector(across, side * half);
        return [p.x, (p.y + y) / MODEL_HEIGHT, p.z];
      };
      const outward = (amount) =>
        new THREE.Vector3(Math.cos(angle) * amount, 0.55, Math.sin(angle) * amount).normalize().toArray();
      const inner = outward(0.4);
      const outer = outward(1);
      const shade = 0.6 + 0.4 * t;
      quads.add(
        [point(0, -1), point(reach, -1), point(0, 1), point(reach, 1)],
        [inner, outer, inner, outer],
        [0.35 * shade, shade, 0.35 * shade, shade],
      );
    }
  }
  return quads.build();
}

/** Ristikkäiset kuvapinnat kaukana oleville puille ja ruohotuppaille. Korkeus on 1. */
function createCrossedCards(planes, halfWidth, dark) {
  const quads = new QuadBuilder();
  for (let i = 0; i < planes; i++) {
    const angle = (i / planes) * Math.PI;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const normal = (side) => new THREE.Vector3(x * side, 0.7, z * side).normalize().toArray();
    quads.add(
      [[-x * halfWidth, 0, -z * halfWidth], [x * halfWidth, 0, z * halfWidth],
        [-x * halfWidth, 1, -z * halfWidth], [x * halfWidth, 1, z * halfWidth]],
      [normal(-1), normal(1), normal(-1), normal(1)],
      [dark, dark, 1, 1],
    );
  }
  return quads.build();
}

/** Häivyttää kasvit kameran läheltä, jotteivät ne peitä autoa, kun kamera joutuu metsän puolelle. */
function fadeNearCamera(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
    float grid = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (smoothstep(6.0, 10.0, length(vFogView)) <= grid) discard;
    #include <map_fragment>
  `);
}

function createTrunkMaterial() {
  const material = new THREE.MeshLambertMaterial({ color: 0x4a3a2c });
  material.onBeforeCompile = fadeNearCamera;
  return material;
}

function createFoliageMaterial(map, brightness) {
  const material = new THREE.MeshLambertMaterial({
    map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true,
  });
  material.color.setScalar(brightness);
  // Lehvästön normaalit osoittavat rungosta ulos molemmilta puolilta katsottuna.
  material.onBeforeCompile = (shader) => {
    fadeNearCamera(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;',
    );
  };
  return material;
}

/** Epäsäännöllinen lohkare, jonka säde on noin 1. */
function createRock(random) {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute('position');
  const bumps = new Map(); // sama kulma saa saman siirron joka pinnassa
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i);
    const key = corner.toArray().map((value) => value.toFixed(3)).join();
    if (!bumps.has(key)) bumps.set(key, 0.78 + random() * 0.36);
    corner.multiplyScalar(bumps.get(key));
    position.setXYZ(i, corner.x, corner.y, corner.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Kuusimetsä. snowy tekee siitä talvisen. */
export function createForest({ samples }, heightAt, snowy = false) {
  const random = createRandom(7);
  const textures = createPlantTextures(snowy);
  const brightness = snowy ? 1.5 : 2.6;
  const isClear = (x, z, clearance) =>
    samples.every(({ position }) => Math.hypot(position.x - x, position.z - z) > clearance);

  const kinds = {
    trunk: {
      geometry: new THREE.CylinderGeometry(0.03, 0.2, 0.9, 6, 1, true).translate(0, 0.45, 0),
      material: createTrunkMaterial(),
    },
    detailed: { geometry: createDetailedSpruce(random), material: createFoliageMaterial(textures.bough, brightness) },
    distant: { geometry: createCrossedCards(3, 2.5, 0.55), material: createFoliageMaterial(textures.spruce, brightness) },
    grass: { geometry: createCrossedCards(2, 0.8, 0.35), material: createFoliageMaterial(textures.grass, 1.5) },
    rock: { geometry: createRock(random), material: new THREE.MeshLambertMaterial({ color: snowy ? 0xffffff : 0x8a8d8c }) },
  };
  const chunks = Array.from({ length: CHUNKS }, () => ({ trunk: [], detailed: [], distant: [], grass: [], rock: [] }));
  const dummy = new THREE.Object3D();

  /** Istuttaa kasveja satunnaisiin paikkoihin tien molemmin puolin. */
  function plant(count, clearance, reach, place) {
    for (let planted = 0; planted < count;) {
      const index = Math.floor(random() * samples.length);
      const { position, right } = samples[index];
      const beyond = random() ** 1.5 * reach;
      const offset = (random() < 0.5 ? -1 : 1) * (clearance + beyond);
      const x = position.x + right.x * offset;
      const z = position.z + right.z * offset;
      if (!isClear(x, z, clearance - 0.05)) continue;
      dummy.position.set(x, heightAt(x, z) - 0.08, z);
      dummy.rotation.y = random() * Math.PI * 2;
      place(chunks[Math.floor((index / samples.length) * CHUNKS)], beyond);
      planted++;
    }
  }
  const tint = (hue, saturation, lightness) => new THREE.Color().setHSL(hue, saturation, lightness);

  plant(TREE_COUNT, CLEARANCE, 60, (chunk, beyond) => {
    const width = 0.85 + random() * 0.45;
    dummy.scale.set(width, 9 + random() * 10, width);
    dummy.updateMatrix();
    const item = { matrix: dummy.matrix.clone(), color: tint(0.27 + random() * 0.08, 0.15, 0.62 + random() * 0.25) };
    if (beyond < DETAILED_REACH) {
      chunk.detailed.push(item);
      chunk.trunk.push(item);
    } else {
      chunk.distant.push(item);
    }
  });
  plant(snowy ? GRASS_COUNT / 4 : GRASS_COUNT, EDGE_OFFSET - 1.4, 9, (chunk) => {
    const size = 0.7 + random() * 0.8;
    dummy.scale.set(size, 0.35 + random() * 0.6, size);
    dummy.updateMatrix();
    chunk.grass.push({ matrix: dummy.matrix.clone(), color: tint(0.13 + random() * 0.12, 0.2, 0.5 + random() * 0.3) });
  });

  // Kivirivi (talvella lumipenkka) näyttää, mihin ajettava alue päättyy.
  for (let i = 0; i < ROCK_COUNT; i++) {
    const along = (i / ROCK_COUNT) * samples.length;
    const { position, right } = samples[Math.floor(along)];
    const size = (snowy ? 0.8 : 0.45) + random() ** 2 * 0.6;
    const offset = (i % 2 ? 1 : -1) * (EDGE_OFFSET + size + random() * 0.4);
    dummy.position.copy(position).addScaledVector(right, offset);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.scale.set(size, size * (0.6 + random() * 0.35), size * (0.75 + random() * 0.5));
    dummy.updateMatrix();
    chunks[Math.floor((along / samples.length) * CHUNKS)].rock.push({
      matrix: dummy.matrix.clone(), color: snowy ? tint(0.6, 0.18, 0.55 + random() * 0.15) : tint(0.2 + random() * 0.12, 0.08, 0.35 + random() * 0.3),
    });
  }

  const group = new THREE.Group();
  for (const chunk of chunks) {
    for (const [kind, items] of Object.entries(chunk)) {
      if (items.length === 0) continue;
      const { geometry, material } = kinds[kind];
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        if (kind !== 'trunk') mesh.setColorAt(i, color);
      });
      group.add(mesh);
    }
  }
  return group;
}
