import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResolutionControl } from './resolution.js';

/** Ajaa säädintä koneella, jonka kuva-aika riippuu kuvapisteiden määrästä. */
function simulate(fullFrame, frames = 1000) {
  let scale;
  const control = createResolutionControl(1, (value) => { scale = value; });
  for (let i = 0; i < frames; i++) control(Math.max(1 / 60, fullFrame * scale ** 2));
  return scale;
}

test('nopea kone pitää täyden tarkkuuden', () => {
  assert.equal(simulate(0.01), 1);
});

test('hidas kone pienentää tarkkuutta vain sen verran kuin tarvitaan', () => {
  const scale = simulate(0.03);
  assert.ok(scale > 0.75 && scale < 0.9, `tarkkuus ${scale}`);
});

test('tarkkuus ei laske rajattomasti', () => {
  assert.ok(Math.abs(simulate(1 / 11) - 0.6) < 1e-9);
});

test('piilossa ollut välilehti ei laske tarkkuutta', () => {
  let scale;
  const control = createResolutionControl(1, (value) => { scale = value; });
  for (let i = 0; i < 500; i++) control(1);
  assert.equal(scale, 1);
});
