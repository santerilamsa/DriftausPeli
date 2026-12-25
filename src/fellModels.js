import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, box, tube } from './props.js';

/**
 * Lumen kuormittama tunturikuusi: kapea pylväs, jonka oksakerroksilla on paksut lumityynyt ja niiden alla tummat
 * neulaset. Korkeus on 1 ja leveys metreinä. Kärkiväri on valmis väri: lumi, sen varjopaikat ja neulaset.
 */
export function createLadenSpruce(random, { layers, sides, load = 1 }) {
  const position = [];
  const color = [];
  const index = [];
  const needles = [0.035, 0.05, 0.042];
  const snow = (light) => [0.80 * light + 0.12 * light * light, 0.86 * light + 0.1 * light * light, 0.95 * light + 0.05];
  const lean = [(random() - 0.5) * 0.3, (random() - 0.5) * 0.3];
  const rings = [];
  const width = (t) => 1.28 * (1 - t) ** 0.72 * (1 - 0.25 * (1 - t) ** 4) + 0.09;
  for (let k = 0; k < layers; k++) {
    const t = k / layers;
    const step = 1 / layers;
    // Lumi kasautuu oksille pyöreiksi tyynyiksi: leveitä aaltoja, ei teräviä sakaroita.
    const swell = [2, 3, 5].map((count, n) => ({ count, size: [0.13, 0.13, 0.1][n] * (0.6 + 0.8 * random()), at: random() * Math.PI * 2 }));
    const wave = (i, shift) => swell.reduce((sum, { count, size, at }) => sum + size * Math.cos((count * i * Math.PI * 2) / sides + at + shift), 0);
    const lobes = Array.from({ length: sides }, (_, i) => 0.93 + wave(i, 0) + (random() - 0.5) * 0.12);
    const lifts = Array.from({ length: sides }, (_, i) => wave(i, 1.3) * 1.5);
    const [r, next] = [width(t), width(Math.min(t + step, 1))];
    const y = 0.035 + t * 0.95;
    const phase = random();
    const bulge = 0.5 + 0.5 * load;
    rings.push({ y: y - 0.1 * step, r: r * 0.5, lobes, lifts, sag: 0.2, tone: needles, phase });
    rings.push({ y: y - 0.12 * step, r: r * 0.93, lobes, lifts, sag: 0.55, tone: [0.10, 0.125, 0.13], phase });
    rings.push({ y: y + 0.16 * step, r: r * 1.0, lobes, lifts, sag: 0.5, tone: snow(0.82), phase });
    rings.push({ y: y + 0.52 * step, r: r * 0.83 * bulge + next * 0.17, lobes, lifts, sag: 0.22, tone: snow(1), phase });
    rings.push({ y: y + 0.86 * step, r: next * 0.56, lobes, lifts, sag: 0, tone: snow(0.72), phase });
  }
  for (const { y, r, lobes, lifts, sag, tone, phase } of rings) {
    for (let i = 0; i < sides; i++) {
      const angle = ((i + phase) / sides) * Math.PI * 2;
      const out = r * lobes[i];
      const shade = 0.84 + 0.16 * y;
      position.push(Math.cos(angle) * out + lean[0] * y * y, y - (sag * (1.5 * lobes[i] - 0.95) - lifts[i] * Math.min(sag * 2, 1)) / layers, Math.sin(angle) * out + lean[1] * y * y);
      color.push(tone[0] * shade, tone[1] * shade, tone[2] * (0.5 + 0.5 * shade));
    }
  }
  const top = position.length / 3;
  position.push(lean[0], 1.0, lean[1]);
  color.push(...snow(1));
  for (let ring = 0; ring < rings.length; ring++) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [ring * sides + i, ring * sides + ((i + 1) % sides)];
      if (ring === rings.length - 1) index.push(a, top, b);
      else index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  // Normaalit lasketaan oikeissa mitoissa, sillä puu venytetään monen metrin korkuiseksi.
  geometry.scale(1, 8, 1).computeVertexNormals();
  return geometry.scale(1, 1 / 8, 1);
}

/** Pyöreäreunainen lumikerros katolle tai pinolle: puolikas on alle paksu ja reunat valuvat yli. Koko on [leveys, paksuus, pituus]. */
export function createSnowCap([wide, thick, long], random, sag = 0.12) {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 7, 3, 9);
  geometry.deleteAttribute('uv');
  const position = geometry.getAttribute('position');
  const wobble = Array.from({ length: 12 }, () => random() * 6.28);
  for (let i = 0; i < position.count; i++) {
    let [x, y, z] = [position.getX(i) * 2, position.getY(i) + 0.5, position.getZ(i) * 2];
    const rim = Math.max(Math.abs(x), Math.abs(z)) ** 6;
    const wave = 0.06 * Math.sin(z * 5 + wobble[0]) + 0.05 * Math.sin(x * 4 + z * 3 + wobble[1]);
    x *= 1 - 0.06 * y * y + 0.03 * Math.sin(z * 7 + wobble[2]);
    z *= 1 - 0.03 * y * y + 0.02 * Math.sin(x * 6 + wobble[3]);
    y = y * (1 - 0.42 * rim + wave * 2) - rim * sag * (1 - y);
    position.setXYZ(i, (x * wide) / 2, y * thick, (z * long) / 2);
  }
  geometry.deleteAttribute('normal');
  const smooth = mergeVertices(geometry, 0.002);
  smooth.computeVertexNormals();
  const count = smooth.getAttribute('position').count;
  smooth.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(0.94), 3));
  return smooth;
}

const WOOD = [0x6d5138, 0x5c4430, 0x7a5d41, 0x4f3b2a];
const wood = (i) => WOOD[((i % 4) + 4) % 4];

/** Pyöreä muoto: säteet x, y ja z, kallistus eteen. */
function blob([x, y, z], [px, py, pz], color, lean = 0) {
  const round = mergeVertices(ball(1, [0, 0, 0], color).deleteAttribute('normal')); // yhteiset kärjet pyöristävät valon
  round.computeVertexNormals();
  return round.toNonIndexed().scale(x, y, z).rotateX(lean).translate(px, py, pz);
}

export const FELL_MODELS = {
  /** Reittimerkki: rasti tolpan päässä, heijastimet molemmin puolin. +x osoittaa uralle. */
  cross: () => [
    tube([0.05, 0.062, 2.5], [0, 1.15, 0], 0x6a5038, { sides: 6 }),
    ...[-1, 1].map((side) => box([0.035, 0.13, 1.02], [0, 2.2, 0], 0xb5371c, { rx: side * 0.785, glow: 0xb5371c, power: 0.05 }).translate(side * 0.045, 0, 0)),
  ],
  /** Merkin heijastimet omana mallinaan, koska ne palauttavat ajovalon. */
  crossRetro: () => [-1, 1].flatMap((end) => [-1, 1].map((side) => box([0.16, 0.12, 0.16], [0, 2.2 + end * side * 0.27, end * 0.27], 0xe9edf0, { rx: side * 0.785 }))),
  /** Joustava aurauskeppi, jonka päässä on heijastinnauha. */
  stake: () => [tube([0.014, 0.018, 1.45], [0, 0.6, 0], 0xc4461a, { sides: 5 }), box([0.05, 0.05, 0.05], [0, 1.33, 0], 0xc4461a)],
  stakeRetro: () => [tube([0.021, 0.021, 0.13], [0, 1.2, 0], 0xf0f2f4, { sides: 6 }), tube([0.021, 0.021, 0.07], [0, 1.04, 0], 0xf0f2f4, { sides: 6 })],
  /** Lumiaidan kolmen metrin osa (+z pituus): vinotuet ja vaakalaudat. */
  fence: () => [
    ...[-1.4, 1.4].flatMap((z, i) => [box([0.08, 2.0, 0.08], [0, 0.8, z], wood(i)), box([0.07, 2.1, 0.07], [0.45, 0.72, z], wood(i + 1), { rz: 0.42 })]),
    ...[0, 1, 2, 3, 4, 5].map((i) => box([0.03, 0.14, 3.0], [-0.05, 0.42 + i * 0.27, 0], wood(i * 3 + 1), { rx: (i % 3 - 1) * 0.008 })),
  ],
  /** Laavu: avoin puoli on +x-suunnassa. Hirsiseinät, vino lautakatto ja makuulava. */
  laavu: (lit = true) => {
    const glow = lit ? { glow: 0xff7a26, power: 0.055 } : {};
    return [
      ...Array.from({ length: 7 }, (_, i) => tube([0.115, 0.115, 4.6], [-1.55, 0.15 + i * 0.21, 0], wood(i), { axis: 'z', sides: 7, ...glow })),
      ...[-2.15, 2.15].flatMap((z) => Array.from({ length: 11 }, (_, i) => {
        const back = -1.6;
        const front = i < 7 ? 1.25 : 1.25;
        const from = i < 7 ? back : back + (i - 6) * 0.62;
        return tube([0.11, 0.11, front - from], [(front + from) / 2, 0.15 + i * 0.21, z], wood(i + 2), { axis: 'x', sides: 7, ...glow });
      })),
      box([3.75, 0.09, 5.3], [0.05, 2.18, 0], 0x4c3a2a, { rz: 0.32, ...(lit && { glow: 0xff7a26, power: 0.05 }) }),
      ...[-2.15, 0, 2.15].map((z) => tube([0.075, 0.09, 2.75], [1.3, 1.3, z], wood(1), { sides: 7, ...glow })),
      box([2.4, 0.14, 4.1], [-0.35, 0.42, 0], 0x7b6045, glow),
      ...[-0.7, 0.9].map((z, i) => box([1.7, 0.05, 0.62], [-0.4, 0.52, z], [0x3b4a3a, 0x5b2a24][i])),
    ];
  },
  /** Nuotio kivikehässä. */
  hearth: (lit = true) => [
    ...Array.from({ length: 9 }, (_, i) => ball(0.17 + (i % 3) * 0.03, [Math.cos(i * 0.698) * 0.72, 0.1, Math.sin(i * 0.698) * 0.72], 0x4c4a47, lit ? { glow: 0xff6a18, power: 0.03 } : {})),
    ...[0, 1, 2, 3].map((n) => tube([0.07, 0.085, 0.95], [0, 0.26 + (n % 2) * 0.08, 0], 0x1d130c, { axis: 'x', sides: 6, ...(lit && { glow: 0xff4a08, power: 0.5 }) }).rotateY(n * 0.8)),
    ...[-0.75, 0.75].map((z) => tube([0.03, 0.035, 1.5], [0, 0.72, z], wood(0), { sides: 5 })), tube([0.028, 0.028, 1.7], [0, 1.4, 0], wood(2), { axis: 'z', sides: 5 }),
    tube([0.13, 0.11, 0.2], [0, 1.02, 0.1], 0x15120f, { sides: 9 }), tube([0.008, 0.008, 0.3], [0, 1.26, 0.1], 0x15120f, { sides: 4 }),
  ],
  seat: () => [tube([0.2, 0.22, 1.9], [0, 0.32, 0], 0x5f4833, { axis: 'z', sides: 9 }), ...[-0.6, 0.6].map((z) => box([0.5, 0.2, 0.22], [0, 0.08, z], 0x4c3826))],
  /** Halkopino kahden tolpan välissä. */
  woodpile: () => [
    ...[-1.25, 1.25].map((z) => box([0.1, 1.5, 0.1], [0, 0.7, z], 0x55402c)),
    ...Array.from({ length: 66 }, (_, i) => {
      const [row, column] = [Math.floor(i / 11), i % 11];
      return tube([0.095, 0.105, 0.55], [(i * 0.37) % 0.05, 0.14 + row * 0.19, -1.05 + column * 0.21 + (row % 2) * 0.05], [0xb08a5c, 0x9c7647, 0xc09a68, 0x8a673e][(i * 7) % 4], { axis: 'x', sides: 6 });
    }),
  ],
  /** Reittitaulu: kartta ja katos. +x osoittaa uralle. */
  board: () => [
    ...[-1.15, 1.15].map((z) => tube([0.07, 0.08, 2.9], [0, 1.35, z], 0x5b4530, { sides: 7 })),
    box([0.08, 1.35, 2.2], [0, 1.65, 0], 0x4a3726), box([0.04, 1.15, 1.95], [0.05, 1.65, 0], 0xd7dbd3),
    ...[[0.35, -0.5, 0.5], [0.1, 0.05, 0.7], [-0.2, 0.5, 0.45], [-0.32, -0.35, 0.6]].map(([y, z, size], i) => box([0.02, 0.05, size], [0.08, 1.65 + y, z], [0xb5371c, 0xb5371c, 0x2d6a96, 0xb5371c][i], { rx: [0.5, -0.7, 0.2, 0.9][i] })),
    box([0.9, 0.06, 2.7], [0.05, 2.85, 0], 0x3f2f22, { rz: -0.12 }),
  ],
  /** Pilkkijän koppi jäällä. */
  hut: (lit = true) => [
    box([1.7, 1.85, 1.9], [0, 1.05, 0], 0x7a3322), ...[-0.95, 0.95].map((z) => box([2.3, 0.12, 0.12], [0, 0.1, z], 0x3e3024)),
    box([0.05, 0.55, 0.55], [0.87, 1.35, 0.35], lit ? 0x000000 : 0x4b575d, { glow: 0xffa64a, power: lit ? 1.1 : 0 }), box([0.04, 1.45, 0.62], [0.87, 0.95, -0.45], 0x4f2217),
    tube([0.05, 0.05, 0.8], [-0.5, 2.35, 0.5], 0x26282a, { sides: 6 }), box([1.95, 0.08, 2.15], [0, 2.02, 0], 0x33302c, { rz: 0.06 }),
  ],
  /** Pysäköity kelkka, keula suuntaan -z. color on maalin väri. */
  parked: (color) => [
    ...[-0.5, 0.5].flatMap((x) => [
      box([0.15, 0.04, 1.05], [x, 0.08, -0.85], 0x2a2c30), box([0.13, 0.04, 0.34], [x, 0.16, -1.5], 0x2a2c30, { rx: 0.6 }), tube([0.018, 0.018, 0.5], [x, 0.24, -1.3], 0x2a2c30, { axis: 'z', sides: 5 }),
      box([0.05, 0.44, 0.07], [x * 0.88, 0.32, -0.8], 0x6a6e72, { rz: x * 0.5 }), tube([0.05, 0.05, 0.32], [x * 0.66, 0.46, -0.82], 0x26282b, { sides: 7 }),
      box([0.17, 0.04, 1.25], [x * 0.78, 0.36, 0.35], 0x9aa0a6),
    ]),
    // Tela, jonka päät ovat pyöreät
    box([0.4, 0.27, 1.45], [0, 0.18, 0.55], 0x26282b), ...[-0.17, 1.27].map((z) => tube([0.135, 0.135, 0.4], [0, 0.18, z], 0x26282b, { axis: 'x', sides: 12 })),
    blob([0.4, 0.27, 0.82], [0, 0.6, -0.62], color, 0.12), blob([0.3, 0.2, 0.42], [0, 0.8, -0.5], color, 0.2), blob([0.36, 0.17, 0.72], [0, 0.44, -0.6], 0x2b2e33),
    box([0.44, 0.3, 1.5], [0, 0.5, 0.55], 0x3a3e44), blob([0.21, 0.17, 0.66], [0, 0.76, 0.5], 0x2c2f34), blob([0.2, 0.13, 0.34], [0, 0.74, 1.05], 0x33373c, 0.12),
    ...[-0.2, 0, 0.2].map((x) => box([0.21, 0.34, 0.02], [x, 1.06, -0.5 + Math.abs(x) * 0.35], 0x1a1d21, { rx: 0.6, ry: -x * 1.4 })),
    tube([0.018, 0.018, 0.76], [0, 1.04, -0.12], 0x1b1c1e, { axis: 'x', sides: 6 }), ...[-0.33, 0.33].map((x) => tube([0.026, 0.026, 0.13], [x, 1.04, -0.12], 0x0c0c0d, { axis: 'x', sides: 7 })),
    box([0.4, 0.26, 0.03], [0, 0.4, 1.46], 0x26282b, { rx: -0.2 }), box([0.24, 0.05, 0.03], [0, 0.72, 1.38], 0x6d0f0c), ...[-0.12, 0.12].map((x) => blob([0.09, 0.05, 0.05], [x, 0.66, -1.36], 0xb8c0c8)),
  ],
  /** Talvipukuinen ihminen katsoo suuntaan +z. color on takin väri. */
  visitor: (color, { pants = 0x30353e, hat = 0x2b3038, pom = true } = {}) => {
    const [boots, skin] = [0x24262a, 0xb98a70];
    return [
      ...[-0.11, 0.11].flatMap((x, i) => [
        tube([0.095, 0.075, 0.8], [x, 0.5, i ? 0.03 : -0.02], pants, { sides: 9 }), blob([0.07, 0.08, 0.14], [x, 0.06, 0.04], boots), tube([0.085, 0.085, 0.2], [x, 0.2, 0.01], boots, { sides: 9 }),
      ]),
      blob([0.235, 0.36, 0.175], [0, 1.16, 0], color), blob([0.2, 0.17, 0.16], [0, 0.9, 0], color), blob([0.25, 0.13, 0.145], [0, 1.37, 0], color),
      ...[-1, 1].flatMap((side) => [
        tube([0.072, 0.062, 0.34], [0, 0, 0], color, { sides: 8 }).rotateZ(side * 0.22).translate(side * 0.275, 1.24, 0),
        tube([0.06, 0.05, 0.3], [0, 0, 0], color, { sides: 8 }).rotateX(-0.75).translate(side * 0.295, 0.99, 0.09), blob([0.052, 0.062, 0.06], [side * 0.285, 0.87, 0.2], boots),
      ]),
      tube([0.08, 0.1, 0.1], [0, 1.49, 0], hat, { sides: 9 }), blob([0.092, 0.115, 0.1], [0, 1.61, 0.012], skin), blob([0.112, 0.1, 0.115], [0, 1.675, -0.008], hat), ...(pom ? [blob([0.035, 0.035, 0.035], [0, 1.79, -0.01], 0xd8dce0)] : [blob([0.075, 0.016, 0.085], [0, 1.665, 0.12], hat)]),
    ];
  },
};

/** Lumen peittämä lohkare: lumi jää loiville pinnoille ja kivi näkyy jyrkissä kyljissä. */
export function createSnowyRockMaterial(noise, uniforms, color) {
  const material = new THREE.MeshLambertMaterial({ color });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockNoise = { value: noise };
    shader.uniforms.snowThrough = uniforms.snowThrough;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = (instanceMatrix * vec4(position, 1.0)).xyz;\nvUp = normalize(mat3(instanceMatrix) * (normal / vec3(1.0, 0.6, 1.0))).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D rockNoise;\nuniform vec3 snowThrough;\nvarying vec3 vRock;\nvarying float vUp;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 grain = texture2D(rockNoise, vec2(vRock.x + vRock.z, vRock.y - vRock.z * 0.6) * 0.45);
        float patchy = texture2D(rockNoise, vec2(vRock.x - vRock.y, vRock.z + vRock.y) * 0.21).g;
        float covered = smoothstep(0.42, 0.62, vUp + 0.7 * (patchy - 0.5) + 0.35 * (grain.r - 0.5));
        diffuseColor.rgb = mix(vec3(0.105, 0.108, 0.112) * (0.5 + grain.r) * (0.6 + 0.8 * patchy), diffuseColor.rgb, covered);
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        reflectedLight.directDiffuse += snowThrough * smoothstep(-0.8, 0.6, dot(normal, directionalLights[0].direction)) * diffuseColor.rgb * covered;
        #include <lights_fragment_end>
      `);
  };
  material.customProgramCacheKey = () => 'snowy-rock';
  return material;
}
