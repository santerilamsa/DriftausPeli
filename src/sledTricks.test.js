import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { createRace } from './race.js';
import { createPlayback, createRecorder } from './recording.js';
import { aboutRide, driverOf, groundOf } from './rides.js';
import { MISS } from './sledTricks.js';
import { trackOf } from './track.js';
import { nearestSample } from './barriers.js';

const level = LEVELS.find(({ id }) => id === 'tunturi');
const track = trackOf(level);
const { samples, length } = track;
const spacing = length / samples.length;
const DT = 1 / 60;

/** Hyppää pöydän (512 m). air(time) antaa ohjaimet ilmassa. */
function jump(air = () => ({}), { from = 497, speed = 25, on = {} } = {}) {
  const driver = driverOf(level);
  const ground = groundOf(track, level.ride);
  let i = Math.round(from / spacing);
  const { position, tangent } = samples[i];
  const sled = Object.assign(driver.create({ ...position, heading: Math.atan2(-tangent.x, -tangent.z) }), { speed });
  const race = createRace(track, driver.ride);
  const recorder = createRecorder();
  const engine = driver.createEngine();
  recorder.begin({ level: level.id, car: driver.id, ...aboutRide(driver.ride) }, sled, engine);
  const tricks = [];
  let turned = 0;
  let before = null;
  for (let n = 0; n < 60 * 4; n++) {
    i = nearestSample(samples, sled.x, sled.z, i, 10);
    driver.update(sled, { throttle: 1, brake: 0, steer: 0, handbrake: 0, ...(sled.air > 0 ? air(sled.airTime) : on) }, DT, ground);
    recorder.add(sled, engine, false, DT);
    turned = Math.max(turned, sled.flipLeft);
    if (sled.flight && sled.flight !== before && sled.flight.time > 0.9) tricks.push({ ...sled.flight, speed: sled.speed, stumble: sled.stumble });
    before = sled.flight;
  }
  return { sled, race, turned, trick: tricks[0], recording: recorder.take() };
}

test('voltti ehtii ympäri, kun sen aloittaa heti ponnistuksessa', () => {
  const { sled, trick, turned } = jump(() => ({ flip: 1 }));
  assert.ok(turned > 5);
  assert.equal(trick.name, 'Takavoltti');
  assert.equal(trick.flips, 1);
  assert.ok(!trick.rough);
  assert.ok(sled.flipLeft === 0 && sled.flipY === 1 && sled.speed > 10, 'kelkka jatkaa pystyssä');
});

test('pohjassa pidetty nappi tekee hypyssä yhden voltin eikä pikkutöyssyssä yhtään', () => {
  const { trick } = jump(() => ({ flip: 1 }), { on: { flip: 1 } });
  assert.equal(trick.flips, 1);
  const bump = jump(() => ({ flip: 1 }), { from: 48, speed: 14 });
  assert.equal(bump.turned, 0);
});

test('myöhään aloitettu voltti jää kesken: vauhti katoaa eikä pisteitä tule', () => {
  const plain = jump().trick;
  let missed = null;
  for (let start = 0.2; start < 1.5 && !missed; start += 0.05) {
    const { trick } = jump((time) => ({ flip: time > start ? 1 : 0 }));
    if (trick.rough) missed = trick;
  }
  assert.ok(missed, 'liian myöhäinen voltti epäonnistuu');
  assert.ok(missed.flips === 0 && !missed.clean && missed.speed < plain.speed * 0.7 && missed.stumble > 0);
  assert.ok(MISS < Math.PI);
});

test('ohjaus heittää perän ilmassa ja se suoristuu ennen maata', () => {
  for (const steer of [-1, 1]) {
    let most = 0;
    const { sled, trick } = jump((time) => ({ steer: time < 0.8 ? steer : 0 }));
    most = trick.grab;
    assert.ok(most > 0.3 && trick.name === 'Whip' && !trick.rough, `${most}`);
    assert.ok(Math.abs(sled.whip) < 0.05);
  }
  assert.equal(jump((time) => ({ flip: 1, steer: time < 0.8 ? 1 : 0 })).trick.name, 'Takavoltti + Whip');
});

test('ilman temppuja lento on samanlainen kuin ennen ja uusinta toistaa voltin', () => {
  const plain = jump();
  assert.ok(!plain.trick.name && plain.trick.flips === 0 && plain.turned === 0);
  const { recording } = jump(() => ({ flip: 1 }));
  const playback = createPlayback(recording, driverOf(level).create({}).handling);
  let lowest = 1;
  for (let time = 0; time < recording.duration; time += 1 / 60) lowest = Math.min(lowest, playback.seek(time).vehicle.flipY);
  assert.ok(lowest < -0.95, 'uusinnassa kelkka käy ylösalaisin');
});
