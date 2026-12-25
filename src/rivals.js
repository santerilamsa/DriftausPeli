import { nearestSample } from './barriers.js';
import { FINISH_SAMPLE } from './race.js';
import { driverOf, groundOf } from './rides.js';

/**
 * Crossin vastustajat: viisi kuljettajaa, jotka ajavat samalla ajomallilla ja samalla maalla kuin pelaaja. Vain laskentaa;
 * pyörät piirtää rivalBikes.js. bold on mutkavauhti (m/s²), top suurin vauhti (m/s), start lähtöpaikka portilla ja line oma ajolinja (m keskilinjasta
 * oikealle), delay reaktio lähtöön (s) ja paint pyörän ja varusteiden väri.
 */
export const RIVALS = [
  { bold: 11, top: 25.5, start: -4.4, line: -0.5, delay: 0.10, paint: 0x1746a8 },
  { bold: 9.4, top: 24, start: 0.9, line: 0.9, delay: 0.16, paint: 0xe07b10 },
  { bold: 8, top: 22.5, start: -0.9, line: -1.5, delay: 0.06, paint: 0x1f8a3c },
  { bold: 6.9, top: 21, start: 4.4, line: 1.7, delay: 0.20, paint: 0xe0b71a },
  { bold: 5.8, top: 19.5, start: -2.7, line: 0.2, delay: 0.24, paint: 0x9aa3ab },
];
const BRAKING = 14; // m/s²·2; kuinka myöhään mutkaan jarrutetaan
const SETTLE = [18, 90]; // m; tällä matkalla lähtöpaikasta siirrytään omalle linjalle
const WIDEST = 4.3; // m; näin kauas keskilinjasta väistetään
const PASS = { ahead: 11, side: 1.5 }; // m; näin läheltä edellä ajava ohitetaan
const REACH = { along: 1.9, across: 0.72, height: 0.9 }; // m; kahden pyörän kosketus
const CLOSE = { from: 25, to: 110, slower: 0.09, faster: 0.07 }; // vastustaja hellittää karattuaan ja kirii jäätyään (m ja osuus vauhdista)

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smooth = (value, [from, to]) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const turnTo = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Suurin vauhti radan joka kohdassa, kun mutkavauhti on bold ja jarrutus alkaa ajoissa. */
function limitsOf(samples, spacing, bold, top) {
  const count = samples.length;
  const limits = samples.map((_, i) => {
    const [a, b] = [samples[(i + count - 3) % count].tangent, samples[(i + 3) % count].tangent];
    const turn = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z));
    return Math.min(Math.sqrt((bold * 6 * spacing) / Math.max(turn, 1e-6)), top);
  });
  for (let i = 2 * count - 1; i >= 0; i--) limits[i % count] = Math.min(limits[i % count], Math.sqrt(limits[(i + 1) % count] ** 2 + BRAKING * spacing));
  return limits;
}

/**
 * Kaksi pyörää ei aja toistensa läpi: rinnakkain ne työntyvät erilleen, ja perään ajava hidastuu edellä menevän vauhtiin.
 * Kosketus ei kaada kumpaakaan. Palauttaa, osuivatko ne.
 */
export function touch(one, other, dt) {
  const [dx, dz] = [other.x - one.x, other.z - one.z];
  if (dx * dx + dz * dz > REACH.along ** 2 || Math.abs(other.y - one.y) > REACH.height) return false;
  const [sin, cos] = [Math.sin(one.heading), Math.cos(one.heading)];
  const along = -dx * sin - dz * cos;
  const across = dx * cos - dz * sin;
  if (Math.abs(across) > REACH.across) return false;
  const apart = (Math.sign(across) || 1) * Math.min((REACH.across - Math.abs(across)) / 2, 1.6 * dt);
  one.x -= cos * apart;
  one.z += sin * apart;
  other.x += cos * apart;
  other.z -= sin * apart;
  const [front, rear] = along > 0 ? [other, one] : [one, other];
  if (Math.abs(along) > 0.9 && rear.speed > front.speed) rear.speed += (front.speed - rear.speed) * (1 - Math.exp(-9 * dt));
  return true;
}

/** Vastustajat kentälle. riders: { bike, engine, braking, paint, travelled (m lähdöstä), finished (s tai null) }. */
export function createRivals(level, track) {
  const { samples, length } = track;
  const count = samples.length;
  const spacing = length / count;
  const driver = driverOf(level);
  const [origin] = samples;
  const riders = RIVALS.map(({ bold, top, start, line, delay, paint }) => {
    const bike = driver.create({
      x: origin.position.x + origin.right.x * start, y: origin.position.y, z: origin.position.z + origin.right.z * start,
      heading: Math.atan2(-origin.tangent.x, -origin.tangent.z),
    });
    return {
      bike, paint, start, line, delay, engine: driver.createEngine(), ground: groundOf(track, level.ride), limits: limitsOf(samples, spacing, bold, top),
      index: 0, travelled: 0, side: start, braking: false, finished: null,
    };
  });
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  const player = { index: 0, travelled: 0 };
  let time = 0;

  const advance = (state, { x, z }) => {
    const next = nearestSample(samples, x, z, state.index, 10);
    state.travelled += (((next - state.index + count * 1.5) % count) - count / 2) * spacing;
    state.index = next;
  };
  const sideOf = ({ x, z }, index) => {
    const { position, right } = samples[index];
    return (x - position.x) * right.x + (z - position.z) * right.z;
  };

  /** Mille kohdalle rataa kuljettaja tähtää: oma linja, tai ohi edellä ajavasta. */
  function aimSide(rider, others) {
    const home = rider.start + (rider.line - rider.start) * smooth(rider.travelled, SETTLE);
    const own = sideOf(rider.bike, rider.index);
    let wanted = home;
    let nearest = PASS.ahead;
    for (const other of others) {
      const ahead = other.travelled - rider.travelled;
      if (ahead < 0.5 || ahead > nearest || other.speed > rider.bike.speed + 1) continue;
      if (Math.abs(other.side - own) > PASS.side + 0.3) continue;
      nearest = ahead;
      const way = Math.sign(own - other.side) || Math.sign(home - other.side) || 1;
      wanted = other.side + way * PASS.side;
      if (Math.abs(wanted) > WIDEST) wanted = other.side - way * PASS.side;
    }
    return clamp(wanted, -WIDEST, WIDEST);
  }

  return {
    riders,
    /** Ajaa vastustajia eteenpäin. vehicle on pelaajan pyörä, ja sekin tuntee kosketuksen. */
    update(vehicle, dt) {
      time += dt;
      advance(player, vehicle);
      const field = [{ rider: null, travelled: player.travelled, side: sideOf(vehicle, player.index), speed: vehicle.speed },
        ...riders.map((rider) => ({ rider, travelled: rider.travelled, side: sideOf(rider.bike, rider.index), speed: rider.bike.speed }))];
      for (const rider of riders) {
        const { bike, limits, engine, ground } = rider;
        const speed = Math.hypot(bike.speed, bike.sideSpeed);
        const wanted = aimSide(rider, field.filter((other) => other.rider !== rider));
        rider.side += clamp(wanted - rider.side, -2.6 * dt, 2.6 * dt);
        const { position, right } = samples[(rider.index + Math.round((5 + speed * 0.6) / spacing)) % count];
        const error = turnTo(Math.atan2(bike.x - position.x - right.x * rider.side, bike.z - position.z - right.z * rider.side) - bike.heading - bike.driftAngle);
        const lead = rider.travelled - player.travelled;
        const pace = 1 - CLOSE.slower * smooth(lead, [CLOSE.from, CLOSE.to]) + CLOSE.faster * smooth(-lead, [CLOSE.from, CLOSE.to]);
        // Maalin jälkeen rullataan pois alta.
        const limit = rider.finished === null ? limits[rider.index] * pace : 7;
        input.throttle = time < rider.delay ? 0 : clamp((limit - speed) * 0.8, 0, 1);
        input.brake = clamp((speed - limit - 1.5) * 0.4, 0, 1);
        input.steer = clamp(error * 5, -1, 1);
        rider.braking = input.brake > 0;
        driver.update(bike, input, dt, ground);
        driver.updateEngine(engine, bike, input, dt);
        advance(rider, bike);
        if (rider.finished === null && rider.travelled >= length + FINISH_SAMPLE * spacing) rider.finished = time;
      }
      for (let i = 0; i < riders.length; i++) {
        touch(vehicle, riders[i].bike, dt);
        for (let j = i + 1; j < riders.length; j++) touch(riders[i].bike, riders[j].bike, dt);
      }
    },
    /** Pelaajan sija juuri nyt, 1 on ensimmäinen. */
    place: () => 1 + riders.filter(({ travelled }) => travelled > player.travelled).length,
  };
}
