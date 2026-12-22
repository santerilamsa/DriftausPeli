import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CARS } from './cars.js';
import { MAX_LAP, MIN_LAP, RANK_LIMIT, boardChanges, isLap, lapText, toLap } from './lapTimes.js';
import { LEVELS } from './levels.js';
import { createTrack } from './road.js';

test('aika näytetään minuutteina, sekunteina ja sadasosina', () => {
  assert.equal(lapText(93456), '1:33,45');
  assert.equal(lapText(59999), '0:59,99');
  assert.equal(lapText(600000), '10:00,00');
  assert.equal(lapText(61005), '1:01,00');
});

test('raja hylkää vain ajat, joihin autot eivät pysty', () => {
  const fastest = Math.max(...CARS.map(({ handling }) => handling.topSpeed));
  for (const { name, points } of LEVELS) {
    // Jarrutukset vievät aikaa, joten huippunopeudella ajettu kierros on aina todellista nopeampi.
    assert.ok(createTrack(points).length / fastest > MIN_LAP / 1000 * 0.85, name);
  }
  assert.equal(toLap(MIN_LAP / 1000, 'viima'), '40000.viima');
  assert.equal(toLap(39.999, 'viima'), null);
  assert.ok(isLap('600000.viima'));
  for (const lap of ['600001.viima', '39999.viima', '60000', '60000.', 60000, null]) assert.equal(isLap(lap), false);
});

test('tulostaululla muuttuu vain se, mikä pelaajan tiedoissa muuttui', () => {
  const data = (name, times) => ({ nick: { name, changed: 1 }, times });
  const saved = data('Kettu', { 'a.x': '60000.viima', 'b.x': '70000.supra' });
  assert.deepEqual(boardChanges(null, data('', saved.times)), []);
  assert.deepEqual(boardChanges(saved, saved), []);
  assert.deepEqual(boardChanges(saved, data('Kettu', { ...saved.times, 'a.x': '59000.viima' })), [['a.x', { name: 'Kettu', car: 'viima', time: 59000 }]]);
  assert.deepEqual(boardChanges(saved, null), [['a.x', null], ['b.x', null]]);
  assert.deepEqual(boardChanges({ version: 1 }, saved).length, 2);
  // Uudemman peliversion autolla ajettu aika säilyy listalla, ja sen nimimerkin voi vaihtaa.
  const newer = data('Kettu', { 'a.x': '60000.uusiauto' });
  assert.deepEqual(boardChanges(newer, newer), []);
  assert.deepEqual(boardChanges(newer, data('Susi', newer.times)), [['a.x', { name: 'Susi', car: 'uusiauto', time: 60000 }]]);
});

test('Firestoren säännöissä on samat rajat, ja jokainen pelin auto on sallittu', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes(`data.time >= ${MIN_LAP} && data.time <= ${MAX_LAP}`));
  assert.ok(rules.includes(`request.query.limit <= ${RANK_LIMIT}`));
  const allowed = /data\.car in \[(.*?)\]/.exec(rules)[1];
  for (const { id } of CARS) assert.ok(allowed.includes(`'${id}'`), id);
});
