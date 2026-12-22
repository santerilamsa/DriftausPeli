/**
 * Auton ajomalli ilman piirtoa. Pito on toistaiseksi täydellinen; luisu tulee omassa askeleessaan.
 * Yksiköt: metri, sekunti, radiaani. Suunta 0 osoittaa -z:aan, ja positiivinen kulma kääntää vasemmalle.
 */
export const WHEELBASE = 2.7;
export const WHEEL_RADIUS = 0.33;
export const TOP_SPEED = 52;

const ENGINE = 8.5;
const BRAKE = 12;
const REVERSE_ACCELERATION = 4;
const REVERSE_SPEED = 9;
const ROLLING_DRAG = 0.9;
const MAX_STEER = 0.55;
const MAX_LATERAL = 10; // suurin sivuttaiskiihtyvyys, joka rajaa ohjausta kovassa vauhdissa
const STEER_RATE = 6;
const MAX_STEP = 1 / 120;

const approach = (value, target, amount) =>
  value < target ? Math.min(value + amount, target) : Math.max(value - amount, target);

export function createVehicle({ x = 0, z = 0, heading = 0 } = {}) {
  return { x, z, heading, speed: 0, steer: 0, wheelSpin: 0, acceleration: 0, lateral: 0 };
}

function step(car, { throttle, brake, steer }, dt) {
  const before = car.speed;

  if (throttle > 0) {
    // Kaasu jarruttaa ensin, jos auto vielä peruuttaa.
    if (car.speed < 0) car.speed = approach(car.speed, 0, BRAKE * throttle * dt);
    else car.speed += ENGINE * throttle * (1 - (car.speed / TOP_SPEED) ** 2) * dt;
  }
  if (brake > 0) {
    if (car.speed > 0) car.speed = approach(car.speed, 0, BRAKE * brake * dt);
    else if (throttle === 0) car.speed = approach(car.speed, -REVERSE_SPEED, REVERSE_ACCELERATION * brake * dt);
  }
  if (throttle === 0 && brake === 0) {
    car.speed = approach(car.speed, 0, (ROLLING_DRAG + Math.abs(car.speed) * 0.04) * dt);
  }
  car.acceleration = (car.speed - before) / dt;

  const grip = Math.atan((WHEELBASE * MAX_LATERAL) / Math.max(car.speed ** 2, 1));
  const limit = Math.min(MAX_STEER, grip);
  car.steer += (steer * limit - car.steer) * (1 - Math.exp(-STEER_RATE * dt));

  // Pyörämalli auton keskipisteen suhteen
  const slip = Math.atan(Math.tan(car.steer) / 2);
  const yawRate = (car.speed * Math.cos(slip) * Math.tan(car.steer)) / WHEELBASE;
  car.heading += yawRate * dt;
  car.lateral = yawRate * car.speed;
  car.x -= Math.sin(car.heading + slip) * car.speed * dt;
  car.z -= Math.cos(car.heading + slip) * car.speed * dt;
  car.wheelSpin = (car.wheelSpin - (car.speed / WHEEL_RADIUS) * dt) % (Math.PI * 2);
}

/** Edistää ajomallia lyhyin askelin, jotta ajotuntuma ei riipu ruudunpäivityksestä. */
export function updateVehicle(car, controls, dt) {
  const steps = Math.ceil(dt / MAX_STEP);
  for (let i = 0; i < steps; i++) step(car, controls, dt / steps);
}
