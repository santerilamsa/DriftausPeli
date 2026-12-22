import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { LEVELS } from './levels.js';
import { readRecord, saveRecord } from './records.js';

let stored;
beforeEach(() => {
  stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
});
const [level, other] = LEVELS;

test('vain parempi tulos on uusi ennätys', () => {
  assert.equal(readRecord(level), 0);
  assert.equal(saveRecord(level, 0), false);
  assert.equal(saveRecord(level, 900), true);
  assert.equal(saveRecord(level, 900), false);
  assert.equal(saveRecord(level, 1200), true);
  assert.equal(readRecord(level), 1200);
  assert.equal(readRecord(other), 0);
});

test('vanhalla laskutavalla tehty ennätys ei näy, mutta sitä ei poisteta', () => {
  for (const { id } of LEVELS) stored.set(`driftauspeli.ennatys.${id}`, '99999');
  for (const each of LEVELS) assert.equal(readRecord(each), 0);
  assert.equal(saveRecord(level, 10), true);
  assert.equal(stored.get(`driftauspeli.ennatys.${level.id}`), '99999');
});

test('radan muutos nollaa vain sen kentän ennätyksen', () => {
  for (const each of LEVELS) saveRecord(each, 500);
  const points = level.points.map(([x, z], i) => (i === 5 ? [x + 1, z] : [x, z]));
  assert.equal(readRecord({ ...level, points }), 0);
  assert.equal(readRecord({ ...level, points: [...level.points].reverse() }), 0);
  assert.equal(readRecord({ ...level, name: 'Uusi nimi', theme: {} }), 500);
  assert.equal(readRecord(other), 500);
});

test('estetty tallennus ei kaada peliä', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('estetty'); },
    setItem() { throw new Error('estetty'); },
  };
  assert.equal(readRecord(level), 0);
  assert.equal(saveRecord(level, 100), true);
});
