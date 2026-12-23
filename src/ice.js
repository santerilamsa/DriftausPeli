import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CIRCUIT_MODELS } from './circuitModels.js';
import { findRacingLine } from './circuitPlan.js';
import { onlyNear } from './detail.js';
import { createCrossedCards, createDetailedSpruce, createFoliageMaterial } from './forest.js';
import { createContactShadows } from './groundDetails.js';
import { bankHeight, BANK_PROFILE } from './icePlan.js';
import { createBareTreeTexture, createIceTexture } from './iceTextures.js';
import { MODELS, box, buildModel, byArea, createPropMaterial, repeatModel, tube, unlit } from './props.js';
import { distanceToRoad } from './proximity.js';
import { createRandom } from './random.js';
import { createTrack, ribbon } from './road.js';
import { createSunShade } from './sunShade.js';
import { createTerrainTiles } from './terrain.js';
import { createPlantTextures } from './textures.js';

const PATTERN = 58; // jälkikuvion pituus (m)
const CHUNK = 40; // näytepisteitä yhdessä vallin palassa
const CLODS = 9; // lumikokkareita radan metriä kohti
const ROAD_ORDER = 0.3; // rata ja maa piirretään muun maiseman jälkeen, kuten muilla kentillä (road.js)
const GROUND_ORDER = 0.6;

/** Kohinaa jatkuvana pintana: arvot 0…1. */
function createLumps(random, size = 64) {
  const grid = Float32Array.from({ length: size * size }, random);
  const at = (i, j) => grid[(((j % size) + size) % size) * size + (((i % size) + size) % size)];
  return (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Auran kääntämä lumi: möhkäleet näkyvät pinnan varjoissa. */
function lumpy(material) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      vec2 chunk = vGround.xz + vGround.y * vec2(0.53, 0.71);
      float bump = 0.17 * smoothstep(0.3, 0.7, texture2D(wetNoise, chunk * 0.19).g) + 0.065 * smoothstep(0.3, 0.7, texture2D(wetNoise, chunk.yx * 0.53).g);
      bump /= 1.0 + 0.03 * length(vViewPosition);
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float area = dot(sx, r1);
      normal = normalize(abs(area) * normal - sign(area) * (dFdx(bump) * r1 + dFdy(bump) * r2));`);
  };
  material.customProgramCacheKey = () => `${key} lumpy`;
  return material;
}

/** Aurattu jää. Ajolinjalla jää on kulunut kirkkaaksi. */
function createIceRoad(track, surfaces, theme) {
  const { samples, room } = track;
  const loop = samples.length * samples[0].position.distanceTo(samples[1].position);
  const marks = createIceTexture();
  surfaces.setIce(marks, Math.round(loop / PATTERN) / loop);
  const wide = room.half + 1;
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: theme.ground.color }), { wetness: 1, grain: 0.1, look: 'ice' });
  const surface = ribbon(samples, [-wide, 0.04], [wide, 0.04], material);
  const line = findRacingLine(track);
  const { count } = surface.geometry.getAttribute('position');
  surface.geometry.setAttribute('racing', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => line[(i >> 1) % line.length]), 1));
  surface.userData.dispose = () => marks.dispose();
  return surface;
}

/** Auran jättämät möhkäleiset lumivallit radan molemmin puolin. */
function createBanks({ samples, room }, material, random) {
  const group = new THREE.Group();
  const count = samples.length;
  const across = BANK_PROFILE.length;
  const lumps = createLumps(random);
  for (const side of [-1, 1]) {
    const position = [];
    for (let i = 0; i <= count; i++) {
      const { position: { x, z }, right } = samples[i % count];
      const along = i % count;
      const tall = 0.72 + 0.5 * lumps(along * 0.07, side * 9);
      BANK_PROFILE.forEach(([beyond, height], j) => {
        const crest = Math.min(height * 1.3, 1);
        const rough = (lumps(along * 0.83, j * 1.7 + side * 20) - 0.5) * 0.5 + (lumps(along * 0.31, j * 0.8 + side * 40) - 0.5) * 0.5;
        const shift = j > 1 && j < across - 1 ? (lumps(along * 0.6, j * 2.3 + 80 + side) - 0.5) * 0.6 : 0;
        const offset = side * (room.edgeAt(side, along) + beyond + shift);
        position.push(x + right.x * offset, height * tall + rough * crest * 1.05, z + right.z * offset);
      });
    }
    const index = [];
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < across - 1; j++) {
        const [a, b] = [i * across + j, (i + 1) * across + j];
        if (side > 0) index.push(a, a + 1, b, a + 1, b + 1, b);
        else index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    whole.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
    whole.setIndex(index);
    whole.computeVertexNormals();
    const perSample = (across - 1) * 6;
    for (let first = 0; first < count; first += CHUNK) {
      const part = new THREE.BufferGeometry();
      for (const name of Object.keys(whole.attributes)) part.setAttribute(name, whole.getAttribute(name));
      part.setIndex(index.slice(first * perSample, Math.min(first + CHUNK, count) * perSample));
      const last = Math.min(first + CHUNK, count);
      const bounds = new THREE.Box3().setFromPoints([first, (first + last) >> 1, last % count].map((i) => samples[i].position)).expandByScalar(18);
      part.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(part, material);
      mesh.receiveShadow = true;
      mesh.renderOrder = ROAD_ORDER;
      group.add(mesh);
    }
  }
  return group;
}

/** Vallista irronneet lumikokkareet. */
function createClods({ samples, room }, material, random, metres) {
  // Yhteiset kärjet pehmentävät kokkareen: särmikkäänä se näyttäisi kiveltä.
  const geometry = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv'));
  const position = geometry.getAttribute('position');
  const lumps = createLumps(random);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const size = 0.45 + 0.95 * lumps(x * 2.1 + 9, y * 2.1 + z * 1.6 + 5);
    position.setXYZ(i, x * size, y * size, z * size);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.count * 2), 2));
  const places = Array.from({ length: Math.round(metres * CLODS) }, () => {
    const i = Math.floor(random() * samples.length);
    const side = random() < 0.5 ? -1 : 1;
    const beyond = random() < 0.2 ? 3.4 + random() * 2.2 : 0.1 + random() ** 0.8 * 2.6;
    const size = 0.05 + random() ** 3 * 0.22;
    const { position: at, right } = samples[i];
    const offset = side * (room.edgeAt(side, i) + beyond);
    return { i, x: at.x + right.x * offset, y: bankHeight(beyond) * 0.95 + size * 0.05, z: at.z + right.z * offset, size, turn: random() * 6, tilt: random() * 6 };
  });
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  for (let first = 0; first < samples.length; first += CHUNK) {
    const items = places.filter(({ i }) => i >= first && i < first + CHUNK);
    if (!items.length) continue;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach(({ x, y, z, size, turn, tilt }, n) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(tilt, turn, 0);
      dummy.scale.set(size * 1.2, size * 0.62, size);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
    });
    group.add(onlyNear([mesh], 34));
  }
  return group;
}

/** Aurausviitta: ohut kallistunut keppi, jonka päässä on heijastin. */
const poleModel = (color, lit) => buildModel([
  tube([0.018, 0.028, 1.9], [0, 0.95, 0], color, { sides: 6 }),
  tube([0.034, 0.034, 0.17], [0, 1.72, 0], 0xf2f2ee, { sides: 8, glow: color, power: lit ? 0.85 : 0 }),
  tube([0.032, 0.032, 0.06], [0, 1.5, 0], 0xf2f2ee, { sides: 8 }),
]);

function createPoles(poles, day) {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const material = createPropMaterial();
  material.userData.retro = 3;
  for (const [side, color] of [[-1, 0xe6b02a], [1, 0xe0571c]]) {
    const geometry = poleModel(color, !day);
    for (const area of byArea(poles.filter((pole) => pole.side === side), 130)) {
      const mesh = new THREE.InstancedMesh(geometry, material, area.length);
      area.forEach(({ x, z, turn, lean }, i) => {
        dummy.position.set(x, 0.55, z);
        dummy.rotation.set(lean, turn, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      group.add(mesh);
    }
  }
  return group;
}

/** Laituri, joka on jäätynyt paikalleen. Rannan suunta on -x. */
const dock = () => buildModel([
  ...Array.from({ length: 13 }, (_, i) => box([0.84, 0.09, 2.1], [i * 0.9 - 2, 0.62, 0], i % 3 ? 0x5c4a3a : 0x6b5747)),
  box([11.9, 0.16, 1.95], [3.4, 0.72, 0.04], 0xdfe7f0),
  ...[-1, 2, 5, 8.6].flatMap((x) => [-1.05, 1.05].map((z) => tube([0.09, 0.1, 1.5], [x, 0.65, z], 0x4a3c30, { sides: 7 }))),
  ...[-1, 2, 5, 8.6].flatMap((x) => [-1.05, 1.05].map((z) => tube([0.06, 0.12, 0.12], [x, 1.45, z], 0xe8eff7, { sides: 7 }))),
]);

/** Varikot: teltat, autot, katsojat, tulet ja ruokakojut. */
function createPits(pits, day) {
  const group = new THREE.Group();
  const places = (name) => pits.flatMap((pit) => pit[name]);
  const model = (parts) => (day ? unlit(buildModel(parts)) : buildModel(parts));
  const plain = createPropMaterial();
  const shiny = createPropMaterial(true, null, day);
  const add = (parts, spots, material, reach = 0) => {
    for (const area of byArea(spots, 200)) {
      const mesh = repeatModel(model(parts), material, area);
      group.add(reach ? onlyNear([mesh], reach) : mesh);
    }
  };
  add(CIRCUIT_MODELS.tent(), places('tents'), plain);
  // Teltan kattoon satanut lumi
  add([tube([0.05, 2.6, 0.95], [0, 3.66, 0], 0xe6edf5, { sides: 4 }).rotateY(Math.PI / 4)], places('tents'), plain);
  add(MODELS.van(), places('vans'), shiny);
  add(MODELS.sedan(), places('cars').filter((_, i) => i % 2), shiny);
  add(MODELS.hatch(), places('cars').filter((_, i) => !(i % 2)), shiny);
  add(MODELS.walker(false), places('people'), plain, 190);
  add(CIRCUIT_MODELS.fire(!day), places('fires'), plain);
  add(CIRCUIT_MODELS.kiosk(0xb3342a), places('kiosks'), plain);
  const sized = (name, width, length) => places(name).map((spot) => ({ ...spot, y: 0.02, width, length }));
  group.add(createContactShadows([...sized('vans', 1.9, 4.6), ...sized('cars', 1.8, 4.2), ...sized('tents', 5.6, 5.6), ...sized('kiosks', 2.6, 5), ...sized('people', 0.4, 0.4)], { spread: 0.7, strength: day ? 0.34 : 0.5 }));
  return group;
}

/** Kasvien kirkkaus kuutamossa ja päivänvalossa. */
const LIGHT = { night: { needles: 1.2, birch: 1.15 }, day: { needles: 0.85, birch: 0.8 } };

/** Rannan metsä: kuusia, mäntyjä ja lehdettömiä koivuja. Vain lähimmillä puilla on oikeat oksat. */
function createShoreForest(trees, day) {
  const light = day ? LIGHT.day : LIGHT.night;
  const textures = createPlantTextures(true);
  const bare = createBareTreeTexture();
  const random = createRandom(29);
  const kinds = {
    spruce: { geometry: createCrossedCards(2, 2.5, 0.5), material: createFoliageMaterial(textures.distant, light.needles, [0, 3, 4]) },
    pine: { geometry: createCrossedCards(2, 2.6, 0.75), material: createFoliageMaterial(textures.distant, light.needles, [3, 1, 4]) },
    birch: { geometry: createCrossedCards(2, 2.6, 0.85), material: createFoliageMaterial(bare, light.birch, [0, 2, 2]) },
    branches: { geometry: createDetailedSpruce(random), material: createFoliageMaterial(textures.bough, light.needles) },
    trunk: { geometry: new THREE.CylinderGeometry(0.03, 0.2, 0.9, 6, 1, true).translate(0, 0.45, 0), material: new THREE.MeshLambertMaterial({ color: 0x4a3a2c }) },
  };
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);
  const build = (kind, items) => {
    const { geometry, material } = kinds[kind];
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach(({ x, y, z, height, width, turn, shade, deep }, i) => {
      const wide = width * (kind === 'birch' ? Math.min(height / 9, 1.15) : 1);
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(up, turn), size.set(wide, height, wide)));
      if (kind !== 'trunk') mesh.setColorAt(i, tint.setHSL(kind === 'birch' ? 0.08 : 0.22 + shade * 0.1, kind === 'birch' ? 0.06 : 0.12, (0.52 + shade * 0.32) * (1 - 0.3 * deep)));
    });
    return mesh;
  };
  const group = new THREE.Group();
  for (const kind of ['spruce', 'pine', 'birch']) {
    for (const area of byArea(trees.filter((tree) => tree.kind === kind && !(kind === 'spruce' && tree.near)), 130)) group.add(build(kind, area));
  }
  for (const area of byArea(trees.filter((tree) => tree.kind === 'spruce' && tree.near), 48)) {
    group.add(onlyNear([build('trunk', area), build('branches', area)], 62, build('spruce', area)));
  }
  return group;
}

/** Moottorikelkkojen jälkiä koskemattomassa lumessa radan ulkopuolella. */
const TRAILS = [
  [[52, -170], [70, -90], [48, -20], [96, 40], [104, 120], [60, 230]],
  [[-250, -170], [-160, -130], [-120, -70], [-155, 0], [-215, 60], [-180, 130], [-240, 180]],
  [[-420, -120], [-392, -40], [-372, 40], [-392, 130], [-330, 250], [-180, 290]],
  [[20, -160], [-40, -270], [-150, -300], [-260, -270], [-330, -290]],
];
function createTrails(samples, day) {
  const material = new THREE.MeshLambertMaterial({ color: day ? 0x9fb0c6 : 0x5f7492, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const group = new THREE.Group();
  for (const trail of TRAILS) {
    // Paikat haetaan avoimelta osuudelta: jälki katkeaa siihen, missä se tulisi vallille.
    const line = createTrack([...trail, ...trail.slice(1, -1).reverse()]).samples;
    const half = line.slice(0, line.length >> 1);
    let run = [];
    const finish = () => {
      if (run.length > 12) for (const [from, to] of [[-0.62, -0.3], [0.3, 0.62], [-0.12, 0.12]]) group.add(ribbon(run, [from, 0.012], [to, 0.012], material, true));
      run = [];
    };
    for (const sample of half) {
      if (distanceToRoad(samples, sample.position.x, sample.position.z, 18) < 17.5) finish();
      else run.push(sample);
    }
    finish();
  }
  for (const mesh of group.children) mesh.renderOrder = 0.7;
  return group;
}

/** Jäärata järvellä: jää, lumivallit, hanki, rannat, varikot ja metsä. */
export function createIce(track, plan, surfaces, theme) {
  const { samples, length } = track;
  const day = Boolean(theme.sun);
  const { shore, pits, trees, cabins, docks, poles } = plan;
  const group = new THREE.Group();
  const random = createRandom(41);

  // Vallit ja puut heittävät varjon myös kuutamossa.
  const rise = (x, z) => {
    const away = distanceToRoad(samples, x, z, 18);
    return away < 17.5 ? bankHeight(away - track.room.edgeAt(1, 0)) : shore.heightAt(x, z);
  };
  const casters = trees.filter(({ near }) => near).map(({ x, z, height, width, kind }) => ({ x, z, height, width, kind }));
  for (const { x, z } of cabins) casters.push({ x, z, height: 5.4, kind: 'house' });
  const things = [['tents', 5.6, 5.6, 3.2], ['vans', 1.9, 4.6, 2], ['cars', 1.8, 4.2, 1.3], ['kiosks', 2.4, 5, 2.6], ['people', 0.5, 0.5, 1.7]];
  const boxes = pits.flatMap((pit) => things.flatMap(([name, width, long, height]) => pit[name].map(({ x, z, turn }) => ({ x, z, turn, width, length: long, height, thin: name === 'people' }))));
  const shade = createSunShade(samples, casters, (theme.sun ?? theme.moon).from, rise, null, boxes);
  surfaces.setCanopy(shade);
  group.userData.sunShade = day ? shade : { at: () => ({ shade: 0, roof: 0 }), dispose: shade.dispose };

  const snow = lumpy(surfaces.apply(new THREE.MeshLambertMaterial({ color: theme.ground.color }), { wetness: 0, grain: 0.4, look: 'snow' }));
  const clods = surfaces.apply(new THREE.MeshLambertMaterial({ color: theme.ground.color, emissive: day ? 0x3c434d : 0x141b26 }), { wetness: 0, grain: 0.1 });
  const field = surfaces.apply(new THREE.MeshLambertMaterial({ color: theme.ground.color }), { wetness: 0, grain: 0.4, look: 'lake' });
  const road = createIceRoad(track, surfaces, theme);
  group.userData.dispose = road.userData.dispose;
  group.add(road, createBanks(track, snow, random), createClods(track, clods, random, length));
  const ground = [...createTerrainTiles(samples, shore.heightAt), new THREE.PlaneGeometry(1700, 1700).rotateX(-Math.PI / 2).translate(-150, -0.3, 0)];
  for (const tile of ground) {
    const mesh = new THREE.Mesh(tile, field);
    mesh.receiveShadow = true;
    mesh.renderOrder = GROUND_ORDER;
    group.add(mesh);
  }
  group.add(createShoreForest(trees, day), createPoles(poles, day), createPits(pits, day), createTrails(samples, day));
  if (cabins.length) group.add(repeatModel(buildModel(MODELS.cabin(true, !day)), createPropMaterial(false, day ? surfaces.noise : null), cabins));
  if (docks.length) group.add(repeatModel(dock(), createPropMaterial(), docks.map((spot) => ({ ...spot, y: 0 }))));
  return group;
}

/** Varikkojen työvalot lampuiksi (lamps.js). */
export const pitLamps = ({ pits }) => pits.flatMap(({ lights }) => lights);
