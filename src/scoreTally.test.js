import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScoreTally } from './scoreTally.js';

const DT = 1 / 60;
const newRace = () => ({ score: 0, drift: 0, rate: 0, lost: 0 });

function setup(options) {
  const race = newRace();
  const tally = createScoreTally(options);
  const run = (seconds, state = {}, speed = 15) => {
    Object.assign(race, state);
    for (let i = 0; i < Math.round(seconds / DT); i++) tally.update(race, speed, DT);
  };
  run(DT);
  return { race, tally, run };
}

test('driftin pisteet juoksevat ylöspäin ja päätyvät oikeaan lukuun', () => {
  const { tally, run } = setup();
  run(DT, { drift: 400, rate: 0.4 });
  assert.equal(tally.phase, 'drift');
  assert.ok(tally.amount > 0 && tally.amount < 400);
  let previous = tally.amount;
  for (let i = 0; i < 60; i++) {
    run(DT);
    assert.ok(tally.amount >= previous);
    previous = tally.amount;
  }
  assert.equal(tally.amount, 400);
  assert.equal(tally.total, 0);
});

test('palkki seuraa pisteiden kertymää ja tyhjenee luisun loputtua', () => {
  const { tally, run } = setup();
  run(1, { drift: 50, rate: 0.5 });
  assert.ok(Math.abs(tally.level - 0.5) < 0.01);
  run(1, { rate: 1 });
  assert.ok(tally.level > 0.99 && tally.level <= 1);
  run(1, { rate: 0 });
  assert.equal(tally.level, 0);
});

test('teksti kertoo tilanteen eikä vilku', () => {
  const { tally, run } = setup();
  run(1, { drift: 50, rate: 0.4 });
  assert.equal(tally.label, 'Drifti');
  run(1, {}, 30);
  assert.equal(tally.label, 'Kova vauhti');
  run(1, { rate: 0.7 }, 30);
  assert.equal(tally.label, 'Jyrkkä kulma');
  run(1, { rate: 1 });
  assert.equal(tally.label, 'Täysi kulma');
  run(0.3, { rate: 0 });
  assert.equal(tally.label, 'Täysi kulma'); // suunnanvaihto

  let changes = 0;
  let last = tally.label;
  for (let i = 0; i < 60; i++) {
    run(DT, { rate: i % 2 ? 0.64 : 0.66 });
    if (tally.label !== last) changes++;
    last = tally.label;
  }
  assert.ok(changes <= 2, `${changes} vaihtoa sekunnissa`);
});

test('päättynyt drifti siirtyy kokonaispisteisiin', () => {
  const { tally, run } = setup();
  run(1, { drift: 1240.4, rate: 0.5 });
  run(DT, { drift: 0, rate: 0, score: 1240 });
  assert.deepEqual([tally.phase, tally.label, tally.amount, tally.total], ['banked', 'Talteen', 1240, 0]);
  run(0.4);
  assert.ok(tally.total > 0 && tally.total < 1240);
  run(2);
  assert.deepEqual([tally.phase, tally.total], ['idle', 1240]);
});

test('uusi drifti näkyy heti edellisen siirryttyä', () => {
  const { tally, run } = setup();
  run(1, { drift: 300, rate: 0.5 });
  run(DT, { drift: 0, score: 300 });
  run(1.5, { drift: 80 });
  assert.deepEqual([tally.phase, tally.amount], ['drift', 80]);
});

test('törmäys näyttää menetetyt pisteet, ja kokonaispisteet säilyvät', () => {
  const { tally, run } = setup();
  run(2, { score: 500 });
  run(1, { drift: 900, rate: 0.6 });
  run(DT, { drift: 0, lost: 900 });
  assert.deepEqual([tally.phase, tally.label, tally.amount, tally.level], ['lost', 'Törmäys', 900, 0]);
  run(DT, { lost: 904 }); // sama törmäys jatkuu
  assert.equal(tally.amount, 900);
  run(2, { rate: 0 });
  assert.deepEqual([tally.phase, tally.total], ['idle', 500]);
});

test('törmäys ilman driftiä ei näytä mitään', () => {
  const { tally, run } = setup();
  run(0.1, { lost: 0 });
  assert.equal(tally.phase, 'idle');
});

test('uusi ajo alkaa nollasta', () => {
  const { tally, run } = setup();
  run(2, { score: 700, drift: 200, rate: 0.8, lost: 50 });
  tally.update(newRace(), 0, DT);
  assert.deepEqual([tally.phase, tally.amount, tally.total, tally.level], ['idle', 0, 0, 0]);
});

test('vähennetyssä liikkeessä luvut vaihtuvat kerralla', () => {
  const { tally, run } = setup({ calm: () => true });
  run(DT, { score: 820 });
  assert.equal(tally.total, 820);
});
