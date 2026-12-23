import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { smoothSteering } from './controls.js';
import { DAY, atTime } from './daytime.js';
import { planDesert } from './desertPlan.js';
import { WALLS } from './desertRoom.js';
import { LEVELS } from './levels.js';
import { CRASH } from './race.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'aavikko');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const plan = planDesert(track);
const { shape } = plan;
const DT = 1 / 60;
const speedOf = ({ speed, sideSpeed }) => Math.hypot(speed, sideSpeed);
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

test('Aavikkotie on alle 2200 metrin lenkki, jonka osat eivät ole päällekkäin', () => {
  assert.ok(length > 1850 && length < 2200, `${length}`);
  const { turns } = findTurns(track);
  for (const way of [-1, 1]) assert.ok(turns.filter((turn) => turn.way === way).length >= 5);
  assert.ok(samples[0].position.distanceTo(samples.at(-1).position) < 1.3);
  for (let i = 0; i < count; i += 4) {
    for (let j = i + 1; j < count; j += 4) {
      if (Math.min(j - i, count - j + i) * 1.2 > 130) assert.ok(samples[i].position.distanceTo(samples[j].position) > 34, `${i} ja ${j}`);
    }
  }
});

test('kaksi peräkkäistä hiusneulaa kääntyy eri suuntiin, ja suora on vain lyhyt lepokohta', () => {
  const bend = samples.map(({ tangent }, i) => {
    const next = samples[(i + 1) % count].tangent;
    return Math.atan2(tangent.x * next.z - tangent.z * next.x, tangent.x * next.x + tangent.z * next.z);
  });
  const turnOf = (from, to) => (bend.slice(Math.round(from * count), Math.round(to * count)).reduce((sum, b) => sum + b, 0) * 180) / Math.PI;
  const [first, second] = [turnOf(0.655, 0.707), turnOf(0.73, 0.78)];
  assert.ok(Math.min(Math.abs(first), Math.abs(second)) > 160 && first * second < 0, `${first} ja ${second}`);
  let straight = 0;
  let longest = 0;
  for (let i = 0; i < count * 2; i++) {
    straight = Math.abs(bend[i % count]) / 1.2 < 1 / 400 ? straight + 1.2 : 0;
    longest = Math.max(longest, straight);
  }
  assert.ok(longest < 170, `suora ${longest.toFixed(0)} m`);
});

test('tie nousee kallioiden väliin ja laskee takaisin laaksoon', () => {
  const heights = samples.map(({ position }) => position.y);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 15, `${Math.max(...heights) - Math.min(...heights)}`);
  assert.ok(samples.every(({ grade }) => Math.abs(grade) < 0.075));
  assert.ok(Math.abs(samples[0].grade) < 0.012, 'lähtöpaikka on tasainen');
});

test('maanpinta on tien tasalla ja nousee reunassa hiekkavalliksi', () => {
  for (let i = 0; i < count; i += 25) {
    for (const side of [-1, 1]) {
      const edge = room.edgeAt(side, i);
      for (const offset of [0, edge * 0.5, edge - 0.6]) {
        const gap = shape.surfaceAt(...shape.point(i, side, offset)) - samples[i].position.y;
        assert.ok(Math.abs(gap) < 0.12, `${i}/${side}: ${offset.toFixed(1)} m, ero ${gap.toFixed(2)}`);
      }
      if (isSoft(side, i)) assert.ok(shape.surfaceAt(...shape.point(i, side, edge + 1.9)) > samples[i].position.y + 0.1, `valli ${i}/${side}`);
    }
  }
});

test('kivet, pylväät, kyltit ja huoltoasema ovat ajettavan alueen ulkopuolella', () => {
  const beyondOf = ({ x, z }) => {
    const i = nearestSample(samples, x, z, 0, count);
    return Math.hypot(samples[i].position.x - x, samples[i].position.z - z) - room.edgeAt(1, i);
  };
  assert.ok(plan.poles.length >= 20 && plan.rocks.length >= 1000 && plan.markers.length >= 100);
  for (const pole of plan.poles) assert.ok(beyondOf(pole) > 2, `pylväs ${beyondOf(pole)}`);
  for (const rock of plan.rocks) assert.ok(beyondOf(rock) > 0, `kivi ${beyondOf(rock)}`);
  assert.ok(beyondOf(plan.station) > 8, 'huoltoasema');
});

for (const { id } of CARS) {
  test(`hiekkavalli hidastaa pehmeästi, ja tukimuuri katkaisee ketjun: ${id}`, () => {
    const soft = Math.round(0.3 * count);
    assert.ok(isSoft(1, soft) && isSoft(1, soft + 30));
    let worst = 0;
    const graze = towards(id, soft, 1, room.edgeAt(1, soft) - 2, 0.12, 20);
    drive(graze, { throttle: 1 }, 0.7, () => { worst = Math.max(worst, graze.impact); }, createBarriers(samples, room));
    assert.ok(worst < CRASH, `hipaisu ${worst.toFixed(1)}`);
    assert.ok(speedOf(graze) > 12, `vauhti ${speedOf(graze).toFixed(1)}`);

    const [side, from, to] = WALLS[1];
    const hard = Math.round(((from + to) / 2) * count);
    assert.equal(room.bankAt(side, hard).depth, 0);
    const hit = (out, offset) => {
      let hardest = 0;
      const car = towards(id, hard, side, offset, out, 20);
      drive(car, {}, 0.8, () => { hardest = Math.max(hardest, car.impact); }, createBarriers(samples, room));
      return hardest;
    };
    assert.ok(hit(1.1, 3) > CRASH, `osuma ${hit(1.1, 3).toFixed(1)}`);
    assert.ok(hit(0.1, room.edgeAt(side, hard) - 2) < CRASH, `hipaisu ${hit(0.1, room.edgeAt(side, hard) - 2).toFixed(1)}`);
  });
}

test('auto ei putoa rinteeltä eikä jää jumiin, eikä kamera mene maaston sisään', () => {
  for (let i = 0; i < count; i += 95) {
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
  assert.equal(level.grip, undefined, 'pito on sama kuin muilla asfalttikentillä');
  assert.equal(day.grip, undefined);
  assert.ok(day.theme.sun && !level.theme.sun);
  assert.ok(Math.atan2(day.theme.sun.from[1], Math.hypot(day.theme.sun.from[0], day.theme.sun.from[2])) > 0.75, 'aurinko on korkealla');
  assert.ok(day.theme.dust && level.theme.dust, 'pientareelta nousee pölyä');
});
