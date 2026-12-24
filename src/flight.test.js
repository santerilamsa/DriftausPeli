import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRAVITY, createFlight, stepFlight } from './flight.js';
import { SLED } from './sled.js';

const DT = 1 / 120;
const NEUTRAL = { throttle: 0, brake: 0, steer: 0 };

/** Liu'uttaa ajoneuvoa vakiovauhtia suoraan eteenpäin (−z) annetun maan yli. */
function glide(speed, heightAt, seconds, { input = {}, each = () => {}, ...state } = {}) {
  const ride = { x: 0, y: heightAt(0, 0), z: 0, heading: 0, speed, sideSpeed: 0, driftAngle: 0, ...createFlight(), ...state };
  for (let t = 0; t < seconds; t += DT) {
    ride.z -= ride.speed * DT;
    stepFlight(ride, { ...NEUTRAL, ...input }, ride.speed, SLED.flight, heightAt, DT);
    each(ride);
  }
  return ride;
}
/** Ramppi, joka päättyy huuleen 20 metrin kohdalla. */
const ramp = (x, z) => (-z > 8 && -z < 20 ? (-z - 8) * 0.2 : 0);

test('tasaisella ja loivissa kumpareissa pysytään maassa', () => {
  const flat = glide(25, () => 0, 3);
  const wavy = glide(12, (x, z) => 0.3 * Math.sin(z * 0.15), 5);
  for (const ride of [flat, wavy]) assert.equal(ride.flights, 0);
  assert.equal(flat.air, 0);
});

test('lento noudattaa painovoimaa, ja pidempi vauhti vie pidemmälle', () => {
  const lengths = [12, 18, 24].map((speed) => {
    const { flight, flights } = glide(speed, ramp, 4);
    assert.equal(flights, 1);
    // Heittoliike huulelta: nousunopeus on 0,2 kertaa vauhti ja huuli on 2,4 metrin korkeudella.
    const rise = 0.2 * speed;
    const expected = (rise + Math.sqrt(rise ** 2 + 2 * GRAVITY * 2.4)) / GRAVITY;
    assert.ok(Math.abs(flight.time - expected) < 0.2, `${speed} m/s: ${flight.time} s, odotus ${expected} s`);
    assert.ok(Math.abs(flight.length - flight.time * speed) < 1);
    return flight.length;
  });
  assert.ok(lengths[0] < lengths[1] && lengths[1] < lengths[2]);
});

test('alastulo: pehmeä on puhdas, kova ei, ja jousitus painuu', () => {
  const drop = (height) => {
    let lowest = 0;
    const ride = glide(12, () => 0, 3, { y: height, air: height, launch: { x: 0, z: 0, top: 0 }, each: ({ squat }) => { lowest = Math.min(lowest, squat); } });
    return { ...ride, lowest };
  };
  const [soft, hard, brutal] = [1, 3.5, 9].map(drop);
  assert.ok(soft.flight.clean && !soft.flight.rough);
  assert.ok(!hard.flight.clean && !hard.flight.rough);
  assert.ok(brutal.flight.rough);
  assert.ok(hard.lowest < soft.lowest && soft.lowest < -0.02);
  assert.ok(brutal.speed < hard.speed && hard.speed < soft.speed);
  for (const ride of [soft, hard, brutal]) assert.ok(ride.speed > 5 && Math.abs(ride.squat) < 0.01, 'kelkka jatkaa matkaa ja jousitus rauhoittuu');
});

test('sivuttain laskeutuminen ei ole puhdas', () => {
  const ride = glide(12, () => 0, 1, { y: 0.5, air: 0.5, launch: { x: 0, z: 0, top: 0 }, driftAngle: 0.7 });
  assert.equal(ride.flight.clean, false);
});

test('ilmassa jarru painaa keulaa ja kaasu nostaa sitä', () => {
  const tilt = (input) => glide(15, () => -100, 0.6, { y: 0, air: 100, launch: { x: 0, z: 0, top: 0 }, input }).tilt;
  assert.ok(tilt({ brake: 1 }) < tilt({}) && tilt({}) < tilt({ throttle: 1 }));
});
