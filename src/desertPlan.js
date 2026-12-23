import { mix, noise } from './coastShape.js';
import { isInside, shapeMesa } from './desertMesas.js';
import { WALLS } from './desertRoom.js';
import { FAR_MESAS, MESAS, STATION, plainAt, shapeDesert } from './desertShape.js';
import { SIGNS } from './mountainModels.js';
import { roadside } from './props.js';
import { createRandom } from './random.js';

const CLIFF_GAP = 3.4; // jyrkänteen juuren pienin etäisyys vallin juuresta (m)
const POLE_STEP = 36; // sähköpylväiden väli näytepisteinä
const POLE_OUT = 17; // ja etäisyys keskilinjasta (m)
const MARKERS = 9; // näytepisteitä reunapaalujen välissä mutkissa, suoralla kolminkertainen
const CURVE = 62; // tätä loivempi mutka (m) saa paalut harvemmassa
const TIGHT = 34; // tätä tiukempi mutka saa nuolet

/** Mutkaisuus: kaarevuus (1/m) etumerkkeineen, + oikealle. */
function curvatures(samples) {
  const count = samples.length;
  return samples.map((_, i) => {
    const [a, b] = [samples[(i + count - 6) % count].tangent, samples[(i + 6) % count].tangent];
    return (a.x * b.z - a.z * b.x) / (12 * 1.2);
  });
}

/** Aavikkotien suunnitelma: maaston muoto, pöytävuoret sekä kivien, kasvien, pylväiden ja merkkien paikat. */
export function planDesert(track) {
  const shape = shapeDesert(track);
  const { samples, room, locate, surfaceAt, point, yard } = shape;
  const count = samples.length;
  const random = createRandom(162);
  const bends = curvatures(samples);
  const road = samples.filter((_, i) => i % 8 === 0).map(({ position: { x, z } }) => [x, z]);
  const toRoad = (x, z) => Math.sqrt(road.reduce((best, [a, b]) => Math.min(best, (x - a) ** 2 + (z - b) ** 2), Infinity));

  // ---- Pöytävuoret ----
  const near = {
    spacing: (x, z) => Math.min(Math.max(1.7 + (toRoad(x, z) - 24) * 0.035, 1.7), 6),
    // Juuri siirtyy irti tiestä, ja vyörylle jää sen verran tilaa kuin vallin takana on.
    keepOff(x, z) {
      const spot = locate(x, z, 60);
      if (!spot) return [x, z, 30];
      const { position, right } = samples[spot.index];
      const [dx, dz] = [x - position.x, z - position.z];
      const edge = room.edgeAt(dx * right.x + dz * right.z < 0 ? -1 : 1, spot.index);
      const least = edge + CLIFF_GAP + 7 * noise(x * 0.05, z * 0.05, 130);
      const wanted = least + 4 * Math.log(1 + Math.exp((spot.distance - least) / 4));
      const push = wanted / Math.max(spot.distance, 0.5);
      return [position.x + dx * push, position.z + dz * push, wanted - edge - 1.6];
    },
    floorAt: surfaceAt,
  };
  const mesas = MESAS.map((mesa, n) => shapeMesa(mesa, n + 1, near));
  const farMesas = FAR_MESAS.map(([x, z, radius, tall, flat], n) => {
    const corners = 9;
    const line = Array.from({ length: corners }, (_, k) => {
      const angle = (k / corners) * Math.PI * 2;
      const reach = radius * (0.72 + 0.5 * random());
      return [x + Math.cos(angle) * reach, z + Math.sin(angle) * reach * flat];
    });
    return shapeMesa({ line, top: plainAt(x, z) + tall }, n + 20, { spacing: () => Math.max(radius * 0.05, 3), floorAt: plainAt, fine: false, slope: 1.3, coarse: Math.min(3.4, radius / 26) });
  });
  const toes = mesas.map(({ foot, talus }) => {
    const ring = talus.map(({ x, z, nx, nz, wide }) => [x + nx * wide * 0.8, z + nz * wide * 0.8]);
    const xs = ring.map(([x]) => x);
    const zs = ring.map(([, z]) => z);
    return { foot, ring: ring.filter((_, i) => i % 3 === 0), left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...zs), bottom: Math.max(...zs) };
  });
  /** Onko kohta vuoren tai sen vyöryn alla? */
  const underMesa = (x, z) => toes.some(({ ring, left, right, top, bottom }) => x > left && x < right && z > top && z < bottom && isInside(ring, x, z));
  /** Vuoren korkeus kohdassa tai pelkkä maa: varjokarttaa varten. */
  const massAt = (x, z) => {
    let height = shape.ground.at(x, z);
    toes.forEach(({ foot, left, right, top, bottom }, n) => {
      if (x > left && x < right && z > top && z < bottom && isInside(foot, x, z)) height = Math.max(height, mesas[n].top - 6);
    });
    return height;
  };

  // ---- Kivet ----
  const rocks = [];
  const TONES = [0xffffff, 0xece6e0, 0xd8d0c8, 0xc4bbb2];
  const dropRock = (x, y, z, size, flat = 0.3) => rocks.push({ x, y: y + size * flat, z, scale: size, turn: random() * 7, color: TONES[Math.floor(random() * TONES.length)], kind: Math.floor(random() * 3) });
  for (const { talus } of mesas) {
    for (const spot of talus) {
      const away = toRoad(spot.x, spot.z);
      if (away > 130 || random() < (away < 45 ? 0 : 0.6)) continue;
      for (let k = 0; k < (away < 45 ? 6 : 1); k++) {
        const t = random() ** 1.5;
        const size = k > 1 ? 0.07 + random() ** 2 * 0.3 : 0.16 + random() ** 4 * 2.3;
        const out = spot.wide * (1 - t) + size * 0.2;
        const [x, z] = [spot.x + spot.nx * out, spot.z + spot.nz * out];
        if (locate(x, z, 10.9 + size)) continue;
        const floor = surfaceAt(x, z);
        dropRock(x, Math.max(floor, mix(floor, surfaceAt(spot.x, spot.z) + spot.pile, t ** 1.18)), z, size, 0.12);
      }
    }
  }
  for (let i = 0; i < count; i++) {
    for (const side of [-1, 1]) {
      if (room.bankAt(side, i).depth < 2) continue;
      const crowd = noise(i * 0.045, side * 3, 131);
      for (let k = 0; k < (crowd > 0.6 ? 3 : 1); k++) {
        if (random() < 0.45) continue;
        const beyond = 0.3 + random() ** 1.5 * 7;
        const size = Math.min(0.05 + random() ** 4 * 0.5, 0.08 + beyond * 0.16);
        const [x, z] = point(i + random(), side, room.edgeAt(side, i) + beyond);
        if (!underMesa(x, z) && yard(x, z) < 0.1) dropRock(x, surfaceAt(x, z), z, size, 0.22);
      }
    }
  }
  // Yksittäiset isot lohkareet tasangolla ja vallin takana
  for (let n = 0; n < 900 && rocks.length < 9000; n++) {
    const i = Math.floor(random() * count);
    const side = random() < 0.5 ? 1 : -1;
    const size = 0.4 + random() ** 3 * 2;
    const offset = room.edgeAt(side, i) + 3 + size * 1.5 + random() ** 1.4 * 60;
    const [x, z] = point(i, side, offset);
    if (locate(x, z, Math.min(offset - 0.8, 13.5 + size)) || underMesa(x, z) || yard(x, z) > 0) continue;
    dropRock(x, surfaceAt(x, z), z, size);
  }

  // ---- Sähköpylväät laakson eteläpuolella; linja jatkuu länteen tasangolle ----
  const poles = [];
  const addPole = (x, z) => poles.push({ x, z, y: (x < -720 || x > 340 ? plainAt : surfaceAt)(x, z) - 0.2 });
  for (let n = 5; n >= 1; n--) addPole(96 + n * 47, 78 + n * 5);
  for (let i = 0; i < count * 0.23; i += POLE_STEP) {
    const spot = roadside(samples[i], -1, POLE_OUT);
    if (!locate(spot.x, spot.z, POLE_OUT - 1)) addPole(spot.x, spot.z);
  }
  const { x: lastX, z: lastZ } = poles.at(-1);
  for (let n = 1; n <= 14; n++) addPole(lastX - n * 46, lastZ + n * 3 + 2 * Math.sin(n * 1.7));
  poles.forEach((pole, n) => {
    const [a, b] = [poles[Math.max(n - 1, 0)], poles[Math.min(n + 1, poles.length - 1)]];
    pole.turn = Math.atan2(b.x - a.x, b.z - a.z);
    pole.scale = 0.94 + 0.12 * random();
  });

  // ---- Kasvit ----
  const [bushes, tufts] = [[], []];
  const nearPole = (x, z) => poles.some((pole) => Math.abs(pole.x - x) + Math.abs(pole.z - z) < 1.6);
  const grow = (list, x, z, low, more) => {
    if (underMesa(x, z) || yard(x, z) > 0.4 || nearPole(x, z)) return;
    list.push({ x, y: surfaceAt(x, z) - 0.05, z, height: low + random() ** 1.7 * more, turn: random() * 7, shade: random(), wide: 0.8 + random() * 0.5 });
  };
  for (let n = 0; n < 46000 && (bushes.length < 5200 || tufts.length < 12500); n++) {
    const i = Math.floor(random() * count);
    const side = random() < 0.5 ? 1 : -1;
    const bush = n % 5 < 2;
    if (room.bankAt(side, i).depth < 2 && random() < 0.5) continue;
    const offset = room.edgeAt(side, i) + (bush ? 2.4 : 1.1) + random() ** 1.9 * (bush ? 85 : 40);
    const [x, z] = point(i, side, offset);
    if (locate(x, z, Math.min(offset, 13) - 0.5)) continue;
    const crowd = noise(x * 0.034, z * 0.034, bush ? 132 : 133);
    if (crowd < 0.12 + random() * 0.4) continue;
    if (bush && bushes.length < 5200) grow(bushes, x, z, 0.38, 0.95);
    else if (!bush && tufts.length < 12500) grow(tufts, x, z, 0.3, 0.56);
  }
  // Kaukana laaksossa pensaat täplittävät tasankoa.
  const scrub = [];
  for (let n = 0; n < 5200; n++) {
    const [x, z] = [mix(-725, 345, random()), mix(-60, 325, random() ** 0.8)];
    if (toRoad(x, z) < 70 || underMesa(x, z)) continue;
    scrub.push({ x, y: shape.ground.at(x, z) - 0.1, z, height: 0.7 + random() * 1, turn: random() * 7, shade: random(), wide: 1.1 });
  }

  // ---- Muurit, reunapaalut ja nuolet ----
  const walls = WALLS.map(([side, from, to]) => ({ side, first: Math.round(from * count), last: Math.round(to * count) }));
  const behindWall = (side, i) => room.bankAt(side, i).depth < 2;
  const markers = [];
  for (let i = 0; i < count; i += MARKERS) {
    const bend = bends[i];
    const tight = Math.abs(bend) > 1 / CURVE;
    if (!tight && (i / MARKERS) % 3) continue;
    for (const side of [-1, 1]) {
      if (tight && Math.sign(bend) === side && (i / MARKERS) % 2) continue; // sisäreunaan riittää harvempi rivi
      const spot = roadside(samples[i], side, room.edgeAt(side, i) + (behindWall(side, i) ? 0.72 : 0.5));
      markers.push({ ...spot, y: behindWall(side, i) ? samples[i].position.y + 0.1 : surfaceAt(spot.x, spot.z) - 0.05, side });
    }
  }
  const signs = [];
  const addSign = (i, side, image, size, out = 2.1) => {
    const { tangent } = samples[i];
    const spot = roadside(samples[i], side, room.edgeAt(side, i) + out);
    const y = samples[i].position.y;
    signs.push({ ...spot, ground: Math.min(surfaceAt(spot.x, spot.z), y) - 0.4, y: y + 1.7, size, image, turn: Math.atan2(-tangent.x, -tangent.z) });
  };
  for (let i = 0, previous = -99; i < count; i++) {
    if (Math.abs(bends[i]) < 1 / TIGHT || i - previous < 13) continue;
    previous = i;
    addSign(i, -Math.sign(bends[i]), bends[i] < 0 ? SIGNS.left : SIGNS.right, 0.95, 1.4);
  }
  for (const [place, image] of [[0.268, SIGNS.winding], [0.628, SIGNS.hairpinRight], [0.71, SIGNS.hairpinLeft], [0.79, SIGNS.winding]]) addSign(Math.round(place * count), 1, image, 0.8, 1.9);

  return { shape, mesas, farMesas, underMesa, massAt, rocks, poles, bushes, tufts, scrub, walls, markers, signs, station: STATION };
}
