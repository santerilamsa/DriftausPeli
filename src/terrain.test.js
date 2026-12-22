import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { createHeightField } from './terrain.js';

test('maasto on tasainen ajettavalla alueella ja nousee metsässä', () => {
  const { samples } = createTrack(LEVELS[0].points);
  const heightAt = createHeightField(samples);
  let highest = 0;
  for (let i = 0; i < samples.length; i += 5) {
    const { position, right } = samples[i];
    for (const side of [-1, 1]) {
      const at = (offset) => heightAt(position.x + right.x * offset * side, position.z + right.z * offset * side);
      assert.equal(at(0), 0);
      assert.equal(at(EDGE_OFFSET), 0);
      highest = Math.max(highest, at(34));
      assert.ok(at(34) >= 0);
    }
  }
  assert.ok(highest > 4);
});
