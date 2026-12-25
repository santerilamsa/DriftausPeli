import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ADS, createAdTexture, createBoards, createCrowd } from './circuit.js';
import { CIRCUIT_MODELS, STAND } from './circuitModels.js';
import { onlyNear } from './detail.js';
import { createDirt } from './dirt.js';
import { createLamps } from './lamps.js';
import { createDustBeams, createDustMotes, createLampShade } from './motoAir.js';
import { createMotoGround, motoSurfaceHeight } from './motoGround.js';
import { MOTO_MODELS, figureOf, gather, personOf } from './motoModels.js';
import { MAST, planMoto } from './motoPlan.js';
import { MODELS, buildModel, byArea, createPropMaterial, repeatModel, unlit } from './props.js';
import { createPlants, shatter } from './quarry.js';
import { createMachineMaterial, createStoneMaterial } from './quarryMaterials.js';
import { createRandom } from './random.js';
import { createSunShade } from './sunShade.js';

const LIGHT = MAST.height - 1; // valon korkeus maasta (m)
const TAPE = { width: 0.075, height: 0.86 }; // merkkinauha (m)

/** Punavalkoinen merkkinauha paalujen välissä. Se roikkuu hieman, ja sitä puuttuu paikoin. */
function createTape(stakes) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ece9e2';
  context.fillRect(0, 0, 64, 8);
  context.fillStyle = '#c4281c';
  for (const x of [-16, 16, 48]) {
    context.beginPath();
    for (const [dx, y] of [[0, 0], [16, 0], [22, 8], [6, 8]]) context.lineTo(x + dx, y);
    context.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const line = stakes.filter((stake) => stake.side === side);
    const spans = line.map((from, i) => ({ from, to: line[(i + 1) % line.length], x: from.x, z: from.z })).filter(({ from }) => Math.sin(from.n * 0.9 + side) > -0.86);
    for (const area of byArea(spans, 110)) {
      const parts = area.map(({ from, to }) => {
        const long = Math.hypot(to.x - from.x, to.z - from.z);
        const strip = new THREE.PlaneGeometry(1, TAPE.width, 6, 1);
        const [position, uv] = [strip.getAttribute('position'), strip.getAttribute('uv')];
        for (let i = 0; i < position.count; i++) {
          const t = position.getX(i) + 0.5;
          const twist = Math.sin(t * 9 + from.n) * 0.02;
          const sag = 4 * t * (1 - t) * (0.07 + 0.05 * Math.sin(from.n * 2.3));
          position.setXYZ(i, from.x + (to.x - from.x) * t + twist, from.y + (to.y - from.y) * t + TAPE.height - sag + position.getY(i), from.z + (to.z - from.z) * t + twist);
          uv.setX(i, t * long * 1.6);
        }
        strip.computeVertexNormals();
        return strip;
      });
      group.add(onlyNear([new THREE.Mesh(mergeGeometries(parts), material)], 75));
    }
  }
  return group;
}

const CELL = 70; // m

/** Saman ruudun esineet yhteen: samaa materiaalia olevat yhtenä kappaleena, muut malleittain. Näin kappaleita on vain murto-osa. */
export function settle(group, lots, plain) {
  const cells = new Map();
  for (const lot of lots) {
    for (const area of byArea(lot.places, CELL)) {
      const key = `${lot.reach},${Math.floor(area[0].x / CELL)},${Math.floor(area[0].z / CELL)}`;
      if (!cells.has(key)) cells.set(key, { reach: lot.reach, merged: [], meshes: [] });
      const cell = cells.get(key);
      if (lot.material && lot.material !== plain) cell.meshes.push(repeatModel(lot.geometry, lot.material, area));
      else for (const place of area) cell.merged.push(lot.figure ? { ...place, figure: lot.figure } : place);
    }
  }
  for (const { reach, merged, meshes } of cells.values()) {
    if (merged.length) meshes.push(new THREE.Mesh(gather(merged), plain));
    group.add(...(reach ? [onlyNear(meshes, reach)] : meshes));
  }
}

/** Motocrossrata: maa, katsomo, yleisö, varikko, merkinnät, metsä ja valomastot. */
export function createMoto(track, surfaces, theme) {
  const day = Boolean(theme.sun);
  const { samples } = track;
  const random = createRandom(73);
  const surfaceAt = motoSurfaceHeight(track);
  const plan = planMoto(track, surfaceAt, random);
  const group = new THREE.Group();

  // ---- Valot ----
  const lamps = createLamps(track, theme.lamps, null, 'flood', plan.masts, !day);
  const heads = plan.masts.map(({ x, y, z, turn }) => ({ x: x + Math.cos(turn) * MAST.arm, y: y + LIGHT, z: z - Math.sin(turn) * MAST.arm, turn }));
  // Valo lasketaan aina samalta korkeudelta maasta, joten se jatkuu saumatta rinnettä ylös.
  lamps.above = LIGHT;
  lamps.positions = heads.map(({ x, z }) => new THREE.Vector3(x, LIGHT, z));
  lamps.burning = day ? [] : lamps.positions;
  /** Suunta lähimpään mastoon ajoneuvon varjoa varten. Kahden maston välissä varjo vaimenee, joten vaihto ei näy. */
  if (!day) {
    lamps.aim = ({ x, y, z }, toward) => {
      const [first, second] = heads.map((head) => ({ head, near: 1 / ((head.x - x) ** 2 + (head.z - z) ** 2 + 60) })).sort((a, b) => b.near - a.near);
      const share = (first.near - second.near) / (first.near + second.near);
      toward.set(first.head.x - x, LIGHT - (y - surfaceAt(x, z)), first.head.z - z);
      lampShade.cast.value = 0.8 * Math.min(share * 2.4, 1);
    };
  }
  lamps.reflections = () => []; // kuiva maa ei peilaa valoja kuten märkä tie

  // ---- Varjot ----
  const wide = (places, height, width, length) => places.map(({ x, z, turn }) => ({ x, z, turn, height, width, length }));
  const things = [
    ...wide(plan.barriers, 0.95, 0.04, 2.3), ...wide(plan.crowds, 1.7, 0.4, 4.4), ...wide(plan.visitors, 1.75, 0.45), ...wide(plan.bales, 0.45, 0.5, 1.2), ...wide(plan.blocks, 0.6, 0.45, 1.4),
    ...wide(plan.stakes, 1.05, 0.06), ...wide(plan.pennants, 4.3, 0.3, 0.7), ...wide(plan.posts, 2.4, 1.2), ...wide([plan.starter], 2.9, 1.8), ...wide(plan.vans, 2, 1.8, 4.6), ...wide(plan.tents, 2.7, 3.1), ...wide(plan.spares, 1.2, 0.3, 1.6),
    ...wide(plan.crew, 1.75, 0.45), ...wide(plan.trucks, 3.6, 2.4, 13), ...wide(plan.kiosks, 2.8, 2.6, 5), ...wide(plan.bushes, 1.2, 1),
  ];
  let sunShade = null;
  let lampShade = null;
  if (day) {
    const casters = plan.trees.filter(({ distance }) => distance < 75).map(({ x, z, height, wide: girth }) => ({ x, z, height, width: girth * Math.min(height / 12, 1.15), kind: 'spruce' }));
    for (const { x, z, height, width, length = 0, turn } of things) {
      const parts = Math.max(Math.round(length / 0.7), 1);
      for (let n = 0; n < parts; n++) {
        const shift = length ? ((n + 0.5) / parts - 0.5) * length : 0;
        casters.push({ x: x + Math.sin(turn) * shift, z: z + Math.cos(turn) * shift, height, width: Math.max(width, length ? 0.8 : width) / 0.72, kind: 'wall' });
      }
    }
    for (const { x, z, turn } of plan.stands) for (let n = -7; n <= 7; n += 1.4) casters.push({ x: x - Math.cos(turn) * 3 + Math.sin(turn) * n, z: z + Math.sin(turn) * 3 + Math.cos(turn) * n, height: 10.2, width: 2.6, kind: 'wall' });
    for (const { x, z } of plan.masts) casters.push({ x, z, height: MAST.height, width: 0.42, kind: 'wall' });
    sunShade = createSunShade(samples, casters, theme.sun.from, surfaceAt);
    surfaces.setCanopy(sunShade);
  } else lampShade = createLampShade([...things, ...plan.trees.filter(({ distance }) => distance < 45).map(({ x, z, height }) => ({ x, z, height: Math.min(height, 12), width: 2.4 }))], heads, LIGHT);

  // ---- Maa ----
  const dirt = createDirt(surfaces, theme, day, lampShade);
  group.add(createMotoGround(track, dirt.ground));

  // ---- Esineet ----
  const [plain, glossy, worn, dusty] = [createPropMaterial(false, null, day), createPropMaterial(true, null, day), createPropMaterial(false, surfaces.noise, day), createMachineMaterial(surfaces.noise, theme, 0.35)];
  /** Esineet kootaan ensin luetteloon [näkyvyys (m), paikat, malli tai materiaali] ja piirretään ruuduittain yhdessä (settle). */
  const lots = [];
  const add = (parts, places, reach = 130, material = plain) => {
    const geometry = buildModel(parts);
    if (day) unlit(geometry);
    lots.push({ reach, geometry, material, places, figure: material === plain ? figureOf(geometry) : null });
  };
  add(CIRCUIT_MODELS.stand(), plan.stands, 0);
  add(MOTO_MODELS.plinth(), plan.stands, 0);
  const seats = Array.from({ length: STAND.rows }, (_, row) => ({ x: STAND.front - (row + 0.62) * STAND.step, y: STAND.base + row * STAND.rise + 0.035, height: 1.25 }));
  group.add(
    ...createCrowd([{ places: plan.stands, length: STAND.length - 1.3, reach: 0.92, rows: seats }, { places: plan.crowds, length: 4.6, reach: 0.215, rows: [{ x: 0, y: 0, height: 1.85 }] }], random),
    createBoards(createAdTexture(), [1, ADS.length], day ? 0 : 0.05, plan.boards), createTape(plan.stakes),
  );
  add(MOTO_MODELS.gate(), plan.gate, 90, worn);
  add(MOTO_MODELS.starter(), [plan.starter], 200);
  add(MOTO_MODELS.barrier(), plan.barriers, 90);
  add(MOTO_MODELS.post(), plan.posts, 200);
  add(MOTO_MODELS.bale(), plan.bales, 130, worn);
  add(MOTO_MODELS.block(), plan.blocks, 130, dusty);
  add(MOTO_MODELS.stake(), plan.stakes, 90);
  add(MOTO_MODELS.pennant(), plan.pennants, 200);
  add(MODELS.van(), plan.vans, 200, glossy);
  add(MOTO_MODELS.canopy(), plan.tents, 200, dusty);
  add(MOTO_MODELS.spare(), plan.spares, 65);
  add(MOTO_MODELS.crate(), plan.crates, 65, dusty);
  add(CIRCUIT_MODELS.transporter(), plan.trucks, 0, glossy);
  add(CIRCUIT_MODELS.kiosk().slice(0, -8), plan.kiosks, 200); // jonossa seisovat oikeat ihmiset (plan.crew)
  lots.push({ reach: 65, places: [...plan.visitors, ...plan.crew].map((person, n) => ({ ...person, y: person.y - 0.02, figure: personOf(n) })) });

  const boulder = createStoneMaterial(surfaces.noise, theme.earth.stone);
  const [stone, crumb] = [shatter(new THREE.IcosahedronGeometry(1, 1), 5), shatter(new THREE.OctahedronGeometry(1, 0), 8)];
  lots.push(
    { reach: 130, geometry: stone, material: boulder, places: plan.stones.filter(({ scale }) => scale > 0.22) },
    { reach: 65, geometry: crumb, material: boulder, places: plan.stones.filter(({ scale }) => scale <= 0.22) },
  );
  settle(group, lots, plain);
  group.add(createPlants(plan, theme.plants, { front: 65, far: 150, tufts: 60, bushes: 95 }));

  // ---- Ilma ----
  const motes = createDustMotes({ dust: theme.earth.dust, from: theme.sun?.from });
  const beams = day ? null : createDustBeams(heads, theme.lamps, surfaces.noise);
  group.add(motes.object, ...(beams ? [beams.object] : []));

  Object.assign(group.userData, {
    lamps,
    sunShade,
    earth: dirt,
    update(dt) {
      motes.update(dt);
      beams?.update(dt);
      dirt.update();
    },
    dispose() {
      dirt.dispose();
      lampShade?.map.dispose();
    },
  });
  return group;
}
