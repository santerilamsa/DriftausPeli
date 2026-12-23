import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { onlyNear } from './detail.js';
import { distanceToRoad } from './proximity.js';

const up = new THREE.Vector3(0, 1, 0);

/** Maalaa kappaleen yhdellä värillä. glow on pinnan oma valo. */
export function paint(geometry, color, glow = 0x000000, power = 1) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const count = flat.getAttribute('position').count;
  for (const [name, value] of [['color', new THREE.Color(color)], ['glow', new THREE.Color(glow).multiplyScalar(power)]]) {
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) value.toArray(data, i * 3);
    flat.setAttribute(name, new THREE.BufferAttribute(data, 3));
  }
  return flat;
}

/** Laatikko: koko, keskipiste, väri ja valinnaiset kierrot sekä oma valo. */
export function box([w, h, d], [x, y, z], color, { rx = 0, ry = 0, rz = 0, glow, power } = {}) {
  const geometry = new THREE.BoxGeometry(w, h, d).applyMatrix4(
    new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z),
  );
  return paint(geometry, color, glow, power);
}

/** Lieriö tai kartio. axis on pituussuunta. */
export function tube([top, bottom, length], [x, y, z], color, { axis = 'y', sides = 10, glow, power } = {}) {
  const geometry = new THREE.CylinderGeometry(top, bottom, length, sides);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  return paint(geometry.translate(x, y, z), color, glow, power);
}

export const ball = (radius, [x, y, z], color, { glow, power } = {}) =>
  paint(new THREE.IcosahedronGeometry(radius, 1).translate(x, y, z), color, glow, power);

/** Sivuprofiili [pituus, korkeus] pursotettuna leveydeksi. Vyötärön yläpuoli kapenee. */
function hull(profile, width, color, waist = 0.9, narrowing = 0.32) {
  const shape = new THREE.Shape(profile.map(([along, height]) => new THREE.Vector2(along, height)));
  const bevel = 0.07;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 1, steps: 1,
  }).translate(0, 0, bevel - width / 2).rotateY(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setX(i, position.getX(i) * (1 - narrowing * Math.max(position.getY(i) - waist, 0)));
  }
  geometry.computeVertexNormals();
  return paint(geometry, color);
}

const GLASS = 0x0b0e12;
const RUBBER = 0x0c0c0d;

const wheels = (places, radius, x) => places.flatMap((z) => [-1, 1].flatMap((side) => [
  tube([radius, radius, 0.24], [side * (x - 0.1), radius, z], RUBBER, { axis: 'x', sides: 14 }),
  tube([radius * 0.62, radius * 0.62, 0.26], [side * (x - 0.1), radius, z], 0x6d7074, { axis: 'x', sides: 8 }),
]));

const lights = (length, width, height) => [-1, 1].flatMap((side) => [
  box([0.4, 0.13, 0.08], [side * (width / 2 - 0.3), height, length / 2 - 0.03], 0xb8c0c8, { glow: 0x8fa0b0, power: 0.1 }),
  box([0.42, 0.12, 0.08], [side * (width / 2 - 0.3), height + 0.06, -length / 2 + 0.03], 0x500808, { glow: 0xff1408, power: 0.12 }),
]);

/** Pysäköidyt autot ovat keksittyjä. Keula osoittaa suuntaan +z, ja maalin väri tulee kopiokohtaisesta väristä. */
export const MODELS = {
  sedan: () => [
    hull([[-2.12, 0.3], [-2.2, 0.6], [-2.14, 0.9], [-1.3, 0.96], [0.95, 0.92], [2.0, 0.76], [2.16, 0.55], [2.1, 0.3]], 1.76, 0xffffff),
    hull([[-1.55, 0.92], [-0.95, 1.36], [0.2, 1.4], [1.1, 0.9]], 1.62, GLASS),
    hull([[-0.98, 1.34], [-0.9, 1.41], [0.16, 1.45], [0.3, 1.37]], 1.6, 0xffffff),
    ...[-1, 1].map((side) => box([0.05, 0.5, 0.09], [side * 0.755, 1.13, -0.35], 0xffffff, { rz: side * 0.27 })),
    ...wheels([-1.35, 1.35], 0.32, 0.86),
    ...lights(4.34, 1.76, 0.64),
  ],
  hatch: () => [
    hull([[-1.82, 0.3], [-1.9, 0.6], [-1.84, 0.95], [0.85, 0.94], [1.72, 0.8], [1.9, 0.55], [1.84, 0.3]], 1.7, 0xffffff),
    hull([[-1.78, 0.92], [-1.45, 1.42], [0.05, 1.46], [1.0, 0.92]], 1.58, GLASS),
    hull([[-1.56, 1.4], [-1.42, 1.48], [0.0, 1.52], [0.16, 1.42]], 1.56, 0xffffff),
    ...[-1, 1].flatMap((side) => [-0.3, -1.3].map((z) => box([0.05, 0.56, 0.12], [side * 0.73, 1.16, z], 0xffffff, { rz: side * 0.27 }))),
    ...wheels([-1.2, 1.2], 0.31, 0.83),
    ...lights(3.76, 1.7, 0.66),
  ],
  van: () => [
    hull([[-2.3, 0.35], [-2.34, 1.0], [-2.28, 2.0], [-2.1, 2.1], [1.15, 2.08], [1.85, 1.25], [2.28, 1.05], [2.34, 0.6], [2.28, 0.35]], 1.84, 0xffffff, 1.2, 0.09),
    box([1.5, 0.7, 0.04], [0, 1.66, 1.56], GLASS, { rx: -0.7 }),
    ...[-1, 1].map((side) => box([0.04, 0.5, 0.95], [side * 0.875, 1.6, 0.72], GLASS, { rz: side * 0.09 })),
    ...wheels([-1.45, 1.45], 0.35, 0.92),
    ...lights(4.64, 1.84, 0.78),
  ],
  /** Hirsimökki, jonka etuseinä on +x-suunnassa. Päivällä (lit = false) ikkunoista heijastuu taivas. */
  cabin: (snowy, lit = true) => {
    const [red, white, warm] = [0x7c2a1e, 0xc8c4ba, 0xffa64a];
    const roof = snowy ? 0xdfe8f4 : 0x2c2b2d;
    const pane = (position, size) => [
      box([0.06, size[1] + 0.24, size[0] + 0.24], position, white),
      box([0.1, size[1], size[0]], position, lit ? 0x000000 : 0x4b575d, { glow: warm, power: lit ? 1.25 : 0 }),
      box([0.13, size[1], 0.06], position, white),
      box([0.13, 0.06, size[0]], position, white),
    ];
    const logs = Array.from({ length: 9 }, (_, i) => box([6.1, 0.24, 8.1], [0, 0.55 + i * 0.3, 0], red, { glow: 0xff5a20, power: lit ? 0.012 : 0 }));
    return [
      box([5.9, 7, 7.9], [0, -0.2, 0], 0x4a1a13), ...logs,
      box([6.4, 3, 8.4], [0, -1.3, 0], 0x4c4d4e),
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => box([0.3, 3, 0.3], [i * 3, 1.7, j * 4], white))),
      // Harjakatto ja päätykolmiot
      ...[-1, 1].map((side) => box([4.1, 0.22, 9.4], [side * 1.75, 4.05, 0], roof, { rz: -side * 0.62, glow: 0x5a78a8, power: snowy || !lit ? 0 : 0.05 })),
      ...(snowy ? [] : [box([0.4, 0.14, 9.5], [0, 5.24, 0], 0x1c1c1e)]),
      ...pane([3.06, 1.85, -2.5], [1.5, 1.2]), ...pane([3.06, 1.85, 2.5], [1.5, 1.2]),
      box([0.1, 2.1, 1.05], [3.08, 1.45, 0], 0x3a4a3c), box([0.06, 2.3, 1.3], [3.05, 1.5, 0], white),
      box([1.5, 0.18, 2.4], [3.8, 0.4, 0], 0x6e5b46, { glow: 0xffa050, power: lit ? 0.12 : 0 }), box([1.7, 0.12, 2.8], [3.8, 2.85, 0], roof, { rz: -0.18 }),
      ...[-1, 1].map((side) => box([0.12, 2.3, 0.12], [4.45, 1.6, side * 1.2], white)),
      box([0.14, 0.2, 0.14], [3.2, 2.35, 0.75], 0xffffff, { glow: 0xffc878, power: lit ? 4 : 0 }),
      box([0.7, 1.5, 0.7], [-0.9, 5.3, 1.8], 0x6b4337), box([0.86, 0.14, 0.86], [-0.9, 6.08, 1.8], snowy ? 0xe8eef6 : 0x39312e),
    ];
  },
  /** Perävaunuyhdistelmä: vetoauto (+z) ja lava kontille. */
  truck: () => [
    box([2.4, 2.5, 2.1], [0, 1.95, 5.6], 0xffffff), box([2.3, 0.5, 1.6], [0, 3.35, 5.35], 0xffffff, { rx: 0.16 }),
    box([2.2, 0.95, 0.06], [0, 2.45, 6.66], GLASS), box([2.44, 0.8, 1.0], [0, 2.4, 5.9], GLASS),
    box([2.42, 0.5, 0.2], [0, 0.75, 6.68], 0x25272a), box([2.0, 0.5, 0.05], [0, 1.45, 6.68], 0x1a1b1d),
    ...[-0.8, 0.8].map((x) => box([0.4, 0.2, 0.06], [x, 0.85, 6.8], 0xffffff, { glow: 0xfff0d0, power: 0.9 })),
    ...[-0.9, -0.3, 0.3, 0.9].map((x) => box([0.12, 0.08, 0.1], [x, 3.7, 5.9], 0xffa020, { glow: 0xffa020, power: 2 })),
    box([0.9, 0.3, 13], [0, 0.95, -0.4], 0x26282b), box([2.44, 0.14, 12.3], [0, 1.18, -1.8], 0x303236),
    box([2.44, 0.12, 0.08], [0, 0.95, -7.95], 0x600a08, { glow: 0xff1a0c, power: 0.7 }),
    ...wheels([5.6, 2.9, 1.8, -5, -6.1, -7.2], 0.5, 1.22),
  ],
  /** Konttikurottaja, jonka puomi osoittaa suuntaan +z. */
  stacker: () => [
    box([2.9, 1.1, 6.4], [0, 1.3, 0], 0xffffff), box([2.9, 1.2, 1.6], [0, 1.9, -2.8], 0x2a2b2e),
    box([1.4, 1.6, 1.7], [0, 2.7, -0.4], GLASS), box([1.5, 0.12, 1.8], [0, 3.55, -0.4], 0xffffff),
    box([0.7, 0.8, 9.4], [0.95, 4.6, 0.9], 0xffffff, { rx: -0.5 }), box([0.45, 0.55, 4.6], [0.95, 7.3, 5.7], 0x9a9da0, { rx: -0.5 }),
    box([0.3, 0.3, 3.6], [0.95, 2.7, 1.8], 0x8d9094, { rx: -0.95 }),
    box([6.1, 0.4, 0.6], [0.95, 7.4, 7.9], 0x2a2b2e), box([0.3, 1.2, 0.3], [0.95, 7.9, 7.6], 0x2a2b2e),
    box([0.24, 0.2, 0.24], [0, 3.72, -0.4], 0xffa020, { glow: 0xff9010, power: 4 }),
    ...[-1, 1].map((x) => box([0.3, 0.2, 0.1], [x, 1.7, 3.24], 0xffffff, { glow: 0xfff0d8, power: 3 })),
    ...wheels([-2.2, 2.1], 0.8, 1.55),
  ],
  /** Valonheitinmasto. */
  mast: () => [
    tube([0.2, 0.42, 22], [0, 11, 0], 0x7a7e84, { sides: 8 }), tube([0.8, 0.9, 0.8], [0, 0.4, 0], 0x7c7a74),
    box([3.6, 0.2, 3.6], [0, 22, 0], 0x55585d),
    ...[0, 1, 2, 3].flatMap((i) => [-0.9, 0.9].map((side) => {
      const [sin, cos] = [Math.sin((i * Math.PI) / 2), Math.cos((i * Math.PI) / 2)];
      return box([1.1, 0.8, 0.3], [sin * 1.9 + cos * side, 21.9, cos * 1.9 - sin * side], 0xffffff, { ry: (i * Math.PI) / 2, rx: 0, glow: 0xffd9a8, power: 5 });
    })),
  ],
  /** Lavapino, tynnyreitä ja kaapelikela. */
  cargo: () => [
    ...[0, 1, 2, 3, 4].map((i) => box([1.2, 0.13, 1.2], [0, 0.1 + i * 0.17, 0], i % 2 ? 0x8a6b45 : 0x6f5434)),
    ...[[1.3, 0.2], [1.9, -0.25], [1.5, -0.8]].map(([x, z], i) => tube([0.29, 0.29, 0.88], [x, 0.44, z], [0x2a5a86, 0x2a5a86, 0xa8442a][i], { sides: 12 })),
    tube([0.75, 0.75, 0.12], [-1.6, 0.75, -0.3], 0x8a6b45, { axis: 'z', sides: 16 }), tube([0.75, 0.75, 0.12], [-1.6, 0.75, 0.5], 0x8a6b45, { axis: 'z', sides: 16 }),
    tube([0.45, 0.45, 0.8], [-1.6, 0.75, 0.1], 0x1c1d20, { axis: 'z', sides: 14 }),
  ],
  /** Varastohalli, jonka lastausovet ovat +x-seinässä. */
  shed: () => [
    box([14, 7.5, 34], [0, 3.75, 0], 0x6d7780),
    ...Array.from({ length: 35 }, (_, i) => box([0.08, 6.9, 0.12], [7.02, 3.9, i - 17], 0x59626a)),
    box([14.6, 0.5, 34.6], [0, 7.6, 0], 0x33363b), box([7.4, 0.9, 34.2], [3.4, 8.0, 0], 0x3b3f45, { rz: -0.1 }),
    box([0.2, 0.8, 34.1], [7.05, 0.4, 0], 0x44474b),
    ...[-12, -4, 4, 12].flatMap((z, i) => [
      box([0.2, 4.4, 4.6], [7.05, 2.2, z], 0xc0a030),
      i % 2 ? box([0.26, 4.1, 4.2], [7.06, 2.05, z], 0x000000, { glow: 0xffc27a, power: 0.55 }) : box([0.26, 4.1, 4.2], [7.06, 2.05, z], 0x8b9298),
      ...(i % 2 ? [box([0.3, 1.5, 1.5], [7.08, 0.8, z - 0.9], 0x5a4630), box([0.3, 1.1, 1.3], [7.08, 0.6, z + 0.9], 0x3c5a70), box([0.3, 0.1, 4.2], [7.1, 2.9, z], 0x6b5030)] : []),
      box([0.9, 0.16, 0.5], [7.5, 5.3, z], 0x222428), box([0.7, 0.06, 0.4], [7.5, 5.2, z], 0xffffff, { glow: 0xffdca8, power: 5 }),
    ]),
    ...Array.from({ length: 11 }, (_, i) => box([0.12, 0.8, 1.9], [7.04, 6.4, i * 3 - 15], 0x000000, { glow: 0xffd6a0, power: i % 3 ? 0.5 : 0.08 })),
  ],
  taxiSign: () => [box([0.62, 0.17, 0.2], [0, 1.54, -0.3], 0xffffff, { glow: 0xffb030, power: 1.5 })],

  /** Kulkija, sateella varjon alla. */
  walker: (rainy = true) => [
    ...[-1, 1].map((side) => tube([0.08, 0.065, 0.8], [side * 0.1, 0.42, side * 0.09], 0x17181c, { sides: 6 })),
    tube([0.17, 0.27, 0.85], [0, 1.12, 0], 0x34363e, { sides: 9 }),
    tube([0.12, 0.2, 0.1], [0, 1.52, 0], 0x34363e, { sides: 9 }),
    ball(0.125, [0, 1.68, 0.02], 0x6d5140),
    ball(0.13, [0, 1.71, -0.02], 0x14110f),
    ...(rainy ? [
      tube([0.013, 0.013, 1.0], [0.2, 1.62, 0.14], 0x202020, { sides: 4 }),
      tube([0.03, 0.62, 0.3], [0.14, 2.06, 0.08], 0xffffff, { sides: 10 }),
    ] : [
      tube([0.185, 0.25, 0.62], [0, 1.24, 0], 0xffffff, { sides: 9 }), // sadetakki
      ...[-1, 1].map((side) => tube([0.055, 0.045, 0.62], [side * 0.235, 1.18, side * -0.05], 0xffffff, { sides: 6 })),
    ]),
  ],
  /** Liikennevalo, jonka varsi ulottuu kadun päälle (+x). Valo näkyy suuntaan -z. */
  /** Liikennevalo ajoradan yllä: vihreä tai punainen. */
  signal: (red = false) => [
    tube([0.08, 0.11, 6.1], [0, 3.05, 0], 0x33363b, { sides: 8 }),
    box([5.6, 0.1, 0.1], [2.8, 6, 0], 0x33363b),
    ...[2.9, 5.4].flatMap((x) => [
      box([0.36, 1.05, 0.26], [x, 5.62, 0], 0x15171a),
      ...[red ? 0xff2010 : 0x2a0604, 0x2a1a04].map((color, i) => tube([0.115, 0.115, 0.05], [x, 5.96 - i * 0.33, -0.14], color, { axis: 'z', ...(red && i === 0 && { glow: 0xff1a08, power: 3 }) })),
      tube([0.125, 0.125, 0.05], [x, 5.3, -0.14], red ? 0x04200f : 0x10ff90, { axis: 'z', ...(!red && { glow: 0x18ff8c, power: 2.4 }) }),
    ]),
  ],
};

export const buildModel = (parts) => mergeGeometries(parts);

/** Sammuttaa mallin valot päiväksi. Valaistut ikkunat, joiden pohja on musta, jäävät lasiksi. */
export function unlit(geometry) {
  const [color, glow] = ['color', 'glow'].map((name) => geometry.getAttribute(name));
  const pane = new THREE.Color(0x36424c);
  for (let i = 0; i < glow.count; i++) {
    const bright = Math.max(glow.getX(i), glow.getY(i), glow.getZ(i));
    if (bright > 0.05 && Math.max(color.getX(i), color.getY(i), color.getZ(i)) < 0.02) color.setXYZ(i, pane.r, pane.g, pane.b);
  }
  return dim(geometry, 0);
}

/** Himmentää mallin omia valoja: amount 0…1. */
export function dim(geometry, amount) {
  const { array } = geometry.getAttribute('glow');
  for (let i = 0; i < array.length; i++) array[i] *= amount;
  return geometry;
}

/**
 * Yhteinen materiaali pikkuesineille. glossy lisää autojen maaliin kadun valojen kiillon. weather on kohina,
 * jolla päivänvalossa näkyvä maali haalistuu ja seinän alaosa likaantuu. Päivällä (day) autoista heijastuu taivas.
 */
export function createPropMaterial(glossy = false, weather = null, day = false) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 glow;\nvarying vec3 vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <opaque_fragment>', glossy ? /* glsl */ `
        {
          vec3 toEye = normalize(vViewPosition);
          vec3 bounce = inverseTransformDirection(reflect(-toEye, normal), viewMatrix);
          float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 5.0);
          ${day ? /* glsl */ `
          // Talojen yläpuolelta heijastuu taivas, alempaa vastapäiset seinät.
          float sky = smoothstep(0.22, 0.42, bounce.y + 0.08 * sin(bounce.x * 9.0) * sin(bounce.z * 11.0));
          outgoingLight += fresnel * mix(vec3(0.13, 0.125, 0.12), vec3(0.62, 0.74, 0.88), sky) * smoothstep(-0.05, 0.05, bounce.y);
          ` : /* glsl */ `
          float shops = smoothstep(-0.02, 0.05, bounce.y) * smoothstep(0.34, 0.16, bounce.y);
          float windows = smoothstep(0.3, 0.9, sin(bounce.x * 9.0) * sin(bounce.z * 11.0 + 1.0) + 0.5);
          outgoingLight += fresnel * (shops * windows * vec3(1.5, 1.15, 0.85) + vec3(0.03, 0.03, 0.05) * step(0.0, bounce.y));`}
        }
        #include <opaque_fragment>` : '#include <opaque_fragment>');
    if (!weather) return;
    shader.uniforms.weather = { value: weather };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nuniform sampler2D weather;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // Laudan syyt kulkevat vaakaan, sateen valumat pystyyn ja sammal kasvaa katolla.
        float along = vSpot.z + vSpot.x;
        float grain = texture2D(weather, vec2(along * 0.11, vSpot.y * 2.3)).r;
        float runs = texture2D(weather, vec2(along * 0.9, vSpot.y * 0.09)).r;
        float patchy = texture2D(weather, vec2(along * 0.13, vSpot.y * 0.21)).g;
        diffuseColor.rgb *= (0.62 + 0.45 * grain + 0.32 * runs) * (0.72 + 0.56 * patchy);
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.1, 1.3, vSpot.y + 0.8 * (runs - 0.5));
        float roof = smoothstep(3.0, 3.2, vSpot.y) * smoothstep(0.2, 0.1, max(diffuseColor.r, diffuseColor.g));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.056, 0.036) * (0.7 + 0.7 * grain), 0.75 * roof * smoothstep(0.36, 0.72, 0.55 * texture2D(weather, vec2(vSpot.z, vSpot.x) * 0.31).r + 0.5 * runs));
      `);
  };
  material.customProgramCacheKey = () => `prop-${glossy}-${Boolean(weather)}${day ? '-day' : ''}`;
  return material;
}

/** Jakaa kohteet ruutuihin, joista kamera piirtää vain näkemänsä. */
export function byArea(items, size = 90) {
  const areas = new Map();
  for (const item of items) {
    const key = `${Math.floor(item.x / size)},${Math.floor(item.z / size)}`;
    if (!areas.has(key)) areas.set(key, []);
    areas.get(key).push(item);
  }
  return [...areas.values()];
}

/** Sama malli moneen paikkaan yhdellä piirtokutsulla. places: [{ x, y, z, turn, scale, color }]. */
export function repeatModel(geometry, material, places) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const [matrix, spot, size, spin, color] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Color()];
  places.forEach(({ x, y = 0, z, turn = 0, scale = 1, color: tint = 0xffffff }, i) => {
    mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(up, turn), size.setScalar(scale)));
    mesh.setColorAt(i, color.set(tint));
  });
  return mesh;
}

const TYRE_CHUNK = 48; // pinoja yhdessä piirtokutsussa

/** Kolmen renkaan pinot: { x, z, color }. Peräkkäiset pinot piirretään yhdessä, joten niiden pitää olla lähellä toisiaan. */
export function createTyreStacks(places) {
  const profile = [];
  for (let tyre = 0; tyre < 3; tyre++) {
    for (const [radius, height] of [[0.4, 0], [0.5, 0.07], [0.5, 0.2], [0.4, 0.27]]) {
      profile.push(new THREE.Vector2(radius, tyre * 0.28 + height));
    }
  }
  profile.push(new THREE.Vector2(0.2, 0.83));
  const geometry = new THREE.LatheGeometry(profile, 10);
  const plain = new THREE.CylinderGeometry(0.48, 0.48, 0.83, 6).translate(0, 0.415, 0);
  const material = new THREE.MeshLambertMaterial();
  const group = new THREE.Group();
  for (let first = 0; first < places.length; first += TYRE_CHUNK) {
    const chunk = places.slice(first, first + TYRE_CHUNK);
    group.add(onlyNear([repeatModel(geometry, material, chunk)], 50, repeatModel(plain, material, chunk)));
  }
  return group;
}

/** Laatikoista koottu kappale yhdellä piirtokutsulla. parts: [koko, paikka, väri, kallistus]. */
export function assemble(parts, material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, parts.length);
  const dummy = new THREE.Object3D();
  parts.forEach(([size, position, color, tilt = 0], i) => {
    dummy.scale.set(...size);
    dummy.position.set(...position);
    dummy.rotation.z = tilt;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(color));
  });
  return mesh;
}

/** Paikka tien vieressä. Paikallinen +x osoittaa tielle ja +z suuntaan side * kulkusuunta. */
export function roadside({ position, right }, side, offset) {
  return {
    x: position.x + right.x * side * offset,
    z: position.z + right.z * side * offset,
    turn: Math.atan2(side * right.z, -side * right.x),
  };
}

/** Onko suorakulmio (pituus z-suunnassa) kokonaan vähintään clearance metrin päässä tien keskilinjasta. */
export function isOffRoad(samples, { x, z, turn }, width, length, clearance) {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => {
    const [u, v] = [(i * width) / 2, (j * length) / 2];
    const [px, pz] = [x + u * cos + v * sin, z - u * sin + v * cos];
    return distanceToRoad(samples, px, pz, clearance) >= clearance;
  }));
}
