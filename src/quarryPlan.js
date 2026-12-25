import { noise, smooth } from './coastShape.js';
import { SIGNS } from './mountainModels.js';
import { roadside } from './props.js';
import { HARD, RAMPS } from './quarryRoom.js';
import { FOOT, shapeQuarry } from './quarryShape.js';
import { createRandom } from './random.js';

const BARRIER = 2.45; // betoniporsaan pituus rakoineen (m)
const MARKERS = 12; // näytepisteitä reunamerkkien välissä
const TREES = 3600;
const TUFTS = 5200;
const BUSHES = 900;

/** Jättikaivukone pohjoisseinän juurella ja siitä itään lähtevä pitkä kuljetin. */
export const GIANT = { x: -196, z: -82, turn: 0 };
export const BELT = { from: -150, to: 22, z: -80 };
/** Koneiden paikat: [malli, x, z, suunta, tilantarve (m)]. Mallin keula osoittaa suuntaan +z. */
const MACHINES = [
  ['crusher', -28, 102, 1.45, 17], ['crusher', 32, -72, 1.7, 14],
  ['excavator', -62, 99, 2.2, 8], ['excavator', -262, 168, 0.6, 8], ['excavator', -120, -68, -0.7, 8], ['excavator', -300, 12, 2.6, 8],
  ['excavator', 78, 60, -1.9, 8], ['excavator', -186, 12, 0.9, 8],
  ['truck', -48, 84, -1.2, 7], ['truck', -246, 178, 1.9, 7], ['truck', -104, -78, 1.4, 7], ['truck', -318, 100, 0.3, 7], ['truck', 4, 14, 1.75, 7], ['truck', -150, 172, 1.5, 7],
  ['loader', 10, 88, -0.4, 7], ['loader', -92, 14, 2.3, 7], ['loader', 62, -74, 0.8, 7], ['loader', -210, 104, 1.2, 7],
  ['office', 86, 158, -1.6, 8], ['office', 86, 172, -1.6, 8], ['tank', 70, 170, 0.4, 5],
];
/** Siirrettävät valomastot: [osuus kierroksesta, puoli]. Koneiden omat valot tulevat näiden lisäksi. */
const MASTS = [
  [0.012, 1], [0.052, -1], [0.092, 1], [0.13, -1], [0.17, 1], [0.212, -1], [0.252, 1], [0.292, -1], [0.33, 1], [0.372, -1], [0.41, 1], [0.448, -1], [0.488, 1], [0.528, -1],
  [0.572, 1], [0.622, -1], [0.672, -1], [0.727, -1], [0.785, -1], [0.838, -1], [0.88, 1], [0.925, -1], [0.965, 1],
];
export const MAST_HEIGHT = 11;

const CURVE = 34; // loivempaan mutkaan (m) ei tarvita nuolia

/** Mutkien kohdat: { index, way }, way on 1 oikealle ja -1 vasemmalle. */
function findCurves(samples) {
  const count = samples.length;
  return samples.flatMap((_, i) => {
    const [a, b] = [samples[(i + count - 6) % count].tangent, samples[(i + 6) % count].tangent];
    const turn = a.x * b.z - a.z * b.x;
    return Math.abs(turn) > (12 * 1.2) / CURVE ? [{ index: i, way: Math.sign(turn) }] : [];
  });
}

/** Sorakasan korkeus kohdassa (u, v) kasan omissa koordinaateissa: harjanne, jonka rinteet ovat vierinyttä kiviainesta. */
export function heapHeight({ radius, long, height, seed }, u, v) {
  const along = Math.max(Math.abs(v) - long, 0);
  const angle = Math.atan2(u, v);
  const ragged = 1 + 0.16 * (noise(Math.cos(angle) * 1.7 + seed, Math.sin(angle) * 1.7, 90) - 0.5) + 0.05 * Math.sin(angle * 9 + seed);
  const t = Math.hypot(u, along) / (radius * ragged);
  if (t >= 1) return 0;
  const crest = 1 + 0.2 * (noise(v * 0.16 + seed, 1.5, 91) - 0.5);
  return height * crest * (1 - Math.sqrt(t * t + 0.012)) * smooth(t, 1, 0.9);
}

/** Soramontun suunnitelma: maaston muoto sekä kasojen, koneiden, esteiden, puiden ja valojen paikat. */
export function planQuarry(track) {
  const shape = shapeQuarry(track);
  const { samples, room, locate, surfaceAt, surfaceOf, ground, point } = shape;
  const count = samples.length;
  const random = createRandom(61);
  const index = (place) => Math.round(place * count) % count;
  const taken = [];
  const clear = (x, z, space) => taken.every((spot) => Math.abs(spot.x - x) > space + spot.space || Math.hypot(spot.x - x, spot.z - z) > space + spot.space);
  /** Mahtuuko paikka teiden väliin, kun vallin taakse jää vielä gap metriä. */
  const offRoad = (x, z, space, gap = 5) => !locate(x, z, space + gap + 9.8);

  // ---- Koneet ----
  taken.push({ x: GIANT.x + 6, z: GIANT.z, space: 16 }, { x: GIANT.x + 42, z: GIANT.z, space: 8 }, { x: GIANT.x - 26, z: GIANT.z, space: 12 });
  for (let x = BELT.from; x <= BELT.to; x += 8) taken.push({ x, z: BELT.z, space: 3.5 });
  const machines = MACHINES.filter(([, x, z, , space]) => offRoad(x, z, space * 0.7, 3)).map(([kind, x, z, turn, space]) => {
    const spot = { kind, x, z, turn, space, y: surfaceAt(x, z) - 0.06 };
    taken.push(spot);
    return spot;
  });

  // ---- Valomastot vallin takana ----
  const masts = MASTS.flatMap(([place, side]) => {
    const i = index(place);
    for (const shift of [0, 6, -6, 12, -12]) {
      const at = (i + shift + count) % count;
      const spot = roadside(samples[at], side, room.edgeAt(side, at) + 6);
      if (locate(spot.x, spot.z, room.edgeAt(side, at) + 5)) continue;
      const y = surfaceAt(spot.x, spot.z);
      if (Math.abs(y - samples[at].position.y) > 3 || !clear(spot.x, spot.z, 2)) continue;
      const mast = { ...spot, y: y - 0.05, i: at, side, space: 3 };
      taken.push(mast);
      return [mast];
    }
    return [];
  });

  // ---- Sorakasat teiden väleissä ja reunoilla, suurimmat ensin ----
  const heaps = [];
  const addHeap = (x, z, radius, long, turn, tone) => {
    const spots = long > 1 ? [-1, 0, 1].map((n) => [x + Math.sin(turn) * long * n, z + Math.cos(turn) * long * n]) : [[x, z]];
    if (!spots.every(([a, b]) => offRoad(a, b, radius * 0.94, 2.4) && clear(a, b, radius * 0.86))) return false;
    if (!spots.every(([a, b]) => b > FOOT.north + radius * 0.8 && b < FOOT.south + 4 && a > FOOT.west + radius * 0.8 && a < FOOT.east - radius * 0.8)) return false;
    const heap = { x, z, radius, long, turn, tone, y: Math.min(...spots.map(([a, b]) => ground.at(a, b))) - 0.15, height: radius * (0.56 + random() * 0.1), seed: heaps.length * 3.7 };
    heaps.push(heap);
    for (const [a, b] of spots) taken.push({ x: a, z: b, space: radius * 0.9, heap });
    return true;
  };
  const TONES = [0, 0.05, 0.75, 0.12, 0, 1, 0.3];
  for (const [radius, tries, most] of [[17, 1600, 5], [13, 1800, 8], [9.5, 2600, 18], [6.5, 3000, 26], [3.6, 2400, 34]]) {
    for (let n = 0, made = 0; n < tries && made < most; n++) {
      const [x, z] = [FOOT.west + random() * (FOOT.east - FOOT.west), FOOT.north + random() * (FOOT.south - FOOT.north)];
      const size = radius * (0.88 + random() * 0.24);
      if (addHeap(x, z, size, random() < 0.45 ? size * (0.5 + random()) : 0, Math.PI / 2 + (random() - 0.5) * 0.9, TONES[Math.floor(random() * TONES.length)])) made++;
    }
  }
  /** Kasojen korkeus maanpinnan päällä. */
  const heapAt = (x, z) => {
    let top = 0;
    for (const heap of heaps) {
      const dx = x - heap.x;
      const dz = z - heap.z;
      if (Math.abs(dx) > heap.radius + heap.long + 2 || Math.abs(dz) > heap.radius + heap.long + 2) continue;
      const [sin, cos] = [Math.sin(heap.turn), Math.cos(heap.turn)];
      const height = heapHeight(heap, dx * cos - dz * sin, dx * sin + dz * cos);
      if (height > 0) top = Math.max(top, heap.y + height - ground.at(x, z));
    }
    return top;
  };

  // ---- Kovat esteet vallien tilalla ----
  const barriers = [];
  const boulders = [];
  for (const [side, from, to, kind] of HARD) {
    const [first, last] = [index(from), index(to)];
    const metres = (last - first) * 1.2;
    if (kind === 'blocks') {
      for (let n = 0; n <= Math.floor(metres / BARRIER); n++) {
        const i = first + Math.round((n * BARRIER) / 1.2);
        barriers.push({ ...roadside(samples[i], side, room.edgeAt(side, i) + 0.36), y: samples[i].position.y, color: [0xffffff, 0xe6e0d4, 0xd8d2c6][n % 3] });
      }
    } else {
      for (let done = 0; done < metres;) {
        const size = 0.95 + random() * 0.75;
        const i = first + Math.round((done + size) / 1.2);
        const spot = roadside(samples[i], side, room.edgeAt(side, i) + size * 1.02);
        boulders.push({ ...spot, y: samples[i].position.y + size * 0.3, scale: size, turn: random() * 7, color: [0xffffff, 0xe8dfd0, 0xcfc9c0][Math.floor(random() * 3)] });
        done += size * 1.75;
      }
    }
  }

  // ---- Lohkareet, irtokivet ja vallin kivet ----
  const inBench = (i) => i > (RAMPS.up[1] - 0.04) * count && i < (RAMPS.down[0] + 0.03) * count;
  for (let n = 0; n < 900 && boulders.length < 330; n++) {
    const i = Math.floor((RAMPS.up[0] + 0.05 + random() * (RAMPS.down[1] - RAMPS.up[0] - 0.08)) * count);
    const side = random() < (inBench(i) ? 0.72 : 0.5) ? 1 : -1;
    const size = 0.45 + random() ** 2.4 * 2.6;
    const offset = room.edgeAt(side, i) + 3.2 + size + random() ** 1.5 * 17;
    const [x, z] = point(i, side, offset);
    if (locate(x, z, offset - 0.8) || !clear(x, z, size * 0.7)) continue;
    const y = surfaceAt(x, z);
    if (Math.abs(surfaceAt(x + 1, z) - y) + Math.abs(surfaceAt(x, z + 1) - y) > 1.6) continue;
    boulders.push({ x, y: y + size * 0.2, z, scale: size, turn: random() * 7, color: [0xffffff, 0xe8dfd0, 0xbfb9ae][Math.floor(random() * 3)], far: true });
    if (size > 1) taken.push({ x, z, space: size });
  }
  const stones = [];
  const dropStone = (x, z, size, y, dark = random()) => stones.push({ x, y: y + size * 0.25, z, scale: size, turn: random() * 7, color: dark < 0.4 ? 0xffffff : dark < 0.75 ? 0xe2d6c4 : 0xc2b8aa });
  for (let i = 0; i < count; i++) {
    for (const side of [-1, 1]) {
      // Kivet kasautuvat ryppäiksi valliin ja sen juurelle.
      const crowd = noise(i * 0.07, side * 3, 92);
      for (let k = 0; k < (crowd > 0.55 ? 6 : crowd > 0.4 ? 4 : 2); k++) {
        const beyond = -0.35 + random() ** 1.3 * 4.6;
        const size = beyond < 0.5 ? 0.05 + random() ** 3 * 0.12 : 0.06 + random() ** 3.6 * 0.46;
        const [x, z] = point(i + random(), side, room.edgeAt(side, i) + beyond);
        dropStone(x, z, size, surfaceOf(x, z).height);
      }
    }
  }
  // Seinämien juurelle vierineet kivet
  for (let n = 0; n < 1500; n++) {
    const along = random();
    const [x, z] = n % 3 === 0 ? [FOOT.east + 2 - random() ** 2 * 9, -80 + along * 250] : n % 3 === 1 ? [-405 + random() * 14, -110 + along * 260] : [-330 + along * 430, FOOT.north + 1 + random() ** 2 * 9];
    if (locate(x, z, 13) || !clear(x, z, 0)) continue;
    dropStone(x, z, 0.12 + random() ** 3 * 0.95, surfaceAt(x, z));
  }

  // ---- Reunamerkit: heijastinpaalut mutkien ulkoreunaan tiheämmin, muualle harvemmin, ja nuolet tiukkoihin mutkiin ----
  const markers = [];
  const bends = findCurves(samples);
  const near = (i, reach) => bends.find(({ index: at }) => Math.min(Math.abs(at - i), count - Math.abs(at - i)) < reach);
  const isHard = (side, i) => room.bankAt(side, i).depth < 2;
  for (let i = 0; i < count; i += MARKERS) {
    const bend = near(i, 14);
    for (const side of [-1, 1]) {
      if (!(bend && bend.way === -side) && (i / MARKERS) % 2) continue;
      if (isHard(side, i)) continue;
      const spot = roadside(samples[i], side, room.edgeAt(side, i) + 1.5);
      markers.push({ ...spot, y: surfaceOf(spot.x, spot.z).height - 0.1, side });
    }
  }
  const signs = [];
  let previous = -99;
  for (const { index: i, way } of bends) {
    if (i - previous < 13 || isHard(-way, i)) continue;
    previous = i;
    const { tangent, position } = samples[i];
    const spot = roadside(samples[i], -way, room.edgeAt(-way, i) + 2.1);
    signs.push({ ...spot, ground: position.y - 0.2, y: position.y + 1.75, size: 0.95, image: way < 0 ? SIGNS.left : SIGNS.right, turn: Math.atan2(-tangent.x, -tangent.z) });
  }

  // ---- Metsä, pensaat ja ruoho ----
  const trees = [];
  const [tufts, bushes] = [[], []];
  const steep = (x, z, y) => Math.max(Math.abs(surfaceAt(x + 1, z) - y), Math.abs(surfaceAt(x, z + 1) - y));
  const plantTree = (x, z, low, high) => {
    const near = locate(x, z, 60);
    const beyond = near ? near.distance - room.edgeAt(1, near.index) : 60;
    if (beyond < 5.5 || !clear(x, z, 0.6)) return false;
    const { height: y, turf } = surfaceOf(x, z);
    if (turf < 0.62 || steep(x, z, y) > 0.75) return false;
    trees.push({ x, y: y - 0.12, z, height: (low + random() * (high - low)) * (beyond < 9 ? 0.6 : 1), turn: random() * 7, shade: random(), beyond, wide: 0.85 + random() * 0.4 });
    return true;
  };
  for (let n = 0; n < 9000 && trees.length < 640; n++) {
    const i = Math.floor((RAMPS.up[0] + 0.06 + random() * (RAMPS.down[1] - RAMPS.up[0] - 0.08)) * count);
    const [x, z] = point(i, 1, room.edgeAt(1, i) + 5.5 + random() ** 1.2 * 34);
    plantTree(x, z, 8, 17);
  }
  for (let n = 0; n < 26000 && trees.length < TREES; n++) {
    // Harjanteet kauempana: metsän reuna näkyy montun pohjalle joka puolella.
    const pick = random();
    const [x, z] = pick < 0.42 ? [-460 + random() * 630, -262 + random() * 90] : pick < 0.6 ? [147 + random() ** 1.4 * 32, -250 + random() * 480] : pick < 0.76 ? [-452 - random() ** 1.4 * 27, -250 + random() * 480] : [-470 + random() * 640, 200 + random() ** 1.5 * 45];
    plantTree(x, z, 9, 18);
  }
  const grow = (list, x, z, low, more) => {
    const { height: y, turf } = surfaceOf(x, z);
    if (turf < 0.3 + random() * 0.4 || steep(x, z, y) > 0.8 || !clear(x, z, 0.2)) return;
    list.push({ x, y: y - 0.07, z, height: low + random() ** 2 * more, turn: random() * 7, shade: random() });
  };
  for (let n = 0; n < 60000 && (tufts.length < TUFTS || bushes.length < BUSHES); n++) {
    const i = Math.floor((RAMPS.up[0] + 0.04 + random() * (RAMPS.down[1] - RAMPS.up[0] - 0.05)) * count);
    const side = random() < 0.68 ? 1 : -1;
    const bush = n % 7 === 0;
    const offset = room.edgeAt(side, i) + (bush ? 4.4 : 2.1) + random() ** 1.6 * (bush ? 22 : 15);
    const [x, z] = point(i, side, offset);
    if (locate(x, z, offset - 0.5)) continue;
    if (bush && bushes.length < BUSHES) grow(bushes, x, z, 0.7, 1.5);
    else if (!bush && tufts.length < TUFTS) grow(tufts, x, z, 0.32, 0.6);
  }
  // Sitkeitä heinätuppoja myös pohjan valleilla
  for (let i = 0; i < count; i += 1) {
    if (inBench(i) || noise(i * 0.05, 7, 93) < 0.56) continue;
    const side = random() < 0.5 ? 1 : -1;
    const [x, z] = point(i + random(), side, room.edgeAt(side, i) + 2.6 + random() * 2.2);
    tufts.push({ x, y: surfaceOf(x, z).height - 0.06, z, height: 0.3 + random() * 0.4, turn: random() * 7, shade: 0.6 + random() * 0.4 });
  }
  return { shape, machines, masts, heaps, heapAt, barriers, boulders, stones, markers, signs, trees, tufts, bushes };
}
