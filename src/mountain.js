import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBackdrop } from './mountainBackdrop.js';
import { WALL_KIND, createSlopeMaterial, createWallMaterial } from './mountainMaterials.js';
import { onlyNear } from './detail.js';
import { createRock, createRockMaterial } from './forest.js';
import { MOUNTAIN_MODELS, createMirrorTexture, createSignTexture } from './mountainModels.js';
import { LAYBY, WALL, planMountain } from './mountainPlan.js';
import { createMountainForest, spreadOf } from './mountainTrees.js';
import { MODELS, buildModel, byArea, createPropMaterial, repeatModel } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';
import { createSunShade } from './sunShade.js';

const CHUNK = 40; // näytepisteitä yhdessä tien vieruksen lohkossa
const CELL = 5; // maastoruudun leveys (m)
const TILE = 34; // laatan leveys ruutuina
const INNER = { left: -380, right: 345, top: -160, bottom: 250 }; // tarkka maasto
const FAR_CELL = 25;
const FAR = { left: -680, right: 645, top: -760, bottom: 550 };
const WALL_ROWS = 7;
const RAIL = EDGE_OFFSET + 0.1;
const ARCH = [[1, 0], [1, 2.4], [0.97, 3.9], [0.88, 5.1], [0.72, 6.1], [0.5, 6.85], [0.25, 7.25], [0, 7.4]]; // tunnelin puolikas: osuus leveydestä ja korkeus

function toGeometry(position, index, attributes = {}) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  for (const [name, [data, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Jakaa pinnan osiin, joista piirretään vain näkyvät. Osat käyttävät samoja pisteitä, joten saumoja ei synny. */
function split(geometry, groups) {
  const position = geometry.getAttribute('position');
  const [box, point] = [new THREE.Box3(), new THREE.Vector3()];
  return groups.filter((group) => group.length).map((group) => {
    box.makeEmpty();
    for (const i of group) box.expandByPoint(point.fromBufferAttribute(position, i));
    const part = new THREE.BufferGeometry();
    for (const name of Object.keys(geometry.attributes)) part.setAttribute(name, geometry.getAttribute(name));
    part.setIndex(group);
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
}

/** Maasto kauempana tiestä: tarkka ruudukko radan ympärillä ja harva laaksossa ja vuorilla. */
function createTerrain({ gridAt }) {
  const grid = ({ left, right, top, bottom }, cell, heightAt, tile) => {
    const [columns, rows] = [Math.round((right - left) / cell), Math.round((bottom - top) / cell)];
    const position = [];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const [x, z] = [left + column * cell, top + row * cell];
        position.push(x, heightAt(x, z), z);
      }
    }
    const groups = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        const group = Math.floor(row / tile) * Math.ceil(columns / tile) + Math.floor(column / tile);
        (groups[group] ??= []).push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return split(toGeometry(position, [...groups.flat()], { uv: [new Float32Array((position.length / 3) * 2), 2] }), groups);
  };
  /** Kuinka syvällä tarkan alueen sisällä piste on. */
  const inside = (x, z) => Math.min(x - INNER.left, INNER.right - x, z - INNER.top, INNER.bottom - z);
  return [
    ...grid(INNER, CELL, (x, z) => gridAt(x, z) - (inside(x, z) < 1 ? 4 : 0), TILE),
    ...grid(FAR, FAR_CELL, (x, z) => gridAt(x, z) - (inside(x, z) > 26 ? 14 : 0), 14),
  ];
}

/** Tien vierus: piennar, seinämän takana oleva luiska ja pengerrys rinteeseen asti. */
function createVerges({ samples, sides, profile, inTunnel }) {
  const position = [];
  const groups = [];
  const count = samples.length;
  const across = 9;
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    for (let i = 0; i < count; i++) {
      const { position: { x, z }, right } = samples[i];
      const { foot, ledge, reach } = sides[side][i];
      const offsets = [ROAD_WIDTH / 2 + 2.2, foot - 0.02, ledge, ...[0.16, 0.36, 0.6, 0.82, 1].map((t) => ledge + (reach - ledge) * t), reach + 0.9];
      offsets.forEach((offset, j) => {
        const y = profile(i, side, Math.min(offset, reach), false) - (j === across - 1 ? 0.7 : 0);
        position.push(x + right.x * side * offset, y, z + right.z * side * offset);
      });
    }
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      if (inTunnel(i) && inTunnel(next)) continue;
      const group = (groups[Math.floor(i / CHUNK)] ??= []);
      for (let j = 0; j < across - 1; j++) {
        const [a, b] = [base + i * across + j, base + next * across + j];
        if (side > 0) group.push(a, a + 1, b, a + 1, b + 1, b);
        else group.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  return split(toGeometry(position, groups.flat(), { uv: [new Float32Array((position.length / 3) * 2), 2] }), groups);
}

/** Kallioseinämät ja tukimuurit. Kallion pinta on epätasainen, muuri on suora. */
function createWalls({ samples, sides, inTunnel }, runs) {
  const position = [];
  const uv = [];
  const kind = [];
  const groups = [];
  const lump = (i, row) => 0.55 * Math.sin(i * 0.61 + row * 1.7) * Math.sin(i * 0.23 - row * 0.9 + 2) + 0.35 * Math.sin(i * 1.37 + row * 2.9);
  for (const { side, first, length, lattice } of runs) {
    const base = position.length / 3;
    for (let n = 0; n <= length; n++) {
      const i = (first + n) % samples.length;
      const { position: { x, y, z }, right } = samples[i];
      const { foot, ledge, wall, lift } = sides[side][i];
      for (let row = 0; row < WALL_ROWS; row++) {
        const t = row / (WALL_ROWS - 1);
        const rough = lattice ? 0 : (0.5 + 0.5 * lump(i, row)) * 0.42 * Math.min(wall / 2.5, 1) * (row === 0 ? 0.4 : 1);
        // Yläreuna taittuu luiskan päälle.
        const offset = row === WALL_ROWS - 1 ? ledge + 0.25 : foot - 0.05 + 0.1 * wall * t - rough;
        position.push(x + right.x * side * offset, y - 0.1 + (lift + 0.14) * t, z + right.z * side * offset);
        uv.push((first + n) * 1.2, lift * t);
        kind.push(lattice ? WALL_KIND.lattice : WALL_KIND.rock);
      }
      if (n === length) break;
      const group = (groups[Math.floor(i / CHUNK)] ??= []);
      if (inTunnel(i)) continue;
      for (let row = 0; row < WALL_ROWS - 1; row++) {
        const a = base + n * WALL_ROWS + row;
        const b = a + WALL_ROWS;
        if (side > 0) group.push(a, a + 1, b, a + 1, b + 1, b);
        else group.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  return split(toGeometry(position, groups.flat(), { uv: [uv, 2], kind: [kind, 1] }), groups);
}

/**
 * Poikkileikkaus vedettynä tietä pitkin osuudella first … first + length. section on pisteet
 * [etäisyys keskilinjasta, korkeus], tai funktio, joka antaa ne näytepisteen numerosta.
 */
function sweep(samples, { side, first, length }, section, kind = 0) {
  const position = [];
  const uv = [];
  const index = [];
  const width = (typeof section === 'function' ? section(first) : section).length;
  for (let n = 0; n <= length; n++) {
    const i = (first + n) % samples.length;
    const { position: { x, y, z }, right } = samples[i];
    let around = 0;
    (typeof section === 'function' ? section(i) : section).forEach(([offset, height], j, points) => {
      if (j) around += Math.hypot(offset - points[j - 1][0], height - points[j - 1][1]);
      position.push(x + right.x * side * offset, y + height, z + right.z * side * offset);
      uv.push(n * 1.2, around);
      if (!j || n === length) return;
      const [a, b] = [n * width + j - 1, (n + 1) * width + j - 1];
      if (side > 0) index.push(a, a + 1, b, a + 1, b + 1, b);
      else index.push(a, b, a + 1, a + 1, b, b + 1);
    });
  }
  return toGeometry(position, index, { uv: [uv, 2], kind: [new Float32Array(position.length / 3).fill(kind), 1] });
}

/** Aaltoprofiilinen metallikaide, sen tolpat ja heijastimet. */
function createRails({ samples }, runs) {
  const group = new THREE.Group();
  const beam = [[0.1, 0.44], [0, 0.49], [0, 0.55], [0.08, 0.6], [0, 0.65], [0, 0.71], [0.1, 0.76]].map(([out, up]) => [RAIL + out, up]);
  const rail = new THREE.Mesh(mergeGeometries(runs.map((run) => sweep(samples, run, beam))), new THREE.MeshLambertMaterial({ color: 0xa3a8ac, side: THREE.DoubleSide }));
  const [posts, lights] = [[], []];
  for (const { side, first, length } of runs) {
    for (let n = 0; n <= length; n += 3) {
      const { position, right } = samples[(first + n) % samples.length];
      const post = { x: position.x + right.x * side * (RAIL + 0.17), y: position.y, z: position.z + right.z * side * (RAIL + 0.17), turn: Math.atan2(side * right.z, -side * right.x) };
      posts.push(post);
      if (n % 12 === 6) lights.push(post);
    }
  }
  group.add(
    rail,
    repeatModel(new THREE.CylinderGeometry(0.057, 0.057, 1.4, 6).translate(0, 0.1, 0), new THREE.MeshLambertMaterial({ color: 0x8d9296 }), posts),
    repeatModel(new THREE.BoxGeometry(0.03, 0.09, 0.09).translate(0.04, 0.87, 0), new THREE.MeshBasicMaterial({ color: 0xc88a30 }), lights),
  );
  return group;
}

/** Päivänvalo ei yllä tunneliin kuin suuaukoista: valo hiipuu pinnassa, jonka uv.x on matka tunnelin alusta. */
function dimInside(material, length) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvInside = min(uv.x, ${length.toFixed(1)} - uv.x);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
        irradiance *= 0.05 + 0.75 * exp(-max(vInside, 0.0) * 0.1);
        reflectedLight.directDiffuse *= 0.35 * exp(-max(vInside, 0.0) * 0.5);
      `);
  };
  material.customProgramCacheKey = () => `inside-${length.toFixed(1)}`;
  return material;
}

/** Tunneli harjanteen läpi: holvi, suuaukkojen otsat ja päällä oleva maa. Sisäpinnat ovat ryhmässä userData.interior. */
function createTunnel(shape, material, earth, lampColor, day) {
  const { samples, tunnel: [first, last], sides, profile } = shape;
  const group = new THREE.Group();
  const run = { side: 1, first, length: last - first };
  const half = ARCH.map(([across, up]) => [across * (EDGE_OFFSET + 0.35), up]);
  const arch = [...half.map(([across, up]) => [-across, up]), ...half.slice(0, -1).reverse()];
  // Valaisimet osoittavat alas, joten holvi saa heijastuneen valon omana hehkunaan.
  const lining = new THREE.MeshLambertMaterial({ color: 0x8b8d8a, emissive: 0x2b241b, side: THREE.DoubleSide });
  // Betoninen reunus on pientareen soran päällä.
  const floor = [[ROAD_WIDTH / 2 + 0.2, 0.05], [EDGE_OFFSET + 0.4, 0.05]];
  const concrete = new THREE.MeshLambertMaterial({ color: day ? 0x85817a : 0x4f4c45 });
  if (day) for (const inner of [lining, concrete]) dimInside(inner, run.length * 1.2);
  const interior = new THREE.Group();
  interior.add(
    new THREE.Mesh(sweep(samples, run, arch), lining),
    new THREE.Mesh(mergeGeometries([-1, 1].map((side) => sweep(samples, { ...run, side }, floor))), concrete),
  );
  group.add(interior);
  group.userData.interior = interior;

  // Maa holvin päällä
  const steps = Array.from({ length: 17 }, (_, j) => j / 8 - 1);
  const cover = sweep(samples, run, (i) => steps.map((t) => {
    const side = t < 0 ? -1 : 1;
    const offset = Math.abs(t) * (sides[side][i].reach + 0.5);
    return [t * (sides[side][i].reach + 0.5), profile(i, side, Math.min(offset, sides[side][i].reach)) - samples[i].position.y];
  }));
  group.add(new THREE.Mesh(cover, earth));

  for (const [i, out] of [[first, -1], [last, 1]]) {
    const { position, tangent } = samples[i];
    const top = steps.map((t) => {
      const side = t < 0 ? -1 : 1;
      const reach = Math.abs(t) * sides[side][i].reach;
      return new THREE.Vector2(t * sides[side][i].reach, profile(i, side, reach) - position.y + 0.35);
    });
    const outline = new THREE.Shape([new THREE.Vector2(top[0].x, Math.min(top[0].y, 0) - 4), new THREE.Vector2(top.at(-1).x, Math.min(top.at(-1).y, 0) - 4), ...top.reverse()]);
    outline.holes.push(new THREE.Path(arch.map(([across, up]) => new THREE.Vector2(across, up))));
    const face = new THREE.ExtrudeGeometry(outline, { depth: 0.7, bevelEnabled: false }).translate(0, 0, -0.35);
    // Otsan kivet mitoitetaan metreinä.
    const [spot, uv] = [face.getAttribute('position'), []];
    for (let v = 0; v < spot.count; v++) uv.push(spot.getX(v) + spot.getZ(v), spot.getY(v) + 10);
    face.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    face.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(spot.count).fill(WALL_KIND.masonry), 1));
    const portal = new THREE.Mesh(face, material);
    // Holvin kivikehys
    const ring = new THREE.Mesh(sweep([{ position: new THREE.Vector3(), right: new THREE.Vector3(1, 0, 0) }, { position: new THREE.Vector3(0, 0, -1.1), right: new THREE.Vector3(1, 0, 0) }], { side: 1, first: 0, length: 1 },
      [...arch.map(([x, y]) => [x * 1.075, y * 1.075])]), new THREE.MeshLambertMaterial({ color: 0x77756f, side: THREE.DoubleSide }));
    ring.position.z = 0.55;
    portal.add(ring);
    portal.position.copy(position);
    portal.rotation.y = Math.atan2(-tangent.x, -tangent.z);
    portal.position.addScaledVector(tangent, out * 0.1);
    group.add(portal);
  }

  // Valaisinrivi katossa
  const strips = [];
  for (let i = first + 4; i < last - 2; i += 6) {
    const { position: { x, y, z }, tangent } = samples[i];
    strips.push({ x, y: y + 7.2, z, turn: Math.atan2(-tangent.x, -tangent.z) });
  }
  group.add(repeatModel(new THREE.BoxGeometry(0.5, 0.12, 2.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(lampColor).multiplyScalar(2.2) }), strips));
  return group;
}

/** Tasaiset kuvat: varoitusmerkit ja peilit. boards: { x, y, z, turn, size, image }. */
function createSigns(boards, mirrors, day) {
  const map = createSignTexture();
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x55534e, alphaTest: 0.5 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float image;\n${shader.vertexShader}`
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vEmissiveMapUv.x = (mix(0.004, 0.996, uv.x) + image) / 8.0;');
  };
  material.customProgramCacheKey = () => 'mountain-sign';
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.setAttribute('image', new THREE.InstancedBufferAttribute(Float32Array.from(boards, ({ image }) => image), 1));
  const poles = boards.map(({ x, z, ground, y }) => ({ x, y: ground, z, scale: y - ground + 0.3 }));
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.036, 0.036, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x7a7f84, side: THREE.DoubleSide }), poles.length);
  const matrix = new THREE.Matrix4();
  poles.forEach(({ x, y, z, scale }, i) => pole.setMatrixAt(i, matrix.makeScale(1, scale, 1).setPosition(x, y, z)));
  return [
    repeatModel(plane, material, boards.map((board) => ({ ...board, scale: board.size, x: board.x + Math.sin(board.turn) * 0.06, z: board.z + Math.cos(board.turn) * 0.06 }))),
    pole,
    repeatModel(new THREE.CircleGeometry(0.45, 24).rotateY(Math.PI / 2).translate(0.135, 2.6, 0), new THREE.MeshBasicMaterial({ map: createMirrorTexture(day) }), mirrors),
  ];
}

/** Puiden, seinämien ja harjanteiden varjot sekä tunnelin katto. */
function createShade({ shape, trees }, samples, sun) {
  const casters = trees.map((tree) => ({ x: tree.x, z: tree.z, height: tree.height, width: spreadOf(tree), kind: 'spruce' }));
  return createSunShade(samples, casters, sun.from, shape.surfaceAt, shape.tunnel);
}

/** Vuoristotien maisema: rinteet, seinämät, kaiteet, tunneli, metsä, esineet ja laakso. Päivällä (sun) paistaa aurinko. */
export function createMountain(track, surfaces, { ground, lamps, fog, sun }, plan = planMountain(track)) {
  const day = Boolean(sun);
  const { shape } = plan;
  const { samples } = track;
  const group = new THREE.Group();
  const earth = createSlopeMaterial(surfaces, ground.color, day);
  const wall = createWallMaterial(surfaces.noise, day);

  for (const geometry of [...createTerrain(shape), ...createVerges(shape)]) {
    const mesh = new THREE.Mesh(geometry, earth);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0.6; // tien jälkeen, jotta peittoon jäävää maata ei lasketa
    group.add(mesh);
  }
  for (const geometry of createWalls(shape, plan.walls)) group.add(new THREE.Mesh(geometry, wall));

  // Matalat kivimuurit, levähdyspaikan reunakivi ja kallion alla kulkeva sadevesikouru
  const stones = plan.parapets.map((run) => sweep(samples, run, (i) => {
    const inner = RAIL + (run.around ? shape.sides[run.side][i].foot - WALL : 0);
    return [[inner, -0.1], [inner + 0.04, run.height], [inner + 0.42, run.height], [inner + 0.46, -0.6]];
  }, WALL_KIND.masonry));
  group.add(new THREE.Mesh(mergeGeometries(stones), wall));
  // Levähdyspaikka on soralla.
  const gravel = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0x5a5850 }), { wetness: 0, grain: 0.5, look: 'gravel' });
  const [first, last] = shape.layby;
  const pocket = new THREE.Mesh(sweep(samples, { side: LAYBY.side, first: first - 14, length: last - first + 28 },
    (i) => [[ROAD_WIDTH / 2 + 2.3, 0.024], [shape.sides[LAYBY.side][i].foot - 0.05, 0.024]]), gravel);
  pocket.receiveShadow = true;
  pocket.renderOrder = 0.5;
  group.add(pocket);
  const gutter = new THREE.MeshLambertMaterial({ color: 0x73736e });
  gutter.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGutter;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGutter = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGutter;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float slot = smoothstep(0.20, 0.24, vGutter.y) * smoothstep(0.60, 0.56, vGutter.y);
        float lid = step(0.72, fract(vGutter.x / 4.8));
        float gap = smoothstep(0.47, 0.49, abs(fract(vGutter.x / 1.2) - 0.5));
        diffuseColor.rgb *= mix(1.0, 0.12, slot * (1.0 - lid)) * (1.0 - 0.5 * gap);
      `);
  };
  gutter.customProgramCacheKey = () => 'gutter';
  const drains = new THREE.Mesh(mergeGeometries(plan.walls.map((run) => sweep(samples, run, [[WALL - 1.0, 0.035], [WALL - 0.2, 0.035]]))), gutter);
  drains.receiveShadow = true;
  const tunnel = createTunnel(shape, wall, earth, lamps, day);
  group.add(drains, createRails(shape, plan.rails), tunnel);
  if (day) {
    const sunShade = createShade(plan, samples, sun);
    surfaces.setCanopy(sunShade);
    Object.assign(group.userData, { sunShade, interior: tunnel.userData.interior });
  }

  const rock = createRock(createRandom(5));
  const boulders = createRockMaterial(surfaces.noise);
  for (const area of byArea(plan.stones)) group.add(onlyNear([repeatModel(rock, boulders, area)], 70));

  const props = createPropMaterial();
  const models = { ...MOUNTAIN_MODELS, sedan: MODELS.sedan, van: MODELS.van };
  for (const [name, places] of Object.entries(plan.props)) group.add(repeatModel(buildModel(models[name](!day)), props, places));
  group.add(...createSigns(plan.signs, plan.props.mirror, day));
  group.add(createMountainForest(plan, day), createBackdrop(plan, surfaces.noise, fog, sun));
  return group;
}
