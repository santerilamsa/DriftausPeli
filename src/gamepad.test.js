import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createControls } from './controls.js';
import { createGamepad, rumbleOf, shapeInput } from './gamepad.js';
import { nextIndex } from './menuCursor.js';
import { createVehicle } from './vehicle.js';

const [CROSS, CIRCLE, TRIANGLE, L2, R2, OPTIONS, DOWN] = [0, 1, 3, 6, 7, 9, 13];
const STICK = { dead: 0.1, full: 0.95, softness: 0.5 };
const DT = 1 / 60;

function fakePad(index = 0, extra = {}) {
  return {
    index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...extra,
  };
}
const press = (pad, button, value = 1) => { pad.buttons[button] = { pressed: value > 0, value }; };

let pads;
let calls;
let controls;
const car = createVehicle();
const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
const frame = () => {
  controls.poll();
  return controls.read(car, DT);
};

beforeEach(() => {
  globalThis.window = new EventTarget();
  pads = [fakePad()];
  calls = [];
  const log = (name) => (value) => calls.push(value ?? name);
  controls = createControls({
    onReset: log('reset'), onMute: log('mute'), onPause: log('pause'), onMenu: log('menu'), onPadLost: log('lost'),
  }, createGamepad(() => pads));
});

test('kuolleen alueen jälkeen arvo alkaa nollasta ilman hyppäystä ja yltää täyteen', () => {
  for (const value of [0, 0.05, -0.1, 0.1]) assert.equal(shapeInput(value, STICK), 0);
  assert.ok(shapeInput(0.11, STICK) > 0 && shapeInput(0.11, STICK) < 0.02);
  assert.equal(shapeInput(0.96, STICK), 1);
  assert.equal(shapeInput(-1, STICK), -1);
  let last = 0;
  for (let value = 0; value <= 1; value += 0.01) {
    const shaped = shapeInput(value, STICK);
    assert.ok(shaped >= last && shaped - last < 0.03);
    last = shaped;
  }
});

test('tatin vaste on keskellä loiva', () => {
  assert.ok(shapeInput(0.3, STICK) < 0.2);
  assert.equal(shapeInput(-0.4, STICK), -shapeInput(0.4, STICK));
});

test('tatti vasemmalle ohjaa vasemmalle heti ilman pehmennystä', () => {
  controls.setEnabled(true);
  pads[0].axes[0] = -1;
  assert.equal(frame().steer, 1);
  pads[0].axes[0] = 1;
  assert.equal(frame().steer, -1);
  pads[0].axes[0] = 0.05;
  assert.equal(frame().steer, 0);
});

test('kaasu ja jarru ovat portaattomia', () => {
  controls.setEnabled(true);
  const throttle = [0.02, 0.3, 0.6, 1].map((value) => {
    press(pads[0], R2, value);
    return frame().throttle;
  });
  assert.equal(throttle[0], 0);
  assert.ok(throttle[1] > 0.1 && throttle[1] < throttle[2] && throttle[2] < 1);
  assert.equal(throttle[3], 1);
  press(pads[0], L2, 0.5);
  const { brake } = frame();
  assert.ok(brake > 0.2 && brake < 0.8);
});

test('napin painallus toimii kerran, vaikka nappi jää pohjaan', () => {
  controls.setEnabled(true);
  for (const [button, name] of [[OPTIONS, 'pause'], [TRIANGLE, 'reset']]) {
    calls.length = 0;
    press(pads[0], button);
    for (let i = 0; i < 30; i++) frame();
    assert.deepEqual(calls, [name]);
    press(pads[0], button, 0);
    frame();
    press(pads[0], button);
    frame();
    assert.deepEqual(calls, [name, name]);
    press(pads[0], button, 0);
    frame();
  }
});

test('valikossa ristiohjain ja tatti siirtävät kerran, risti hyväksyy ja ympyrä palaa', () => {
  controls.setEnabled(false);
  for (const button of [DOWN, CROSS, CIRCLE]) {
    press(pads[0], button);
    frame();
    frame();
    press(pads[0], button, 0);
    frame();
  }
  assert.deepEqual(calls, ['down', 'accept', 'back']);
  calls.length = 0;
  for (const y of [0.7, 0.5, 0.7, 1]) { // tärisevä tatti
    pads[0].axes[1] = y;
    frame();
  }
  pads[0].axes[1] = 0;
  frame();
  pads[0].axes[1] = -0.8;
  frame();
  assert.deepEqual(calls, ['down', 'up']);
});

test('ajossa ohjaus ja risti eivät liikuta valikkoa eikä kolmio toimi valikossa', () => {
  controls.setEnabled(true);
  frame();
  pads[0].axes[0] = -1;
  press(pads[0], CROSS);
  assert.equal(frame().handbrake, 1);
  controls.setEnabled(false); // maali: tatti ja risti ovat yhä pohjassa
  frame();
  press(pads[0], TRIANGLE);
  frame();
  assert.deepEqual(calls, []);
});

test('valikon hyväksyvä painallus ei vuoda käsijarruksi', () => {
  controls.setEnabled(false);
  press(pads[0], CROSS);
  controls.poll();
  assert.deepEqual(calls, ['accept']);
  controls.setEnabled(true);
  assert.equal(controls.read(car, DT).handbrake, 0);
  for (let i = 0; i < 30; i++) assert.equal(frame().handbrake, 0);
  press(pads[0], CROSS, 0);
  frame();
  press(pads[0], CROSS);
  assert.equal(frame().handbrake, 1);
});

test('ohjaimen irtoaminen ilmoitetaan kerran eikä kaasu jää pohjaan', () => {
  controls.setEnabled(true);
  press(pads[0], R2);
  assert.equal(frame().throttle, 1);
  pads = [null];
  const input = frame();
  frame();
  assert.deepEqual(calls, ['lost']);
  assert.deepEqual([input.throttle, input.brake, input.steer, input.handbrake], [0, 0, 0, 0]);
  pads = [fakePad()]; // takaisin kiinni
  press(pads[0], OPTIONS);
  frame();
  assert.deepEqual(calls, ['lost', 'pause']);
});

test('ohjaimen voi kytkeä kesken pelin, ja tuntematon nappijärjestys ohitetaan', () => {
  controls.setEnabled(true);
  pads = [];
  frame();
  pads = [fakePad(0, { mapping: '' }), null, fakePad(2)];
  press(pads[0], R2);
  assert.equal(frame().throttle, 0);
  press(pads[2], R2);
  assert.equal(frame().throttle, 1);
  assert.deepEqual(calls, []);
});

test('toinen ohjain otetaan käyttöön napin painalluksesta', () => {
  controls.setEnabled(true);
  pads = [fakePad(0), fakePad(1)];
  frame();
  press(pads[1], TRIANGLE);
  frame();
  press(pads[1], R2);
  assert.equal(frame().throttle, 1);
  assert.deepEqual(calls, ['reset']);
});

test('näppäimistö toimii ohjaimen rinnalla ja ilman sitä', () => {
  for (const connected of [[fakePad()], []]) {
    pads = connected;
    controls.setEnabled(true);
    key('keydown', 'KeyW');
    key('keydown', 'KeyA');
    key('keydown', 'Space');
    const first = frame();
    assert.equal(first.throttle, 1);
    assert.equal(first.handbrake, 1);
    assert.ok(first.steer > 0 && first.steer < 0.5); // pehmennys on yhä käytössä
    for (let i = 0; i < 60; i++) frame();
    assert.ok(frame().steer > 0.95);
    for (const code of ['KeyW', 'KeyA', 'Space']) key('keyup', code);
    assert.equal(frame().throttle, 0);
  }
  calls.length = 0;
  key('keydown', 'KeyR');
  key('keydown', 'Escape');
  assert.deepEqual(calls, ['reset', 'pause']);
});

test('tärinä on hillitty ja tulee vain luisussa ja törmäyksessä', () => {
  assert.deepEqual(rumbleOf({ speed: 30, sideSpeed: 0, rearSlide: 0, impact: 0 }), { weak: 0, strong: 0 });
  const slide = rumbleOf({ speed: 20, sideSpeed: 8, rearSlide: 1, impact: 0 });
  assert.ok(slide.weak > 0.1 && slide.weak <= 0.25 && slide.strong === 0);
  const crash = rumbleOf({ speed: 20, sideSpeed: 0, rearSlide: 0, impact: 30 });
  assert.ok(crash.strong > 0.4 && crash.strong <= 0.6);
});

test('tärinä vain ohjaimella ajavalle, ja se loppuu tauolla', () => {
  const effects = [];
  pads[0].vibrationActuator = {
    playEffect: async (type) => effects.push(type),
    reset: async () => effects.push('reset'),
  };
  const sliding = { speed: 20, sideSpeed: 8, rearSlide: 1, impact: 0 };
  controls.setEnabled(true);
  frame();
  controls.rumble(sliding, DT);
  assert.deepEqual(effects, []);
  press(pads[0], R2);
  frame();
  for (let i = 0; i < 6; i++) controls.rumble(sliding, DT);
  assert.deepEqual(effects, ['dual-rumble']);
  controls.setEnabled(false);
  assert.deepEqual(effects, ['dual-rumble', 'reset']);
});

test('puuttuva tai virheellinen tärinätuki ei haittaa', async () => {
  const broken = [undefined, null, {}, {
    playEffect: () => Promise.reject(new Error('ei tuettu')), reset: () => { throw new Error('ei tuettu'); },
  }];
  for (const vibrationActuator of broken) {
    pads = [fakePad(0, { vibrationActuator })];
    press(pads[0], R2);
    controls.setEnabled(true);
    frame();
    controls.rumble({ speed: 20, sideSpeed: 8, rearSlide: 1, impact: 9 }, 1);
    controls.setEnabled(false);
  }
  await new Promise((resolve) => setTimeout(resolve));
});

test('valikon valinta siirtyy lähimpään kohteeseen', () => {
  const box = (left, top, width, height = 10) => ({ left, top, right: left + width, bottom: top + height });
  // Kaksi kenttää, viisi autoa kolmessa sarakkeessa ja painike
  const boxes = [box(0, 0, 90), box(0, 12, 90), box(0, 30, 28), box(31, 30, 28), box(62, 30, 28), box(0, 42, 28), box(31, 42, 28), box(0, 60, 90)];
  const steps = [[0, 'down', 1], [1, 'down', 2], [2, 'right', 3], [3, 'right', 4], [4, 'right', 4], [4, 'down', 6],
    [3, 'down', 6], [6, 'left', 5], [5, 'down', 7], [6, 'down', 7], [7, 'down', 7], [7, 'up', 5], [2, 'up', 1], [0, 'up', 0], [0, 'left', 0]];
  for (const [from, direction, to] of steps) assert.equal(nextIndex(boxes, from, direction), to, `${from} ${direction}`);
});

test('tärinän voi ottaa pois ja kuollutta aluetta säätää', () => {
  const played = [];
  const pad = fakePad(0, { vibrationActuator: { playEffect: (...args) => played.push(args), reset() {} } });
  const gamepad = createGamepad(() => [pad]);
  const sliding = { speed: 20, sideSpeed: 8, rearSlide: 1, impact: 0 };
  pad.axes[0] = -0.2;
  gamepad.poll();
  assert.ok(gamepad.read().steer > 0);
  gamepad.configure({ rumble: false, dead: 0.25 });
  gamepad.poll();
  assert.equal(gamepad.read().steer, 0);
  gamepad.rumble(sliding, DT);
  assert.equal(played.length, 0);
  gamepad.configure({ rumble: true, dead: 0 });
  gamepad.rumble(sliding, DT);
  assert.equal(played.length, 1);
  gamepad.poll();
  assert.ok(gamepad.read().steer > 0);
});
