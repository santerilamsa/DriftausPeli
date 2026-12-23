import * as THREE from 'three';
import { ball, box, paint, tube } from './props.js';

const YELLOW = 0xb87c14;
const DULL = 0x8f6420; // kulunut maali
const STEEL = 0x55534e;
const DARK = 0x1d1d1e;
const RUBBER = 0x17171a;
const GLASS = 0x18222a;
const RUST = 0x6b3f26;
const WHITE = 0xb7b2a6;
const COLD = 0xf2f6ff;
const WARM = 0xffa040;

const [from, to, way, up] = Array.from({ length: 4 }, () => new THREE.Vector3());

/** Palkki pisteestä a pisteeseen b. */
function beam(a, b, thick, color, deep = thick) {
  from.set(...a);
  to.set(...b);
  way.subVectors(to, from);
  const length = way.length();
  const turn = new THREE.Matrix4().lookAt(from, to, Math.abs(way.y) > length * 0.98 ? up.set(1, 0, 0) : up.set(0, 1, 0));
  return paint(new THREE.BoxGeometry(thick, deep, length).applyMatrix4(turn).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
}

/** Ristikkopalkki pisteestä a pisteeseen b pystytasossa: neljä paarretta ja vinosauvat kummallakin kyljellä. wide ja tall ovat [alussa, lopussa]. */
function truss(a, b, [w0, w1], [h0, h1], bays, thick, color) {
  const at = (t, side, rise) => {
    const [wide, tall] = [w0 + (w1 - w0) * t, h0 + (h1 - h0) * t];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (rise * tall) / 2, a[2] + (b[2] - a[2]) * t + (side * wide) / 2];
  };
  const parts = [];
  for (const side of [-1, 1]) for (const rise of [-1, 1]) parts.push(beam(at(0, side, rise), at(1, side, rise), thick, color));
  for (let n = 0; n < bays; n++) {
    const [s, t] = [n / bays, (n + 1) / bays];
    const flip = n % 2 ? 1 : -1;
    for (const side of [-1, 1]) parts.push(beam(at(s, side, -flip), at(t, side, flip), thick * 0.6, color), beam(at(t, side, -1), at(t, side, 1), thick * 0.55, color));
    parts.push(beam(at(s, -flip, 1), at(t, flip, 1), thick * 0.5, color), beam(at(t, -1, -1), at(t, 1, -1), thick * 0.55, color));
  }
  return parts;
}

/** Kuvio [z, y] pursotettuna x-suunnassa leveydeksi width. */
function plate(outline, width, x, color) {
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y))), { depth: width, bevelEnabled: false });
  return paint(geometry.rotateY(Math.PI / 2).translate(x - width / 2, 0, 0), color);
}

const lamp = ([x, y, z], lit, tone = COLD, power = 5) => box([0.34, 0.24, 0.16], [x, y, z], lit ? 0xffffff : 0x9aa0a2, { glow: tone, power: lit * power });

/** Telaketju: pitkulainen lenkki, telapyörät ja kengät. */
function crawler(x, length, height, width) {
  const r = height / 2;
  const half = length / 2 - r;
  const arc = (z, start) => Array.from({ length: 6 }, (_, n) => {
    const angle = start + (n / 5) * Math.PI;
    return [z + Math.cos(angle) * r, r + Math.sin(angle) * r];
  });
  const shoes = Array.from({ length: Math.floor((half * 2) / 0.42) }, (_, n) => box([width + 0.06, height + 0.05, 0.2], [x, r, -half + 0.21 + n * 0.42], 0x35312c));
  return [
    plate([...arc(half, -Math.PI / 2), ...arc(-half, Math.PI / 2)], width, x, 0x2b2824), ...shoes,
    box([width * 1.08, height * 0.42, half * 2], [x, r, 0], 0x4a4236),
    ...Array.from({ length: 6 }, (_, n) => tube([r * 0.42, r * 0.42, width * 1.12], [x, r * 0.52, -half + (n * half * 2) / 5], 0x5b5349, { axis: 'x', sides: 8 })),
    ...[-half, half].map((z) => tube([r * 0.62, r * 0.62, width * 1.1], [x, r, z], 0x5b5349, { axis: 'x', sides: 10 })),
  ];
}

const wheel = (x, y, z, radius, width, rim = DULL) => [
  tube([radius, radius, width], [x, y, z], RUBBER, { axis: 'x', sides: 18 }),
  tube([radius * 0.92, radius * 0.92, width + 0.08], [x, y, z], 0x222225, { axis: 'x', sides: 18 }),
  tube([radius * 0.5, radius * 0.46, width + 0.12], [x, y, z], rim, { axis: 'x', sides: 12 }),
  tube([radius * 0.2, radius * 0.2, width + 0.24], [x, y, z], STEEL, { axis: 'x', sides: 8 }),
];

/** Ohjaamo ikkunoineen: keskipiste ja koko. */
const cabin = ([x, y, z], [w, h, d], color) => [
  box([w, h, d], [x, y, z], color),
  box([w + 0.04, h * 0.5, d * 0.82], [x, y + h * 0.14, z], GLASS), box([w * 0.86, h * 0.58, d + 0.04], [x, y + h * 0.12, z], GLASS),
  box([w + 0.16, 0.1, d + 0.16], [x, y + h / 2 + 0.03, z], color),
];

/** Kaide tai käytävän reuna pisteestä toiseen. */
const railing = ([ax, y, az], [bx, , bz], color = DULL) => {
  const steps = Math.max(Math.round(Math.hypot(bx - ax, bz - az) / 1.6), 1);
  return [
    beam([ax, y + 1.05, az], [bx, y + 1.05, bz], 0.06, color), beam([ax, y + 0.55, az], [bx, y + 0.55, bz], 0.045, color),
    ...Array.from({ length: steps + 1 }, (_, n) => box([0.05, 1.05, 0.05], [ax + ((bx - ax) * n) / steps, y + 0.52, az + ((bz - az) * n) / steps], color)),
  ];
};

/** Kuljetin kaltevana: hihna, ristikkorunko ja rullat. Alkaa pisteestä a ja nousee pisteeseen b. Matka kulkee x-suunnassa. */
function conveyor(a, b, wide, color = DULL) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const lift = ([x, y, z], more) => [x, y + more, z];
  return [
    ...truss(a, b, [wide, wide], [0.8, 0.8], Math.max(Math.round(length / 1.6), 3), 0.1, color),
    beam(lift(a, 0.52), lift(b, 0.52), wide * 0.8, 0x141313, 0.1),
    beam(lift(a, 0.6), lift(b, 0.6), wide * 0.42, 0x8d7a62, 0.16),
    ...[a, b].map(([x, y, z]) => tube([0.36, 0.36, wide * 0.95], [x, y + 0.25, z], STEEL, { axis: 'z', sides: 10 })),
  ];
}

/** Koneiden mallit. Keula osoittaa suuntaan +z. lit on 0 päivällä ja 1 yöllä. */
export const QUARRY_MODELS = {
  excavator: (lit) => [
    ...crawler(-1.35, 5.2, 1.05, 0.65), ...crawler(1.35, 5.2, 1.05, 0.65),
    box([2.2, 0.5, 2.4], [0, 0.85, 0], 0x37332d), tube([0.95, 0.95, 0.35], [0, 1.22, 0], DARK, { sides: 14 }),
    // Yläosa: moottoritila, vastapaino ja ohjaamo vasemmalla
    plate([[-2.7, 1.5], [-2.75, 2.5], [-2.2, 2.95], [0.2, 2.9], [0.5, 2.3], [1.75, 2.1], [1.75, 1.4], [-2.4, 1.4]], 2.9, 0, YELLOW),
    box([2.94, 0.5, 0.8], [0, 1.75, -2.4], DARK), box([2.98, 0.16, 3], [0, 2.32, -0.9], DARK), box([1.1, 0.5, 0.9], [0.75, 3.05, -1.5], DARK),
    tube([0.09, 0.09, 0.7], [0.9, 3.5, -1.5], STEEL, { sides: 6 }), ...railing([-1.4, 2.95, -2.3], [1.4, 2.95, -2.3]),
    ...cabin([-0.95, 2.5, 0.95], [1.05, 1.75, 1.6], YELLOW),
    // Kaartuva puomi, varsi ja kauha
    plate([[0.9, 1.7], [2.2, 4.6], [4.2, 6.0], [5.9, 5.5], [5.95, 5.1], [4.2, 5.25], [2.75, 4.05], [1.7, 1.6]], 0.55, 0.35, YELLOW),
    plate([[5.0, 6.3], [5.5, 6.45], [6.4, 5.4], [7.3, 2.6], [6.95, 2.5], [5.8, 4.7]], 0.42, 0.35, YELLOW),
    ...[0.02, 0.68].map((x) => beam([x, 2.0, 1.8], [x, 4.7, 3.0], 0.2, 0x8a8a88)), beam([0.35, 6.25, 3.4], [0.35, 6.35, 5.1], 0.2, 0x8a8a88), beam([0.35, 6.0, 5.9], [0.35, 3.4, 7.25], 0.16, 0x8a8a88),
    plate([[6.7, 2.7], [7.5, 2.7], [7.75, 1.8], [7.3, 0.95], [6.3, 0.75], [5.75, 1.15], [6.1, 1.25], [6.75, 1.5]], 1.35, 0.35, 0x57493a),
    ...[-0.5, -0.15, 0.2, 0.55].map((x) => box([0.12, 0.1, 0.4], [x + 0.33, 1.15, 5.65], 0x8d8a84, { rx: 0.2 })),
    lamp([-1.3, 3.5, 1.7], lit), lamp([-0.6, 3.5, 1.7], lit), lamp([0.35, 5.0, 3.75], lit), lamp([1.2, 2.2, 1.8], lit, WARM),
  ],
  /** Louhosauto, jonka lava on täynnä kiviainesta. */
  truck: (lit) => [
    ...[-1, 1].flatMap((side) => [...wheel(side * 1.75, 1.15, 3.1, 1.15, 0.75), ...wheel(side * 1.72, 1.15, -1.5, 1.15, 1.25)]),
    box([1.5, 0.9, 7.2], [0, 1.55, 0.6], 0x3a352e), box([4.1, 0.5, 0.9], [0, 1.1, 4.75], YELLOW), box([3.4, 1.5, 1.5], [0, 2.1, 4.2], YELLOW), box([2.3, 1.1, 0.1], [0, 2.1, 4.98], DARK),
    box([4.4, 0.16, 2.1], [0, 2.9, 3.7], YELLOW), ...railing([-2.15, 2.98, 4.7], [2.15, 2.98, 4.7]), ...cabin([-1.05, 3.75, 3.4], [1.5, 1.6, 1.5], YELLOW), box([1.4, 0.9, 1.1], [1.1, 3.4, 3.4], DULL),
    ...[-1.5, 1.5].map((x) => beam([x, 0.7, 5.15], [x * 0.92, 2.9, 4.85], 0.09, DULL)),
    // Lava: pohja nousee taakse, ja edessä on lippa ohjaamon päällä
    plate([[2.4, 3.0], [2.6, 4.75], [4.4, 5.0], [4.45, 4.8], [2.9, 4.45], [2.4, 2.6], [-1.0, 2.1], [-3.9, 3.2], [-3.95, 3.45], [-1.0, 2.5]], 3.9, 0, DULL),
    ...[-1, 1].flatMap((side) => [
      plate([[2.7, 4.7], [-3.6, 4.35], [-3.95, 3.3], [-1.0, 2.2], [2.4, 2.7]], 0.16, side * 1.95, YELLOW),
      ...[-2.6, -1.4, -0.2, 1.0, 2.1].map((z) => box([0.16, 1.7, 0.2], [side * 2.06, 3.45, z], DULL)),
    ]),
    paint(new THREE.IcosahedronGeometry(1, 2).scale(1.85, 1.25, 2.9).translate(0, 4.05, -0.4), 0x7d6a54), ball(0.45, [0.7, 5.05, 0.3], 0x8d8274), ball(0.38, [-0.6, 5.1, -1], 0x776c5e), ball(0.3, [0.2, 5.25, -0.4], 0x8d8274),
    lamp([-1.5, 1.55, 5.2], lit), lamp([1.5, 1.55, 5.2], lit), lamp([-1.9, 3.1, 4.75], lit, WARM, 3), lamp([1.9, 3.1, 4.75], lit, WARM, 3),
  ],
  /** Pyöräkuormaaja. */
  loader: (lit) => [
    ...[-1, 1].flatMap((side) => [...wheel(side * 1.2, 0.95, 1.6, 0.95, 0.65), ...wheel(side * 1.2, 0.95, -1.6, 0.95, 0.65)]),
    plate([[-3.3, 1.1], [-3.35, 2.1], [-2.9, 2.5], [-1.0, 2.6], [-0.7, 1.2]], 1.9, 0, YELLOW), box([1.94, 0.5, 0.5], [0, 1.4, -3.15], DARK), box([1.4, 0.8, 3.4], [0, 1.25, 0.4], 0x37332d),
    ...cabin([0, 2.7, -0.15], [1.5, 1.7, 1.5], YELLOW), box([1.2, 0.9, 1], [0, 1.75, 1.3], YELLOW), tube([0.08, 0.08, 0.8], [0.6, 3.0, -1.9], STEEL, { sides: 6 }),
    ...[-0.62, 0.62].map((x) => plate([[1.0, 2.35], [2.2, 2.2], [3.3, 1.2], [3.4, 0.85], [3.1, 0.85], [2.0, 1.8], [1.0, 1.9]], 0.22, x, YELLOW)), beam([0, 2.3, 1.2], [0, 1.9, 3.0], 0.2, 0x8a8a88),
    plate([[3.2, 1.55], [3.0, 0.6], [3.4, 0.2], [4.7, 0.12], [4.7, 0.22], [3.6, 0.45], [3.45, 1.5], [3.7, 1.7]], 2.8, 0, 0x5c4a34),
    ...[-1.38, 1.38].map((x) => plate([[3.2, 1.55], [3.0, 0.6], [3.4, 0.2], [4.7, 0.12], [4.3, 1.0], [3.7, 1.7]], 0.08, x, DULL)),
    lamp([-0.55, 3.7, 0.65], lit), lamp([0.55, 3.7, 0.65], lit), lamp([-0.8, 1.9, 1.85], lit, WARM, 3), lamp([0.8, 1.9, 1.85], lit, WARM, 3),
  ],
  /** Murskain: syöttösuppilo, leukamurskain, seula ja kolme kuljetinta. Matka kulkee x-suunnassa. */
  crusher: (lit) => [
    ...crawler(-1.5, 6, 1.1, 0.7), ...crawler(1.5, 6, 1.1, 0.7),
    box([3.4, 0.6, 12.5], [0, 1.6, 0], 0x4a4438), ...[-1, 1].flatMap((side) => [-5.6, -2, 2, 5.6].map((z) => box([0.3, 2.6, 0.3], [side * 1.55, 2.9, z], DULL))),
    // Syöttösuppilo leviää ylöspäin
    ...[-1, 1].map((side) => box([0.14, 2.2, 4.6], [side * 1.95, 5.1, -4.4], YELLOW, { rz: -side * 0.42 })), box([4.6, 2.2, 0.14], [0, 5.1, -6.7], YELLOW, { rx: -0.3 }), box([3, 0.8, 4.2], [0, 3.9, -4.4], DULL),
    paint(new THREE.IcosahedronGeometry(1, 1).scale(1.7, 0.7, 2).translate(0, 5.1, -4.4), 0x7d6a54),
    box([2.9, 2.9, 2.6], [0, 3.9, -0.6], YELLOW), ...[-1, 1].flatMap((side) => [tube([1.15, 1.15, 0.35], [side * 1.7, 4.1, -0.6], RUST, { axis: 'x', sides: 18 }), tube([0.3, 0.3, 0.5], [side * 1.7, 4.1, -0.6], STEEL, { axis: 'x', sides: 8 })]),
    box([2.6, 1.7, 2.4], [0, 3.1, 2.3], 0x46453f), box([2.7, 1.1, 0.1], [0, 3.1, 3.55], DARK), box([2.6, 1.2, 4.4], [0, 5.3, 3.4], DULL, { rx: 0.22 }), box([2.2, 0.2, 4.2], [0, 6.0, 3.3], 0x7d6a54, { rx: 0.22 }),
    // Hoitotaso, portaat ja kaiteet
    ...[-1, 1].flatMap((side) => [box([0.9, 0.08, 12], [side * 2.3, 2.6, 0], STEEL), ...railing([side * 2.72, 2.6, -6], [side * 2.72, 2.6, 6])]),
    ...Array.from({ length: 8 }, (_, n) => box([0.9, 0.06, 0.28], [2.3, 0.3 + n * 0.32, 8.1 - n * 0.28], STEEL)),
    // Kuljettimet kasoille
    ...conveyor([1.2, 1.6, 4.6], [13.5, 7.6, 4.6], 1.3), ...conveyor([-1.2, 1.6, 2.2], [-11.5, 6.4, 2.2], 1.1), beam([9.4, 0, 3.9], [9.4, 5.4, 4.2], 0.16, STEEL), beam([9.4, 0, 5.3], [9.4, 5.4, 5.0], 0.16, STEEL),
    beam([-8, 0, 1.6], [-8, 4.6, 1.9], 0.16, STEEL), beam([-8, 0, 2.8], [-8, 4.6, 2.5], 0.16, STEEL),
    ...[-1, 1].flatMap((side) => [box([0.12, 2.6, 0.12], [side * 1.5, 7.2, -2.2], STEEL), lamp([side * 1.5, 8.6, -2.2], lit), lamp([side * 1.5, 7.3, 5.6], lit, WARM, 3)]),
  ],
  /** Kuljettimen kannatinpukki ja 12 metrin osa hihnaa x-suunnassa. Hihna kulkee korkeudella 5.6 m. */
  belt: () => [
    ...truss([-6, 5, 0], [6, 5, 0], [1.9, 1.9], [1.5, 1.5], 6, 0.12, 0x5a564c),
    box([12, 0.08, 1.3], [0, 5.1, 0], 0x141313), box([12, 0.22, 0.75], [0, 5.2, 0], 0x7b684f),
    box([12, 0.06, 0.7], [0, 4.4, 1.35], STEEL), beam([-6, 5.4, 1.7], [6, 5.4, 1.7], 0.05, DULL), beam([-6, 4.95, 1.7], [6, 4.95, 1.7], 0.04, DULL),
    ...[-1, 1].flatMap((side) => [beam([-0.9, 0, side * 1.5], [0, 4.3, side * 0.95], 0.16, STEEL), beam([0.9, 0, side * 1.5], [0, 4.3, side * 0.95], 0.16, STEEL)]),
    beam([-0.45, 2.1, -1.2], [-0.45, 2.1, 1.2], 0.1, STEEL), beam([0.45, 2.1, -1.2], [0.45, 2.1, 1.2], 0.1, STEEL), box([3, 0.35, 4], [0, 0.05, 0], 0x7a756b),
  ],
  /** Siirrettävä valomasto: perävaunu, teleskooppiputki ja neljä heitintä. Valo osoittaa tielle (+x). */
  mast: (lit, tone = COLD) => [
    box([1.3, 0.75, 2.3], [0, 0.85, 0], YELLOW), box([1.34, 0.3, 1.2], [0, 0.9, 0.2], DARK), ...[-0.75, 0.75].flatMap((x) => [tube([0.34, 0.34, 0.2], [x, 0.34, 0], RUBBER, { axis: 'x', sides: 12 })]),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => box([0.08, 0.7, 0.08], [x * 0.95, 0.35, z * 1.25], STEEL))), beam([0, 0.55, 1.1], [0, 0.45, 2.3], 0.1, STEEL),
    tube([0.11, 0.13, 4.6], [0, 3.3, -0.6], STEEL, { sides: 8 }), tube([0.08, 0.09, 5.6], [0, 8.1, -0.6], 0x8a8a88, { sides: 8 }), box([0.12, 0.12, 2.6], [0, 10.9, -0.6], STEEL),
    ...[-1.1, -0.38, 0.38, 1.1].flatMap((z) => [box([0.3, 0.52, 0.6], [0.14, 10.9, -0.6 + z], DARK, { rz: 0.5 }), box([0.06, 0.44, 0.52], [0.31, 10.82, -0.6 + z], lit ? 0xffffff : 0xb4babb, { rz: 0.5, glow: tone, power: lit * 6 })]),
  ],
  office: (lit) => [
    box([2.5, 2.6, 6.1], [0, 1.5, 0], 0x9b9a92), box([2.56, 0.16, 6.16], [0, 2.86, 0], 0x5d6266), box([2.56, 0.18, 6.16], [0, 0.2, 0], 0x5d6266),
    ...[-1.8, 1.2].flatMap((z) => [box([0.06, 1.0, 1.4], [1.26, 1.8, z], 0x6a6d6e), box([0.09, 0.86, 1.26], [1.26, 1.8, z], lit ? 0x000000 : 0x2a3338, { glow: 0xffc070, power: lit * 1.1 })]),
    box([0.07, 2.0, 0.9], [1.27, 1.25, -0.35], 0x40586a), box([1, 0.2, 1.2], [1.8, 0.15, -0.35], STEEL), lamp([1.36, 2.55, -0.35], lit, WARM, 4), box([0.9, 0.5, 0.5], [-1.4, 2.1, 1.4], WHITE),
  ],
  tank: () => [
    tube([1.05, 1.05, 4.6], [0, 1.6, 0], 0x8f8f88, { axis: 'z', sides: 16 }), ...[-1.5, 1.5].map((z) => box([1.7, 0.9, 0.3], [0, 0.4, z], STEEL)), box([0.5, 1.1, 0.4], [1.3, 0.7, 0.6], 0xa33a1c), tube([0.2, 0.2, 0.3], [0, 2.75, 0], STEEL, { sides: 8 }),
    ...[[-1.6, 1.9], [-2.2, 1.3], [-1.5, 1.2]].map(([x, z], n) => tube([0.29, 0.29, 0.88], [x, 0.44, z], [0x2d5270, 0x8b3018, 0x2d5270][n], { sides: 12 })),
  ],
  /** Betoniporsas, jonka pituus on z-suunnassa ja kasvot +x-suuntaan. */
  barrier: () => [
    plate([[-1.19, 0], [1.19, 0], [1.19, 0.18], [-1.19, 0.18]], 0.68, 0, 0x8f897e), plate([[-1.19, 0.18], [1.19, 0.18], [1.17, 0.34], [-1.17, 0.34]], 0.5, 0, 0x99938a), plate([[-1.17, 0.34], [1.17, 0.34], [1.15, 0.92], [-1.15, 0.92]], 0.27, 0, 0xa09a90),
  ],
};

/** Koneen omien heittimien valo sen rakenteissa: lisätään hehkuun kärkipisteittäin. lights: { x, y, z, warm, power }. */
export function shineOn(geometry, lights, strength) {
  const [position, normal, color, glow] = ['position', 'normal', 'color', 'glow'].map((name) => geometry.getAttribute(name));
  const tones = lights.map(({ warm }) => new THREE.Color(warm ? WARM : COLD));
  const sum = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    if (glow.getX(i) + glow.getZ(i) > 0.1) continue;
    sum.setRGB(0, 0, 0);
    lights.forEach(({ x, y, z, power = 1 }, n) => {
      way.set(x - position.getX(i), y - position.getY(i), z - position.getZ(i));
      const distance = way.length();
      const facing = (way.x * normal.getX(i) + way.y * normal.getY(i) + way.z * normal.getZ(i)) / distance;
      const light = (strength * power * (0.3 + 0.7 * Math.max(facing, 0))) / (distance * distance + 14);
      sum.r += tones[n].r * light;
      sum.g += tones[n].g * light;
      sum.b += tones[n].b * light;
    });
    glow.setXYZ(i, glow.getX(i) + sum.r * color.getX(i), glow.getY(i) + sum.g * color.getY(i), glow.getZ(i) + sum.b * color.getZ(i));
  }
  return geometry;
}

/**
 * Jättikaivukone, yön maamerkki: neljä telastoa, ristikkorunko, vinot mastot vaijereineen, 60 metrin kaivuupuomi
 * kauhapyörineen (-x) ja vastapainopuomi (+x). lights saa valonheittimien paikat.
 */
export function giantExcavator(lit) {
  const parts = [];
  const lights = [];
  const PAINT = 0x7f7a6c;
  const shine = (x, y, z, warm = false, power = 1) => {
    lights.push({ x, y, z, warm, power });
    parts.push(box([0.9, 0.7, 0.9], [x, y, z], lit ? 0xffffff : 0xa4a8a6, { glow: warm ? WARM : COLD, power: lit * 7 }));
  };
  for (const x of [-9, 9]) for (const z of [-7.5, -4.5, 4.5, 7.5]) {
    const turned = crawler(0, 13, 2.6, 2.1);
    parts.push(...turned.map((part) => part.rotateY(Math.PI / 2).translate(x, 0, z)));
  }
  parts.push(box([24, 2, 4], [0, 3.7, -6], 0x4c483f), box([24, 2, 4], [0, 3.7, 6], 0x4c483f), box([8, 2.4, 14], [0, 4.4, 0], 0x5a5548), tube([6.5, 7, 1.8], [0, 6.4, 0], 0x46423a, { sides: 24 }));
  // Runko: konehuone, tasot ja kaiteet
  parts.push(box([17, 5, 9], [2, 10, 0], PAINT), box([17.4, 0.5, 9.6], [2, 12.7, 0], 0x4c483f), box([17.1, 1, 9.1], [2, 10.8, 0], 0x35332d), box([12, 0.4, 13], [0, 7.5, 0], 0x4c483f), box([7, 3.4, 5.4], [5, 14.4, 0], WHITE), box([7.1, 1.1, 5.5], [5, 14.8, 0], lit ? 0x000000 : GLASS, { glow: 0xffc070, power: lit * 0.8 }));
  for (const z of [-6.4, 6.4]) parts.push(...railing([-6, 7.7, z], [6, 7.7, z]), ...railing([-6.4, 12.9, z * 0.74], [10.4, 12.9, z * 0.74]));
  // Mastot ja vaijerit
  for (const z of [-3.6, 3.6]) {
    parts.push(...truss([-2, 13, z], [3, 33, z * 0.45], [1.2, 0.8], [1.5, 0.9], 9, 0.2, PAINT), ...truss([8, 13, z], [3.2, 33, z * 0.45], [1.2, 0.8], [1.5, 0.9], 9, 0.2, PAINT));
    for (const [x, y] of [[-44, 21.5], [-26, 17.5]]) parts.push(beam([3, 33, z * 0.45], [x, y, z * 0.5], 0.16, 0x37352f));
    parts.push(beam([3, 33, z * 0.45], [36, 20.5, z * 0.8], 0.16, 0x37352f));
  }
  parts.push(box([2.4, 0.8, 5], [3, 33.3, 0], PAINT));
  // Kaivuupuomi ja kauhapyörä
  parts.push(...truss([-5, 10.5, 0], [-46, 20.5, 0], [4.6, 2.6], [4.2, 2.2], 15, 0.3, PAINT), beam([-5, 11, 0], [-46, 20.6, 0], 1.3, 0x1a1918, 0.2), box([5, 2.6, 3.4], [-46, 20.5, 0], PAINT));
  const [cx, cy, r] = [-50.5, 20, 5.4];
  parts.push(paint(new THREE.TorusGeometry(r, 0.5, 6, 28).translate(cx, cy, 0), RUST), paint(new THREE.TorusGeometry(r * 0.55, 0.3, 5, 20).translate(cx, cy, 0), RUST), tube([1.2, 1.2, 3], [cx, cy, 0], STEEL, { axis: 'z', sides: 14 }));
  for (let n = 0; n < 12; n++) {
    const angle = (n / 12) * Math.PI * 2;
    parts.push(beam([cx, cy, 0], [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, 0], 0.3, RUST), box([1.6, 1.5, 2.3], [cx + Math.cos(angle) * (r + 0.7), cy + Math.sin(angle) * (r + 0.7), 0], 0x4e3526, { rz: angle }));
  }
  // Vastapainopuomi ja purkukuljetin
  parts.push(...truss([10, 11.5, 0], [38, 19, 0], [4.2, 5], [3.6, 3], 10, 0.28, PAINT), box([7, 5, 7.5], [39, 18.5, 0], 0x5a5548), box([7.1, 1.2, 7.6], [39, 19.5, 0], 0x37352f));
  parts.push(...truss([4, 7.6, -3], [48, 9.4, -1], [2, 2], [1.8, 1.6], 18, 0.18, PAINT), beam([4, 8, -3], [48, 9.8, -1], 1.3, 0x141313, 0.12), beam([40, 0, -4], [42, 8.4, -1.6], 0.4, STEEL), beam([40, 0, 2], [42, 8.4, -0.6], 0.4, STEEL));
  parts.push(...cabin([-8.5, 12.5, -5.2], [3, 2.8, 2.6], WHITE));
  shine(3, 34.4, 0); shine(-46, 22.6, 0); shine(-32, 19.8, 1.8, true); shine(-20, 17, -1.9); shine(38, 22, 0, true); shine(-6, 14.8, 4.9); shine(10, 13.8, 4.9, true); shine(-7, 6.4, 6.6); shine(8, 6.4, 6.6); shine(47, 11.4, -1, true); shine(-1, 24, 3.2, true, 0.7);
  return { parts, lights };
}
