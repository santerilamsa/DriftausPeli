import * as THREE from 'three';
import { createRandom } from './random.js';

/** Toistuva kohina, jonka ruutuja on eri määrä kumpaankin suuntaan: pitkulaiset ruudut tekevät tuulen vetämiä harjanteita. */
function layer(random, columns, rows) {
  const grid = Float32Array.from({ length: columns * rows }, random);
  return (x, y) => {
    const u = ((x % 1) + 1) % 1 * columns;
    const v = ((y % 1) + 1) % 1 * rows;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const fx = a * a * (3 - 2 * a);
    const fy = b * b * (3 - 2 * b);
    const i0 = i % columns;
    const i1 = (i + 1) % columns;
    const j0 = (j % rows) * columns;
    const j1 = ((j + 1) % rows) * columns;
    const top = grid[j0 + i0] * (1 - fx) + grid[j0 + i1] * fx;
    const low = grid[j1 + i0] * (1 - fx) + grid[j1 + i1] * fx;
    return top * (1 - fy) + low * fy;
  };
}

/** Korkeuskartta tekstuuriksi: RG = kaltevuus, B = korkeus ja A = toinen kartta. steep kertoo, mikä kaltevuus on täysi arvo. */
export function toRelief(height, extra, width, tall, steep) {
  const data = new Uint8Array(width * tall * 4);
  const byte = (value) => Math.min(Math.max(value * 255, 0), 255);
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const dx = height[y * width + ((x + 1) % width)] - height[y * width + ((x + width - 1) % width)];
      const dy = height[((y + 1) % tall) * width + x] - height[((y + tall - 1) % tall) * width + x];
      data[i * 4] = byte(0.5 + dx * steep);
      data[i * 4 + 1] = byte(0.5 + dy * steep);
      data[i * 4 + 2] = byte(height[i]);
      data[i * 4 + 3] = byte(extra[i]);
    }
  }
  const texture = new THREE.DataTexture(data, width, tall, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Tuulen muotoilema hanki, saumaton. Uurteet kulkevat x-suuntaan: jyrkkä reuna tuulta vasten ja loiva häntä sen takana.
 * A on pinnan hieno rakeisuus.
 */
export function createWindRelief(size = 512) {
  const random = createRandom(71);
  const [wide, long, narrow, warp, grain, fine] = [[4, 7], [5, 21], [11, 47], [3, 4], [128, 128], [64, 90]].map(([a, b]) => layer(random, a, b));
  const height = new Float32Array(size * size);
  const speck = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const bend = (warp(u, v) - 0.5) * 0.16;
      const ridge = long(u + bend, v + bend * 0.7);
      const crest = 1 - Math.abs(2 * ridge - 1); // terävä harja
      const shelf = Math.min(Math.max((wide(u, v + bend) - 0.42) * 5, 0), 1); // tuulen syömät hyllyt
      const small = 1 - Math.abs(2 * narrow(u + bend * 1.4, v + bend) - 1);
      const i = y * size + x;
      height[i] = 0.3 * wide(u, v) + 0.34 * crest * crest * (0.4 + 0.6 * shelf) + 0.14 * small * shelf + 0.12 * shelf + 0.035 * fine(u, v);
      speck[i] = 0.6 * grain(u, v) + 0.4 * fine(u + 0.3, v);
    }
  }
  return toRelief(height, speck, size, size, 5);
}

export const TRAIL_TILE = { width: 12, length: 28 }; // tampatun uran kuvan koko (m)

/**
 * Tampattu ura, joka toistuu pituussuunnassa. Rinnekoneen harjanteet kulkevat uran suuntaan, ja kelkat ovat ajaneet
 * niiden yli: telan painama vana, jossa näkyvät harjat, ja suksien viillot. A kertoo, missä pinta on rikki.
 */
export function createTrailRelief(width = 512, tall = 1024) {
  const random = createRandom(83);
  const [soft, crumbs, wear] = [[14, 32], [150, 340], [5, 9]].map(([a, b]) => layer(random, a, b));
  const height = new Float32Array(width * tall);
  const broken = new Float32Array(width * tall);
  const metre = width / TRAIL_TILE.width;
  const groove = 0.16; // m, harjanteiden väli
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / width, y / tall];
      const worn = Math.min(Math.max((wear(u, v) - 0.36) * 3.2, 0), 1);
      const comb = 0.5 + 0.5 * Math.cos((2 * Math.PI * x) / metre / groove);
      const i = y * width + x;
      height[i] = 0.55 + 0.085 * comb * (1 - worn * 0.85) + 0.10 * (soft(u, v) - 0.5) + 0.05 * worn * crumbs(u, v);
      broken[i] = 0.25 * worn;
    }
  }
  // Vanhat kelkanjäljet: jokainen kaartelee uralla omaa reittiään ja palaa kuvan reunalla alkuunsa.
  const wave = (parts) => (v) => parts.reduce((sum, [reach, turns, phase]) => sum + reach * Math.sin(2 * Math.PI * turns * v + phase), 0);
  const tracks = [[-2.7, 0.7, 1, 0.4], [-0.9, 1.1, 1, 2.1], [0.9, 0.9, 2, 4], [2.4, 0.8, 1, 5.2], [0.2, 1.6, 1, 1.2]].map(([middle, reach, turns, phase]) => ({ middle, path: wave([[reach, turns, phase], [0.16, turns + 2, phase * 3]]) }));
  const press = (x, y, value, depth, rough = 0) => {
    const i = ((y + tall) % tall) * width + ((x % width) + width) % width;
    height[i] += (value - height[i]) * depth;
    broken[i] = Math.max(broken[i], rough);
  };
  for (const { middle, path } of tracks) {
    for (let y = 0; y < tall; y++) {
      const v = y / tall;
      const centre = (middle + path(v)) * metre + width / 2;
      const [belt, lip] = [0.21 * metre, 0.31 * metre];
      const along = v * TRAIL_TILE.length;
      for (let x = Math.floor(centre - lip); x <= centre + lip; x++) {
        const off = Math.abs(x + 0.5 - centre);
        const lug = Math.max(Math.sin((2 * Math.PI * along) / 0.164 + (off < belt * 0.55 ? 0 : Math.PI)), 0);
        if (off < belt) press(x, y, 0.40 + 0.14 * lug, 0.9, 0.5);
        else press(x, y, 0.66 + 0.1 * crumbs(x / width, v), 0.55 * (1 - (off - belt) / (lip - belt)), 0.8);
      }
      for (const side of [-0.52, 0.52]) {
        const ski = centre + side * metre;
        for (let x = Math.floor(ski - 4); x <= ski + 4; x++) {
          const off = Math.abs(x + 0.5 - ski);
          if (off < 2.6) press(x, y, 0.43, 0.8, 0.3);
          else press(x, y, 0.64, 0.4, 0.4);
        }
      }
    }
  }
  return toRelief(height, broken, width, tall, 2.6);
}
