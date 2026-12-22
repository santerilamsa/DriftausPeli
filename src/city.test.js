import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overlaps, planCity } from './city.js';
import { LANE_HALF } from './crossStreets.js';
import { LEVELS } from './levels.js';
import { distanceToRoad } from './proximity.js';
import { isOffRoad } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET, createTrack } from './road.js';

const { points, theme } = LEVELS.find(({ id }) => id === 'kaupunki');
const track = createTrack(points);
const { samples } = track;
const { range, streets, buildings: plan, closures, life, furniture } = planCity(track, theme, createRandom(57));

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

test('kadunkulmista jatkuu poikkikatuja, joilla ei ole taloja eikä radan osia', () => {
  assert.ok(streets.length >= 12);
  for (const { line, along } of streets) {
    // Risteyksen jälkeen katu on irti radasta.
    line.slice(12).forEach(({ position: { x, z } }) => {
      assert.ok(distanceToRoad(samples, x, z, 30) > EDGE_OFFSET + LANE_HALF);
      assert.ok(plan.every((building) => !overlaps({ x, z, width: 2 * LANE_HALF, depth: 1, angle: Math.atan2(along.x, along.z) }, building)));
    });
  }
});

test('sulkuaidat, nuolitaulut ja poikkikatujen autot ovat ajettavan alueen ulkopuolella', () => {
  assert.ok(closures.fences.length > 30 && closures.boards.length > 12);
  for (const fence of closures.fences) assert.ok(isOffRoad(samples, fence, 2, 0.7, EDGE_OFFSET));
  for (const board of closures.boards) assert.ok(isOffRoad(samples, board, 5.4, 0.6, EDGE_OFFSET));
  for (const car of life.cars) assert.ok(isOffRoad(samples, car, 1.84, 4.7, EDGE_OFFSET));
  const cars = life.cars.map(({ x, z, turn }) => ({ x, z, width: 1.8, depth: 4.6, angle: turn }));
  for (const car of cars) assert.ok(plan.every((building) => !overlaps(car, building)));
});

test('aukio on avoin, ja sen kalusteet ovat ajettavan alueen ulkopuolella', () => {
  const { x, z, radius } = theme.square;
  assert.ok(distanceToRoad(samples, x, z, 80) > radius + EDGE_OFFSET);
  for (const [name, places] of Object.entries(furniture)) {
    assert.ok(places.length > 2, name);
    for (const spot of places) assert.ok(Math.hypot(spot.x - x, spot.z - z) < radius - 3, name);
  }
  for (const building of plan) assert.ok(Math.hypot(building.x - x, building.z - z) > radius + 5);
});
