import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SCORE, boardChanges } from './leaderboard.js';
import { LEVELS } from './levels.js';
import { createProgress } from './progress.js';
import { recordKey } from './records.js';
import { TIME_CAP, isTimed, lapText, resultOf, resultPhrase, resultText } from './results.js';
import { fakeStorage } from './testStorage.js';

const levelOf = (wanted) => LEVELS.find(({ id }) => id === wanted);
const [road, moto] = ['metsatie', 'motocross'].map(levelOf);
const lap = (time) => resultOf(moto, { time, score: 0 });

test('vain crossissa ajetaan aikaa vastaan', () => {
  assert.deepEqual(LEVELS.filter(isTimed).map(({ id }) => id), ['motocross']);
  assert.equal(resultOf(road, { time: 80, score: 1234 }), 1234);
  assert.equal(resultPhrase(road, 1234).replace(/\s/g, ' '), '1 234 pistettä');
});

test('nopeampi aika on suurempi tulos ja näkyy samana aikana kuin maalissa', () => {
  assert.ok(lap(80.44) > lap(80.45));
  for (let ms = 60000; ms < 200000; ms += 37) assert.equal(resultText(moto, lap(ms / 1000)), lapText(ms / 1000));
  assert.equal(resultPhrase(moto, lap(80.45)), '1:20,45');
  assert.equal(TIME_CAP, MAX_SCORE);
  assert.equal(lap(300), 0);
  assert.equal(resultText(moto, 0), 'yli 4:10,00');
});

test('ennätys on nopein aika, eikä aika kerrytä pisteitä tai sekoitu vanhoihin pisteisiin', () => {
  const storage = fakeStorage();
  const progress = createProgress(() => storage);
  assert.match(recordKey(moto), /^motocross\.p1001\.[a-z0-9]{1,8}$/);
  assert.match(recordKey(road), /^metsatie\.p3\./);
  storage.setItem(`driftauspeli.ennatys.${recordKey(moto).replace('p1001', 'p3')}`, '240000');
  assert.equal(progress.readRecord(moto), 0);
  assert.equal(progress.finishLap(moto, lap(300), ''), false);
  assert.equal(progress.finishLap(moto, lap(90), ''), true);
  assert.equal(progress.finishLap(moto, lap(95), ''), false);
  assert.equal(progress.finishLap(moto, lap(82.5), ''), true);
  assert.equal(resultText(moto, progress.readRecord(moto)), '1:22,50');
  assert.equal(progress.total(), 0);
  progress.finishLap(road, 500, 'viima');
  assert.equal(progress.total(), 500);
});

test('aika pääsee tulostaululle samassa muodossa kuin pisteet', () => {
  const data = { version: 3, records: { [recordKey(moto)]: lap(82.5) }, cars: {}, nick: { name: 'Kuski', changed: 1 } };
  assert.deepEqual(boardChanges(null, data), [['scores', recordKey(moto), { name: 'Kuski', car: '', score: 167500 }]]);
});
