import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResolutionControl } from './resolution.js';

/** Kone, jonka kuva-aika riippuu kuvapisteiden määrästä ja muusta työstä, johon tarkkuus ei vaikuta. run ajaa annetun ajan ja palauttaa käytetyt tarkkuudet. */
function machine(displayScale, otherWork = 0) {
  let scale;
  const control = createResolutionControl(displayScale, (value) => { scale = value; });
  return {
    run(fullFrame, seconds) {
      const used = [scale];
      for (let time = 0; time < seconds;) {
        const dt = Math.max(1 / 60, otherWork + fullFrame * scale ** 2);
        control(dt);
        time += dt;
        if (used.at(-1) !== scale) used.push(scale);
      }
      return used;
    },
  };
}
const simulate = (fullFrame, displayScale = 1) => machine(displayScale).run(fullFrame, 30).at(-1);

test('nopea kone käyttää näytön koko tarkkuuden', () => {
  assert.equal(simulate(0.01), 1);
  assert.equal(simulate(0.01, 1.25), 1.25);
  assert.equal(simulate(0.005, 3), 1.5);
});

test('hidas kone pienentää tarkkuutta vain sen verran kuin tarvitaan', () => {
  const scale = simulate(0.03);
  assert.ok(scale >= 0.7 && scale < 0.9, `tarkkuus ${scale}`);
});

test('tarkkuus ei laske rajattomasti', () => {
  assert.ok(Math.min(...machine(1).run(1 / 11, 60)) >= 0.7);
});

test('hidas kone löytää sopivan tarkkuuden parissa sekunnissa myös tarkalla näytöllä', () => {
  assert.ok(machine(1.25).run(0.05, 4).at(-1) <= 0.7);
});

test('hyvin hidas kone ei jää jumiin liian suureen tarkkuuteen', () => {
  assert.equal(machine(1.25).run(0.12, 6).at(-1), 0.7);
});

test('tarkkuus palautetaan, jos sen pienentäminen ei nopeuta peliä', () => {
  const pc = machine(1.25, 0.035);
  pc.run(0.001, 5);
  assert.deepEqual(pc.run(0.001, 10), [1.25]);
});

test('hetkellinen hidastuminen ei jätä kuvaa epätarkaksi', () => {
  const pc = machine(1.25);
  assert.ok(pc.run(0.06, 4).at(-1) < 0.8);
  assert.equal(pc.run(0.008, 40).at(-1), 1.25);
});

test('tarkkuus ei vaihtele jatkuvasti edestakaisin', () => {
  const pc = machine(1.25);
  pc.run(0.03, 120);
  assert.ok(pc.run(0.03, 120).length <= 7);
});

test('piilossa ollut välilehti ei laske tarkkuutta', () => {
  let scale;
  const control = createResolutionControl(1, (value) => { scale = value; });
  for (let i = 0; i < 500; i++) control(1);
  assert.equal(scale, 1);
});
