import * as THREE from 'three';
import { BUILDING, STREET } from './parkingPlan.js';
import { createRandom } from './random.js';

const BLOCK = { x: 78, z: 64, street: 15 }; // korttelin jako ja kadun leveys (m)
const AVENUE = { z: 4, half: 15, from: BUILDING.right + 26, to: BUILDING.right + 372, rise: 42 }; // leveä puistokatu, joka nousee idässä mäkeä ylös
const WATER = { from: -232, to: -430 }; // joki talon pohjoispuolella
const HIGHWAY = [[-150, -205], [-40, -196], [70, -176], [170, -165], [262, -150], [318, -96], [336, -20], [330, 70], [298, 150], [232, 198], [130, 212], [0, 206], [-150, 222]];
const HIGHWAY_HEIGHT = 6.5; // kulkee kattokannen tasalla, joten kaari näkyy kaiteen yli
const BRIDGE = { z: -318, from: -190, to: 470, towers: [30, 235], deck: -4, top: 62 };
const REACH = { near: 26, far: 345 }; // talojen etäisyys parkkitalosta (m)

/** Ikkunaruudukon ja valaistuksen yhteinen osa. Pienet ruudut tasoittuvat keskiarvoksi kaukana, joten ne eivät välky. */
const NOISE = /* glsl */ `
  float dice(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
`;

/** Talot: laatikko kerrallaan { x, z, width, length, bottom, top, seed, kind }. */
export function planTowers(random) {
  const towers = [];
  const middle = { x: (BUILDING.left + BUILDING.right) / 2, z: (BUILDING.top + BUILDING.bottom) / 2 };
  const [halfWide, halfDeep] = [(BUILDING.right - BUILDING.left) / 2, (BUILDING.bottom - BUILDING.top) / 2];
  const onHighway = (x, z, room) => HIGHWAY.some(([ax, az], i) => {
    const [bx, bz] = HIGHWAY[Math.min(i + 1, HIGHWAY.length - 1)];
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1);
    return Math.hypot(ax + dx * t - x, az + dz * t - z) < room;
  });
  for (let column = -7; column <= 9; column++) {
    for (let row = -9; row <= 7; row++) {
      const [cx, cz] = [column * BLOCK.x + BLOCK.x / 2, row * BLOCK.z + BLOCK.z / 2 + 8];
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const width = 17 + random() * 12;
        const length = 15 + random() * 9;
        const [x, z] = [cx + i * 15.5, cz + j * 12.2];
        const gap = Math.hypot(Math.max(Math.abs(x - middle.x) - halfWide, 0), Math.max(Math.abs(z - middle.z) - halfDeep, 0));
        const dies = random();
        const style = random();
        const height = random();
        if (Math.abs(x) < 56 && z > BUILDING.top - 76 && z < BUILDING.top) continue; // kaartuva ramppi
        if (gap < REACH.near || gap > REACH.far) continue;
        if (x < BUILDING.left && gap > 185) continue; // itäreunalta katsottuna muuten näkyvyysrajan takana
        if (z < WATER.from + 16 && z > WATER.to - 14) continue;
        if (Math.abs(z - AVENUE.z) < AVENUE.half + length / 2 && x > BUILDING.right) continue;
        if (onHighway(x, z, 13 + Math.max(width, length) / 2)) continue;
        if (dies < 0.1) continue;
        // Lähellä katot jäävät kannen tasalle tai alemmas, jotta näkymä on avara. Kauempana kohoavat tornit.
        const far = Math.min(Math.max((gap - 40) / 170, 0), 1);
        const tall = far * (height ** 3.4 * 74 + height * 16);
        const top = STREET + 11 + height * 13 + tall;
        towers.push({ x, z, width, length, bottom: STREET, top, seed: random(), kind: style });
        if (tall > 34) towers.push({ x, z, width: width * 0.62, length: length * 0.62, bottom: top, top: top + 5 + random() * 15, seed: random(), kind: style });
      }
    }
  }
  return towers;
}

function createTowers(towers, day) {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 look;\nvarying vec4 vLook;\nvarying vec3 vAt;\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look;\nvAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;\nvFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vLook;\nvarying vec3 vAt;\nvarying vec3 vFace;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `
        // look: siemen, tyyli, katon korkeus ja suurin leveys
        float seed = vLook.x;
        float kind = vLook.y;
        bool roof = vFace.y > 0.5;
        vec2 at = vec2(abs(vFace.x) > 0.5 ? vAt.z : vAt.x, vAt.y - ${STREET.toFixed(1)});
        vec2 size = kind < 0.4 ? vec2(2.3, 2.9) : kind < 0.75 ? vec2(1.4, 3.2) : vec2(3.1, 3.0);
        vec2 grid = at / size + vec2(seed * 7.0, 0.0);
        vec2 cell = floor(grid);
        vec2 soft = fwidth(grid);
        vec2 inside = abs(fract(grid) - 0.5);
        vec2 half2 = kind < 0.4 ? vec2(${day ? '0.29, 0.30' : '0.22, 0.24'}) : kind < 0.75 ? vec2(0.41, 0.27) : vec2(0.40, 0.20);
        vec2 pane = smoothstep(half2 + soft * 0.5, half2 - soft * 0.5, inside);
        float glass = mix(pane.x * pane.y, half2.x * half2.y * 4.0, smoothstep(0.45, 1.2, max(soft.x, soft.y)));
        float blur = smoothstep(0.5, 1.3, max(soft.x, soft.y));
        float below = vLook.z - vAt.y;
        ${day ? /* glsl */ `
        vec3 wall = kind < 0.4 ? mix(vec3(0.50, 0.44, 0.37), vec3(0.58, 0.55, 0.50), fract(seed * 7.0)) : kind < 0.75 ? mix(vec3(0.33, 0.38, 0.43), vec3(0.46, 0.49, 0.51), fract(seed * 5.0)) : mix(vec3(0.42, 0.33, 0.27), vec3(0.55, 0.52, 0.47), fract(seed * 11.0));
        float pale = dice(cell + seed * 91.0);
        vec3 window = mix(vec3(0.13, 0.17, 0.21), vec3(0.42, 0.52, 0.62), kind < 0.75 && kind > 0.4 ? 0.35 + 0.4 * pale : 0.35 * pale);
        vec3 color = mix(wall, window, glass * 0.9);
        if (roof) color = mix(vec3(0.36, 0.35, 0.33), vec3(0.47, 0.45, 0.42), fract(seed * 13.0));
        vec3 sunward = normalize(vec3(-13.0, 13.5, 14.0));
        float lit = max(dot(vFace, sunward), 0.0);
        color *= vec3(0.36, 0.42, 0.50) + vec3(0.86, 0.78, 0.64) * lit;
        color *= 0.72 + 0.28 * smoothstep(0.0, 26.0, at.y);
        diffuseColor.rgb = color;
        ` : /* glsl */ `
        float busy = kind < 0.4 ? 0.26 : kind < 0.75 ? 0.20 : 0.17;
        float floorLit = step(0.86, dice(vec2(cell.y, seed * 31.0))) * step(0.4, kind); // toimistoissa palaa valo koko kerroksessa
        float lamp = dice(cell + seed * 91.0);
        float on = max(step(1.0 - busy, lamp), floorLit * step(0.12, lamp));
        on = mix(on, busy + 0.28 * floorLit, blur);
        float warmth = fract(lamp * 17.0);
        vec3 light = mix(vec3(1.0, 0.50, 0.17), vec3(0.92, 0.84, 0.66), kind > 0.4 ? 0.15 + 0.75 * warmth : 0.45 * warmth);
        vec3 wall = mix(vec3(0.014, 0.016, 0.030), vec3(0.034, 0.028, 0.040), fract(seed * 7.0));
        // Iltataivas heijastuu laseista ja kadun valo alimmista kerroksista.
        vec3 glow = vec3(0.10, 0.058, 0.085) * max(vFace.x * 0.8 + 0.25, 0.0);
        vec3 color = wall + glow * (0.35 + 0.65 * glass) + vec3(0.30, 0.15, 0.055) * exp(-at.y * 0.16);
        color += glass * on * light * (0.15 + 1.0 * fract(lamp * 53.0) * fract(lamp * 53.0)) * 1.35;
        if (roof) color = vec3(0.030, 0.030, 0.042);
        // Muutaman tornin yläreunassa palaa valonauha.
        if (!roof && fract(seed * 23.0) > 0.90 && vLook.z > 22.0) color += mix(vec3(0.9, 0.5, 0.25), vec3(0.35, 0.55, 0.95), step(0.5, fract(seed * 41.0))) * 1.3 * 0.55 * smoothstep(1.1, 0.7, below) * smoothstep(0.1, 0.4, below);
        diffuseColor.rgb = color;
        `}
      `);
  };
  material.customProgramCacheKey = () => `parking-towers-${day}`;
  const mesh = new THREE.InstancedMesh(geometry, material, towers.length);
  const look = new Float32Array(towers.length * 4);
  const matrix = new THREE.Matrix4();
  towers.forEach(({ x, z, width, length, bottom, top, seed, kind }, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(width, top - bottom, length).setPosition(x, bottom, z));
    look.set([seed, kind, top, Math.max(width, length)], i * 4);
  });
  geometry.setAttribute('look', new THREE.InstancedBufferAttribute(look, 4));
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.7;
  return mesh;
}

/** Kadut, korttelit, puistot ja joki kaukana alhaalla. Autojen valot liikkuvat kaduilla. */
function createStreets(noise, time, day) {
  const material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cityNoise: { value: noise }, cityTime: time });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vAt;
        uniform sampler2D cityNoise;
        uniform float cityTime;
        ${NOISE}
        /** Autojono: along on matka kadulla ja side etäisyys keskilinjasta. Valkoiset valot tulevat vastaan ja punaiset loittonevat. */
        vec3 traffic(float along, float side, float number, float wide) {
          float way = side < 0.0 ? -1.0 : 1.0;
          float lane = floor(abs(side) / 3.4);
          float place = (along - way * cityTime * (8.0 + 3.0 * dice(vec2(number, lane)))) / 13.0;
          float car = step(0.45, dice(vec2(floor(place), number * 7.0 + way + lane * 3.0)));
          float soft = fwidth(place) + 0.02;
          float spot = smoothstep(0.10 + soft, 0.04, abs(fract(place) - 0.5)) * min(0.12 / soft, 1.0);
          float middle = smoothstep(1.5, 0.4, abs(mod(abs(side), 3.4) - 1.7));
          return car * spot * middle * step(abs(side), wide) * (way > 0.0 ? vec3(1.0, 0.10, 0.05) : vec3(1.0, 0.92, 0.78));
        }
      `)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 cell = vec2(vAt.x, vAt.z - 8.0) / vec2(${BLOCK.x.toFixed(1)}, ${BLOCK.z.toFixed(1)});
        vec2 off = (fract(cell + 0.5) - 0.5) * vec2(${BLOCK.x.toFixed(1)}, ${BLOCK.z.toFixed(1)});
        vec2 number = floor(cell + 0.5);
        float avenue = vAt.x > ${BUILDING.right.toFixed(1)} ? vAt.z - ${AVENUE.z.toFixed(1)} : 1000.0;
        float broad = texture2D(cityNoise, vAt.xz * 0.004).g;
        float fine = texture2D(cityNoise, vAt.xz * 0.06).g;
        float street = max(smoothstep(8.2, 7.0, abs(off.x)), smoothstep(8.2, 7.0, abs(off.y)));
        float wide = smoothstep(${(AVENUE.half + 1).toFixed(1)}, ${(AVENUE.half - 1).toFixed(1)}, abs(avenue));
        street = max(street, wide);
        float shore = vAt.z + 10.0 * sin(vAt.x * 0.013);
        float water = smoothstep(${(WATER.from + 2).toFixed(1)}, ${(WATER.from - 2).toFixed(1)}, shore) * smoothstep(${(WATER.to - 2).toFixed(1)}, ${(WATER.to + 2).toFixed(1)}, shore);
        ${day ? /* glsl */ `
        float park = step(0.80, dice(floor(cell) + 5.0));
        vec3 yard = mix(vec3(0.34, 0.33, 0.31), vec3(0.42, 0.40, 0.37), fine);
        yard = mix(yard, vec3(0.12, 0.17, 0.075) * (0.6 + 0.9 * fine), max(park, smoothstep(0.50, 0.60, broad + 0.3 * (fine - 0.5))));
        vec3 color = mix(yard, vec3(0.255, 0.26, 0.265) * (0.85 + 0.3 * fine), street);
        float mark = smoothstep(0.5, 0.2, min(abs(off.x), abs(off.y))) * (1.0 - wide) + wide * smoothstep(1.6, 1.2, abs(avenue)) * 0.6;
        color = mix(color, vec3(0.5), 0.35 * mark * street);
        vec3 cars = traffic(vAt.x, avenue, 3.0, 13.0) * wide + traffic(vAt.x, off.y, number.y, 6.6) * (1.0 - wide) * step(abs(off.y), 7.0);
        color = mix(color, vec3(0.75), 0.8 * max(cars.r, cars.g));
        color = mix(color, vec3(0.27, 0.38, 0.47) * (0.85 + 0.3 * fine), water);
        ` : /* glsl */ `
        // Katulamput piirtävät kadut hehkuvina viivoina.
        vec2 post = abs(fract(vAt.xz / 24.0) - 0.5) * 24.0;
        float pools = max(smoothstep(8.2, 3.0, abs(off.x)) * (0.35 + 0.65 * smoothstep(11.0, 2.0, post.y)), smoothstep(8.2, 3.0, abs(off.y)) * (0.35 + 0.65 * smoothstep(11.0, 2.0, post.x)));
        vec3 color = vec3(0.022, 0.021, 0.030) * (0.6 + 0.9 * fine);
        color += vec3(0.62, 0.31, 0.10) * pools * (0.45 + 0.9 * broad);
        color = mix(color, vec3(0.95, 0.52, 0.20) * (0.5 + 0.5 * smoothstep(12.0, 3.0, post.x)), 0.85 * wide);
        color += 2.4 * traffic(vAt.x, avenue, 3.0, 13.0) * wide;
        color += 1.7 * (traffic(vAt.x, off.y, number.y, 6.6) * step(abs(off.y), 7.0) + traffic(vAt.z, off.x, number.x + 40.0, 6.6) * step(abs(off.x), 7.0)) * (1.0 - wide);
        color += vec3(1.0, 0.72, 0.42) * step(0.86, dice(floor(vAt.xz / 5.5))) * smoothstep(1.6, 0.5, length((fract(vAt.xz / 5.5) - 0.5) * 5.5)) * (1.0 - street) * 0.8;
        // Joesta heijastuu iltataivas ja rantojen valot.
        float glitter = texture2D(cityNoise, vec2(vAt.x * 0.055, vAt.z * 0.012)).r;
        vec3 river = vec3(0.085, 0.058, 0.095) * (0.7 + 0.6 * fine) + vec3(0.85, 0.46, 0.18) * smoothstep(0.58, 0.80, glitter) * (smoothstep(-300.0, -240.0, vAt.z) + smoothstep(-370.0, -425.0, vAt.z)) * 0.55;
        color = mix(color, river, water);
        `}
        diffuseColor.rgb = color;
      `);
  };
  material.customProgramCacheKey = () => `parking-streets-${day}`;
  const { left, right, top, bottom } = BUILDING;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(right - left + 1000, bottom - top + 1000).rotateX(-Math.PI / 2).translate((left + right) / 2, STREET, (top + bottom) / 2), material);
  mesh.renderOrder = 0.8;
  return mesh;
}

/** Siltamoottoritie ja riippusilta. */
function createRoads(time, day) {
  const group = new THREE.Group();
  const concrete = day ? 0x8f8d88 : 0x33241f;
  const plain = new THREE.MeshBasicMaterial({ vertexColors: false, color: concrete });
  const deck = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  deck.onBeforeCompile = (shader) => {
    shader.uniforms.cityTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLane;\nuniform float cityTime;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `
        float way = vLane.x < 0.0 ? -1.0 : 1.0;
        float lane = floor(abs(vLane.x) / 3.6);
        float place = (vLane.y - way * cityTime * (17.0 + 5.0 * lane)) / 15.0;
        float soft = fwidth(place) + 0.02;
        float car = step(0.40, dice(vec2(floor(place), way * 3.0 + lane)));
        float spot = car * smoothstep(0.12 + soft, 0.05, abs(fract(place) - 0.5)) * min(0.16 / soft, 1.0) * smoothstep(1.6, 0.5, abs(mod(abs(vLane.x), 3.6) - 1.8));
        float pool = 0.55 + 0.45 * cos(vLane.y * 6.2832 / 30.0);
        ${day
    ? 'diffuseColor.rgb = mix(vec3(0.36, 0.36, 0.36), vec3(0.78), 0.8 * spot) * (0.95 + 0.1 * pool);'
    : 'diffuseColor.rgb = vec3(0.62, 0.33, 0.12) * (0.35 + 0.75 * pool) + 2.6 * spot * (way > 0.0 ? vec3(1.0, 0.10, 0.05) : vec3(1.0, 0.92, 0.78));'}
      `);
  };
  deck.customProgramCacheKey = () => `parking-highway-${day}`;

  const curve = new THREE.CatmullRomCurve3(HIGHWAY.map(([x, z]) => new THREE.Vector3(x, HIGHWAY_HEIGHT, z)));
  const steps = 160;
  const length = curve.getLength();
  const [positions, uvs, index, sides] = [[], [], [], []];
  const pillars = [];
  for (let n = 0; n <= steps; n++) {
    const [point, tangent] = [curve.getPointAt(n / steps), curve.getTangentAt(n / steps)];
    for (const side of [-8, 8]) {
      positions.push(point.x - tangent.z * side, point.y, point.z + tangent.x * side);
      uvs.push(side, (n / steps) * length);
    }
    for (const side of [-8, 8]) for (const rise of [-1.7, 0.9]) sides.push(point.x - tangent.z * side, point.y + rise, point.z + tangent.x * side);
    if (n % 5 === 2) pillars.push([point.x, point.z]);
    if (!n) continue;
    const at = n * 2;
    index.push(at - 2, at - 1, at, at - 1, at + 1, at);
  }
  const road = new THREE.BufferGeometry();
  road.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  road.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  road.setIndex(index);
  const rails = new THREE.BufferGeometry();
  rails.setAttribute('position', new THREE.Float32BufferAttribute(sides, 3));
  rails.setIndex(Array.from({ length: steps }, (_, n) => [0, 2].flatMap((side) => {
    const [a, b] = [n * 4 + side, n * 4 + 4 + side];
    return [a, b, a + 1, b, b + 1, a + 1];
  })).flat());
  const both = plain.clone();
  both.side = THREE.DoubleSide;
  group.add(new THREE.Mesh(road, deck), new THREE.Mesh(rails, both));

  // Laatikoista koottavat osat: pilarit, sillan tornit ja kansi
  const boxes = pillars.map(([x, z]) => [[2.4, HIGHWAY_HEIGHT - STREET - 1.5, 2.4], [x, (HIGHWAY_HEIGHT + STREET - 1.5) / 2, z]]);
  const { z, from, to, towers, deck: level, top } = BRIDGE;
  boxes.push([[to - from, 1.6, 17], [(from + to) / 2, level - 0.9, z]]);
  for (const x of towers) {
    for (const side of [-9.4, 9.4]) boxes.push([[4.2, top - STREET, 3], [x, (top + STREET) / 2, z + side]]);
    for (const y of [level - 3, 24, 44, top - 2]) boxes.push([[3.2, 2.6, 18], [x, y, z]]);
  }
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), day ? new THREE.MeshBasicMaterial({ color: 0x9a7466 }) : new THREE.MeshBasicMaterial({ color: 0x2c2028 }), boxes.length);
  const matrix = new THREE.Matrix4();
  boxes.forEach(([size, place], i) => blocks.setMatrixAt(i, matrix.makeScale(...size).setPosition(...place)));
  blocks.frustumCulled = false;
  const lanes = new THREE.PlaneGeometry(16, to - from).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate((from + to) / 2, level, z);
  const coordinates = lanes.getAttribute('position');
  lanes.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: coordinates.count }, (_, i) => [coordinates.getZ(i) - z, coordinates.getX(i) - from]).flat(), 2));
  group.add(blocks, new THREE.Mesh(lanes, deck));

  // Kannatinvaijerit ja riiput viivoina, kaapelin valot pisteinä
  const lines = [];
  const spots = [];
  const height = (x) => {
    const [a, b] = towers;
    if (x < a) return level + 2 + (top - level - 2) * Math.max(1 - (a - x) / (a - from), 0) ** 1.5;
    if (x > b) return level + 2 + (top - level - 2) * Math.max(1 - (x - b) / (to - b), 0) ** 1.5;
    const t = ((x - a) / (b - a)) * 2 - 1;
    return level + 5 + (top - level - 5) * t * t;
  };
  for (const side of [-9, 9]) {
    for (let x = from; x < to; x += 7) {
      lines.push(x, height(x), z + side, x + 7, height(x + 7), z + side, x, level, z + side, x, height(x), z + side);
      spots.push([x, height(x), z + side, 1]);
    }
  }
  const cables = new THREE.BufferGeometry();
  cables.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  group.add(new THREE.LineSegments(cables, new THREE.LineBasicMaterial({ color: day ? 0x8a6c60 : 0x5a4650 })));
  for (const x of towers) for (const side of [-9.4, 9.4]) spots.push([x, top + 1.5, z + side, 2]);
  for (let n = 0; n < length; n += 30) {
    const point = curve.getPointAt(n / length);
    spots.push([point.x, HIGHWAY_HEIGHT + 8.5, point.z, 0]);
  }
  // Mäkeä nouseva puistokatu
  const climb = (x) => STREET + 0.3 + AVENUE.rise * Math.max((x - AVENUE.from) / (AVENUE.to - AVENUE.from), 0) ** 1.4;
  const hill = new THREE.PlaneGeometry(1, 1, 1, 40);
  const [spot, lane] = [hill.getAttribute('position'), hill.getAttribute('uv')];
  for (let i = 0; i < spot.count; i++) {
    const [side, t] = [spot.getX(i) * 2, 0.5 - spot.getY(i)];
    const x = AVENUE.from + (AVENUE.to - AVENUE.from) * t;
    spot.setXYZ(i, x, climb(x), AVENUE.z + side * 11);
    lane.setXY(i, side * 11, x);
  }
  group.add(new THREE.Mesh(hill, deck));
  for (let x = AVENUE.from; x < AVENUE.to; x += 21) for (const side of [-1, 1]) spots.push([x, climb(x) + 8, AVENUE.z + side * 13, 0]);
  for (const part of group.children) part.renderOrder = 0.65;
  return { group, spots };
}

/** Pienet valopisteet: katulamput, sillan valot ja tornien punaiset varoitusvalot. */
function createSpots(spots) {
  const colors = [[1.6, 0.95, 0.42], [1.5, 1.25, 0.95], [2.2, 0.16, 0.08]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap((spot) => spot.slice(0, 3)), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(spots.flatMap(([, , , kind]) => colors[kind]), 3));
  const material = new THREE.PointsMaterial({ size: 2.7, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_PointSize = clamp(gl_PointSize, 2.0, 14.0);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      float away = length(gl_PointCoord - 0.5) * 2.0;
      diffuseColor.rgb *= max(0.0, 1.0 - away) * (0.55 + 1.2 * smoothstep(0.4, 0.0, away));
    `);
  };
  material.customProgramCacheKey = () => 'parking-spots';
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 1.6;
  return points;
}

/** Suurkaupunki parkkitalon ympärillä: talot, kadut, moottoritie ja silta. */
export function createParkingCity(noise, theme) {
  const day = Boolean(theme.sun);
  const time = { value: 0 };
  const object = new THREE.Group();
  const towers = planTowers(createRandom(61));
  const { group, spots } = createRoads(time, day);
  object.add(createTowers(towers, day), createStreets(noise, time, day), group);
  if (!day) {
    for (const { x, z, top, seed } of towers) if (top > 34 && seed > 0.55) spots.push([x, top + 1.4, z, 2]);
    object.add(createSpots(spots));
  }
  return {
    object,
    towers,
    update(dt) {
      time.value = (time.value + dt) % 3600;
    },
  };
}
