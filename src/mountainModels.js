import * as THREE from 'three';
import { box, tube } from './props.js';

const ORANGE = 0xc4581a;
const STEEL = 0x767c82;

/** Vuoristotien esineet. Paikallinen +x osoittaa tielle, ja vertailutaso on maan pinta. */
export const MOUNTAIN_MODELS = {
  /** Kuperan peilin tolppa, lippa ja kehys. Lasi tulee erikseen, jotta siihen saa kuvan. */
  mirror: () => [
    tube([0.045, 0.045, 2.9], [0, 1.45, 0], ORANGE, { sides: 8 }),
    tube([0.5, 0.5, 0.07], [0.09, 2.6, 0], ORANGE, { axis: 'x', sides: 24 }),
    box([0.3, 0.03, 0.9], [0.16, 3.1, 0], ORANGE, { rz: -0.12 }),
    box([0.02, 0.34, 0.26], [0.06, 1.75, 0], 0xd8d6cc),
  ],
  /** Juoma-automaatti: valaistu ikkuna, juomarivit ja maksupaneeli. */
  vending: () => [
    box([0.78, 1.85, 1.06], [0, 0.95, 0], 0xffffff),
    box([0.04, 0.92, 0.86], [0.39, 1.36, 0], 0x000000, { glow: 0xe6f1ff, power: 1.5 }),
    ...[0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => box([0.05, 0.19, 0.085], [0.41, 1.1 + row * 0.27, i * 0.135 - 0.34],
      0x000000, { glow: [0xc23420, 0x2b6fb8, 0xe0b030, 0x3c9a58, 0xe8e4d8, 0x7a3a1e][(i * 5 + row * 2) % 6], power: 0.8 }))),
    box([0.05, 0.05, 0.86], [0.41, 0.98, 0], 0x000000, { glow: 0xffffff, power: 0.7 }),
    box([0.04, 0.24, 0.56], [0.39, 0.42, 0], 0x16181a), box([0.05, 0.16, 0.14], [0.4, 0.78, 0.34], 0x000000, { glow: 0x46d27a, power: 0.8 }),
  ],
  bench: () => [
    ...[-0.14, 0, 0.14].map((x) => box([0.11, 0.05, 1.7], [x, 0.45, 0], 0x6d5238)),
    ...[-0.6, 0.6].map((z) => box([0.4, 0.43, 0.1], [0, 0.21, z], 0x77756f)),
  ],
  /** Taukokatos: harjakatto neljän pylvään varassa ja pöytä. */
  shelter: (lit = true) => [
    ...[-1.4, 1.4].flatMap((x) => [-1.9, 1.9].map((z) => box([0.17, 2.5, 0.17], [x, 1.25, z], 0x4c3a2a))),
    ...[-1, 1].map((side) => box([2.15, 0.12, 5.1], [side * 0.95, 2.86, 0], 0x33363a, { rz: -side * 0.42 })),
    box([0.24, 0.12, 5.2], [0, 3.3, 0], 0x25282b),
    box([1.0, 0.08, 1.9], [0, 0.76, 0], 0x6d5238), box([0.2, 0.74, 1.2], [0, 0.37, 0], 0x4c3a2a),
    ...[-0.95, 0.95].flatMap((x) => [box([0.34, 0.07, 1.9], [x, 0.45, 0], 0x6d5238), box([0.14, 0.42, 1.3], [x, 0.21, 0], 0x4c3a2a)]),
    box([0.12, 0.05, 1.1], [0, 2.62, 0], 0xffffff, { glow: 0xffe2b0, power: lit ? 3 : 0 }),
  ],
  /** Tuulipussin tolppa harjanteella ja kiviaitauksen paalut. */
  windsock: () => [
    tube([0.05, 0.08, 6], [0, 3, 0], 0xb9bdc0, { sides: 8 }),
    ...[0xd2541c, 0xe6e4dc, 0xd2541c, 0xe6e4dc].map((color, i) => tube([0.24 - i * 0.035, 0.205 - i * 0.035, 0.5], [0, 5.85 - i * 0.05, 0.35 + i * 0.5], color, { axis: 'z', sides: 10 })),
  ],
  /** Radiomasto huipulla. Punaiset valot varoittavat lentäjiä. */
  tower: (lit = true) => [
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => box([0.22, 34, 0.22], [x * 0.95, 17, z * 0.95], STEEL)),
    ...Array.from({ length: 11 }, (_, i) => box([2.1, 0.12, 2.1], [0, 1.5 + i * 3.2, 0], STEEL)),
    ...[8, 21].map((y) => tube([0.9, 0.9, 0.5], [1.3, y, 0], 0xb9bdc0, { axis: 'x', sides: 14 })),
    box([0.1, 5, 0.1], [0, 36.5, 0], STEEL),
    ...[17, 34.5].map((y) => box([0.55, 0.55, 0.55], [0, y, 0], lit ? 0x000000 : 0x7a2018, { glow: 0xff1a10, power: lit ? 6 : 0 })),
    box([5, 2.6, 3.4], [4.6, 1.3, 0], 0x8a8c88),
  ],
};

export const SIGNS = { left: 0, right: 1, hairpinLeft: 2, hairpinRight: 3, rocks: 4, steep: 5, winding: 6, pass: 7 };
const CELL = 256;

/** Merkit vierekkäin SIGNS-järjestyksessä. */
export function createSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 8;
  canvas.height = CELL;
  const c = canvas.getContext('2d');
  c.lineJoin = c.lineCap = 'round';
  const path = (points) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
  };
  const cell = (index, draw) => {
    c.save();
    c.translate(index * CELL + CELL / 2, CELL / 2);
    draw();
    c.restore();
  };
  const diamond = () => {
    path([[0, -124], [124, 0], [0, 124], [-124, 0]]);
    c.closePath();
    c.fillStyle = '#e9b71c';
    c.fill();
    path([[0, -112], [112, 0], [0, 112], [-112, 0]]);
    c.closePath();
    c.strokeStyle = c.fillStyle = '#17171a';
    c.lineWidth = 5;
    c.stroke();
    c.lineWidth = 15;
  };
  for (const way of [-1, 1]) {
    cell(way < 0 ? SIGNS.left : SIGNS.right, () => {
      c.fillStyle = '#d9d7cf';
      c.fillRect(-126, -126, 252, 252);
      c.scale(way, 1);
      c.fillStyle = '#b3261c';
      for (const x of [-104, 6]) {
        path([[x, -112], [x + 44, -112], [x + 104, 0], [x + 44, 112], [x, 112], [x + 60, 0]]);
        c.fill();
      }
    });
    cell(way < 0 ? SIGNS.hairpinLeft : SIGNS.hairpinRight, () => {
      diamond();
      c.scale(way, 1);
      c.beginPath();
      c.moveTo(-30, 66);
      c.lineTo(-30, -14);
      c.arc(4, -14, 34, Math.PI, 0);
      c.lineTo(38, 22);
      c.stroke();
      path([[14, 16], [62, 16], [38, 50]]);
      c.fill();
    });
  }
  cell(SIGNS.rocks, () => {
    diamond();
    path([[-74, 46], [-58, -36], [-22, -62], [-14, -20], [8, 4], [14, 46]]);
    c.fill();
    for (const [x, y, r] of [[14, -34, 10], [36, -4, 12], [54, 30, 13], [32, 38, 8]]) {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    }
  });
  cell(SIGNS.steep, () => {
    diamond();
    path([[-70, 34], [70, 34], [70, -22]]);
    c.fill();
    c.font = "bold 50px Bahnschrift, 'Segoe UI', sans-serif";
    c.textAlign = 'center';
    c.fillText('8 %', -8, -18);
  });
  cell(SIGNS.winding, () => {
    diamond();
    c.beginPath();
    c.moveTo(-4, 74);
    c.bezierCurveTo(-60, 30, 52, 12, 2, -30);
    c.stroke();
    path([[-26, -26], [30, -34], [-6, -70]]);
    c.fill();
  });
  // Solan nimi on keksitty.
  cell(SIGNS.pass, () => {
    c.fillStyle = '#1d5a3e';
    c.fillRect(-126, -84, 252, 168);
    c.strokeStyle = c.fillStyle = '#e9ece6';
    c.lineWidth = 5;
    c.strokeRect(-116, -74, 232, 148);
    c.textAlign = 'center';
    c.font = "bold 43px Bahnschrift, 'Segoe UI', sans-serif";
    c.fillText('KUUHARJA', 0, -12, 214);
    c.font = "38px Bahnschrift, 'Segoe UI', sans-serif";
    c.fillText('sola 712 m', 0, 42, 214);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const NIGHT_MIRROR = { sky: ['#17263c', '#4a6284', '#121a1c', '#0b0e0f'], road: '#4b4f55' };
const DAY_MIRROR = { sky: ['#5b8fc6', '#c4d6e4', '#3d4a31', '#59603f'], road: '#8b8d8f' };

/** Peilin kuva: tie kaartuu pois, taivas on ylhäällä ja reunat tummuvat. */
export function createMirrorTexture(day = false) {
  const colors = day ? DAY_MIRROR : NIGHT_MIRROR;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, 128);
  for (const [at, color] of [0, 0.42, 0.5, 1].map((place, i) => [place, colors.sky[i]])) sky.addColorStop(at, color);
  c.fillStyle = sky;
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = colors.road;
  c.beginPath();
  c.moveTo(20, 128);
  c.quadraticCurveTo(48, 72, 82, 62);
  c.quadraticCurveTo(72, 84, 104, 128);
  c.fill();
  c.strokeStyle = '#c9a24a';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(62, 128);
  c.quadraticCurveTo(62, 80, 82, 62);
  c.stroke();
  const rim = c.createRadialGradient(64, 64, 34, 64, 64, 66);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.75)');
  c.fillStyle = rim;
  c.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
