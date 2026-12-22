import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { MODELS, assemble, buildModel, createPropMaterial, isOffRoad, repeatModel, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createRoadsigns } from './roadsigns.js';

const CONTAINER = [6.06, 2.6, 2.44];
const CONTAINER_COLORS = [0x9c3b2c, 0x2f5f8f, 0x3f7a5a, 0xb5792c, 0x8b9096, 0x7a3550, 0x2f7f86];
const YARD = { left: -300, right: 15, top: -245, bottom: 130 };
const TYRE_STACKS = 760;
const CHUNKS = 16;
const WATER_LEVEL = -1.8;
const MASTS = [[-22, -100], [-24, 30], [-84, -140], [-128, -70], [-100, 14], [-182, 6], [-205, -105], [-255, -10], [-160, -120], [-60, 100], [-255, 60], [-160, 90]];
const FLOOD_REACH = 48;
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
    const door = row === 6;
    const name = names[row];
    if (name) {
      context.font = "800 118px Bahnschrift, 'Segoe UI', sans-serif";
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = row === 2 ? '#26282c' : '#ffffff';
      context.fillText(name, 540, 132, 760);
      rect(row === 2 ? '#26282c' : '#ffffff', 60, 70, 16, 120);
      rect(row === 2 ? '#26282c' : '#ffffff', 88, 70, 16, 120);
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
function floodAt(x, z) {
  return MASTS.reduce((sum, [mx, mz]) => sum + Math.max(1 - Math.hypot(x - mx, z - mz) / FLOOD_REACH, 0) ** 1.5, 0);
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

function createContainerMaterial() {
  const material = new THREE.MeshLambertMaterial({ map: createCorrugation() });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float face;\nattribute float look;\n${shader.vertexShader}`.replace('#include <uv_vertex>', /* glsl */ `
      #include <uv_vertex>
      vMapUv.y = (${FACES - 1}.0 - (face < 0.0 ? look : face) + clamp(uv.y, 0.006, 0.994)) / ${FACES}.0;
    `);
  };
  material.customProgramCacheKey = () => 'container';
  return material;
}

/** Varastot, rekat ja työkoneet varaavat paikkansa ennen kontteja. */
export function planYard(samples, random) {
  const count = samples.length;
  const yard = { shed: [], truck: [], stacker: [], cargo: [] };
  const taken = MASTS.map(([x, z]) => ({ x, z, reach: 3.5 }));
  const put = (model, i, side, offset, [width, length], extra = 0) => {
    const spot = roadside(samples[((i % count) + count) % count], side, offset);
    const reach = Math.hypot(width, length) / 2;
    if (spot.x > YARD.right + 4 || !isOffRoad(samples, spot, width, length, EDGE_OFFSET + 1.2)) return;
    if (taken.some((other) => Math.hypot(other.x - spot.x, other.z - spot.z) < other.reach + reach * 0.8)) return;
    yard[model].push({ ...spot, turn: spot.turn + extra });
    taken.push({ ...spot, reach });
  };
  for (const [place, side] of [[0.03, -1], [0.17, 1], [0.3, -1], [0.45, 1], [0.6, -1], [0.76, -1], [0.9, -1]]) {
    for (let shift = 0, before = yard.shed.length; shift < 60 && yard.shed.length === before; shift += 6) put('shed', Math.round(place * count) + shift, side, EDGE_OFFSET + 13, [15, 35]);
  }
  for (let i = 10; i < count; i += 46) put('truck', i + Math.floor(random() * 12), random() < 0.5 ? -1 : 1, EDGE_OFFSET + 4.2, [2.8, 15.5]);
  for (let i = 30; i < count; i += 88) put('stacker', i, random() < 0.5 ? -1 : 1, EDGE_OFFSET + 7, [4, 9], (random() - 0.5) * 1.6);
  for (let i = 4; i < count; i += 17) put('cargo', i, random() < 0.5 ? -1 : 1, EDGE_OFFSET + 3.2 + random(), [4.6, 2.2], Math.PI / 2 + (random() - 0.5) * 0.8);
  return { yard, taken };
}

/** Valonheittimien kajo maassa ja hehku mastojen päissä. */
function createFloodlight() {
  const group = new THREE.Group();
  const vertices = `
    varying vec2 vAt;
    varying float vFog;
    ${FOG_AMOUNT}
    void main() {
      vAt = uv * 2.0 - 1.0;
  `;
  const make = (geometry, vertexShader, strength) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertices + vertexShader,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying float vFog;
        void main() {
          float fall = max(1.0 - dot(vAt, vAt), 0.0);
          gl_FragColor = vec4(vec3(1.0, 0.76, 0.48) * (${strength}) * (1.0 - vFog), 1.0);
          #include <colorspace_fragment>
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, MASTS.length);
    MASTS.forEach(([x, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    group.add(mesh);
  };
  make(new THREE.PlaneGeometry(76, 76).rotateX(-Math.PI / 2).translate(0, 0.07, 0), /* glsl */ `
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vFog = fogAmount(distance(world.xyz, cameraPosition), world.y);
      gl_Position = projectionMatrix * viewMatrix * world;
    }`, '0.13 * fall * fall');
  make(new THREE.PlaneGeometry(1, 1), /* glsl */ `
      vec4 world = instanceMatrix * vec4(0.0, 21.9, 0.0, 1.0);
      vFog = 0.5 * fogAmount(distance(world.xyz, cameraPosition), 21.9);
      gl_Position = projectionMatrix * (viewMatrix * world + vec4(position.xy * 26.0, 2.5, 0.0));
    }`, '0.10 * pow(fall, 9.0) + 0.6 * pow(fall, 70.0)');
  return group;
}

/** Konttipinot suorina riveinä kaikkialla, missä tie ei kulje. */
function createContainers(samples, taken, trucks, random) {
  const [length, height, width] = CONTAINER;
  const items = [];
  const isClear = (x, z) => [-1, 0, 1].every((end) => [-1, 1].every((side) => samples.every(({ position }) =>
    Math.hypot(position.x - x - (end * length) / 2, position.z - z - (side * width) / 2) > EDGE_OFFSET + 1.4)));

  for (let row = 0, z = YARD.top; z < YARD.bottom; row++, z += width + (row % 4 === 3 ? 7 : 0.25)) {
    for (let x = YARD.left; x < YARD.right; x += length + 0.35) {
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

  const geometry = createContainerGeometry(length, height - 0.04, width);
  geometry.setAttribute('look', new THREE.InstancedBufferAttribute(Float32Array.from(items, () => Math.floor(random() * 6)), 1));
  const mesh = new THREE.InstancedMesh(geometry, createContainerMaterial(), items.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  items.forEach(({ x, y, z, turn = 0 }, i) => {
    mesh.setMatrixAt(i, matrix.makeRotationY(turn).setPosition(x, y, z));
    color.setHex(CONTAINER_COLORS[Math.floor(random() * CONTAINER_COLORS.length)]);
    mesh.setColorAt(i, color.multiplyScalar((0.85 + random() * 0.45) * (1.45 + 3 * floodAt(x, z))));
  });
  return mesh;
}

/** Rengaspinot merkitsevät ajettavan alueen reunan. */
function createTyreStacks(samples) {
  const profile = [];
  for (let tyre = 0; tyre < 3; tyre++) {
    for (const [radius, height] of [[0.4, 0], [0.5, 0.07], [0.5, 0.2], [0.4, 0.27]]) {
      profile.push(new THREE.Vector2(radius, tyre * 0.28 + height));
    }
  }
  profile.push(new THREE.Vector2(0.2, 0.83));
  const geometry = new THREE.LatheGeometry(profile, 10);
  const material = new THREE.MeshLambertMaterial();
  const group = new THREE.Group();
  const matrix = new THREE.Matrix4();
  const colors = [0x2a2b2d, 0x2a2b2d, 0xb8bcc0, 0x2a2b2d, 0x2a2b2d, 0xa33024].map((hex) => new THREE.Color(hex));
  const perChunk = Math.ceil(TYRE_STACKS / CHUNKS);

  for (let first = 0; first < TYRE_STACKS; first += perChunk) {
    const count = Math.min(perChunk, TYRE_STACKS - first);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) {
      const n = first + i;
      const { position, right } = samples[Math.floor((n / TYRE_STACKS) * samples.length)];
      const offset = (n % 2 ? 1 : -1) * (EDGE_OFFSET + 0.5);
      mesh.setMatrixAt(i, matrix.makeTranslation(position.x + right.x * offset, 0, position.z + right.z * offset));
      mesh.setColorAt(i, colors[Math.floor(n / 2) % colors.length]);
    }
    group.add(mesh);
  }
  return group;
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

function shipParts(random, quay) {
  const x = quay + 17;
  const parts = [
    [[26, 11, 150], [x, 3, -60], 0x2c4a74],
    [[26.1, 0.5, 150.1], [x, 7.3, -60], 0xd8dce0],
    ...Array.from({ length: 30 }, (_, i) => [[0.12, 1.0, 0.12], [x - 13, 9, -132 + i * 4.2], 0xc4c8cc]),
    [[0.1, 0.1, 122], [x - 13, 9.4, -71], 0xc4c8cc],
    [[26.2, 1.6, 150.2], [x, -1.2, -60], 0x7a2a20],
    [[24, 22, 12], [x, 19, 4], 0xc4c8cc],
    [[30, 3, 7], [x, 30, 3], 0xc4c8cc],
    [[5, 8, 5], [x, 34, 9], 0x1c2f4a],
  ];
  for (let z = -128; z < -8; z += 12.8) {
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

/** Valopisteet nostureissa ja laivan ikkunoissa. */
function createLightPoints(quay) {
  const parts = [];
  for (const z of [-20, -110]) {
    parts.push([[0.6, 0.6, 0.6], [66, 31.6, z], 0xff3020], [[0.6, 0.6, 0.6], [31, 45.4, z], 0xff3020]);
    for (const x of [16, 27, 40, 52]) parts.push([[1.4, 0.25, 0.5], [x, 29.6, z + 2], 0xfff0d0]);
  }
  for (let floor = 0; floor < 6; floor++) {
    for (let i = 0; i < 8; i++) {
      if ((floor * 5 + i * 3) % 7 > 1) {
        parts.push([[0.1, 0.8, 0.9], [quay + 4.95, 12 + floor * 2.8, -0.8 + i * 1.3], 0xffd9a0]);
        parts.push([[1.2, 0.8, 0.1], [quay + 7 + i * 2.8, 12 + floor * 2.8, -2.05], 0xffd9a0]);
      }
    }
  }
  // Laivan partaan valot ja pyöreät ikkunat
  for (let i = 0; i < 12; i++) parts.push([[0.3, 0.3, 0.5], [quay + 3.8, 10.2, -130 + i * 11], 0xfff0d0]);
  for (let i = 0; i < 26; i++) if (i % 5 !== 2) parts.push([[0.08, 0.45, 0.45], [quay + 3.94, 5.4, -128 + i * 5.2], 0xffcf90]);
  return assemble(parts, new THREE.MeshBasicMaterial({ fog: false }));
}

/** Konttisatama: varasto, laituri, nosturit, laiva ja meri. */
export function createHarbour({ samples }, surfaces, quay) {
  const random = createRandom(21);
  const group = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial();

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 1200).rotateX(-Math.PI / 2),
    surfaces.apply(new THREE.MeshLambertMaterial({ color: 0x0a0f16 }), { wetness: 1, grain: 0.4 }),
  );
  water.position.set(quay + 300, WATER_LEVEL, -50);

  const { yard, taken } = planYard(samples, random);
  const plain = createPropMaterial();
  const machines = { shed: () => 0xffffff, truck: (i) => [0xb23a2a, 0x2d5f94, 0xd8d6cf, 0x3b6b52][i % 4], stacker: () => 0xe0a020, cargo: () => 0xffffff };
  for (const [model, places] of Object.entries(yard)) {
    if (places.length) group.add(repeatModel(buildModel(MODELS[model]()), plain, places.map((place, i) => ({ ...place, color: new THREE.Color(machines[model](i)).multiplyScalar(1.1 + 1.6 * floodAt(place.x, place.z)) }))));
  }
  group.add(
    repeatModel(buildModel(MODELS.mast()), plain, MASTS.map(([x, z]) => ({ x, z }))),
    createFloodlight(), createRoadsigns({ samples }, { posts: false }),
    water,
    createContainers(samples, taken, yard.truck, random),
    createTyreStacks(samples),
    assemble([
      [[1.2, 2.4, 1200], [quay - 0.6, -0.95, -50], 0x8a8a86], // laiturin reuna
      ...craneParts(-20), ...craneParts(-110), ...shipParts(random, quay),
    ], paint),
    createLightPoints(quay),
  );
  return group;
}
