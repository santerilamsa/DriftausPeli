import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickProbes } from './surroundings.js';

test('auto heijastaa kahta lähintä kuvauspaikkaa', () => {
  assert.deepEqual(pickProbes(0, 24), { first: 0, second: 1, mix: 0 });
  const { first, second, mix } = pickProbes(0.5 + 0.25 / 24, 24);
  assert.deepEqual([first, second], [12, 13]);
  assert.ok(Math.abs(mix - 0.25) < 1e-9);
});

test('kierroksen lopussa heijastus jatkuu alkuun ilman hyppyä', () => {
  const { first, second, mix } = pickProbes(0.9999, 24);
  assert.deepEqual([first, second], [23, 0]);
  assert.ok(mix > 0.99);
  assert.equal(pickProbes(1, 24).first, 0);
  assert.deepEqual(pickProbes(0.999, 50).second, 0);
});
