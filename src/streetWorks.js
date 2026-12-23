import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LANE_HALF } from './crossStreets.js';
import { onlyNear } from './detail.js';
import { NEON } from './neon.js';
import { distanceToRoad } from './proximity.js';
import { box, buildModel, byArea, createPropMaterial, isOffRoad, repeatModel, roadside, tube, unlit } from './props.js';
import { EDGE_OFFSET } from './road.js';

const POST = EDGE_OFFSET + 0.55; // liikennemerkin tolppa keskilinjasta
const SIGN = 0.66; // merkin halkaisija (m)
const SIGNS = { keepRight: 0, crossing: 1, noStopping: 2, limit: 3 };
const ISLAND = [1.7, 6.4]; // saarekkeen leveys ja pituus
const ZEBRA = 3; // poikkikadun suojatien pituus (m)
const BOARD = { width: 2.1, height: 6.6, offset: EDGE_OFFSET + 1.9 }; // hintataulu jalkakäytävällä
export const CRANE = { height: 66, jib: 46, tail: 14 };

/** Merkit ja työmaat kadun varrella. Kaikki ovat ajettavan alueen ulkopuolella. */
export function planStreetWorks(samples, streets, crossings, [first, last], isTaken = () => false) {
  const count = samples.length;
  const inTunnel = (i) => i > first - 5 && i < last + 5;
  const signs = [];
  const place = (i, side, image) => {
    const sample = samples[(i + count) % count];
    const spot = { ...roadside(sample, side, POST), turn: Math.atan2(-sample.tangent.x, -sample.tangent.z), image };
    if (!inTunnel(i) && isOffRoad(samples, spot, SIGN, 0.2, EDGE_OFFSET) && !isTaken(spot.x, spot.z)) signs.push(spot);
  };
  const near = (i, reach) => crossings.some((at) => Math.abs(i - at * count) < reach);
  for (const at of crossings) for (const side of [-1, 1]) place(Math.round(at * count) - 5, side, SIGNS.crossing);
  for (let i = 30, n = 0; i < count; i += 55, n++) if (!near(i, 14)) place(i, 1, n % 3 ? SIGNS.noStopping : SIGNS.limit);

  const [islands, zebras, blocks, cabins, nets] = [[], [], [], [], []];
  streets.forEach(({ x, z, along, length }, n) => {
    const at = (ahead, across = 0) => ({ x: x + along.x * ahead - along.z * across, z: z + along.z * ahead + along.x * across });
    const gap = (ahead) => Math.min(...[-LANE_HALF, 0, LANE_HALF].map((across) => {
      const spot = at(ahead, across);
      return distanceToRoad(samples, spot.x, spot.z, 40);
    }));
    let start = 0;
    while (start < length && gap(start) < EDGE_OFFSET + 2) start += 0.4;
    if (start + 18 > length) return;
    const turn = Math.atan2(-along.x, -along.z); // +z radalle päin
    zebras.push({ ...at(start + ZEBRA / 2), turn });
    const middle = start + ZEBRA + 1 + ISLAND[1] / 2;
    if (n % 3 === 1) {
      // Työmaa: parakki ja sen edessä verkkoaidat
      cabins.push({ ...at(middle + 4.5, -1.4), turn });
      for (const across of [-3.3, -1.1, 1.1, 3.3]) nets.push({ ...at(middle - 1.5, across), turn });
      for (const across of [-2.2, 0, 2.2]) blocks.push({ ...at(middle - 2.5, across), turn });
    } else {
      islands.push({ ...at(middle), turn });
      signs.push({ ...at(middle - ISLAND[1] / 2 + 0.6), turn, image: SIGNS.keepRight });
      for (const across of [-3.2, 3.2]) blocks.push({ ...at(middle + 3, across), turn });
    }
  });
  return { signs, islands, zebras, blocks, cabins, nets };
}

/** Huoltoaseman hintataulut: spots [osuus kierroksesta, puoli]. */
export const planPriceBoards = (samples, spots) => spots.map(([at, side]) => {
  const sample = samples[Math.round(at * samples.length)];
  return { ...roadside(sample, side, BOARD.offset), turn: Math.atan2(-sample.tangent.x, -sample.tangent.z) };
});

/** Suomalaiset merkit vierekkäin: ajosuunta, suojatie, pysäyttäminen kielletty ja nopeusrajoitus. */
function createSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  const [blue, red, yellow] = ['#1550a8', '#c01d1a', '#edbb1c'];
  const disc = (n, radius, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(n * 128 + 64, 64, radius, 0, Math.PI * 2);
    c.fill();
  };
  const shape = (color, points) => {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.fill();
  };
  disc(0, 62, '#f2f2ee');
  disc(0, 57, blue);
  c.save();
  c.translate(64, 64);
  c.rotate(Math.PI / 4);
  shape('#f2f2ee', [[-42, -9], [8, -9], [8, -28], [44, 0], [8, 28], [8, 9], [-42, 9]]);
  c.restore();
  shape('#f2f2ee', [[130, 2], [254, 2], [254, 126], [130, 126]]);
  shape(blue, [[135, 7], [249, 7], [249, 121], [135, 121]]);
  shape('#f2f2ee', [[192, 16], [240, 104], [144, 104]]);
  c.fillStyle = '#14161a';
  c.beginPath();
  c.arc(193, 47, 6, 0, Math.PI * 2);
  c.fill();
  shape('#14161a', [[188, 54], [198, 54], [206, 70], [203, 73], [198, 65], [198, 74], [209, 93], [204, 96], [193, 79], [184, 96], [178, 93], [188, 74], [188, 65], [181, 73], [178, 70]]);
  for (const x of [156, 170, 184, 198, 212]) shape('#14161a', [[x, 98], [x + 8, 98], [x + 8, 102], [x, 102]]);
  disc(2, 62, red);
  disc(2, 48, blue);
  c.strokeStyle = red;
  c.lineWidth = 12;
  for (const way of [-1, 1]) {
    c.beginPath();
    c.moveTo(320 - 36, 64 - 36 * way);
    c.lineTo(320 + 36, 64 + 36 * way);
    c.stroke();
  }
  disc(3, 62, red);
  disc(3, 47, yellow);
  c.fillStyle = '#121212';
  c.font = "700 58px Bahnschrift, 'Segoe UI', sans-serif";
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('40', 448, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createSigns(signs) {
  const texture = createSignTexture();
  const material = new THREE.MeshLambertMaterial({ map: texture, emissiveMap: texture, emissive: 0x303030, alphaTest: 0.5 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float image;\n${shader.vertexShader}`
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vEmissiveMapUv.x = (uv.x + image) / 4.0;');
  };
  material.customProgramCacheKey = () => 'street-sign';
  material.userData.retro = 3; // heijastava kalvo hohtaa ajovaloissa
  const [steel, dummy] = [new THREE.MeshLambertMaterial({ color: 0x777b80 }), new THREE.Object3D()];
  const pole = new THREE.CylinderGeometry(0.035, 0.035, 2.75, 6).translate(0, 1.375, 0);
  const back = new THREE.CylinderGeometry(SIGN / 2, SIGN / 2, 0.02, 14).rotateX(Math.PI / 2).translate(0, 2.4, 0.045);
  const stand = mergeGeometries([pole, back]);
  return byArea(signs).map((area) => {
    const plane = new THREE.PlaneGeometry(SIGN, SIGN).translate(0, 2.4, 0.06);
    plane.setAttribute('image', new THREE.InstancedBufferAttribute(Float32Array.from(area, ({ image }) => image), 1));
    const meshes = [new THREE.InstancedMesh(plane, material, area.length), new THREE.InstancedMesh(stand, steel, area.length)];
    area.forEach(({ x, z, turn }, i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.y = turn;
      dummy.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(i, dummy.matrix);
    });
    return onlyNear(meshes, 120);
  });
}

const ISLAND_MODEL = () => [
  box([ISLAND[0], 0.2, ISLAND[1]], [0, 0.1, 0], 0x86847e), box([ISLAND[0] - 0.4, 0.03, ISLAND[1] - 0.4], [0, 0.21, 0], 0x55544f),
  // Betonipainot, joiden päissä on keltainen heijastava raita
  ...[1.3, 0.1].flatMap((z) => [
    box([1.0, 0.5, 0.62], [0, 0.46, z], 0x99958a), box([0.7, 0.16, 0.44], [0, 0.78, z], 0x99958a), box([1.02, 0.16, 0.64], [0, 0.5, z], 0xd9a81e, { glow: 0xffb020, power: 0.05 }),
  ]),
];
const BLOCK_MODEL = () => [
  box([2, 0.24, 0.6], [0, 0.12, 0], 0x8b8881), box([2, 0.3, 0.36], [0, 0.38, 0], 0x949189), box([2, 0.38, 0.2], [0, 0.7, 0], 0x9b988f),
  ...[-0.7, 0.7].map((x) => box([0.24, 0.1, 0.22], [x, 0.78, 0], 0xd9a81e, { glow: 0xffb020, power: 0.12 })),
];
/** Työmaaparakki, jonka ovi ja valaistu ikkuna ovat radalle päin. */
const CABIN_MODEL = () => [
  box([5.6, 2.5, 2.4], [0, 1.5, 0], 0x23292c), box([5.8, 0.16, 2.6], [0, 2.82, 0], 0x5a5f62), ...[-2.4, 2.4].map((x) => box([0.3, 0.3, 2.2], [x, 0.15, 0], 0x77756f)),
  box([0.95, 2, 0.05], [-1.7, 1.35, 1.22], 0x6d7376), box([1.7, 0.95, 0.05], [0.9, 1.8, 1.22], 0x000000, { glow: 0xffc27a, power: 0.8 }), box([0.06, 0.95, 0.08], [0.9, 1.8, 1.23], 0x9a9d9e),
  box([0.3, 0.12, 0.2], [-1.7, 2.62, 1.3], 0xffffff, { glow: 0xffdca8, power: 2.5 }),
];
/** Valkoinen suojaverkkoaita, jossa on oranssit raidat. */
const NET_MODEL = () => [
  ...[-1.05, 1.05].flatMap((x) => [box([0.05, 1.25, 0.05], [x, 0.63, 0], 0x9a9c9e), box([0.16, 0.1, 0.6], [x, 0.05, 0], 0x5d5f61)]),
  ...Array.from({ length: 14 }, (_, i) => box([0.07, 0.86, 0.02], [(i - 6.5) * 0.155, 0.68, 0], 0xbdbab2, { glow: 0xffffff, power: 0.012 })),
  ...[1.14, 0.22].map((y) => box([2.1, 0.15, 0.03], [0, y, 0], 0xc8501c, { glow: 0xff5a1a, power: 0.06 })),
];
const BOARD_MODEL = () => [
  box([BOARD.width, BOARD.height - 2, 0.4], [0, BOARD.height / 2 + 1, 0], 0x1a1c1f), box([BOARD.width, 2, 0.46], [0, 1, 0], 0xa39f94, { glow: 0xffe0b0, power: 0.05 }),
  box([BOARD.width + 0.12, 0.1, 0.5], [0, BOARD.height, 0], 0x8c9094), ...[4.55, 3.75, 2.95].map((y) => box([BOARD.width, 0.04, 0.42], [0, y, 0], 0x70757a)),
];
/** Torninosturi: ristikkomasto, puomi (+x), vastapaino ja lentoestevalot. */
const CRANE_MODEL = () => {
  const { height, jib, tail } = CRANE;
  const [yellow, faint] = [0xb8862a, { glow: 0xffb050, power: 0.022 }];
  const steps = Math.round(height / 3);
  return [
    ...[-0.8, 0.8].flatMap((x) => [-0.8, 0.8].map((z) => box([0.2, height, 0.2], [x, height / 2, z], yellow, faint))),
    ...Array.from({ length: steps }, (_, i) => box([0.12, 3.4, 0.12], [0, (i + 0.5) * 3, i % 2 ? 0.8 : -0.8], yellow, { ...faint, rz: i % 4 < 2 ? 0.49 : -0.49 })),
    ...[-0.6, 0.6].map((z) => box([jib + tail, 0.2, 0.2], [(jib - tail) / 2, height, z], yellow, faint)), box([jib - 2, 0.2, 0.2], [jib / 2, height + 1.5, 0], yellow, faint),
    ...Array.from({ length: Math.floor(jib / 2) }, (_, i) => box([0.1, 1.9, 0.1], [i * 2 + 1.5, height + 0.75, 0], yellow, { ...faint, rz: i % 2 ? 0.6 : -0.6 })),
    box([0.3, 7, 0.3], [0, height + 3.5, 0], yellow, faint), box([3.4, 2.2, 1.6], [-tail + 2, height - 0.9, 0], 0x77756f),
    box([1.5, 1.8, 1.4], [1.3, height - 1.2, 1.3], 0x2a3034, { glow: 0xffd6a0, power: 0.25 }),
    box([0.06, 22, 0.06], [jib * 0.7, height - 11, 0], 0x3a3c40),
    ...[[0, height + 7.2], [jib, height + 0.6], [-tail, height + 0.6]].map(([x, y]) => box([0.7, 0.7, 0.7], [x, y, 0], 0x7a2018, { glow: 0xff2a1c, power: 3 })),
  ];
};

/** Merkit, saarekkeet, työmaat, hintataulut ja nosturit. Palauttaa myös taulujen valot. */
export function createStreetWorks({ signs, islands, zebras, blocks, cabins, nets }, priceBoards, cranes, surfaces, { asphalt, wetness }, day = false) {
  const object = new THREE.Group();
  object.add(...createSigns(signs));
  if (zebras.length) {
    const bars = zebras.flatMap(({ x, z, turn }) => Array.from({ length: 8 }, (_, i) => (
      new THREE.PlaneGeometry(0.54, ZEBRA).rotateX(-Math.PI / 2).translate((i - 3.5) * 1.1, 0.078, 0).rotateY(turn).translate(x, 0, z)
    )));
    const zebra = new THREE.Mesh(mergeGeometries(bars), surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xc2c4c4 }), { wetness, grain: 0.3, asphalt: true, paintedOn: asphalt }));
    zebra.renderOrder = 0.25;
    object.add(zebra);
  }
  const plain = createPropMaterial();
  for (const [parts, places, reach] of [
    [ISLAND_MODEL, islands, 120], [BLOCK_MODEL, blocks, 110], [CABIN_MODEL, cabins, 150], [NET_MODEL, nets, 110], [BOARD_MODEL, priceBoards, 200],
  ]) {
    const model = day ? unlit(buildModel(parts())) : buildModel(parts());
    for (const area of byArea(places)) object.add(onlyNear([repeatModel(model, plain, area)], reach));
  }
  if (cranes.length) object.add(repeatModel(day ? unlit(buildModel(CRANE_MODEL())) : buildModel(CRANE_MODEL()), plain, cranes));

  const dummy = new THREE.Object3D();
  const lights = priceBoards.flatMap(({ x, z, turn }) => [0, Math.PI].flatMap((flip) => [
    [5.55, 6.4, NEON.mark, 0xf4f6ff, 0.8], [4.15, 1.9, NEON.prices[0], 0xff1c10, 1.5], [3.35, 1.9, NEON.prices[1], 0xff1c10, 1.5], [2.5, 1.9, NEON.prices[0], 0x22ff7a, 0.9],
  ].map(([y, wide, image, color, brightness]) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = turn + flip;
    dummy.translateZ(0.24);
    dummy.scale.set(wide, wide / 4, 1);
    dummy.updateMatrix();
    return { matrix: dummy.matrix.clone(), image, color, brightness };
  })));
  return { object, lights };
}

/** Työmaiden ja taulujen varjot päivällä. */
export const worksShade = ({ islands, blocks, cabins, nets }, priceBoards, cranes) => [
  ...islands.map((spot) => ({ ...spot, width: 1, length: 1.9, height: 0.8, thin: true })),
  ...blocks.map((spot) => ({ ...spot, width: 2, length: 0.4, height: 0.88, thin: true })),
  ...cabins.map((spot) => ({ ...spot, width: 5.7, length: 2.5, height: 2.9 })),
  ...nets.map((spot) => ({ ...spot, width: 2.1, length: 0.06, height: 1.2, thin: true })),
  ...priceBoards.map((spot) => ({ ...spot, width: BOARD.width, length: 0.44, height: BOARD.height, thin: true })),
  ...cranes.map((spot) => ({ ...spot, width: 1.4, length: 1.4, height: CRANE.height, thin: true })),
];
