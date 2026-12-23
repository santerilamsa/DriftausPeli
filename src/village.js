import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStoneMaterial } from './coastMaterials.js';
import { onlyNear } from './detail.js';
import { createCrossedCards, createFoliageMaterial, createRock, createRockMaterial } from './forest.js';
import { createSigns, split, sweep, toGeometry } from './mountain.js';
import { MOUNTAIN_MODELS } from './mountainModels.js';
import { createMountainForest, spreadOf } from './mountainTrees.js';
import { buildModel, byArea, createPropMaterial, repeatModel } from './props.js';
import { createRandom } from './random.js';
import { createSunShade } from './sunShade.js';
import { createPlantTextures } from './textures.js';
import { createTerraces } from './villageFields.js';
import { HouseBuilder, SKIN, addHouse, addItem, addPole, wireAt } from './villageHouses.js';
import { createVillageLights } from './villageLights.js';
import { createFieldMaterial, createHouseMaterial, createSettTexture, createStreetMaterial, createStreetMirror, createVillageLand, swap } from './villageMaterials.js';
import { SIGN_COUNT, VILLAGE_MODELS, createBlossomCrown, createBlossomTexture, createBlossomTrunk, createLanternGeometry, createNameTexture } from './villageModels.js';
import { fromHouse, planVillage } from './villagePlan.js';
import { STREET, VILLAGE_EDGE, edgeOf } from './villageRoom.js';
import { FOOT, GRID_CLEARANCE, INNER, REACH } from './villageShape.js';

const CHUNK = 40; // näytepisteitä yhdessä tien vieruksen lohkossa
const TILE = 38; // maastolaatan leveys ruutuina
const NEAR = 75; // heinä ja pikkutavarat näkyvät näin kauas (m)
const AREA = 60; // talot kootaan tämän kokoisiin osiin (m)
const PLAIN = 105; // tätä kauempana talot piirretään ilman kapeita palkkeja (m)
const RAIL = VILLAGE_EDGE + 0.1;
const HALF = 6; // ajoradan puolikas (m)

/** Lisää geometriaan vakion, jota yhteinen materiaali odottaa. */
const constant = (geometry, name, value, size = 1) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * size).fill(value), size));

/** Maasto kauempana tiestä: tarkka ruudukko radan ympärillä ja harva laaksossa ja vuorilla. */
function createTerrain({ ground, farGround, locate }) {
  const build = ({ left, top, cell, columns, rows, heights }, lower) => {
    const position = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) position.push(left + i * cell, heights[j * columns + i] - lower(left + i * cell, top + j * cell), top + j * cell);
    const across = Math.ceil(columns / TILE);
    const groups = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < columns - 1; i++) {
        const [a, b] = [j * columns + i, (j + 1) * columns + i];
        (groups[Math.floor(j / TILE) * across + Math.floor(i / TILE)] ??= []).push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2] }), groups);
  };
  const inside = (x, z) => Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
  return [
    // Tien kohdalla ruudukko painuu piiloon tien vieruksen alle.
    ...build(ground, (x, z) => {
      const near = locate(x, z, REACH + 2);
      return (inside(x, z) < 1 ? 5 : 0) + (near ? (near.distance < GRID_CLEARANCE ? 3.5 : 0.4) : 0);
    }),
    ...build(farGround, (x, z) => (inside(x, z) > 31 ? 40 : 0)),
  ];
}

/** Tien vierus: piennar, muurin yläreuna, kylän piha ja rinne. */
function createVerges({ samples, sides, profile }) {
  const [position, groups] = [[], []];
  const count = samples.length;
  const share = [0, 0.05, 0.12, 0.21, 0.32, 0.45, 0.6, 0.78, 1];
  const across = share.length + 3;
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    samples.forEach(({ position: { x, z }, right }, i) => {
      const { ledge, reach, yard } = sides[side][i];
      const rows = [6.6, FOOT - 0.02, ...share.map((t) => (yard > 2 && t === 0.6 ? ledge + yard : ledge + (reach - ledge) * t)), reach + 0.9];
      rows.sort((a, b) => a - b).forEach((offset, j) => {
        position.push(x + right.x * side * offset, profile(i, side, Math.min(offset, reach)) - (j === across - 1 ? 0.8 : 0), z + right.z * side * offset);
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
  return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2] }), groups);
}

/** Pinta tien suuntaan osuudella first … first + length. columns on [etäisyys keskilinjasta, korkeus, alkaako tästä erillinen kaista]. uv on sivusiirtymä ja matka (m). */
function strip(samples, first, length, columns, warmAt = null, chunk = CHUNK) {
  const [position, uv, across, warm, groups] = [[], [], [], [], []];
  const wide = columns.length;
  for (let n = 0; n <= length; n++) {
    const { position: { x, y, z }, right } = samples[(first + n) % samples.length];
    columns.forEach(([offset, height], j) => {
      const at = [x + right.x * offset, y + height, z + right.z * offset];
      position.push(...at);
      uv.push(offset, n * 1.2);
      across.push(right.x, right.z);
      warm.push(warmAt ? warmAt(at, [0, 1, 0]) : 0);
      if (n === length || j === wide - 1 || columns[j + 1][2]) return;
      const [a, b] = [n * wide + j, (n + 1) * wide + j];
      (groups[Math.floor(n / chunk)] ??= []).push(a, a + 1, b, a + 1, b + 1, b);
    });
  }
  return split(toGeometry(position, groups.flat(), { uv: [uv, 2], across: [across, 2], warm: [warm, 1] }), groups);
}

/** Lyhtyjen valo pisteessä. Lipan yläpuolelle oman talon lyhdyistä ei tule juuri mitään. */
function createGlow(lanterns, night) {
  if (!night) return () => 0;
  const CELL = 9;
  const cells = new Map();
  const keyOf = (column, row) => column * 65536 + row;
  for (const lantern of lanterns) {
    const key = keyOf(Math.floor(lantern.x / CELL), Math.floor(lantern.z / CELL));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(lantern);
  }
  return (at, normal) => {
    const x = at[0];
    const y = at[1];
    const z = at[2];
    let sum = 0;
    const column = Math.floor(x / CELL);
    const row = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const near = cells.get(keyOf(column + i, row + j));
        if (!near) continue;
        for (const lantern of near) {
          const dx = lantern.x - x;
          const dy = lantern.y - y;
          const dz = lantern.z - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 81) continue;
          const facing = (dx * normal[0] + dy * normal[1] + dz * normal[2]) / Math.sqrt(d2 + 0.01);
          const shaded = !lantern.open && y > lantern.y + 0.75 ? 0.06 : 1;
          sum += (Math.max(0.25 + 0.75 * facing, 0) * shaded * (1 - d2 / 81) ** 2) / (d2 + 0.35);
        }
      }
    }
    return sum * 2.1;
  };
}

/** Vanha paikattu asfaltti, valkoiset reunaviivat ja betoninen sadevesikouru vuorella. */
function createHillRoad(samples, surfaces, first, length, theme) {
  const day = Boolean(theme.sun);
  const group = new THREE.Group();
  const { asphalt, wetness, verge } = theme.road;
  const add = (geometries, material, order = 0.3) => {
    for (const geometry of geometries) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      group.add(mesh);
    }
  };
  const tar = surfaces.apply(new THREE.MeshLambertMaterial({ color: asphalt }), { wetness, grain: 0.42, asphalt: true, strewn: true, edge: 'gutter', open: true });
  const paint = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xbfc0bc }), { wetness, grain: 0.3, asphalt: true, paintedOn: asphalt, open: true });
  add(strip(samples, first, length, [[-HALF, 0.04], [HALF, 0.04]], null, CHUNK * 2), tar);
  // Kapeat kaistat kootaan molemmilta puolilta samaan geometriaan ja pitkiin paloihin, jotta piirtokutsuja on vähän.
  const both = (inner, outer, height) => strip(samples, first, length, [[-outer, height], [-inner, height], [inner, height, true], [outer, height]], null, CHUNK * 3);
  add(both(5.42, 5.58, 0.055), paint);
  add(both(6.62, 9.1, 0.03), surfaces.apply(new THREE.MeshLambertMaterial({ color: verge }), { wetness: 0, grain: 0.5, look: 'gravel', into: { color: theme.ground.color, look: 'litter' }, open: true }), 0.5);
  const concrete = surfaces.apply(new THREE.MeshLambertMaterial({ color: day ? 0x7f7c74 : 0x4c4b48 }), { wetness: 0, grain: 0.7, open: true });
  const { onBeforeCompile } = concrete;
  const key = `${concrete.customProgramCacheKey()}-gutter`;
  concrete.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(concrete, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
      {
        // Betonikansi, jossa on nostoaukot, ja välillä avoin uoma
        float at = abs(vRoad.x) - 6.0;
        float number = floor(vRoad.y / 0.6);
        float slot = smoothstep(0.17, 0.20, at) * smoothstep(0.50, 0.47, at);
        float open_ = step(0.62, fract(sin(floor(vRoad.y / 4.8) * 12.9898) * 43758.5));
        float gap = smoothstep(0.47, 0.49, abs(fract(vRoad.y / 0.6) - 0.5)) * smoothstep(60.0, 20.0, length(vViewPosition));
        float hole = smoothstep(0.30, 0.27, abs(fract(vRoad.y / 0.6 + 0.5) - 0.5)) * smoothstep(0.03, 0.02, abs(at - 0.34));
        diffuseColor.rgb *= (0.75 + 0.4 * fract(sin(number * 78.233) * 437.5)) * (0.7 + 0.6 * fineNoise.r);
        diffuseColor.rgb *= mix((1.0 - 0.55 * gap) * (1.0 - 0.85 * hole), mix(1.0, 0.12, slot), open_);
      }
    `);
  };
  concrete.customProgramCacheKey = () => key;
  add(both(5.98, 6.66, 0.045), concrete, 0.28);
  return group;
}

/** Matala valkoinen kaide, sen tolpat ja heijastimet sekä kivimuurit. */
function createEdges({ samples }, { rails, parapets, walls }, sides, stone) {
  const group = new THREE.Group();
  const merged = (runs, section, kind) => mergeGeometries(runs.map((run) => sweep(samples, run, section, kind)));
  const white = new THREE.MeshLambertMaterial({ color: 0xc9c7bf, side: THREE.DoubleSide });
  const beams = [[0.3, 0.4], [0.56, 0.72]].map(([low, high]) => merged(rails, [[RAIL + 0.03, low], [RAIL, low + 0.03], [RAIL, high - 0.03], [RAIL + 0.03, high], [RAIL + 0.08, high], [RAIL + 0.08, low], [RAIL + 0.03, low]]));
  group.add(new THREE.Mesh(mergeGeometries(beams), white));
  const posts = rails.flatMap(({ side, first, length }) => Array.from({ length: Math.floor(length / 2) + 1 }, (_, n) => {
    const { position, right } = samples[(first + n * 2) % samples.length];
    return { x: position.x + right.x * side * (RAIL + 0.14), y: position.y, z: position.z + right.z * side * (RAIL + 0.14), turn: Math.atan2(side * right.z, -side * right.x) };
  }));
  group.add(repeatModel(new THREE.CylinderGeometry(0.055, 0.055, 1.3, 8).translate(0, 0.12, 0), white, posts));
  const foil = new THREE.MeshLambertMaterial({ color: 0xd06a1c, emissive: 0x1c0a02 });
  foil.userData.retro = 7;
  group.add(repeatModel(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10).rotateZ(Math.PI / 2).translate(0.14, 0.82, 0), foil, posts.filter((_, n) => n % 4 === 1)));
  // Ylämäen puolen tukimuurit ja matalat kivikaiteet
  const retaining = merged(walls, (i) => {
    const { wall, ledge } = sides[walls.find((run) => (i - run.first + samples.length) % samples.length <= run.length && sides[run.side][i].wall > 0.2)?.side ?? 1][i];
    return [[FOOT - 0.12, -0.15], [FOOT + 0.02, wall * 0.5], [ledge - 0.14, wall + 0.04], [ledge + 0.32, wall + 0.02], [ledge + 0.36, wall - 0.4]];
  }, 0);
  const low = merged(parapets, (i) => {
    const top = 0.66 + 0.05 * Math.sin(i * 1.7) + 0.05 * Math.sin(i * 0.57 + 1);
    return [[RAIL - 0.02, -0.1], [RAIL + 0.03, top - 0.07], [RAIL + 0.1, top], [RAIL + 0.46, top - 0.02], [RAIL + 0.54, top - 0.1], [RAIL + 0.6, -1.6]];
  }, 0);
  group.add(new THREE.Mesh(mergeGeometries([retaining, low]), stone));
  return group;
}

/** Sähköjohdot pylväältä toiselle, taloihin ja kadun yli. */
function createWires(poles, houses, strings) {
  const points = [];
  const hang = (from, to, sag, parts = 8) => {
    const at = (t) => [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t - (k === 1 ? sag * 4 * t * (1 - t) : 0));
    for (let n = 0; n < parts; n++) points.push(...at(n / parts), ...at((n + 1) / parts));
  };
  poles.forEach((pole, n) => {
    const next = poles[n + 1];
    if (next && Math.hypot(next.x - pole.x, next.z - pole.z) < 62) for (let row = 0; row < 7; row++) hang(wireAt(pole, row), wireAt(next, row), 0.55 + row * 0.06);
    if (!pole.village) return;
    const close = houses.map((house) => ({ house, distance: Math.hypot(house.x - pole.x, house.z - pole.z) })).sort((a, b) => a.distance - b.distance).slice(0, 7);
    close.forEach(({ house, distance }, k) => {
      if (distance > 30) return;
      const spot = fromHouse(house, 0.2, (k % 2 ? 1 : -1) * house.w * 0.3);
      hang([pole.x, pole.y + 7.7 - (k % 3) * 0.35, pole.z], [spot.x, house.y + 4.9, spot.z], 0.5 + 0.1 * k, 6);
    });
  });
  for (const line of strings) line.slice(1).forEach((spot, n) => points.push(line[n].x, line[n].y, line[n].z, spot.x, spot.y, spot.z));
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x0c0e11, transparent: true, opacity: 0.8 }));
}

/** Kylttien paikat: pystykyltti talon kulmassa kohtisuorassa katuun nähden. */
function createNameBoards(houses, lit) {
  const map = createNameTexture();
  const places = houses.filter(({ seed, kind }) => kind !== 'shed' && seed % 3 === 0).map((house) => ({ ...fromHouse(house, 0.42, house.w / 2 - 0.55), y: house.y + 3.75, turn: house.turn, image: house.seed % SIGN_COUNT }));
  const geometry = new THREE.BoxGeometry(0.52, 1.1, 0.07);
  geometry.setAttribute('image', new THREE.InstancedBufferAttribute(Float32Array.from(places, ({ image }) => image), 1));
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: lit ? 0x5a3a22 : 0x000000 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float image;\n${shader.vertexShader}`
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.x = ${lit ? 'vEmissiveMapUv.x = ' : ''}(mix(0.01, 0.99, uv.x) + image) / ${SIGN_COUNT}.0;`);
    if (!lit) shader.vertexShader = shader.vertexShader.replace('vMapUv.x =', 'vEmissiveMapUv.x = vMapUv.x =');
  };
  material.customProgramCacheKey = () => `village-name-${lit}`;
  return repeatModel(geometry, material, places);
}

/** Kukkivat puut, pensaat ja kivet. */
function createPlants({ blossoms, bushes, stones }, light, noise) {
  const group = new THREE.Group();
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);
  const build = (geometry, material, items, spread, color) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      const wide = spread(item.height);
      mesh.setMatrixAt(i, matrix.compose(spot.set(item.x, item.y, item.z), spin.setFromAxisAngle(up, item.turn), size.set(wide, item.height, wide)));
      if (color) mesh.setColorAt(i, color(item));
    });
    return mesh;
  };
  const trunk = mergeGeometries(createBlossomTrunk());
  const bark = new THREE.MeshLambertMaterial({ color: 0x4a3a32 });
  const crown = createBlossomCrown();
  const petals = createFoliageMaterial(createBlossomTexture(), light.blossom);
  for (const part of byArea(blossoms, 80)) {
    group.add(onlyNear([build(trunk, bark, part, (height) => height * 1.1)], 130));
    const full = part.filter(({ bare }) => !bare);
    if (full.length) group.add(build(crown, petals, full, (height) => height * 1.15, ({ white, shade }) => (white ? tint.setRGB(1, 0.98, 0.95) : tint.setRGB(1, 0.76 + 0.1 * shade, 0.84 + 0.08 * shade))));
  }
  const textures = createPlantTextures(false);
  const leaves = createFoliageMaterial(textures.bush, light.bush);
  const cards = createCrossedCards(3, 0.66, 0.35);
  for (const part of byArea(bushes, 60)) {
    group.add(onlyNear([build(cards, leaves, part, (height) => 0.55 + height * 0.95, ({ red, shade }) => (red ? tint.setHSL(0.01 + 0.03 * shade, 0.42, 0.46 + 0.2 * shade) : tint.setHSL(0.17 + shade * 0.12, 0.26, 0.4 + shade * 0.4)))], 170));
  }
  const rock = createRock(createRandom(5));
  const boulders = createRockMaterial(noise);
  for (const part of byArea(stones, 70)) group.add(onlyNear([repeatModel(rock, boulders, part)], 90));
  return group;
}

/** Auringon varjot: talot, pylväät, puut, kaiteet ja muurit. */
function createShade({ shape: { samples, surfaceAt, sides, point }, houses, poles, trees, blossoms, rails, parapets, walls }, sun) {
  const along = (runs, kind, heightOf) => runs.flatMap(({ side, first, length }) => Array.from({ length: length * 2 }, (_, n) => {
    const i = (first + (n >> 1)) % samples.length;
    const [x, z] = point(i, side, RAIL + 0.15);
    const { tangent } = samples[i];
    return { x: x + tangent.x * 0.6 * (n % 2), z: z + tangent.z * 0.6 * (n % 2), height: heightOf(i, side), kind };
  }));
  const casters = [
    ...along(rails, 'rail', () => 0.7), ...along(parapets, 'wall', () => 0.68), ...along(walls, 'wall', (i, side) => sides[side][i].wall),
    ...trees.map((tree) => ({ x: tree.x, z: tree.z, height: tree.height, width: spreadOf(tree), kind: 'spruce' })),
    ...blossoms.map(({ x, z, height }) => ({ x, z, height: height * 0.95, width: height * 0.3, kind: 'birch' })),
    ...poles.map(({ x, z }) => ({ x, z, height: 9.2, width: 0.42, kind: 'wall' })),
  ];
  const boxes = houses.filter(({ back }) => !back).flatMap(({ x, z, turn, d, w, kind }) => {
    const eave = { shed: 3, kura: 5.3 }[kind] ?? 5.6;
    return [
      { x, z, turn, width: d, length: w, height: eave },
      { x, z, turn, width: d + 1.5, length: w + 0.5, height: eave + 0.2, bottom: eave - 0.4 },
      { x, z, turn, width: d * 0.45, length: kind === 'gable' ? w * 0.5 : w, height: eave + 1.5, thin: true },
    ];
  });
  const far = houses.filter(({ back }) => back).map(({ x, z, w }) => ({ x, z, height: 5, width: w / 9, kind: 'house' }));
  return createSunShade(samples, [...casters, ...far], sun.from, surfaceAt, null, boxes);
}

/** Japanilaisen kylän maisema. Päivällä (sun) paistaa kevätaurinko, yöllä sataa ja lyhdyt palavat. */
export function createVillage(track, surfaces, theme, plan = planVillage(track)) {
  const day = Boolean(theme.sun);
  const night = day ? 0 : 1;
  const { shape, houses, lanterns, poles } = plan;
  const { samples, sides, surfaceAt } = shape;
  const count = samples.length;
  const group = new THREE.Group();
  const add = (geometry, material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  const land = createVillageLand(surfaces, theme.ground.color, day);
  for (const geometry of [...createTerrain(shape), ...createVerges(shape)]) add(geometry, land, 0.6);
  const fields = createFieldMaterial(surfaces, day);
  plan.fields.forEach((corners, n) => add(createTerraces(corners, surfaceAt, n + 1), fields, 0.55));

  // ---- Tie ja kylän katu ----
  const start = Math.round(STREET.from * count);
  const streetLength = Math.round(STREET.to * count) + count - start;
  const hillStart = (start + streetLength) % count;
  group.add(createHillRoad(samples, surfaces, hillStart, count - streetLength, theme));
  const glow = createGlow(lanterns, night);
  const builders = new Map();
  const builderAt = ({ x, z }) => {
    const key = `${Math.floor(x / AREA)},${Math.floor(z / AREA)}`;
    if (!builders.has(key)) builders.set(key, Object.assign(new HouseBuilder(glow), { plain: new HouseBuilder(glow, true) }));
    return builders.get(key);
  };
  for (const house of houses) for (const builder of [builderAt(house), builderAt(house).plain]) addHouse(builder, house, night);
  for (const item of plan.items) addItem(builderAt(item), { ...item, y: item.y ?? samples[item.index].position.y + 0.18 }, night);
  // Ruukuissa ja talojen seinustalla kasvaa pieniä pensaita.
  const pots = plan.items.filter(({ kind }) => kind === 'pots' || kind === 'shrub').map((item, n) => ({ ...item, y: item.y + (item.kind === 'pots' ? 0.3 : 0.12), height: item.kind === 'pots' ? 0.5 : 1.15, shade: (n * 0.37) % 1, red: n % 5 === 1 }));
  const rocks = plan.items.filter(({ kind }) => kind === 'stones').flatMap(({ x, y, z, turn }) => [[0, 0.34], [0.55, 0.22]].map(([along, scale], n) => ({ x: x + along * Math.sin(turn), y: y + 0.1, z: z + along * Math.cos(turn), turn: turn + n * 2, scale, color: 0xb4b2ac })));
  poles.forEach((pole, n) => [builderAt(pole), builderAt(pole).plain].forEach((builder) => addPole(builder, pole, n)));
  for (const [place, side] of [[STREET.from + 0.003, -1], [STREET.from + 0.003, 1], [STREET.to - 0.003, -1], [STREET.to - 0.003, 1]]) {
    const i = Math.round(place * count);
    const [x, z] = shape.point(i, side, edgeOf(place) + 0.55);
    addItem(builderAt({ x, z }), { kind: 'lantern', x, y: samples[i].position.y, z, turn: 0 }, night);
  }

  // Heijastuskartta: lyhdyt ja valaistut ikkunat siinä kohdassa katua, jossa ne ovat
  const length = streetLength * 1.2;
  const placeOf = (x, z) => {
    const near = shape.locate(x, z, 22);
    if (!near) return null;
    const { position, right, tangent } = samples[near.index];
    const [dx, dz] = [x - position.x, z - position.z];
    const step = (near.index - start + count) % count;
    return step > streetLength ? null : { side: dx * right.x + dz * right.z > 0 ? 1 : -1, at: step * 1.2 + dx * tangent.x + dz * tangent.z, y: position.y };
  };
  const spots = [];
  if (night) {
    for (const { x, y, z, open } of lanterns) {
      const place = placeOf(x, z);
      if (place && !open) spots.push({ side: place.side, from: place.at - 0.26, to: place.at + 0.26, low: y - place.y - 0.34, high: y - place.y + 0.34, power: 1 });
    }
    for (const builder of builders.values()) {
      for (let v = 0; v < builder.lit.length; v++) {
        if (builder.lit[v] <= 0.05 || (builder.kind[v] !== SKIN.shoji && builder.kind[v] !== SKIN.lattice)) continue;
        const place = placeOf(builder.position[v * 3], builder.position[v * 3 + 2]);
        const up = place && builder.position[v * 3 + 1] - place.y;
        if (place && up < 7) spots.push({ side: place.side, from: place.at - 0.45, to: place.at + 0.45, low: up - 0.45, high: up + 0.45, power: 0.26 * builder.lit[v] * (builder.kind[v] === SKIN.shoji ? 1 : 0.55) });
      }
    }
  }
  const [setts, mirror] = [createSettTexture(), createStreetMirror(spots, length)];
  const street = createStreetMaterial(surfaces, setts, mirror, length, day);
  const across = Array.from({ length: 19 }, (_, j) => [((j - 9) / 9) * (VILLAGE_EDGE + 0.05), 0.045]); // reunat jäävät reunakiven alle
  for (const geometry of strip(samples, start, streetLength, across, (at, facing) => 0.62 * glow(at, facing))) add(geometry, street, 0.3);

  // ---- Talot ----
  const houseMaterial = createHouseMaterial(surfaces.noise, day);
  // Kadun reunakivi ja talojen edustan laatat
  for (const side of [-1, 1]) {
    for (const piece of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const [from, to] = [piece, piece + 1].map((n) => Math.round((n / 8) * streetLength));
      const section = (i) => [[0.02, 0], [0.04, 0.17], [0.1, 0.21], [0.34, 0.215], [0.9, 0.215], [2.6, 0.215], [2.9, 0]].map(([out, up]) => [edgeOf(i / count) + out, up]);
      const geometry = sweep(samples, { side, first: (start + from) % count, length: to - from }, section, SKIN.stone);
      const [spot, facing] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
      constant(geometry, 'lit', 0);
      constant(geometry, 'tint', 0.2, 3);
      geometry.setAttribute('warm', new THREE.Float32BufferAttribute(Array.from({ length: spot.count }, (_, i) => glow([spot.getX(i), spot.getY(i), spot.getZ(i)], [facing.getX(i), facing.getY(i), facing.getZ(i)])), 1));
      add(geometry, houseMaterial);
    }
  }
  const built = new THREE.Group();
  for (const builder of builders.values()) {
    const near = new THREE.Mesh(builder.build(), houseMaterial);
    near.geometry.computeBoundingSphere();
    const { center, radius } = near.geometry.boundingSphere;
    const lod = new THREE.LOD();
    lod.position.copy(center);
    const plain = builder.plain.index.length ? new THREE.Mesh(builder.plain.build(), houseMaterial) : new THREE.Group();
    for (const mesh of [near, plain]) mesh.position.copy(center).negate();
    lod.addLevel(near, 0);
    lod.addLevel(plain, PLAIN + radius);
    built.add(lod);
  }
  group.add(built);
  const props = createPropMaterial();
  const lantern = createLanternGeometry(night);
  const plainLantern = createLanternGeometry(night, 1, 6);
  for (const part of byArea(lanterns, AREA)) {
    const places = part.map((spot) => ({ ...spot, scale: spot.size }));
    group.add(onlyNear([repeatModel(lantern, props, places)], 60, repeatModel(plainLantern, props, places)));
  }
  group.add(createWires(poles, houses.slice(0, plan.front), plan.strings), createNameBoards(houses.slice(0, plan.front), night));

  // ---- Vuoritie ----
  const stone = createStoneMaterial(surfaces.noise, { land: { light: 0x8d887c } });
  const carve = stone.onBeforeCompile;
  stone.onBeforeCompile = (shader, renderer) => {
    carve.call(stone, shader, renderer);
    // Lähellä kivien saumat ovat pehmeitä, eivät rosoisia.
    shader.fragmentShader = swap(shader.fragmentShader, '0.35 * (grit.rg - 0.5)', '0.5 * (texture2D(wallNoise, vWall * vec2(0.083, 0.097)).rg - 0.5)');
  };
  stone.customProgramCacheKey = () => 'village-stone';
  group.add(createEdges(shape, plan, sides, stone));
  for (const [name, places] of [['mirror', plan.mirrors], ['vending', plan.vending]]) group.add(repeatModel(buildModel(MOUNTAIN_MODELS[name](!day)), props, places));
  group.add(repeatModel(buildModel(VILLAGE_MODELS.lamp(night)), props, plan.lamps));
  group.add(...createSigns(plan.signs, plan.mirrors, day));
  group.add(createMountainForest(plan, day), createPlants({ ...plan, bushes: [...plan.bushes, ...pots], stones: [...plan.stones, ...rocks] }, theme.plants, surfaces.noise));

  const lamps = createVillageLights({ ...plan, street: Array.from({ length: streetLength }, (_, n) => (start + n) % count) }, !day);
  group.userData.lamps = lamps;
  if (day) {
    const sunShade = createShade(plan, theme.sun);
    surfaces.setCanopy(sunShade);
    sunShade.applyTo(built);
    group.userData.sunShade = sunShade;
  }
  group.userData.dispose = () => {
    setts.dispose();
    mirror.dispose();
    lamps.dispose();
  };
  return group;
}
