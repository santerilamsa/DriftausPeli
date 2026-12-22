import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planStreetLife } from './city.js';
import { planYard } from './harbour.js';
import { LEVELS } from './levels.js';
import { isOffRoad, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { findBends } from './roadsigns.js';
import { createHeightField } from './terrain.js';
import { tunnelRange } from './tunnel.js';

const levelOf = (id) => {
  const { points, theme } = LEVELS.find((level) => level.id === id);
  return { samples: createTrack(points).samples, theme };
};

test('roadside: +x osoittaa tielle', () => {
  const sample = { position: { x: 0, z: 0 }, right: { x: 1, z: 0 } };
  for (const side of [-1, 1]) {
    const { x, turn } = roadside(sample, side, 10);
    assert.equal(x, side * 10);
    assert.ok(Math.abs(Math.cos(turn) + side) < 1e-9);
  }
});

test('kaupungin autot, kulkijat ja liikennevalot ovat ajettavan alueen ulkopuolella', () => {
  const { samples, theme } = levelOf('kaupunki');
  const { cars, walkers, signals } = planStreetLife(samples, tunnelRange(theme.tunnel, samples.length), theme.road.crossings, createRandom(3));
  assert.ok(cars.length > 30 && walkers.length > 15 && signals.length > 6);
  for (const car of cars) assert.ok(isOffRoad(samples, car, 1.84, 4.7, EDGE_OFFSET));
  for (const walker of walkers) assert.ok(isOffRoad(samples, walker, 0.6, 0.6, EDGE_OFFSET));
  for (const signal of signals) assert.ok(isOffRoad(samples, signal, 0.2, 0.2, EDGE_OFFSET));
});

test('sataman hallit, rekat ja koneet ovat ajettavan alueen ulkopuolella', () => {
  const { samples } = levelOf('satama');
  const { yard } = planYard(samples, createRandom(21));
  for (const [model, size] of Object.entries({ shed: [15, 35], truck: [2.8, 15.5], stacker: [4, 9], cargo: [4.6, 2.2] })) {
    assert.ok(yard[model].length > 0, model);
    for (const spot of yard[model]) assert.ok(isOffRoad(samples, spot, ...size, EDGE_OFFSET), model);
  }
});

for (const id of ['metsatie', 'talvitie']) {
  const { samples, theme } = levelOf(id);

  test(`${id}: järvi ei ulotu tielle ja sen pohja on veden alla`, () => {
    const { x, z, radius } = theme.lake;
    for (const { position } of samples) assert.ok(Math.hypot(position.x - x, position.z - z) > radius + EDGE_OFFSET + 2);
    const heightAt = createHeightField(samples, theme.lake);
    assert.ok(heightAt(x, z) < -1.5);
    for (const { position } of samples) assert.equal(heightAt(position.x, position.z), 0);
  });

  test(`${id}: mökit ovat pihoillaan irti tiestä`, () => {
    for (const [place, side, offset] of theme.cabins) {
      const spot = roadside(samples[Math.round(place * samples.length)], side, offset);
      assert.ok(isOffRoad(samples, spot, 9, 9, EDGE_OFFSET + 1));
    }
  });
}

test('mutkat löytyvät ja niillä on suunta', () => {
  const bends = findBends(levelOf('satama').samples);
  assert.ok(bends.length > 0);
  assert.ok(bends.every(({ way }) => Math.abs(way) === 1));
});
