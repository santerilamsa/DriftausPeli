import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoriesOf, categoryOf } from './categories.js';
import { LEVELS } from './levels.js';
import { RIDES } from './rides.js';

test('jokainen kenttä on täsmälleen yhdessä kategoriassa ja samassa järjestyksessä', () => {
  const categories = categoriesOf(LEVELS);
  assert.equal(categories[0].name, 'Autot');
  assert.equal(categories.flatMap(({ levels }) => levels).length, LEVELS.length);
  for (const { id, levels } of categories) {
    assert.deepEqual(levels, LEVELS.filter((level) => categoryOf(level) === id));
  }
});

test('jokaisella ajoneuvolla on oma nimetty kategoriansa', () => {
  const categories = categoriesOf(LEVELS);
  assert.equal(categories.find(({ id }) => id === 'kelkka').name, 'Kelkka');
  assert.equal(categories.find(({ id }) => id === 'motocross').name, 'Motocross');
  assert.ok(RIDES.every(({ category }) => category));
  assert.equal(new Set(categories.map(({ name }) => name)).size, categories.length);
});

test('tyhjä kategoria ei näy', () => {
  assert.deepEqual(categoriesOf(LEVELS.filter(({ ride }) => !ride)).map(({ id }) => id), ['autot']);
});
