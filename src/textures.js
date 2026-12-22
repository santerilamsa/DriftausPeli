import * as THREE from 'three';
import { createRandom } from './random.js';

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d') };
}

function toTexture(canvas) {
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

  const needles = (x0, y0, x1, y1) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const angle = Math.atan2(y1 - y0, x1 - x0);
    for (let d = 0; d < length; d += 2.6) {
      const x = x0 + Math.cos(angle) * d;
      const y = y0 + Math.sin(angle) * d;
      for (const side of [-1, 1]) {
        const a = angle + side * (0.55 + random() * 0.5);
        const reach = 8 + random() * 7;
        const light = 24 + random() * 20;
        const covered = snowy && random() < 0.6;
        context.strokeStyle = covered ? `hsl(212 22% ${62 + random() * 28}%)` : `hsl(${78 + random() * 42} ${12 + random() * 12}% ${light}%)`;
        context.lineWidth = 1.8 + random() * 1.2;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
        context.stroke();
      }
    }
  };
  const twig = (x0, y0, x1, y1, width) => {
    context.strokeStyle = '#3a2d22';
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
    context.stroke();
    needles(x0, y0, x1, y1);
  };

  for (let x = 20; x < 450; x += 27) {
    const t = x / 490;
    const reach = 150 * Math.sin(Math.PI * Math.min(0.18 + t * 0.85, 1)) ** 0.8 * (0.6 + random() * 0.5);
    for (const side of [-1, 1]) {
      const angle = 0.75 + random() * 0.3;
      twig(x, middle, x + Math.cos(angle) * reach, middle + side * Math.sin(angle) * reach, 2.5);
    }
  }
  twig(0, middle, 490, middle, 6);
  return canvas;
}

/** Kokonainen kuusi sivulta kaukana olevia puita varten. */
function drawSpruce(bough, random) {
  const { canvas, context } = createCanvas(256, 512);
  context.fillStyle = '#2b211a';
  context.fillRect(124, 40, 8, 472);
  const layers = 30;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1); // 0 = alin kerros
    const y = 462 - t * 440;
    const length = 122 * (1 - t) ** 0.85 + 8;
    for (const side of [-1, 1]) {
      context.save();
      context.translate(128, y + random() * 6);
      context.scale(side, 1);
      context.rotate(0.42 - t * 0.75 + (random() - 0.5) * 0.22);
      context.filter = `brightness(${0.6 + 0.4 * random()})`;
      const l = length * (0.8 + random() * 0.3);
      context.drawImage(bough, 0, -l * 0.2, l, l * 0.4);
      context.restore();
    }
  }
  return canvas;
}

function drawGrass(random, snowy) {
  const { canvas, context } = createCanvas(256, 128);
  context.lineCap = 'round';
  for (let i = 0; i < 230; i++) {
    const x = 20 + random() * 216;
    const height = 35 + random() * 85 * Math.sin((Math.PI * x) / 256);
    const lean = (random() - 0.5) * 50;
    context.strokeStyle = snowy ? `hsl(${35 + random() * 12} 16% ${38 + random() * 34}%)` : `hsl(${60 + random() * 45} ${20 + random() * 18}% ${20 + random() * 22}%)`;
    context.lineWidth = 1.5 + random() * 2;
    context.beginPath();
    context.moveTo(x, 128);
    context.quadraticCurveTo(x, 128 - height * 0.6, x + lean, 128 - height);
    context.stroke();
  }
  return canvas;
}

/** Koivun lehvä: syksyn kellastamia lehtiä tai talvella huurteisia oksia. */
function drawBirchLeaves(random, snowy) {
  const { canvas, context } = createCanvas(256, 256);
  context.lineCap = 'round';
  const leaf = (x, y) => {
    context.fillStyle = `hsl(${46 + random() * 34} ${44 + random() * 26}% ${30 + random() * 26}%)`;
    context.beginPath();
    context.ellipse(x, y, 5.5 + random() * 3, 3.6 + random() * 1.6, random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  };
  for (let i = 0; i < 17; i++) {
    let [x, y] = [128, 24];
    let angle = 0.25 + (i / 16) * (Math.PI - 0.5);
    const steps = 9 + Math.floor(random() * 6);
    for (let step = 0; step < steps; step++) {
      const [nx, ny] = [x + Math.cos(angle) * 15, y + Math.sin(angle) * 15];
      context.strokeStyle = snowy ? `hsl(212 18% ${58 + random() * 30}%)` : '#3a2a24';
      context.lineWidth = snowy ? 3.4 - step * 0.12 : 2.6;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(nx, ny);
      context.stroke();
      if (snowy) {
        for (const side of [-1, 1]) {
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(nx, ny);
          context.lineTo(nx + Math.cos(angle + side * 0.7) * 19, ny + Math.sin(angle + side * 0.7) * 19);
          context.stroke();
        }
      } else if (step > 1) {
        for (let n = 0; n < 7; n++) leaf(nx + (random() - 0.5) * 34, ny + (random() - 0.5) * 34);
      }
      [x, y] = [nx, ny];
      angle += (Math.PI / 2 - angle) * 0.16 + (random() - 0.5) * 0.3; // oksat riippuvat alaspäin
    }
  }
  return canvas;
}

/** Valkoinen tuohi ja sen tummat viirut. */
function drawBark(random) {
  const { canvas, context } = createCanvas(64, 256);
  context.fillStyle = '#d9d6cc';
  context.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 70; i++) {
    const y = random() * 256;
    context.fillStyle = `rgb(28 25 24 / ${0.35 + random() * 0.6})`;
    context.fillRect(random() * 64 - 8, y, 5 + random() * 24, 1.5 + random() * (y > 190 ? 9 : 4));
  }
  return canvas;
}

export function createPlantTextures(snowy) {
  const random = createRandom(11);
  const bough = drawBough(random, snowy);
  return {
    bough: toTexture(bough),
    spruce: toTexture(drawSpruce(bough, random)),
    grass: toTexture(drawGrass(random, snowy)),
    leaves: toTexture(drawBirchLeaves(random, snowy)),
    bark: toTexture(drawBark(random)),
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
