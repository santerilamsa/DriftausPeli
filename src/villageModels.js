import * as THREE from 'three';
import { createCrossedCards } from './forest.js';
import { box, tube } from './props.js';
import { createRandom } from './random.js';

export const STREET_LAMP = { height: 6, arm: 1.5 };

export const VILLAGE_MODELS = {
  /** Maaseudun katuvalo: ohut pylväs ja lautasmainen kupu. */
  lamp: (lit) => [
    tube([0.06, 0.085, STREET_LAMP.height + 0.5], [0, STREET_LAMP.height / 2, 0], 0x5a554c, { sides: 8 }),
    tube([0.03, 0.03, STREET_LAMP.arm], [STREET_LAMP.arm / 2, STREET_LAMP.height + 0.1, 0], 0x5a554c, { axis: 'x', sides: 6 }),
    tube([0.07, 0.28, 0.16], [STREET_LAMP.arm, STREET_LAMP.height + 0.04, 0], 0x6b7a70, { sides: 14 }),
    tube([0.1, 0.13, 0.14], [STREET_LAMP.arm, STREET_LAMP.height - 0.08, 0], lit ? 0x000000 : 0xc8c4b4, { sides: 10, glow: 0xffb060, power: lit ? 5 : 0 }),
  ],
};

/** Paperilyhty: pullea kylki, jossa näkyvät bambuvanteet, ja mustat päät. Valo on kirkkain keskellä. */
export function createLanternGeometry(lit, ribs = 5, facets = 12) {
  const rings = [[-0.33, 0], [-0.33, 0.12], [-0.28, 0.13], [-0.27, 0.155]];
  for (let k = 0; k <= ribs * 2; k++) {
    const t = k / (ribs * 2);
    rings.push([-0.27 + 0.54 * t, 0.155 + 0.062 * Math.sin(Math.PI * t) ** 0.7 + (k % 2 ? 0.008 : 0)]);
  }
  rings.push([0.28, 0.13], [0.33, 0.12], [0.33, 0]);
  const geometry = new THREE.LatheGeometry(rings.map(([y, r]) => new THREE.Vector2(r, y)), facets).toNonIndexed();
  geometry.deleteAttribute('uv');
  const position = geometry.getAttribute('position');
  const [color, glow] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3)];
  const [paper, hot, edge] = [new THREE.Color(0xc84a26), new THREE.Color(0xff6420), new THREE.Color(0xc81c06)];
  const mixed = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const cap = Math.abs(y) > 0.272;
    if (cap) mixed.set(0x0d0b0a).toArray(color, i * 3);
    else {
      (lit ? mixed.set(0x200a04) : mixed.copy(paper)).toArray(color, i * 3);
      const rib = Math.round((y + 0.27) / (0.54 / (ribs * 2))) % 2 ? 1.08 : 0.72;
      mixed.lerpColors(hot, edge, Math.min(Math.abs(y + 0.03) / 0.27, 1) ** 1.3).multiplyScalar(lit * 1.5 * rib).toArray(glow, i * 3);
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('glow', new THREE.BufferAttribute(glow, 3));
  return geometry;
}

const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  return [canvas, canvas.getContext('2d')];
};
const toTexture = (canvas) => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

/** Kukkiva oksa: haarova oksisto ja sen ympärillä satoja pieniä viisiterälehtisiä kukkia. */
export function createBlossomTexture() {
  const random = createRandom(72);
  const [canvas, c] = canvasOf(512, 512);
  c.lineCap = 'round';
  const twigs = [];
  const grow = (x, y, angle, length, width) => {
    const [ex, ey] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    c.strokeStyle = '#3a2a24';
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo((x + ex) / 2 + (random() - 0.5) * 24, (y + ey) / 2 + (random() - 0.5) * 24, ex, ey);
    c.stroke();
    if (width < 5) twigs.push([x, y, ex, ey]);
    if (width < 1.4) return;
    for (let n = 0; n < 3; n++) grow(x + (ex - x) * (0.4 + 0.3 * n), y + (ey - y) * (0.4 + 0.3 * n), angle + (random() - 0.5) * 1.9, length * (0.5 + random() * 0.25), width * 0.55);
  };
  for (const angle of [-2.4, -1.9, -1.4, -0.9]) grow(256, 500, angle, 230, 8);
  for (let n = 0; n < 1700; n++) {
    const [x0, y0, x1, y1] = twigs[Math.floor(random() * twigs.length)];
    const t = random();
    const [x, y] = [x0 + (x1 - x0) * t + (random() - 0.5) * 34, y0 + (y1 - y0) * t + (random() - 0.5) * 34];
    if (Math.hypot(x - 256, y - 256) > 244) continue;
    const size = 3.4 + random() * 3.6;
    const light = 74 + random() * 24;
    c.fillStyle = `hsl(${338 + random() * 14} ${30 + random() * 34}% ${light}%)`;
    const turn = random() * 7;
    for (let k = 0; k < 5; k++) {
      c.beginPath();
      c.arc(x + Math.cos(turn + k * 1.257) * size * 0.62, y + Math.sin(turn + k * 1.257) * size * 0.62, size * 0.56, 0, 7);
      c.fill();
    }
    c.fillStyle = '#c8617c';
    c.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
  }
  return toTexture(canvas);
}

/** Kyltit: keksittyjä lyhyitä merkkejä vedoista piirrettynä, joten kone ei tarvitse japanilaista kirjasinta. */
const STROKES = {
  yama: [[[50, 12], [50, 86]], [[16, 40], [16, 86], [84, 86], [84, 40]]],
  kawa: [[[22, 14], [20, 60], [10, 90]], [[50, 18], [50, 80]], [[80, 12], [80, 92]]],
  ta: [[[16, 18], [16, 86], [84, 86], [84, 18], [16, 18]], [[50, 18], [50, 86]], [[16, 52], [84, 52]]],
  ki: [[[10, 34], [90, 34]], [[50, 8], [50, 94]], [[48, 36], [34, 62], [10, 80]], [[52, 36], [66, 62], [92, 80]]],
  tsuki: [[[28, 10], [28, 64], [14, 92]], [[28, 10], [76, 10], [76, 90], [64, 86]], [[28, 36], [76, 36]], [[28, 60], [76, 60]]],
  hi: [[[22, 10], [22, 90], [78, 90], [78, 10], [22, 10]], [[22, 50], [78, 50]]],
  dai: [[[8, 36], [92, 36]], [[52, 8], [48, 50], [10, 92]], [[52, 40], [90, 92]]],
  ko: [[[50, 8], [50, 90], [38, 82]], [[24, 38], [10, 70]], [[76, 36], [92, 68]]],
  kome: [[[10, 50], [90, 50]], [[50, 8], [50, 94]], [[24, 18], [38, 38]], [[76, 18], [62, 38]], [[46, 54], [12, 88]], [[54, 54], [90, 88]]],
  take: [[[24, 10], [10, 40]], [[18, 26], [46, 26]], [[32, 28], [32, 92]], [[66, 10], [54, 40]], [[60, 26], [92, 26]], [[76, 28], [76, 88], [66, 82]]],
};
const NAMES = [['yama', 'kawa'], ['ko', 'take'], ['dai', 'ki'], ['tsuki', 'yama'], ['kome', 'ta'], ['hi', 'kawa'], ['take', 'ta'], ['ko', 'tsuki']];
export const SIGN_COUNT = NAMES.length;

export function createNameTexture() {
  const [canvas, c] = canvasOf(1024, 256);
  const grounds = ['#2a1d15', '#d8cdb4', '#7c1f18', '#d8cdb4', '#22304a', '#3a2618', '#d8cdb4', '#2a1d15'];
  NAMES.forEach((name, n) => {
    c.save();
    c.translate(n * 128, 0);
    c.fillStyle = grounds[n];
    c.fillRect(0, 0, 128, 256);
    const dark = grounds[n] === '#d8cdb4';
    c.strokeStyle = dark ? '#5a3a24' : '#a88a58';
    c.lineWidth = 5;
    c.strokeRect(6, 6, 116, 244);
    c.strokeStyle = dark ? '#1c1512' : '#ecdcb4';
    c.lineCap = c.lineJoin = 'round';
    name.forEach((letter, k) => {
      c.save();
      c.translate(20, 24 + k * 112);
      c.scale(0.88, 0.96);
      c.lineWidth = 9;
      for (const stroke of STROKES[letter]) {
        c.beginPath();
        for (const [x, y] of stroke) c.lineTo(x, y);
        c.stroke();
      }
      c.restore();
    });
    c.restore();
  });
  return toTexture(canvas);
}

/** Kukkivan puun latvus: suuria oksia joka suuntaan ja kupumainen muoto. Korkeus on 1. */
export function createBlossomCrown() {
  const random = createRandom(73);
  const geometry = createCrossedCards(1, 1, 1);
  geometry.dispose();
  const [position, normal, uv, color, index] = [[], [], [], [], []];
  for (let n = 0; n < 26; n++) {
    const angle = n * 2.4;
    const t = (n + 0.5) / 26;
    const lift = 0.52 + 0.36 * t;
    const reach = 0.34 * Math.sqrt(Math.max(1 - ((lift - 0.62) / 0.36) ** 2, 0.05)) * (0.6 + random() * 0.4);
    const center = [Math.cos(angle) * reach, lift, Math.sin(angle) * reach];
    const size = 0.17 + random() * 0.09;
    const out = new THREE.Vector3(center[0] * 2, (lift - 0.55) * 2.2 + 0.35, center[2] * 2).normalize();
    const face = new THREE.Vector3(random() - 0.5, random() * 0.7 - 0.2, random() - 0.5).addScaledVector(out, 0.35).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(face).normalize();
    const up = face.clone().cross(side);
    const base = position.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      position.push(center[0] + (side.x * i + up.x * j) * size, center[1] + (side.y * i + up.y * j) * size, center[2] + (side.z * i + up.z * j) * size);
      normal.push(out.x, out.y, out.z);
      uv.push((i + 1) / 2, (j + 1) / 2);
      const shade = 0.62 + 0.38 * t + 0.1 * j;
      color.push(shade, shade, shade);
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const crown = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) crown.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  crown.setIndex(index);
  return crown;
}

/** Käyrä runko ja viisi haaraa. Korkeus on 1. */
export function createBlossomTrunk() {
  const random = createRandom(74);
  const parts = [];
  const limb = (from, to, r0, r1) => {
    const [p, q] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const way = q.clone().sub(p);
    const geometry = new THREE.CylinderGeometry(r1, r0, way.length(), 7, 1, true).translate(0, way.length() / 2, 0);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate(p.x, p.y, p.z);
    parts.push(geometry);
  };
  limb([0, -0.05, 0], [0.03, 0.2, 0.01], 0.042, 0.032);
  limb([0.03, 0.2, 0.01], [-0.01, 0.38, 0.03], 0.032, 0.026);
  for (let k = 0; k < 6; k++) {
    const angle = k * 1.05 + random() * 0.5;
    const [y0, reach] = [0.24 + 0.025 * k, 0.15 + random() * 0.05];
    const mid = [Math.cos(angle) * reach, y0 + 0.17, Math.sin(angle) * reach];
    limb([0.01, y0, 0.02], mid, 0.02, 0.013);
    for (const turn of [-0.5, 0.4]) limb(mid, [mid[0] + Math.cos(angle + turn) * 0.13, mid[1] + 0.2 + random() * 0.1, mid[2] + Math.sin(angle + turn) * 0.13], 0.012, 0.004);
  }
  return parts;
}
