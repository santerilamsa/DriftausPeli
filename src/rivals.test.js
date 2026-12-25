import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { LANE } from './motoShape.js';
import { RIVALS, createRivals, touch } from './rivals.js';
import { driverOf } from './rides.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'motocross');
const track = trackOf(level);
const DT = 1 / 60;

/** Kisa, jossa pelaajan pyörä kulkee tasaista vauhtia radan sivussa (height korkeudella, ettei se osu keneenkään). */
function race(pace, { height = 20, side = 2.6, each = () => {} } = {}) {
  const rivals = createRivals(level, track);
  const { samples, length } = track;
  const bike = driverOf(level).create({ x: 0, y: 0, z: 0, heading: 0 });
  let time = 0;
  while (rivals.riders.some(({ finished }) => finished === null) && time < 140) {
    time += DT;
    const { position, right, tangent } = samples[Math.round((Math.min(time * pace, length - 3) / length) * samples.length) % samples.length];
    Object.assign(bike, { x: position.x + right.x * side, y: position.y + height, z: position.z + right.z * side, heading: Math.atan2(-tangent.x, -tangent.z), speed: pace });
    rivals.update(bike, DT);
    each(rivals, bike, time);
  }
  return rivals;
}

test('vastustajat ajavat radan läpi eri tahtiin pysyen radalla ja pystyssä', (context) => {
  let [outside, frames, rough] = [0, 0, 0];
  const flights = RIVALS.map(() => 0);
  const { riders } = race(17, { each: ({ riders: all }) => all.forEach(({ bike, ground }, i) => {
    frames++;
    if (Math.abs(ground.placeAt(bike).u) > LANE.soft) outside++;
    if (bike.flights > flights[i]) {
      flights[i] = bike.flights;
      if (bike.flight.rough) rough++;
    }
    assert.ok(Number.isFinite(bike.x + bike.y + bike.z + bike.heading));
  }) });
  const times = riders.map(({ finished }) => finished);
  context.diagnostic(times.map((time) => time?.toFixed(1)).join(' '));
  assert.ok(times.every((time) => time > 72 && time < 105), `${times}`);
  assert.ok(Math.max(...times) - Math.min(...times) > 5, 'kuljettajat ovat eritasoisia');
  assert.ok(Math.min(...times) === times[0], 'nopein kuljettaja voittaa');
  assert.ok(outside / frames < 0.01, `ulkona ${outside / frames}`);
  assert.ok(rough <= 2 && Math.min(...flights) > 6, `${rough} huonoa alastuloa`);
});

test('kisa pysyy tiiviinä: vastustajat kirivät nopeaa pelaajaa ja odottavat hidasta', () => {
  const [slow, fast] = [race(13), race(21)].map(({ riders }) => riders.map(({ finished }) => finished));
  slow.forEach((time, i) => assert.ok(time > fast[i] + 1, `${time} ja ${fast[i]}`));
});

test('sija lasketaan matkasta', () => {
  const placeAt = (pace) => {
    let place;
    race(pace, { each: (rivals, bike, time) => { if (time < 20) place = rivals.place(); } });
    return place;
  };
  assert.deepEqual([placeAt(30), placeAt(5)], [1, RIVALS.length + 1]);
});

test('hitaamman ohi ajetaan, eikä sen läpi', () => {
  // Pelaaja kulkee hitaasti vastustajien linjalla.
  let deepest = 0;
  const { riders } = race(9, { height: 0, side: 0.3, each: ({ riders: all }, bike) => all.forEach(({ bike: other }) => {
    if (other.air > 0) return;
    deepest = Math.max(deepest, 0.6 - Math.hypot(other.x - bike.x, other.z - bike.z));
  }) });
  assert.ok(riders.every(({ finished }) => finished !== null && finished < 125), 'kukaan ei jää taakse');
  assert.ok(deepest < 0.5, `${deepest}`);
});

test('kosketus työntää pyörät erilleen kaatamatta ja hidastaa perään ajavaa', () => {
  const driver = driverOf(level);
  const [one, other] = [0, 0.3].map((x) => Object.assign(driver.create({ x, y: 0, z: 0, heading: 0 }), { speed: 12 }));
  for (let i = 0; i < 40; i++) touch(one, other, DT);
  assert.ok(other.x - one.x > 0.7 && one.speed === 12 && one.impact === 0, `${other.x - one.x}`);
  const rear = Object.assign(driver.create({ x: 0, y: 0, z: 1.5, heading: 0 }), { speed: 18 });
  const front = Object.assign(driver.create({ x: 0.1, y: 0, z: 0, heading: 0 }), { speed: 10 });
  touch(rear, front, DT);
  assert.ok(rear.speed < 18 && front.speed === 10);
  front.y = 2;
  assert.equal(touch(rear, front, DT), false, 'hypyssä pääsee yli');
});
