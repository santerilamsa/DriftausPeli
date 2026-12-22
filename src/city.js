import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { NEON, createNeon } from './neon.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createTunnel, tunnelRange } from './tunnel.js';

const FRONT = EDGE_OFFSET + 3.4; // talojen julkisivu keskilinjasta
const CLEARANCE = EDGE_OFFSET + 2.6;
const TOWERS = 90;
const TOWER_REACH = 95;
const BOLLARD_SPACING = 3; // näytepisteinä
const NEON_COLORS = [0xff2a6d, 0x25d5ff, 0x9b4dff, 0xff5a1f, 0x2bff9a, 0xff3b3b, 0x4d7cff, 0xffc53d];
const WALLS = [0x5b5550, 0x4a4d55, 0x64574c, 0x3f4650, 0x57504f, 0x6a6660];

/** Kahden kierretyn suorakulmion törmäys ylhäältä katsottuna. */
export function overlaps(a, b) {
  const corners = ({ x, z, width, depth, angle }) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const [u, v] = [(i * width) / 2, (j * depth) / 2];
    return [x + u * Math.cos(angle) + v * Math.sin(angle), z - u * Math.sin(angle) + v * Math.cos(angle)];
  });
  const [p, q] = [corners(a), corners(b)];
  return [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2].every((angle) => {
    const along = ([x, z]) => x * Math.cos(angle) - z * Math.sin(angle);
    const [s, t] = [p.map(along), q.map(along)];
    return Math.min(...s) < Math.max(...t) && Math.min(...t) < Math.max(...s);
  });
}

/** Talot kadun varrelle ja korkeammat tornit niiden taakse. */
export function planBuildings(samples, tunnel, random) {
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const placed = [];
  const isClear = (building) => {
    const { x, z, width, depth, angle } = building;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const [u, v] = [(i / 4) * width, (j / 4) * depth];
        const px = x + u * Math.cos(angle) + v * Math.sin(angle);
        const pz = z - u * Math.sin(angle) + v * Math.cos(angle);
        if (samples.some(({ position }) => (position.x - px) ** 2 + (position.z - pz) ** 2 < CLEARANCE ** 2)) return false;
      }
    }
    return placed.every((other) => Math.hypot(other.x - x, other.z - z) > 60 || !overlaps(building, other));
  };

  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length;) {
      const width = 11 + random() * 11;
      const middle = i + Math.round(width / 2 / spacing);
      const inTunnel = middle > tunnel[0] - 4 && middle < tunnel[1] + 4;
      const { position, right } = samples[middle % samples.length];
      const depth = 11 + random() * 5;
      const building = {
        x: position.x + right.x * side * (FRONT + depth / 2),
        z: position.z + right.z * side * (FRONT + depth / 2),
        width, depth,
        height: 11 + random() ** 1.6 * 24,
        angle: Math.atan2(-right.x * side, -right.z * side), // julkisivu (+z) kadulle päin
        street: true,
      };
      if (inTunnel || !isClear(building)) {
        i += 3;
        continue;
      }
      placed.push(building);
      i += Math.ceil((width + (random() < 0.15 ? 4 : 0.3)) / spacing);
    }
  }
  for (let tries = 0, towers = 0; tries < 2500 && towers < TOWERS; tries++) {
    const { position, right, tangent } = samples[Math.floor(random() * samples.length)];
    const offset = (random() < 0.5 ? -1 : 1) * (FRONT + 24 + random() * TOWER_REACH);
    const building = {
      x: position.x + right.x * offset,
      z: position.z + right.z * offset,
      width: 15 + random() * 13,
      depth: 15 + random() * 13,
      height: 34 + random() ** 1.5 * 70,
      angle: Math.atan2(tangent.x, tangent.z),
      street: false,
    };
    if (!isClear(building)) continue;
    placed.push(building);
    towers++;
  }
  return placed;
}

/** Julkisivu: ikkunat lasketaan varjostimessa, joten jokainen talo on vain yksi laatikko. */
function createFacadeMaterial() {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 building; // leveys, korkeus, syvyys, siemen
        varying vec3 vWall; // paikka seinällä ja kattomerkki
        varying float vSeed;
        varying float vHeight;
      `)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec3 metres = position * building.xyz;
        vWall = vec3(abs(normal.x) > 0.5 ? metres.z + 40.0 : metres.x, metres.y, abs(normal.y));
        vHeight = building.y;
        vSeed = building.w + (normal.x + normal.z) * 3.0;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vWall;
        varying float vSeed;
        varying float vHeight;
        float pick(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        if (vWall.z < 0.5) {
          float style = fract(vSeed * 7.31);
          vec2 cell = style > 0.6 ? vec2(3.6, 3.4) : vec2(2.3, 3.1);
          vec2 margin = style > 0.6 ? vec2(0.04, 0.24) : vec2(0.24, 0.22);
          vec2 grid = (vWall.xy - vec2(0.0, 4.6)) / cell;
          vec2 id = floor(grid);
          vec2 inside = abs(fract(grid) - 0.5);
          vec2 soft = fwidth(grid) + 0.012;
          vec2 pane = 1.0 - smoothstep(0.5 - margin - soft, 0.5 - margin + soft, inside);
          float window = pane.x * pane.y * step(4.6, vWall.y) * step((id.y + 1.0) * cell.y + 4.9, vHeight);
          // Kaukana yksittäiset ikkunat sulavat tasaiseksi valoksi eivätkä vilise.
          float far = smoothstep(0.35, 0.9, max(soft.x, soft.y));
          float luck = pick(id + floor(vSeed * 91.0));
          float floorLit = step(0.86, pick(vec2(id.y, floor(vSeed * 57.0))));
          float lit = mix(max(step(0.68, luck), floorLit * step(0.15, luck)), 0.36, far);
          window = mix(window, 0.3 * step(4.6, vWall.y), far);
          float tone = pick(id.yx + 17.0 + floor(vSeed * 13.0));
          vec3 warm = mix(vec3(1.0, 0.56, 0.24), vec3(0.62, 0.80, 1.0), step(0.74, tone));
          float shade = 0.35 + 0.65 * smoothstep(0.1, 0.9, fract(grid.y)) * (0.5 + 0.5 * tone);
          totalEmissiveRadiance += warm * window * lit * mix(shade, 0.6, far) * 0.75;
          diffuseColor.rgb *= 1.0 - 0.75 * window;
          // Kerrosten listat ja tummempi kivijalka
          diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - far) * (1.0 - smoothstep(0.0, 0.07, fract(grid.y))) * step(4.6, vWall.y);
          diffuseColor.rgb *= vWall.y < 4.4 ? 0.45 : 1.0;
        }
      `);
  };
  material.customProgramCacheKey = () => 'facade';
  return material;
}

function createBuildings(plan, random) {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const data = new Float32Array(plan.length * 4);
  const mesh = new THREE.InstancedMesh(geometry, createFacadeMaterial(), plan.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  plan.forEach(({ x, z, width, height, depth, angle }, i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.y = angle;
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.set(WALLS[Math.floor(random() * WALLS.length)]).multiplyScalar(0.7 + random() * 0.6));
    data.set([width, height, depth, random()], i * 4);
  });
  geometry.setAttribute('building', new THREE.InstancedBufferAttribute(data, 4));
  mesh.frustumCulled = false;
  return mesh;
}

/** Kyltit, näyteikkunat ja tornien valoraidat talojen seinille. */
function planSigns(plan, random) {
  const signs = [];
  const pools = [];
  const house = new THREE.Object3D();
  const local = new THREE.Object3D();
  const pickColor = () => NEON_COLORS[Math.floor(random() * NEON_COLORS.length)];
  for (const { x, z, width, height, depth, angle, street } of plan) {
    house.position.set(x, 0, z);
    house.rotation.y = angle;
    house.updateMatrix();
    const add = (position, turn, spin, size, image, color, brightness = 1) => {
      local.position.set(...position);
      local.rotation.set(0, turn, spin, 'YXZ');
      local.scale.set(size[0], size[1], 1);
      local.updateMatrix();
      signs.push({ matrix: house.matrix.clone().multiply(local.matrix), image, color, brightness });
    };
    const face = depth / 2 + 0.12;
    const word = () => Math.floor(random() * NEON.words);
    if (!street) {
      if (random() < 0.4) {
        const color = pickColor();
        for (const [px, pz, turn, w] of [[0, face, 0, width], [0, -face, Math.PI, width], [width / 2 + 0.12, 0, Math.PI / 2, depth], [-width / 2 - 0.12, 0, -Math.PI / 2, depth]]) {
          add([px, height - 1.2, pz], turn, 0, [w * 1.12, 3.4], NEON.tube, color, 1.2);
        }
      }
      continue;
    }
    // Näyteikkuna ja sen yllä kyltti
    const shop = random() < 0.8;
    if (shop) {
      add([0, 1.95, face], 0, 0, [width * 0.86, 3], NEON.shops[random() < 0.5 ? 0 : 1], random() < 0.6 ? 0xffc38a : 0xa9d4ff, 0.75);
    }
    if (shop && random() < 0.85) {
      const color = pickColor();
      const wide = Math.min(width * 0.7, 9);
      add([(random() - 0.5) * (width - wide), 5, face + 0.1], 0, 0, [wide, wide / 4], word(), color, 1.35);
      house.updateMatrix();
      pools.push({ position: new THREE.Vector3(0, 0, depth / 2 + 3.4).applyMatrix4(house.matrix), color });
    }
    // Seinästä ulkoneva pystykyltti näkyy kauas katua pitkin.
    if (random() < 0.5 && height > 14) {
      const tall = 5 + random() * 3;
      add([(random() < 0.5 ? -1 : 1) * (width / 2 - 0.8), 6.6 + tall / 2, depth / 2 + 1.1], Math.PI / 2, Math.PI / 2, [tall, tall / 4], word(), pickColor(), 1.4);
    }
  }
  return { signs, pools };
}

/** Kylttien väri jalkakäytävällä ja kadun reunassa. */
function createPools(pools) {
  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      varying vec3 vColor;
      varying float vFog;
      ${FOG_AMOUNT}
      void main() {
        vAt = position.xz * 2.0;
        vColor = instanceColor;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vFog = fogAmount(distance(world.xyz, cameraPosition), world.y);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vAt;
      varying vec3 vColor;
      varying float vFog;
      void main() {
        float fall = max(1.0 - dot(vAt, vAt), 0.0);
        gl_FragColor = vec4(vColor * fall * fall * 0.11 * (1.0 - vFog), 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2), material, pools.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  pools.forEach(({ position, color: hex }, i) => {
    matrix.makeScale(17, 1, 17).setPosition(position.x, 0.072, position.z);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color.set(hex));
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** Pollarit merkitsevät ajettavan alueen reunan. Yläpään rengas hohtaa himmeästi. */
function createBollards(samples, [first, last]) {
  const places = [];
  samples.forEach(({ position, right }, i) => {
    if (i % BOLLARD_SPACING || (i >= first && i <= last)) return;
    for (const side of [-1, 1]) places.push(position.clone().addScaledVector(right, side * (EDGE_OFFSET + 0.3)));
  });
  const group = new THREE.Group();
  const matrix = new THREE.Matrix4();
  for (const [geometry, material] of [
    [new THREE.CylinderGeometry(0.13, 0.16, 0.95, 8).translate(0, 0.475, 0), new THREE.MeshLambertMaterial({ color: 0x3b3e44 })],
    [new THREE.CylinderGeometry(0.135, 0.135, 0.07, 8, 1, true).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ color: 0xb8a27c })],
  ]) {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach(({ x, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, 0, z)));
    group.add(mesh);
  }
  return group;
}

/** Yöllinen kaupunki: talot, neonvalot, tunneli ja pollarit. */
export function createCity({ samples }, noise, tunnel) {
  const random = createRandom(57);
  const range = tunnelRange(tunnel, samples.length);
  const plan = planBuildings(samples, range, random);
  const { signs, pools } = planSigns(plan, random);
  const passage = createTunnel(samples, range);
  const neon = createNeon([...signs, ...passage.signs], noise, random);
  const object = new THREE.Group();
  object.add(createBuildings(plan, random), createBollards(samples, range), passage.object, createPools(pools), neon.object);
  return { object, update: neon.update, dispose: neon.dispose };
}
