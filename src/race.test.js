import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { BONUS, createRace } from './race.js';
import { EDGE_OFFSET, createTrack } from './road.js';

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
  const once = Math.round(race.drift);
  drive(race, 49, 10, { driftAngle: 0.7 });
  drive(race, 10, 50, { driftAngle: 0.7 });
  assert.equal(race.score, once);
  assert.equal(race.drift, 0);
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

const spacing = track.length / count;
/** Näytepisteitä, joiden matkalla pitkän driftin kerroin nousee näin monta porrasta. */
const steps = (number) => Math.ceil((BONUS.long.metres * number) / spacing) + 2;

/** Ajaa driftissä niin, että auton kulma on annetulla etäisyydellä radan reunasta. */
function driveNearEdge(race, from, to, gap, state = {}) {
  for (let i = from; i < to; i++) {
    const { position, right, tangent } = track.samples[i];
    const lateral = EDGE_OFFSET - gap - 0.88; // auto on tien suuntaisesti, joten leveämpi takakulma on lähin
    race.update({
      x: position.x + right.x * lateral, z: position.z + right.z * lateral, heading: Math.atan2(-tangent.x, -tangent.z),
      speed: 20, sideSpeed: 0, driftAngle: 0.5, impact: 0, ...state,
    }, 1 / 20);
  }
}

test('pitkä drifti nostaa kerrointa portaittain, eikä suunnanvaihto katkaise sitä', () => {
  const race = createRace(track);
  const state = { driftAngle: 0.5 };
  assert.equal(race.multiplier, 1);
  drive(race, 0, steps(1), state);
  assert.equal(race.multiplier, 1.5);
  drive(race, steps(1), steps(2), { driftAngle: -0.5 });
  assert.equal(race.multiplier, 2);
  drive(race, steps(2), steps(2) + 6); // 0,3 s ilman luisua
  assert.equal(race.multiplier, 2);
  const longest = 1 + BONUS.long.most;
  drive(race, steps(2) + 6, steps(10), state);
  assert.equal(race.multiplier, longest);
  drive(race, steps(10), steps(10) + 20); // 1 s ilman luisua
  assert.equal(race.multiplier, 1);
  assert.ok(race.earned.long > 0 && race.earned.long < race.score);
  assert.deepEqual([race.earned.speed, race.earned.wall], [0, 0]);
});

test('kova vauhti kasvattaa pisteitä kahdessa portaassa', () => {
  const [fast, faster] = BONUS.speed;
  const run = (speed) => {
    const race = createRace(track);
    drive(race, 0, 25, { driftAngle: 0.5, speed });
    return race;
  };
  const slow = run(20);
  assert.equal(slow.bonus.speed, 0);
  for (const { from, add } of [fast, faster]) {
    const race = run(from + 0.1);
    assert.equal(race.bonus.speed, add);
    assert.ok(Math.abs(race.drift / slow.drift - (1 + add)) < 0.01);
  }
  const race = run(fast.from + 0.1);
  drive(race, 25, 27, { driftAngle: 0.5, speed: fast.from - 0.5 });
  assert.equal(race.bonus.speed, fast.add); // ei välky rajalla
  drive(race, 27, 29, { driftAngle: 0.5, speed: fast.from - 2 });
  assert.equal(race.bonus.speed, 0);
  drive(race, 29, 31, { driftAngle: 0, speed: 40 });
  assert.equal(race.multiplier, 1); // suoraan ajamisesta ei saa mitään
});

test('seinän vierestä saa bonuksen auton kulman mukaan', () => {
  const { gap, add } = BONUS.wall;
  const near = createRace(track);
  driveNearEdge(near, 0, 20, gap - 0.5);
  assert.equal(near.bonus.wall, add);
  const far = createRace(track);
  driveNearEdge(far, 0, 20, gap + 0.8);
  assert.equal(far.bonus.wall, 0);
  assert.ok(near.drift > far.drift * 2);
  const straight = createRace(track);
  driveNearEdge(straight, 0, 20, 1, { driftAngle: 0 });
  assert.equal(straight.bonus.wall, 0);

  // Vinossa auton perä ulottuu lähelle reunaa, vaikka keskipiste on kaukana.
  const turned = createRace(track);
  const { position, right, tangent } = track.samples[0];
  const lateral = EDGE_OFFSET - gap - 1.5;
  const heading = Math.atan2(-tangent.x, -tangent.z) + 0.8;
  turned.update({ x: position.x + right.x * lateral, z: position.z + right.z * lateral, heading, speed: 20, sideSpeed: 0, driftAngle: 0.5, impact: 0 }, 1 / 20);
  assert.equal(turned.bonus.wall, add);
});

test('kevytkin osuma reunaan vie seinäbonuksen hetkeksi mutta ei driftiä', () => {
  const race = createRace(track);
  driveNearEdge(race, 0, 20, 1);
  assert.ok(race.bonus.wall > 0);
  driveNearEdge(race, 20, 21, 0, { impact: 1 });
  driveNearEdge(race, 21, 30, 1);
  assert.equal(race.bonus.wall, 0);
  assert.ok(race.drift > 0 && race.lost === 0);
  driveNearEdge(race, 30, 50, 1);
  assert.ok(race.bonus.wall > 0);
});

test('törmäys vie pisteet, kertoimen ja bonukset', () => {
  const race = createRace(track);
  drive(race, 0, steps(3), { driftAngle: 0.5, speed: 32 });
  assert.ok(race.multiplier > 3);
  drive(race, steps(3), steps(3) + 1, { driftAngle: 0.5, speed: 32, impact: 5 });
  assert.deepEqual([race.drift, race.multiplier, race.score], [0, 1, 0]);
  assert.deepEqual(race.earned, { long: 0, speed: 0, wall: 0 });
  assert.ok(race.lost > 0);
  drive(race, steps(3) + 1, steps(3) + 10, { driftAngle: 0.5 });
  assert.equal(race.multiplier, 1); // kerroin alkaa alusta
});

test('paikallaan pyöriminen ei tuo pisteitä eikä nosta kerrointa', () => {
  const race = createRace(track);
  const { position } = track.samples[10];
  drive(race, 0, 10);
  for (let i = 0; i < 400; i++) {
    const turn = i / 5;
    race.update({
      x: position.x + 5 * Math.cos(turn), z: position.z + 5 * Math.sin(turn), heading: turn,
      speed: 12, sideSpeed: 8, driftAngle: 0.8, impact: 0,
    }, 1 / 20);
  }
  assert.equal(race.multiplier, 1);
  assert.ok(race.score + race.drift < 100, `${race.score + race.drift} pistettä`);
});

test('bonuspisteet ovat osa kokonaispisteitä', () => {
  const race = createRace(track);
  drive(race, 0, 200, { driftAngle: 0.5, speed: 32 });
  drive(race, 200, 220);
  const { long, speed, wall } = race.earned;
  const base = race.score - long - speed - wall;
  assert.ok(Math.abs(base - 200 * spacing * 0.5 * 15) < 25, `${base}`);
});
