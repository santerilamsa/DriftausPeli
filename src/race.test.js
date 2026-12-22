import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { BONUS, CHAIN, CRASH, FINISH_SAMPLE, createRace } from './race.js';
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
    drive(race, 100, 140);
    return race.score;
  };
  assert.equal(score(0.1), 0);
  assert.ok(score(0.4) > 0 && score(-0.8) > score(0.4));
});

test('pisteet varmistuvat vasta ketjun päätyttyä', () => {
  const race = createRace(track);
  drive(race, 0, 50, { driftAngle: 0.7 });
  assert.ok(race.drift > 0 && race.score === 0);
  drive(race, 50, 90);
  assert.ok(race.score > 0 && race.drift === 0 && race.bestDrift === race.score);
});

test('saman matkan ajaminen uudelleen ei tuo lisää pisteitä', () => {
  const race = createRace(track);
  drive(race, 0, 50, { driftAngle: 0.7 });
  const once = Math.round(race.drift);
  drive(race, 49, 10, { driftAngle: 0.7 });
  drive(race, 10, 50, { driftAngle: 0.7 });
  assert.deepEqual([race.score, race.drift], [once, 0]);
});

test('luisukulma näkyy ulos kertymänä', () => {
  const race = createRace(track);
  for (const [driftAngle, rate] of [[0.1, 0], [-0.5, 0.5], [1.4, 1]]) {
    drive(race, 0, 5, { driftAngle });
    assert.equal(race.rate, rate);
  }
});

const spacing = track.length / count;
/** Näytepisteitä, joilla auto varmasti kulkee näin monta metriä. */
const steps = (metres) => Math.ceil(metres / spacing) + 2;
const LEG = steps(CHAIN.leg);
const LEFT = { driftAngle: 0.5 };
const RIGHT = { driftAngle: -0.5 };
/** Suoraan ajoa näin monta sekuntia. */
const straight = (race, from, seconds) => drive(race, from, from + Math.round(seconds * 20));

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

test('ketjun kerroin kasvaa driftin jatkuessa portaittain enintään viiteen', () => {
  const race = createRace(track);
  assert.equal(race.multiplier, 1);
  const wanted = [[1, 1.5], [2, 2], [7, 4.5], [8, 5], [10, 5]];
  let at = 0;
  for (const [parts, multiplier] of wanted) {
    const to = steps(CHAIN.metres * parts);
    drive(race, at, to, LEFT);
    at = to;
    assert.equal(race.multiplier, multiplier);
  }
  assert.equal(CHAIN.most, 5);
  straight(race, at, 1.7);
  assert.equal(race.multiplier, 1);
  assert.ok(race.earned.chain > 0 && race.earned.chain < race.score);
  assert.deepEqual([race.earned.speed, race.earned.wall], [0, 0]);
});

test('suunnanvaihto nostaa kerrointa heti, ja viisi on enimmäisarvo', () => {
  const race = createRace(track);
  drive(race, 0, LEG, LEFT);
  assert.equal(race.multiplier, 1);
  drive(race, LEG, 2 * LEG, RIGHT);
  assert.equal(race.multiplier, 1.5);
  let highest = 0;
  for (let n = 2; n < 20; n++) {
    drive(race, n * LEG, (n + 1) * LEG, n % 2 ? RIGHT : LEFT);
    assert.ok(race.multiplier >= highest);
    highest = race.multiplier;
  }
  assert.equal(highest, CHAIN.most);

  // Samalla matkalla suuntaa vaihtava saa selvästi suuremman kertoimen.
  const steady = createRace(track);
  drive(steady, 0, 6 * LEG, LEFT);
  const linked = createRace(track);
  for (let n = 0; n < 6; n++) drive(linked, n * LEG, (n + 1) * LEG, n % 2 ? RIGHT : LEFT);
  assert.ok(linked.multiplier >= steady.multiplier + 2, `${linked.multiplier} ja ${steady.multiplier}`);
});

test('lyhyt heilahdus ei ole suunnanvaihto', () => {
  const race = createRace(track);
  const short = Math.floor(CHAIN.leg / spacing / 2);
  for (let n = 0; n * short < CHAIN.metres / spacing - short; n++) drive(race, n * short, (n + 1) * short, n % 2 ? RIGHT : LEFT);
  assert.equal(race.multiplier, 1);
  // Lyhyt heilahdus samansuuntaisten driftien välissä
  const wobble = createRace(track);
  drive(wobble, 0, LEG, LEFT);
  drive(wobble, LEG, LEG + 3, RIGHT);
  drive(wobble, LEG + 3, 2 * LEG + 3, LEFT);
  assert.equal(wobble.multiplier, 1);
});

test('ketju kestää 1,5 sekunnin tauon, ja suunnanvaihto lasketaan sen yli', () => {
  const race = createRace(track);
  drive(race, 0, LEG, LEFT);
  straight(race, LEG, 1.4);
  assert.ok(race.drift > 0 && race.score === 0);
  drive(race, LEG + 28, 2 * LEG + 28, RIGHT);
  assert.equal(race.multiplier, 1.5);
  straight(race, 2 * LEG + 28, 1.6);
  assert.ok(race.drift === 0 && race.score > 0 && race.multiplier === 1);
  drive(race, 2 * LEG + 60, 3 * LEG + 60, LEFT); // uusi ketju ei muista edellisen suuntaa
  assert.equal(race.multiplier, 1);
});

test('kerroin kertoo driftin pisteet', () => {
  const race = createRace(track);
  const to = steps(CHAIN.metres);
  drive(race, 0, to, LEFT);
  const { drift } = race;
  drive(race, to, to + 10, LEFT);
  assert.ok(Math.abs(race.drift - drift - 10 * spacing * 0.5 * 15 * 1.5) < 1e-6);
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
  const { drift } = race;
  drive(race, 29, 31, { driftAngle: 0, speed: 40 });
  assert.deepEqual([race.bonus.speed, race.drift], [0, drift]); // suoraan ajamisesta ei saa mitään
  assert.equal(race.multiplier, 1); // bonus ei ole osa ketjun kerrointa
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
  const upright = createRace(track);
  driveNearEdge(upright, 0, 20, 1, { driftAngle: 0 });
  assert.equal(upright.bonus.wall, 0);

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

test('hipaisu ei katkaise ketjua, kunnon osuma vie kertoimen tuomat pisteet', () => {
  const to = steps(CHAIN.metres * 2);
  const before = () => {
    const race = createRace(track);
    drive(race, 0, to, { driftAngle: 0.5, speed: 32 });
    return race;
  };
  const touched = before();
  drive(touched, to, to + 3, { ...LEFT, impact: CRASH });
  assert.ok(touched.multiplier === 2 && touched.score === 0 && touched.lost === 0);

  const race = before();
  const { drift } = race;
  drive(race, to, to + 1, { driftAngle: 0.5, speed: 32, impact: CRASH + 0.1 });
  assert.deepEqual([race.drift, race.multiplier], [0, 1]);
  assert.ok(race.lost > 0 && race.score > 0);
  // Peruspisteet ja vauhtibonus jäävät: 0,5 rad × 15 pistettä × (1 + 1) metriltä.
  assert.ok(Math.abs(race.score - (to + 1) * spacing * 0.5 * 15 * 2) < 25, `${race.score}`);
  assert.ok(race.score + race.lost >= drift);
  assert.equal(race.earned.chain, 0);
  assert.equal(race.bestDrift, race.score);

  // Osuma hiipuu monen kuvan ajan, mutta se lasketaan vain kerran.
  const { score, lost } = race;
  for (let i = 0; i < 4; i++) drive(race, to + 1 + i, to + 2 + i, { ...LEFT, impact: CRASH + 0.08 - i * 0.01 });
  assert.ok(race.drift > 0);
  assert.deepEqual([race.score, race.lost, race.multiplier], [score, lost, 1]);
});

test('maaliviivalla kesken oleva ketju lasketaan talteen', () => {
  const race = createRace(track);
  const from = count + FINISH_SAMPLE - steps(CHAIN.metres);
  drive(race, 0, from);
  drive(race, from, count + FINISH_SAMPLE, LEFT);
  assert.ok(race.drift > 0 && race.score === 0);
  const { drift } = race;
  drive(race, count + FINISH_SAMPLE, count + FINISH_SAMPLE + 5, LEFT);
  assert.ok(race.finished && race.drift === 0 && race.score >= Math.round(drift));
});

test('paikan päällä nykiminen edestakaisin ei nosta kerrointa vaan päättää ketjun', () => {
  const race = createRace(track);
  drive(race, 0, LEG, LEFT);
  for (let n = 0; n < 30; n++) {
    drive(race, LEG, LEG - 10, RIGHT);
    drive(race, LEG - 10, LEG, LEFT);
    assert.equal(race.multiplier, 1);
  }
  const once = LEG * spacing * 0.5 * 15;
  assert.ok(race.drift === 0 && race.score <= once * 1.05, `${race.score}`);
});

test('pyörähdys ympäri ei ole suunnanvaihto', () => {
  const race = createRace(track);
  drive(race, 0, LEG, LEFT);
  drive(race, LEG, LEG + 2, { driftAngle: 0, speed: -5, sideSpeed: 10 });
  drive(race, LEG + 2, 2 * LEG + 2, RIGHT);
  assert.equal(race.multiplier, 1);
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
  drive(race, 200, 240);
  const { chain, speed, wall } = race.earned;
  const base = race.score - chain - speed - wall;
  assert.ok(Math.abs(base - 200 * spacing * 0.5 * 15) < 25, `${base}`);
});
