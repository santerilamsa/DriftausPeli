import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CIRCUIT_MODELS, STAND } from './circuitModels.js';
import { PIT_RANGE, PIT_SIDE, TYRE_WALL, WALL, pitLaneAt, planCircuit } from './circuitPlan.js';
import { createCrossedCards, createFoliageMaterial } from './forest.js';
import { MODELS, assemble, buildModel, byArea, createPropMaterial, createTyreStacks, repeatModel, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET, ROAD_WIDTH, ribbon } from './road.js';
import { onlyNear } from './detail.js';
import { createPlantTextures } from './textures.js';

const HALF = ROAD_WIDTH / 2;
const WALL_HEIGHT = 0.95;
const WALL_WIDTH = 0.3;
const TEAMS = [0xc23a2c, 0x2f6fc4, 0xe0a326, 0x3f9a63, 0xd8dcdf];
const PAINTS = [0xb9bdc2, 0x1f2226, 0x8a2420, 0x274a78, 0xd9d8d2, 0x3a5c48];
const GRID = { slots: 12, gap: 8, side: 2.6 };
const WHEEL = { x: 34, z: -352, radius: 24 }; // maailmanpyörä pääsuoran jatkeella

/** Keksittyjen yritysten mainokset: [nimi, pohjaväri, tekstin väri, raita]. */
const ADS = [
  ['VAUHTO', '#c22a22', '#f4f2ec', '#f4f2ec'], ['KIERTORENGAS', '#15181b', '#f2c02e', '#f2c02e'],
  ['HALLA ENERGIA', '#0f5fa8', '#f2f6fa', '#8fd0f5'], ['RAITA ÖLJYT', '#e6e4dc', '#17191c', '#c22a22'],
  ['NORDLAST', '#1e3a55', '#e8ecef', '#d8803a'], ['LOIMU', '#e08a1c', '#17191c', '#17191c'],
  ['TURBIINI', '#1f6b4a', '#eef2ec', '#eef2ec'], ['PIKAKUMI', '#eceae4', '#1c4c94', '#1c4c94'],
];

function toTexture(canvas, anisotropy = 4) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}
function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d') };
}

function createAdTexture() {
  const [width, height] = [768, 128];
  const { canvas, context } = createCanvas(width, height * ADS.length);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  ADS.forEach(([name, base, ink, stripe], row) => {
    const top = row * height;
    context.fillStyle = base;
    context.fillRect(0, top, width, height);
    context.fillStyle = stripe;
    if (row % 3 === 0) context.fillRect(0, top + 104, width, 10);
    if (row % 3 === 1) for (const x of [26, 52, 700, 726]) context.fillRect(x, top, 14, height);
    if (row % 3 === 2) for (const x of [30, width - 86]) { context.beginPath(); context.arc(x + 28, top + 64, 28, 0, 7); context.fill(); }
    context.fillStyle = ink;
    context.font = `${row % 2 ? 'italic ' : ''}bold ${name.length > 9 ? 70 : 88}px Bahnschrift, 'Segoe UI', sans-serif`;
    context.fillText(name, width / 2, top + (row % 3 === 0 ? 56 : 68), width * 0.74);
  });
  return toTexture(canvas, 8);
}

/** Jarrutusetäisyydet: 50, 100 ja 150 metriä mutkaan. */
function createBrakeTexture() {
  const { canvas, context } = createCanvas(128 * 3, 192);
  ['50', '100', '150'].forEach((text, i) => {
    context.fillStyle = '#ecebe6';
    context.fillRect(i * 128, 0, 128, 192);
    context.fillStyle = '#17191c';
    context.font = 'bold 62px Bahnschrift, sans-serif';
    context.textAlign = 'center';
    context.fillText(text, i * 128 + 64, 74);
    context.fillStyle = '#c22a22';
    for (let bar = 0; bar <= i; bar++) context.fillRect(i * 128 + 12, 100 + bar * 28, 104, 18);
  });
  return toTexture(canvas);
}

/** Katsojarivejä: istuvia ja seisovia ihmisiä, joista jokainen on hieman erilainen. */
function createCrowdTexture(random) {
  const [width, row] = [2048, 160];
  const { canvas, context } = createCanvas(width, row * 4);
  const pick = (values) => values[Math.floor(random() * values.length)];
  for (let line = 0; line < 4; line++) {
    const floor = (line + 1) * row;
    for (let x = 34; x < width - 34; x += 54 + random() * 22) {
      if (random() < 0.14) continue;
      const tall = random() < 0.2 ? 1.22 : 0.92 + random() * 0.14;
      const shirt = pick(['#23262b', '#2d3c55', '#7d2822', '#c9c7c0', '#5b6168', '#b3472a', '#2f5d8a', '#3f5a43', '#d0a53a', '#1a1c20']);
      const skin = pick(['#c99c7c', '#b98768', '#8d5f45', '#dab292']);
      const [head, chest] = [floor - 104 * tall, floor - 84 * tall];
      context.fillStyle = shirt;
      context.beginPath();
      context.roundRect(x - 25, chest, 50, floor - chest + 4, 15);
      context.fill();
      context.fillStyle = 'rgb(0 0 0 / 0.28)';
      context.fillRect(x - 25, floor - 26, 50, 30);
      if (random() < 0.24) {
        // Kädet ylhäällä tai puhelin kädessä
        context.strokeStyle = shirt;
        context.lineWidth = 11;
        context.beginPath();
        for (const side of [-1, 1]) { context.moveTo(x + side * 20, chest + 14); context.lineTo(x + side * 27, head - 16); }
        context.stroke();
      }
      context.fillStyle = skin;
      context.beginPath();
      context.ellipse(x, head, 12, 15, 0, 0, 7);
      context.fill();
      context.fillStyle = random() < 0.35 ? pick(['#c22a22', '#e0a326', '#e8e6e0', '#1c4c94']) : pick(['#1d1713', '#3a2a1e', '#6b5236', '#8a8580']);
      context.beginPath();
      context.ellipse(x, head - 5, 13, 12, 0, Math.PI, Math.PI * 2);
      context.fill();
    }
  }
  const texture = toTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/** Suorakulmaiset kuvapinnat: { x, y, z, turn, width, height, image }. images on kuvien määrä [vierekkäin, päällekkäin]. */
function createBoards(map, [columns, rows], glow, items) {
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: new THREE.Color().setScalar(glow) });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float image;\n${shader.vertexShader}`.replace('#include <uv_vertex>', /* glsl */ `
      #include <uv_vertex>
      vec2 grid = vec2(${columns}.0, ${rows}.0);
      vMapUv = vEmissiveMapUv = (uv * 0.985 + 0.0075 + vec2(mod(image, grid.x), grid.y - 1.0 - floor(image / grid.x))) / grid;
    `);
  };
  material.customProgramCacheKey = () => `boards-${columns}-${rows}`;
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  for (const area of byArea(items, 160)) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('image', new THREE.InstancedBufferAttribute(Float32Array.from(area, ({ image }) => image), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, area.length);
    area.forEach(({ x, y, z, turn, width, height }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = turn;
      dummy.scale.set(width, height, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(mesh);
  }
  return group;
}

/** Peräkkäisten näytepisteiden jaksot [alku, määrä], joissa ehto on voimassa. Jakso voi jatkua lähtöpaikan yli. */
function runs(count, test) {
  const start = Array.from({ length: count }, (_, i) => i).find((i) => !test(i));
  if (start === undefined) return [[0, count]];
  const found = [];
  for (let n = 1; n <= count; n++) {
    const i = (start + n) % count;
    if (!test(i)) continue;
    const last = found.at(-1);
    if (last && (last[0] + last[1]) % count === i) last[1]++;
    else found.push([i, 1]);
  }
  return found;
}

const stretch = (samples, first, length) => Array.from({ length }, (_, n) => samples[(((first + n) % samples.length) + samples.length) % samples.length]);

/** Nauha tien toisella puolella: near ja far ovat etäisyyksiä keskilinjasta. */
function sideRibbon(part, side, near, far, height, material) {
  const signed = (value) => (typeof value === 'function' ? (i) => side * value(i) : side * value);
  const [a, b] = [[signed(near), height], [signed(far), height]];
  return ribbon(part, ...(side > 0 ? [a, b] : [b, a]), material, true);
}

/** Yhdistää samaa materiaalia käyttävät nauhat yhteen piirtokutsuun. */
function joined(meshes) {
  const mesh = new THREE.Mesh(mergeGeometries(meshes.map(({ geometry }) => geometry)), meshes[0].material);
  mesh.receiveShadow = true;
  mesh.renderOrder = meshes[0].renderOrder;
  return mesh;
}

/** Puna-valkoiset reunakivet, jotka nousevat loivasti radan reunasta. */
function createKerbs(samples, kerbs, surfaces) {
  const [vertices, colors, uvs] = [[], [], []];
  const paints = [new THREE.Color(0xb02a22), new THREE.Color(0xc9c8c2)];
  for (const { side, first, last } of kerbs) {
    const part = stretch(samples, first, last - first + 1);
    const width = (n) => 1.15 * Math.min(1, n / 4, (part.length - 1 - n) / 4);
    const profile = (n) => [[HALF - 0.04, 0.05], [HALF + width(n) * 0.85, 0.05 + 0.055 * width(n)], [HALF + width(n), 0.03]];
    for (let n = 0; n < part.length - 1; n++) {
      const [from, to] = [n, n + 1].map((k) => profile(k).map(([offset, height]) => {
        const { position, right } = part[k];
        return [position.x + right.x * side * offset, height, position.z + right.z * side * offset, side * offset];
      }));
      const paint = paints[n % 2];
      for (let band = 0; band < 2; band++) {
        const quad = side > 0 ? [from[band], from[band + 1], to[band], to[band + 1]] : [from[band + 1], from[band], to[band + 1], to[band]];
        for (const corner of [0, 1, 2, 1, 3, 2]) {
          const [x, y, z, offset] = quad[corner];
          vertices.push(x, y, z);
          colors.push(paint.r, paint.g, paint.b);
          uvs.push(offset, n * 1.2);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, surfaces.apply(new THREE.MeshLambertMaterial({ vertexColors: true }), { wetness: 0, grain: 1.1 }));
  mesh.receiveShadow = true;
  mesh.renderOrder = 0.3;
  return mesh;
}

/** Sora- ja asfalttialueet mutkien ulkopuolella, varikkokaista ja huoltoalueen kenttä. */
function createPaving(samples, { runoff }, surfaces) {
  const ground = (color, look) => surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: 0.5, look });
  const materials = { gravel: ground(0x887a5c, 'gravel'), tarmac: ground(0x3c3d40, 'gravel') };
  const parts = { gravel: [], tarmac: [], band: [] };
  for (const side of [-1, 1]) {
    for (const type of ['gravel', 'tarmac']) {
      for (const [first, length] of runs(samples.length, (i) => runoff[side][i] === type)) {
        // Alue alkaa ja päättyy vinosti muurin vierestä.
        const near = (n) => HALF + (TYRE_WALL - HALF) * Math.max(1 - n / 11, 1 - (length - 1 - n) / 11, 0);
        const part = stretch(samples, first, length);
        parts[type].push(sideRibbon(part, side, near, TYRE_WALL + 0.1, 0.022, materials[type]));
        if (type === 'tarmac') parts.band.push(sideRibbon(part, side, (n) => Math.max(near(n), 8.1), (n) => Math.max(near(n), 9.2), 0.034, null));
      }
    }
  }
  const group = new THREE.Group();
  const paint = ground(0x2d5c98, 'gravel');
  for (const part of parts.band) part.material = paint;
  for (const list of Object.values(parts)) if (list.length) group.add(joined(list));

  const [first, last] = PIT_RANGE;
  const lane = stretch(samples, first, last - first + 1);
  const edge = (which, shift = 0) => (n) => pitLaneAt(first + n)[which] + shift;
  const white = ground(0xb9bab8, 'gravel');
  const pad = stretch(samples, first + 26, lane.length - 52);
  group.add(
    sideRibbon(lane, PIT_SIDE, edge(0), edge(1), 0.03, ground(0x37383b, 'gravel')),
    joined([
      sideRibbon(lane, PIT_SIDE, edge(1, -0.35), edge(1, -0.2), 0.045, white),
      sideRibbon(lane.slice(24, -24), PIT_SIDE, 17, 17.12, 0.045, white),
      sideRibbon(lane.slice(24, -24), PIT_SIDE, 13.9, 14.05, 0.045, white),
    ]),
    sideRibbon(pad, PIT_SIDE, WALL, 68, 0.014, ground(0x5a5b5d, 'concrete')),
  );
  return group;
}

/** Lähtöruudukko: jokaisen paikan etuviiva ja sivujen alut. Auto lähtee ensimmäisestä ruudusta. */
function createGrid(samples, material) {
  const quads = [];
  const quad = (along, across, length, width) => {
    const count = samples.length;
    const base = Math.round(along / 1.2);
    const { position, right, tangent } = samples[((base % count) + count) % count];
    const geometry = new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2);
    const place = new THREE.Matrix4().makeRotationY(Math.atan2(-tangent.x, -tangent.z));
    const rest = along - base * 1.2;
    place.setPosition(position.x + right.x * across + tangent.x * rest, 0.062, position.z + right.z * across + tangent.z * rest);
    geometry.applyMatrix4(place);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, across, along);
    quads.push(geometry);
  };
  for (let slot = 0; slot < GRID.slots; slot++) {
    const [front, middle] = [2.9 - slot * GRID.gap, slot % 2 ? -GRID.side : GRID.side];
    quad(front, middle, 0.16, 2.5);
    for (const side of [-1, 1]) quad(front - 0.6, middle + side * 1.17, 1.2, 0.16);
  }
  const mesh = new THREE.Mesh(mergeGeometries(quads), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 0.3;
  return mesh;
}

/** Aiempien autojen rengasjäljet mutkissa, jarrutuksissa ja lähtöruuduissa. */
function createOldSkids(samples, corners, line, random) {
  const [vertices, colors, indices] = [[], [], []];
  /** Kaksi vierekkäistä jälkeä. place(t) on sivusiirtymä jäljen kohdassa 0…1. */
  const pair = (first, length, place, strength, spread = 0.74) => {
    const part = stretch(samples, first, length);
    for (const wheel of [-spread, spread]) {
      const base = vertices.length / 3;
      part.forEach(({ position, right }, n) => {
        const t = n / (length - 1);
        const alpha = strength * Math.min(1, 5 * t, 3 * (1 - t));
        for (const edge of [-0.12, 0.12]) {
          const offset = place(t) + wheel + edge;
          vertices.push(position.x + right.x * offset, 0.067, position.z + right.z * offset);
          colors.push(0.012, 0.012, 0.013, alpha);
        }
        if (n) indices.push(base + n * 2 - 2, base + n * 2 - 1, base + n * 2, base + n * 2 - 1, base + n * 2 + 1, base + n * 2);
      });
    }
  };
  for (const { first, last, way } of corners) {
    for (let mark = 0; mark < 7; mark++) {
      const from = Math.round(first - 8 + random() * (last - first) * 0.6);
      const length = Math.round(16 + random() * Math.min(last - first + 14, 44));
      const drift = (random() - 0.35) * 2.4;
      const shift = (random() - 0.5) * 3.4;
      pair(from, length, (t) => {
        const middle = line[(((from + Math.round(t * (length - 1))) % samples.length) + samples.length) % samples.length] * 0.75;
        return Math.min(Math.max(middle + shift - way * drift * t * t, -4.9), 4.9);
      }, 0.28 + random() * 0.36, 0.55 + random() * 0.3);
    }
    for (let mark = 0; mark < 3; mark++) {
      const from = first - 22 - Math.round(random() * 10);
      const middle = line[(from + samples.length) % samples.length] + (random() - 0.5) * 2;
      pair(from, 11 + Math.round(random() * 9), () => Math.min(Math.max(middle, -4.6), 4.6), 0.25 + random() * 0.3);
    }
  }
  for (let slot = 1; slot < GRID.slots; slot++) {
    pair(-Math.round((slot * GRID.gap + 1) / 1.2), 9 + Math.round(random() * 9), () => (slot % 2 ? -GRID.side : GRID.side), 0.3 + random() * 0.3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  mesh.renderOrder = 1;
  return mesh;
}

/** Betonimuurin pinta: elementtien saumat, valumat ja renkaiden mustaamat kyljet. */
function createWallMaterial(noise) {
  const material = new THREE.MeshLambertMaterial({ color: 0x9b9c99 });
  material.userData.ground = true; // kahden valonheittimen valo, ettei muuriin jää valon rajaa
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dirtNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = vec2(uv.y, position.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D dirtNoise;\nvarying vec2 vWall;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float stain = texture2D(dirtNoise, vec2(vWall.x * 0.05, vWall.y * 0.08)).g;
          float run = texture2D(dirtNoise, vec2(vWall.x * 0.6, vWall.y * 0.05)).r;
          float scuff = texture2D(dirtNoise, vec2(vWall.x * 0.021, vWall.y * 1.3)).g;
          float seam = abs(fract(vWall.x / 4.0) - 0.5) * 4.0;
          float soft = fwidth(vWall.x) + 0.02;
          diffuseColor.rgb *= 0.66 + 0.6 * stain + 0.22 * (run - 0.5);
          diffuseColor.rgb *= 1.0 - 0.62 * smoothstep(0.53, 0.66, scuff) * smoothstep(0.02, 0.2, vWall.y) * smoothstep(0.85, 0.6, vWall.y);
          diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(1.97 - soft, 2.0, seam) * min(0.06 / soft, 1.0);
          diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.22, vWall.y));
        }`);
  };
  material.customProgramCacheKey = () => 'circuit-wall';
  return material;
}

/** Betonimuuri koko radan ympäri, rengasvallit mutkien ulkopuolella ja ajoesteet varikon liittymissä. */
function createWalls(samples, { runoff, wallAt, isGate }, surfaces) {
  const count = samples.length;
  const faces = [];
  const stacks = [];
  const blockers = [];
  for (const side of [-1, 1]) {
    for (const [first, length] of runs(count, (i) => !isGate(side, i))) {
      const part = stretch(samples, first, length);
      const whole = length === count;
      if (whole) part.push(part[0]);
      const near = (n) => side * wallAt(side, (first + n) % count);
      const far = (n) => near(n) + side * WALL_WIDTH;
      const profile = [[near, 0], [near, WALL_HEIGHT], [far, WALL_HEIGHT], [far, 0]];
      if (side < 0) profile.reverse();
      for (let k = 0; k < 3; k++) faces.push(ribbon(part, profile[k], profile[k + 1], null, true));
    }
    for (const [first, length] of runs(count, (i) => isGate(side, i))) {
      for (let along = 0; along < length * 1.2; along += 2) {
        const sample = samples[(first + Math.round(along / 1.2)) % count];
        blockers.push({ ...roadside(sample, side, WALL + 0.27), color: blockers.length % 2 ? 0xc8c6c0 : 0xb23226 });
      }
    }
    for (const [first, length] of runs(count, (i) => wallAt(side, i) > TYRE_WALL - 0.02)) {
      const part = stretch(samples, first, length);
      // Pinot ovat kiinni toisissaan myös kaarteen ulkoreunalla.
      let last = null;
      part.forEach((sample, n) => {
        const next = part[Math.min(n + 1, part.length - 1)];
        for (const t of [0, 0.25, 0.5, 0.75]) {
          const [a, b] = [roadside(sample, side, EDGE_OFFSET + 0.62), roadside(next, side, EDGE_OFFSET + 0.62)];
          const spot = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
          if (last && Math.hypot(spot.x - last.x, spot.z - last.z) < 1) continue;
          last = spot;
          const block = Math.floor(stacks.length / 4) % 4;
          stacks.push({ ...spot, color: [0x9e2b22, 0x2a2b2d, 0xb4b2ab, 0x2a2b2d][block] });
        }
      });
    }
  }
  const material = createWallMaterial(surfaces.noise);
  for (const face of faces) face.material = material;
  const wall = joined(faces);
  wall.renderOrder = 0;
  const group = new THREE.Group();
  group.add(wall, createTyreStacks(stacks), repeatModel(buildModel(CIRCUIT_MODELS.blocker()), createPropMaterial(), blockers));
  return group;
}

/** Suojaverkko katsomoiden edessä muurin päällä. */
function createFence(samples, stands, wallAt, metal) {
  const { canvas, context } = createCanvas(64, 64);
  context.strokeStyle = 'rgb(190 196 202 / 0.8)';
  context.lineWidth = 3;
  for (const [a, b, c, d] of [[0, 0, 64, 64], [64, 0, 0, 64]]) {
    context.beginPath();
    context.moveTo(a, b);
    context.lineTo(c, d);
    context.stroke();
  }
  const map = toTexture(canvas, 8);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const material = new THREE.MeshBasicMaterial({ map, color: 0x7d838a, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const group = new THREE.Group();
  const meshes = [];
  const posts = [];
  for (const side of [-1, 1]) {
    const reach = new Set(stands.filter((stand) => stand.side === side).flatMap(({ index }) => Array.from({ length: 19 }, (_, i) => (index + i - 9 + samples.length) % samples.length)));
    for (const [first, length] of runs(samples.length, (i) => reach.has(i))) {
      const offset = (n) => side * (wallAt(side, (first + n) % samples.length) + 0.16);
      const mesh = ribbon(stretch(samples, first, length), [offset, WALL_HEIGHT], [offset, 3.9], material, true);
      const [uv, position] = ['uv', 'position'].map((name) => mesh.geometry.getAttribute(name));
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 4, position.getY(i) * 4);
      meshes.push(mesh);
      for (let n = 0; n < length; n += 4) posts.push(roadside(samples[(first + n) % samples.length], side, Math.abs(offset(n)) + 0.06));
    }
  }
  if (!meshes.length) return group;
  const net = joined(meshes);
  net.renderOrder = 1;
  net.receiveShadow = false;
  group.add(net, repeatModel(new THREE.CylinderGeometry(0.05, 0.05, 3.95, 6).translate(0, 1.98, 0), metal, posts));
  return group;
}

/** Katsojat katsomon riveillä. Sama malli toistuu, mutta jokainen katsomon pala näyttää eri kohdan yleisöstä. */
function createCrowd(stands, random) {
  const { length, rows, step, rise, front, base } = STAND;
  const planes = Array.from({ length: rows }, (_, row) => {
    const plane = new THREE.PlaneGeometry(length - 1.3, 1.25).rotateY(Math.PI / 2)
      .translate(front - (row + 0.62) * step, base + row * rise + 0.66, 0);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.92 + row * 0.37, (((row * 3) % 4) + 0.004 + uv.getY(i) * 0.99) / 4);
    return plane;
  });
  const map = createCrowdTexture(random);
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x3c3c40, alphaTest: 0.4, alphaToCoverage: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', /* glsl */ `
      #include <uv_vertex>
      vMapUv.x += fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.091);
      vEmissiveMapUv = vMapUv;
    `);
  };
  material.customProgramCacheKey = () => 'crowd';
  const geometry = mergeGeometries(planes);
  return byArea(stands, 120).map((area) => repeatModel(geometry, material, area));
}

/** Maailmanpyörä radan takana. Lamput näkyvät usvan läpi pääsuoralle asti. */
function createWheel({ x, z, radius }) {
  const [middle, turn] = [radius + 4, (n) => (n * Math.PI) / 180];
  const frame = [];
  const lights = [];
  for (const depth of [-1.4, 1.4]) {
    for (let n = 0; n < 360; n += 10) {
      const angle = turn(n + 5);
      frame.push([[radius * 0.176, 0.3, 0.3], [x + Math.cos(angle) * radius, middle + Math.sin(angle) * radius, z + depth], 0x6b7178, angle + Math.PI / 2]);
    }
    for (let n = 0; n < 180; n += 22.5) frame.push([[radius * 2, 0.16, 0.16], [x, middle, z + depth], 0x5a6067, turn(n)]);
    for (const side of [-1, 1]) frame.push([[0.7, middle + 2, 0.7], [x + side * 6, middle / 2, z + depth * 2.4], 0x7a8087, side * 0.21]);
  }
  for (let n = 0; n < 360; n += 22.5) frame.push([[2, 2.1, 2], [x + Math.cos(turn(n)) * radius, middle + Math.sin(turn(n)) * radius - 1.3, z], [0xb8322a, 0xd8d6cf, 0x2f6fc4][(n / 22.5) % 3]]);
  for (let n = 0; n < 360; n += 5) lights.push([[1, 1, 0.3], [x + Math.cos(turn(n)) * radius, middle + Math.sin(turn(n)) * radius, z + 1.7], n % 15 ? 0xffc67a : 0xff6a4a]);
  for (let n = 0; n < 360; n += 45) {
    for (let reach = 4; reach < radius; reach += 3) lights.push([[0.8, 0.8, 0.3], [x + Math.cos(turn(n)) * reach, middle + Math.sin(turn(n)) * reach, z + 1.7], 0x7fc4ff]);
  }
  return [assemble(frame, new THREE.MeshLambertMaterial()), assemble(lights, new THREE.MeshBasicMaterial({ fog: false }))];
}

/** Puut radan ympärillä ja sisäalueella. */
function createTrees(places, random) {
  const map = createPlantTextures(false).distant;
  const kinds = [[createCrossedCards(2, 2.5, 0.45), [0, 3, 4]], [createCrossedCards(2, 2.6, 0.75), [3, 1, 4]]];
  const dummy = new THREE.Object3D();
  return kinds.flatMap(([geometry, sprites], kind) => {
    const material = createFoliageMaterial(map, 6, sprites);
    return byArea(places.filter((_, i) => (i % 3 === 0) === (kind === 1)), 130).map((area) => {
      const mesh = new THREE.InstancedMesh(geometry, material, area.length);
      area.forEach(({ x, z }, i) => {
        dummy.position.set(x, -0.1, z);
        dummy.rotation.y = random() * Math.PI;
        const width = 0.9 + random() * 0.5;
        dummy.scale.set(width, 9 + random() * 8, width);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, new THREE.Color().setHSL(0.24 + random() * 0.08, 0.16, 0.6 + random() * 0.25));
      });
      return mesh;
    });
  });
}

/** Mainokset muureissa, katsomoissa, tauluissa ja kaaressa. */
function placeAds(samples, { runoff, isGate, billboards, stands, bridges }) {
  const ads = [];
  const face = ({ x, z, turn }, out, y, width, height, image) => ads.push({
    x: x + Math.cos(turn) * out, z: z - Math.sin(turn) * out, y, turn: turn + Math.PI / 2, width, height, image: image % ADS.length,
  });
  const count = samples.length;
  for (const side of [-1, 1]) {
    for (let i = 3, n = side + 1; i < count - 4; i += 5) {
      const bend = samples[(i + count - 4) % count].tangent.angleTo(samples[(i + 4) % count].tangent);
      const free = [-4, -2, 0, 2, 4].every((step) => !runoff[side][(i + step + count) % count] && !isGate(side, (i + step + count) % count));
      // Mainokset ovat muutaman taulun ryhmissä, ja välissä näkyy paljasta betonia.
      if (bend > 0.06 || !free || Math.floor(i / 30) % 2 === 1) continue;
      const spot = roadside(samples[i], side, WALL);
      face(spot, 0.025, 0.5, 5.2, 0.8, Math.floor(n++ / 3) + side + 1);
    }
  }
  stands.forEach((stand, n) => [-4, 4].forEach((along, k) => face(
    { ...stand, x: stand.x + Math.sin(stand.turn) * along, z: stand.z + Math.cos(stand.turn) * along }, STAND.front + 0.39, STAND.base + 0.3, 7.6, 1.0, n + k * 3,
  )));
  billboards.forEach((board, n) => face(board, 0.1, 3.6, 12, 2, n * 3 + 1));
  for (const { index } of bridges) {
    const { position, tangent } = samples[index];
    for (const way of [-1, 1]) {
      for (const [across, image] of [[-5.6, 0], [5.6, 2]]) {
        const { right } = samples[index];
        ads.push({
          x: position.x + right.x * across + tangent.x * way * 1.28, z: position.z + right.z * across + tangent.z * way * 1.28, y: 7.35,
          turn: Math.atan2(tangent.x * way, tangent.z * way), width: 11, height: 1.9, image,
        });
      }
    }
  }
  return ads;
}

/** Kilparadan reunat, rakennukset ja kalusto. line on ajolinjan sivusiirtymä joka näytepisteessä. */
export function createCircuit({ samples }, surfaces, line) {
  const random = createRandom(9);
  const plan = planCircuit(samples, random);
  const group = new THREE.Group();
  const plain = createPropMaterial();
  const metal = new THREE.MeshLambertMaterial({ color: 0x7a8087 });
  const paint = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xc2c4c4 }), { wetness: 0, grain: 0.3, look: 'gravel' });

  group.add(
    createPaving(samples, plan, surfaces), createKerbs(samples, plan.kerbs, surfaces), createGrid(samples, paint),
    createOldSkids(samples, plan.corners, line, random), createWalls(samples, plan, surfaces), createFence(samples, plan.stands, plan.wallAt, metal),
  );

  /** Malli kaikkiin paikkoihin. detail on etäisyys, jota kauempana mallia ei piirretä. */
  const add = (parts, places, detail = null) => {
    const geometry = buildModel(parts);
    for (const area of byArea(places, 120)) {
      const mesh = repeatModel(geometry, plain, area);
      group.add(detail ? onlyNear([mesh], detail) : mesh);
    }
  };
  TEAMS.forEach((team, n) => add(CIRCUIT_MODELS.pit(team, [[true, true], [true, false], [true, true], [false, true], [true, true]][n]), plan.pits.filter((_, i) => i % TEAMS.length === n)));
  add(CIRCUIT_MODELS.tower(), plan.tower);
  add(CIRCUIT_MODELS.stand(), plan.stands);
  add(CIRCUIT_MODELS.post(), plan.posts, 170);
  add(CIRCUIT_MODELS.billboard(), plan.billboards);
  add(CIRCUIT_MODELS.pitWall(), plan.pitWall);
  const tinted = (places, colors) => places.map((place, i) => ({ ...place, color: colors[i % colors.length] }));
  add(CIRCUIT_MODELS.transporter(), tinted(plan.spares.transporter, TEAMS));
  add(CIRCUIT_MODELS.tent(), tinted(plan.spares.tent, [0xd9dbdc, 0xb8453a, 0xd9dbdc, 0x3f6fae]), 200);
  for (const model of ['van', 'sedan', 'hatch']) add(MODELS[model](), tinted(plan.spares[model], PAINTS), 130);

  /** Radan poikki ulottuvat rakenteet: +x on oikealle ja +z ajosuuntaan. */
  const across = (index) => {
    const { position, tangent } = samples[index];
    return { x: position.x, z: position.z, turn: Math.atan2(tangent.x, tangent.z) };
  };
  add(CIRCUIT_MODELS.bridge(EDGE_OFFSET + 3.6), plan.bridges.map(({ index }) => across(index)));
  add(CIRCUIT_MODELS.startLights(EDGE_OFFSET + 0.7), [across(18)]);

  const boards = plan.brakeBoards.map(({ x, z, image, index }) => ({
    x, z, y: 1.75, image, width: 1, height: 1.5, turn: Math.atan2(-samples[index].tangent.x, -samples[index].tangent.z),
  }));
  group.add(
    ...createCrowd(plan.stands, random),
    createBoards(createAdTexture(), [1, ADS.length], 0.16, placeAds(samples, plan)),
    createBoards(createBrakeTexture(), [3, 1], 0.25, boards),
    repeatModel(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(0, 1.2, 0), metal, boards.map(({ x, z, turn }) => ({ x: x - Math.sin(turn) * 0.07, z: z - Math.cos(turn) * 0.07 }))),
    ...createWheel(WHEEL), ...createTrees(plan.trees, random),
  );
  return group;
}
