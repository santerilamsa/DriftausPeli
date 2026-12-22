import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createLampLighting } from './lampLight.js';
import { LEVELS } from './levels.js';
import { createRoad } from './road.js';
import { trackOf } from './track.js';

test('tien kuvio jatkuu tasaisesti koko kierroksen eikä puristu maaliviivalle', () => {
  const { theme } = LEVELS[0];
  const track = trackOf(LEVELS[0]);
  const road = createRoad(track, { apply: (material) => material }, theme.road, theme.ground);
  for (const { geometry } of road.children) {
    const uv = geometry.getAttribute('uv');
    const position = geometry.getAttribute('position');
    for (let i = 2; i < uv.count; i += 2) {
      const step = uv.getY(i) - uv.getY(i - 2);
      assert.ok(step > 0.5 && step < 2, `väli ${step}`);
    }
    const last = position.count - 2;
    assert.ok(Math.hypot(position.getX(0) - position.getX(last), position.getZ(0) - position.getZ(last)) < 1e-4);
  }
});

test('valokartassa on kaksi lähintä lamppua lähin ensin', () => {
  const lighting = createLampLighting();
  const lamps = [[0, 0], [30, 0], [60, 10]].map(([x, z]) => new THREE.Vector3(x, 7, z));
  lighting.setLamps(lamps, 0xffffff);
  const { data, width } = lighting.uniforms.lampMap.value.image;
  const area = lighting.uniforms.lampArea.value;
  const at = (x, z) => {
    const i = (Math.floor((z - area.y) * area.z * width) * width + Math.floor((x - area.x) * area.z * width)) * 4;
    return [0, 1, 2, 3].map((n) => THREE.DataUtils.fromHalfFloat(data[i + n]));
  };
  assert.deepEqual(at(10, 0), [0, 0, 30, 0]);
  assert.deepEqual(at(21, 0), [30, 0, 0, 0]);
  assert.deepEqual(at(48, 5), [60, 10, 30, 0]);
});
