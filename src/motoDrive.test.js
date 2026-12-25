import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { nearestSample } from './barriers.js';
import { createChaseCamera } from './chaseCamera.js';
import { smoothSteering } from './controls.js';
import { LEVELS } from './levels.js';
import { LANE } from './motoShape.js';
import { createRace } from './race.js';
import { driverOf, groundOf } from './rides.js';
import { trackOf } from './track.js';

const DT = 1 / 60;
const turnTo = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Pelaaja, jolla on vain näppäimet (täysi ohjaus tai ei mitään) ja 0,15 sekunnin viive. bold on mutkavauhti (m/s²). */
function play(bold) {
  const level = LEVELS.find(({ id }) => id === 'motocross');
  const track = trackOf(level);
  const { samples, length } = track;
  const count = samples.length;
  const spacing = length / count;
  const driver = driverOf(level, 'viima');
  const { position, tangent } = samples[0];
  const bike = driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) });
  const ground = groundOf(track, level.ride);
  ground.follow(bike);
  const race = createRace(track, driver.ride);
  const chase = createChaseCamera();
  chase.setView(driver.ride.camera);
  chase.snap(bike);
  const limits = samples.map((_, i) => {
    const turn = samples[(i + count - 3) % count].tangent.angleTo(samples[(i + 3) % count].tangent);
    return Math.min(Math.sqrt((bold * 6 * spacing) / Math.max(turn, 1e-6)), 42);
  });
  for (let i = 2 * count - 1; i >= 0; i--) limits[i % count] = Math.min(limits[i % count], Math.sqrt(limits[(i + 1) % count] ** 2 + 14 * spacing));
  const view = new THREE.Euler();
  const queue = [];
  let [index, frames, outside, nods, steer, pitch] = [0, 0, 0, 0, 0, null];
  let lowest = Infinity;
  while (!race.finished && race.time < 180) {
    index = nearestSample(samples, bike.x, bike.z, index, 10);
    const speed = Math.hypot(bike.speed, bike.sideSpeed);
    const target = samples[(index + Math.round((5 + speed * 0.75) / spacing)) % count].position;
    const error = turnTo(Math.atan2(bike.x - target.x, bike.z - target.z) - bike.heading - bike.driftAngle);
    queue.push({ throttle: speed < limits[index] ? 1 : 0, brake: speed > limits[index] + 3 ? 1 : 0, key: Math.abs(error) < 0.07 ? 0 : Math.sign(error) });
    const { throttle, brake, key } = queue.length > 9 ? queue.shift() : queue[0];
    steer = smoothSteering(steer, key, bike, DT);
    driver.update(bike, { throttle, brake, steer, handbrake: 0 }, DT, ground);
    race.update(bike, DT);
    chase.update(bike, DT, ground);
    const { camera } = chase;
    view.setFromQuaternion(camera.quaternion, 'YXZ');
    if (pitch !== null) nods += ((view.x - pitch) / DT) ** 2;
    pitch = view.x;
    lowest = Math.min(lowest, camera.position.y - ground.levelAt(camera.position));
    frames++;
    if (Math.abs(ground.placeAt(bike).u) > LANE.soft) outside++;
  }
  return { race, outside: outside / frames, nod: THREE.MathUtils.radToDeg(Math.sqrt(nods / frames)), lowest };
}

for (const bold of [6, 9, 12]) {
  test(`crossi: näppäimistöpelaaja (mutkavauhti ${bold}) pysyy radalla, eikä kamera nyöki`, (context) => {
    const { race, outside, nod, lowest } = play(bold);
    context.diagnostic(`${race.time.toFixed(1)} s, ulkona ${(outside * 100).toFixed(1)} %, kamera ${nod.toFixed(1)} °/s, matalin ${lowest.toFixed(2)} m`);
    assert.ok(race.finished && race.time < 120, `${race.time}`);
    assert.ok(outside < 0.02, `ulkona ${outside}`);
    assert.ok(nod < 10, `kamera ${nod}`);
    assert.ok(lowest > 0.4, `kamera maassa ${lowest}`);
  });
}
