import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';
import { velocityOf } from './vehicle.js';

// Auton kulmat keskipisteestä: [eteenpäin, oikealle]
const CORNERS = [[2.25, -0.82], [2.25, 0.82], [-2.25, -0.88], [-2.25, 0.88]];
const BOUNCE = 0.2;
const FRICTION = 0.22;

// Pehmeä piennar jarruttaa sitä enemmän, mitä kauempana tieltä auto on.
const SOFT_START = ROAD_WIDTH / 2 + 0.3;
const SOFT_FULL = EDGE_OFFSET - 1.5;
const SOFT_DRAG = 3; // m/s²
const SOFT_SPEED_DRAG = 0.35; // 1/s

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
  const { position, right } = samples[nearestSample(samples, x, z, from, 5)];
  return { right, lateral: (x - position.x) * right.x + (z - position.z) * right.z };
}

/** Auton kulman paikka auton keskipisteestä maailman akseleilla. */
const cornerOffset = ([ahead, side], sin, cos) => ({ rx: -sin * ahead + cos * side, rz: -cos * ahead - sin * side });

/** Auton lähimmän kulman etäisyys radan reunasta (m), kun auto on näytepisteen from kohdalla. */
export function edgeGap(samples, { x, z, heading }, from) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return Math.min(...CORNERS.map((corner) => {
    const { rx, rz } = cornerOffset(corner, sin, cos);
    return EDGE_OFFSET - Math.abs(lateralOffset(samples, x + rx, z + rz, from).lateral);
  }));
}

/** Tien reunat: hidastava piennar ja sen takana seinä vakioetäisyydellä keskilinjasta. */
export function createBarriers(samples) {
  let current = null; // auton viimeisin kohta radalla

  function slowDown(car, dt) {
    const { lateral } = lateralOffset(samples, car.x, car.z, current);
    const depth = Math.min(Math.max((Math.abs(lateral) - SOFT_START) / (SOFT_FULL - SOFT_START), 0), 1);
    const speed = Math.hypot(car.speed, car.sideSpeed);
    if (depth === 0 || speed < 0.01) return;
    const drag = depth * (SOFT_DRAG + SOFT_SPEED_DRAG * speed) * dt;
    const keep = Math.max(1 - drag / speed, 0);
    car.speed *= keep;
    car.sideSpeed *= keep;
  }

  return {
    /** Kutsutaan, kun auto siirretään toiseen paikkaan. */
    reset() {
      current = null;
    },

    /** Auton etäisyys keskilinjasta; oikea puoli on positiivinen. */
    offsetOf: ({ x, z }) => (current === null ? 0 : lateralOffset(samples, x, z, current).lateral),

    /** Siirtää auton lähellä olevan pisteen, kuten kameran, takaisin radan reunojen sisään. */
    keepInside(point) {
      if (current === null) return;
      const { position, right } = samples[nearestSample(samples, point.x, point.z, current, 14)];
      const lateral = (point.x - position.x) * right.x + (point.z - position.z) * right.z;
      const excess = lateral - Math.min(Math.max(lateral, -EDGE_OFFSET), EDGE_OFFSET);
      point.x -= right.x * excess;
      point.z -= right.z * excess;
    },

    /** Hidastaa autoa pientareella ja törmäyttää sen reunaan jäykkänä kappaleena. */
    collide(car, dt) {
      current = nearestSample(samples, car.x, car.z, current ?? 0, current === null ? samples.length : 8);
      slowDown(car, dt);
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      const velocity = velocityOf(car);
      const { yawInertia } = car.handling;
      let touched = false;

      for (const corner of CORNERS) {
        const { rx, rz } = cornerOffset(corner, sin, cos);
        const { right, lateral } = lateralOffset(samples, car.x + rx, car.z + rz, current);
        const depth = Math.abs(lateral) - EDGE_OFFSET;
        if (depth <= 0) continue;
        touched = true;

        // Normaali osoittaa reunasta tielle, tangentti reunaa pitkin.
        const inward = -Math.sign(lateral);
        const nx = right.x * inward;
        const nz = right.z * inward;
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
        const push = (-(1 + BOUNCE) * closing) / (1 + normalArm ** 2 / yawInertia);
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
    },
  };
}
