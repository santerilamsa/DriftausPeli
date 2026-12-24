import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDrivetrain } from './drivetrain.js';
import { LEVELS } from './levels.js';
import { RATE, createPlayback, createRecorder, decodeRecording, encodeRecording } from './recording.js';
import { recordLap } from './testDriver.js';
import { createVehicle } from './vehicle.js';

const about = { level: 'metsatie', car: 'viima' };
const close = (a, b, limit, what) => assert.ok(Math.abs(a - b) <= limit, `${what}: ${a} ja ${b}`);

/** Tallenne, jossa set muuttaa autoa ajan mukaan. */
function record(set, { seconds = 2, dt = () => 1 / 60 } = {}) {
  const recorder = createRecorder(20);
  const vehicle = createVehicle();
  const engine = createDrivetrain();
  set(vehicle, 0);
  recorder.begin(about, vehicle, engine);
  for (let time = 0, i = 0; time < seconds; i++) {
    const step = dt(i);
    time += step;
    set(vehicle, time);
    recorder.add(vehicle, engine, false, step);
  }
  return recorder.take();
}

test('toisto vastaa ajoa koko kierroksen ajan', () => {
  const frames = [];
  const { recording, race } = recordLap(LEVELS.find(({ id }) => id === 'vuoristo'), {
    each: ({ vehicle, engine, braking, time }) => frames.push({ ...vehicle, rpm: engine.rpm, braking, time }),
  });
  assert.ok(race.finished);
  close(recording.finish, race.time, 1 / RATE, 'maaliintulo');
  const playback = createPlayback(recording);
  for (const frame of frames.filter(({ time }) => time < recording.duration)) {
    const { vehicle, engine } = playback.seek(frame.time);
    for (const key of ['x', 'y', 'z']) close(vehicle[key], frame[key], 0.05, key);
    for (const key of ['heading', 'climb', 'bank']) close(vehicle[key], frame[key], 0.06, key);
    close(vehicle.steer, frame.steer, 0.15, 'ohjaus'); // etupyörät kääntyvät nopeasti
    close(engine.rpm, frame.rpm, 1000, 'kierrokset');
  }
});

test('näytteet tulevat tasavälein, vaikka kuvat tulevat epätasaisesti', () => {
  const recording = record((vehicle, time) => { vehicle.x = time * 30; }, { dt: (i) => [0.007, 0.1, 0.016, 0.034][i % 4] });
  const playback = createPlayback(recording);
  assert.equal(recording.count, Math.floor(recording.duration * RATE) + 1);
  for (let time = 0; time < recording.duration; time += 0.013) close(playback.seek(time).vehicle.x, time * 30, 0.002, 'x');
});

test('suunta liukuu tasaisesti monen pyörähdyksen yli', () => {
  const playback = createPlayback(record((vehicle, time) => { vehicle.heading = time * 9; }));
  for (let time = 0; time < 1.9; time += 0.01) close(playback.seek(time).vehicle.heading, time * 9, 0.002, 'suunta');
});

test('törmäys säilyy täydellä voimalla ja jarruvalo ei jää välitilaan', () => {
  const recorder = createRecorder(20);
  const vehicle = createVehicle();
  const engine = createDrivetrain();
  recorder.begin(about, vehicle, engine);
  for (let i = 1; i <= 60; i++) {
    vehicle.impact = i < 31 ? 0 : 12 * Math.exp(-7 * ((i - 31) / 60));
    recorder.add(vehicle, engine, i > 30, 1 / 60);
  }
  const playback = createPlayback(recorder.take());
  let first = 0;
  let most = 0;
  for (let time = 0; time < 0.95; time += 1 / 60) {
    const { impact } = playback.seek(time).vehicle;
    if (!first) first = impact;
    most = Math.max(most, impact);
  }
  assert.ok(first > 9 && most > 10, `${first} ${most}`);
  assert.equal(playback.seek(0.3).braking, false);
  assert.equal(playback.seek(0.8).braking, true);
});

test('pyörät pyörivät eteenpäin ja lukkiutuvat käsijarrulla', () => {
  const playback = createPlayback(record((vehicle, time) => {
    vehicle.speed = 1;
    vehicle.rearRoll = time > 1 ? 0 : 3;
  }));
  playback.seek(0.5);
  close(playback.vehicle.rearSpin, -1.5, 0.05, 'takapyörä');
  playback.seek(1.2);
  const { rearSpin } = playback.vehicle;
  playback.seek(1.6);
  assert.equal(playback.vehicle.rearSpin, rearSpin);
});

test('lumivallin kyntäminen seuraa mukana', () => {
  const playback = createPlayback(record((vehicle, time) => {
    vehicle.x = 100 + time;
    vehicle.plough = time > 1 ? { x: vehicle.x + 2, z: -1, depth: 0.5, speed: 8 } : null;
  }));
  assert.equal(playback.seek(0.5).vehicle.plough, null);
  const { plough } = playback.seek(1.5).vehicle;
  close(plough.x, 103.5, 0.01, 'x');
  close(plough.depth, 0.5, 0.001, 'syvyys');
});

test('sama tallennin käy ajosta toiseen, ja vanha tallenne säilyy', () => {
  const recorder = createRecorder(20);
  const engine = createDrivetrain();
  const run = (x, frames) => {
    const vehicle = createVehicle({ x });
    recorder.begin(about, vehicle, engine);
    for (let i = 0; i < frames; i++) recorder.add(vehicle, engine, false, 1 / 60);
    return recorder.take();
  };
  const first = run(1, 60);
  const second = run(2, 30);
  assert.equal(createPlayback(first).vehicle.x, 1);
  assert.equal(createPlayback(second).vehicle.x, 2);
  assert.ok(second.count < first.count);
});

test('liian lyhyestä tai pitkästä ajosta ei tule tallennetta', () => {
  assert.equal(createRecorder().take(), null);
  const recorder = createRecorder(1);
  const vehicle = createVehicle();
  recorder.begin(about, vehicle, createDrivetrain());
  assert.equal(recorder.take(), null);
  for (let i = 0; i < 90; i++) recorder.add(vehicle, createDrivetrain(), false, 1 / 60);
  assert.equal(recorder.take(), null);
});

test('tallenne säilyy tavuina, ja kelvoton hylätään', () => {
  const recording = record((vehicle, time) => { vehicle.z = -time * 20; });
  const bytes = encodeRecording(recording);
  assert.deepEqual(decodeRecording(bytes), recording);
  assert.ok(bytes.length / recording.duration < 2000, `${bytes.length} tavua`);
  // Tavut voivat olla osana isompaa puskuria.
  const wide = new Uint8Array(bytes.length + 3);
  wide.set(bytes, 3);
  assert.deepEqual(decodeRecording(wide.subarray(3)), recording);
  assert.equal(decodeRecording(bytes.subarray(0, bytes.length - 2)), null);
  assert.equal(decodeRecording(new Uint8Array(40)), null);
  assert.equal(decodeRecording(new Uint8Array(0)), null);
});
