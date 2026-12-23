import * as THREE from 'three';
import { smooth } from './coastShape.js';
import { createBoulderMaterial, createCliffMaterial, createSandMaterial, createWallMaterial } from './desertMaterials.js';
import { WIRES, createBoulder, createDesertPlants, createSignBoards, createTuft, gasStation, markerPost, oldPickup, powerPole, signFrame } from './desertModels.js';
import { planDesert } from './desertPlan.js';
import { BANK_SHAPE, GRID_CLEARANCE, INNER, REACH } from './desertShape.js';
import { onlyNear } from './detail.js';
import { createFoliageMaterial } from './forest.js';
import { createGlowTexture, createHaloMaterial } from './lamps.js';
import { createSigns, split, toGeometry } from './mountain.js';
import { buildModel, byArea, repeatModel } from './props.js';
import { createMachineMaterial } from './quarryMaterials.js';
import { createSunShade } from './sunShade.js';

const CHUNK = 40; // näytepisteitä yhdessä tien lohkossa
const TILE = 24; // maastolaatan leveys ruutuina
const FACE = 36; // jyrkänteen pistejonoja yhdessä lohkossa
/** Vieruksen poikkileikkaus: ensin tien alta vallin juureen, sitten matka vallin juuresta (m). */
const INWARD = [5.7, 6.4, 7.6];
const ROWS = [-1.2, ...BANK_SHAPE.slice(1, 7).map(([at]) => at), 4.4, 5.6, 7.2, 9.4, 12, 15, 18.5, 22.6];
const RAY = { step: 5, reach: 190 }; // vuorten varjot toisiinsa (m)
const LAMP = { x: 0, y: 4.2, z: 0.9 }; // huoltoaseman lamppu mallin koordinaateissa

/** Huoltoaseman esineet pihan keskipisteestä: [dx, dz, suunta]. */
const PLACES = { station: [-1, -1, 0], sign: [18.5, 3.5, -0.62], pickup: [15.5, -3.4, 0.62] };

const place = ({ x, z, y }, [dx, dz, turn]) => ({ x: x + dx, y, z: z + dz, turn });

function createTerrain({ ground, farGround, locate }) {
  const build = ({ left, top, cell, columns, rows, heights }, lower, skip) => {
    const position = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) position.push(left + i * cell, heights[j * columns + i] - lower(left + i * cell, top + j * cell), top + j * cell);
    const across = Math.ceil(columns / TILE);
    const groups = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < columns - 1; i++) {
        if (skip(left + (i + 0.5) * cell, top + (j + 0.5) * cell)) continue;
        const a = j * columns + i;
        const b = a + columns;
        (groups[Math.floor(j / TILE) * across + Math.floor(i / TILE)] ??= []).push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2] }), groups);
  };
  const inside = (x, z) => Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
  return [
    // Tien kohdalla ruudukko painuu piiloon tien vieruksen alle.
    ...build(ground, (x, z) => {
      const near = locate(x, z, REACH);
      return (inside(x, z) < 1 ? 5 : 0) + (near ? (near.distance < GRID_CLEARANCE ? 3 : 0.35) : 0);
    }, (x, z) => (locate(x, z, 12)?.distance ?? 99) < 11),
    ...build(farGround, (x, z) => (inside(x, z) > 41 ? 30 : 0), (x, z) => inside(x, z) > 90),
  ];
}

/** Tien vierus: hiekkapiennar asfaltin reunan alta, valli ja sen tausta maastoon asti. */
function createVerges({ samples, room, reach, surfaceAt }) {
  const [position, groups] = [[], []];
  const count = samples.length;
  const across = INWARD.length + ROWS.length;
  const last = ROWS.at(-1);
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    samples.forEach(({ position: { x, y, z }, right }, i) => {
      const edge = room.edgeAt(side, i);
      const space = reach[side][i] - edge;
      INWARD.forEach((offset) => position.push(x + right.x * side * offset, y - (offset < 6 ? 0.03 : 0), z + right.z * side * offset));
      ROWS.forEach((row, j) => {
        const offset = edge + (row <= 1.6 ? row : 1.6 + ((row - 1.6) * (space - 1.6)) / (last - 1.6));
        const [px, pz] = [x + right.x * side * offset, z + right.z * side * offset];
        position.push(px, surfaceAt(px, pz, { index: i, distance: offset }) - (j === ROWS.length - 1 ? 0.6 : 0), pz);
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

/** Suoran valon osuus vuoren pinnalla: säde aurinkoon tai kuuhun kulkee toisten vuorten yli tai osuu niihin. */
function lightOnto(mesas, massAt, from) {
  const cell = 5;
  const [columns, rows] = [Math.ceil((INNER.right - INNER.left) / cell), Math.ceil((INNER.bottom - INNER.top) / cell)];
  const mass = Float32Array.from({ length: columns * rows }, (_, k) => massAt(INNER.left + ((k % columns) + 0.5) * cell, INNER.top + (Math.floor(k / columns) + 0.5) * cell));
  const flat = Math.hypot(from[0], from[2]);
  const [ux, uz, rise] = [from[0] / flat, from[2] / flat, from[1] / flat];
  return mesas.map(({ position }) => {
    const lit = new Float32Array(position.length / 3);
    for (let n = 0; n < lit.length; n++) {
      const [x, y, z] = [position[n * 3], position[n * 3 + 1], position[n * 3 + 2]];
      let clear = 1;
      for (let along = 9; along < RAY.reach; along += RAY.step) {
        const [i, j] = [Math.floor((x + ux * along - INNER.left) / cell), Math.floor((z + uz * along - INNER.top) / cell)];
        if (i < 0 || j < 0 || i >= columns || j >= rows) break;
        clear = Math.min(clear, smooth(y + rise * along - mass[j * columns + i], -3, 4));
        if (clear === 0) break;
      }
      lit[n] = clear;
    }
    return lit;
  });
}

function createMesa({ position, uv, rock, columns, rows, way }, lit = null) {
  const groups = [];
  for (let i = 0; i < columns; i++) {
    const next = (i + 1) % columns;
    const group = (groups[Math.floor(i / FACE)] ??= []);
    for (let j = 0; j < rows - 1; j++) {
      const [a, b] = [i * rows + j, next * rows + j];
      if (way > 0) group.push(a, a + 1, b, a + 1, b + 1, b);
      else group.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Laki täytetään viimeisen rivin sisältä, joten se ei ulotu lahdekkeiden päälle.
  const rim = Array.from({ length: columns }, (_, i) => new THREE.Vector2(position[(i * rows + rows - 1) * 3], position[(i * rows + rows - 1) * 3 + 2]));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rim, [])) {
    const up = (rim[b].x - rim[a].x) * (rim[c].y - rim[a].y) - (rim[b].y - rim[a].y) * (rim[c].x - rim[a].x) < 0;
    groups[0].push(...[a, ...(up ? [b, c] : [c, b])].map((i) => i * rows + rows - 1));
  }
  const data = new Float32Array((position.length / 3) * 3);
  for (let n = 0; n < position.length / 3; n++) data.set([rock[n * 2], rock[n * 2 + 1], lit ? lit[n] : 1], n * 3);
  const geometry = toGeometry(position, groups.flat(), { uv: [uv, 2], rock: [data, 3] });
  return lit ? split(geometry, groups) : [geometry];
}

/** Matalat tukimuurit. Muurin takapuoli jatkuu rinteeseen, joten se näkyy alemmalta tieltä. */
function createWalls({ samples, room }, walls) {
  const [position, uv, index] = [[], [], []];
  for (const { side, first, last } of walls) {
    const base = position.length / 3;
    const rows = 7;
    for (let i = first; i <= last; i++) {
      const { position: { x, y, z }, right } = samples[i % samples.length];
      const edge = room.edgeAt(side, i % samples.length);
      const tall = 0.78 * smooth(Math.min(i - first, last - i), -1, 6) + 0.03 * Math.sin(i * 1.7);
      [[0.03, -0.25], [0.07, tall - 0.07], [0.14, tall], [0.46, tall], [0.53, tall - 0.07], [0.62, -0.6], [1.05, -4.2]].forEach(([out, up], j) => {
        position.push(x + right.x * side * (edge + out), y + up, z + right.z * side * (edge + out));
        uv.push(i * 1.2, up + (j === 3 ? 0.32 : 0));
        if (j === rows - 1 || i === last) return;
        const a = base + (i - first) * rows + j;
        if (side > 0) index.push(a, a + 1, a + rows, a + 1, a + rows + 1, a + rows);
        else index.push(a, a + rows, a + 1, a + 1, a + rows, a + rows + 1);
      });
    }
  }
  return toGeometry(position, index, { uv: [uv, 2] });
}

/** Sähköjohdot roikkuvat pylväästä toiseen. */
function createWires(poles) {
  const points = [];
  const end = ({ x, y, z, turn, scale }, [out, up]) => new THREE.Vector3(x + Math.cos(turn) * out * scale, y + up * scale, z - Math.sin(turn) * out * scale);
  for (let n = 1; n < poles.length; n++) {
    for (const wire of WIRES) {
      const [a, b] = [end(poles[n - 1], wire), end(poles[n], wire)];
      const steps = 10;
      for (let k = 0; k < steps; k++) {
        for (const t of [k / steps, (k + 1) / steps]) {
          const spot = a.clone().lerp(b, t);
          spot.y -= 4 * t * (1 - t) * (0.9 + 0.2 * wire[0]);
          points.push(spot);
        }
      }
    }
  }
  return new THREE.BufferGeometry().setFromPoints(points);
}

/** Pensaat ja ruoho: tiheä malli lähellä ja kevyt kauempana. Varjossa kasvavat ovat tummempia. */
function createPlants({ bushes, tufts, scrub }, { bush, grass }, darkness) {
  const group = new THREE.Group();
  const maps = createDesertPlants();
  const materials = { bush: createFoliageMaterial(maps.sage, bush, [0, 4, 4]), grass: createFoliageMaterial(maps.grass, grass, [0, 2, 2]) };
  const models = { bush: createTuft(7, 0.62, 0.36, 0.42), bushFar: createTuft(3, 0.72, 0.2, 0.55), grass: createTuft(4, 0.5, 0.24, 0.5), grassFar: createTuft(2, 0.55, 0.12, 0.6) };
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const axis = new THREE.Vector3(0, 1, 0);
  const build = (kind, model, items) => {
    const mesh = new THREE.InstancedMesh(models[model], materials[kind], items.length);
    items.forEach(({ x, y, z, height, turn, shade, wide }, i) => {
      const spread = kind === 'bush' ? height * 1.15 * wide : (0.24 + height * 0.62) * wide;
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(axis, turn), size.set(spread, height, spread)));
      if (kind === 'bush') tint.setHSL(0.11 + shade * 0.08, 0.13, 0.44 + shade * 0.36);
      else tint.setHSL(0.07 + shade * 0.03, 0.16, 0.50 + shade * 0.3);
      mesh.setColorAt(i, tint.multiplyScalar(darkness(x, z)));
    });
    return mesh;
  };
  for (const part of byArea(bushes, 44)) group.add(onlyNear([build('bush', 'bush', part)], 55, build('bush', 'bushFar', part)));
  for (const part of byArea(tufts, 40)) group.add(onlyNear([build('grass', 'grass', part)], 62));
  for (const part of byArea(scrub, 150)) group.add(build('bush', 'bushFar', part));
  return group;
}

/** Heijastinkalvot palauttavat ajovalot kuljettajalle: oranssi oikealla ja valkoinen vasemmalla. */
function createMarkers(markers, painted) {
  const group = new THREE.Group();
  for (const area of byArea(markers, 160)) group.add(onlyNear([repeatModel(buildModel(markerPost()), painted, area)], 180));
  const plate = new THREE.CylinderGeometry(0.066, 0.066, 0.15, 8).translate(0, 1.03, 0);
  for (const [side, color, glow] of [[1, 0xe07a2a, 0x1c0b03], [-1, 0xe8e6dc, 0x191917]]) {
    const material = new THREE.MeshLambertMaterial({ color, emissive: glow });
    material.userData.retro = 11;
    group.add(repeatModel(plate, material, markers.filter((marker) => marker.side === side)));
  }
  return group;
}

/** Huoltoasema kylttineen, avolava-auto ja sähköpylväät. */
function createStation({ station, poles }, painted, lit) {
  const at = Object.fromEntries(Object.entries(PLACES).map(([name, spot]) => [name, place(station, spot)]));
  const boards = createSignBoards();
  boards.position.set(at.sign.x, at.sign.y, at.sign.z);
  boards.rotation.y = at.sign.turn;
  const { x, y, z } = at.station;
  const boxes = [
    { x, z: z + 1.2, turn: 0, width: 15.4, length: 8.2, height: 4.9, bottom: 4.3 }, { x: x + 2.6, z: z - 8.2, turn: 0, width: 15.6, length: 6.4, height: 3.8 },
    { ...at.pickup, width: 1.8, length: 5, height: 1.5, thin: true }, { ...at.sign, width: 4.2, length: 0.25, height: 9.6, bottom: 6.5, thin: true },
    ...[-4.4, -1.5, 1.5, 4.4].map((dx) => ({ x: x + dx, z: z + 1.2, turn: 0, width: 0.8, length: 0.5, height: 2.2, thin: true })),
  ];
  const object = new THREE.Group();
  object.add(repeatModel(buildModel(gasStation(lit)), painted, [at.station]), repeatModel(buildModel(signFrame()), painted, [at.sign]), repeatModel(buildModel(oldPickup()), painted, [at.pickup]), boards);
  const line = new THREE.Group();
  line.add(repeatModel(buildModel(powerPole()), painted, poles), new THREE.LineSegments(createWires(poles), new THREE.LineBasicMaterial({ color: 0x1d1814, transparent: true, opacity: 0.75 })));
  return { object, line, boxes, lamp: new THREE.Vector3(x + LAMP.x, y + LAMP.y, z + LAMP.z) };
}

/** Yön ainoa lamppu huoltoaseman katoksen alla. */
function createLamp(position, color, lit) {
  const object = new THREE.Group();
  let glow = null;
  if (lit) {
    glow = createGlowTexture();
    const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), createHaloMaterial(glow, color), 1);
    halo.geometry.scale(4.6, 4.6, 1);
    halo.setMatrixAt(0, new THREE.Matrix4().setPosition(position));
    halo.frustumCulled = false;
    halo.renderOrder = 1.6;
    object.add(halo);
  }
  return { object, lit, age: [0, 0, 0], positions: [position], burning: lit ? [position] : [], reflections: () => [], dispose: () => glow?.dispose() };
}

/** Aavikkotien maisema: punaiset pöytävuoret, hiekkainen laakso ja hylätty huoltoasema. Päivällä (sun) paistaa keskipäivän aurinko, yöllä täysikuu. */
export function createDesert(track, surfaces, theme, plan = planDesert(track)) {
  const day = Boolean(theme.sun);
  const { from } = theme.sun ?? theme.moon;
  const { shape } = plan;
  const group = new THREE.Group();
  const add = (geometry, material, order) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    group.add(mesh);
  };
  const noiseMap = surfaces.noise;
  const cliff = createCliffMaterial(noiseMap, surfaces.grit, theme);
  const lit = lightOnto(plan.mesas, plan.massAt, from);
  plan.mesas.forEach((mesa, n) => createMesa(mesa, lit[n]).forEach((geometry) => add(geometry, cliff, 0.1)));
  const distant = createCliffMaterial(noiseMap, surfaces.grit, theme, true);
  for (const mesa of plan.farMesas) for (const geometry of createMesa(mesa)) add(geometry, distant, 0.7);
  const sand = createSandMaterial(surfaces, theme);
  for (const geometry of createVerges(shape)) add(geometry, sand, 0.5);
  for (const geometry of createTerrain(shape)) add(geometry, sand, 0.6); // viimeisenä, jotta peittoon jäävää maata ei lasketa
  add(createWalls(shape, plan.walls), createWallMaterial(noiseMap, theme), 0.2);

  const painted = createMachineMaterial(noiseMap, theme, 0.55);
  const station = createStation(plan, painted, !day);
  const casters = [
    ...plan.rocks.filter(({ scale }) => scale > 0.5).map(({ x, z, scale }) => ({ x, z, height: scale * 0.95, width: scale * 2.4, kind: 'wall' })),
    ...plan.bushes.map(({ x, z, height, wide }) => ({ x, z, height: height * 0.85, width: height * 1.5 * wide, kind: 'wall' })),
    ...plan.poles.map(({ x, z }) => ({ x, z, height: 9.5, width: 0.42, kind: 'wall' })),
  ];
  const sunShade = createSunShade(shape.samples, casters, from, plan.massAt, null, station.boxes);
  surfaces.setCanopy(sunShade);
  /** Kivet ja pensaat lukevat varjon vain juurestaan, joten isossa varjossa ne tummennetaan kokonaan. */
  const darkness = (x, z) => 1 - theme.land.shade * sunShade.at({ x: x + from[0] / Math.hypot(...from) * 1.6, z: z + from[2] / Math.hypot(...from) * 1.6 }).shade;

  const stone = createBoulderMaterial(noiseMap, theme);
  const boulders = [0, 1, 2].map((seed) => ({ near: createBoulder(seed, 7), far: createBoulder(seed, 3), small: createBoulder(seed, 2) }));
  const tint = new THREE.Color();
  const rocks = plan.rocks.map((rock) => ({ ...rock, color: tint.set(rock.color).multiplyScalar(darkness(rock.x, rock.z)).getHex() }));
  for (const area of byArea(rocks, 48)) {
    for (const kind of [0, 1, 2]) {
      const same = area.filter((rock) => rock.kind === kind);
      const [large, small] = [same.filter(({ scale }) => scale >= 0.4), same.filter(({ scale }) => scale < 0.4)];
      if (large.length) group.add(onlyNear([repeatModel(boulders[kind].near, stone, large)], 26, repeatModel(boulders[kind].far, stone, large)));
      if (small.length) group.add(onlyNear([repeatModel(boulders[kind].small, stone, small)], 70));
    }
  }

  group.add(createPlants(plan, theme.plants, darkness), createMarkers(plan.markers, painted), ...createSigns(plan.signs, [], day), station.object, station.line);
  sunShade.applyTo(station.object);
  const lamps = createLamp(station.lamp, theme.lamps ?? 0, !day);
  Object.assign(group.userData, { lamps, sunShade, dispose: lamps.dispose });
  return group;
}
