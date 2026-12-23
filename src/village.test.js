import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { smoothSteering } from './controls.js';
import { DAY, atTime } from './daytime.js';
import { LEVELS } from './levels.js';
import { CRASH } from './race.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { createVehicle, updateVehicle } from './vehicle.js';
import { housesOverlap, planVillage } from './villagePlan.js';
import { STREET, STREET_EDGE, VILLAGE_EDGE, edgeOf, streetShare } from './villageRoom.js';

const level = LEVELS.find(({ id }) => id === 'kyla');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const plan = planVillage(track);
const { shape } = plan;
const DT = 1 / 60;
const speedOf = ({ speed, sideSpeed }) => Math.hypot(speed, sideSpeed);
const inStreet = (i) => i / count > STREET.from || i / count < STREET.to;
const beyond = ({ x, z }) => {
  const i = nearestSample(samples, x, z, 0, count);
  return Math.hypot(samples[i].position.x - x, samples[i].position.z - z) - room.edgeAt(1, i);
};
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

test('Japanilainen kylä on alle 2200 metrin lenkki, jossa on hiusneuloja molempiin suuntiin', () => {
  assert.ok(length > 1850 && length < 2200, `${length}`);
  assert.ok(samples[0].position.distanceTo(samples.at(-1).position) < 1.3);
  const { turns } = findTurns(track);
  for (const way of [-1, 1]) assert.ok(turns.filter((turn) => turn.way === way && turn.angle > 2.3).length >= 2, `suunta ${way}`);
});

test('tie nousee kylästä vuorelle, ja kylän katu on tasainen', () => {
  const heights = samples.map(({ position }) => position.y);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 25);
  assert.ok(samples.every(({ grade }) => Math.abs(grade) < 0.1));
  assert.ok(samples.every(({ grade }, i) => !inStreet(i) || Math.abs(grade) < 0.03));
});

test('katu on vuoritietä kapeampi ja reuna muuttuu pehmeästi', () => {
  assert.equal(edgeOf(0), STREET_EDGE);
  assert.equal(edgeOf(0.5), VILLAGE_EDGE);
  assert.ok(streetShare(0.05) > 0.99 && streetShare(0.5) < 0.01);
  for (let i = 0; i < count; i++) assert.ok(Math.abs(room.edgeAt(1, i) - room.edgeAt(1, (i + 1) % count)) < 0.12, `${i}`);
});

test('maanpinta on tien tasalla koko ajettavalla alueella', () => {
  for (let i = 0; i < count; i += 20) {
    for (const side of [-1, 1]) {
      for (const offset of [0, 4, room.edgeAt(side, i) - 0.6]) {
        assert.ok(Math.abs(shape.surfaceAt(...shape.point(i, side, offset)) - samples[i].position.y) < 0.12, `${i}/${side}: ${offset.toFixed(1)} m`);
      }
    }
  }
});

test('talot eivät mene päällekkäin, ja kaikki rakennettu on ajettavan alueen ulkopuolella', () => {
  const { houses } = plan;
  assert.ok(houses.length > 80 && plan.lanterns.length > 200);
  houses.forEach((house, i) => houses.slice(i + 1).forEach((other) => assert.ok(!housesOverlap(house, other), `talo ${i}`)));
  for (const { x, z, turn, d, w } of houses) {
    for (const [u, v] of [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]) {
      const [a, b] = [(u * d) / 2, (v * w) / 2];
      const spot = { x: x + a * Math.cos(turn) + b * Math.sin(turn), z: z - a * Math.sin(turn) + b * Math.cos(turn) };
      assert.ok(beyond(spot) > 0.6, `talo ${beyond(spot).toFixed(2)} m reunasta`);
    }
  }
  for (const name of ['poles', 'lamps', 'signs', 'mirrors', 'vending', 'items']) for (const spot of plan[name]) assert.ok(beyond(spot) > 0.1, `${name} ${beyond(spot).toFixed(2)}`);
  for (const name of ['trees', 'blossoms', 'stones']) for (const spot of plan[name]) assert.ok(beyond(spot) > 0.5, name);
  for (const { x, y, z, open, index } of plan.lanterns) assert.ok(open ? y - samples[index].position.y > 4 : beyond({ x, z }) > 0, 'lyhty');
});

test('pellot pysyvät kokonaan tien ulkopuolella', () => {
  plan.fields.forEach(([a, b, c, d], n) => {
    for (let s = 0; s <= 1; s += 0.05) {
      for (let t = 0; t <= 1; t += 0.05) {
        const [x, z] = [0, 1].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t);
        assert.ok(beyond({ x, z }) > 2, `pelto ${n}: ${beyond({ x, z }).toFixed(1)} m reunasta kohdassa ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  });
});

for (const { id } of CARS) {
  test(`kaide ja kivijalka sallivat hipaisun, ja kova osuma katkaisee ketjun: ${id}`, () => {
    for (const place of [0.05, 0.7]) {
      const i = Math.round(place * count);
      const hit = (offset, out, speed, seconds) => {
        let worst = 0;
        const car = towards(id, i, 1, offset, out, speed);
        drive(car, { throttle: 0.5 }, seconds, () => { worst = Math.max(worst, car.impact); }, createBarriers(samples, room));
        return { worst, speed: speedOf(car) };
      };
      const graze = hit(room.edgeAt(1, i) - 1.6, 0.1, 19, 0.6);
      assert.ok(graze.worst < CRASH && graze.speed > 12, `${place}: hipaisu ${graze.worst.toFixed(1)}, vauhti ${graze.speed.toFixed(1)}`);
      const crash = hit(2, 1.1, 20, 1);
      assert.ok(crash.worst > CRASH, `${place}: osuma ${crash.worst.toFixed(1)}`);
    }
  });
}

test('auto ei putoa rinteeltä eikä jää jumiin, eikä kamera mene taloon tai maaston sisään', () => {
  for (let i = 0; i < count; i += 85) {
    for (const side of [-1, 1]) {
      const barriers = createBarriers(samples, room);
      const car = towards('viima', i, side, 3, 1.2, 24);
      const chase = createChaseCamera();
      chase.snap(car);
      const watch = () => {
        const { i: at, offset } = offsetOf(car);
        assert.ok(Math.abs(offset) < room.edgeAt(Math.sign(offset), at) + 0.6, `${i}/${side}: auto karkasi ${offset.toFixed(1)} m`);
        chase.update(car, DT, barriers);
        const { x, y, z } = chase.camera.position;
        assert.ok(y > shape.surfaceAt(x, z) + 0.25, `${i}/${side}: kamera ${(y - shape.surfaceAt(x, z)).toFixed(2)} m maasta`);
        for (const house of plan.houses) {
          const [dx, dz] = [x - house.x, z - house.z];
          if (Math.abs(dx) + Math.abs(dz) > 30) continue;
          const [u, v] = [dx * Math.cos(house.turn) - dz * Math.sin(house.turn), dx * Math.sin(house.turn) + dz * Math.cos(house.turn)];
          assert.ok(Math.abs(u) > house.d / 2 || Math.abs(v) > house.w / 2 || y > house.y + 7, `${i}/${side}: kamera talossa`);
        }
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

test('yöllä sataa ja päivällä on kuivaa: rata, pito ja tila pysyvät samoina', () => {
  const day = atTime(level, DAY);
  assert.equal(day.points, level.points);
  assert.equal(day.grip, level.grip);
  assert.ok(level.theme.rain && !level.theme.sun && level.theme.road.wetness > 0.5);
  assert.ok(day.theme.sun && !day.theme.rain && day.theme.road.wetness === 0);
});
