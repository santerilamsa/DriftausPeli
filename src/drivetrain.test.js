import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { ENGINE_IDS, engineOf } from './engines.js';
import { RIDES } from './rides.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const NEUTRAL = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
// Muilla ajoneuvoilla ei ole vaihteita (beltDrive.js).
const GEARED = ENGINE_IDS.filter((id) => !RIDES.some(({ sound }) => sound === id));
const forEachEngine = (name, check) => GEARED.forEach((id) => test(`${name}: ${id}`, () => check(engineOf(id))));

function drive(car, engine, input, seconds) {
  const gears = [];
  const controls = { ...NEUTRAL, ...input };
  const { idle, limit } = engine.spec;
  for (let i = 0; i < seconds * 60; i++) {
    updateVehicle(car, controls, 1 / 60);
    // Moottori vain lukee autoa: jäädytetty kopio kaataisi testin, jos ääni muuttaisi ajettavuutta.
    updateDrivetrain(engine, Object.freeze({ ...car }), controls, 1 / 60);
    assert.ok(engine.rpm >= idle - 1 && engine.rpm <= limit);
    assert.ok(engine.load >= 0 && engine.load <= 1);
    if (gears.at(-1) !== engine.gear) gears.push(engine.gear);
  }
  return gears;
}

forEachEngine('paikallaan moottori käy tyhjäkäyntiä', (spec) => {
  const engine = createDrivetrain(spec);
  drive(createVehicle(), engine, {}, 2);
  assert.ok(Math.abs(engine.rpm - spec.idle) < 1);
});

forEachEngine('kiihdytys vaihtaa vaihteet järjestyksessä ja jarrutus takaisin', (spec) => {
  const car = createVehicle();
  const engine = createDrivetrain(spec);
  const up = drive(car, engine, { throttle: 1 }, 25);
  assert.ok(up.length >= 3);
  assert.deepEqual(up, up.map((_, i) => i));
  const down = drive(car, engine, { brake: 1 }, 4);
  assert.deepEqual(down, [...down].sort((a, b) => b - a));
  assert.equal(engine.gear, 0);
});

forEachEngine('vaihteisto ei sahaa tasaisessa vauhdissa', (spec) => {
  for (const rearSlide of [0, 0.3]) {
    for (let speed = 2; speed < 50; speed += 0.5) {
      const engine = createDrivetrain(spec);
      const input = { ...NEUTRAL, throttle: 1 };
      for (let i = 0; i < 300; i++) updateDrivetrain(engine, { speed, rearSlide }, input, 1 / 60);
      const settled = engine.gear;
      for (let i = 0; i < 300; i++) {
        updateDrivetrain(engine, { speed, rearSlide }, input, 1 / 60);
        assert.equal(engine.gear, settled, `nopeus ${speed}`);
      }
    }
  }
});

forEachEngine('luisussa rajoitin katkoo, kunnes vaihde vaihtuu', (spec) => {
  const engine = createDrivetrain(spec);
  const car = { speed: 0, rearSlide: 0.9 };
  let cuts = 0;
  let last = 0;
  for (let i = 0; i < 600; i++) {
    car.speed = Math.min(car.speed + 0.2, 30);
    updateDrivetrain(engine, car, { ...NEUTRAL, throttle: 1 }, 1 / 60);
    if (engine.cut > last) cuts++;
    last = engine.cut;
  }
  assert.ok(cuts > 2);
  assert.ok(engine.gear > 0);
  assert.equal(engine.cut, 0);
});
