import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeGap } from './barriers.js';
import { LEVELS } from './levels.js';
import { opponentOpacity } from './opponents.js';
import { FINISH_SAMPLE, createRace } from './race.js';
import { startGrid } from './startGrid.js';
import { trackOf } from './track.js';
import { createVehicle } from './vehicle.js';

const place = (x, z) => ({ x, y: 0, z, heading: 0 });

test('lähtöpaikat mahtuvat jokaisen kentän tielle, eivätkä autot ole päällekkäin', () => {
  for (const level of LEVELS) {
    const track = trackOf(level);
    const grid = startGrid(track, 4);
    grid.forEach((car, i) => {
      const from = i < 2 ? 0 : track.samples.length - 7;
      assert.ok(edgeGap(track.samples, car, from, track.room) > 0.3, `${level.id}, paikka ${i + 1}`);
      for (const other of grid.slice(0, i)) {
        const [dx, dz] = [car.x - other.x, car.z - other.z];
        const across = Math.abs(dx * Math.cos(car.heading) - dz * Math.sin(car.heading));
        const along = Math.abs(dx * Math.sin(car.heading) + dz * Math.cos(car.heading));
        assert.ok(across > 3.5 || along > 7, `${level.id}, paikat ${i + 1} ja muu`);
      }
    });
  }
});

test('takarivistä ajetaan sama matka maaliin kuin eturivistä', () => {
  for (const level of LEVELS) {
    const track = trackOf(level);
    for (const start of startGrid(track, 4)) {
      const race = createRace(track);
      const car = createVehicle(start);
      race.update(car, 0.02);
      const whole = race.remaining;
      const spacing = track.length / track.samples.length;
      assert.ok(Math.abs(whole - track.length - FINISH_SAMPLE * spacing) < 2 * spacing, level.id);
      for (const index of [0, 5, 10, 15]) {
        Object.assign(car, { x: track.samples[index].position.x, z: track.samples[index].position.z });
        race.update(car, 0.02);
      }
      assert.ok(Math.abs(whole - race.remaining - 15 * spacing) < 2 * spacing, level.id);
    }
  }
});

test('toinen auto häipyy oman auton ja kameran päältä mutta näkyy vieressä', () => {
  const car = place(0, 0);
  const eye = { x: 0, y: 2, z: 6 };
  assert.equal(opponentOpacity(place(0, 0), car, eye), 0);
  assert.equal(opponentOpacity(place(0, 4), car, eye), 0, 'kameran ja auton välissä');
  assert.equal(opponentOpacity(place(0, 6), car, eye), 0, 'kameran kohdalla');
  assert.equal(opponentOpacity(place(4.4, 0), car, eye), 1, 'vieressä');
  assert.equal(opponentOpacity(place(0, -7), car, eye), 1, 'edessä');
  assert.equal(opponentOpacity({ ...place(0, 0), y: 5 }, car, eye), 1, 'toisessa kerroksessa');
  const near = opponentOpacity(place(1.5, 0), car, eye);
  assert.ok(near > 0 && near < 1);
});
