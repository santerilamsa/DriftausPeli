import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BIKE } from './bike.js';
import { createBike, updateBike } from './bikeModel.js';
import { createDrivetrain } from './drivetrain.js';
import { updateBikeDrive } from './bikeDrive.js';
import { engineOf } from './engines.js';

const NEUTRAL = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
const DT = 1 / 60;
const openGround = ({ heightAt = () => 0, powder = 0, ice = 0 } = {}) => ({ heightAt, collide: (bike) => Object.assign(bike, { powder, ice }) });
function drive(bike, input, seconds, ground = openGround(), each = () => {}) {
  for (let i = 0; i < seconds / DT; i++) {
    updateBike(bike, { ...NEUTRAL, ...input }, DT, ground);
    each(bike);
  }
  return bike;
}
/** Pyörä ilmassa korkeudella y. */
const flyingAt = (speed, y, rise = 0) => Object.assign(moving(speed), { y, air: y, rise, launch: { x: 0, z: 0, top: y } });
const moving = (speed) => Object.assign(createBike({}, BIKE), { speed });

test('perä luisuu kaasulla, ja luisu loppuu, kun kaasu ja ohjaus hellittävät', () => {
  const bike = drive(moving(15), { steer: 1, throttle: 1 }, 1);
  assert.ok(bike.driftAngle < -0.3 && bike.driftAngle > -1.2, `${bike.driftAngle}`);
  assert.ok(bike.roll > 8, 'pyörä kaartaa vasemmalle');
  drive(bike, {}, 1.2);
  assert.ok(Math.abs(bike.driftAngle) < 0.12, `${bike.driftAngle}`);
});

test('valli kaartaa tiukemmin kuin tasainen maa, ja väärään suuntaan viettävä loivemmin', () => {
  // Vasemmalle käännyttäessä valli nousee oikealla: korkeus kasvaa poispäin ympyrän keskustasta (-x).
  const turned = (slope) => {
    const heightAt = (x, z) => slope * Math.hypot(x + 16, z);
    const bike = Object.assign(moving(16), { y: heightAt(0, 0) });
    drive(bike, { steer: 1, throttle: 0.4 }, 0.9, openGround({ heightAt }));
    return bike.heading + bike.driftAngle;
  };
  const [banked, flat, off] = [0.5, 0, -0.2].map(turned);
  assert.ok(banked > flat * 1.15 && off < flat, `${banked} ${flat} ${off}`);
});

test('kaasu ja käsijarru suoralla nostavat pyörän takarenkaalle, ja se laskeutuu itsestään', () => {
  const bike = drive(moving(10), { throttle: 1, handbrake: 1 }, 1.6);
  assert.ok(bike.wheelie > 0.5 && bike.wheelie < 0.75, `${bike.wheelie}`);
  assert.ok(Math.abs(bike.driftAngle) < 0.05);
  drive(bike, { throttle: 1, handbrake: 1 }, 6);
  assert.ok(bike.wheelie < 0.75, 'pyörä ei kaadu selälleen');
  drive(bike, { throttle: 0.5 }, 1.2);
  assert.ok(bike.wheelie < 0.05, `${bike.wheelie}`);
  const turning = drive(moving(12), { throttle: 1, handbrake: 1, steer: 1 }, 1);
  assert.ok(turning.wheelie < 0.2 && Math.abs(turning.driftAngle) > 0.3, 'kaarteessa käsijarru heilauttaa perän');
});

test('jousitus: jarrutus painaa keulaa, kiihdytys perää ja ilmassa pyörät roikkuvat', () => {
  const braking = drive(moving(20), { brake: 1 }, 0.6);
  assert.ok(braking.fork > 0.03 && braking.shock < 0.01, `${braking.fork} ${braking.shock}`);
  const pulling = drive(moving(4), { throttle: 1 }, 0.5);
  assert.ok(pulling.shock > 0.02, `${pulling.shock}`);
  const flying = flyingAt(15, 6, 3);
  drive(flying, {}, 0.7);
  assert.ok(flying.air > 0 && flying.fork < -0.08 && flying.shock < -0.08);
  let deepest = 0;
  drive(flying, {}, 1.5, openGround(), ({ shock }) => {
    deepest = Math.max(deepest, shock);
  });
  assert.ok(deepest > 0.12 && deepest <= BIKE.springs.travel[1], `${deepest}`);
  drive(flying, {}, 3);
  assert.ok(Math.abs(flying.shock) < 0.03, 'jousitus rauhoittuu');
});

/** Lento tasaiselta korkeudelta: palauttaa pyörän juuri ennen alastuloa. */
function fly(input, seconds = 0.8) {
  return drive(flyingAt(16, 8, 2), input, seconds);
}
test('ilmassa kaasu nostaa ja jarru laskee keulaa, ja ohjaus kallistaa', () => {
  const [free, gas, brake] = [{}, { throttle: 1 }, { brake: 1 }].map((input) => fly(input));
  assert.ok(gas.tilt > free.tilt + 0.1 && brake.tilt < free.tilt - 0.2, `${brake.tilt} ${free.tilt} ${gas.tilt}`);
  assert.ok(fly({ steer: 1 }).lean > 0.2 && fly({ steer: -1 }).lean < -0.2);
});

test('huonosta alastulosta jatketaan heti: vauhtia katoaa mutta pyörä pysyy pystyssä', () => {
  const bike = flyingAt(20, 14);
  let hit = 0;
  drive(bike, { brake: 0 }, 2.2, openGround(), ({ impact }) => {
    hit = Math.max(hit, impact);
  });
  assert.ok(bike.flight.rough && !bike.flight.clean && hit > 4, `${hit}`);
  assert.ok(bike.speed < 17 && bike.speed > 6, `${bike.speed}`);
  drive(bike, { throttle: 1 }, 1.5);
  assert.ok(bike.speed > 12 && bike.stumble === 0 && Math.abs(bike.tilt) < 0.05);
});

test('arvot pysyvät äärellisinä, vaikka ohjaimia runnoo kumpareisella maalla', () => {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const heightAt = (x, z) => 0.5 * Math.sin(x * 0.7) * Math.sin(z * 0.9);
  const bike = createBike({}, BIKE);
  for (let n = 0; n < 120; n++) {
    const input = { throttle: random(), brake: random() < 0.2 ? 1 : 0, steer: random() * 2 - 1, handbrake: random() < 0.3 ? 1 : 0 };
    drive(bike, input, 0.4, openGround({ heightAt, powder: random() }), ({ wheelie, fork, shock, driftAngle }) => {
      assert.ok(wheelie >= 0 && wheelie < 0.9 && Math.abs(driftAngle) < 1.5);
      assert.ok(fork >= BIKE.springs.travel[0] && shock <= BIKE.springs.travel[1]);
    });
  }
  for (const value of ['x', 'y', 'z', 'speed', 'tilt', 'fork', 'shock', 'wheelie', 'dip']) assert.ok(Number.isFinite(bike[value]), value);
});

test('kierrokset pysyvät rajoissa ja nousevat ilmassa kaasulla', () => {
  const spec = engineOf('motocross');
  const engine = createDrivetrain(spec);
  const run = (state, throttle, seconds) => {
    for (let t = 0; t < seconds; t += DT) {
      updateBikeDrive(engine, { speed: 0, air: 0, rearSlide: 0, wheelspin: 0, wheelie: 0, ...state }, { throttle, handbrake: 0 }, DT);
      assert.ok(engine.rpm >= spec.idle * 0.85 && engine.rpm <= spec.limit * 1.01, `${engine.rpm}`);
    }
    return engine.rpm;
  };
  assert.ok(Math.abs(run({}, 0, 2) - spec.idle) < 80);
  const riding = run({ speed: 14 }, 0.5, 1.5);
  assert.ok(run({ speed: 14, air: 1 }, 1, 0.5) > riding * 1.2);
});

test('pyörä kääntyy radan mutkiin: mutta painavasti: 90 astetta 1,2–2,5 sekunnissa, eikä pelkkä kaasu heitä perää poikittain', () => {
  for (const speed of [14, 20]) {
    const bike = moving(speed);
    let widest = 0;
    let time = 0;
    while (Math.abs(bike.heading + bike.driftAngle) < Math.PI / 2 && time < 4) {
      drive(bike, { steer: 1, throttle: 1 }, DT);
      time += DT;
      widest = Math.max(widest, Math.abs(bike.driftAngle));
    }
    assert.ok(time > 1.2 && time < 2.5, `${speed} m/s: ${time.toFixed(2)} s`);
    assert.ok(widest < 0.45, `${speed} m/s: luisu ${widest.toFixed(2)}`);
  }
});

test('lyhyt käsijarrun painallus aloittaa luisun eikä nosta keulaa, ja kaasu pitää luisun yllä', () => {
  const bike = drive(moving(16), { throttle: 1, handbrake: 1 }, 0.2);
  assert.ok(bike.wheelie < 0.15, `${bike.wheelie}`);
  drive(bike, { throttle: 1, handbrake: 1, steer: 1 }, 0.5);
  assert.ok(bike.driftAngle < -0.5, `${bike.driftAngle}`);
  drive(bike, { throttle: 1, steer: 1 }, 1);
  assert.ok(bike.driftAngle < -0.5 && bike.wheelie < 0.15, `${bike.driftAngle}`);
  drive(bike, { throttle: 1 }, 1);
  assert.ok(Math.abs(bike.driftAngle) < 0.15, `luisu loppuu, kun ohjaus suoristuu: ${bike.driftAngle}`);
});

test('pyörä kaatuu ensin mutkaan ja kääntyy vasta sitten, eikä tasaisella ole vallin pitoa', () => {
  const bike = moving(16);
  drive(bike, { steer: 1, throttle: 0.5 }, 0.08);
  assert.ok(bike.roll < 4, `heti ${bike.roll}`);
  let most = 0;
  drive(bike, { steer: 1, throttle: 0.5 }, 1.2, openGround(), ({ roll }) => { most = Math.max(most, roll); });
  assert.ok(most > 11 && most < 17, `kaarrevoima ${most}`);
  drive(bike, {}, 0.8);
  assert.ok(Math.abs(bike.roll) < 0.6, `nousee pystyyn: ${bike.roll}`);
});
