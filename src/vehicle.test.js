import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOP_SPEED, createVehicle, updateVehicle } from './vehicle.js';

function drive(car, controls, seconds, fps = 60) {
  const input = { throttle: 0, brake: 0, steer: 0, ...controls };
  for (let i = 0; i < seconds * fps; i++) updateVehicle(car, input, 1 / fps);
  return car;
}

test('kaasu kiihdyttää eteenpäin huippunopeuteen asti', () => {
  const car = drive(createVehicle(), { throttle: 1 }, 4);
  assert.ok(car.z < -20 && Math.abs(car.x) < 1e-9);
  assert.ok(car.speed > 20);
  drive(car, { throttle: 1 }, 60);
  assert.ok(car.speed <= TOP_SPEED);
});

test('jarru pysäyttää ja siirtyy sitten peruutukseen', () => {
  const car = drive(createVehicle(), { throttle: 1 }, 3);
  drive(car, { brake: 1 }, 5);
  assert.ok(car.speed < 0);
});

test('auto rullaa pysähdyksiin ilman kaasua', () => {
  const car = drive(createVehicle(), { throttle: 1 }, 2);
  assert.equal(drive(car, {}, 40).speed, 0);
});

test('ohjaus vasemmalle vie vasemmalle ja oikealle oikealle', () => {
  assert.ok(drive(createVehicle(), { throttle: 1, steer: 1 }, 1.5).x < -0.5);
  assert.ok(drive(createVehicle(), { throttle: 1, steer: -1 }, 1.5).x > 0.5);
});

test('paikallaan oleva auto ei käänny', () => {
  assert.equal(drive(createVehicle(), { steer: 1 }, 2).heading, 0);
});

test('ajotuntuma on sama eri ruudunpäivitysnopeuksilla', () => {
  const slow = drive(createVehicle(), { throttle: 1, steer: 0.5 }, 4, 30);
  const fast = drive(createVehicle(), { throttle: 1, steer: 0.5 }, 4, 120);
  assert.ok(Math.hypot(slow.x - fast.x, slow.z - fast.z) < 0.1);
});
