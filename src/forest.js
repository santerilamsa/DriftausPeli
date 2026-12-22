import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { distanceToRoad } from './proximity.js';
import { MODELS, buildModel, createPropMaterial, repeatModel, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createRoadsigns } from './roadsigns.js';
import { createPlantTextures } from './textures.js';

// Kasveja ja kiviä tien metriä kohti
const TREES = 2.2;
const GRASS = 2.75;
const ROCKS = 1.4;
const WINTER = 0.86; // talvella kasveja on harvemmassa
const CHUNK_LENGTH = 48; // lohkoista piirretään vain ne, jotka kamera näkee
const CLEARANCE = 12; // puun rungon pienin etäisyys tien keskilinjasta
const DETAILED_REACH = 15; // näin lähellä tietä kasvavilla puilla on oikeat oksat
const DETAIL_VIEW = 90; // kauempaa katsottuna lähipuutkin ovat kuvapintoja, ja ruoho ja kivet jäävät pois (m)
const SHORE_TREES = 260; // järveä kohti
const BIRCH_SHARE = 0.2;
const BANK = 3; // auratun lumivallin leveys (m)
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

/** Koivu: riippuvat lehvät rungon yläosan ympärillä. Korkeus on 1. */
function createBirchCrown(random) {
  const quads = new QuadBuilder();
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const angle = i * 2.4 + random() * 0.6;
    const reach = (1.5 * Math.sin(Math.PI * (0.16 + 0.8 * t)) + 0.2) * (0.7 + random() * 0.4);
    const [x, z] = [Math.cos(angle) * reach * 0.62, Math.sin(angle) * reach * 0.62];
    const turn = angle + Math.PI / 2 + (random() - 0.5) * 1.2;
    const [sx, sz] = [Math.cos(turn), Math.sin(turn)];
    const half = 1.05 + random() * 0.45;
    const top = 0.44 + 0.6 * t;
    const bottom = top - (2.5 + random() * 0.9) / MODEL_HEIGHT;
    const normal = new THREE.Vector3(Math.cos(angle), 0.45, Math.sin(angle)).normalize().toArray();
    const lean = 0.35;
    quads.add(
      [[x * (1 + lean) - sx * half, bottom, z * (1 + lean) - sz * half], [x * (1 + lean) + sx * half, bottom, z * (1 + lean) + sz * half],
        [x - sx * half, top, z - sz * half], [x + sx * half, top, z + sz * half]],
      [normal, normal, normal, normal], [0.7, 0.7, 1, 1],
    );
  }
  return quads.build();
}

/** Auran jättämä lumivalli tien molemmin puolin yhtenä pintana. */
function createSnowbanks(samples, random) {
  const profile = [[0, 0.02], [0.35, 0.42], [0.95, 0.85], [1.7, 0.74], [BANK, -0.12]];
  const count = samples.length;
  const vertices = [];
  const indices = [];
  for (const side of [-1, 1]) {
    const base = vertices.length / 3;
    const bumps = samples.map(() => 0.62 + random() * 0.6);
    const lumps = samples.map(() => (random() - 0.5) * 0.35);
    samples.forEach(({ position, right }, i) => {
      const height = (bumps[i] + bumps[(i + 1) % count] + bumps[(i + count - 1) % count]) / 3;
      profile.forEach(([across, up], j) => {
        const inner = j === 0 || j === profile.length - 1;
        const offset = side * (EDGE_OFFSET + 0.05 + across + (inner ? 0 : lumps[(i + j * 7) % count]));
        vertices.push(position.x + right.x * offset, inner ? up : up * height + lumps[(i * 3 + j) % count] * 0.3, position.z + right.z * offset);
        if (j === 0) return;
        const a = base + i * profile.length + j;
        const b = base + ((i + 1) % count) * profile.length + j;
        if (side < 0) indices.push(a - 1, b - 1, a, a, b - 1, b);
        else indices.push(a - 1, a, b - 1, a, b, b - 1);
      });
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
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

function createTrunkMaterial(map = null) {
  const material = new THREE.MeshLambertMaterial({ map, color: map ? 0xffffff : 0x4a3a2c });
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

/** Metsä, mökit ja liikennemerkit. snowy tekee niistä talviset. */
export function createForest({ samples, length }, heightAt, surfaces, { lakes = [], cabins = [], moose, ground }, snowy = false) {
  const random = createRandom(7);
  const textures = createPlantTextures(snowy);
  const brightness = snowy ? 1.5 : 2.6;
  const homes = cabins.map(([place, side, offset]) => {
    const spot = roadside(samples[Math.round(place * samples.length)], side, offset);
    const toRoad = [Math.cos(spot.turn), -Math.sin(spot.turn)];
    // Etuseinän edusta on maan tasalla ja takaseinä uppoaa rinteeseen.
    return { ...spot, y: heightAt(spot.x + toRoad[0] * 4, spot.z + toRoad[1] * 4) - 0.1, toRoad };
  });
  /** Pihat, niiden näkymät tielle ja järvi pysyvät avoimina. */
  const isOpen = (x, z, reach) => lakes.some((lake) => Math.hypot(x - lake.x, z - lake.z) < lake.radius + reach * 3)
    || homes.some((home) => {
      const [dx, dz] = [x - home.x, z - home.z];
      const along = Math.min(Math.max(dx * home.toRoad[0] + dz * home.toRoad[1], 0), 12);
      return Math.hypot(dx - home.toRoad[0] * along, dz - home.toRoad[1] * along) < reach + (along > 4 ? 1 : 4);
    });
  const isClear = (x, z, clearance) => distanceToRoad(samples, x, z, clearance) >= clearance;

  const kinds = {
    trunk: {
      geometry: new THREE.CylinderGeometry(0.03, 0.2, 0.9, 6, 1, true).translate(0, 0.45, 0),
      material: createTrunkMaterial(),
    },
    detailed: { geometry: createDetailedSpruce(random), material: createFoliageMaterial(textures.bough, brightness) },
    birchTrunk: { geometry: new THREE.CylinderGeometry(0.035, 0.17, 0.95, 7, 1, true).translate(0, 0.475, 0), material: createTrunkMaterial(textures.bark) },
    birch: { geometry: createBirchCrown(random), material: createFoliageMaterial(textures.leaves, snowy ? 1.2 : 1.05) },
    distant: { geometry: createCrossedCards(3, 2.5, 0.55), material: createFoliageMaterial(textures.spruce, brightness) },
    grass: { geometry: createCrossedCards(2, 0.8, 0.35), material: createFoliageMaterial(textures.grass, 1.5) },
    rock: { geometry: createRock(random), material: new THREE.MeshLambertMaterial({ color: 0x8a8d8c }) },
  };
  const createChunk = () => ({ trunk: [], detailed: [], birchTrunk: [], birch: [], distant: [], grass: [], rock: [] });
  const chunks = Array.from({ length: Math.round(length / CHUNK_LENGTH) }, createChunk);
  const chunkAt = (index) => chunks[Math.floor((index / samples.length) * chunks.length)];
  const dummy = new THREE.Object3D();

  /** Istuttaa kasveja satunnaisiin paikkoihin tien molemmin puolin. */
  function plant(count, clearance, reach, open, place) {
    for (let planted = 0; planted < count;) {
      const index = Math.floor(random() * samples.length);
      const { position, right } = samples[index];
      const beyond = random() ** 1.5 * reach;
      const offset = (random() < 0.5 ? -1 : 1) * (clearance + beyond);
      const x = position.x + right.x * offset;
      const z = position.z + right.z * offset;
      if (!isClear(x, z, clearance - 0.05)) continue;
      planted++;
      if (isOpen(x, z, open)) continue;
      dummy.position.set(x, heightAt(x, z) - 0.08, z);
      dummy.rotation.y = random() * Math.PI * 2;
      place(chunkAt(index), beyond);
    }
  }
  const tint = (hue, saturation, lightness) => new THREE.Color().setHSL(hue, saturation, lightness);

  const density = snowy ? WINTER : 1;
  plant(length * TREES * density, CLEARANCE + (snowy ? 1.5 : 0), 60, 3, (chunk, beyond) => {
    const width = 0.85 + random() * 0.45;
    dummy.scale.set(width, 9 + random() * 10, width);
    dummy.updateMatrix();
    const item = { matrix: dummy.matrix.clone(), color: tint(0.27 + random() * 0.08, 0.15, 0.62 + random() * 0.25) };
    if (beyond < DETAILED_REACH && random() < BIRCH_SHARE) {
      item.color = tint(0.14 + random() * 0.06, snowy ? 0 : 0.25, 0.7 + random() * 0.2);
      chunk.birch.push(item);
      chunk.birchTrunk.push(item);
    } else if (beyond < DETAILED_REACH) {
      chunk.detailed.push(item);
      chunk.trunk.push(item);
    } else {
      chunk.distant.push(item);
    }
  });
  // Vastarannan metsä
  const shores = [];
  for (const lake of lakes) {
    const shore = createChunk();
    for (let i = 0; i < SHORE_TREES; i++) {
      const angle = random() * Math.PI * 2;
      const reach = lake.radius + 5 + random() ** 1.4 * 26;
      const [x, z] = [lake.x + Math.cos(angle) * reach, lake.z + Math.sin(angle) * reach];
      if (!isClear(x, z, 34)) continue;
      dummy.position.set(x, heightAt(x, z) - 0.1, z);
      dummy.scale.set(1, 8 + random() * 9, 1);
      dummy.updateMatrix();
      shore.distant.push({ matrix: dummy.matrix.clone(), color: tint(0.3, 0.12, 0.8 + random() * 0.2) });
    }
    shores.push(shore);
  }
  plant(length * density * (snowy ? GRASS / 4 : GRASS), EDGE_OFFSET - 1.4, 9, -3, (chunk) => {
    const size = 0.7 + random() * 0.8;
    dummy.scale.set(size, 0.35 + random() * 0.6, size);
    dummy.updateMatrix();
    chunk.grass.push({ matrix: dummy.matrix.clone(), color: tint(0.13 + random() * 0.12, 0.2, 0.5 + random() * 0.3) });
  });

  // Kivirivi (talvella lumivalli) näyttää, mihin ajettava alue päättyy.
  const rockCount = snowy ? 0 : Math.round(length * ROCKS);
  for (let i = 0; i < rockCount; i++) {
    const along = (i / rockCount) * samples.length;
    const { position, right } = samples[Math.floor(along)];
    const size = 0.45 + random() ** 2 * 0.6;
    const offset = (i % 2 ? 1 : -1) * (EDGE_OFFSET + size + random() * 0.4);
    dummy.position.copy(position).addScaledVector(right, offset);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.scale.set(size, size * (0.6 + random() * 0.35), size * (0.75 + random() * 0.5));
    dummy.updateMatrix();
    chunkAt(along).rock.push({
      matrix: dummy.matrix.clone(), color: tint(0.2 + random() * 0.12, 0.08, 0.35 + random() * 0.3),
    });
  }

  const group = new THREE.Group();
  if (homes.length) group.add(repeatModel(buildModel(MODELS.cabin(snowy)), createPropMaterial(), homes));
  if (snowy) {
    const snow = new THREE.MeshLambertMaterial({ color: ground.color });
    group.add(new THREE.Mesh(createSnowbanks(samples, random), surfaces.apply(snow, { wetness: 0, grain: 0.4 })));
  }
  group.add(createRoadsigns({ samples }, { snowy, moose }));
  for (const chunk of [...chunks, ...shores]) {
    const build = (kind, items) => {
      const { geometry, material } = kinds[kind];
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        if (!kind.endsWith('runk')) mesh.setColorAt(i, color);
      });
      return mesh;
    };
    const near = [];
    for (const [kind, items] of Object.entries(chunk)) {
      if (items.length === 0) continue;
      if (kind === 'distant' || kind === 'birch') group.add(build(kind, items));
      else near.push(build(kind, items));
    }
    if (near.length) group.add(onlyNear(near, DETAIL_VIEW, chunk.detailed.length ? build('distant', chunk.detailed) : null));
  }
  return group;
}
