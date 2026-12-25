import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, edgeGap, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { smoothSteering } from './controls.js';
import { LEVELS } from './levels.js';
import { CRASH, createRace } from './race.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { HANDLING, createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'jaarata');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const DT = 1 / 60;
const speedOf = ({ speed, sideSpeed }) => Math.hypot(speed, sideSpeed);
const angleOf = ({ driftAngle }) => (-driftAngle * 180) / Math.PI;
const drive = (car, controls, seconds, each = () => {}, barriers = null) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    car.key = smoothSteering(car.key ?? 0, controls.steer ?? 0, car, DT);
    updateVehicle(car, { throttle: 0, brake: 0, handbrake: 0, ...controls, steer: car.key }, DT, barriers);
    each(car);
  }
  return car;
};
const lateralOf = (car) => {
  const { position, right } = samples[nearestSample(samples, car.x, car.z, 0, count)];
  return (car.x - position.x) * right.x + (car.z - position.z) * right.z;
};

test('rata on leveä mutkanauha ilman suoria: iso kaarre, S-mutkia ja tiukka mutkasarja', () => {
  const { turns, longestStraight } = findTurns(track);
  assert.ok(length > 1850 && length < 2200, `${length.toFixed(0)} m`);
  assert.ok(turns.length >= 18, `${turns.length} mutkaa`);
  assert.ok(longestStraight < 60, `${longestStraight.toFixed(0)} m`);
  for (const way of [-1, 1]) assert.ok(turns.filter((turn) => turn.way === way).length >= 8);
  assert.ok(turns.filter((turn) => turn.angle > (150 * Math.PI) / 180).length >= 3);
  // Mutkat vuorottelevat, joten luisun voi heittää puolelta toiselle.
  const swaps = turns.filter((turn, i) => turn.way !== turns.at(i - 1).way).length;
  assert.ok(swaps >= turns.length - 6, `${swaps} suunnanvaihtoa`);
  assert.ok(LEVELS.every((other) => other === level || other.airport || trackOf(other).room.half < room.half));
});

test('rata sulkeutuu, ja vallien väliin mahtuu maisemaa', () => {
  assert.ok(samples[0].position.distanceTo(samples.at(-1).position) < 1.3);
  assert.ok(samples[0].tangent.angleTo(samples.at(-1).tangent) < 0.05);
  const width = 2 * (room.edgeAt(1, 0) + room.bank.depth + 3);
  for (let i = 0; i < count; i += 3) {
    for (let j = i + 1; j < count; j += 3) {
      if (Math.min(j - i, count - j + i) * 1.2 > 80) assert.ok(samples[i].position.distanceTo(samples[j].position) > width + 8, `${i} ja ${j}`);
    }
  }
});

test('parhaimmatkin pisteet mahtuvat tulostaulun rajaan', () => {
  assert.ok(length * 15 * (5 + 1 + 1.5) < 250000);
});

test('liukkaus koskee vain Jäärataa ja Soramonttua, ja muiden kenttien ajettavuus on täsmälleen ennallaan', () => {
  assert.deepEqual(LEVELS.filter(({ grip }) => grip).map(({ id }) => id), [level.id, 'soramonttu']);
  assert.deepEqual([HANDLING.slideDrag, HANDLING.handbrake, HANDLING.settling], [0.36, 4.5, 1]);
  for (const { id, handling } of CARS) {
    assert.equal(handlingOf(id, undefined), handling);
    const icy = handlingOf(id, level.grip);
    for (const key of Object.keys(HANDLING)) assert.equal(icy[key], (handling[key] ?? HANDLING[key]) * (level.grip[key] ?? 1), key);
  }
});

for (const { id } of CARS) {
  test(`jäällä luisu on pidempi mutta hallittava: ${id}`, () => {
    const slide = (grip) => {
      const car = Object.assign(createVehicle({}, handlingOf(id, grip)), { speed: 20 });
      drive(car, { throttle: 1, steer: 1 }, 2.5);
      drive(car, { throttle: 1, steer: 1 }, 4, () => assert.ok(angleOf(car) > 25 && angleOf(car) < 62, `${angleOf(car)}`));
      let metres = 0;
      drive(car, {}, 4, () => {
        if (angleOf(car) > 10) metres += speedOf(car) * DT;
        assert.ok(angleOf(car) > -8.5, `heilahdus ${angleOf(car)}`);
      });
      assert.ok(Math.abs(angleOf(car)) < 2);
      return metres;
    };
    const [road, ice] = [slide(null), slide(level.grip)];
    assert.ok(ice > road * 1.35, `${ice.toFixed(0)} m ja tiellä ${road.toFixed(0)} m`);
    const stop = (grip) => {
      const car = Object.assign(createVehicle({}, handlingOf(id, grip)), { speed: 25 });
      let metres = 0;
      drive(car, { brake: 1 }, 6, () => { metres += Math.max(car.speed, 0) * DT; });
      return metres;
    };
    assert.ok(stop(level.grip) > stop(null) * 1.5);
    for (const pedal of ['handbrake', 'brake']) {
      const car = Object.assign(createVehicle({}, handlingOf(id, level.grip)), { speed: 25 });
      drive(car, { [pedal]: 1, steer: 1 }, 5, () => assert.ok(Math.abs(angleOf(car)) < 80, `${pedal}: ${angleOf(car)}`));
    }
  });
}

/** Suora rata -z-suuntaan. */
const straight = Array.from({ length: 1000 }, (_, i) => ({ position: { x: 0, z: 100 - i }, right: { x: 1, z: 0 } }));
/** Auto, joka ajaa oikeaan valliin kulmassa out. */
const intoBank = (id, out, speed) => Object.assign(createVehicle({ x: 4, heading: -out }, handlingOf(id, level.grip)), { speed });

for (const { id } of CARS) {
  test(`lumivalli ohjaa takaisin eikä pysäytä: ${id}`, () => {
    let worst = 0;
    const car = intoBank(id, 0.16, 22);
    drive(car, { throttle: 1 }, 1.6, () => { worst = Math.max(worst, car.impact); }, createBarriers(straight, room));
    assert.ok(worst < CRASH, `hipaisu ${worst.toFixed(1)} m/s ei saa katkaista ketjua`);
    assert.ok(speedOf(car) > 12, `vauhti ${speedOf(car).toFixed(1)}`);
    assert.ok(car.x < room.edgeAt(1, 0) + 1);

    let hardest = 0;
    const straightIn = intoBank(id, 1.1, 20);
    drive(straightIn, {}, 1.2, () => { hardest = Math.max(hardest, straightIn.impact); }, createBarriers(straight, room));
    assert.ok(hardest > CRASH, `kunnon osuma ${hardest.toFixed(1)}`);
  });

  test(`vallista pääsee aina pois: ${id}`, () => {
    for (const out of [-1.5, -0.8, 0.5, 1, Math.PI / 2, 2.2]) {
      const barriers = createBarriers(straight, room);
      const car = intoBank(id, out, 24);
      drive(car, { throttle: 1 }, 3, () => {
        assert.ok(Math.abs(car.x) < room.edgeAt(1, 0) + room.bank.depth, `auto karkasi: ${car.x}`);
        assert.ok(speedOf(car) < 40);
      }, barriers);
      // Kuljettaja peruuttaa irti ja ajaa sitten rataa pitkin; tarvittaessa uudestaan.
      let free = 0;
      for (let round = 0; round < 4 && free < 9; round++) {
        drive(car, { brake: 1 }, 1.2, undefined, barriers);
        for (let i = 0; i < 150; i++) {
          const wanted = Math.cos(car.heading) >= 0 ? 0 : Math.PI;
          const error = Math.atan2(Math.sin(wanted - car.heading), Math.cos(wanted - car.heading)) + (wanted ? -1 : 1) * car.x * 0.05;
          drive(car, { throttle: 1, steer: Math.min(Math.max(error * 2, -1), 1) }, DT, undefined, barriers);
          if (Math.abs(car.x) < room.half) free = Math.max(free, speedOf(car));
        }
      }
      assert.ok(free > 9, `kulma ${out}: ${free.toFixed(1)} m/s kohdassa ${car.x.toFixed(1)}`);
    }
  });
}

test('vallin osuma ei lisää liike-energiaa enempää kuin lumi työntää takaisin', () => {
  for (let out = 0.1; out < 3; out += 0.3) {
    const car = intoBank('viima', out, 28);
    const barriers = createBarriers(straight, room);
    const before = speedOf(car);
    drive(car, {}, 3, () => assert.ok(speedOf(car) < before + 0.5, `${out}`), barriers);
  }
});

test('hipaisu ei katkaise ketjua, mutta vie seinäbonuksen hetkeksi', () => {
  const { position, right, tangent } = samples[40];
  const at = (lateral) => ({ x: position.x + right.x * lateral, z: position.z + right.z * lateral, heading: Math.atan2(-tangent.x, -tangent.z) });
  assert.ok(edgeGap(samples, at(room.edgeAt(1, 0) - 1.9), 40, room) < 1.2);
  assert.ok(edgeGap(samples, at(room.edgeAt(1, 0)), 40, room) < 0);
  const race = createRace(track);
  const slider = { ...at(0), driftAngle: 0.6, speed: 20, sideSpeed: 0, impact: 0 };
  const step = (i, impact) => {
    const { position: p } = samples[i];
    race.update(Object.assign(slider, { x: p.x, z: p.z, impact }), DT);
  };
  for (let i = 0; i < 150; i++) step(i, i === 120 ? CRASH - 0.5 : 0);
  assert.ok(race.multiplier > 1.5 && race.lost === 0);
  step(151, CRASH + 1);
  assert.ok(race.multiplier === 1 && race.lost > 0);
});

test('oikea kierros pysyy vallien välissä', () => {
  const start = samples[0];
  const car = createVehicle({ x: start.position.x, z: start.position.z, heading: Math.atan2(-start.tangent.x, -start.tangent.z) }, handlingOf('bmw', level.grip));
  const barriers = createBarriers(samples, room);
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let input = {};
  for (let i = 0; i < 60 * 90; i++) {
    if (i % 40 === 0) input = { throttle: random() < 0.8 ? 1 : 0, brake: random() < 0.15 ? 1 : 0, steer: Math.floor(random() * 3) - 1, handbrake: random() < 0.2 ? 1 : 0 };
    drive(car, input, DT, undefined, barriers);
    if (i % 10 === 0) assert.ok(Math.abs(lateralOf(car)) < room.edgeAt(1, 0) + room.bank.depth);
  }
});
