import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LEVELS } from './levels.js';
import { createRace } from './race.js';
import { createPlayback, createRecorder } from './recording.js';
import { recordKey } from './records.js';
import { aboutRide, driverOf } from './rides.js';
import { rigOf } from './rigs.js';
import { createSurfGround } from './surfGround.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'surffi');
const track = trackOf(level);
const DT = 1 / 60;

/** Surffaa harjalta harjalle. air(n, time) antaa ohjauksen lennolla n. */
function surf(air, { seconds = 200, top = 1.1, each = () => {} } = {}) {
  const ground = createSurfGround(track);
  const { position, right, tangent } = track.samples[0];
  const driver = driverOf(level);
  const board = driver.create({ x: position.x + right.x * 1.4, y: 0, z: position.z + right.z * 1.4, heading: Math.atan2(-tangent.x, -tangent.z) });
  const race = createRace(track, driver.ride);
  const recorder = createRecorder();
  const engine = driver.createEngine();
  recorder.begin({ level: level.id, car: driver.id, ...aboutRide(driver.ride) }, board, engine);
  const tricks = [];
  let [up, n, flying, falls, count] = [1, -1, false, 0, 0];
  while (!race.finished && race.time < seconds) {
    const { column, w } = ground.columnOf(board);
    if (board.air > 0 && !flying) n++;
    flying = board.air > 0;
    if (top !== null && w > column.wide * top) up = -1;
    if (w < column.wide * 0.15) up = 1;
    const falling = board.fall > 0;
    driver.update(board, { throttle: 1, brake: 0, steer: flying || top === null ? 0 : -up, handbrake: 0, ...(flying && air(n, board.airTime)) }, DT, ground);
    race.update(board, DT);
    recorder.add(board, engine, false, DT);
    if (board.fall > 0 && !falling) falls++;
    if (race.jump && race.jump.count !== count) {
      count = race.jump.count;
      tricks.push(race.jump);
    }
    each({ board, race });
  }
  if (race.finished) recorder.finish();
  return { board, race, tricks, falls, recording: recorder.take() };
}
const STYLES = [{ steer: -1 }, { steer: 1, handbrake: 1 }, { brake: 1 }, { steer: 1, brake: 1 }, { handbrake: 1 }, {}];
const mixed = surf((n) => STYLES[n % STYLES.length]);

test('harjalta pääsee ilmaan joka nousulla, ja lento riittää pyörähdykseen', () => {
  assert.ok(mixed.race.finished && mixed.race.time > 60 && mixed.race.time < 125, `${mixed.race.time}`);
  assert.ok(mixed.board.flights > 15, `${mixed.board.flights} lentoa`);
  assert.ok(mixed.falls <= 1, `${mixed.falls} kaatumista`);
  const names = new Set(mixed.tricks.map(({ name }) => name));
  for (const wanted of [/^(360|540)/, /Indy/, /Method/, /Ilmahyppy/]) assert.ok([...names].some((name) => wanted.test(name)), `${wanted}: ${[...names]}`);
});

test('käännökset ylös ja alas tuovat pisteitä, suoraan laskettelu ja ohjauksen pohjassa pitäminen eivät juuri', () => {
  const carving = surf(() => ({}), { top: 0.62 });
  const cuts = carving.tricks.filter(({ name }) => /käännös|Kaarros|Snap/.test(name));
  assert.ok(cuts.length > 20, `${cuts.length}`);
  const straight = surf(() => ({}), { top: null }).race.score;
  const same = surf(() => ({ steer: -1 })).race.score;
  assert.ok(carving.race.score > straight * 3, `${carving.race.score} ja ${straight}`);
  assert.ok(mixed.race.score > same * 1.2, `vaihtelu ${mixed.race.score}, sama temppu ${same}`);
  assert.ok(mixed.race.score < 200000);
});

test('peräkkäiset lennot eivät kiihdytä lautaa yli kentän vauhdin', () => {
  let fastest = 0;
  const { race } = surf(() => ({ steer: -1, handbrake: 1 }), { each: ({ board }) => { fastest = Math.max(fastest, Math.hypot(board.speed, board.sideSpeed)); } });
  assert.ok(fastest < 25 && race.time > 65, `${fastest} m/s, ${race.time} s`);
});

test('pyörähdys ei käännä kulkusuuntaa, ja lauta osoittaa pian taas menosuuntaan', () => {
  let since = 0;
  surf(() => ({ steer: 1 }), { seconds: 40, each: ({ board }) => {
    since = board.air > 0 ? 0 : since + DT;
    if (since > 0.6) assert.ok(board.spinY > 0.95, `${board.spin}`);
    assert.ok(Math.abs(board.spinX ** 2 + board.spinY ** 2 - 1) < 1e-9 && Math.abs(board.grab) <= 1);
  } });
});

test('uusinta näyttää saman pyörähdyksen ja otteen', () => {
  const live = [];
  const { recording } = surf(() => ({ steer: 1, handbrake: 1 }), { each: ({ board, race }) => live.push([race.time, board.spinX, board.spinY, board.grab]) });
  const playback = createPlayback(recording, driverOf(level).create({}).handling);
  let [worst, grabbed] = [0, 0];
  for (let i = 30; i < live.length - 30; i += 5) {
    const [time, spinX, spinY, grab] = live[i];
    const { vehicle } = playback.seek(time);
    worst = Math.max(worst, Math.abs(Math.atan2(vehicle.spinX * spinY - vehicle.spinY * spinX, vehicle.spinX * spinX + vehicle.spinY * spinY)));
    grabbed = Math.max(grabbed, vehicle.grab);
    assert.ok(Math.abs(vehicle.grab - grab) < 0.35);
  }
  assert.ok(worst < 0.4 && grabbed > 0.9, `${worst} ${grabbed}`);
});

test('ilmassa lauta kiertyy pystyakselin ympäri ja asento lasketaan virheittä', () => {
  const rig = rigOf('surffi');
  const object = new THREE.Object3D();
  object.rotation.order = 'YXZ';
  const facing = (spin) => {
    rig.place(object, { x: 0, y: 0, z: 0, heading: 0.4, climb: 0.2, bank: 0.1, spinX: Math.sin(spin), spinY: Math.cos(spin) });
    return new THREE.Vector3(0, 0, -1).applyEuler(object.rotation);
  };
  const [ahead, back] = [facing(0), facing(Math.PI)];
  assert.ok(Math.abs(ahead.x + back.x) < 1e-6 && Math.abs(ahead.z + back.z) < 1e-6 && Math.abs(ahead.y + back.y) < 1e-6);
  const model = new THREE.Group();
  for (const name of ['Board', 'Rider']) model.add(Object.assign(new THREE.Group(), { name }));
  const chassis = new THREE.Group();
  const [board, figure] = [...model.children];
  const parts = { body: chassis, board, figure, rider: null, pose: { rail: 0, lean: 0, crouch: 0.5, twist: 0.5, spread: 0.6, tube: 0, shift: 0, arms: 0, pump: 0, x: null, z: null } };
  surf((n) => STYLES[n % STYLES.length], { seconds: 20, each: ({ board: state }) => {
    rig.pose(parts, state);
    assert.ok(Number.isFinite(chassis.rotation.z) && Object.values(parts.pose).every(Number.isFinite));
  } });
});

test('surffin uudet pisteet eivät sekoitu vanhoihin ennätyksiin', () => assert.match(recordKey(level), /^surffi\.p2001\./));
