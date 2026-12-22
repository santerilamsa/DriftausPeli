import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overlaps, planBuildings } from './city.js';
import { LEVELS } from './levels.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { tunnelRange } from './tunnel.js';

const { points, theme } = LEVELS.find(({ id }) => id === 'kaupunki');
const { samples } = createTrack(points);
const range = tunnelRange(theme.tunnel, samples.length);
const plan = planBuildings(samples, range, createRandom(57));

test('kaupungissa on taloja molemmin puolin katua', () => {
  assert.ok(plan.filter(({ street }) => street).length > 40);
  assert.ok(plan.filter(({ street }) => !street).length > 40);
});

test('yksikään talo ei ulotu ajettavalle alueelle', () => {
  const car = { width: 1, depth: 1, angle: 0 };
  for (const { position, right } of samples) {
    for (const side of [-1, 0, 1]) {
      const spot = { ...car, x: position.x + right.x * side * EDGE_OFFSET, z: position.z + right.z * side * EDGE_OFFSET };
      assert.ok(plan.every((building) => !overlaps(spot, building)));
    }
  }
});

test('talot eivät mene päällekkäin', () => {
  plan.forEach((a, i) => plan.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b))));
});

test('lähtö ja maali ovat tunnelin ulkopuolella', () => {
  assert.ok(range[0] > 40 && range[1] < samples.length - 40 && range[1] - range[0] > 40);
});
