import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOP_SPEED, createVehicle, updateVehicle, wheelPositions } from './vehicle.js';

function drive(car, controls, seconds, fps = 60) {
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...controls };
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
  const car = drive(createVehicle(), { steer: 1 }, 2);
  assert.ok(Math.abs(car.heading) < 1e-9 && Math.hypot(car.x, car.z) < 1e-9);
});

test('ajotuntuma on sama eri ruudunpäivitysnopeuksilla', () => {
  const slow = drive(createVehicle(), { throttle: 1, steer: 0.5 }, 4, 30);
  const fast = drive(createVehicle(), { throttle: 1, steer: 0.5 }, 4, 120);
  assert.ok(Math.hypot(slow.x - fast.x, slow.z - fast.z) < 0.1);
});

const degrees = (radians) => (radians * 180) / Math.PI;

/** Vauhtia, käsijarrunykäys vasemmalle ja kaasu pohjaan. */
function startDrift() {
  const car = drive(createVehicle(), { throttle: 1 }, 3);
  drive(car, { handbrake: 1, steer: 1 }, 0.6);
  return drive(car, { throttle: 1, steer: 1 }, 1.5);
}

test('ilman kaasua auto pitää kiinni tiestä', () => {
  const car = drive(createVehicle(), { throttle: 1 }, 3);
  drive(car, { steer: 1 }, 1.5);
  assert.ok(Math.abs(degrees(car.driftAngle)) < 10);
});

test('kaasu ja ohjaus aloittavat driftin ilman käsijarrua', () => {
  for (const runUp of [1.5, 2, 3, 4]) {
    const car = drive(createVehicle(), { throttle: 1 }, runUp);
    drive(car, { throttle: 1, steer: 1 }, 1.4);
    for (let i = 0; i < 8; i++) {
      const angle = degrees(-car.driftAngle);
      assert.ok(angle > 20 && angle < 60, `luisukulma ${angle}, kiihdytys ${runUp} s`);
      drive(car, { throttle: 1, steer: 1 }, 0.5);
    }
  }
});

test('lyhyt ohjausliike kaasu pohjassa ei irrota takapäätä', () => {
  const car = drive(createVehicle(), { throttle: 1 }, 3);
  for (let i = 0; i < 6; i++) {
    drive(car, { throttle: 1, steer: i % 2 ? 1 : -1 }, 0.2);
    drive(car, { throttle: 1 }, 0.4);
    assert.ok(Math.abs(degrees(car.driftAngle)) < 10);
  }
});

test('käsijarru aloittaa driftin, ja kaasu pitää sen yllä pyörähtämättä', () => {
  const car = startDrift();
  for (let i = 0; i < 8; i++) {
    drive(car, { throttle: 1, steer: 1 }, 0.5);
    const angle = degrees(-car.driftAngle);
    assert.ok(angle > 25 && angle < 60, `luisukulma ${angle}`);
  }
  assert.ok(car.speed > 8);
});

test('etupyörät vastaohjaavat driftissä', () => {
  assert.ok(startDrift().steer < -0.1);
});

test('kaasun nosto oikaisee auton', () => {
  const car = drive(startDrift(), {}, 2.5);
  assert.ok(Math.abs(degrees(car.driftAngle)) < 3);
});

test('vastakkainen ohjaus vaihtaa driftin suunnan', () => {
  const car = drive(startDrift(), { throttle: 1, steer: -1 }, 2);
  assert.ok(degrees(car.driftAngle) > 25);
});

test('pelkkä kaasu ei heilauta autoa vastakkaiseen driftiin', () => {
  const car = startDrift();
  for (let i = 0; i < 60; i++) {
    drive(car, { throttle: 1 }, 0.1);
    assert.ok(degrees(car.driftAngle) < 10);
  }
});

test('takarenkaat raapivat driftissä mutta eivät tavallisessa ajossa', () => {
  assert.ok(startDrift().rearSlide > 0.8);
  const car = drive(createVehicle(), { throttle: 1 }, 3);
  drive(car, { steer: 1 }, 1.5);
  assert.ok(car.rearSlide < 0.08 && car.frontSlide === 0);
});

test('pyörät ovat oikeilla paikoillaan myös kääntyneessä autossa', () => {
  const [frontLeft, , , rearRight] = wheelPositions({ x: 10, z: 5, heading: Math.PI / 2 });
  // Keula osoittaa -x-suuntaan, jolloin vasen on +z.
  assert.ok(frontLeft.x < 10 && frontLeft.z > 5 && frontLeft.front);
  assert.ok(rearRight.x > 10 && rearRight.z < 5 && !rearRight.front);
});

test('ylämäki hidastaa ja alamäki vauhdittaa, mutta auto ei lähde itsekseen valumaan', () => {
  const [up, flat, down] = [0.08, 0, -0.08].map((climb) => drive(Object.assign(createVehicle(), { climb }), { throttle: 1 }, 4).speed);
  assert.ok(up < flat - 2 && down > flat + 2, `${up} ${flat} ${down}`);
  assert.ok(drive(Object.assign(createVehicle(), { climb: -0.08 }), {}, 5).speed < 0.02);
});

test('pyörät ovat tien pinnalla myös kaltevalla tiellä', () => {
  const [frontLeft, frontRight, rearLeft] = wheelPositions({ x: 0, y: 5, z: 0, heading: 0, climb: 0.1, bank: 0.02 });
  assert.ok(frontLeft.y > rearLeft.y && frontLeft.y > frontRight.y);
  assert.ok(Math.abs(frontLeft.y + rearLeft.y - 10 - 2 * 0.02 * 0.775) < 1e-9);
});
