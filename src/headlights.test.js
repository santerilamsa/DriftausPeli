import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createHeadlights } from './headlights.js';
import { lampTone } from './lampLight.js';

test('ajovalot seuraavat autoa: valo lähtee keulasta auton suuntaan, myös ylämäessä', () => {
  const headlights = createHeadlights();
  const { headPlace, headAhead, headSide } = headlights.uniforms;
  const car = new THREE.Object3D();
  car.position.set(10, 5, -20);
  car.rotation.set(0.08, 1.1, 0, 'YXZ');
  headlights.update(car);
  const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
  assert.ok(headAhead.value.distanceTo(ahead) < 1e-6);
  assert.ok(headAhead.value.y > 0.07);
  assert.ok(Math.abs(headSide.value.dot(headAhead.value)) < 1e-6);
  assert.ok(headPlace.value.clone().sub(car.position).dot(ahead) > 2);
});

test('ajovalot sammuvat ja syttyvät', () => {
  const headlights = createHeadlights();
  headlights.setOn(false);
  assert.equal(headlights.uniforms.headColor.value.r, 0);
  headlights.setOn(true);
  assert.ok(headlights.uniforms.headColor.value.r > 0.9);
});

test('lampun sävy pysyy samana ja vaihtelee lampusta toiseen maltillisesti', () => {
  const tones = Array.from({ length: 40 }, (_, i) => lampTone({ x: i * 31.7 - 400, z: 250 - i * 17.3 }));
  assert.ok(tones[3].equals(lampTone({ x: 3 * 31.7 - 400, z: 250 - 3 * 17.3 })));
  for (const { r, g, b } of tones) for (const part of [r, g, b]) assert.ok(part > 0.45 && part < 1.15);
  assert.ok(Math.max(...tones.map(({ b }) => b)) - Math.min(...tones.map(({ b }) => b)) > 0.3);
});
