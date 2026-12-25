import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearestSample } from './barriers.js';
import { jumpLength } from './jumps.js';
import { LEVELS } from './levels.js';
import { motoSurfaceHeight } from './motoGround.js';
import { planMoto } from './motoPlan.js';
import { JUMPS, LANE, SAND, WET, rutAt } from './motoShape.js';
import { distanceToRoad } from './proximity.js';
import { createRandom } from './random.js';
import { createPlayback, decodeRecording, encodeRecording } from './recording.js';
import { driverOf, groundOf, specOf } from './rides.js';
import { recordLap } from './testDriver.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'motocross');
const track = trackOf(level);
const { samples, length } = track;
const spacing = length / samples.length;
const driver = driverOf(level, 'viima');
const turnTo = (error) => Math.atan2(Math.sin(error), Math.cos(error));
const states = [];
let stuck = 0;
let furthest = 0;
const lap = recordLap(level, {
  each({ vehicle, time }) {
    states.push({ time, x: vehicle.x, y: vehicle.y, air: vehicle.air, wheelie: vehicle.wheelie, fork: vehicle.fork, shock: vehicle.shock });
    if (time > 3 && Math.hypot(vehicle.speed, vehicle.sideSpeed) < 2) stuck++;
    furthest = Math.max(furthest, distanceToRoad(samples, vehicle.x, vehicle.z, 40));
  },
});

test('radalla ajetaan aina pyörällä, ja sillä on kaikki osuudet', () => {
  assert.equal(driver.id, 'motocross');
  assert.ok(driver.ride.timed && !driver.ride.jumps);
  const kinds = JUMPS.map(({ kind }) => kind);
  for (const kind of ['table', 'double', 'steps', 'kicker', 'whoops']) assert.ok(kinds.includes(kind), kind);
  assert.equal(JUMPS.at(-1).kind, 'table', 'viimeisenä on maalihyppy');
  assert.ok(SAND[0][1] - SAND[0][0] > 120 && WET.length > 3);
  const grades = samples.map(({ grade }) => grade);
  assert.ok(Math.max(...grades) > 0.15 && Math.min(...grades) < -0.15, 'jyrkkä nousu ja lasku');
  assert.ok(samples.some(({ berm }) => berm > 1) && samples.some(({ berm }) => berm < -1), 'vallit molempiin suuntiin');
});

test('hyppyrit ovat järjestyksessä eivätkä mene päällekkäin tai radan pään yli', () => {
  JUMPS.forEach((jump, i) => {
    assert.ok(jump.at + jumpLength(jump) <= (JUMPS[i + 1]?.at ?? length), `${jump.at}`);
  });
});

test('ajourat ovat vain radalla ja matalampia kuin renkaan säde', () => {
  for (let along = 0; along < length; along += 7) {
    for (let u = -12; u <= 12; u += 0.25) {
      const dip = rutAt(u, { along, berm: 0 }, { worn: 1, sand: 1 });
      assert.ok(Math.abs(dip) < 0.34, `${dip}`);
      if (Math.abs(u) > LANE.half + 0.4) assert.equal(dip, 0);
    }
  }
});

test('yksikään esine ei ole siellä, minne pyörällä pääsee', () => {
  const plan = planMoto(track, motoSurfaceHeight(track), createRandom(73));
  // Lähtöportin kaatuneet puomit ovat maassa radan poikki, ja niiden yli ajetaan.
  const { gate, ...solid } = plan;
  assert.ok(gate.length > 8);
  const radius = { stands: 4.5, crowds: 0.3, vans: 2.4, tents: 1.6, trucks: 4, kiosks: 2.6, masts: 0.25, trees: 0.3, posts: 1, starter: 0.8, bales: 0.45, blocks: 0.35 };
  for (const [kind, items] of Object.entries(solid)) {
    for (const { x, z } of [items].flat()) {
      const gap = distanceToRoad(samples, x, z, 40) - (radius[kind] ?? 0);
      assert.ok(gap > LANE.hard, `${kind} (${x.toFixed(0)}, ${z.toFixed(0)}): ${gap.toFixed(1)} m`);
    }
  }
  assert.ok(plan.trees.length > 1000 && plan.crowds.length > 20 && plan.vans.length > 5 && plan.masts.length > 30);
});

for (const jump of JUMPS) {
  test(`${jump.kind} ${jump.at} m: yli pääsee joka vauhdilla eikä sivulle lennä`, () => {
    let longest = 0;
    for (const from of [0, 4, 8, 12, 16, 20, 24, 28, 31]) {
      const ground = groundOf(track, level.ride);
      let i = Math.round((jump.at - 5) / spacing);
      const { position, tangent } = samples[i];
      const ride = Object.assign(driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) }), { speed: from });
      const end = Math.round((jump.at + jumpLength(jump) + 12) / spacing);
      let time = 0;
      for (; i < end && time < 20; time += 1 / 60) {
        i = nearestSample(samples, ride.x, ride.z, i, 10);
        const speed = Math.hypot(ride.speed, ride.sideSpeed);
        const aim = samples[(i + Math.round((4 + speed * 0.6) / spacing)) % samples.length].position;
        const error = turnTo(Math.atan2(ride.x - aim.x, ride.z - aim.z) - ride.heading - ride.driftAngle);
        driver.update(ride, { throttle: speed < Math.max(from, 5) + 0.5 ? 1 : 0, brake: 0, steer: Math.min(Math.max(error * 4, -1), 1), handbrake: 0 }, 1 / 60, ground);
        assert.ok(ride.y > samples[i].position.y - 3 && Math.abs(ride.tilt) < 1.2, 'pyörä on maan päällä ja pystyssä');
        assert.ok(distanceToRoad(samples, ride.x, ride.z, 40) < LANE.hard + 0.5, `${from} m/s: sivuun`);
        longest = Math.max(longest, ride.flight?.length ?? 0);
      }
      assert.ok(i >= end, `${from} m/s: jäi jumiin`);
    }
    assert.ok(longest > 3, `${longest}`);
  });
}

test('testikuljettaja ajaa kierroksen 1–2 minuutissa jäämättä jumiin', (context) => {
  const { race } = lap;
  context.diagnostic(`${race.time.toFixed(1)} s`);
  assert.ok(race.finished && race.time > 60 && race.time < 120, `${race.time}`);
  assert.equal(stuck, 0);
  assert.ok(furthest <= LANE.hard + 0.5, `${furthest}`);
  assert.ok(race.score === 0 && race.drift === 0 && race.jump === null, 'crossissa ei ole driftipisteitä');
});

test('radan reunaan ajanut pyörä liukuu takaisin, vaikka ohjaisi ulos', () => {
  for (const from of [60, 420, 640, 860]) {
    for (const steer of [-1, 1]) {
      const ground = groundOf(track, level.ride);
      const { position, tangent } = samples[from];
      const ride = Object.assign(driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) }), { speed: 16 });
      let slow = 0;
      for (let n = 0; n < 60 * 6; n++) {
        driver.update(ride, { throttle: 1, brake: 0, steer: n < 60 ? steer : 0, handbrake: 0 }, 1 / 60, ground);
        assert.ok(distanceToRoad(samples, ride.x, ride.z, 60) < LANE.hard + 0.6);
        if (Math.hypot(ride.speed, ride.sideSpeed) < 3) slow++;
      }
      assert.ok(slow < 60, `kohta ${from}, ohjaus ${steer}: hidas ${slow} kuvaa`);
    }
  }
});

test('ajon tallenne toistaa myös takarenkaalla ajon ja jousituksen', () => {
  const recording = decodeRecording(encodeRecording(lap.recording));
  assert.deepEqual(recording, lap.recording);
  assert.equal(recording.car, 'motocross');
  const playback = createPlayback(recording, specOf('motocross'));
  for (let n = 300; n < states.length - 10; n += 97) {
    const { time, x, y, air, wheelie, fork, shock } = states[n];
    const { vehicle } = playback.seek(time);
    assert.ok(Math.hypot(vehicle.x - x, vehicle.y - y) < 0.08, `${time}`);
    assert.ok(Math.abs(vehicle.air - air) < 0.12 && Math.abs(vehicle.wheelie - wheelie) < 0.12, `${time}: ${vehicle.wheelie} ${wheelie}`);
    assert.ok(Math.abs(vehicle.fork - fork) < 0.12 && Math.abs(vehicle.shock - shock) < 0.12, `${time}: jousitus`);
  }
});

test('radan reunasta ei saa lisävauhtia, eikä valli heitä pyörää korkealle', () => {
  for (let from = 0; from < samples.length; from += 60) {
    for (const side of [-1, 1]) {
      for (const style of ['suoraan', 'reunaa pitkin']) {
        const { position, tangent } = samples[from];
        const ground = groundOf(track, level.ride);
        const bike = driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) - side * 0.6 });
        ground.follow(bike);
        bike.y = ground.levelAt(bike);
        bike.speed = 18;
        let edge = false; // lähtikö lento reunalta
        for (let n = 0; n < 480; n++) {
          const flying = bike.air > 0;
          const start = bike.y;
          driver.update(bike, { throttle: 1, brake: 0, steer: style === 'suoraan' ? 0 : -side, handbrake: 0 }, 1 / 60, ground);
          if (!flying && bike.air > 0) edge = Math.abs(ground.placeAt(bike).u) > 5.2 && { y: start };
          const name = `${style}, näytepiste ${from}, puoli ${side}`;
          assert.ok(Math.hypot(bike.speed, bike.sideSpeed) < 33, `${name}: ${bike.speed} m/s`);
          if (edge && bike.air > 0) assert.ok(bike.y - edge.y < 1.6, `${name}: nousi ${bike.y - edge.y} m`);
        }
      }
    }
  }
});
