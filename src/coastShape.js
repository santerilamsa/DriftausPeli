import { COAST_EDGE } from './coastRoom.js';
import { roundCorners } from './corners.js';
import { createRandom } from './random.js';

/**
 * Rantatien keskilinja. Meri on pohjoisessa (-z) ja vuoret etelässä. Alempi tie kulkee rannassa länteen lahden ympäri
 * ja kylän läpi, kaksi hiusneulaa nousee rinteeseen, ja ylätie palaa itään alemman tien yläpuolella.
 */
export const COAST_POINTS = roundCorners([
  [20, -6], [-70, -26, 85], [-140, 2, 60], [-215, -22, 55], // kallion kylki
  [-262, 46, 52], [-335, 58, 48], [-392, -22, 52], // S-kaarre lahden ympäri
  [-452, -78, 40], [-530, -62, 34], [-575, -104, 28], [-622, -50, 26], [-606, 18, 30], // kylä
  [-535, 4, 34], [-452, 26, 19], [-460, 74, 19], [-540, 56, 34], [-606, 78, 20], [-598, 128, 20], // hiusneulat
  [-520, 112, 42], [-440, 142, 55], [-352, 108, 60], [-262, 132, 55], [-176, 86, 50], [-104, 112, 42], [-40, 72, 38], [34, 98, 36], // ylätie
  [92, 52, 26], [66, 6, 28],
]);

/** Taitekohdat [osuus kierroksesta, korkeus merenpinnasta (m)]. */
export const COAST_PROFILE = [
  [0, 17], [0.06, 17], [0.12, 13], [0.2, 7], [0.3, 6], [0.38, 4.5], [0.47, 4.6], [0.52, 8], [0.57, 13], [0.61, 16],
  [0.66, 22], [0.7, 25], [0.76, 31], [0.83, 34], [0.9, 26.5], [0.968, 17],
];

/** Kylä osuutena kierroksesta. */
export const VILLAGE = [0.275, 0.46];

/** Kallion korkeus (m) tien vieressä: [osuus kierroksesta, vasemmalla, oikealla]. Oikealla on ensin meri ja ylätiellä vuori. */
const CRAGS = [
  [0, 19, 1.2], [0.05, 25, 1], [0.1, 19, 1.6], [0.17, 27, 1.2], [0.22, 17, 1], [0.25, 14, 0.8], [0.275, 2, 0.4], [0.29, 0, 0],
  [0.455, 0, 0], [0.48, 0.8, 2.4], [0.51, 1.4, 1.4], [0.55, 1, 3], [0.585, 5, 1.2], [0.61, 11, 0.6], [0.64, 7, 0.6], [0.675, 5, 0.8], [0.7, 0.8, 1.2],
  [0.725, 1, 14], [0.77, 0.8, 26], [0.83, 0.6, 20], [0.88, 0.8, 27], [0.93, 0.8, 19], [0.972, 1.4, 14],
];

/** Rantaviiva idästä länteen ja maan reunat etelässä: [x, z]. */
const LAND = [
  [1500, -60], [1240, -170], [1130, -130], [1010, 20], [880, 0], [760, -160], [660, -170], [560, 0], [420, 40], [300, -30], [205, -105], [150, -92],
  [105, -48], [20, -44], [-40, -62], [-84, -64], [-130, -37], [-175, -42], [-216, -60], [-250, -36], [-272, 0], [-300, 17], [-328, 22], [-350, 6],
  [-368, -22], [-386, -52], [-404, -80], [-420, -104], [-424, -134], [-440, -164], [-456, -192], [-470, -216], [-490, -214], [-502, -186], [-524, -164],
  [-556, -152], [-602, -152], [-644, -122], [-664, -72], [-668, -22], [-700, 0], [-760, -34], [-830, -44], [-892, 4], [-926, 84], [-920, 190],
  [-1010, 260], [-1160, 330], [-1300, 520], [-1300, 1100], [1500, 1100],
];
/** Luodot ja rantakalliot meressä: [x, z, säde, korkeus]. */
const SKERRIES = [
  [-300, -44, 9, 2.2], [-318, -36, 5, 1.2], [-240, -74, 8, 2.4], [-150, -84, 7, 1.7], [-96, -98, 11, 2.8], [-20, -92, 7, 2], [-508, -236, 12, 2.6],
  [-540, -196, 9, 1.8], [-458, -252, 8, 1.6], [-690, -96, 13, 3], [-706, -50, 8, 2], [60, -100, 10, 2.6], [-394, -118, 4.5, 0.9], [-900, -260, 40, 9], [240, -260, 46, 8], [-60, -420, 34, 5],
];
/** Kukkulat ja vuoret: [x, z, säde, korkeus, jyrkkyys]. Ensimmäinen on jyrkkä vuori kylän takana. */
const PEAKS = [
  [-782, 92, 158, 228, 2.4], [-878, 172, 130, 150, 2], [-640, 330, 230, 150, 1.4], [-330, 330, 240, 122, 1.3], [-60, 300, 210, 104, 1.3], [230, 190, 190, 88, 1.6],
  [360, 330, 260, 130, 1.3], [700, -30, 150, 62, 1.7], [900, 220, 260, 120, 1.3], [1190, -40, 170, 84, 1.6], [-1080, 520, 300, 190, 1.4], [150, 60, 80, 34, 1.4],
];
/** Ylätien linja lännestä itään: [x, z]. Vuoret alkavat vasta sen takaa, joten ylätieltä näkee alas tielle ja merelle. */
const TERRACE = [[-1e4, -500], [-712, -90], [-640, 118], [-598, 134], [-520, 116], [-440, 146], [-352, 112], [-262, 136], [-176, 92], [-104, 114], [-40, 78], [34, 102], [96, 66], [150, -70], [1e4, -300]];
/** Kylän kumpu, jolla kirkko seisoo, ja majakan kallio: [x, z, säde, korkeus]. */
export const KNOLLS = [[-512, -122, 34, 5.2], [-478, -200, 20, 3.4]];

export const REACH = 34; // tien vierus lasketaan näin kauas keskilinjasta
export const GRID_CLEARANCE = 27; // tätä lähempänä tietä maaston tekee tien vierus, ei ruudukko
/** Tarkka maasto radan ympärillä ja harva kauempana (m). */
export const INNER = { left: -760, right: 260, top: -280, bottom: 340, cell: 5 };
export const FAR = { left: -1410, right: 1390, top: -330, bottom: 1020, cell: 30 };
const FLAT = { rise: 0, front: 0, bump: 0, hollow: 0 };
const STRIDE = 5;
const INFLUENCE = 80;
const FOOT = COAST_EDGE + 0.45; // maasto alkaa nousta tai laskea tästä

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

// Kohinan satunnaisluvut on arvottu valmiiksi: maaston pisteitä on satojatuhansia.
const TABLE = 256;
const dice = Float32Array.from({ length: TABLE * TABLE }, createRandom(60));
const hash = (i, j, k) => dice[((i + k * 57) & 255) * TABLE + ((j + k * 131) & 255)];
/** Pehmeä kohina 0…1. */
export function noise(x, z, k = 0) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = (x - i) ** 2 * (3 - 2 * (x - i));
  const v = (z - j) ** 2 * (3 - 2 * (z - j));
  return mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v);
}

/** Solukohina: lähimmän lohkareen satunnaisluku (id) ja etäisyys sen reunaan (edge, 0 = raossa). */
function cells(x, z, k) {
  const column = Math.floor(x);
  const row = Math.floor(z);
  let first = 9;
  let second = 9;
  let id = 0;
  for (let i = column - 1; i <= column + 1; i++) {
    for (let j = row - 1; j <= row + 1; j++) {
      const distance = Math.sqrt((i + 0.15 + 0.7 * hash(i, j, k) - x) ** 2 + (j + 0.15 + 0.7 * hash(i, j, k + 1) - z) ** 2);
      if (distance < first) {
        second = first;
        first = distance;
        id = hash(i, j, k + 2);
      } else if (distance < second) second = distance;
    }
  }
  return { id, edge: second - first };
}

const STEPS = [[0, 0.16, 0.5], [0.3, 0.46, 0.27], [0.62, 0.8, 0.17]]; // kallion hyllyt: nousun alku, loppu ja korkeus
/** Kallion porras 0…1: jyrkät nousut ja melkein tasaiset hyllyt. */
function stairs(t) {
  let height = 0.06 * clamp(t, 0, 1);
  for (const [from, to, tall] of STEPS) height += tall * smooth(t, from, to);
  return height;
}

/**
 * Hakee pistettä (x, z) lähimmän radan näytepisteen: { index, distance } tai null, jos rata on kauempana kuin limit.
 * Ruudut käydään läpi pisteestä ulospäin, joten haku loppuu heti, kun lähempää ei voi enää löytyä.
 */
export function createFinder(samples) {
  const cell = 9;
  const xs = Float64Array.from(samples, ({ position }) => position.x);
  const zs = Float64Array.from(samples, ({ position }) => position.z);
  const [left, top] = [Math.min(...xs), Math.min(...zs)];
  const [columns, rows] = [Math.floor((Math.max(...xs) - left) / cell) + 1, Math.floor((Math.max(...zs) - top) / cell) + 1];
  const grid = Array.from({ length: columns * rows }, () => []);
  samples.forEach((_, i) => grid[Math.floor((zs[i] - top) / cell) * columns + Math.floor((xs[i] - left) / cell)].push(i));
  return (x, z, limit) => {
    let index = -1;
    let best = limit * limit;
    const middle = Math.floor((x - left) / cell);
    const line = Math.floor((z - top) / cell);
    for (let ring = 0; ring === 0 || (ring - 1) * cell < limit; ring++) {
      if (ring > 1 && ((ring - 1) * cell) ** 2 > best) break;
      for (let row = Math.max(line - ring, 0); row <= Math.min(line + ring, rows - 1); row++) {
        const step = Math.abs(row - line) === ring || ring === 0 ? 1 : 2 * ring; // renkaan keskeltä on jo haettu
        for (let column = middle - ring; column <= middle + ring; column += step) {
          if (column < 0 || column >= columns) continue;
          const near = grid[row * columns + column];
          for (let n = 0; n < near.length; n++) {
            const distance = (xs[near[n]] - x) ** 2 + (zs[near[n]] - z) ** 2;
            if (distance < best) {
              best = distance;
              index = near[n];
            }
          }
        }
      }
    }
    return index < 0 ? null : { index, distance: Math.sqrt(best) };
  };
}

/** Etäisyys rantaviivasta (m): maalla positiivinen, merellä negatiivinen. Arvot lasketaan ruudukkoon tarvittaessa. */
function createShore() {
  const line = LAND.flatMap(([x, z], i) => {
    const [nx, nz] = LAND[(i + 1) % LAND.length];
    return [[x * 0.75 + nx * 0.25, z * 0.75 + nz * 0.25], [x * 0.25 + nx * 0.75, z * 0.25 + nz * 0.75]];
  });
  const edges = Float64Array.from(line.flatMap(([ax, az], i) => {
    const [bx, bz] = line[(i + 1) % line.length];
    return [ax, az, bx - ax, bz - az, 1 / ((bx - ax) ** 2 + (bz - az) ** 2)];
  }));
  const exact = (x, z) => {
    let nearest = Infinity;
    let inside = false;
    for (let k = 0; k < edges.length; k += 5) {
      const px = x - edges[k];
      const pz = z - edges[k + 1];
      const dx = edges[k + 2];
      const dz = edges[k + 3];
      const t = clamp((px * dx + pz * dz) * edges[k + 4], 0, 1);
      const distance = (dx * t - px) ** 2 + (dz * t - pz) ** 2;
      if (distance < nearest) nearest = distance;
      if (pz < 0 !== pz < dz && px < (pz * dx) / dz) inside = !inside;
    }
    return (inside ? 1 : -1) * Math.sqrt(nearest);
  };
  const cell = 9;
  const known = new Map();
  const node = (i, j) => {
    const key = (i + 4096) * 8192 + j + 4096;
    let value = known.get(key);
    if (value === undefined) known.set(key, value = exact(i * cell, j * cell));
    return value;
  };
  return (x, z) => {
    const [i, j] = [Math.floor(x / cell), Math.floor(z / cell)];
    const [u, v] = [x / cell - i, z / cell - j];
    // Rantaviiva polveilee: pieniä poukamia ja kivikkoisia niemiä.
    const ragged = 9 * (noise(x * 0.055, z * 0.055, 5) - 0.5) + 5 * (noise(x * 0.17, z * 0.17, 6) - 0.5);
    return mix(mix(node(i, j), node(i + 1, j), u), mix(node(i, j + 1), node(i + 1, j + 1), u), v) + ragged;
  };
}

/** Rantatien maasto. track on korkeuksineen valmis rata. Merenpinta on nollassa. */
export function shapeCoast({ samples }) {
  const count = samples.length;
  const locate = createFinder(samples);
  const inland = createShore();
  const crags = samples.map((_, i) => {
    const place = i / count;
    const next = CRAGS.findIndex(([at]) => at > place);
    const [a, b] = [CRAGS.at(next - 1 < 0 ? -1 : next - 1), CRAGS[next < 0 ? 0 : next]];
    const t = smooth(place, a[0], next < 0 ? 1 : b[0]);
    return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
  });

  // Jokaiseen ruutuun kerätään valmiiksi sen ja naapuriruutujen tie.
  const key = (column, row) => column * 65536 + row;
  const roadsNear = new Map();
  for (let i = 0; i < count; i += STRIDE) {
    const { position: { x, z } } = samples[i];
    const [column, row] = [Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE)];
    for (const dx of [-1, 0, 1]) {
      for (const dz of [-1, 0, 1]) {
        const area = key(column + dx, row + dz);
        if (!roadsNear.has(area)) roadsNear.set(area, []);
        roadsNear.get(area).push(i);
      }
    }
  }

  /** Kuinka kaukana ylätien takana piste on (m). */
  function behind(x, z) {
    const next = TERRACE.findIndex(([at]) => at > x);
    const [[ax, az], [bx, bz]] = [TERRACE[next - 1], TERRACE[next]];
    return z - mix(az, bz, (x - ax) / (bx - ax));
  }

  /** Luonnonmaa ilman tietä: korkeus ja kallioiden korkeus. */
  function wild(x, z) {
    const s = inland(x, z);
    let height = s < 0 ? Math.max(s * 0.3, -9) : 3.4 * smooth(s, 0, 15) + 1.6 * smooth(s, 10, 60);
    for (const [px, pz, radius, tall] of SKERRIES) {
      const away = Math.hypot(x - px, z - pz) * (0.8 + 0.4 * noise(x * 0.16, z * 0.16, 8)) / radius;
      if (away < 1.6) height = Math.max(height, tall * (1 - away * away) - 0.2);
    }
    for (const [px, pz, radius, tall] of KNOLLS) height += tall * smooth(1 - Math.hypot(x - px, z - pz) / radius, 0, 0.75);
    const back = smooth(behind(x, z), 2, 64);
    if (s > 0) {
      let hills = 0;
      const [wx, wz] = [x + 60 * (noise(x * 0.012, z * 0.012, 15) - 0.5), z + 60 * (noise(x * 0.012, z * 0.012, 16) - 0.5)];
      PEAKS.forEach(([px, pz, radius, tall, steep], i) => {
        const [dx, dz] = [wx - px, wz - pz];
        const away = Math.sqrt(dx * dx + dz * dz) / radius;
        if (away > 1.4) return;
        let form = 1.1 - away;
        if (i < 2) {
          // Jyrkän vuoren pystyuurteet
          const around = Math.atan2(dz, dx) * radius;
          form += smooth(away, 0, 0.4) * (0.17 * (noise(around * 0.026, away * 1.1, 11) - 0.5) + 0.05 * (noise(around * 0.075, away * 2.6, 12) - 0.5));
        } else form += 0.42 * (noise(x * 0.016, z * 0.016, 13) - 0.5);
        form = clamp(form, 0, 1);
        hills = Math.max(hills, tall * (form ** steep * 0.5 + 0.5 * smooth(form, 0.16, i < 2 ? 0.55 : 0.8)));
      });
      // Jään hiomat pyöreät graniittikummut ja niiden väliset kurut
      const dome = cells(wx / 74, wz / 74, 50);
      const knob = cells(wx / 23, wz / 23, 53);
      hills *= 0.8 + (0.1 + 0.26 * dome.id) * smooth(dome.edge, 0, 0.5) + (0.03 + 0.07 * knob.id) * smooth(knob.edge, 0, 0.4);
      height += hills * smooth(s, 2, 34) * back;
      height += 24 * smooth(z - mix(-30, 14, smooth(-x, 360, 470)), 0, 150) * smooth(s, 0, 20); // rinne alemmalta tieltä ylätielle
    }
    return { height, crag: s < 0 ? 0 : (1.6 + 3.9 * back) * smooth(s, 26, 70) * smooth(z + 0.12 * x, -40, 40) };
  }

  /** Maa tien ympärillä: teiden välissä korkeus liukuu tieltä toiselle. crag on kallioiden korkeus. */
  function groundAt(x, z) {
    let [sum, tall, weights] = [0, 0, 0];
    for (const i of roadsNear.get(key(Math.floor(x / INFLUENCE), Math.floor(z / INFLUENCE))) ?? []) {
      const { position, right } = samples[i];
      const [dx, dz] = [x - position.x, z - position.z];
      const d2 = dx * dx + dz * dz;
      if (d2 >= INFLUENCE ** 2) continue;
      const weight = (1 / (d2 + 1) - 1 / (INFLUENCE ** 2 + 1)) ** 2;
      const across = clamp((dx * right.x + dz * right.z) / (0.5 * Math.sqrt(d2) + 0.1), -1, 1) * 0.5 + 0.5;
      sum += position.y * weight;
      tall += mix(crags[i][0], crags[i][1], across) * weight;
      weights += weight;
    }
    const free = 3.4e-5;
    const own = wild(x, z);
    return { height: (sum + own.height * free) / (weights + free), crag: (tall + own.crag * free) / (weights + free) };
  }

  /** Kallion lohkareet: rise on korkeus osuutena kallion korkeudesta, bump lohkareen oma muoto ja hollow raon syvyys 0…1. */
  function blocks(x, z, away) {
    const wx = x + 3.4 * (noise(x * 0.11, z * 0.11, 20) - 0.5);
    const wz = z + 3.4 * (noise(x * 0.11, z * 0.11, 21) - 0.5);
    const large = cells(wx / 8.5, wz / 8.5, 30);
    const small = cells(wx / 3.1, wz / 3.1, 40);
    const depth = 12 + 9 * noise(x * 0.03, z * 0.03, 22);
    const block = 0.5 + (large.id - 0.5) * smooth(large.edge, 0, 0.3); // lohkareiden välissä ei ole äkillistä porrasta
    const lump = 0.5 + (small.id - 0.5) * smooth(small.edge, 0, 0.3);
    const t = (away - FOOT - 0.1 - 0.7 * smooth(noise(x * 0.045, z * 0.045, 23), 0.45, 0.8)) / depth;
    const front = smooth(t, 0, 0.08);
    const rise = 0.84 * stairs(t + (0.26 * (block - 0.5) + 0.05 * (lump - 0.5)) * front) + front * (0.12 * block + 0.08 * Math.min(large.edge * 2.4, 1) ** 0.6);
    return { rise, front, bump: front * (0.5 * lump + 0.5 * Math.min(small.edge * 3, 1) ** 0.6), hollow: Math.max(1 - smooth(large.edge, 0, 0.2), 0.6 * (1 - smooth(small.edge, 0, 0.16))) };
  }

  /** Näkyvän maanpinnan korkeus ja kallion raot missä tahansa. near on lähin tien kohta, jos se jo tiedetään. */
  function surfaceOf(x, z, near = locate(x, z, REACH + 8)) {
    const away = near?.distance ?? REACH + 8;
    if (near && away <= FOOT) return { height: samples[near.index].position.y, hollow: 0, crag: 0 };
    const { height, crag } = groundAt(x, z);
    const { rise, front, bump, hollow } = crag > 0.25 ? blocks(x, z, away) : FLAT;
    const rough = Math.min(crag / 5, 1);
    // Loiva maa kumpuilee, ja rantakallio on silokalliota.
    const roll = 0.9 * (noise(x * 0.09, z * 0.09, 24) - 0.5) + 0.35 * (noise(x * 0.35, z * 0.35, 25) - 0.5);
    let top = height + crag * rise + 1.5 * rough * bump + roll * smooth(away, FOOT, FOOT + 5) * (1 - 0.6 * rough);
    if (near) top = mix(samples[near.index].position.y - 0.02, top, smooth(away, FOOT, FOOT + 1.1 + 1.6 * (1 - rough)));
    return { height: top, hollow: hollow * rough * front, crag };
  }
  const surfaceAt = (x, z) => surfaceOf(x, z).height;

  /** Maasto ruudukkona: korkeudet riveittäin ja tasainen lukeminen niiden väliltä. */
  function createGrid({ left, right, top, bottom, cell }, heightOf) {
    const [columns, rows] = [Math.round((right - left) / cell) + 1, Math.round((bottom - top) / cell) + 1];
    const heights = new Float32Array(columns * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) heights[j * columns + i] = heightOf(left + i * cell, top + j * cell);
    const at = (x, z) => {
      const [u, v] = [clamp((x - left) / cell, 0, columns - 1.001), clamp((z - top) / cell, 0, rows - 1.001)];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [k, fx, fz] = [j * columns + i, u - i, v - j];
      return mix(mix(heights[k], heights[k + 1], fx), mix(heights[k + columns], heights[k + columns + 1], fx), fz);
    };
    return { left, top, cell, columns, rows, heights, at };
  }
  const ground = createGrid(INNER, surfaceAt);
  const farGround = createGrid(FAR, (x, z) => wild(x, z).height);

  const point = (i, side, offset) => {
    const { position, right } = samples[i];
    return [position.x + right.x * side * offset, position.z + right.z * side * offset];
  };
  /** Kuinka kauas tien vierus ulottuu: mutkan sisäpuolella ja vierekkäisten teiden välissä se loppuu puoliväliin. */
  const reach = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => {
    let offset = REACH;
    for (; offset > COAST_EDGE + 2; offset -= 0.5) {
      const near = locate(...point(i, side, offset), offset + 1);
      if (near && near.distance > offset - 0.35) break;
    }
    return offset;
  })]));

  return { samples, crags, reach, locate, inland, surfaceOf, surfaceAt, ground, farGround, point };
}
