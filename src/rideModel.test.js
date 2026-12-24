import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRide, updateRide } from './rideModel.js';
import { SLED } from './sled.js';

const NEUTRAL = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
const DT = 1 / 60;

/** Maa ilman reunoja: korkeus ja pinta annetaan. */
function openGround({ heightAt = () => 0, powder = 0, ice = 0 } = {}) {
  return { heightAt, collide: (ride) => Object.assign(ride, { powder, ice }) };
}
function drive(ride, input, seconds, ground = openGround(), each = () => {}) {
  for (let i = 0; i < seconds / DT; i++) {
    updateRide(ride, { ...NEUTRAL, ...input }, DT, ground);
    each(ride);
  }
  return ride;
}
const moving = (speed) => Object.assign(createRide({}, SLED), { speed });
const speedOf = ({ speed, sideSpeed }) => Math.hypot(speed, sideSpeed);

test('kaasu vie eteenpäin, jarru pysäyttää ja peruuttaa', () => {
  const ride = drive(createRide({}, SLED), { throttle: 1 }, 4);
  assert.ok(ride.speed > 18 && ride.z < -30, `${ride.speed}`);
  drive(ride, { throttle: 1 }, 20);
  assert.ok(ride.speed > 26 && ride.speed < SLED.topSpeed, `${ride.speed}`);
  drive(ride, { brake: 1 }, 5);
  assert.ok(ride.speed <= 0.6);
  drive(ride, { brake: 1 }, 2);
  assert.ok(ride.speed < -1 && ride.speed >= -SLED.reverse - 0.1);
});

test('paikallaan oleva kelkka pysyy paikallaan', () => {
  const ride = drive(createRide({}, SLED), {}, 5);
  assert.ok(Math.hypot(ride.x, ride.z) < 0.01 && Math.abs(ride.heading) < 1e-6);
});

test('pinnat eroavat: irtolumi hidastaa ja jäällä kääntyy ja jarruttaa huonommin', () => {
  const [base, soft, slick] = [{}, { powder: 1 }, { ice: 1 }].map(openGround);
  const top = (ground) => drive(createRide({}, SLED), { throttle: 1 }, 25, ground).speed;
  assert.ok(top(soft) < top(base) - 3);
  const turned = (ground) => {
    const ride = drive(moving(18), { steer: 1, throttle: 0.3 }, 1.2, ground);
    return Math.atan2(-ride.x, -ride.z);
  };
  assert.ok(turned(base) > turned(soft) && turned(soft) > turned(slick) && turned(slick) > 0.05);
  const left = (ground) => speedOf(drive(moving(20), { brake: 1 }, 1.2, ground));
  assert.ok(left(slick) > left(base) + 3);
});

test('perä luisuu kaasulla ulospäin ja asettuu, kun ohjaus lakkaa', () => {
  const ride = drive(moving(18), { steer: 1, throttle: 1 }, 1.2);
  assert.ok(ride.driftAngle < -0.3 && ride.driftAngle > -1.2, `${ride.driftAngle}`);
  drive(ride, {}, 1.5);
  assert.ok(Math.abs(ride.driftAngle) < 0.12, `${ride.driftAngle}`);
  const mirrored = drive(moving(18), { steer: -1, throttle: 1 }, 1.2);
  assert.ok(mirrored.driftAngle > 0.3);
});

test('kelkka ei pyörähdä eikä arvo karkaa, vaikka ohjaimia runnoo', () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const surface of [{}, { powder: 1 }, { ice: 1 }]) {
    const ride = createRide({}, SLED);
    for (let n = 0; n < 60; n++) {
      const input = { throttle: random(), brake: random() < 0.2 ? 1 : 0, steer: random() * 2 - 1, handbrake: random() < 0.3 ? 1 : 0 };
      drive(ride, input, 0.5, openGround(surface), ({ driftAngle }) => assert.ok(Math.abs(driftAngle) < 1.45, `${driftAngle}`));
    }
    for (const value of ['x', 'y', 'z', 'speed', 'sideSpeed', 'tilt', 'squat']) assert.ok(Number.isFinite(ride[value]), value);
  }
});

test('kuvanopeus ei muuta ajoa merkittävästi', () => {
  const run = (dt) => {
    const ride = moving(15);
    for (let t = 0; t < 3 - dt / 2; t += dt) updateRide(ride, { ...NEUTRAL, throttle: 1, steer: 0.4 }, dt, openGround());
    return ride;
  };
  const [slow, fast] = [run(1 / 30), run(1 / 144)];
  assert.ok(Math.hypot(slow.x - fast.x, slow.z - fast.z) < 1, `${Math.hypot(slow.x - fast.x, slow.z - fast.z)}`);
});
