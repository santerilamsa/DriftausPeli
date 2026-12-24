import { createRandom } from './random.js';
import { toRelief } from './snowTextures.js';

export const CLOD_TILE = 2.6; // muruisen maan kuvan leveys (m)
export const PRINT_TILE = { width: 4.8, length: 7.2 }; // renkaanjälkien kuvan koko (m)

/** Toistuva kohina valmiiksi koko kuvalle: ruudun rivit lasketaan kerran, joten isokin kuva valmistuu nopeasti. */
function noiseField(random, columns, rows, width, tall) {
  const grid = Float32Array.from({ length: columns * rows }, random);
  const ease = (t) => t * t * (3 - 2 * t);
  const cells = Array.from({ length: width }, (_, x) => {
    const u = (x / width) * columns;
    return [Math.floor(u), (Math.floor(u) + 1) % columns, ease(u - Math.floor(u))];
  });
  const out = new Float32Array(width * tall);
  const line = new Float32Array(columns);
  for (let y = 0; y < tall; y++) {
    const v = (y / tall) * rows;
    const [top, low, part] = [Math.floor(v), (Math.floor(v) + 1) % rows, ease(v - Math.floor(v))];
    for (let i = 0; i < columns; i++) line[i] = grid[top * columns + i] * (1 - part) + grid[low * columns + i] * part;
    for (let x = 0; x < width; x++) {
      const [a, b, share] = cells[x];
      out[y * width + x] = line[a] * (1 - share) + line[b] * share;
    }
  }
  return out;
}

/** Muruinen maa: isoja paakkuja harvassa, pieniä kaikkialla, ja niiden välissä koloja. A kertoo, kuinka paakkuinen kohta on. */
export function createClodRelief(size = 512) {
  const random = createRandom(171);
  const [soft, rough, fine, crowd] = [[5, 6], [33, 31], [150, 140], [4, 5]].map(([a, b]) => noiseField(random, a, b, size, size));
  const lumps = new Float32Array(size * size);
  const height = soft.map((value, i) => 0.26 + 0.12 * value + 0.10 * rough[i] + 0.09 * fine[i]);
  const metre = size / CLOD_TILE;
  for (let n = 0; n < 5200; n++) {
    const [x, y] = [random() * size, random() * size];
    if (random() > 0.25 + 1.1 * crowd[Math.floor(y) * size + Math.floor(x)]) continue;
    const radius = (0.007 + 0.052 * random() ** 5) * metre;
    const [stretch, turn, facets, phase] = [0.65 + random() * 0.35, random() * 6.28, 3 + Math.floor(random() * 3), random() * 6.28];
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const tall = Math.min(0.10 + 0.019 * radius, 0.46);
    const reach = Math.ceil(radius * 1.6);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const [a, b] = [(i * cos + j * sin) / radius, (j * cos - i * sin) / (radius * stretch)];
        const plain = a * a + b * b;
        if (plain > 2.4) continue;
        const off = Math.sqrt(plain) * (radius < 3 ? 1 : 1 + 0.13 * Math.cos(facets * Math.atan2(b, a) + phase));
        const at = ((Math.floor(y) + j + size) % size) * size + ((Math.floor(x) + i + size) % size);
        if (off < 1) {
          const top = 0.30 + tall * Math.min((1 - off * off) * 1.7, 1) * (0.86 + 0.14 * a);
          if (top > height[at]) {
            height[at] = top;
            lumps[at] = Math.min(tall * 2.6, 1);
          }
        } else if (off < 1.35 && radius > 3) height[at] -= 0.05 * (1.35 - off); // paakun juuressa on varjoisa rako
      }
    }
  }
  return toRelief(height, lumps, size, size, 3.4);
}

/**
 * Nappularenkaiden jälkiä ristiin rastiin. Jokainen jälki on matala ura, jonka pohjassa ovat nappuloiden kuopat ja
 * reunoilla puristunut maa. A on 1 siinä, missä rengas on kiillottanut saven.
 */
export function createPrintRelief(width = 512, tall = 1024) {
  const random = createRandom(172);
  const height = new Float32Array(width * tall).fill(0.62);
  const pressed = new Float32Array(width * tall);
  const [crumbs, broad] = [[140, 190], [7, 9]].map(([a, b]) => noiseField(random, a, b, width, tall));
  const metre = width / PRINT_TILE.width;
  for (let n = 0; n < 24; n++) {
    const middle = random() * PRINT_TILE.width;
    const [reach, turns, phase, small, more] = [0.12 + random() * 0.5, 1 + Math.floor(random() * 2), random() * 6.28, 0.05 + random() * 0.08, 3 + Math.floor(random() * 3)];
    const half = 0.052 + random() * 0.018;
    const lugs = Math.round(PRINT_TILE.length / 0.094);
    const [shift, strong, gone] = [random(), 0.5 + 0.5 * random(), random() * 6.28];
    for (let y = 0; y < tall; y++) {
      const v = y / tall;
      const alive = strong * Math.min(Math.max(0.9 + 1.1 * Math.sin(2 * Math.PI * v + gone), 0), 1);
      if (alive < 0.03) continue;
      const centre = (middle + reach * Math.sin(2 * Math.PI * turns * v + phase) + small * Math.sin(2 * Math.PI * more * v + phase * 2)) * metre;
      const beat = (v * lugs + shift) % 1; // kaksi nappulariviä vuorotellen
      const lip = half * 1.65 * metre;
      for (let x = Math.floor(centre - lip); x <= centre + lip; x++) {
        const off = (x + 0.5 - centre) / (half * metre);
        const a = Math.abs(off);
        const i = y * width + ((x % width) + width) % width;
        if (a < 1) {
          const first = beat < 0.36 && (a < 0.24 || (a > 0.55 && a < 0.94));
          const second = beat > 0.5 && beat < 0.86 && ((a > 0.12 && a < 0.46) || a > 0.72);
          const bed = first || second ? 0.18 : 0.48;
          height[i] += (bed - height[i]) * 0.9 * alive;
          pressed[i] = Math.max(pressed[i] * 0.6, alive * (first || second ? 1 : 0.55));
        } else height[i] += (0.80 - height[i]) * 0.55 * alive * (1 - (a - 1) / 0.65);
      }
    }
  }
  for (let i = 0; i < height.length; i++) height[i] += 0.10 * (crumbs[i] - 0.5) + 0.12 * (broad[i] - 0.5);
  return toRelief(height, pressed, width, tall, 1.6);
}
