import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { EDGE_OFFSET, createTrack } from './road.js';

for (const { name, points, theme } of LEVELS) {
  const { samples, length } = createTrack(points);
  const count = samples.length;
  const spacing = length / count;

  test(`${name}: tie ei kulje itsensä päältä`, () => {
    for (let i = 0; i < count; i += 2) {
      for (let j = i + 1; j < count; j += 2) {
        const along = Math.min(j - i, count - (j - i)) * spacing;
        if (along < 80) continue;
        const gap = samples[i].position.distanceTo(samples[j].position);
        assert.ok(gap > EDGE_OFFSET * 2 + 2, `kohdat ${i} ja ${j}: ${gap.toFixed(1)} m`);
      }
    }
  });

  test(`${name}: mutkista mahtuu ajamaan`, () => {
    for (let i = 0; i < count; i++) {
      const turn = samples[i].tangent.angleTo(samples[(i + 4) % count].tangent);
      const radius = (4 * spacing) / Math.max(turn, 1e-6);
      assert.ok(radius > EDGE_OFFSET + 2, `säde ${radius.toFixed(1)} m kohdassa ${i}`);
    }
  });

  if (theme.ground.eastEdge) {
    test(`${name}: tie pysyy laiturilla`, () => {
      const furthest = Math.max(...samples.map(({ position }) => position.x));
      assert.ok(furthest + EDGE_OFFSET < theme.ground.eastEdge - 15, `x ${furthest}`);
    });
  }
}
