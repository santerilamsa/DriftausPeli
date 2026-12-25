import { nearestSample } from './barriers.js';
import { distanceToRoad } from './proximity.js';

const CENTER = { x: -145, z: 0 };
/**
 * Järven ranta: etäisyys radasta (m) eri ilmansuunnissa keskeltä katsottuna, asteita pohjoisesta myötäpäivään.
 * Pohjoiseen järvi jatkuu avoimena, muualla metsäinen ranta on lähellä.
 */
const SHORE = [
  [0, 330], [24, 240], [42, 84], [56, 47], [74, 62], [98, 44], [122, 56], [146, 82], [172, 66], [196, 92], [222, 50],
  [246, 68], [272, 42], [290, 60], [305, 47], [322, 82], [338, 230], [360, 330],
];
/** Saaret: keskipiste ja säde (m). */
const ISLANDS = [[-196, -92, 17], [-64, -318, 27], [22, -356, 34], [-210, -352, 30], [-318, -330, 22]];
const FAR = 190; // tätä kauempana radasta maasto ei enää muutu (m)

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
export const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Loiva epäsäännöllinen aaltoilu -1…1. */
const roll = (x, z) => (Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.4) + 0.6 * Math.sin(x * 0.071 + z * 0.053) + 0.4 * Math.sin(x * 0.13 - z * 0.11 + 2)) / 2;

function shoreAt(x, z) {
  const degrees = ((Math.atan2(x - CENTER.x, CENTER.z - z) * 180) / Math.PI + 360) % 360;
  const next = SHORE.findIndex(([angle]) => angle > degrees);
  const [[from, a], [to, b]] = [SHORE[next - 1], SHORE[next]];
  return a + (b - a) * smooth(degrees, from, to);
}

/** Lumivallin korkeus (m) matkalla beyond vallin juuresta poispäin. */
export const BANK_PROFILE = [[-0.5, 0], [-0.1, 0.05], [0.35, 0.42], [0.8, 0.76], [1.4, 0.98], [2.2, 0.9], [3.3, 0.5], [4.6, 0.2], [6.4, 0.05], [7.6, -0.04]];
export function bankHeight(beyond) {
  const next = BANK_PROFILE.findIndex(([at]) => at > beyond);
  if (next <= 0) return 0;
  const [[from, a], [to, b]] = [BANK_PROFILE[next - 1], BANK_PROFILE[next]];
  return a + ((b - a) * (beyond - from)) / (to - from);
}

/** Järvi ja sen rannat: inland on matka rannasta sisämaahan (m, järvellä negatiivinen) ja heightAt maan korkeus. */
export function createShore(samples) {
  const inland = (x, z) => {
    const edge = shoreAt(x, z);
    const main = edge > FAR ? -FAR : distanceToRoad(samples, x, z, FAR) - edge + 7 * roll(x * 1.9, z * 1.9);
    const uneven = 1 + 0.22 * roll(x * 2.3, z * 2.3);
    let most = main;
    for (const [ix, iz, radius] of ISLANDS) {
      if (radius * uneven - Math.max(Math.abs(x - ix), Math.abs(z - iz)) <= most) continue; // saari on liian kaukana
      most = Math.max(most, radius * uneven - Math.hypot(x - ix, z - iz));
    }
    return most;
  };
  return {
    inland,
    heightAt(x, z) {
      const s = inland(x, z);
      if (s <= 0) return 0;
      return 1.3 * smooth(s, 0, 9) + (15 + 9 * roll(x * 0.6, z * 0.6)) * smooth(s, 8, 130) + 0.5 * roll(x * 3, z * 3) * smooth(s, 2, 12);
    },
  };
}

/** Varikot: paikka, jonka lähimmästä radan kohdasta varikko alkaa. */
const PITS = [{ x: 43, z: -118 }, { x: -378, z: -160 }];
const COATS = [0xb3342a, 0x2f4f86, 0xd18a2a, 0x3d6a4a, 0x8c939c, 0x5a3f73, 0xc9c4b6, 0x23282f];

/**
 * Varikko radan vieressä. Paikat annetaan radan suunnassa (along) ja vallista poispäin (out).
 * Kulman turn kohdalla esineen +x osoittaa radalle kuten muuallakin (props.js).
 */
function planPit({ samples, room }, { x, z }, number, random) {
  const index = nearestSample(samples, x, z, 0, samples.length);
  const { position, right, tangent } = samples[index];
  const side = (x - position.x) * right.x + (z - position.z) * right.z > 0 ? 1 : -1;
  const foot = room.edgeAt(side, index) + 6.4;
  const base = Math.atan2(side * right.z, -side * right.x);
  const at = (along, out, turn = 0, extra = {}) => ({
    x: position.x + right.x * side * (foot + out) + tangent.x * along,
    z: position.z + right.z * side * (foot + out) + tangent.z * along,
    turn: base + turn,
    ...extra,
  });
  const jitter = (amount) => (random() - 0.5) * 2 * amount;
  const people = Array.from({ length: 17 }, (_, i) => at(-19 + i * 2.3 + jitter(0.9), 0.9 + random() * 1.4, Math.PI / 2 + jitter(0.5), { color: COATS[Math.floor(random() * COATS.length)], scale: 0.94 + random() * 0.12 }));
  for (let i = 0; i < 6; i++) people.push(at(-9 + i * 4 + jitter(1.4), 7 + random() * 3, jitter(3), { color: COATS[i], scale: 0.94 + random() * 0.12 }));
  return {
    index,
    side,
    people,
    tents: [at(-9, 15.5, 0, { color: 0xb9322b }), at(-1.6, 16, 0, { color: 0xd9dde2 }), at(9, 15, 0.1, { color: number ? 0x2d5b8f : 0xd98f2b })],
    vans: [at(17, 11, 0.35, { color: 0xe3e5e6 }), at(-17.5, 14, -0.3, { color: number ? 0x6d7a88 : 0x37475c })],
    cars: [at(4.2, 11.5, Math.PI / 2 + 0.2, { color: 0x8d2a22 }), at(21, 16, 0.5, { color: 0x2f4a3c }), at(-22, 9, 0.2, { color: 0x9aa3ab })],
    fires: [at(-5, 9.5)],
    kiosks: [at(12.6, 7.5, 0)],
    lights: [-13, 3, 16].map((along, i) => ({ ...at(along, i === 1 ? 5 : 3.2), number: i })),
  };
}

const TREES = 5600;
const AREA = { left: -590, right: 260, top: -420, bottom: 420 };

/** Kaikki paikat, jotka riippuvat radasta: ranta, varikot, puut, aurausviitat, mökit ja laiturit. */
export function planIce(track, random) {
  const { samples, room } = track;
  const shore = createShore(samples);
  const pits = PITS.map((spot, i) => planPit(track, spot, i, random));
  const things = pits.flatMap(({ people, tents, vans, cars, fires, kiosks, lights }) => [...people, ...tents, ...vans, ...cars, ...fires, ...kiosks, ...lights]);

  // Mökit ja laiturit rannassa: suunta, johon rannalta katsotaan radalle.
  const ashore = (index, side, inland) => {
    const { position, right } = samples[index];
    for (let out = 20; out < 160; out += 1) {
      const [x, z] = [position.x + right.x * side * out, position.z + right.z * side * out];
      if (shore.inland(x, z) > inland) return { x, z, y: shore.heightAt(x, z), turn: Math.atan2(side * right.z, -side * right.x) };
    }
    return null;
  };
  const at = (share) => Math.round(share * samples.length);
  const cabins = [[0.035, 1], [0.425, -1], [0.55, -1], [0.93, 1]].map(([place, side]) => ashore(at(place), side, 9)).filter(Boolean);
  const docks = [[0.02, 1], [0.41, -1], [0.56, -1]].map(([place, side]) => ashore(at(place), side, -4)).filter(Boolean);

  const trees = [];
  for (let tries = 0; trees.length < TREES && tries < TREES * 12; tries++) {
    const x = AREA.left + random() * (AREA.right - AREA.left);
    const z = AREA.top + random() * (AREA.bottom - AREA.top);
    const s = shore.inland(x, z);
    // Metsä on tihein rannan tuntumassa, josta se näkyy radalle.
    if (s < 1.5 || random() > (s < 45 ? 1 : 0.42)) continue;
    if (things.some((thing) => Math.hypot(thing.x - x, thing.z - z) < 5)) continue;
    if (cabins.some((cabin) => Math.hypot(cabin.x - x, cabin.z - z) < 8 || Math.hypot(cabin.x + Math.cos(cabin.turn) * 9 - x, cabin.z - Math.sin(cabin.turn) * 9 - z) < 6)) continue;
    const kind = random();
    const birch = kind < (s < 12 ? 0.55 : 0.16);
    trees.push({
      x, z, y: shore.heightAt(x, z) - 0.1, near: distanceToRoad(samples, x, z, 72) < 72,
      kind: birch ? 'birch' : kind > 0.8 ? 'pine' : 'spruce',
      height: birch ? 6 + random() * 7 : (s < 6 ? 4 : 9) + random() * 10,
      width: 0.85 + random() * 0.4, turn: random() * Math.PI * 2, shade: random(), deep: smooth(s, 6, 60),
    });
  }

  // Aurausviitat vallien harjalla, tiheämmin mutkien ulkoreunalla ei tarvita: rytmi näyttää mutkan muodon.
  const poles = [];
  for (const side of [-1, 1]) {
    for (let i = side > 0 ? 4 : 12; i < samples.length - 6; i += 17) {
      const { position, right } = samples[i];
      const out = side * (room.edgeAt(side, i) + 1.5);
      poles.push({ x: position.x + right.x * out, z: position.z + right.z * out, side, lean: (random() - 0.5) * 0.2, turn: random() * 6 });
    }
  }
  return { shore, pits, trees, cabins, docks, poles };
}
