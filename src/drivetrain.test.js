import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDLE_RPM, MAX_RPM, createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const NEUTRAL = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

function drive(car, engine, input, seconds) {
  const gears = [];
  const controls = { ...NEUTRAL, ...input };
  for (let i = 0; i < seconds * 60; i++) {
    updateVehicle(car, controls, 1 / 60);
    updateDrivetrain(engine, car, controls, 1 / 60);
    assert.ok(engine.rpm >= IDLE_RPM - 1 && engine.rpm <= MAX_RPM);
    if (gears.at(-1) !== engine.gear) gears.push(engine.gear);
  }
  return gears;
}

test('paikallaan moottori käy tyhjäkäyntiä', () => {
  const engine = createDrivetrain();
  drive(createVehicle(), engine, {}, 2);
  assert.ok(Math.abs(engine.rpm - IDLE_RPM) < 1);
});

test('kiihdytys vaihtaa vaihteet järjestyksessä ja jarrutus takaisin', () => {
  const car = createVehicle();
  const engine = createDrivetrain();
  assert.deepEqual(drive(car, engine, { throttle: 1 }, 25), [0, 1, 2, 3, 4]);
  const down = drive(car, engine, { brake: 1 }, 4);
  assert.deepEqual(down, [...down].sort((a, b) => b - a));
  assert.equal(engine.gear, 0);
});

test('vaihteisto ei sahaa tasaisessa vauhdissa', () => {
  for (let speed = 2; speed < 50; speed += 0.5) {
    const engine = createDrivetrain();
    const car = { speed, rearSlide: 0 };
    const input = { ...NEUTRAL, throttle: 1 };
    for (let i = 0; i < 300; i++) updateDrivetrain(engine, car, input, 1 / 60);
    const settled = engine.gear;
    for (let i = 0; i < 300; i++) {
      updateDrivetrain(engine, car, input, 1 / 60);
      assert.equal(engine.gear, settled, `nopeus ${speed}`);
    }
  }
});
