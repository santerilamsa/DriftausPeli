import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { createRace } from './race.js';
import { createTrack } from './road.js';

const track = createTrack(LEVELS[0].points);
const count = track.samples.length;

/** Liikuttaa autoa radan pisteestä toiseen annetulla luisukulmalla. */
function drive(race, from, to, state = {}) {
  const step = Math.sign(to - from);
  for (let i = from; i !== to; i += step) {
    const { x, z } = track.samples[((i % count) + count) % count].position;
    race.update({ x, z, speed: 20, sideSpeed: 0, driftAngle: 0, impact: 0, ...state }, 1 / 20);
  }
}

test('kierros päättyy maaliviivalle', () => {
  const race = createRace(track);
  drive(race, 0, count);
  assert.equal(race.finished, false);
  drive(race, count, count + 12);
  assert.equal(race.finished, true);
  assert.equal(race.score, 0);
});

test('maaliin ei pääse peruuttamalla viivan yli', () => {
  const race = createRace(track);
  drive(race, 0, -20);
  drive(race, -20, 15);
  assert.equal(race.finished, false);
});

test('driftistä saa pisteitä, jyrkemmästä enemmän', () => {
  const score = (driftAngle) => {
    const race = createRace(track);
    drive(race, 0, 100, { driftAngle });
    drive(race, 100, 120);
    return race.score;
  };
  assert.equal(score(0.1), 0);
  assert.ok(score(0.4) > 0 && score(-0.8) > score(0.4));
});

test('pisteet varmistuvat vasta driftin päätyttyä, ja törmäys vie ne', () => {
  const race = createRace(track);
  drive(race, 0, 50, { driftAngle: 0.7 });
  assert.ok(race.drift > 0 && race.score === 0);
  drive(race, 50, 70);
  const saved = race.score;
  assert.ok(saved > 0 && race.drift === 0 && race.bestDrift === saved);
  drive(race, 70, 120, { driftAngle: 0.7 });
  drive(race, 120, 122, { driftAngle: 0.7, impact: 5 });
  drive(race, 122, 150);
  assert.equal(race.score, saved);
});

test('saman matkan ajaminen uudelleen ei tuo lisää pisteitä', () => {
  const race = createRace(track);
  drive(race, 0, 50, { driftAngle: 0.7 });
  const once = race.drift;
  drive(race, 49, 10, { driftAngle: 0.7 });
  drive(race, 10, 50, { driftAngle: 0.7 });
  assert.equal(race.drift, once);
});

test('kertymä ja törmäyksessä menetetyt pisteet näkyvät ulos', () => {
  const race = createRace(track);
  drive(race, 0, 30, { driftAngle: 0.1 });
  assert.equal(race.rate, 0);
  drive(race, 30, 60, { driftAngle: -0.5 });
  assert.equal(race.rate, 0.5);
  const { drift } = race;
  drive(race, 60, 61, { driftAngle: 2, impact: 5 });
  assert.equal(race.rate, 1);
  assert.ok(race.drift === 0 && race.lost >= drift && race.score === 0);
});
