import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { createRace } from './race.js';
import { createPlayback, createRecorder } from './recording.js';
import { aboutRide, driverOf, rideOf } from './rides.js';
import { createSurfGround } from './surfGround.js';
import { FOOT, SURF_LANE, bedAt, shoreAt } from './surfShape.js';
import { KICKS, SETS, createWave } from './surfWave.js';
import { recordLap } from './testDriver.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'surffi');
const track = trackOf(level);
const wave = createWave(track.length);
const DT = 1 / 60;

/** Surffaa kierroksen: act saa tilanteen ja palauttaa ohjauksen. */
function surf(act, { seconds = 200, gap, each = () => {} } = {}) {
  const ground = createSurfGround(track);
  const { position, right, tangent } = track.samples[0];
  const driver = driverOf(level);
  const vehicle = driver.create({ x: position.x + right.x * 1.4, y: 0, z: position.z + right.z * 1.4, heading: Math.atan2(-tangent.x, -tangent.z) });
  if (gap !== undefined) vehicle.gap = gap;
  const engine = driver.createEngine();
  const race = createRace(track, driver.ride);
  const recorder = createRecorder();
  recorder.begin({ level: level.id, car: driver.id, ...aboutRide(driver.ride) }, vehicle, engine);
  let falls = 0;
  for (let falling = false; !race.finished && race.time < seconds; falling = vehicle.fall > 0) {
    const state = { vehicle, race, ...ground.columnOf(vehicle) };
    driver.update(vehicle, { throttle: 1, brake: 0, steer: 0, handbrake: 0, ...act(state) }, DT, ground);
    race.update(vehicle, DT);
    recorder.add(vehicle, engine, false, DT);
    if (vehicle.fall > 0 && !falling) falls++;
    each({ vehicle, race, ground });
  }
  if (race.finished) recorder.finish();
  return { vehicle, race, falls, ground, recording: recorder.take() };
}
/** Pitkiä kaaria seinämää ylös ja alas, putkessa suoraan. */
function weaving() {
  let up = 1;
  return ({ column, w, along }) => {
    if (w > column.wide * 0.62) up = -1;
    if (w < column.wide * 0.2) up = 1;
    const tube = wave.tubeLengthAt(along) > 8;
    return { steer: tube ? 0 : -up, handbrake: !tube && up < 0 && w > column.wide * 0.3 ? 1 : 0 };
  };
}

test('aallon pinta on jatkuva poikki seinämän ja radan ympäri', () => {
  for (const front of [0, 120, 310, 560, 760, 1050]) {
    let before = null;
    for (let along = 0; along <= track.length; along += 0.25) {
      const y = wave.surface(wave.columnAt(along, front), 1.5);
      if (before !== null) assert.ok(Math.abs(y - before) < 0.45, `front ${front}, along ${along}: ${before} → ${y}`);
      before = y;
    }
    for (let e = -40; e < 60; e += 2.5) {
      const column = wave.columnAt(front - e, front);
      let last = wave.surface(column, -20);
      for (let w = -20; w < Math.min(wave.wallOf(column), column.wide); w += 0.05) {
        const y = wave.surface(column, w);
        assert.ok(Math.abs(y - last) < 0.32, `e ${e}, w ${w.toFixed(2)}: ${last} → ${y}`);
        last = y;
      }
    }
  }
});

test('piirretty huuli jatkaa ajettavaa seinämää ja liittyy takarinteeseen', () => {
  const [lip, back] = [[0, 0], [0, 0]];
  for (const front of [40, 310, 1050]) {
    for (let e = -30; e < 30; e += 0.7) {
      const column = wave.columnAt(front - e, front);
      const wall = wave.wallOf(column);
      wave.lip(column, 0, lip);
      assert.ok(Math.hypot(lip[0] - wall, lip[1] - wave.surface(column, wall)) < 0.25, `e ${e}: seinämä`);
      wave.lip(column, 2, lip);
      wave.back(column, 0, back);
      assert.ok(Math.hypot(lip[0] - back[0], lip[1] - back[1]) < 0.9, `e ${e}: harja ${lip} ${back}`);
    }
  }
});

test('aalto riippuu vain paikasta ja murtumiskohdasta', () => {
  const again = createWave(track.length);
  for (let along = 0; along < track.length; along += 37) assert.equal(again.surface(again.columnAt(along, 200), 2), wave.surface(wave.columnAt(along, 200), 2));
  assert.equal(wave.heightOf(0), wave.heightOf(track.length));
});

test('kentällä on pitkä seinämä, kaksi putkea, hyppyreunoja, kuohua, rauhallinen välialue ja viimeinen iso aalto', () => {
  const tubes = SETS.filter(({ tube }) => tube > 12);
  assert.ok(tubes.some(({ at }) => at < 400) && tubes.some(({ at }) => at > 900));
  assert.ok(KICKS.length >= 4);
  const calm = wave.heightOf(740);
  const last = Math.max(...SETS.map(({ height }) => height));
  assert.ok(calm < 2.6 && Math.abs(wave.heightOf(1040) - last) < 0.01 && last > 6);
});

test('putkeen mahtuu surffaaja', () => {
  for (const front of [320, 1050]) {
    const column = wave.columnAt(front - 6, front);
    const lip = [0, 0];
    let [roof, nearest] = [0, Infinity];
    for (let t = 0; t <= 1; t += 0.02) {
      wave.lip(column, t, lip);
      if (Math.abs(lip[0] - column.middle) < 0.6) roof = Math.max(roof, lip[1]);
      nearest = Math.min(nearest, lip[0]);
    }
    assert.ok(roof - wave.surface(column, column.middle) > 2.4, `korkeus ${roof}`);
    assert.ok(column.middle + column.deep - nearest > 3.5, 'leveys');
    assert.equal(wave.tubeAt(column, column.middle, 0.2), 1);
    assert.equal(wave.tubeAt(wave.columnAt(front + 12, front), column.middle, 0.2), 0);
  }
});

test('ajolinja on vapaa: vettä on laudan alla eikä ranta yllä kaistalle', () => {
  for (let along = 0; along < track.length; along += 3) {
    assert.ok(shoreAt(along, track.length) > SURF_LANE.hard + 15, `ranta kohdassa ${along}`);
    for (let u = -SURF_LANE.hard; u <= SURF_LANE.hard; u += 1.5) assert.ok(bedAt(along, u, track.length) < -1.2, `pohja ${along} ${u}`);
  }
});

test('testikuljettaja surffaa kentän läpi 1–2 minuutissa pysähtymättä', () => {
  let slowest = Infinity;
  const { race } = recordLap(level, { each: ({ vehicle, time }) => { if (time > 2) slowest = Math.min(slowest, Math.hypot(vehicle.speed, vehicle.sideSpeed)); } });
  assert.ok(race.finished && race.time > 60 && race.time < 135, `${race.time.toFixed(1)} s`);
  assert.ok(slowest > 3, `hitain ${slowest.toFixed(1)} m/s`);
});

test('mikään ohjaus ei jätä lautaa jumiin eikä aallon taakse', () => {
  let seed = 5;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let mashed = {};
  let n = 0;
  const styles = {
    'ylös': () => ({ steer: -1 }), 'alas': () => ({ steer: 1 }), 'jarru': () => ({ brake: 1, throttle: 0 }), 'ei mitään': () => ({ throttle: 0 }), 'käsijarru': () => ({ handbrake: 1, steer: -1 }),
    sekaisin: () => { if (n++ % 20 === 0) mashed = { throttle: random(), brake: random() < 0.3 ? 1 : 0, steer: random() * 2 - 1, handbrake: random() < 0.3 ? 1 : 0 }; return mashed; },
  };
  for (const [name, act] of Object.entries(styles)) {
    let [checked, from, behind, covered, before] = [0, 0, 0, 0, null];
    surf(act, { seconds: 90, each({ vehicle, race, ground }) {
      const { w, column, along } = ground.columnOf(vehicle);
      covered += before === null ? 0 : wave.between(along - before);
      before = along;
      behind = w > column.wide + 2.5 ? behind + DT : 0;
      assert.ok(behind < 3, `${name}: aallon takana`);
      assert.ok([vehicle.x, vehicle.y, vehicle.z, vehicle.gap].every(Number.isFinite), name);
      if (race.time < checked + 5) return;
      assert.ok(race.finished || covered - from > 12, `${name}: ${(covered - from).toFixed(1)} m viidessä sekunnissa`);
      [checked, from] = [race.time, covered];
    } });
  }
});

test('kaatumisen jälkeen matka jatkuu nopeasti ja ketju katkeaa', () => {
  let [fell, up, crashed] = [null, null, false];
  surf(weaving(), { seconds: 40, each({ vehicle, race }) {
    if (race.time > 12 && !crashed && vehicle.air === 0) {
      vehicle.fall = 1.2;
      vehicle.impact = 6;
      crashed = true;
      fell = race.time;
    } else if (crashed && up === null && vehicle.fall === 0) up = race.time;
    if (up !== null && race.time > up + 2.5 && race.time < up + 2.6) assert.ok(vehicle.gap > -20 && Math.hypot(vehicle.speed, vehicle.sideSpeed) > 6, `gap ${vehicle.gap}`);
  } });
  assert.ok(up - fell < 2, `${up - fell} s`);
});

test('harjalta ja hyppyreunoista pääsee ilmaan, ja lento päättyy', () => {
  let [longest, highest] = [0, 0];
  const { vehicle } = surf(() => ({ steer: -0.6 }), { each: ({ vehicle: { air, airTime } }) => { [longest, highest] = [Math.max(longest, airTime), Math.max(highest, air)]; } });
  assert.ok(vehicle.flights >= 4, `${vehicle.flights} lentoa`);
  assert.ok(longest > 0.4 && longest < 2.6, `pisin ${longest} s`);
  assert.ok(highest > 0.5 && highest < 11, `korkein ${highest} m, korkeus on laskettu aallon pohjasta`);
});

test('putkiaika, leikkaukset ja hypyt tuovat pisteitä', () => {
  let inside = 0;
  const { race, falls } = surf(weaving(), { each: ({ vehicle }) => { inside += vehicle.tube > 0.5 ? DT : 0; } });
  const straight = surf(() => ({ steer: 1 })).race;
  assert.ok(race.finished && falls === 0);
  assert.ok(inside > 1, `putkessa ${inside.toFixed(1)} s`);
  assert.ok(race.score > straight.score * 2, `${race.score} ja ${straight.score}`);
  assert.ok(race.score < 60000, 'pisteet mahtuvat selvästi kattoon');
});

test('sama ajo toistuu samana, ja uusinnassa aalto on samassa kohdassa', () => {
  const [first, second] = [surf(weaving()), surf(weaving())];
  assert.equal(first.race.score, second.race.score);
  assert.deepEqual([first.vehicle.x, first.vehicle.z, first.vehicle.gap], [second.vehicle.x, second.vehicle.z, second.vehicle.gap]);
  const ground = createSurfGround(track);
  const live = [];
  const { recording } = surf(weaving(), { each: ({ vehicle, race, ground: own }) => live.push({ time: race.time, y: vehicle.y, front: own.breaksAt(), tube: vehicle.tube }) });
  const playback = createPlayback(recording, rideOf('surffi').spec);
  for (let i = 60; i < live.length - 60; i += 9) { // uusinta kulkee eteenpäin kuva kerrallaan
    const { vehicle } = playback.seek(live[i].time);
    ground.follow(vehicle);
    assert.ok(Math.abs(wave.between(ground.breaksAt() - live[i].front)) < 0.6, `${live[i].time}: aalto ${ground.breaksAt()} ja ${live[i].front}`);
    assert.ok(Math.abs(vehicle.y - live[i].y) < 0.15, `${live[i].time}: korkeus`);
    assert.ok(Math.abs(vehicle.tube - live[i].tube) < 0.12, `${live[i].time}: putki`);
  }
});

test('meren reuna kohtaa rannan', () => {
  for (let along = 0; along < track.length; along += 11) assert.ok(Math.abs(bedAt(along, -shoreAt(along, track.length), track.length)) < 0.35);
  assert.ok(FOOT < SURF_LANE.low);
});
