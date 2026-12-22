import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CARS } from './cars.js';
import { MAX_SCORE, RANK_LIMIT, boardChanges } from './leaderboard.js';
import { LEVELS } from './levels.js';
import { BONUS, CHAIN, FINISH_SAMPLE, createRace } from './race.js';
import { trackOf } from './track.js';

const data = (name, records, cars = {}) => ({ version: 3, nick: { name, changed: 1 }, records, cars });

test('yläraja on suurempi kuin mikään mahdollinen tulos, mutta samaa suuruusluokkaa', () => {
  // Pisteet metriltä täydellä luisukulmalla mitataan pelin omasta laskurista, kerroin ja bonukset lisätään täysinä.
  const samples = trackOf(LEVELS[0]).samples;
  const track = { samples, length: samples.length };
  const race = createRace(track);
  for (let i = 0; i <= 20; i++) {
    const { x, z } = samples[i].position;
    race.update({ x, z, heading: 0, driftAngle: 1, speed: 10, sideSpeed: 0, impact: 0 }, 0.01);
  }
  const bonuses = CHAIN.most + Math.max(...BONUS.speed.map(({ add }) => add)) + BONUS.wall.add;
  const perMetre = (race.drift / 20) * bonuses;
  assert.ok(perMetre > 105 && perMetre < 115, `${perMetre}`);
  const most = LEVELS.map((level) => {
    const { samples: { length: count }, length } = trackOf(level);
    return perMetre * length * ((count + FINISH_SAMPLE) / count);
  });
  assert.ok(Math.max(...most) < MAX_SCORE, `${Math.max(...most)}`);
  assert.ok(Math.max(...most) > MAX_SCORE / 2);
});

test('tulostaululla muuttuu vain se, mikä pelaajan tiedoissa muuttui', () => {
  const saved = data('Kettu', { 'a.p2.x': 900, 'b.p2.x': 50 }, { 'a.p2.x': 'viima' });
  assert.deepEqual(boardChanges(null, data('', saved.records)), []);
  assert.deepEqual(boardChanges(saved, saved), []);
  assert.deepEqual(boardChanges(saved, data('Kettu', { ...saved.records, 'b.p2.x': 60 }, { ...saved.cars, 'b.p2.x': 'supra' })),
    [['scores', 'b.p2.x', { name: 'Kettu', car: 'supra', score: 60 }]]);
  assert.deepEqual(boardChanges(saved, null), [['scores', 'a.p2.x', null], ['scores', 'b.p2.x', null]]);
  assert.deepEqual(boardChanges(null, saved), [
    ['scores', 'a.p2.x', { name: 'Kettu', car: 'viima', score: 900 }], ['scores', 'b.p2.x', { name: 'Kettu', car: '', score: 50 }],
  ]);
  // Mahdoton tulos ei mene listalle, eikä se estä muiden tallennusta.
  assert.deepEqual(boardChanges(null, data('Kettu', { 'a.p2.x': MAX_SCORE + 1 })), []);
  // Uudemman peliversion autolla ajettu tulos säilyy listalla.
  const newer = data('Kettu', { 'a.p2.x': 5 }, { 'a.p2.x': 'uusiauto' });
  assert.deepEqual(boardChanges(newer, newer), []);
});

test('askeleen 44 aikarivit poistuvat, ja vanhat ennätykset pääsevät listalle', () => {
  const old = (name) => ({ version: 2, nick: { name, changed: 1 }, records: { 'a.p2.x': 900 }, times: { 'a.x': '80000.viima' } });
  assert.deepEqual(boardChanges(old('Kettu'), data('Kettu', { 'a.p2.x': 900 })), [
    ['times', 'a.x', null], ['scores', 'a.p2.x', { name: 'Kettu', car: '', score: 900 }],
  ]);
  assert.deepEqual(boardChanges(old('Kettu'), data('', { 'a.p2.x': 900 })), [['times', 'a.x', null]]);
  assert.deepEqual(boardChanges(old('Kettu'), null), [['times', 'a.x', null]]);
  assert.deepEqual(boardChanges(old(''), data('', { 'a.p2.x': 900 })), []);
  assert.deepEqual(boardChanges({ version: 1, records: { 'a.p2.x': 900 } }, null), []);
});

test('Firestoren säännöissä on samat rajat, ja jokainen pelin auto on sallittu', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes(`data.score > 0 && data.score <= ${MAX_SCORE} `));
  assert.ok(rules.includes(`request.query.limit <= ${RANK_LIMIT}`));
  const allowed = /data\.car in \['', (.*?)\]/.exec(rules)[1];
  for (const { id } of CARS) assert.ok(allowed.includes(`'${id}'`), id);
});
