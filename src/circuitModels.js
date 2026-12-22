import * as THREE from 'three';
import { ball, box, paint, tube } from './props.js';

const GLASS = 0x0c1016;
const CONCRETE = 0x8a8c8c;
const STEEL = 0x70757b;

/** Katsomon mitat (m). Etureuna on +x-suunnassa. */
export const STAND = { length: 16, rows: 9, step: 0.85, rise: 0.5, front: 4.2, base: 1.3 };

/** Nurmivallin mitat (m): katsojat seisovat portailla. */
export const BANK = { length: 11.8, rows: 4, step: 1.45, rise: 0.55, front: 2.9 };

const each = (values, make) => values.flatMap(make);

/** Kilparadan rakennukset ja kalusto. Etupuoli on +x-suunnassa eli rataa kohti, ellei toisin sanota. */
export const CIRCUIT_MODELS = {
  /** Varikkorakennuksen pala: kaksi tallia, joiden yllä on lasitettu kerros. accent on tallin väri. */
  pit: (accent, open) => [
    box([12.4, 0.12, 12], [0, 0.06, 0], 0x6f7172),
    box([6.6, 4, 12], [-2.9, 2, 0], 0x54585d),
    ...each([-5.8, 0, 5.8], (z) => box([5.6, 4, 0.4], [3.2, 2, z], 0xa9adb0)),
    ...each([-2.9, 2.9], (z, i) => (open[i] ? [
      box([0.08, 3.6, 5.4], [0.45, 1.9, z], 0xb9bec2, { glow: 0xe8f0ff, power: 0.32 }),
      box([0.1, 0.5, 5.4], [0.5, 2.9, z], accent, { glow: accent, power: 0.5 }),
      box([5.2, 0.05, 5.3], [3.2, 0.14, z], 0x9a9fa3, { glow: 0xe8f0ff, power: 0.14 }),
      ...[-1.5, 1.5].map((dz) => box([4.4, 0.08, 0.22], [3.2, 3.9, z + dz], 0xffffff, { glow: 0xf0f5ff, power: 3.2 })),
      box([0.6, 1.0, 2.2], [0.9, 0.6, z - 1.3], accent), box([0.62, 0.06, 2.24], [0.9, 1.13, z - 1.3], 0x25282c),
      box([0.5, 1.9, 0.9], [0.85, 1.0, z + 1.9], 0x2a2d31),
      box([0.05, 0.5, 0.8], [0.6, 1.75, z - 1.5], 0x05070a, { glow: 0x58a8ff, power: 1.3 }),
      ...[0, 1, 2].map((n) => tube([0.33, 0.33, 0.26], [1.5, 0.27 + n * 0.27, z + 2.1], 0x141416, { sides: 12 })),
    ] : [
      box([0.16, 3.7, 5.4], [5.5, 1.95, z], 0x8c9195),
      ...[0.6, 1.2, 1.8, 2.4, 3.0].map((y) => box([0.05, 0.05, 5.4], [5.6, y, z], 0x5b6065)),
    ])),
    box([0.3, 0.85, 12], [6.1, 4.3, 0], accent, { glow: accent, power: 0.28 }),
    box([0.34, 0.1, 12], [6.12, 3.86, 0], 0xe8eaec, { glow: 0xffffff, power: 0.3 }),
    // Toinen kerros on sisään vedetty, ja sen edessä on parveke.
    box([12.2, 0.3, 12], [0, 4.75, 0], 0xb4b7b9),
    box([8.6, 3.2, 12], [-1.7, 6.4, 0], GLASS),
    ...each([-5, -3, -1, 1, 3, 5], (z, i) => [
      box([0.06, 2.5, 1.86], [2.65, 6.4, z], 0x10151c, { glow: (i * 5) % 4 ? 0xffb870 : 0x8fb8ff, power: [0.55, 0.2, 0.7, 0.42, 0.12, 0.62][i] }),
      box([0.16, 3.1, 0.1], [2.7, 6.4, z + 1], 0x33373c),
    ]),
    ...[5.35, 5.8].map((y) => box([0.05, 0.05, 12], [6, y, 0], 0xc3c7ca)),
    ...each([-5.9, -3.9, -2, 0, 2, 3.9, 5.9], (z) => box([0.05, 0.95, 0.05], [6, 5.35, z], 0xc3c7ca)),
    box([13.2, 0.3, 12], [0.2, 8.2, 0], 0x3a3e43), box([0.16, 0.6, 12], [6.85, 8.2, 0], 0xd9dcde, { glow: 0xffffff, power: 0.14 }),
    ...[-4, 0, 4].map((z) => box([0.5, 0.06, 0.5], [5, 8.02, z], 0xffffff, { glow: 0xfff0d8, power: 4 })),
    box([2.4, 1.1, 2.6], [-2.5, 8.9, 2], 0x7d8286),
  ],
  /** Kilpailunjohdon torni. */
  tower: () => [
    box([9, 17, 9], [0, 8.5, 0], 0x8f9498), box([10.6, 0.5, 10.6], [0, 17, 0], 0x33373c),
    box([10.2, 3.2, 10.2], [0, 14.9, 0], GLASS),
    ...each([-4, -2, 0, 2, 4], (n) => [
      box([0.08, 2.5, 1.8], [5.12, 14.9, n], 0x10151c, { glow: 0xbfe0ff, power: 0.75 }),
      ...[-1, 1].map((side) => box([1.8, 2.5, 0.08], [n, 14.9, side * 5.12], 0x10151c, { glow: 0xbfe0ff, power: 0.6 })),
    ]),
    ...each([3, 6.2, 9.4], (y, floor) => each([-3, -1, 1, 3], (n, i) => [
      box([0.08, 1.7, 1.5], [4.54, y, n], 0x10151c, { glow: 0xffd6a0, power: (floor * 3 + i * 5) % 4 ? 0.5 : 0.08 }),
      ...[-1, 1].map((side) => box([1.5, 1.7, 0.08], [n, y, side * 4.54], 0x10151c, { glow: 0xffd6a0, power: (floor + i * 3) % 4 ? 0.4 : 0.06 })),
    ])),
    tube([0.06, 0.12, 9], [0, 21.5, 0], 0xb0b4b8, { sides: 6 }), ball(0.28, [0, 26, 0], 0x300806, { glow: 0xff2010, power: 3 }),
  ],
  /** Tallipäällikön katos varikkomuurin takana. */
  pitWall: () => [
    box([1.5, 0.3, 4.4], [0, 0.35, 0], 0x3a3e43), box([1.9, 0.12, 5], [0, 2.75, 0], 0xb8322a), box([1.6, 0.05, 4.6], [0, 2.67, 0], 0xffffff, { glow: 0xf0f5ff, power: 0.9 }),
    ...each([-2.2, 2.2], (z) => box([0.1, 2.5, 0.1], [-0.6, 1.5, z], STEEL)),
    box([0.5, 0.1, 4.2], [0.5, 1.25, 0], 0x2a2d31),
    ...[-1.5, -0.5, 0.5, 1.5].map((z, i) => box([0.06, 0.5, 0.8], [0.55, 1.65, z], 0x05070a, { glow: i % 2 ? 0x58a8ff : 0x7dffb0, power: 1 })),
  ],
  /** Katsomon pala: portaat, tuolirivit, katto ja takaseinä. */
  stand: () => {
    const { length, rows, step, rise, front, base } = STAND;
    const back = front - rows * step;
    return [
      ...Array.from({ length: rows }, (_, row) => [
        box([step + 0.02, base + row * rise, length], [front - (row + 0.5) * step, (base + row * rise) / 2, 0], CONCRETE),
        box([0.4, 0.34, length - 1.4], [front - (row + 0.72) * step, base + row * rise + 0.2, 0], row % 3 === 2 ? 0x8f9396 : 0x2f4260),
      ]).flat(),
      box([0.14, 1.05, length], [front + 0.3, base + 0.3, 0], 0x585d63), box([0.5, base, length], [front + 0.2, base / 2, 0], 0x6d7072),
      box([0.3, 9.6, length], [back - 0.2, 4.8, 0], 0x4d5359),
      ...each([-length / 2 + 0.25, 0, length / 2 - 0.25], (z) => [
        box([0.34, 10.4, 0.34], [back - 0.55, 5.2, z], STEEL),
        box([9.4, 0.3, 0.24], [back + 3.9, 9.9, z], STEEL, { rz: 0.08 }),
      ]),
      box([10.2, 0.14, length], [back + 4.2, 10.15, 0], 0xb9bdc0, { rz: 0.08 }),
      box([0.16, 0.7, length], [back + 9.25, 10.5, 0], 0xb8322a, { glow: 0xb8322a, power: 0.16 }),
      ...[-5.3, 0, 5.3].map((z) => box([0.3, 0.1, 2.6], [back + 6, 9.95, z], 0xffffff, { glow: 0xfff2dc, power: 4 })),
    ];
  },
  /** Ratavalvojan koppi, jossa on vihreä valotaulu molempiin suuntiin. */
  post: () => [
    box([1.8, 1.0, 1.8], [0, 0.5, 0], 0xd4631a), box([1.7, 1.2, 1.7], [0, 1.6, 0], GLASS),
    ...each([-1, 1], (i) => each([-1, 1], (j) => box([0.12, 1.3, 0.12], [i * 0.84, 1.6, j * 0.84], 0xd8dadb))),
    box([2.2, 0.14, 2.2], [0, 2.28, 0], 0xd8dadb),
    box([1.3, 0.9, 0.2], [0.4, 2.95, 0], 0x15181b),
    ...[-1, 1].map((side) => box([1.12, 0.72, 0.03], [0.4, 2.95, side * 0.12], 0x062010, { glow: 0x18ff70, power: 1.3 })),
  ],
  /** Mainostaulun teline ja valaisimet. Taulun pinta on erikseen. */
  billboard: () => [
    ...each([-4.6, 0, 4.6], (z) => [box([0.22, 3.4, 0.22], [-0.1, 1.7, z], STEEL), box([0.14, 3.6, 0.14], [-0.9, 1.6, z], STEEL, { rz: -0.42 })]),
    box([0.16, 2.2, 12.2], [0, 3.6, 0], 0x3c4147),
    ...[-4, 0, 4].map((z) => box([0.9, 0.06, 0.06], [0.5, 4.85, z], STEEL)),
    ...[-4, 0, 4].map((z) => box([0.2, 0.12, 0.6], [0.95, 4.8, z], 0xffffff, { glow: 0xfff2dc, power: 3 })),
  ],
  /** Nurmivalli, jolla katsojat seisovat. */
  bank: () => Array.from({ length: BANK.rows }, (_, row) => [
    box([BANK.step + 0.02, (row + 1) * BANK.rise, BANK.length], [BANK.front - (row + 0.5) * BANK.step, ((row + 1) * BANK.rise) / 2, 0], row % 2 ? 0x34421f : 0x3a4a24),
    box([0.12, 0.12, BANK.length], [BANK.front - row * BANK.step, (row + 1) * BANK.rise, 0], 0x6b5a43),
  ]).flat(),
  /** Iso kuvaruutu ristikkojaloilla. Kuva on erikseen. */
  screen: () => [
    box([1, 6.7, 12.8], [0, 6.9, 0], 0x15171b),
    ...each([-5, 5], (z) => [
      ...each([-0.7, 0.7], (x) => box([0.22, 4, 0.22], [x, 2, z], STEEL)), box([1.7, 0.12, 0.12], [0, 1.7, z], STEEL, { rz: 0.8 }), box([2.2, 0.4, 1.6], [0, 0.2, z], CONCRETE),
    ]),
    ...each([-6.3, 6.3], (z) => box([0.9, 5.2, 0.5], [0.2, 6.9, z], 0x0b0c0e)),
    ...[-4, 0, 4].map((z) => box([0.3, 0.3, 0.5], [0.1, 10.4, z], 0xffffff, { glow: 0xdfeaff, power: 4 })),
  ],
  /** Lipputanko, jossa on pysty viiri. */
  flag: () => [tube([0.035, 0.05, 6.4], [0, 3.2, 0], 0xd0d3d6, { sides: 5 }), box([0.04, 3.4, 0.95], [0, 4.6, 0.5], 0xffffff, { glow: 0x20242a, power: 1 }), box([0.05, 0.05, 1], [0, 6.32, 0.48], 0xd0d3d6)],
  /** Ruokakoju: valaistu tiski ja jono. */
  kiosk: (accent = 0xb8322a) => [
    box([2.3, 2.5, 5], [-0.4, 1.35, 0], 0xd9d6cc), box([0.06, 1.1, 3.8], [0.77, 1.75, 0], 0x1a120a, { glow: 0xffc27a, power: 1.5 }),
    box([0.5, 0.1, 4], [1, 1.15, 0], 0x8d9195), box([1.1, 0.08, 4.4], [1.3, 2.5, 0], accent, { rz: -0.2, glow: accent, power: 0.25 }),
    box([0.1, 0.7, 4.6], [0.4, 3.1, 0], accent, { glow: accent, power: 0.8 }), box([0.12, 0.2, 3.4], [0.42, 3.1, 0], 0xffffff, { glow: 0xffffff, power: 1.2 }),
    ...[[2.2, -1.3, 0x2d3c55], [2.5, -0.5, 0x7d2822], [2.2, 0.9, 0xc9c7c0], [3, -1, 0x3f5a43]].flatMap(([x, z, coat]) => [
      tube([0.17, 0.2, 1.4], [x - 0.8, 0.75, z], coat, { sides: 7 }), ball(0.13, [x - 0.8, 1.62, z], 0xb98768),
    ]),
  ],
  /** Hehkuva telttakupu, sisällä lyhty. */
  dome: (glow, lit = true) => [
    paint(new THREE.SphereGeometry(1.55, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.86, 1), lit ? 0x2a2622 : glow, glow, 0.75),
    box([0.06, 1, 0.9], [1.42, 0.5, 0], 0x1a1410, { rz: 0.35, glow: 0xffdca0, power: 1.1 }),
  ],
  /** Nuotio ja sen ympärillä istujat. */
  fire: (lit = true) => [
    ...[0, 1, 2].map((n) => box([1, 0.16, 0.16], [0, 0.14, 0], 0x3a2616, { ry: n * 1.05 })),
    ...(lit ? [tube([0.02, 0.32, 0.9], [0, 0.6, 0], 0x401000, { sides: 6, glow: 0xff7a1c, power: 4 }), tube([0.02, 0.16, 0.6], [0.05, 0.5, 0.05], 0x402000, { sides: 5, glow: 0xffd060, power: 6 })] : []),
    ...[0.4, 1.5, 2.7, 4.1, 5.2].flatMap((angle, i) => {
      const [x, z] = [Math.cos(angle) * 1.15, Math.sin(angle) * 1.15];
      return [tube([0.18, 0.28, 0.75], [x, 0.4, z], [0x2d3c55, 0x7d2822, 0x3f5a43, 0x5b6168, 0xb3472a][i], { sides: 7, glow: 0xff7a1c, power: 0.06 }), ball(0.14, [x, 0.92, z], 0xb98768, { glow: 0xff7a1c, power: 0.08 })];
    }),
  ],
  /** Radan ylittävä jättimäinen puolikas rengas. +x on radan oikealle puolelle ja +z ajosuuntaan. */
  arch: (reach) => {
    const [tall, blocks] = [0.8, 30];
    const half = (radius, tube, color, options = []) => paint(new THREE.TorusGeometry(radius, tube, 8, 40, Math.PI).scale(1, tall, 1), color, ...options);
    return [
      half(reach, 2.1, 0x17181a), half(reach - 0.4, 2.02, 0x101113),
      ...[-1, 1].flatMap((side) => [
        paint(new THREE.TorusGeometry(reach + 0.2, 0.17, 4, 40, Math.PI).scale(1, tall, 1).translate(0, 0, side * 2.06), 0xe9b52c, 0xe9a51c, 0.9),
        paint(new THREE.TorusGeometry(reach - 1.5, 0.1, 4, 40, Math.PI).scale(1, tall, 1).translate(0, 0, side * 1.5), 0xf4f2ec, 0xffffff, 0.5),
      ]),
      // Kulutuspinnan palat
      ...Array.from({ length: blocks }, (_, n) => {
        const angle = ((n + 0.5) / blocks) * Math.PI;
        return each([-0.75, 0.75], (z) => box([0.5, 1.05, 1.2], [Math.cos(angle) * (reach + 2), Math.sin(angle) * (reach + 2) * tall, z], 0x232528, { rz: angle }));
      }).flat(),
      ...each([-1, 1], (side) => box([4.8, 0.7, 5], [side * reach, 0.35, 0], CONCRETE)),
      ...[0.3, 0.4, 0.5, 0.6, 0.7].map((t) => box([1.3, 0.14, 0.5], [Math.cos(t * Math.PI) * (reach - 2.6), Math.sin(t * Math.PI) * (reach - 2.6) * tall, 0], 0xffffff, { rz: (t - 0.5) * Math.PI, glow: 0xfff0d0, power: 3.5 })),
    ];
  },
  /** Radan yli menevä mainoskaari. +x on radan oikealle puolelle ja +z ajosuuntaan. */
  bridge: (reach) => [
    ...each([-reach, reach], (x) => [
      ...each([-1.05, 1.05], (z) => box([0.4, 8.6, 0.4], [x, 4.3, z], 0xd8dadb)),
      ...[1.4, 3.4, 5.4].map((y, i) => box([0.16, 0.16, 2.9], [x, y, 0], 0xd8dadb, { rx: i % 2 ? 0.76 : -0.76 })),
      box([1.5, 0.5, 3], [x, 0.25, 0], CONCRETE),
    ]),
    box([reach * 2, 0.3, 2.4], [0, 6.1, 0], 0x4a4f55), box([reach * 2, 0.2, 2.6], [0, 8.5, 0], 0xd8dadb),
    ...each([-1.2, 1.2], (z) => box([reach * 2, 2.1, 0.1], [0, 7.35, z], 0x2a2e33)),
    ...each([-6, -2, 2, 6], (x) => box([1.4, 0.08, 0.4], [x, 5.92, 0], 0xffffff, { glow: 0xf4f8ff, power: 3 })),
  ],
  /** Lähtövalot ristikkopalkissa radan päällä. */
  startLights: (reach) => [
    ...each([-reach, reach], (x) => each([-0.35, 0.35], (z) => box([0.14, 7.4, 0.14], [x, 3.7, z], 0x9da2a7))),
    ...each([6.7, 7.4], (y) => each([-0.35, 0.35], (z) => box([reach * 2, 0.12, 0.12], [0, y, z], 0x9da2a7))),
    ...Array.from({ length: 22 }, (_, i) => box([0.07, 1.05, 0.07], [(i - 10.5) * (reach / 11), 7.05, i % 2 ? 0.35 : -0.35], 0x9da2a7, { rz: i % 2 ? 0.75 : -0.75 })),
    ...each([-2, -1, 0, 1, 2], (n) => [
      box([0.75, 1.5, 0.3], [n * 1.05, 5.95, -0.3], 0x111316),
      tube([0.24, 0.24, 0.06], [n * 1.05, 6.3, -0.47], 0x2a0504, { axis: 'z', sides: 14 }),
      tube([0.24, 0.24, 0.06], [n * 1.05, 5.62, -0.47], 0x06240f, { axis: 'z', sides: 14, glow: 0x18ff70, power: 2 }),
    ]),
  ],
  /** Kilpatallin rekka: umpinainen perävaunu ja vetoauto (+z). */
  transporter: () => [
    box([2.5, 2.9, 11.6], [0, 2.4, -1.9], 0xffffff), box([2.54, 0.5, 11.64], [0, 1.6, -1.9], 0x2a2d31),
    box([2.4, 2.6, 2.1], [0, 1.95, 5.6], 0xffffff), box([2.2, 0.95, 0.06], [0, 2.45, 6.66], GLASS), box([2.44, 0.8, 1], [0, 2.4, 5.9], GLASS),
    ...each([5.6, 2.8, -4.6, -5.7, -6.8], (z) => [-1, 1].map((side) => tube([0.5, 0.5, 0.34], [side * 1.05, 0.5, z], 0x0c0c0d, { axis: 'x', sides: 14 }))),
    ...[-1.1, 1.1].map((x) => box([0.12, 0.3, 0.06], [x, 1.2, -7.72], 0x400806, { glow: 0xff1a0c, power: 0.8 })),
  ],
  /** Pystykatos huoltoalueella. */
  tent: () => [
    tube([0.05, 4.1, 1.5], [0, 3.35, 0], 0xffffff, { sides: 4 }).rotateY(Math.PI / 4), box([5.8, 0.35, 5.8], [0, 2.5, 0], 0xffffff),
    ...each([-2.8, 2.8], (x) => each([-2.8, 2.8], (z) => box([0.1, 2.5, 0.1], [x, 1.25, z], 0xc3c7ca))),
    box([0.08, 2.3, 5.6], [-2.8, 1.2, 0], 0xffffff), box([1, 0.9, 4], [0.8, 0.45, 0], 0x3c4147),
    box([2.6, 0.06, 0.3], [0, 2.4, 0], 0xffffff, { glow: 0xffe2b0, power: 3 }),
  ],
  /** Muovinen ajoeste (+z on pituus). */
  blocker: () => [box([0.5, 0.35, 1.9], [0, 0.18, 0], 0xffffff), box([0.28, 0.55, 1.9], [0, 0.6, 0], 0xffffff)],
};
