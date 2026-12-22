import { overlaps } from './city.js';
import { distanceToRoad } from './proximity.js';
import { roadside } from './props.js';

const LINE_STEP = 6; // ajolinjan laskentapisteiden väli näytepisteinä
const TREE_ROOM = 9; // puut kasvavat vähintään näin kaukana muurista
const TREES = 620;
const NEAR = 58; // kauempana radasta esine on varmasti irti ajettavasta alueesta (m)
const LAMP_STEP = 21; // valonheitinmastojen väli näytepisteinä
const LAMP_REACH = 20; // lähin masto on enintään näin kaukana keskilinjasta (m)
const WIDE = 15; // näin leveän turva-alueen valaisevat mastot radan molemmin puolin (m)

export const TYRES = 1.17; // rengasvallin leveys muurin edessä
const WALL_GAP = 0.08; // betonimuurin pinta on hieman ajettavan alueen ulkopuolella
export const PIT_SIDE = -1;
const PIT = { first: -112, last: 100, merge: 30 }; // varikkosuora ja sen liittymät näytepisteinä lähtöpaikasta
export const PIT_LANE = [15.2, 22.2];

/**
 * Ajolinja: sivusiirtymä keskilinjasta joka näytepisteessä. Linja oikaisee mutkat eli sen kaarevuus on
 * mahdollisimman pieni tien reunojen sisällä.
 */
export function findRacingLine({ samples, room }) {
  const most = room.half - 1.4;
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
      offsets[i] = Math.min(Math.max(wanted, -most), most);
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

/** Varikkokaistan reunat [sisä, ulko] kohdassa i lähtöpaikasta, tai null kun kaistaa ei ole. Päissä kaista yhtyy rataan, jonka puolikas leveys on half. */
export function pitLaneAt(i, half) {
  const beyond = Math.max(PIT.first - i, i - PIT.last, 0);
  if (beyond > PIT.merge) return null;
  const inner = PIT_LANE[0] + (half - PIT_LANE[0]) * smooth(beyond / (PIT.merge * 0.65));
  return [inner, PIT_LANE[1] + (half - PIT_LANE[1]) * smooth(beyond / PIT.merge)];
}
export const PIT_RANGE = [PIT.first - PIT.merge, PIT.last + PIT.merge];

/** Onko suorakulmio (pituus z-suunnassa) vähintään margin metriä ajettavan alueen ulkopuolella. */
export function isOutside({ samples, room }, { x, z, turn }, width, length, margin) {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => {
    const [u, v] = [(i * width) / 2, (j * length) / 2];
    const [px, pz] = [x + u * cos + v * sin, z - u * sin + v * cos];
    const distance = distanceToRoad(samples, px, pz, NEAR);
    if (distance >= NEAR) return true;
    if (distance < room.half) return false;
    for (let n = 0; n < samples.length; n++) {
      const { position, right, tangent } = samples[n];
      const [dx, dz] = [px - position.x, pz - position.z];
      // Näytepisteet ovat 1,2 metrin välein, joten kaukaa voi harpata suoraan lähemmäs.
      const away = Math.sqrt(dx * dx + dz * dz) - NEAR;
      if (away > 0) n += Math.floor(away / 1.25);
      if (away > 0 || Math.abs(dx * tangent.x + dz * tangent.z) > 1.5) continue;
      const across = dx * right.x + dz * right.z;
      if (Math.abs(across) <= room.edgeAt(across < 0 ? -1 : 1, n) + margin) return false;
    }
    return true;
  }));
}

/** Reunakivet, turva-alueet, muurit, valomastot ja kaikki radan varren esineet. Laskennassa ei tarvita grafiikkaa. */
export function planCircuit(track, random, { lakes = [] } = {}) {
  const { samples, room } = track;
  const { corners, half } = room;
  const count = samples.length;
  const wrap = (i) => ((i % count) + count) % count;
  const at = (i) => samples[wrap(i)];
  const edgeAt = (side, i) => room.edgeAt(side, wrap(i));

  // Reunakivi on mutkan sisäreunassa sekä ulkoreunassa sisään tultaessa ja ulos mentäessä.
  const kerbs = corners.flatMap(({ first, last, way }, corner) => [
    { corner, side: way, first: first - 2, last: last + 3 },
    { corner, side: -way, first: first - 18, last: first + 5 },
    { corner, side: -way, first: last - 9, last: last + 20 },
  ]);

  /** Turva-alueen päässä on rengasvalli siellä, missä muuri on selvästi kauempana kuin suorilla. */
  const narrow = Math.min(...samples.map((_, i) => room.edgeAt(1, i)));
  const hasTyres = (side, i) => room.kindAt(side, wrap(i)) !== 'grass' && edgeAt(side, i) > narrow + 2;
  const wallAt = (side, i) => {
    let sum = 0;
    for (let j = -2; j <= 2; j++) sum += hasTyres(side, i + j) ? TYRES : 0;
    return edgeAt(side, i) + WALL_GAP + sum / 5;
  };
  /** Varikon liittymä katkaisee muurin. Aukot on suljettu muovisilla ajoesteillä. */
  const isGate = (side, i) => {
    const lane = side === PIT_SIDE && pitLaneAt(i > count / 2 ? i - count : i, half);
    const wall = edgeAt(side, i) + WALL_GAP;
    return Boolean(lane) && lane[0] < wall + 0.4 && lane[1] > wall;
  };

  const taken = [];
  const isNear = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < (a.width + a.depth + b.width + b.depth) / 2;
  const isDry = ({ x, z }, reach) => lakes.every((lake) => Math.hypot(lake.x - x, lake.z - z) > lake.radius + reach + 1.5);
  /** Varaa paikan (x, z, turn), jos se on irti ajettavasta alueesta, vedestä ja muista esineistä. */
  const place = (list, spot, [width, length], { margin = 1.9, ...rest } = {}) => {
    const area = { x: spot.x, z: spot.z, width, depth: length, angle: spot.turn };
    if (taken.some((other) => isNear(area, other) && overlaps(area, other)) || !isDry(spot, Math.hypot(width, length) / 2)) return false;
    if (!isOutside(track, spot, width, length, margin)) return false;
    taken.push(area);
    list.push({ ...spot, ...rest, size: [width, length] });
    return true;
  };
  /** Esine radan varteen: beyond on esineen keskikohdan etäisyys ajettavan alueen reunasta. */
  const put = (list, i, side, beyond, size, { extra = 0, ...rest } = {}) => {
    const spot = roadside(at(i), side, edgeAt(side, i) + beyond);
    spot.turn += extra;
    return place(list, spot, size, { ...rest, index: wrap(i), side });
  };

  // Mastot vuorottelevat radan puolelta toiselle. Leveän turva-alueen kohdalla niitä on molemmin puolin.
  const lamps = [];
  const lampSpots = [];
  const addLamp = (i, side) => {
    const shift = [0, 2, -2, 4, -4, 7, -7, 10].find((step) => put(lampSpots, i + step, side, 2.6, [1, 1], { margin: 1.7 }));
    if (shift !== undefined) lamps.push({ i: wrap(i + shift), side, offset: edgeAt(side, i + shift) + 2.6 });
    return shift !== undefined;
  };
  for (let i = 8, side = 1; i < count - 6; i += LAMP_STEP, side = -side) {
    const wide = [-1, 1].find((way) => edgeAt(way, i) > WIDE);
    for (const way of wide ? [-wide, wide] : [side]) addLamp(i, way);
  }
  // Väliin jääneet pimeät kohdat saavat vielä oman maston.
  for (let i = 0; i < count; i += 3) {
    const { x, z } = at(i).position;
    if (lampSpots.every((lamp) => Math.hypot(lamp.x - x, lamp.z - z) > LAMP_REACH)) addLamp(i, 1) || addLamp(i, -1);
  }

  const pits = [];
  const pitEdge = edgeAt(PIT_SIDE, 0);
  for (let n = 0; n < 15; n++) put(pits, -84 + n * 10, PIT_SIDE, 35.6 - pitEdge, [12.6, 11.9]);
  const tower = [];
  put(tower, 72, PIT_SIDE, 35.6 - pitEdge, [10, 10]);
  const pitWall = [];
  for (let n = 0; n < 9; n++) put(pitWall, -88 + n * 21, PIT_SIDE, 1.7, [1.9, 5], { margin: 0.45 });

  // Radan yli menevät rakenteet suorien keskellä: rengaskaari hiusneulan ja silta ykkösmutkasarjan jälkeen.
  const [arches, bridges] = [[], []];
  const between = (n) => Math.round((corners[n].last + corners[n + 1].first) / 2);
  const reachAt = (i) => Math.max(...[-1, 1].flatMap((side) => [-2, 0, 2].map((step) => edgeAt(side, i + step))));
  /** Kapein kohta jalkojen paikaksi. */
  const crossing = (list, middle, beyond, size, reach = 24) => {
    const order = Array.from({ length: reach * 2 + 1 }, (_, n) => middle + n - reach).sort((a, b) => reachAt(a) - reachAt(b) || Math.abs(a - middle) - Math.abs(b - middle));
    for (const i of order) {
      const wide = reachAt(i) + beyond;
      const feet = [];
      if ([-1, 1].every((side) => put(feet, i, side, wide - edgeAt(side, i), size))) return list.push(...feet.map((foot) => ({ ...foot, reach: wide })));
      for (const { x, z } of feet) taken.splice(taken.findIndex((area) => area.x === x && area.z === z), 1);
    }
    return 0;
  };
  crossing(arches, between(4), 4.6, [5, 5]);
  crossing(bridges, between(3), 3.6, [2.6, 3]);
  crossing(bridges, between(8), 3.6, [2.6, 3]);

  // Pääkatsomo on varikkoa vastapäätä, pienemmät mutkien ulkopuolella.
  const [STAND_SIZE, BANK_SIZE] = [[9.4, 15.8], [6, 11.8]];
  const stands = [];
  const banks = [];
  const row = (list, from, to, side, beyond, size, gap) => {
    for (let i = from, last = null; i <= to; i++) {
      const { x, z } = roadside(at(i), side, edgeAt(side, i) + beyond);
      if (last && Math.hypot(x - last.x, z - last.z) < size[1] + gap) continue;
      if (put(list, i, side, beyond, size)) last = { x, z };
    }
  };
  row(stands, -118, 112, 1, 9.6, STAND_SIZE, 0.3);
  const outside = (n, list, from, to, beyond, size, gap) => row(list, corners[n].first + from, corners[n].last + to, -corners[n].way, beyond, size, gap);
  // Isot kuvaruudut varataan ennen katsomoita, jotta niille jää näkyvä paikka.
  const screens = [];
  const screen = (n, along, beyond, image) => {
    const { first, last, way } = corners[n];
    [0, 6, -6, 12, -12].some((step) => put(screens, Math.round(first + (last - first) * along) + step, -way, beyond, [2.4, 13], { image }));
  };
  screen(1, 0.45, 9, 0);
  screen(4, 0.98, 9, 1);
  screen(7, 0.4, 9, 0);
  outside(0, stands, -4, 18, 9.6, STAND_SIZE, 0.3);
  outside(4, stands, -14, 40, 9.6, STAND_SIZE, 0.3);
  outside(5, stands, 55, -45, 9.6, STAND_SIZE, 0.3);
  outside(9, stands, -10, 30, 9.6, STAND_SIZE, 0.3);
  // Muiden mutkien ulkopuolella seisotaan nurmivalleilla.
  for (const n of [1, 2, 3, 7, 8]) outside(n, banks, -12, 22, 8, BANK_SIZE, 1.2);

  const posts = [];
  const brakeBoards = [];
  for (const { first, last, way, radius } of corners) {
    if (radius < 58) [50, 100, 150].forEach((metres, image) => put(brakeBoards, first - Math.round(metres / 1.2), -way, 2.2, [0.3, 1.2], { image, margin: 1.75 }));
    for (const step of [0, 4, -4]) if (put(posts, first - 9 + step, -way, 3.9, [2.2, 2.2])) break;
    for (const step of [0, 4, -4]) if (put(posts, last + 24 + step, way, 3.9, [2.2, 2.2])) break;
  }

  // Leirialue kaksoismutkan ulkopuolella: hehkuvia telttoja, asuntoautoja ja nuotioita.
  const camp = { dome: [], van: [], fire: [] };
  {
    const { first, last, way } = corners[6];
    for (let depth = 0; depth < 5; depth++) {
      for (let i = first - 6 + (depth % 2) * 3; i <= last + 8; i += 6) {
        const kind = random();
        const beyond = 7 + depth * 7.5 + random() * 2;
        if (kind < 0.09) put(camp.fire, i, -way, beyond, [2.4, 2.4]);
        else if (kind < 0.27) put(camp.van, i, -way, beyond, [2.2, 5], { extra: random() * 3 });
        else if (kind < 0.9) put(camp.dome, i, -way, beyond, [3.4, 3.4], { extra: random() * 3, scale: 0.85 + random() * 0.4, hue: Math.floor(random() * 5) });
      }
    }
  }

  const spares = { transporter: [], tent: [], van: [], sedan: [], hatch: [] };
  for (let n = 0; n < 9; n++) put(spares.transporter, -92 + n * 19, PIT_SIDE, 52 - pitEdge, [16.5, 3], { extra: Math.PI / 2 });
  for (let n = 0; n < 9; n++) put(spares.tent, -84 + n * 19, PIT_SIDE, 50 - pitEdge, [6.4, 6.4]);
  for (let n = 0; n < 24; n++) put(spares[random() < 0.5 ? 'van' : 'sedan'], -100 + n * 8, PIT_SIDE, 64 + (n % 2) - pitEdge, [5, 2.1], { extra: Math.PI / 2 });
  for (let n = 0; n < 15; n++) if (random() < 0.62) put(spares[random() < 0.6 ? 'sedan' : 'hatch'], -84 + n * 10 + 2, PIT_SIDE, 26.2 - pitEdge, [2.1, 4.8], { extra: Math.PI + (random() - 0.5) * 0.3 });

  // Mainostaulut suorilla, eivät katsomoiden näkymän edessä.
  const billboards = [];
  for (let i = 128, side = 1; i < count - 128; i += 30, side = -side) {
    for (const way of [side, -side]) {
      const { x, z } = roadside(at(i), way, edgeAt(way, i) + 5);
      const free = [...stands, ...banks, ...screens].every((other) => Math.hypot(other.x - x, other.z - z) > 15);
      if (free && put(billboards, i, way, 5, [1.2, 12.4])) break;
    }
  }
  // Huoltoteiden varrella on ruokakojuja, kalustoa ja lippuja myös kaukana varikosta.
  const kiosks = [];
  const flags = [];
  for (let i = 140, n = 0; i < count - 130; i += 20, n++) {
    const side = random() < 0.5 ? -1 : 1;
    for (const way of [side, -side]) {
      if (n % 3 === 0 ? put(kiosks, i, way, 7.5, [3.4, 6.4]) : put(spares[n % 3 === 1 ? 'van' : 'tent'], i, way, 8 + random() * 3, [6.4, 6.4])) break;
    }
  }
  for (let i = -112; i < count - 130; i += i < 112 ? 14 : 9) {
    const near = corners.some(({ first, last }) => i > first - 20 && i < last + 12);
    if (i > 112 && !near) continue;
    const corner = corners.find(({ first, last }) => i > first - 20 && i < last + 12);
    put(flags, i, corner ? -corner.way : 1, 3.1, [0.7, 0.7], { margin: 1.8 });
  }

  const trees = [];
  const box = samples.reduce((b, { position: { x, z } }) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  for (let tries = 0; trees.length < TREES && tries < 9000; tries++) {
    const x = box[0] - 110 + random() * (box[1] - box[0] + 220);
    const z = box[2] - 110 + random() * (box[3] - box[2] + 220);
    if ((x > -82 && x < 45 && z > -170 && z < 170) || !isDry({ x, z }, 3)) continue;
    if (taken.some((other) => Math.hypot(other.x - x, other.z - z) < Math.max(other.width, other.depth) / 2 + 4)) continue;
    if (!isOutside(track, { x, z, turn: 0 }, 0, 0, TREE_ROOM)) continue;
    trees.push({ x, z });
  }
  return { corners, kerbs, hasTyres, wallAt, isGate, lamps, lampSpots, pits, tower, pitWall, stands, banks, screens, posts, billboards, arches, bridges, brakeBoards, camp, spares, kiosks, flags, trees };
}
