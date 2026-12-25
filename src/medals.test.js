import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { MEDALS, goalText, goalsOf, medalCount, medalOf, medalText, nextMedal } from './medals.js';
import { TIME_CAP, isTimed } from './results.js';

const level = (id) => LEVELS.find((each) => each.id === id);

test('joka kentällä on kolme nousevaa rajaa, jotka mahtuvat ennätyksen rajoihin', () => {
  for (const each of LEVELS) {
    const goals = goalsOf(each);
    assert.equal(goals.length, MEDALS.length, each.id);
    assert.ok(goals[0] > 0 && goals[0] < goals[1] && goals[1] < goals[2] && goals[2] <= 250_000, `${each.id}: ${goals}`);
  }
});

test('mitali tulee täsmälleen rajalla, ja ilman tulosta sitä ei ole', () => {
  const goals = goalsOf(level('metsatie'));
  assert.equal(medalOf(level('metsatie'), 0), null);
  assert.equal(medalOf(level('metsatie'), goals[0] - 1), null);
  assert.deepEqual(goals.map((goal) => medalOf(level('metsatie'), goal).id), ['pronssi', 'hopea', 'kulta']);
  assert.equal(nextMedal(level('metsatie'), goals[2]), null);
  assert.equal(nextMedal(level('metsatie'), goals[1]).medal.id, 'kulta');
});

test('aika-ajossa nopeampi kierros on parempi', () => {
  const moto = level('motocross');
  assert.ok(isTimed(moto));
  assert.equal(medalOf(moto, TIME_CAP - 77_000).id, 'kulta');
  assert.equal(medalOf(moto, TIME_CAP - 95_000).id, 'pronssi');
  assert.equal(medalOf(moto, TIME_CAP - 120_000), null);
  assert.equal(goalText(moto, 0), 'Pronssiin aika 1:40,00');
  assert.equal(medalText(moto, TIME_CAP - 80_500), 'Hopeamitali! Kultaan jäi 2,50 sekuntia.');
});

test('tekstit kertovat mitalin ja matkan seuraavaan', () => {
  const forest = level('metsatie');
  assert.equal(medalText(forest, 1000), 'Pronssiin jäi 2\u00a0500 pistettä.');
  assert.equal(medalText(forest, 20000), 'Kultamitali!');
  assert.equal(goalText(forest, 20000), 'Kaikki kentän mitalit on ajettu');
});

test('mitalit lasketaan kategorioittain', () => {
  assert.deepEqual(medalCount(LEVELS, 'autot', ({ id }) => ({ metsatie: 9000, satama: 99999 })[id] ?? 0), { earned: 10, of: 78 }); // kumpikin suunta erikseen
  assert.deepEqual(medalCount(LEVELS, 'surffi', () => 0), { earned: 0, of: 3 });
});
