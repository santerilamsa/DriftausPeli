import { roundCorners } from './corners.js';
import { zoneOf } from './parkingRoom.js';

/** Kattokannen korkeus hallin lattiasta (m). */
export const DECK = 5.2;
/** Hallin katon alapinta ja kattopalkkien alareunat (m). */
export const CEILING = 4.3;
export const BEAMS = { across: 3.55, along: 3.8 };
/** Katu on kaukana alhaalla: halli on talon toiseksi ylin kerros. */
export const STREET = -17;

/**
 * Keskilinja: hallin mutkittelu lännessä, kaartuva ramppi pohjoisseinän ulkopuolella, katto idässä ja ramppi alas.
 * Halli ja ajettava katto ovat saman talon eri päissä, joten rata ei kulje itsensä yli. Kattokansi jatkuu myös hallin päälle.
 */
export const PARKING_POINTS = roundCorners([
  [-28, 50], [-136, 50, 18], [-136, 16, 16], [-38, 16, 16], [-38, -18, 16], [-136, -18, 16], [-136, -51, 16], // hallin mutkat
  [-26, -51, 17], [-26, -114, 24], [24, -114, 24], // ramppi ylös
  [24, 8, 30], [86, 8, 29], [86, -50, 27], [232, -50, 48], [232, 50, 50], // katto
]);
/** Taitekohdat [osuus kierroksesta, korkeus]. Ne ovat ramppien kohdalla, joten halli ja katto ovat täysin tasaisia. */
export const PARKING_PROFILE = [[0.4088, 0], [0.4706, DECK], [0.8982, DECK], [0.9579, 0]];
export const PARKING_EASING = 8; // rampin taitteiden pyöristys (m)

/** Talon ulkomitat ylhäältä katsottuna. Halli on länsipäässä, ja sen itäseinä on x = hall. */
export const BUILDING = { left: -158, right: 252, top: -74, bottom: 70, hall: 4 };
/** Kattokannen aukko, jossa ramppi laskee halliin. */
export const SLOT = { left: BUILDING.hall, right: 114, top: 42, bottom: 58 };
/** Pohjoisseinän aukko, josta ramppi lähtee ylös, ja kohta, jossa se tulee katolle: keskikohta ja puolikas leveys. */
export const GATES = { up: { x: -26, half: 7.9 }, deck: { x: 24, half: 7.9 } };

/** Kattopalkkien ja pylväsrivien paikat. */
export const BAYS = { x: [-147, -136, -126, -116.4, -106.9, -97.3, -87.8, -78.2, -68.7, -59.1, -49.6, -38, -26.6, -17.6, -8.6], z: [-61.6, -42, -27, -9, 7, 25, 41, 60.2] };
/** Parkkirivit: [z, keulan suunta]. Autot seisovat riveissä 2,6 metrin välein. */
const ROWS = [[66.6, 1], [37.2, -1], [28.8, 1], [3.2, -1], [-5.2, 1], [-30.8, -1], [-38.2, 1], [-68.4, -1]];
const ROOF_ROWS = [[-6, 1], [2.6, -1], [22, 1]];
const BAY = 2.6;
const PAINTS = [0x8d9196, 0x24272c, 0x5c2320, 0x263a56, 0xb9b8b2, 0x33463c, 0x4c5056, 0x6f5a35, 0x9aa1a8];
const FACE = 0.06; // näkyvä reuna on näin kaukana ajettavan alueen takana (m)

export const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const turnTo = (x, z) => Math.atan2(-z, x); // kierto, jolla esineen +x osoittaa suuntaan (x, z)

/** Radan reuna murtoviivana: jokaisella kohdalla on paikka, matka alusta, suunta radalle ja näytepiste. */
export function traceEdge({ samples, room }, side, beyond = 0) {
  let length = 0;
  const line = samples.map(({ position, right }, i) => {
    const offset = side * (room.edgeAt(side, i) + beyond);
    const { x: nx, z: nz } = room.wallNormal(side, i);
    return { i, x: position.x + right.x * offset, y: position.y, z: position.z + right.z * offset, nx, nz, along: 0 };
  });
  line.forEach((point, i) => {
    if (i) length += Math.hypot(point.x - line[i - 1].x, point.z - line[i - 1].z);
    point.along = length;
  });
  const total = length + Math.hypot(line[0].x - line.at(-1).x, line[0].z - line.at(-1).z);
  let cursor = 0;
  return {
    line,
    total,
    /** Kohta matkalla along. Kutsut etenevät kasvavassa järjestyksessä. */
    at(along) {
      if (line[cursor].along > along) cursor = 0;
      while (cursor < line.length - 1 && line[cursor + 1].along <= along) cursor++;
      const [a, b] = [line[cursor], line[(cursor + 1) % line.length]];
      const t = (along - a.along) / ((cursor === line.length - 1 ? total : b.along) - a.along);
      const mix = (key) => a[key] + (b[key] - a[key]) * t;
      const [nx, nz] = [mix('nx'), mix('nz')];
      const size = Math.hypot(nx, nz);
      return { i: a.i, x: mix('x'), y: mix('y'), z: mix('z'), nx: nx / size, nz: nz / size };
    },
  };
}

/** Reunaesineet: leveys reunaa pitkin, syvyys ja kuinka pitkä samanlainen jakso on (m). */
const EDGE_ITEMS = {
  jersey: { pitch: 3.06, depth: 0.62, run: [9, 12] },
  tyres: { pitch: 0.9, depth: 0.86, run: [5, 6] },
  fence: { pitch: 2.32, depth: 0.1, run: [9, 12] },
};

/** Reunat hallissa ja katolla: betoniporsaita, rengaspinoja ja mellakka-aitoja jaksoina. Rampeilla on yhtenäinen kaide. */
function placeEdges(track, random) {
  const count = track.samples.length;
  const items = { jersey: [], tyres: [], fence: [] };
  const bends = track.samples.map((_, i) => {
    const [a, b] = [track.samples[(i + count - 6) % count].tangent, track.samples[(i + 6) % count].tangent];
    return a.x * b.z - a.z * b.x;
  });
  for (const side of [-1, 1]) {
    const edge = traceEdge(track, side, FACE);
    let kind = 'jersey';
    let left = 0;
    let number = 0;
    for (let along = 0; along < edge.total - 0.4;) {
      const spot = edge.at(along);
      const zone = zoneOf(spot.i / count);
      if (zone === 'up' || zone === 'down') {
        along += 0.5;
        left = 0;
        continue;
      }
      if (left <= 0) {
        // Mutkan sisäkulmassa on renkaita, ulkoreunalla enimmäkseen betonia. Mellakka-aitoja on vain hallissa.
        const bend = bends[spot.i] * side;
        const dice = random();
        if (bend > 0.25) kind = dice < 0.75 ? 'tyres' : 'jersey';
        else if (bend < -0.25) kind = dice < 0.62 ? 'jersey' : 'tyres';
        else kind = zone === 'hall' ? (dice < 0.5 ? 'fence' : dice < 0.8 ? 'jersey' : 'tyres') : (dice < 0.72 ? 'jersey' : 'tyres');
        const [least, more] = EDGE_ITEMS[kind].run;
        left = least + random() * more;
      }
      const { pitch, depth } = EDGE_ITEMS[kind];
      const middle = edge.at(Math.min(along + pitch / 2, edge.total - 0.01));
      const end = zoneOf(edge.at(Math.min(along + pitch, edge.total - 0.01)).i / count);
      along += pitch;
      left -= pitch;
      if (end !== zone) continue;
      const wobble = kind === 'tyres' ? (random() - 0.5) * 0.05 : (random() - 0.5) * 0.02;
      items[kind].push({
        x: middle.x - middle.nx * (depth / 2 + Math.abs(wobble)),
        y: middle.y,
        z: middle.z - middle.nz * (depth / 2 + Math.abs(wobble)),
        turn: turnTo(middle.nx, middle.nz) + wobble,
        zone,
        side,
        // Katolla joka toinen porsas on punainen, mutta maali on kulunut eri tahtiin.
        color: kind === 'jersey' ? (zone === 'deck' ? [0xb8402e, 0xd9d6cd][number++ % 2] : [0xa9a69e, 0xbdb9ae, 0x98968f][Math.floor(random() * 3)]) : 0xffffff,
        seed: random(),
      });
    }
  }
  return items;
}

/** Etäisyydet rataan: gapAt kertoo, kuinka kaukana piste on lähimmästä ajettavasta reunasta (m, radalla negatiivinen). */
function createClearance({ samples, room }) {
  const reach = samples.map((_, i) => Math.max(room.edgeAt(-1, i), room.edgeAt(1, i)));
  return {
    gapAt(x, z) {
      let gap = Infinity;
      samples.forEach(({ position, right }, i) => {
        const [dx, dz] = [x - position.x, z - position.z];
        const distance = Math.hypot(dx, dz);
        if (distance - reach[i] >= gap) return;
        gap = Math.min(gap, distance - room.edgeAt(dx * right.x + dz * right.z < 0 ? -1 : 1, i));
      });
      return gap;
    },
  };
}

const inSlot = (x, z, room = 0) => x > SLOT.left - room && x < SLOT.right + room && z > SLOT.top - room && z < SLOT.bottom + room;

/** Hallin loisteputket ja katon lamput: { x, y, z, turn, warm, power }. Putkia on harvassa, joten nurkat jäävät hämäriksi. */
function placeLamps({ samples, room }, random) {
  const tubes = [];
  const add = (x, z, turn, warm = false, power = 1) => tubes.push({ x, y: BEAMS.across - 0.12, z, turn, warm, power });
  // Ajoväylien valot palkkien väleissä
  for (const [z, places] of [[50, [-3, -32, -54.4, -83, -111.6]], [16, [-121, -92.5, -64, -44]], [-18, [-111.6, -83, -54.4]], [-51, [-121, -92.5, -64, -32]]]) {
    places.forEach((x, i) => add(x, z + (i % 2 ? 2.5 : -2.5), 0, i % 3 === 1, 1));
  }
  for (const [x, z] of [[-136, 33], [-38, -1], [-136, -34.5]]) add(x, z, Math.PI / 2);
  add(-139, 54, 0);
  add(-20, -62, 0, true);
  // Pysäköintialueen valot: osa on lämpimiä, osa himmeitä
  const field = [[-70, 33, true], [-19.5, 30, true], [-70, -1, false], [-13, -16, true], [-36.5, -34, false], [-13, 8, false], [-103.6, 33, true], [-103.6, -1, true], [-150, -1, true], [-103.6, -34.5, true], [-89, 65, false], [-19.5, 65, true], [-118, -67, true], [-53, -67, false]];
  for (const [x, z, warm] of field) add(x, z, random() < 0.5 ? 0 : Math.PI / 2, warm, 0.55 + random() * 0.4);
  const posts = [[55, -46], [55, -13], [116, 6], [156, -14], [196, 6], [120, -71], [55, 31], [189, 36], [128, 36], [160, 66], [180, -71], [244, 63], [244, -66], [70, 40.4], [-60, 8], [-120, -30]]
    .map(([x, z], i) => ({ x, y: DECK, z, turn: [0.2, 0, 0, Math.PI / 2, 0, 0, 0.4, 0, 0, 0, 0, 0.8, -0.8, 0, 0, 0][i] }));
  // Kaartuvan rampin lamput seisovat kaiteen takana.
  for (const [share, side] of [[0.408, -1], [0.449, 1], [0.473, -1]]) {
    const i = Math.round(share * samples.length);
    const { position, right } = samples[i];
    const offset = side * (room.edgeAt(side, i) + 0.75);
    posts.push({ x: position.x + right.x * offset, y: position.y, z: position.z + right.z * offset, turn: turnTo(right.x, right.z) });
  }
  return { tubes, posts };
}

/** Rengasjäljet: { points: [{ x, y, z, nx, nz, alpha }], width }. Ne kaartuvat radan mukana ja siirtyvät hitaasti sivulle. */
function placeSkids({ samples, room }, random) {
  const count = samples.length;
  const skids = [];
  for (let n = 0; n < 130; n++) {
    const first = Math.floor(random() * count);
    const steps = 14 + Math.floor(random() ** 1.5 * 46);
    const wide = 1.3 + random() * 0.5;
    const from = (random() - 0.5) * 9;
    const to = clamp(from + (random() - 0.5) * 9, -6, 6);
    const [bow, dark] = [(random() - 0.5) * 3, 0.14 + random() * 0.3];
    for (const wheel of [-1, 1]) {
      const points = [];
      for (let k = 0; k <= steps; k++) {
        const { position, right } = samples[(first + k) % count];
        const t = k / steps;
        const offset = clamp(from + (to - from) * t * t * (3 - 2 * t) + bow * Math.sin(Math.PI * t) + (wheel * wide) / 2, -room.edgeAt(-1, (first + k) % count) + 0.4, room.edgeAt(1, (first + k) % count) - 0.4);
        points.push({ x: position.x + right.x * offset, y: position.y, z: position.z + right.z * offset, nx: right.x, nz: right.z, alpha: dark * (0.72 + 0.28 * Math.sin(k * 1.7 + n)) * Math.min(t * 4, (1 - t) * 3, 1) });
      }
      skids.push({ points, width: 0.17 });
    }
  }
  return skids;
}

/** Maalaukset: suorakulmiot { x, y, z, turn, width, length, yellow, worn }. width on suunnassa +x ennen kiertoa. */
function placePaint({ samples, room }, clearance, isFree) {
  const lines = [];
  const add = (x, y, z, turn, width, length, yellow, worn = 0.5) => lines.push({ x, y, z, turn, width, length, yellow, worn });
  const count = samples.length;
  // Hallin haalistuneet ruudut jatkuvat myös radan alla: rata on merkitty vanhaan parkkihalliin.
  for (const [z] of ROWS) {
    for (let x = BUILDING.left + 3; x < BUILDING.hall - 2; x += BAY) {
      const gap = clearance.gapAt(x, z);
      if (Math.abs(z) > 60 && Math.abs(x - GATES.up.x) < 9 && z < 0) continue;
      add(x, 0, z, 0, 0.11, 4.6, true, gap < 0 ? 0.85 : 0.55);
    }
  }
  for (const [z] of ROOF_ROWS) {
    for (let x = 104; x < 214; x += BAY) if (clearance.gapAt(x, z) > 2.6 && isFree(x, z, 0.4)) add(x, DECK, z, 0, 0.11, 4.8, false, 0.55);
  }
  for (let x = -152; x < 0; x += BAY) for (const z of [-60, -20, 20, 61]) add(x, DECK, z, 0, 0.11, 4.8, false, 0.55);
  // Radan omat viivat ja reunojen viistoraidat
  for (let i = 0; i < count; i++) {
    const zone = zoneOf(i / count);
    const { position, right, tangent } = samples[i];
    const turn = turnTo(right.x, right.z);
    for (const side of [-1, 1]) {
      const edge = room.edgeAt(side, i);
      const line = zone === 'deck' ? 7.2 : edge - 0.55;
      const at = (offset, ahead = 0) => [position.x + right.x * side * offset + tangent.x * ahead, position.y, position.z + right.z * side * offset + tangent.z * ahead];
      if (zone === 'deck') add(...at(line), turn, 0.19, 1.24, false, 0.35);
      else if (zone !== 'hall') add(...at(line), turn, 0.16, 1.24, true, 0.4);
      // Katolla viivan ja reunan välissä on keltaisia viistoviivoja jaksoina.
      if (zone === 'deck' && i % 2 === 0 && edge > 10.4 && Math.sin(i * 0.045 + side * 1.4) > 0.15) {
        const wide = edge - line - 0.9;
        add(...at(line + 0.35 + wide / 2, 0), turn + side * 0.62, wide * 1.16, 0.17, true, 0.45);
      }
    }
    if (zone !== 'hall' && i % 7 < 2) add(position.x, position.y, position.z, turn, 0.13, 1.24, zone !== 'deck', 0.5);
  }
  return lines;
}

/** Kaikki paikat, jotka riippuvat radasta. random on oma satunnaislukunsa, joten yö ja päivä ovat samat. */
export function planParking(track, random) {
  const clearance = createClearance(track);
  const columns = [];
  for (const [ix, x] of BAYS.x.entries()) {
    for (const [iz, z] of BAYS.z.entries()) {
      if (clearance.gapAt(x, z) < 1.05) continue;
      const round = (ix + iz) % 3 === 0;
      columns.push({ x, z, round, size: round ? 1.05 : 0.86, striped: clearance.gapAt(x, z) < 7 });
    }
  }
  const edges = placeEdges(track, random);
  const { tubes, posts } = placeLamps(track, random);
  const houses = [
    { x: 142, z: -12, width: 8.4, length: 6, height: 3.1 }, // porrashuone
    { x: 184, z: 20, width: 4, length: 3, height: 2 }, // ilmanvaihto
    { x: -40, z: -38, width: 9, length: 6, height: 3.3 },
    { x: -98, z: 34, width: 5, length: 3.6, height: 2.1 },
  ];
  const isFree = (x, z, room) => houses.every((house) => Math.abs(house.x - x) > house.width / 2 + room || Math.abs(house.z - z) > house.length / 2 + room)
    && posts.every((post) => Math.hypot(post.x - x, post.z - z) > 1.2 + room);

  const cars = [];
  const park = (x, y, z, way) => {
    const kind = random();
    cars.push({
      x: x + (random() - 0.5) * 0.3, y, z: z + (random() - 0.5) * 0.5, turn: (way > 0 ? 0 : Math.PI) + (random() - 0.5) * 0.06,
      model: kind < 0.5 ? 'sedan' : kind < 0.86 ? 'hatch' : 'van', color: PAINTS[Math.floor(random() * PAINTS.length)],
    });
  };
  for (const [z, way] of ROWS) {
    for (let x = BUILDING.left + 3 + BAY / 2; x < BUILDING.hall - 3; x += BAY) {
      if (random() > 0.34 || clearance.gapAt(x, z) < 3.3) continue;
      if (columns.some((column) => Math.abs(column.x - x) < 1.6 && Math.abs(column.z - z) < 3)) continue;
      park(x, 0, z, way);
    }
  }
  for (const [z, way] of ROOF_ROWS) {
    for (let x = 104 + BAY / 2; x < 212; x += BAY) if (random() < 0.2 && clearance.gapAt(x, z) > 3.5 && isFree(x, z, 2.4)) park(x, DECK, z, way);
  }
  for (let x = -152 + BAY / 2; x < -6; x += BAY) for (const z of [-60, 61]) if (random() < 0.22 && isFree(x, z, 2.4)) park(x, DECK, z, z > 0 ? 1 : -1);

  return { columns, edges, tubes, posts, houses, cars, skids: placeSkids(track, random), paint: placePaint(track, clearance, isFree), clearance, inSlot };
}
