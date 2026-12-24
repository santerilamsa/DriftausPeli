import { heightAt } from './elevation.js';
import { ROAD_ROOM } from './room.js';
import { AXLE, TRACK, velocityOf, wheelPositions } from './vehicle.js';

// Auton kulmat keskipisteestä: [eteenpäin, oikealle]
const CORNERS = [[2.25, -0.82], [2.25, 0.82], [-2.25, -0.88], [-2.25, 0.88]];
const BOUNCE = 0.2;
const FRICTION = 0.22;
const BANK_TURN = 0.45; // näin suuri osa lumivallin voimasta kääntää autoa: perä tai keula vallissa ei saa pyöräyttää sitä

/** Pistettä (x, z) lähin radan näytepiste, haettuna kohdan from ympäriltä. */
export function nearestSample(samples, x, z, from, reach) {
  const count = samples.length;
  let best = from;
  let bestDistance = Infinity;
  for (let i = from - reach; i <= from + reach; i++) {
    const index = ((i % count) + count) % count;
    const { position } = samples[index];
    const distance = (position.x - x) ** 2 + (position.z - z) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/** Pisteen sivusiirtymä keskilinjasta näytepisteen from lähellä; oikea puoli on positiivinen. */
function lateralOffset(samples, x, z, from) {
  const index = nearestSample(samples, x, z, from, 5);
  const { position, right } = samples[index];
  return { index, right, lateral: (x - position.x) * right.x + (z - position.z) * right.z };
}

const sideOf = (lateral) => (lateral < 0 ? -1 : 1);

/** Auton kulman paikka auton keskipisteestä maailman akseleilla. */
const cornerOffset = ([ahead, side], sin, cos) => ({ rx: -sin * ahead + cos * side, rz: -cos * ahead - sin * side });

/** Auton lähimmän kulman etäisyys radan reunasta (m), kun auto on näytepisteen from kohdalla. */
export function edgeGap(samples, { x, z, heading }, from, room = ROAD_ROOM) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return Math.min(...CORNERS.map((corner) => {
    const { rx, rz } = cornerOffset(corner, sin, cos);
    const { lateral, index } = lateralOffset(samples, x + rx, z + rz, from);
    return room.edgeAt(sideOf(lateral), index) - Math.abs(lateral);
  }));
}

/** Tien reunat: hidastava piennar tai turva-alue ja sen takana seinä. room kertoo niiden mitat. */
export function createBarriers(samples, room = ROAD_ROOM) {
  let current = null; // auton viimeisin kohta radalla
  const hilly = samples.some(({ grade }) => grade);
  /** Pehmeä valli näytepisteen index kohdalla. Kovan esteen kohdalla sen syvyys on 0. */
  const bankOf = room.bankAt ?? (() => room.bank);

  /** Asettaa auton neljän pyörän varaan tien pinnalle. Tasaisella radalla korkeus ja kaltevuus pysyvät nollina. */
  function rest(car) {
    const [frontLeft, frontRight, rearLeft, rearRight] = wheelPositions(car).map(({ x, z }) => heightAt(samples, x, z, current));
    car.y = (frontLeft + frontRight + rearLeft + rearRight) / 4;
    car.climb = (frontLeft + frontRight - rearLeft - rearRight) / (4 * AXLE);
    car.bank = (frontLeft + rearLeft - frontRight - rearRight) / (4 * TRACK);
  }

  function slowDown(car, dt) {
    const { lateral, index } = lateralOffset(samples, car.x, car.z, current);
    const { depth, drag: flat, speedDrag } = room.groundAt(sideOf(lateral), index, Math.abs(lateral));
    const speed = Math.hypot(car.speed, car.sideSpeed);
    if (depth === 0 || speed < 0.01) return;
    const drag = depth * (flat + speedDrag * speed) * dt;
    const keep = Math.max(1 - drag / speed, 0);
    car.speed *= keep;
    car.sideSpeed *= keep;
  }

  /**
   * Pehmeä lumivalli: lumi työntää kulmaa takaisin sitä enemmän, mitä syvemmällä se on, ja jarruttaa sen liikettä.
   * Osuma lasketaan törmäykseksi vasta, kun kulma painuu lumeen syvälle.
   */
  function plough(car, velocity, { push, drag, hard }, { rx, rz, past, nx, nz }, dt) {
    const { yawInertia } = car.handling;
    const vx = velocity.x + car.yawRate * rz;
    const vz = velocity.z - car.yawRate * rx;
    const outward = Math.max(-(vx * nx + vz * nz), 0);
    const along = vx * -nz + vz * nx;
    const deep = Math.min(past, 1.5);
    const back = Math.min((push * past + drag * deep * outward) * dt, outward + push * past * dt);
    const slow = -along * Math.min(0.12 * drag * deep * dt, 1);
    velocity.x += nx * back - nz * slow;
    velocity.z += nz * back + nx * slow;
    car.yawRate += (BANK_TURN * ((rz * nx - rx * nz) * back + (rz * -nz - rx * nx) * slow)) / yawInertia;
    if (past > hard) car.impact = Math.max(car.impact, outward);
    if (past > (car.plough?.depth ?? 0)) car.plough = { x: car.x + rx, z: car.z + rz, depth: past, speed: Math.hypot(vx, vz) };
  }

  return {
    /** Kutsutaan, kun auto siirretään toiseen paikkaan. */
    reset() {
      current = null;
    },

    /** Seuraa autoa, jota ajomalli ei liikuta: reunat, korkeus ja pinta haetaan sen kohdalta. */
    follow({ x, z }) {
      current = nearestSample(samples, x, z, current ?? 0, current === null ? samples.length : 8);
    },

    /** Tien pinnan korkeus auton lähellä olevassa pisteessä. */
    levelAt: ({ x, z }) => (hilly && current !== null ? heightAt(samples, x, z, nearestSample(samples, x, z, current, 14)) : 0),

    /** Alustan epätasaisuus auton kohdalla: 0 = ajorata, 1 = pehmeä piennar. */
    roughAt({ x, z }) {
      if (current === null) return 0;
      const { lateral, index } = lateralOffset(samples, x, z, current);
      return room.roughAt(sideOf(lateral), index, Math.abs(lateral));
    },

    /** Siirtää auton lähellä olevan pisteen, kuten kameran, takaisin radan reunojen sisään. */
    keepInside(point) {
      if (current === null) return;
      const index = nearestSample(samples, point.x, point.z, current, 14);
      const { position, right } = samples[index];
      const lateral = (point.x - position.x) * right.x + (point.z - position.z) * right.z;
      const beyond = (side) => bankOf(side, index)?.view ?? 0; // matalan vallin yli kamera saa mennä
      const excess = lateral - Math.min(Math.max(lateral, -room.edgeAt(-1, index) - beyond(-1)), room.edgeAt(1, index) + beyond(1));
      point.x -= right.x * excess;
      point.z -= right.z * excess;
    },

    /** Hidastaa autoa pientareella ja törmäyttää sen reunaan jäykkänä kappaleena. */
    collide(car, dt) {
      this.follow(car);
      slowDown(car, dt);
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      const velocity = velocityOf(car);
      const { yawInertia } = car.handling;
      let touched = false;
      car.plough = null;

      for (const corner of CORNERS) {
        const { rx, rz } = cornerOffset(corner, sin, cos);
        const { right, lateral, index } = lateralOffset(samples, car.x + rx, car.z + rz, current);
        const side = sideOf(lateral);
        let past = Math.abs(lateral) - room.edgeAt(side, index);
        if (past <= 0) continue;
        touched = true;
        const soft = bankOf(side, index);
        if (soft?.depth > 0) {
          plough(car, velocity, soft, { rx, rz, past, nx: right.x * -side, nz: right.z * -side }, dt);
          past -= soft.depth;
          if (past <= 0) continue;
        }

        // Normaali osoittaa reunasta tielle, tangentti reunaa pitkin.
        const inward = -side;
        let nx = right.x * inward;
        let nz = right.z * inward;
        let depth = past;
        if (room.wallNormal) {
          const normal = room.wallNormal(side, index);
          depth *= normal.x * nx + normal.z * nz;
          ({ x: nx, z: nz } = normal);
        }
        car.x += nx * depth;
        car.z += nz * depth;

        const vx = velocity.x + car.yawRate * rz;
        const vz = velocity.z - car.yawRate * rx;
        const closing = vx * nx + vz * nz;
        if (closing >= 0) continue;

        const tx = -nz;
        const tz = nx;
        const normalArm = rz * nx - rx * nz;
        const tangentArm = rz * tx - rx * tz;
        const push = (-(1 + (soft?.depth > 0 ? 0 : BOUNCE)) * closing) / (1 + normalArm ** 2 / yawInertia);
        const stop = -(vx * tx + vz * tz) / (1 + tangentArm ** 2 / yawInertia);
        const drag = Math.min(Math.max(stop, -FRICTION * push), FRICTION * push);

        velocity.x += nx * push + tx * drag;
        velocity.z += nz * push + tz * drag;
        car.yawRate += (normalArm * push + tangentArm * drag) / yawInertia;
        car.impact = Math.max(car.impact, -closing);
      }

      if (touched) {
        car.speed = -sin * velocity.x - cos * velocity.z;
        car.sideSpeed = -cos * velocity.x + sin * velocity.z;
      }
      if (hilly) rest(car);
    },
  };
}
