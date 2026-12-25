import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDirectionChoice, FORWARD, REVERSE, everyWay, inDirection, reverseTrack, startOf } from './direction.js';
import { createEchoZone } from './echo.js';
import { LEVELS } from './levels.js';
import { goalsOf } from './medals.js';
import { cleanProgress } from './progressData.js';
import { FINISH_SAMPLE } from './race.js';
import { recordKey } from './records.js';
import { fakeStorage } from './testStorage.js';
import { trackOf } from './track.js';

const roads = LEVELS.filter(({ ride }) => !ride);
const reverse = (level) => inDirection(level, REVERSE);

test('vain autojen kentillä on kaksi ajosuuntaa', () => {
  for (const level of LEVELS) {
    assert.equal(inDirection(level, FORWARD), level);
    assert.equal(Boolean(reverse(level).reverse), !level.ride, level.id);
  }
  assert.equal(everyWay(LEVELS).length, LEVELS.length + roads.length);
});

test('käännetty rata on sama rata toisin päin', () => {
  for (const level of roads) {
    const track = trackOf(level);
    const { samples, room, length } = reverseTrack(track);
    const count = samples.length;
    assert.equal(count, track.samples.length);
    assert.equal(length, track.length);
    assert.equal(samples[FINISH_SAMPLE].position, track.samples[FINISH_SAMPLE].position, 'maaliviiva pysyy paikallaan');
    for (let i = 0; i < count; i += 7) {
      const from = (2 * FINISH_SAMPLE - i + count) % count;
      const [here, there] = [samples[i], track.samples[from]];
      assert.equal(here.position, there.position);
      assert.ok(here.tangent.dot(there.tangent) < -0.999 && here.right.dot(there.right) < -0.999);
      // Kulkusuunta osoittaa seuraavaan pisteeseen, ja nousu on laskua toisin päin.
      assert.ok(samples[(i + 1) % count].position.clone().sub(here.position).dot(here.tangent) > 0, level.id);
      if (there.grade) assert.equal(here.grade, -there.grade);
      for (const side of [-1, 1]) {
        assert.equal(room.edgeAt(side, i), track.room.edgeAt(-side, from));
        assert.deepEqual(room.groundAt(side, i, 7), track.room.groundAt(-side, from, 7));
        assert.deepEqual(room.wallNormal?.(side, i), track.room.wallNormal?.(-side, from));
        assert.deepEqual(room.bankAt?.(side, i), track.room.bankAt?.(-side, from));
      }
    }
  }
});

test('lähtö on tien reunojen sisällä ja katsoo maaliviivalle', () => {
  for (const level of roads) {
    const { samples, room } = reverseTrack(trackOf(level));
    const { x, z, heading } = startOf({ samples });
    const gate = samples[FINISH_SAMPLE].position;
    assert.ok(-Math.sin(heading) * (gate.x - x) - Math.cos(heading) * (gate.z - z) > 8, level.id);
    assert.ok(room.edgeAt(1, 0) > 2.6 + 1.5, level.id);
  }
});

test('kaiku kuuluu samoissa paikoissa kumpaankin suuntaan', () => {
  for (const level of roads) {
    const track = trackOf(level);
    const [there, back] = [createEchoZone(track, level), createEchoZone(reverseTrack(track), level)];
    for (let i = 0; i < track.samples.length; i += 5) assert.equal(back.at(track.samples[i].position), there.at(track.samples[i].position), level.id);
  }
});

test('vastasuunnalla on oma ennätys, joka kelpaa tallennukseen, ja samat mitalirajat', () => {
  const keys = everyWay(LEVELS).map(recordKey);
  assert.equal(new Set(keys).size, keys.length);
  const records = Object.fromEntries(keys.map((key) => [key, 1000]));
  assert.deepEqual(cleanProgress({ records }).records, records);
  for (const level of roads) assert.deepEqual(goalsOf(reverse(level)), goalsOf(level));
});

test('valinta muistetaan, ja vieras arvo tarkoittaa tavallista suuntaa', () => {
  const storage = fakeStorage();
  createDirectionChoice(() => storage).set(REVERSE);
  assert.equal(createDirectionChoice(() => storage).get(), REVERSE);
  createDirectionChoice(() => storage).set('sivuttain');
  assert.equal(createDirectionChoice(() => storage).get(), FORWARD);
});
