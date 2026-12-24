import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBeltDrive, updateBeltDrive } from './beltDrive.js';
import { engineOf } from './engines.js';
import { boardChanges } from './leaderboard.js';
import { LEVELS } from './levels.js';
import { cleanProgress } from './progressData.js';
import { JUMP, createRace } from './race.js';
import { createPlayback, decodeRecording, encodeRecording } from './recording.js';
import { recordKey } from './records.js';
import { RIDES, specOf } from './rides.js';
import { recordLap } from './testDriver.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'tunturi');
const states = [];
const lap = recordLap(level, { each: ({ vehicle, time }) => states.push({ time, x: vehicle.x, y: vehicle.y, air: vehicle.air, powder: vehicle.powder, flights: vehicle.flights }) });

test('kelkan ajon tallenne toistuu samana, myös lennot ja pinta', () => {
  const recording = decodeRecording(encodeRecording(lap.recording));
  assert.deepEqual(recording, lap.recording);
  const playback = createPlayback(recording, specOf('kelkka'));
  for (let n = 300; n < states.length - 10; n += 97) {
    const { time, x, y, air, powder, flights } = states[n];
    const { vehicle } = playback.seek(time);
    assert.ok(Math.hypot(vehicle.x - x, vehicle.y - y) < 0.05, `${time}`);
    assert.ok(Math.abs(vehicle.air - air) < 0.12 && Math.abs(vehicle.powder - powder) < 0.12, `${time}: ${vehicle.air} ${air}`);
    assert.ok(Math.abs(vehicle.flights - flights) <= 1);
  }
});

test('auton tallenteessa ei ole lentokanavia', () => {
  const { recording } = recordLap(LEVELS.find(({ id }) => id === 'parkkitalo'));
  const { recording: again } = { recording: decodeRecording(encodeRecording(recording)) };
  assert.equal(again.flies, undefined);
  assert.ok(recording.states.length / recording.count < lap.recording.states.length / lap.recording.count);
});

/** Pisteet yhdestä hypystä: kelkka kulkee radan alkua, ja lento päättyy kohdassa 20. */
function jumpScore(flight, jumps = true) {
  const track = trackOf(level);
  const race = createRace(track, { jumps });
  for (let i = 0; i < 140; i++) {
    const { x, z } = track.samples[i].position;
    race.update({ x, z, speed: 20, sideSpeed: 0, driftAngle: 0, impact: 0, air: i > 10 && i < 20 ? 1 : 0, flights: i >= 20 ? 1 : 0, flight: i >= 20 ? flight : null }, 0.06);
  }
  return race;
}
const flightOf = (time, length, clean = true) => ({ time, length, height: 1, clean, rough: false });

test('hypystä saa pisteitä ilma-ajan ja pituuden mukaan, puhtaasta alastulosta enemmän', () => {
  const [short, long, messy] = [flightOf(0.6, 12), flightOf(1.2, 26), flightOf(1.2, 26, false)].map((flight) => jumpScore(flight).score);
  assert.ok(short > 0 && long > short && messy < long && messy > 0, `${short} ${long} ${messy}`);
  assert.equal(jumpScore(flightOf(JUMP.shortest - 0.05, 5)).score, 0, 'töyssy ei ole hyppy');
  assert.equal(jumpScore(flightOf(1.2, 26), false).score, 0, 'autot eivät saa hypyistä pisteitä');
});

test('kelkan ennätys kelpaa nykyisille säännöille: tulostaulun rivillä ei ole autoa', () => {
  const key = recordKey(level);
  assert.match(key, /^[a-z0-9-]{1,30}\.p[0-9]{1,4}\.[a-z0-9]{1,8}$/);
  const data = cleanProgress({ records: { [key]: 5000 }, cars: { [key]: '' }, nick: { name: 'Kettu', changed: 1 } });
  assert.deepEqual(data.cars, {});
  const rows = boardChanges(null, data).filter(([, , row]) => row);
  assert.deepEqual(rows.map(([, , row]) => row), [{ name: 'Kettu', car: '', score: 5000 }]);
});

test('hihnaveto: kierrokset nousevat heti kaasulla, pysyvät rajoissa ja karkaavat ilmassa', () => {
  for (const { sound, spec: handling } of RIDES.filter(({ drive }) => drive.update === updateBeltDrive)) {
    const spec = engineOf(sound);
    const engine = createBeltDrive(spec);
    const ride = { speed: 0, air: 0, wheelspin: 0, handling };
    const run = (throttle, seconds, state = {}) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        updateBeltDrive(engine, { ...ride, ...state }, { throttle, brake: 0 }, 1 / 60);
        assert.ok(engine.rpm >= spec.idle * 0.9 && engine.rpm <= spec.limit * 1.02, `${engine.rpm}`);
      }
      return engine.rpm;
    };
    const idle = run(0, 2);
    const pulling = run(1, 0.6, { speed: 8 });
    const cruising = run(1, 1, { speed: 25 });
    const flying = run(1, 0.7, { speed: 25, air: 1 });
    assert.ok(Math.abs(idle - spec.idle) < 60 && pulling > idle * 2 && cruising >= pulling && flying > cruising, [idle, pulling, cruising, flying].join(' '));
  }
});
