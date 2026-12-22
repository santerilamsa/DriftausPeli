import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { LEVELS } from './levels.js';
import { boardChanges } from './leaderboard.js';
import { createProgress } from './progress.js';
import { SCORING } from './race.js';
import { recordKey } from './records.js';
import { fakeStorage } from './testStorage.js';

let storage;
let progress;
beforeEach(() => {
  storage = fakeStorage();
  progress = createProgress(() => storage);
});
const [level, other] = LEVELS;

test('vain parempi tulos on uusi ennätys', () => {
  assert.equal(progress.readRecord(level), 0);
  assert.equal(progress.finishLap(level, 0), false);
  assert.equal(progress.finishLap(level, 900), true);
  assert.equal(progress.finishLap(level, 900), false);
  assert.equal(progress.finishLap(level, 1200), true);
  assert.equal(progress.readRecord(level), 1200);
  assert.equal(progress.readRecord(other), 0);
});

test('ennen askelta 41 tehdyt ennätykset säilyvät', () => {
  storage.setItem(`driftauspeli.ennatys.${recordKey(level)}`, '4321');
  assert.equal(progress.readRecord(level), 4321);
  assert.equal(progress.total(), 0);
  assert.equal(progress.finishLap(other, 100), true);
  assert.equal(progress.finishLap(level, 4000), false);
  assert.equal(progress.readRecord(level), 4321);
  assert.equal(storage.getItem(`driftauspeli.ennatys.${recordKey(level)}`), '4321');
});

test('vanhalla laskutavalla tehty ennätys ei näy, mutta sitä ei poisteta', () => {
  const old = recordKey(level).replace(`.p${SCORING}.`, `.p${SCORING - 1}.`);
  storage.setItem(`driftauspeli.ennatys.${level.id}`, '99999');
  storage.setItem(`driftauspeli.ennatys.${old}`, '88888');
  assert.equal(progress.readRecord(level), 0);
  assert.equal(progress.finishLap(level, 10), true);
  assert.equal(storage.getItem(`driftauspeli.ennatys.${level.id}`), '99999');
  assert.equal(progress.data().records[old], 88888);
});

test('ketjujen tulo vaihtoi tunnisteen: vanhat tiedot jäävät talteen ja yhteispisteet säilyvät', () => {
  const key = recordKey(level);
  const old = key.replace('.p3.', '.p2.');
  assert.ok(SCORING === 3 && key !== old);
  const cloud = {
    version: 3, records: { [old]: 88888 }, cars: { [old]: 'viima' }, nick: { name: 'Kettu', changed: 5 },
    counters: { abcdefgh1234: 45000 }, unlocked: [], looks: {},
  };
  progress.signIn('a');
  progress.receive('a', cloud);
  assert.deepEqual([progress.readRecord(level), progress.total()], [0, 45000]);
  assert.equal(progress.finishLap(level, 700, 'supra'), true);
  assert.deepEqual([progress.readRecord(level), progress.total()], [700, 45700]);
  assert.deepEqual(progress.data().records, { [old]: 88888, [key]: 700 });
  // Tulostaululle tulee vain uusi rivi: vanhan laskutavan rivi jää pilveen omaan listaansa.
  assert.deepEqual(boardChanges(cloud, progress.data()), [['scores', key, { name: 'Kettu', car: 'supra', score: 700 }]]);
});

test('radan muutos nollaa vain sen kentän ennätyksen', () => {
  for (const each of LEVELS) progress.finishLap(each, 500);
  const points = level.points.map(([x, z], i) => (i === 5 ? [x + 1, z] : [x, z]));
  assert.equal(progress.readRecord({ ...level, points }), 0);
  assert.equal(progress.readRecord({ ...level, points: [...level.points].reverse() }), 0);
  assert.equal(progress.readRecord({ ...level, name: 'Uusi nimi', theme: {} }), 500);
  assert.equal(progress.readRecord(other), 500);
});

test('estetty tallennus ei kaada peliä, ja tulokset säilyvät sivun ajan', () => {
  const blocked = createProgress(() => { throw new Error('estetty'); });
  assert.equal(blocked.readRecord(level), 0);
  assert.equal(blocked.finishLap(level, 100), true);
  assert.equal(blocked.finishLap(level, 50), false);
  assert.equal(blocked.total(), 150);
  blocked.signIn('a');
  assert.equal(blocked.total(), 150);
  blocked.signOut();
  blocked.signIn('a');
  assert.equal(blocked.total(), 150);
});
