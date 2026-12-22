import * as THREE from 'three';
import { createRandom } from './random.js';

const CELLS = 32; // kohinaruudukon leveys

function createNoise(random) {
  const grid = Float32Array.from({ length: CELLS * CELLS }, random);
  const at = (x, y) => grid[(y & (CELLS - 1)) * CELLS + (x & (CELLS - 1))];
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = (x - ix) ** 2 * (3 - 2 * (x - ix));
    const fy = (y - iy) ** 2 * (3 - 2 * (y - iy));
    return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy)
      + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
  };
}

/** Neljä erilaista savupilveä 2 × 2 -ruudukossa: RG = pinnan suunta, B = pyörteet, A = tiheys. */
export function createSmokeTexture(size = 128) {
  const noise = createNoise(createRandom(31));
  const width = size * 2;
  const data = new Uint8Array(width * width * 4);
  for (let cloud = 0; cloud < 4; cloud++) {
    const density = new Float32Array(size * size);
    const swirl = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = ((x + 0.5) / size) * 2 - 1;
        const py = ((y + 0.5) / size) * 2 - 1;
        // Pyöreät kumpareet syntyvät kohinan itseisarvosta.
        let billows = 0;
        for (let octave = 0, scale = 2.2, weight = 0.5; octave < 4; octave++, scale *= 2.1, weight *= 0.5) {
          const value = noise(px * scale + cloud * 7.3 + octave * 3.1 + 40, py * scale + cloud * 4.7 + 40);
          billows += weight * (1 - Math.abs(value * 2 - 1));
        }
        const i = y * size + x;
        const body = 1 - Math.hypot(px, py) * 1.12;
        swirl[i] = billows;
        density[i] = THREE.MathUtils.smoothstep(body * 1.5 + (billows - 0.55) * 0.9, 0, 1) * THREE.MathUtils.smoothstep(body, -0.1, 0.12);
      }
    }
    const height = (x, y) => {
      const i = THREE.MathUtils.clamp(y, 0, size - 1) * size + THREE.MathUtils.clamp(x, 0, size - 1);
      return density[i] * 0.6 + swirl[i] * 0.5;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (height(x - 2, y) - height(x + 2, y)) * 2.6 + (x / size - 0.5) * 0.9;
        const ny = (height(x, y - 2) - height(x, y + 2)) * 2.6 + (y / size - 0.5) * 0.9;
        const length = Math.hypot(nx, ny, 1);
        const target = ((y + (cloud >> 1) * size) * width + x + (cloud & 1) * size) * 4;
        data[target] = 127.5 + (nx / length) * 127;
        data[target + 1] = 127.5 + (ny / length) * 127;
        data[target + 2] = Math.min(swirl[y * size + x], 1) * 255;
        data[target + 3] = density[y * size + x] * 255;
      }
    }
  }
  const texture = new THREE.DataTexture(data, width, width);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
