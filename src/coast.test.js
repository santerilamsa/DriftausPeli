import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers } from './barriers.js';
import { planCoast } from './coastPlan.js';
import { COAST_EDGE } from './coastRoom.js';
import { DAY, atTime } from './daytime.js';
import { LEVELS } from './levels.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'rantatie');
const track = trackOf(level);
const { samples } = track;
const plan = planCoast(track);
const { shape } = plan;

test('Rantatie on alle 2200 metrin lenkki, jolla on S-kaarre ja hiusneuloja', () => {
  assert.ok(track.length > 1700 && track.length < 2200, `${track.length}`);
  const { turns } = findTurns(track);
  assert.ok(turns.some(({ way }) => way === 1) && turns.some(({ way }) => way === -1));
  // Hiusneula on kaksi peräkkäistä mutkaa samaan suuntaan: tie kääntyy lähes takaisin.
  const hairpins = turns.filter(({ way, angle }, i) => way === turns[(i + 1) % turns.length].way && angle + turns[(i + 1) % turns.length].angle > 2.8);
  assert.equal(hairpins.length, 2);
});

test('tie nousee kuten Vuoristossa eikä käy vedessä', () => {
  const heights = samples.map(({ position }) => position.y);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 20);
  assert.ok(Math.min(...heights) > 3);
  assert.ok(samples.every(({ grade }) => Math.abs(grade) < 0.08));
  assert.ok(Math.abs(samples[0].grade) < 1e-6, 'lähtöpaikka on tasainen');
});

test('tien eri osat eivät ole päällekkäin', () => {
  for (let i = 0; i < samples.length; i += 6) {
    for (let j = i + 60; j < samples.length; j += 6) {
      if (samples.length - j + i < 60) continue;
      const distance = samples[i].position.distanceTo(samples[j].position);
      assert.ok(distance > 2 * COAST_EDGE + 1, `${i} ja ${j}: ${distance.toFixed(1)} m`);
    }
  }
});

test('reunassa on joka kohdassa kaide, muuri, aita tai kallio', () => {
  const covered = { '-1': new Set(), 1: new Set() };
  for (const { side, first, length } of Object.values(plan.runs).flat()) {
    for (let n = 0; n <= length; n++) covered[side].add((first + n) % samples.length);
  }
  assert.equal(covered[-1].size, samples.length);
  assert.equal(covered[1].size, samples.length);
});

test('auto ei pääse reunan läpi mereen eikä kallioon', () => {
  const barriers = createBarriers(samples, track.room);
  for (let i = 0; i < samples.length; i += 20) {
    const { position, right } = samples[i];
    for (const side of [-1, 1]) {
      const at = (offset) => ({ x: position.x + right.x * side * offset, z: position.z + right.z * side * offset });
      const car = createVehicle({ ...at(6), heading: Math.atan2(-right.x * side, -right.z * side) + 0.3 });
      Object.assign(car, { speed: 30 });
      barriers.reset();
      for (let n = 0; n < 60; n++) updateVehicle(car, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, 1 / 60, barriers);
      const near = shape.locate(car.x, car.z, 40);
      assert.ok(near && near.distance < COAST_EDGE, `${i}, ${side}: ${near?.distance}`);
    }
  }
});

test('piennar on tien tasalla reunaan asti', () => {
  for (let i = 0; i < samples.length; i += 5) {
    for (const side of [-1, 1]) {
      const [x, z] = shape.point(i, side, 7.5);
      const step = shape.surfaceAt(x, z) - samples[i].position.y;
      assert.ok(Math.abs(step) < 0.35, `${i}, ${side}: ${step.toFixed(2)} m`);
    }
  }
});

test('lamput ja talot ovat ajettavan alueen ulkopuolella, ja talot kuivalla maalla', () => {
  for (const { x, z, y } of [...plan.houses, plan.church]) {
    assert.ok(y > 1);
    assert.equal(shape.locate(x, z, COAST_EDGE + 3), null);
  }
  for (const { i, side } of plan.lamps) assert.notEqual(plan.edges[side][i], 'rock');
  const gaps = plan.lamps.map(({ i }, n) => ((plan.lamps[(n + 1) % plan.lamps.length].i - i + samples.length) % samples.length) * (track.length / samples.length));
  assert.ok(Math.max(...gaps) < 45, 'tie ei jää pimeäksi lamppujen välissä');
});

test('veneet ovat vedessä, ja mökit seisovat rannassa', () => {
  for (const { x, z, kind } of plan.boats) assert.ok(shape.ground.at(x, z) < 0.6, kind);
  for (const { x, z } of plan.cabins) assert.ok(shape.ground.at(x, z) < 4);
});

test('päivällä aurinko on matalalla meren yllä, ja yöllä katuvalot ovat oransseja', () => {
  const { theme } = atTime(level, DAY);
  const [x, y, z] = theme.sun.from;
  assert.ok(y > 0 && y / Math.hypot(x, z) < 0.25);
  const [red, green, blue] = [16, 8, 0].map((shift) => (level.theme.lamps >> shift) & 255);
  assert.ok(red > 1.5 * green && green > 2 * blue);
});

test('suunnitelma on joka kerralla sama', () => {
  assert.deepEqual(planCoast(track).houses, plan.houses);
});
