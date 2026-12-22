import { YAW_INERTIA, velocityOf } from './vehicle.js';

// Auton kulmat keskipisteestä: [eteenpäin, oikealle]
const CORNERS = [[2.25, -0.82], [2.25, 0.82], [-2.25, -0.88], [-2.25, 0.88]];
const BOUNCE = 0.2;
const FRICTION = 0.22;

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

/** Tien kaiteet: kaksi seinää, jotka kulkevat vakioetäisyydellä keskilinjasta. */
export function createBarriers(samples, offset) {
  let current = null; // auton viimeisin kohta radalla

  /** Pisteen sivusiirtymä keskilinjasta; oikea puoli on positiivinen. */
  function lateralOffset(x, z, from) {
    const { position, right } = samples[nearestSample(samples, x, z, from, 5)];
    return { right, lateral: (x - position.x) * right.x + (z - position.z) * right.z };
  }

  return {
    /** Kutsutaan, kun auto siirretään toiseen paikkaan. */
    reset() {
      current = null;
    },

    /** Työntää auton kaiteen sisäpuolelle ja muuttaa sen nopeutta jäykän kappaleen törmäyksenä. */
    collide(car) {
      current = nearestSample(samples, car.x, car.z, current ?? 0, current === null ? samples.length : 8);
      const sin = Math.sin(car.heading);
      const cos = Math.cos(car.heading);
      const velocity = velocityOf(car);
      let touched = false;

      for (const [ahead, side] of CORNERS) {
        const rx = -sin * ahead + cos * side;
        const rz = -cos * ahead - sin * side;
        const { right, lateral } = lateralOffset(car.x + rx, car.z + rz, current);
        const depth = Math.abs(lateral) - offset;
        if (depth <= 0) continue;
        touched = true;

        // Normaali osoittaa kaiteesta tielle, tangentti kaidetta pitkin.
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
        const push = (-(1 + BOUNCE) * closing) / (1 + normalArm ** 2 / YAW_INERTIA);
        const stop = -(vx * tx + vz * tz) / (1 + tangentArm ** 2 / YAW_INERTIA);
        const drag = Math.min(Math.max(stop, -FRICTION * push), FRICTION * push);

        velocity.x += nx * push + tx * drag;
        velocity.z += nz * push + tz * drag;
        car.yawRate += (normalArm * push + tangentArm * drag) / YAW_INERTIA;
        car.impact = Math.max(car.impact, -closing);
      }

      if (touched) {
        car.speed = -sin * velocity.x - cos * velocity.z;
        car.sideSpeed = -cos * velocity.x + sin * velocity.z;
      }
    },
  };
}
