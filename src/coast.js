import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COAST_WALL, createLandMaterial, createStoneMaterial } from './coastMaterials.js';
import { COAST_MODELS } from './coastModels.js';
import { planCoast } from './coastPlan.js';
import { COAST_EDGE } from './coastRoom.js';
import { GRID_CLEARANCE, INNER, REACH } from './coastShape.js';
import { createCoastSea } from './coastSea.js';
import { onlyNear } from './detail.js';
import { createCrossedCards, createFoliageMaterial, createRock, createRockMaterial } from './forest.js';
import { createGlowTexture, createHaloMaterial } from './lamps.js';
import { createSigns, split, sweep, toGeometry } from './mountain.js';
import { buildModel, byArea, createPropMaterial, repeatModel } from './props.js';
import { createRandom } from './random.js';
import { ROAD_WIDTH } from './road.js';
import { createSunShade } from './sunShade.js';
import { createPlantTextures } from './textures.js';

const CHUNK = 40; // näytepisteitä yhdessä tien vieruksen lohkossa
const TILE = 26; // maastolaatan leveys ruutuina
const DROWNED = -4; // tätä syvemmällä oleva pohja ei näy
const NEAR = 85; // pikkukivet ja heinä näkyvät näin kauas (m)
/** Tien vieruksen poikkileikkaus: etäisyydet keskilinjasta, kun tilaa on koko matkalle REACH. */
const ROWS = [ROAD_WIDTH / 2 + 2.2, 8.95, 9.35, 9.75, 10.2, 10.7, 11.25, 11.85, 12.5, 13.25, 14.1, 15.1, 16.2, 17.5, 19, 20.7, 22.6, 24.8, 27.4, 30.5, REACH];
const RAIL = COAST_EDGE + 0.08;

/** Maasto kauempana tiestä: tarkka ruudukko radan ympärillä ja harva sen takana. */
function createTerrain({ ground, farGround, locate }) {
  const build = ({ left, top, cell, columns, rows, heights }, lower) => {
    const position = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const [x, z, y] = [left + i * cell, top + j * cell, heights[j * columns + i]];
        position.push(x, y - lower(x, z), z);
      }
    }
    const across = Math.ceil(columns / TILE);
    const groups = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < columns - 1; i++) {
        const a = j * columns + i;
        const b = a + columns;
        if (Math.max(heights[a], heights[b], heights[a + 1], heights[b + 1]) < DROWNED) continue;
        (groups[Math.floor(j / TILE) * across + Math.floor(i / TILE)] ??= []).push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const zeros = (size) => [new Float32Array((position.length / 3) * size), size];
    return split(toGeometry(position, groups.flat(), { uv: zeros(2), hollow: zeros(1) }), groups);
  };
  const inside = (x, z) => Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
  return [
    // Tien kohdalla ruudukko painuu piiloon tien vieruksen alle.
    ...build(ground, (x, z) => {
      const near = locate(x, z, REACH + 2);
      return (inside(x, z) < 1 ? 5 : 0) + (near ? (near.distance < GRID_CLEARANCE ? 3.5 : 0.5) : 0);
    }),
    ...build(farGround, (x, z) => (inside(x, z) > 31 ? 26 : 0)),
  ];
}

/** Tien vierus: piennar, kallioseinämät ja rinne rantaan asti. */
function createVerges({ samples, reach, surfaceOf }) {
  const [position, hollow, groups] = [[], [], []];
  const count = samples.length;
  const across = ROWS.length;
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    samples.forEach(({ position: { x, z }, right }, i) => {
      const stretch = (reach[side][i] - COAST_EDGE) / (REACH - COAST_EDGE);
      ROWS.forEach((row, j) => {
        const offset = row > COAST_EDGE ? COAST_EDGE + (row - COAST_EDGE) * stretch : row;
        const [px, pz] = [x + right.x * side * offset, z + right.z * side * offset];
        const point = surfaceOf(px, pz, { index: i, distance: offset });
        position.push(px, point.height - (j === across - 1 ? 0.8 : 0), pz);
        hollow.push(point.hollow);
      });
      const next = (i + 1) % count;
      const group = (groups[Math.floor(i / CHUNK)] ??= []);
      for (let j = 0; j < across - 1; j++) {
        const [a, b] = [base + i * across + j, base + next * across + j];
        if (side > 0) group.push(a, a + 1, b, a + 1, b + 1, b);
        else group.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
  }
  return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2], hollow: [hollow, 1] }), groups);
}

/** Puutolppainen kaide, kylän valkoinen aita, luonnonkivimuuri ja kivikorit. */
function createEdges(samples, runs, stone) {
  const group = new THREE.Group();
  const count = samples.length;
  // Kaiteen päät jatkuvat hieman kallion tai muurin viereen.
  const longer = ({ side, first, length }, more) => ({ side, first: (first - more + count) % count, length: length + 2 * more });
  const merged = (list, section, kind) => mergeGeometries(list.map((run) => sweep(samples, run, section, kind)));
  const posts = (list, step, out) => list.flatMap(({ side, first, length }) => Array.from({ length: Math.floor(length / step) + 1 }, (_, n) => {
    const { position, right } = samples[(first + n * step) % count];
    return { x: position.x + right.x * side * out, y: position.y, z: position.z + right.z * side * out, turn: Math.atan2(side * right.z, -side * right.x) };
  }));
  const wood = new THREE.MeshLambertMaterial({ color: 0x6a5643 });
  const white = new THREE.MeshLambertMaterial({ color: 0x9d998f, side: THREE.DoubleSide });

  const rails = runs.rail.map((run) => longer(run, 3));
  const beam = [[0.1, 0.42], [0, 0.47], [0, 0.53], [0.08, 0.58], [0, 0.63], [0, 0.69], [0.1, 0.74]].map(([out, up]) => [RAIL + out, up]);
  const railPosts = posts(rails, 2, RAIL + 0.21);
  group.add(
    new THREE.Mesh(merged(rails, beam), new THREE.MeshLambertMaterial({ color: 0x8f8c86, side: THREE.DoubleSide })),
    repeatModel(new THREE.BoxGeometry(0.2, 1.5, 0.19).translate(0, 0.1, 0), wood, railPosts),
    repeatModel(new THREE.BoxGeometry(0.03, 0.09, 0.09).translate(0.13, 0.8, 0), new THREE.MeshBasicMaterial({ color: 0xb8782c }), railPosts.filter((_, n) => n % 6 === 3)),
  );
  for (const [low, high] of [[0.34, 0.47], [0.72, 0.86]]) {
    group.add(new THREE.Mesh(merged(runs.fence, [[RAIL, low], [RAIL, high], [RAIL + 0.05, high], [RAIL + 0.05, low], [RAIL, low]]), white));
  }
  group.add(repeatModel(new THREE.BoxGeometry(0.13, 1.4, 0.13).translate(0, 0.26, 0), white, posts(runs.fence, 2, RAIL + 0.13)));

  // Muurin yläreuna on epätasainen, ja sen takapuoli jatkuu rinteeseen.
  const wall = merged(runs.wall.map((run) => longer(run, 2)), (i) => {
    const top = 0.7 + 0.07 * Math.sin(i * 1.9) + 0.06 * Math.sin(i * 0.63 + 1);
    return [[RAIL - 0.02, -0.1], [RAIL + 0.03, top - 0.08], [RAIL + 0.12, top], [RAIL + 0.5, top - 0.02], [RAIL + 0.58, top - 0.1], [RAIL + 0.64, -1.6]];
  }, COAST_WALL.stone);
  const baskets = merged(runs.gabion, [[RAIL, -0.1], [RAIL + 0.02, 0.9], [RAIL + 0.3, 0.9], [RAIL + 0.32, 1.8], [RAIL + 1.3, 1.8], [RAIL + 1.34, -0.4]], COAST_WALL.gabion);
  group.add(new THREE.Mesh(mergeGeometries([wall, baskets]), stone));
  return group;
}

/** Vedestä heijastuvat valot: pitkä juova lampusta katsojaa kohti. lights: { x, y, z, color, power }. */
function createReflections(lights, noise) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: { noise: { value: noise }, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      varying vec3 vTone;
      varying vec3 vWorld;
      void main() {
        vec3 light = instanceMatrix[3].xyz;
        vec2 toEye = cameraPosition.xz - light.xz;
        float dist = length(toEye);
        toEye /= dist;
        // Peilikuva on siellä, missä säde kimpoaa vedestä katsojaan.
        float mirror = dist * light.y / (light.y + max(cameraPosition.y, 0.5));
        float along = mirror + position.z * (5.0 + 1.1 * mirror);
        vec2 spot = light.xz + toEye * along + vec2(-toEye.y, toEye.x) * position.x * (1.0 + 0.010 * dist);
        vAt = vec2(position.x, position.z) * 2.0;
        vTone = instanceColor * smoothstep(5.0, 30.0, dist) / (1.0 + 0.004 * dist);
        vWorld = vec3(spot.x, 0.06, spot.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform float time;
      varying vec2 vAt;
      varying vec3 vTone;
      varying vec3 vWorld;
      void main() {
        float broken = texture2D(noise, vWorld.xz * vec2(0.21, 0.27) + time * vec2(-0.02, 0.028)).r;
        float shape = exp(-vAt.x * vAt.x * 5.0) * (1.0 - vAt.y * vAt.y) * (1.0 - vAt.x * vAt.x);
        gl_FragColor = vec4(vTone * max(shape, 0.0) * smoothstep(0.36, 0.62, broken + 0.08), 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, lights.length);
  const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
  lights.forEach(({ x, y, z, color, power }, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z));
    mesh.setColorAt(i, tint.set(color).multiplyScalar(power));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.5;
  return mesh;
}

/** Sataman, majakan ja kaukaisten niemien valot sekä niiden kuvat vedessä. */
function createNightLights({ cabins, lighthouse, boats, shape: { farGround } }, noise) {
  const group = new THREE.Group();
  const lights = [
    ...cabins.map(({ x, y, z, turn }) => ({ x: x + Math.cos(turn) * 3, y: y + 1.9, z: z - Math.sin(turn) * 3, color: 0xffb45e, power: 0.5, size: 1.5 })),
    ...boats.filter(({ kind }) => kind === 'fisher').map(({ x, z }) => ({ x, y: 6.4, z, color: 0xffe6b8, power: 0.35, size: 1.3 })),
    { x: lighthouse.x, y: lighthouse.y + 12.8, z: lighthouse.z, color: 0xffdc98, power: 1.1, size: 9 },
  ];
  const near = lights.length;
  // Kylien valot kaukaisten niemien vesirajassa
  const random = createRandom(62);
  for (const [from, to, homes] of [[[560, -60], [780, -170], 40], [[1000, 0], [1250, -175], 34], [[-700, -10], [-880, -30], 16], [[-930, 80], [-925, 190], 14], [[210, -100], [320, -20], 9]]) {
    for (let n = 0; n < homes; n++) {
      const t = random();
      const [x, z] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + 14 + random() ** 2 * 60];
      lights.push({ x, y: Math.max(farGround.at(x, z), 1) + 3, z, color: random() < 0.25 ? 0xffe9c8 : 0xffa548, power: 0.35 + random() * 0.5, size: 3.4 });
    }
  }
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), createHaloMaterial(createGlowTexture(), 0xffffff), lights.length);
  halos.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += position.xy * max(length(instanceMatrix[0].xyz), -mvPosition.z * 0.009);
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  halos.material.customProgramCacheKey = () => 'coast-halo';
  const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
  lights.forEach(({ x, y, z, color, power, size }, i) => {
    halos.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
    halos.setColorAt(i, tint.set(color).multiplyScalar(0.5 + power));
  });
  halos.frustumCulled = false;
  halos.renderOrder = 1.6;
  const reflections = createReflections(lights.slice(0, near), noise);
  group.add(halos, reflections);
  group.userData.time = reflections.material.uniforms.time;
  return group;
}

/** Heinää, pensaita ja muutama mänty. */
function createPlants({ tufts, bushes, trees }, theme) {
  const group = new THREE.Group();
  const textures = createPlantTextures(false);
  const { grass, bush, tree } = theme.plants;
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);
  const build = (geometry, material, items, spread, hue) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach(({ x, y, z, height, turn, shade }, i) => {
      const wide = spread(height);
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(up, turn), size.set(wide, height, wide)));
      mesh.setColorAt(i, tint.setHSL(hue[0] + shade * hue[1], hue[2], 0.45 + shade * 0.4));
    });
    return mesh;
  };
  const kinds = [
    [tufts, createCrossedCards(2, 0.75, 0.35), createFoliageMaterial(textures.grass, grass), (height) => 0.6 + height * 0.5, [0.09, 0.06, 0.34], 45, NEAR],
    [bushes, createCrossedCards(3, 0.62, 0.3), createFoliageMaterial(textures.bush, bush), (height) => 0.5 + height * 0.95, [0.13, 0.12, 0.24], 70, 190],
    [trees, createCrossedCards(3, 2.0, 0.35), createFoliageMaterial(textures.distant, tree, [3, 1, 4]), (height) => height / 8, [0.2, 0.08, 0.2], 140, null],
  ];
  for (const [items, geometry, material, spread, hue, area, reach] of kinds) {
    for (const part of byArea(items, area)) {
      const mesh = build(geometry, material, part, spread, hue);
      group.add(reach ? onlyNear([mesh], reach) : mesh);
    }
  }
  return group;
}

/** Matalan auringon pitkät varjot: rinteet, talot, puut sekä kaiteet ja muurit tien reunassa. */
function createShade({ shape, runs, houses, cabins, church, lighthouse, trees }, sun) {
  const { samples, ground, point } = shape;
  const along = (list, kind, height) => list.flatMap(({ side, first, length }) => Array.from({ length: length * 2 }, (_, n) => {
    const [x, z] = point((first + (n >> 1)) % samples.length, side, RAIL + 0.2);
    const { tangent } = samples[(first + (n >> 1)) % samples.length];
    return { x: x + tangent.x * 0.6 * (n % 2), z: z + tangent.z * 0.6 * (n % 2), height, kind };
  }));
  return createSunShade(samples, [
    ...along(runs.wall, 'wall', 0.72), ...along(runs.gabion, 'wall', 1.7), ...along(runs.rail, 'rail', 0.74), ...along(runs.fence, 'rail', 0.86),
    ...houses.map(({ x, z, kind }) => ({ x, z, height: kind === 'white' ? 7 : 6, width: 0.95, kind: 'house' })),
    ...cabins.map(({ x, z }) => ({ x, z, height: 6, width: 0.7, kind: 'house' })),
    { x: church.x, z: church.z, height: 9.5, width: 1.7, kind: 'house' }, { x: church.x + 3, z: church.z + 7, height: 20, width: 0.45, kind: 'house' },
    { x: lighthouse.x, z: lighthouse.z, height: 14, width: 0.42, kind: 'house' },
    ...trees.map(({ x, z, height }) => ({ x, z, height, width: height / 9, kind: 'pine' })),
  ], sun.from, ground.at);
}

/** Rantatien maisema: kalliot, meri, kylä ja tien reunat. Päivällä (sun) aurinko laskee, yöllä on sininen hetki. */
export function createCoast(track, surfaces, theme, plan = planCoast(track)) {
  const day = Boolean(theme.sun);
  const { shape } = plan;
  const { samples } = track;
  const group = new THREE.Group();
  const land = createLandMaterial(surfaces, theme, day);
  for (const geometry of [...createTerrain(shape), ...createVerges(shape)]) {
    const mesh = new THREE.Mesh(geometry, land);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0.6; // tien jälkeen, jotta peittoon jäävää maata ei lasketa
    group.add(mesh);
  }
  const stone = createStoneMaterial(surfaces.noise, theme);
  group.add(createEdges(samples, plan.runs, stone));

  const props = createPropMaterial(false, surfaces.noise, day);
  const lit = day ? 0 : 1;
  const plain = createPropMaterial();
  for (const kind of ['red', 'white', 'long', 'ochre', 'cabin', 'cabinWhite']) {
    const places = [...plan.houses, ...plan.cabins].filter((home) => home.kind === kind);
    if (places.length) group.add(repeatModel(buildModel(COAST_MODELS[kind](lit)), kind.startsWith('cabin') ? plain : props, places));
  }
  for (const name of ['church', 'lighthouse']) group.add(repeatModel(buildModel(COAST_MODELS[name](lit)), plain, [plan[name]]));
  const planks = plan.piers.flatMap(({ x, z, turn, long }) => Array.from({ length: long / 2 }, (_, n) => {
    const along = (n + 0.5) * 2 - long / 2;
    return { x: x + Math.cos(turn) * along, y: 0, z: z - Math.sin(turn) * along, turn };
  }));
  group.add(repeatModel(buildModel(COAST_MODELS.pier()), plain, planks));
  const paints = [0xb9b6ad, 0x35627a, 0x8b2a1c, 0xa89a78, 0x2f5a4c];
  for (const kind of ['rowboat', 'fisher']) {
    const boats = plan.boats.filter((boat) => boat.kind === kind).map((boat, i) => ({ ...boat, color: paints[(i * 2 + 1) % paints.length] }));
    const mesh = repeatModel(buildModel(COAST_MODELS[kind](lit)), plain, boats);
    group.add(mesh);
  }
  group.add(...createSigns(plan.signs, [], day));

  const rock = createRock(createRandom(5));
  const boulders = createRockMaterial(surfaces.noise);
  boulders.color.set(theme.land.boulder);
  for (const area of byArea(plan.stones, 70)) {
    const [small, large] = [area.filter(({ scale }) => scale < 0.45), area.filter(({ scale }) => scale >= 0.45)];
    if (large.length) group.add(repeatModel(rock, boulders, large));
    if (small.length) group.add(onlyNear([repeatModel(rock, boulders, small)], NEAR));
  }
  group.add(createPlants(plan, theme));

  const sea = createCoastSea(shape.ground, theme, surfaces.noise);
  group.add(sea.object);
  const lights = day ? null : createNightLights(plan, surfaces.noise);
  if (lights) group.add(lights);
  if (day) {
    const sunShade = createShade(plan, theme.sun);
    surfaces.setCanopy(sunShade);
    group.userData.sunShade = sunShade;
  }
  group.userData.update = (dt) => {
    sea.update(dt);
    if (lights) lights.userData.time.value = (lights.userData.time.value + dt) % 3600;
  };
  group.userData.dispose = sea.dispose;
  return group;
}
