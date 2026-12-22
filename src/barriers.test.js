import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers } from './barriers.js';
import { LEVELS } from './levels.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { YAW_INERTIA, createVehicle, updateVehicle } from './vehicle.js';

const { samples } = createTrack(LEVELS[0].points);
const speedOf = (car) => Math.hypot(car.speed, car.sideSpeed);
const energyOf = (car) => speedOf(car) ** 2 + YAW_INERTIA * car.yawRate ** 2;

/** Suora tie -z-suuntaan, reunat x = ±10,4. */
const straight = Array.from({ length: 1000 }, (_, i) => ({
  position: { x: 0, z: 100 - i }, right: { x: 1, z: 0 },
}));

function simulate(car, barriers, seconds, controls) {
  let fastest = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const input = typeof controls === 'function' ? controls(t) : controls;
    updateVehicle(car, { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...input }, 1 / 60, barriers);
    fastest = Math.max(fastest, car.impact);
  }
  return fastest;
}

test('loiva osuma raapaisee reunaa ja auto jatkaa matkaa', () => {
  const car = createVehicle({ x: 5, heading: -0.15 });
  car.speed = 25;
  const impact = simulate(car, createBarriers(straight), 1.6, {});
  assert.ok(impact > 1);
  assert.ok(speedOf(car) > 8, `nopeus ${speedOf(car)}`);
  assert.ok(car.x < EDGE_OFFSET && car.z < -30);
});

test('kohtisuora törmäys pysäyttää, ja autolla pääsee peruuttamaan pois', () => {
  const car = createVehicle({ heading: -Math.PI / 2 });
  car.speed = 20;
  const barriers = createBarriers(straight);
  simulate(car, barriers, 1, {});
  assert.ok(speedOf(car) < 6, `nopeus ${speedOf(car)}`);
  simulate(car, barriers, 2, { throttle: 1 });
  const stuck = car.x;
  simulate(car, barriers, 2.5, { brake: 1 });
  assert.ok(car.x < stuck - 2, `${stuck} -> ${car.x}`);
});

test('törmäys ei lisää liike-energiaa', () => {
  for (let heading = -3; heading <= 3; heading += 0.25) {
    const car = createVehicle({ heading });
    car.speed = 30;
    const barriers = createBarriers(straight);
    for (let i = 0; i < 180; i++) {
      const before = energyOf(car);
      updateVehicle(car, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, 1 / 60, barriers);
      assert.ok(energyOf(car) <= before + 1e-9, `suunta ${heading}: ${before} -> ${energyOf(car)}`);
    }
  }
});

test('auto ei pääse radan reunan yli satunnaisella ajolla', () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = samples[0];
  const car = createVehicle({
    x: start.position.x, z: start.position.z, heading: Math.atan2(-start.tangent.x, -start.tangent.z),
  });
  const barriers = createBarriers(samples);
  let input = {};
  let hits = 0;
  for (let i = 0; i < 60 * 120; i++) {
    if (i % 40 === 0) {
      input = {
        throttle: random() < 0.75 ? 1 : 0,
        brake: random() < 0.15 ? 1 : 0,
        steer: Math.floor(random() * 3) - 1,
        handbrake: random() < 0.2 ? 1 : 0,
      };
    }
    updateVehicle(car, input, 1 / 60, barriers);
    if (car.impact > 1) hits++;
    const distance = Math.min(...samples.map(({ position }) => Math.hypot(position.x - car.x, position.z - car.z)));
    assert.ok(distance < EDGE_OFFSET, `etäisyys keskilinjasta ${distance}`);
  }
  assert.ok(hits > 0);
});

test('piennar hidastaa mutta ei jätä autoa jumiin', () => {
  const place = (x) => {
    const car = createVehicle({ x });
    car.speed = 25;
    return car;
  };
  const onRoad = place(2);
  const onVerge = place(8.5);
  simulate(onRoad, createBarriers(straight), 1, {});
  simulate(onVerge, createBarriers(straight), 1, {});
  assert.ok(onVerge.speed < onRoad.speed - 5);
  onVerge.speed = 0;
  simulate(onVerge, createBarriers(straight), 3, { throttle: 1 });
  assert.ok(onVerge.speed > 5);
});
