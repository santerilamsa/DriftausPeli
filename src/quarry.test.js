import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { smoothSteering } from './controls.js';
import { DAY, atTime } from './daytime.js';
import { LEVELS } from './levels.js';
import { lampAge } from './lampLight.js';
import { createPebbles } from './pebbles.js';
import { planQuarry } from './quarryPlan.js';
import { HARD, RAMPS, zoneOf } from './quarryRoom.js';
import { CRASH } from './race.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'soramonttu');
const ice = LEVELS.find(({ id }) => id === 'jaarata');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const plan = planQuarry(track);
const { shape } = plan;
const DT = 1 / 60;
const speedOf = ({ speed, sideSpeed }) => Math.hypot(speed, sideSpeed);
const angleOf = ({ driftAngle }) => (-driftAngle * 180) / Math.PI;
const drive = (car, controls, seconds, each = () => {}, barriers = null) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    car.key = smoothSteering(car.key ?? 0, controls.steer ?? 0, car, DT);
    updateVehicle(car, { throttle: 0, brake: 0, handbrake: 0, ...controls, steer: car.key }, DT, barriers);
    each(car);
  }
  return car;
};
/** Auto kohdassa i sivulla side, nokka kulmassa out reunaa kohti. */
const towards = (id, i, side, offset, out, speed) => {
  const { position, right, tangent } = samples[i];
  const heading = Math.atan2(-tangent.x, -tangent.z) - side * out;
  return Object.assign(createVehicle({ x: position.x + right.x * side * offset, y: position.y, z: position.z + right.z * side * offset, heading }, handlingOf(id, level.grip)), { speed });
};
const offsetOf = (car) => {
  const i = nearestSample(samples, car.x, car.z, 0, count);
  const { position, right } = samples[i];
  return { i, offset: (car.x - position.x) * right.x + (car.z - position.z) * right.z };
};
const isSoft = (side, i) => room.bankAt(side, i).depth > 2;

test('Soramonttu on alle 2200 metrin lenkki, jonka osat eivät ole päällekkäin', () => {
  assert.ok(length > 1850 && length < 2200, `${length}`);
  const { turns } = findTurns(track);
  for (const way of [-1, 1]) assert.ok(turns.filter((turn) => turn.way === way).length >= 4);
  assert.ok(samples[0].position.distanceTo(samples.at(-1).position) < 1.3);
  for (let i = 0; i < count; i += 4) {
    for (let j = i + 1; j < count; j += 4) {
      if (Math.min(j - i, count - j + i) * 1.2 > 90) assert.ok(samples[i].position.distanceTo(samples[j].position) > 2 * 9.8 + 11, `${i} ja ${j}`);
    }
  }
});

test('tie nousee montun pohjalta penkereelle ja palaa takaisin loivaa ramppia', () => {
  const heights = samples.map(({ position }) => position.y);
  const mean = (from, to) => heights.slice(Math.round(from * count), Math.round(to * count)).reduce((sum, y, _, all) => sum + y / all.length, 0);
  assert.ok(mean(RAMPS.up[1], RAMPS.down[0]) - mean(0, RAMPS.up[0]) > 9);
  assert.ok(samples.every(({ grade }) => Math.abs(grade) < 0.075));
  assert.ok(Math.abs(samples[0].grade) < 0.005, 'lähtöpaikka on tasainen');
  assert.equal(zoneOf(0), 'pit');
  assert.equal(zoneOf(0.7), 'bench');
  assert.ok(room.edgeAt(1, Math.round(0.3 * count)) > room.edgeAt(1, Math.round(0.72 * count)) + 2, 'penkereellä tie on kapeampi');
});

test('maanpinta on tien tasalla ja nousee reunassa vallille ilman aukkoja', () => {
  for (let i = 0; i < count; i += 25) {
    for (const side of [-1, 1]) {
      const edge = room.edgeAt(side, i);
      for (const offset of [0, edge * 0.5, edge - 0.6]) {
        assert.ok(Math.abs(shape.surfaceAt(...shape.point(i, side, offset)) - samples[i].position.y) < 0.08, `${i}/${side}: ${offset.toFixed(1)} m`);
      }
      if (isSoft(side, i)) assert.ok(shape.surfaceAt(...shape.point(i, side, edge + 1.9)) > samples[i].position.y + 0.3, `valli ${i}/${side}`);
    }
  }
});

test('koneet, mastot, kasat ja lohkareet ovat ajettavan alueen ulkopuolella', () => {
  const beyondOf = ({ x, z }) => {
    const i = nearestSample(samples, x, z, 0, count);
    return Math.hypot(samples[i].position.x - x, samples[i].position.z - z) - room.edgeAt(1, i);
  };
  assert.ok(plan.machines.length >= 15 && plan.masts.length >= 18 && plan.heaps.length >= 60);
  for (const spot of [...plan.machines, ...plan.masts]) assert.ok(beyondOf(spot) > 2, `${spot.kind ?? 'masto'} ${beyondOf(spot)}`);
  for (const heap of plan.heaps) assert.ok(beyondOf(heap) > heap.radius, 'kasa');
  for (const tree of plan.trees) assert.ok(beyondOf(tree) > 3, 'puu');
});

for (const { id } of CARS) {
  test(`soralla luisu ja jarrutus ovat asfaltin ja jään välissä: ${id}`, () => {
    const slide = (grip) => {
      const car = Object.assign(createVehicle({}, handlingOf(id, grip)), { speed: 20 });
      drive(car, { throttle: 1, steer: 1 }, 2.5);
      drive(car, { throttle: 1, steer: 1 }, 4, () => assert.ok(angleOf(car) > 22 && angleOf(car) < 62, `${angleOf(car)}`));
      let metres = 0;
      drive(car, {}, 4, () => {
        if (angleOf(car) > 10) metres += speedOf(car) * DT;
        assert.ok(angleOf(car) > -8.5, `heilahdus ${angleOf(car)}`);
      });
      assert.ok(Math.abs(angleOf(car)) < 2, 'auto suoristuu');
      return metres;
    };
    const stop = (grip) => {
      const car = Object.assign(createVehicle({}, handlingOf(id, grip)), { speed: 25 });
      let metres = 0;
      drive(car, { brake: 1 }, 8, () => { metres += Math.max(car.speed, 0) * DT; });
      return metres;
    };
    for (const measure of [slide, stop]) {
      const [road, gravel, frozen] = [undefined, level.grip, ice.grip].map(measure);
      assert.ok(gravel > road * 1.1 && gravel < frozen, `${measure.name}: ${[road, gravel, frozen].map((metres) => metres.toFixed(1))}`);
    }
  });

  test(`maavalli hidastaa pehmeästi, ja kova este katkaisee ketjun: ${id}`, () => {
    const soft = Math.round(0.72 * count);
    assert.ok(isSoft(1, soft) && isSoft(1, soft + 30));
    const barriers = createBarriers(samples, room);
    let worst = 0;
    const graze = towards(id, soft, 1, room.edgeAt(1, soft) - 2, 0.12, 20);
    drive(graze, { throttle: 1 }, 0.7, () => { worst = Math.max(worst, graze.impact); }, barriers);
    assert.ok(worst < CRASH, `hipaisu ${worst.toFixed(1)}`);
    assert.ok(speedOf(graze) > 12, `vauhti ${speedOf(graze).toFixed(1)}`);

    const [side, from, to] = HARD.find(([, , , kind]) => kind === 'blocks');
    const hard = Math.round(((from + to) / 2) * count);
    let hardest = 0;
    const crash = towards(id, hard, side, 3, 1.1, 20);
    drive(crash, {}, 1, () => { hardest = Math.max(hardest, crash.impact); }, createBarriers(samples, room));
    assert.ok(hardest > CRASH, `osuma ${hardest.toFixed(1)}`);
  });
}

test('auto ei putoa penkereeltä eikä jää jumiin, eikä kamera mene maaston sisään', () => {
  for (let i = 0; i < count; i += 85) {
    for (const side of [-1, 1]) {
      const barriers = createBarriers(samples, room);
      const car = towards('viima', i, side, 3, 1.2, 24);
      const chase = createChaseCamera();
      chase.snap(car);
      const watch = () => {
        const { i: at, offset } = offsetOf(car);
        assert.ok(Math.abs(offset) < room.edgeAt(Math.sign(offset), at) + 2.4, `${i}/${side}: auto karkasi ${offset.toFixed(1)} m`);
        chase.update(car, DT, barriers);
        const { x, y, z } = chase.camera.position;
        assert.ok(y > shape.surfaceAt(x, z) + 0.25, `${i}/${side}: kamera ${(y - shape.surfaceAt(x, z)).toFixed(2)} m maasta`);
      };
      drive(car, { throttle: 1 }, 1.6, watch, barriers);
      let free = false;
      for (let round = 0; round < 4 && !free; round++) {
        drive(car, { brake: 1 }, 1.2, watch, barriers);
        for (let n = 0; n < 150 && !free; n++) {
          const { i: at, offset } = offsetOf(car);
          const { tangent } = samples[at];
          const along = Math.atan2(-tangent.x, -tangent.z);
          const way = Math.cos(car.heading - along) >= 0 ? 1 : -1;
          const wanted = way > 0 ? along : along + Math.PI;
          const error = Math.atan2(Math.sin(wanted - car.heading), Math.cos(wanted - car.heading)) + way * offset * 0.06;
          drive(car, { throttle: 1, steer: Math.min(Math.max(error * 2, -1), 1) }, DT, watch, barriers);
          free = Math.abs(offset) < room.edgeAt(1, at) - 2 && speedOf(car) > 8;
        }
      }
      assert.ok(free, `${i}/${side}: auto jäi jumiin`);
    }
  }
});

test('päivä vaihtaa vain valon: rata, pito ja tila pysyvät samoina', () => {
  const day = atTime(level, DAY);
  assert.equal(day.points, level.points);
  assert.equal(day.grip, level.grip);
  assert.ok(day.theme.sun && !level.theme.sun);
  assert.ok(Math.atan2(day.theme.sun.from[1], Math.hypot(day.theme.sun.from[0], day.theme.sun.from[2])) < 0.5, 'aurinko on matalalla');
  assert.ok(day.theme.skidMarks.rut && level.theme.skidMarks.rut, 'jäljet ovat uria, eivät kumia');
});

test('lampun ikä on aina 0…1 ja sama samassa paikassa', () => {
  for (const { x, z } of plan.masts) {
    const age = lampAge({ x, z });
    assert.ok(age >= 0 && age < 1);
    assert.equal(lampAge({ x, z }), age);
  }
});

test('kivet lentävät vain luisussa, putoavat maahan ja loppuvat', () => {
  const pebbles = createPebbles();
  const car = Object.assign(createVehicle({ y: 5 }), { speed: 18, sideSpeed: 6, rearSlide: 1 });
  const run = (seconds, vehicle) => { for (let i = 0; i < seconds * 60; i++) pebbles.update(vehicle, DT); };
  run(1, car);
  assert.equal(pebbles.object.count, 0, 'muilla kentillä kiviä ei ole');
  pebbles.setStyle(0x8d8173);
  run(1, car);
  assert.ok(pebbles.object.count > 15 && pebbles.object.count <= 56, `${pebbles.object.count}`);
  const matrix = pebbles.object.instanceMatrix.array;
  for (let i = 0; i < pebbles.object.count; i++) assert.ok(matrix[i * 16 + 13] >= 5);
  run(2, { ...car, rearSlide: 0 });
  assert.equal(pebbles.object.count, 0);
});
