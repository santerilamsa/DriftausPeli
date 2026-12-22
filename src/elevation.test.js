import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elevate, heightAt, stationAt } from './elevation.js';
import { createTrack } from './road.js';

const circle = Array.from({ length: 40 }, (_, i) => [60 * Math.cos((i / 40) * Math.PI * 2), 60 * Math.sin((i / 40) * Math.PI * 2)]);
const PROFILE = [[0.2, 10], [0.5, 18], [0.8, 12]];

test('profiili pyöristyy ja sulkeutuu ilman porrasta', () => {
  const track = createTrack(circle);
  elevate(track, PROFILE);
  const { samples, length } = track;
  const spacing = length / samples.length;
  samples.forEach(({ position, grade }, i) => {
    const next = samples[(i + 1) % samples.length];
    assert.ok(position.y >= 10 && position.y <= 18);
    assert.ok(Math.abs(next.position.y - position.y) < 0.08 * spacing);
    assert.ok(Math.abs(next.grade - grade) < 0.004, `taite kohdassa ${i}`);
  });
});

test('suunnat pysyvät vaakatasossa, joten kaarevuudet eivät muutu', () => {
  const [flat, hilly] = [createTrack(circle), createTrack(circle)];
  elevate(hilly, PROFILE);
  hilly.samples.forEach(({ position, tangent, right }, i) => {
    assert.deepEqual([position.x, position.z, tangent, right], [flat.samples[i].position.x, flat.samples[i].position.z, flat.samples[i].tangent, flat.samples[i].right]);
  });
});

test('korkeus liukuu ilman hyppyjä myös tien reunassa mutkan sisällä', () => {
  const track = createTrack(circle);
  elevate(track, PROFILE);
  const { samples } = track;
  for (const radius of [50, 60, 70]) {
    let [index, previous] = [0, null];
    for (let step = 0; step < 4000; step++) {
      const angle = (step / 4000) * Math.PI * 2;
      const [x, z] = [radius * Math.cos(angle), radius * Math.sin(angle)];
      index = stationAt(samples, x, z, index).index;
      const height = heightAt(samples, x, z, index);
      if (previous !== null) assert.ok(Math.abs(height - previous) < 0.012, `hyppy ${height - previous} m`);
      previous = height;
    }
  }
});
