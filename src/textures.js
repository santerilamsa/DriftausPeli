import * as THREE from 'three';
import { createRandom } from './random.js';

export function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d') };
}

export function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Kuusen oksa ylhäältä: tyvi vasemmalla, kärki oikealla. snowy peittää osan neulasista lumella. */
function drawBough(random, snowy) {
  const { canvas, context } = createCanvas(512, 320);
  const middle = 160;
  context.lineCap = 'round';

  /** Neulaset ovat tyvellä tummia ja oksien kärjissä vaaleampia. */
  const needles = (x0, y0, x1, y1, fresh) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const angle = Math.atan2(y1 - y0, x1 - x0);
    for (let d = 0; d < length; d += 2.2) {
      const [x, y] = [x0 + Math.cos(angle) * d, y0 + Math.sin(angle) * d];
      for (const side of [-1, 1]) {
        const a = angle + side * (0.45 + random() * 0.7);
        const reach = 6 + random() * 7;
        const covered = snowy && random() < 0.62;
        const light = 15 + 15 * fresh * (d / length) + random() * 16;
        context.strokeStyle = covered ? `hsl(212 14% ${60 + random() * 30}%)` : `hsl(${66 + random() * 46} ${10 + random() * 12}% ${light}%)`;
        context.lineWidth = 1.6 + random() * 1.3;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
        context.stroke();
      }
    }
  };
  const twig = (x0, y0, x1, y1, width, fresh = 1) => {
    context.strokeStyle = '#34291f';
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
    context.stroke();
    needles(x0, y0, x1, y1, fresh);
  };

  // Sivuoksat ovat eripituisia ja haarautuvat, joten reuna on repaleinen eikä sulkamainen.
  for (let x = 14; x < 462; x += 13 + random() * 13) {
    const t = x / 490;
    const reach = 150 * Math.sin(Math.PI * Math.min(0.2 + t * 0.8, 1)) ** 0.8 * (0.35 + random() * 0.72);
    const side = random() < 0.5 ? -1 : 1;
    const angle = 0.6 + random() * 0.5;
    const [dx, dy] = [Math.cos(angle), side * Math.sin(angle)];
    twig(x, middle, x + dx * reach, middle + dy * reach, 2.4);
    for (let d = 26; d < reach - 10; d += 22 + random() * 16) {
      const way = random() < 0.5 ? -1 : 1;
      const bend = Math.atan2(dy, dx) + way * (0.5 + random() * 0.4);
      const small = (reach - d) * (0.3 + random() * 0.35);
      const [sx, sy] = [x + dx * d, middle + dy * d];
      twig(sx, sy, sx + Math.cos(bend) * small, sy + Math.sin(bend) * small, 1.6);
    }
  }
  twig(0, middle, 492, middle, 6, 0.6);
  return canvas;
}

/** Männyn neulastupsuja haarovan oksan päissä. */
function drawPineTuft(random, snowy) {
  const { canvas, context } = createCanvas(256, 256);
  context.lineCap = 'round';
  const tuft = (x, y, size) => {
    for (let i = 0; i < 62; i++) {
      const a = random() * Math.PI * 2;
      const reach = size * (0.45 + random() * 0.6);
      const upper = Math.sin(a) < 0.2;
      context.strokeStyle = snowy && upper && random() < 0.7
        ? `hsl(212 14% ${64 + random() * 26}%)`
        : `hsl(${68 + random() * 42} ${12 + random() * 12}% ${15 + (upper ? 14 : 0) + random() * 14}%)`;
      context.lineWidth = 1.5 + random();
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.8);
      context.stroke();
    }
  };
  for (let i = 0; i < 17; i++) {
    const a = random() * Math.PI * 2;
    const r = 88 * Math.sqrt(random());
    const [x, y] = [128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.72];
    context.strokeStyle = '#5a4030';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(128, 170);
    context.quadraticCurveTo(128 + (x - 128) * 0.4, 150, x, y);
    context.stroke();
    tuft(x, y, 24 + random() * 13);
  }
  return canvas;
}

const SPRITES = 4; // kaukaisten puiden kuvat: kolme erilaista kuusta ja mänty

/** Kokonaiset puut sivulta kaukana olevia puita varten. */
function drawDistantTrees(bough, tuft, random) {
  const { canvas, context } = createCanvas(256 * SPRITES, 512);
  for (let tree = 0; tree < SPRITES - 1; tree++) {
    context.save();
    context.beginPath();
    context.rect(tree * 256 + 2, 0, 252, 512);
    context.clip();
    context.translate(tree * 256, 0);
    context.fillStyle = '#2b211a';
    context.fillRect(125, 60, 6, 452);
    const layers = 40;
    const base = [462, 476, 430][tree];
    const girth = [118, 96, 124][tree];
    const lean = [0, 5, -4][tree];
    for (let i = 0; i < layers; i++) {
      const t = (i / (layers - 1)) ** 0.9; // 0 = alin kerros
      const y = base - t * (base - 12);
      const length = girth * (1 - t) ** [0.8, 0.95, 0.7][tree] + 7;
      for (const side of [-1, 1]) {
        if (random() < 0.07 && t < 0.8) continue; // aukko oksistossa
        context.save();
        context.translate(128 + lean * t, y + random() * 9);
        context.scale(side, 1);
        context.rotate(0.5 - t * 0.85 + (random() - 0.5) * 0.3);
        context.filter = `brightness(${0.5 + 0.5 * random()})`;
        const l = length * (0.62 + random() * 0.45);
        context.drawImage(bough, 0, -l * 0.24, l, l * 0.48);
        context.restore();
      }
    }
    context.restore();
  }
  context.save();
  context.translate((SPRITES - 1) * 256, 0);
  const trunk = context.createLinearGradient(0, 512, 0, 60);
  trunk.addColorStop(0, '#3a3028');
  trunk.addColorStop(0.5, '#6a452e');
  trunk.addColorStop(1, '#8a5836');
  context.fillStyle = trunk;
  context.fillRect(124, 50, 8, 462);
  for (let i = 0; i < 38; i++) {
    const t = i / 37; // latva kapenee, joten puu ei näytä tikun päässä olevalta pallolta
    const size = (50 + random() * 44) * (1 - 0.45 * t);
    const spread = 70 * Math.sin(Math.PI * (0.18 + 0.76 * t));
    context.save();
    context.translate(128 + (random() - 0.5) * 2 * spread, 238 - t * 205);
    context.filter = `brightness(${0.55 + 0.45 * random()})`;
    context.drawImage(tuft, -size / 2, -size / 2.6, size, size * 0.78);
    context.restore();
  }
  context.restore();
  return canvas;
}

/** Tienvarren heinää, jonka seassa on kuivuneita korsia ja röyhyjä. */
function drawGrass(random, snowy) {
  const { canvas, context } = createCanvas(256, 128);
  context.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = 20 + random() * 216;
    const dry = random() < 0.42;
    const height = 26 + random() * (dry ? 96 : 66) * Math.sin((Math.PI * x) / 256);
    const lean = (random() - 0.5) * 58;
    context.strokeStyle = snowy
      ? `hsl(${35 + random() * 12} 16% ${38 + random() * 34}%)`
      : dry ? `hsl(${38 + random() * 14} ${20 + random() * 16}% ${26 + random() * 24}%)` : `hsl(${64 + random() * 30} ${16 + random() * 16}% ${15 + random() * 17}%)`;
    context.lineWidth = 1.1 + random() * 1.5;
    context.beginPath();
    context.moveTo(x, 128);
    context.quadraticCurveTo(x, 128 - height * 0.6, x + lean, 128 - height);
    context.stroke();
    if (dry && height > 70) {
      context.lineWidth = 3.4;
      context.beginPath();
      context.moveTo(x + lean, 128 - height);
      context.lineTo(x + lean * 0.86, 128 - height + 13);
      context.stroke();
    }
  }
  return canvas;
}

/** Matalaa pajukkoa ja varvikkoa: haarovia oksia ja pieniä lehtiä. */
function drawBush(random) {
  const { canvas, context } = createCanvas(256, 128);
  context.lineCap = 'round';
  const branch = (x, y, angle, length, width) => {
    const [ex, ey] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    context.strokeStyle = `hsl(${18 + random() * 16} 18% ${13 + random() * 14}%)`;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(ex, ey);
    context.stroke();
    if (width > 1.2) for (let i = 0; i < 3; i++) branch(x + (ex - x) * (0.4 + random() * 0.6), y + (ey - y) * (0.4 + random() * 0.6), angle + (random() - 0.5) * 1.5, length * (0.45 + random() * 0.25), width * 0.6);
    for (let i = 0; i < (width > 1.2 ? 4 : 8); i++) {
      const t = 0.3 + 0.7 * random();
      context.fillStyle = `hsl(${32 + random() * 52} ${20 + random() * 26}% ${15 + random() ** 1.4 * 30}%)`;
      context.beginPath();
      context.ellipse(x + (ex - x) * t + (random() - 0.5) * 12, y + (ey - y) * t + (random() - 0.5) * 12, 3.6 + random() * 2.4, 1.8 + random(), random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  };
  for (let i = 0; i < 21; i++) {
    const x = 34 + random() * 188;
    branch(x, 128, -Math.PI / 2 + (x - 128) * 0.006 + (random() - 0.5) * 0.8, (34 + random() * 34) * Math.sin((Math.PI * x) / 256) ** 0.6, 2.6);
  }
  return canvas;
}

/** Koivun lehvä: syksyn kellastamia lehtiä tai talvella huurteisia oksia. */
function drawBirchLeaves(random, snowy) {
  const { canvas, context } = createCanvas(256, 256);
  context.lineCap = 'round';
  const leaf = (x, y) => {
    context.fillStyle = `hsl(${36 + random() * 30} ${26 + random() * 30}% ${16 + random() ** 1.5 * 38}%)`;
    context.beginPath();
    context.ellipse(x, y, 4 + random() * 2.6, 2.6 + random() * 1.4, random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  };
  for (let i = 0; i < 19; i++) {
    let [x, y] = [128, 24];
    let angle = 0.2 + (i / 18) * (Math.PI - 0.4);
    const steps = 7 + Math.floor(random() * 9);
    for (let step = 0; step < steps; step++) {
      const [nx, ny] = [x + Math.cos(angle) * 15, y + Math.sin(angle) * 15];
      context.strokeStyle = snowy ? `hsl(212 9% ${56 + random() * 30}%)` : '#33251f';
      context.lineWidth = snowy ? 3 - step * 0.12 : 2.2;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(nx, ny);
      context.stroke();
      if (snowy) {
        for (const side of [-1, 1]) {
          context.lineWidth = 1.8;
          context.beginPath();
          context.moveTo(nx, ny);
          context.lineTo(nx + Math.cos(angle + side * 0.7) * 19, ny + Math.sin(angle + side * 0.7) * 19);
          context.stroke();
        }
      } else if (step > 0) {
        for (let n = 0; n < 5; n++) leaf(nx + (random() - 0.5) * 30, ny + (random() - 0.5) * 30);
      }
      [x, y] = [nx, ny];
      angle += (Math.PI / 2 - angle) * 0.16 + (random() - 0.5) * 0.3; // oksat riippuvat alaspäin
    }
  }
  return canvas;
}

/** Valkoinen tuohi: ohuita viiruja, oksien arpia ja tyvellä tumma kaarna. */
function drawBark(random) {
  const [width, height] = [128, 1024];
  const { canvas, context } = createCanvas(width, height);
  const base = context.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, '#b9a48f');
  base.addColorStop(0.25, '#c9c5ba');
  base.addColorStop(0.85, '#bdb8ac');
  base.addColorStop(1, '#4a443c');
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 420; i++) {
    context.fillStyle = `rgb(40 34 30 / ${0.15 + random() * 0.5})`;
    context.fillRect(random() * width - 10, random() * height, 6 + random() * 30, 0.8 + random() * 1.8);
  }
  for (let i = 0; i < 30; i++) {
    const low = random();
    context.fillStyle = `rgb(24 21 20 / ${0.5 + random() * 0.45})`;
    context.beginPath();
    context.ellipse(random() * width, height * (1 - low ** 1.7), 7 + random() * 16, 3 + random() * (low < 0.4 ? 20 : 7), (random() - 0.5) * 0.5, 0, Math.PI * 2);
    context.fill();
  }
  return canvas;
}

export const DAY_SPRITES = 4; // kaksi koivua, pensas ja mänty

/** Syksyn puita sivulta: kaksi kellastunutta koivua ja mänty kauas metsään sekä monirunkoinen pensas tien varteen. */
export function createAutumnTreeTexture() {
  const random = createRandom(83);
  const { canvas, context } = createCanvas(320 * DAY_SPRITES, 512);
  context.lineCap = 'round';
  const line = (x, y, ex, ey, width, color) => {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + (ex - x) * 0.4, y + (ey - y) * 0.65, ex, ey);
    context.stroke();
  };
  /** Lehtiryväs, jonka yläreuna on valossa ja alareuna varjossa. */
  const cluster = (x, y, reach, count, size, hue) => {
    for (let n = 0; n < count; n++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * reach];
      const down = Math.sin(a) * r;
      const light = 30 - (down / reach) * 13 + random() * 15;
      context.fillStyle = `hsl(${hue + (random() - 0.5) * 16} ${48 + random() * 24}% ${light}%)`;
      context.beginPath();
      context.ellipse(x + Math.cos(a) * r, y + down * 1.25, size * (0.7 + random() * 0.6), size * (0.4 + random() * 0.35), random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  };
  for (let sprite = 0; sprite < DAY_SPRITES; sprite++) {
    context.save();
    context.beginPath();
    context.rect(sprite * 320 + 2, 0, 316, 512);
    context.clip();
    context.translate(sprite * 320 + 160, 0);
    if (sprite < 2) {
      const lean = [10, -16][sprite];
      line(0, 512, lean, 40, 6, '#aaa598');
      // Haarat ovat eri korkeuksilla ja eri pituisia, joten latvuksessa on aukkoja.
      for (let i = 0; i < 34; i++) {
        const t = i / 33;
        const y = 400 - 330 * t;
        const side = random() < 0.5 ? -1 : 1;
        const reach = [118, 96][sprite] * Math.sin(Math.PI * (0.2 + 0.72 * t)) ** 0.8 * (0.35 + random() * 0.75);
        const [ex, ey] = [lean * t + side * reach, y - 34 - random() * 30];
        line(lean * t, y, ex, ey, 2, '#40342b');
        for (let n = 1; n <= 3; n++) {
          const along = 0.35 + 0.22 * n;
          cluster(lean * t + (ex - lean * t) * along, y + (ey - y) * along + 9, 11 + random() * 13, 46, 4.2, [45, 41][sprite]);
        }
      }
    } else if (sprite === 3) {
      const trunk = context.createLinearGradient(0, 512, 0, 60);
      trunk.addColorStop(0, '#3a3028');
      trunk.addColorStop(0.5, '#6a452e');
      trunk.addColorStop(1, '#8a5836');
      line(0, 512, 6, 36, 7, trunk);
      for (let i = 0; i < 30; i++) {
        const t = i / 29;
        const y = 236 - 196 * t;
        const side = i % 2 ? 1 : -1;
        const reach = side * 104 * Math.sin(Math.PI * (0.22 + 0.7 * t)) * (0.35 + random() * 0.7);
        line(4, y + 16, 4 + reach, y, 2.4, '#5a4030');
        // Neulastupsut lepäävät oksan päällä litteinä pilvinä.
        for (let n = 0; n < 5; n++) {
          const [cx, cy] = [4 + reach * (0.3 + 0.18 * n), y + (random() - 0.6) * 14];
          for (let k = 0; k < 60; k++) {
            const a = random() * Math.PI * 2;
            const r = 15 * Math.sqrt(random());
            const [nx, ny] = [cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r * 0.62];
            const up = -Math.PI / 2 + (random() - 0.5) * 2.4;
            line(nx, ny, nx + Math.cos(up) * 6, ny + Math.sin(up) * 6, 1.5, `hsl(${74 + random() * 34} ${16 + random() * 12}% ${15 - Math.sin(a) * 7 + random() * 13}%)`);
          }
        }
      }
    } else {
      for (let i = 0; i < 30; i++) {
        const spread = (random() - 0.5) * 2;
        const [ex, ey] = [spread * 138, 512 - (150 + random() * 320) * (1 - 0.45 * spread * spread)];
        const foot = spread * 26;
        line(foot, 512, ex, ey, 3.2, `hsl(24 16% ${17 + random() * 12}%)`);
        for (let n = 0; n < 9; n++) {
          const along = 0.35 + 0.65 * random();
          cluster(foot + (ex - foot) * along + (random() - 0.5) * 36, 512 + (ey - 512) * along + (random() - 0.5) * 30, 13, 9, 6.4, 40);
        }
      }
    }
    context.restore();
  }
  return toTexture(canvas);
}

export function createPlantTextures(snowy) {
  const random = createRandom(11);
  const bough = drawBough(random, snowy);
  const tuft = drawPineTuft(random, snowy);
  return {
    bough: toTexture(bough),
    tuft: toTexture(tuft),
    distant: toTexture(drawDistantTrees(bough, tuft, random)),
    grass: toTexture(drawGrass(random, snowy)),
    leaves: toTexture(drawBirchLeaves(random, snowy)),
    bark: toTexture(drawBark(random)),
    bush: toTexture(drawBush(random)),
  };
}

function toRepeating(texture, anisotropy) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Saumaton kohina: R = hieno rae, G = laajat läiskät, BA = pinnan kaltevuus. */
export function createNoiseTexture(size = 256) {
  const random = createRandom(5);
  const layer = (cells) => {
    const grid = Float32Array.from({ length: cells * cells }, random);
    return (x, y) => {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      const ix = Math.floor(u);
      const iy = Math.floor(v);
      const smooth = (t) => t * t * (3 - 2 * t);
      const fx = smooth(u - ix);
      const fy = smooth(v - iy);
      const at = (i, j) => grid[((iy + j) % cells) * cells + ((ix + i) % cells)];
      return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
    };
  };
  const fine = [layer(128), layer(64)];
  const broad = [layer(6), layer(13), layer(29)];
  const height = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = 0.65 * fine[0](x, y) + 0.35 * fine[1](x, y);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = height[y * size + ((x + 1) % size)] - height[i];
      const dy = height[((y + 1) % size) * size + x] - height[i];
      data[i * 4] = height[i] * 255;
      data[i * 4 + 1] = (0.55 * broad[0](x, y) + 0.3 * broad[1](x, y) + 0.15 * broad[2](x, y)) * 255;
      data[i * 4 + 2] = 127.5 + dx * 127;
      data[i * 4 + 3] = 127.5 + dy * 127;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  return toRepeating(texture, 4);
}

/** Asfaltin kiviaines, saumaton: R = kivien vaaleus, GB = pinnan kaltevuus. */
export function createAsphaltTexture(size = 512) {
  const random = createRandom(17);
  const { canvas, context } = createCanvas(size, size);
  context.fillStyle = '#4a4a4a';
  context.fillRect(0, 0, size, size);
  for (let i = 0; i < 15000; i++) {
    const x = random() * size;
    const y = random() * size;
    const radius = 1.2 + random() ** 2 * 3.6;
    const shade = Math.round(45 + random() ** 1.4 * 190);
    context.fillStyle = `rgb(${shade} ${shade} ${shade})`;
    const [angle, flatness] = [random() * Math.PI, 0.6 + random() * 0.4];
    // Reunan yli menevä kivi piirretään myös vastakkaiselle puolelle.
    for (const dx of x < 6 ? [0, size] : x > size - 6 ? [0, -size] : [0]) {
      for (const dy of y < 6 ? [0, size] : y > size - 6 ? [0, -size] : [0]) {
        context.beginPath();
        context.ellipse(x + dx, y + dy, radius, radius * flatness, angle, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
  const source = context.getImageData(0, 0, size, size).data;
  const at = (x, y) => source[(((y + size) % size) * size + ((x + size) % size)) * 4];
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = at(x, y);
      data[i + 1] = 127.5 + (at(x + 1, y) - at(x - 1, y)) * 0.35;
      data[i + 2] = 127.5 + (at(x, y + 1) - at(x, y - 1)) * 0.35;
      data[i + 3] = 255;
    }
  }
  return toRepeating(new THREE.DataTexture(data, size, size), 4);
}

/** Piirtää muodon kolmesti, jotta kuvan ylä- tai alareunan yli jatkuva muoto toistuu saumattomasti. */
function wrapped(context, height, draw) {
  for (const shift of [-height, 0, height]) {
    context.save();
    context.translate(0, shift);
    draw();
    context.restore();
  }
}

/**
 * Kuluneen päällysteen jäljet, 12 m leveä ja 72 m pitkä pala tietä: R = halkeamien ja saumojen tummuus,
 * G = päällysteen sävy (0,5 = ennallaan), B = sileä paikka tai pikisauma.
 */
export function createWearTexture() {
  const [width, height] = [512, 2048];
  const [px, py] = [width / 12, height / 72]; // kuvapistettä metrillä
  const random = createRandom(29);
  const between = (low, high) => low + random() * (high - low);
  const { canvas, context } = createCanvas(width, height);
  context.fillStyle = 'rgb(255 128 0)';
  context.fillRect(0, 0, width, height);
  context.lineJoin = 'round';

  // Kaistat on päällystetty eri aikaan. Sävy vaihtelee pitkin tietä, ja kaistan keskellä on öljyn tummentama raita.
  context.fillStyle = 'rgb(255 119 0)';
  context.fillRect(0, 0, width / 2, height);
  for (let i = 0; i < 46; i++) {
    const [x, y, r, tone] = [random() * width, random() * height, between(40, 130), random() < 0.5 ? 92 : 158];
    wrapped(context, height, () => {
      const blot = context.createRadialGradient(x, y, 0, x, y, r);
      blot.addColorStop(0, `rgb(255 ${tone} 0 / 0.22)`);
      blot.addColorStop(1, `rgb(255 ${tone} 0 / 0)`);
      context.fillStyle = blot;
      context.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  for (const [x, wide, tone, strength] of [[2.2, 0.55, 104, 0.35], [3.8, 0.55, 104, 0.35], [8.2, 0.55, 104, 0.35], [9.8, 0.55, 104, 0.35], [3, 0.4, 88, 0.4], [9, 0.4, 88, 0.4]]) {
    const band = context.createLinearGradient((x - wide) * px, 0, (x + wide) * px, 0);
    band.addColorStop(0, `rgb(255 ${tone} 40 / 0)`);
    band.addColorStop(0.5, `rgb(255 ${tone} 40 / ${strength})`);
    band.addColorStop(1, `rgb(255 ${tone} 40 / 0)`);
    context.fillStyle = band;
    context.fillRect((x - wide) * px, 0, wide * 2 * px, height);
  }
  for (let i = 0; i < 150; i++) {
    const [x, y, r] = [(random() < 0.5 ? 3 : 9) * px + between(-16, 16), random() * height, between(1, 4) + random() ** 6 * 12];
    context.fillStyle = `rgb(255 ${Math.round(between(78, 108))} 60 / ${between(0.15, 0.55)})`;
    wrapped(context, height, () => {
      context.beginPath();
      context.ellipse(x, y, r * 0.8, r * between(1, 2.4), 0, 0, Math.PI * 2);
      context.fill();
    });
  }

  // Paikat: epäsäännöllisiä nelikulmioita, joiden reuna on tiivistetty piellä
  const patch = (x, y, w, h, tone) => {
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => [(x + w * i + between(-0.12, 0.12)) * px, (y + h * j + between(-0.2, 0.2)) * py]);
    wrapped(context, height, () => {
      context.beginPath();
      for (const corner of corners) context.lineTo(...corner);
      context.closePath();
      context.fillStyle = `rgb(255 ${tone} 130)`;
      context.fill();
      context.strokeStyle = `rgb(150 ${tone - 20} 200 / 0.8)`;
      context.lineWidth = 1.6;
      context.stroke();
    });
  };
  patch(6.4, 5, 2.4, 6.5, 104);
  patch(1.1, 19, 1.5, 2.2, 98);
  patch(3.5, 33, 2.1, 9.5, 142);
  patch(9.2, 41, 1.3, 1.7, 96);
  patch(7.0, 58, 1.8, 3.4, 140);

  context.globalCompositeOperation = 'multiply';
  /** Rosoinen halkeama, joka haarautuu, kapenee päätään kohti ja katkeilee. */
  const crack = (x, y, angle, length, line, shade, branch = 0.1) => {
    const points = [[x, y]];
    let way = angle;
    for (let d = 0; d < length; d += 5) {
      way += (angle - way) * 0.4 + between(-0.7, 0.7);
      const step = between(2, 6);
      x += Math.cos(way) * step;
      y += Math.sin(way) * step * (height / 72 / px);
      points.push([x, y]);
      if (random() < branch) crack(x, y, angle + (random() < 0.5 ? -1 : 1) * between(0.7, 1.3), between(10, 42), line * 0.65, shade, 0);
    }
    wrapped(context, height, () => {
      for (let i = 1; i < points.length; i++) {
        const t = i / points.length;
        context.lineWidth = Math.max(line * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(t + 0.12, 1))), 0.5);
        context.strokeStyle = `rgb(${shade} 255 255 / ${0.55 + 0.45 * Math.sin(i * 0.9 + x)})`;
        context.beginPath();
        context.moveTo(...points[i - 1]);
        context.lineTo(...points[i]);
        context.stroke();
      }
    });
  };
  // Pakkasen repimät poikkihalkeamat
  for (let i = 0; i < 11; i++) crack(random() < 0.5 ? 6 : width * 0.52, (i + random() * 0.8) * (height / 11), between(-0.1, 0.1), between(90, 420), between(0.8, 1.5), 95);
  // Pituushalkeamat urien reunoissa ja kaistojen saumassa
  for (const x of [1.3, 3.1, 4.6, 6.0, 6.05, 7.5, 9.1, 10.9]) crack(x * px, random() * height, Math.PI / 2, between(140, 460), between(0.8, 1.4), 100, 0.05);
  // Verkkohalkeamat
  for (const [cx, cy, reach] of [[3.8, 13, 30], [10.4, 30, 26], [8.3, 49, 30], [1.6, 63, 28]]) {
    for (let i = 0; i < 34; i++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * reach];
      crack(cx * px + Math.cos(a) * r, cy * py + Math.sin(a) * r, random() * Math.PI, between(8, 18), 0.8, 130, 0);
    }
  }
  const texture = toRepeating(new THREE.CanvasTexture(canvas), 4);
  texture.flipY = false;
  return texture;
}

/** Metsänpohja ylhäältä, saumaton: neulasia, lehtiä, risuja ja sammalta. */
export function createLitterTexture(size = 512) {
  const random = createRandom(41);
  const { canvas, context } = createCanvas(size, size);
  context.fillStyle = '#4d463a';
  context.fillRect(0, 0, size, size);
  context.lineCap = 'round';
  /** Piirtää muodon myös vastakkaisille reunoille, jos se menee yli. */
  const place = (reach, draw) => {
    const [x, y] = [random() * size, random() * size];
    for (const dx of x < reach ? [0, size] : x > size - reach ? [0, -size] : [0]) {
      for (const dy of y < reach ? [0, size] : y > size - reach ? [0, -size] : [0]) {
        context.save();
        context.translate(x + dx, y + dy);
        draw();
        context.restore();
      }
    }
  };
  for (let i = 0; i < 260; i++) {
    const r = 12 + random() * 40;
    const [hue, light] = [50 + random() * 55, 16 + random() * 26];
    place(r, () => {
      const blob = context.createRadialGradient(0, 0, 0, 0, 0, r);
      blob.addColorStop(0, `hsl(${hue} 24% ${light}% / 0.5)`);
      blob.addColorStop(1, `hsl(${hue} 24% ${light}% / 0)`);
      context.fillStyle = blob;
      context.fillRect(-r, -r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 7000; i++) {
    const [angle, length] = [random() * Math.PI, 3 + random() * 6];
    const color = `hsl(${26 + random() * 50} ${18 + random() * 24}% ${14 + random() ** 1.6 * 48}%)`;
    place(9, () => {
      context.strokeStyle = color;
      context.lineWidth = 0.7 + (i % 5) * 0.2;
      context.beginPath();
      context.moveTo(-Math.cos(angle) * length, -Math.sin(angle) * length);
      context.lineTo(Math.cos(angle) * length, Math.sin(angle) * length);
      context.stroke();
    });
  }
  for (let i = 0; i < 230; i++) {
    const [angle, r] = [random() * Math.PI, 2.6 + random() * 3];
    const color = `hsl(${32 + random() * 22} ${34 + random() * 26}% ${34 + random() * 26}%)`;
    place(7, () => {
      context.fillStyle = color;
      context.beginPath();
      context.ellipse(0, 0, r, r * 0.62, angle, 0, Math.PI * 2);
      context.fill();
    });
  }
  for (let i = 0; i < 34; i++) {
    const [angle, length] = [random() * Math.PI * 2, 14 + random() * 34];
    place(50, () => {
      context.rotate(angle);
      for (const [shade, shift] of [['#17130f', 1.6], ['#8a7a64', 0]]) {
        context.strokeStyle = shade;
        context.lineWidth = 2.2;
        context.beginPath();
        context.moveTo(0, shift);
        context.quadraticCurveTo(length / 2, shift + 5, length, shift - 3);
        context.stroke();
      }
    });
  }
  const texture = toRepeating(new THREE.CanvasTexture(canvas), 4);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
