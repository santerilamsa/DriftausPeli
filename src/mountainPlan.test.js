import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRID_CLEARANCE, MOUNTAIN_POINTS, MOUNTAIN_PROFILE, findRuns, planMountain } from './mountainPlan.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { findTurns } from './turns.js';

const track = createTrack(MOUNTAIN_POINTS, MOUNTAIN_PROFILE);
const { samples, length } = track;
const count = samples.length;
const spacing = length / count;
const plan = planMountain(track);
const { shape } = plan;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('korkeuseroa on vähintään 35 m, mutta jyrkkyys pysyy alle 10 prosentissa', (context) => {
  const heights = samples.map(({ position }) => position.y);
  const steepest = Math.max(...samples.map(({ grade }) => Math.abs(grade)));
  const climb = Math.max(...heights) - Math.min(...heights);
  context.diagnostic(`${length.toFixed(0)} m, korkeusero ${climb.toFixed(1)} m, jyrkin ${(steepest * 100).toFixed(1)} %`);
  assert.ok(climb > 35);
  assert.ok(steepest < 0.1);
  // Lähdössä ja maalissa auto seisoo tasaisella.
  for (let i = -8; i < 12; i++) assert.ok(Math.abs(samples[(i + count) % count].grade) < 0.012);
});

test('rata on suljettu, mutkainen ja vierekkäisten teiden väliin mahtuu rinne', () => {
  assert.ok(length > 1800 && length < 2300);
  const { turns } = findTurns(track);
  assert.ok(turns.length >= 20, `${turns.length} mutkaa`);
  assert.equal(plan.props.mirror.length, 6); // yksi peili jokaisessa hiusneulassa
  for (let i = 0; i < count; i += 2) {
    const turn = samples[i].tangent.angleTo(samples[(i + 4) % count].tangent);
    assert.ok((4 * spacing) / Math.max(turn, 1e-6) > EDGE_OFFSET + 2, `säde kohdassa ${i}`);
    for (let j = i + 1; j < count; j += 2) {
      if (Math.min(j - i, count - j + i) * spacing < 100) continue;
      assert.ok(flat(samples[i].position, samples[j].position) > 34, `kohdat ${i} ja ${j}`);
    }
  }
});

test('ajettava alue on tien tasalla ja maastoruudukko sen alla', () => {
  for (let i = 0; i < count; i += 3) {
    for (const side of [-1, 1]) {
      for (const offset of [0, 6, EDGE_OFFSET]) {
        const [x, z] = shape.point(i, side, offset);
        assert.equal(shape.profile(i, side, offset, false), samples[i].position.y);
        assert.ok(shape.gridAt(x, z) < samples[i].position.y - 2, `kohta ${i}`);
      }
    }
  }
});

test('tien vierus jatkuu maastoon ilman aukkoa', () => {
  for (let i = 0; i < count; i += 3) {
    if (shape.inTunnel(i)) continue;
    for (const side of [-1, 1]) {
      const { reach } = shape.sides[side][i];
      const [x, z] = shape.point(i, side, reach);
      assert.ok(Math.abs(shape.profile(i, side, reach) - shape.slopeAt(x, z)) < 1e-6);
      // Vierus loppuu ennen ruudukkoa vain siellä, missä viereisen tien vierus jatkaa siitä.
      if (reach <= GRID_CLEARANCE) assert.ok(shape.locate(x, z, reach + 2).distance < reach + 1);
    }
  }
});

test('jokainen reuna on suojattu: seinämä, kaide, muuri tai tunneli', () => {
  const covered = { '-1': new Set(), 1: new Set() };
  for (const { side, first, length: steps } of [...plan.walls, ...plan.rails, ...plan.parapets]) {
    for (let n = 0; n <= steps; n++) covered[side].add((first + n) % count);
  }
  for (let i = 0; i < count; i++) {
    for (const side of [-1, 1]) assert.ok(covered[side].has(i) || shape.inTunnel(i), `kohta ${i}, puoli ${side}`);
  }
});

test('puut, merkit ja esineet ovat ajettavan alueen ulkopuolella', () => {
  const spots = [...plan.trees, ...plan.tufts, ...plan.signs, ...Object.values(plan.props).flat()];
  assert.ok(plan.trees.length > 1500);
  for (const { x, z } of spots) {
    const near = shape.locate(x, z, EDGE_OFFSET);
    assert.ok(!near || shape.inTunnel(near.index), `${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
});

test('levähdyspaikan esineet seisovat tasaisella', () => {
  const { mirror, tower, ...rest } = plan.props;
  for (const [name, places] of Object.entries(rest)) {
    for (const { x, y, z } of places) assert.ok(Math.abs(shape.surfaceAt(x, z) - y) < 0.25, name);
  }
});

test('katuvalot ovat harvassa eivätkä valaise samaa kohtaa', () => {
  const street = plan.lamps.filter(({ inside }) => !inside);
  assert.ok(length / street.length > 70);
  street.forEach((lamp, i) => {
    const next = street[(i + 1) % street.length];
    assert.ok(((next.i - lamp.i + count) % count) * spacing > 35);
  });
});

test('yhtenäinen osuus voi jatkua lähtöpaikan yli', () => {
  assert.deepEqual(findRuns(20, 1, (i) => i < 5 || i > 14), [{ side: 1, first: 15, length: 9 }]);
  assert.deepEqual(findRuns(20, 1, () => true), [{ side: 1, first: 0, length: 20 }]);
  assert.deepEqual(findRuns(20, 1, () => false), []);
});

test('pudonneet kivet ovat ajettavan alueen ulkopuolella ja maassa', () => {
  assert.ok(plan.stones.length > 150);
  for (const { x, y, z, offset, scale } of plan.stones) {
    assert.ok(offset - scale >= EDGE_OFFSET - 1e-9);
    const near = Math.min(...samples.map(({ position }) => (Math.abs(position.y - y) < 4 ? flat(position, { x, z }) : Infinity)));
    assert.ok(near - scale > EDGE_OFFSET - 0.4, `${near.toFixed(2)} m, kivi ${scale.toFixed(2)} m`);
  }
});
