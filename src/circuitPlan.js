import { overlaps } from './city.js';
import { distanceToRoad } from './proximity.js';
import { isOffRoad, roadside } from './props.js';
import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';

const HALF = ROAD_WIDTH / 2;
const CORNER = 105; // tätä pienemmän kaarresäteen kohta on mutka (m)
const SLOW = 62; // hitaan mutkan ulkopuolella on soraa, nopean asfalttia
const LINE_STEP = 6; // ajolinjan laskentapisteiden väli näytepisteinä
const LINE_ROOM = HALF - 1.3; // ajolinja pysyy näin lähellä keskilinjaa
const TREE_ROOM = 25; // puut kasvavat vähintään näin kaukana tiestä
const TREES = 460;
const STAND_CORNERS = 5; // näin monen hitaimman mutkan ulkopuolella on katsomo

export const WALL = EDGE_OFFSET + 0.08; // betonimuurin etupinta
export const TYRE_WALL = EDGE_OFFSET + 1.25; // muurin etupinta rengasvallin takana
export const PIT_SIDE = -1;
const PIT = { first: -112, last: 100, merge: 30 }; // varikkosuora ja sen liittymät näytepisteinä lähtöpaikasta
export const PIT_LANE = [13.6, 20.6];

/** Mutkat: { first, last, way, radius }, way on 1 oikealle ja -1 vasemmalle. */
export function findCorners(samples) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const corners = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = [samples[(i + count - 5) % count].tangent, samples[(i + 5) % count].tangent];
    const turn = a.x * b.z - a.z * b.x;
    const radius = (10 * spacing) / Math.max(Math.abs(turn), 1e-6);
    if (radius > CORNER) continue;
    const way = Math.sign(turn);
    const last = corners.at(-1);
    if (last && last.way === way && i - last.last < 14) {
      last.last = i;
      last.radius = Math.min(last.radius, radius);
    } else corners.push({ first: i, last: i, way, radius });
  }
  return corners.filter(({ first, last }) => last - first > 8);
}

/**
 * Ajolinja: sivusiirtymä keskilinjasta joka näytepisteessä. Linja oikaisee mutkat eli sen kaarevuus on
 * mahdollisimman pieni tien reunojen sisällä.
 */
export function findRacingLine(samples) {
  const count = Math.round(samples.length / LINE_STEP);
  const nodes = Array.from({ length: count }, (_, i) => samples[Math.round((i / count) * samples.length) % samples.length]);
  const offsets = new Float64Array(count);
  const line = [new Float64Array(count), new Float64Array(count)];
  nodes.forEach(({ position }, i) => [line[0][i], line[1][i]] = [position.x, position.z]);
  for (let round = 0; round < 500; round++) {
    for (let i = 0; i < count; i++) {
      const { position, right } = nodes[i];
      const [a, b, c, d] = [(i + count - 2) % count, (i + count - 1) % count, (i + 1) % count, (i + 2) % count];
      const push = (way) => way[a] - 4 * way[b] + 6 * way[i] - 4 * way[c] + way[d];
      const wanted = offsets[i] - (push(line[0]) * right.x + push(line[1]) * right.z) / 6;
      offsets[i] = Math.min(Math.max(wanted, -LINE_ROOM), LINE_ROOM);
      line[0][i] = position.x + right.x * offsets[i];
      line[1][i] = position.z + right.z * offsets[i];
    }
  }
  return samples.map((_, i) => {
    const at = (i / samples.length) * count;
    const [first, t] = [Math.floor(at), at - Math.floor(at)];
    return offsets[first] * (1 - t) + offsets[(first + 1) % count] * t;
  });
}

const smooth = (t) => {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
};

/** Varikkokaistan reunat [sisä, ulko] kohdassa i lähtöpaikasta, tai null kun kaistaa ei ole. Päissä kaista yhtyy rataan. */
export function pitLaneAt(i) {
  const beyond = Math.max(PIT.first - i, i - PIT.last, 0);
  if (beyond > PIT.merge) return null;
  const inner = PIT_LANE[0] + (HALF - PIT_LANE[0]) * smooth(beyond / (PIT.merge * 0.65));
  return [inner, PIT_LANE[1] + (HALF - PIT_LANE[1]) * smooth(beyond / PIT.merge)];
}
export const PIT_RANGE = [PIT.first - PIT.merge, PIT.last + PIT.merge];

/** Reunakivet, turva-alueet, muurit ja kaikki radan varren esineet. Laskennassa ei tarvita grafiikkaa. */
export function planCircuit(samples, random) {
  const count = samples.length;
  const at = (i) => samples[((i % count) + count) % count];
  const corners = findCorners(samples);

  // Reunakivi on mutkan sisäreunassa sekä ulkoreunassa sisään tultaessa ja ulos mentäessä.
  const kerbs = corners.flatMap(({ first, last, way }) => [
    { side: way, first: first - 2, last: last + 3 },
    { side: -way, first: first - 16, last: first + 5 },
    { side: -way, first: last - 7, last: last + 18 },
  ]);

  const runoff = { [-1]: new Array(count).fill(null), 1: new Array(count).fill(null) };
  for (const { first, last, way, radius } of corners) {
    for (let i = first - 10; i <= last + 20; i++) runoff[-way][(i + count) % count] = radius < SLOW ? 'gravel' : 'tarmac';
  }
  /** Muurin etupinnan etäisyys keskilinjasta. Rengasvallin kohdalla muuri on kauempana. */
  const wallAt = (side, i) => {
    let sum = 0;
    for (let j = -2; j <= 2; j++) sum += runoff[side][(i + j + count) % count] ? TYRE_WALL : WALL;
    return sum / 5;
  };
  /** Varikon liittymä katkaisee muurin. Aukot on suljettu muovisilla ajoesteillä. */
  const isGate = (side, i) => {
    const lane = side === PIT_SIDE && pitLaneAt(i > count / 2 ? i - count : i);
    return Boolean(lane) && lane[0] < WALL + 0.4 && lane[1] > WALL;
  };

  const taken = [];
  const isNear = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < (a.width + a.depth + b.width + b.depth) / 2;
  /** Varaa paikan, jos se on irti ajettavasta alueesta ja muista esineistä. offset on esineen keskikohta. */
  const put = (list, i, side, offset, [width, length], { extra = 0, clearance = EDGE_OFFSET + 1.7, ...rest } = {}) => {
    const spot = roadside(at(i), side, offset);
    spot.turn += extra;
    const area = { x: spot.x, z: spot.z, width, depth: length, angle: spot.turn };
    if (!isOffRoad(samples, spot, width, length, clearance) || taken.some((other) => isNear(area, other) && overlaps(area, other))) return false;
    taken.push(area);
    list.push({ ...spot, ...rest, size: [width, length], index: ((i % count) + count) % count, side });
    return true;
  };

  const pits = [];
  for (let n = 0; n < 15; n++) put(pits, -84 + n * 10, PIT_SIDE, 34, [12.6, 11.9]);
  const tower = [];
  put(tower, 72, PIT_SIDE, 34, [10, 10]);

  const pitWall = [];
  for (let n = 0; n < 9; n++) put(pitWall, -88 + n * 21, PIT_SIDE, 12.1, [1.9, 5], { clearance: WALL + 0.4 });

  // Pääkatsomo on varikkoa vastapäätä, pienemmät mutkien ulkopuolella.
  const stands = [];
  const stand = (from, to, side, offset) => {
    for (let i = from, last = null; i <= to; i++) {
      const { x, z } = roadside(at(i), side, offset);
      if (last && Math.hypot(x - last.x, z - last.z) < 16.1) continue;
      if (put(stands, i, side, offset, [9.4, 15.8])) last = { x, z };
    }
  };
  stand(-118, 118, 1, 21);
  const slowest = [...corners].sort((a, b) => a.radius - b.radius).slice(0, STAND_CORNERS);
  for (const { first, last, way } of slowest) stand(first + 6, Math.min(last + 6, first + 70), -way, 23);

  const posts = [];
  const billboards = [];
  const bridges = [];
  const brakeBoards = [];
  for (const { first, last, way, radius } of corners) {
    if (radius < 58) {
      [50, 100, 150].forEach((metres, image) => put(brakeBoards, first - Math.round(metres / 1.2), -way, 12.6, [0.3, 1.2], { image, clearance: EDGE_OFFSET + 1.3 }));
    }
    put(posts, first - 9, -way, 14.6, [2.2, 2.2]);
    put(posts, last + 24, way, 14.6, [2.2, 2.2]);
  }
  for (let i = 1010; i < 1060 && !bridges.length; i += 4) put(bridges, i, 1, 14, [2.6, 3]);
  for (let i = 150, side = 1; i < count - 150; i += 34, side = -side) {
    for (const way of [side, -side]) {
      // Taulu ei saa peittää katsomon näkymää.
      const { x, z } = roadside(at(i), way, 17);
      if (stands.every((other) => Math.hypot(other.x - x, other.z - z) > 17) && put(billboards, i, way, 17, [1.2, 12.4])) break;
    }
  }
  const spares = { transporter: [], tent: [], van: [], sedan: [], hatch: [] };
  for (let n = 0; n < 9; n++) put(spares.transporter, -92 + n * 19, PIT_SIDE, 50, [16.5, 3], { extra: Math.PI / 2 });
  for (let n = 0; n < 9; n++) put(spares.tent, -84 + n * 19, PIT_SIDE, 48, [6.4, 6.4]);
  for (let n = 0; n < 24; n++) put(spares[random() < 0.5 ? 'van' : 'sedan'], -100 + n * 8, PIT_SIDE, 62 + (n % 2), [5, 2.1], { extra: Math.PI / 2 });
  for (let n = 0; n < 15; n++) if (random() < 0.62) put(spares[random() < 0.6 ? 'sedan' : 'hatch'], -84 + n * 10 + 2, PIT_SIDE, 24.6, [2.1, 4.8], { extra: Math.PI + (random() - 0.5) * 0.3 });
  // Huoltoteiden varrella on kalustoa myös kaukana varikosta.
  for (let i = 170; i < count - 170; i += 46) put(spares[random() < 0.5 ? 'van' : 'tent'], i, random() < 0.5 ? -1 : 1, 21 + random() * 3, [6.4, 6.4]);

  const trees = [];
  const box = samples.reduce((b, { position: { x, z } }) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  for (let tries = 0; trees.length < TREES && tries < 6000; tries++) {
    const x = box[0] - 120 + random() * (box[1] - box[0] + 240);
    const z = box[2] - 120 + random() * (box[3] - box[2] + 240);
    if (distanceToRoad(samples, x, z, TREE_ROOM) < TREE_ROOM || (x > -78 && x < 45 && z > -170 && z < 170)) continue;
    if (taken.some((other) => Math.hypot(other.x - x, other.z - z) < Math.max(other.width, other.depth) / 2 + 4)) continue;
    trees.push({ x, z });
  }
  return { corners, kerbs, runoff, wallAt, isGate, pits, tower, pitWall, stands, posts, billboards, bridges, brakeBoards, spares, trees };
}
