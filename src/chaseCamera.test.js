import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers } from './barriers.js';
import { createChaseCamera } from './chaseCamera.js';
import { LEVELS } from './levels.js';
import { trackOf } from './track.js';
import { blurStrength } from './speedBlur.js';
import { TOP_SPEED, createVehicle } from './vehicle.js';

/** Ajaa kameraa sekunnin ajan auton perässä tasaisella vauhdilla. */
function follow({ speed, sideSpeed = 0, impact = 0, frames = 60, barriers = null }) {
  const chase = createChaseCamera();
  const vehicle = { ...createVehicle(), speed, sideSpeed, impact };
  chase.snap(vehicle);
  for (let i = 0; i < frames * 2; i++) chase.update(vehicle, 1 / frames, barriers);
  return chase.camera;
}

test('kuvakulma levenee ja kamera laskeutuu vauhdissa', () => {
  const [slow, fast] = [follow({ speed: 3 }), follow({ speed: TOP_SPEED })];
  assert.ok(fast.fov > slow.fov + 15);
  assert.ok(fast.position.y < slow.position.y - 0.3);
});

test('kamera pysyy auton takana eikä mene tien sisään', () => {
  for (const speed of [0, 20, TOP_SPEED]) {
    for (const impact of [0, 30]) {
      const { x, y, z } = follow({ speed, impact, barriers: { roughAt: () => 0.9, keepInside() {}, levelAt: () => 0 } }).position;
      assert.ok(z > 3.5 && z < 8 && Math.abs(x) < 0.5 && y > 1.2, `${x} ${y} ${z}`);
    }
  }
});

test('kamera kallistuu luisun suuntaan ja pysyy suorassa ilman luisua', () => {
  assert.ok(Math.abs(follow({ speed: 5 }).rotation.z) < 0.005);
  const [left, right] = [-10, 10].map((sideSpeed) => follow({ speed: 15, sideSpeed }).rotation.z);
  assert.ok(left * right < 0 && Math.abs(left) > 0.02 && Math.abs(left) < 0.08);
});

test('liike ei riipu ruudunpäivityksestä', () => {
  const [low, high] = [30, 120].map((frames) => follow({ speed: 25, frames }));
  assert.ok(Math.abs(low.fov - high.fov) < 0.5);
});

test('kamera ei mene seinän sisään, kun auto nojaa reunaan poikittain', () => {
  for (const level of LEVELS) {
    const { samples, room } = trackOf(level);
    for (let i = 0; i < samples.length; i += 40) {
      for (const side of [-1, 1]) {
        const { position, right, tangent } = samples[i];
        const vehicle = {
          ...createVehicle(),
          x: position.x + right.x * side * 8,
          z: position.z + right.z * side * 8,
          heading: Math.atan2(-tangent.x, -tangent.z) + side * 0.9,
          speed: 15,
        };
        const barriers = createBarriers(samples, room);
        barriers.collide(vehicle, 0);
        const chase = createChaseCamera();
        chase.snap(vehicle);
        chase.update(vehicle, 1 / 60, barriers);
        const { x, z } = chase.camera.position;
        // Kovan esteen ja vallin rajalla kamera on eri kohdassa kuin auto.
        const banks = Array.from({ length: 25 }, (_, n) => (i + n - 12 + samples.length) % samples.length).map((at) => (room.bankAt?.(side, at) ?? room.bank)?.view ?? 0);
        const nearest = Math.min(...samples.map((s) => Math.hypot(s.position.x - x, s.position.z - z)));
        assert.ok(nearest < room.edgeAt(side, i) + 0.3 + (room.wallNormal ? 1 : 0) + Math.max(...banks), `${nearest.toFixed(1)} m kohdassa ${i}`);
      }
    }
  }
});

test('reunat sumenevat vasta vauhdissa', () => {
  assert.equal(blurStrength(8), 0);
  assert.ok(blurStrength(25) > 0.3 && blurStrength(25) < 0.7);
  assert.equal(blurStrength(TOP_SPEED), 1);
});
