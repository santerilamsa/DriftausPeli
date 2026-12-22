import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { NEON, SHOP_WORDS, createNeon } from './neon.js';
import { CROSS_FRONT, createCrossStreets, onCrossStreet, planClosures, planCrossStreets } from './crossStreets.js';
import { onlyNear } from './detail.js';
import { distanceToRoad } from './proximity.js';
import { MODELS, buildModel, byArea, createPropMaterial, isOffRoad, repeatModel, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { createShopfronts } from './shopfront.js';
import { createSquare, planSquare } from './square.js';
import { createTunnel, tunnelRange } from './tunnel.js';
import { findTurns } from './turns.js';

const FRONT = EDGE_OFFSET + 3.4; // talojen julkisivu keskilinjasta
const CLEARANCE = EDGE_OFFSET + 2.6;
const TOWERS = 0.105; // tien metriä kohti
const TOWER_REACH = 95;
const BOLLARD_SPACING = 3; // näytepisteinä
const NEON_COLORS = [0xff2a6d, 0x25d5ff, 0x9b4dff, 0xff5a1f, 0x2bff9a, 0xff3b3b, 0x4d7cff, 0xffc53d];
const WALLS = [0x6e6257, 0x565b66, 0x7d5e4c, 0x4a5563, 0x6a5452, 0x857c70];
const PAINTS = [0xa7abb0, 0x1c1e22, 0x7a1d1a, 0x1f3556, 0xd2d0c8, 0x2f4a3c, 0x54585e, 0x8c6a2c];
const UMBRELLAS = [0x9a2c30, 0x2c5c8c, 0xcfc9bd, 0x3a3a42, 0xb8862c, 0x3d7a62];
const PARKED = EDGE_OFFSET + 1.8; // pysäköidyn auton keskikohta
const FLOOR = 4.6; // ensimmäinen asuinkerros
const NEON_POWER = 1.9; // kylttien valo seinissä

/** Kahden kierretyn suorakulmion törmäys ylhäältä katsottuna. */
export function overlaps(a, b) {
  // Kaukana toisistaan olevat eivät voi osua, joten kulmia ei tarvitse laskea.
  if (Math.hypot(a.x - b.x, a.z - b.z) > (a.width + a.depth + b.width + b.depth) / 2) return false;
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

/** Talot kadun, poikkikatujen ja aukion varrelle ja korkeammat tornit niiden taakse. */
export function planBuildings(samples, tunnel, random, streets = [], square = null) {
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const placed = [];
  const isClear = (building) => {
    const { x, z, width, depth, angle } = building;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const [u, v] = [(i / 4) * width, (j / 4) * depth];
        const px = x + u * Math.cos(angle) + v * Math.sin(angle);
        const pz = z - u * Math.sin(angle) + v * Math.cos(angle);
        if (distanceToRoad(samples, px, pz, CLEARANCE) < CLEARANCE || onCrossStreet(streets, px, pz)) return false;
        if (square && Math.hypot(px - square.x, pz - square.z) < square.radius + 1) return false;
      }
    }
    return placed.every((other) => Math.hypot(other.x - x, other.z - z) > 60 || !overlaps(building, other));
  };

  /** Talorivi linjan molemmin puolin, julkisivut etäisyydellä front keskilinjasta. */
  const placeRow = (line, front, isHidden = () => false) => {
    for (const side of [-1, 1]) {
      for (let i = 0; i < line.length;) {
        const width = 11 + random() * 11;
        const middle = i + Math.round(width / 2 / spacing);
        const { position, right } = line[middle % line.length];
        const depth = 11 + random() * 5;
        const building = {
          x: position.x + right.x * side * (front + depth / 2),
          z: position.z + right.z * side * (front + depth / 2),
          width, depth,
          height: 11 + random() ** 1.6 * 24,
          angle: Math.atan2(-right.x * side, -right.z * side), // julkisivu (+z) kadulle päin
          street: true,
        };
        if (isHidden(middle) || !isClear(building)) {
          i += 3;
          continue;
        }
        placed.push(building);
        i += Math.ceil((width + (random() < 0.15 ? 4 : 0.3)) / spacing);
      }
    }
  };
  placeRow(samples, FRONT, (middle) => middle > tunnel[0] - 4 && middle < tunnel[1] + 4);
  for (const { line } of streets) placeRow(line, CROSS_FRONT);
  // Poikkikadun päätteenä on talo ja aukion avoimella sivulla talorivi.
  for (const { x, z, along, length } of streets) {
    const building = { x: x + along.x * (length + 7), z: z + along.z * (length + 7), width: 17, depth: 13, height: 15 + random() * 18, angle: Math.atan2(-along.x, -along.z), street: true };
    if (isClear(building)) placed.push(building);
  }
  for (let angle = 0; square && angle < Math.PI * 2; angle += 0.05) {
    const [width, depth] = [13 + random() * 5, 12];
    const away = square.radius + 6 + depth / 2;
    const building = { x: square.x + Math.sin(angle) * away, z: square.z + Math.cos(angle) * away, width, depth, height: 13 + random() * 15, angle: angle + Math.PI, street: true };
    if (isClear(building)) placed.push(building);
  }
  const towerCount = Math.round(samples.length * spacing * TOWERS);
  for (let tries = 0, towers = 0; tries < towerCount * 28 && towers < towerCount; tries++) {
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
function createFacadeMaterial(noise) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grimeNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 building; // leveys, korkeus, syvyys, siemen
        attribute vec4 signA; // kyltin paikka seinällä, puolikas leveys ja korkeus
        attribute vec4 signB;
        attribute vec3 glowA;
        attribute vec3 glowB;
        varying vec4 vSignA;
        varying vec4 vSignB;
        varying vec3 vGlowA;
        varying vec3 vGlowB;
        varying vec3 vWall; // paikka seinällä ja kattomerkki
        varying float vSeed;
        varying float vHeight;
      `)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec3 metres = position * building.xyz;
        vWall = vec3(abs(normal.x) > 0.5 ? metres.z + 40.0 : metres.x, metres.y, abs(normal.y));
        vHeight = building.y;
        vSignA = signA;
        vSignB = signB;
        // Kyltti valaisee vain julkisivun, jossa se on.
        vGlowA = glowA * step(0.5, normal.z);
        vGlowB = glowB * step(0.5, normal.z);
        vSeed = building.w + (normal.x + normal.z) * 3.0;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vWall;
        varying float vSeed;
        varying float vHeight;
        varying vec4 vSignA;
        varying vec4 vSignB;
        varying vec3 vGlowA;
        varying vec3 vGlowB;
        uniform sampler2D grimeNoise;
        /** Kyltin valo seinässä: hiipuu etäisyyden mukaan kyltin reunasta. */
        float neonFall(vec4 sign_) {
          vec2 away = max(abs(vWall.xy - sign_.xy) - sign_.zw, 0.0);
          float d2 = dot(away, away);
          return exp(-0.055 * d2) / (1.0 + 0.55 * d2);
        }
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
          float wall = pick(floor(vWall.xy * vec2(3.2, 11.0) + vec2(0.5 * mod(floor(vWall.y * 11.0), 2.0), 0.0)));
          float bricks = step(fract(vSeed * 3.7), 0.5) * (1.0 - smoothstep(0.02, 0.09, fwidth(vWall.y)));
          diffuseColor.rgb *= 1.0 + 0.45 * (wall - 0.5) * bricks;
          // Sateen valuttama lika: raitoja räystäältä alas ja laikkuja
          vec2 grime = texture2D(grimeNoise, vec2(vWall.x * 0.045 + vSeed, vWall.y * 0.011)).rg;
          diffuseColor.rgb *= (0.82 + 0.36 * grime.x) * (0.55 + 0.9 * grime.y) * (0.75 + 0.25 * smoothstep(0.0, 7.0, vHeight - vWall.y));
          diffuseColor.rgb *= 0.82 + 0.36 * pick(floor(vWall.xy / vec2(4.6, 3.1)) + floor(vSeed * 31.0)) * (1.0 - far);
          // Vaalea karmi ja ikkunapenkki
          vec2 trim = 1.0 - smoothstep(0.5 - margin + 0.03 - soft, 0.5 - margin + 0.03 + soft, inside);
          float frame = trim.x * trim.y * step(4.6, vWall.y) * step((id.y + 1.0) * cell.y + 4.9, vHeight) * (1.0 - window) * (1.0 - far);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.29, 0.28), 0.55 * frame);
          // Ristikarmi, verhot ja kattovalo ikkunan sisällä
          vec2 at = (fract(grid) - margin) / (1.0 - 2.0 * margin);
          float cross_ = style > 0.6 ? abs(fract(at.x * 3.0) - 0.5) - 0.47 : 0.02 - min(abs(at.x - 0.5), abs(at.y - 0.62) * 1.4);
          window *= 1.0 - (1.0 - far) * smoothstep(-soft.x, soft.x, cross_) * 0.9;
          float drape = pick(id + 5.0 + floor(vSeed * 23.0));
          float curtain = step(0.45, drape) * step(0.5 - 0.42 * drape, abs(at.x - 0.5)) * (0.75 + 0.25 * sin(at.x * 90.0));
          float blind = step(drape, 0.22) * step(0.35 + drape * 2.0, at.y);
          float asleep = vHeight > 33.0 ? 0.80 : 0.70;
          float lit = mix(max(step(asleep, luck), floorLit * step(0.15, luck)), 0.27, far);
          window = mix(window, 0.3 * step(4.6, vWall.y), far);
          float tone = pick(id.yx + 17.0 + floor(vSeed * 13.0));
          vec3 warm = mix(vec3(1.0, 0.56, 0.24), vec3(0.62, 0.80, 1.0), step(0.74, tone));
          float shade = 0.35 + 0.65 * smoothstep(0.1, 0.9, fract(grid.y)) * (0.5 + 0.5 * tone);
          float ceiling = smoothstep(0.35, 0.0, length((at - vec2(0.5, 0.95)) * vec2(1.0, 1.6)));
          float room = shade * (1.0 - 0.55 * curtain) * (1.0 - 0.6 * blind) + 0.7 * ceiling;
          totalEmissiveRadiance += warm * window * lit * mix(room, 0.6, far) * (0.35 + 0.5 * fract(tone * 7.0 + luck * 3.0));
          // Pimeistä ikkunoista heijastuu kaupungin kajo.
          totalEmissiveRadiance += vec3(0.016, 0.014, 0.026) * window * (1.0 - lit) * (0.4 + at.y) * (1.0 - far);
          diffuseColor.rgb *= 1.0 - 0.75 * window;
          // Kerrosten listat ja tummempi kivijalka
          diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - far) * (1.0 - smoothstep(0.0, 0.07, fract(grid.y))) * step(4.6, vWall.y);
          diffuseColor.rgb *= vWall.y < 4.4 ? 0.45 : 1.0;
          if (vGlowA.r + vGlowA.g + vGlowA.b + vGlowB.r + vGlowB.g + vGlowB.b > 0.0) totalEmissiveRadiance += (diffuseColor.rgb * 1.3 + 0.006) * (vGlowA * neonFall(vSignA) + vGlowB * neonFall(vSignB));
        }
      `);
  };
  material.customProgramCacheKey = () => 'facade';
  return material;
}

function createBuildings(plan, random, noise) {
  const material = createFacadeMaterial(noise);
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  // Lähimmät korttelit piirretään ensin, joten niiden taakse jääviä julkisivuja ei lasketa.
  for (const area of byArea(plan, 60)) {
    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const data = new Float32Array(area.length * 4);
    const places = [new Float32Array(area.length * 4), new Float32Array(area.length * 4)];
    const glows = [new Float32Array(area.length * 3), new Float32Array(area.length * 3)];
    const mesh = new THREE.InstancedMesh(geometry, material, area.length);
    area.forEach(({ x, z, width, height, depth, angle, seed, neon = [] }, i) => {
      neon.forEach((light, n) => {
        places[n].set(light.place, i * 4);
        color.set(light.color).toArray(glows[n], i * 3);
      });
      dummy.position.set(x, 0, z);
      dummy.rotation.y = angle;
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(WALLS[Math.floor(random() * WALLS.length)]).multiplyScalar(0.7 + random() * 0.6));
      data.set([width, height, depth, seed], i * 4);
    });
    geometry.setAttribute('building', new THREE.InstancedBufferAttribute(data, 4));
    ['A', 'B'].forEach((name, n) => {
      geometry.setAttribute(`sign${name}`, new THREE.InstancedBufferAttribute(places[n], 4));
      geometry.setAttribute(`glow${name}`, new THREE.InstancedBufferAttribute(glows[n].map((value) => value * NEON_POWER), 3));
    });
    group.add(mesh);
  }
  return group;
}

/** Kyltit, näyteikkunat ja tornien valoraidat talojen seinille. */
function planSigns(plan, random) {
  const signs = [];
  const pools = [];
  const shops = [];
  const house = new THREE.Object3D();
  const local = new THREE.Object3D();
  const pickColor = () => NEON_COLORS[Math.floor(random() * NEON_COLORS.length)];
  for (const building of plan) {
    const { x, z, width, height, depth, angle, street } = building;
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
    building.neon = []; // seinää valaisevat kyltit: paikka, puolikkaat mitat ja väri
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
    const shop = random() < 0.92;
    building.shop = shop;
    let words = [];
    if (shop) {
      const roll = random();
      const kind = roll < 0.18 ? 0 : roll < 0.36 ? 1 : roll < 0.74 ? 2 : 3;
      words = SHOP_WORDS[kind];
      const warm = kind > 0 && random() < 0.75;
      const [wide, tall] = [width * 0.86, 3];
      add([0, 1.95, face], 0, 0, [wide, tall], NEON.shops[kind % 2], warm ? 0xffc38a : 0xa9d4ff, 0.75);
      shops.push({
        matrix: signs.at(-1).matrix, width: wide, height: tall, kind, seed: random(), tint: kind === 3 ? 0xffffff : warm ? 0xffd2a0 : 0xd4e8ff,
      });
    }
    if (shop && random() < 0.85) {
      const color = pickColor();
      const wide = Math.min(width * 0.7, 9);
      const along = (random() - 0.5) * (width - wide);
      add([along, 5, face + 0.1], 0, 0, [wide, wide / 4], words[Math.floor(random() * words.length)], color, 1.35);
      pools.push({ position: new THREE.Vector3(0, 0, depth / 2 + 3.4).applyMatrix4(house.matrix), color });
      building.neon.push({ place: [along, 5, wide / 2 - 0.3, wide / 8], color });
    }
    // Seinästä ulkoneva pystykyltti näkyy kauas katua pitkin.
    if (random() < 0.5 && height > 14) {
      const tall = 5 + random() * 3;
      const along = (random() < 0.5 ? -1 : 1) * (width / 2 - 0.8);
      add([along, 6.6 + tall / 2, depth / 2 + 1.1], Math.PI / 2, Math.PI / 2, [tall, tall / 4], word(), pickColor(), 1.4);
      building.neon.push({ place: [along, 6.6 + tall / 2, 0.1, tall / 2 - 0.3], color: signs.at(-1).color });
    }
    // Valomainos katolla
    if (random() < 0.16 && height < 26) add([0, height + 2.3, depth / 2 - 0.6], 0, 0, [Math.min(width * 0.9, 12), Math.min(width * 0.9, 12) / 4], word(), pickColor(), 1.3);
  }
  return { signs, pools, shops };
}

/** Kylttien hehku jalkakäytävällä. */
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
        if (distance(instanceMatrix[3].xz, cameraPosition.xz) > 150.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // sumu peittää
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vAt;
      varying vec3 vColor;
      varying float vFog;
      void main() {
        float fall = max(1.0 - dot(vAt, vAt), 0.0);
        gl_FragColor = vec4(vColor * fall * fall * 0.055 * (1.0 - vFog), 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2), material, pools.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  pools.forEach(({ position, color: hex, size = 12 }, i) => {
    matrix.makeScale(size, 1, size).setPosition(position.x, 0.072, position.z);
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
  const parts = [
    [new THREE.CylinderGeometry(0.13, 0.16, 0.95, 8).translate(0, 0.475, 0), new THREE.MeshLambertMaterial({ color: 0x3b3e44 })],
    [new THREE.CylinderGeometry(0.135, 0.135, 0.07, 8, 1, true).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ color: 0xb8a27c })],
  ];
  for (const area of byArea(places)) {
    group.add(onlyNear(parts.map(([geometry, material]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, area.length);
      area.forEach(({ x, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, 0, z)));
      return mesh;
    }), 110));
  }
  return group;
}

/** Talojen reliefi: räystäät, listat, parvekkeet, markiisit ja kattojen laitteet. */
function createDetails(plan, random) {
  const boxes = [];
  const beacons = [];
  for (const building of plan) {
    const { width, height, depth, street, seed } = building;
    const house = new THREE.Matrix4().makeRotationY(building.angle).setPosition(building.x, 0, building.z);
    const add = (size, position, color, tilt = 0) => boxes.push({ x: building.x, z: building.z, house, size, position, color, tilt });
    const stone = random() < 0.5 ? 0x8a8278 : 0x4c4e55;
    add([width + 0.5, 0.55, depth + 0.5], [0, height + 0.05, 0], stone);
    add([width - 0.6, 0.5, depth - 0.6], [0, height + 0.12, 0], 0x1c1d21);
    // Hissikonehuone, ilmastointi, vesisäiliö ja antenni
    add([3 + random() * 2, 2.4, 3.2], [(random() - 0.5) * width * 0.5, height + 1.4, (random() - 0.5) * depth * 0.4], 0x45474d);
    for (let i = 0; i < 2; i++) add([1.6, 1.1, 1.3], [(random() - 0.5) * width * 0.75, height + 0.9, depth * (0.1 + random() * 0.28)], 0x767a80);
    if (!street) {
      if (random() < 0.6) {
        const [x, tall] = [(random() - 0.5) * width * 0.4, 6 + random() * 8];
        add([0.22, tall, 0.22], [x, height + tall / 2, 0], 0x55585e);
        beacons.push(new THREE.Vector3(x, height + tall, 0).applyMatrix4(house));
      }
      continue;
    }
    const front = depth / 2;
    add([width + 0.12, 0.26, 0.5], [0, 3.72, front], stone);
    for (const side of [-1, 1]) add([0.55, height - 3.8, 0.36], [side * (width / 2 - 0.28), (height + 3.8) / 2, front], stone);
    if (building.shop && random() < 0.42) {
      // Raidallinen markiisi näyteikkunan yllä
      const stripes = Math.round((width * 0.86) / 0.75);
      const cloth = [0x9c2f2a, 0x2a5a48, 0x2c4470, 0xa86a24][Math.floor(random() * 4)];
      for (let i = 0; i < stripes; i++) {
        add([0.75, 0.05, 1.25], [(i - (stripes - 1) / 2) * 0.75, 3.36, front + 0.62], i % 2 ? 0xc9c3b4 : cloth, 0.42);
      }
    }
    // Parvekkeet osuvat julkisivun ikkunoiden kohdalle.
    const wideWindows = (((seed + 3) * 7.31) % 1) > 0.6;
    if (!wideWindows && random() < 0.5) {
      const columns = Math.floor(width / 2 / 2.3) - 1;
      for (let column = -columns; column < columns; column += 2) {
        for (let y = FLOOR + 3.1; y < height - 3; y += 3.1) {
          const x = (column + 0.5) * 2.3;
          add([2.1, 0.14, 1.1], [x, y + 0.35, front + 0.5], 0x77736c);
          add([2.1, 0.75, 0.05], [x, y + 0.8, front + 1.03], stone);
        }
      }
    } else {
      for (let i = 0; i < 5; i++) add([0.85, 0.6, 0.4], [(Math.floor(random() * 5) - 2) * (width / 6), FLOOR + 3.2 + Math.floor(random() * ((height - 11) / 3.1)) * 3.1, front + 0.2], 0x9a9c9e);
    }
  }
  const group = new THREE.Group();
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const paint = new THREE.MeshLambertMaterial();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const area of byArea(boxes)) {
    const mesh = new THREE.InstancedMesh(cube, paint, area.length);
    area.forEach(({ house, size, position, color: hex, tilt }, i) => {
      dummy.position.set(...position);
      dummy.rotation.x = tilt;
      dummy.scale.set(...size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix.premultiply(house));
      mesh.setColorAt(i, color.set(hex));
    });
    group.add(onlyNear([mesh], 150));
  }
  const lights = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshBasicMaterial({ color: 0xff2a1c, fog: false }), beacons.length);
  beacons.forEach(({ x, y, z }, i) => lights.setMatrixAt(i, dummy.matrix.makeTranslation(x, y, z)));
  group.add(lights);
  return group;
}

/** Pysäköidyt autot, kulkijat ja liikennevalot. Kaikki ovat ajettavan alueen ulkopuolella eivätkä kohdissa, jotka isTaken varaa. */
export function planStreetLife(samples, [first, last], crossings, random, isTaken = () => false) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const near = (i, center, reach) => Math.abs(((i - center + count * 1.5) % count) - count / 2) < reach;
  const inTunnel = (i) => i > first - 5 && i < last + 5;
  const signalPosts = crossings.map((place) => Math.round(place * count));
  const [cars, walkers] = [[], []];
  for (const side of [-1, 1]) {
    for (let i = 4; i < count - 4;) {
      const spot = roadside(samples[i], side, PARKED);
      const free = !inTunnel(i) && signalPosts.every((post) => !near(i, post, 7)) && isOffRoad(samples, spot, 1.9, 4.8, EDGE_OFFSET + 0.35) && !isTaken(spot.x, spot.z);
      if (!free || random() < 0.3) {
        if (free && random() < 0.75) {
          const offset = EDGE_OFFSET + 1.1 + random() * 1.7;
          for (let person = 0, group = random() < 0.35 ? 2 : 1; person < group; person++) {
            const at = roadside(samples[i], side, offset + person * 0.7);
            walkers.push({ ...at, turn: at.turn + (random() < 0.5 ? 0 : Math.PI) + (random() - 0.5) * 0.7, scale: 0.94 + random() * 0.12, color: UMBRELLAS[Math.floor(random() * UMBRELLAS.length)] });
          }
        }
        i += Math.round((4 + random() * 9) / spacing);
        continue;
      }
      const roll = random();
      const model = roll < 0.42 ? 'sedan' : roll < 0.78 ? 'hatch' : roll < 0.9 ? 'van' : 'taxi';
      // Oikealla puolella keula osoittaa ajosuuntaan.
      cars.push({ ...spot, model, color: model === 'taxi' ? 0xd9a21c : PAINTS[Math.floor(random() * PAINTS.length)] });
      i += Math.ceil(5.6 / spacing);
    }
  }
  const signals = signalPosts.filter((i) => !inTunnel(i)).flatMap((i) => [
    { ...roadside(samples[(i + 6) % count], 1, EDGE_OFFSET + 0.5) },
    { ...roadside(samples[i - 2], -1, EDGE_OFFSET + 0.5) },
  ]);
  return { cars, walkers, signals };
}

function createStreetLife({ cars, walkers, signals }) {
  const group = new THREE.Group();
  const paint = createPropMaterial(true);
  const plain = createPropMaterial();
  const add = (name, material, places, reach) => {
    const model = buildModel(MODELS[name]());
    for (const area of byArea(places)) group.add(onlyNear([repeatModel(model, material, area)], reach));
  };
  const of = (...models) => cars.filter(({ model }) => models.includes(model));
  add('sedan', paint, of('sedan', 'taxi'), 120);
  add('hatch', paint, of('hatch'), 120);
  add('van', paint, of('van'), 120);
  add('taxiSign', plain, of('taxi'), 120);
  add('walker', plain, walkers, 110);
  add('signal', plain, signals, 200);

  // Autojen alla on pehmeä varjo.
  const shade = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }), cars.length,
  );
  const dummy = new THREE.Object3D();
  cars.forEach(({ x, z, turn }, i) => {
    dummy.position.set(x, 0.066, z);
    dummy.rotation.y = turn;
    dummy.scale.set(2.5, 1, 5.6);
    dummy.updateMatrix();
    shade.setMatrixAt(i, dummy.matrix);
  });
  group.add(shade);
  return group;
}

/** Liikennevalojen heijastukset märässä kadussa. */
const signalGlow = (signals) => signals.flatMap(({ x, z, turn }) => {
  const post = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
  return [2.9, 5.4].map((along) => ({
    matrix: post.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(along, 5.3, -0.16)).scale(new THREE.Vector3(2.4, 2.4, 1)),
    image: NEON.dot, color: 0x18ff8c, brightness: 1.6,
  }));
});

/** Pysäköidyt autot poikkikatujen varrella sulkuaitojen takana. */
function planCrossParking(samples, streets, random) {
  return streets.flatMap(({ line }) => [-1, 1].flatMap((side) => {
    const cars = [];
    for (let i = 14; i < line.length - 3; i += 5 + Math.floor(random() * 5)) {
      const spot = roadside(line[i], side, 3.3);
      if (random() < 0.4 || !isOffRoad(samples, spot, 1.9, 4.8, EDGE_OFFSET + 3)) continue;
      cars.push({ ...spot, model: ['sedan', 'hatch', 'van'][Math.floor(random() * 3)], color: PAINTS[Math.floor(random() * PAINTS.length)] });
    }
    return cars;
  }));
}

/** Kaupungin pohjakaava: poikkikadut, aukio, talot, sulkuaidat ja kadun elämä. */
export function planCity({ samples, length }, { tunnel, square, road: { crossings } }, random) {
  const range = tunnelRange(tunnel, samples.length);
  const { turns } = findTurns({ samples, length });
  const isHidden = (i) => i > range[0] - 6 && i < range[1] + 6;
  const streets = planCrossStreets(samples, turns.filter(({ from, to }) => !isHidden(from) && !isHidden(to)), square);
  const buildings = planBuildings(samples, range, random, streets, square);
  const closures = planClosures(samples, turns, streets, isHidden);
  const life = planStreetLife(samples, range, crossings, random, (x, z) => (
    onCrossStreet(streets, x, z, 7) || closures.boards.some((board) => Math.hypot(board.x - x, board.z - z) < 5.5)
    || Math.hypot(square.x - x, square.z - z) < square.radius + 4
  ));
  const furniture = planSquare(square, random);
  life.cars.push(...planCrossParking(samples, streets, random));
  life.walkers.push(...furniture.walkers);
  return { range, streets, buildings, closures, life, furniture };
}

/** Yöllinen kaupunki: talot, neonvalot, tunneli, pollarit ja kadun elämä. */
export function createCity(track, surfaces, theme) {
  const { samples } = track;
  const { noise } = surfaces;
  const { square, road } = theme;
  const random = createRandom(57);
  const { range, streets, buildings, closures, life, furniture } = planCity(track, theme, random);
  const plan = buildings.map((building) => ({ ...building, seed: random() }));
  const { signs, pools, shops } = planSigns(plan, random);
  const passage = createTunnel(samples, range);
  const corners = createCrossStreets(samples, streets, closures, surfaces, road);
  const plaza = createSquare(square, furniture, surfaces, road.pavement, random);
  const neon = createNeon([...signs, ...passage.signs, ...corners.signs, ...plaza.signs, ...signalGlow(life.signals)], noise, random);
  const shopfronts = createShopfronts(shops);
  const object = new THREE.Group();
  object.add(
    createBuildings(plan, random, noise), createDetails(plan, random), createBollards(samples, range), createStreetLife(life),
    passage.object, corners.object, plaza.object, shopfronts.object, createPools([...pools, ...plaza.pools]), neon.object,
  );
  return {
    object,
    update: neon.update,
    dispose() {
      neon.dispose();
      shopfronts.dispose();
    },
  };
}
