import * as THREE from 'three';
import { FELL_MODELS } from './fellModels.js';
import { ball, box, buildModel, paint, tube } from './props.js';
import { createRandom } from './random.js';

/** Motocrossradan esineet. Etupuoli on +x-suunnassa eli rataa kohti, ellei toisin sanota. */
const [STEEL, WOOD, RUBBER, DARK] = [0x8b9094, 0x94754c, 0x141416, 0x1c1e21];
const each = (values, make) => values.flatMap(make);
const place = (parts, { x = 0, y = 0, z = 0, turn = 0 }) => parts.map((part) => part.rotateY(turn).translate(x, y, z));

/** Putki pisteestä a pisteeseen b. */
function rod(a, b, radius, color, sides = 6) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const way = to.clone().sub(from);
  const spin = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  return paint(new THREE.CylinderGeometry(radius, radius, way.length(), sides).applyQuaternion(spin).translate(...from.add(to).multiplyScalar(0.5).toArray()), color);
}

/** Kappale, jonka pinta on epätasainen ja sävy vaihtelee kulmasta toiseen. */
function rough(geometry, amount, tones, seed) {
  const random = createRandom(seed);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const moved = new Map();
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const at = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = at.map((value) => value.toFixed(3)).join();
    if (!moved.has(key)) moved.set(key, [...at.map((value) => value + (random() - 0.5) * amount), Math.floor(random() * tones.length)]);
    const [x, y, z, tone] = moved.get(key);
    position.setXYZ(i, x, y, z);
    colors.push(...color.set(tones[tone]).toArray());
  }
  flat.computeVertexNormals();
  const painted = paint(flat, 0xffffff);
  painted.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return painted;
}

/** Tuulessa aaltoileva lippu tangon päässä. turn = π tekee kankaan toisen puolen. */
function flutter(turn) {
  const cloth = new THREE.PlaneGeometry(0.74, 0.52, 9, 3);
  const position = cloth.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const out = position.getX(i) + 0.37;
    position.setXYZ(i, out * 0.94, position.getY(i) - 0.16 * out * out, 0.1 * out * Math.sin(out * 9 + position.getY(i) * 2));
  }
  if (turn) cloth.index.array.reverse();
  cloth.computeVertexNormals();
  return cloth.rotateY(Math.PI / 2 + 0.35).translate(0.6, 2.68, -0.62);
}

export const MOTO_MODELS = {
  /** Olkipaali (pituus z-suunnassa) naruineen. */
  bale: () => [
    rough(new THREE.BoxGeometry(0.5, 0.43, 1.24, 4, 3, 9).translate(0, 0.215, 0), 0.035, [0xd2b264, 0xb8954a, 0xc6a55a, 0xa9853f, 0xdabd76], 31),
    ...[-0.3, 0.3].map((z) => box([0.515, 0.445, 0.014], [0, 0.216, z], 0xb5601e)),
  ],
  /** Kankaalla päällystetty vaahtomuovipehmuste. */
  block: () => [
    paint(new THREE.CylinderGeometry(0.26, 0.42, 0.62, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 2.75).translate(0, 0.31, 0), 0xffffff),
    box([0.52, 0.09, 1.5], [0, 0.09, 0], 0x2a2c2f),
  ],
  /** Joustava muovinen merkkipaalu. */
  stake: () => [tube([0.021, 0.021, 1.2], [0, 0.5, 0], 0xe7e5df, { sides: 5 }), tube([0.026, 0.026, 0.16], [0, 0.98, 0], 0xd2401c, { sides: 5 })],
  /** Teräksinen mellakka-aita, leveys z-suunnassa. */
  barrier: () => [
    ...[0.16, 1.08].map((y) => tube([0.02, 0.02, 2.3], [0, y, 0], STEEL, { axis: 'z', sides: 5 })),
    ...[-1.14, 1.14].flatMap((z) => [tube([0.02, 0.02, 1.08], [0, 0.55, z], STEEL, { sides: 5 }), box([0.62, 0.03, 0.05], [0, 0.02, z * 0.86], 0x6f7478)]),
    ...Array.from({ length: 13 }, (_, n) => tube([0.008, 0.008, 0.92], [0, 0.62, -0.99 + n * 0.165], STEEL, { sides: 3 })),
  ],
  /** Lähtöportin puomi maahan kaatuneena (leveys x-suunnassa, ajosuunta -z). */
  gate: () => [
    box([1.0, 0.05, 0.1], [0, 0.035, 0.1], 0x5c6064),
    ...[-0.42, 0, 0.42].map((x) => tube([0.017, 0.017, 0.52], [x, 0.05, -0.2], 0xc9a227, { axis: 'z', sides: 6 })),
    tube([0.017, 0.017, 0.88], [0, 0.05, -0.46], 0xc9a227, { axis: 'x', sides: 6 }),
  ],
  /** Lähettäjän koroke ja koppi. */
  starter: () => [
    ...each([-0.8, 0.8], (x) => each([-0.8, 0.8], (z) => box([0.1, 2.9, 0.1], [x, 0.35, z], WOOD))),
    box([1.9, 0.08, 1.9], [0, 0.9, 0], WOOD), box([2.2, 0.08, 2.2], [0, 2.95, 0], 0xb8281f, { rz: -0.06 }),
    ...each([1.3, 1.75], (y) => [box([1.8, 0.09, 0.03], [0, y, 0.86], 0xe4e1d8), box([0.03, 0.09, 1.8], [0.86, y, 0], 0xe4e1d8)]),
    ...[0.2, 0.55].map((y, n) => box([0.5, 0.06, 0.8], [-1.25 + n * 0.24, y, 0], WOOD)),
    ...place(FELL_MODELS.visitor(0xe27a16, { pants: 0x23262b, hat: 0xe9e6df, pom: false }), { x: 0.2, y: 0.94, turn: Math.PI / 2 }),
  ],
  /** Liputtajan puinen koroke. Liputtajalla on huomioliivi ja keltainen lippu. */
  post: () => [
    ...each([-0.65, 0.65], (x) => each([-0.65, 0.65], (z) => box([0.1, 1.5, 0.1], [x, 0.3, z], WOOD))),
    ...[-0.52, -0.17, 0.17, 0.52].map((x) => box([0.32, 0.05, 1.5], [x, 1.06, 0], 0xa58558)),
    ...each([-0.68, 0.68], (z) => box([1.4, 0.08, 0.04], [0, 1.95, z], WOOD)), box([0.04, 0.08, 1.4], [-0.68, 1.95, 0], WOOD),
    ...each([-0.68, 0.68], (z) => each([-0.66, 0.66], (x) => box([0.07, 1, 0.07], [x, 1.5, z], WOOD))),
    box([0.04, 0.72, 1.5], [0.72, 0.62, 0], 0xe4e1d8), box([0.05, 0.16, 1.5], [0.725, 0.62, 0], 0xb8281f),
    ...place(FELL_MODELS.visitor(0xd9e021, { pants: 0x2a2d33, hat: 0xc8371c, pom: false }), { x: 0.1, y: 1.08, turn: Math.PI / 2 }),
    rod([0.42, 2.1, -0.34], [0.62, 2.95, -0.62], 0.012, 0xd8d6cf, 5),
    ...[0, Math.PI].map((turn) => paint(flutter(turn), 0xf0c414)),
  ],
  /** Kaareva mainoslippu. */
  pennant: () => {
    const pole = Array.from({ length: 9 }, (_, n) => {
      const t = n / 8;
      return [0, 4.4 * t, 0.62 * Math.max(t - 0.45, 0) ** 2 * 3.3];
    });
    const sail = new THREE.Shape();
    sail.moveTo(0.02, 0.9);
    for (const [, y, z] of pole.slice(2)) sail.lineTo(z + 0.02, y);
    sail.quadraticCurveTo(1.05, 4.1, 0.94, 3.3);
    sail.lineTo(0.78, 1.15);
    sail.lineTo(0.02, 0.9);
    const cloth = (turn) => paint(new THREE.ShapeGeometry(sail, 4).rotateY(-Math.PI / 2).scale(turn, 1, 1), 0xffffff);
    const back = cloth(1);
    const front = new THREE.ShapeGeometry(sail, 4).rotateY(-Math.PI / 2);
    front.index.array.reverse();
    front.computeVertexNormals();
    return [...pole.slice(1).map((to, n) => rod(pole[n], to, 0.02, 0xb8bcc0, 4)), back, paint(front, 0xffffff), box([0.5, 0.05, 0.5], [0, 0.02, 0], DARK)];
  },
  /** Taitettava katos: valkoinen runko, kankaan väri kopiosta. */
  canopy: () => [
    paint(new THREE.ConeGeometry(2.24, 0.75, 4, 1, true).rotateY(Math.PI / 4).translate(0, 2.76, 0), 0xffffff),
    ...each([-1, 1], (i) => [box([0.02, 0.26, 3.16], [i * 1.58, 2.28, 0], 0xffffff), box([3.16, 0.26, 0.02], [0, 2.28, i * 1.58], 0xffffff)]),
    ...each([-1.52, 1.52], (x) => each([-1.52, 1.52], (z) => box([0.04, 2.3, 0.04], [x, 1.15, z], 0xc3c7ca))),
    box([0.02, 1.9, 3.1], [1.56, 1.2, 0], 0xffffff),
  ],
  /** Kilpapyörä tukipukilla (keula -z), väri kopiosta. */
  spare: () => {
    const [front, rear] = [[0, 0.62, -0.74], [0, 0.62, 0.74]];
    const wheel = ([x, y, z], radius) => [
      paint(new THREE.TorusGeometry(radius, 0.055, 6, 20).rotateY(Math.PI / 2).translate(x, y, z), RUBBER),
      paint(new THREE.TorusGeometry(radius - 0.06, 0.013, 4, 20).rotateY(Math.PI / 2).translate(x, y, z), 0x2b2d31), tube([0.045, 0.045, 0.2], [x, y, z], 0xc79a2e, { axis: 'x', sides: 8 }),
      ...Array.from({ length: 8 }, (_, n) => rod([(n % 2 ? 1 : -1) * 0.04, y, z], [0, y + Math.cos(n * 0.785) * (radius - 0.06), z + Math.sin(n * 0.785) * (radius - 0.06)], 0.004, 0xb4b8bb, 3)),
    ];
    return [
      ...wheel(front, 0.33), ...wheel(rear, 0.31),
      ...each([-0.1, 0.1], (x) => [rod([x, 0.62, -0.74], [x, 1.3, -0.4], 0.024, 0xc79a2e), rod([x, 0.62, 0.74], [x * 0.9, 0.68, 0.17], 0.026, 0xa9adb0)]),
      box([0.24, 0.34, 0.36], [0, 0.72, -0.02], 0x55585c), box([0.2, 0.24, 0.2], [0, 0.98, -0.1], 0x74777b), rod([0.14, 0.85, -0.12], [0.16, 1.02, 0.55], 0.045, 0x9b9fa2),
      paint(new THREE.CylinderGeometry(0.11, 0.17, 0.62, 5).rotateX(Math.PI / 2 - 0.12).scale(0.9, 1, 1).translate(0, 1.14, -0.16), 0xffffff),
      box([0.16, 0.07, 0.68], [0, 1.25, 0.36], DARK, { rx: 0.05 }), box([0.17, 0.03, 0.4], [0, 1.23, 0.78], 0xffffff, { rx: -0.22 }), box([0.03, 0.24, 0.3], [0.13, 1.08, 0.52], 0xf0efe9), box([0.03, 0.24, 0.3], [-0.13, 1.08, 0.52], 0xf0efe9),
      box([0.17, 0.025, 0.6], [0, 1.09, -0.78], 0xffffff, { rx: 0.13 }), box([0.22, 0.24, 0.02], [0, 1.26, -0.54], 0xf0efe9, { rx: -0.4 }),
      rod([-0.4, 1.42, -0.3], [0.4, 1.42, -0.3], 0.012, 0x33363a), ...[-0.35, 0.35].map((x) => rod([x - 0.055, 1.42, -0.3], [x + 0.055, 1.42, -0.3], 0.02, RUBBER)),
      ...each([-0.17, 0.17], (x) => [rod([x * 0.5, 0.5, -0.12], [x, 0, -0.2], 0.018, 0xb8281f, 4), rod([x * 0.5, 0.5, 0.12], [x, 0, 0.2], 0.018, 0xb8281f, 4)]), box([0.24, 0.03, 0.34], [0, 0.5, 0], 0xb8281f),
    ];
  },
  /** Bensakannuja, työkalupakki ja vararengas. */
  crate: () => [
    box([0.2, 0.42, 0.3], [0, 0.21, 0], 0xc02a20), tube([0.03, 0.03, 0.14], [0, 0.48, 0.08], DARK, { sides: 5 }), box([0.2, 0.42, 0.3], [0.3, 0.21, 0.08], 0xd8d6cf),
    box([0.5, 0.36, 0.32], [-0.6, 0.18, 0.1], 0x8f1f1a), box([0.5, 0.03, 0.33], [-0.6, 0.37, 0.1], DARK),
    paint(new THREE.TorusGeometry(0.31, 0.055, 5, 16).rotateX(Math.PI / 2 - 0.0).translate(-0.1, 0.06, 0.7), RUBBER), paint(new THREE.TorusGeometry(0.31, 0.055, 5, 16).rotateX(Math.PI / 2).translate(-0.06, 0.17, 0.72), RUBBER),
    tube([0.17, 0.17, 0.42], [0.55, 0.21, 0.6], 0x24507e, { sides: 12 }), ball(0.09, [0.55, 0.45, 0.6], 0xe4e1d8),
  ],
  /** Katsomon jalusta epätasaisessa rinteessä. */
  plinth: () => [box([8.6, 3, 16], [0.2, -1.45, 0], 0x6f716e)],
};

const MARK = 0xff00ff; // malliihmisen takin väri, joka vaihdetaan jokaiselle omaksi
const OUTFITS = [[0x30353e, 0x2b3038], [0x4a4238, 0xb8281f], [0x23262b, 0xd8d5cc], [0x30353e, 0x1f4f94]];
let figures = null;

/** Malli kopiointia varten. mark on väri, joka vaihdetaan kopion omaksi; ilman sitä kopion väri sävyttää koko mallin. */
export function figureOf(geometry, mark = null) {
  const [position, normal, color, glow] = ['position', 'normal', 'color', 'glow'].map((name) => geometry.getAttribute(name).array);
  const coat = mark && Uint8Array.from({ length: position.length / 3 }, (_, i) => (Math.abs(color[i * 3] - mark.r) + Math.abs(color[i * 3 + 1] - mark.g) + Math.abs(color[i * 3 + 2] - mark.b) < 0.02 ? 1 : 0));
  return { position, normal, color, glow, coat, index: geometry.index?.array };
}

/** Ihmisen malli: neljä eri asua vuorotellen. */
export function personOf(n) {
  figures ??= OUTFITS.map(([pants, hat]) => figureOf(buildModel(FELL_MODELS.visitor(MARK, { pants, hat, pom: false })), new THREE.Color(MARK)));
  return figures[n % figures.length];
}

/**
 * Paikallaan pysyvät esineet yhtenä kappaleena: [{ figure, x, y, z, turn, scale, color }]. Monta erilaista esinettä piirtyy
 * yhdellä kutsulla, eikä suoritin käy niitä läpi yksitellen.
 */
export function gather(items) {
  const total = items.reduce((sum, { figure }) => sum + figure.position.length, 0);
  const [position, normal, color, glow] = Array.from({ length: 4 }, () => new Float32Array(total));
  const index = new Uint32Array(items.reduce((sum, { figure }) => sum + (figure.index?.length ?? figure.position.length / 3), 0));
  const tint = new THREE.Color();
  let [at, corner] = [0, 0];
  for (const { figure, x, y = 0, z, turn = 0, scale = 1, color: own = 0xffffff } of items) {
    const [sin, cos, first, count] = [Math.sin(turn), Math.cos(turn), at / 3, figure.position.length / 3];
    tint.set(own);
    if (figure.index) for (const i of figure.index) index[corner++] = first + i;
    else for (let i = 0; i < count; i++) index[corner++] = first + i;
    glow.set(figure.glow, at);
    for (let i = 0; i < count; i++, at += 3) {
      const px = figure.position[i * 3] * scale;
      const pz = figure.position[i * 3 + 2] * scale;
      const nx = figure.normal[i * 3];
      const nz = figure.normal[i * 3 + 2];
      position[at] = px * cos + pz * sin + x;
      position[at + 1] = figure.position[i * 3 + 1] * scale + y;
      position[at + 2] = pz * cos - px * sin + z;
      normal[at] = nx * cos + nz * sin;
      normal[at + 1] = figure.normal[i * 3 + 1];
      normal[at + 2] = nz * cos - nx * sin;
      if (figure.coat?.[i]) tint.toArray(color, at);
      else {
        const share = figure.coat ? null : tint;
        color[at] = figure.color[i * 3] * (share?.r ?? 1);
        color[at + 1] = figure.color[i * 3 + 1] * (share?.g ?? 1);
        color[at + 2] = figure.color[i * 3 + 2] * (share?.b ?? 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data] of [['position', position], ['normal', normal], ['color', color], ['glow', glow]]) geometry.setAttribute(name, new THREE.BufferAttribute(data, 3));
  return geometry.setIndex(new THREE.BufferAttribute(index, 1));
}
