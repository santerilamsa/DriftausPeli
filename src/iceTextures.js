import * as THREE from 'three';
import { createRandom } from './random.js';

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d') };
}

/** Radan jälkikuvio, toistuu pituussuunnassa: leveys 19 m, pituus noin 58 m. Kanavat: R = kaapimat, G = renkaanjäljet, B = sameus. */
export function createIceTexture() {
  const [width, height] = [1024, 2048];
  const random = createRandom(63);
  const { canvas, context } = createCanvas(width, height);
  context.fillStyle = 'rgb(0, 0, 128)';
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'lighter';

  // Sameat läiskät venyvät ajosuuntaan.
  for (let i = 0; i < 150; i++) {
    const [x, y, wide, tall] = [random() * width, random() * height, 20 + random() * 90, 120 + random() * 420];
    const level = Math.round(10 + random() * 26);
    const dark = random() < 0.5;
    context.globalCompositeOperation = dark ? 'multiply' : 'lighter';
    for (const shift of [-height, 0, height]) {
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, dark ? `rgb(255, 255, ${255 - level * 4})` : `rgb(0, 0, ${level * 2})`);
      gradient.addColorStop(1, dark ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
      context.save();
      context.translate(x, y + shift);
      context.scale(wide, tall);
      context.fillStyle = gradient;
      context.fillRect(-1, -1, 2, 2);
      context.restore();
    }
  }
  context.globalCompositeOperation = 'lighter';

  /** Yhtenäinen loiva viiva koko kuvion matkalla: alku ja loppu osuvat kohdakkain. */
  const long = () => {
    const [a, b, p, q] = [18 + random() * 90, random() * 34, random() * 6.3, random() * 6.3];
    const center = 60 + random() * (width - 120);
    return (t) => center + a * Math.sin(t * Math.PI * 2 + p) + b * Math.sin(t * Math.PI * 4 + q);
  };
  const stroke = (path, from, to, color, line) => {
    context.strokeStyle = color;
    context.lineWidth = line;
    for (const shift of [-height, 0, height]) {
      context.beginPath();
      for (let n = 0; n <= 60; n++) {
        const t = from + ((to - from) * n) / 60;
        context[n ? 'lineTo' : 'moveTo'](path(t), t * height + shift);
      }
      context.stroke();
    }
  };
  // Hienot kaapimat ja renkaiden vetämä lumi ajosuuntaan
  for (let i = 0; i < 250; i++) stroke(long(), 0, 1, `rgb(${10 + Math.floor(random() ** 2 * 62)}, 0, 0)`, 0.8 + random() ** 2 * 6);
  // Renkaanjäljet parittain: pitkiä jälkiä ja radan yli kaartuvia luisuja, jotka risteävät
  for (let i = 0; i < 13; i++) {
    const path = long();
    for (const side of [-42, 42]) stroke((t) => path(t) + side, 0, 1, `rgb(0, ${26 + Math.floor(random() * 42)}, 0)`, 8 + random() * 5);
  }
  for (let i = 0; i < 34; i++) {
    const [start, reach] = [random(), 0.16 + random() * 0.5];
    const [x0, sweep, bend] = [random() * width, (random() - 0.5) * 900, (random() - 0.5) * 520];
    const tone = 46 + Math.floor(random() * 84);
    const gauge = 38 + random() * 46;
    const path = (t) => {
      const s = (t - start) / reach;
      return x0 + sweep * s + bend * s * (1 - s) * 2;
    };
    for (const side of [-gauge, gauge]) {
      const parts = 9;
      for (let n = 0; n < parts; n++) {
        const fade = Math.sin((Math.PI * (n + 0.7)) / (parts + 0.4));
        stroke((t) => path(t) + side, start + (reach * n) / parts, start + (reach * (n + 1)) / parts, `rgb(0, ${Math.round(tone * fade)}, 0)`, 6 + random() * 3);
      }
      // Renkaan sivuun noussut lumi
      stroke((t) => path(t) + side + 7, start, start + reach, 'rgb(34, 0, 0)', 2.4);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Kaksi lehdetöntä koivua vierekkäin: vaalea runko ja ylöspäin hapsottavat oksat. */
export function createBareTreeTexture() {
  const size = 512;
  const { canvas, context } = createCanvas(size * 2, size);
  const random = createRandom(37);
  context.lineCap = 'round';
  const branch = (x, y, angle, length, thick, left) => {
    const steps = 6;
    let [px, py, way] = [x, y, angle];
    for (let n = 0; n < steps; n++) {
      way += (random() - 0.5) * 0.24 + (left < 2 ? 0.03 * Math.sign(Math.cos(way)) : 0);
      const [nx, ny] = [px + (Math.cos(way) * length) / steps, py + (Math.sin(way) * length) / steps];
      const bright = left > 2 ? 58 + random() * 18 : 34 + random() * 22;
      context.strokeStyle = `hsl(${left > 2 ? 205 : 14} ${left > 2 ? 6 : 13}% ${bright}%)`;
      context.lineWidth = Math.max(thick * (1 - (n / steps) * 0.5), 1.5);
      context.beginPath();
      context.moveTo(px, py);
      context.lineTo(nx, ny);
      context.stroke();
      [px, py] = [nx, ny];
      if (left > 0 && (left < 3 || n > 0)) {
        const side = n % 2 ? 1 : -1;
        const share = left > 2 ? 0.52 - n * 0.045 : 0.5;
        branch(px, py, way + side * (0.42 + random() * 0.4), length * share * (0.75 + random() * 0.4), thick * 0.45, left - 1);
        if (left > 2) branch(px, py, way - side * (0.4 + random() * 0.4), length * share * (0.6 + random() * 0.4), thick * 0.4, left - 1);
      }
    }
  };
  for (const tree of [0, 1]) {
    context.save();
    context.beginPath();
    context.rect(tree * size, 0, size, size);
    context.clip();
    branch(tree * size + size / 2, size - 1, -Math.PI / 2, size * 0.93, tree ? 12 : 10, 3);
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
