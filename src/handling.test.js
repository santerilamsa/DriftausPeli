import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARS, carOf, handlingOf } from './cars.js';
import { smoothSteering } from './controls.js';
import { HANDLING, TOP_SPEED, createVehicle, updateVehicle } from './vehicle.js';

const degrees = (radians) => (radians * 180) / Math.PI;

/** Ajaa autoa näppäimistöllä ja kutsuu each-funktiota jokaisen ruudun jälkeen. */
function drive(car, controls, seconds, each = () => {}, fps = 60) {
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...controls };
  for (let i = 1; i <= Math.round(seconds * fps); i++) {
    car.key = smoothSteering(car.key ?? 0, input.steer, car, 1 / fps); // jatkuu kutsusta toiseen
    updateVehicle(car, { ...input, steer: car.key }, 1 / fps);
    each(car, i / fps);
  }
  return car;
}

const rolling = (id, seconds = 3) => drive(createVehicle({}, handlingOf(id)), { throttle: 1 }, seconds);
/** Luisukulma asteina; vasempaan kääntyvässä driftissä positiivinen. */
const angleOf = (car) => -degrees(car.driftAngle);
const drifting = (id) => drive(drive(rolling(id), { handbrake: 1, steer: 1 }, 0.6), { throttle: 1, steer: 1 }, 2.5);
const forEachCar = (name, check) => CARS.forEach(({ id }) => test(`${name}: ${id}`, () => check(id)));

test('paino siirtyy kiihdytyksessä taakse, jarrutuksessa eteen ja mutkassa ulos', () => {
  const car = rolling('viima', 1);
  assert.ok(car.pitch > 4);
  drive(car, { throttle: 1 }, 2);
  drive(car, { brake: 1 }, 0.5);
  assert.ok(car.pitch < -6);
  const left = drive(rolling('viima'), { steer: 1 }, 0.8).roll;
  const right = drive(rolling('viima'), { steer: -1 }, 0.8).roll;
  assert.ok(left > 2 && Math.abs(left + right) < 1e-9);
});

test('kori asettuu suoraksi, kun auto pysähtyy', () => {
  const car = drive(rolling('supra'), { brake: 1, handbrake: 1 }, 8);
  assert.ok(Math.abs(car.pitch) < 0.05 && Math.abs(car.roll) < 0.05);
});

test('jarrutus keventää perää: auto kääntyy jyrkemmin ja lähtee hallittuun luisuun', () => {
  const coasting = drive(rolling('viima', 4), { steer: 1 }, 1.2);
  const braking = drive(rolling('viima', 4), { steer: 1, brake: 1 }, 1.2);
  assert.ok(angleOf(braking) > angleOf(coasting) + 10, `${angleOf(coasting)} ja ${angleOf(braking)}`);
});

test('pito katoaa ja palaa vaiheittain', () => {
  const car = rolling('viima');
  let previous = car.bite;
  const steps = [];
  const watch = () => {
    steps.push(Math.abs(car.bite - previous));
    previous = car.bite;
  };
  drive(car, { handbrake: 1, steer: 1 }, 0.6, watch);
  assert.ok(car.bite < 0.45);
  drive(car, {}, 0.15, watch);
  assert.ok(car.bite < 0.75, `pito palasi heti: ${car.bite}`);
  drive(car, {}, 2, watch);
  assert.ok(car.bite > 0.97);
  assert.ok(Math.max(...steps) < 0.15, `suurin muutos ruudussa ${Math.max(...steps)}`);
});

forEachCar('kaasu ja ohjaus vievät luisuun, joka pysyy hallinnassa', (id) => {
  const car = rolling(id);
  drive(car, { throttle: 1, steer: 1 }, 1.6);
  drive(car, { throttle: 1, steer: 1 }, 5, () => {
    const angle = angleOf(car);
    assert.ok(angle > 20 && angle < 60, `luisukulma ${angle}`);
  });
  assert.ok(car.speed > 8);
});

forEachCar('luisussa auto kääntyy mutkaan eikä puske suoraan', (id) => {
  const pathOf = (car) => degrees(car.heading + car.driftAngle);
  const start = () => Object.assign(createVehicle({}, handlingOf(id)), { speed: 20 });
  const flicked = drive(drive(start(), { handbrake: 1, steer: 1 }, 0.4), { throttle: 1, steer: 1 }, 1.6);
  assert.ok(pathOf(flicked) > 60, `käsijarrulla kulkusuunta kääntyi ${pathOf(flicked)}`);
  const powered = drive(start(), { throttle: 1, steer: 1 }, 2);
  assert.ok(pathOf(powered) > 48, `kaasulla kulkusuunta kääntyi ${pathOf(powered)}`);

  // Kuljettaja päättää linjan: kun ohjauksen suoristaa, mutka loivenee.
  const before = pathOf(flicked);
  const straightened = pathOf(drive(flicked, { throttle: 1 }, 1)) - before;
  assert.ok(straightened < 35, `ilman ohjausta kulkusuunta kääntyi ${straightened}`);
});

forEachCar('moottori jaksaa vetää luisun mutkan läpi: vauhti kasvaa eikä hiivu', (id) => {
  const car = Object.assign(createVehicle({}, handlingOf(id)), { speed: 13 });
  drive(car, { handbrake: 1, throttle: 1, steer: 1 }, 0.35);
  drive(car, { throttle: 1, steer: 1 }, 4);
  const speed = Math.hypot(car.speed, car.sideSpeed);
  assert.ok(speed > 22, `vauhti ${speed} m/s`);
  assert.ok(angleOf(car) > 30 && angleOf(car) < 55, `luisukulma ${angleOf(car)}`);
  assert.ok(speed / Math.abs(car.yawRate) < 40, `kaarteen säde ${speed / Math.abs(car.yawRate)} m`);
});

forEachCar('käsijarru tai jarru pohjassa ei pyöräytä autoa ympäri', (id) => {
  for (const pedal of ['handbrake', 'brake']) {
    drive(rolling(id, 4), { [pedal]: 1, steer: 1 }, 4, (car) => {
      assert.ok(Math.abs(angleOf(car)) < 75, `${pedal}: ${angleOf(car)}`);
    });
  }
});

forEachCar('kaasun nosto oikaisee auton ilman heilahdusta toiselle puolelle', (id) => {
  const car = drifting(id);
  assert.ok(angleOf(car) > 25);
  drive(car, {}, 3, () => assert.ok(angleOf(car) > -3, `heilahdus ${angleOf(car)}`));
  assert.ok(angleOf(car) < 2 && Math.abs(car.yawRate) < 0.1);
});

forEachCar('kaasun ja vastaohjauksen naputtelu loiventaa luisua mutta pitää sen yllä', (id) => {
  const full = angleOf(drifting(id));
  const tapped = (tap) => {
    const car = drifting(id);
    const angles = [];
    for (let i = 0; i < 8; i++) {
      drive(car, tap, 0.12);
      drive(car, { throttle: 1, steer: 1 }, 0.18, () => angles.push(angleOf(car)));
    }
    return angles.slice(-40).reduce((sum, angle) => sum + angle, 0) / 40;
  };
  for (const angle of [tapped({ steer: 1 }), tapped({ throttle: 1, steer: -1 })]) {
    assert.ok(angle > 8 && angle < full - 3, `${angle}, täysi ${full}`);
  }
});

forEachCar('ohjaus vastaa nopeasti hiljaa ja kovaa mutta ei nykäise', (id) => {
  for (const speed of [8, 15, 30]) {
    const car = createVehicle({}, handlingOf(id));
    car.speed = speed;
    let previous = 0;
    drive(car, { steer: 1 }, 0.2, () => {
      assert.ok(car.steer - previous < 0.12, 'ohjaus nykäisee');
      previous = car.steer;
    });
    assert.ok(car.yawRate > 0.3, `${speed} m/s: kääntyy ${car.yawRate} rad/s`);
  }
});

/** Ajaa portaattomilla syötteillä ilman näppäimistön pehmennystä. */
function analog(car, controls, seconds) {
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...controls };
  for (let i = 0; i < seconds * 60; i++) updateVehicle(car, input, 1 / 60);
  return car;
}
const rises = (values) => values.every((value, i) => i === 0 || value > values[i - 1]);

forEachCar('portaaton kaasu, jarru ja ohjaus vaikuttavat sitä enemmän, mitä pidemmälle ne painetaan', (id) => {
  const steps = [0.1, 0.25, 0.5, 0.75, 1];
  const fresh = (speed = 0) => Object.assign(createVehicle({}, handlingOf(id)), { speed });
  assert.ok(rises(steps.map((throttle) => analog(fresh(10), { throttle }, 2).speed)));
  assert.ok(rises(steps.map((brake) => -analog(fresh(30), { brake }, 1).speed)));
  // Aivan pohjassa eturenkaat alkavat puskea, joten kääntyminen ei enää kasva mutta ei myöskään romahda.
  const turned = steps.map((steer) => analog(fresh(15), { steer }, 0.5).heading);
  assert.ok(rises(turned.slice(0, 4)) && turned[4] > turned[3] * 0.95, turned.join(' '));
});

forEachCar('portaaton kaasu säätää luisukulmaa', (id) => {
  const angles = [0.4, 0.7, 1].map((throttle) => {
    const car = drifting(id);
    return angleOf(analog(car, { throttle, steer: 1 }, 1));
  });
  assert.ok(rises(angles) && angles[0] > 5, angles.join(' '));
});

forEachCar('tatilla luisu alkaa, pysyy hallinnassa ja oikenee', (id) => {
  const car = rolling(id);
  analog(car, { throttle: 1, steer: 0.9 }, 2);
  for (let i = 0; i < 20; i++) {
    analog(car, { throttle: 0.9, steer: 0.9 }, 0.2);
    assert.ok(angleOf(car) > 15 && angleOf(car) < 60, `${angleOf(car)}`);
  }
  analog(car, {}, 3);
  assert.ok(Math.abs(angleOf(car)) < 3);
});

test('hyvin pieni kaasu ei poista vierintävastusta', () => {
  const car = createVehicle();
  car.speed = 20;
  assert.ok(analog(car, { throttle: 0.03 }, 2).speed < 18);
});

test('luisu on sama eri ruudunpäivitysnopeuksilla', () => {
  const [slow, fast] = [30, 120].map((fps) => {
    const car = createVehicle({}, handlingOf('supra'));
    drive(car, { throttle: 1 }, 3, undefined, fps);
    return drive(car, { throttle: 1, steer: 1 }, 3, undefined, fps);
  });
  assert.ok(Math.abs(angleOf(slow) - angleOf(fast)) < 1);
  assert.ok(Math.hypot(slow.x - fast.x, slow.z - fast.z) < 1);
});

test('autojen arvot ovat tunnettuja, ja huippunopeus pysyy rajassa', () => {
  for (const { handling } of CARS) {
    for (const key of Object.keys(handling)) assert.ok(key in HANDLING, key);
    assert.ok(handling.topSpeed <= TOP_SPEED);
  }
});

test('autot tuntuvat erilaisilta', () => {
  const by = (measure) => Object.fromEntries(CARS.map(({ id }) => [id, measure(id)]));

  // Skyline lähtee ripeimmin, mutta Supran iso turbo vie sen ohi.
  const speed = by((id) => rolling(id).speed);
  assert.ok(speed.supra > speed.varjo + 0.7 && speed.varjo > speed.viima);
  const launch = by((id) => rolling(id, 0.5).speed);
  assert.ok(launch.viima > launch.varjo && launch.varjo > launch.supra);

  const angle = by((id) => angleOf(drifting(id)));
  assert.ok(angle.supra > angle.viima + 5 && angle.supra > angle.varjo + 5);

  const turned = by((id) => {
    const car = createVehicle({}, handlingOf(id));
    car.speed = 15;
    return drive(car, { steer: 1 }, 0.4).heading;
  });
  assert.ok(turned.varjo > turned.supra * 1.1 && turned.varjo > turned.viima * 1.1);

  const lean = by((id) => drive(rolling(id), { steer: 1 }, 1).roll * (handlingOf(id).lean ?? HANDLING.lean));
  assert.ok(lean.supra > lean.varjo * 1.5 && lean.viima > lean.varjo * 1.3);

  // Turbot heräävät viiveellä, Skyline heti.
  const throttle = by((id) => rolling(id, 0.15).throttle);
  assert.ok(throttle.viima > throttle.varjo * 2 && throttle.varjo > throttle.supra * 1.2);

  // Supran luisu jatkuu pisimpään, kun kaasun nostaa.
  const slide = by((id) => {
    let last = 0;
    drive(drifting(id), {}, 3, (car, time) => {
      if (angleOf(car) > 10) last = time;
    });
    return last;
  });
  assert.ok(slide.supra > slide.viima * 1.08 && slide.supra > slide.varjo * 1.08);

  // BMW on ketterin ja kallistelee eniten, mutta isommat autot menevät suoralla ohi.
  const others = CARS.map(({ id }) => id).filter((id) => id !== 'bmw');
  const top = by((id) => rolling(id, 20).speed);
  for (const id of others) {
    assert.ok(top.bmw < top[id] - 2, `huippunopeus ${top.bmw} ja ${id} ${top[id]}`);
    assert.ok(turned.bmw > turned[id], `kääntyminen ${turned.bmw} ja ${id} ${turned[id]}`);
    assert.ok(lean.bmw > lean[id], `kallistelu ${lean.bmw} ja ${id} ${lean[id]}`);
  }
});

/** Kiihtyvyys (m/s²) hetkinä 0,1 s välein, kun kaasu painetaan pohjaan vauhdissa. */
function kick(id) {
  const car = Object.assign(createVehicle({}, handlingOf(id)), { speed: 12 });
  return Array.from({ length: 8 }, () => {
    const before = car.speed;
    return (drive(car, { throttle: 1 }, 0.1).speed - before) / 0.1;
  });
}

test('BMW:n turbo herää myöhään ja äkisti', () => {
  const [bmw, supra] = [kick('bmw'), kick('supra')];
  assert.ok(bmw[1] < supra[1] * 0.6, `alussa ${bmw[1]} ja ${supra[1]}`);
  const jump = (steps) => Math.max(...steps.slice(1).map((value, i) => value - steps[i]));
  assert.ok(jump(bmw) > jump(supra) * 1.2, `potku ${jump(bmw)} ja ${jump(supra)}`);
});

test('BMW lähtee luisuun muita helpommin ja vaatii kaasua', () => {
  const others = CARS.filter(({ id }) => id !== 'bmw').map(({ id }) => id);
  /** Aika, jossa kaasu ja ohjaus vievät auton luisuun. */
  const breaks = (id) => {
    const car = Object.assign(createVehicle({}, handlingOf(id)), { speed: 18, throttle: 1 });
    let time = Infinity;
    drive(car, { throttle: 1, steer: 1 }, 2, (state, now) => {
      if (time === Infinity && angleOf(state) > 20) time = now;
    });
    return time;
  };
  for (const id of others) assert.ok(breaks('bmw') < breaks(id), `${breaks('bmw')} ja ${id} ${breaks(id)}`);
  // Puolikas kaasu ei herätä turboa, joten vauhti hiipuu luisussa.
  const half = (id) => {
    const car = drifting(id);
    const before = car.speed;
    return drive(car, { throttle: 0.5, steer: 1 }, 1.5).speed / before;
  };
  for (const id of others) assert.ok(half('bmw') < half(id) - 0.08, `${half('bmw')} ja ${id} ${half(id)}`);
});

test('pelistä poistetun tai tuntemattoman auton tilalla on oletusauto', () => {
  for (const id of ['karhu', 'kulma', 'jyry', '', null, undefined]) {
    assert.equal(carOf(id), CARS[0]);
    assert.equal(handlingOf(id), CARS[0].handling);
  }
  assert.deepEqual(CARS.map(({ id }) => id), ['viima', 'varjo', 'supra', 'bmw']);
});
