import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATE_LENGTH, packCar, unpackCar, wrapAngle } from './carState.js';
import { createRemoteCar } from './remoteCar.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const near = (actual, expected, slack, message) => assert.ok(Math.abs(actual - expected) <= slack, `${message}: ${actual} ≠ ${expected}`);

/** Ajettu pätkä driftiä: auton tila joka kuvassa. */
function drive(seconds = 12) {
  const car = createVehicle({ x: 30, y: 2, z: -40, heading: 3 });
  const path = [];
  for (let i = 0; i <= seconds * 60; i++) {
    const time = i / 60;
    path.push({ ...car, time });
    updateVehicle(car, { throttle: 1, brake: 0, steer: Math.sin(time) > 0 ? 0.8 : -0.8, handbrake: time > 4 && time < 4.4 ? 1 : 0 }, 1 / 60);
  }
  return path;
}
const path = drive();

test('auton tila mahtuu 36 merkkiin ja säilyy tarkkana', () => {
  for (const car of path) {
    const text = packCar(car, car.time > 5, car.time);
    assert.equal(text.length, STATE_LENGTH);
    assert.match(text, /^[A-Za-z0-9_-]+$/);
    const state = unpackCar(text);
    assert.equal(state.braking, car.time > 5);
    near(state.time, car.time, 0.001, 'aika');
    for (const name of ['x', 'y', 'z', 'speed', 'sideSpeed']) near(state[name], car[name], 0.006, name);
    near(wrapAngle(state.heading - car.heading), 0, 0.0002, 'suunta');
    for (const [name, slack] of [['steer', 0.003], ['yawRate', 0.021], ['rearSlide', 0.005], ['pitch', 0.07], ['roll', 0.07], ['rearRoll', 1.1]]) near(state[name], car[name], slack, name);
  }
});

test('äärimmäiset arvot rajautuvat eivätkä vuoda toisiin kenttiin', () => {
  const wild = { ...path[0], x: -1234.56, steer: 99, climb: -99, pitch: NaN, roll: Infinity, rearRoll: -1e9 };
  const state = unpackCar(packCar(wild, false, -5));
  assert.deepEqual([state.time, state.x, state.z, state.pitch], [0, -1234.56, path[0].z, 0]);
  near(state.steer, 127 / 200, 1e-9, 'ohjaus');
  assert.equal(unpackCar(packCar(wild, false, 1e9)).time, 0xffffff / 1000);
});

test('viallinen viesti hylätään', () => {
  const good = packCar(path[100], false, 1);
  for (const bad of [null, undefined, 5, {}, [], '', good.slice(1), `${good}A`, `<${good.slice(1)}`, `${good.slice(1)}ä`]) assert.equal(unpackCar(bad), null);
  assert.equal(unpackCar(packCar({ ...path[0], speed: 200 }, false, 1)), null);
  assert.equal(unpackCar(packCar({ ...path[0], x: 60_000 }, false, 1)), null);
  let seed = 1;
  for (let i = 0; i < 500; i++) {
    const noise = Array.from({ length: 36 }, () => 'ABCxyz019-_'[(seed = (seed * 48271) % 2147483647) % 11]).join('');
    const state = unpackCar(noise);
    if (state) assert.ok(Object.values(state).every((value) => typeof value !== 'number' || Number.isFinite(value)));
  }
});

/** Lähettää ajon 10 kertaa sekunnissa ja näyttää sen 60 kertaa sekunnissa. latency antaa viestin viiveen (s) tai null, kun se katoaa. */
function replay(latency, { until = 12, from = 0 } = {}) {
  const remote = createRemoteCar(path[0]);
  const queue = [];
  for (let i = 6; i < path.length; i += 6) {
    const wait = latency(path[i].time);
    if (wait !== null) queue.push({ at: Math.max(path[i].time + wait, queue.at(-1)?.at ?? 0), text: packCar(path[i], false, path[i].time) });
  }
  const frames = [];
  for (let now = from; now < until; now += 1 / 60) {
    while (queue.length && queue[0].at <= now) remote.push(unpackCar(queue.shift().text), now);
    const live = remote.update(now, 1 / 60);
    const { x, z, heading, rearSlide } = remote.vehicle;
    frames.push({ now, x, z, heading, rearSlide, live });
  }
  return frames;
}
/** Suurin poikkeama ajetusta reitistä ja suurin nykäys peräkkäisten kuvien välillä. */
function judge(frames, after = 2) {
  let off = 0;
  let jerk = 0;
  frames.forEach((frame, i) => {
    if (frame.now < after) return;
    off = Math.max(off, Math.min(...path.map(({ x, z }) => Math.hypot(x - frame.x, z - frame.z))));
    const [a, b] = [frames[i - 1], frames[i - 2]];
    jerk = Math.max(jerk, Math.hypot(frame.x - 2 * a.x + b.x, frame.z - 2 * a.z + b.z));
  });
  return { off, jerk };
}

test('auto liikkuu sulavasti ajettua reittiä pitkin', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const [name, latency, most] of [['nopea', () => 0.03, 0.03], ['hidas', () => 0.25, 0.03], ['epätasainen', () => 0.08 + 0.12 * random(), 0.06]]) {
    const { off, jerk } = judge(replay(latency));
    assert.ok(off < 0.25, `${name}: poikkeama ${off} m`);
    assert.ok(jerk < most, `${name}: nykäys ${jerk} m`);
  }
});

test('auto odottaa lähtöpaikallaan, kunnes siitä kuullaan', () => {
  const remote = createRemoteCar({ x: 1, y: 2, z: 3, heading: 1 });
  assert.equal(remote.update(1, 1 / 60), true);
  assert.deepEqual([remote.vehicle.x, remote.vehicle.y, remote.vehicle.z, remote.vehicle.heading], [1, 2, 3, 1]);
});

test('katkon aikana auto pysähtyy ja jatkaa sen jälkeen', () => {
  const frames = replay((time) => (time > 6 && time < 10 ? null : 0.05));
  const at = (time) => frames.find(({ now }) => now >= time);
  assert.ok(Math.hypot(at(7).x - at(8).x, at(7).z - at(8).z) < 0.01);
  assert.equal(at(7).rearSlide, 0); // paikallaan oleva auto ei savua
  assert.equal(at(7).live, true);
  assert.equal(at(9.5).live, false);
  const end = frames.at(-1);
  assert.equal(end.live, true);
  assert.ok(Math.min(...path.map(({ x, z }) => Math.hypot(x - end.x, z - end.z))) < 0.3);
});

test('vanha, toistuva ja tulevaisuudesta tuleva tila jää pois', () => {
  const remote = createRemoteCar(path[0]);
  const state = (i) => unpackCar(packCar(path[i], false, path[i].time));
  remote.push(state(60), 1.05);
  remote.push(state(54), 1.06);
  remote.push(state(60), 1.07);
  remote.push(state(600), 1.08);
  remote.push(null, 1.09);
  remote.update(3, 1 / 60);
  const { x, z } = remote.vehicle;
  assert.ok(Math.hypot(x - path[60].x, z - path[60].z) < Math.hypot(path[60].speed, path[60].sideSpeed) * 0.25 + 0.1);
});

test('suunta kääntyy lyhintä tietä', () => {
  const remote = createRemoteCar({ x: 0, y: 0, z: 0, heading: 3.1 });
  const base = { ...createVehicle({ heading: 3.1 }), yawRate: 0 };
  remote.push(unpackCar(packCar({ ...base, heading: 3.1 }, false, 0.1)), 0.1);
  remote.push(unpackCar(packCar({ ...base, heading: -3.1 }, false, 0.2)), 0.2);
  remote.update(0.28, 1 / 60);
  assert.ok(Math.abs(wrapAngle(remote.vehicle.heading - Math.PI)) < 0.06);
});
