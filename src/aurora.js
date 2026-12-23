import * as THREE from 'three';
import { createRandom } from './random.js';

const WIDTH = 2048; // ilmansuunta
const HEIGHT = 384; // korkeus taivaalla, d.y välillä 0…TOP
const TOP = 0.92;
const STEPS = 5200;

/**
 * Nauhat ylhäältä katsottuna: päätepisteet [x, z] (yksikkö on alareunan korkeus), poimujen syvyys ja kirkkaus.
 * Kuten oikeat revontulet, nauha on pystyssä seisova verho: poimussa se kulkee itsensä takaa ja kirkastuu.
 */
const RIBBONS = [
  { from: [-6.2, -1.6], to: [3.2, -3.4], fold: 0.75, waves: 3.1, power: 1, tall: 1.3 },
  { from: [-1.8, -2.0], to: [6.4, -4.6], fold: 0.6, waves: 2.3, power: 0.85, tall: 1.1 },
  { from: [3.0, 1.2], to: [4.4, -4.0], fold: 0.5, waves: 2.6, power: 0.6, tall: 1.2 },
  { from: [-4.2, 4.4], to: [4.6, 3.4], fold: 0.8, waves: 2.7, power: 0.75, tall: 1.2 },
  { from: [-4.6, 3.6], to: [-3.4, -3.8], fold: 0.55, waves: 2.2, power: 0.65, tall: 1 },
];

const smooth = (value) => {
  const t = Math.min(Math.max(value, 0), 1);
  return t * t * (3 - 2 * t);
};

/** Pehmentää kuvan vaakasuunnassa. */
function soften(values, reach) {
  const result = new Float32Array(values.length);
  for (let row = 0; row < HEIGHT; row++) {
    const at = (column) => values[row * WIDTH + ((column + WIDTH) % WIDTH)];
    let sum = 0;
    for (let step = -reach; step <= reach; step++) sum += at(step);
    for (let column = 0; column < WIDTH; column++) {
      result[row * WIDTH + column] = sum / (reach * 2 + 1);
      sum += at(column + reach + 1) - at(column - reach);
    }
  }
  return result;
}

function createWave(random) {
  const grid = Float32Array.from({ length: 256 }, random);
  return (t) => {
    const i = Math.floor(t);
    const f = t - i;
    return grid[i & 255] + (grid[(i + 1) & 255] - grid[i & 255]) * f * f * (3 - 2 * f);
  };
}

/** Revontulet koko taivaalle: R = verhon alaosan vihreä, G = säteiden violetit kärjet. */
export function createAuroraTexture() {
  const random = createRandom(77);
  const low = new Float32Array(WIDTH * HEIGHT);
  const high = new Float32Array(WIDTH * HEIGHT);
  for (const { from, to, fold, waves, power, tall } of RIBBONS) {
    const [rays, patches, bends] = [createWave(random), createWave(random), createWave(random)];
    const phase = random() * 6;
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dz);
    for (let n = 0; n < STEPS; n++) {
      const t = n / STEPS;
      const swing = t * waves * Math.PI * 2 + phase;
      // Sini molempiin suuntiin taittaa nauhan S-poimuiksi.
      const across = fold * (Math.sin(swing) + 0.9 * (bends(t * 9) - 0.5));
      const along = t * length + fold * 0.85 * Math.sin(swing * 2 + 0.7);
      const x = from[0] + (dx * along - dz * across) / length;
      const z = from[1] + (dz * along + dx * across) / length;
      const flat = Math.hypot(x, z);
      const column = Math.floor(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * WIDTH);
      const ends = Math.min(t, 1 - t) * 7;
      const ray = 0.35 + 0.9 * rays(t * length * 15) ** 1.6 + 0.35 * rays(t * length * 47);
      const patch = Math.max(patches(t * 7) * 1.7 - 0.35, 0.06);
      const light = (power * Math.min(ends, 1) * patch * ray * 5) / Math.sqrt(flat);
      const sway = 1 + 0.16 * Math.sin(t * 19 + phase) + 0.34 * (bends(t * 5 + 90) - 0.5); // alareuna aaltoilee
      const reach = tall * (0.5 + 0.9 * rays(t * length * 6 + 40));
      const rowOf = (h) => (h / Math.hypot(flat, h) / TOP) * HEIGHT;
      const [bottom, top] = [rowOf(sway), Math.min(rowOf(sway + reach), HEIGHT - 1)];
      for (let row = Math.floor(bottom) - 14; row <= top; row++) {
        if (row < 0) continue;
        const h = (row - bottom) / Math.max(top - bottom, 1);
        const edge = smooth((row - bottom + 14) / 24);
        const i = row * WIDTH + column;
        low[i] += light * edge * Math.exp(-Math.max(h, 0) * 4.2) * (1 - Math.max(h, 0) ** 2);
        high[i] += light * edge * Math.exp(-Math.max(h, 0) * 1.9) * (1 - Math.max(h, 0)) * Math.min(Math.max(h, 0) * 2, 1);
      }
    }
  }
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  // Terävien säteiden alla on leveä pehmeä hehku, joten poimun reuna ei piirry suorana viivana.
  const blend = (values) => {
    const near = soften(soften(values, 4), 5);
    const wide = soften(soften(near, 26), 34);
    return near.map((value, i) => 0.5 * value + 0.62 * wide[i]);
  };
  const [green, violet] = [blend(low), blend(high)];
  for (let i = 0; i < green.length; i++) {
    // Kirkkaus tallennetaan neliöjuurena, jotta himmeät säteet eivät porrastu.
    data[i * 4] = Math.sqrt(1 - Math.exp(-green[i] * 0.115)) * 255;
    data[i * 4 + 1] = Math.sqrt(1 - Math.exp(-violet[i] * 0.075)) * 255;
  }
  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter; // taivas ei koskaan pienenny, ja mipmap jättäisi sauman
  texture.needsUpdate = true;
  return texture;
}

/** Varjostimen osa, joka lisää revontulet väriin color suunnassa d. */
export const AURORA_COLOR = /* glsl */ `
    if (d.y > 0.0 && d.y < ${TOP.toFixed(2)}) {
      float turn = atan(d.x, d.z) / 6.2831853;
      vec2 at = vec2(turn + 0.0022 * sin(auroraTime * 0.21 + d.y * 9.0 + turn * 25.1327), d.y / ${TOP.toFixed(2)});
      vec2 glowing = texture2D(auroraMap, at).rg;
      glowing *= glowing;
      // Valo aaltoilee hitaasti nauhaa pitkin.
      float pulse = 0.78 + 0.32 * sin(turn * 43.98 + auroraTime * 0.33) * sin(turn * 18.85 - auroraTime * 0.19);
      color += pulse * smoothstep(0.03, 0.14, d.y) * (glowing.r * vec3(0.075, 0.60, 0.20) + glowing.g * vec3(0.10, 0.17, 0.22));
    }
`;
