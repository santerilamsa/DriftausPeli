import { COAST_EDGE } from './coastRoom.js';
import { KNOLLS, REACH, VILLAGE, shapeCoast } from './coastShape.js';
import { SIGNS } from './mountainModels.js';
import { findRuns } from './mountainPlan.js';
import { roadside } from './props.js';
import { createRandom } from './random.js';
import { findBends } from './roadsigns.js';
import { findTurns } from './turns.js';

/**
 * Reunojen rakenteet: [mistä osuudesta alkaen, laji]. Kalliossa (rock) reunana on kallion juuri.
 * rail on puutolppainen kaide, wall matala luonnonkivimuuri, gabion kivikorimuuri ja fence kylän valkoinen lauta-aita.
 */
const EDGES = {
  '-1': [[0, 'rock'], [0.27, 'wall'], [0.31, 'fence'], [0.352, 'wall'], [0.395, 'fence'], [0.44, 'rail'], [0.522, 'wall'], [0.576, 'rock'], [0.69, 'rail'], [0.735, 'wall'], [0.79, 'rail'], [0.862, 'wall'], [0.9, 'rail'], [0.925, 'wall'], [0.974, 'rock']],
  1: [[0, 'rail'], [0.06, 'wall'], [0.1, 'rail'], [0.162, 'wall'], [0.196, 'rail'], [0.262, 'wall'], [0.3, 'fence'], [0.338, 'rail'], [0.41, 'fence'], [0.45, 'gabion'], [0.522, 'rail'], [0.594, 'gabion'], [0.708, 'rock'], [0.972, 'rail']],
};
const LAMP_GAP = 31; // näytepisteitä katuvalojen välissä
const TUFTS = 5200;
const BUSHES = 1500;
const TREES = 260;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Suorakulmioiden keskinäinen väljyys arvioituna ympyröillä. */
const clear = (spots, x, z, room) => spots.every((spot) => Math.hypot(spot.x - x, spot.z - z) > room + spot.room);

/** Rantatien suunnitelma: maaston muoto sekä reunojen, lamppujen, kylän, veneiden, kivien ja kasvien paikat. */
export function planCoast(track) {
  const shape = shapeCoast(track);
  const { samples, crags, locate, inland, surfaceAt, ground, point } = shape;
  const count = samples.length;
  const random = createRandom(60);
  const index = (place) => Math.round(place * count) % count;

  const edges = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => EDGES[side].findLast(([from]) => i >= from * count)[1])]));
  const runsOf = (kind) => [-1, 1].flatMap((side) => findRuns(count, side, (i) => edges[side][i] === kind));
  const runs = Object.fromEntries(['rail', 'wall', 'gabion', 'fence', 'rock'].map((kind) => [kind, runsOf(kind)]));

  // Lamput ovat kaiteen puolella, ja kallion juurella vain, jos toisella puolella on kylä.
  const lamps = [];
  const total = Math.round(count / LAMP_GAP);
  for (let n = 0; n < total; n++) {
    const i = Math.round(((n + 0.3) * count) / total) % count;
    lamps.push({ i, side: edges[1][i] === 'rock' ? -1 : edges[-1][i] === 'rock' ? 1 : n % 2 ? 1 : -1, inside: false });
  }

  const signs = [];
  const addSign = (i, side, image, height, size) => {
    const { tangent, position } = samples[i];
    signs.push({ ...roadside(samples[i], side, COAST_EDGE + 0.42), ground: position.y - 0.3, y: position.y + height, size, image, turn: Math.atan2(-tangent.x, -tangent.z) });
  };
  let previous = -99;
  for (const { index: i, way } of findBends(samples)) {
    if (i - previous < 8) continue;
    previous = i;
    addSign(i, -way, way < 0 ? SIGNS.left : SIGNS.right, 1.3, 0.8);
  }
  const tight = findTurns(track).turns.filter(({ angle }) => angle > 1.1);
  tight.forEach(({ from, to, way }, i) => {
    if (tight[i + 1]?.way !== way || tight[i + 1].from - to > 24) return;
    addSign((from + count - 40) % count, 1, way < 0 ? SIGNS.hairpinLeft : SIGNS.hairpinRight, 2.1, 0.95);
  });
  for (const [place, image] of [[0.012, SIGNS.rocks], [0.115, SIGNS.winding], [0.545, SIGNS.steep], [0.715, SIGNS.rocks], [0.852, SIGNS.steep]]) addSign(index(place), 1, image, 2.1, 0.95);

  // ---- Kylä ----
  const taken = [];
  const church = { x: KNOLLS[0][0], z: KNOLLS[0][1], room: 13, turn: 0.35 };
  const lighthouse = { x: KNOLLS[1][0], z: KNOLLS[1][1], room: 7, turn: 0 };
  for (const spot of [church, lighthouse]) {
    spot.y = surfaceAt(spot.x, spot.z) - 0.3;
    taken.push(spot);
  }
  const houses = [];
  /** Talon paikka, jos maa on tasaista eikä tie tai toinen talo ole tiellä. */
  const settle = (x, z, turn, kind, room, clearance) => {
    if (!clear(taken, x, z, room) || locate(x, z, clearance)) return false;
    const heights = [-1, 1].flatMap((a) => [-1, 1].map((b) => surfaceAt(x + a * room * 0.6, z + b * room * 0.6)));
    const [low, high] = [Math.min(...heights), Math.max(...heights)];
    if (high - low > 2.4 || low < 1.6) return false;
    const spot = { x, z, y: high - 0.05, turn, kind, room };
    taken.push(spot);
    houses.push(spot);
    return true;
  };
  const KINDS = ['red', 'white', 'red', 'long', 'ochre', 'red', 'white', 'long'];
  const [first, last] = VILLAGE.map(index);
  // Ensin talot kylätien varteen, sitten niiden taakse.
  for (let i = first; i < last; i += 9) {
    for (const side of [-1, 1]) {
      for (const offset of [17, 18.5, 20, 22]) {
        const spot = roadside(samples[i], side, offset);
        if (settle(spot.x, spot.z, spot.turn + (random() - 0.5) * 0.16, KINDS[houses.length % KINDS.length], 7.4, 15.4)) break;
      }
    }
  }
  for (let n = 0; n < 900 && houses.length < 62; n++) {
    const [x, z] = [-664 + random() * 268, -206 + random() * 230];
    if (inland(x, z) < 11) continue;
    const near = locate(x, z, 90);
    if (!near) continue;
    settle(x, z, roadside(samples[near.index], 1, 0).turn + Math.floor(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.3, KINDS[Math.floor(random() * KINDS.length)], 7.8, 17);
  }

  /** Ulospäin merelle osoittava suunta rannalla. */
  const seaward = (x, z) => {
    const [gx, gz] = [inland(x + 4, z) - inland(x - 4, z), inland(x, z + 4) - inland(x, z - 4)];
    const size = Math.hypot(gx, gz) || 1;
    return [-gx / size, -gz / size];
  };
  // Paalumökit ja laiturit rantaviivassa: kylän itäranta on satama, länsi- ja pohjoisranta kallioisempi.
  const cabins = [];
  const piers = [];
  const boats = [];
  const shoreline = [[-372, -36, 1], [-388, -62, 1], [-404, -88, 1], [-417, -110, 1], [-424, -136, 1], [-440, -164, 1], [-506, -180, 0], [-560, -156, 0], [-606, -154, 0], [-646, -120, 0], [-664, -74, 0]];
  shoreline.forEach(([sx, sz, harbour], n) => {
    for (const shift of harbour ? [-7, 7] : [0]) {
      // Haetaan kohta, jossa maa laskee veteen.
      let [x, z] = [sx, sz];
      let [ox, oz] = seaward(x, z);
      [x, z] = [x - oz * shift, z + ox * shift];
      for (let step = 0; step < 24; step++) {
        const s = inland(x, z);
        if (Math.abs(s - 2.5) < 0.6) break;
        [ox, oz] = seaward(x, z);
        [x, z] = [x + ox * clamp(s - 2.5, -3, 3) * 0.7, z + oz * clamp(s - 2.5, -3, 3) * 0.7];
      }
      if (locate(x, z, 17) || !clear(taken, x, z, 5.4)) continue;
      const turn = Math.atan2(-oz, ox); // paikallinen +x osoittaa merelle
      const spot = { x, z, y: 2.5, turn, room: 5.4, kind: (n + (shift > 0 ? 1 : 0)) % 4 === 3 ? 'cabinWhite' : 'cabin' };
      taken.push(spot);
      cabins.push(spot);
      if (!harbour && n % 2) continue;
      if (shift > 0) continue;
      const long = harbour ? 24 : 14;
      piers.push({ x: x + ox * (long / 2 + 3) - oz * 5, z: z + oz * (long / 2 + 3) + ox * 5, y: 0, turn, long });
      for (const [along, side] of [[0.45, 1], [0.95, -1], [1.1, 1]].slice(0, harbour ? 3 : 1)) {
        const [out, across] = [3 + long * along * 0.8, 5 + side * 2.6];
        boats.push({ x: x + ox * out - oz * across, z: z + oz * out + ox * across, y: 0, turn: turn + (random() - 0.5) * 0.25, kind: boats.length % 3 === 1 ? 'fisher' : 'rowboat' });
      }
    }
  });
  // Kalastusveneitä ankkurissa lahdella
  for (const [x, z, turn] of [[-352, -64, 0.6], [-322, -92, 2.4], [-372, -128, 1.2], [-296, -118, 3.3], [-410, -176, 0.2], [-226, -128, 2.9]]) boats.push({ x, z, y: 0, turn, kind: 'fisher' });

  // ---- Kivet: rantakivikkoa, kallion juurelle pudonneita lohkareita ja maakiviä ----
  const stones = [];
  const addStone = (x, z, size, sink, i = -1) => stones.push({ x, y: surfaceAt(x, z) - size * sink, z, index: i, scale: size, turn: random() * 7, color: [0xffffff, 0xe2d8c8, 0xb9b4aa][Math.floor(random() * 3)] });
  for (let n = 0; n < 5200; n++) {
    const [x, z] = [-700 + random() * 850, -225 + random() * 250];
    const s = inland(x, z);
    if (s < -7 || s > 7 || locate(x, z, 14) || random() > 1 - Math.abs(s) / 8) continue;
    const size = 0.25 + random() ** 3 * 1.7;
    if (clear(taken, x, z, 0)) addStone(x, z, size, 0.3);
  }
  for (const { side, first: from, length } of runs.rock) {
    for (let n = 2; n < length - 2; n++) {
      const i = (from + n) % count;
      if (Math.sin(i * 0.31) + Math.sin(i * 0.11 + side) < -0.4) continue;
      for (let k = 0; k < 2; k++) {
        const size = 0.09 + random() ** 3 * 0.42;
        const [x, z] = point(i, side, COAST_EDGE + 0.12 + size * 0.9 + random() * 0.3);
        addStone(x, z, size, 0.25, i);
      }
    }
  }

  // ---- Kasvit ----
  const tufts = [];
  const bushes = [];
  const trees = [];
  const grow = (list, x, z, low, more, y = surfaceAt(x, z)) => {
    if (y > 1.4 && clear(taken, x, z, 0.5)) list.push({ x, z, y: y - 0.08, height: low + random() ** 2 * more, turn: random() * 7, shade: random() });
  };
  for (let n = 0; n < TUFTS + BUSHES; n++) {
    const i = Math.floor(random() * count);
    const side = random() < 0.5 ? -1 : 1;
    const bush = n >= TUFTS;
    const offset = COAST_EDGE + (bush ? 2.4 : 0.55) + random() ** 1.7 * (bush ? 34 : 15);
    const [x, z] = point(i, side, offset);
    const near = locate(x, z, offset - 0.6);
    if (near) continue;
    // Jyrkässä kalliossa kasvaa vain hyllyillä.
    const y = surfaceAt(x, z);
    if (Math.max(Math.abs(surfaceAt(x + 0.8, z) - y), Math.abs(surfaceAt(x, z + 0.8) - y)) > (bush ? 0.75 : 0.95)) continue;
    if (bush) grow(bushes, x, z, 0.9, 1.7, y);
    else grow(tufts, x, z, 0.4, 0.8, y);
  }
  for (let n = 0; n < 4000 && trees.length < TREES; n++) {
    const [x, z] = [-690 + random() * 860, -190 + random() * 430];
    const near = locate(x, z, REACH + 60);
    if (!near || near.distance < 17 || inland(x, z) < 16) continue;
    // Merinäkymä jää auki: ylätien alapuolella puita on vain rinteen alaosassa.
    if (samples[near.index].position.y - ground.at(x, z) < 9 && z < samples[near.index].position.z && near.index > 0.66 * count) continue;
    if (Math.sin(x * 0.031) * Math.sin(z * 0.043 + 1) < 0.12) continue;
    grow(trees, x, z, 4.2, 5);
  }

  return { shape, edges, runs, lamps, signs, church, lighthouse, houses, cabins, piers, boats, stones, tufts, bushes, trees };
}
