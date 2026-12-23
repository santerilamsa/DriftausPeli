import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCanopy } from './canopy.js';
import { onlyNear } from './detail.js';
import { distanceToRoad } from './proximity.js';
import { MODELS, buildModel, createPropMaterial, repeatModel, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createRoadsigns } from './roadsigns.js';
import { createSunShade } from './sunShade.js';
import { DAY_SPRITES, createAutumnTreeTexture, createPlantTextures } from './textures.js';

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
const BIRCH_SHARE = 0.17;
const PINE_SHARE = 0.24;
const SAPLINGS = 0.4; // taimia ja pensaita tien metriä kohti
const DAY_SHORE = 320; // lisäpuita järveä kohti päivällä
const DAY_FILL = 2.6; // puita tien metriä kohti syvemmällä metsässä, jonne päivällä näkee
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

const LAYERS = 17;

/** Kuusi, jonka oksat ovat yksittäisiä kuvioituja pintoja runkoa kiertävissä kerroksissa. Korkeus on 1. */
export function createDetailedSpruce(random) {
  const quads = new QuadBuilder();
  for (let layer = 0; layer < LAYERS; layer++) {
    const t = 1 - (1 - layer / (LAYERS - 1)) ** 1.3; // kerrokset tihenevät latvaa kohti
    const y = MODEL_HEIGHT * (0.09 + 0.875 * t);
    const length = 2.4 * (1 - t) ** 0.8 + 0.3;
    const count = t > 0.8 ? 4 : t > 0.5 ? 5 : 6;
    for (let i = 0; i < count; i++) {
      const angle = ((i + (layer % 2) / 2 + (random() - 0.5) * 0.6) / count) * Math.PI * 2;
      const droop = 0.52 - t * 1.15 + (random() - 0.5) * 0.3;
      const roll = (i % 2 ? 1 : -1) * (0.3 + random() * 0.4);
      const reach = length * (0.72 + random() * 0.45);
      const half = reach * (0.36 + 0.1 * t);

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
      const shade = 0.55 + 0.45 * t;
      quads.add(
        [point(0, -1), point(reach, -1), point(0, 1), point(reach, 1)],
        [inner, outer, inner, outer],
        [0.3 * shade, shade, 0.3 * shade, shade],
      );
    }
  }
  // Latvakasvain: kaksi pystyä oksaa ristikkäin
  for (const [x, z] of [[1, 0], [0, 1]]) {
    const [low, high, half] = [0.9, 1.015, 0.2];
    const normal = [0, 1, 0];
    quads.add(
      [[-x * half, low, -z * half], [-x * half, high, -z * half], [x * half, low, z * half], [x * half, high, z * half]],
      [normal, normal, normal, normal], [0.9, 1, 0.9, 1],
    );
  }
  return quads.build();
}

/** Mänty: oksaton runko ja sen päässä harva latvus vaakasuorina neulaspilvinä. Korkeus on 1. */
function createPineCrown(random) {
  const quads = new QuadBuilder();
  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    const angle = i * 2.4 + random() * 0.7;
    const reach = 1.75 * Math.sin(Math.PI * (0.2 + 0.72 * t)) * (0.45 + random() * 0.65);
    const y = 0.56 + 0.43 * t - 0.015 * reach;
    const half = 0.75 + random() * 0.4;
    const turn = angle + Math.PI / 2 + (random() - 0.5);
    const tilt = i % 3 ? 0.35 + random() * 0.4 : 1.2; // osa pilvistä näkyy päältä, osa kyljestä
    const side = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(half);
    const rise = new THREE.Vector3(-Math.cos(angle) * Math.cos(tilt), Math.sin(tilt), -Math.sin(angle) * Math.cos(tilt)).multiplyScalar(half * 0.8);
    const [x, z] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
    const corner = (i_, j) => [x + side.x * i_ + rise.x * j, y + (rise.y * j) / MODEL_HEIGHT, z + side.z * i_ + rise.z * j];
    const normal = new THREE.Vector3(Math.cos(angle) * 0.7, 0.8, Math.sin(angle) * 0.7).normalize().toArray();
    const shade = 0.6 + 0.4 * t;
    quads.add([corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)], [normal, normal, normal, normal], [0.6 * shade, 0.6 * shade, shade, shade]);
  }
  return quads.build();
}

/** Päivällä latvus piirtyy taivasta vasten: neulastupsut ovat pienempiä, kiinni oksissa ja ristikkäin. Korkeus on 1. */
function createFullPineCrown(random) {
  const quads = new QuadBuilder();
  const [side, rise, toward] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < 19; i++) {
    const t = i / 18;
    const angle = i * 2.4 + random() * 0.6;
    const reach = 1.55 * Math.sin(Math.PI * (0.24 + 0.7 * t)) * (0.6 + random() * 0.5);
    const y = 0.6 + 0.37 * t;
    toward.set(Math.cos(angle), 0, Math.sin(angle));
    const normal = [toward.x * 0.6, 0.85, toward.z * 0.6];
    const shade = 0.62 + 0.38 * t;
    // Pysty pinta näyttää oksan sivulta ja loiva alta: tyvi on rungossa, joten mikään ei leiju irrallaan.
    for (const tilt of [1.35, 0.3]) {
      const half = 0.62 + 0.5 * reach * (tilt > 1 ? 0.55 : 0.8);
      side.set(-toward.z, 0, toward.x).multiplyScalar(tilt > 1 ? 0.25 : half).addScaledVector(toward, tilt > 1 ? half : 0);
      rise.copy(toward).multiplyScalar(Math.cos(tilt) * half);
      const lift = (Math.sin(tilt) * half * 0.85) / MODEL_HEIGHT;
      const corner = (i_, j) => [toward.x * reach * 0.62 + side.x * i_ + rise.x * j, y + lift * j, toward.z * reach * 0.62 + side.z * i_ + rise.z * j];
      quads.add([corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)], [normal, normal, normal, normal], [0.55 * shade, 0.55 * shade, shade, shade]);
    }
  }
  return quads.build();
}

/** Männyn runko: alhaalla harmaa kaarna, ylhäällä punertava. */
function createPineTrunk() {
  const geometry = new THREE.CylinderGeometry(0.06, 0.2, 0.96, 7, 4, true).translate(0, 0.48, 0);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const [low, high] = [new THREE.Color(0x4a4038), new THREE.Color(0x86593f)];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) color.lerpColors(low, high, THREE.MathUtils.smoothstep(position.getY(i), 0.2, 0.65)).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Koivu: riippuvat lehvät rungon yläosan ympärillä. Korkeus on 1. */
export function createBirchCrown(random, clumps = 24) {
  const quads = new QuadBuilder();
  // Latvus koostuu muutamasta erillisestä haarasta, joiden väleistä näkyy taivas.
  const limbs = Array.from({ length: 6 }, (_, i) => ({
    angle: i * 2.4 + random() * 0.9, y: 0.4 + 0.1 * i + (random() - 0.5) * 0.05, reach: (1.9 - 0.27 * i) * (0.75 + random() * 0.45),
  }));
  for (let i = 0; i < clumps; i++) {
    const limb = limbs[i % limbs.length];
    const out = 0.35 + 0.65 * random();
    const angle = limb.angle + (random() - 0.5) * 0.9;
    const reach = limb.reach * out;
    const [x, z] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
    const turn = angle + Math.PI / 2 + (random() - 0.5) * 1.6;
    const [sx, sz] = [Math.cos(turn), Math.sin(turn)];
    const half = 0.7 + random() * 0.55;
    const top = Math.min(limb.y + 0.13 * out + random() * 0.05, 1.03);
    const bottom = top - (1.9 + random() * 1.5) / MODEL_HEIGHT;
    const normal = new THREE.Vector3(Math.cos(angle), 0.45, Math.sin(angle)).normalize().toArray();
    const lean = 0.22;
    const shade = 0.45 + 0.55 * out;
    quads.add(
      [[x * (1 + lean) - sx * half, bottom, z * (1 + lean) - sz * half], [x * (1 + lean) + sx * half, bottom, z * (1 + lean) + sz * half],
        [x - sx * half, top, z - sz * half], [x + sx * half, top, z + sz * half]],
      [normal, normal, normal, normal], [0.55 * shade, 0.55 * shade, shade, shade],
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
export function createCrossedCards(planes, halfWidth, dark) {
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

function createTrunkMaterial(options = { color: 0x4a3a2c }) {
  const material = new THREE.MeshLambertMaterial(options);
  material.onBeforeCompile = fadeNearCamera;
  return material;
}

/** Tuuli huojuttaa latvoja ja heiniä. Kenttä kasvattaa value-aikaa (s). */
export const wind = { value: 0 };

/** sprites: montako kuvaa tekstuurissa on vierekkäin ja mistä tämän lajin puu arpoo omansa. */
export function createFoliageMaterial(map, brightness, sprites = null) {
  const material = new THREE.MeshLambertMaterial({
    map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true,
  });
  material.color.setScalar(brightness);
  material.userData.foliage = true; // valaistus lasketaan kärkipisteissä
  // Lehvästön normaalit osoittavat rungosta ulos molemmilta puolilta katsottuna.
  material.onBeforeCompile = (shader) => {
    fadeNearCamera(shader);
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wind;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec2 stand = instanceMatrix[3].xz;
        float gusts = 0.6 + 0.4 * sin(wind * 0.37 + stand.x * 0.021 + stand.y * 0.013);
        float bend = position.y * position.y * gusts;
        transformed.xz += bend * vec2(0.07 + 0.06 * sin(wind * 1.1 + stand.x * 0.31), 0.05 * sin(wind * 0.9 + stand.y * 0.27))
          + 0.018 * bend * sin(wind * 3.7 + position.zx * 2.1 + stand);
      `);
    if (sprites) {
      const [first, count, total] = sprites;
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', /* glsl */ `
        #include <uv_vertex>
        float chosen = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 437.5) * ${count}.0) + ${first}.0;
        vMapUv.x = (chosen + mix(0.012, 0.988, uv.x)) / ${total}.0;
      `);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      // Pienennetty kuva ohentaa neulasten peittävyyttä: korjataan se, jotta puu ei muutu kaukana luurangoksi.
      .replace('#include <alphatest_fragment>', /* glsl */ `
        vec2 across = fwidth(vMapUv) * vec2(${map.image.width}.0, ${map.image.height}.0);
        diffuseColor.a *= 1.0 + 0.3 * log2(max(max(across.x, across.y), 1.0));
        #include <alphatest_fragment>
      `);
  };
  material.customProgramCacheKey = () => `foliage-${sprites}-${map.image.width}-${map.image.height}`;
  return material;
}

/** Epäsäännöllinen, jään pyöristämä lohkare, jonka säde on noin 1. */
export function createRock(random) {
  const facets = new THREE.IcosahedronGeometry(1, 2);
  facets.deleteAttribute('uv');
  facets.deleteAttribute('normal');
  const geometry = mergeVertices(facets, 0.001); // yhteiset kulmat tekevät pinnasta sileän
  const position = geometry.getAttribute('position');
  const cuts = Array.from({ length: 7 }, () => new THREE.Vector3(random() - 0.5, random() - 0.35, random() - 0.5).normalize());
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i);
    // Lohkeamat leikkaavat palloon loivia tasoja, joiden särmät ovat kuluneet pyöreiksi.
    for (const cut of cuts) {
      const over = corner.dot(cut) - 0.74;
      if (over > 0) corner.addScaledVector(cut, -over * 0.85);
    }
    corner.multiplyScalar(0.97 + random() * 0.07);
    position.setXYZ(i, corner.x, corner.y, corner.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Kiven pinta: jäkälää kyljissä ja sammalta päällä. */
export function createRockMaterial(noise) {
  const material = new THREE.MeshLambertMaterial({ color: 0x86847e });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = (instanceMatrix * vec4(position, 1.0)).xyz;\nvUp = normal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D rockNoise;\nvarying vec3 vRock;\nvarying float vUp;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 grain = texture2D(rockNoise, vec2(vRock.x + vRock.z, vRock.y - vRock.z * 0.6) * 0.55);
        float lichen = texture2D(rockNoise, vec2(vRock.x - vRock.y, vRock.z + vRock.y) * 0.16).g;
        diffuseColor.rgb *= (0.55 + 0.9 * grain.r) * (0.7 + 0.6 * smoothstep(0.4, 0.62, lichen));
        float moss = smoothstep(0.55, 0.95, vUp + 1.6 * (lichen - 0.5) + 0.5 * (grain.r - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.075, 0.025) * (0.6 + 0.9 * grain.r), 0.85 * moss);
        diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(-0.1, 0.28, vRock.y); // maan rajassa on varjo
      `);
  };
  material.customProgramCacheKey = () => 'rock';
  return material;
}

/** Kasvien kirkkaus. Yöllä kuvat ovat kirkkaampia, jotta lamppujen ulkopuolelle jäävä metsä erottuu. */
const NIGHT_LIGHT = { needles: 3.3, leaves: 1.75, grass: 1.6, bush: 2.2 };
const DAY_LIGHT = { needles: 3.1, leaves: 3.4, grass: 1.9, bush: 2.6 };
const SNOWY_NIGHT = { needles: 1.55, leaves: 1.2, grass: 1.6, bush: 2.2 };
const SNOWY_DAY = { needles: 1.5, leaves: 1.35, grass: 1.5, bush: 2.2 };

/** Metsä, mökit ja liikennemerkit. snowy tekee niistä talviset, foliage 'autumn' antaa pilviselle päivälle ruskan, ja kirkkaalla (sun.clear) puut heittävät varjon. */
export function createForest({ samples, length }, heightAt, surfaces, { lakes = [], cabins = [], moose, ground, foliage, sun }, snowy = false) {
  const autumn = foliage === 'autumn';
  const clear = Boolean(sun?.clear);
  const day = Boolean(sun);
  const random = createRandom(7);
  const textures = createPlantTextures(snowy);
  const light = snowy ? (day ? SNOWY_DAY : SNOWY_NIGHT) : day ? DAY_LIGHT : NIGHT_LIGHT;
  const brightness = light.needles;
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
    birchTrunk: { geometry: new THREE.CylinderGeometry(0.035, 0.17, 0.95, 7, 1, true).translate(0, 0.475, 0), material: createTrunkMaterial({ map: textures.bark }) },
    pineTrunk: { geometry: createPineTrunk(), material: createTrunkMaterial({ vertexColors: true }) },
    pine: { geometry: createPineCrown(random), material: createFoliageMaterial(textures.tuft, brightness) },
    birch: { geometry: createBirchCrown(random), material: createFoliageMaterial(textures.leaves, light.leaves) },
    distant: { geometry: createCrossedCards(2, 2.5, 0.45), material: createFoliageMaterial(textures.distant, brightness, [0, 3, 4]) },
    distantPine: { geometry: createCrossedCards(2, 2.6, 0.75), material: createFoliageMaterial(textures.distant, brightness, [3, 1, 4]) },
    sapling: { geometry: createCrossedCards(2, 0.55, 0.4), material: createFoliageMaterial(textures.distant, brightness, [0, 3, 4]) },
    grass: { geometry: createCrossedCards(2, 0.8, 0.35), material: createFoliageMaterial(textures.grass, light.grass) },
    bush: { geometry: createCrossedCards(3, 0.95, 0.3), material: createFoliageMaterial(textures.bush, light.bush) },
    rock: { geometry: createRock(random), material: createRockMaterial(surfaces.noise) },
  };
  if (autumn) {
    const map = createAutumnTreeTexture();
    kinds.leafy = { geometry: createCrossedCards(2, 3.4, 0.6), material: createFoliageMaterial(map, 1.7, [0, 2, DAY_SPRITES]) };
    kinds.shrub = { geometry: createCrossedCards(3, 0.72, 0.45), material: createFoliageMaterial(map, 1.5, [2, 1, DAY_SPRITES]) };
    kinds.distantPine.geometry.dispose();
    kinds.distantPine = { geometry: createCrossedCards(2, 3, 0.75), material: createFoliageMaterial(map, light.needles, [3, 1, DAY_SPRITES]) };
  }
  if (day) {
    kinds.pine.geometry.dispose();
    kinds.pine.geometry = createFullPineCrown(createRandom(61));
  }
  const createChunk = () => ({
    trunk: [], detailed: [], birchTrunk: [], birch: [], pineTrunk: [], pine: [], distant: [], distantPine: [], sapling: [], grass: [], bush: [], rock: [], leafy: [], shrub: [],
  });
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

  /** Päivän omat arvonnat: puut pysyvät samoilla paikoilla kuin yöllä. */
  const pick = createRandom(23);
  const shades = []; // puut, jotka varjostavat maata
  const casters = []; // sama auringonpaisteessa
  const autumnLeaf = (deep) => tint(0.1 + pick() * 0.06, 0.12 + pick() * 0.3, (0.72 + pick() * 0.2) * deep);

  const density = snowy ? WINTER : 1;
  plant(length * TREES * density, CLEARANCE + (snowy ? 1.5 : 0), 60, 3, (chunk, beyond) => {
    const width = 0.85 + random() * 0.45;
    dummy.scale.set(width, 9 + random() * 10, width);
    dummy.updateMatrix();
    // Metsän sisään ei yllä kuunvalokaan, joten syvemmällä kasvavat puut ovat tummempia.
    const deep = 1 - (snowy ? 0.35 : 0.62) * Math.min(beyond / 34, 1);
    const item = { matrix: dummy.matrix.clone(), color: tint(0.2 + random() * 0.1, 0.12, (0.5 + random() * 0.32) * deep) };
    const kind = random();
    if (autumn) {
      const { x, z } = dummy.position;
      const birch = kind < BIRCH_SHARE;
      item.color = birch
        ? autumnLeaf(1 - 0.3 * Math.min(beyond / 34, 1))
        : tint(0.21 + pick() * 0.12, 0.1 + pick() * 0.12, (0.5 + pick() * 0.34) * (1 - 0.4 * Math.min(beyond / 34, 1)));
      shades.push({ x, z, height: dummy.scale.y, radius: 2.5 * width, density: birch ? 0.4 : 0.62, leaves: birch ? 0.9 : 0 });
      if (birch && beyond >= DETAILED_REACH) {
        chunk.leafy.push(item);
        return;
      }
    }
    const near = beyond < DETAILED_REACH;
    if (clear) {
      const { x, z } = dummy.position;
      casters.push({ x, z, height: dummy.scale.y, width, kind: near && kind < BIRCH_SHARE ? 'birch' : kind > 1 - PINE_SHARE ? 'pine' : 'spruce' });
    }
    if (near && kind < BIRCH_SHARE) {
      const night = tint(0.1 + random() * 0.07, snowy ? 0 : 0.22, (0.5 + random() * 0.35) * deep);
      if (!autumn) item.color = night;
      chunk.birch.push(item);
      chunk.birchTrunk.push(item);
    } else if (kind > 1 - PINE_SHARE) {
      if (beyond < DETAILED_REACH) {
        chunk.pine.push(item);
        chunk.pineTrunk.push(item);
      } else chunk.distantPine.push(item);
    } else if (beyond < DETAILED_REACH) {
      chunk.detailed.push(item);
      chunk.trunk.push(item);
    } else {
      chunk.distant.push(item);
    }
  });
  // Taimet ja pensaat täyttävät metsän reunan runkojen välit.
  plant(length * SAPLINGS * density, EDGE_OFFSET + 2.6, 20, 1, (chunk) => {
    const height = 0.9 + random() ** 2 * 3;
    dummy.scale.set(height * 0.75, height, height * 0.75);
    dummy.updateMatrix();
    const item = { matrix: dummy.matrix.clone(), color: tint(0.2 + random() * 0.14, 0.18, 0.5 + random() * 0.3) };
    if (autumn && pick() < 0.5) chunk.shrub.push({ ...item, color: tint(0.045 + pick() ** 0.6 * 0.12, 0.2 + pick() * 0.3, 0.55 + pick() * 0.25) });
    else chunk.sapling.push(item);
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
    for (let i = 0; day && i < DAY_SHORE; i++) {
      const angle = pick() * Math.PI * 2;
      const reach = lake.radius + 7 + pick() * 46;
      const [x, z] = [lake.x + Math.cos(angle) * reach, lake.z + Math.sin(angle) * reach];
      if (!isClear(x, z, 34)) continue;
      dummy.position.set(x, heightAt(x, z) - 0.1, z);
      dummy.scale.set(1.1, 9 + pick() * 9, 1.1);
      dummy.updateMatrix();
      const matrix = dummy.matrix.clone();
      const kind = pick();
      if (autumn && kind < 0.3) shore.leafy.push({ matrix, color: autumnLeaf(0.9) });
      else shore[kind > 0.8 ? 'distantPine' : 'distant'].push({ matrix, color: tint(0.24 + pick() * 0.1, 0.12, 0.6 + pick() * 0.25) });
    }
    shores.push(shore);
  }
  plant(length * density * (snowy ? GRASS / 4 : GRASS), EDGE_OFFSET - 1.4, 9, -3, (chunk) => {
    const size = (0.7 + random() * 0.8) * (snowy ? 0.5 : 1);
    dummy.scale.set(size, (0.35 + random() * 0.6) * (snowy ? 0.8 : 1), size);
    dummy.updateMatrix();
    chunk.grass.push({ matrix: dummy.matrix.clone(), color: tint((snowy ? 0.07 : 0.1) + random() * (snowy ? 0.03 : 0.1), 0.16, 0.5 + random() * 0.35) });
  });

  // Kivet ja varvut (talvella lumivalli) näyttävät, mihin ajettava alue päättyy. Kivet ovat ryppäissä,
  // enimmäkseen pieniä ja puoliksi maan sisällä, ja ryppäiden väleissä kasvaa pajukkoa.
  const rockCount = snowy ? 0 : Math.round(length * ROCKS);
  const phase = random() * 40;
  for (let i = 0; i < rockCount; i++) {
    const along = ((i + random() * 0.8) / rockCount) * samples.length;
    const { position, right } = samples[Math.floor(along) % samples.length];
    const side = i % 2 ? 1 : -1;
    const cluster = Math.sin(along * 0.31 + phase + side) + Math.sin(along * 0.117 + side * 2.3) + 0.8 * (random() - 0.5);
    if (cluster > -0.35) {
      const size = 0.2 + random() ** 2.6 * 1.05;
      const offset = side * (EDGE_OFFSET + size + random() ** 2 * 1.3);
      dummy.position.copy(position).addScaledVector(right, offset);
      dummy.position.y -= size * (0.1 + random() * 0.25);
      dummy.rotation.y = random() * Math.PI * 2;
      dummy.scale.set(size, size * (0.55 + random() * 0.4), size * (0.7 + random() * 0.6));
      dummy.updateMatrix();
      chunkAt(along % samples.length).rock.push({ matrix: dummy.matrix.clone(), color: tint(0.07 + random() * 0.08, 0.1, 0.24 + random() * 0.3) });
      continue;
    }
    const size = 0.8 + random() * 0.9;
    dummy.position.copy(position).addScaledVector(right, side * (EDGE_OFFSET + 0.9 + random() * 0.8));
    dummy.position.y -= 0.08;
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.scale.set(size, 0.5 + random() * 0.75, size);
    dummy.updateMatrix();
    chunkAt(along % samples.length).bush.push({ matrix: dummy.matrix.clone(), color: tint(0.1 + random() * 0.12, 0.2, 0.34 + random() * 0.24) });
  }

  if (day) {
    // Yöllä pimeään katoava metsän sisus täyttyy, jottei puiden välistä näy paljasta maata.
    plant(length * DAY_FILL, CLEARANCE + 30, 62, 3, (chunk, beyond) => {
      const width = 0.95 + pick() * 0.5;
      dummy.scale.set(width, 10 + pick() * 9, width);
      dummy.updateMatrix();
      const kind = pick();
      const matrix = dummy.matrix.clone();
      if (clear) casters.push({ x: dummy.position.x, z: dummy.position.z, height: dummy.scale.y, width, kind: 'spruce' });
      if (autumn && kind < BIRCH_SHARE) chunk.leafy.push({ matrix, color: autumnLeaf(0.72) });
      else chunk[kind > 1 - PINE_SHARE ? 'distantPine' : 'distant'].push({ matrix, color: tint(0.21 + pick() * 0.12, 0.12, (snowy ? 0.5 : 0.34) + pick() * 0.2) });
    });
  }

  const group = new THREE.Group();
  if (autumn) {
    const canopy = createCanopy(samples, shades, sun.from);
    surfaces.setCanopy(canopy);
    group.userData.canopy = canopy;
  }
  if (clear) {
    for (const { x, z } of homes) casters.push({ x, z, height: 5.4, kind: 'house' });
    const shade = createSunShade(samples, casters, sun.from, heightAt);
    surfaces.setCanopy(shade);
    group.userData.sunShade = shade;
  }
  if (homes.length) group.add(repeatModel(buildModel(MODELS.cabin(snowy, !day)), createPropMaterial(false, day ? surfaces.noise : null), homes));
  if (snowy) {
    const snow = new THREE.MeshLambertMaterial({ color: ground.color });
    const banks = new THREE.Mesh(createSnowbanks(samples, random), surfaces.apply(snow, { wetness: 0, grain: 0.4, look: 'snow' }));
    banks.receiveShadow = day;
    group.add(banks);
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
      if (kind.startsWith('distant') || kind === 'birch' || kind === 'leafy') group.add(build(kind, items));
      else near.push(build(kind, items));
    }
    // Kaukaa katsottuna lähipuutkin ovat kuvapintoja.
    const far = new THREE.Group();
    if (chunk.detailed.length) far.add(build('distant', chunk.detailed));
    if (chunk.pine.length) far.add(build('distantPine', chunk.pine));
    if (near.length) group.add(onlyNear(near, DETAIL_VIEW, far));
  }
  return group;
}
