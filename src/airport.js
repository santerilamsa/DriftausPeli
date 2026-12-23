import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildAircraft } from './airportAircraft.js';
import { controlTower, fireStation, hangar, jetBridge, terminal } from './airportBuildings.js';
import { createField, createGroundMap } from './airportGround.js';
import { MAST_HEIGHT, createFloodlights, createLightPoints } from './airportLights.js';
import { createBuildMaterial, createCraftMaterial, createLiveryTexture, createSignFaces } from './airportMaterials.js';
import { BARRIERS, FAR_BARRIERS, FIXTURES, VEHICLES, chevron, floodMast, lightRack, localizer, signCase, windsock } from './airportModels.js';
import { FIRE_STATION, HANGAR, SPAN, TERMINAL, TOWER, planAirport } from './airportPlan.js';
import { RUNWAY } from './airportRoom.js';
import { onlyNear } from './detail.js';
import { createCrossedCards, createFoliageMaterial } from './forest.js';
import { buildModel, byArea, repeatModel } from './props.js';
import { createSunShade } from './sunShade.js';
import { createPlantTextures } from './textures.js';

const { sin, cos, PI } = Math;
const WATER = [0xc23a16, 0xe9e6dc]; // vesiesteiden värit vuorotellen
const FLAT = () => 0;

/** Ajoneuvojen maalit mallin mukaan. */
const COATS = { fuel: 0xf0f1ee, stairs: 0xf0f1ee, pushback: 0xd8a018, power: 0xd8a018, bus: 0xf2f3f0, van: 0xf4f4f0 };

/** Metsänreuna ja heinä. */
function createPlants({ trees, tufts }, light) {
  const group = new THREE.Group();
  const textures = createPlantTextures(false);
  const kinds = {
    wood: [createCrossedCards(2, 2.3, 0.45), createFoliageMaterial(textures.distant, light.needles, [0, 3, 4])],
    grass: [createCrossedCards(2, 0.75, 0.4), createFoliageMaterial(textures.grass, light.grass)],
  };
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const axis = new THREE.Vector3(0, 1, 0);
  const build = (kind, items) => {
    const mesh = new THREE.InstancedMesh(...kinds[kind], items.length);
    items.forEach(({ x, z, height, turn, shade, wide = 1 }, i) => {
      const spread = kind === 'grass' ? 0.55 + height * 0.5 : wide * (height / 11);
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, 0, z), spin.setFromAxisAngle(axis, turn), size.set(spread, height, spread)));
      if (kind === 'grass') tint.setHSL(0.12 + (1 - shade) * 0.07, 0.42 - shade * 0.12, 0.46 + shade * 0.34);
      else tint.setHSL(0.2 + shade * 0.12, 0.2, 0.42 + shade * 0.32);
      mesh.setColorAt(i, tint);
    });
    return mesh;
  };
  // Tiheä aluskasvillisuus runkojen takana: epätasainen tumma nauha metsänreunan ympäri
  const [position, index] = [[], []];
  const [left, right, top, bottom] = [-1268, 588, -278, 548];
  const loop = [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]].flatMap(([x, z], n, all) => {
    if (!n) return [];
    const [a, b] = all[n - 1];
    const steps = Math.ceil(Math.hypot(x - a, z - b) / 7);
    return Array.from({ length: steps }, (_, k) => [a + ((x - a) * k) / steps, b + ((z - b) * k) / steps]);
  });
  loop.concat([loop[0]]).forEach(([x, z], n) => {
    position.push(x, -1, z, x, 4.2 + 0.7 * sin(n * 1.7) + 0.6 * sin(n * 0.63) + 0.6 * sin(n * 4.1), z);
    if (n) index.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2, n * 2 - 1, n * 2 + 1);
  });
  const hedge = new THREE.BufferGeometry();
  hedge.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  hedge.setIndex(index);
  hedge.computeVertexNormals();
  group.add(new THREE.Mesh(hedge, new THREE.MeshLambertMaterial({ color: light.hedge, side: THREE.DoubleSide })));
  for (const part of byArea(trees, 260)) group.add(build('wood', part));
  for (const part of byArea(tufts, 45)) group.add(onlyNear([build('grass', part)], 75));
  return group;
}

/** Suorakulmainen varjostaja koneen osasta: along mitataan nokan suuntaan ja aside oikealle. */
const boxAt = ({ x, z, turn }, along, aside, rest) => ({ x: x + sin(turn) * along + cos(turn) * aside, z: z + cos(turn) * along - sin(turn) * aside, turn, ...rest });
/** Koneiden varjot: runko, siivet, vakaajat ja peräsin. */
function planeShade(plane) {
  const [L, W] = SPAN[plane.kind];
  const [belly, high, wing, tail, chord, swept] = { airliner: [1.4, 5.4, 3.0, 11.6, 4.4, 5], commuter: [1, 3.8, 4.0, 7.4, 2.3, 0], jet: [0.8, 2.8, 1.4, 5.1, 2, 1.8], light: [0.5, 2.1, 2.3, 2.7, 1.5, 0] }[plane.kind];
  const wide = high - belly;
  return [
    boxAt(plane, L * 0.06, 0, { width: wide * 0.8, length: L * 0.8, height: high, bottom: belly }), boxAt(plane, -L * 0.36, 0, { width: 0.4, length: L * 0.14, height: tail, bottom: high * 0.8 }),
    ...[-1, 1].flatMap((side) => [
      // Siipi kapenee kärkeä kohti, joten sen varjo kootaan kapeista kaistoista.
      ...Array.from({ length: 12 }, (_, k) => (k + 0.5) / 24).map((out) => boxAt(plane, (plane.kind === 'light' ? L * 0.16 : L * 0.08) - swept * out * 3, side * W * out, { width: W * 0.055, length: chord * (swept ? 1.5 - 2.4 * out : 1.1 - 0.9 * out), height: wing + 0.4, bottom: wing })),
      boxAt(plane, -L * 0.42, side * W * 0.09, { width: W * 0.17, length: L * 0.055, height: plane.kind === 'airliner' ? 4.8 : high * 0.9, bottom: high * 0.8 }),
      ...(plane.kind === 'airliner' ? [boxAt(plane, L * 0.13, side * 5.75, { width: 2.1, length: 3.8, height: 2.9, bottom: 0.7 })] : []),
    ]),
  ];
}

function createShade({ samples }, { planes, hangars, vehicles, masts, edges, chevrons, signs, trees }, bridges, sun) {
  const tall = { low: 0.44, water: 0.9, tyres: 0.84, block: 0.83 };
  const casters = [
    ...edges.flatMap(({ x, z, turn, kind }) => [-0.3, 0.3].map((t) => {
      const long = { low: 2.4, water: 1.64, tyres: 0.6, block: 2.5 }[kind];
      return { x: x + sin(turn) * long * t, z: z + cos(turn) * long * t, height: tall[kind], width: 0.8, kind: 'wall' };
    })),
    ...chevrons.map(({ x, z }) => ({ x, z, height: 1.7, width: 1.2, kind: 'wall' })), ...signs.map(({ x, z }) => ({ x, z, height: 1.2, width: 2, kind: 'wall' })),
    ...masts.map(({ x, z }) => ({ x, z, height: MAST_HEIGHT + 0.7, width: 0.45, kind: 'wall' })), ...trees.map(({ x, z, height, wide }) => ({ x, z, height, width: wide, kind: 'spruce' })),
  ];
  const TALL = { fuel: 2.8, tug: 1.6, cart: 1.9, stairs: 2.6, pushback: 1.5, power: 1.5, loader: 1.2, bus: 2.9, van: 2, fire: 3.1 };
  const boxes = [
    ...planes.flatMap(planeShade),
    ...vehicles.map(({ kind, x, z, turn, size: [wide, long] }) => ({ x, z, turn, width: wide * 0.85, length: long * 0.94, height: TALL[kind], bottom: 0.25 })),
    ...hangars.flatMap(({ x, z, turn }) => [{ x, z, turn, width: HANGAR.width, length: HANGAR.depth, height: HANGAR.eave }, ...[[36, 10.4], [25, 12.6], [12, 13.8]].map(([wide, height]) => ({ x, z, turn, width: wide, length: HANGAR.depth, height, bottom: 7 }))]),
    { ...TERMINAL, length: TERMINAL.depth }, { ...FIRE_STATION, length: FIRE_STATION.depth },
    { x: TOWER.x, z: TOWER.z, turn: 0, width: 5.6, length: 5.6, height: TOWER.height - 3 }, { x: TOWER.x, z: TOWER.z, turn: 0, width: 11, length: 11, height: TOWER.height + 4.4, bottom: TOWER.height - 2 }, { x: TOWER.x, z: TOWER.z - 4, turn: 0, width: 15, length: 9, height: 4.4 },
    ...bridges.map(([[ax, , az], [bx, , bz]]) => ({ x: (ax + bx) / 2, z: (az + bz) / 2, turn: Math.atan2(bx - ax, bz - az), width: 2.8, length: Math.hypot(bx - ax, bz - az), height: 6.6, bottom: 3.8 })),
  ];
  return createSunShade(samples, casters, sun.from, FLAT, null, boxes);
}

/** Lentokentän maisema. Päivällä (sun) taivas on pilvetön, yöllä kentän valot piirtävät radan. */
export function createAirport(track, surfaces, theme, plan = planAirport(track)) {
  const day = Boolean(theme.sun);
  const lit = day ? 0 : 1;
  const group = new THREE.Group();
  const map = createGroundMap(track, plan, SPAN, !day);
  group.add(createField(track, surfaces, theme, plan, SPAN, map));

  const [build, retro] = [createBuildMaterial(surfaces.noise, theme), createBuildMaterial(surfaces.noise, theme, 1.6)];
  const place = (parts, spot, material = build) => group.add(repeatModel(Array.isArray(parts) ? buildModel(parts.flat()) : parts, material, Array.isArray(spot) ? spot : [spot]));

  // ---- Koneet ----
  const liveries = createLiveryTexture();
  const craft = createCraftMaterial(liveries, theme);
  for (const kind of Object.keys(SPAN)) {
    const places = plan.planes.filter((plane) => plane.kind === kind);
    const geometry = buildAircraft(kind, lit);
    geometry.setAttribute('livery', new THREE.InstancedBufferAttribute(Float32Array.from(places, ({ livery }) => livery), 1));
    group.add(repeatModel(geometry, craft, places));
  }

  // ---- Rakennukset ----
  for (const spot of plan.hangars) place(hangar(spot, lit), spot);
  place(terminal(lit), TERMINAL);
  place(controlTower(lit), TOWER);
  place(fireStation(lit), FIRE_STATION);
  // Matkustajasilta kulkee terminaalista jokaisen seinän edessä olevan koneen etuovelle (koneen vasen kylki, +x).
  const bridges = plan.planes.filter(({ kind, turn, z }) => kind === 'airliner' && turn === 0 && z > 290).map(({ x, z }) => [[x + 13, 4.1, TERMINAL.z - TERMINAL.depth / 2 - 1.6], [x + 3.1, 2.75, z + SPAN.airliner[0] / 2 - 4.8]]);
  for (const [from, to] of bridges) place(jetBridge(from, to, lit), { x: 0, z: 0 });

  // ---- Kalusto ----
  for (const kind of Object.keys(VEHICLES)) {
    const places = plan.vehicles.filter((spot) => spot.kind === kind).map((spot) => ({ ...spot, color: COATS[kind] }));
    if (places.length) place(VEHICLES[kind](lit), places);
  }
  place(floodMast(lit, MAST_HEIGHT), plan.masts);

  // ---- Radan reunat ----
  const shapes = Object.keys(BARRIERS).map((kind) => [kind, buildModel(BARRIERS[kind]().flat()), buildModel(FAR_BARRIERS[kind]().flat())]);
  for (const part of byArea(plan.edges.map((edge) => ({ ...edge, color: edge.kind === 'water' ? WATER[edge.order % 2] : edge.kind === 'tyres' ? [0x1a1a1b, 0x1f1f20, 0xc8c5bc][edge.order % 3] : 0xffffff })), 70)) {
    for (const [kind, close, far] of shapes) {
      const places = part.filter((edge) => edge.kind === kind);
      if (places.length) group.add(onlyNear([repeatModel(close, retro, places)], 32, repeatModel(far, retro, places)));
    }
  }
  const arrow = buildModel(chevron());
  // Vasemmalle osoittava nuoli on sama taulu ylösalaisin peilattuna.
  const mirrored = arrow.clone().scale(-1, 1, 1);
  const { array } = mirrored.getAttribute('position');
  for (const name of Object.keys(mirrored.attributes)) {
    const { array: data, itemSize } = mirrored.getAttribute(name);
    for (let i = 0; i < array.length / 3; i += 3) for (let k = 0; k < itemSize; k++) [data[(i + 1) * itemSize + k], data[(i + 2) * itemSize + k]] = [data[(i + 2) * itemSize + k], data[(i + 1) * itemSize + k]];
  }
  for (const [shape, way] of [[arrow, 1], [mirrored, -1]]) {
    const places = plan.chevrons.filter((spot) => spot.way === way);
    if (places.length) place(shape, places, retro);
  }

  // ---- Valaisimet, opasteet ja tuulipussit ----
  for (const [kind, parts] of Object.entries(FIXTURES)) {
    const shape = buildModel(parts().flat());
    for (const part of byArea(plan.lights.filter(({ body }) => body === kind), 90)) group.add(onlyNear([repeatModel(shape, build, part.map(({ x, z }) => ({ x, z, turn: kind === 'papi' ? PI / 2 : 0 })))], 60));
  }
  const racks = new Map();
  for (const { x, y, z } of plan.lights.filter(({ body }) => body === 'raised')) racks.set(x, { y, wide: Math.max(racks.get(x)?.wide ?? 0, Math.abs(z) * 2) });
  const lines = [...racks].map(([x, { y, wide }]) => buildModel(lightRack(y, wide).flat()).rotateY(x > 0 ? 0 : PI).translate(x, 0, 0));
  place(mergeGeometries(lines), { x: 0, z: 0 });
  place(localizer(), [{ x: RUNWAY.east + 46, z: 0, turn: 0 }, { x: RUNWAY.west - 46, z: 0, turn: PI }]);
  place(windsock(), plan.socks);
  place(signCase(), plan.signs);
  const faces = createSignFaces(plan.signs, lit);
  group.add(new THREE.Mesh(mergeGeometries(faces.parts), faces.material));

  group.add(createPlants(plan, theme.plants));

  // ---- Valot ----
  const time = { value: 0 };
  const lamps = createFloodlights(plan.masts, !day);
  let points = null;
  if (!day) {
    points = createLightPoints([
      ...plan.lights.map((light) => ({ ...light, rays: light.body === 'raised' ? 0.8 : 0 })),
      ...lamps.positions.map(({ x, z }, n) => ({ x: x - sin(plan.masts[n].turn) * 4.4, y: MAST_HEIGHT + 0.2, z: z - cos(plan.masts[n].turn) * 4.4, color: 0xf2f4ff, power: 0.95, size: 8, rays: 0.8 })),
      { x: TOWER.x, y: TOWER.height + 10.8, z: TOWER.z, color: 0xff2414, power: 1.3, size: 4, blink: 0.02 },
      // Koneiden huippuvalot vilkkuvat eri tahtiin.
      ...plan.planes.filter(({ kind }) => kind === 'airliner' || kind === 'commuter').map(({ kind, x, z, turn }, n) => {
        const [up, back] = kind === 'airliner' ? [5.7, 5.3] : [7.8, -9.7];
        return { x: x + sin(turn) * back, y: up, z: z + cos(turn) * back, color: 0xff2a14, power: 1.1, size: 2.6, blink: 0.03 + n * 0.017 };
      }),
    ], time);
    group.add(points);
  }
  group.userData.lamps = lamps;

  // Kaukana taivaalla kone lähestyy kiitoradan suunnassa ja kaartaa pois.
  const distant = buildAircraft('airliner', lit);
  distant.setAttribute('livery', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
  const flyer = repeatModel(distant, craft, [{ x: 0, z: 0 }]);
  flyer.frustumCulled = false;
  group.add(flyer);
  let beams = null;
  if (!day) {
    beams = createLightPoints([[0, 3.2, 16, 0xfff4dc, 2, 7, 0], [-17, 4, -2, 0x22ff66, 1.2, 4, 0], [17, 4, -2, 0xff2a16, 1.2, 4, 0], [0, 5.6, 4, 0xff2414, 1.4, 5, 0.05]].map(([x, y, z, color, power, size, blink]) => ({ x, y, z, color, power, size, blink })), time);
    group.add(beams);
  }
  const [pose, spot, spin, one] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
  const euler = new THREE.Euler();
  const fly = () => {
    // Nousu länteen, kierros kentän ympäri pohjoisen kautta: 150 s kierros, joka pysyy yli 700 m päässä radasta.
    const t = ((time.value / 150) % 1) * PI * 2;
    spot.set(-380 + cos(t) * 1500, 260 + 90 * sin(t * 2), -900 + sin(t) * 520);
    spin.setFromEuler(euler.set(-0.05, Math.atan2(-sin(t) * 1500, cos(t) * 520), 0.22, 'YXZ'));
    pose.compose(spot, spin, one);
    for (const part of [flyer, beams]) {
      if (!part) continue;
      part.matrix.copy(pose);
      part.matrixWorld.copy(pose);
    }
  };
  group.userData.update = (dt) => {
    time.value = (time.value + dt) % 3000;
    fly();
  };
  fly();

  if (day) {
    const sunShade = createShade(track, plan, bridges, theme.sun);
    surfaces.setCanopy(sunShade);
    sunShade.applyTo(group);
    group.userData.sunShade = sunShade;
  }
  group.userData.dispose = () => {
    map.dispose();
    liveries.dispose();
    for (const part of [points, beams]) part?.material.uniforms.map.value.dispose();
  };
  return group;
}
