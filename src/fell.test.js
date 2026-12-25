import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearestSample } from './barriers.js';
import { FELL_ROOM } from './fellRoom.js';
import { STAKE, planFell } from './fellPlan.js';
import { JUMPS, TRAIL, lakeAt } from './fellShape.js';
import { jumpLength } from './jumps.js';
import { LEVELS } from './levels.js';
import { distanceToRoad } from './proximity.js';
import { createRandom } from './random.js';
import { driverOf, groundOf } from './rides.js';
import { recordLap } from './testDriver.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'tunturi');
const track = trackOf(level);
const { samples, length } = track;
const spacing = length / samples.length;
const driver = driverOf(level, 'viima');
const turnTo = (error) => Math.atan2(Math.sin(error), Math.cos(error));

test('kentällä ajetaan aina kelkalla, muilla autolla', () => {
  assert.equal(driver.id, 'kelkka');
  assert.ok(driver.ride.jumps);
  for (const other of LEVELS.filter(({ ride }) => !ride)) assert.equal(driverOf(other, 'supra').id, 'supra');
});

test('radalla on korkeuseroa, tasainen lähtö ja järven ylitys', () => {
  const heights = samples.map(({ position }) => position.y);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 35);
  for (let i = 0; i < 30 / spacing; i++) assert.ok(Math.abs(samples[i].grade) < 0.08);
  assert.ok(samples.filter(({ position: { x, z } }) => lakeAt(x, z) < 1).length * spacing > 40);
});

test('yksikään esine ei ole siellä, minne kelkalla pääsee', () => {
  const plan = planFell(track, createRandom(72));
  const radius = { cabins: 5, parked: 1.2, people: 0.3, woodpiles: 1, seats: 0.8, campers: 0.3, guests: 1.2, huts: 1.2, trees: 0.3, birches: 0.2, crosses: 0.1, rocks: 0, fences: 0.3 };
  for (const [kind, size] of Object.entries(radius)) {
    for (const { x, z, size: own = 0 } of plan[kind]) {
      const gap = distanceToRoad(samples, x, z, 40) - Math.max(size, own);
      assert.ok(gap > FELL_ROOM.edgeAt(), `${kind} (${x.toFixed(0)}, ${z.toFixed(0)}): ${gap.toFixed(1)} m`);
    }
  }
  for (const { offset } of plan.lamps) assert.ok(offset > TRAIL.hard + 1);
  // Joustavat kepit ovat uran ulkopuolella irtolumessa.
  assert.ok(STAKE > TRAIL.half + 1);
  assert.ok(plan.trees.length > 1000 && plan.crosses.length > 5 && plan.stakes.length > 60);
});

for (const jump of JUMPS) {
  test(`hyppyri ${jump.at} m: yli pääsee joka vauhdilla eikä sivulle lennä`, () => {
    let longest = 0;
    for (const from of [0, 5, 10, 15, 20, 25, 30, 33]) {
      const ground = groundOf(track, level.ride);
      let i = Math.round((jump.at - 4) / spacing);
      const { position, tangent } = samples[i];
      const ride = Object.assign(driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) }), { speed: from });
      const end = Math.round((jump.at + jumpLength(jump) + 20) / spacing);
      let time = 0;
      for (; i < end && time < 16; time += 1 / 60) {
        i = nearestSample(samples, ride.x, ride.z, i, 10);
        const speed = Math.hypot(ride.speed, ride.sideSpeed);
        const aim = samples[(i + Math.round((4 + speed * 0.6) / spacing)) % samples.length].position;
        const error = turnTo(Math.atan2(ride.x - aim.x, ride.z - aim.z) - ride.heading - ride.driftAngle);
        driver.update(ride, { throttle: speed < Math.max(from, 5) + 0.5 ? 1 : 0, brake: 0, steer: Math.min(Math.max(error * 4, -1), 1), handbrake: 0 }, 1 / 60, ground);
        assert.ok(ride.y > samples[i].position.y - 3 && Math.abs(ride.tilt) < 1, 'kelkka on maan päällä ja pystyssä');
      }
      assert.ok(i >= end, `${from} m/s: jäi jumiin`);
      assert.ok(!ride.flight?.rough, `${from} m/s: huono alastulo`);
      longest = Math.max(longest, ride.flight?.length ?? 0);
    }
    assert.ok(longest > 3, `${longest}`);
  });
}

test('testikuljettaja ajaa kierroksen 1–2 minuutissa, luisuu ja hyppää', (context) => {
  let stuck = 0;
  let furthest = 0;
  const { race, recording } = recordLap(level, {
    each({ vehicle, time }) {
      if (time > 3 && Math.hypot(vehicle.speed, vehicle.sideSpeed) < 2) stuck++;
      furthest = Math.max(furthest, distanceToRoad(samples, vehicle.x, vehicle.z, 40));
    },
  });
  context.diagnostic(`${race.time.toFixed(1)} s, ${race.score} pistettä, ${race.jump?.count} hyppyä`);
  assert.ok(race.finished && race.time > 60 && race.time < 120, `${race.time}`);
  assert.equal(stuck, 0);
  assert.ok(furthest <= TRAIL.hard + 0.5, `${furthest}`);
  assert.ok(race.score > 1000 && race.score < 250000 && race.jump.count > 4);
  assert.equal(recording.car, 'kelkka');
});

test('hankeen ajanut kelkka liukuu reunaa pitkin takaisin uralle, vaikka ohjaisi ulos', () => {
  for (const from of [200, 600, 1000]) {
    for (const steer of [-1, 1]) {
      const ground = groundOf(track, level.ride);
      const { position, tangent } = samples[from];
      const ride = Object.assign(driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) }), { speed: 20 });
      let slow = 0;
      for (let n = 0; n < 60 * 6; n++) {
        driver.update(ride, { throttle: 1, brake: 0, steer: n < 60 ? steer : 0, handbrake: 0 }, 1 / 60, ground);
        assert.ok(distanceToRoad(samples, ride.x, ride.z, 60) < TRAIL.hard + 0.6);
        if (Math.hypot(ride.speed, ride.sideSpeed) < 4) slow++;
      }
      assert.ok(slow < 60, `kohta ${from}, ohjaus ${steer}: hidas ${slow} kuvaa`);
    }
  }
});
