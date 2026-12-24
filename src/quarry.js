import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { createCrossedCards, createDetailedSpruce, createFoliageMaterial, createRock } from './forest.js';
import { createSigns, split, toGeometry } from './mountain.js';
import { box, buildModel, byArea, repeatModel, tube } from './props.js';
import { createQuarryLights, isWarm } from './quarryLights.js';
import { RUTS, createEarthMaterial, createMachineMaterial, createRutTexture, createStoneMaterial } from './quarryMaterials.js';
import { QUARRY_MODELS, giantExcavator, shineOn } from './quarryModels.js';
import { BELT, GIANT, heapHeight, planQuarry } from './quarryPlan.js';
import { GRID_CLEARANCE, INNER, REACH } from './quarryShape.js';
import { createRandom } from './random.js';
import { createSunShade } from './sunShade.js';
import { createPlantTextures } from './textures.js';

const CHUNK = 40; // näytepisteitä yhdessä tien lohkossa
const TILE = 26; // maastolaatan leveys ruutuina
const NEAR = 70; // pikkukivet ja heinä näkyvät näin kauas (m)
const SEAM = -0.3; // ajopinnan ja vierusmaan raja vallin juuresta (m)
const ROWS = [SEAM, 0.1, 0.45, 0.95, 1.5, 2.2, 3, 4, 5, 6.2, 7.6, 9.2, 11, 13, 15.4, 18, 21, 24]; // vieruksen poikkileikkaus vallin juuresta (m)
const BEND = 6; // urat oikaisevat mutkan sisäreunaan (näytepisteitä)

/** Maasto kauempana tiestä: tarkka ruudukko louhoksen kohdalla ja harva sen ympärillä. */
function createTerrain({ ground, farGround, locate }) {
  const build = ({ left, top, cell, columns, rows, heights, turf }, lower) => {
    const [position, soil] = [[], []];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const [x, z, at] = [left + i * cell, top + j * cell, j * columns + i];
        position.push(x, heights[at] - lower(x, z), z);
        soil.push(turf[at], 0, 0);
      }
    }
    const across = Math.ceil(columns / TILE);
    const groups = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < columns - 1; i++) {
        const a = j * columns + i;
        const b = a + columns;
        (groups[Math.floor(j / TILE) * across + Math.floor(i / TILE)] ??= []).push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2], soil: [soil, 3] }), groups);
  };
  const inside = (x, z) => Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
  return [
    // Tien kohdalla ruudukko painuu piiloon tien vieruksen alle.
    ...build(ground, (x, z) => {
      const near = locate(x, z, REACH);
      return (inside(x, z) < 1 ? 6 : 0) + (near ? (near.distance < GRID_CLEARANCE ? 3 : 0.35) : 0);
    }),
    ...build(farGround, (x, z) => (inside(x, z) > 31 ? 45 : 0)),
  ];
}

/** Tien vierus: maavalli, sen tausta ja luiska tai leikkaus maastoon asti. */
function createVerges({ samples, room, reach, surfaceOf }) {
  const [position, soil, groups] = [[], [], []];
  const count = samples.length;
  const across = ROWS.length;
  const last = ROWS.at(-1);
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    samples.forEach(({ position: { x, z }, right }, i) => {
      const edge = room.edgeAt(side, i);
      const room_ = reach[side][i] - edge;
      ROWS.forEach((row, j) => {
        const offset = edge + (row <= 5 ? row : 5 + ((row - 5) * (room_ - 5)) / (last - 5));
        const [px, pz] = [x + right.x * side * offset, z + right.z * side * offset];
        const point = surfaceOf(px, pz, { index: i, distance: offset });
        position.push(px, point.height - (j === across - 1 ? 0.7 : 0), pz);
        soil.push(point.turf, 0, 0);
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
  return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2], soil: [soil, 3] }), groups);
}

/** Ajopinta reunasta reunaan. Urat kulkevat mutkissa sisäreunan kautta kuten autotkin. */
function createHaulRoad({ samples, room }, length) {
  const count = samples.length;
  const at = (i) => samples[((i % count) + count) % count];
  const bend = samples.map((_, i) => {
    const [a, b] = [at(i - BEND).tangent, at(i + BEND).tangent];
    return Math.min(Math.max((a.x * b.z - a.z * b.x) * 6, -1), 1);
  });
  const lean = bend.map((_, i) => {
    let sum = 0;
    for (let j = -22; j <= 22; j++) sum += bend[(i + j + count) % count];
    return (sum / 45) * 3.2;
  });
  const repeats = Math.round(length / RUTS.long);
  const [position, uv, soil, across, groups] = [[], [], [], [], []];
  const rows = 9;
  for (let i = 0; i <= count; i++) {
    const { position: { x, y, z }, right } = at(i);
    const edge = room.edgeAt(1, i % count) + SEAM;
    for (let j = 0; j < rows; j++) {
      const t = (j / (rows - 1)) * 2 - 1;
      const offset = t * edge;
      position.push(x + right.x * offset, y, z + right.z * offset);
      uv.push(offset - lean[i % count] * (1 - t * t), (i / count) * repeats);
      soil.push(0, Math.abs(offset) - edge + SEAM, 0);
      across.push(right.x, right.z);
      if (i === count || j === rows - 1) continue;
      const [a, b] = [i * rows + j, (i + 1) * rows + j];
      (groups[Math.floor(i / CHUNK)] ??= []).push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return split(toGeometry(position, groups.flat(), { uv: [uv, 2], soil: [soil, 3], across: [across, 2] }), groups);
}

/** Sorakasat: kiviaines on vierinyt harjanteelta kartion muotoon. */
function createHeaps(heaps) {
  return byArea(heaps, 130).map((group) => {
    const [position, soil, index] = [[], [], []];
    for (const heap of group) {
      const { x, y, z, radius, long, turn, tone } = heap;
      const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
      const [rings, around] = [radius > 8 ? 13 : 8, radius > 8 ? 44 : 26];
      const base = position.length / 3;
      for (let r = 0; r <= rings; r++) {
        for (let n = 0; n < around; n++) {
          const angle = (n / around) * Math.PI * 2;
          const reach = 1.12 * radius * (r / rings) ** 1.1;
          const [u, v] = [Math.sin(angle) * reach, Math.cos(angle) * reach + Math.max(-1, Math.min(1, Math.cos(angle) * 2.5)) * long];
          position.push(x + u * cos + v * sin, y + heapHeight(heap, u, v) - (r === rings ? 0.5 : 0), z - u * sin + v * cos);
          soil.push(0, r === rings ? 0.35 : 1, tone);
          if (r === rings) continue;
          const [a, b] = [base + r * around + n, base + r * around + ((n + 1) % around)];
          index.push(a, a + around, b, b, a + around, b + around);
        }
      }
    }
    return toGeometry(position, index, { uv: [new Float32Array((position.length / 3) * 2), 2], soil: [soil, 3] });
  });
}

/** Havumetsä, pensaat ja heinä penkereen reunalla. */
export function createPlants({ trees, tufts, bushes }, light, cells = { front: 45, far: 120, tufts: 40, bushes: 60 }) {
  const group = new THREE.Group();
  const random = createRandom(68);
  const textures = createPlantTextures(false);
  const spruce = createDetailedSpruce(random);
  const kinds = {
    trunk: [new THREE.CylinderGeometry(0.03, 0.2, 0.9, 6, 1, true).translate(0, 0.45, 0), new THREE.MeshLambertMaterial({ color: 0x4d3b2b })],
    spruce: [spruce, createFoliageMaterial(textures.bough, light.needles)],
    distant: [createCrossedCards(2, 2.3, 0.45), createFoliageMaterial(textures.distant, light.needles, [0, 3, 4])],
    grass: [createCrossedCards(2, 0.75, 0.4), createFoliageMaterial(textures.grass, light.grass)],
    bush: [createCrossedCards(3, 0.66, 0.35), createFoliageMaterial(textures.bush, light.bush)],
  };
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const axis = new THREE.Vector3(0, 1, 0);
  const build = (kind, items) => {
    const mesh = new THREE.InstancedMesh(...kinds[kind], items.length);
    items.forEach(({ x, y, z, height, turn, shade, wide = 1 }, i) => {
      const spread = kind === 'grass' ? 0.55 + height * 0.5 : kind === 'bush' ? 0.5 + height * 0.9 : wide * Math.min(height / 12, 1.15);
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(axis, turn), size.set(spread, height, spread)));
      if (kind === 'grass') tint.setHSL(0.13 + (1 - shade) * 0.1, 0.42 - shade * 0.1, 0.42 + shade * 0.36);
      else if (kind === 'bush') tint.setHSL(0.13 + shade * 0.12, 0.26, 0.5 + shade * 0.34);
      else tint.setHSL(0.2 + shade * 0.1, 0.14, 0.42 + shade * 0.3);
      if (kind !== 'trunk') mesh.setColorAt(i, tint);
    });
    return mesh;
  };
  const front = trees.filter(({ beyond }) => beyond < 15);
  for (const part of byArea(front, cells.front)) group.add(onlyNear([build('trunk', part), build('spruce', part)], 60, build('distant', part)));
  for (const part of byArea(trees.filter(({ beyond }) => beyond >= 15), cells.far)) group.add(build('distant', part));
  for (const part of byArea(tufts, cells.tufts)) group.add(onlyNear([build('grass', part)], NEAR));
  for (const part of byArea(bushes, cells.bushes)) group.add(onlyNear([build('bush', part)], 170));
  return group;
}

/** Räjäytetty kivi: teräviä särmiä, ja jokainen sivu on oma pintansa. */
export function shatter(geometry, seed) {
  const random = createRandom(seed);
  const position = geometry.getAttribute('position');
  const moved = new Map();
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = [x, y, z].map((value) => value.toFixed(3)).join();
    if (!moved.has(key)) moved.set(key, 0.68 + random() * 0.5);
    const size = moved.get(key);
    position.setXYZ(i, x * size * 1.12, y * size * 0.74, z * size * 0.92);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Heijastinpaalut: valkoinen paalu, jossa on punainen tai valkoinen kalvo. */
function createMarkers(markers) {
  const group = new THREE.Group();
  const post = buildModel([box([0.09, 1.25, 0.13], [0, 0.55, 0], 0xb9b5aa), box([0.1, 0.16, 0.14], [0, 1.22, 0], 0x26241f)]);
  const paintwork = new THREE.MeshLambertMaterial({ vertexColors: true });
  const foil = (color, glow) => {
    const material = new THREE.MeshLambertMaterial({ color, emissive: glow });
    material.userData.retro = 9; // kalvo palauttaa ajovalot kuljettajalle
    return material;
  };
  group.add(repeatModel(post, paintwork, markers));
  // Kalvo on molemmilla sivuilla, joten se näkyy kumpaankin suuntaan ajettaessa.
  const plate = new THREE.BoxGeometry(0.11, 0.2, 0.15).translate(0, 0.98, 0);
  for (const [side, material] of [[1, foil(0xd8512a, 0x2a0a04)], [-1, foil(0xe8e6dc, 0x222220)]]) group.add(repeatModel(plate, material, markers.filter((marker) => marker.side === side)));
  return group;
}

/** Matalan auringon pitkät varjot: seinämät, kasat, koneet, lohkareet ja metsä. */
function createShade({ shape: { samples, ground }, heapAt, machines, masts, trees, boulders, barriers }, sun) {
  const casters = [
    ...trees.map(({ x, z, height, wide }) => ({ x, z, height, width: wide * Math.min(height / 12, 1.15), kind: 'spruce' })),
    ...boulders.filter(({ scale }) => scale > 0.6).map(({ x, z, scale }) => ({ x, z, height: scale * 1.05, width: scale * 2, kind: 'wall' })),
    ...barriers.flatMap(({ x, z, turn }) => [-0.8, 0, 0.8].map((along) => ({ x: x + Math.sin(turn) * along, z: z + Math.cos(turn) * along, height: 0.92, width: 0.9, kind: 'wall' }))),
    ...masts.map(({ x, z }) => ({ x, z, height: 11, width: 0.4, kind: 'wall' })),
  ];
  const SIZE = { excavator: [3, 5.4, 2.9], truck: [4.2, 8.4, 4.9], loader: [2.6, 6.4, 3], crusher: [4, 12.5, 5.6], office: [2.5, 6.1, 2.9], tank: [2.1, 4.6, 2.7] };
  const ahead = (x, z, turn, along) => ({ x: x + Math.sin(turn) * along, z: z + Math.cos(turn) * along, turn });
  const boxes = [
    ...machines.map(({ kind, x, z, turn }) => ({ x, z, turn, width: SIZE[kind][0], length: SIZE[kind][1], height: SIZE[kind][2], thin: true })),
    ...machines.filter(({ kind }) => kind === 'excavator').map(({ x, z, turn }) => ({ ...ahead(x, z, turn, 4.2), width: 0.7, length: 4.4, height: 6, bottom: 3.4 })),
    // Jättikaivukone ja pitkä kuljetin
    { x: GIANT.x + 1, z: GIANT.z, turn: 0, width: 24, length: 16, height: 7.4, thin: true }, { x: GIANT.x + 2, z: GIANT.z, turn: 0, width: 17, length: 9, height: 14, bottom: 6 },
    { x: GIANT.x - 26, z: GIANT.z, turn: 0, width: 42, length: 3, height: 18, bottom: 14.5 }, { x: GIANT.x + 28, z: GIANT.z, turn: 0, width: 28, length: 4, height: 17.5, bottom: 13.5 },
    { x: GIANT.x + 3, z: GIANT.z, turn: 0, width: 4, length: 5, height: 33, bottom: 12 }, { x: GIANT.x - 50.5, z: GIANT.z, turn: 0, width: 12, length: 2, height: 26, bottom: 14 },
    { x: (BELT.from + BELT.to) / 2, z: BELT.z, turn: 0, width: BELT.to - BELT.from, length: 2, height: 5.7, bottom: 4.3 },
  ];
  return createSunShade(samples, casters, sun.from, (x, z) => ground.at(x, z) + heapAt(x, z), null, boxes);
}

/** Soramontun maisema: louhos, sen koneet ja penkereen metsä. Päivällä (sun) paistaa matala aurinko, yöllä palavat valonheittimet. */
export function createQuarry(track, surfaces, theme, plan = planQuarry(track)) {
  const day = Boolean(theme.sun);
  const lit = day ? 0 : 1;
  const { shape } = plan;
  const group = new THREE.Group();
  const ruts = createRutTexture();
  const earth = createEarthMaterial(surfaces, theme, ruts, day);
  const haul = createEarthMaterial(surfaces, theme, ruts, day, true);
  const add = (geometry, material, order) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    group.add(mesh);
  };
  for (const geometry of createHaulRoad(shape, track.length)) add(geometry, haul, 0);
  for (const geometry of [...createVerges(shape), ...createHeaps(plan.heaps)]) add(geometry, earth, 0.5);
  for (const geometry of createTerrain(shape)) add(geometry, earth, 0.6); // viimeisenä, jotta peittoon jäävää maata ei lasketa

  // ---- Koneet ----
  const machine = createMachineMaterial(surfaces.noise, theme);
  for (const kind of ['excavator', 'truck', 'loader', 'crusher', 'office', 'tank']) {
    const places = plan.machines.filter((spot) => spot.kind === kind);
    if (!places.length) continue;
    const geometry = buildModel(QUARRY_MODELS[kind](lit));
    if (lit && kind === 'crusher') shineOn(geometry, [{ x: 1.5, y: 9.5, z: -2.2 }, { x: -1.5, y: 9.5, z: -2.2 }, { x: 0, y: 8, z: 6, warm: true }, { x: 6, y: 5, z: -4, warm: true }], 16);
    for (const part of byArea(places, 160)) group.add(repeatModel(geometry, machine, part));
  }
  for (const warm of [false, true]) {
    const places = plan.masts.filter((_, n) => isWarm(n) === warm);
    group.add(repeatModel(buildModel(QUARRY_MODELS.mast(lit, warm ? 0xff9a3a : 0xf2f6ff)), machine, places));
  }
  const giant = giantExcavator(lit);
  const floor = shape.surfaceAt(GIANT.x, GIANT.z) - 0.15;
  const colossus = buildModel(giant.parts);
  if (lit) shineOn(colossus, giant.lights, 46);
  group.add(repeatModel(colossus, machine, [{ ...GIANT, y: floor }]));
  const segments = Array.from({ length: Math.round((BELT.to - BELT.from) / 12) }, (_, n) => ({ x: BELT.from + 6 + n * 12, y: shape.surfaceAt(BELT.from + 6 + n * 12, BELT.z) - 0.1, z: BELT.z }));
  group.add(repeatModel(buildModel(QUARRY_MODELS.belt()), machine, segments));
  group.add(repeatModel(buildModel(QUARRY_MODELS.barrier()), machine, plan.barriers));

  // ---- Kivet ----
  const rock = createRock(createRandom(5));
  const mossy = createStoneMaterial(surfaces.noise, theme.earth.boulder, true);
  for (const area of byArea(plan.boulders, 80)) group.add(repeatModel(rock, mossy, area));
  const crumb = shatter(new THREE.DodecahedronGeometry(1, 0), 11);
  const block = shatter(new THREE.IcosahedronGeometry(1, 1), 12);
  const rubble = createStoneMaterial(surfaces.noise, theme.earth.rubble);
  for (const area of byArea(plan.stones, 45)) {
    const [small, large] = [area.filter(({ scale }) => scale < 0.3), area.filter(({ scale }) => scale >= 0.3)];
    if (large.length) group.add(onlyNear([repeatModel(block, rubble, large)], 150));
    if (small.length) group.add(onlyNear([repeatModel(crumb, rubble, small)], NEAR));
  }

  group.add(createPlants(plan, theme.plants), createMarkers(plan.markers), ...createSigns(plan.signs, [], day));

  const lamps = createQuarryLights(plan, giant.lights.map((light) => ({ ...light, x: light.x + GIANT.x, y: light.y + floor, z: light.z + GIANT.z })), !day);
  group.userData.lamps = lamps;
  if (day) {
    const sunShade = createShade(plan, theme.sun);
    surfaces.setCanopy(sunShade);
    group.userData.sunShade = sunShade;
  }
  group.userData.dispose = () => {
    ruts.dispose();
    lamps.dispose();
  };
  return group;
}
