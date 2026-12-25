import * as THREE from 'three';
import { ADS, createAdTexture, createBoards } from './circuit.js';
import { COAST_MODELS } from './coastModels.js';
import { createGlowTexture, createHaloMaterial, createLamps } from './lamps.js';
import { settle } from './moto.js';
import { MOTO_MODELS, figureOf } from './motoModels.js';
import { buildModel, createPropMaterial, unlit } from './props.js';
import { createRandom } from './random.js';
import { createFires, createGulls } from './surfAir.js';
import { createSurfGround } from './surfGround.js';
import { createIsland, createShadows, createShore, createWarmth } from './surfIsland.js';
import { PEOPLE, SITTERS, SURF_MODELS } from './surfModels.js';
import { createSurfSea } from './surfSea.js';
import { FOOT } from './surfShape.js';

const STAGE = 1040; // kilpailualueen keskikohta radalla (m): viimeinen iso aalto kulkee sen editse
const PIER = 300; // laiturin kohta: putkiosuus murtuu sen päässä
const MASTS = [[962, -19], [1010, -18], [1062, -18], [1112, -20], [18, -21], [268, -20]]; // valonheittimet vedessä riutan reunalla

/** Maaliportti: kelluva pylväs, jossa on teksti. */
function createFinishTower() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [256, 1024];
  const context = canvas.getContext('2d');
  context.fillStyle = '#c4241b';
  context.fillRect(0, 0, 256, 1024);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) {
    context.fillStyle = (x + y) % 2 ? '#e9edf0' : '#15181c';
    context.fillRect(x * 32, 1024 - 160 + y * 32, 32, 32);
  }
  context.fillStyle = '#f2efe6';
  context.font = "bold 118px Bahnschrift, 'Segoe UI', sans-serif";
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const x of [64, 192]) [...'MAALI'].forEach((letter, n) => context.fillText(letter, x, 130 + n * 138));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.0, 5.6, 22, 1).translate(0, 2.7, 0), new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x3a3a3a }));
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.72, 22, 8, 0, 7, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, 5.5, 0), new THREE.MeshLambertMaterial({ color: 0xc4241b }));
  const tower = new THREE.Group();
  tower.add(body, top);
  return tower;
}

/** Surffikenttä: meri ja aalto, saari, rannan rakennukset ja väki, kilpailualue sekä kelluvat esineet. */
export function createSurf(track, surfaces, theme) {
  const day = Boolean(theme.sun);
  const lit = day ? 0 : 1;
  const random = createRandom(741);
  const group = new THREE.Group();
  const ground = createSurfGround(track);
  const { wave } = ground;
  const sea = createSurfSea(track, wave, theme, surfaces.noise);
  const shore = createShore(track);
  const { length } = track;
  const near = (along, at, reach) => Math.abs(wave.between(along - at)) < reach;

  // ---- Paikat ----
  const huts = [40, 62, 86, 150, 172, 232, 356, 384, 470, 492, 846, 872, 900, 1136, 1160].map((along, n) => ({ along, inland: 21 + (n % 3) * 3.5, reach: 7 }));
  const busy = [...huts, { along: PIER, inland: 14, reach: 12 }, { along: PIER + 24, inland: 17, reach: 8 }, { along: STAGE + 34, inland: 20, reach: 8 }];
  const clear = (along, inland) => !busy.some((spot) => Math.hypot(wave.between(along - spot.along), inland - spot.inland) < spot.reach) && !(near(along, STAGE, 42) && inland < 20);
  const torchSpots = Array.from({ length: 34 }, (_, n) => (n < 14 ? [STAGE - 46 + n * 7, 14] : n < 24 ? [PIER - 32 + (n - 14) * 7, 12] : [20 + (n - 24) * 9, 15]));
  const fireSpots = [[STAGE - 52, 9], [STAGE + 58, 9], [PIER - 40, 9], [104, 10], [448, 9], [840, 9]];
  const warm = day ? null : createWarmth([
    ...fireSpots.map((spot) => [spot, 17, '255,120,40', 1]), ...torchSpots.map((spot) => [spot, 6.5, '255,140,60', 0.75]), ...huts.map(({ along, inland }) => [[along, inland - 4], 9, '255,170,90', 0.7]),
    [[STAGE, 6], 26, '255,226,190', 0.7], [[STAGE + 34, 16], 12, '255,190,110', 0.9], [[PIER + 24, 13], 12, '255,190,110', 0.9],
  ].map(([[along, inland], ...rest]) => { const { x, z } = shore.at(along, inland); return [x, z, ...rest]; }), shore.middle);
  const { group: island, palms } = createIsland(shore, surfaces, theme, clear, warm);
  group.add(island, sea.object);

  const [plain, glossy] = [createPropMaterial(false, null, day), createPropMaterial(true, null, day)];
  const lots = [];
  const casters = [...palms];
  const add = (parts, places, reach = 0, material = plain, shadow = null) => {
    const geometry = buildModel(parts);
    if (day) unlit(geometry);
    lots.push({ reach, geometry, material, places, figure: material === plain ? figureOf(geometry) : null });
    if (shadow) for (const { x, y, z } of places) casters.push({ x, y, z, height: shadow[0], wide: shadow[1] });
  };
  const sand = (along, inland, turn = 0, more = {}) => {
    const spot = shore.at(along, inland);
    return { ...spot, y: spot.y - 0.04, turn: spot.turn + turn, ...more };
  };
  const scatter = (count, middle, half, [from, to], make = (spot) => spot) => Array.from({ length: count }, (_, n) => make(sand(middle + (random() - 0.5) * 2 * half, from + random() * (to - from), (random() - 0.5) * 1.1), n));

  add(SURF_MODELS.hut(lit), huts.map(({ along, inland }) => sand(along, inland, (random() - 0.5) * 0.3)), 0, plain, [4.5, 7]);
  add(SURF_MODELS.bar(lit), [sand(PIER + 24, 17), sand(STAGE + 34, 20, 0.1)], 0, plain, [4, 7]);
  add(SURF_MODELS.tower(lit), [sand(STAGE - 26, 8), sand(118, 9), sand(430, 9), sand(866, 8)], 0, plain, [4.6, 4]);
  add(SURF_MODELS.judges(lit), [sand(STAGE, 9)], 0, plain, [7, 6]);
  add(MOTO_MODELS.canopy(), [[-14, 13, 0xd8462e], [-9.5, 13.5, 0xf0ece2], [14, 13, 0x1d5f73], [18.5, 13.5, 0xe9b23a]].map(([x, inland, color]) => sand(STAGE + x, inland, 0, { color })), 0, createPropMaterial(false, null, day), [2.8, 3.4]);
  const parasols = [...scatter(14, STAGE, 60, [7, 15]), ...scatter(9, PIER, 45, [8, 16]), ...scatter(9, 70, 60, [8, 16]), ...scatter(7, 880, 50, [8, 16])].map((spot, n) => ({ ...spot, color: [0xd8462e, 0x2f7f86, 0xe9b23a, 0x23405e][n % 4] }));
  if (day) add(SURF_MODELS.parasol(), parasols, 220, plain, [1.6, 2.6]);
  add(SURF_MODELS.towel(), parasols.map(({ along, inland }, n) => sand(along + 1, inland - 0.6, 0.2, { color: [0xe07a3c, 0x3f8fb0, 0xc77d9a, 0x2f7a56][n % 4], y: shore.at(along + 1, inland - 0.6).y + 0.01 })), 160);
  add(SURF_MODELS.rack(), [sand(STAGE + 26, 14), sand(PIER + 12, 14), sand(66, 13), sand(884, 13)], 180, plain, [1.8, 3.6]);

  // Yleisö kerääntyy kilpailualueelle ja laiturin luo, muualla on vain muutama kulkija.
  const crowd = [...scatter(day ? 120 : 92, STAGE, 44, [2.5, 12]), ...scatter(26, PIER, 26, [2, 14]), ...scatter(16, 70, 60, [2, 14]), ...scatter(12, 880, 50, [2, 12]), ...scatter(10, 450, 40, [2, 12])];
  PEOPLE.forEach((make, n) => add(make(), crowd.filter((_, i) => i % PEOPLE.length === n).map((spot) => ({ ...spot, scale: 0.95 + 0.12 * random() })), 190, plain, day ? [1.65, 0.5] : null));
  const seated = parasols.map(({ along, inland }) => sand(along + 1, inland - 0.4, (random() - 0.5) * 0.4));
  SITTERS.forEach((make, n) => add(make(), seated.filter((_, i) => i % SITTERS.length === n), 160));

  // Laituri ja sen pään katos
  const [foot, end] = [sand(PIER, 7), shore.water(PIER, -17)];
  const pierLong = Math.hypot(foot.x - end.x, foot.z - end.z);
  const pierTurn = Math.atan2(-(end.z - foot.z), end.x - foot.x);
  add(COAST_MODELS.pier(), Array.from({ length: Math.ceil(pierLong / 2) }, (_, n) => ({ x: foot.x + ((end.x - foot.x) * n * 2) / pierLong, y: 0.55, z: foot.z + ((end.z - foot.z) * n * 2) / pierLong, turn: pierTurn })));
  add(SURF_MODELS.gazebo(lit), [{ ...end, y: 0.55, turn: pierTurn }]);
  add(PEOPLE[0](), [[-1.2, 1], [0.8, -1.4], [1.7, 0.6]].map(([x, z]) => ({ x: end.x + x, y: 1.52, z: end.z + z, turn: end.turn + z * 0.3 })), 190);
  add(COAST_MODELS.rowboat(lit), [[PIER - 16, 4], [PIER - 21, 5], [148, 4], [462, 5], [1150, 4]].map(([along, inland], n) => sand(along, inland, Math.PI / 2 + 0.3 * (n % 3 - 1), { y: shore.at(along, inland).y + 0.12, color: [0x2f7f86, 0xf0ece2, 0xd8462e, 0xe9b23a, 0x23405e][n] })), 0, plain, [0.8, 2.6]);

  // Mainokset vesirajan yläpuolella ja kisaliput
  const signs = [-34, -20, 8, 22, 36, 50].map((x, n) => ({ ...sand(STAGE + x, 1.8 + (n % 2) * 0.5), image: n })).concat([PIER - 34, PIER + 34, 92, 420, 880].map((along, n) => ({ ...sand(along, 2.4), image: n + 5 })));
  add(SURF_MODELS.frame(), signs);
  group.add(createBoards(createAdTexture(), [1, ADS.length], day ? 0 : 0.22, signs.map(({ x, y, z, turn, image }) => ({ x: x + Math.cos(turn) * 0.02, y: y + 0.72, z: z - Math.sin(turn) * 0.02, turn: turn + Math.PI / 2, width: 5, height: 0.9, image: image % ADS.length }))));
  add(MOTO_MODELS.pennant(), [-40, -30, -6, 6, 30, 44].map((x, n) => sand(STAGE + x, 5, 0, { color: [0xc4241b, 0xe9b23a, 0x1d5f73][n % 3] })), 260);

  // Soihdut ja nuotiot
  const torches = torchSpots.map(([along, inland]) => sand(along, inland));
  add(SURF_MODELS.torch(), torches, 200);
  const fires = fireSpots.map(([along, inland]) => sand(along, inland));
  add(SURF_MODELS.fire(lit), fires);
  if (!day) SITTERS.forEach((make, n) => add(make(), fires.map((fire, i) => {
    const angle = 0.6 + n * 1.35 + i;
    return { ...fire, x: fire.x + Math.cos(angle) * 1.9, z: fire.z - Math.sin(angle) * 1.9, y: fire.y + 0.24, turn: angle + Math.PI };
  }), 160));
  settle(group, lots, plain);
  if (day) group.add(createShadows(casters, theme.sun.from, shore));

  // ---- Kelluvat ----
  const floating = [];
  const float = (parts, spots, material = plain, size = 1, reach = 700) => {
    const geometry = buildModel(parts);
    if (day) unlit(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    mesh.frustumCulled = false;
    group.add(mesh);
    floating.push({ mesh, size, reach, spots: spots.map((spot) => ({ ...spot, phase: random() * 6.28 })) });
  };
  const gate = Array.from({ length: Math.round(length / 66) }, (_, n) => shore.water(((n + 0.5) * length) / Math.round(length / 66), -11.5));
  float(SURF_MODELS.buoy(lit), gate, glossy, 0.8);
  for (const n of [0, 1, 2]) float(SURF_MODELS.waiting(n), [[210 + n * 5, -25 - n], [508 + n * 6, -24 - n * 2], [700 + n * 4, -22 - n], [930 + n * 5, -25 - n], [330 + n * 9, 74 + n * 6], [1010 + n * 7, 78 - n * 5]].map(([along, u]) => { const spot = shore.water(along, u); return { ...spot, turn: spot.turn + Math.PI / 2 + (random() - 0.5) }; }), plain, 1);
  float(COAST_MODELS.fisher(lit), [[250, 120], [1090, 105]].map(([along, u]) => ({ ...shore.water(along, u), turn: random() * 6 })), glossy, 0.35);
  float(SURF_MODELS.yacht(lit), [[60, 135], [150, 170], [560, 150], [780, 125], [960, 160]].map(([along, u]) => ({ ...shore.water(along, u), turn: random() * 6 })), glossy, 0.3);
  const finish = createFinishTower();
  const goal = shore.water(0, -9.6);
  finish.position.set(goal.x, -0.3, goal.z);
  const dummy = new THREE.Object3D();
  let time = 0;
  function bob(dt) {
    time = (time + dt) % 3600;
    for (const { mesh, size, spots } of floating) {
      spots.forEach(({ x, z, turn, phase }, i) => {
        dummy.position.set(x, 0.16 * size * Math.sin(time * 1.1 + phase), z);
        dummy.rotation.set(0.09 * size * Math.sin(time * 0.9 + phase * 2), turn + 0.05 * Math.sin(time * 0.23 + phase), 0.11 * size * Math.sin(time * 1.3 + phase));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    finish.rotation.set(0.03 * Math.sin(time * 0.8), 1.1, 0.035 * Math.sin(time * 1.05 + 1));
  }

  // ---- Valot ----
  const masts = MASTS.map(([along, u]) => shore.water(along, u));
  const lamps = createLamps(track, theme.lamps, null, 'flood', masts, !day);
  lamps.reflections = () => []; // meri laskee valonheittimien kimalluksen itse
  const heads = lamps.positions;
  const flames = createFires([...fires.map(({ x, y, z }) => ({ x, y: y + 0.12, z, size: 1.5 })), ...torches.map(({ x, y, z }) => ({ x, y: y + 1.9, z, size: 0.42 }))], surfaces.noise, day);
  group.add(flames.object);
  if (!day) {
    // Lyhtyjen, nuotioiden ja veneiden hehku
    const glows = [
      ...fires.map(({ x, y, z }) => [x, y + 0.8, z, 13, 0xff7a2c]), ...torches.map(({ x, y, z }) => [x, y + 2.05, z, 3.4, 0xff9440]), ...huts.map(({ along, inland }) => { const { x, y, z, turn } = shore.at(along, inland); return [x + Math.cos(turn) * 2.6, y + 2.6, z - Math.sin(turn) * 2.6, 6, 0xffa650]; }),
      [end.x, 3.8, end.z, 7, 0xffb066], [...Object.values(shore.water(250, 120)).slice(0, 3)].map((value, i) => value + (i === 1 ? 6.6 : 0)).concat(4, 0xfff0c8),
    ];
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), createHaloMaterial(createGlowTexture(), 0xffffff), glows.length);
    const tone = new THREE.Color();
    glows.forEach(([x, y, z, size, color], i) => {
      halos.setMatrixAt(i, new THREE.Matrix4().makeScale(size, size, size).setPosition(x, y, z));
      halos.setColorAt(i, tone.set(color));
    });
    halos.frustumCulled = false;
    group.add(halos);
  }
  const floods = sea.uniforms.floods.value;
  const lightWater = ({ x, z }) => {
    if (day) return;
    const order = heads.map((head) => ({ head, far: Math.hypot(head.x - x, head.z - z) })).sort((a, b) => a.far - b.far);
    // Neljä lähintä heitintä; viides sammuttaa neljännen pehmeästi.
    floods.forEach((flood, i) => flood.set(order[i].head.x, order[i].head.y, order[i].head.z, 260 * Math.min((order[4].far - order[i].far) / 40, 1)));
  };

  const gulls = createGulls(day ? 26 : 7, shore, STAGE, theme);
  group.add(gulls.object);

  const { position, right, tangent } = track.samples[0];
  const start = { x: position.x + right.x * 1.4, y: 0, z: position.z + right.z * 1.4, heading: Math.atan2(-tangent.x, -tangent.z) };
  start.y = wave.surface(wave.columnAt(0, -8), 1.4 + FOOT);
  bob(0);
  Object.assign(group.userData, {
    lamps, start, finish, water: { sea, wave, ground },
    update(dt, vehicle) {
      ground.follow(vehicle);
      sea.update(dt, ground.breaksAt());
      bob(dt);
      flames.update(dt);
      gulls.update(dt);
      lightWater(vehicle);
    },
    dispose() {
      sea.dispose();
      warm?.map.dispose();
    },
  });
  return group;
}
