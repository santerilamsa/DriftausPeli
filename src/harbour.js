import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOG_AMOUNT } from './atmosphere.js';
import { onlyNear } from './detail.js';
import { createContactShadows } from './groundDetails.js';
import { distanceToRoad } from './proximity.js';
import { MODELS, assemble, box, buildModel, byArea, createPropMaterial, createTyreStacks, isOffRoad, paint, repeatModel, roadside, unlit } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createRoadsigns } from './roadsigns.js';
import { createSea } from './sea.js';
import { createSunShade } from './sunShade.js';

const CONTAINER = [6.06, 2.6, 2.44];
const CONTAINER_COLORS = [0x7f3a2b, 0x35536f, 0x47624f, 0x9a6d35, 0x84888c, 0x5e3a38, 0x3d6467, 0xa9a599, 0x6d3f2c, 0x2f4258]; // meri-ilman haalistamia
const YARD_RIGHT = 15; // konttien raja laiturin puolella
const YARD_MARGIN = 62; // konttikenttä jatkuu näin kauas radan ulkopuolelle
const WATER_LEVEL = -1.8;
const MAST_GAP = 82; // valonheitinmastojen väli (m)
const QUAY_ROOM = 13; // konttien etäisyys laiturin pohjoisreunasta
const CRANES = [-118, -36, 46, 128]; // nosturien paikat laiturilla (z)
// Laivat laiturissa: z on paikka itälaiturilla, x pohjoislaiturilla.
const SHIPS = [{ z: -46, hull: 0x2c4a74 }, { z: 121, hull: 0x23553f }, { x: -196, hull: 0x6a2c26 }];
const SHED = [15, 35];
const FLOOD_REACH = 48;
const DAY_PAINT = 1.75; // konttien maalin kirkkaus päivällä: aaltopellin kuva itse on tumma
const FACES = 8; // kontin kuvarivit: kuusi kylkeä, ovipääty ja katto

/** Konttien pinnat: kylkiä keksittyjen varustamoiden nimillä, ovipääty ja katto. Väri tulee kontista itsestään. */
function createCorrugation() {
  const [width, height] = [1024, 256];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height * FACES;
  const context = canvas.getContext('2d');
  const random = createRandom(3);
  const rect = (color, x, y, w, h) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  const names = [null, 'NORDLAST', 'MERIKE', null, 'POLARVIK', 'SAIMARE'];
  for (let row = 0; row < FACES; row++) {
    context.save();
    context.translate(0, row * height);
    rect('#a4a4a4', 0, 0, width, height);
    // Aurinko on haalistanut maalin laikuittain.
    for (let i = 0; i < 26; i++) rect(`rgb(${random() < 0.5 ? '255 250 240' : '60 56 52'} / ${0.03 + random() * 0.07})`, random() * width - 80, random() * height, 60 + random() * 260, 12 + random() * 90);
    const door = row === 6;
    const name = names[row];
    if (name) {
      context.font = "700 96px Bahnschrift, 'Segoe UI', sans-serif";
      context.globalAlpha = 0.78;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = row === 2 ? '#26282c' : '#ffffff';
      context.fillText(name, 540, 132, 760);
      rect(row === 2 ? '#26282c' : '#ffffff', 60, 70, 16, 120);
      rect(row === 2 ? '#26282c' : '#ffffff', 88, 70, 16, 120);
      context.globalAlpha = 1;
    }
    // Tunnusnumero yläkulmassa
    if (row < 6) {
      context.font = '600 21px Consolas, monospace';
      context.textAlign = 'right';
      context.textBaseline = 'middle';
      context.fillStyle = '#e8e8e4';
      context.fillText(`${['NLA', 'MRK', 'SMR'][row % 3]}U ${100000 + Math.floor(random() * 899999)} ${row}`, width - 48, 42);
    }
    // Aaltopellin varjot ja valoreunat
    if (!door) {
      for (let x = 16; x < width - 16; x += 25) {
        const ridge = context.createLinearGradient(x, 0, x + 25, 0);
        ridge.addColorStop(0, 'rgb(0 0 0 / 0.5)');
        ridge.addColorStop(0.28, 'rgb(0 0 0 / 0.12)');
        ridge.addColorStop(0.42, 'rgb(255 255 255 / 0.32)');
        ridge.addColorStop(0.75, 'rgb(255 255 255 / 0.05)');
        ridge.addColorStop(1, 'rgb(0 0 0 / 0.42)');
        rect(ridge, x, 16, 25, height - 32);
      }
    } else {
      rect('#a9a9a9', 0, 0, width, height);
      for (const half of [0, 512]) {
        rect('#c9c9c9', half + 26, 16, 460, 224);
        for (const y of [60, 118, 176]) rect('rgb(0 0 0 / 0.28)', half + 26, y, 460, 9);
        for (const x of [120, 370]) {
          rect('#e6e6e6', half + x, 10, 20, 236);
          rect('rgb(0 0 0 / 0.45)', half + x + 20, 10, 9, 236);
          rect('#5c5c5c', half + x - 30, 146, 90, 13);
        }
      }
      rect('#1b1b1b', 505, 10, 14, 236);
      for (let i = 0; i < 5; i++) rect('#f4f4f4', 650, 30 + i * 13, 130 - (i % 3) * 30, 6);
    }
    // Ruostevalumat, kolhut ja kehys
    for (let i = 0; i < 30; i++) rect(`rgb(84 48 26 / ${0.08 + random() * 0.22})`, random() * width, 10 + random() * 130, 2 + random() * 9, 40 + random() * 110);
    for (let i = 0; i < 46; i++) {
      // Ruostepesäke ja siitä alas valunut raita
      const [x, y, size] = [random() * width, random() * height, 2 + random() ** 3 * 16];
      context.fillStyle = `rgb(${70 + random() * 50} ${36 + random() * 18} 20 / ${0.35 + random() * 0.45})`;
      context.beginPath();
      context.ellipse(x, y, size, size * (0.5 + random() * 0.5), 0, 0, Math.PI * 2);
      context.fill();
      const run = context.createLinearGradient(0, y, 0, y + size * 9);
      run.addColorStop(0, 'rgb(86 46 24 / 0.4)');
      run.addColorStop(1, 'rgb(86 46 24 / 0)');
      rect(run, x - size * 0.4, y, size * 0.8, size * 9);
    }
    for (let i = 0; i < 12; i++) rect(`rgb(30 26 24 / ${0.1 + random() * 0.2})`, random() * width, height - 50 + random() * 30, 20 + random() * 90, 8 + random() * 20);
    context.strokeStyle = '#8f8f8f';
    context.lineWidth = 18;
    context.strokeRect(9, 9, width - 18, height - 18);
    for (const x of [0, width - 26]) for (const y of [0, height - 22]) rect('#3a3a3a', x, y, 26, 22);
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Valonheitinmastojen valo pisteessä, valmiiksi laskettuna kappaleiden väriin. */
function floodAt(masts, x, z) {
  return masts.reduce((sum, { x: mx, z: mz }) => sum + Math.max(1 - Math.hypot(x - mx, z - mz) / FLOOD_REACH, 0) ** 1.5, 0);
}

/** Kontti, jonka jokainen tahko saa oman kuvarivinsä. */
function createContainerGeometry(length, height, width) {
  const geometry = new THREE.BoxGeometry(length, height, width);
  const uv = geometry.getAttribute('uv');
  const face = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) {
    const side = Math.floor(i / 4); // +x, -x, +y, -y, +z, -z
    face[i] = side < 2 ? 6 : side < 4 ? 7 : -1;
  }
  geometry.setAttribute('face', new THREE.BufferAttribute(face, 1));
  return geometry;
}

/** Lika ja ruoste kohinasta maailman koordinaateissa, joten samanlaisia pintoja ei synny. low on korkeus, jonka alla roiskeet tummentavat. */
function weather(shader, noise, low, instanced = 'instanceMatrix * ') {
  shader.uniforms.dirtNoise = { value: noise };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPlace = (${instanced}vec4(position, 1.0)).xyz;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D dirtNoise;\nvarying vec3 vPlace;')
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      {
        float along = vPlace.x + vPlace.z;
        vec2 dirt = texture2D(dirtNoise, vec2(along * 0.07, vPlace.y * 0.02)).rg;
        float grime = dirt.g;
        float streak = dirt.r;
        diffuseColor.rgb *= 0.62 + 0.75 * smoothstep(0.3, 0.68, grime);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.042, 0.022), 0.4 * smoothstep(0.5, 0.72, streak) * smoothstep(0.62, 0.36, grime));
        diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(-0.05, ${low.toFixed(2)}, vPlace.y));
      }
    `);
}

/** Nosturien ja laivojen maalipinta. */
function createSteelMaterial(noise) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => weather(shader, noise, 1.5);
  material.customProgramCacheKey = () => 'steel';
  return material;
}

function createContainerMaterial(noise) {
  const material = new THREE.MeshLambertMaterial({ map: createCorrugation() });
  material.onBeforeCompile = (shader) => {
    weather(shader, noise, 0.9);
    shader.vertexShader = `attribute float face;\nattribute float look;\n${shader.vertexShader}`.replace('#include <uv_vertex>', /* glsl */ `
      #include <uv_vertex>
      vMapUv.y = (${FACES - 1}.0 - (face < 0.0 ? look : face) + clamp(uv.y, 0.006, 0.994)) / ${FACES}.0;
    `);
  };
  material.customProgramCacheKey = () => 'container';
  return material;
}

/** Valonheitinmastot vuorotellen tien kummallekin puolelle, tasaisesti koko satamaan. */
export function planMasts(samples, northEdge = -Infinity) {
  // Ensimmäinen masto valaisee laiturin pään.
  const masts = northEdge > -Infinity ? [{ x: YARD_RIGHT, z: northEdge + 5 }] : [];
  for (let i = 20; i < samples.length; i += 12) {
    const side = masts.length % 2 ? 1 : -1;
    for (const way of [side, -side]) {
      const { x, z } = roadside(samples[i], way, 22);
      if (x > YARD_RIGHT + 2 || z < northEdge + 4 || distanceToRoad(samples, x, z, 21) < 21) continue;
      if (masts.some((other) => Math.hypot(other.x - x, other.z - z) < MAST_GAP)) continue;
      masts.push({ x, z });
      break;
    }
  }
  return masts;
}

/** Kaksilaivainen halli, jonka rata kiertää: kaksi varastoa selät vastakkain, ovet kumpaankin suuntaan. */
const planHall = ({ x, z, scale }) => [0, Math.PI].map((turn) => ({ x: x + Math.cos(turn) * 7 * scale, z, turn, scale }));

/** Kierrettävän hallin päädyt: nosto-ovi, ikkunarivi, valaisimet ja peltisaumat samassa koordinaatistossa kuin varasto. */
const hallEnds = () => [-1, 1].flatMap((end) => {
  const at = (x, y, out = 0) => [x, y, end * (17.03 + out)];
  return [
    ...Array.from({ length: 14 }, (_, i) => box([0.12, 6.9, 0.08], at(i - 6.5, 3.9), 0x59626a)), box([14.1, 0.8, 0.14], at(0, 0.4), 0x44474b),
    box([5.6, 5.0, 0.16], at(1, 2.5), 0xc0a030), box([5.1, 4.7, 0.22], at(1, 2.35), 0x000000, { glow: 0xffc27a, power: 0.5 }),
    ...[1, 2, 3].map((i) => box([5.1, 0.06, 0.26], at(1, i * 1.15), 0x5b4a30)),
    ...[[-0.4, 1.7], [2.0, 1.2]].map(([x, tall], i) => box([1.5, tall, 0.28], at(x, tall / 2), i ? 0x3c5a70 : 0x5a4630)),
    ...[-5.2, -3.6, 5.2].map((x) => box([1.3, 0.8, 0.14], at(x, 6.2), 0x000000, { glow: 0xffd6a0, power: 0.5 })),
    ...[-4.4, 1, 5.4].flatMap((x) => [box([0.5, 0.16, 0.9], at(x, 5.4, 0.45), 0x222428), box([0.4, 0.06, 0.7], at(x, 5.3, 0.45), 0xffffff, { glow: 0xffdca8, power: 5 })]),
  ];
});

/** Varastot, rekat ja työkoneet varaavat paikkansa ennen kontteja. hall on radan kiertämä halli. */
export function planYard(samples, masts, random, { hall, northEdge = -Infinity } = {}) {
  const count = samples.length;
  const yard = { shed: hall ? planHall(hall) : [], truck: [], stacker: [], cargo: [] };
  const taken = masts.map(({ x, z }) => ({ x, z, reach: 3.5 }));
  for (const { x, z, scale } of yard.shed) for (const along of [-13, 0, 13]) taken.push({ x, z: z + along * scale, reach: 8.5 * scale });
  const put = (model, i, side, offset, [width, length], extra = 0) => {
    const spot = roadside(samples[((i % count) + count) % count], side, offset);
    const reach = Math.hypot(width, length) / 2;
    if (spot.x > YARD_RIGHT + 4 || spot.z < northEdge + reach + 5 || !isOffRoad(samples, spot, width, length, EDGE_OFFSET + 1.2)) return;
    if (taken.some((other) => Math.hypot(other.x - spot.x, other.z - spot.z) < other.reach + reach * 0.8)) return;
    yard[model].push({ ...spot, turn: spot.turn + extra });
    taken.push({ ...spot, reach });
  };
  for (let i = 25, side = -1; i < count; i += 110, side = -side) {
    for (let shift = 0, before = yard.shed.length; shift < 60 && yard.shed.length === before; shift += 6) {
      for (const way of [side, -side]) if (yard.shed.length === before) put('shed', i + shift, way, EDGE_OFFSET + 13, SHED);
    }
  }
  for (let i = 10; i < count; i += 46) put('truck', i + Math.floor(random() * 12), random() < 0.5 ? -1 : 1, EDGE_OFFSET + 4.2, [2.8, 15.5]);
  for (let i = 30; i < count; i += 88) put('stacker', i, random() < 0.5 ? -1 : 1, EDGE_OFFSET + 7, [4, 9], (random() - 0.5) * 1.6);
  for (let i = 4; i < count; i += 17) put('cargo', i, random() < 0.5 ? -1 : 1, EDGE_OFFSET + 3.2 + random(), [4.6, 2.2], Math.PI / 2 + (random() - 0.5) * 0.8);
  return { yard, taken };
}

/** Valonheittimien kajo maassa ja hehku mastojen päissä. */
function createFloodlight(masts) {
  const group = new THREE.Group();
  const vertices = `
    varying vec2 vAt;
    varying float vFog;
    ${FOG_AMOUNT}
    void main() {
      vAt = uv * 2.0 - 1.0;
  `;
  /** reach: kuinka suuri osa valosta mahtuu pintaan. Sen ulkopuolelle jäävää mustaa ei piirretä. */
  const make = (geometry, vertexShader, strength, reach = 1) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertices + vertexShader,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying float vFog;
        void main() {
          float fall = max(1.0 - ${(reach * reach).toFixed(3)} * dot(vAt, vAt), 0.0);
          gl_FragColor = vec4(vec3(1.0, 0.76, 0.48) * (${strength}) * (1.0 - vFog), 1.0);
          #include <colorspace_fragment>
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, masts.length);
    masts.forEach(({ x, z }, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    group.add(mesh);
  };
  make(new THREE.CircleGeometry(38, 24).rotateX(-Math.PI / 2).translate(0, 0.07, 0), /* glsl */ `
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vFog = fogAmount(distance(world.xyz, cameraPosition), world.y);
      gl_Position = projectionMatrix * viewMatrix * world;
    }`, '0.13 * fall * fall');
  make(new THREE.CircleGeometry(0.5, 16), /* glsl */ `
      vec4 world = instanceMatrix * vec4(0.0, 21.9, 0.0, 1.0);
      vFog = 0.5 * fogAmount(distance(world.xyz, cameraPosition), 21.9);
      gl_Position = projectionMatrix * (viewMatrix * world + vec4(position.xy * 18.2, 2.5, 0.0));
    }`, '0.10 * pow(fall, 9.0) + 0.6 * pow(fall, 70.0)', 0.7);
  return group;
}

/** Konttipinot suorina riveinä kaikkialla, missä tie ei kulje. ground on pinojen alimmat kontit. */
function createContainers(samples, masts, taken, trucks, northEdge, random, noise, day) {
  const [length, height, width] = CONTAINER;
  const items = [];
  const isClear = (x, z) => [-1, 0, 1].every((end) => [-1, 1].every((side) =>
    distanceToRoad(samples, x + (end * length) / 2, z + (side * width) / 2, EDGE_OFFSET + 1.4) >= EDGE_OFFSET + 1.4));
  const yard = new THREE.Box3().setFromPoints(samples.map(({ position }) => position)).expandByScalar(YARD_MARGIN);
  yard.min.z = Math.max(yard.min.z, northEdge + QUAY_ROOM);

  for (let row = 0, z = yard.min.z; z < yard.max.z; row++, z += width + (row % 4 === 3 ? 7 : 0.25)) {
    for (let x = yard.min.x; x < YARD_RIGHT; x += length + 0.35) {
      if (random() < 0.16 || !isClear(x, z)) continue;
      if (taken.some((spot) => Math.hypot(spot.x - x, spot.z - z) < spot.reach + 2.6)) continue;
      const stack = 1 + Math.floor(random() * 3);
      for (let level = 0; level < stack; level++) {
        items.push({ x: x + (random() - 0.5) * 0.12, y: (level + 0.5) * height, z });
      }
    }
  }
  // Rekkojen lavoilla on kaksi konttia peräkkäin.
  for (const { x, z, turn } of trucks) {
    for (const along of [1.1, -5.0]) {
      items.push({ x: x + Math.sin(turn) * along, y: 1.25 + height / 2, z: z + Math.cos(turn) * along, turn: turn + Math.PI / 2 });
    }
  }

  const group = new THREE.Group();
  const material = createContainerMaterial(noise);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (const area of byArea(items)) {
    const geometry = createContainerGeometry(length, height - 0.04, width);
    geometry.setAttribute('look', new THREE.InstancedBufferAttribute(Float32Array.from(area, () => Math.floor(random() * 6)), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, area.length);
    area.forEach(({ x, y, z, turn = 0 }, i) => {
      mesh.setMatrixAt(i, matrix.makeRotationY(turn).setPosition(x, y, z));
      color.setHex(CONTAINER_COLORS[Math.floor(random() * CONTAINER_COLORS.length)]);
      mesh.setColorAt(i, color.multiplyScalar((0.8 + random() * 0.5) * (day ? DAY_PAINT : 2.3 + 2.1 * floodAt(masts, x, z))));
    });
    group.add(mesh);
  }
  return { object: group, items, ground: items.filter(({ y, turn }) => y < height && turn === undefined) };
}

const EDGE_RUN = 26; // samaa reunaestettä peräkkäin (m)
const BARRIER = 2.06; // betoniporsaan pituus (m)

/** Ajettavan alueen reuna: vuorotellen betoniporsaita ja rengasrivejä, kuten satamassa, jossa käytetään sitä mitä löytyy. */
export function placeEdges({ samples, length }, random) {
  const spacing = length / samples.length;
  const [tyres, barriers] = [[], []];
  for (const side of [-1, 1]) {
    let last = null;
    for (let along = 0; along < length; along += 0.4) {
      const run = Math.floor(along / EDGE_RUN + (side > 0 ? 0.4 : 0));
      const concrete = (run * 7 + (side > 0 ? 3 : 0)) % 5 < 3;
      const place = Math.min(Math.floor(along / spacing), samples.length - 1);
      const spot = roadside(samples[place], side, EDGE_OFFSET + (concrete ? 0.36 : 0.55 + 0.12 * random()));
      // Välit mitataan esteestä toiseen, joten rivi pysyy tasaisena myös kaarteessa.
      const gap = concrete ? BARRIER + 0.05 : 1.16 + 0.5 * random() ** 3;
      if (last && Math.hypot(spot.x - last.x, spot.z - last.z) < gap) continue;
      last = spot;
      if (concrete) barriers.push({ ...spot, turn: spot.turn + (random() - 0.5) * 0.05, color: [0xffffff, 0xd6d2c8, 0xb9b6ae, 0xe6e2da][Math.floor(random() * 4)] });
      else {
        const roll = random();
        tyres.push({ ...spot, color: roll < 0.72 ? [0x1b1c1e, 0x222324, 0x292827][Math.floor(random() * 3)] : roll < 0.9 ? 0x6e6d68 : 0x55251f });
      }
    }
  }
  return { tyres, barriers };
}

/** Betoniporsas: leveä jalka, kapeneva yläosa, nostolenkit ja joka toisessa kulunut raidoitus. */
function barrierParts() {
  const shape = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.1], [0.17, 0.34], [0.1, 0.84], [-0.1, 0.84], [-0.17, 0.34], [-0.3, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const body = new THREE.ExtrudeGeometry(shape, { depth: BARRIER - 0.04, bevelEnabled: false }).translate(0, 0, -BARRIER / 2 + 0.02);
  return [
    paint(body, 0x6b6a65),
    box([0.62, 0.06, 0.3], [0, 0.03, -0.55], 0x1a1a1a), box([0.62, 0.06, 0.3], [0, 0.03, 0.55], 0x1a1a1a),
    ...[-0.6, 0.6].map((z) => box([0.03, 0.07, 0.16], [0, 0.87, z], 0x4a3a30)),
    box([0.215, 0.13, 0.42], [0, 0.72, -0.62], 0x8a5a1c), box([0.215, 0.13, 0.42], [0, 0.72, 0.36], 0x8a5a1c),
  ];
}

/** Laiturin konttinosturi. Puomi osoittaa merelle (+x). */
function craneParts(z) {
  const paint = 0xb0402a;
  const parts = [];
  for (const side of [-7, 7]) {
    parts.push(
      [[1, 30, 1], [21, 15, z + side], paint],
      [[1, 30, 1], [33, 15, z + side], paint],
      [[12, 1, 0.9], [27, 11, z + side], paint],
      [[16.5, 0.5, 0.5], [27, 20.5, z + side], paint, 0.95],
      [[62, 1.3, 0.9], [36, 30.5, z + side * 0.28], paint],
      [[0.4, 0.4, 14], [21 + (side + 7) * 0.857, 11, z], paint],
    );
  }
  parts.push(
    [[1, 1.2, 15], [21, 29.5, z], paint],
    [[1, 1.2, 15], [33, 29.5, z], paint],
    [[0.9, 14, 0.9], [31, 38, z], paint],
    [[35, 0.3, 0.3], [47, 38, z], 0x55585c, -0.42],
    [[9, 4, 5], [15, 33, z], 0xc9ccd0],
    [[2.6, 2.6, 2.6], [44, 28.4, z], 0xc9ccd0],
  );
  return parts;
}

function shipParts(random, quay, { z: middle = 0, hull }) {
  const x = quay + 17;
  const parts = [
    [[26, 11, 150], [x, 3, middle], hull],
    [[26.1, 0.5, 150.1], [x, 7.3, middle], 0xd8dce0],
    ...Array.from({ length: 30 }, (_, i) => [[0.12, 1.0, 0.12], [x - 13, 9, middle - 72 + i * 4.2], 0xc4c8cc]),
    [[0.1, 0.1, 122], [x - 13, 9.4, middle - 11], 0xc4c8cc],
    [[26.2, 1.6, 150.2], [x, -1.2, middle], 0x7a2a20],
    [[24, 22, 12], [x, 19, middle + 64], 0xc4c8cc],
    [[30, 3, 7], [x, 30, middle + 63], 0xc4c8cc],
    [[5, 8, 5], [x, 34, middle + 69], 0x1c2f4a],
  ];
  for (let z = middle - 68; z < middle + 52; z += 12.8) {
    for (let across = -4; across <= 4; across++) {
      const stack = 2 + Math.floor(random() * 4);
      for (let level = 0; level < stack; level++) {
        parts.push([
          [2.4, 2.5, 12.1], [x + across * 2.6, 9.8 + level * 2.6, z],
          CONTAINER_COLORS[Math.floor(random() * CONTAINER_COLORS.length)],
        ]);
      }
    }
  }
  return parts;
}

/** Valopisteet nostureissa ja laivojen ikkunoissa. */
function shipLights(quay, { z = 0 }) {
  const parts = [];
  for (let floor = 0; floor < 6; floor++) {
    for (let i = 0; i < 8; i++) {
      if ((floor * 5 + i * 3) % 7 > 1) {
        parts.push([[0.1, 0.8, 0.9], [quay + 4.95, 12 + floor * 2.8, z + 59.2 + i * 1.3], 0xffd9a0]);
        parts.push([[1.2, 0.8, 0.1], [quay + 7 + i * 2.8, 12 + floor * 2.8, z + 57.95], 0xffd9a0]);
      }
    }
  }
  // Laivan partaan valot ja pyöreät ikkunat
  for (let i = 0; i < 12; i++) parts.push([[0.3, 0.3, 0.5], [quay + 3.8, 10.2, z - 70 + i * 11], 0xfff0d0]);
  for (let i = 0; i < 26; i++) if (i % 5 !== 2) parts.push([[0.08, 0.45, 0.45], [quay + 3.94, 5.4, z - 68 + i * 5.2], 0xffcf90]);
  return parts;
}

const craneLights = () => CRANES.flatMap((z) => [
  [[0.6, 0.6, 0.6], [66, 31.6, z], 0xff3020], [[0.6, 0.6, 0.6], [31, 45.4, z], 0xff3020],
  ...[16, 27, 40, 52].map((x) => [[1.4, 0.25, 0.5], [x, 29.6, z + 2], 0xfff0d0]),
]);

/** Merimerkki laiturin kulmassa: punavalkoinen torni ja vihreä valo. */
const beaconParts = (x, z) => [
  [[3.4, 0.8, 3.4], [x, 0.4, z], 0x7c7a74],
  ...Array.from({ length: 5 }, (_, i) => [[1.7 - i * 0.16, 1.7, 1.7 - i * 0.16], [x, 1.65 + i * 1.7, z], i % 2 ? 0xd8d6d0 : 0xb0281c]),
  [[2.2, 0.2, 2.2], [x, 9.4, z], 0x33363b],
];

/** Laiturin reunan pollarit ja matala varoituspalkki, x- tai z-suuntaan. */
function quayEdge(quay, northEdge) {
  const parts = [];
  for (let along = 0; along < 560; along += 7) {
    const color = (along / 7) % 2 ? 0xc79a1e : 0x2b2c2e;
    parts.push([[7, 0.24, 0.3], [quay - 3.5 - along, 0.12, northEdge + 0.25], color]);
    if (along < 420) parts.push([[0.3, 0.24, 7], [quay - 0.25, 0.12, northEdge + 3.5 + along], color]);
    if (along % 21 === 0) parts.push([[0.55, 0.7, 0.55], [quay - 5 - along, 0.35, northEdge + 1.3], 0x25272a]);
  }
  return parts;
}

/** Varjon heittävät rakenteet (sunShade.js): kontit, varastot, työkoneet, reunaesteet, mastot, nosturit ja laivat. */
export function harbourShade({ yard, containers, barriers, masts, ships }) {
  const [width, height, length] = CONTAINER;
  const stacks = new Map(); // päällekkäiset kontit ovat yksi varjo
  const boxes = [];
  for (const { x, y, z, turn } of containers) {
    if (turn !== undefined) {
      boxes.push({ x, z, turn, width, length, height: y + height / 2, bottom: y - height / 2 });
      continue;
    }
    const key = `${Math.round(x)},${Math.round(z * 2)}`;
    const top = y + height / 2;
    if (!(stacks.get(key)?.height >= top)) stacks.set(key, { x, z, width, length, height: top });
  }
  const solid = ([size, [x, y, z], , tilt = 0]) => {
    // Vino puomi on varjossa muutama lyhyt pala.
    const count = Math.abs(tilt) > 0.2 && size[0] > 4 ? 6 : 1;
    return Array.from({ length: count }, (_, i) => {
      const along = ((i + 0.5) / count - 0.5) * size[0];
      const [cx, cy] = [x + along * Math.cos(tilt), y + along * Math.sin(tilt)];
      return { x: cx, z, width: size[0] / count, length: size[2], height: cy + size[1] / 2, bottom: Math.max(cy - size[1] / 2, 0), thin: true };
    });
  };
  return [
    ...boxes, ...stacks.values(),
    ...yard.shed.map(({ scale = 1, ...spot }) => ({ ...spot, width: 14 * scale, length: 34 * scale, height: 8 * scale })),
    ...yard.truck.flatMap(({ x, z, turn }) => [
      { x: x + Math.sin(turn) * 5.6, z: z + Math.cos(turn) * 5.6, turn, width: 2.4, length: 2.1, height: 3.4, bottom: 0.5 },
      { x, z, turn, width: 2.4, length: 13, height: 1.25, bottom: 0.4 },
    ]),
    ...yard.stacker.map((spot) => ({ ...spot, width: 2.9, length: 6.6, height: 3.2, bottom: 0.5 })),
    ...yard.cargo.map((spot) => ({ ...spot, width: 3.6, length: 1.4, height: 0.9, thin: true })),
    ...barriers.map((spot) => ({ ...spot, width: 0.4, length: BARRIER, height: 0.8, thin: true })),
    ...masts.map(({ x, z }) => ({ x, z, width: 0.6, length: 0.6, height: 22, thin: true })),
    ...CRANES.flatMap(craneParts).flatMap(solid),
    ...ships,
  ];
}

/** Laivan runko, kansilasti ja komentosilta varjoina laiturilla. */
const shipShade = (quay, northEdge) => SHIPS.flatMap(({ x, z = 0 }) => [
  [26, 150, 0, 8.5], [24, 116, -8, 18], [24, 12, 64, 30],
].map(([wide, long, along, height]) => (x === undefined
  ? { x: quay + 17, z: z + along, width: wide, length: long, height, thin: true }
  : { x: x + along, z: northEdge - 17, width: long, length: wide, height, thin: true })));

/** Konttisatama: varastot, laituri, nosturit, laivat ja meri. Päivällä (sun) valonheittimet ovat sammuksissa ja rakenteilla on varjot. */
export function createHarbour(track, surfaces, theme) {
  const { ground: { eastEdge: quay, northEdge }, hall, sun } = theme;
  const day = Boolean(sun);
  const ready = (parts) => (day ? unlit(buildModel(parts)) : buildModel(parts));
  const { samples } = track;
  const masts = planMasts(samples, northEdge);
  const random = createRandom(21);
  const group = new THREE.Group();
  const steel = createSteelMaterial(surfaces.noise);

  // Meri jatkuu laiturin itä- ja pohjoispuolella, muttei maan alla.
  const bay = mergeGeometries([
    new THREE.PlaneGeometry(600, 1200).rotateX(-Math.PI / 2).translate(quay + 300, 0, -50),
    new THREE.PlaneGeometry(1000, 490).rotateX(-Math.PI / 2).translate(quay - 500, 0, northEdge - 245),
  ]);
  const sea = day ? createSea(bay, theme, surfaces.noise) : null;
  const water = sea?.object ?? new THREE.Mesh(bay, surfaces.apply(new THREE.MeshLambertMaterial({ color: 0x0a0f16 }), { wetness: 1, grain: 0.4 }));
  water.position.y = WATER_LEVEL;

  const { yard, taken } = planYard(samples, masts, random, { hall, northEdge });
  const plain = createPropMaterial();
  const machines = { shed: () => 0xffffff, truck: (i) => [0x8a3a2c, 0x35536f, 0xb9b7af, 0x47624f][i % 4], stacker: () => 0xe0a020, cargo: () => 0xffffff };
  for (const [model, places] of Object.entries(yard)) {
    const geometry = ready(MODELS[model]());
    const lit = places.map((place, i) => ({ ...place, color: new THREE.Color(machines[model](i)).multiplyScalar(day ? 1 : 1.1 + 1.6 * floodAt(masts, place.x, place.z)) }));
    for (const area of byArea(lit, 140)) {
      const mesh = repeatModel(geometry, plain, area);
      group.add(model === 'cargo' ? onlyNear([mesh], 130) : mesh);
    }
  }
  const containers = createContainers(samples, masts, taken, yard.truck, northEdge, random, surfaces.noise, day);
  const edges = placeEdges(track, random);
  const barrier = buildModel(barrierParts());
  const concrete = createPropMaterial();
  for (const area of byArea(edges.barriers)) group.add(onlyNear([repeatModel(barrier, concrete, area)], 170));
  // Jokainen maassa seisova esine saa varjon.
  const footprint = { truck: [2.5, 15], stacker: [3.4, 7], cargo: [4.6, 2] };
  const shaded = [
    ...containers.ground.map((spot) => ({ ...spot, width: CONTAINER[0], length: CONTAINER[2] })),
    ...edges.tyres.map((spot) => ({ ...spot, width: 0.9, length: 0.9 })),
    ...edges.barriers.map((spot) => ({ ...spot, width: 0.6, length: BARRIER })),
    ...Object.entries(footprint).flatMap(([model, [width, long]]) => yard[model].map((spot) => ({ ...spot, width, length: long }))),
    ...yard.shed.map(({ scale = 1, ...spot }) => ({ ...spot, width: 14 * scale, length: 34 * scale })),
  ];
  if (hall) group.add(repeatModel(ready(hallEnds()), plain, planHall(hall)));
  group.add(
    repeatModel(ready(MODELS.mast()), plain, masts),
    ...(day ? [] : [createFloodlight(masts)]), createRoadsigns({ samples }, { posts: false }),
    water,
    containers.object,
    createTyreStacks(edges.tyres), createContactShadows(shaded),
    assemble([
      [[1.2, 2.4, 1000], [quay - 0.6, -1.25, northEdge + 500], 0x8a8a86], // laiturin reunat
      [[1000, 2.4, 1.2], [quay - 500, -1.25, northEdge + 0.6], 0x8a8a86],
      ...quayEdge(quay, northEdge), ...beaconParts(quay - 6, northEdge + 6), ...CRANES.flatMap(craneParts),
    ], steel),
  );
  const glow = day ? new THREE.MeshLambertMaterial() : new THREE.MeshBasicMaterial({ fog: false });
  /** Päivällä lamput ovat harmaita lasikupuja ja laivan ikkunat tummia. */
  const lights = (parts, off) => (day ? parts.map(([size, place]) => [size, place, off]) : parts);
  group.add(assemble(lights([...craneLights(), [[0.8, 0.8, 0.8], [quay - 6, 9.95, northEdge + 6], 0x30ff90]], 0x8f9496), glow));
  for (const ship of SHIPS) {
    const berth = new THREE.Group();
    berth.add(assemble(shipParts(random, quay, ship), steel), assemble(lights(shipLights(quay, ship), 0x1c262e), glow));
    if (ship.x !== undefined) {
      // Itälaiturin laiva käännettynä pohjoislaituriin
      berth.rotation.y = Math.PI / 2;
      berth.position.set(ship.x, 0, northEdge + quay);
    }
    group.add(berth);
  }
  if (day) {
    const boxes = harbourShade({ yard, containers: containers.items, barriers: edges.barriers, masts, ships: shipShade(quay, northEdge) });
    const sunShade = createSunShade(samples, [], sun.from, () => 0, null, boxes);
    surfaces.setCanopy(sunShade);
    sunShade.applyTo(group);
    Object.assign(group.userData, { sunShade, update: sea.update });
  }
  return group;
}
